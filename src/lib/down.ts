import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { friends, invites, mutes, user } from "@/db/schema";
import { friendIds, notBlocked, person } from "./people";
import type { Ask, Pal } from "./types";

export const hasMuted = async (me: string, them: string) => (await db.select({ x: mutes.userId }).from(mutes).where(and(eq(mutes.userId, me), eq(mutes.mutedId, them)))).length > 0;

/** Invites sent to me that I may still see: from people who are my friends now, whom I haven't muted. */
const seen = (me: string) => and(eq(invites.toId, me), notBlocked(me, sql`${invites.fromId}`),
  sql`not exists (select 1 from ${mutes} where ${mutes.userId} = ${me} and ${mutes.mutedId} = ${invites.fromId})`,
  sql`exists (select 1 from ${friends} where ${friends.acceptedAt} is not null and ((${friends.askerId} = ${me} and ${friends.otherId} = ${invites.fromId}) or (${friends.otherId} = ${me} and ${friends.askerId} = ${invites.fromId})))`);
const asks = () => db.select({ id: invites.id, eventId: invites.eventId, answer: invites.answer, from: person }).from(invites).innerJoin(user, eq(user.id, invites.fromId));

export const asksFor = async (eventId: string, me: string): Promise<Ask[]> => (await asks().where(and(eq(invites.eventId, eventId), seen(me))).orderBy(asc(invites.createdAt)).limit(20)).map(({ id, from, answer }) => ({ id, from, answer }));
/** By the notice they came with. */
export async function asksByNotice(me: string, keys: string[]) {
  const want = new Set(keys.filter((k) => k.startsWith("down:")));
  if (!want.size) return new Map<string, Ask>();
  const rows = await asks().where(and(seen(me), inArray(invites.eventId, [...want].map((k) => k.split(":")[1]!))));
  return new Map(rows.flatMap((r) => { const k = `down:${r.eventId}:${r.from.id}`; return want.has(k) ? [[k, { id: r.id, from: r.from, answer: r.answer }] as const] : []; }));
}

/** My friends, and what each said if I already asked. Whether someone muted me is never shown. */
export async function palsFor(eventId: string, hostId: string, me: string): Promise<Pal[]> {
  const ids = (await friendIds(me)).filter((x) => x !== hostId);
  if (!ids.length) return [];
  const rows = await db.select({ person, asked: invites.id, answer: invites.answer }).from(user)
    .leftJoin(invites, and(eq(invites.toId, user.id), eq(invites.fromId, me), eq(invites.eventId, eventId)))
    .where(inArray(user.id, ids)).orderBy(asc(user.name)).limit(300);
  return rows.map((r) => ({ person: r.person, ...(r.asked && { answer: r.answer }) }));
}
