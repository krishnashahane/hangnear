"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { splitPeople, splits } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { friendIds } from "./people";
import { pushUnsent } from "./push";
import { CONFIRM, isId, no, NOT_FRIENDS, SIGN_IN, SLOW } from "./replies";
import { rupees, shareOut } from "./share-out";
import type { Result } from "./types";
import { firstIssue, id as idSchema, splitInput } from "./validate";

const GONE = no("This bill isn't available any more.");
const done = (id?: string): Result => { revalidatePath("/split", "layout"); return { ok: true, id }; };

/** Works out equal shares and asks each friend for theirs. The money goes straight between them, never through hangnear. */
export async function startSplit(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { what?: unknown } | null)?.what);
  const v = splitInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("split", me.id, 20, 86_400))) return SLOW;
  const { what, total, upi, withMe } = v.data, people = [...new Set(v.data.friends)], close = new Set(await friendIds(me.id)); // a block ends a friendship, so this covers both
  if (people.some((x) => !close.has(x))) return NOT_FRIENDS;
  const shares = shareOut(total, people.length, withMe);
  if (shares.some((s) => s < 100)) return no("Each share has to be at least ₹1.", "total");
  const id = await db.transaction(async (tx) => {
    const [s] = await tx.insert(splits).values({ ownerId: me.id, what, total, upi }).returning({ id: splits.id });
    await tx.insert(splitPeople).values(people.map((userId, i) => ({ splitId: s!.id, userId, amount: shares[i]! })));
    return s!.id;
  });
  await tell(people.map((userId, i) => ({ userId, key: `split:${id}`, title: `${me.name} asked you for ${rupees(shares[i]!)}`, body: `Your share of ${what}.`, href: `/split/${id}` })));
  after(pushUnsent);
  return done(id);
}

/** "I've paid", from whoever owes it. Whoever is owed can correct it for anyone. */
export async function setPaid(splitId: string, userId: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(splitId).success || !isId(userId) || typeof on !== "boolean") return GONE;
  if (!(await allow("split-paid", me.id, 60, 3600))) return SLOW;
  const [s] = await db.select().from(splits).where(eq(splits.id, splitId));
  if (!s || (userId !== me.id && s.ownerId !== me.id)) return GONE;
  const [p] = await db.update(splitPeople).set({ paidAt: on ? new Date() : null }).where(and(eq(splitPeople.splitId, splitId), eq(splitPeople.userId, userId), on ? isNull(splitPeople.paidAt) : undefined)).returning();
  if (!p) return on ? done() : GONE;
  if (on && userId === me.id) { await tell([{ userId: s.ownerId, key: `split-paid:${splitId}:${me.id}`, title: `${me.name} says they paid ${rupees(p.amount)}`, body: `For ${s.what}. Check your UPI app to be sure.`, href: `/split/${splitId}` }]); after(pushUnsent); }
  return done();
}
export async function dropSplit(splitId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(splitId).success) return GONE;
  const r = await db.delete(splits).where(and(eq(splits.id, splitId), eq(splits.ownerId, me.id))).returning({ id: splits.id });
  return r.length ? done() : GONE;
}
