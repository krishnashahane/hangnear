import "server-only";
import { and, asc, desc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { badges, checks, user } from "@/db/schema";
import { person } from "./people";
import type { Audience, Person } from "./types";

export type CheckKind = (typeof checks.$inferSelect)["kind"];
export const CHECK_KINDS: readonly CheckKind[] = ["host", "place", "women", "students"];
/** Addresses only universities and colleges are given. */
export const isCampus = (email: string) => /@(?:[\w-]+\.)+(?:edu|ac)(?:\.[a-z]{2})?$/i.test(email) && !/@(?:edu|ac)\./i.test(email);

export const badgesOf = cache(async (me: string) => new Set((await db.select({ kind: badges.kind }).from(badges).where(and(eq(badges.userId, me), or(isNull(badges.until), gt(badges.until, new Date()))))).map((b) => b.kind)));
export const fits = async (audience: Audience, me: string) => audience === "all" || (await badgesOf(me)).has(audience);

/** What this person asked to have checked. */
export const myChecks = (me: string) => db.select({ id: checks.id, kind: checks.kind, placeId: checks.placeId, placeName: checks.placeName, state: checks.state }).from(checks).where(eq(checks.userId, me)).orderBy(desc(checks.createdAt)).limit(50);
/** For the site owner: what's waiting, and what was given so it can be taken back. */
export async function allChecks() {
  const row = { id: checks.id, kind: checks.kind, placeId: checks.placeId, placeName: checks.placeName, note: checks.note, state: checks.state, person };
  const [open, given] = await Promise.all([
    db.select(row).from(checks).innerJoin(user, eq(user.id, checks.userId)).where(eq(checks.state, "open")).orderBy(asc(checks.createdAt)).limit(100),
    db.select(row).from(checks).innerJoin(user, eq(user.id, checks.userId)).where(eq(checks.state, "yes")).orderBy(desc(checks.decidedAt)).limit(200),
  ]);
  return { open, given };
}
export const checksWaiting = async () => (await db.select({ n: sql<number>`count(*)::int` }).from(checks).where(eq(checks.state, "open")))[0]!.n;
/** Whoever runs this place, once the site owner has checked. */
export async function runBy(placeId: string): Promise<Person | null> {
  const [r] = await db.select(person).from(checks).innerJoin(user, eq(user.id, checks.userId)).where(and(eq(checks.kind, "place"), eq(checks.placeId, placeId), eq(checks.state, "yes")));
  return r ?? null;
}
export const placesOf = (me: string) => db.select({ id: checks.placeId, name: checks.placeName }).from(checks).where(and(eq(checks.userId, me), eq(checks.kind, "place"), eq(checks.state, "yes"))).orderBy(asc(checks.placeName)).limit(50);
export async function clearChecks() {
  await db.delete(badges).where(lt(badges.until, new Date()));
  await db.delete(checks).where(and(eq(checks.state, "no"), lt(checks.decidedAt, sql`now() - interval '30 days'`)));
}
