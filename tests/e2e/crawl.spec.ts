import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { crown, deleted, join, post, visitor, test } from "./help";

/** Follows every link on the site as one kind of visitor. */
async function crawl(page: import("@playwright/test").Page, starts: string[], skip = /^$/) {
  const seen = new Set(starts), broken: string[] = [], outside = new Set<string>();
  const visit = async (url: string) => {
    const r = await page.request.get(url);
    if (!r.ok()) { if (!(await deleted(url))) broken.push(`${r.status()} ${url}`); return; }
    if (!r.headers()["content-type"]?.includes("text/html")) return;
    const html = await r.text();
    for (const [, raw] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const link = raw!.replace(/&amp;/g, "&");
      if (link.startsWith("/") && !link.startsWith("//") && !skip.test(link)) seen.add(link.split("#")[0]!);
      else if (link.startsWith("https://")) outside.add(link);
    }
  };
  // Four at a time, until no page has a link that wasn't seen before.
  for (let from = 0; from < seen.size;) { const next = [...seen].slice(from, from + 4); from += next.length; await Promise.all(next.map(visit)); }
  return { seen, broken, outside };
}

test("no broken links for anyone", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "links are the same in every browser");
  const out = await visitor(browser);
  const a = await crawl(out.page, ["/", "/signin", "/signup", "/robots.txt", "/sitemap.xml"], /^\/world\/../); // members follow those below
  expect(a.broken).toEqual([]);
  expect(a.seen.size).toBeGreaterThan(20);
  for (const u of a.outside) expect(u).toMatch(/^https:\/\//);
  const inn = await visitor(browser);
  const me = await join(inn.page);
  const e = await post(inn.page, `Crawl ${randomUUID().slice(0, 8)}`);
  expect((await crawl(inn.page, ["/calendar", "/map", "/explore", "/search", "/world", "/account", "/friends", "/notices", "/trip", "/vote", "/plans", "/plans/new", "/crews", "/tonight", "/home-safe", "/split", "/verify", "/your-events", `/u/${me.id}`, "/post", `/e/${e.id}`, `/e/${e.id}/guests`, `/post/${e.id}`, "/api/me/export"])).broken).toEqual([]);
  await crown(me.id);
  expect((await crawl(inn.page, ["/reports", "/checks", "/account"])).broken).toEqual([]);
});

const PAGES = ["/calendar", "/map", "/explore", "/search?q=museum", "/p/marine-drive", "/world", "/world/fr", "/world/in/16", "/post", "/account", "/friends", "/notices", "/trip", "/vote", "/your-events", "/nothing-here"];
const OPEN = ["/", "/signin", "/signup", "/credits", "/privacy", "/terms", "/forgot", "/reset?token=x", "/confirm?token=x"];
const NEW = ["/plans", "/plans/new", "/crews", "/tonight", "/home-safe", "/split", "/verify"];
for (const [who, urls] of [["guest", OPEN], ["member", PAGES], ["member, going together", NEW]] as const) test(`every page is accessible, fits the screen and logs no errors: ${who}`, async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  if (urls !== OPEN) await join(page);
  for (const url of urls) {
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
