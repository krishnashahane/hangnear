import "server-only";
import { and, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { homeSafe, user } from "@/db/schema";
import { tell } from "./notices";
import { notBlocked, person } from "./people";
import { clock } from "./time";
import type { SafeTrip } from "./types";

/** How long after the time they set before the friend is told, so a slow lift home doesn't worry anyone. */
export const GRACE_MIN = 10;

const row = { id: homeSafe.id, what: homeSafe.what, tz: homeSafe.tz, dueAt: homeSafe.dueAt, late: sql<boolean>`${homeSafe.lateAt} is not null and ${homeSafe.doneAt} is null`, home: sql<boolean>`${homeSafe.doneAt} is not null`, person };
const toTrip = (r: Omit<SafeTrip, "dueAt"> & { dueAt: Date }): SafeTrip => ({ ...r, dueAt: r.dueAt.toISOString() });

/** Mine that is running, and friends who are counting on me right now or got home in the last day. */
export async function safeTrips(me: string): Promise<{ mine: SafeTrip | null; watching: SafeTrip[] }> {
  const [[mine], watching] = await Promise.all([
    db.select(row).from(homeSafe).innerJoin(user, eq(user.id, homeSafe.friendId)).where(and(eq(homeSafe.userId, me), isNull(homeSafe.doneAt))),
    db.select(row).from(homeSafe).innerJoin(user, eq(user.id, homeSafe.userId)).where(and(eq(homeSafe.friendId, me), notBlocked(me, user.id), or(isNull(homeSafe.doneAt), gt(homeSafe.doneAt, sql`now() - interval '1 day'`)))).orderBy(desc(homeSafe.dueAt)).limit(20),
  ]);
  return { mine: mine ? toTrip(mine) : null, watching: watching.map(toTrip) };
}

/**
 * Runs first on every timer: asks the person when their time is up, then tells their friend. The message is saved before
 * the row is marked, so a crash in between means trying again, never silence. Its key keeps it from being sent twice.
 */
export async function chaseSafe() {
  const open = isNull(homeSafe.doneAt), name = sql<string>`(select u.name from ${user} u where u.id = ${homeSafe.userId})`;
  const [asked, late] = await Promise.all([
    db.select().from(homeSafe).where(and(open, isNull(homeSafe.askedAt), lt(homeSafe.dueAt, sql`now()`))).limit(2000),
    db.select({ id: homeSafe.id, friendId: homeSafe.friendId, what: homeSafe.what, tz: homeSafe.tz, dueAt: homeSafe.dueAt, name }).from(homeSafe).where(and(open, isNull(homeSafe.lateAt), lt(homeSafe.dueAt, sql`now() - make_interval(mins => ${GRACE_MIN})`))).limit(2000),
  ]);
  await tell([
    ...late.map((t) => ({ userId: t.friendId, key: `safe-late:${t.id}:${t.dueAt.getTime()}`, title: `${t.name} hasn't said they're home`, body: `They meant to be home by ${clock(t.dueAt, t.tz)} after ${t.what}. Call or message them now.`, href: "/home-safe" })),
    ...asked.map((t) => ({ userId: t.userId, key: `safe-ask:${t.id}:${t.dueAt.getTime()}`, title: "Are you home?", body: "Tap to say you're home, or take more time. If you don't, we tell your friend.", href: "/home-safe" })),
  ]);
  // Only if the time is still the one just handled: they may have taken more in the meantime.
  for (const t of late) await db.update(homeSafe).set({ lateAt: new Date() }).where(and(eq(homeSafe.id, t.id), eq(homeSafe.dueAt, t.dueAt)));
  for (const t of asked) await db.update(homeSafe).set({ askedAt: new Date() }).where(and(eq(homeSafe.id, t.id), eq(homeSafe.dueAt, t.dueAt)));
  return late.length;
}
/** Kept for a week, then gone. One nobody ever closed goes after a week too. */
export const clearSafe = () => db.delete(homeSafe).where(lt(homeSafe.dueAt, sql`now() - interval '7 days'`));
/** Someone who was watching over others can't any more. Whoever was counting on them has to know that. */
export async function tellUnwatched(friendId: string, only?: string) {
  const left = await db.select({ id: homeSafe.id, userId: homeSafe.userId }).from(homeSafe).where(and(eq(homeSafe.friendId, friendId), isNull(homeSafe.doneAt), only ? eq(homeSafe.userId, only) : undefined));
  await tell(left.map((t) => ({ userId: t.userId, key: `safe-lost:${t.id}`, title: "Pick someone new for Home safe", body: "The friend you chose can't check on you any more, so nobody will be told if you're late.", href: "/home-safe" })));
}
