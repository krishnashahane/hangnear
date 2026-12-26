import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { crown, join, PASSWORD, post, sql, visitor } from "./help";

test("post, approve, discover, save, share and leave", async ({ browser }) => {
  const title = `Kite meet ${randomUUID().slice(0, 8)}`;
  const host = await visitor(browser), owner = await visitor(browser), guest = await visitor(browser);
  await join(host.page, "Host Person");
  const event = await post(host.page, title);
  expect(event.status).toBe("pending");
  await expect(host.page.getByText("Sent for review.")).toBeVisible();

  // Signed-out visitors only ever get the sign-in page. Members can't see it until it is approved.
  await guest.page.goto(`/e/${event.id}`);
  await expect(guest.page).toHaveURL(/\/signin\?next=/);
  await expect(guest.page.getByText(title)).toHaveCount(0);
  await join(guest.page, "Guest Person");
  expect((await guest.page.goto(`/e/${event.id}`))!.status()).toBe(404);
  await guest.page.goto(`/search?q=${encodeURIComponent(title)}`);
  await expect(guest.page.getByText("No events match").or(guest.page.getByText("No matches")).or(guest.page.getByText("No events are posted"))).toBeVisible();

  const o = await join(owner.page, "Owner Person");
  expect((await owner.page.goto("/review"))!.status()).toBe(404);
  await crown(o.id);
  await owner.page.goto("/review");
  await owner.page.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Approve" }).click();
  await expect(owner.page.getByText("Approved and public")).toBeVisible();

  const g = guest.page;
  await g.goto("/calendar");
  await g.getByRole("button", { name: "Next day" }).click();
  await expect(g.getByRole("link", { name: title })).toBeVisible();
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

  const real = [...host.problems, ...owner.problems, ...guest.problems].filter((p) => !/status of 404/.test(p));
  expect(real).toEqual([]);
});

test("moving around by touch, mouse and keyboard", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await join(page);
  await page.goto("/calendar");
  const title = page.getByRole("heading", { level: 2 }).first();
  const today = await title.textContent();
  await page.keyboard.press("ArrowRight");
  await expect(title).not.toHaveText(today!);
  await page.getByRole("button", { name: "Today" }).click();
  await expect(title).toHaveText(today!);
  await page.getByRole("button", { name: "Show the whole month" }).click();
  await expect(page.getByRole("button", { name: "Next month" })).toBeVisible();
  await page.getByRole("button", { name: /Change city|Pune/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delhi" }).click();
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
  expect(problems).toEqual([]);
});

test("a lost connection keeps the page and says so", async ({ browser }) => {
  const { page } = await visitor(browser);
  await join(page);
  await page.goto("/calendar");
  await page.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  const sorry = page.getByText("That didn't go through. Check your connection and try again.");
  await page.getByRole("button", { name: /Change city|Pune/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Delhi" }).click();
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
  await page.getByRole("button", { name: /Change city|Pune/ }).first().click();
  await expect(page.getByRole("dialog")).toBeHidden(); // proves the tap really was early
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
});

test("without an account, only signing in and signing up are possible", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  await page.goto("/");
  await page.getByRole("link", { name: "Open hangnear" }).click();
  await expect(page).toHaveURL(/\/signin/);
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  for (const u of ["/calendar", "/map", "/explore", "/search?q=museum", "/p/marine-drive", `/e/${randomUUID()}`, "/post", "/account", "/review", "/nothing-here"]) {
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
