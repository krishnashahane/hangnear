import { randomUUID } from "node:crypto";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { crown, faults, join, photo, post, sql, test, visitor } from "./help";

const name = (s: string) => `${s} ${randomUUID().slice(0, 6)}`;
const befriend = (a: string, b: string) => sql("insert into friends(asker_id, other_id, accepted_at) values ($1, $2, now())", [a, b]);
const titles = async (user: string) => (await sql<{ title: string }>("select title from notices where user_id = $1", [user])).map((n) => n.title);
const tick = (p: Page) => p.request.get("/api/tick", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
const come = async (p: Page, id: string) => { await p.goto(`/e/${id}`); await p.getByRole("button", { name: "I'm going" }).click(); await expect(p.getByText("You're going", { exact: true })).toBeVisible(); };
/** Records the exact request a button sends, so somebody else can send it too. */
async function capture(page: Page, act: () => Promise<unknown>) {
  const wait = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await act();
  const r = await wait, all = await r.allHeaders();
  return { url: r.url(), headers: Object.fromEntries(Object.entries(all).filter(([k]) => !k.startsWith(":") && !["cookie", "content-length", "host"].includes(k))), body: r.postDataBuffer()! };
}
const send = async (as: BrowserContext, c: Awaited<ReturnType<typeof capture>>, change?: (s: string) => string) => (await as.request.post(c.url, { headers: c.headers, data: change ? change(c.body.toString()) : c.body, maxRedirects: 0 })).text();
const people = async (browser: Parameters<typeof visitor>[0], ...names: string[]) => Promise.all(names.map(async (n) => { const v = await visitor(browser); return { ...v, ...(await join(v.page, n)) }; }));

test("a friend without an account answers from a link", async ({ browser }) => {
  const [ann] = await people(browser, "Ann Asker"), guest = await visitor(browser), title = name("Link night"), e = await post(ann!.page, title);
  await ann!.page.goto(`/e/${e.id}`);
  await ann!.page.getByRole("button", { name: "Down?" }).click();
  await ann!.page.getByRole("dialog").getByRole("button", { name: "Ask on WhatsApp" }).click();
  const wa = await ann!.page.getByRole("dialog").getByRole("link", { name: "Send it on WhatsApp" }).getAttribute("href");
  const text = new URL(wa!).searchParams.get("text")!, path = new URL(/https?:\/\/\S+$/.exec(text)![0]).pathname;
  expect(text).toContain(title); expect(path).toMatch(/^\/down\/[\w-]{24}$/);

  const g = guest.page, r = await g.goto(path);
  expect(r!.headers()["referrer-policy"] ?? "").toMatch(/no-referrer|same-origin|strict-origin/);
  await expect(g.getByRole("heading", { name: "Ann wants to go. You in?" })).toBeVisible();
  expect(await g.content()).not.toContain("Asker"); // a first name is enough for a link anyone may hold
  await expect(g.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(g.locator('meta[property="og:title"]')).toHaveAttribute("content", `Ann wants to go to ${title}. You in?`);
  await g.getByLabel("Your first name").fill("Mo");
  await g.getByRole("button", { name: "Yes, I'm in" }).click();
  await expect(g.getByText("You said yes")).toBeVisible();
  await g.reload();
  await g.getByLabel("Your first name").fill("Mo");
  await g.getByRole("button", { name: "No, not this time" }).click();
  await expect(g.getByText("You said no")).toBeVisible();
  expect(await sql("select name, answer from link_answers a join link_asks k on k.id = a.ask_id where k.event_id = $1", [e.id])).toEqual([{ name: "Mo", answer: "no" }]); // changed, not added
  expect(await titles(ann!.id)).toEqual(expect.arrayContaining([`Mo is in for ${title}!`, `Mo can't make it to ${title}`]));

  // Only whoever made it sees the answers, and turning it off ends it.
  const [other] = await people(browser, "Olga Other");
  await other!.page.goto(`/e/${e.id}`); expect(await other!.page.content()).not.toContain(path.split("/")[2]!);
  await ann!.page.goto(`/e/${e.id}`);
  await ann!.page.getByRole("button", { name: "Down?" }).click();
  await expect(ann!.page.getByRole("dialog").getByRole("list", { name: "Answers from your link" }).getByText("Mo", { exact: true })).toBeVisible();
  await ann!.page.getByRole("dialog").getByRole("button", { name: "Turn the link off" }).click();
  await expect.poll(async () => (await sql("select 1 from link_asks where event_id = $1", [e.id])).length).toBe(0);
  expect((await guest.context.request.get(path)).status()).toBe(404);
  expect(await faults([...ann!.problems, ...guest.problems, ...other!.problems])).toEqual([]);
});

test("a plan: real options, votes, and it's on by itself", async ({ browser }) => {
  const [ann, ben, cat, out] = await people(browser, "Ann Plans", "Ben Buddy", "Cat Friend", "Oz Outsider");
  await befriend(ann!.id, ben!.id); await befriend(ann!.id, cat!.id);
  const one = await post(ann!.page, name("Option one")), two = await post(ann!.page, name("Option two")), p = ann!.page;
  // Both on the same evening, a week and a half away.
  const [at] = await sql<{ day: string }>("update events set starts_at = date_trunc('day', now()) + interval '10 days 14 hours', ends_at = date_trunc('day', now()) + interval '10 days 17 hours' where id = any($1::uuid[]) returning to_char(starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day", [[one.id, two.id]]);
  await p.goto("/plans/new");
  await p.getByLabel("What are you planning?").fill("Friday out");
  await p.getByLabel("Day").fill(at!.day);
  await p.getByLabel("Ben Buddy").check(); await p.getByLabel("Cat Friend").check();
  await p.getByLabel("It's on when this many say yes").selectOption("3");
  await p.getByRole("button", { name: /^Find options near/ }).click();
  await expect(p.getByRole("group", { name: "Pick 2 or 3 options" })).toBeVisible();
  await p.getByRole("button", { name: "Ask them" }).click();
  await p.waitForURL(/\/plans\/[0-9a-f-]{36}$/);
  const id = p.url().split("/").pop()!, options = await sql<{ id: string; name: string }>("select id, name from plan_options where plan_id = $1 order by n", [id]);
  expect(options.length).toBeGreaterThanOrEqual(2);
  await expect.poll(() => titles(ben!.id)).toContain("Ann Plans is planning Friday out. You in?");

  // Nobody else can open it or vote on it.
  expect((await out!.context.request.get(`/plans/${id}`)).status()).toBe(404);
  const vote = (v: typeof ann) => v!.page.getByRole("button", { name: `I'm in for ${options[0]!.name}` });
  for (const v of [ben, cat]) await v!.page.goto(`/plans/${id}`);
  await vote(ann).click(); await expect(vote(ann)).toHaveAttribute("aria-pressed", "true");
  const held = await capture(ben!.page, () => vote(ben).click());
  await expect(vote(ben)).toHaveAttribute("aria-pressed", "true");
  await send(out!.context, held); await send((await visitor(browser)).context, held);
  expect(await sql("select 1 from plan_votes where plan_id = $1", [id])).toHaveLength(2);
  expect(await sql("select 1 from plans where id = $1 and chosen_id is not null", [id])).toHaveLength(0);
  // The third yes decides it, and even many at once tell everyone only once.
  const last = await capture(cat!.page, () => vote(cat).click());
  await Promise.all(Array.from({ length: 5 }, () => send(cat!.context, last)));
  await expect(cat!.page.getByText("It's on!")).toBeVisible();
  for (const v of [ann, ben, cat]) await expect.poll(async () => (await titles(v!.id)).filter((x) => x === "It's on! Friday out").length).toBe(1);
  expect(await titles(out!.id)).toEqual([]);
  await ben!.page.reload(); await ben!.page.getByRole("button", { name: "I can't make it" }).click();
  await expect.poll(async () => (await sql("select 1 from plan_votes where plan_id = $1 and user_id = $2", [id, ben!.id])).length).toBe(0);
  await p.goto(`/plans/${id}`); await p.getByRole("button", { name: "Call it off" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Call it off" }).click();
  await p.waitForURL("**/plans"); await expect.poll(() => titles(cat!.id)).toContain("Friday out is off");
  expect(await faults([ann!, ben!, cat!].flatMap((v) => v.problems))).toEqual([]);
});

test("a crew has its own calendar, and only its people see it", async ({ browser }) => {
  const [ann, ben, out] = await people(browser, "Ann Crew", "Ben Crew", "Oz Out"), crew = name("Football"), p = ann!.page;
  await befriend(ann!.id, ben!.id);
  await p.goto("/crews"); await p.getByLabel("Crew name").fill(crew); await p.getByRole("button", { name: "Make the crew" }).click();
  await p.waitForURL(/\/crews\/[0-9a-f-]{36}$/);
  const url = new URL(p.url()).pathname, id = url.split("/").pop()!;
  await p.getByRole("button", { name: "Add a friend" }).click();
  const ask = await capture(p, () => p.getByRole("dialog").getByRole("button", { name: "Ask Ben Crew" }).click());
  await expect.poll(() => titles(ben!.id)).toContain(`Ann Crew wants you in ${crew}`);
  await send(ann!.context, ask, (s) => s.replace(ben!.id, out!.id)); // not a friend
  await send(out!.context, ask, (s) => s.replace(ben!.id, out!.id)); // not their crew
  expect(await sql("select user_id from crew_people where crew_id = $1 and user_id <> $2", [id, ann!.id])).toEqual([{ user_id: ben!.id }]);
  expect((await out!.context.request.get(url)).status()).toBe(404);
  await ben!.page.goto(url); await ben!.page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(ben!.page.getByRole("heading", { name: "Crew calendar" })).toBeVisible();
  // Two weeks of nothing: everyone is asked, once.
  await sql("update crews set created_at = now() - interval '40 days', nudged_at = null where id = $1", [id]);
  await tick(p); await tick(p);
  for (const v of [ann, ben]) expect((await titles(v!.id)).filter((x) => x === `${crew}: when are we meeting?`)).toHaveLength(1);
  // Blocking someone ends what you share.
  await ben!.page.goto(`/u/${ann!.id}`); await ben!.page.getByRole("button", { name: "Block", exact: true }).first().click();
  const sure = ben!.page.getByRole("dialog").getByRole("button", { name: "Block", exact: true }); if (await sure.count()) await sure.click();
  await expect.poll(async () => (await sql("select 1 from blocks where user_id = $1", [ben!.id])).length).toBe(1);
  await expect.poll(async () => (await sql("select 1 from crew_people where crew_id = $1 and user_id = $2", [id, ben!.id])).length).toBe(0);
  expect((await ben!.context.request.get(url)).status()).toBe(404);
});

test("home safe tells the one friend, and nobody else", async ({ browser }) => {
  const [ann, ben, cat] = await people(browser, "Ann Out", "Ben Watch", "Cat Else"), p = ann!.page;
  await befriend(ann!.id, ben!.id); await befriend(ann!.id, cat!.id);
  await p.goto("/home-safe");
  await p.getByLabel("Where are you going?").fill("Late show"); await p.getByLabel("Who should we tell?").selectOption(ben!.id);
  const go = await capture(p, () => p.getByRole("button", { name: "Start", exact: true }).click());
  await expect(p.getByRole("button", { name: "I'm home" })).toBeVisible();
  await expect.poll(() => titles(ben!.id)).toContain("Ann Out asked you to check they get home");
  expect(await send(ann!.context, go)).toContain("already have one running");
  expect(await send(cat!.context, go)).not.toContain('"ok":true'); // Ben isn't Cat's friend
  await sql("update home_safe set due_at = now() - interval '1 minute' where user_id = $1", [ann!.id]);
  await tick(p); expect(await titles(ann!.id)).toContain("Are you home?"); expect(await titles(ben!.id)).not.toContain("Ann Out hasn't said they're home");
  await sql("update home_safe set due_at = now() - interval '30 minutes', asked_at = now() - interval '29 minutes' where user_id = $1", [ann!.id]);
  await Promise.all([tick(p), tick(p)]); await tick(p);
  expect((await titles(ben!.id)).filter((x) => x === "Ann Out hasn't said they're home")).toHaveLength(1);
  expect(await titles(cat!.id)).toEqual([]);
  await ben!.page.goto("/home-safe"); await expect(ben!.page.getByText("Hasn't said they're home. Call them now.")).toBeVisible();
  await p.reload(); await p.getByRole("button", { name: "I'm home" }).click();
  await expect.poll(() => titles(ben!.id)).toContain("Ann Out is home");
  expect(await faults([ann!, ben!].flatMap((v) => v.problems))).toEqual([]);
});

test("people going alone meet in small groups that only they see", async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith("phone"), "one size is enough");
  const [host, a, b, c] = await people(browser, "Hema Host", "Asha Alone", "Bela Alone", "Chitra Crowd"), e = await post(host!.page, name("Solo"));
  for (const v of [a, b, c]) await come(v!.page, e.id);
  await a!.page.getByRole("button", { name: "Meet others" }).click(); await expect(a!.page.getByText("You're the first. We'll tell you when someone joins.")).toBeVisible();
  await b!.page.getByRole("button", { name: "Meet others" }).click(); await expect(b!.page.getByText("Asha Alone")).toBeVisible();
  expect(await titles(a!.id)).toContain("Bela Alone is going alone too");
  await c!.page.reload(); expect(await c!.page.content()).not.toContain("Asha Alone");
  // Someone who blocked one of them starts a group of their own.
  await sql("insert into blocks(user_id, blocked_id) values ($1, $2)", [c!.id, a!.id]);
  await c!.page.getByRole("button", { name: "Meet others" }).click();
  await expect.poll(async () => (await sql<{ n: number }>("select n from solos where event_id = $1 order by user_id = $2, n", [e.id, c!.id])).map((x) => x.n)).toEqual([1, 1, 2]);
  await a!.page.reload(); await a!.page.getByRole("button", { name: "I can't make it" }).or(a!.page.getByRole("button", { name: "Leave", exact: true })).first().click();
  await expect.poll(async () => (await sql("select 1 from solos where event_id = $1 and user_id = $2", [e.id, a!.id])).length).toBe(0);
});

test("a bill is seen only by the friends on it", async ({ browser }) => {
  const [ann, ben, out] = await people(browser, "Ann Pays", "Ben Owes", "Oz Out"), p = ann!.page;
  await befriend(ann!.id, ben!.id);
  await p.goto("/split"); await p.getByLabel("What was it for?").fill("Dosa"); await p.getByLabel("Whole bill in ₹").fill("501"); await p.getByLabel("Your UPI ID").fill("ann@bank"); await p.getByLabel("Ben Owes").check();
  await expect(p.getByText("About ₹250.50 each")).toBeVisible();
  const ask = await capture(p, () => p.getByRole("button", { name: "Ask for the money" }).click());
  await p.waitForURL(/\/split\/[0-9a-f-]{36}$/);
  const url = new URL(p.url()).pathname;
  await send(ann!.context, ask, (s) => s.replace(ben!.id, out!.id)); // not a friend
  expect(await sql("select user_id from split_people where user_id = $1", [out!.id])).toEqual([]);
  expect((await out!.context.request.get(url)).status()).toBe(404);
  await ben!.page.goto(url);
  const pay = ben!.page.getByRole("link", { name: "Pay ₹250.50 by UPI" }); await expect(pay).toHaveAttribute("href", /^upi:\/\/pay\?pa=ann%40bank&pn=Ann%20Pays&am=250\.50&cu=INR/);
  const paid = await capture(ben!.page, () => ben!.page.getByRole("button", { name: "I've paid" }).click());
  await expect(ben!.page.getByText("You said you've paid.")).toBeVisible();
  await expect.poll(() => titles(ann!.id)).toContain("Ben Owes says they paid ₹250.50");
  await sql("update split_people set paid_at = null where user_id = $1", [ben!.id]); await send(out!.context, paid);
  expect(await sql("select 1 from split_people where user_id = $1 and paid_at is not null", [ben!.id])).toHaveLength(0);
  expect(await faults([ann!, ben!].flatMap((v) => v.problems))).toEqual([]);
});

test("checks: only the owner decides, and women-only events hold", async ({ browser }, info) => {
  test.skip(info.project.name !== "chrome-pc", "the server answers every browser alike");
  const [boss, host, guest] = await people(browser, "Olive Owner", "Hema Host", "Gita Guest");
  await crown(boss!.id);
  const proof = `My public page is ${randomUUID()}.test`;
  await host!.page.goto("/verify");
  await host!.page.getByRole("button", { name: "Ask Women-only events" }).click();
  await host!.page.getByLabel("How can we check?").fill(proof);
  await host!.page.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(host!.page.getByText("Being checked")).toBeVisible();
  const [c] = await sql<{ id: string }>("select id from checks where user_id = $1", [host!.id]);
  expect((await host!.context.request.get("/checks")).status()).toBe(404);
  await boss!.page.goto("/checks");
  const row = boss!.page.locator("article").filter({ hasText: proof });
  await expect(row.getByText(proof)).toBeVisible();
  const yes = await capture(boss!.page, () => row.getByRole("button", { name: "Yes, checked" }).click());
  await expect.poll(async () => (await sql("select 1 from badges where user_id = $1 and kind = 'women'", [host!.id])).length).toBe(1);
  expect(await sql("select note from checks where id = $1", [c!.id])).toEqual([{ note: "" }]); // erased once decided
  await sql("delete from badges where user_id = $1", [host!.id]); await sql("update checks set state = 'open' where id = $1", [c!.id]);
  await send(host!.context, yes); await send(guest!.context, yes);
  expect(await sql("select 1 from badges where user_id = $1", [host!.id])).toHaveLength(0);
  await sql("insert into badges(user_id, kind) values ($1, 'women')", [host!.id]);

  const e = await post(host!.page, name("Women")), open = await post(host!.page, name("Open"));
  await guest!.page.goto(`/e/${open.id}`);
  const join1 = await capture(guest!.page, () => guest!.page.getByRole("button", { name: "I'm going" }).click());
  await expect(guest!.page.getByText("You're going", { exact: true })).toBeVisible();
  await host!.page.goto(`/post/${e.id}`); await host!.page.getByRole("button", { name: "Next" }).click();
  if (!(await host!.page.getByLabel("Who is it for?").isVisible())) await host!.page.getByText("More details").click();
  await host!.page.getByLabel("Who is it for?").selectOption("women"); await host!.page.getByRole("button", { name: "Save changes" }).click(); await host!.page.waitForURL(`**/e/${e.id}`);
  expect(await sql("select audience from events where id = $1", [e.id])).toEqual([{ audience: "women" }]);
  await guest!.page.goto(`/e/${e.id}`); await expect(guest!.page.getByRole("link", { name: "Get checked" })).toBeVisible();
  expect(await send(guest!.context, join1, (s) => s.replace(open.id, e.id))).toContain("only for people we have checked");
  expect(await sql("select 1 from going where event_id = $1", [e.id])).toHaveLength(0);
});

test("a venue is claimed, and hosts can copy, message and see who comes back", async ({ browser }, info) => {
  test.skip(!info.project.name.endsWith("pc"), "one size is enough");
  const [boss, host, guest] = await people(browser, "Olive Owner", "Hema Host", "Gita Guest"), p = host!.page, place = info.project.name === "chrome-pc" ? "sarasbaug" : "aga-khan-palace";
  const claim = `I manage it, see ${randomUUID()}.test`;
  await crown(boss!.id); await sql("delete from checks where place_id = $1", [place]);
  await p.goto(`/p/${place}`); await p.getByRole("button", { name: "I run this place" }).click();
  await p.getByLabel("How can we check?").fill(claim); await p.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect.poll(async () => (await sql("select 1 from checks where user_id = $1", [host!.id])).length).toBe(1);
  await boss!.page.goto("/checks"); await boss!.page.locator("article").filter({ hasText: claim }).getByRole("button", { name: "Yes, checked" }).click();
  await expect.poll(() => titles(host!.id)).toContain("You've been checked");
  await guest!.page.goto(`/p/${place}`); await expect(guest!.page.getByRole("link", { name: "Run by Hema Host" })).toBeVisible();
  const anyone = await visitor(browser); await anyone.page.goto(`/p/${place}`); expect(await anyone.page.content()).not.toContain("Hema Host");
  await p.goto(`/p/${place}`); await p.getByRole("link", { name: /Post your weekly night/ }).click(); await p.waitForURL(/\/post\?/);
  await sql("delete from checks where place_id = $1", [place]);

  const title = name("Weekly"), e = await post(p, title), two = await post(p, `${title} two`);
  await come(guest!.page, e.id); await come(guest!.page, two.id);
  await p.goto(`/e/${e.id}/guests`); await p.getByRole("button", { name: "Message everyone going" }).click();
  await p.getByLabel("Message", { exact: true }).fill("Bring water");
  const note = await capture(p, () => p.getByRole("dialog").getByRole("button", { name: "Send" }).click());
  await expect.poll(() => titles(guest!.id)).toContain(`${title}: a message from the host`);
  await send(guest!.context, note); await send(host!.context, note); await send(host!.context, note);
  expect(await send(host!.context, note)).toContain("3 messages a day");
  expect((await titles(guest!.id)).filter((x) => x.endsWith("a message from the host"))).toHaveLength(3);
  await sql("update going set checked_in_at = now() where user_id = $1", [guest!.id]);
  await sql("update events set starts_at = now() - interval '9 days', ends_at = now() - interval '9 days' + interval '2 hours' where id = any($1::uuid[])", [[e.id, two.id]]);
  await p.goto("/your-events"); await expect(p.getByText("Came 2 times")).toBeVisible();
  await p.getByRole("link", { name: `Copy to a new date ${title}`, exact: true }).click(); await p.waitForURL(/\/post\?copy=/);
  await expect(p.getByLabel("Title")).toHaveValue(title);
  await p.getByRole("button", { name: "Next" }).click(); await p.getByRole("button", { name: "Post event" }).click(); await p.waitForURL(/\/e\/[0-9a-f-]{36}$/);
  const [copy] = await sql<{ same: boolean; future: boolean }>("select extract(dow from n.starts_at) = extract(dow from o.starts_at) as same, n.starts_at > now() as future from events n, events o where o.id = $1 and n.title = o.title and n.id <> o.id", [e.id]);
  expect(copy).toEqual({ same: true, future: true });
  expect((await guest!.context.request.get(`/post?copy=${e.id}`)).status()).toBe(200); await guest!.page.goto(`/post?copy=${e.id}`); await expect(guest!.page.getByLabel("Title")).toHaveValue(""); // somebody else's
});

test("the shared album stays with the people who went", async ({ browser }) => {
  const [host, went, not] = await people(browser, "Hema Host", "Wes Went", "Nia Not"), e = await post(host!.page, name("Album"));
  await come(went!.page, e.id);
  await sql("update going set checked_in_at = now() where event_id = $1", [e.id]);
  await sql("update events set starts_at = now() - interval '5 hours', ends_at = now() - interval '3 hours' where id = $1", [e.id]);
  await went!.page.reload(); await went!.page.locator(".photos input[type=file]").setInputFiles({ name: "m.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(went!.page.getByAltText("Photo by Wes Went")).toBeVisible();
  const [m] = await sql<{ url: string }>("select p.url from memories m join photos p on p.id = m.photo_id where m.event_id = $1", [e.id]);
  await host!.page.goto(`/e/${e.id}`); await expect(host!.page.getByAltText("Photo by Wes Went")).toBeVisible();
  for (const v of [not!, await visitor(browser)]) { await v.page.goto(`/e/${e.id}`); const html = await v.page.content(); expect(html).not.toContain(m!.url); expect(html).not.toContain("Wes Went"); }
});

test("tonight shows the next few hours, to guests too, without names", async ({ browser }) => {
  const [host, pal] = await people(browser, "Hema Host", "Pia Pal"), title = name("Tonight"), e = await post(host!.page, title), later = await post(host!.page, name("Tomorrow"));
  await befriend(host!.id, pal!.id); await come(pal!.page, e.id);
  await sql("update events set starts_at = now() + interval '90 minutes', ends_at = now() + interval '4 hours' where id = $1", [e.id]);
  await sql("update events set starts_at = now() + interval '30 hours', ends_at = now() + interval '32 hours' where id = $1", [later.id]);
  await host!.page.goto("/tonight"); await expect(host!.page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
  await expect(host!.page.getByText(/1 going · Pia/)).toBeVisible();
  expect(await host!.page.getByRole("main").textContent()).not.toContain("Tomorrow");
  const g = await visitor(browser); await g.page.goto("/tonight"); await expect(g.page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
  expect(await g.page.content()).not.toContain("Pia");
  expect(await faults([...host!.problems, ...g.problems])).toEqual([]);
});
