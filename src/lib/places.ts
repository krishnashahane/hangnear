import data from "@/data/places.json";
import type { CityId, Place } from "./types";

/** Real public places. Coordinates come from Wikipedia and Wikidata; each photo's author and licence is kept with it. */
export const PLACES = data as Place[];
const byId = new Map(PLACES.map((p) => [p.id, p]));
export const placeById = (id: string) => byId.get(id) ?? null;
export const placesIn = (city: CityId) => PLACES.filter((p) => p.city === city);
export const placePhoto = (id: string) => `/places/${id}.webp`;
export const placeThumb = (id: string) => `/places/${id}-s.webp`;
