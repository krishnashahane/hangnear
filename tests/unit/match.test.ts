import { expect, test } from "vitest";
import { alike, bestAddress, bestVenue, type Found, shorter } from "@/lib/match";

const f = (name: string, sub: string, lat: number, lng: number, size: Found["size"]): Found => ({ name, sub, lat, lng, size });
const PUNE = { lat: 18.52, lng: 73.85 };
const stop = f("Swargate", "Pune, India", 18.4997, 73.8575, "spot"), hood = f("Swargate", "Pune, India", 18.501, 73.8585, "area");

test("names match whatever their spacing, and different shops don't", () => {
  expect(alike("Phoenix Marketcity", "Phoenix Market City")).toBe(1);
  expect(alike("Café Goodluck", "cafe goodluck")).toBe(1);
  expect(alike("Vaishali", "Vaishali Mobiles")).toBeLessThan(0.78);
  expect(alike("cafetunes", "Cafetales")).toBeLessThan(0.78);
});

test("an address picks the place it names, nearest first", () => {
  expect(bestAddress("swargate", [stop, hood], PUNE)).toBe(hood);
  expect(bestAddress("Swargate, Pune", [f("Swargate", "Springfield, USA", 40, -90, "area"), hood], PUNE)).toBe(hood);
  expect(bestAddress("nowhere lane", [stop, hood], PUNE)).toBeNull();
  const far = f("Eiffel Tower", "Paris, France", 48.858, 2.294, "spot");
  expect(bestAddress("Eiffel Tower, Paris", [far], PUNE)).toBe(far);
});

test("a venue counts only when its name fits and it is where the address says", () => {
  const near = f("Cafe Tunes", "Pune, India", 18.503, 73.859, "spot"), away = f("Cafe Tunes", "Mumbai, India", 19.07, 72.87, "spot");
  expect(bestVenue("cafetunes", [away, near], hood, PUNE)).toBe(near);
  expect(bestVenue("cafetunes", [away], hood, PUNE)).toBeNull();
  expect(bestVenue("cafetunes", [f("Cafetales", "Pune", 18.5, 73.858, "spot")], hood, PUNE)).toBeNull();
});

test("long addresses are tried again without their first parts", () => {
  expect(shorter("Shop 4, Satara Road, Swargate, Pune")).toEqual(["Shop 4, Satara Road, Swargate, Pune", "Satara Road, Swargate, Pune", "Swargate, Pune"]);
  expect(shorter(" swargate ")).toEqual(["swargate"]);
});

test("short street names find the full one in the same city", () => {
  const camp = f("Mahatma Gandhi Marg", "Pune Cantonment, Pune, India", 18.5129, 73.8788, "street"), village = f("MG Road", "Uruli Kanchan, India", 18.4891, 74.1337, "street");
  expect(bestAddress("MG Road", [camp, village], PUNE)).toBe(camp);
  expect(bestAddress("mg rd, pune", [village, camp], PUNE)).toBe(camp);
});
