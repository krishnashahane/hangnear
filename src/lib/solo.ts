import "server-only";
import { and, asc, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { blocks, events, going, solos, user } from "@/db/schema";
import { notBlocked, person } from "./people";
import type { Person } from "./types";

export const SOLO_MAX = 5;
/** The small group this person was put in, or null if they didn't ask for one. Only people in the same group see each other. */
export async function soloGroup(eventId: string, me: string): Promise<Person[] | null> {
  const [mine] = await db.select({ n: solos.n }).from(solos).where(and(eq(solos.eventId, eventId), eq(solos.userId, me)));
  if (!mine) return null;
  return db.select(person).from(solos).innerJoin(user, eq(user.id, solos.userId)).where(and(eq(solos.eventId, eventId), eq(solos.n, mine.n), sql`${solos.userId} <> ${me}`, notBlocked(me, user.id))).orderBy(asc(solos.createdAt));
}

/** Puts someone in the first group with room and nobody they have blocked, or who blocked them. The event row is held, so groups never overfill. */
export async function joinSolo(eventId: string, me: string): Promise<string[] | null> {
  return db.transaction(async (tx) => {
    const [e] = await tx.select({ status: events.status, endsAt: events.endsAt }).from(events).where(eq(events.id, eventId)).for("update");
    const [g] = await tx.select({ state: going.state }).from(going).where(and(eq(going.eventId, eventId), eq(going.userId, me)));
    if (!e || e.status !== "approved" || e.endsAt < new Date() || g?.state !== "going") return null;
    const all = await tx.select({ userId: solos.userId, n: solos.n }).from(solos).where(eq(solos.eventId, eventId)).orderBy(asc(solos.n));
    if (all.some((s) => s.userId === me)) return [];
    const groups = new Map<number, string[]>();
    for (const s of all) groups.set(s.n, [...(groups.get(s.n) ?? []), s.userId]);
    // Asked on the same connection: waiting for a second one while holding the event could get many people stuck at once.
    const apart = new Set((await tx.select({ a: blocks.userId, b: blocks.blockedId }).from(blocks).where(or(eq(blocks.userId, me), eq(blocks.blockedId, me)))).flatMap((x) => [x.a, x.b]));
    let n = 1 + Math.max(0, ...groups.keys()), others: string[] = [];
    for (const [k, people] of groups) if (people.length < SOLO_MAX && !people.some((p) => apart.has(p))) { n = k; others = people; break; }
    await tx.insert(solos).values({ eventId, userId: me, n });
    return others;
  });
}
