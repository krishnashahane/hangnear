import { expect, test } from "vitest";
import { addDays, clock, dayOf, fromLocal, isDay, onDay, relativeDay, toLocal, weekOf, whenRange } from "@/lib/time";

test("days follow Indian time, not the server's", () => {
  expect(dayOf("2026-12-26T18:29:00Z")).toBe("2026-12-26");
  expect(dayOf("2026-12-26T18:30:00Z")).toBe("2026-12-27");
});
test("local times survive a round trip", () => expect(toLocal(fromLocal("2027-01-02T19:30"))).toBe("2027-01-02T19:30"));
test("weeks start on Monday and cross the year", () => {
  expect(weekOf("2027-01-01")[0]).toBe("2026-12-28");
  expect(weekOf("2026-12-27")[6]).toBe("2026-12-27");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
});
test("only real dates are accepted", () => {
  expect(isDay("2026-02-30")).toBe(false);
  expect(isDay("2026-13-01")).toBe(false);
  expect(isDay("x")).toBe(false);
  expect(isDay("2026-02-28")).toBe(true);
});
test("a late night belongs to the evening it began", () => {
  const party = { startsAt: "2026-12-26T16:00:00Z", endsAt: "2026-12-26T21:30:00Z" };
  expect(onDay(party, "2026-12-26")).toBe(true);
  expect(onDay(party, "2026-12-27")).toBe(false);
});
test("a festival shows on each of its days", () => {
  const f = { startsAt: "2026-12-26T05:00:00Z", endsAt: "2026-12-28T12:00:00Z" };
  expect(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"].map((d) => onDay(f, d))).toEqual([false, true, true, true, false]);
});
test("times read naturally", () => {
  expect(clock("2026-12-26T06:30:00Z")).toBe("12 PM");
  expect(clock("2026-12-26T18:35:00Z")).toBe("12:05 AM");
  expect(relativeDay("2026-12-27", "2026-12-26")).toBe("Tomorrow");
  expect(whenRange("2026-12-26T09:30:00Z", "2026-12-26T14:30:00Z", "2026-12-26")).toBe("Today, 3 PM – 8 PM");
});
