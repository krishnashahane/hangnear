import { randomUUID } from "node:crypto";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { crown, join, PASSWORD, photo, post, sql, visitor } from "./help";

const SITE = "http://localhost:3000";
type Captured = { url: string; headers: Record<string, string>; body: Buffer };

/** Records the exact request a button sends, so it can be replayed as somebody else. */
async function capture(page: Page, act: () => Promise<unknown>): Promise<Captured> {
  const wait = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await act();
  const r = await wait;
  const { cookie: _, "content-length": __, host: ___, ...headers } = await r.allHeaders();
  void _; void __; void ___;
  return { url: r.url(), headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(":"))), body: r.postDataBuffer()! };
}
const replay = (as: BrowserContext, c: Captured, change: Record<string, string> = {}) => as.request.post(c.url, { headers: { ...c.headers, ...change }, data: c.body, maxRedirects: 0 });
const event = async (id: string) => (await sql<{ title: string; status: string }>("select title, status from events where id = $1", [id]))[0];

test("nobody can change, approve or delete what isn't theirs", async ({ browser }) => {
  const host = await visitor(browser), thief = await visitor(browser), owner = await visitor(browser), stranger = await visitor(browser);
  await join(host.page); await join(thief.page); await crown((await join(owner.page)).id);
  const title = `Mine ${randomUUID().slice(0, 8)}`;
  const e = await post(host.page, title);

  expect((await thief.context.request.get(`/e/${e.id}`)).status()).toBe(404);
  expect((await thief.context.request.get(`/e/${e.id}/calendar`)).status()).toBe(404);
  expect((await thief.context.request.get("/review")).status()).toBe(404);
  for (const u of [`/e/${e.id}`, "/review"]) expect((await stranger.context.request.get(u, { maxRedirects: 0 })).status()).toBe(307);
  expect((await stranger.context.request.get(`/e/${e.id}/calendar`)).status()).toBe(401);
  expect((await thief.context.request.get(`/post/${e.id}`)).status()).toBe(404);

  // Editing
  const p = host.page;
  await p.goto(`/post/${e.id}`);
  await p.getByLabel("Title").fill(`${title} v2`);
  for (let i = 0; i < 4; i++) await p.getByRole("button", { name: "Next" }).click();
  const edit = await capture(p, () => p.getByRole("button", { name: "Send for review" }).click());
  await p.waitForURL("**/account?posted=1");
  await sql("update events set title = $2 where id = $1", [e.id, title]);
  for (const who of [thief, stranger]) await replay(who.context, edit);
  expect((await event(e.id))?.title).toBe(title);
  await replay(host.context, edit);
  expect((await event(e.id))?.title).toBe(`${title} v2`); // proves the replay itself works

  // Approving
  await owner.page.goto("/review");
  const approve = await capture(owner.page, () => owner.page.getByRole("article").filter({ hasText: title }).getByRole("button", { name: "Approve" }).click());
  await expect.poll(async () => (await event(e.id))?.status).toBe("approved");
  await sql("update events set status = 'pending' where id = $1", [e.id]);
  for (const who of [thief, stranger, host]) await replay(who.context, approve);
  expect((await event(e.id))?.status).toBe("pending");
  // An event edited after the owner read it can't be approved with the old request.
  await replay(host.context, edit);
  await replay(owner.context, approve);
  expect((await event(e.id))?.status).toBe("pending");

  // Deleting
  await p.goto(`/e/${e.id}`);
  await p.getByRole("button", { name: "More options" }).click();
  await p.getByRole("button", { name: "Delete event" }).click();
  await p.route("**/*", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  const remove = await capture(p, () => p.getByRole("button", { name: "Delete", exact: true }).click());
  for (const who of [thief, stranger, owner]) await replay(who.context, remove);
  expect(await event(e.id)).toBeDefined();
  // Another website can't use the host's own cookies.
  await replay(host.context, remove, { origin: "https://evil.test" });
  expect(await event(e.id)).toBeDefined();
  await replay(host.context, remove);
  expect(await event(e.id)).toBeUndefined();
});

test("a new name on a public event has to be reviewed again", async ({ browser }) => {
  const a = await visitor(browser);
  await join(a.page);
  const e = await post(a.page, `Name ${randomUUID().slice(0, 8)}`);
  await sql("update events set status = 'approved' where id = $1", [e.id]);
  await a.page.goto("/account");
  await a.page.getByRole("button", { name: "Change name" }).click();
  await a.page.getByRole("dialog").getByLabel("Name").fill("Somebody Else");
  await a.page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(a.page.getByText("Saved", { exact: true })).toBeVisible();
  expect((await event(e.id))?.status).toBe("pending");
});

test("uploads are locked down", async ({ browser }) => {
  const a = await visitor(browser), out = await visitor(browser);
  await join(a.page);
  const send = async (c: BrowserContext, data: Buffer, origin = SITE) => (await c.request.post("/api/photos", { headers: { origin, "content-type": "image/jpeg" }, data })).status();
  const pic = await photo();
  expect(await send(out.context, pic)).toBe(401);
  expect(await send(a.context, pic, "https://evil.test")).toBe(403);
  expect(await send(a.context, Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBe(415);
  expect(await send(a.context, Buffer.alloc(4 * 1024 * 1024 + 1))).toBe(413);
  expect(await send(a.context, pic)).toBe(200);
  for (const bad of ["..%2f..%2f.env.test", "x.webp", "%2e%2e%2fpackage.json"]) expect((await a.context.request.get(`/api/photos/${bad}`)).status()).toBe(404);
  expect((await out.context.request.get("/api/me/export")).status()).toBe(401);
});

test("sessions and passwords behave", async ({ browser }) => {
  const one = await visitor(browser), two = await visitor(browser);
  const me = await join(one.page);
  const cookies = (await one.context.cookies()).filter((c) => c.name.includes("session"));
  expect(cookies.length).toBeGreaterThan(0);
  for (const c of cookies) { expect(c.httpOnly).toBe(true); expect(c.sameSite).toBe("Lax"); }
  const signIn = async (page: Page, password: string) => { await page.getByLabel("Email").fill(me.email); await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("button", { name: "Sign in", exact: true }).click(); };
  await two.page.goto("/signin?next=https://evil.test");
  await signIn(two.page, PASSWORD);
  await two.page.waitForURL(`${SITE}/calendar`);

  // Changing the password signs out other devices.
  await one.page.goto("/account");
  await one.page.getByRole("button", { name: "Change password" }).click();
  const box = one.page.getByRole("dialog");
  await box.getByLabel("Current password").fill(PASSWORD);
  await box.getByLabel("New password").fill("harbour-mango-train-7");
  await box.getByRole("button", { name: "Change password" }).click();
  await expect(box.getByText("Password changed")).toBeVisible();
  await two.page.goto("/account");
  await expect(two.page).toHaveURL(/signin/);

  // A copied cookie stops working once you sign out.
  const old = await one.context.cookies();
  await one.page.goto("/account");
  await one.page.getByRole("button", { name: "Sign out" }).click();
  await one.page.waitForURL("**/signin");
  await one.context.addCookies(old);
  expect((await one.context.request.get("/api/me/export")).status()).toBe(401);

  // Guessing is cut off, even with the right password afterwards.
  await two.page.goto("/signin");
  for (let i = 0; i < 8; i++) { await signIn(two.page, `wrong-guess-${i}`); await expect(two.page.getByRole("alert").filter({ hasText: /match|Too many/ })).toBeVisible(); await expect(two.page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled(); }
  await signIn(two.page, "harbour-mango-train-7");
  await expect(two.page.getByText("Too many tries")).toBeVisible();

  const [row] = await sql<{ password: string }>("select password from account where user_id = $1", [me.id]);
  expect(row!.password).not.toContain("harbour");
  expect(row!.password.length).toBeGreaterThan(80);
});

test("the browser is told to block injected code", async ({ browser }) => {
  const { page, context } = await visitor(browser);
  await join(page);
  const h = (await context.request.get("/explore")).headers();
  const csp = h["content-security-policy"]!;
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'(;|$)/);
  for (const part of ["default-src 'none'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"]) expect(csp).toContain(part);
  expect(csp).not.toMatch(/script-src[^;]*unsafe/);
  expect((await context.request.get("/explore")).headers()["content-security-policy"]).not.toBe(csp);
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["strict-transport-security"]).toContain("max-age=63072000");
  expect(h["x-powered-by"]).toBeUndefined();
  await page.goto("/search?q=%3Cscript%3Ewindow.pwned%3D1%3C%2Fscript%3E%22%3E%3Cimg%20src%3Dx%20onerror%3Dwindow.pwned%3D1%3E");
  await page.evaluate(() => { const s = document.createElement("div"); s.innerHTML = "<img src=x onerror='window.pwned=1'>"; document.body.append(s); });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
  expect((await context.request.get("/api/auth/get-session")).status()).toBe(404);
  expect((await context.request.get("/e/' or 1=1 --")).status()).toBe(404);
});
