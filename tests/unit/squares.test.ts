import { PbfWriter } from "pbf";
import { expect, test } from "vitest";
import { block, isPoi, readSquare } from "@/lib/squares";
import { isMonument, mixed, understand } from "@/lib/search";
import type { Place } from "@/lib/types";

/** Packs places the way the map does. */
function square(list: { id: number; name?: string; en?: string; kind: string; x?: number }[]) {
  const w = new PbfWriter(), values = list.flatMap((p) => [p.name ?? "", p.en ?? "", p.kind]);
  w.writeMessage(3, (_, l) => {
    l.writeVarintField(15, 2); l.writeStringField(1, "poi");
    list.forEach((p, i) => l.writeMessage(2, (_, f) => { f.writeVarintField(1, p.id); f.writePackedVarint(2, [0, i * 3, ...(p.en ? [1, i * 3 + 1] : []), 2, i * 3 + 2]); f.writeVarintField(3, 1); f.writePackedVarint(4, [9, (p.x ?? 2048) * 2, 2048 * 2]); }, null));
    for (const k of ["name", "name_en", "subclass"]) l.writeStringField(3, k);
    for (const v of values) l.writeMessage(4, (_, x) => x.writeStringField(1, v), null);
    l.writeVarintField(5, 4096);
  }, null);
  return w.finish();
}
test("only named pubs, bars and monuments are read from the map", () => {
  const at = block({ lat: 51.5136, lng: -0.1318 });
  const found = readSquare(square([{ id: 11, name: "The  Crown\n", kind: "pub" }, { id: 21, name: "東京", en: "Tokyo Bar", kind: "bar" }, { id: 31, kind: "bar" }, { id: 41, name: "Bank", kind: "bank" }, { id: 51, name: "x".repeat(300), kind: "monument" }, { id: 61, name: "Sneaky", kind: "constructor" }]), at.x, at.y);
  expect(found.map((p) => [p.id, p.name.slice(0, 9), p.kind])).toEqual([["o11", "The Crown", "pub"], ["o21", "Tokyo Bar", "bar"], ["o51", "xxxxxxxxx", "monument"]]);
  expect(found[2]!.name).toHaveLength(80);
  for (const p of found) { expect(Math.abs(p.lat - 51.5136)).toBeLessThan(0.05); expect(Math.abs(p.lng + 0.1318)).toBeLessThan(0.05); }
  expect(readSquare(new Uint8Array(), 0, 0)).toEqual([]);
});
test("people close together share one answer, everywhere on earth", () => {
  expect(block({ lat: 18.5362, lng: 73.8936 })).toEqual(block({ lat: 18.5363, lng: 73.8937 }));
  for (const p of [{ lat: 90, lng: 180 }, { lat: -90, lng: -180 }, { lat: 0, lng: 0 }]) { const b = block(p); expect(Number.isInteger(b.x) && Number.isInteger(b.y)).toBe(true); }
  for (const bad of ["o1", "o", "w11", "o11; drop", `o${"1".repeat(16)}`]) expect(isPoi(bad), bad).toBe(false);
  expect(isPoi("o123456781")).toBe(true);
});
test("monuments and bars are told apart", () => {
  const p = (kind: string, tags: Place["tags"], osm?: string) => ({ id: kind, name: kind, kind, tags, osm }) as Place;
  expect(isMonument(p("Fortification in Pune", ["culture"]))).toBe(true);
  expect(isMonument(p("Art museum in Paris", ["culture"]))).toBe(false);
  expect(isMonument(p("Bar", ["nightlife"], "x"))).toBe(false);
  expect(mixed([p("Pub", ["nightlife"], "x"), p("Fort", ["culture"])], 5, 5).map((x) => x.id)).toEqual(["Fort", "Pub"]);
  expect(understand("pubs and bars").categories).toEqual(["nightlife", "nightlife"]);
});
