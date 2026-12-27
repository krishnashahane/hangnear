"use server";

import { and, count, eq, gt, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { events, freeTonight, pollEvents, polls, pollVotes } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { eventsByIds } from "./data";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { blockedEither, friendIds } from "./people";
import { pushUnsent } from "./push";
import { addDays, dayOf, fromLocal } from "./time";
import type { Result } from "./types";
import { firstIssue, id as idSchema, pollInput } from "./validate";
import { currentArea } from "./world";

const fail = (error: string): Result => ({ ok: false, error });
const SIGN_IN = fail("Please sign in first.");
const SLOW = fail("That's a lot at once. Please wait a little.");
const CONFIRM = fail("Confirm your email first. You can get a new link in your account.");
const GONE = fail("This vote isn't available any more.");
const done = (id?: string): Result => { revalidatePath("/", "layout"); return { ok: true, id }; };

/** Tells friends "I'm free tonight". It ends by itself at 3 in the morning, local time. */
export async function setFreeTonight(on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (typeof on !== "boolean") return fail("Try that again.");
  if (!(await allow("free", me.id, 20, 3600))) return SLOW;
  if (!on) { await db.delete(freeTonight).where(eq(freeTonight.userId, me.id)); return done(); }
  if (mustConfirm(me)) return CONFIRM;
  const { tz } = await currentArea(), day = dayOf(Date.now() - 3 * 3_600_000, tz), until = fromLocal(`${addDays(day, 1)}T03:00`, tz);
  await db.insert(freeTonight).values({ userId: me.id, until }).onConflictDoUpdate({ target: freeTonight.userId, set: { until } });
  // The key holds the day, so switching it off and on again doesn't tell anyone twice.
  await tell((await friendIds(me.id)).map((userId) => ({ userId, key: `free:${me.id}:${day}`, title: `${me.name} is free tonight`, body: "Are you? See what's on and pick something together.", href: "/friends" })));
  after(pushUnsent);
  return done();
}

export async function startPoll(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { title?: unknown } | null)?.title);
  const parsed = pollInput.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("poll", me.id, 20, 86_400))) return SLOW;
  const ids = [...new Set(parsed.data.events)], found = (await eventsByIds(ids, me.id)).filter((e) => Date.parse(e.endsAt) > Date.now());
  if (found.length !== ids.length || found.length < 2) return fail("One of those events isn't available any more.");
  const id = await db.transaction(async (tx) => {
    const [p] = await tx.insert(polls).values({ ownerId: me.id, title: parsed.data.title }).returning({ id: polls.id });
    await tx.insert(pollEvents).values(found.map((e) => ({ pollId: p!.id, eventId: e.id })));
    return p!.id;
  });
  return done(id);
}

export async function vote(pollId: string, eventId: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(pollId).success || !idSchema.safeParse(eventId).success || typeof on !== "boolean") return GONE;
  if (!(await allow("vote", me.id, 200, 3600))) return SLOW;
  const [p] = await db.select({ ownerId: polls.ownerId }).from(polls).innerJoin(pollEvents, and(eq(pollEvents.pollId, polls.id), eq(pollEvents.eventId, eventId))).innerJoin(events, and(eq(events.id, pollEvents.eventId), eq(events.status, "approved"), gt(events.endsAt, new Date())))
    .where(and(eq(polls.id, pollId), isNull(polls.closedAt)));
  if (!p || (p.ownerId !== me.id && await blockedEither(me.id, p.ownerId))) return GONE;
  if (!on) await db.delete(pollVotes).where(and(eq(pollVotes.pollId, pollId), eq(pollVotes.eventId, eventId), eq(pollVotes.userId, me.id)));
  else {
    const [n] = await db.select({ n: count() }).from(pollVotes).where(and(eq(pollVotes.pollId, pollId), eq(pollVotes.eventId, eventId)));
    if (n!.n >= 100) return fail("This vote is full.");
    await db.insert(pollVotes).values({ pollId, eventId, userId: me.id }).onConflictDoNothing();
  }
  return done();
}

/** Only the person who started it. */
export async function closePoll(pollId: string, how: "close" | "delete"): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(pollId).success || (how !== "close" && how !== "delete")) return GONE;
  const own = and(eq(polls.id, pollId), eq(polls.ownerId, me.id));
  const rows = how === "delete" ? await db.delete(polls).where(own).returning({ id: polls.id }) : await db.update(polls).set({ closedAt: new Date() }).where(own).returning({ id: polls.id });
  return rows.length ? done() : GONE;
}
