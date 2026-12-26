import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { join, openWhere, photo, sql, travel, visitor, test } from "./help";

test("go to another country, look around, and post there in local time and money", async ({ browser }) => {
  const host = await visitor(browser), near = await visitor(browser), far = await visitor(browser);
  const p = host.page;
  await join(p); await join(near.page); await join(far.page);
  await p.goto("/explore");
  await travel(p, "paris france", /^Paris/);
  // The first visit finds famous places. Banks and attacks are not places to visit.
  await expect(p.getByRole("link", { name: /Eiffel Tower/ }).first()).toBeVisible();
  await expect(p.getByText("Example Bank")).toHaveCount(0);
  await expect(p.getByText("Old attack")).toHaveCount(0);
  await p.locator('a[href="/p/w19004"]').first().click(); // the place itself, not an event held there
  await p.waitForURL("**/p/w19004");
  await p.getByRole("tab", { name: "About" }).click();
  await expect(p.getByText("A famous <b>place</b> in Paris.")).toBeVisible(); // shown as text, never as HTML
  await expect(p.getByRole("link", { name: "A. Photographer" })).toHaveAttribute("href", /^https:\/\/commons\.wikimedia\.org\//);

  const title = `Louvre sketching ${randomUUID().slice(0, 8)}`;
  await p.goto("/post?place=w19004");
  await p.getByLabel("Title").fill(title);
  await p.getByRole("button", { name: "Arts & culture" }).click();
  await p.getByLabel("Details").fill("Bring a pencil. We meet under the pyramid.");
  await p.getByLabel("Price in EUR").fill("1200");
  await p.getByRole("button", { name: "Next" }).click();
  const start = await p.getByLabel("Starts").inputValue();
  await p.getByRole("button", { name: "Next" }).click();
  await expect(p.getByText("In Paris, France.")).toBeVisible();
  await p.getByRole("button", { name: "Next" }).click();
  await p.locator("input[type=file]").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(p.getByAltText("Your event photo")).toBeVisible();
  await p.getByRole("button", { name: "Next" }).click();
  await p.getByRole("button", { name: "Post event" }).click();
  await p.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  await expect(p.getByText("€1,200")).toBeVisible();
  const [e] = await sql<Record<string, string>>("select city, cc, tz, currency, place_id, to_char(starts_at at time zone tz, 'YYYY-MM-DD\"T\"HH24:MI') as local from events where title = $1", [title]);
  expect(e).toEqual({ city: "Paris", cc: "FR", tz: "Europe/Paris", currency: "EUR", place_id: "w19004", local: start });

  await near.page.goto("/explore");
  await travel(near.page, "versailles", /^Versailles/);
  await near.page.goto(`/search?q=${encodeURIComponent(title)}`);
  await expect(near.page.getByRole("link", { name: title })).toBeVisible();
  await far.page.goto(`/search?q=${encodeURIComponent(title)}`);
  await expect(far.page.getByRole("status").filter({ hasText: "0 results" })).toBeAttached();
  await far.page.goto("/world/fr");
  await expect(far.page.getByRole("link", { name: title })).toBeVisible();
  expect([...host.problems, ...near.problems, ...far.problems]).toEqual([]);
});

test("streets, browsing and the map reach anywhere", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page);
  await openWhere(page);
  const box = page.getByRole("dialog");
  await box.getByRole("searchbox").fill("東京");
  await expect(box.getByRole("button", { name: /^Tokyo/ })).toBeVisible();
  await box.getByRole("searchbox").fill("rue de rivoli");
  await box.getByRole("button", { name: "Search streets and addresses" }).click();
  await box.getByRole("button", { name: /Rue de Rivoli/ }).click();
  await expect(page.locator("button.city")).toContainText("Rue de Rivoli");
  await expect(page.locator("button.city")).toContainText("France");
  // A long name must not push the buttons beside it off the screen.
  const wide = page.viewportSize()!.width;
  for (const b of await page.locator(".top-end > *:visible").all()) { const r = (await b.boundingBox())!; expect(r.x + r.width).toBeLessThanOrEqual(wide); }

  await page.goto("/world");
  await page.getByRole("link", { name: "Fiji" }).click();
  await page.waitForURL("**/world/fj");
  await page.getByRole("button", { name: "Suva" }).click();
  await page.waitForURL("**/explore");
  await expect(page.locator("button.city")).toContainText("Suva");
  await expect(page.getByText("Be first in Suva")).toBeVisible();

  await page.goto("/map");
  await expect(page.locator(".map-box")).toHaveAttribute("data-drawn", "true", { timeout: 45_000 });
  await page.locator(".map-box canvas").click({ position: { x: 190, y: 330 } });
  const spot = page.locator(".spot");
  await expect(spot).toBeVisible();
  await expect(spot.getByRole("link", { name: "Post here" })).toHaveAttribute("href", /^\/post\?at=p-18\.\d+/);
  await spot.getByRole("button", { name: "Explore here" }).click();
  await expect(spot).toBeHidden();
  await expect(page.locator("button.city")).toContainText("Fiji");
  expect(problems).toEqual([]);
});

test("the worldwide search can't be used without an account, abused, or tricked", async ({ browser }) => {
  const out = await visitor(browser), a = await visitor(browser);
  expect((await out.context.request.get("/api/areas?q=paris")).status()).toBe(401);
  expect((await out.context.request.get("/world", { maxRedirects: 0 })).status()).toBe(307);
  await join(a.page);
  const get = async (q: string) => { const r = await a.context.request.get(`/api/areas?q=${encodeURIComponent(q)}`); return { status: r.status(), areas: (await r.json() as { areas: unknown[] }).areas }; };
  for (const q of ["%", "%%%%", "_____", "' or 1=1 --", "\\", "x".repeat(5000), "\u0000\u0000", ",,,,", "a, , b"]) expect(await get(q), q.slice(0, 10)).toEqual({ status: 200, areas: [] });
  for (const [q, name] of [["paris france", "Paris"], ["new york united states", "New York"], ["new york usa", "New York"]]) expect((await get(q!)).areas[0], q).toMatchObject({ name: expect.stringContaining(name!) });
  // A broken or made-up cookie falls back to a real place.
  for (const value of ["c999999999", "p999,999", "p1,2,%E2%80%AEevil", "c1;drop", "p48.8,2.3,<script>window.pwned=1</script>"]) {
    await a.context.addCookies([{ name: "area", value: encodeURIComponent(value), url: "http://localhost:3000" }]);
    expect((await a.page.goto("/explore"))!.status(), value).toBe(200);
  }
  expect(await a.page.evaluate(() => "pwned" in window)).toBe(false);
  for (const u of ["/world/zz", "/world/in/nope", "/p/w999999999", "/p/wabc"]) expect((await a.context.request.get(u)).status(), u).toBe(404);
  // The outside address service is protected by a limit of its own.
  const codes = [];
  for (let i = 0; i < 16; i++) codes.push((await a.context.request.get(`/api/areas?street=1&q=rivoli${i}`)).status());
  expect(codes.at(0)).toBe(200); expect(codes.at(-1)).toBe(429);
});
