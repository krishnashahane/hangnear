import { createHmac, randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { join, PASSWORD, sql, test, visitor } from "./help";

/** The links in the emails an address has been sent, oldest first. */
async function links(to: string, page: string, count = 1) {
  let found: string[] = [];
  await expect.poll(async () => {
    const all = await (await fetch(`http://127.0.0.1:55433/mail?to=${encodeURIComponent(to)}`)).json() as string[];
    found = all.flatMap((t) => new RegExp(`http://localhost:3000/${page}\\?token=\\S+`).exec(t)?.[0] ?? []);
    return found.length;
  }).toBe(count);
  return found;
}

test("a new account confirms its email before it can post", async ({ browser }) => {
  const { page, problems } = await visitor(browser), email = `t-${randomUUID()}@test.invalid`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Mail Test");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/calendar");
  await page.goto("/account");
  await expect(page.getByText("Confirm your email.")).toBeVisible();
  const [other] = await sql<{ id: string }>("select id from \"user\" where email <> $1 limit 1", [email]);
  if (other) {
    await page.goto(`/u/${other.id}`);
    await page.getByRole("button", { name: "Add friend" }).click();
    await expect(page.getByText(/Confirm your email first/)).toBeVisible();
  }
  const [link] = await links(email, "confirm");
  await page.goto(link!);
  const state = async () => (await sql<{ v: boolean }>("select email_verified v from \"user\" where email = $1", [email]))[0]!.v;
  expect(await state()).toBe(false); // opening the link alone, as mail scanners do, changes nothing
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("Your email is confirmed.")).toBeVisible();
  expect(await state()).toBe(true);
  await page.goto("/confirm?token=made-up");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "expired" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("a password reset works once, signs out every device, and never says who has an account", async ({ browser }) => {
  const a = await visitor(browser), b = await visitor(browser);
  const me = await join(a.page);
  const ask = async (email: string) => {
    await b.page.goto("/forgot");
    await b.page.getByLabel("Email").fill(email);
    await b.page.getByRole("button", { name: "Email me a link" }).click();
    await expect(b.page.getByText("If that address has an account")).toBeVisible();
  };
  await ask(`nobody-${randomUUID()}@test.invalid`);
  await ask(me.email);
  const [link] = await links(me.email, "reset");
  const change = async (password: string) => {
    await b.page.goto(link!);
    await b.page.getByLabel("New password").fill(password);
    await b.page.getByRole("button", { name: "Change password" }).click();
  };
  await change("short");
  await expect(b.page.getByText("Use at least 10 characters")).toBeVisible();
  await change("lantern-river-mango-77");
  await b.page.waitForURL("**/signin?reset=1");
  expect(await sql("select 1 from session where user_id = $1", [me.id])).toHaveLength(0);
  await a.page.goto("/calendar");
  await expect(a.page).toHaveURL(/signin/);
  await change("another-try-with-it-88");
  await expect(b.page.getByRole("alert").filter({ hasText: "already used" })).toBeVisible();
  const signIn = async (password: string) => {
    await b.page.goto("/signin");
    await b.page.getByLabel("Email").fill(me.email);
    await b.page.getByLabel("Password", { exact: true }).fill(password);
    await b.page.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  await signIn(PASSWORD);
  await expect(b.page.getByText("That email and password don't match.")).toBeVisible();
  await signIn("lantern-river-mango-77");
  await b.page.waitForURL("**/calendar");
});

test("the weekend email is off until asked for, and one tap stops it", async ({ browser }) => {
  const me = await visitor(browser), out = await visitor(browser), { id } = await join(me.page);
  await me.page.goto("/account");
  const box = me.page.getByRole("checkbox", { name: /Weekend email/ });
  await expect(box).not.toBeChecked();
  await box.click();
  await expect(box).toBeChecked();
  expect(await sql("select area_id ~ '^c[0-9]+$' as town, sent_for from digests where user_id = $1", [id])).toEqual([{ town: true, sent_for: null }]);
  const stop = (token: string) => out.context.request.post(`http://localhost:3000/api/weekly?token=${token}`);
  expect((await stop(`${id}.${"A".repeat(43)}`)).status()).toBe(404);
  expect(await sql("select 1 from digests where user_id = $1", [id])).toHaveLength(1);
  const token = `${id}.${createHmac("sha256", process.env.APP_SECRET!).update(`weekly:${id}`).digest("base64url")}`;
  await out.page.goto(`/weekly?token=${token}`);
  expect(await sql("select 1 from digests where user_id = $1", [id])).toHaveLength(1); // opening the link changes nothing
  await out.page.getByRole("button", { name: "Stop the email" }).click();
  await expect(out.page.getByText("You won't get the weekend email any more.")).toBeVisible();
  expect(await sql("select 1 from digests where user_id = $1", [id])).toHaveLength(0);
  expect([...me.problems, ...out.problems]).toEqual([]);
});
