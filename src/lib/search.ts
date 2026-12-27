import { addDays, onDay, weekday } from "./time";
import type { CategoryId, EventItem, Place } from "./types";

export type Span = "any" | "today" | "tomorrow" | "week" | "weekend";
export const SPANS: { id: Span; name: string }[] = [
  { id: "any", name: "Any day" }, { id: "today", name: "Today" }, { id: "tomorrow", name: "Tomorrow" },
  { id: "week", name: "Next 7 days" }, { id: "weekend", name: "This weekend" },
];
export type Filter = { words: string[]; span: Span; free: boolean; categories: CategoryId[] };

const WORDS: [CategoryId, string][] = [
  ["food", "food drink eat eating dinner lunch brunch cafe coffee"], ["music", "music gig gigs concert concerts band"],
  ["culture", "art arts culture theatre play museum gallery exhibition monument monuments landmark landmarks"], ["nightlife", "nightlife party parties club clubs dj pub pubs bar bars drinks"],
  ["outdoors", "outdoors outdoor hike hiking trek nature park"], ["fitness", "fitness run running yoga workout sport sports"],
  ["learning", "learning talk talks class classes workshop workshops"], ["markets", "market markets shopping flea bazaar"],
  ["community", "community volunteer volunteering cleanup meetup"],
];
const CATEGORY_WORDS = new Map(WORDS.flatMap(([c, w]) => w.split(" ").map((x) => [x, c] as const)));
const FILLER = new Set("a an and the to do things thing stuff something events event in on at for of near me nearby this what what's whats is happening find show some with my".split(" "));

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

/** Turns "free music this weekend" into filters, keeping anything else as words to match. */
export function understand(query: string): Filter {
  const f: Filter = { words: [], span: "any", free: false, categories: [] };
  for (const w of fold(query).split(/[^\p{L}\p{N}']+/u).filter(Boolean)) {
    if (w === "free") f.free = true;
    else if (w === "today" || w === "tonight") f.span = "today";
    else if (w === "tomorrow") f.span = "tomorrow";
    else if (w === "weekend") f.span = "weekend";
    else if (w === "week") f.span = "week";
    else if (CATEGORY_WORDS.has(w)) { f.categories.push(CATEGORY_WORDS.get(w)!); f.words.push(w); }
    else if (!FILLER.has(w)) f.words.push(w);
  }
  return f;
}

export function daysIn(span: Span, today: string): string[] | null {
  if (span === "any") return null;
  if (span === "today") return [today];
  if (span === "tomorrow") return [addDays(today, 1)];
  if (span === "week") return Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const d = weekday(today);
  if (d === 0) return [today];
  const saturday = addDays(today, 6 - d);
  return [saturday, addDays(saturday, 1)];
}

/** Every word must appear in the text, or name one of the item's categories. */
const matches = (text: string, tags: CategoryId[], words: string[]) => {
  const t = fold(text);
  return words.every((w) => t.includes(w) || (CATEGORY_WORDS.has(w) && tags.includes(CATEGORY_WORDS.get(w)!)));
};

export function findEvents(events: EventItem[], f: Filter, today: string) {
  const days = daysIn(f.span, today);
  return events.filter((e) => (!f.free || e.price === 0)
    && (!days || days.some((d) => onDay(e, d)))
    && matches(`${e.title} ${e.details} ${e.venue} ${e.address} ${e.host}`, [e.category], f.words));
}

/** Somewhere built to be remembered: monuments, forts, palaces, temples. Read from the place's own description. */
export const isMonument = (p: Place) => p.tags.includes("culture") && /\b(monument|memorial|statue|landmark|fort|fortress|fortification|castle|palace|citadel|ruins?|tomb|mausoleum|temple|shrine|mosque|church|cathedral|basilica|abbey|pagoda|stupa|synagogue|gurdwara|arch|obelisk|tower|lighthouse|archaeological|historic)/i.test(p.kind);
export const isBar = (p: Place) => !!p.osm && p.tags.includes("nightlife");

/** A short mix for a row of pictures: places with photos first, then somewhere for a drink. */
export const mixed = (places: Place[], photos: number, bars: number) => [...places.filter((p) => !p.osm).slice(0, photos), ...places.filter(isBar).slice(0, bars)];

export const findPlaces = (places: Place[], f: Filter) =>
  places.filter((p) => matches(`${p.name} ${p.area} ${p.kind} ${p.about}`, p.tags, f.words));

/** This weekend's events, best match first: kinds of thing you usually pick, who you follow, and where friends are going. Empty until we know something about you. */
export function weekendPicks(events: EventItem[], likes: Record<string, number>, followed: Set<string>, withFriends: Record<string, string[]>, today: string) {
  const days = daysIn("weekend", today) ?? [], most = Math.max(1, ...Object.values(likes));
  const score = (e: EventItem) => 3 * (likes[e.category] ?? 0) / most + (followed.has(e.id) ? 2 : 0) + Math.min(2, withFriends[e.id]?.length ?? 0);
  return events.filter((e) => days.some((d) => onDay(e, d))).map((e) => ({ e, s: score(e) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 9).map((x) => x.e);
}
