import "server-only";
import { asc, desc, gt, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, auditSeals } from "@/db/schema";
import { type Line, lineHash, problem, type Seal, sealText, START } from "./audit-chain";
import { publicOf, signText } from "./crypto";
import { code } from "./vault";

const SECRET = process.env.AUDIT_SIGNING_KEY ?? "";
export const auditKey = () => (SECRET ? publicOf("ed25519", SECRET) : "");
/** Retired public keys, so seals made before a key change can still be checked. */
const trusted = () => [auditKey(), ...(process.env.AUDIT_OLD_PUBLIC_KEYS ?? "").split(",")].filter(Boolean);
export const actorCode = (userId: string) => code("audit actor", userId).slice(0, 22);

/** Adds a line. Never put names, emails, message text or internet addresses in `detail`. */
export async function record(action: string, userId: string | null, detail: Line["detail"] = {}) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(731904)`); // one writer at a time, or two lines could follow the same one
    const [last] = await tx.select({ seq: auditLog.seq, hash: auditLog.hash }).from(auditLog).orderBy(desc(auditLog.seq)).limit(1);
    const at = new Date(), l = { seq: (last?.seq ?? 0) + 1, at: at.toISOString(), action, actor: userId && actorCode(userId), detail, prev: last?.hash ?? START };
    await tx.insert(auditLog).values({ ...l, at, hash: lineHash(l) });
  });
}
/** For ordinary events, where a full disk shouldn't stop someone signing in. Privileged actions use `record` and stop if it fails. */
export const note = (...a: Parameters<typeof record>) => record(...a).catch((e) => console.error("audit failed", a[0], e instanceof Error ? e.name : "unknown"));

const line = (r: typeof auditLog.$inferSelect): Line => ({ ...r, at: r.at.toISOString() });
const asSeal = (r: typeof auditSeals.$inferSelect): Seal => ({ ...r, at: r.at.toISOString() });

/** Signs the current end of the log. Copies of these leave our servers, so a rewritten log can't match them. */
export async function sealLog(): Promise<Seal | null> {
  if (!SECRET) return null;
  const [last] = await db.select({ seq: auditLog.seq, hash: auditLog.hash }).from(auditLog).orderBy(desc(auditLog.seq)).limit(1);
  const [old] = await db.select().from(auditSeals).orderBy(desc(auditSeals.seq)).limit(1);
  if (!last || old?.seq === last.seq) return old ? asSeal(old) : null;
  const at = new Date(), s = { ...last, at: at.toISOString(), key: auditKey() }, signature = signText(SECRET, sealText(s));
  await db.insert(auditSeals).values({ ...s, at, signature }).onConflictDoNothing();
  return { ...s, signature };
}
export async function checkLog(): Promise<{ lines: number; problem: string | null }> {
  let from = { seq: 0, hash: START }, count = 0;
  const seals = (await db.select().from(auditSeals).orderBy(asc(auditSeals.seq))).map(asSeal);
  for (;;) {
    const page = (await db.select().from(auditLog).where(gt(auditLog.seq, from.seq)).orderBy(asc(auditLog.seq)).limit(2000)).map(line);
    const end = page.at(-1)?.seq ?? from.seq, done = page.length < 2000;
    const p = problem(page, seals.filter((s) => s.seq >= from.seq && (done || s.seq <= end)), trusted(), from);
    if (p) return { lines: count, problem: p };
    count += page.length;
    if (done) return { lines: count, problem: null };
    from = { seq: end, hash: page.at(-1)!.hash };
  }
}
export const recentLines = (since: Date) => db.select().from(auditLog).where(gte(auditLog.at, since)).orderBy(desc(auditLog.seq)).limit(100);
