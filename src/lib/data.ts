import "server-only";
import { and, asc, count, desc, eq, gt, isNull, type SQL, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { events, interests, photos, reports, user } from "@/db/schema";
import { id as idSchema } from "./validate";
import type { CategoryId, CityId, EventItem, MyEvent } from "./types";

const fields = {
  id: events.id, city: events.city, category: events.category, title: events.title, details: events.details,
  placeId: events.placeId, venue: events.venue, address: events.address, lat: events.lat, lng: events.lng,
  startsAt: events.startsAt, endsAt: events.endsAt, price: events.price, link: events.link,
  photo: photos.url, thumb: photos.thumbUrl, color: photos.color, host: user.name,
  interested: sql<number>`(select count(*)::int from ${interests} where ${interests.eventId} = ${events.id})`,
  status: events.status, note: events.note, ownerId: events.ownerId, photoId: events.photoId, updatedAt: events.updatedAt,
};

const select = (where: SQL | undefined) => db.select(fields).from(events)
  .innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, events.ownerId)).where(where);
type Row = Awaited<ReturnType<typeof select>>[number];

const toItem = (r: Row): EventItem => ({
  id: r.id, city: r.city as CityId, category: r.category as CategoryId, title: r.title, details: r.details,
  placeId: r.placeId, venue: r.venue, address: r.address, lat: r.lat, lng: r.lng,
  startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), price: r.price, link: r.link,
  photo: r.photo, thumb: r.thumb, color: r.color, host: r.host, interested: r.interested,
});
const toMine = (r: Row): MyEvent => ({ ...toItem(r), status: r.status, note: r.note });

export async function cityEvents(city: CityId) {
  const rows = await select(and(eq(events.city, city), eq(events.status, "approved"), gt(events.endsAt, new Date())))
    .orderBy(asc(events.startsAt)).limit(500);
  return rows.map(toItem);
}

export async function savedIds(userId: string) {
  return (await db.select({ id: interests.eventId }).from(interests).where(eq(interests.userId, userId))).map((r) => r.id);
}

/** Approved events for anyone; unapproved ones only for the person who posted them and the site owner. */
export const findEvent = cache(async (id: string, viewerId: string | null, siteOwner: boolean) => {
  if (!idSchema.safeParse(id).success) return null;
  const [r] = await select(eq(events.id, id));
  if (!r) return null;
  const mine = r.ownerId === viewerId;
  if (r.status !== "approved" && !mine && !siteOwner) return null;
  return { event: toMine(mine || siteOwner ? r : { ...r, note: null }), mine, photoId: mine ? r.photoId : null, updatedAt: r.updatedAt.toISOString() };
});

export const myEvents = async (userId: string) => (await select(eq(events.ownerId, userId)).orderBy(desc(events.createdAt))).map(toMine);

export async function savedEvents(userId: string) {
  const rows = await db.select(fields).from(events)
    .innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, events.ownerId))
    .innerJoin(interests, and(eq(interests.eventId, events.id), eq(interests.userId, userId)))
    .where(eq(events.status, "approved")).orderBy(desc(events.startsAt));
  return rows.map(toItem);
}

export async function reviewQueue() {
  const rows = await select(eq(events.status, "pending")).orderBy(asc(events.createdAt)).limit(100);
  return rows.map((r) => ({ ...toMine(r), updatedAt: r.updatedAt.toISOString() }));
}

export async function openReports() {
  return db.select({ id: reports.id, reason: reports.reason, details: reports.details, eventId: events.id, title: events.title, status: events.status })
    .from(reports).innerJoin(events, eq(events.id, reports.eventId)).where(isNull(reports.resolvedAt)).orderBy(asc(reports.createdAt)).limit(100);
}

export async function reviewCount() {
  const [[a], [b]] = await Promise.all([
    db.select({ n: count() }).from(events).where(eq(events.status, "pending")),
    db.select({ n: count() }).from(reports).where(isNull(reports.resolvedAt)),
  ]);
  return (a?.n ?? 0) + (b?.n ?? 0);
}
