import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { faults, fill, join, PASSWORD, post, sql, test, travel, visitor } from "./help";

const name = (s: string) => `${s} ${randomUUID().slice(0, 8)}`;
/** From the sign-up window to a new account. */
async function signUp(page: Page) {
  const email = `t-${randomUUID()}@test.invalid`;
  await page.getByRole("dialog").getByRole("link", { name: "Sign up", exact: true }).click();
  await page.getByLabel("Name").fill("New Guest");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((u) => !/^\/sign/.test(u.pathname));
  return (await sql<{ id: string }>('select id from "user" where email = $1', [email]))[0]!.id;
}
const window = (page: Page, title: string) => expect(page.getByRole("dialog").getByRole("heading", { name: title })).toBeVisible();

test("a guest can look everywhere without an account", async ({ browser }) => {
  const host = await visitor(browser), { page, context, problems } = await visitor(browser);
  const h = await join(host.page, "Hidden Hostname"), title = name("Guest walk"), e = await post(host.page, title);
  await page.goto("/");
  await expect(page.getByText("Browse free. Sign up to save or post.")).toBeVisible();
  await page.getByRole("link", { name: "Open hangnear" }).click();
  await page.waitForURL("**/calendar");
  for (const tab of ["Map", "Explore", "Search", "Calendar"]) { await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: tab, exact: true }).click(); await page.waitForURL(`**/${tab.toLowerCase()}`); }
  await page.goto(`/search?q=${encodeURIComponent(title)}`);
  await page.getByRole("link", { name: new RegExp(title) }).first().click();
  await page.waitForURL(`**/e/${e.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(page.getByText("Posted by a member")).toBeVisible();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect.poll(() => page.getByRole("dialog").locator("img").first().evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  expect((await context.request.get(`/e/${e.id}/calendar`)).headers()["content-type"]).toContain("text/calendar");
  // Going somewhere else in the world works too, and nothing about people is sent.
  await page.goto("/explore");
  await travel(page, "paris", /Paris/);
  await expect(page.getByRole("heading", { name: "Pubs and bars" })).toBeVisible();
  for (const u of [`/e/${e.id}`, "/calendar", "/map", "/search", "/explore", "/trip", "/world"]) for (const headers of [undefined, { RSC: "1" }]) {
    const text = await (await context.request.get(u, { headers })).text();
    for (const s of ["Hidden Hostname", h.id, h.email]) expect(text, `${u} ${s}`).not.toContain(s);
  }
  expect(await faults([...problems, ...host.problems])).toEqual([]);
});

test("a tap that needs an account is finished after signing up", async ({ browser }) => {
  const host = await visitor(browser);
  await join(host.page);
  const one = await post(host.page, name("Finish me")), url = `/e/${one.id}`;
  const tap: [string, (p: Page) => Promise<unknown>, (p: Page, id: string) => Promise<unknown>][] = [
    ["Sign up to save this", (p) => p.getByRole("button", { name: "Interested" }).click(), async (_, id) => expect.poll(async () => (await sql("select 1 from interests where user_id = $1 and event_id = $2", [id, one.id])).length).toBe(1)],
    ["Sign up to say you're going", (p) => p.getByRole("button", { name: "I'm going" }).click(), async (_, id) => expect.poll(async () => (await sql("select 1 from going where user_id = $1 and event_id = $2", [id, one.id])).length).toBe(1)],
    ["Sign up to report this", async (p) => { await p.getByRole("button", { name: "More options" }).click(); await p.getByRole("button", { name: "Report event" }).click(); }, (p) => window(p, "What's wrong?")],
    ["Sign up to ask a friend along", (p) => p.getByRole("button", { name: "Down?" }).click(), (p) => window(p, "Who's down?")],
  ];
  for (const [title, act, check] of tap) {
    const g = await visitor(browser);
    await g.page.goto(url);
    await act(g.page);
    await window(g.page, title);
    const id = await signUp(g.page);
    await expect(g.page).toHaveURL(new RegExp(`${url}$`));
    await check(g.page, id);
    expect(await g.page.evaluate(() => sessionStorage.length)).toBe(0); // done once, then forgotten
    expect(await faults(g.problems)).toEqual([]);
  }
});

test("following, posting and signing in to an old account carry on too", async ({ browser }) => {
  const a = await visitor(browser);
  await a.page.goto("/p/sarasbaug");
  await a.page.getByRole("button", { name: "Follow", exact: true }).click();
  await window(a.page, "Sign up to follow this");
  const id = await signUp(a.page);
  await expect.poll(async () => (await sql("select 1 from follows where user_id = $1 and target = 'sarasbaug'", [id])).length).toBe(1);

  const b = await visitor(browser), old = await visitor(browser), { email } = await join(old.page);
  await b.page.goto("/calendar");
  await b.page.getByRole("link", { name: /^Post( an event)?$/ }).filter({ visible: true }).first().click();
  await window(b.page, "Sign up to carry on");
  await expect(b.page).toHaveURL(/\/calendar$/);
  // Changing your mind leaves nothing behind.
  await b.page.keyboard.press("Escape");
  expect(await b.page.evaluate(() => sessionStorage.length)).toBe(0);
  await b.page.getByRole("link", { name: /^Post( an event)?$/ }).filter({ visible: true }).first().click();
  await b.page.getByRole("dialog").getByRole("link", { name: "I have an account" }).click();
  await b.page.getByLabel("Email").fill(email);
  await b.page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await b.page.getByRole("button", { name: "Sign in" }).click();
  await b.page.waitForURL("**/post");
  await expect(b.page.getByLabel("Title")).toBeVisible();
  expect(await faults([...a.problems, ...b.problems])).toEqual([]);
});

test("nothing kept in the tab, or in a link, can make a new member do something else", async ({ browser }) => {
  const { page } = await visitor(browser);
  await page.goto("/calendar");
  const at = Date.now();
  for (const w of [{ do: "open", path: "//evil.test", at }, { do: "open", path: "https://evil.test", at }, { do: "open", path: "/\\evil.test", at }, { do: "save", id: "x' or 1=1", at }, { do: "constructor", id: "a", at }, { do: "open", path: "/friends", at: at - 31 * 60_000 }]) {
    await page.evaluate((v) => sessionStorage.setItem("hangnear-want", JSON.stringify(v)), w);
    if (w.path === "//evil.test") await join(page); else await page.goto("/calendar");
    await expect.poll(() => page.evaluate(() => sessionStorage.length)).toBe(0);
    await expect(page).toHaveURL(/\/calendar$/);
  }
});

test("pubs, bars and monuments show up around the world, each with its own page", async ({ browser }) => {
  const { page, context, problems } = await visitor(browser);
  await page.goto("/explore");
  await travel(page, "paris", /Paris/);
  await expect(page.getByRole("heading", { name: "Monuments and landmarks" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Famous around the world" })).toBeVisible();
  await page.goto("/search?q=pubs");
  await page.getByRole("link", { name: /Test Arms/ }).first().click();
  await page.waitForURL(/\/p\/o\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test Arms");
  await page.getByRole("tab", { name: "About" }).click();
  await expect(page.getByRole("tabpanel").getByRole("link", { name: "OpenStreetMap", exact: true })).toHaveAttribute("href", /^https:\/\/www\.openstreetmap\.org\/node\/\d+$/);
  const id = new URL(page.url()).pathname.slice(3), open = await context.request.get(`/places/test-arms-${id}`);
  expect(open.status()).toBe(200);
  expect(await open.text()).toMatch(/<meta name="robots" content="noindex/);
  for (const bad of ["o1", "o999999999", "o1'--"]) expect((await context.request.get(`/p/${encodeURIComponent(bad)}`)).status(), bad).toBe(404);
  expect(problems.filter((p) => !/404/.test(p))).toEqual([]);
});

test("only signed-in people can add an event, and everyone can see it", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "the server answers every browser alike");
  const host = await visitor(browser), out = await visitor(browser), title = name("By a member");
  await join(host.page);
  await fill(host.page, title);
  const wait = host.page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await host.page.getByRole("button", { name: "Post event" }).click();
  const r = await wait, sent = await r.allHeaders(), count = async () => (await sql("select 1 from events where title like $1", [`${title}%`])).length;
  await host.page.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  expect(await count()).toBe(1);
  // The very same request without an account adds nothing.
  const headers = Object.fromEntries(Object.entries(sent).filter(([k]) => !k.startsWith(":") && !["cookie", "content-length", "host"].includes(k)));
  const again = await out.context.request.post(r.url(), { headers, data: r.postData()!.replace(title, `${title} forged`), maxRedirects: 0 });
  expect(await again.text()).toMatch(/sign in|signin/i);
  expect(await count()).toBe(1);
  expect((await out.context.request.post("/api/photos", { headers: { origin: "http://localhost:3000" }, data: "x" })).status()).toBe(401);
  expect((await out.context.request.get("/api/me/export")).status()).toBe(401);
  await out.page.goto(new URL(host.page.url()).pathname);
  await expect(out.page.getByRole("heading", { level: 1 })).toHaveText(title);
});
