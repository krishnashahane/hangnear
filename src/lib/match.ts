import { fold } from "./fold";
import { km } from "./geo";
import type { Address, Point } from "./types";

/** How exact a found address is: a building or venue, a street, or a whole neighbourhood or town. */
export type Found = Address & { size: "spot" | "street" | "area" };
/** Where an event's pin goes. "venue": the venue itself was found. "address": its building or street. "area": only the neighbourhood. */
export type Pin = Point & { name: string; sub: string; how: "venue" | "address" | "area" };

/** Short forms people type, and what the address service calls them. */
const SHORT: Record<string, string> = { mg: "mahatma gandhi", fc: "fergusson college", jm: "jangali maharaj", rd: "road", marg: "road", ave: "avenue", sq: "square", stn: "station" };
const words = (s: string) => fold(s).split(" ").flatMap((w) => (SHORT[w] ?? w).split(" ")).filter(Boolean);
const pairs = (s: string) => { const x = words(s).join(""); return Array.from({ length: Math.max(0, x.length - 1) }, (_, i) => x.slice(i, i + 2)); };

/** 1 when two names are the same whatever their spacing or accents, near 0 when they have little in common. */
export function alike(a: string, b: string) {
  if (words(a).join("") === words(b).join("")) return 1;
  const x = pairs(a), y = pairs(b), left = [...y];
  let same = 0;
  for (const p of x) { const i = left.indexOf(p); if (i >= 0) { left.splice(i, 1); same++; } }
  return x.length + y.length ? (2 * same) / (x.length + y.length) : 0;
}

/** How much of what was typed appears in a result, from 0 to 1. */
function covers(typed: string, f: Found) {
  const have = words(`${f.name} ${f.sub}`), want = words(typed);
  return want.length ? want.filter((w) => have.some((h) => h === w || (w.length > 3 && h.startsWith(w)))).length / want.length : 0;
}

/** The result that best fits a typed address, or nothing when none really does. */
export function bestAddress(typed: string, found: Found[], near: Point | null): Found | null {
  const number = /\d/.test(typed);
  return found.map((f, i) => ({ f, i, fit: covers(typed, f), same: alike(typed, f.name) === 1, far: !!near && km(f, near) > 60 }))
    .filter((x) => x.fit >= 0.6)
    .sort((a, b) => b.fit - a.fit || Number(a.far) - Number(b.far) || Number(b.same) - Number(a.same)
      // "Swargate" on its own means the neighbourhood, not the bus stop named after it.
      || (number ? 0 : Number(b.f.size === "area") - Number(a.f.size === "area")) || a.i - b.i)[0]?.f ?? null;
}

const REACH = { spot: 1, street: 3, area: 6 };
/** The venue itself: its name must really match, and it must be where the address says. */
export function bestVenue(venue: string, found: Found[], at: Found | null, near: Point | null): Found | null {
  const middle = at ?? near;
  return found.map((f) => ({ f, fit: alike(venue, f.name), off: middle ? km(f, middle) : 0 }))
    .filter((x) => x.f.size === "spot" && x.fit >= 0.78 && x.off <= (at ? REACH[at.size] : 40))
    .sort((a, b) => b.fit - a.fit || a.off - b.off)[0]?.f ?? null;
}

/** A long address, then the same with its first parts left out: "Shop 4, Satara Road, Swargate" also tries "Satara Road, Swargate". */
export const shorter = (address: string) => { const p = address.split(",").map((x) => x.trim()).filter(Boolean); return p.slice(0, 3).map((_, i) => p.slice(i).join(", ")); };
