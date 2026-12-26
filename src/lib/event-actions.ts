"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { events, interests, photos, reports } from "@/db/schema";
import { getViewer } from "./auth";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { discard } from "./photos";
import { findPlace } from "./outside";
import { fromLocal } from "./time";
import type { Result } from "./types";
import { eventInput, firstIssue, id as idSchema, reportInput, timeProblem } from "./validate";
import { areaAt } from "./world";

const fail = (error: string, field?: string): Result => ({ ok: false, error, field });
const SLOW = fail("That's a lot at once. Please wait a little.");
const SIGN_IN = fail("Please sign in first.");
const GONE = fail("That event isn't available any more.");

export async function setInterest(eventId: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success || typeof on !== "boolean") return GONE;
  if (!(await allow("interest", me.id, 60, 60))) return SLOW;
  if (on) {
    const [e] = await db.select({ id: events.id }).from(events).where(and(eq(events.id, eventId), eq(events.status, "approved")));
    if (!e) return GONE;
    await db.insert(interests).values({ userId: me.id, eventId }).onConflictDoNothing();
  } else {
    await db.delete(interests).where(and(eq(interests.userId, me.id), eq(interests.eventId, eventId)));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Asked by the form when it spots a word that isn't allowed. The server looks for itself before locking anything. */
export async function checkWords(text: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, text);
  return { ok: true };
}

/** Creates an event, or updates one of your own. It is public straight away. */
export async function saveEvent(eventId: string | null, input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  const raw = (typeof input === "object" && input ? input : {}) as Record<string, unknown>;
  await lockIfBad(me.id, raw.title, raw.details, raw.link, raw.venue, raw.address);
  const parsed = eventInput.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  if (eventId !== null && !idSchema.safeParse(eventId).success) return GONE;
  if (!(await allow("save-event", me.id, 20, 86_400))) return SLOW;
  const v = parsed.data;
  const place = v.placeId ? await findPlace(v.placeId) : null;
  if (v.placeId && !place) return fail("Choose that place again", "venue");
  const area = await areaAt(place?.lat ?? v.lat, place?.lng ?? v.lng);
  if (area.cc === "XX") return fail("Choose a spot on land, near a town", "lat");
  const startsAt = fromLocal(v.startsAt, area.tz), endsAt = fromLocal(v.endsAt, area.tz);
  const wrong = timeProblem(startsAt, endsAt);
  if (wrong) return fail(wrong.error, wrong.field);
  const where = place ? { venue: place.name, address: place.area || `${area.name}, ${area.country}`, lat: place.lat, lng: place.lng } : { venue: v.venue, address: v.address, lat: v.lat, lng: v.lng };
  const now = new Date();
  const values = {
    title: v.title, category: v.category, details: v.details, city: area.name, state: area.state, cc: area.cc, country: area.country, tz: area.tz, currency: area.currency, placeId: place?.id ?? null, ...where,
    startsAt, endsAt, price: v.price, link: v.link || null, photoId: v.photoId,
    updatedAt: now,
  };
  if (eventId) {
    const [old] = await db.select({ status: events.status }).from(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id)));
    if (!old) return GONE;
    if (old.status === "rejected") return fail("This event was taken down, so it can't be changed.");
  }
  const [photo] = await db.select({ id: photos.id }).from(photos).where(and(eq(photos.id, v.photoId), eq(photos.ownerId, me.id)));
  if (!photo) return fail("Add the photo again", "photoId");
  try {
    const [saved] = eventId
      ? await db.update(events).set(values).where(and(eq(events.id, eventId), eq(events.ownerId, me.id), eq(events.status, "approved"))).returning({ id: events.id })
      : await db.insert(events).values({ ...values, status: "approved", ownerId: me.id, createdAt: now }).returning({ id: events.id });
    if (!saved) return GONE;
    revalidatePath("/", "layout");
    return { ok: true, id: saved.id };
  } catch (e) {
    console.error("save event failed", e instanceof Error ? e.name : "unknown");
    return fail("We couldn't save that. If this photo is on another event, add a different one.", "photoId");
  }
}

export async function deleteEvent(eventId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success) return GONE;
  const [gone] = await db.delete(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id))).returning({ photoId: events.photoId });
  if (!gone) return GONE;
  await discard(await db.delete(photos).where(eq(photos.id, gone.photoId)).returning({ url: photos.url, thumbUrl: photos.thumbUrl }));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reportEvent(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  const v = reportInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (!(await allow("report", me.id, 10, 3600))) return SLOW;
  const [e] = await db.select({ id: events.id }).from(events).where(and(eq(events.id, v.data.eventId), eq(events.status, "approved")));
  if (!e) return GONE;
  await db.insert(reports).values({ ...v.data, reporterId: me.id }).onConflictDoNothing();
  return { ok: true };
}

/* Site owner only */
const NOT_ALLOWED = fail("You don't have access to that.");

export async function closeReport(reportId: string, takeDown: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me?.owner) return NOT_ALLOWED;
  if (!idSchema.safeParse(reportId).success || typeof takeDown !== "boolean") return GONE;
  await db.transaction(async (tx) => {
    const [r] = await tx.update(reports).set({ resolvedAt: new Date() }).where(and(eq(reports.id, reportId), isNull(reports.resolvedAt))).returning({ eventId: reports.eventId });
    if (r && takeDown) await tx.update(events).set({ status: "rejected", note: "Taken down after a report." }).where(eq(events.id, r.eventId));
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
