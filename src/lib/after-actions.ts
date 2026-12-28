"use server";

import { and, count, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { events, memories, notices, photos, pushes, ratings, user } from "@/db/schema";
import { allowed } from "./access";
import { record } from "./audit";
import { wasThere } from "./after-event";
import { getViewer } from "./auth";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { discard } from "./photos";
import { goodEndpoint } from "./push";
import type { Result } from "./types";
import { firstIssue, id as idSchema, ratingInput } from "./validate";

const fail = (error: string): Result => ({ ok: false, error });
const SIGN_IN = fail("Please sign in first.");
const SLOW = fail("That's a lot at once. Please wait a little.");
const NOT_THERE = fail("Only people who were there can do that.");
const done = (): Result => { revalidatePath("/", "layout"); return { ok: true }; };

export async function addMemory(eventId: string, photoId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(photoId).success) return fail("Add the photo again.");
  if (!(await allow("memory", me.id, 30, 86_400))) return SLOW;
  const e = await wasThere(eventId, me.id);
  if (!e) return NOT_THERE;
  const [[photo], [used], [n]] = await Promise.all([
    db.select({ id: photos.id }).from(photos).where(and(eq(photos.id, photoId), eq(photos.ownerId, me.id))),
    db.select({ id: events.id }).from(events).where(eq(events.photoId, photoId)).limit(1),
    db.select({ n: count() }).from(memories).where(and(eq(memories.eventId, e.id), eq(memories.userId, me.id))),
  ]);
  if (!photo || used) return fail("Add the photo again.");
  if (n!.n >= 10) return fail("You can add up to 10 photos to an event.");
  await db.insert(memories).values({ eventId: e.id, userId: me.id, photoId }).onConflictDoNothing();
  return done();
}

/** Whoever added it, the event's host, or the site owner. The photo itself is erased too. */
export async function removeMemory(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(id).success) return fail("That photo isn't there any more.");
  const [m] = await db.select({ photoId: memories.photoId, by: memories.userId, role: user.role, host: events.ownerId }).from(memories).innerJoin(events, eq(events.id, memories.eventId)).innerJoin(user, eq(user.id, memories.userId)).where(eq(memories.id, id));
  const mine = m && (m.by === me.id || m.host === me.id);
  if (!m || (!mine && !(await allowed("content.remove", { role: m.role })).me)) return fail("That photo isn't there any more.");
  if (!mine) await record("content.removed", me.id, { kind: "photo" });
  await discard(await db.delete(photos).where(eq(photos.id, m.photoId)).returning({ url: photos.url, thumbUrl: photos.thumbUrl }));
  return done();
}

export async function rate(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { body?: unknown } | null)?.body);
  const v = ratingInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (!(await allow("rate", me.id, 30, 86_400))) return SLOW;
  const e = await wasThere(v.data.eventId, me.id);
  if (!e || e.host) return NOT_THERE;
  if (!e.checked) return fail("Only people the host checked in can rate it.");
  if (!e.ended) return fail("You can rate it once it's over.");
  await db.insert(ratings).values({ ...v.data, hostId: e.hostId, userId: me.id }).onConflictDoUpdate({ target: [ratings.eventId, ratings.userId], set: { stars: v.data.stars, body: v.data.body, createdAt: new Date() } });
  return done();
}

export async function readNotices(): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await db.update(notices).set({ readAt: new Date() }).where(and(eq(notices.userId, me.id), isNull(notices.readAt)));
  return done();
}

/** Turns notifications on for this browser. */
export async function subscribe(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  const s = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const key = (v: unknown, n: number): v is string => typeof v === "string" && v.length <= n && /^[\w-]+={0,2}$/.test(v);
  if (!goodEndpoint(s?.endpoint) || !key(s?.keys?.p256dh, 120) || !key(s?.keys?.auth, 40)) return fail("This browser's notifications aren't supported yet.");
  if (!(await allow("subscribe", me.id, 20, 86_400))) return SLOW;
  const row = { userId: me.id, p256dh: s!.keys!.p256dh as string, auth: s!.keys!.auth as string };
  // The same browser may change hands: whoever signed in last gets its notifications.
  await db.insert(pushes).values({ endpoint: s!.endpoint as string, ...row }).onConflictDoUpdate({ target: pushes.endpoint, set: row });
  return { ok: true };
}
export async function unsubscribe(endpoint: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (typeof endpoint === "string") await db.delete(pushes).where(and(eq(pushes.endpoint, endpoint), eq(pushes.userId, me.id)));
  return { ok: true };
}
