import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { faults, join, post, sql, test, visitor } from "./help";

const befriend = (a: string, b: string) => sql("insert into friends(asker_id, other_id, accepted_at) values ($1, $2, now())", [a, b]);

test("friends vote on events, and only the person who asked can end it", async ({ browser }) => {
  const ann = await visitor(browser), ben = await visitor(browser), out = await visitor(browser);
  const a = await join(ann.page, "Ann Asks"), b = await join(ben.page, "Ben Votes"), tag = randomUUID().slice(0, 8);
  const one = await post(ann.page, `First pick ${tag}`), two = await post(ann.page, `Second pick ${tag}`);
  await ann.page.goto(`/vote?with=${one.id}`);
  await expect(ann.page.getByRole("checkbox", { name: new RegExp(`First pick ${tag}`) })).toBeChecked();
  await expect(ann.page.getByRole("button", { name: "Start the vote" })).toBeDisabled();
  await sql("insert into interests(user_id, event_id) values ($1, $2) on conflict do nothing", [a.id, two.id]); // puts it near the top however many events other tests post
  await ann.page.reload();
  await ann.page.getByRole("checkbox", { name: new RegExp(`Second pick ${tag}`) }).check();
  await ann.page.getByLabel("What are you planning?").fill(`Saturday ${tag}`);
  await ann.page.getByRole("button", { name: "Start the vote" }).click();
  await ann.page.waitForURL(/\/vote\/[0-9a-f-]{36}$/);
  const url = new URL(ann.page.url()).pathname, id = url.split("/")[2]!;

  await out.page.goto(url);
  await expect(out.page).toHaveURL(/\/signin/);
  await ben.page.goto(url);
  await expect(ben.page.getByRole("button", { name: "Finish the vote" })).toHaveCount(0);
  const box = ben.page.getByRole("button", { name: `Vote for Second pick ${tag}` });
  await box.click();
  await expect(box).toHaveAttribute("aria-pressed", "true");
  await expect(ben.page.locator(".poll li[data-lead=true]")).toContainText("Ben Votes");
  await ann.page.reload();
  await expect(ann.page.getByText("Ben Votes")).toBeVisible();
  await ann.page.getByRole("button", { name: "Finish the vote" }).click();
  await expect(ann.page.getByText("This vote has finished.")).toBeVisible();
  // Ben's page is out of date, so the server has to say no.
  await box.click();
  await expect(ben.page.getByRole("status").filter({ hasText: "isn't available any more" })).toBeVisible();
  expect(await sql("select 1 from poll_votes where poll_id = $1", [id])).toHaveLength(1);
  // Someone blocked can't open it.
  await sql("insert into blocks(user_id, blocked_id) values ($1, $2)", [a.id, b.id]);
  expect((await ben.page.goto(url))!.status()).toBe(404);
  expect([...await faults(ann.problems), ...(await faults(ben.problems)).filter((x) => !x.includes("404"))]).toEqual([]);
});

test("free tonight is for friends only, told once, and ends by itself", async ({ browser }) => {
  const ann = await visitor(browser), ben = await visitor(browser), cat = await visitor(browser);
  const a = await join(ann.page, "Ann Free"), b = await join(ben.page, "Ben Pal"), c = await join(cat.page, "Cat Stranger"), d = await join((await visitor(browser)).page, "Dee Pal");
  await befriend(a.id, b.id); await befriend(c.id, d.id);
  await ann.page.goto("/friends");
  for (const name of ["I'm free", "Not any more", "I'm free"]) { await ann.page.getByRole("button", { name, exact: true }).click(); await expect(ann.page.getByRole("button", { name, exact: true })).toHaveCount(0); }
  await ben.page.goto("/friends");
  await expect(ben.page.getByText("Free tonight", { exact: true })).toBeVisible();
  await cat.page.goto("/friends");
  await expect(cat.page.getByRole("heading", { name: "Free tonight?" })).toBeVisible();
  await expect(cat.page.getByText("Ann Free")).toHaveCount(0);
  expect(await sql("select user_id from notices where key like $1", [`free:${a.id}:%`])).toEqual([{ user_id: b.id }]);
  const [left] = await sql<{ h: number }>("select extract(epoch from until - now())::float / 3600 as h from free_tonight where user_id = $1", [a.id]);
  expect(left!.h).toBeGreaterThan(0); expect(left!.h).toBeLessThanOrEqual(24);
  await sql("update free_tonight set until = now() - interval '1 minute' where user_id = $1", [a.id]);
  await ben.page.reload();
  await expect(ben.page.getByText("Free tonight", { exact: true })).toHaveCount(0);
});

test("a picture to share is made on the device, and hosts see totals but never names", async ({ browser }) => {
  const host = await visitor(browser), guest = await visitor(browser), open = await visitor(browser);
  await join(host.page, "Host Numbers"); await join(guest.page, "Guest Numbers");
  const title = `रविवार की सैर ${randomUUID().slice(0, 8)}`, e = await post(host.page, title);
  await guest.page.goto(`/e/${e.id}`);
  await guest.page.getByRole("button", { name: "Share" }).click();
  const picture = guest.page.getByRole("img", { name: /with its date and place/ });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([1080, 1350]);
  const wa = new URL((await guest.page.getByRole("link", { name: "Send the link on WhatsApp" }).getAttribute("href"))!);
  expect(wa.origin).toBe("https://wa.me"); expect(wa.searchParams.get("text")).toContain(`/e/${e.id}`); expect(wa.searchParams.get("text")).toContain(title);
  await guest.page.reload(); // the same person again
  await open.page.goto(`/e/${e.id}`);
  await host.page.goto(`/e/${e.id}`); // hosts looking at their own event don't count
  await expect.poll(async () => (await sql<{ n: number }>("select n from event_views where event_id = $1", [e.id]))[0]?.n).toBe(2);
  await host.page.goto("/your-events");
  await expect(host.page.locator(".numbers", { hasText: title }).locator("dd").first()).toHaveText("2");
  await expect(host.page.getByText("Guest Numbers")).toHaveCount(0);
  await guest.page.goto("/your-events");
  await expect(guest.page.getByText(title)).toHaveCount(0);
  expect([...await faults(host.problems), ...await faults(guest.problems), ...await faults(open.problems)]).toEqual([]);
});
