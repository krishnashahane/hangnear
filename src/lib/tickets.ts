import "server-only";
import { and, eq, gt, inArray, lt, ne, notExists, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, going, orders, payees, user } from "@/db/schema";
import { SITE } from "./env";
import { tell } from "./notices";
import { feeOf, giveBack, makeLink, readLink, ticketsOn } from "./pay";
import { newCode } from "./rsvp";

const HOLD = 25 * 60_000, PAY = 20 * 60_000, DAY = 86_400_000;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function canSell(me: string) {
  return ticketsOn && (await db.select({ a: payees.accountId }).from(payees).where(eq(payees.userId, me))).length > 0;
}
/** Tickets sold, and spots held for people who are paying right now. */
export const soldAny = async (eventId: string) => (await db.select({ id: orders.id }).from(orders).where(and(eq(orders.eventId, eventId), inArray(orders.state, ["open", "paid"]))).limit(1)).length > 0;
const taken = async (tx: Tx, eventId: string, me: string) => {
  const [a] = await tx.select({ n: sql<number>`count(*)::int` }).from(going).where(and(eq(going.eventId, eventId), eq(going.state, "going"), ne(going.userId, me)));
  const [b] = await tx.select({ n: sql<number>`count(*)::int` }).from(orders).where(and(eq(orders.eventId, eventId), eq(orders.state, "open"), gt(orders.holdUntil, new Date()), ne(orders.userId, me)));
  return a!.n + b!.n;
};

/** Holds a spot and answers with the page to pay on. */
export async function startOrder(eventId: string, me: string, again = true): Promise<{ url: string } | "gone" | "full" | "have" | "busy"> {
  const got = await db.transaction(async (tx) => {
    const [e] = await tx.select().from(events).where(eq(events.id, eventId)).for("update"); // so two people can't hold the last spot
    if (!e || !e.ticketed || e.status !== "approved" || e.endsAt.getTime() < Date.now() + PAY || e.currency !== "INR" || e.price < 1 || e.ownerId === me) return "gone";
    const [to] = await tx.select({ account: payees.accountId }).from(payees).where(eq(payees.userId, e.ownerId));
    if (!to) return "gone";
    if ((await tx.select({ s: going.state }).from(going).where(and(eq(going.eventId, eventId), eq(going.userId, me), eq(going.state, "going")))).length) return "have";
    const [mine] = await tx.select().from(orders).where(and(eq(orders.eventId, eventId), eq(orders.userId, me), inArray(orders.state, ["open", "paid"])));
    if (mine?.state === "paid") return "have";
    if (mine && mine.holdUntil < new Date()) return { again: mine.id };
    if (mine) return mine.url && mine.amount === e.price * 100 && mine.holdUntil.getTime() > Date.now() + 8 * 60_000 ? { url: mine.url } : "busy"; // the old page has to close first, or they could pay twice
    if (e.spots !== null && await taken(tx, eventId, me) >= e.spots) return "full";
    const amount = e.price * 100, [o] = await tx.insert(orders).values({ eventId, userId: me, hostId: e.ownerId, amount, fee: feeOf(amount), holdUntil: new Date(Date.now() + HOLD), endsAt: e.endsAt }).returning();
    return { order: o!, event: e, account: to.account };
  });
  if (typeof got === "string") return got;
  if ("again" in got) { // they walked away from an earlier try, so see how that ended first
    if (!again) return "busy";
    await settle(got.again!).catch((x) => { console.error("payment not checked", x instanceof Error ? x.message : "unknown"); });
    return startOrder(eventId, me, false);
  }
  if (!got.order) return { url: got.url };
  const { order: o, event: e, account } = got;
  try {
    const l = await makeLink({ id: o.id, amount: o.amount, fee: o.fee, account, title: e.title, back: `${SITE}/api/pay/back?order=${o.id}`, expires: new Date(Date.now() + PAY), release: new Date(e.endsAt.getTime() + DAY) });
    await db.update(orders).set({ linkId: l.id, url: l.url }).where(eq(orders.id, o.id));
    return { url: l.url };
  } catch (x) {
    console.error("ticket not started", x instanceof Error ? x.message : "unknown");
    await db.update(orders).set({ state: "expired" }).where(and(eq(orders.id, o.id), eq(orders.state, "open"))); // nobody was given this link, so nobody can pay it
    return "busy";
  }
}

/** Asks Razorpay what happened to a payment. Browsers and messages only say when to look, never what to believe. */
export async function settle(orderId: string): Promise<string | null> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!o?.linkId || (o.state !== "open" && o.state !== "expired")) return o?.eventId ?? null;
  const l = await readLink(o.linkId);
  if (l.id !== o.linkId || l.reference_id !== o.id) throw new Error("payment belongs to another order");
  if (l.status !== "paid") {
    if (l.status === "expired" || l.status === "cancelled") await db.update(orders).set({ state: "expired" }).where(and(eq(orders.id, o.id), eq(orders.state, "open")));
    return o.eventId;
  }
  const pay = l.payments?.find((p) => p.status === "captured")?.payment_id;
  if (!pay || l.amount_paid !== o.amount || l.currency !== "INR") throw new Error("payment doesn't match the order");
  const won = await db.transaction(async (tx) => {
    const [e] = o.eventId ? await tx.select().from(events).where(eq(events.id, o.eventId)).for("update") : [];
    const [now] = await tx.select().from(orders).where(eq(orders.id, o.id)).for("update");
    if (!now || (now.state !== "open" && now.state !== "expired")) return null; // already dealt with
    const [other] = o.eventId && o.userId ? await tx.select({ id: orders.id }).from(orders).where(and(eq(orders.eventId, o.eventId), eq(orders.userId, o.userId), ne(orders.id, o.id), inArray(orders.state, ["open", "paid"]))) : [];
    const ok = !!e && !!now.userId && !other && e.status === "approved" && e.endsAt > new Date() && (e.spots === null || await taken(tx, e.id, now.userId) < e.spots);
    await tx.update(orders).set({ state: ok ? "paid" : "refund", paymentId: pay, paidAt: new Date() }).where(eq(orders.id, o.id));
    if (!ok) return null;
    await tx.insert(going).values({ eventId: e.id, userId: now.userId!, state: "going", code: newCode() }).onConflictDoUpdate({ target: [going.eventId, going.userId], set: { state: "going" } });
    return { e, userId: now.userId! };
  });
  if (won) await tell([{ userId: won.userId, key: `ticket:${o.id}`, title: `Your ticket for ${won.e.title}`, body: "It's paid. Show it at the door.", href: `/e/${won.e.id}` }]);
  return o.eventId;
}

/** People can change their mind until a day before, or until the start if the event was changed after they paid. */
export const refundable = (e: { startsAt: Date; updatedAt: Date }, paidAt: Date, now = Date.now()) => now < e.startsAt.getTime() - DAY || (e.updatedAt > paidAt && now < e.startsAt.getTime());
/** Called before someone leaves. Says whether they'll get their money back. */
export async function leaving(eventId: string, me: string): Promise<"free" | "back" | "kept"> {
  const [r] = await db.select({ o: orders, startsAt: events.startsAt, updatedAt: events.updatedAt }).from(orders).innerJoin(events, eq(events.id, orders.eventId)).where(and(eq(orders.eventId, eventId), eq(orders.userId, me), eq(orders.state, "paid")));
  if (!r) return "free";
  const back = refundable(r, r.o.paidAt!);
  await db.update(orders).set({ state: back ? "refund" : "kept" }).where(and(eq(orders.id, r.o.id), eq(orders.state, "paid")));
  return back ? "back" : "kept";
}

/**
 * Finds payments nobody told us about, and money that is owed back: whenever someone paid for an event that hasn't
 * finished and isn't on its list any more, for whatever reason, they are refunded.
 */
export async function tidyOrders() {
  if (!ticketsOn) return 0;
  const odd = (what: string) => (x: unknown) => { console.error(what, x instanceof Error ? x.message : "unknown"); };
  const waiting = await db.select({ id: orders.id, linkId: orders.linkId }).from(orders).where(and(eq(orders.state, "open"), lt(orders.createdAt, new Date(Date.now() - 2 * 60_000)))).orderBy(orders.createdAt).limit(30);
  for (const o of waiting) if (o.linkId) await settle(o.id).catch(odd("payment not checked"));
  await db.update(orders).set({ state: "expired" }).where(and(eq(orders.state, "open"), sql`${orders.linkId} is null`, lt(orders.holdUntil, new Date())));
  await db.update(orders).set({ state: "refund" }).where(and(eq(orders.state, "paid"), gt(orders.endsAt, new Date()), or(sql`${orders.eventId} is null`, sql`${orders.userId} is null`,
    sql`exists (select 1 from ${events} where ${events.id} = ${orders.eventId} and ${events.status} = 'rejected')`,
    notExists(db.select({ x: going.userId }).from(going).where(and(eq(going.eventId, orders.eventId), eq(going.userId, orders.userId)))))));
  const owed = await db.select().from(orders).where(eq(orders.state, "refund")).orderBy(orders.createdAt).limit(30);
  let done = 0;
  for (const o of owed) try {
    await giveBack(o.paymentId!, o.amount);
    const [r] = await db.update(orders).set({ state: "refunded" }).where(and(eq(orders.id, o.id), eq(orders.state, "refund"))).returning({ userId: orders.userId });
    if (r?.userId) await tell([{ userId: r.userId, key: `refund:${o.id}`, title: "Your ticket was refunded", body: "Banks usually take a few days to show it.", href: o.eventId ? `/e/${o.eventId}` : "/notices" }]);
    done++;
  } catch (x) { odd("refund not made yet")(x); }
  // Money that couldn't be given back for a day needs a person: usually the balance at Razorpay is too low.
  const stuck = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.state, "refund"), lt(orders.paidAt, new Date(Date.now() - DAY)))).limit(20);
  if (stuck.length) { const owners = await db.select({ id: user.id }).from(user).where(eq(user.role, "owner")); await tell(owners.flatMap((u) => stuck.map((o) => ({ userId: u.id, key: `stuck:${o.id}`, title: "A refund needs your help", body: `Razorpay hasn't accepted the refund for order ${o.id.slice(0, 8)}. Check your balance there.`, href: "/your-events" })))); }
  return done;
}
