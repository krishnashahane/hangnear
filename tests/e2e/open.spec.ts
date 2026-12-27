import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { eventPath } from "@/lib/slug";
import { faults, join, post, sql, test, visitor } from "./help";

const name = (s: string) => `${s} ${randomUUID().slice(0, 8)}`;
const SITE = "http://localhost:3000";

test("anyone can read an event, place and city, and nothing private is in them", async ({ browser }) => {
  const host = await visitor(browser), guest = await visitor(browser), out = await visitor(browser);
  const HOST = `Hostname ${randomUUID().slice(0, 6)}`, GUEST = `Guestname ${randomUUID().slice(0, 6)}`;
  const h = await join(host.page, HOST), g = await join(guest.page, GUEST), title = name("Open walk");
  const e = await post(host.page, title), path = eventPath({ id: e.id, title });
  // A place page shows the next 30 events. Starting a little earlier keeps this one ahead of what other tests post.
  e.starts_at = (await sql<{ starts_at: typeof e.starts_at }>("update events set starts_at = starts_at - interval '20 minutes' where id = $1 returning starts_at", [e.id]))[0]!.starts_at;
  await sql("insert into going(event_id, user_id, state, code) values ($1, $2, 'going', $3)", [e.id, g.id, randomUUID()]);
  await sql("insert into interests(event_id, user_id) values ($1, $2)", [e.id, g.id]);

  // The link people share from inside the app opens for anyone, and points search engines to the one public address.
  const r = await out.context.request.get(`/e/${e.id}`, { maxRedirects: 0 });
  expect(r.status()).toBe(200);
  expect(await r.text()).toContain(`<link rel="canonical" href="${SITE}${path}"`);
  const moved = await out.context.request.get(path.replace(/\/events\/.*-/, "/events/an-old-title-"), { maxRedirects: 0 });
  expect(moved.status()).toBe(308);

  const secrets = [HOST, GUEST, h.id, g.id, h.email, g.email, "hostId", "ownerId", "session"];
  for (const url of [path, "/places/sarasbaug", "/pune", `/e/${e.id}`, "/p/sarasbaug"]) for (const headers of [undefined, { RSC: "1" }]) {
    const page = await out.context.request.get(url, { headers }), text = await page.text();
    expect(page.status(), url).toBe(200);
    expect(page.headers()["set-cookie"], url).toBeUndefined();
    expect(page.headers()["cache-control"], url).toMatch(/no-store/); // a deleted event must be gone at once
    expect(text, url).toContain(title);
    for (const s of url.startsWith("/e/") || url.startsWith("/p/") ? secrets.slice(0, 6) : secrets) expect(text, `${url} ${s}`).not.toContain(s);
  }

  await out.page.goto(path);
  await expect(out.page).toHaveTitle(new RegExp(title));
  await expect(out.page.locator("link[rel=canonical]")).toHaveAttribute("href", new RegExp(`${path}$`));
  await expect(out.page.locator('meta[property="og:image"]')).toHaveAttribute("content", /^https?:\/\/.+\.webp$/);
  const data = JSON.parse((await out.page.locator('script[type="application/ld+json"]').textContent())!);
  expect(data).toMatchObject({ "@type": "Event", name: title, eventStatus: "https://schema.org/EventScheduled", location: { "@type": "Place", address: { addressCountry: "IN" } }, offers: { price: 0, priceCurrency: "INR" } });
  expect(new Date(data.startDate).getTime()).toBe(Math.floor(new Date(e.starts_at).getTime() / 60_000) * 60_000);
  expect(data.organizer).toBeUndefined();
  await expect(out.page.getByText("<b>Not bold</b>")).toBeVisible();

  // City to event and place, and back.
  await out.page.getByRole("link", { name: /More in Pune/ }).click();
  await expect(out.page.getByRole("heading", { level: 1 })).toHaveText("Things to do in Pune");
  await expect(out.page.getByRole("link", { name: new RegExp(title) })).toHaveAttribute("href", path);
  await out.page.locator('a[href="/places/sarasbaug"]').first().click();
  await expect(out.page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await out.page.getByRole("link", { name: new RegExp(title) }).click();
  await out.page.waitForURL(`**${path}`);

  // Joining needs an account, then comes back to this event inside the app.
  await out.page.getByRole("link", { name: "I'm going" }).click();
  await out.page.waitForURL(`**/e/${e.id}`);
  await out.page.getByRole("button", { name: "I'm going" }).click();
  await out.page.getByRole("dialog").getByRole("link", { name: "Sign up", exact: true }).click();
  await out.page.getByLabel("Name").fill("New Person");
  await out.page.getByLabel("Email").fill(`t-${randomUUID()}@test.invalid`);
  await out.page.getByLabel("Password", { exact: true }).fill("harbour-violet-stone-41");
  await out.page.getByRole("button", { name: "Create account" }).click();
  await out.page.waitForURL(`**/e/${e.id}`);
  await expect(out.page.getByText("You're going", { exact: true })).toBeVisible();
  expect(await faults([...host.problems, ...guest.problems, ...out.problems])).toEqual([]);

  // A checked host is named as the organiser. Taking the event down closes the public page and the listing too.
  const visit = async (u: string) => (await visitor(browser)).context.request.get(u);
  await sql("update \"user\" set verified_host = true where id = $1", [h.id]);
  expect(await (await visit(path)).text()).toContain(`"organizer":{"@type":"Person","name":"${HOST}"}`);
  expect(await (await visit("/sitemap.xml")).text()).toContain(path);
  await sql("update events set status = 'hidden' where id = $1", [e.id]);
  expect((await visit(path)).status()).toBe(404);
  expect((await visit(`/e/${e.id}`)).status()).toBe(404);
  for (const u of ["/sitemap.xml", "/pune", "/places/sarasbaug"]) expect(await (await visit(u)).text(), u).not.toContain(title);
});

test("search engines are offered only full, public pages", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "the same for every browser");
  const { context } = await visitor(browser), get = (u: string, o = {}) => context.request.get(u, o);
  const map = await (await get("/sitemap.xml")).text(), urls = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  expect(urls).toEqual(expect.arrayContaining(["/pune", "/mumbai", "/places/shaniwar-wada"]));
  expect(new Set(urls).size).toBe(urls.length);
  const robots = await (await get("/robots.txt")).text(), blocked = [...robots.matchAll(/Disallow: (\S+)/g)].map((m) => m[1]!);
  expect(blocked).toEqual(expect.arrayContaining(["/api/", "/account$", "/signin?", "/search?"]));
  const titles = new Set<string>(), descriptions = new Set<string>();
  for (const u of urls.filter((x) => !x.startsWith("/events/"))) {
    const r = await get(u, { maxRedirects: 0 }), html = await r.text();
    expect(r.status(), u).toBe(200);
    expect(html, u).not.toMatch(/<meta name="robots" content="[^"]*noindex/);
    for (const b of blocked) expect(b.endsWith("$") ? u === b.slice(0, -1) : u.startsWith(b), `${u} ${b}`).toBe(false);
    if (["/", "/privacy", "/terms", "/credits"].includes(u)) continue;
    expect(new URL(/<link rel="canonical" href="([^"]+)"/.exec(html)![1]!).pathname, u).toBe(u);
    titles.add(/<title>([^<]+)/.exec(html)![1]!); descriptions.add(/<meta name="description" content="([^"]+)/.exec(html)![1]!);
  }
  const many = urls.filter((x) => !x.startsWith("/events/") && !["/", "/privacy", "/terms", "/credits"].includes(x)).length;
  expect([titles.size, descriptions.size]).toEqual([many, many]);
  // An empty town isn't offered. Nor are places that hold only Wikipedia's words.
  const empty = await (await get("/suva")).text();
  expect(empty).toMatch(/<meta name="robots" content="noindex/);
  expect(urls).not.toContain("/suva");
  for (const u of ["/nothing-here", "/events/gone", "/events/x-000000000000", "/places/nothing-like-it", "/places/w1", "/pune-1", "/wp-login.php", "/events/%3Cscript%3E", "/places/..%2f..%2fetc", `/${"a".repeat(3000)}`]) {
    const r = await get(u), text = await r.text();
    expect(r.status(), u.slice(0, 40)).toBe(404);
    expect(text).not.toContain("<script>alert");
  }
});

test("public pages read well on every screen", async ({ browser }) => {
  const { page, problems } = await visitor(browser);
  for (const u of ["/pune", "/places/shaniwar-wada", "/nothing-here"]) {
    await page.goto(u);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), u).toBeLessThanOrEqual(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => `${u} ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
  }
  expect(problems.filter((p) => !p.includes("nothing-here") && !/404/.test(p))).toEqual([]);
});
