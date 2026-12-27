import { randomUUID } from "node:crypto";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { crown, fill, join, post, sql, test, visitor } from "./help";

const going = (id: string) => sql<{ user_id: string; state: string; code: string; checked: boolean }>("select user_id, state, code, checked_in_at is not null checked from going where event_id = $1 order by created_at", [id]);
const name = (s: string) => `${s} ${randomUUID().slice(0, 6)}`;
/** Sends the request a button makes, as someone else. */
async function capture(page: Page, act: () => Promise<unknown>) {
  const wait = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await act();
  const r = await wait, { cookie: _, "content-length": __, host: ___, ...h } = await r.allHeaders();
  void [_, __, ___];
  return { url: r.url(), headers: Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(":"))), data: r.postDataBuffer()! };
}
const replay = (as: BrowserContext, c: Awaited<ReturnType<typeof capture>>) => as.request.post(c.url, { headers: c.headers, data: c.data, maxRedirects: 0 });

test("the last spot goes to one person, the waitlist moves up, and a ticket works once", async ({ browser }) => {
  const host = await visitor(browser), a = await visitor(browser), b = await visitor(browser), c = await visitor(browser);
  await join(host.page, "Host Test"); const ids = [await join(a.page, "Asha One"), await join(b.page, "Bela Two"), await join(c.page, "Chitra Three")];
  const e = await post(host.page, name("One spot"));
  await sql("update events set spots = 1 where id = $1", [e.id]);
  for (const v of [a, b, c]) await v.page.goto(`/e/${e.id}`);
  await Promise.all([a, b, c].map((v) => v.page.getByRole("button", { name: /^(I'm going|Join waitlist)$/ }).click()));
  await expect.poll(async () => (await going(e.id)).length).toBe(3);
  const list = await going(e.id);
  expect(list.filter((g) => g.state === "going")).toHaveLength(1);
  const people = [a, b, c], who = (id: string) => people[ids.findIndex((x) => x.id === id)]!;
  const first = list.find((g) => g.state === "going")!, next = list.filter((g) => g.state === "waiting")[0]!, last = list.filter((g) => g.state === "waiting")[1]!;

  // Someone on the waitlist can't get in, read the chat or see the guest list.
  await host.page.goto(`/e/${e.id}/door?c=${next.code}`);
  await expect(host.page.getByRole("alert").filter({ hasText: "still on the waitlist" })).toBeVisible();
  for (const u of [`/e/${e.id}/chat`, `/e/${e.id}/guests`, `/e/${e.id}/door?c=${first.code}`]) expect((await who(next.user_id).context.request.get(u)).status(), u).toBe(404);
  expect((await who(next.user_id).context.request.get(`/api/chat?event=${e.id}`)).status()).toBe(404);

  await who(first.user_id).page.reload();
  await who(first.user_id).page.getByRole("button", { name: "Leave" }).click();
  await expect.poll(async () => (await going(e.id)).find((g) => g.user_id === next.user_id)?.state).toBe("going");
  expect((await going(e.id)).find((g) => g.user_id === last.user_id)?.state).toBe("waiting");

  const winner = who(next.user_id).page;
  await winner.reload();
  await winner.getByRole("button", { name: "Ticket" }).click();
  await expect(winner.getByRole("img", { name: "Your ticket as a QR code" })).toBeVisible();
  await host.page.goto(`/e/${e.id}/door?c=${next.code}`);
  const door = await capture(host.page, () => host.page.getByRole("button", { name: "Check in" }).click());
  await expect(host.page.getByText("is in. Enjoy!")).toBeVisible();
  await sql("update going set checked_in_at = null where event_id = $1", [e.id]);
  await replay(winner.context(), door); // a guest can't check themselves in
  expect((await going(e.id)).some((g) => g.checked)).toBe(false);
  await replay(host.context, door);
  expect((await going(e.id)).filter((g) => g.checked)).toHaveLength(1);
  await host.page.goto(`/e/${e.id}/door?c=${next.code}`);
  await expect(host.page.getByRole("alert").filter({ hasText: "Already checked in" })).toBeVisible();
  for (const v of [host, a, b, c]) expect(v.problems.filter((p) => !/404/.test(p))).toEqual([]);
});

test("only people who are coming can chat, and bad words lock", async ({ browser }) => {
  const host = await visitor(browser), guest = await visitor(browser), out = await visitor(browser);
  await join(host.page, "Host Test"); const g = await join(guest.page, "Guest Test"); await join(out.page);
  const e = await post(host.page, name("Chatty"));
  await guest.page.goto(`/e/${e.id}`);
  await guest.page.getByRole("button", { name: "I'm going" }).click();
  await guest.page.getByRole("link", { name: /Group chat/ }).click();
  await guest.page.getByLabel("Message", { exact: true }).fill("Hello <b>everyone</b>");
  const send = await capture(guest.page, () => guest.page.getByRole("button", { name: "Send" }).click());
  await host.page.goto(`/e/${e.id}/chat`);
  await expect(host.page.getByText("Hello <b>everyone</b>")).toBeVisible();
  await host.page.getByLabel("Message", { exact: true }).fill("Welcome!");
  await host.page.getByRole("button", { name: "Send" }).click();
  await expect(guest.page.getByText("Welcome!")).toBeVisible(); // arrives by itself
  await replay(out.context, send);
  expect(await sql("select 1 from messages where event_id = $1", [e.id])).toHaveLength(2);
  expect((await out.context.request.get(`/api/chat?event=${e.id}`)).status()).toBe(404);
  // Closed a day after the event.
  await sql("update events set starts_at = now() - interval '3 days', ends_at = now() - interval '2 days' where id = $1", [e.id]);
  expect((await guest.context.request.get(`/api/chat?event=${e.id}`)).status()).toBe(404);
  await replay(guest.context, send);
  expect(await sql("select 1 from messages where event_id = $1", [e.id])).toHaveLength(2);
  await sql("update events set starts_at = now(), ends_at = now() + interval '1 day' where id = $1", [e.id]);
  await guest.page.goto(`/e/${e.id}/chat`);
  await guest.page.getByLabel("Message", { exact: true }).fill("fuck this");
  await guest.page.getByRole("button", { name: "Send" }).click();
  await guest.page.waitForURL("**/signin?locked=1");
  expect(await sql("select 1 from session where user_id = $1", [g.id])).toHaveLength(0);
});

test("friends see what friends are into, and a block cuts every tie", async ({ browser }) => {
  const a = await visitor(browser), b = await visitor(browser);
  const A = await join(a.page, "Asha Friend"), B = await join(b.page, "Bela Friend");
  const e = await post(b.page, name("Picnic"));
  await a.page.goto(`/u/${B.id}`);
  await a.page.getByRole("button", { name: "Add friend" }).click();
  await expect(a.page.getByRole("button", { name: "Cancel request" })).toBeVisible();
  await a.page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(a.page.getByRole("button", { name: "Following" })).toBeVisible();
  await b.page.goto("/friends");
  await b.page.getByRole("button", { name: "Accept" }).click();
  await expect(b.page.getByRole("heading", { name: "Your friends" })).toBeVisible();
  await a.page.goto(`/e/${e.id}`);
  await a.page.getByRole("button", { name: "I'm going" }).click();
  await expect(a.page.getByText("You're going", { exact: true })).toBeVisible();
  await b.page.goto(`/e/${e.id}`);
  await expect(b.page.getByText("Asha Friend is into this.")).toBeVisible();
  await a.page.goto("/account");
  await a.page.getByRole("checkbox", { name: /Show friends/ }).uncheck();
  await expect.poll(async () => (await sql<{ x: boolean }>("select share_activity x from \"user\" where id = $1", [A.id]))[0]!.x).toBe(false);
  await b.page.reload();
  await expect(b.page.getByText("Asha Friend is into this.")).toHaveCount(0);

  await a.page.goto("/explore");
  await expect(a.page.getByRole("heading", { name: "From who you follow" })).toBeVisible();
  await b.page.goto(`/u/${A.id}`);
  await b.page.getByRole("button", { name: "Block" }).click();
  await b.page.getByRole("dialog").getByRole("button", { name: "Block" }).click();
  await b.page.waitForURL("**/explore");
  for (const u of [`/u/${B.id}`, `/e/${e.id}`, `/e/${e.id}/calendar`, `/e/${e.id}/chat`]) expect((await a.context.request.get(u)).status(), u).toBe(404);
  for (const t of ["friends where asker_id = $1", "follows where user_id = $1", "going where user_id = $1"]) expect(await sql(`select 1 from ${t}`, [A.id]), t).toHaveLength(0);
  await b.page.goto("/friends");
  await b.page.getByRole("button", { name: "Unblock" }).click();
  await expect(b.page.getByRole("heading", { name: "Blocked" })).toHaveCount(0);
});

test("three separate reports hide an event until the owner decides; new accounts don't count", async ({ browser }) => {
  const host = await visitor(browser), owner = await visitor(browser);
  await join(host.page); await crown((await join(owner.page)).id);
  const title = name("Reported"), e = await post(host.page, title);
  const report = async (old: boolean) => {
    const v = await visitor(browser), me = await join(v.page);
    if (old) await sql("update \"user\" set created_at = now() - interval '3 days' where id = $1", [me.id]);
    await v.page.goto(`/e/${e.id}`);
    await v.page.getByRole("button", { name: "More options" }).click();
    await v.page.getByRole("button", { name: "Report event" }).click();
    await v.page.getByRole("button", { name: "Send report" }).click();
    await expect(v.page.getByText("Thanks. We'll look into it.")).toBeVisible();
    return v;
  };
  const status = async () => (await sql<{ status: string }>("select status from events where id = $1", [e.id]))[0]!.status;
  await report(false); await report(true); await report(true);
  expect(await status()).toBe("approved");
  const v = await report(true);
  expect(await status()).toBe("hidden");
  expect((await v.context.request.get(`/e/${e.id}`)).status()).toBe(404);
  await owner.page.goto("/reports");
  await owner.page.getByRole("article").filter({ hasText: title }).first().getByRole("button", { name: "Leave it up" }).click();
  await expect.poll(status).toBe("approved");
  expect(await sql("select 1 from reports where event_id = $1 and resolved_at is null", [e.id])).toHaveLength(0);
});

test("a repeating event makes separate dates, and deleting one keeps the shared photo", async ({ browser }) => {
  const { page } = await visitor(browser), title = name("Sunday run");
  await join(page);
  await page.goto("/post");
  await fill(page, title);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Back" }).click();
  await page.getByLabel("Repeat").selectOption("week");
  await page.getByLabel("How many times").selectOption("3");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Post event" }).click();
  await page.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  const rows = () => sql<{ id: string; photo_id: string }>("select id, photo_id from events where title = $1 order by starts_at", [title]);
  const all = await rows();
  expect(all).toHaveLength(3);
  await expect(page.getByRole("heading", { name: "More dates" })).toBeVisible();
  const remove = async (id: string, button: string) => {
    await page.goto(`/e/${id}`);
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("button", { name: "Delete event" }).click();
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.waitForURL("**/account");
  };
  await remove(all[0]!.id, "Delete");
  expect(await rows()).toHaveLength(2);
  expect(await sql("select 1 from photos where id = $1", [all[0]!.photo_id])).toHaveLength(1);
  await remove(all[1]!.id, "Delete this and all later dates");
  expect(await rows()).toHaveLength(0);
  expect(await sql("select 1 from photos where id = $1", [all[0]!.photo_id])).toHaveLength(0);
});

test("group chat: replies, reactions, pins, unread counts and older messages", async ({ browser }) => {
  const host = await visitor(browser), guest = await visitor(browser), out = await visitor(browser);
  const h = await join(host.page, "Host Test"), g = await join(guest.page, "Guest Test"); await join(out.page);
  const e = await post(host.page, name("Lively"));
  await guest.page.goto(`/e/${e.id}`);
  await guest.page.getByRole("button", { name: "I'm going" }).click();
  await expect(guest.page.getByRole("link", { name: /Group chat/ })).toBeVisible();
  // 120 older messages, a minute apart, then what the host says now.
  await sql("insert into messages (event_id, user_id, body, created_at) select $1, $2, 'Old ' || n || '.', now() - interval '1 day' + n * interval '1 minute' from generate_series(1, 120) n", [e.id, h.id]);
  await guest.page.reload();
  await expect(guest.page.getByRole("link", { name: /Group chat/ })).toContainText("99+ new");
  await guest.page.getByRole("link", { name: /Group chat/ }).click();
  const G = guest.page, H = host.page;
  await expect(G.getByText("Old 120.", { exact: true })).toBeInViewport();
  await expect(G.getByText("Old 70.", { exact: true })).toHaveCount(0);
  // Older messages load without moving what is on screen.
  const first = G.getByText("Old 71.", { exact: true });
  await G.getByRole("button", { name: "Earlier messages" }).scrollIntoViewIfNeeded();
  const was = (await first.boundingBox())!.y;
  await G.getByRole("button", { name: "Earlier messages" }).click();
  await expect(G.getByText("Old 21.", { exact: true })).toBeAttached();
  expect(Math.abs((await first.boundingBox())!.y - was)).toBeLessThan(60);
  // Reading further up, a new message waits behind a button instead of pulling the page down.
  await H.goto(`/e/${e.id}/chat`);
  await H.getByLabel("Message", { exact: true }).fill("Meet at the north gate");
  await H.getByRole("button", { name: "Send" }).click();
  await G.getByRole("button", { name: "New messages" }).click();
  await expect(G.getByText("Meet at the north gate")).toBeInViewport();
  await expect(G.getByText("Old 21.", { exact: true })).toBeAttached(); // older ones stay
  // React and reply.
  await G.getByRole("button", { name: "Options for message: Meet at the north gate" }).click();
  const reacted = await capture(G, () => G.getByRole("dialog").getByRole("button", { name: "🎉" }).click());
  await expect(H.getByRole("button", { name: "🎉 1" })).toBeVisible();
  await H.getByRole("button", { name: "🎉 1" }).click();
  await expect(G.getByRole("button", { name: "🎉 2" })).toHaveAttribute("aria-pressed", "true");
  await G.getByRole("button", { name: "Options for message: Meet at the north gate" }).click();
  await G.getByRole("dialog").getByRole("button", { name: "Reply" }).click();
  await G.getByLabel("Message", { exact: true }).fill("On my way");
  await G.getByRole("button", { name: "Send" }).click();
  await expect(H.locator("li", { hasText: "On my way" }).locator(".chat-quote")).toContainText("Meet at the north gate");
  // Only the host can pin, and people outside can do nothing.
  await G.getByRole("button", { name: "Options for message: Meet at the north gate" }).click();
  await expect(G.getByRole("dialog").getByRole("button", { name: "Pin to the top" })).toHaveCount(0);
  await expect(G.getByRole("dialog").getByRole("button", { name: "Delete message" })).toHaveCount(0);
  await G.keyboard.press("Escape");
  await H.getByRole("button", { name: "Options for message: Meet at the north gate" }).click();
  const pinned = await capture(H, () => H.getByRole("dialog").getByRole("button", { name: "Pin to the top" }).click());
  await expect(G.getByText("Pinned by the host")).toBeVisible();
  await sql("update messages set pinned_at = null where event_id = $1", [e.id]);
  await sql("delete from reactions where user_id in ($1, $2)", [h.id, g.id]);
  await replay(guest.context, pinned); await replay(out.context, pinned); await replay(out.context, reacted);
  expect(await sql("select 1 from messages where event_id = $1 and pinned_at is not null", [e.id])).toHaveLength(0);
  expect(await sql("select 1 from reactions r join messages m on m.id = r.message_id where m.event_id = $1", [e.id])).toHaveLength(0);
  // The host deletes a message: it goes for everyone, and the reply stays.
  await H.getByRole("button", { name: "Options for message: Meet at the north gate" }).click();
  await H.getByRole("dialog").getByRole("button", { name: "Delete message" }).click();
  await expect(G.getByText("On my way")).toBeVisible();
  await expect(G.getByText("Meet at the north gate")).toHaveCount(0);
  // Away from the chat: one notice, however many messages. None once muted.
  await G.goto("/calendar");
  await sql("update chat_reads set read_at = now() - interval '1 minute' where user_id = $1", [g.id]);
  for (const x of ["One", "Two"]) { await H.getByLabel("Message", { exact: true }).fill(x); await H.getByRole("button", { name: "Send" }).click(); await expect(H.getByText("Sending…")).toHaveCount(0); }
  const told = () => sql("select 1 from notices where user_id = $1 and href = $2 and read_at is null", [g.id, `/e/${e.id}/chat`]);
  await expect.poll(async () => (await told()).length).toBe(1);
  await G.goto(`/e/${e.id}/chat`);
  await expect(G.locator(".chat-day[data-new]")).toHaveText("New messages");
  await expect.poll(async () => (await told()).length).toBe(0);
  await G.getByRole("button", { name: "Mute" }).click();
  await expect(G.getByRole("button", { name: "Muted" })).toHaveAttribute("aria-pressed", "true");
  await G.goto("/calendar");
  await sql("update chat_reads set read_at = now() - interval '1 minute' where user_id = $1", [g.id]);
  await H.getByLabel("Message", { exact: true }).fill("Three"); await H.getByRole("button", { name: "Send" }).click(); await expect(H.getByText("Sending…")).toHaveCount(0);
  await H.waitForTimeout(1500);
  expect(await told()).toHaveLength(0);
});

test("a chat message that didn't go through waits and is sent once", async ({ browser }) => {
  const { page, context } = await visitor(browser);
  await join(page);
  const e = await post(page, name("Patchy"));
  await page.goto(`/e/${e.id}/chat`);
  await context.setOffline(true);
  await page.getByLabel("Message", { exact: true }).fill("Can anyone hear me?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Not sent")).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Not sent")).toHaveCount(0);
  await expect.poll(async () => (await sql("select 1 from messages where event_id = $1", [e.id])).length).toBe(1);
  await expect(page.getByText("Can anyone hear me?", { exact: true })).toHaveCount(1);
});

test("a chat keeps up when every answer is slower than the next question", async ({ browser }) => {
  const { page, context } = await visitor(browser);
  const me = await join(page), e = await post(page, name("Slow"));
  await context.route("**/api/chat?**", async (r) => { const answer = await r.fetch().catch(() => null); await new Promise((ok) => setTimeout(ok, 6000)); if (answer) await r.fulfill({ response: answer }).catch(() => {}); });
  await page.goto(`/e/${e.id}/chat`);
  await sql("insert into messages (event_id, user_id, body) values ($1, $2, 'Slow but here')", [e.id, me.id]);
  await expect(page.getByText("Slow but here", { exact: true })).toBeVisible({ timeout: 20_000 });
});
