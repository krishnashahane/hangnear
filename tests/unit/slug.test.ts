import { expect, test } from "vitest";
import { eventPath, eventRange, placeId, placePath, safeJson, slug } from "@/lib/slug";
import { offsetTime } from "@/lib/time";

test("web addresses are plain, short and lead back to the same thing", () => {
  expect(slug("  São Paulo: Été & Café's  ")).toBe("sao-paulo-ete-cafes");
  expect(slug("रविवार की सैर")).toBe("");
  expect(slug("x".repeat(500))).toHaveLength(60);
  const e = { id: "3f2a9c81-b0d4-4e11-9abc-0123456789ab", title: "Sunday sketch walk!" };
  expect(eventPath(e)).toBe("/events/sunday-sketch-walk-3f2a9c81b0d4");
  expect(eventPath({ ...e, title: "रविवार" })).toBe("/events/event-3f2a9c81b0d4");
  const [from, to] = eventRange("sunday-sketch-walk-3f2a9c81b0d4")!;
  expect(from <= e.id && e.id <= to).toBe(true);
  for (const bad of ["", "gone", "3f2a", "x-3F2A9C81B0D4", "a' or 1=1-3f2a9c81b0d4", "../3f2a9c81b0d4", `${"a".repeat(90)}-3f2a9c81b0d4`]) expect(eventRange(bad), bad).toBeNull();
  expect(placeId(placePath({ id: "w19004", name: "Louvre" }).slice(8))).toBe("w19004");
  expect(placeId(placePath({ id: "shaniwar-wada", name: "Shaniwar Wada" }).slice(8))).toBe("shaniwar-wada");
});
test("text can't break out of the page's data", () => {
  const nasty = { name: '</script><script>alert(1)</script><!--\u2028' };
  expect(safeJson(nasty)).not.toMatch(/<|\u2028/);
  expect(JSON.parse(safeJson(nasty))).toEqual(nasty);
});
test("times carry the right distance from UTC, in summer and winter", () => {
  expect(offsetTime("2026-12-28T12:30:00.000Z", "Asia/Kolkata")).toBe("2026-12-28T18:00:00+05:30");
  expect(offsetTime("2026-07-01T12:00:00.000Z", "America/New_York")).toBe("2026-07-01T08:00:00-04:00");
  expect(offsetTime("2026-12-28T12:00:00.000Z", "Europe/London")).toBe("2026-12-28T12:00:00+00:00");
  expect(new Date(offsetTime("2026-12-28T12:30:00.000Z", "America/St_Johns")).toISOString()).toBe("2026-12-28T12:30:00.000Z");
});
