"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { badges, checks, user } from "@/db/schema";
import { allowed } from "./access";
import { record } from "./audit";
import { getViewer, mustConfirm } from "./auth";
import { isCampus } from "./checks";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { findPlace } from "./outside";
import { pushUnsent } from "./push";
import { CONFIRM, no, SIGN_IN, SLOW } from "./replies";
import type { Result } from "./types";
import { checkInput, firstIssue, id as idSchema } from "./validate";

const done = (id?: string): Result => { revalidatePath("/", "layout"); return { ok: true, id }; };
const inAYear = () => new Date(Date.now() + 365 * 86_400_000);
const GONE = no("That isn't waiting any more.");

/** Asks the site owner to check something. A confirmed college address is enough by itself for students. */
export async function askCheck(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { note?: unknown } | null)?.note);
  const v = checkInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("check", me.id, 10, 86_400))) return SLOW;
  const { kind, note } = v.data, campus = kind === "students" && me.confirmed && isCampus(me.email);
  const place = kind === "place" ? await findPlace(v.data.placeId) : null;
  if (kind === "place" && !place) return no("We couldn't find that.");
  if (!campus && note.length < 10) return no("Tell us how we can check (10 characters or longer).", "note");
  const row = { note: campus ? "" : note, state: campus ? "yes" as const : "open" as const, decidedAt: campus ? new Date() : null, createdAt: new Date() };
  const r = await db.transaction(async (tx) => {
    const same = and(eq(checks.userId, me.id), eq(checks.kind, kind), eq(checks.placeId, place?.id ?? ""));
    const [old] = await tx.select({ state: checks.state }).from(checks).where(same).for("update");
    if (old && old.state !== "no") return old.state;
    if (old) await tx.update(checks).set(row).where(same);
    else await tx.insert(checks).values({ userId: me.id, kind, placeId: place?.id ?? "", placeName: place?.name.slice(0, 200) ?? "", ...row }).onConflictDoNothing();
    if (campus) await tx.insert(badges).values({ userId: me.id, kind: "students", until: inAYear() }).onConflictDoUpdate({ target: [badges.userId, badges.kind], set: { until: inAYear() } });
    return null;
  });
  return r === "open" ? no("We're already looking at that.") : r === "yes" ? no("That's already been checked.") : done(campus ? "yes" : "open");
}

/** Takes back a request, or gives up what it gave. */
export async function dropCheck(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(id).success) return GONE;
  const [c] = await db.delete(checks).where(and(eq(checks.id, id), eq(checks.userId, me.id))).returning();
  if (!c) return GONE;
  if (c.kind === "women" || c.kind === "students") await db.delete(badges).where(and(eq(badges.userId, me.id), eq(badges.kind, c.kind)));
  if (c.kind === "host" && c.state === "yes") await db.update(user).set({ verifiedHost: false }).where(eq(user.id, me.id));
  return done();
}

/** Site owner only. A no after a yes takes it back. What was written to prove it is erased either way. */
export async function decideCheck(id: string, yes: boolean): Promise<Result> {
  const { me, no: refused } = await allowed("host.verify");
  if (refused) return refused;
  if (!idSchema.safeParse(id).success || typeof yes !== "boolean") return GONE;
  const [c] = await db.select().from(checks).where(eq(checks.id, id));
  if (!c || (yes && c.state !== "open")) return GONE;
  // The log lasts for ever, so it says that something was decided, not what someone is.
  await record("host.verify", me.id, { on: yes, about: c.kind === "host" || c.kind === "place" ? c.kind : "badge" });
  try {
    await db.transaction(async (tx) => {
      await tx.update(checks).set({ state: yes ? "yes" : "no", note: "", decidedAt: new Date() }).where(eq(checks.id, id));
      if (c.kind === "host") await tx.update(user).set({ verifiedHost: yes }).where(eq(user.id, c.userId));
      if (c.kind === "women" || c.kind === "students") {
        const until = c.kind === "students" ? inAYear() : null;
        if (yes) await tx.insert(badges).values({ userId: c.userId, kind: c.kind, until }).onConflictDoUpdate({ target: [badges.userId, badges.kind], set: { until } });
        else await tx.delete(badges).where(and(eq(badges.userId, c.userId), eq(badges.kind, c.kind)));
      }
    });
  } catch { return no("Someone else already runs that place. Take it back from them first."); }
  await tell([{ userId: c.userId, key: `check:${c.id}:${yes}:${Date.now()}`, title: yes ? "You've been checked" : "We couldn't check that", body: yes ? "See what you can do now." : "You can try again with something else we can look at.", href: c.kind === "place" && yes ? `/p/${c.placeId}` : "/verify" }]);
  after(pushUnsent);
  return done();
}
