import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { deleted, fill, join, openWhere, PASSWORD, photo, post, sql, visitor, test } from "./help";

test("post, discover, save, share and leave", async ({ browser }) => {
  const title = `Kite meet ${randomUUID().slice(0, 8)}`;
  const host = await visitor(browser), guest = await visitor(browser);
  await join(host.page, "Host Person");
  const event = await post(host.page, title);
  expect(event.status).toBe("approved");
  await expect(host.page.getByText("Everyone can see it now")).toBeVisible();

  // Without an account, the shared link opens the public page, which doesn't say who posted it.
  await guest.page.goto(`/e/${event.id}`);
  await expect(guest.page).toHaveURL(/\/events\/kite-meet-/);
  await expect(guest.page.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(guest.page.getByText("Host Person")).toHaveCount(0);
  await join(guest.page, "Guest Person");
  const g = guest.page;
  await g.goto("/calendar");
  await g.getByRole("button", { name: "Next day" }).click();
  await expect(g.getByRole("link", { name: title })).toBeVisible();
  // Each row on Explore shows the first dozen. Starting a little earlier keeps this one ahead of what other tests post.
  await sql("update events set starts_at = starts_at - interval '10 minutes' where id = $1", [event.id]);
  await g.goto("/explore");
  await expect(g.getByRole("link", { name: title }).first()).toBeAttached();
  await g.goto("/map");
  if ((g.viewportSize()?.width ?? 0) < 1000) await g.getByRole("button", { name: "Show list" }).click();
  await expect(g.getByRole("link", { name: title }).last()).toBeVisible();
  await g.goto(`/search?q=${encodeURIComponent(title)}`);
  await g.getByRole("link", { name: title }).click();
  await g.waitForURL(`**/e/${event.id}`);
  await expect(g.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(g.getByText("<b>Not bold</b>")).toBeVisible();

  await g.getByRole("button", { name: "Interested" }).click();
  await expect(g.getByText("1 interested")).toBeVisible();
  await g.reload();
  await expect(g.getByRole("button", { name: "Interested" })).toHaveAttribute("aria-pressed", "true");

  const ics = await g.request.get(`/e/${event.id}/calendar`);
  expect(ics.headers()["content-type"]).toContain("text/calendar");
  expect(await ics.text()).toContain(`SUMMARY:${title}`);

  // Leaving takes the event, its photo and the account with it.
  const h = host.page;
  await h.goto("/account");
  await h.getByRole("button", { name: "Delete account" }).click();
  await h.getByLabel("Enter your password to confirm").fill(PASSWORD);
  await h.getByRole("button", { name: "Delete everything" }).click();
  await h.waitForURL("**/?bye=1");
  expect(await sql("select 1 from events where id = $1", [event.id])).toHaveLength(0);
  expect((await g.goto(`/e/${event.id}`))!.status()).toBe(404);

  const real = [...host.problems, ...guest.problems].filter((p) => !/status of 404/.test(p));
  expect(real).toEqual([]);
});

test("moving around by touch, mouse and keyboard", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page);
  await page.goto("/calendar");
  const title = page.getByRole("heading", { level: 2 }).first();
  const today = await title.textContent();
  // A key pressed while the page is still starting up is lost, so press until the calendar listens.
  await expect(async () => { await page.keyboard.press("ArrowRight"); await expect(title).not.toHaveText(today!, { timeout: 1500 }); }).toPass({ timeout: 20_000 });
  await page.getByRole("button", { name: "Today" }).click();
  await expect(title).toHaveText(today!);
  await page.getByRole("button", { name: "Show the whole month" }).click();
  await expect(page.getByRole("button", { name: "Next month" })).toBeVisible();
  await openWhere(page);
  await page.getByRole("dialog").getByRole("searchbox").fill("delhi");
  await page.getByRole("dialog").getByRole("button", { name: /^Delhi/ }).first().click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: /^Delhi/ }).first()).toBeVisible();
  await page.goto("/explore");
  await page.getByRole("link", { name: /India Gate/ }).first().click();
  await page.waitForURL("**/p/india-gate");
  await page.getByRole("button", { name: "Back" }).click();
  await page.waitForURL("**/explore");
  expect(problems).toEqual([]);
});

test("the map really draws, and its pins open", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page);
  await page.goto("/map");
  await expect(page.locator(".map-box")).toHaveAttribute("data-drawn", "true", { timeout: 45_000 });
  await expect(page.locator(".pin").first()).toBeVisible();
  await page.goto("/p/gateway-of-india");
  const wide = (page.viewportSize()?.width ?? 0) >= 1000;
  if (wide) await expect(page.locator(".pin b")).toHaveText("Gateway of India");
  else { await page.locator(".mini-map").scrollIntoViewIfNeeded(); await expect(page.locator(".mini-map canvas")).toBeVisible({ timeout: 45_000 }); }
  const real = [];
  for (const p of problems) if (!(await deleted(p))) real.push(p);
  expect(real).toEqual([]);
});

test("nothing moves under a finger when the page finishes loading", async ({ browser }) => {
  const host = await visitor(browser), { page, context } = await visitor(browser);
  await join(host.page); await join(page);
  const e = await post(host.page, `Steady ${randomUUID().slice(0, 8)}`);
  await context.route("**/_next/static/chunks/*.js", async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => {}); });
  await page.goto(`/e/${e.id}`, { waitUntil: "commit" });
  const going = page.getByRole("button", { name: "I'm going" });
  await going.waitFor();
  await expect(page.locator(".yours")).toHaveCount(0); // seen before the app's code arrived
  const before = await going.boundingBox();
  await expect(page.locator(".yours")).toContainText("your time");
  expect(await going.boundingBox()).toEqual(before);
});

test("a tap the moment an event appears isn't swallowed by the photo's animation", async ({ browser }) => {
  const { page, context } = await visitor(browser);
  await join(page);
  const e = await post(page, `Quick ${randomUUID().slice(0, 8)}`);
  for (let i = 0; i < 4; i++) {
    // Twice with the app's code held back, as on a slow phone: Safari used to ignore taps for as long as that took.
    if (i === 2) { await page.waitForLoadState("networkidle"); await context.route("**/_next/static/chunks/*.js", async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.continue().catch(() => {}); }); }
    await page.goto(`/e/${e.id}`, { waitUntil: "commit" });
    const more = page.locator('button[aria-label="More options"]:enabled');
    await more.waitFor();
    const at = (await more.boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); // a bare tap: no waiting for things to settle
    await expect(page.getByRole("dialog")).toBeVisible();
  }
});

test("moving between days still animates cleanly after the server has replied with a newer key", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page); // and no reload after it: the page keeps the key it was opened with
  await openWhere(page);
  await page.getByRole("dialog").getByRole("searchbox").fill("paris france");
  await page.getByRole("dialog").getByRole("button", { name: /^Paris/ }).first().click();
  await expect(page.locator("button.city")).toContainText("Paris");
  for (let i = 0; i < 2; i++) { await page.getByRole("button", { name: "Next day" }).click(); await page.waitForTimeout(500); }
  expect(problems).toEqual([]);
});

test("a lost connection keeps the page and says so", async ({ browser }) => {
  const { page } = await visitor(browser);
  await join(page);
  await page.goto("/calendar");
  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  const sorry = page.getByText("That didn't go through. Check your connection and try again.");
  await openWhere(page);
  await page.getByRole("dialog").getByRole("searchbox").fill("delhi");
  await page.getByRole("dialog").getByRole("button", { name: /^Delhi/ }).first().click();
  await expect(sorry).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pune/ }).first()).toBeVisible();
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(sorry).toBeVisible();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
});

test("a tap made before the page has finished waking up still counts", async ({ browser }) => {
  const { page, context } = await visitor(browser);
  await join(page);
  // Hold the app's code back, as a slow phone would.
  await context.route("**/_next/static/chunks/*.js", async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
  await page.goto("/calendar", { waitUntil: "commit" });
  await page.getByRole("button", { name: /^Pune/ }).first().click();
  await expect(page.getByRole("dialog")).toBeHidden(); // proves the tap really was early
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
});

test("without an account, the app itself stays shut", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await page.goto("/");
  await page.getByRole("link", { name: "Open hangnear" }).click();
  await expect(page).toHaveURL(/\/signin/);
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  for (const u of ["/calendar", "/map", "/explore", "/search?q=museum", "/world", "/friends", "/notices", "/trip", "/security", `/u/${randomUUID()}`, `/e/${randomUUID()}/chat`, `/e/${randomUUID()}/guests`, `/post/${randomUUID()}`, "/post", "/account", "/reports", "/nothing/here"]) {
    const r = await page.request.get(u, { maxRedirects: 0 });
    expect(r.status(), u).toBe(307);
    expect(r.headers().location, u).toContain("/signin?next=");
    const inside = await page.request.get(u, { maxRedirects: 0, headers: { RSC: "1" } });
    expect(await inside.text(), u).not.toMatch(/Shaniwar|startsAt/);
  }
  // Signing up goes back to the page they asked for.
  await page.goto("/search?q=museum");
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Name").fill("New Person");
  await page.getByLabel("Email").fill(`t-${randomUUID()}@test.invalid`);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/search?q=museum");
  expect(problems).toEqual([]);
});

test("an update to hangnear while someone is posting loses nothing", async ({ browser }) => {
  const { page } = await visitor(browser);
  await join(page);
  // The first save carries the name of an action this server has never heard of, as an old page would.
  await page.route("**/post", (r) => (r.request().method() === "POST" ? r.continue({ headers: { ...r.request().headers(), "next-action": "60" + "0".repeat(40) } }) : r.continue()));
  const title = `Kept ${randomUUID().slice(0, 8)}`;
  await fill(page, title);
  await page.getByRole("button", { name: "Post event" }).click();
  await expect(page.getByText("Your event is still here")).toBeVisible();
  await page.unroute("**/post");
  await expect(page.locator(".preview").getByText(title)).toBeVisible();
  await page.getByRole("button", { name: "Post event" }).click();
  await page.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
});

test("a tap React turned away while taking over a button is carried out once", async ({ browser }) => {
  const { page } = await visitor(browser);
  await join(page);
  const city = page.getByRole("button", { name: /^Pune/ }).first(), box = page.getByRole("dialog");
  await city.click(); await expect(box).toBeVisible(); await page.keyboard.press("Escape"); await expect(box).toBeHidden(); // certainly awake
  await city.evaluate((b) => {
    const w = window as unknown as { taps: number }; w.taps = 0;
    b.addEventListener("click", () => w.taps++);
    document.addEventListener("click", (e) => e.stopPropagation(), { capture: true, once: true }); // what React does to a tap it can't take yet
  });
  await city.click();
  await expect(box).toBeVisible();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { taps: number }).taps)).toBe(1);
});

test("text typed before the page has finished waking up is kept", async ({ browser }) => {
  const { page } = await visitor(browser);
  await page.route("**/_next/static/**/*.js*", async (r) => { await new Promise((x) => setTimeout(x, 1200)); await r.continue().catch(() => {}); });
  await page.goto("/signup", { waitUntil: "commit" });
  await page.getByLabel("Name").fill("Early Bird");
  await page.waitForFunction(() => Object.keys(document.querySelector("input[name=name]")!).some((k) => k.startsWith("__reactProps")));
  await page.waitForTimeout(200);
  await expect(page.getByLabel("Name")).toHaveValue("Early Bird");
  await page.unroute("**/_next/static/**/*.js*");
  await join(page);
  await page.route("**/_next/static/**/*.js*", async (r) => { await new Promise((x) => setTimeout(x, 1200)); await r.continue().catch(() => {}); });
  await page.goto("/post", { waitUntil: "commit" });
  await page.getByLabel("Title").fill("Typed very early");
  await page.waitForFunction(() => Object.keys(document.querySelector("input[name=title]")!).some((k) => k.startsWith("__reactProps")));
  await expect(page.locator(".preview").getByText("Typed very early")).toBeAttached();
  await expect(page.getByLabel("Title")).toHaveValue("Typed very early");
});

test("a bad word stops the post, signs out and locks the account for two minutes", async ({ browser }) => {
  const { page } = await visitor(browser), other = await visitor(browser);
  const me = await join(page);
  const signIn = async (p: typeof page) => { await p.getByLabel("Email").fill(me.email); await p.getByLabel("Password", { exact: true }).fill(PASSWORD); await p.getByRole("button", { name: "Sign in", exact: true }).click(); };
  const locked = async (word: string) => {
    await page.waitForURL("**/signin?locked=1");
    await expect(page.getByRole("alert").filter({ hasText: `“${word}” isn't allowed on hangnear` })).toContainText("locked your account for 2 minutes");
    const [u] = await sql<{ s: number }>("select extract(epoch from locked_until - now())::int s from \"user\" where id = $1", [me.id]);
    expect(u!.s).toBeGreaterThan(100); expect(u!.s).toBeLessThanOrEqual(120);
    expect(await sql("select 1 from session where user_id = $1", [me.id])).toHaveLength(0);
  };
  const waitOver = () => sql("update \"user\" set locked_until = now() - interval '1 second' where id = $1", [me.id]);
  await other.page.goto("/signin"); await signIn(other.page); await other.page.waitForURL("**/calendar");

  await page.goto("/post");
  await page.getByLabel("Title").fill("Free n*des party");
  await page.getByRole("button", { name: "Community" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await locked("n*des");
  await other.page.goto("/calendar"); await expect(other.page).toHaveURL(/signin/); // other devices too
  await signIn(page);
  await expect(page.getByText(/Try again in \d+ seconds/)).toBeVisible();
  await waitOver();
  await signIn(page); await page.waitForURL("**/calendar");

  // Past the form's own check, the server still says no.
  const title = `Clean ${randomUUID().slice(0, 8)}`;
  await fill(page, title);
  await page.route("**/post", (r) => (r.request().method() === "POST" ? r.continue({ postData: r.request().postData()!.replace(title, "Fucking party") }) : r.continue()));
  await page.getByRole("button", { name: "Post event" }).click();
  await locked("fucking");
  expect(await sql("select 1 from events where owner_id = $1", [me.id])).toHaveLength(0);
  await waitOver();
  await signIn(page); await page.waitForURL("**/calendar");

  await page.goto("/account");
  await page.getByRole("button", { name: "Change name" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Sexy Bitch");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await locked("sexy");
});

test("switching between map and satellite: remembered, credited, and safe when satellite fails", async ({ browser }) => {
  const { page, context, problems } = await visitor(browser);
  await join(page);
  await page.goto("/map");
  const box = page.locator(".map-box"), credit = box.locator(".maplibregl-ctrl-attrib-inner"), logo = box.getByRole("link", { name: "MapTiler logo" });
  const map = page.getByRole("button", { name: "Map", exact: true }), satellite = page.getByRole("button", { name: "Satellite", exact: true });
  await expect(box).toHaveAttribute("data-drawn", "true", { timeout: 45_000 });
  await expect(box).toHaveAttribute("data-view", "satellite");
  await expect(satellite).toHaveAttribute("aria-pressed", "true");
  await expect(logo).toBeVisible();
  await expect(credit).toContainText("© MapTiler © OpenStreetMap contributors");
  await page.waitForTimeout(6000);
  await expect(credit).toBeVisible(); // MapTiler asks for this one to stay

  await map.click();
  await expect(box).toHaveAttribute("data-view", "map");
  await expect(logo).toHaveCount(0);
  await expect(credit).toContainText("OpenFreeMap");
  await expect(credit).not.toContainText("MapTiler ©");
  await expect(credit).toBeHidden({ timeout: 10_000 });
  await box.locator(".maplibregl-ctrl-attrib-button").click();
  await expect(credit).toContainText("OpenStreetMap");
  await expect(page.locator(".pin").first()).toBeVisible();
  await page.reload();
  await expect(box).toHaveAttribute("data-view", "map", { timeout: 30_000 });
  await expect(map).toHaveAttribute("aria-pressed", "true");
  await satellite.click();
  await expect(box).toHaveAttribute("data-view", "satellite");
  await expect(logo).toBeVisible();
  expect(problems).toEqual([]);

  // Photos refused, though the style itself arrives. Then the whole service refuses.
  await context.route("https://api.maptiler.com/tiles/satellite-v4/*/**", (r) => r.fulfill({ status: 403, headers: { "access-control-allow-origin": "*" }, body: "no" }));
  await page.reload();
  await expect(box).toHaveAttribute("data-view", "map", { timeout: 30_000 });
  await expect(page.getByText("Satellite photos aren't loading")).toBeVisible();
  await context.route("https://api.maptiler.com/**", (r) => r.fulfill({ status: 403, headers: { "access-control-allow-origin": "*" }, body: "Invalid key" }));
  await page.reload();
  await expect(box).toHaveAttribute("data-drawn", "true", { timeout: 45_000 });
  await expect(box).toHaveAttribute("data-view", "map");
  await satellite.click();
  await expect(page.getByText("Satellite photos aren't loading")).toBeVisible();
  await expect(map).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".pin").first()).toBeVisible();
});

test("the map has a pin for every listed place, all in view", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page);
  await page.goto("/map");
  await expect(page.locator(".map-box")).toHaveAttribute("data-drawn", "true", { timeout: 45_000 });
  if (page.viewportSize()!.width < 900) await page.getByRole("button", { name: "Show list" }).click();
  const listed = await page.locator('.cards:visible a[href^="/p/"]').evaluateAll((a) => [...new Set(a.map((x) => x.getAttribute("href")!.slice(3)))].sort());
  expect(listed.length).toBeGreaterThan(5);
  const pins = () => page.locator(".pin.place").evaluateAll((a) => a.map((x) => (x as HTMLElement).dataset.keys!).sort());
  await expect.poll(pins).toEqual(listed);
  const map = (await page.locator(".map-box").boundingBox())!;
  await expect.poll(async () => (await page.locator(".pin.place .stack").evaluateAll((a) => a.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })))
    .every(([l, t, r, b]) => l! >= map.x && t! >= map.y && r! <= map.x + map.width && b! <= map.y + map.height)).toBe(true);
  expect(problems).toEqual([]);
});

test("posting asks for the main things first and still needs everything it did before", async ({ browser }) => {
  const { page } = await visitor(browser);
  await join(page);
  await page.goto("/post");
  const next = page.getByRole("button", { name: "Next" }), send = page.getByRole("button", { name: "Post event" });
  for (const later of ["Description", "Price in INR", "Repeat"]) await expect(page.getByLabel(later)).toHaveCount(0);
  await next.click(); await expect(page.getByText("Title needs at least 4 characters")).toBeVisible();
  await page.getByLabel("Title").fill("Morning walk");
  await next.click(); await expect(page.getByText("Choose a category")).toBeVisible();
  await page.getByRole("button", { name: "Community" }).click();
  const ends = await page.getByLabel("Ends").inputValue();
  await page.getByLabel("Ends").fill(await page.getByLabel("Starts").inputValue());
  await next.click(); await expect(page.getByText("The end must be after the start")).toBeVisible();
  await page.getByLabel("Ends").fill(ends);
  await page.getByLabel("Venue name").fill("");
  await next.click(); await expect(page.getByText("Venue is needed")).toBeVisible();
  await page.getByLabel("Place", { exact: true }).selectOption("sarasbaug");
  await next.click();
  await expect(page.getByLabel("Price in INR")).toBeHidden();
  await send.click(); await expect(page.getByText("Tell people a little more")).toBeVisible();
  await page.getByLabel("Description").fill("A slow walk around the garden.");
  await send.click(); await expect(page.getByText("Add a photo", { exact: true })).toBeVisible();
  await page.locator("input[type=file]").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByAltText("Your event photo")).toBeVisible();
  // A mistake in a folded field opens the fold.
  await page.getByText("More details").click();
  await page.getByLabel("Price in INR").fill("ten");
  await page.getByText("More details").click();
  await expect(page.getByLabel("Price in INR")).toBeHidden();
  await send.click(); await expect(page.getByText("Use a whole number, or 0 if it's free")).toBeVisible();
});
