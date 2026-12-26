export type CategoryId = "food" | "nightlife" | "music" | "culture" | "fitness" | "outdoors" | "learning" | "markets" | "community";

/** Somewhere on Earth, from a country's capital down to one street corner. */
export type Area = { id: string; name: string; sub: string; lat: number; lng: number; tz: string; cc: string; country: string; state: string | null; currency: string };
export type Match = { type: "country" | "state" | "city"; id: string; name: string; sub: string };
export type Address = { name: string; sub: string; lat: number; lng: number };

export type Place = {
  id: string; name: string; area: string; kind: string; about: string;
  lat: number; lng: number; tags: CategoryId[]; website?: string; phone?: string; color: string;
  thumb: string; image: string;
  credit?: { author: string; license: string; licenseUrl: string; source: string };
  /** The article this came from, if the text is Wikipedia's. */
  article?: string;
};

/** What anyone may see about a public event. */
export type EventItem = {
  id: string; city: string; cc: string; country: string; tz: string; currency: string; category: CategoryId; title: string; details: string;
  placeId: string | null; venue: string; address: string; lat: number; lng: number;
  startsAt: string; endsAt: string; price: number; link: string | null;
  photo: string; thumb: string; color: string; host: string; interested: number;
};

export type EventStatus = "approved" | "rejected";
export type MyEvent = EventItem & { status: EventStatus; note: string | null };
export type Result = { ok: true; id?: string } | { ok: false; error: string; field?: string; stale?: true };
export type Point = { lat: number; lng: number };
