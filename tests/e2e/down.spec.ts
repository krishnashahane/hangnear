import { randomUUID } from "node:crypto";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { faults, join, post, sql, test, visitor } from "./help";

const befriend = (a: string, b: string) => sql("insert into friends(asker_id, other_id, accepted_at) values ($1, $2, now())", [a, b]);
const notes = (id: string, like: string) => sql<{ title: string }>("select title from notices where user_id = $1 and key like $2", [id, like]);
/** Records the exact request a button sends, so it can be sent again by somebody else, or changed. */
async function capture(page: Page, act: () => Promise<unknown>) {
  const wait = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await act();
  const r = await wait, { cookie: _, "content-length": __, host: ___, ...headers } = await r.allHeaders();
  void _; void __; void ___;
  return { url: r.url(), headers: Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(":"))), body: r.postData()! };
}
const send = async (as: BrowserContext, c: Awaited<ReturnType<typeof capture>>, change = (s: string) => s) => (await as.request.post(c.url, { headers: c.headers, data: change(c.body), maxRedirects: 0 })).text();

test("two friends: ask, answer, and hear back", async ({ browser }) => {
  const ann = await visitor(browser), ben = await visitor(browser);
  const a = await join(ann.page, "Ann Asker"), b = await join(ben.page, "Ben Buddy");
  // Friends the ordinary way: request, then accept.
  await ann.page.goto(`/u/${b.id}`);
  await ann.page.getByRole("button", { name: "Add friend" }).click();
  await expect(ann.page.getByRole("button", { name: "Cancel request" })).toBeVisible();
  await ben.page.goto("/friends");
  await ben.page.getByRole("button", { name: "Accept" }).click();
  await expect.poll(async () => (await sql("select 1 from friends where accepted_at is not null and asker_id = $1", [a.id])).length).toBe(1);
  const title = `Quiz night ${randomUUID().slice(0, 8)}`, e = await post(ann.page, title), two = await post(ann.page, `${title} two`);

  await ann.page.goto(`/e/${e.id}`);
  await ann.page.getByRole("button", { name: "Down?" }).click();
  await ann.page.getByRole("dialog").getByRole("button", { name: "Ask Ben Buddy" }).click();
  await expect(ann.page.getByRole("dialog").getByText("Asked, no answer yet")).toBeVisible();
  await ben.page.goto("/notices");
  await expect(ben.page.getByText(`Ann Asker wants to go to ${title}. You in?`)).toBeVisible();
  await ben.page.getByRole("button", { name: "Yes", exact: true }).click();
  await expect(ben.page.getByText("You said yes")).toBeVisible();
  await ann.page.goto("/notices");
  await expect(ann.page.getByText(`Ben Buddy is in for ${title}!`)).toBeVisible();

  // The other answer, given on the event itself.
  await ann.page.goto(`/e/${two.id}`);
  await ann.page.getByRole("button", { name: "Down?" }).click();
  await ann.page.getByRole("dialog").getByRole("button", { name: "Ask Ben Buddy" }).click();
  await expect(ann.page.getByRole("dialog").getByText("Asked, no answer yet")).toBeVisible();
  await ben.page.goto(`/e/${two.id}`);
  await expect(ben.page.getByText("wants to go. You in?")).toBeVisible();
  await ben.page.getByRole("button", { name: "No", exact: true }).click();
  await expect(ben.page.getByText("You said no")).toBeVisible();
  expect((await notes(a.id, "down-reply:%")).map((n) => n.title).sort()).toEqual([`Ben Buddy can't make it to ${title} two`, `Ben Buddy is in for ${title}!`].sort());
  expect(await faults([...ann.problems, ...ben.problems])).toEqual([]);
});

test("the server allows friends only, once, and respects mute and block", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "the server answers every browser alike");
  const [ann, ben, cat, dan, out] = await Promise.all(Array.from({ length: 5 }, () => visitor(browser)));
  const a = await join(ann!.page, "Ann"), b = await join(ben!.page, "Ben"), c = await join(cat!.page, "Cat"), d = await join(dan!.page, "Dan");
  await befriend(a.id, b.id); await befriend(a.id, d.id);
  const e = await post(ann!.page, `Rules ${randomUUID().slice(0, 8)}`), count = async (to: string) => (await sql("select 1 from invites where event_id = $1 and to_id = $2", [e.id, to])).length;
  await ann!.page.goto(`/e/${e.id}`);
  await ann!.page.getByRole("button", { name: "Down?" }).click();
  const ask = await capture(ann!.page, () => ann!.page.getByRole("dialog").getByRole("button", { name: "Ask Ben" }).click());
  await expect.poll(() => count(b.id)).toBe(1);
  // Again, many at once; a stranger; yourself; without an account; as someone who isn't a friend.
  const again = await Promise.all(Array.from({ length: 5 }, () => send(ann!.context, ask)));
  for (const r of again) expect(r).toContain("already asked");
  expect(await send(ann!.context, ask, (s) => s.replace(b.id, c.id))).toContain("only ask friends");
  expect(await send(ann!.context, ask, (s) => s.replace(b.id, a.id))).toContain("only ask friends");
  expect(await send(out!.context, ask, (s) => s.replace(b.id, d.id))).toContain("sign in first");
  expect(await send(cat!.context, ask)).toContain("only ask friends");
  expect([await count(b.id), await count(c.id), await count(d.id)]).toEqual([1, 0, 0]);
  expect(await notes(b.id, "down:%")).toHaveLength(1);

  // Only the person asked can answer, and only once.
  await ben!.page.goto(`/e/${e.id}`);
  const yes = await capture(ben!.page, () => ben!.page.getByRole("button", { name: "Yes", exact: true }).click());
  await expect(ben!.page.getByText("You said yes")).toBeVisible();
  await sql("update invites set answer = null, answered_at = null where event_id = $1", [e.id]);
  for (const who of [ann!, cat!, out!]) await send(who.context, yes);
  expect(await sql("select 1 from invites where event_id = $1 and answer is not null", [e.id])).toHaveLength(0);
  await send(ben!.context, yes);
  expect(await send(ben!.context, yes)).toContain("already answered");

  // Dan mutes Ann: the ask goes through without a word about it, and nothing reaches Dan.
  await dan!.page.goto(`/u/${a.id}`);
  await dan!.page.getByRole("button", { name: "Mute invites" }).click();
  await expect(dan!.page.getByRole("button", { name: "Unmute invites" })).toBeVisible();
  expect(await send(ann!.context, ask, (s) => s.replace(b.id, d.id))).not.toMatch(/mute/i);
  expect([await count(d.id), (await notes(d.id, "down:%")).length]).toEqual([1, 0]);
  await dan!.page.goto(`/e/${e.id}`);
  await expect(dan!.page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(dan!.page.getByText("wants to go. You in?")).toHaveCount(0);

  // Ben blocks Ann: the invite and its notice disappear, and neither can ask the other.
  await ben!.page.goto(`/u/${a.id}`);
  await ben!.page.getByRole("button", { name: "Block", exact: true }).click();
  await ben!.page.getByRole("dialog").getByRole("button", { name: "Block", exact: true }).click();
  await expect.poll(async () => (await notes(b.id, "down:%")).length).toBe(0);
  await sql("delete from invites where event_id = $1", [e.id]);
  expect(await send(ann!.context, ask)).toContain("only ask friends");
  expect(await count(b.id)).toBe(0);
});
