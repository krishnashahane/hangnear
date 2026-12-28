import "server-only";
import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { events, linkAnswers, linkAsks, photos, user } from "@/db/schema";
import type { LinkAsk } from "./types";

export const isCode = (v: unknown): v is string => typeof v === "string" && /^[\w-]{24}$/.test(v);

/** What someone with the link sees: the event, which is public anyway, and the first name of whoever made the link. */
export const askByCode = cache(async (code: unknown) => {
  if (!isCode(code)) return null;
  const [r] = await db.select({
    id: linkAsks.id, from: user.name, fromId: linkAsks.fromId, eventId: events.id, title: events.title, details: events.details, venue: events.venue, city: events.city, tz: events.tz,
    startsAt: events.startsAt, endsAt: events.endsAt, price: events.price, currency: events.currency, photo: photos.url, audience: events.audience,
    yes: sql<number>`(select count(*)::int from ${linkAnswers} where ${linkAnswers.askId} = ${linkAsks.id} and ${linkAnswers.answer} = 'yes')`,
  }).from(linkAsks).innerJoin(events, eq(events.id, linkAsks.eventId)).innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, linkAsks.fromId))
    .where(and(eq(linkAsks.code, code), eq(events.status, "approved"), gt(events.endsAt, new Date())));
  return r ? { ...r, from: r.from.split(/\s+/)[0]!, startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString() } : null;
});

/** The link this person made for an event, with the answers so far. Only they see the names. */
export async function linkFor(eventId: string, me: string): Promise<LinkAsk | null> {
  const [r] = await db.select({ id: linkAsks.id, code: linkAsks.code }).from(linkAsks).where(and(eq(linkAsks.eventId, eventId), eq(linkAsks.fromId, me)));
  if (!r) return null;
  const answers = await db.select({ id: linkAnswers.id, name: linkAnswers.name, answer: linkAnswers.answer }).from(linkAnswers).where(eq(linkAnswers.askId, r.id)).orderBy(asc(linkAnswers.createdAt)).limit(100);
  return { code: r.code, answers };
}
export const answersTo = async (askId: string) => (await db.select({ n: count() }).from(linkAnswers).where(eq(linkAnswers.askId, askId)))[0]!.n;
