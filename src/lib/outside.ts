import "server-only";
import { and, eq, inArray, like, lt, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { answers, spots } from "@/db/schema";
import { GEOCODER, SITE, WIKI } from "./env";
import { fold } from "./fold";
import { km } from "./geo";
import { allow } from "./limit";
import { bestAddress, bestVenue, type Found, type Pin, shorter } from "./match";
import { placeById, placesNear } from "./places";
import { isPoi, learnPois, poiById, poisNear } from "./pois";
import { split } from "./search";
import { WONDERS } from "./wonders";
import type { Address, CategoryId, Place, Point } from "./types";

const DAYS = 86_400_000;
async function ask(url: string): Promise<unknown> {
  const r = await fetch(url, { headers: { "User-Agent": `hangnear/1.0 (${SITE})`, Accept: "application/json" }, signal: AbortSignal.timeout(6000), cache: "no-store", redirect: "error" });
  if (!r.ok) throw new Error(`outside service ${r.status}`);
  return r.json();
}
const remember = (key: string, value: unknown) => db.insert(answers).values({ key, value }).onConflictDoUpdate({ target: answers.key, set: { value, fetchedAt: sql`now()` } });
const recall = async (key: string) => (await db.select().from(answers).where(eq(answers.key, key)))[0];

/* Famous places, from Wikipedia. The kind of place is read from its one-line description; organisations, events and districts are left out. */
const KINDS: [RegExp, string, CategoryId[]][] = [
  [/\b(museum|gallery)\b/, "Museum", ["culture"]], [/\b(botanical garden|garden|gardens)\b/, "Garden", ["outdoors"]], [/\bnational park\b/, "National park", ["outdoors"]], [/\bpark\b(?! and ride)/, "Park", ["outdoors"]],
  [/\b(opera house|theatre|theater|concert hall|cinema|music venue|arts cent)/, "Arts venue", ["culture", "music"]], [/\b(zoo|aquarium|safari)\b/, "Zoo", ["outdoors"]],
  [/\b(market|bazaar|souq|souk|shopping (street|mall|cent))/, "Market", ["markets", "food"]], [/\b(beach|bay|island|islet|lagoon)\b/, "By the sea", ["outdoors"]], [/\b(lake|waterfall|falls|river|canal|channel|strait|reservoir|glacier)\b/, "Water", ["outdoors"]],
  [/\b(mountain|mountains|hill|peak|volcano|valley|canyon|cave|forest|nature reserve|trail|viewpoint)\b/, "Nature", ["outdoors", "fitness"]],
  [/\b(cathedral|church|basilica|chapel|abbey|monastery|mosque|temple|shrine|synagogue|gurdwara|pagoda|stupa|mausoleum|tomb|cemetery)\b/, "Sacred place", ["culture"]],
  [/\b(castle|palace|fort|fortress|citadel|ruins|archaeological|monument|memorial|statue|arch|obelisk|landmark|historic (house|building|site)|lighthouse)\b/, "Landmark", ["culture"]],
  [/\b(stadium|arena|sports (venue|cent)|racecourse|velodrome|circuit)\b/, "Stadium", ["fitness"]], [/\b(library)\b/, "Library", ["learning", "culture"]],
  [/\b(square|plaza|promenade|boulevard|street|avenue|bridge|pier|boardwalk|tower|skyscraper|observation|cable car|building)\b/, "Landmark", ["culture"]],
];
const NOT = /\b(compan|corporation|organi[sz]ation|agency|bank|university|college|school|institute|academy|airline|broadcaster|newspaper|team|club|party|parliament|legislat|government|court|ministry|embassy|attack|bombing|battle|massacre|shooting|disaster|accident|crash|war|riot|tournament|championship|festival|person|politician|station|airport|airbase|hospital|prison|district|suburb|neighbou?rhood|municipality|commune|county|province|department|town|village|capital|settlement|landfill|base)\b/;
export function kindOf(description: string | undefined) {
  const d = (description ?? "").toLowerCase();
  const hit = KINDS.map((k) => ({ k, at: d.search(k[0]) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0];
  const no = d.split(/ (?:in|of|on|near|at|between) /)[0]!.search(NOT);
  return hit && (no < 0 || (hit.at < no && !/\b(attack|bombing|battle|disaster|accident|crash|massacre|shooting)\b/.test(d))) ? { kind: hit.k[1], tags: hit.k[2] } : null;
}

type Page = { pageid: number; title: string; description?: string; pageimage?: string; thumbnail?: { source: string }; coordinates?: { lat: number; lon: number }[]; extract?: string };
const picture = (u: string | undefined) => { try { const x = new URL(u!); return x.protocol === "https:" && /^(upload|thumb)\.wikimedia\.org$/.test(x.hostname) ? x.origin + x.pathname : null; } catch { return null; } };

/** One question covers a square of about 11 km, shared by everyone who looks there. */
const cell = (p: Point) => ({ lat: Math.round(p.lat * 10) / 10, lng: Math.round(p.lng * 10) / 10 });
const cellKey = (c: Point) => `near:2:${c.lat.toFixed(1)},${c.lng.toFixed(1)}`;

const toPlace = (s: typeof spots.$inferSelect): Place => {
  const k = kindOf(s.kind);
  return { id: s.id, name: s.name, area: "", kind: s.kind.replace(/^./, (c) => c.toUpperCase()), about: s.about ?? "", lat: s.lat, lng: s.lng, tags: k?.tags ?? [], color: "#7a6f66", thumb: s.thumb, image: s.image ?? s.thumb,
    ...(s.author ? { credit: { author: s.author, license: s.license ?? "See source", licenseUrl: s.licenseUrl ?? "", source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(s.file)}` } } : {}),
    article: `https://en.wikipedia.org/?curid=${s.id.slice(1)}` };
};

const wiki = (more: Record<string, string>) => { const u = new URL(WIKI); u.search = String(new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...more })); return u.href; };
const CARD = { prop: "pageimages|description|coordinates", piprop: "thumbnail|name", pithumbsize: "330", pilimit: "50", pilicense: "free", colimit: "50" };
type Card = Pick<typeof spots.$inferSelect, "id" | "name" | "kind" | "lat" | "lng" | "thumb" | "file">;
/** Articles that have a free photo, a description and a spot on the map. */
const cards = (pages: Page[]): Card[] => [...new Map(pages.flatMap((x) => {
  const thumb = picture(x.thumbnail?.source), at = x.coordinates?.[0];
  return thumb && at && x.pageimage && x.description ? [[x.pageid, { id: `w${x.pageid}`, name: x.title.replace(/ \([^)]*\)$/, "").slice(0, 120), kind: x.description.slice(0, 160), lat: at.lat, lng: at.lon, thumb, file: x.pageimage }] as const] : [];
})).values()];
const keep = async (found: Card[]) => { if (found.length) await db.insert(spots).values(found).onConflictDoUpdate({ target: spots.id, set: { name: sql`excluded.name`, kind: sql`excluded.kind`, lat: sql`excluded.lat`, lng: sql`excluded.lng` } }); };

/** Famous places from every part of the world. Never waits for Wikipedia. */
export const wonders = cache(async (): Promise<Place[]> => {
  const ids = ((await recall("wonders:1"))?.value ?? []) as string[];
  const at = new Map((ids.length ? await db.select().from(spots).where(inArray(spots.id, ids)) : []).map((r) => [r.id, r]));
  return ids.flatMap((id) => (at.has(id) ? [toPlace(at.get(id)!)] : []));
});
export async function learnWonders() {
  const old = await recall("wonders:1");
  if ((old && Date.now() - old.fetchedAt.getTime() < 45 * DAYS) || !(await allow("wonders", "all", 4, 3600))) return;
  try {
    const parts = Array.from({ length: Math.ceil(WONDERS.length / 50) }, (_, i) => WONDERS.slice(i * 50, i * 50 + 50));
    const pages = (await Promise.all(parts.map((p) => ask(wiki({ titles: p.join("|"), redirects: "1", ...CARD }))))).flatMap((j) => (j as { query?: { pages?: Page[] } }).query?.pages ?? []);
    const place = new Map(WONDERS.map((x, i) => [x, i])), found = cards(pages.sort((a, b) => (place.get(a.title) ?? 99) - (place.get(b.title) ?? 99)));
    if (!found.length) return;
    await keep(found);
    await remember("wonders:1", found.map((f) => f.id));
  } catch (e) { console.warn("famous places lookup failed:", e instanceof Error ? e.message : "unknown"); }
}

/** What we already know near here. Never waits for an outside service. */
export async function knownNear(p: Point): Promise<{ places: Place[]; fresh: boolean }> {
  const row = await recall(cellKey(cell(p)));
  if (!row) return { places: [], fresh: false };
  const ids = row.value as string[];
  const rows = ids.length ? await db.select().from(spots).where(inArray(spots.id, ids)) : [];
  const at = new Map(rows.map((r) => [r.id, r]));
  return { places: ids.flatMap((id) => (at.has(id) ? [toPlace(at.get(id)!)] : [])), fresh: Date.now() - row.fetchedAt.getTime() < 45 * DAYS };
}

/** Places written up by hand come first; the same place from Wikipedia is left out. */
export async function placesAround(p: Point) {
  const own = placesNear(p, 40), names = new Set(own.map((x) => x.name.toLowerCase()));
  const [known, map] = await Promise.all([knownNear(p), poisNear(p)]);
  const more = (list: Place[], max: number) => list.filter((x) => !names.has(x.name.toLowerCase()) && names.add(x.name.toLowerCase())).slice(0, max);
  return { places: [...own, ...more(known.places, 60), ...more(map.monuments, 12), ...more(map.bars, 40)], fresh: known.fresh && map.fresh };
}

/** Famous places anywhere by name. It asks Wikipedia, so it only runs when someone presses the button. Null means it's busy. */
export async function famousNamed(query: string): Promise<Place[] | null> {
  const q = split(query).slice(0, 8).join(" ").slice(0, 80);
  if (q.length < 3) return [];
  const key = `find:w1:${q}`, old = await recall(key);
  let ids = old && Date.now() - old.fetchedAt.getTime() < 30 * DAYS ? old.value as string[] : null;
  if (!ids) {
    if (!(await allow("wiki", "all", 60, 60)) || !(await allow("wiki-day", "all", 2000, 86_400))) return null;
    try {
      // Only letters and digits get here, so nothing typed can act as one of Wikipedia's search commands.
      const j = await ask(wiki({ generator: "search", gsrsearch: q, gsrlimit: "30", gsrnamespace: "0", ...CARD })) as { error?: unknown; query?: { pages?: (Page & { index: number })[] } };
      if (j.error) throw new Error("wikipedia refused");
      const found = cards((j.query?.pages ?? []).sort((a, b) => a.index - b.index).filter((x) => kindOf(x.description))).slice(0, 12);
      await keep(found);
      await remember(key, ids = found.map((x) => x.id));
    } catch (e) { console.warn("place search failed:", e instanceof Error ? e.message : "unknown"); return null; }
  }
  const at = new Map((ids.length ? await db.select().from(spots).where(inArray(spots.id, ids)) : []).map((x) => [x.id, x]));
  return ids.flatMap((id) => (at.has(id) ? [toPlace(at.get(id)!)] : []));
}
/** Places we already know anywhere whose name has every word. */
export async function knownNamed(words: string[]): Promise<Place[]> {
  if (!words.some((w) => w.length > 2)) return [];
  const rows = await db.select().from(spots).where(and(...words.slice(0, 8).map((w) => like(sql`lower(${spots.name})`, `%${w.replace(/[\\%_]/g, "\\$&")}%`)))).limit(60);
  return rows.map(toPlace);
}

/** Learns what is near here, if nobody has looked yet. A failure is quiet: the next visit tries again. */
export const learnNear = (p: Point) => Promise.all([learnFamous(p), learnPois(p)]);
async function learnFamous(p: Point) {
  const c = cell(p), key = cellKey(c);
  const old = await recall(key);
  if (old && Date.now() - old.fetchedAt.getTime() < 45 * DAYS) return;
  if (!(await allow("wiki", "all", 60, 60)) || !(await allow("wiki-day", "all", 2000, 86_400))) return;
  try {
    // Once for whatever is best known here, and once more just for monuments, which offices and stations would crowd out.
    const look = async (words: string) => {
      const j = await ask(wiki({ generator: "search", gsrsearch: `nearcoord:15km,${c.lat},${c.lng}${words}`, gsrsort: "incoming_links_desc", gsrlimit: "50", gsrnamespace: "0", ...CARD })) as { error?: unknown; query?: { pages?: (Page & { index: number })[] } };
      if (j.error) throw new Error("wikipedia refused");
      return (j.query?.pages ?? []).sort((a, b) => a.index - b.index).filter((x) => kindOf(x.description));
    };
    const [all, monuments] = await Promise.all([look(""), look(" (monument OR fort OR castle OR palace OR temple OR memorial OR tomb OR statue)")]);
    const found = cards([...all.slice(0, 40), ...monuments, ...all.slice(40)]);
    await keep(found);
    await remember(key, found.map((f) => f.id));
  } catch (e) { console.warn("places lookup failed:", e instanceof Error ? e.message : "unknown"); }
}

const plain = (html: string | undefined) => (html ?? "").replace(/<[^>]*>/g, "").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** A Wikipedia place just as we have it, without asking Wikipedia. */
export const storedPlace = cache(async (id: string): Promise<Place | null> => {
  const own = placeById(id) ?? await poiById(id);
  if (own || !/^w\d{1,10}$/.test(id)) return own;
  const [s] = await db.select().from(spots).where(eq(spots.id, id));
  return s ? toPlace(s) : null;
});

/** One Wikipedia place, with its text and the photo's author and licence filled in the first time it is opened. */
const spotById = cache(async (id: string): Promise<Place | null> => {
  if (!/^w\d{1,10}$/.test(id)) return null;
  const [s] = await db.select().from(spots).where(eq(spots.id, id));
  if (!s) return null;
  if (s.author || !(await allow("wiki", "all", 60, 60))) return toPlace(s);
  try {
    const q = (more: Record<string, string>) => { const u = new URL(WIKI); u.search = String(new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...more })); return ask(u.href); };
    const [page, file] = await Promise.all([
      q({ pageids: id.slice(1), prop: "extracts|pageimages", exintro: "1", explaintext: "1", exsentences: "3", piprop: "thumbnail", pithumbsize: "960", pilicense: "free" }),
      q({ titles: `File:${s.file}`, prop: "imageinfo", iiprop: "extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl" }),
    ]) as [{ query?: { pages?: Page[] } }, { query?: { pages?: { imageinfo?: { extmetadata?: Record<string, { value: string }> }[] }[] } }];
    const p = page.query?.pages?.[0], m = file.query?.pages?.[0]?.imageinfo?.[0]?.extmetadata;
    const link = m?.LicenseUrl?.value ?? "";
    const set = { about: (p?.extract ?? "").slice(0, 900), image: picture(p?.thumbnail?.source) ?? s.thumb, author: plain(m?.Artist?.value).slice(0, 120) || "Unknown author", license: plain(m?.LicenseShortName?.value).slice(0, 60) || "See source", licenseUrl: /^https?:\/\/(creativecommons\.org|artlibre\.org|www\.gnu\.org)\//.test(link) ? link.replace(/^http:/, "https:") : "" };
    await db.update(spots).set(set).where(eq(spots.id, id));
    return toPlace({ ...s, ...set });
  } catch { return toPlace(s); }
});
/** Any place with a page: written up by hand, learned from Wikipedia, or on the map. */
export const findPlace = async (id: string): Promise<Place | null> => placeById(id) ?? (isPoi(id) ? poiById(id) : spotById(id));

/** Everything the address service knows for some words, best first. Answers are remembered, so nobody has to ask twice. */
async function search(query: string, near: Point | null): Promise<Found[] | null> {
  const q = query.replace(/[\s\p{C}]+/gu, " ").trim().slice(0, 200);
  if (q.length < 3) return [];
  const c = near && cell(near);
  const key = `find:2:${fold(q)}@${c ? `${c.lat},${c.lng}` : ""}`;
  const old = await recall(key);
  if (old && Date.now() - old.fetchedAt.getTime() < 30 * DAYS) return old.value as Found[];
  if (!(await allow("geocoder", "all", 60, 60)) || !(await allow("geocoder-day", "all", 5000, 86_400))) return null;
  await db.delete(answers).where(and(like(answers.key, "find:%"), lt(answers.fetchedAt, sql`now() - interval '30 days'`))); // keeps the store small
  try {
    const u = new URL(`${GEOCODER}/api/`);
    u.search = String(new URLSearchParams({ q, limit: "10", lang: "en", ...(c ? { lat: String(c.lat), lon: String(c.lng) } : {}) }));
    // The free service sometimes refuses quick searches in a row. One more try a moment later usually works.
    const j = await ask(u.href).catch(async () => { await new Promise((r) => setTimeout(r, 1200)); return ask(u.href); }) as { features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, string> }[] };
    const out = (j.features ?? []).flatMap((f): Found[] => {
      const p = f.properties ?? {}, [lng, lat] = f.geometry?.coordinates ?? [];
      if (typeof lat !== "number" || typeof lng !== "number") return [];
      const street = [p.housenumber, p.street].filter(Boolean).join(" ");
      const name = String(p.name || street || p.city || "").slice(0, 80);
      const sub = [...new Set([p.name ? street : "", p.locality, p.district, p.city, p.state, p.country])].filter((x) => x && x !== name).join(", ").slice(0, 160);
      const size = p.type === "house" || (!p.type && p.housenumber) ? "spot" : p.type === "street" ? "street" : "area";
      return name ? [{ name, sub, lat, lng, size }] : [];
    });
    if (near) out.sort((a, b) => Number(km(a, near) > 60) - Number(km(b, near) > 60));
    await remember(key, out);
    return out;
  } catch { return null; }
}

/** Finds a street, address or venue anywhere, for a list to choose from. */
export async function findAddress(query: string, near: Point | null): Promise<Address[] | null> {
  const found = await search(query.slice(0, 120), near), seen = new Set<string>();
  return found && found.flatMap(({ name, sub, lat, lng }) => (seen.has(name + sub) ? [] : (seen.add(name + sub), [{ name, sub, lat, lng }]))).slice(0, 8);
}

/** Works out where an event's pin belongs from its venue and address. Null means the service is busy; "none" that nothing fits. */
export async function findPin(venue: string, address: string, near: Point | null): Promise<Pin | "none" | null> {
  let at: Found | null = null, busy = false;
  if (address.trim().length > 2) for (const part of shorter(address)) {
    const found = await search(part, near);
    if (!found) busy = true;
    at = found && bestAddress(part, found, near);
    if (at) break;
  }
  if (venue.trim().length > 2) for (const q of at ? [`${venue}, ${at.name}`, venue] : [venue]) {
    const found = await search(q, at ?? near);
    if (!found) busy = true;
    const it = found && bestVenue(venue, found, at, near);
    if (it) return { lat: it.lat, lng: it.lng, name: it.name, sub: it.sub, how: "venue" };
  }
  if (at) return { lat: at.lat, lng: at.lng, name: at.name, sub: at.sub, how: at.size === "area" ? "area" : "address" };
  return busy ? null : "none"; // while it is busy we can't say that nothing fits
}
