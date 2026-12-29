import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { join, openWhere, photo, post, sql, travel, visitor, test } from "./help";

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
  const start = await p.getByLabel("Starts").inputValue();
  await expect(p.getByText("In Paris, France.")).toBeVisible();
  await p.getByRole("button", { name: "Next" }).click();
  await p.getByLabel("Description").fill("Bring a pencil. We meet under the pyramid.");
  await p.getByText("More details").click();
  await p.getByLabel("Price in EUR").fill("1200");
  await p.locator("input[type=file]").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(p.getByAltText("Your event photo")).toBeVisible();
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
  await expect(page.locator("#main, main").getByRole("link", { name: "Post event", exact: true })).toBeVisible();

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

test("the worldwide search can't be abused or tricked", async ({ browser }) => {
  const out = await visitor(browser), a = await visitor(browser);
  expect((await out.context.request.get("/api/areas?q=paris")).status()).toBe(200);
  expect((await out.context.request.get("/api/areas?pin=1&venue=x&address=paris")).status()).toBe(401); // only for posting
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

test("the pin follows the venue and address as they are typed, until it is placed by hand", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page);
  await page.goto("/post");
  const venue = page.getByLabel("Venue name"), address = page.getByLabel("Address", { exact: true }), says = page.locator(".pin-says");
  await venue.fill("cafetunes"); await address.fill("swargate");
  await expect(says).toHaveText("We know Swargate but not “cafetunes” itself. Drag the map to the exact spot.");
  await venue.fill("Tilak Smarak Ranga Mandir"); await address.fill("Tilak Road, Pune");
  await expect(says).toContainText("Found Tilak Smarak Ranga Mandir, Tilak Road, Pune");
  await address.fill("zzz unknown lane"); await venue.fill("zzz nothing");
  await expect(says).toContainText("We couldn't find that address");
  await address.fill("busy street");
  await expect(says).toContainText("The address search is busy");

  // Once placed by hand, typing no longer moves it, unless asked.
  const map = page.locator(".mini-map");
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator("canvas")).toBeVisible({ timeout: 45_000 });
  await map.locator("canvas").focus();
  await page.keyboard.press("ArrowRight");
  await expect(says).toHaveText("The pin stays where you put it.");
  await address.fill("swargate"); await venue.fill("");
  await page.waitForTimeout(1500);
  await expect(says).toHaveText("The pin stays where you put it.");
  // Tapping the map puts the pin there, and zooming leaves it where it is.
  await map.getByRole("button", { name: "Zoom in" }).click();
  await map.locator("canvas").click({ position: { x: 60, y: 200 } });
  await expect(says).toHaveText("The pin stays where you put it.");
  await page.getByRole("button", { name: "Move the pin to the address" }).click();
  await expect(says).toHaveText("The pin is in Swargate. Drag the map to the exact spot.");

  // The event is saved exactly there, even when Next is pressed right after typing.
  const title = `Pin check ${randomUUID().slice(0, 8)}`;
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Community" }).click();
  await venue.fill("Tilak Smarak Ranga Mandir"); await address.fill("Tilak Road, Pune");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Description").fill("Checking that the pin is on the hall.");
  await page.locator("input[type=file]").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByAltText("Your event photo")).toBeVisible();
  await page.getByRole("button", { name: "Post event" }).click();
  await page.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  const [e] = await sql<{ lat: number; lng: number }>("select lat, lng from events where title = $1", [title]);
  expect(e!.lat).toBeCloseTo(18.5089, 4); expect(e!.lng).toBeCloseTo(73.8492, 4);
  expect(problems.filter((p) => !/status of 503/.test(p))).toEqual([]);
});

test("events come before places, with who posted them, and nobody is sent to a city they didn't choose", async ({ browser }) => {
  const host = await visitor(browser), me = await visitor(browser), out = await visitor(browser);
  await join(host.page, "Ravi Hosts"); await join(me.page, "Mina Looks");
  const title = `First on the list ${randomUUID().slice(0, 8)}`, e = await post(host.page, title);
  await me.page.goto("/explore");
  await expect(me.page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  const heads = await me.page.getByRole("heading", { level: 2 }).allTextContents();
  expect(heads.indexOf("Coming up")).toBeLessThan(heads.indexOf("Places in Pune"));
  await me.page.goto(`/search?q=${encodeURIComponent(title)}`);
  await expect(me.page.getByRole("link", { name: title })).toContainText("Posted by Ravi Hosts");
  await out.page.goto(`/search?q=${encodeURIComponent(title)}`); // guests are only told about checked hosts
  await expect(out.page.getByRole("link", { name: title })).toBeVisible();
  await expect(out.page.getByText("Ravi Hosts")).toHaveCount(0);
  expect(await (await out.context.request.get(`/e/${e.id}`)).text()).not.toContain("Ravi Hosts");
  // The connection says where someone is.
  const tokyo = await out.context.request.get("/calendar", { headers: { "x-vercel-ip-latitude": "35.68", "x-vercel-ip-longitude": "139.69" } });
  expect(await tokyo.text()).toContain("Tokyo");
  await out.page.goto("/explore");
  await travel(out.page, "reykjavik", /Reykjav/);
  await out.page.goto("/explore");
  await expect(out.page.getByText("Be the first to host here")).toBeVisible();
});
