import type { Point } from "./types";

export function km(a: Point, b: Point) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export const distance = (d: number) => (d < 1 ? `${Math.max(1, Math.round(d * 10)) * 100} m` : d < 10 ? `${d.toFixed(1)} km` : `${Math.round(d)} km`);
export const directions = (p: Point) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
