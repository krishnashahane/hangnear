import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNotNull, isNull, like, not } from "drizzle-orm";
import { db } from "@/db";
import { mfa, vaultKeys } from "@/db/schema";
import { hkdf, type Key, keyIdOf, lockValue, openValue, relock, un64 } from "./crypto";

/** The root key lives only in the host's secret store. Every other key is derived from it or locked by it. */
function root() {
  const b = un64(process.env.VAULT_ROOT ?? "");
  if (b.length !== 32) throw new Error("VAULT_ROOT must be 32 random bytes in base64url");
  return b;
}
const rootKey = (): Key => ({ id: "root", key: hkdf(root(), "hangnear vault keys v1") });
/** A keyed code for something we need to recognise but not store. Each use has its own key. */
export const code = (use: string, value: string) => createHmac("sha256", hkdf(root(), `hangnear code v1|${use}`)).update(value).digest("base64url");

const NINETY_DAYS = 90 * 86_400_000;
const add = async (on: Pick<typeof db, "insert">) => { const id = `k${Date.now().toString(36)}${randomBytes(3).toString("hex")}`; await on.insert(vaultKeys).values({ id, locked: lockValue(rootKey(), randomBytes(32).toString("base64url"), `vault|${id}`) }).onConflictDoNothing(); };
const unlock = (r: { id: string; locked: string }): Key => ({ id: r.id, key: un64(openValue(rootKey(), r.locked, `vault|${r.id}`)) });

async function active(): Promise<Key> {
  for (let i = 0; i < 2; i++) {
    const [r] = await db.select().from(vaultKeys).where(isNull(vaultKeys.retiredAt));
    if (r) return unlock(r);
    await add(db);
  }
  throw new Error("no active key");
}
async function byId(id: string | null) {
  const [r] = id ? await db.select().from(vaultKeys).where(eq(vaultKeys.id, id)) : [];
  if (!r) throw new Error("can't open");
  return unlock(r);
}
export const protect = async (plain: string, where: string) => lockValue(await active(), plain, where);
export const reveal = async (saved: string, where: string) => openValue(await byId(keyIdOf(saved)), saved, where);

/** A fresh key every 90 days, or at once after a breach. Old values are re-locked, then the old key is erased. */
export async function rotate(force = false): Promise<{ made: boolean; moved: number; erased: number; stuck: number }> {
  const made = await db.transaction(async (tx) => {
    const [now] = await tx.select().from(vaultKeys).where(isNull(vaultKeys.retiredAt)).for("update");
    if (now && !force && Date.now() - now.createdAt.getTime() < NINETY_DAYS) return false;
    if (now) await tx.update(vaultKeys).set({ retiredAt: new Date() }).where(eq(vaultKeys.id, now.id));
    await add(tx);
    return true;
  });
  const to = await active();
  let moved = 0, stuck = 0;
  for (let after = ""; ;) {
    const rows = await db.select({ id: mfa.userId, secret: mfa.secret }).from(mfa).where(and(gt(mfa.userId, after), not(like(mfa.secret, `v1.${to.id}.%`)))).orderBy(asc(mfa.userId)).limit(200);
    if (!rows.length) break;
    // "and still the same", so a secret changed meanwhile isn't overwritten.
    after = rows.at(-1)!.id;
    for (const r of rows) try { await db.update(mfa).set({ secret: relock(await byId(keyIdOf(r.secret)), to, r.secret, `mfa|${r.id}`) }).where(and(eq(mfa.userId, r.id), eq(mfa.secret, r.secret))); moved++; } catch { stuck++; } // damaged: its old key is kept
  }
  const retired = await db.select({ id: vaultKeys.id }).from(vaultKeys).where(isNotNull(vaultKeys.retiredAt));
  let erased = 0;
  for (const k of retired) {
    const [used] = await db.select({ id: mfa.userId }).from(mfa).where(like(mfa.secret, `v1.${k.id}.%`)).limit(1);
    if (!used) { await db.delete(vaultKeys).where(eq(vaultKeys.id, k.id)); erased++; }
  }
  return { made, moved, erased, stuck };
}
