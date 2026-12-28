"use server";

import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";
import { db } from "@/db";
import { events, linkAnswers, linkAsks } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { address, allow } from "./limit";
import { answersTo, askByCode } from "./link-ask";
import { tell } from "./notices";
import { blockedEither } from "./people";
import { pushUnsent } from "./push";
import { CONFIRM, EVENT_GONE, no, SIGN_IN, SLOW } from "./replies";
import type { Result } from "./types";
import { firstIssue, id as idSchema, nameField } from "./validate";
import { code as keyed } from "./vault";

const FULL = 50;
/** Makes the one link this person has for this event, or finds the one they made before. */
export async function makeAskLink(eventId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success) return EVENT_GONE;
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("ask-link", me.id, 40, 86_400))) return SLOW;
  const [e] = await db.select({ ownerId: events.ownerId }).from(events).where(and(eq(events.id, eventId), eq(events.status, "approved"), gt(events.endsAt, new Date())));
  if (!e || await blockedEither(me.id, e.ownerId)) return EVENT_GONE;
  await db.insert(linkAsks).values({ eventId, fromId: me.id, code: randomBytes(18).toString("base64url") }).onConflictDoNothing();
  revalidatePath(`/e/${eventId}`);
  return { ok: true };
}
/** The link stops working and its answers are erased. */
export async function dropAskLink(eventId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success) return EVENT_GONE;
  await db.delete(linkAsks).where(and(eq(linkAsks.eventId, eventId), eq(linkAsks.fromId, me.id)));
  revalidatePath(`/e/${eventId}`);
  return { ok: true };
}

/** Yes or no from anyone with the link, without an account. The same browser can change its mind. */
export async function answerLink(_: Result | null, form: FormData): Promise<Result> {
  const ask = await askByCode(form.get("code"));
  if (!ask) return no("This invite isn't open any more.");
  const answer = form.get("answer");
  if (answer !== "yes" && answer !== "no") return no("Say yes or no.");
  const name = nameField.safeParse(form.get("name"));
  if (!name.success) return { ...firstIssue(name.error), field: "name" };
  if (!(await allow("ask-answer", await address(), 30, 3600)) || !(await allow("ask-link-day", ask.id, 200, 86_400))) return SLOW;
  const jar = await cookies(), had = jar.get("guest")?.value, key = had && /^[\w-]{24}$/.test(had) ? had : randomBytes(18).toString("base64url");
  if (key !== had) jar.set("guest", key, { path: "/down", maxAge: 60 * 86_400, httpOnly: true, sameSite: "lax", secure: process.env.VERCEL === "1" });
  const guest = keyed("guest", `${ask.id}:${key}`), row = { name: name.data, answer: answer as "yes" | "no" };
  const changed = await db.update(linkAnswers).set(row).where(and(eq(linkAnswers.askId, ask.id), eq(linkAnswers.guest, guest))).returning({ id: linkAnswers.id });
  if (!changed.length) {
    if (await answersTo(ask.id) >= FULL) return no("This invite already has as many answers as it can take.");
    await db.insert(linkAnswers).values({ askId: ask.id, guest, ...row }).onConflictDoUpdate({ target: [linkAnswers.askId, linkAnswers.guest], set: row });
  }
  // The name was typed by whoever has the link, so the notice says it came from there.
  await tell([{ userId: ask.fromId, key: `link:${ask.id}:${guest}:${answer}`, title: answer === "yes" ? `${name.data} is in for ${ask.title}!` : `${name.data} can't make it to ${ask.title}`, body: "Answered from the link you shared.", href: `/e/${ask.eventId}` }]);
  after(pushUnsent);
  revalidatePath(`/down/${String(form.get("code"))}`);
  return { ok: true, id: answer };
}
