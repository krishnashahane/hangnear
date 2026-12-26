import { expect, test, vi } from "vitest";
import { fold } from "@/lib/fold";
import { box, isPoint, km, wrap } from "@/lib/geo";
import { spotKey } from "@/lib/spot-key";

vi.mock("@/db", () => ({ db: {} }));

test("names match across accents and alphabets", () => {
  expect(["São Paulo", "SAO-PAULO", "sao paulo"].map(fold)).toEqual(["sao paulo", "sao paulo", "sao paulo"]);
  expect([fold("Łódź"), fold("København"), fold("Reykjavík"), fold("İstanbul"), fold("St. John's")]).toEqual(["lodz", "kobenhavn", "reykjavik", "istanbul", "st johns"]);
  expect([fold("東京"), fold("पुणे"), fold("Москва")]).toEqual(["東京", "पुणे", "москва"]);
});
test("the box around a point holds everything within reach, all over the globe", () => {
  const inside = (p: { lat: number; lng: number }, b: ReturnType<typeof box>) => p.lat >= b.south && p.lat <= b.north && b.lng.some(([w, e]) => p.lng >= w && p.lng <= e);
  for (const c of [{ lat: 0, lng: 0 }, { lat: 48.85, lng: 2.35 }, { lat: -18.14, lng: 178.44 }, { lat: -17, lng: 179.99 }, { lat: 65, lng: -179.95 }, { lat: 78.2, lng: 15.6 }, { lat: 89.9, lng: 10 }, { lat: -90, lng: 0 }]) {
    const b = box(c, 50);
    for (let a = 0; a < 360; a += 5) for (const r of [10, 49.9]) {
      const f = (c.lat * Math.PI) / 180, d = r / 6371, t = (a * Math.PI) / 180;
      const lat = Math.asin(Math.sin(f) * Math.cos(d) + Math.cos(f) * Math.sin(d) * Math.cos(t));
      const lng = (c.lng * Math.PI) / 180 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(f), Math.cos(d) - Math.sin(f) * Math.sin(lat));
      const p = { lat: (lat * 180) / Math.PI, lng: wrap((lng * 180) / Math.PI) };
      expect(km(c, p)).toBeCloseTo(r, 1);
      expect(inside(p, b), `${JSON.stringify(c)} ${a} ${r}`).toBe(true);
    }
  }
  expect(box({ lat: -17, lng: 179.99 }, 50).lng).toHaveLength(2);
});
test("spots are rounded, and odd labels dropped", () => {
  expect(spotKey({ lat: 48.860612, lng: 2.337644 }, "Rue de Rivoli")).toBe("p48.861,2.338,Rue de Rivoli");
  expect(spotKey({ lat: 1, lng: 181 }, "bad\u202Ename")).toBe("p1,-179");
  expect([isPoint({ lat: 91, lng: 0 }), isPoint({ lat: 0, lng: NaN }), isPoint(null), isPoint({ lat: "1", lng: 2 }), isPoint({ lat: -90, lng: 180 })]).toEqual([false, false, false, false, true]);
});
test("only places people can visit come from Wikipedia", async () => {
  const { kindOf } = await import("@/lib/outside");
  for (const d of ["Tower in Paris, France", "Art museum in Paris, France", "Hindu temple in Nepal", "National park in Kenya", "Square in London", "Beach in Rio de Janeiro", "Historic fort in Pune, India", "Football stadium in Madrid", "Suspension bridge in San Francisco"]) expect(kindOf(d), d).not.toBeNull();
  for (const d of ["French multinational bank", "2015 terrorist attack at a theatre in Paris", "Capital city of France", "Football club in London, England", "Airport in Nairobi", "University in Japan", "Government agency", "District of Mumbai", undefined, ""]) expect(kindOf(d), d).toBeNull();
});
