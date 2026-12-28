"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gt, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { events, going, interests, memories, orders, photos, reports, user } from "@/db/schema";
import { allowed } from "./access";
import { record } from "./audit";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { discard } from "./photos";
import { findPlace } from "./outside";
import { audience, tellCancelled, tellChanged, tellFollowers, tellSpot } from "./notices";
import { notBlocked } from "./people";
import { pushUnsent } from "./push";
import { moveUp } from "./rsvp";
import { fromLocal, repeats } from "./time";
import type { Result } from "./types";
import { eventInput, firstIssue, id as idSchema, reportInput, timeProblem } from "./validate";
import { count } from "./watch";
import { fits } from "./checks";
import { canSell, soldAny } from "./tickets";
import { areaAt } from "./world";

const fail = (error: string, field?: string): Result => ({ ok: false, error, field });
const SLOW = fail("That's a lot at once. Please wait a little.");
const SIGN_IN = fail("Please sign in first.");
const CONFIRM = fail("Confirm your email first. You can get a new link in your account.");
const GONE = fail("That event isn't available any more.");
/** Reports from this many people hide an event until the site owner has looked. */
const HIDE_AT = 3;

export async function setInterest(eventId: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success || typeof on !== "boolean") return GONE;
  if (!(await allow("interest", me.id, 60, 60))) return SLOW;
  if (on) {
    const [e] = await db.select({ id: events.id }).from(events).where(and(eq(events.id, eventId), eq(events.status, "approved"), notBlocked(me.id, events.ownerId)));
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
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("save-event", me.id, 20, 86_400))) return SLOW;
  const v = parsed.data;
  const place = v.placeId ? await findPlace(v.placeId) : null;
  if (v.placeId && !place) return fail("Choose that place again", "venue");
  const area = await areaAt(place?.lat ?? v.lat, place?.lng ?? v.lng);
  if (area.cc === "XX") return fail("Choose a spot on land, near a town", "lat");
  const dates = repeats(v.startsAt, v.endsAt, eventId ? null : v.repeat).map((x) => ({ startsAt: fromLocal(x.startsAt, area.tz), endsAt: fromLocal(x.endsAt, area.tz) }));
  for (const [i, x] of dates.entries()) {
    const wrong = timeProblem(x.startsAt, x.endsAt);
    if (wrong) return i ? fail("The last dates are more than a year away. Repeat it fewer times.", "repeat") : fail(wrong.error, wrong.field);
  }
  if (dates.length > 1 && dates[1]!.startsAt < dates[0]!.endsAt) return fail("Each one has to end before the next begins", "repeat");
  const where = place ? { venue: place.name, address: place.area || `${area.name}, ${area.country}`, lat: place.lat, lng: place.lng } : { venue: v.venue, address: v.address, lat: v.lat, lng: v.lng };
  if (v.ticketed && !(await canSell(me.id))) return fail("Selling tickets isn't set up for your account.", "price");
  if (v.ticketed && (area.currency !== "INR" || v.price < 10 || v.price > 50_000)) return fail("Tickets can cost ₹10 to ₹50,000, for events in India.", "price");
  if (v.audience && v.audience !== "all" && !(await fits(v.audience, me.id))) return fail("You need to be checked yourself before you can post this. Ask in your account.", "audience");
  const now = new Date();
  const values = {
    title: v.title, category: v.category, details: v.details, city: area.name, state: area.state, cc: area.cc, country: area.country, tz: area.tz, currency: area.currency, placeId: place?.id ?? null, ...where,
    ...dates[0]!, spots: v.spots, price: v.price, ticketed: v.ticketed, link: v.link || null, photoId: v.photoId, ...(v.audience && { audience: v.audience }),
    updatedAt: now,
  };
  let old: typeof events.$inferSelect | undefined;
  if (eventId) {
    [old] = await db.select().from(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id)));
    if (!old) return GONE;
    if (old.status === "rejected") return fail("This event was taken down, so it can't be changed.");
    if (old.status === "hidden") return fail("This event is hidden while reports about it are checked, so it can't be changed yet.");
    // Razorpay pays the host a day after the end that was set when the ticket was sold.
    if (old.ticketed && dates[0]!.endsAt > old.endsAt && await soldAny(old.id)) return fail("Tickets are already sold, so it can't end later than it does now. To postpone it, delete the event so everyone is refunded, then post it again.", "endsAt");
    if (old.ticketed && !v.ticketed && await soldAny(old.id)) return fail("Some tickets are already sold, so ticket sales can't be turned off.", "price");
    // People joined knowing who else could come.
    if (v.audience && v.audience !== old.audience && (await db.select({ id: going.userId }).from(going).where(eq(going.eventId, old.id)).limit(1)).length + Number(await soldAny(old.id))) return fail("People have already joined, so who it's for can't change.", "audience");
    if (v.spots !== null) {
      const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(going).where(and(eq(going.eventId, eventId), eq(going.state, "going")));
      if (n!.n > v.spots) return fail(`${n!.n} people are already coming, so there must be at least ${n!.n} spots`, "spots");
    }
  }
  const seriesId = dates.length > 1 ? randomUUID() : null;
  const [photo] = await db.select({ id: photos.id }).from(photos).where(and(eq(photos.id, v.photoId), eq(photos.ownerId, me.id)));
  if (!photo) return fail("Add the photo again", "photoId");
  try {
    const [saved] = eventId
      ? await db.update(events).set(values).where(and(eq(events.id, eventId), eq(events.ownerId, me.id), eq(events.status, "approved"),
        v.audience && v.audience !== old!.audience ? notExists(db.select({ x: going.userId }).from(going).where(eq(going.eventId, eventId))) : undefined)).returning()
      : await db.insert(events).values(dates.map((x) => ({ ...values, ...x, status: "approved" as const, ownerId: me.id, seriesId, createdAt: now }))).returning();
    if (!saved) return GONE;
    if (old) {
      await db.update(orders).set({ endsAt: saved.endsAt }).where(eq(orders.eventId, saved.id));
      await tellSpot(saved.id, await moveUp(saved.id)); // more places may have opened
      const what = [old.startsAt.getTime() !== saved.startsAt.getTime() && "The time is different.", (old.venue !== saved.venue || old.address !== saved.address) && "The place is different."].filter(Boolean).join(" ");
      if (what) await tellChanged(saved, what);
    } else await tellFollowers(saved, me.name);
    after(pushUnsent);
    revalidatePath("/", "layout");
    return { ok: true, id: saved.id };
  } catch (e) {
    console.error("save event failed", e instanceof Error ? e.name : "unknown");
    return fail("We couldn't save that. Please try again.");
  }
}

/** Deletes one of your events, or with "later" every one still to come in its series. */
export async function deleteEvent(eventId: string, later = false): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success) return GONE;
  // Read before deleting, because the guest lists go with the events.
  const [doomed] = await db.select({ seriesId: events.seriesId, startsAt: events.startsAt }).from(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id)));
  const lost = !doomed ? [] : await db.select().from(events).where(and(eq(events.ownerId, me.id), gt(events.startsAt, new Date()), or(eq(events.id, eventId), later === true && doomed.seriesId ? and(eq(events.seriesId, doomed.seriesId), gt(events.startsAt, doomed.startsAt)) : undefined)));
  const people = await Promise.all(lost.map((e) => audience(e.id)));
  const [gone] = await db.delete(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id))).returning({ photoId: events.photoId, seriesId: events.seriesId, startsAt: events.startsAt });
  if (!gone) return GONE;
  if (later === true && gone.seriesId) await db.delete(events).where(and(eq(events.seriesId, gone.seriesId), eq(events.ownerId, me.id), gt(events.startsAt, gone.startsAt)));
  for (const [i, e] of lost.entries()) await tellCancelled(e, people[i]!.filter((x) => x !== me.id));
  after(pushUnsent);
  // The photo goes too, unless another date in the series still shows it.
  await discard(await db.delete(photos).where(and(eq(photos.id, gone.photoId), notExists(db.select({ id: events.id }).from(events).where(eq(events.photoId, gone.photoId))), notExists(db.select({ id: memories.id }).from(memories).where(eq(memories.photoId, gone.photoId))))).returning({ url: photos.url, thumbUrl: photos.thumbUrl }));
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
  await count("report");
  // Enough separate people, on accounts at least a day old so nobody can make a few just for this.
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(reports).innerJoin(user, eq(user.id, reports.reporterId))
    .where(and(eq(reports.eventId, e.id), isNull(reports.resolvedAt), lt(user.createdAt, sql`now() - interval '1 day'`)));
  if (n!.n >= HIDE_AT) {
    await db.update(events).set({ status: "hidden", note: "Hidden automatically after several reports. We're checking it." }).where(and(eq(events.id, e.id), eq(events.status, "approved")));
    revalidatePath("/", "layout");
  }
  return { ok: true };
}

/* Site owner and moderators */
export async function closeReport(reportId: string, takeDown: boolean): Promise<Result> {
  if (!idSchema.safeParse(reportId).success || typeof takeDown !== "boolean") return GONE;
  const [about] = await db.select({ ownerId: events.ownerId }).from(reports).innerJoin(events, eq(events.id, reports.eventId)).where(eq(reports.id, reportId));
  const { me, no } = await allowed("reports.decide", { ownerId: about?.ownerId });
  if (no) return no;
  await record("report.decided", me.id, { report: reportId, takeDown });
  await db.transaction(async (tx) => {
    const [r] = await tx.update(reports).set({ resolvedAt: new Date() }).where(and(eq(reports.id, reportId), isNull(reports.resolvedAt))).returning({ eventId: reports.eventId });
    if (!r) return;
    const [e] = await tx.select({ status: events.status }).from(events).where(eq(events.id, r.eventId));
    if (takeDown) await tx.update(events).set({ status: "rejected", note: "Taken down after a report." }).where(eq(events.id, r.eventId));
    else if (e?.status === "hidden") await tx.update(events).set({ status: "approved", note: null }).where(eq(events.id, r.eventId));
    // One decision settles every report that led to hiding or taking it down.
    if (takeDown || e?.status === "hidden") await tx.update(reports).set({ resolvedAt: new Date() }).where(and(eq(reports.eventId, r.eventId), isNull(reports.resolvedAt)));
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
