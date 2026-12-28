import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { join, photo, post, sql, test, visitor } from "./help";

const name = (s: string) => `${s} ${randomUUID().slice(0, 6)}`;
const notices = (user: string) => sql<{ title: string }>("select title from notices where user_id = $1 order by created_at, title", [user]);
const titles = async (user: string) => (await notices(user)).map((n) => n.title);
const tick = (page: Page, secret = process.env.CRON_SECRET) => page.request.get("/api/tick", { headers: { authorization: `Bearer ${secret}` } });
const come = async (p: Page, id: string) => { await p.goto(`/e/${id}`); await p.getByRole("button", { name: "I'm going" }).click(); await expect(p.getByText("You're going", { exact: true })).toBeVisible(); };

test("reminders, changes and cancellations reach people once", async ({ browser }) => {
  const host = await visitor(browser), guest = await visitor(browser);
  const H = await join(host.page, "Hema Host"), G = await join(guest.page, "Gita Guest");
  await guest.page.goto(`/u/${H.id}`);
  await guest.page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(guest.page.getByRole("button", { name: "Following" })).toBeVisible();
  const title = name("Reminder"), e = await post(host.page, title);
  await expect.poll(() => titles(G.id)).toEqual(["New from Hema Host"]);
  await come(guest.page, e.id);
  await sql("update events set starts_at = now() + interval '20 hours', ends_at = now() + interval '22 hours' where id = $1", [e.id]);
  expect((await tick(guest.page, "wrong")).status()).toBe(404);
  expect((await guest.page.request.get("/api/tick")).status()).toBe(404);
  await Promise.all([tick(host.page), tick(host.page)]); // even two at once
  // Counted for the new time: a reminder run already under way may have used the old one.
  const [{ at } = { at: "" }] = await sql<{ at: string }>("select floor(extract(epoch from starts_at) * 1000)::bigint::text at from events where id = $1", [e.id]);
  expect(await sql("select 1 from notices where user_id = $1 and key = $2 and title = $3", [G.id, `day:${e.id}:${at}`, `Coming up: ${title}`])).toHaveLength(1);
  await sql("update events set starts_at = now() + interval '50 minutes' where id = $1", [e.id]);
  await tick(host.page); await tick(host.page);
  expect((await titles(G.id)).filter((t) => t === `Starting soon: ${title}`)).toHaveLength(1);

  await guest.page.goto("/notices");
  await expect(guest.page.getByText(`Starting soon: ${title}`)).toBeVisible();
  await expect.poll(async () => (await sql("select 1 from notices where user_id = $1 and read_at is null", [G.id])).length).toBe(0);

  await sql("update events set starts_at = now() + interval '3 days', ends_at = now() + interval '4 days' where id = $1", [e.id]);
  const p = host.page;
  await p.goto(`/post/${e.id}`);
  const start = await p.getByLabel("Starts").inputValue();
  await p.getByLabel("Starts").fill(start.replace(/T.*/, "T07:00"));
  await p.getByRole("button", { name: "Next" }).click();
  await p.getByRole("button", { name: "Save changes" }).click();
  await p.waitForURL(`**/e/${e.id}`);
  await expect.poll(() => titles(G.id)).toContain(`${title} has changed`);
  await p.getByRole("button", { name: "More options" }).click();
  await p.getByRole("button", { name: "Delete event" }).click();
  await p.getByRole("button", { name: "Delete", exact: true }).click();
  await p.waitForURL("**/account");
  await expect.poll(() => titles(G.id)).toContain(`${title} was cancelled`);
  for (const v of [host, guest]) expect(v.problems.filter((x) => !/404/.test(x))).toEqual([]);
});

test("only people who were there can add photos and rate", async ({ browser }) => {
  const host = await visitor(browser), there = await visitor(browser), missed = await visitor(browser);
  const H = await join(host.page, "Hema Host"), T = await join(there.page, "Tara There"); await join(missed.page, "Mina Missed");
  const e = await post(host.page, name("Memories"));
  await come(there.page, e.id); await come(missed.page, e.id);
  await expect(there.page.getByText("Shared album")).toHaveCount(0); // not before it starts
  await sql("update going set checked_in_at = now() where event_id = $1 and user_id = $2", [e.id, T.id]);
  await sql("update events set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour' where id = $1", [e.id]);

  const p = there.page;
  await p.reload();
  await p.locator(".photos input[type=file]").setInputFiles({ name: "m.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(p.getByAltText("Photo by Tara There")).toBeVisible();
  await p.getByRole("radio", { name: "4 stars" }).check({ force: true });
  await p.getByLabel("Anything to add?").fill("Lovely <i>walk</i>");
  const wait = p.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await p.getByRole("button", { name: "Send rating" }).click();
  const r = await wait, { cookie: _, "content-length": __, host: ___, ...h } = await r.allHeaders();
  void [_, __, ___];
  await expect.poll(async () => (await sql("select 1 from ratings where event_id = $1", [e.id])).length).toBe(1);

  await missed.page.goto(`/e/${e.id}`);
  await expect(missed.page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await missed.page.content()).not.toContain("Photo by Tara There"); // the album is only for those who went
  await expect(missed.page.getByText("Add photo")).toHaveCount(0);
  await expect(missed.page.getByText("How was it?")).toHaveCount(0);
  await expect(missed.page.getByRole("button", { name: /Remove photo/ })).toHaveCount(0);
  for (const v of [missed, host]) await v.context.request.post(r.url(), { headers: Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(":"))), data: r.postDataBuffer()! });
  expect(await sql("select user_id from ratings where event_id = $1", [e.id])).toEqual([{ user_id: T.id }]);

  await missed.page.goto(`/u/${H.id}`);
  await expect(missed.page.getByText("4.0 from 1 rating")).toBeVisible();
  await expect(missed.page.getByText("Lovely <i>walk</i>")).toBeVisible();
  await host.page.goto(`/e/${e.id}`);
  await host.page.getByRole("button", { name: "Remove photo by Tara There" }).click();
  await expect.poll(async () => (await sql("select 1 from memories where event_id = $1", [e.id])).length).toBe(0);
  expect(await sql("select 1 from photos where owner_id = $1", [T.id])).toHaveLength(0);
});

test("a photo picked before the page has finished waking up is still added, once", async ({ browser }) => {
  const { page: first, context } = await visitor(browser);
  const me = await join(first, "Early Bird"), e = await post(first, name("Early"));
  await sql("update events set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour' where id = $1", [e.id]);
  // A tab of its own: leaving the first one while its map still loads would log a cancelled download.
  const page = await context.newPage(), problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const held = "**/_next/static/chunks/*.js";
  await context.route(held, async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue().catch(() => {}); });
  await page.goto(`/e/${e.id}`, { waitUntil: "commit" });
  const input = page.locator(".photos input[type=file]");
  await input.setInputFiles({ name: "m.jpg", mimeType: "image/jpeg", buffer: await photo() });
  expect(await input.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps")))).toBe(false); // proves it really was early
  await expect(page.getByAltText("Photo by Early Bird")).toBeVisible({ timeout: 20_000 });
  expect(await sql("select 1 from memories where event_id = $1 and user_id = $2", [e.id, me.id])).toHaveLength(1);
  expect(problems).toEqual([]);
});

test("a trip shows what's on for the dates picked", async ({ browser }) => {
  const { page, problems } = await visitor(browser), title = name("Trip");
  await join(page);
  const e = await post(page, title);
  await sql("update events set starts_at = now() + interval '10 days', ends_at = now() + interval '10 days 2 hours' where id = $1", [e.id]);
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  await page.goto("/trip");
  await expect(page.getByText(title)).toHaveCount(0);
  await page.goto(`/trip?from=${day(9)}&to=${day(12)}`);
  await expect(page.getByText(title)).toBeVisible();
  await page.getByLabel("Where to?").fill("paris france");
  await page.getByRole("button", { name: /^Paris/ }).first().click();
  await expect(page.getByRole("heading", { name: "Paris, France" })).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
  for (const bad of ["at=c999999999", "at=%00&from=2020-01-01", "from=9999-99-99&to=x", "from[]=1"]) expect((await page.request.get(`/trip?${bad}`)).status(), bad).toBe(200);
  expect(problems).toEqual([]);
});
