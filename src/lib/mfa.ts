import "server-only";
import { randomInt } from "node:crypto";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { mfa } from "@/db/schema";
import { matchStep, newSecret } from "./totp";
import { code, protect, reveal } from "./vault";

const ABC = "23456789abcdefghjkmnpqrstuvwxyz"; // no look-alikes
const tidy = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const kept = (userId: string, c: string) => code("recovery", `${userId}|${tidy(c)}`);

export async function hasMfa(userId: string) { const [r] = await db.select({ id: mfa.userId }).from(mfa).where(and(eq(mfa.userId, userId), isNotNull(mfa.confirmedAt))); return !!r; }

/** A new secret, not in force until `confirm`. Never replaces one that is. */
export async function begin(userId: string) {
  const secret = newSecret(), row = { secret: await protect(secret, `mfa|${userId}`), lastStep: 0 };
  const [r] = await db.insert(mfa).values({ userId, ...row }).onConflictDoUpdate({ target: mfa.userId, set: row, setWhere: sql`${mfa.confirmedAt} is null` }).returning({ id: mfa.userId });
  return r ? secret : null;
}
/** Uses up a code. The database only accepts a newer step than the last, so two sign-ins can't share one. */
export async function spendAppCode(userId: string, given: string, confirmed = true) {
  const [r] = await db.select().from(mfa).where(eq(mfa.userId, userId));
  if (!r || !!r.confirmedAt !== confirmed) return false;
  // A damaged secret refuses app codes, but recovery codes must still get their owner in.
  const secret = await reveal(r.secret, `mfa|${userId}`).catch(() => null);
  const step = secret && matchStep(secret, given.replace(/\s/g, ""), r.lastStep);
  if (!step) return false;
  return (await db.update(mfa).set({ lastStep: step }).where(and(eq(mfa.userId, userId), lt(mfa.lastStep, step))).returning({ id: mfa.userId })).length === 1;
}
async function spendRecovery(userId: string, given: string) {
  if (tidy(given).length !== 12) return false;
  const h = kept(userId, given);
  return (await db.update(mfa).set({ recovery: sql`${mfa.recovery} - ${h}::text` }).where(and(eq(mfa.userId, userId), isNotNull(mfa.confirmedAt), sql`jsonb_exists(${mfa.recovery}, ${h})`)).returning({ id: mfa.userId })).length === 1;
}
export const spendCode = async (userId: string, given: string) => (await spendAppCode(userId, given)) || spendRecovery(userId, given);

/** Shown once. Only keyed hashes are kept. */
export async function newRecovery(userId: string) {
  const codes = Array.from({ length: 10 }, () => Array.from({ length: 12 }, () => ABC[randomInt(ABC.length)]).join("").replace(/(.{4})(?=.)/g, "$1-"));
  await db.update(mfa).set({ recovery: codes.map((c) => kept(userId, c)), confirmedAt: sql`coalesce(${mfa.confirmedAt}, now())` }).where(eq(mfa.userId, userId));
  return codes;
}
export const remove = (userId: string) => db.delete(mfa).where(eq(mfa.userId, userId));
