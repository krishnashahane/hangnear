import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));
import { goodEndpoint } from "@/lib/push";
import { weekendPicks } from "@/lib/search";
import type { EventItem } from "@/lib/types";

test("only browsers' own push services are ever called", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/Qabc", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(goodEndpoint(ok), ok).toBe(true);
  for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.test/x", "https://evil.test/fcm.googleapis.com", "https://127.0.0.1/x", "https://169.254.169.254/latest", "https://a@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://evil-push.apple.com.test/", "", null, 5]) expect(goodEndpoint(bad), String(bad)).toBe(false);
});
test("weekend picks need a reason, and put the best match first", () => {
  const make = (id: string, category: EventItem["category"], day: string) => ({ id, category, tz: "UTC", startsAt: `${day}T12:00:00Z`, endsAt: `${day}T14:00:00Z` }) as EventItem;
  const all = [make("a", "food", "2027-01-02"), make("b", "music", "2027-01-03"), make("c", "music", "2027-01-05"), make("d", "markets", "2027-01-02")];
  expect(weekendPicks(all, {}, new Set(), {}, "2026-12-30")).toEqual([]);
  expect(weekendPicks(all, { music: 4, food: 1 }, new Set(), {}, "2026-12-30").map((e) => e.id)).toEqual(["b", "a"]);
  expect(weekendPicks(all, { music: 4 }, new Set(["d"]), { d: ["A", "B"] }, "2026-12-30").map((e) => e.id)).toEqual(["d", "b"]);
});
