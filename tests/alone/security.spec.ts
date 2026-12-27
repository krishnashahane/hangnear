import { hashPassword as scrypt } from "better-auth/crypto";
import { expect, type Page } from "@playwright/test";
import { problem } from "../../src/lib/audit-chain";
import { goodSignature } from "../../src/lib/crypto";
import { sealText } from "../../src/lib/audit-chain";
import { codeAt, fromBase32, stepAt } from "../../src/lib/totp";
import { crown, join, PASSWORD, post, sql, test, visitor } from "../e2e/help";

/* These change things for every account at once, so they run alone, one after another. */
const appCode = (secret: string) => codeAt(fromBase32(secret), stepAt(Date.now()));
const again = (id: string) => sql("update mfa set last_step = 0 where user_id = $1", [id]); // instead of waiting 30 seconds for a new code
const tick = (page: Page) => page.request.get("/api/tick", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
async function turnOn(page: Page) {
  await page.goto("/account");
  await page.getByRole("button", { name: "Two-step sign-in: off" }).click();
  await page.getByLabel("Your password").fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("img", { name: "Setup code for your authenticator app" })).toBeVisible();
  const secret = (await page.getByRole("dialog").locator("b").last().textContent())!;
  await page.getByRole("textbox", { name: "Code" }).fill(appCode(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  const codes = (await page.getByRole("dialog").locator("pre").textContent())!.split("\n");
  expect(codes).toHaveLength(10);
  return { secret, codes };
}
async function signIn(page: Page, email: string, code?: string) {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  if (code !== undefined) { await page.getByRole("textbox", { name: "Code" }).fill(code); await page.getByRole("button", { name: "Sign in", exact: true }).click(); }
}

test("two-step sign-in: a password alone is never enough, and codes work once", async ({ browser }) => {
  const a = await visitor(browser), b = await visitor(browser), me = await join(a.page), { secret, codes } = await turnOn(a.page);
  const saved = JSON.stringify(await sql("select * from mfa where user_id = $1", [me.id]));
  expect(saved).not.toContain(secret);
  for (const c of codes) expect(saved).not.toContain(c.replace(/-/g, ""));

  const sessions = async () => (await sql("select 1 from session where user_id = $1", [me.id])).length;
  expect(await sessions()).toBe(1);
  await signIn(b.page, me.email);
  await expect(b.page.getByText(/Enter the 6-digit code/)).toBeVisible();
  expect(await sessions()).toBe(1);
  await again(me.id);
  const used = appCode(secret);
  await b.page.getByRole("textbox", { name: "Code" }).fill("000000");
  await b.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(b.page.getByText(/That code isn't right/)).toBeVisible();
  await b.page.getByRole("textbox", { name: "Code" }).fill(used);
  await b.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await b.page.waitForURL("**/calendar");
  await expect.poll(async () => (await sql("select 1 from notices where user_id = $1 and key like 'device:%'", [me.id])).length).toBe(1);

  const c = await visitor(browser);
  await signIn(c.page, me.email, used); // seen over a shoulder
  await expect(c.page.getByText(/That code isn't right/)).toBeVisible();
  await signIn(c.page, me.email, codes[0]!.toUpperCase());
  await c.page.waitForURL("**/calendar");
  const d = await visitor(browser);
  await signIn(d.page, me.email, codes[0]!);
  await expect(d.page.getByText(/That code isn't right/)).toBeVisible();

  // Even if the app's secret is damaged, a recovery code still gets its owner in.
  const [was] = await sql<{ secret: string }>("select secret from mfa where user_id = $1", [me.id]);
  await sql("update mfa set secret = 'v1.gone.AA.AA' where user_id = $1", [me.id]);
  await signIn(d.page, me.email, codes[1]!);
  await expect(d.page.getByText(/Too many tries/)).toBeVisible(); // six codes in 15 minutes is the limit, right or wrong
  await sql("delete from hits where key like 'mfa:%'");
  await signIn(d.page, me.email, codes[1]!);
  await d.page.waitForURL("**/calendar");
  await sql("update mfa set secret = $2 where user_id = $1", [me.id, was!.secret]);

  // Changing the password still works, and turning it off needs both.
  await a.page.goto("/account");
  await a.page.getByRole("button", { name: "Change password" }).click();
  await a.page.getByLabel("Current password").fill(PASSWORD);
  await a.page.getByLabel("New password").fill(PASSWORD);
  await a.page.getByRole("dialog").getByRole("button", { name: "Change password" }).click();
  await expect(a.page.getByText("Password changed.")).toBeVisible();
  await a.page.goto("/account");
  await a.page.getByRole("button", { name: "Two-step sign-in: on" }).click();
  await a.page.getByLabel("Your password").fill(PASSWORD);
  await a.page.getByRole("textbox", { name: "Code" }).fill("111111");
  await a.page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(a.page.getByText(/That code isn't right/)).toBeVisible();
});

test("an older password hash is replaced with Argon2id at the next sign-in", async ({ browser }) => {
  const { page, context } = await visitor(browser), me = await join(page);
  const hash = async () => (await sql<{ password: string }>("select password from account where user_id = $1", [me.id]))[0]!.password;
  expect(await hash()).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
  await sql("update account set password = $2 where user_id = $1", [me.id, await scrypt(PASSWORD)]);
  await context.clearCookies();
  await signIn(page, me.email);
  await page.waitForURL("**/calendar");
  await expect.poll(hash).toMatch(/^\$argon2id\$/);
});

test("staff tools: refused by default, never on a password alone, and moderators get only their part", async ({ browser }) => {
  const m = await visitor(browser), o = await visitor(browser), member = await join(m.page), owner = await join(o.page, "Olga Owner");
  const status = async (p: Page, u: string) => (await p.request.get(u, { maxRedirects: 0 })).status();
  const lines = async () => (await sql("select 1 from audit_log where action = 'denied'")).length, before = await lines();
  for (let i = 0; i < 5; i++) for (const u of ["/security", "/reports"]) expect(await status(m.page, u), u).toBe(404);
  expect(await lines() - before).toBe(5); // refused every time, but nobody can fill a log that can't be emptied
  await sql("update \"user\" set role = 'owner' where id = $1", [owner.id]);
  await o.page.goto("/security");
  await expect(o.page).toHaveURL(/\/account\?secure=1/);
  await turnOn(o.page);
  await o.page.goto("/security");
  await expect(o.page.getByText(/The audit log is unbroken/)).toBeVisible();

  await o.page.goto(`/u/${member.id}`);
  await o.page.getByRole("button", { name: "Make moderator" }).click();
  await expect.poll(async () => (await sql<{ role: string }>("select role from \"user\" where id = $1", [member.id]))[0]!.role).toBe("moderator");
  expect(await sql("select 1 from session where user_id = $1", [member.id])).toHaveLength(0);
  await signIn(m.page, member.email);
  await m.page.waitForURL("**/calendar");
  await turnOn(m.page);
  expect(await status(m.page, "/reports")).toBe(200);
  expect(await status(m.page, "/security")).toBe(404);

  // A sign-in from an hour ago can read, but not do anything far-reaching.
  await sql("update session set created_at = now() - interval '1 hour' where user_id = $1", [owner.id]);
  await o.page.goto("/security");
  await o.page.getByRole("button", { name: "Sign out all" }).click();
  await o.page.getByRole("button", { name: "Sign everyone out" }).click();
  await expect(o.page.getByText(/sign out and in again/)).toBeVisible();
  expect(await sql("select 1 from session where user_id = $1", [member.id])).toHaveLength(1);
});

test("pausing stops everyone but the owner; the breach button ends sessions and replaces keys", async ({ browser }) => {
  const o = await visitor(browser), m = await visitor(browser), n = await visitor(browser);
  const owner = await join(o.page), member = await join(m.page), { secret } = await turnOn(m.page);
  await crown(owner.id);
  const e = await post(o.page, "Paused event");
  await o.page.goto("/security");
  await o.page.getByRole("button", { name: "Pause" }).click();
  await o.page.getByRole("dialog").getByRole("button", { name: "Pause" }).click();
  await expect(o.page.getByText("hangnear is paused", { exact: true }).first()).toBeVisible();
  await m.page.waitForTimeout(5100); // each server looks at the switch every five seconds
  await m.page.goto(`/e/${e.id}`);
  await expect(m.page.getByText("hangnear is paused for safety.")).toBeVisible();
  await m.page.getByRole("button", { name: "I'm going" }).click();
  await m.page.waitForTimeout(800);
  expect(await sql("select 1 from going where event_id = $1", [e.id])).toHaveLength(0);
  await signIn(n.page, member.email);
  await expect(n.page.getByText(/paused for safety right now/)).toBeVisible();
  await o.page.getByRole("button", { name: "Resume" }).click();
  await expect(o.page.getByRole("button", { name: "Pause" })).toBeVisible();

  const key = async () => (await sql<{ id: string }>("select id from vault_keys where retired_at is null"))[0]!.id;
  const before = await key();
  await o.page.getByRole("button", { name: "Sign out all" }).click();
  await o.page.getByRole("button", { name: "Sign everyone out" }).click();
  await expect.poll(key).not.toBe(before);
  await expect.poll(async () => (await sql("select 1 from session where user_id <> $1", [owner.id])).length).toBe(0);
  // The new key is saved first, then each secret is moved to it.
  const now = await key();
  await expect.poll(async () => (await sql<{ secret: string }>("select secret from mfa where user_id = $1", [member.id]))[0]!.secret).toContain(now);
  await n.page.waitForTimeout(5100);
  await again(member.id);
  await signIn(n.page, member.email, appCode(secret)); // still opens under the new key
  await n.page.waitForURL("**/calendar");
});

test("the log can't be edited, an edit made anyway is noticed, and anyone can check the signature", async ({ browser }) => {
  const o = await visitor(browser), out = await visitor(browser), owner = await join(o.page);
  await crown(owner.id);
  await o.page.goto("/security");
  await tick(o.page);
  const seal = await (await out.context.request.get("/api/audit")).json();
  expect(goodSignature(seal.key, sealText(seal), seal.signature)).toBe(true);
  expect(Object.keys(seal).sort()).toEqual(["at", "hash", "key", "seq", "signature"]);
  expect(problem([], [{ ...seal, seq: 0 }], [seal.key])).toMatch(/isn't genuine/);
  const log = JSON.stringify(await sql("select action, actor, detail from audit_log"));
  for (const secret of [owner.id, owner.email, PASSWORD]) expect(log).not.toContain(secret);

  await expect(sql("update audit_log set action = 'nothing' where seq = 1")).rejects.toThrow("only be added to");
  await expect(sql("delete from audit_log")).rejects.toThrow("only be added to");
  const [first] = await sql<{ action: string }>("select action from audit_log where seq = 1");
  try { // what a database administrator could do
    await sql("alter table audit_log disable trigger all"); await sql("update audit_log set action = 'nothing' where seq = 1");
    await o.page.goto("/security");
    await expect(o.page.getByRole("status").filter({ hasText: "The audit log doesn't add up: line 1 was changed." })).toBeVisible();
    await tick(o.page);
    expect(await sql("select 1 from alerts where key like 'log:%'")).toHaveLength(1);
  } finally { await sql("update audit_log set action = $1 where seq = 1", [first!.action]); await sql("alter table audit_log enable trigger all"); }
});
