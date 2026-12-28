import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { isPoint } from "./geo";
import type { CategoryId, Point } from "./types";

/** How far in the map has to be for pubs and monuments to be on it. */
export const Z = 14;
export const KINDS: Record<string, { kind: string; tile: string; tags: CategoryId[]; color: string }> = {
  pub: { kind: "Pub", tile: "pub", tags: ["nightlife", "food"], color: "#b5670a" },
  bar: { kind: "Bar", tile: "bar", tags: ["nightlife"], color: "#2366b8" },
  nightclub: { kind: "Nightclub", tile: "nightclub", tags: ["nightlife", "music"], color: "#7446c4" },
  biergarten: { kind: "Beer garden", tile: "beer-garden", tags: ["nightlife", "food", "outdoors"], color: "#3f7d20" },
  monument: { kind: "Monument", tile: "monument", tags: ["culture"], color: "#1f7a5c" },
  castle: { kind: "Castle or fort", tile: "castle", tags: ["culture"], color: "#7a6f66" },
  ruins: { kind: "Ruins", tile: "castle", tags: ["culture"], color: "#7a6f66" },
};
export type Poi = { id: string; name: string; kind: string; lat: number; lng: number; /** Which example photo it shows. */ pic?: string };
export const isPoi = (id: string) => /^o\d{2,15}$/.test(id);

/** The block of map squares around a point. Blocks start on even squares, so people nearby share one answer. */
export const block = (p: Point) => {
  const n = 2 ** Z, lat = Math.max(-85, Math.min(85, p.lat)) * Math.PI / 180, even = (v: number) => Math.round(v / 2) * 2;
  return { x: even(Math.floor(((p.lng + 180) / 360) * n)), y: even(Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n)) };
};

/** Everything with a name in one square. */
export function readSquare(data: Uint8Array, x: number, y: number): (Poi & { rank: number })[] {
  const layer = new VectorTile(new PbfReader(data)).layers.poi, out: (Poi & { rank: number })[] = [];
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const f = layer!.feature(i), a = f.properties, kind = String(a.subclass);
    const name = String(a.name_en || a["name:latin"] || a.name || "").replace(/[\s\p{C}]+/gu, " ").trim().slice(0, 80);
    if (!Object.hasOwn(KINDS, kind) || name.length < 2 || !f.id) continue;
    const g = f.toGeoJSON(x, y, Z).geometry, [lng, lat] = g.type === "Point" ? g.coordinates : [], at = { lat: Number(lat), lng: Number(lng) }, id = `o${f.id}`;
    if (lat !== undefined && isPoint(at) && isPoi(id)) out.push({ id, name, kind, lat: Math.round(at.lat * 1e6) / 1e6, lng: Math.round(at.lng * 1e6) / 1e6, rank: Number(a.rank) || 99 });
  }
  return out;
}
