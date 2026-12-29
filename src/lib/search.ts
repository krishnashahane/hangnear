import { fold } from "./fold";
import { addDays, clock, isDay, onDay, weekday } from "./time";
import type { CategoryId, EventItem, Place } from "./types";

export type Span = "any" | "today" | "tomorrow" | "week" | "weekend";
export const SPANS: { id: Span; name: string }[] = [
  { id: "any", name: "Any day" }, { id: "today", name: "Today" }, { id: "tomorrow", name: "Tomorrow" },
  { id: "week", name: "Next 7 days" }, { id: "weekend", name: "This weekend" },
];
export type Part = "morning" | "afternoon" | "evening";
export type Filter = {
  words: string[]; span: Span; free: boolean; categories: CategoryId[];
  /** Sunday is 0. */ weekday: number | null; date: { month: number; day: number } | null; part: Part | null;
  /** The most it may cost, in the event's own currency. */ max: number | null;
};

/** Words for each kind of thing, in the four languages hangnear speaks. Someone reading Hindi may still type English, so all of them always work. */
const WORDS: [CategoryId, string][] = [
  ["food", "food drink eat eating dinner lunch brunch breakfast cafe cafes coffee restaurant restaurants खाना भोजन कैफे कैफ़े कॉफी जेवण खाणे कॅफे comida comer cena almuerzo cafeteria cafeterias restaurante restaurantes"],
  ["music", "music gig gigs concert concerts band live लाइव लाइव्ह vivo jazz rock singing संगीत गाना गाने कॉन्सर्ट गाणी मैफल musica concierto conciertos banda"],
  ["culture", "art arts culture theatre theater play museum museums gallery galleries exhibition monument monuments landmark landmarks fort forts temple temples कला संस्कृति नाटक संग्रहालय स्मारक किला किले मंदिर संस्कृती संग्रहालये मंदिरे किल्ला किल्ले स्मारके templo templos fuerte fuertes arte cultura teatro museo museos galeria exposicion monumento monumentos"],
  ["nightlife", "nightlife party parties club clubs dj pub pubs bar bars drinks beer cocktail cocktails पब बार पार्टी क्लब fiesta fiestas bares copas cerveza discoteca"],
  ["outdoors", "outdoors outdoor hike hikes hiking trek treks trekking उद्याने nature park parks garden gardens ट्रेक ट्रेकिंग पार्क बाग प्रकृति उद्यान निसर्ग बगीचा naturaleza parque parques senderismo jardin"],
  ["fitness", "fitness run running yoga workout sport sports cricket football cycling योग योगा दौड़ खेल क्रिकेट धावणे खेळ deporte deportes correr futbol"],
  ["learning", "learning learn talk talks class classes workshop workshops course कक्षा कार्यशाला कार्यशाळा सीखना वर्ग शिकणे व्याख्यान taller talleres clase clases curso charla"],
  ["markets", "market markets shopping flea bazaar fair बाज़ार मेला बाजार जत्रा mercado mercados compras feria"],
  ["community", "community volunteer volunteering cleanup meetup meetups समुदाय स्वयंसेवा समाज मिलना स्वयंसेवक comunidad voluntariado"],
];
const list = (s: string) => fold(s).split(" ");
const CATEGORY_WORDS = new Map(WORDS.flatMap(([c, w]) => list(w).map((x) => [x, c] as const)));
const SAME = new Set(list("restaurant restaurants cafe cafes coffee museum museums fort forts temple temples park parks garden gardens cricket football cycling jazz rock beer breakfast"));
/** The English word a place or event is most likely described with. */
const ENGLISH = new Map(["museum संग्रहालय संग्रहालये museo museos", "temple मंदिर मंदिरे templo templos", "fort किला किले किल्ला किल्ले fuerte fuertes castillo", "park पार्क उद्यान उद्याने parque parques", "garden बाग बगीचा jardin", "cafe कैफे कैफ़े कॅफे cafeteria cafeterias", "coffee कॉफी", "restaurant restaurante restaurantes", "pub पब", "bar बार bares", "music संगीत musica", "concert कॉन्सर्ट concierto conciertos", "theatre theater नाटक teatro", "yoga योग योगा", "cricket क्रिकेट", "football futbol", "market बाज़ार बाजार mercado mercados", "party पार्टी fiesta", "beach समुद्रकिनारा playa", "church iglesia", "trek ट्रेक", "workshop कार्यशाला कार्यशाळा taller talleres", "live लाइव लाइव्ह vivo"].flatMap((l) => { const [en, ...more] = list(l); return more.map((x) => [x, en!] as const); }));
/** Answers to "monuments": things built to be remembered, not every museum. */
const SIGHTS = new Set(list("monument monuments landmark landmarks स्मारक स्मारके monumento monumentos"));
/** A word as typed, without its plural ending, and in English. */
const forms = (w: string) => [...new Set([w, ...(w.length > 3 && w.endsWith("s") ? [w.slice(0, -1)] : []), ...(w.length > 5 && w.endsWith("es") ? [w.slice(0, -2)] : []), ...(ENGLISH.has(w) ? [ENGLISH.get(w)!] : [])])];
const FILLER = new Set(list("a an and the to do things thing stuff something events event in on at for of near me nearby this what whats is are happening find show some with my any best good fun cheap top cool nice places place around within go से में के का की और पास मेरे कुछ इस या este मध्ये आणि जवळ माझ्या काही en de la el los las y para cerca mi algo que hay eventos evento lugares"));
const TIMES = new Map<string, Partial<Filter>>([
  ["free मुफ़्त मुफ्त फ्री मोफत gratis", { free: true }], ["today आज hoy esta", { span: "today" }], ["tonight", { span: "today", part: "evening" }], ["tomorrow कल उद्या manana", { span: "tomorrow" }],
  ["weekend weekends वीकेंड वीकेंडला सप्ताहांत finde", { span: "weekend" }], ["week सप्ताह हफ़्ते आठवडा semana", { span: "week" }],
  ["morning सुबह सकाळी", { part: "morning" }], ["afternoon दोपहर दुपारी", { part: "afternoon" }], ["evening night शाम रात संध्याकाळी रात्री noche tarde", { part: "evening" }],
  ...["sunday रविवार domingo", "monday सोमवार lunes", "tuesday tue मंगलवार मंगळवार martes", "wednesday बुधवार miercoles", "thursday thu गुरुवार jueves", "friday fri शुक्रवार viernes", "saturday शनिवार sabado"].map((w, weekday) => [w, { weekday }] as const),
].flatMap(([w, f]) => list(w as string).map((x) => [x, f as Partial<Filter>] as const)));
const MONTHS = new Map(["january jan enero जनवरी जानेवारी", "february feb febrero फ़रवरी फेब्रुवारी", "march marzo मार्च", "april apr abril अप्रैल एप्रिल", "may mayo मई मे", "june jun junio जून", "july jul julio जुलाई जुलै", "august aug agosto अगस्त ऑगस्ट", "september sep sept septiembre सितंबर सप्टेंबर", "october oct octubre अक्टूबर ऑक्टोबर", "november nov noviembre नवंबर नोव्हेंबर", "december dec diciembre दिसंबर डिसेंबर"].flatMap((w, m) => list(w).map((x) => [x, m + 1] as const)));
const LESS = new Set(list("under below menos"));

const NOTHING = (): Filter => ({ words: [], span: "any", free: false, categories: [], weekday: null, date: null, part: null, max: null });
/** Single words, whatever the alphabet. Vowel signs belong to their word: without \p{M}, Hindi falls apart into loose letters. */
export const split = (s: string) => fold(s).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);

/** Turns "free music this weekend" into filters, keeping anything else as words to match. */
export function understand(query: string): Filter {
  const f = NOTHING(), all = split(query);
  for (let i = 0; i < all.length; i++) {
    const w = all[i]!, next = all[i + 1] ?? "", number = /^(\d{1,2})(?:st|nd|rd|th)?$/;
    // "31 december" and "december 31"
    const month = MONTHS.get(w) ?? MONTHS.get(next), day = Number((number.exec(MONTHS.has(w) ? next : w) ?? [])[1]);
    if (month && day >= 1 && day <= 31 && (MONTHS.has(w) || MONTHS.has(next))) { f.date = { month, day }; i++; continue; }
    if (LESS.has(w) && /^\d{1,6}$/.test(next)) { f.max = Number(next); i++; continue; }
    const time = TIMES.get(w);
    if (time) Object.assign(f, time);
    else if (CATEGORY_WORDS.has(w)) { f.categories.push(CATEGORY_WORDS.get(w)!); f.words.push(w); }
    else if (!FILLER.has(w)) f.words.push(w);
  }
  return f;
}
/** Asks about a time or a price, which only events have. */
export const timed = (f: Filter) => f.free || f.span !== "any" || f.weekday !== null || !!f.date || !!f.part || f.max !== null;

/** "pubs in mumbai" is a search and somewhere to do it. Null when no town is named. */
export function elsewhere(query: string): { what: string; where: string } | null {
  const q = query.trim().replace(/\s+/g, " ");
  const after = /^(?:(.*?) )?(?:in|near|around|en|cerca de) (.{2,60})$/i.exec(q), before = /^(.{2,40}?) ?(?:में|मध्ये) (.+)$/.exec(q);
  let [what, where] = after ? [after[1] ?? "", after[2]!] : before ? [before[2]!, before[1]!] : ["", ""];
  // "hiking in paris this weekend": the time belongs to the search, not to the town's name.
const bits = where.split(" "), tail: string[] = [];
  while (bits.length > 1 && (TIMES.has(fold(bits.at(-1)!)) || (tail.length > 0 && FILLER.has(fold(bits.at(-1)!))))) tail.unshift(bits.pop()!);
  what = [what, ...tail].join(" "); where = bits.join(" ");
  const f = understand(where);
  // "koregaon park" is a neighbourhood; "the park" and "parks" aren't.
  const first = fold(where).split(" ")[0]!, named = !f.categories.length || (f.words.length > 1 && !FILLER.has(first) && !CATEGORY_WORDS.has(first));
  return where && f.words.length && named && !timed(f) ? { what: what.trim(), where } : null;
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

type Field = [text: string, weight: number];
const WIDE = /[^\u0000-\u024f]/;
/** How well something fits the words: 0 when a word is missing. Names count most, then what it is, then the small print. */
function fit(fields: Field[], tags: CategoryId[], words: string[], every = true): number {
  if (!words.length) return 1;
  const texts = fields.map(([text, weight]) => ({ words: split(text), text: split(text).join(" "), joined: split(text).join(""), weight }));
  let sum = 0, hits = 0;
  for (const w of words) {
    let best = 0;
    for (const w1 of forms(w)) for (const f of texts) {
      if (!f.text) continue;
      // A short word inside a longer one means nothing ("art" in "party"), except in alphabets written without spaces.
      const how = f.words.includes(w1) ? 4 : f.words.some((x) => x.startsWith(w1)) ? 3 : (w1.length > 3 || WIDE.test(w1)) && f.text.includes(w1) ? 1 : w1.length > 5 && f.joined.includes(w1) ? 2 : 0; // "shaniwarwada" is Shaniwar Wada
      best = Math.max(best, how * f.weight);
    }
    // "gig" finds every kind of music; "museum" should find museums, not every monument.
    if (!best && CATEGORY_WORDS.has(w) && !forms(w).some((x) => SAME.has(x)) && tags.includes(CATEGORY_WORDS.get(w)!)) best = 2;
    if (best) hits++; else if (every) return 0;
    sum += best;
  }
  if (!hits) return 0;
  const phrase = words.join(" "), name = texts[0]!.text;
  return sum + (words.length > 1 && name.includes(phrase) ? 10 : 0) + (name === phrase ? 20 : 0);
}
const eventFields = (e: EventItem): Field[] => [[e.title, 4], [e.venue, 3], [`${e.address} ${e.city}`, 2], [e.host, 2], [e.details, 1]];
const placeFields = (p: Place): Field[] => [[p.name, 4], [p.kind, 3], [p.area, 2], [p.about, 1]];
const ranked = <T>(all: T[], score: (x: T) => number) => all.map((x, i) => ({ x, i, s: score(x) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.x);

const HOURS: Record<Part, [number, number]> = { morning: [5, 12], afternoon: [12, 17], evening: [17, 24] };
const hour = (iso: string, tz: string) => { const m = /^(\d+)(?::\d+)? (AM|PM)$/.exec(clock(iso, tz))!; return (Number(m[1]) % 12) + (m[2] === "PM" ? 12 : 0); };
/** Right day, right hours, right price. */
export function fits(e: EventItem, f: Filter, today: string) {
  if ((f.free && e.price !== 0) || (f.max !== null && e.price > f.max)) return false;
  const days = daysIn(f.span, today);
  if (days && !days.some((d) => onDay(e, d))) return false;
  if (f.weekday !== null && !onDay(e, addDays(today, (f.weekday - weekday(today) + 7) % 7))) return false;
  if (f.date) {
    const at = (y: number) => `${y}-${String(f.date!.month).padStart(2, "0")}-${String(f.date!.day).padStart(2, "0")}`, year = Number(today.slice(0, 4)), day = at(year) < today ? at(year + 1) : at(year);
    if (!isDay(day) || !onDay(e, day)) return false;
  }
  if (f.part) {
    const [from, to] = HOURS[f.part], h = hour(e.startsAt, e.tz), long = (Date.parse(e.endsAt) - Date.parse(e.startsAt)) / 3_600_000;
    if (!((h >= from && h < to) || (h < from && h + long > from))) return false; // starts then, or is still on by then
  }
  return true;
}
/** Best match first; soonest first among equals. */
export const findEvents = (events: EventItem[], f: Filter, today: string) => ranked(events.filter((e) => fits(e, f, today)), (e) => fit(eventFields(e), [e.category], f.words));

/** One letter wrong in a short word, two in a long one. Swapped neighbours count as one. */
function slip(a: string, b: string): number {
  const most = Math.min(a.length, b.length) > 6 ? 2 : 1;
  if (Math.abs(a.length - b.length) > most) return 9;
  let old: number[] = [], row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(row[j]! + 1, now[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j]!, old[j - 2]! + 1);
    }
    old = row; row = now;
  }
  return row[b.length]! <= most ? row[b.length]! : 9;
}
/** Searches to try. The page offers only the ones that find something here. */
export const IDEAS = ["free this weekend", "live music", "pubs", "monuments", "museums", "parks", "yoga", "markets", "tonight", "temples", "forts", "cafes", "workshops", "friday evening"];

/** What someone probably meant, from words that are really on hangnear. Null when nothing is close. */
export function meant(query: string, events: EventItem[], places: Place[]): string | null {
  const known = new Set<string>([...CATEGORY_WORDS.keys(), ...TIMES.keys(), ...events.flatMap((e) => split(`${e.title} ${e.venue}`)), ...places.flatMap((p) => split(`${p.name} ${p.kind}`))]);
  let changed = false;
  const out = split(query).map((w) => {
    if (w.length < 4 || known.has(w) || FILLER.has(w) || MONTHS.has(w) || /\d/.test(w)) return w;
    let best = w, off = 9;
    for (const k of known) { if (k.length < 4 || k[0] !== w[0]) continue; const d = slip(w, k); if (d < off) { best = k; off = d; } }
    if (best !== w) changed = true;
    return best;
  });
  return changed ? out.join(" ") : null;
}

export type Found = { events: EventItem[]; places: Place[]; f: Filter; /** "meant": a likely spelling was used instead. "some": only part of it matched. */ how: "all" | "meant" | "some"; said: string };
/** Everything here that fits. When nothing does, a likely spelling, and then whatever fits part of it. */
export function look(query: string, events: EventItem[], places: Place[], today: string): Found {
  const tryIt = (q: string) => { const f = understand(q); return { f, events: findEvents(events, f, today), places: findPlaces(places, f) }; };
  const first = tryIt(query);
  if (first.events.length || first.places.length || !first.f.words.length) return { ...first, how: "all", said: query };
  const other = meant(query, events, places);
  if (other) { const second = tryIt(other); if (second.events.length || second.places.length) return { ...second, how: "meant", said: other }; }
  const { f } = first;
  if (f.words.length < 2) return { ...first, how: "all", said: query };
// Someone after a pub near a park they misspelled wants pubs, not parks.
  const kind = f.categories[0], ours = (tags: CategoryId[]) => !kind || tags.includes(kind);
  return { f, how: "some", said: query, events: ranked(events.filter((e) => fits(e, f, today) && ours([e.category])), (e) => fit(eventFields(e), [e.category], f.words, false)), places: ranked(places.filter((p) => ours(p.tags)), (p) => fit(placeFields(p), p.tags, f.words, false)) };
}

/** The same order for everyone all day, and a new one tomorrow, so the page isn't the same twice. */
export function shuffled<T>(all: T[], seed: string): T[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 2 ** 32; };
  const out = [...all];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

/** Somewhere built to be remembered: monuments, forts, palaces, temples. Read from the place's own description. */
export const isMonument = (p: Place) => p.tags.includes("culture") && /\b(monument|memorial|statue|landmark|fort|fortress|fortification|castle|palace|citadel|ruins?|tomb|mausoleum|temple|shrine|mosque|church|cathedral|basilica|abbey|pagoda|stupa|synagogue|gurdwara|arch|obelisk|tower|lighthouse|archaeological|historic)/i.test(p.kind);
export const isBar = (p: Place) => !!p.osm && p.tags.includes("nightlife");

/** A short mix for a row of pictures: places with photos first, then somewhere for a drink. */
export const mixed = (places: Place[], photos: number, bars: number) => [...places.filter((p) => !p.osm).slice(0, photos), ...places.filter(isBar).slice(0, bars)];

export function findPlaces(places: Place[], f: Filter) {
  const words = f.words.filter((w) => !SIGHTS.has(w)), sights = words.length < f.words.length;
  return ranked(sights ? places.filter(isMonument) : places, (p) => fit(placeFields(p), p.tags, words));
}

/** This weekend's events, best match first: kinds of thing you usually pick, who you follow, and where friends are going. Empty until we know something about you. */
export function weekendPicks(events: EventItem[], likes: Record<string, number>, followed: Set<string>, withFriends: Record<string, string[]>, today: string) {
  const days = daysIn("weekend", today) ?? [], most = Math.max(1, ...Object.values(likes));
  const score = (e: EventItem) => 3 * (likes[e.category] ?? 0) / most + (followed.has(e.id) ? 2 : 0) + Math.min(2, withFriends[e.id]?.length ?? 0);
  return events.filter((e) => days.some((d) => onDay(e, d))).map((e) => ({ e, s: score(e) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 9).map((x) => x.e);
}
