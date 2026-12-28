/** Words for a web address: plain letters and numbers with dashes. */
export const slug = (s: string) => s.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/ø/g, "o").replace(/ł/g, "l").replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");

/** An event's address ends in the start of its id, so two events with one name stay apart and a new title keeps old links working. */
export const eventPath = (e: { id: string; title: string }) => `/events/${slug(e.title) || "event"}-${e.id.replaceAll("-", "").slice(0, 12)}`;
/** The ids an event's address could mean, as the first and last of a range. */
export function eventRange(s: string): [string, string] | null {
  const m = /^(?:[a-z0-9-]{1,61}-)?([0-9a-f]{12})$/.exec(s);
  if (!m) return null;
  const start = `${m[1]!.slice(0, 8)}-${m[1]!.slice(8)}`;
  return [`${start}-0000-0000-000000000000`, `${start}-ffff-ffff-ffffffffffff`];
}

/** Places written up by hand are named by their id already. The rest carry their Wikipedia or OpenStreetMap number. */
export const placePath = (p: { id: string; name: string }) => `/places/${/^[wo]\d+$/.test(p.id) ? `${slug(p.name) || "place"}-${p.id}` : p.id}`;
export const placeId = (s: string) => /^(?:[a-z0-9-]{1,61}-)?(w\d{1,10}|o\d{2,15})$/.exec(s)?.[1] ?? (/^[a-z0-9-]{1,80}$/.test(s) ? s : null);

/** First words of hangnear's own pages, which no city may take. */
export const TAKEN = new Set(["account", "api", "calendar", "checks", "confirm", "credits", "crews", "down", "e", "events", "explore", "forgot", "friends", "home-safe", "map", "notices", "open", "p", "places", "plans", "post", "privacy", "reports", "reset", "search", "security", "signin", "signup", "split", "terms", "tonight", "trip", "u", "vendor", "verify", "vote", "weekly", "world", "your-events"]);

/** For putting data inside a page's script tag, where "<" could end the tag early. */
export const safeJson = (x: unknown) => JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
