import data from "@/data/places.json";
import { km } from "./geo";
import type { Place, Point } from "./types";

type Row = Omit<Place, "thumb" | "image" | "credit"> & { city: string; photo: NonNullable<Place["credit"]> };

/** Places written up by hand, with coordinates from Wikipedia and Wikidata. Everywhere else comes from Wikipedia directly. */
export const PLACES = (data as Row[]).map(({ photo, ...p }) => ({ ...p, thumb: `/places/${p.id}-s.webp`, image: `/places/${p.id}.webp`, credit: photo }));
const byId = new Map(PLACES.map((p) => [p.id, p]));
export const placeById = (id: string): Place | null => byId.get(id) ?? null;
export const placesNear = (at: Point, within: number): Place[] => PLACES.filter((p) => km(p, at) <= within);
