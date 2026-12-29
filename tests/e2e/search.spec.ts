import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { faults, join, post, sql, test, travel, visitor } from "./help";

const box = (p: Page) => p.getByRole("searchbox");
const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("search forgives typing slips, understands towns, and never leaves an empty page", async ({ browser }) => {
  const { page: p, problems } = await visitor(browser);
  await p.goto("/search");
  await expect(p.getByRole("heading", { name: "Today's picks" })).toBeVisible();
  await p.getByRole("button", { name: "Surprise me" }).click();
  const card = p.locator(".surprise a.card"), first = await card.getAttribute("href");
  await p.getByRole("button", { name: "Another one" }).click();
  await expect(card).not.toHaveAttribute("href", first!);

  await box(p).fill("musuem");
  await expect(p.getByText("Showing results for museum")).toBeVisible();
  await expect(p.getByRole("link", { name: /Kelkar Museum/ })).toBeVisible();
  await p.getByRole("button", { name: "museum", exact: true }).click();
  await expect(box(p)).toHaveValue("museum");
  await expect(p).toHaveURL(/q=museum$/);

  // Nothing fits: no blank page, and ways to go on.
  await box(p).fill("qqxxqqxx");
  await expect(p.getByRole("heading", { name: "No matches" })).toBeVisible();
  await expect(p.getByRole("heading", { name: "Meanwhile, worth a look" })).toBeVisible();
  await p.getByRole("button", { name: "Search famous places worldwide" }).click();
  await expect(p.getByText("No famous place has that name.")).toBeVisible();
  await box(p).fill("busybusy");
  await p.getByRole("button", { name: "Search famous places worldwide" }).click();
  await expect(p.getByText("This search is busy. Try again in a minute.")).toBeVisible();

  // A town in the words takes you there and keeps looking for the rest.
  await box(p).fill("pubs in paris");
  await expect(p.getByRole("heading", { name: "Look for “pubs” in" })).toBeVisible();
  await p.getByRole("button", { name: /^Paris.*France/ }).first().click();
  await expect(p.locator("button.city")).toContainText("Paris");
  await expect(box(p)).toHaveValue("pubs");
  await expect(p.getByRole("link", { name: /Test Arms/ }).first()).toBeVisible();
  await p.getByRole("button", { name: "Nearest" }).click();
  await expect(p.getByRole("button", { name: "Nearest" })).toHaveAttribute("aria-pressed", "true");
  expect(await wide(p)).toBeLessThanOrEqual(0);
  await p.evaluate(() => Promise.all(document.getAnimations().filter((x) => x instanceof CSSTransition).map((x) => x.finished.catch(() => {})))); // judge the button once its colour has settled
  const { violations } = await new AxeBuilder({ page: p }).exclude(".maplibregl-map").analyze();
  expect(violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => `${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  expect((await faults(problems)).filter((x) => !/503/.test(x))).toEqual([]);
});

test("the box, the address and the back button agree", async ({ browser }) => {
  const { page: p, problems } = await visitor(browser);
  await p.goto("/search?c=culture");
  await box(p).pressSequentially("museum", { delay: 20 });
  await expect(p).toHaveURL(/q=museum&c=culture$/);
  await p.getByRole("link", { name: "Show everything" }).click();
  await expect(p).toHaveURL(/\/search$/);
  await expect(box(p)).toHaveValue("");

  // The same without a pause, again and again: the link always wins.
  for (const word of ["fort", "park", "temple"]) {
    await p.goto("/search?c=culture");
    await box(p).fill(word);
    await p.getByRole("link", { name: "Show everything" }).click();
    await expect(p).toHaveURL(/\/search$/);
    await expect(box(p)).toHaveValue("");
  }

  await box(p).fill("kelkar"); // opened at once, before the address has caught up
  await p.getByRole("link", { name: /Kelkar Museum/ }).click();
  await p.waitForURL("**/p/**");
  await p.goBack();
  await expect(box(p)).toHaveValue("kelkar");
  // It's remembered on this device only, and can be forgotten.
  await p.getByRole("button", { name: "Clear search" }).click();
  await expect(p.getByText("Lately, on this device")).toBeVisible();
  await p.reload();
  await p.getByRole("button", { name: "kelkar", exact: true }).click();
  await expect(box(p)).toHaveValue("kelkar");
  await p.getByRole("button", { name: "Clear search" }).click();
  await p.getByRole("button", { name: "Forget these" }).click();
  await expect(p.getByText("Lately, on this device")).toBeHidden();
  expect(await p.evaluate(() => localStorage.getItem("searches"))).toBeNull();
  expect(await faults(problems)).toEqual([]);
});

test("events far away are found, but never blocked, hidden or by a guest's guess at the host", async ({ browser }) => {
  const host = await visitor(browser), me = await visitor(browser), out = await visitor(browser), tag = `q${randomUUID().slice(0, 8)}`;
  const ann = await join(host.page, `Ann ${tag}host`), ben = await join(me.page, "Ben Looks");
  const e = await post(host.page, `Lantern ${tag}`);
  for (const v of [me, out]) { await v.page.goto("/explore"); await travel(v.page, "paris", /Paris/); await v.page.goto(`/search?q=${tag}`); await expect(v.page.getByRole("heading", { name: "Further away" })).toBeVisible(); await expect(v.page.getByRole("link", { name: new RegExp(tag) })).toBeVisible(); }
  const get = async (v: typeof me, q: string) => (await (await v.context.request.get(`/api/search?q=${encodeURIComponent(q)}`)).json() as { events: { id: string; host: string; hostId: string }[] }).events;
  const [seen] = await get(out, tag);
  expect(seen).toMatchObject({ id: e.id, host: "", hostId: "" });
  expect(await get(out, `${tag}host`)).toEqual([]);
  await sql("insert into blocks(user_id, blocked_id) values ($1, $2)", [ann.id, ben.id]);
  expect(await get(me, tag)).toEqual([]);
  await sql("update events set status = 'hidden' where id = $1", [e.id]);
  expect(await get(out, tag)).toEqual([]);
  for (const q of ["%", "_", "\\", "' or 1=1 --", "\u0000", "x".repeat(5000), ""]) { const r = await out.context.request.get(`/api/search?q=${encodeURIComponent(q)}`); expect(r.status(), q.slice(0, 9)).toBe(200); expect((await r.json()).events).toEqual([]); }
});

test("asking outside is limited", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "the server is the same for every browser");
  const v = await visitor(browser), codes = [];
  await join(v.page);
  for (let i = 0; i < 17; i++) codes.push((await v.context.request.get(`/api/search?famous=1&q=louvre${i}`)).status());
  expect(codes[0]).toBe(200); expect(codes.at(-1)).toBe(429);
});
