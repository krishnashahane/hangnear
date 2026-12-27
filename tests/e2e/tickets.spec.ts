import { createHmac, randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { join, post, sql, test, visitor } from "./help";

const HOME = "http://localhost:3000", BANK = "http://127.0.0.1:55433/pretend";
type Order = { id: string; state: string; link_id: string; amount: number; fee: number };
const order = async (user: string) => (await sql<Order>("select * from orders where user_id = $1 order by created_at desc limit 1", [user]))[0]!;
const seen = async (o: Order) => await (await fetch(`${BANK}/seen?ref=${o.id}`)).json() as { sent: { amount: number; options: { order: { transfers: object[] } } }; refunds: object[] };
const state = (o: Order) => async () => (await sql<Order>("select * from orders where id = $1", [o.id]))[0]!.state;
const tick = (v: Awaited<ReturnType<typeof visitor>>) => v.context.request.get(`${HOME}/api/tick`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
const hook = (v: Awaited<ReturnType<typeof visitor>>, link: string, secret = process.env.RAZORPAY_WEBHOOK_SECRET!) => {
  const data = JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: link } } } });
  return v.context.request.post(`${HOME}/api/pay/hook`, { data: Buffer.from(data), headers: { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", secret).update(data).digest("hex") } });
};
/** Presses Buy without leaving for Razorpay's real site. */
async function buy(v: Awaited<ReturnType<typeof visitor>>, event: string) {
  await v.context.route("https://rzp.io/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>pay here</title>" }));
  await v.page.goto(`/e/${event}`);
  await v.page.getByRole("button", { name: /Buy ticket · ₹200/ }).click();
  await v.page.waitForURL(/rzp\.io/);
}
async function selling(v: Awaited<ReturnType<typeof visitor>>, spots: number) {
  const host = await join(v.page, "Host Sells"), e = await post(v.page, `Paid gig ${randomUUID().slice(0, 8)}`);
  await sql("insert into payees(user_id, account_id) values ($1, 'acc_madeUp12345')", [host.id]);
  await sql("update events set price = 200, spots = $2, ticketed = true, starts_at = now() + interval '3 days', ends_at = now() + interval '3 days 2 hours' where id = $1", [e.id, spots]);
  return { ...e, host: host.id };
}

test("a ticket counts only once it's paid, the last one goes to one person, and leaving pays it back", async ({ browser }) => {
  const h = await visitor(browser), a = await visitor(browser), b = await visitor(browser);
  const e = await selling(h, 1), ann = await join(a.page, "Ann Buys"), ben = await join(b.page, "Ben Late");
  await buy(a, e.id);
  const o = await order(ann.id), sent = await seen(o);
  expect(o).toMatchObject({ state: "open", amount: 20000, fee: 1000 });
  expect(sent.sent.amount).toBe(20000);
  expect(sent.sent.options.order.transfers).toMatchObject([{ account: "acc_madeUp12345", amount: 19000, currency: "INR", on_hold: true }]);
  // Coming back without paying gives nothing, whatever the address claims.
  await a.page.goto(`/api/pay/back?order=${o.id}&razorpay_payment_link_status=paid`);
  await expect(a.page.getByRole("button", { name: /Buy ticket/ })).toBeVisible();
  // The spot is held, so nobody else can pay for it.
  await b.page.goto(`/e/${e.id}`);
  await b.page.getByRole("button", { name: /Buy ticket/ }).click();
  await expect(b.page.getByText(/The last tickets are taken right now/)).toBeVisible();
  expect(await sql("select 1 from orders where user_id = $1", [ben.id])).toHaveLength(0);

  expect((await hook(a, o.link_id, "someone-elses-secret")).status()).toBe(404);
  expect((await hook(a, o.link_id)).status()).toBe(200); // really from Razorpay, but the link isn't paid
  expect(await state(o)()).toBe("open");
  await fetch(`${BANK}/pay?link=${o.link_id}`);
  await Promise.all([hook(a, o.link_id), hook(a, o.link_id), hook(b, o.link_id)]);
  expect(await state(o)()).toBe("paid");
  expect(await sql("select user_id from going where event_id = $1", [e.id])).toEqual([{ user_id: ann.id }]);
  await a.page.goto(`/e/${e.id}`);
  await expect(a.page.getByRole("button", { name: "Ticket", exact: true })).toBeVisible();
  await b.page.reload();
  await expect(b.page.getByRole("button", { name: "Sold out" })).toBeDisabled();
  await h.page.goto("/your-events");
  await expect(h.page.getByText(/Tickets sold: 1. Your part so far: ₹190/)).toBeVisible();

  await a.page.getByRole("button", { name: "Leave" }).click();
  await expect(a.page.getByText("You get all your money back.")).toBeVisible();
  await a.page.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
  await expect(a.page.getByText(/your money is on its way back/)).toBeVisible();
  await expect.poll(state(o)).toBe("refunded");
  await tick(a); await tick(a);
  expect((await seen(o)).refunds).toEqual([{ amount: 20000, reverse_all: true }]); // once, however often we look
});

test("a cancelled event pays everyone back, and a wrong amount never gets a ticket", async ({ browser }) => {
  const h = await visitor(browser), a = await visitor(browser), b = await visitor(browser);
  const e = await selling(h, 5), ann = await join(a.page, "Ann Paid"), ben = await join(b.page, "Ben Short");
  await buy(a, e.id); await buy(b, e.id);
  const paid = await order(ann.id), short = await order(ben.id);
  await fetch(`${BANK}/pay?link=${paid.link_id}`); await hook(a, paid.link_id);
  await fetch(`${BANK}/pay?link=${short.link_id}&amount=100`); await b.page.goto(`/api/pay/back?order=${short.id}`);
  expect(await state(paid)()).toBe("paid"); expect(await state(short)()).toBe("open");
  expect(await sql("select user_id from going where event_id = $1", [e.id])).toEqual([{ user_id: ann.id }]);
  await sql("delete from orders where id = $1", [short.id]);
  await h.page.goto(`/e/${e.id}`);
  await h.page.getByRole("button", { name: "More options" }).click();
  await h.page.getByRole("button", { name: "Delete event" }).click();
  await h.page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await h.page.waitForURL("**/account");
  await tick(a);
  await expect.poll(state(paid)).toBe("refunded");
  expect((await seen(paid)).refunds).toHaveLength(1);
});

test("only hosts who are set up can sell, and a late leaver isn't paid back", async ({ browser }) => {
  const h = await visitor(browser), a = await visitor(browser), other = await visitor(browser);
  await join(other.page, "Not Set Up"); await other.page.goto("/post");
  const e = await selling(h, 5), ann = await join(a.page, "Ann Leaves");
  await h.page.goto(`/post/${e.id}`); await h.page.getByRole("button", { name: "Next" }).click();
  await expect(h.page.getByRole("checkbox", { name: /Sell tickets on hangnear/ })).toBeChecked();
  await buy(a, e.id);
  const o = await order(ann.id);
  await fetch(`${BANK}/pay?link=${o.link_id}`); await a.page.goto(`/api/pay/back?order=${o.id}`);
  await expect(a.page).toHaveURL(new RegExp(`/e/${e.id}`));
  // The host is paid a day after the end, so a sold event can't be pushed past that.
  await h.page.goto(`/post/${e.id}`);
  const ends = h.page.getByLabel("Ends"), before = await ends.inputValue();
  await ends.fill(`${new Date(Date.parse(`${before}Z`) + 86_400_000).toISOString().slice(0, 16)}`);
  await h.page.getByRole("button", { name: "Next" }).click();
  await h.page.getByRole("button", { name: "Save changes" }).click();
  await expect(h.page.getByText(/it can't end later than it does now/)).toBeVisible();
  await sql("update events set starts_at = now() + interval '5 hours', updated_at = now() - interval '1 day' where id = $1", [e.id]);
  await a.page.reload();
  await a.page.getByRole("button", { name: "Leave" }).click();
  await expect(a.page.getByText(/The event starts in less than a day/)).toBeVisible();
  await a.page.getByRole("dialog").getByRole("button", { name: "Leave" }).click();
  await expect.poll(state(o)).toBe("kept");
  await tick(a);
  expect(await state(o)()).toBe("kept"); expect((await seen(o)).refunds).toHaveLength(0);
});
