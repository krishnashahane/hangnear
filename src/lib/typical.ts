import data from "@/data/typical.json";

/*
 * Most pubs, bars and monuments on the map have no free photo of their own. They show a real photo of another place of
 * the same kind, and always say so.
 */
type Shot = { id: string; photo: { author: string; license: string; licenseUrl: string; source: string } };
export const TYPICAL = data as Record<string, Shot[]>;

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
/** The photo a place shows: the one it was given, or one picked by its id, so it never changes between pages. */
export function typical(tile: string, id: string, pic?: string): Shot {
  const all = TYPICAL[tile]!;
  return all.find((x) => x.id === pic) ?? all[hash(id) % all.length]!;
}

/** Gives every place in a list a photo that the ones just before and after it don't have. Ones already given stay. */
export function handOut(list: { id: string; tile: string; pic?: string }[]): string[] {
  const out = list.map((x) => (TYPICAL[x.tile]!.some((y) => y.id === x.pic) ? x.pic! : ""));
  return list.map((x, i) => {
    if (out[i]) return out[i]!;
    const all = TYPICAL[x.tile]!, from = hash(x.id) % all.length;
    // How close each photo is used in the list; the farthest wins.
    const gap = (pic: string) => out.reduce((least, y, j) => (y === pic ? Math.min(least, Math.abs(j - i)) : least), Infinity);
    let best = all[from]!.id;
    for (let n = 1; n < all.length; n++) { const y = all[(from + n) % all.length]!.id; if (gap(y) > gap(best)) best = y; }
    return (out[i] = best);
  });
}
