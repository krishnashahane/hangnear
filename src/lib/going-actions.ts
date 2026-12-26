"use server";

import { and, eq, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { events, going, messages, user } from "@/db/schema";
import { allowed } from "./access";
import { record } from "./audit";
import { getViewer, mustConfirm } from "./auth";
import { chatAccess } from "./chat";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tellSpot } from "./notices";
import { blockedEither } from "./people";
import { pushUnsent } from "./push";
import { join, moveUp } from "./rsvp";
import type { Result } from "./types";
import { chatInput, firstIssue, id as idSchema } from "./validate";

const fail = (error: string): Result => ({ ok: false, error });
const SIGN_IN = fail("Please sign in first.");
const SLOW = fail("That's a lot at once. Please wait a little.");
const CONFIRM = fail("Confirm your email first. You can get a new link in your account.");
const GONE = fail("That event isn't available any more.");

export async function setGoing(eventId: string, on: boolean): Promise<Result & { state?: "going" | "waiting" }> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success || typeof on !== "boolean") return GONE;
  if (!(await allow("going", me.id, 40, 3600))) return SLOW;
  if (!on) {
    const [left] = await db.delete(going).where(and(eq(going.eventId, eventId), eq(going.userId, me.id))).returning({ state: going.state });
    if (left?.state === "going") { await tellSpot(eventId, await moveUp(eventId)); after(pushUnsent); }
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const [e] = await db.select({ ownerId: events.ownerId }).from(events).where(eq(events.id, eventId));
  if (!e || await blockedEither(me.id, e.ownerId)) return GONE;
  if (e.ownerId === me.id) return fail("It's your event, so you're already on the list.");
  const state = await join(eventId, me.id);
  if (!state) return GONE;
  revalidatePath("/", "layout");
  return { ok: true, state };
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

export async function sendMessage(eventId: string, body: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, body);
  const v = chatInput.safeParse({ eventId, body });
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("chat", me.id, 20, 60)) || !(await allow("chat-day", me.id, 500, 86_400))) return SLOW;
  if (!(await chatAccess(v.data.eventId, me.id))) return fail("This chat is closed.");
  await db.insert(messages).values({ ...v.data, userId: me.id });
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
