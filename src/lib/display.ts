import "server-only";
import { unstable_cache } from "next/cache";
import { after } from "next/server";
import { learnPois, poisNear } from "./pois";

/** Where most of the going out happens in each city. */
const SPOTS = { pune: { lat: 18.5362, lng: 73.8936 }, mumbai: { lat: 19.0596, lng: 72.8295 } };
export type Pub = { id: string; name: string; kind: string; thumb: string; lat: number; lng: number };

const read = unstable_cache(async () => {
  const [pune, mumbai] = await Promise.all([poisNear(SPOTS.pune), poisNear(SPOTS.mumbai)]);
  if (!pune.fresh || !mumbai.fresh) throw new Error("not known yet"); // an empty answer isn't worth keeping
  const few = (list: typeof pune.bars) => list.slice(0, 12).map(({ id, name, kind, thumb, lat, lng }): Pub => ({ id, name, kind, thumb, lat, lng }));
  return { pune: few(pune.bars), mumbai: few(mumbai.bars) };
}, ["landing-pubs-2"], { revalidate: 86_400 });

/** Real pubs and bars of Pune and Mumbai for the front page. None, rather than made-up ones, until they are known. */
export async function pubsOnDisplay(): Promise<{ pune: Pub[]; mumbai: Pub[] }> {
  try { return await read(); } catch {
    after(async () => { await learnPois(SPOTS.pune); await learnPois(SPOTS.mumbai); });
    return { pune: [], mumbai: [] };
  }
}
