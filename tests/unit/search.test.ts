import { expect, test } from "vitest";
import { PLACES } from "@/lib/places";
import { daysIn, findEvents, findPlaces, understand } from "@/lib/search";
import type { EventItem } from "@/lib/types";

const make = (p: Partial<EventItem>): EventItem => ({
  id: "1", city: "Pune", cc: "IN", country: "India", tz: "Asia/Kolkata", currency: "INR", category: "music", title: "Jazz evening", details: "A quartet plays.", placeId: null, venue: "Hall", address: "Camp", lat: 18, lng: 73,
  startsAt: "2026-12-26T13:00:00Z", endsAt: "2026-12-26T15:00:00Z", price: 0, link: null, photo: "", thumb: "", color: "", host: "A", hostId: "a", verified: false, interested: 0, spots: null, ticketed: false, going: 0, seriesId: null, audience: "all", byVenue: false, ...p,
});

test("plain sentences become filters", () => {
  expect(understand("Free things to do this weekend")).toEqual({ words: [], span: "weekend", free: true, categories: [] });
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
