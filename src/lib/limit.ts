import "server-only";
import { createHmac } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { hits } from "@/db/schema";
import { secret } from "./env";
import { count, lockdown } from "./watch";

/** Loaded when needed, because signing in uses these limits too. */
const getOwner = async () => !!(await (await import("./auth")).getViewer())?.owner;

/** While hangnear is paused, only signing in (for the owner), looking around and our own timers go on. */
const ALWAYS = /^(signin-|mfa$|password$|tick$|browse$)/;

/** Counts one attempt and says whether it is still within the limit. Atomic, so parallel requests cannot slip past. */
export async function allow(name: string, who: string, max: number, seconds: number) {
  if (!ALWAYS.test(name) && await lockdown() && !(await getOwner())) return false;
  const key = `${name}:${createHmac("sha256", secret()).update(who).digest("base64url")}`;
  const reset = sql`now() + make_interval(secs => ${seconds})`;
  const [row] = await db.insert(hits).values({ key, count: 1, resetAt: reset })
    .onConflictDoUpdate({
      target: hits.key,
      set: {
        count: sql`case when ${hits.resetAt} < now() then 1 else ${hits.count} + 1 end`,
        resetAt: sql`case when ${hits.resetAt} < now() then ${reset} else ${hits.resetAt} end`,
      },
    }).returning({ count: hits.count });
  if (Math.random() < 0.01) await db.delete(hits).where(lt(hits.resetAt, sql`now()`));
  const n = row?.count ?? Infinity;
  if (n === max + 1 && name !== "tick") await count("limit.hit"); // once for each time someone runs into a limit
  return n <= max;
}

/** True the first time in this period, for counting. The key is a keyed hash that is thrown away afterwards. */
export async function firstTime(name: string, who: string, seconds: number) {
  const key = `${name}:${createHmac("sha256", secret()).update(who).digest("base64url")}`, resetAt = sql`now() + make_interval(secs => ${seconds})`;
  const rows = await db.insert(hits).values({ key, count: 1, resetAt }).onConflictDoUpdate({ target: hits.key, set: { resetAt }, setWhere: lt(hits.resetAt, sql`now()`) }).returning({ key: hits.key });
  return rows.length > 0;
}

/** Vercel sets these headers itself and discards any a visitor sends. */
export async function address() {
  const h = await headers();
  return h.get("x-vercel-forwarded-for") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
