import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { answers } from "@/db/schema";
import { TILES } from "./env";
import { km } from "./geo";
import { allow } from "./limit";
import { block, isPoi, KINDS, type Poi, readSquare, Z } from "./squares";
import type { Place, Point } from "./types";

/*
 * Pubs, bars and monuments anywhere in the world. They come from OpenStreetMap, through the very map tiles hangnear
 * already draws, so they are real, kept up to date by its volunteers, and need no other service.
 */
const SIDE = 5, KEEP = 45 * 86_400_000;
/** The map data adds one digit to each number: 1 for a point, 2 for an outline, 3 for a group. */
const source = (id: string) => { const n = id.slice(1, -1), k = { 1: "node", 2: "way", 3: "relation" }[id.slice(-1)]; return k ? `https://www.openstreetmap.org/${k}/${n}` : "https://www.openstreetmap.org"; };
const toPlace = (p: Poi): Place => {
  const k = KINDS[p.kind]!, pic = `/kinds/${k.tile}.svg`;
  return { id: p.id, name: p.name, area: "", kind: k.kind, about: "", lat: p.lat, lng: p.lng, tags: k.tags, color: k.color, thumb: pic, image: pic, osm: source(p.id) };
};

const keyOf = (b: { x: number; y: number }) => `pois:1:${b.x},${b.y}`;

/** What we already know near here, closest first. Never waits for the map service. */
export async function poisNear(p: Point): Promise<{ bars: Place[]; monuments: Place[]; fresh: boolean }> {
  const [row] = await db.select().from(answers).where(eq(answers.key, keyOf(block(p))));
  const all = ((row?.value ?? []) as Poi[]).filter((x) => KINDS[x.kind]).map(toPlace).sort((a, b) => km(a, p) - km(b, p));
  return { bars: all.filter((x) => x.tags.includes("nightlife")).slice(0, 40), monuments: all.filter((x) => !x.tags.includes("nightlife")).slice(0, 20), fresh: !!row && Date.now() - row.fetchedAt.getTime() < KEEP };
}

export { isPoi };
export async function poiById(id: string): Promise<Place | null> {
  if (!isPoi(id)) return null;
  const [row] = await db.select().from(answers).where(eq(answers.key, `poi:${id}`));
  const p = row?.value as Poi | undefined;
  return p && KINDS[p.kind] ? toPlace(p) : null;
}

const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(7000), cache: "no-store", redirect: "error" });
  if (r.status === 204 || r.status === 404) return null; // open sea has no square
  if (!r.ok) throw new Error(`map data ${r.status}`);
  return r;
};
let listed: { at: number; url: string } | null = null;
/** The address of the newest map data. It changes every week or so. */
async function squares() {
  if (listed && Date.now() - listed.at < 3_600_000) return listed.url;
  const j = await (await get(TILES))?.json() as { tiles?: string[] } | undefined, url = j?.tiles?.[0];
  if (!url || new URL(url).origin !== new URL(TILES).origin) throw new Error("map data list");
  listed = { at: Date.now(), url };
  return url;
}

/** Learns the pubs, bars and monuments around here, if nobody has looked lately. A failure is quiet: the next visit tries again. */
export async function learnPois(p: Point) {
  const b = block(p), key = keyOf(b);
  const [old] = await db.select({ at: answers.fetchedAt }).from(answers).where(eq(answers.key, key));
  if (old && Date.now() - old.at.getTime() < KEEP) return;
  if (!(await allow("tiles", "all", 40, 60)) || !(await allow("tiles-day", "all", 1000, 86_400))) return;
  try {
    const url = await squares(), half = (SIDE - 1) / 2, n = 2 ** Z, found = new Map<string, Poi & { rank: number }>();
    const todo = Array.from({ length: SIDE * SIDE }, (_, i) => ({ x: (b.x + (i % SIDE) - half + n) % n, y: b.y + Math.floor(i / SIDE) - half })).filter((q) => q.y >= 0 && q.y < n);
    let failed = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let q = todo.pop(); q; q = todo.pop()) try {
        const r = await get(url.replace("{z}", String(Z)).replace("{x}", String(q.x)).replace("{y}", String(q.y)));
        if (r) for (const x of readSquare(new Uint8Array(await r.arrayBuffer()), q.x, q.y)) found.set(x.id, x);
      } catch { failed++; }
    }));
    if (failed > 3) return; // too many gaps to keep for weeks
    // The closest and best known of each kind. In a big city there are thousands.
    const score = (x: Poi & { rank: number }) => km(x, p) + Math.min(x.rank, 60) / 20, best = [...found.values()].sort((x, y) => score(x) - score(y));
    const night = (x: Poi) => KINDS[x.kind]!.tags.includes("nightlife"), keep = [...best.filter(night).slice(0, 60), ...best.filter((x) => !night(x)).slice(0, 30)].map(({ id, name, kind, lat, lng }) => ({ id, name, kind, lat, lng }));
    const save = (rows: { key: string; value: unknown }[]) => db.insert(answers).values(rows).onConflictDoUpdate({ target: answers.key, set: { value: sql`excluded.value`, fetchedAt: sql`now()` } });
    if (keep.length) await save(keep.map((x) => ({ key: `poi:${x.id}`, value: x }))); // each has its own page
    await save([{ key, value: keep }]);
  } catch (e) { console.warn("map data lookup failed:", e instanceof Error ? e.message : "unknown"); }
}
