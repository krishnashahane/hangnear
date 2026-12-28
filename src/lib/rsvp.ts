import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, going, user } from "@/db/schema";
import { badgesOf } from "./checks";
import { person } from "./people";
import type { Person, Rsvp } from "./types";

export const newCode = () => randomBytes(18).toString("base64url");


/** Gives free places to whoever has waited longest. The event row is held, so two people can never get the last place. */
export async function moveUp(eventId: string): Promise<string[]> {
  return db.transaction(async (tx) => {
    const [e] = await tx.select({ spots: events.spots, status: events.status, endsAt: events.endsAt, ticketed: events.ticketed }).from(events).where(eq(events.id, eventId)).for("update");
    if (!e || e.ticketed || e.status !== "approved" || e.endsAt < new Date()) return [];
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(going).where(and(eq(going.eventId, eventId), eq(going.state, "going")));
    const free = e.spots === null ? 1000 : e.spots - n!.n;
    if (free <= 0) return [];
    const next = await tx.select({ id: going.userId }).from(going).where(and(eq(going.eventId, eventId), eq(going.state, "waiting"))).orderBy(asc(going.createdAt), asc(going.userId)).limit(free);
    if (!next.length) return [];
    const ids = next.map((x) => x.id);
    await tx.update(going).set({ state: "going" }).where(and(eq(going.eventId, eventId), inArray(going.userId, ids)));
    return ids;
  });
}

/** Joins the event, or its waitlist when it is full. Null if it can't be joined, "badge" if it's for women or students and they haven't been checked. */
export async function join(eventId: string, userId: string): Promise<"going" | "waiting" | "badge" | null> {
  const badges = await badgesOf(userId);
  return db.transaction(async (tx) => {
    const [e] = await tx.select({ spots: events.spots, status: events.status, endsAt: events.endsAt, ticketed: events.ticketed, audience: events.audience }).from(events).where(eq(events.id, eventId)).for("update");
    if (!e || e.ticketed || e.status !== "approved" || e.endsAt < new Date()) return null; // tickets have to be bought
    if (e.audience !== "all" && !badges.has(e.audience)) return "badge";
    const [old] = await tx.select({ state: going.state }).from(going).where(and(eq(going.eventId, eventId), eq(going.userId, userId)));
    if (old) return old.state;
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(going).where(and(eq(going.eventId, eventId), eq(going.state, "going")));
    const state = e.spots !== null && n!.n >= e.spots ? "waiting" as const : "going" as const;
    await tx.insert(going).values({ eventId, userId, state, code: newCode() });
    return state;
  });
}

export async function myRsvp(eventId: string, userId: string): Promise<Rsvp> {
  const [r] = await db.select().from(going).where(and(eq(going.eventId, eventId), eq(going.userId, userId)));
  if (!r) return null;
  const [q] = r.state === "waiting" ? await db.select({ n: sql<number>`count(*)::int` }).from(going)
    .where(and(eq(going.eventId, eventId), eq(going.state, "waiting"), sql`(${going.createdAt}, ${going.userId}) < (select created_at, user_id from going where event_id = ${eventId} and user_id = ${userId})`)) : [];
  return { state: r.state, code: r.code, checkedIn: !!r.checkedInAt, ahead: q?.n ?? 0 };
}

/** The host's guest list. */
export const guests = (eventId: string): Promise<(Person & { state: "going" | "waiting"; checkedIn: boolean })[]> =>
  db.select({ ...person, state: going.state, checkedIn: sql<boolean>`${going.checkedInAt} is not null` }).from(going).innerJoin(user, eq(user.id, going.userId))
    .where(eq(going.eventId, eventId)).orderBy(asc(going.state), asc(going.createdAt)).limit(2000);
/** Whose ticket this is, for the event's own host only. */
export async function byCode(eventId: string, code: string) {
  const [r] = await db.select({ ...person, state: going.state, checkedIn: sql<boolean>`${going.checkedInAt} is not null` }).from(going).innerJoin(user, eq(user.id, going.userId)).where(and(eq(going.eventId, eventId), eq(going.code, code)));
  return r ?? null;
}
