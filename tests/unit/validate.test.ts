import { expect, test } from "vitest";
import { existsSync } from "node:fs";
import { km } from "@/lib/geo";
import { PLACES } from "@/lib/places";
import { toLocal } from "@/lib/time";
import { eventInput, newPassword, safeNext, timeProblem } from "@/lib/validate";

const at = (h: number) => toLocal(new Date(Date.now() + h * 3_600_000), "UTC");
const good = {
  title: "Sunday sketch walk", category: "learning", details: "Bring a pencil and some paper with you.", placeId: null, venue: "Main gate", address: "Shivajinagar",
  lat: 18.52, lng: 73.85, startsAt: at(24), endsAt: at(26), price: 0, spots: null, repeat: null, link: "", photoId: "0b9c1d1e-6f0a-4a55-9d3e-2f6a5c1b7e10",
};
const ok = (p: object) => eventInput.safeParse({ ...good, ...p }).success;

test("a sensible event passes", () => expect(ok({})).toBe(true));
test.each([
  ["javascript link", { link: "javascript:alert(1)" }], ["plain http link", { link: "http://example.com" }], ["link with a login", { link: "https://a:b@example.com" }],
  ["end before start", { endsAt: at(23) }], ["off the globe", { lat: 91 }],
  ["negative price", { price: -1 }], ["part of a coin", { price: 1.5 }], ["not a number", { lat: NaN }], ["text-flipping mark", { title: "Nice \u202Etxt.exe" }], ["null byte", { details: `${good.details}\u0000` }],
  ["unknown category", { category: "x" }], ["bad photo id", { photoId: "../../etc" }], ["object title", { title: {} }],
])("refuses %s", (_, p) => expect(ok(p)).toBe(false));

test("sign-in never sends people off the site", () => {
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "/%5cevil\n", "javascript:alert(1)", "", null, ["/a"], "/a:b"]) expect(safeNext(bad)).toBe("/calendar");
  expect(safeNext("/e/123?x=1")).toBe("/e/123?x=1");
});
test("weak passwords are refused", () => {
  for (const p of ["short", "aaaaaaaaaaaa", "password12", "1234567890"]) expect(newPassword.safeParse(p).success).toBe(false);
  expect(newPassword.safeParse("monsoon-lantern-42").success).toBe(true);
});
const CENTRES: Record<string, { lat: number; lng: number }> = { pune: { lat: 18.5196, lng: 73.8553 }, mumbai: { lat: 18.975, lng: 72.8258 }, bengaluru: { lat: 12.9716, lng: 77.5946 }, delhi: { lat: 28.6139, lng: 77.209 } };
test("event times must make sense", () => {
  const h = (n: number) => new Date(n * 3_600_000);
  expect(timeProblem(h(2), h(3), 0)).toBeNull();
  expect([timeProblem(h(-1), h(3), 0), timeProblem(h(24 * 400), h(24 * 401), 0), timeProblem(h(2), h(1), 0), timeProblem(h(2), h(24 * 40), 0), timeProblem(new Date(NaN), h(2), 0)].map((x) => x?.field)).toEqual(["startsAt", "startsAt", "endsAt", "endsAt", "startsAt"]);
});
test("every place is complete, in its city, and credited", () => {
  expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
  for (const p of PLACES) {
    expect(km(p, CENTRES[p.city]!), p.id).toBeLessThan(40);
    expect(p.credit.author && p.credit.license, p.id).toBeTruthy();
    expect(p.credit.licenseUrl, p.id).toMatch(/^https:/);
    expect(p.credit.source, p.id).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
    expect(existsSync(`public/places/${p.id}.webp`) && existsSync(`public/places/${p.id}-s.webp`), p.id).toBe(true);
  }
});
