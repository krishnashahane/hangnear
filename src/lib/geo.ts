import type { Point } from "./types";

export function km(a: Point, b: Point) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Keeps a longitude between -180 and 180, so the map can be scrolled round the world. */
export const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;
export const isPoint = (p: unknown): p is Point => {
  const q = p as Point | null;
  return typeof q === "object" && !!q && Number.isFinite(q.lat) && Number.isFinite(q.lng) && Math.abs(q.lat) <= 90 && Math.abs(q.lng) <= 180;
};

/** The box around a point that is sure to hold everything within that distance. Two ranges where it crosses the date line. */
export function box(p: Point, within: number) {
  const dLat = within / 111;
  const south = Math.max(-90, p.lat - dLat), north = Math.min(90, p.lat + dLat);
  const edge = Math.max(Math.abs(south), Math.abs(north));
  const dLng = edge > 89 ? 180 : Math.min(180, dLat / Math.cos((edge * Math.PI) / 180));
  if (dLng >= 180) return { south, north, lng: [[-180, 180]] as [number, number][] };
  const west = p.lng - dLng, east = p.lng + dLng;
  const lng: [number, number][] = west < -180 ? [[-180, east], [west + 360, 180]] : east > 180 ? [[west, 180], [-180, east - 360]] : [[west, east]];
  return { south, north, lng };
}

export const distance = (d: number) => (d < 1 ? `${Math.max(1, Math.round(d * 10)) * 100} m` : d < 10 ? `${d.toFixed(1)} km` : `${Math.round(d)} km`);
export const directions = (p: Point) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
