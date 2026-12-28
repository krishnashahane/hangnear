import { existsSync } from "node:fs";
import { expect, test, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
import { isCampus } from "@/lib/checks";
import { copyOf } from "@/lib/draft";
import { rupees, shareOut, toPaise, upiLink } from "@/lib/share-out";
import { handOut, TYPICAL, typical } from "@/lib/typical";
import type { EventItem } from "@/lib/types";
import { planInput, splitInput } from "@/lib/validate";

test("shares always add up to the bill", () => {
  for (const total of [100, 101, 99_999, 123_457]) for (const n of [1, 2, 3, 7]) {
    expect(shareOut(total, n, false).reduce((a, b) => a + b, 0)).toBe(total);
    const asked = shareOut(total, n, true), mine = total - asked.reduce((a, b) => a + b, 0);
    expect(mine).toBeGreaterThanOrEqual(asked[0]!); expect(mine - asked[0]!).toBeLessThanOrEqual(n);
  }
  expect([toPaise("₹1,250.5"), toPaise("0.01"), toPaise("12"), toPaise("1.234"), toPaise("-5"), toPaise("1e3"), toPaise("")]).toEqual([125_050, 1, 1200, null, null, null, null]);
  expect([rupees(125_050), rupees(1200)]).toEqual(["₹1,250.50", "₹12"]);
});
test("nothing typed can change who a UPI link pays, or how much", () => {
  const u = new URL(upiLink({ upi: "asha@bank", name: "A&pa=evil@bank", paise: 12_345, what: "Tea&am=9999#x" }).replace("upi://pay", "https://x.test/"));
  expect(u.searchParams.getAll("pa")).toEqual(["asha@bank"]); expect(u.searchParams.getAll("am")).toEqual(["123.45"]);
  const ok = { what: "Dinner", total: 1000, upi: "asha.k@okbank", withMe: true, friends: ["u1"] };
  expect(splitInput.safeParse(ok).success).toBe(true);
  for (const upi of ["asha", "a@b&am=1", "a b@bank", "asha@bank.com", "@bank"]) expect(splitInput.safeParse({ ...ok, upi }).success, upi).toBe(false);
  for (const total of [99, 1.5, NaN, 50_000_001]) expect(splitInput.safeParse({ ...ok, total }).success, String(total)).toBe(false);
});
test("only addresses that universities get count as a college address", () => {
  for (const e of ["a@mit.edu", "a@cs.ox.ac.uk", "a@iitb.ac.in", "a@unimelb.edu.au"]) expect(isCampus(e), e).toBe(true);
  for (const e of ["a@gmail.com", "a@edu.com", "a@fake-edu", "a@ac.in", "a@edu.in", "a@mit.edu.evil.com", "a@myedu.org"]) expect(isCampus(e), e).toBe(false);
});
test("a plan has 2 or 3 options and a sensible number of people", () => {
  const o = { placeId: "o11" }, ok = { title: "Friday", when: "2027-01-01T19:00", crewId: null, friends: ["a"], goal: 4, options: [o, o] };
  expect(planInput.safeParse(ok).success).toBe(true);
  for (const bad of [{ options: [o] }, { options: [o, o, o, o] }, { goal: 1 }, { goal: 21 }, { title: "x" }, { friends: Array(31).fill("a") }]) expect(planInput.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
});
test("a copy lands on the next same weekday, at the same local time", () => {
  const e = { title: "x", tz: "Europe/London", startsAt: "2026-03-20T19:00:00.000Z", endsAt: "2026-03-20T22:00:00.000Z", spots: null, price: 0, city: "London", country: "UK" } as unknown as EventItem;
  // The clocks change on 29 March, and it's still seven in the evening.
  expect(copyOf(e, "p", new Date("2026-03-25T12:00:00Z"))).toMatchObject({ startsAt: "2026-03-27T19:00", endsAt: "2026-03-27T22:00", photoId: "p" });
  expect(copyOf(e, "p", new Date("2026-04-01T12:00:00Z")).startsAt).toBe("2026-04-03T19:00");
  expect(copyOf({ ...e, startsAt: "2027-01-01T19:00:00.000Z", endsAt: "2027-01-01T22:00:00.000Z" }, "p", new Date("2026-04-01T12:00:00Z")).startsAt).toBe("2027-01-08T19:00");
});
test("example photos exist, are credited, stay put, and don't repeat side by side", () => {
  for (const [tile, all] of Object.entries(TYPICAL)) {
    expect(all.length, tile).toBeGreaterThanOrEqual(4);
    for (const { id, photo } of all) {
      expect(existsSync(`public/typical/${id}.webp`) && existsSync(`public/typical/${id}-s.webp`), id).toBe(true);
      expect(photo.author && photo.license, id).toBeTruthy(); expect(photo.source, id).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
      expect(photo.licenseUrl || photo.license, id).toMatch(/^https:\/\/creativecommons\.org\/(licenses\/by\/|publicdomain\/)|^Public domain$/);
    }
    const list = Array.from({ length: 30 }, (_, i) => ({ id: `o${i * 7 + 1}`, tile })), got = handOut(list);
    got.forEach((pic, i) => expect(got.slice(Math.max(0, i - 3), i), `${tile} ${i}`).not.toContain(pic));
    expect(handOut(list.map((x, i) => ({ ...x, pic: got[i] })))).toEqual(got);
    expect(typical(tile, "o5").id).toBe(typical(tile, "o5").id); expect(typical(tile, "o5", all[1]!.id).id).toBe(all[1]!.id); expect(typical(tile, "o5", "../x").id).toMatch(new RegExp(`^${tile}-`));
  }
});
