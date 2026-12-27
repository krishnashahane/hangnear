"use server";

import { and, eq, gt, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { events, invites, mutes, user } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { hasMuted } from "./down";
import { allow } from "./limit";
import { tell } from "./notices";
import { blockedEither, tie } from "./people";
import { pushUnsent } from "./push";
import { dayOf, when } from "./time";
import type { Result } from "./types";
import { id as idSchema } from "./validate";

const fail = (error: string): Result => ({ ok: false, error });
const SIGN_IN = fail("Please sign in first.");
const SLOW = fail("That's a lot at once. Please wait a little.");
const CONFIRM = fail("Confirm your email first. You can get a new link in your account.");
const GONE = fail("This event isn't available any more.");
const NOT_FRIENDS = fail("You can only ask friends.");
const isId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
const done = (): Result => { revalidatePath("/", "layout"); return { ok: true }; };
/** Still on, public, and not from someone either of the two has blocked. */
async function openTo(eventId: string, ...people: string[]) {
  const [e] = await db.select().from(events).where(and(eq(events.id, eventId), eq(events.status, "approved"), gt(events.endsAt, new Date())));
  if (!e) return null;
  for (const p of people) if (p !== e.ownerId && await blockedEither(p, e.ownerId)) return null;
  return e;
}

/** "Down?": asks one friend to come along. */
export async function askDown(eventId: string, friendId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success) return GONE;
  if (!isId(friendId) || friendId === me.id || await tie(me.id, friendId) !== "friends" || await blockedEither(me.id, friendId)) return NOT_FRIENDS;
  if (mustConfirm(me)) return CONFIRM;
  const e = await openTo(eventId, me.id);
  if (!e || e.ownerId === friendId) return GONE;
  if (!(await allow("down", me.id, 60, 86_400))) return SLOW;
  const [made] = await db.insert(invites).values({ eventId, fromId: me.id, toId: friendId }).onConflictDoNothing().returning({ id: invites.id });
  if (!made) return fail("You already asked them about this one.");
  // Someone who muted you, or who and the host have blocked each other, is left in peace. You aren't told, because that would tell on them.
  if (!(await hasMuted(friendId, me.id)) && !(await blockedEither(friendId, e.ownerId))) {
    const at = { startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString(), tz: e.tz };
    await tell([{ userId: friendId, key: `down:${e.id}:${me.id}`, title: `${me.name} wants to go to ${e.title}. You in?`, body: `${when(at, dayOf(new Date(), e.tz))} at ${e.venue}.`, href: `/e/${e.id}` }]);
    after(pushUnsent);
  }
  return done();
}

/** Yes or no, once. The friend who asked is told. */
export async function answerDown(inviteId: string, yes: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(inviteId).success || typeof yes !== "boolean") return GONE;
  const [i] = await db.select().from(invites).where(and(eq(invites.id, inviteId), eq(invites.toId, me.id)));
  if (!i) return GONE;
  if (await tie(me.id, i.fromId) !== "friends" || await blockedEither(me.id, i.fromId)) return NOT_FRIENDS;
  const e = await openTo(i.eventId, me.id, i.fromId);
  if (!e) return GONE;
  if (!(await allow("down-reply", me.id, 200, 86_400))) return SLOW;
  const [first] = await db.update(invites).set({ answer: yes ? "yes" : "no", answeredAt: new Date() }).where(and(eq(invites.id, i.id), isNull(invites.answer))).returning({ id: invites.id });
  if (!first) return fail("You already answered that.");
  await tell([{ userId: i.fromId, key: `down-reply:${i.id}`, title: yes ? `${me.name} is in for ${e.title}!` : `${me.name} can't make it to ${e.title}`, body: yes ? "Make a plan together." : "Maybe next time.", href: `/e/${e.id}` }]);
  after(pushUnsent);
  return done();
}

/** Stops one friend's invites from reaching you. You stay friends, and they aren't told. */
export async function setMute(id: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!isId(id) || id === me.id || typeof on !== "boolean") return NOT_FRIENDS;
  if (!(await allow("mute", me.id, 60, 3600))) return SLOW;
  if (!on) await db.delete(mutes).where(and(eq(mutes.userId, me.id), eq(mutes.mutedId, id)));
  else {
    if (!(await db.select({ id: user.id }).from(user).where(eq(user.id, id))).length || await tie(me.id, id) !== "friends") return NOT_FRIENDS;
    await db.insert(mutes).values({ userId: me.id, mutedId: id }).onConflictDoNothing();
  }
  return done();
}
