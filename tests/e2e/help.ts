import { randomInt, randomUUID } from "node:crypto";
import { test as base, type Browser, type BrowserContext, expect, type Page, type Route } from "@playwright/test";
import { Client } from "pg";
import sharp from "sharp";

export const PASSWORD = "monsoon-lantern-42";

/** Talks only to the local test database; refuses anything else. */
export async function sql<T extends object>(text: string, values: unknown[] = []) {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:55432/postgres?sslmode=disable";
  if (!/@(127\.0\.0\.1|localhost):/.test(url)) throw new Error("Tests only run against a local database");
  const c = new Client(url);
  await c.connect();
  try { return (await c.query<T>(text, values)).rows; } finally { await c.end(); }
}

/**
 * Safari alone reports downloads it cancels when a page is left early. These exact messages are ignored there;
 * the "map really draws" test still fails if the map or its worker is truly broken.
 */
const CANCELLED = [/^TypeError: Load failed$/, /^Error: Worker failed to load\. Check that the worker URL is correct\.$/];
/** The same, for scripts and styles loaded on demand. Chrome still reports them, so a file that is really missing is caught there. */
const LEFT = /^(ChunkLoadError: )?Failed to load chunk \/_next\/static\/chunks\/[\w-]+\.(css|js) /;

const open: BrowserContext[] = [];
/** Closes every visitor after every test. A plain afterEach here would only run for the first test file a worker loads. */
export const test = base.extend<{ tidy: void }>({
  tidy: [async ({}, use) => { await use(); await Promise.all(open.splice(0).map((c) => c.close())); }, { auto: true }],
});

/** A separate visitor with their own cookies and address. */
export async function visitor(browser: Browser) {
  const context = await browser.newContext();
  open.push(context);
  const from = Array.from({ length: 4 }, () => randomInt(1, 255)).join(".");
  // Uploads are left alone: Safari can lose a file when the test tool passes the request on.
  await context.route((u) => u.origin === "http://localhost:3000" && u.pathname !== "/api/photos", (r) => (r.request().method() === "POST" || !new URL(r.request().url()).pathname.startsWith("/_next/") ? r.continue({ headers: { ...r.request().headers(), "x-forwarded-for": from } }) : r.continue()));
  // Wikipedia's photos are swapped for a small local one.
  await context.route(/^https:\/\/(upload|thumb)\.wikimedia\.org\//, async (r) => r.fulfill({ contentType: "image/jpeg", body: await photo() }));
  await context.route("https://api.maptiler.com/**", maptiler);
  const page = await context.newPage();
  const problems: string[] = [];
  const safari = browser.browserType().name() === "webkit";
  page.on("pageerror", (e) => { if (!(safari && LEFT.test(e.message))) problems.push(`${page.url()}: ${e.message}`); });
  page.on("console", (m) => {
    if (m.type() !== "error" || (safari && (LEFT.test(m.text()) || CANCELLED.some((c) => c.test(m.text()))))) return;
    const problem = `${page.url()}: ${m.text()} (${m.location().url})`, photo = /status of 404/.test(m.text()) && /\/api\/photos\//.test(m.location().url);
    if (!photo) { problems.push(problem); return; }
    // Another test may delete its event, and so its photo, while this page shows it. A photo that should still be there is a real problem.
    deleted(m.location().url).then((gone) => { if (!gone) problems.push(problem); }, () => { problems.push(problem); });
  });
  return { context, page, problems };
}

/** What went wrong, leaving out photos of events another test deleted at that very moment. A photo missing while an event still uses it counts. */
export async function faults(problems: string[]) {
  const real: string[] = [];
  for (const x of problems) {
    const id = /status of 404 .*\/api\/photos\/([0-9a-f-]{36})(-s)?\.webp\)$/.exec(x)?.[1];
    if (!id || (await sql("select 1 from photos where id::text = $1 or url like '%' || $1 || '%'", [id])).length) real.push(x);
  }
  return real;
}

export async function join(page: Page, name = "Asha Test") {
  const email = `t-${randomUUID()}@test.invalid`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/calendar");
  const [row] = await sql<{ id: string }>('update "user" set email_verified = true where email = $1 returning id', [email]); // mail.spec.ts does this the real way
  return { email, id: row!.id };
}
/** Makes someone the site owner, with two-step sign-in on, because staff tools don't open without it. */
export const crown = async (id: string) => { await sql("update \"user\" set role = 'owner' where id = $1", [id]); await sql("insert into mfa(user_id, secret, confirmed_at) values ($1, 'v1.test.AA.AA', now()) on conflict do nothing", [id]); };
export const photo = () => sharp({ create: { width: 900, height: 700, channels: 3, background: { r: randomInt(255), g: 90, b: 60 } } }).jpeg().toBuffer();

export const openWhere = (page: Page) => page.locator("button.city").click();
/** Moves the app to a city by searching for it. */
export async function travel(page: Page, search: string, name: RegExp) {
  await openWhere(page);
  await page.getByRole("dialog").getByRole("searchbox").fill(search);
  await page.getByRole("dialog").getByRole("button", { name }).first().click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("button.city")).toContainText(name);
}

/** Fills in a new event, ready to post. */
export async function fill(page: Page, title: string) {
  await page.goto("/post");
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Community" }).click();
  await page.getByLabel("Place", { exact: true }).selectOption("sarasbaug");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Description").fill("A friendly get-together for testing. <b>Not bold</b>");
  await page.locator("input[type=file]").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByAltText("Your event photo")).toBeVisible();
}

export async function post(page: Page, title: string) {
  await fill(page, title);
  await page.getByRole("button", { name: "Post event" }).click();
  await page.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  const [e] = await sql<{ id: string; status: string; starts_at: Date }>("select id, status, starts_at from events where title = $1", [title]);
  return e!;
}

/** Other tests delete their events and photos, or have them taken down, while these run. A photo that should still be there counts as broken. */
export async function deleted(text: string) {
  const event = /\/e\/([0-9a-f-]{36})/.exec(text)?.[1], photo = /\/api\/photos\/([0-9a-f-]{36})/.exec(text)?.[1];
  if (event) return !(await sql("select 1 from events where id = $1 and status = 'approved'", [event])).length;
  // Public pages end in the first 12 characters of the event's id.
  const open = /\/events\/[^/?#]*-([0-9a-f]{12})(?:[/?#]|$)/.exec(text)?.[1];
  if (open) return !(await sql("select 1 from events where replace(id::text, '-', '') like $1 and status = 'approved'", [`${open}%`])).length;
  return !!photo && !(await sql("select 1 from photos where url like $1", [`%${photo}%`])).length;
}

/** A stand-in for MapTiler, so tests never use up the real allowance: photos from above, with names on top. */
export async function maptiler(r: Route) {
  const u = new URL(r.request().url()), headers = { "access-control-allow-origin": "*" };
  if (u.pathname.endsWith("/logo.svg")) return r.fulfill({ contentType: "image/svg+xml", headers, body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="24"><rect width="80" height="24" fill="#333"/></svg>' });
  if (u.pathname.endsWith("/tiles.json")) return r.fulfill({ json: { tilejson: "2.0.0", minzoom: 0, maxzoom: 20, tiles: [`${u.origin}/tiles/satellite-v4/{z}/{x}/{y}.jpg${u.search}`], attribution: '<a href="https://www.maptiler.com/copyright/" target="_blank">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap contributors</a>' }, headers });
  if (u.pathname.endsWith("/style.json")) return r.fulfill({ headers, json: {
    version: 8, sources: { satellite: { type: "raster", tileSize: 512, url: `${u.origin}/tiles/satellite-v4/tiles.json${u.search}` }, names: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [{ id: "photos", type: "raster", source: "satellite" }, { id: "roads", type: "line", source: "names", "source-layer": "transportation", paint: { "line-color": "#fff", "line-opacity": 0.3 } }],
  } });
  return r.fulfill({ contentType: "image/jpeg", headers, body: await photo() });
}
