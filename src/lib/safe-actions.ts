"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { homeSafe } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { blockedEither, tie } from "./people";
import { pushUnsent } from "./push";
import { CONFIRM, no, NOT_FRIENDS, SIGN_IN, SLOW } from "./replies";
import { clock } from "./time";
import type { Result } from "./types";
import { firstIssue, id as idSchema, safeInput } from "./validate";
import { currentArea } from "./world";

const NONE = no("That's already finished.");
const MIN = 60_000;
const done = (): Result => { revalidatePath("/", "layout"); return { ok: true }; };
const mine = (id: string, me: string) => and(eq(homeSafe.id, id), eq(homeSafe.userId, me), isNull(homeSafe.doneAt));

export async function startSafe(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { what?: unknown } | null)?.what);
  const v = safeInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  const { friendId, what } = v.data, dueAt = new Date(v.data.dueAt), left = dueAt.getTime() - Date.now();
  if (!(left >= 10 * MIN && left <= 48 * 60 * MIN)) return no("Choose a time from 10 minutes to 2 days from now.", "dueAt");
  if (friendId === me.id || await tie(me.id, friendId) !== "friends" || await blockedEither(me.id, friendId)) return NOT_FRIENDS;
  if (!(await allow("safe", me.id, 20, 86_400))) return SLOW;
  const { tz } = await currentArea();
  const [t] = await db.insert(homeSafe).values({ userId: me.id, friendId, what, tz, dueAt }).onConflictDoNothing().returning({ id: homeSafe.id });
  if (!t) return no("You already have one running. Finish it first.");
  await tell([{ userId: friendId, key: `safe:${t.id}`, title: `${me.name} asked you to check they get home`, body: `${what}. Home by ${clock(dueAt, tz)}. We'll tell you if they don't say they're back.`, href: "/home-safe" }]);
  after(pushUnsent);
  return done();
}
export async function imHome(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(id).success) return NONE;
  const [t] = await db.update(homeSafe).set({ doneAt: new Date() }).where(mine(id, me.id)).returning();
  if (!t) return NONE;
  await tell([{ userId: t.friendId, key: `safe-home:${t.id}`, title: `${me.name} is home`, body: "They said they're back safe.", href: "/home-safe" }]);
  after(pushUnsent);
  return done();
}
/** Half an hour more, from the time they set or from now if that has passed. */
export async function moreTime(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(id).success) return NONE;
  if (!(await allow("safe-more", me.id, 30, 86_400))) return SLOW;
  const [t] = await db.select().from(homeSafe).where(mine(id, me.id));
  if (!t) return NONE;
  const dueAt = new Date(Math.max(t.dueAt.getTime(), Date.now()) + 30 * MIN);
  const [ok] = await db.update(homeSafe).set({ dueAt, askedAt: null, lateAt: null }).where(and(mine(id, me.id), eq(homeSafe.dueAt, t.dueAt))).returning({ id: homeSafe.id });
  if (!ok) return NONE;
  await tell([{ userId: t.friendId, key: `safe-more:${t.id}:${dueAt.getTime()}`, title: `${me.name} needs a little longer`, body: `They now expect to be home by ${clock(dueAt, t.tz)}.`, href: "/home-safe" }]);
  after(pushUnsent);
  return done();
}
