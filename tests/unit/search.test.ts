import { expect, test } from "vitest";
import { PLACES } from "@/lib/places";
import es from "@/i18n/es";
import hi from "@/i18n/hi";
import mr from "@/i18n/mr";
import { daysIn, elsewhere, findEvents, findPlaces, IDEAS, look, shuffled, understand } from "@/lib/search";
import type { EventItem } from "@/lib/types";

const make = (p: Partial<EventItem>): EventItem => ({
  id: "1", city: "Pune", cc: "IN", country: "India", tz: "Asia/Kolkata", currency: "INR", category: "music", title: "Jazz evening", details: "A quartet plays.", placeId: null, venue: "Hall", address: "Camp", lat: 18, lng: 73,
  startsAt: "2026-12-26T13:00:00Z", endsAt: "2026-12-26T15:00:00Z", price: 0, link: null, photo: "", thumb: "", color: "", host: "A", hostId: "a", verified: false, interested: 0, spots: null, ticketed: false, going: 0, seriesId: null, audience: "all", byVenue: false, ...p,
});

test("plain sentences become filters", () => {
  expect(understand("Free things to do this weekend")).toMatchObject({ words: [], span: "weekend", free: true, categories: [] });
  expect(understand("music tonight").span).toBe("today");
  expect(understand("sketch walk").words).toEqual(["sketch", "walk"]);
});
test("weekends include today when it is one", () => {
  expect(daysIn("weekend", "2026-12-26")).toEqual(["2026-12-26", "2026-12-27"]);
  expect(daysIn("weekend", "2026-12-27")).toEqual(["2026-12-27"]);
  expect(daysIn("weekend", "2026-12-28")).toEqual(["2027-01-02", "2027-01-03"]);
});
test("category words match an event that doesn't use the word", () => {
  const list = [make({}), make({ id: "2", category: "food", title: "Dosa crawl", details: "", price: 200 })];
  expect(findEvents(list, understand("free gigs today"), "2026-12-26").map((e) => e.id)).toEqual(["1"]);
  expect(findEvents(list, understand("tomorrow"), "2026-12-26")).toEqual([]);
});
test("places are found by kind and name", () => {
  expect(findPlaces(PLACES, understand("museum")).length).toBeGreaterThan(3);
  expect(findPlaces(PLACES, understand("marine drive"))[0]?.id).toBe("marine-drive");
});

const find = (q: string, events: EventItem[] = [], today = "2026-12-26") => look(q, events, PLACES, today);
test("names win over small print, and short words don't hide inside long ones", () => {
  const list = [make({ id: "1", title: "Quiz", details: "Jazz plays after." }), make({ id: "2", title: "Jazz night" }), make({ id: "3", title: "House party", category: "nightlife", details: "" })];
  expect(find("jazz", list).events.map((e) => e.id)).toEqual(["2", "1"]);
  expect(find("art", list).events).toEqual([]);
});
test("plurals, typing slips and part of a search still find something", () => {
  expect(find("museums").places.length).toBe(find("museum").places.length);
  expect(find("musuem")).toMatchObject({ how: "meant", said: "museum" });
  expect(find("shanivar wada").places[0]!.id).toBe("shaniwar-wada");
  expect(find("shaniwarwada").places[0]!.id).toBe("shaniwar-wada");
  expect(find("fort zzzz").how).toBe("some");
  expect(find("zzzz")).toMatchObject({ events: [], places: [], how: "all" });
});
test("days, hours and prices are understood", () => {
  const at = (id: string, startsAt: string, endsAt: string, price = 0) => make({ id, startsAt, endsAt, price });
  // Friday 1 January at 7 PM, Thursday 31 December at 10 AM, both in India
  const list = [at("fri", "2027-01-01T13:30:00Z", "2027-01-01T15:30:00Z", 700), at("nye", "2026-12-31T04:30:00Z", "2026-12-31T06:30:00Z", 300)];
  const ids = (q: string) => find(q, list, "2026-12-29").events.map((e) => e.id);
  expect(ids("friday evening")).toEqual(["fri"]); expect(ids("friday morning")).toEqual([]);
  expect(ids("31 december")).toEqual(["nye"]); expect(ids("dec 31st")).toEqual(["nye"]); expect(ids("1 jan")).toEqual(["fri"]);
  expect(ids("under 500")).toEqual(["nye"]); expect(ids("31 february")).toEqual([]);
});
test("a town in the search is somewhere to go", () => {
  expect(elsewhere("pubs in mumbai")).toEqual({ what: "pubs", where: "mumbai" });
  expect(elsewhere("hiking in paris this weekend")).toEqual({ what: "hiking this weekend", where: "paris" });
  expect(elsewhere("pub near koregaon park")).toEqual({ what: "pub", where: "koregaon park" });
  expect(elsewhere("मुंबईमध्ये पब")).toEqual({ what: "पब", where: "मुंबई" });
  for (const q of ["yoga in the morning", "pubs near me", "jazz in the park", "in", ""]) expect(elsewhere(q), q).toBeNull();
});
test("every suggestion means the same in every language", () => {
  for (const book of [hi, mr, es]) for (const idea of IDEAS) {
    const a = understand(idea), b = understand(book[idea]!);
    expect({ ...b, words: b.words.length }, book[idea]).toEqual({ ...a, words: a.words.length });
    expect(find(book[idea]!).places.length > 0, book[idea]).toBe(find(idea).places.length > 0);
  }
});
test("the daily order stays put all day and changes the next", () => {
  const all = Array.from({ length: 30 }, (_, i) => i);
  expect(shuffled(all, "a")).toEqual(shuffled(all, "a")); expect(shuffled(all, "a")).not.toEqual(shuffled(all, "b"));
  expect([...shuffled(all, "a")].sort((x, y) => x - y)).toEqual(all);
});
test("strange searches are quick and harmless", () => {
  const start = Date.now();
  for (const q of ["%", "((((", "a".repeat(80), "in ".repeat(26), "\u0000\u202e", "in in in in", "🎉🎉", "__proto__ constructor"]) { find(q, Array.from({ length: 500 }, (_, i) => make({ id: `${i}` }))); elsewhere(q); }
  expect(Date.now() - start).toBeLessThan(3000);
});
