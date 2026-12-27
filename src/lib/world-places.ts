import data from "@/data/world.json";

/** Landmarks for the front page, with photos kept here so it stays quick. */
export const LANDMARKS = data.map((p) => ({ ...p, thumb: `/world/${p.id}.webp` }));
export type Landmark = (typeof LANDMARKS)[number];
