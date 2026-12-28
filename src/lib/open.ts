import "server-only";
import { and, asc, between, desc, eq, gt, inArray, type SQL, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { areaNames, areas, events, photos, spots, user } from "@/db/schema";
import { km } from "./geo";
import { address, allow } from "./limit";
import { findPlace, storedPlace } from "./outside";
import { PLACES, placeById } from "./places";
import { eventRange, placeId, slug, TAKEN } from "./slug";
import type { Area, CategoryId, Place } from "./types";
import { areaAt, areaById, inBox } from "./world";

/*
 * Everything someone without an account can see. These queries name each public column one by one and never read who is
 * looking, so host names, guests, chat, ratings and photo memories can't slip into a public page.
 */
const fields = {
  id: events.id, title: events.title, details: events.details, category: events.category, venue: events.venue, address: events.address,
  city: events.city, cc: events.cc, country: events.country, tz: events.tz, currency: events.currency, placeId: events.placeId, lat: events.lat, lng: events.lng,
  startsAt: events.startsAt, endsAt: events.endsAt, price: events.price, ticketed: events.ticketed, audience: events.audience, link: events.link, updatedAt: events.updatedAt,
  photo: photos.url, thumb: photos.thumbUrl, color: photos.color,
  /** Only hosts the site owner has checked are named in public. */
  organiser: sql<string | null>`case when ${user.verifiedHost} then ${user.name} end`,
};
const select = (where: SQL | undefined) => db.select(fields).from(events).innerJoin(photos, eq(photos.id, events.photoId)).innerJoin(user, eq(user.id, events.ownerId)).where(and(eq(events.status, "approved"), where));
const toOpen = (r: Awaited<ReturnType<typeof select>>[number]) => ({ ...r, category: r.category as CategoryId, startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString(), updatedAt: r.updatedAt.toISOString() });
export type OpenEvent = ReturnType<typeof toOpen>;
const ahead = () => gt(events.endsAt, new Date());

/** People read a few pages a minute. Something copying the whole site asks for hundreds. */
export const unhurried = cache(async () => { if (!(await allow("browse", await address(), 400, 60))) redirect("/signin?next=/explore"); });

export const openEvent = cache(async (s: string) => {
  const range = eventRange(s);
  const rows = range ? await select(between(events.id, range[0], range[1])).limit(2) : [];
  return rows.length === 1 ? toOpen(rows[0]!) : null;
});
export const openEventById = async (id: string) => { const [r] = await select(eq(events.id, id)); return r ? toOpen(r) : null; };
export const openEventsAt = cache(async (id: string) => (await select(and(ahead(), eq(events.placeId, id))).orderBy(asc(events.startsAt)).limit(30)).map(toOpen));

/** A Wikipedia place gets its text and photo credit the first time it's opened; visitors have a small allowance for that. */
export const openPlace = cache(async (s: string): Promise<Place | null> => {
  const id = placeId(s);
  if (!id) return null;
  const kept = placeById(id) ?? await storedPlace(id);
  return !kept || kept.credit || kept.osm || !(await allow("open-wiki", "all", 10, 60)) ? kept : findPlace(id);
});

/** The biggest city whose name makes this address. */
const cityNamed = cache(async (s: string): Promise<number | null> => {
  if (!s || TAKEN.has(s)) return null;
  const rows = await db.select({ id: areas.id, name: areas.name }).from(areaNames).innerJoin(areas, eq(areas.id, areaNames.areaId))
    .where(inArray(areaNames.key, [s.replaceAll("-", " "), s, s.replaceAll("-", "")])).orderBy(desc(areas.population), asc(areas.id)).limit(200);
  return rows.find((r) => slug(r.name) === s)?.id ?? null;
});
export const cityPath = cache(async (a: Area) => {
  const base = slug(a.name), id = Number(a.id.slice(1));
  return (await cityNamed(base)) === id ? `/${base}` : `/${base || "city"}-${id}`;
});
export const openCity = cache(async (s: string): Promise<Area | null> => {
  if (!/^[a-z0-9-]{1,80}$/.test(s)) return null;
  const named = await cityNamed(s);
  if (named) return areaById(named);
  const id = /-(\d{1,9})$/.exec(s)?.[1];
  return id ? areaById(Number(id)) : null;
});
/** The city something is in, if it's near one at all. */
export const cityOf = async (p: { lat: number; lng: number }) => { const a = await areaAt(p.lat, p.lng); return a.id.startsWith("c") ? a : null; };

const ours = new Map<string, Promise<string | null>>();
/** Our own places never move, so which city each is in is worked out once. */
const cityOfOurs = (p: Place) => { const had = ours.get(p.id); if (had) return had; const c = cityOf(p).then((a) => a?.id ?? null); ours.set(p.id, c); c.catch(() => ours.delete(p.id)); return c; };

export const cityEvents = cache(async (a: Area) => {
  const rows = (await select(and(ahead(), inBox(events.lat, events.lng, a, 60))).orderBy(asc(events.startsAt)).limit(200)).map(toOpen);
  const homes = await Promise.all(rows.map((e) => cityOf(e)));
  return rows.filter((_, i) => homes[i]?.id === a.id).slice(0, 48);
});
/** Places we wrote up ourselves in this city, then famous ones close by that hangnear already knows. */
export const cityPlaces = cache(async (a: Area) => {
  const near = PLACES.filter((p) => km(p, a) < 60), homes = await Promise.all(near.map(cityOfOurs));
  const own: Place[] = near.filter((_, i) => homes[i] === a.id), names = new Set(own.map((p) => p.name.toLowerCase()));
  const more = await db.select().from(spots).where(inBox(spots.lat, spots.lng, a, 12)).limit(60);
  return { own, more: more.filter((s) => !names.has(s.name.toLowerCase())).sort((x, y) => km(x, a) - km(y, a)).slice(0, 12).map((s) => ({ id: s.id, name: s.name, kind: s.kind, thumb: s.thumb })) };
});

/** What search engines are offered: real events still ahead, places with our own text or an event, and cities with either. */
export async function listing() {
  const rows = await db.select({ id: events.id, title: events.title, placeId: events.placeId, lat: events.lat, lng: events.lng, updatedAt: events.updatedAt })
    .from(events).where(and(eq(events.status, "approved"), ahead())).orderBy(asc(events.startsAt)).limit(20_000);
  const cities = new Map<string, { area: Area; changed?: Date }>(), places = new Map<string, { id: string; name: string; changed?: Date }>(PLACES.map((p) => [p.id, { id: p.id, name: p.name }]));
  const later = (a: Date | undefined, b: Date) => (a && a > b ? a : b);
  const spotted = new Map<string, Promise<Area | null>>(); // events share venues, so each spot is looked up once
  for (const e of rows) {
    const at = `${e.lat.toFixed(2)},${e.lng.toFixed(2)}`;
    if (!spotted.has(at)) spotted.set(at, cityOf(e));
    const area = await spotted.get(at)!;
    if (area) cities.set(area.id, { area, changed: later(cities.get(area.id)?.changed, e.updatedAt) });
    if (e.placeId) { const p = places.get(e.placeId) ?? await storedPlace(e.placeId); if (p) places.set(e.placeId, { id: p.id, name: p.name, changed: later(places.get(e.placeId)?.changed, e.updatedAt) }); }
  }
  for (const p of PLACES) { const id = await cityOfOurs(p); if (id && !cities.has(id)) { const area = await areaById(Number(id.slice(1))); if (area) cities.set(id, { area }); } }
  return { events: rows, places: [...places.values()], cities: await Promise.all([...cities.values()].map(async (c) => ({ path: await cityPath(c.area), changed: c.changed }))) };
}
