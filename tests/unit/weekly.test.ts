import { expect, test, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
vi.mock("next/headers", () => ({ cookies: async () => new Map(), headers: async () => new Map() }));
vi.stubEnv("APP_SECRET", "made-up-for-tests-made-up-for-tests-1234");
const { stopToken, thursday, whose } = await import("@/lib/weekly");

test("it goes out from Thursday 8 am to Friday night, local time", () => {
  const at = (s: string, tz = "Asia/Kolkata") => thursday(Date.parse(s), tz);
  expect(at("2026-12-31T02:29:00Z")).toBeNull(); // 7:59 am in Pune
  expect(at("2026-12-31T02:30:00Z")).toBe("2026-12-31");
  expect(at("2027-01-01T18:00:00Z")).toBe("2026-12-31");
  expect(at("2027-01-01T18:31:00Z")).toBeNull();
  expect(at("2026-12-31T02:30:00Z", "America/New_York")).toBeNull(); // still Wednesday there
});
test("a stop link works only for the person it was made for", () => {
  const link = stopToken("abc_123");
  expect(whose(link)).toBe("abc_123");
  for (const bad of [link.replace("abc", "abd"), `${link}x`, link.slice(0, -1), "abc_123.", "", null, ["a"], `../${link}`]) expect(whose(bad)).toBeNull();
});
