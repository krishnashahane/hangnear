import type { Map as MapGL } from "maplibre-gl";
import { wrap } from "@/lib/geo";
import type { Point } from "@/lib/types";

export type Spot = Point & { name: string; sub: string; href?: string };

const LAYERS: [layer: string, reach: number][] = [["poi", 30], ["transportation_name", 40], ["water_name", 200], ["place", 100_000]];

/** Names whatever was tapped, using the words already in the map's own tiles: a venue, else a street, else the neighbourhood or town. */
export function nameSpot(m: MapGL, x: number, y: number): Spot {
  const at = m.unproject([x, y]);
  const sources = Object.entries(m.getStyle().sources).filter(([, s]) => s.type === "vector").map(([id]) => id);
  const best: { layer: string; name: string; d: number; kind: string }[] = [];
  for (const [sourceLayer, reach] of LAYERS) {
    if (m.getZoom() < 13 && sourceLayer !== "place" && sourceLayer !== "water_name") continue;
    let top: (typeof best)[number] | null = null;
    for (const f of sources.flatMap((s) => m.querySourceFeatures(s, { sourceLayer }))) {
      const name = String(f.properties["name:en"] ?? f.properties["name:latin"] ?? f.properties.name ?? "").slice(0, 80);
      const kind = String(f.properties.class ?? "");
      if (!name || (sourceLayer === "place" && m.getZoom() > 9 && /^(country|state|continent)$/.test(kind))) continue;
      const g = f.geometry;
      const lines = g.type === "Point" ? [[g.coordinates]] : g.type === "LineString" || g.type === "MultiPoint" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      let d = Infinity;
      for (const line of lines) {
        let last: { x: number; y: number } | null = null;
        for (const c of line) {
          const p = m.project([c[0]!, c[1]!]);
          const a = last ?? p, len = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
          const t = len ? Math.max(0, Math.min(1, ((x - a.x) * (p.x - a.x) + (y - a.y) * (p.y - a.y)) / len)) : 0;
          d = Math.min(d, Math.hypot(x - a.x - t * (p.x - a.x), y - a.y - t * (p.y - a.y)));
          last = p;
        }
      }
      if (d <= reach && (!top || d < top.d)) top = { layer: sourceLayer, name, d, kind };
    }
    if (top) best.push(top);
  }
  const [first, second] = [best[0], best.find((b) => b.layer === "place" && b.name !== best[0]?.name) ?? best[1]];
  return { lat: +at.lat.toFixed(6), lng: +wrap(at.lng).toFixed(6), name: first?.name ?? "This spot", sub: second?.name ?? `${at.lat.toFixed(4)}, ${wrap(at.lng).toFixed(4)}` };
}
