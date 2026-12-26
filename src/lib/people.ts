import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { blocks, events, follows, friends, going, interests, user } from "@/db/schema";
import type { Follow, Person, Tie } from "./types";

export const person = { id: user.id, name: user.name, verified: user.verifiedHost };

/** True when neither has blocked the other. Works on any column that holds an account id. */
export const notBlocked = (viewerId: string, column: SQL | typeof user.id | typeof events.ownerId) => sql`not exists (
  select 1 from ${blocks} where (${blocks.userId} = ${viewerId} and ${blocks.blockedId} = ${column}) or (${blocks.blockedId} = ${viewerId} and ${blocks.userId} = ${column}))`;

export async function blockedEither(a: string, b: string) {
  const [r] = await db.select({ x: blocks.userId }).from(blocks).where(or(and(eq(blocks.userId, a), eq(blocks.blockedId, b)), and(eq(blocks.userId, b), eq(blocks.blockedId, a)))).limit(1);
  return !!r;
}
export const blockedBy = (id: string): Promise<Person[]> => db.select(person).from(blocks).innerJoin(user, eq(user.id, blocks.blockedId)).where(eq(blocks.userId, id)).orderBy(asc(user.name)).limit(500);

/** The other account's id, whichever of the two asked. */
const other = (me: string) => sql<string>`case when ${friends.askerId} = ${me} then ${friends.otherId} else ${friends.askerId} end`;
const mine = (me: string) => or(eq(friends.askerId, me), eq(friends.otherId, me));

export const friendIds = cache(async (me: string) =>
  (await db.select({ id: other(me) }).from(friends).where(and(mine(me), isNotNull(friends.acceptedAt))).limit(2000)).map((r) => r.id));

export async function circle(me: string): Promise<{ friends: Person[]; asks: Person[]; asked: Person[] }> {
  const rows = await db.select({ ...person, askerId: friends.askerId, since: friends.acceptedAt }).from(friends)
    .innerJoin(user, eq(user.id, other(me))).where(mine(me)).orderBy(asc(user.name)).limit(2000);
  const of = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).map(({ id, name, verified }) => ({ id, name, verified }));
  return { friends: of((r) => !!r.since), asks: of((r) => !r.since && r.askerId !== me), asked: of((r) => !r.since && r.askerId === me) };
}
export async function asksWaiting(me: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(friends).where(and(eq(friends.otherId, me), isNull(friends.acceptedAt)));
  return r?.n ?? 0;
}
export async function tie(me: string, them: string): Promise<Tie> {
  const [r] = await db.select({ askerId: friends.askerId, since: friends.acceptedAt }).from(friends).where(or(and(eq(friends.askerId, me), eq(friends.otherId, them)), and(eq(friends.askerId, them), eq(friends.otherId, me))));
  return !r ? "none" : r.since ? "friends" : r.askerId === me ? "asked" : "asks";
}

/** Friends of friends, those shared by most friends first. Nobody blocked, asked or already a friend. */
export async function suggestions(me: string): Promise<(Person & { shared: number })[]> {
  const close = await friendIds(me);
  if (!close.length) return [];
  const known = (await db.select({ id: other(me) }).from(friends).where(mine(me))).map((r) => r.id);
  const theirs = sql<string>`case when ${inArray(friends.askerId, close)} then ${friends.otherId} else ${friends.askerId} end`;
  const shared = sql<number>`count(*)::int`;
  return db.select({ ...person, shared }).from(friends).innerJoin(user, eq(user.id, theirs))
    .where(and(isNotNull(friends.acceptedAt), sql`(${inArray(friends.askerId, close)}) <> (${inArray(friends.otherId, close)})`, notInArray(user.id, [me, ...known]), notBlocked(me, user.id)))
    .groupBy(user.id).orderBy(sql`${shared} desc`, asc(user.name)).limit(12);
}

/** Which of these addresses belong to people who agreed to be found. Only confirmed addresses count, so nobody can pose as someone. */
export async function findable(me: string, emails: string[]): Promise<Person[]> {
  if (!emails.length) return [];
  return db.select(person).from(user).where(and(inArray(user.email, emails), eq(user.findable, true), eq(user.emailVerified, true), ne(user.id, me), notBlocked(me, user.id))).limit(50);
}

export const someone = cache(async (me: string, id: string): Promise<Person | null> => {
  if (!/^[\w-]{1,64}$/.test(id)) return null;
  const [r] = await db.select(person).from(user).where(and(eq(user.id, id), notBlocked(me, user.id)));
  return r ?? null;
});

export const following = cache((me: string): Promise<Follow[]> =>
  db.select({ kind: follows.kind, target: follows.target, label: follows.label }).from(follows).where(eq(follows.userId, me)).orderBy(asc(follows.label)).limit(500));

/** Friends going to or interested in each event, for friends who share that. */
export async function friendsAt(me: string, eventIds: string[]): Promise<Record<string, string[]>> {
  const close = await friendIds(me);
  if (!close.length || !eventIds.length) return {};
  const [g, i] = await Promise.all([
    db.select({ e: going.eventId, id: user.id, name: user.name }).from(going).innerJoin(user, eq(user.id, going.userId)).where(and(inArray(going.eventId, eventIds), eq(going.state, "going"), inArray(going.userId, close), eq(user.shareActivity, true))),
    db.select({ e: interests.eventId, id: user.id, name: user.name }).from(interests).innerJoin(user, eq(user.id, interests.userId)).where(and(inArray(interests.eventId, eventIds), inArray(interests.userId, close), eq(user.shareActivity, true))),
  ]);
  const seen = new Set<string>(), out: Record<string, string[]> = {};
  for (const r of [...g, ...i]) if (!seen.has(r.e + r.id)) { seen.add(r.e + r.id); (out[r.e] ??= []).push(r.name); }
  return out;
}

export async function privacyOf(me: string) {
  const [r] = await db.select({ shareActivity: user.shareActivity, findable: user.findable }).from(user).where(eq(user.id, me));
  return r ?? { shareActivity: true, findable: false };
}
