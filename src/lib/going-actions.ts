"use server";

import { and, eq, isNotNull, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { chatReads, events, going, messages, reactions, user } from "@/db/schema";
import { allowed } from "./access";
import { record } from "./audit";
import { getViewer, mustConfirm } from "./auth";
import { chatAccess } from "./chat";
import { fits } from "./checks";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tellChat, tellSpot } from "./notices";
import { blockedEither } from "./people";
import { pushUnsent } from "./push";
import { join, moveUp } from "./rsvp";
import { leaving, startOrder, tidyOrders } from "./tickets";
import type { Result } from "./types";
import { chatInput, firstIssue, id as idSchema, reactInput } from "./validate";

const fail = (error: string): Result => ({ ok: false, error });
const SIGN_IN = fail("Please sign in first.");
const SLOW = fail("That's a lot at once. Please wait a little.");
const CONFIRM = fail("Confirm your email first. You can get a new link in your account.");
const CLOSED = fail("This chat is closed."), GONE_MESSAGE = fail("That message was deleted.");
const NEEDS_BADGE = fail("This one is only for people we have checked. You can ask to be checked in your account.");
const GONE = fail("That event isn't available any more.");

export async function setGoing(eventId: string, on: boolean): Promise<Result & { state?: "going" | "waiting"; money?: "free" | "back" | "kept" }> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success || typeof on !== "boolean") return GONE;
  if (!(await allow("going", me.id, 40, 3600))) return SLOW;
  if (!on) {
    const money = await leaving(eventId, me.id);
    if (money === "back") after(tidyOrders);
    const [left] = await db.delete(going).where(and(eq(going.eventId, eventId), eq(going.userId, me.id))).returning({ state: going.state });
    if (left?.state === "going") { await tellSpot(eventId, await moveUp(eventId)); after(pushUnsent); }
    revalidatePath("/", "layout");
    return { ok: true, money };
  }
  const [e] = await db.select({ ownerId: events.ownerId }).from(events).where(eq(events.id, eventId));
  if (!e || await blockedEither(me.id, e.ownerId)) return GONE;
  if (e.ownerId === me.id) return fail("It's your event, so you're already on the list.");
  const state = await join(eventId, me.id);
  if (!state) return GONE;
  if (state === "badge") return NEEDS_BADGE;
  revalidatePath("/", "layout");
  return { ok: true, state };
}

/** Answers with Razorpay's page to pay on. */
export async function buyTicket(eventId: string): Promise<Result & { url?: string }> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success) return GONE;
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("buy", me.id, 10, 3600))) return SLOW;
  const [e] = await db.select({ ownerId: events.ownerId, audience: events.audience }).from(events).where(eq(events.id, eventId));
  if (!e || await blockedEither(me.id, e.ownerId)) return GONE;
  if (!(await fits(e.audience, me.id))) return NEEDS_BADGE;
  const r = await startOrder(eventId, me.id);
  if (typeof r === "object") return { ok: true, url: r.url };
  revalidatePath("/", "layout");
  return fail(r === "full" ? "The last tickets are taken right now. Try again in half an hour, in case someone doesn't pay." : r === "have" ? "You already have a ticket." : r === "busy" ? "Payments are busy. Try again in half an hour." : "Tickets for this event aren't on sale.");
}

/** Host only. By the code on someone's QR, or by picking them from the guest list. */
export async function checkIn(eventId: string, by: { code: string } | { userId: string }): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  const key = by && "code" in by ? by.code : by?.userId;
  if (!idSchema.safeParse(eventId).success || typeof key !== "string" || key.length > 64) return GONE;
  if (!(await allow("door", me.id, 600, 3600))) return SLOW;
  const [e] = await db.select({ id: events.id }).from(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id), eq(events.status, "approved")));
  if (!e) return GONE;
  const who = and(eq(going.eventId, eventId), "code" in by ? eq(going.code, key) : eq(going.userId, key));
  const [guest] = await db.select({ state: going.state, at: going.checkedInAt }).from(going).where(who);
  if (!guest) return fail("That ticket isn't for this event.");
  if (guest.state !== "going") return fail("They're still on the waitlist.");
  // Asked and changed in one step, so one code can't let two people in.
  const [done] = await db.update(going).set({ checkedInAt: new Date() }).where(and(who, isNull(going.checkedInAt))).returning({ id: going.userId });
  if (!done) return fail("Already checked in.");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function sendMessage(input: { id: string; eventId: string; body: string; replyTo: string | null }): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (typeof input?.body === "string") await lockIfBad(me.id, input.body);
  const v = chatInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("chat", me.id, 20, 60)) || !(await allow("chat-day", me.id, 500, 86_400))) return SLOW;
  const e = await chatAccess(v.data.eventId, me.id);
  if (!e) return CLOSED;
  if (v.data.replyTo && !(await messageFor(v.data.replyTo, me.id, e.id))) return fail("That message was deleted.");
  const [sent] = await db.insert(messages).values({ ...v.data, userId: me.id }).onConflictDoNothing().returning({ id: messages.id });
  if (sent) after(async () => { await tellChat(e, me.id); await pushUnsent(); });
  return { ok: true };
}

/** A message this person may see, in a chat that's open to them. */
async function messageFor(id: string, me: string, eventId?: string) {
  const [m] = await db.select({ eventId: messages.eventId, by: messages.userId }).from(messages).where(eq(messages.id, id));
  if (!m || (eventId && m.eventId !== eventId) || await blockedEither(me, m.by)) return null;
  return eventId ? { host: false, eventId } : await chatAccess(m.eventId, me).then((e) => e && { host: e.host, eventId: e.id });
}

/** Adds, changes or (with null) takes back a reaction. */
export async function react(id: string, emoji: string | null): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  const v = reactInput.safeParse({ id, emoji });
  if (!v.success) return GONE_MESSAGE;
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("react", me.id, 60, 60))) return SLOW;
  if (!(await messageFor(v.data.id, me.id))) return GONE_MESSAGE;
  if (v.data.emoji === null) await db.delete(reactions).where(and(eq(reactions.messageId, v.data.id), eq(reactions.userId, me.id)));
  else await db.insert(reactions).values({ messageId: v.data.id, userId: me.id, emoji: v.data.emoji }).onConflictDoUpdate({ target: [reactions.messageId, reactions.userId], set: { emoji: v.data.emoji } });
  return { ok: true };
}

/** Host only. One message at a time stays at the top. */
export async function pinMessage(id: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(id).success || typeof on !== "boolean") return GONE_MESSAGE;
  if (!(await allow("pin", me.id, 30, 3600))) return SLOW;
  const m = await messageFor(id, me.id);
  if (!m?.host) return GONE_MESSAGE;
  await db.transaction(async (tx) => {
    await tx.update(messages).set({ pinnedAt: null }).where(and(eq(messages.eventId, m.eventId), isNotNull(messages.pinnedAt)));
    if (on) await tx.update(messages).set({ pinnedAt: new Date() }).where(eq(messages.id, id));
  });
  return { ok: true };
}

export async function muteChat(eventId: string, muted: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (typeof muted !== "boolean" || !(await chatAccess(eventId, me.id))) return CLOSED;
  if (!(await allow("mute", me.id, 30, 3600))) return SLOW;
  await db.insert(chatReads).values({ eventId, userId: me.id, muted }).onConflictDoUpdate({ target: [chatReads.eventId, chatReads.userId], set: { muted } });
  return { ok: true };
}

/** Whoever wrote it, the event's host, or the site owner. */
export async function removeMessage(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(id).success) return GONE;
  const hosted = db.select({ id: events.id }).from(events).where(and(eq(events.id, messages.eventId), eq(events.ownerId, me.id)));
  const [m] = await db.select({ by: messages.userId, role: user.role, host: events.ownerId }).from(messages).innerJoin(user, eq(user.id, messages.userId)).innerJoin(events, eq(events.id, messages.eventId)).where(eq(messages.id, id));
  if (!m) return GONE;
  const staff = m.by !== me.id && m.host !== me.id && !!(await allowed("content.remove", { role: m.role })).me;
  if (staff) await record("content.removed", me.id, { kind: "message" });
  await db.delete(messages).where(and(eq(messages.id, id), staff ? undefined : or(eq(messages.userId, me.id), eq(messages.eventId, hosted))));
  return { ok: true };
}
