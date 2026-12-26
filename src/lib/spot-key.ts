import { wrap } from "./geo";
import type { Point } from "./types";

export const LABEL = /^[^\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069]{1,80}$/;
/** About 100 metres by default: enough for a street, without keeping anyone's exact position. */
export const round = (n: number, places = 3) => Number(n.toFixed(places));
export const spotKey = (p: Point, label?: string, places = 3) => `p${round(p.lat, places)},${round(wrap(p.lng), places)}${label && LABEL.test(label) ? `,${label}` : ""}`;
