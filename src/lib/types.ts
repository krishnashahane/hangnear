export type CityId = "pune" | "mumbai" | "bengaluru" | "delhi";
export type CategoryId = "food" | "nightlife" | "music" | "culture" | "fitness" | "outdoors" | "learning" | "markets" | "community";

export type City = { id: CityId; name: string; lat: number; lng: number };

export type Place = {
  id: string; city: CityId; name: string; area: string; kind: string; about: string;
  lat: number; lng: number; tags: CategoryId[]; website?: string; phone?: string; color: string;
  photo: { author: string; license: string; licenseUrl: string; source: string };
  wikidata: string;
};

/** What anyone may see about an approved event. */
export type EventItem = {
  id: string; city: CityId; category: CategoryId; title: string; details: string;
  placeId: string | null; venue: string; address: string; lat: number; lng: number;
  startsAt: string; endsAt: string; price: number; link: string | null;
  photo: string; thumb: string; color: string; host: string; interested: number;
};

export type EventStatus = "pending" | "approved" | "rejected";
export type MyEvent = EventItem & { status: EventStatus; note: string | null };
export type Result = { ok: true; id?: string } | { ok: false; error: string; field?: string };
export type Point = { lat: number; lng: number };
