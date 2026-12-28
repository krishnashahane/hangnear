import "server-only";
import { and, asc, avg, count, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, going, interests, memories, photos, ratings, user } from "@/db/schema";
import { notBlocked, person } from "./people";
import type { Memory, Review, Score } from "./types";
import { id as idSchema } from "./validate";

/**
 * Who was there: people checked in at the door. If the host didn't check anyone in,
 * everyone who was on the list counts. Only once the event has started.
 */
export async function wasThere(eventId: unknown, me: string): Promise<{ id: string; hostId: string; host: boolean; ended: boolean; /** The host checked them in. Only these people can rate. */ checked: boolean } | null> {
  if (!idSchema.safeParse(eventId).success) return null;
  const [e] = await db.select({ id: events.id, ownerId: events.ownerId, status: events.status, startsAt: events.startsAt, endsAt: events.endsAt, state: going.state, at: going.checkedInAt }).from(events)
    .leftJoin(going, and(eq(going.eventId, events.id), eq(going.userId, me))).where(and(eq(events.id, eventId as string), notBlocked(me, events.ownerId)));
  if (!e || e.status !== "approved" || e.startsAt > new Date()) return null;
  const found = { id: e.id, hostId: e.ownerId, host: e.ownerId === me, ended: e.endsAt < new Date(), checked: !!e.at };
  if (found.host || e.at) return found;
  if (e.state !== "going") return null;
  const [door] = await db.select({ n: count() }).from(going).where(and(eq(going.eventId, e.id), isNotNull(going.checkedInAt)));
  return door!.n ? null : found;
}

export async function memoriesOf(eventId: string, me: string): Promise<Memory[]> {
  const rows = await db.select({ id: memories.id, url: photos.url, thumb: photos.thumbUrl, by: person }).from(memories).innerJoin(photos, eq(photos.id, memories.photoId)).innerJoin(user, eq(user.id, memories.userId))
    .where(and(eq(memories.eventId, eventId), notBlocked(me, user.id))).orderBy(asc(memories.createdAt)).limit(200);
  return rows.map((r) => ({ ...r, mine: r.by.id === me }));
}
/** A rating counts only from someone the host checked in at the door. */
const fromGuest = sql`exists (select 1 from ${going} where ${going.eventId} = ${ratings.eventId} and ${going.userId} = ${ratings.userId} and ${going.checkedInAt} is not null)`;
export async function scoreOf(hostId: string): Promise<Score | null> {
  const [r] = await db.select({ average: avg(ratings.stars).mapWith(Number), count: count() }).from(ratings).where(and(eq(ratings.hostId, hostId), fromGuest));
  return r?.count ? { average: Math.round(r.average * 10) / 10, count: r.count } : null;
}
export async function reviewsOf(hostId: string, me: string): Promise<Review[]> {
  const rows = await db.select({ id: ratings.id, stars: ratings.stars, body: ratings.body, by: user.name, at: ratings.createdAt }).from(ratings).innerJoin(user, eq(user.id, ratings.userId))
    .where(and(eq(ratings.hostId, hostId), fromGuest, notBlocked(me, user.id))).orderBy(desc(ratings.createdAt)).limit(30);
  return rows.map((r) => ({ ...r, at: r.at.toISOString() }));
}
export async function myRating(eventId: string, me: string) {
  const [r] = await db.select({ stars: ratings.stars, body: ratings.body }).from(ratings).where(and(eq(ratings.eventId, eventId), eq(ratings.userId, me)));
  return r ?? null;
}

/** How often someone picked each kind of event in the past year; going counts double. */
export async function taste(me: string): Promise<Record<string, number>> {
  const year = sql`now() - interval '1 year'`;
  const [a, b] = await Promise.all([
    db.select({ c: events.category, n: count() }).from(interests).innerJoin(events, eq(events.id, interests.eventId)).where(and(eq(interests.userId, me), gt(interests.createdAt, year))).groupBy(events.category),
    db.select({ c: events.category, n: count() }).from(going).innerJoin(events, eq(events.id, going.eventId)).where(and(eq(going.userId, me), gt(going.createdAt, year))).groupBy(events.category),
  ]);
  const out: Record<string, number> = {};
  for (const r of a) out[r.c] = (out[r.c] ?? 0) + r.n;
  for (const r of b) out[r.c] = (out[r.c] ?? 0) + 2 * r.n;
  return out;
}
