export type CategoryId = "food" | "nightlife" | "music" | "culture" | "fitness" | "outdoors" | "learning" | "markets" | "community";

/** Somewhere on Earth, from a country's capital down to one street corner. */
export type Area = { id: string; name: string; sub: string; lat: number; lng: number; tz: string; cc: string; country: string; state: string | null; currency: string; /** Nobody chose it and we couldn't tell, so the app asks. */ unsure?: boolean };
export type Match = { type: "country" | "state" | "city"; id: string; name: string; sub: string };
export type Address = { name: string; sub: string; lat: number; lng: number };

export type Place = {
  id: string; name: string; area: string; kind: string; about: string;
  lat: number; lng: number; tags: CategoryId[]; website?: string; phone?: string; color: string;
  thumb: string; image: string;
  credit?: { author: string; license: string; licenseUrl: string; source: string };
  /** The article this came from, if the text is Wikipedia's. */
  article?: string;
  /** Where OpenStreetMap describes it, if that is all we know. These have an icon in place of a photo. */
  osm?: string;
};

/** A "Down?" someone sent you. */
export type Ask = { id: string; from: Person; answer: "yes" | "no" | null };
/** A friend you could ask along. No answer yet is null; not asked is undefined. */
export type Pal = { person: Person; answer?: "yes" | "no" | null };

/** What anyone may see about a public event. */
export type EventItem = {
  id: string; city: string; cc: string; country: string; tz: string; currency: string; category: CategoryId; title: string; details: string;
  placeId: string | null; venue: string; address: string; lat: number; lng: number;
  startsAt: string; endsAt: string; price: number; link: string | null;
  photo: string; thumb: string; color: string; host: string; hostId: string; verified: boolean; interested: number;
  /** How many can come (null: no limit) and how many are coming. */
  spots: number | null; ticketed: boolean; going: number; seriesId: string | null;
  audience: Audience;
  /** Posted by the people who run the venue, as checked by the site owner. */
  byVenue: boolean;
};
/** Who an event is for. */
export type Audience = "all" | "women" | "students";

export type LinkAsk = { code: string; answers: { id: string; name: string; answer: "yes" | "no" }[] };
export type PlanBrief = { id: string; title: string; startsAt: string; tz: string; on: boolean; people: number };
export type PlanOption = { id: string; name: string; /** Null once it's gone. */ event: EventItem | null; place: Place | null; voters: Person[]; mine: boolean };
export type PlanPage = { id: string; title: string; startsAt: string; tz: string; goal: number; by: Person; mine: boolean; crew: { id: string; name: string } | null; chosen: string | null; over: boolean; options: PlanOption[]; people: { person: Person; out: boolean; voted: boolean }[] };
export type Every = "week" | "fortnight" | "month";
export type CrewBrief = { id: string; name: string; joined: boolean; people: number };
export type CrewPage = { id: string; name: string; every: Every | null; by: Person; mine: boolean; joined: boolean; people: { person: Person; joined: boolean }[]; next: PlanBrief[]; past: PlanBrief[] };
export type SafeTrip = { id: string; what: string; tz: string; dueAt: string; late: boolean; home: boolean; /** The friend watching, or the friend being watched over. */ person: Person };
export type SplitBrief = { id: string; what: string; mine: boolean; by: string; /** In paise: what's still owed to me, or what I still owe. */ left: number };
export type SplitPage = { id: string; what: string; total: number; upi: string; by: Person; mine: boolean; people: { person: Person; amount: number; paid: boolean }[] };

export type EventStatus = "approved" | "hidden" | "rejected";
export type MyEvent = EventItem & { status: EventStatus; note: string | null };
export type Result = { ok: true; id?: string } | { ok: false; error: string; field?: string; stale?: true };
/** Someone else, as shown to a member. Never their email. */
export type Person = { id: string; name: string; verified: boolean };
export type Tie = "none" | "asked" | "asks" | "friends";
export type FollowKind = "host" | "place" | "city";
export type Follow = { kind: FollowKind; target: string; label: string };
export type Rsvp = { state: "going" | "waiting"; code: string; checkedIn: boolean; ahead: number } | null;
export type Notice = { id: string; title: string; body: string; href: string; at: string; unread: boolean; ask?: Ask };
export type Memory = { id: string; url: string; thumb: string; by: Person; mine: boolean };
export type Review = { id: string; stars: number; body: string; by: string; at: string };
export type Score = { average: number; count: number };
export type ChatLine = { id: string; body: string; at: string; person: Person; mine: boolean; reply: { id: string; name: string; body: string } | null; reactions: { emoji: string; n: number; mine: boolean }[] };
/** Part of a chat, oldest first. `more` says older messages exist. */
export type ChatPage = { lines: ChatLine[]; more: boolean; pinned: { id: string; name: string; body: string } | null; people: number };
export type Point = { lat: number; lng: number };
