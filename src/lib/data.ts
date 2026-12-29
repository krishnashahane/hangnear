import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, like, lt, or, type SQL, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { areas, checks, events, going, interests, photos, reports, user } from "@/db/schema";
import { km } from "./geo";
import { blockedEither, following, notBlocked } from "./people";
import { inBox } from "./world";
import { id as idSchema } from "./validate";
import type { CategoryId, EventItem, MyEvent, Point } from "./types";

const fields = {
  id: events.id, city: events.city, cc: events.cc, country: events.country, tz: events.tz, currency: events.currency, category: events.category, title: events.title, details: events.details,
  placeId: events.placeId, venue: events.venue, address: events.address, lat: events.lat, lng: events.lng,
  startsAt: events.startsAt, endsAt: events.endsAt, price: events.price, link: events.link,
  photo: photos.url, thumb: photos.thumbUrl, color: photos.color, host: user.name, verified: user.verifiedHost, spots: events.spots, ticketed: events.ticketed, seriesId: events.seriesId,
  going: sql<number>`(select count(*)::int from ${going} where ${going.eventId} = ${events.id} and ${going.state} = 'going')`,
  audience: events.audience,
  byVenue: sql<boolean>`exists (select 1 from ${checks} where ${checks.kind} = 'place' and ${checks.state} = 'yes' and ${checks.placeId} = ${events.placeId} and ${checks.userId} = ${events.ownerId})`,
  interested: sql<number>`(select count(*)::int from ${interests} where ${interests.eventId} = ${events.id})`,
  status: events.status, note: events.note, ownerId: events.ownerId, photoId: events.photoId, updatedAt: events.updatedAt,
};

const select = (where: SQL | undefined) => db.select(fields).from(events)
  .innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, events.ownerId)).where(where);
type Row = Awaited<ReturnType<typeof select>>[number];

const toItem = (r: Row): EventItem => ({
  id: r.id, city: r.city, cc: r.cc, country: r.country, tz: r.tz, currency: r.currency, category: r.category as CategoryId, title: r.title, details: r.details,
  placeId: r.placeId, venue: r.venue, address: r.address, lat: r.lat, lng: r.lng,
  startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), price: r.price, link: r.link,
  photo: r.photo, thumb: r.thumb, color: r.color, host: r.host, hostId: r.ownerId, verified: r.verified, interested: r.interested,
  spots: r.spots, ticketed: r.ticketed, going: r.going, seriesId: r.seriesId, audience: r.audience, byVenue: r.byVenue,
});
const toMine = (r: Row): MyEvent => ({ ...toItem(r), status: r.status, note: r.note });

/** Without an account, only hosts the site owner has checked are named, and nobody's account number is sent. */
const guestItem = (e: EventItem): EventItem => ({ ...e, host: e.verified ? e.host : "", hostId: "" });
const show = (me: string | null) => (r: Row) => (me ? toItem(r) : guestItem(toItem(r)));
/** Blocking only means something between two accounts. */
const allowedTo = (me: string | null) => (me ? notBlocked(me, events.ownerId) : undefined);

const upcoming = () => and(eq(events.status, "approved"), gt(events.endsAt, new Date()));

/** How far around the chosen spot counts as nearby. */
export const NEARBY_KM = 50;
export async function eventsNear(at: Point, me: string | null) {
  const rows = await select(and(upcoming(), allowedTo(me), inBox(events.lat, events.lng, at, NEARBY_KM))).orderBy(asc(events.startsAt)).limit(500);
  return rows.map(show(me)).filter((e) => km(e, at) <= NEARBY_KM);
}
export const eventsAtPlace = async (placeId: string, me: string | null) => (await select(and(upcoming(), allowedTo(me), eq(events.placeId, placeId))).orderBy(asc(events.startsAt)).limit(100)).map(show(me));
export const eventsIn = async (cc: string, state: string | null, me: string | null) =>
  (await select(and(upcoming(), allowedTo(me), eq(events.cc, cc), state ? eq(events.state, state) : undefined)).orderBy(asc(events.startsAt)).limit(24)).map(show(me));
/** Upcoming events further away that may fit these words. Host names aren't searched, because guests aren't told them. */
export async function eventsNamed(words: string[], kinds: CategoryId[], me: string | null) {
  const has = (w: string) => { const p = `%${w.replace(/[\\%_]/g, "\\$&")}%`; return or(...[events.title, events.venue, events.address, events.city, events.details].map((c) => like(sql`lower(${c})`, p))); };
  const rows = await select(and(upcoming(), allowedTo(me), or(and(...words.map(has)), kinds.length ? inArray(events.category, kinds) : undefined))).orderBy(asc(events.startsAt)).limit(200);
  return rows.map(show(me));
}
/** Upcoming events in each country, for the world page. */
export const eventCounts = () => db.select({ cc: events.cc, n: count() }).from(events).where(upcoming()).groupBy(events.cc);

export async function savedIds(userId: string) {
  return (await db.select({ id: interests.eventId }).from(interests).where(eq(interests.userId, userId))).map((r) => r.id);
}

/** Public events for anyone; ones that were taken down only for the person who posted them and the site owner. */
export const findEvent = cache(async (id: string, viewerId: string | null, siteOwner: boolean) => {
  if (!idSchema.safeParse(id).success) return null;
  const [r] = await select(eq(events.id, id));
  if (!r) return null;
  const mine = r.ownerId === viewerId;
  if (r.status !== "approved" && !mine && !siteOwner) return null;
  if (viewerId && !mine && !siteOwner && await blockedEither(viewerId, r.ownerId)) return null;
  const all = toMine(mine || siteOwner ? r : { ...r, note: null });
  return { event: viewerId ? all : { ...all, ...guestItem(all) }, mine, photoId: mine ? r.photoId : null, updatedAt: r.updatedAt.toISOString() };
});

/** These public events, soonest first, leaving out any that are gone or blocked. */
export const eventsByIds = async (ids: string[], me: string) => (ids.length ? (await select(and(inArray(events.id, ids), eq(events.status, "approved"), notBlocked(me, events.ownerId))).orderBy(asc(events.startsAt)).limit(20)).map(toItem) : []);

export const myEvents = async (userId: string) => (await select(eq(events.ownerId, userId)).orderBy(desc(events.createdAt))).map(toMine);

export async function savedEvents(userId: string) {
  const rows = await db.select(fields).from(events)
    .innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, events.ownerId))
    .innerJoin(interests, and(eq(interests.eventId, events.id), eq(interests.userId, userId)))
    .where(and(eq(events.status, "approved"), notBlocked(userId, events.ownerId))).orderBy(desc(events.startsAt));
  return rows.map(toItem);
}

export async function openReports() {
  return db.select({ id: reports.id, reason: reports.reason, details: reports.details, eventId: events.id, title: events.title, status: events.status })
    .from(reports).innerJoin(events, eq(events.id, reports.eventId)).where(isNull(reports.resolvedAt)).orderBy(asc(reports.createdAt)).limit(100);
}

export async function reportCount() {
  const [r] = await db.select({ n: count() }).from(reports).where(isNull(reports.resolvedAt));
  return r?.n ?? 0;
}

/** Events this person said they are coming to, soonest first, then past ones. */
export async function goingEvents(userId: string) {
  const rows = await db.select({ ...fields, state: going.state }).from(events)
    .innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, events.ownerId))
    .innerJoin(going, and(eq(going.eventId, events.id), eq(going.userId, userId)))
    .where(and(eq(events.status, "approved"), gt(events.endsAt, new Date()))).orderBy(asc(events.startsAt)).limit(200);
  return rows.map(toItem);
}
export const eventsBy = async (hostId: string, me: string) =>
  (await select(and(upcoming(), eq(events.ownerId, hostId), notBlocked(me, events.ownerId))).orderBy(asc(events.startsAt)).limit(60)).map(toItem);
export const laterInSeries = async (seriesId: string, after: string, me: string | null) =>
  (await select(and(upcoming(), eq(events.seriesId, seriesId), gt(events.startsAt, new Date(after)), allowedTo(me))).orderBy(asc(events.startsAt)).limit(12)).map(show(me));

/** What the hosts, places and towns someone follows have coming up, anywhere in the world. */
export async function followedEvents(me: string) {
  const all = await following(me);
  const of = (k: string) => all.filter((f) => f.kind === k).map((f) => f.target);
  const hosts = of("host"), places = of("place"), towns = of("city").map((x) => Number(x.slice(1))).filter(Number.isInteger);
  const any: SQL[] = [];
  if (hosts.length) any.push(inArray(events.ownerId, hosts));
  if (places.length) any.push(inArray(events.placeId, places));
  if (towns.length) any.push(sql`exists (select 1 from ${areas} where ${inArray(areas.id, towns)} and ${areas.name} = ${events.city} and ${areas.cc} = ${events.cc} and ${areas.state} is not distinct from ${events.state})`);
  if (!any.length) return [];
  return (await select(and(upcoming(), or(...any), notBlocked(me, events.ownerId))).orderBy(asc(events.startsAt)).limit(60)).map(toItem);
}
export async function eventsBetween(at: Point, from: Date, to: Date, me: string | null) {
  const rows = await select(and(upcoming(), allowedTo(me), inBox(events.lat, events.lng, at, NEARBY_KM), lt(events.startsAt, to), gt(events.endsAt, from))).orderBy(asc(events.startsAt)).limit(300);
  return rows.map(show(me)).filter((e) => km(e, at) <= NEARBY_KM);
}
