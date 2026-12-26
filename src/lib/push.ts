import "server-only";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { sendNotification } from "web-push";
import { db } from "@/db";
import { notices, pushes } from "@/db/schema";
import { SITE } from "./env";

export const PUSH_KEY = process.env.PUSH_PUBLIC_KEY ?? "";
const PRIVATE = process.env.PUSH_PRIVATE_KEY ?? "";
export const pushOn = !!PUSH_KEY && !!PRIVATE;

/** Only the browsers' own push services, so nobody can make our server call an address of their choosing. */
const SERVICES = [/^fcm\.googleapis\.com$/, /^([\w-]+\.)?push\.services\.mozilla\.com$/, /^([\w-]+\.)?push\.apple\.com$/, /^[\w-]+\.notify\.windows\.com$/];
export function goodEndpoint(s: unknown): s is string {
  if (typeof s !== "string" || s.length > 800) return false;
  try { const u = new URL(s); return u.protocol === "https:" && !u.port && !u.username && !u.password && SERVICES.some((r) => r.test(u.hostname)); } catch { return false; }
}

/** Sends notices that haven't gone out yet. Each is claimed first, and checked again while claiming, so two runs never send it twice. */
export async function pushUnsent(): Promise<number> {
  const fresh = and(isNull(notices.pushedAt), gt(notices.createdAt, new Date(Date.now() - 3 * 3_600_000)));
  const list = await db.update(notices).set({ pushedAt: new Date() }).where(and(isNull(notices.pushedAt), inArray(notices.id, db.select({ id: notices.id }).from(notices).where(fresh).limit(300)))).returning();
  if (!pushOn || !list.length) return 0;
  const to = await db.select().from(pushes).where(inArray(pushes.userId, [...new Set(list.map((n) => n.userId))]));
  const jobs = list.flatMap((n) => to.filter((p) => p.userId === n.userId && goodEndpoint(p.endpoint)).map((p) => ({ n, p })));
  let sent = 0;
  for (let i = 0; i < jobs.length; i += 25) await Promise.all(jobs.slice(i, i + 25).map(async ({ n, p }) => {
    try {
      await sendNotification({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, JSON.stringify({ title: n.title, body: n.body, href: n.href, tag: n.key }), { vapidDetails: { subject: SITE, publicKey: PUSH_KEY, privateKey: PRIVATE }, TTL: 3600, timeout: 6000 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.delete(pushes).where(eq(pushes.endpoint, p.endpoint)); // the browser unsubscribed
    }
  }));
  return sent;
}
