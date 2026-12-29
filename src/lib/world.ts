import "server-only";
import { and, asc, between, desc, eq, inArray, like, or, type SQL, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "@/db";
import { areaNames, areas, countries, states } from "@/db/schema";
import { HOME } from "./env";
import { fold } from "./fold";
import { box, isPoint, km } from "./geo";
import { LABEL, round } from "./spot-key";
import type { Area, Match, Point } from "./types";

/** Narrows a query to the box around a point, on both sides of the date line if need be. */
export const inBox = (lat: Parameters<typeof between>[0], lng: Parameters<typeof between>[0], p: Point, within: number): SQL => {
  const b = box(p, within);
  return and(between(lat, b.south, b.north), or(...b.lng.map(([w, e]) => between(lng, w, e))))!;
};

const fields = { id: areas.id, name: areas.name, lat: areas.lat, lng: areas.lng, tz: areas.tz, cc: areas.cc, state: areas.state, population: areas.population, stateName: states.name, country: countries.name, currency: countries.currency };
const select = () => db.select(fields).from(areas).innerJoin(countries, eq(countries.cc, areas.cc)).leftJoin(states, eq(states.code, areas.state));
type Row = Awaited<ReturnType<typeof select>>[number];
const under = (r: Row) => [...new Set([r.stateName, r.country].filter((x) => x && x !== r.name))].join(", ") || r.country;
const toArea = (r: Row): Area => ({ id: `c${r.id}`, name: r.name, sub: under(r), lat: r.lat, lng: r.lng, tz: r.tz, cc: r.cc, country: r.country, state: r.state, currency: r.currency });

export const areaById = cache(async (id: number): Promise<Area | null> => {
  const [r] = await select().where(eq(areas.id, id));
  return r ? toArea(r) : null;
});

/** The town or city a point belongs to. A big city reaches further than a village, so its suburbs count as the city. */
export const areaAt = cache(async (lat: number, lng: number): Promise<Area> => {
  const p = { lat, lng };
  for (const within of [40, 400]) {
    const rows = await select().where(inBox(areas.lat, areas.lng, p, within))
      .orderBy(sql`power(${areas.lat} - ${lat}, 2) + power((${areas.lng} - ${lng}) * ${Math.cos((lat * Math.PI) / 180)}, 2) - ${areas.population}::float8 / 1e8`).limit(300);
    const score = (r: Row) => km(r, p) - 6 * Math.log10(r.population + 10);
    const best = rows.sort((a, b) => score(a) - score(b))[0];
    if (best) return toArea(best);
  }
  // Open ocean or the poles: still a real spot, on the clock its longitude gives it.
  const h = Math.round(lng / 15);
  return { id: `p${lat},${lng}`, name: "Open water", sub: "Far from any town", lat, lng, tz: h === 0 ? "Etc/GMT" : `Etc/GMT${h > 0 ? "-" : "+"}${Math.abs(h)}`, cc: "XX", country: "International waters", state: null, currency: "USD" };
});

export async function areaFrom(key: string | undefined): Promise<Area | null> {
  if (!key || key.length > 160) return null;
  if (/^c\d{1,9}$/.test(key)) return areaById(Number(key.slice(1)));
  const m = /^p(-?\d{1,2}(?:\.\d{1,5})?),(-?\d{1,3}(?:\.\d{1,5})?)(?:,(.+))?$/.exec(key);
  const p = m && { lat: Number(m[1]), lng: Number(m[2]) };
  if (!isPoint(p)) return null;
  const around = await areaAt(p.lat, p.lng);
  const label = m![3] && LABEL.test(m![3]) ? m![3] : null;
  return { ...around, ...p, id: key, name: label ?? around.name, sub: label && label !== around.name ? `${around.name}, ${around.country}` : around.sub };
}

const biggest = new Map<string, Area>();
async function biggestCity(cc: string | null): Promise<Area | null> {
  const had = biggest.get(cc ?? "");
  if (had) return had;
  const [r] = await select().where(cc ? eq(areas.cc, cc) : undefined).orderBy(desc(areas.population), asc(areas.id)).limit(1);
  if (r) biggest.set(cc ?? "", toArea(r));
  return r ? toArea(r) : null;
}

/** Where this visitor is looking: the place they chose, or a guess at their city from their connection. */
export const currentArea = cache(async (): Promise<Area> => {
  const chosen = await areaFrom((await cookies()).get("area")?.value);
  if (chosen) return chosen;
  const h = await headers();
  const guess = { lat: Number(h.get("x-vercel-ip-latitude") ?? NaN), lng: Number(h.get("x-vercel-ip-longitude") ?? NaN) };
  if (isPoint(guess)) return areaAt(round(guess.lat), round(guess.lng));
  if (isPoint(HOME)) return areaAt(HOME.lat, HOME.lng);
  // Only the country is known, or nothing at all: show its biggest city, and ask.
  const cc = h.get("x-vercel-ip-country") ?? "", biggest = await biggestCity(/^[A-Z]{2}$/.test(cc) ? cc : null) ?? await biggestCity(null);
  return biggest ? { ...biggest, unsure: true } : areaAt(0, 0);
});

const SHORT: Record<string, string> = { usa: "united states", us: "united states", america: "united states", uk: "united kingdom", england: "united kingdom", uae: "united arab emirates" };

/** Matches the start of any name an area goes by, in any language, biggest first. */
export async function searchWorld(query: string): Promise<Match[]> {
  query = query.slice(0, 80).replace(/\p{C}+/gu, " ");
  const typed = fold(query), q = SHORT[typed] ?? typed;
  if (q.length < 2 && !/^[^\x00-\u024f]/.test(q)) return [];
  const [first, ...rest] = query.split(",").map((x) => fold(x)).filter(Boolean).map((x, i) => (i ? SHORT[x] ?? x : x));
  const start = (k: string) => `${k.replace(/[\\%_]/g, "\\$&")}%`;
  const [cs, ss, ids] = await Promise.all([
    db.select().from(countries).where(like(countries.key, start(q))).orderBy(desc(countries.population)).limit(3),
    db.select({ code: states.code, name: states.name, key: states.key, country: countries.name }).from(states).innerJoin(countries, eq(countries.cc, states.cc)).where(like(states.key, start(q))).orderBy(desc(countries.population)).limit(4),
    db.select({ id: areaNames.areaId, exact: sql<boolean>`bool_or(${areaNames.key} = ${first!})` }).from(areaNames)
      .where(like(areaNames.key, start(first!))).groupBy(areaNames.areaId).orderBy(desc(sql`max(${areaNames.weight}) * case when bool_or(${areaNames.key} = ${first!}) then 20 else 1 end`)).limit(rest.length ? 200 : 12),
  ]);
  const rows = ids.length ? await select().where(inArray(areas.id, ids.map((x) => x.id))) : [];
  const order = new Map(ids.map((x, i) => [x.id, i]));
  const towns = rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!).filter((r) => rest.every((w) => fold(`${r.stateName ?? ""} ${r.country} ${r.cc}`).includes(w))).slice(0, 10);
  if (!cs.length && !towns.length && !ss.length && !query.includes(",") && q.includes(" ")) { // "paris france", "london united kingdom", "dubai united arab emirates"
    const words = q.split(" ");
    for (let n = 1; n <= 3 && n < words.length; n++) {
      const found = await searchWorld(`${words.slice(0, -n).join(" ")}, ${words.slice(-n).join(" ")}`);
      if (found.length) return found;
    }
    return [];
  }
  const region = (s: (typeof ss)[number]): Match => ({ type: "state", id: s.code.toLowerCase().replace(".", "/"), name: s.name, sub: `Region of ${s.country}` });
  return [
    ...cs.map((c): Match => ({ type: "country", id: c.cc.toLowerCase(), name: c.name, sub: "Country" })),
    ...ss.filter((s) => s.key === q).map(region),
    ...towns.map((r): Match => ({ type: "city", id: `c${r.id}`, name: r.name, sub: under(r) })),
    ...ss.filter((s) => s.key !== q).map(region),
  ];
}

/* Browsing: continent, country, state, town */
export const allCountries = cache(() => db.select({ cc: countries.cc, name: countries.name, continent: countries.continent, population: countries.population }).from(countries).orderBy(asc(countries.name)));
export const countryBy = cache(async (cc: string) => (/^[a-z]{2}$/i.test(cc) ? (await db.select().from(countries).where(eq(countries.cc, cc.toUpperCase())))[0] ?? null : null));
export const statesIn = (cc: string) => db.select({ code: states.code, name: states.name }).from(states).where(eq(states.cc, cc)).orderBy(asc(states.name));
export const stateBy = cache(async (code: string) => (await db.select().from(states).where(eq(states.code, code)))[0] ?? null);
export const PER_PAGE = 120;
export async function townsIn(cc: string, state: string | null, page: number) {
  const rows = await db.select({ id: areas.id, name: areas.name, population: areas.population }).from(areas)
    .where(and(eq(areas.cc, cc), state ? eq(areas.state, state) : undefined)).orderBy(desc(areas.population), asc(areas.name), asc(areas.id)).limit(PER_PAGE + 1).offset(page * PER_PAGE);
  return { towns: rows.slice(0, PER_PAGE), more: rows.length > PER_PAGE };
}
export const pageNumber = (v: unknown) => (typeof v === "string" && /^\d{1,3}$/.test(v) ? Number(v) : 0);
