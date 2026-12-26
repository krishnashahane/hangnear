import { expect, test } from "vitest";
import { price } from "@/lib/money";
import { addDays, clock, dayOf, fromLocal, isDay, isZone, onDay, relativeDay, shiftLocal, toLocal, weekOf, whenRange, type Repeat, repeats } from "@/lib/time";

const IN = "Asia/Kolkata", NY = "America/New_York", TYO = "Asia/Tokyo", KTM = "Asia/Kathmandu";

test("the same moment is a different day around the world", () => {
  const t = "2026-12-26T18:30:00Z";
  expect([dayOf(t, IN), dayOf(t, NY), dayOf(t, TYO)]).toEqual(["2026-12-27", "2026-12-26", "2026-12-27"]);
  expect([clock(t, IN), clock(t, NY), clock(t, KTM)]).toEqual(["12 AM", "1:30 PM", "12:15 AM"]);
});
test("local times survive a round trip everywhere, all year", () => {
  for (const tz of [IN, NY, TYO, KTM, "Europe/London", "Australia/Lord_Howe", "Pacific/Kiritimati", "Pacific/Pago_Pago", "America/St_Johns", "Africa/Casablanca"])
    for (let m = 1; m <= 12; m++) { const s = `2027-${String(m).padStart(2, "0")}-15T19:30`; expect(toLocal(fromLocal(s, tz), tz), `${tz} ${s}`).toBe(s); }
});
test("clock changes are handled", () => {
  expect(fromLocal("2027-03-14T02:30", NY).toISOString()).toBe("2027-03-14T07:30:00.000Z"); // skipped hour becomes 3:30 AM
  expect(toLocal(fromLocal("2027-03-14T03:00", NY), NY)).toBe("2027-03-14T03:00");
  expect(fromLocal("2027-11-07T01:30", NY).toISOString()).toBe("2027-11-07T05:30:00.000Z"); // repeated hour takes the first
  expect(fromLocal("nonsense", NY).getTime()).toBeNaN();
});
test("knows real time zones", () => { expect(isZone("Europe/Paris")).toBe(true); expect(isZone("Mars/Base")).toBe(false); expect(isZone(3)).toBe(false); });
test("days", () => {
  expect(isDay("2027-02-29")).toBe(false); expect(isDay("2028-02-29")).toBe(true); expect(isDay("x")).toBe(false);
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(weekOf("2026-12-27")[0]).toBe("2026-12-21");
  expect(["2026-12-26", "2026-12-27", "2026-12-30", "2027-01-04"].map((d) => relativeDay(d, "2026-12-26"))).toEqual(["Today", "Tomorrow", "Wed", "4 Jan"]);
  expect(shiftLocal("2026-12-31T23:00", 2 * 3_600_000)).toBe("2027-01-01T01:00");
});
test("a late night belongs to the evening it started", () => {
  const party = { startsAt: "2026-12-26T16:30:00Z", endsAt: "2026-12-26T21:30:00Z", tz: IN };
  expect(onDay(party, "2026-12-26")).toBe(true); expect(onDay(party, "2026-12-27")).toBe(false);
  expect(whenRange(party, "2026-12-26")).toBe("Today, 10 PM – 3 AM");
  const fair = { startsAt: "2026-12-26T04:30:00Z", endsAt: "2026-12-28T12:30:00Z", tz: IN };
  expect(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29"].map((d) => onDay(fair, d))).toEqual([false, true, true, true, false]);
});
test("prices read naturally", () => {
  expect([price(0, "USD"), price(1234567, "INR"), price(1234567, "USD"), price(500, "INR"), price(2500, "KES")]).toEqual(["Free", "₹12,34,567", "$1,234,567", "₹500", "KES 2,500"]);
});

test("repeating events keep their time on the clock", () => {
  const at = (r: Repeat | null, s = "2027-01-31T18:00") => repeats(s, s.replace("18:00", "20:30"), r).map((x) => x.startsAt);
  expect(at(null)).toEqual(["2027-01-31T18:00"]);
  expect(at({ every: "week", times: 3 })).toEqual(["2027-01-31T18:00", "2027-02-07T18:00", "2027-02-14T18:00"]);
  expect(at({ every: "month", times: 3 })).toEqual(["2027-01-31T18:00", "2027-03-31T18:00", "2027-05-31T18:00"]); // no 31 February
  expect(repeats("2027-01-01T22:00", "2027-01-02T01:00", { every: "fortnight", times: 2 })[1]).toEqual({ startsAt: "2027-01-15T22:00", endsAt: "2027-01-16T01:00" });
});
