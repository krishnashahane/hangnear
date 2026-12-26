import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { crown, join, post, sql, visitor, test } from "./help";

/** Other tests delete their events and photos, or have them taken down, while these run. A photo that should still be there counts as broken. */
async function deleted(text: string) {
  const event = /\/e\/([0-9a-f-]{36})/.exec(text)?.[1], photo = /\/api\/photos\/([0-9a-f-]{36})/.exec(text)?.[1];
  if (event) return !(await sql("select 1 from events where id = $1 and status = 'approved'", [event])).length;
  return !!photo && !(await sql("select 1 from photos where url like $1", [`%${photo}%`])).length;
}

/** Follows every link on the site as one kind of visitor. */
async function crawl(page: import("@playwright/test").Page, starts: string[]) {
  const seen = new Set(starts), broken: string[] = [], outside = new Set<string>();
  for (const url of seen) {
    const r = await page.request.get(url);
    if (!r.ok()) {
      if (await deleted(url)) continue;
      broken.push(`${r.status()} ${url}`); continue; }
    if (!r.headers()["content-type"]?.includes("text/html")) continue;
    const html = await r.text();
    for (const [, raw] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const link = raw!.replace(/&amp;/g, "&");
      if (link.startsWith("/") && !link.startsWith("//")) seen.add(link.split("#")[0]!);
      else if (link.startsWith("https://")) outside.add(link);
    }
  }
  return { seen, broken, outside };
}

test("no broken links for anyone", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "links are the same in every browser");
  const out = await visitor(browser);
  const a = await crawl(out.page, ["/", "/signin", "/signup", "/robots.txt", "/sitemap.xml"]);
  expect(a.broken).toEqual([]);
  expect(a.seen.size).toBeGreaterThan(20);
  for (const u of a.outside) expect(u).toMatch(/^https:\/\//);
  const inn = await visitor(browser);
  const me = await join(inn.page);
  const e = await post(inn.page, `Crawl ${randomUUID().slice(0, 8)}`);
  expect((await crawl(inn.page, ["/calendar", "/map", "/explore", "/search", "/world", "/account", "/friends", "/notices", "/trip", `/u/${me.id}`, "/post", `/e/${e.id}`, `/e/${e.id}/guests`, `/post/${e.id}`, "/api/me/export"])).broken).toEqual([]);
  await crown(me.id);
  expect((await crawl(inn.page, ["/reports", "/account"])).broken).toEqual([]);
});

const PAGES = ["/calendar", "/map", "/explore", "/search?q=museum", "/p/marine-drive", "/world", "/world/fr", "/world/in/16", "/post", "/account", "/friends", "/notices", "/trip", "/nothing-here"];
const OPEN = ["/", "/signin", "/signup", "/credits", "/privacy", "/terms", "/forgot", "/reset?token=x", "/confirm?token=x"];
test("every page is accessible, fits the screen and logs no errors", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  for (const url of [...OPEN, ...PAGES]) {
    if (url === PAGES[0]) await join(page);
    await page.goto(url);
    await page.waitForLoadState("networkidle").catch(() => {});
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide, `${url} scrolls sideways`).toBeLessThanOrEqual(0);
    // Text is briefly see-through while the map fades in; judge what people actually read.
    await page.waitForFunction(() => [...document.querySelectorAll(".map-box")].every((e) => getComputedStyle(e).opacity === "1"), undefined, { timeout: 30_000 });
    const { violations } = await new AxeBuilder({ page }).exclude(".maplibregl-canvas-container").analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${url} ${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3).join(" | ")}`)).toEqual([]);
  }
  const real = [];
  for (const p of problems) if (!p.includes("/nothing-here") && !(await deleted(p))) real.push(p);
  expect(real).toEqual([]);
});
