import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { digests, user } from "@/db/schema";
import { tFor } from "@/i18n/server";
import { eventsNear } from "./data";
import { SITE, secret } from "./env";
import { mailOn, sendWeekly } from "./mail";
import { price } from "./money";
import { addDays, dayOf, fromLocal, startClock, startDay, longDay, weekday } from "./time";
import { areaById } from "./world";

const sign = (id: string) => createHmac("sha256", secret()).update(`weekly:${id}`).digest("base64url");
export const stopToken = (id: string) => `${id}.${sign(id)}`;
/** Whose email this link stops, or null if we didn't make it. */
export function whose(token: unknown): string | null {
  const m = typeof token === "string" && /^([\w-]{1,64})\.([\w-]{43})$/.exec(token);
  return m && timingSafeEqual(Buffer.from(m[2]!), Buffer.from(sign(m[1]!))) ? m[1]! : null;
}
export const stopWeekly = (id: string) => db.delete(digests).where(eq(digests.userId, id));
export async function weeklyOf(me: string) {
  const [r] = await db.select({ areaId: digests.areaId }).from(digests).where(eq(digests.userId, me));
  return r ? (await areaById(Number(r.areaId.slice(1))))?.name ?? null : null;
}

/** Thursday morning to Friday night, where they are. The Thursday it belongs to, or null on other days. */
export function thursday(now: number, tz: string): string | null {
  const day = dayOf(now, tz), n = weekday(day), hour = new Date(now).toLocaleString("en-GB", { timeZone: tz, hour: "2-digit", hour12: false });
  return n === 4 ? (Number(hour) >= 8 ? day : null) : n === 5 ? addDays(day, -1) : null;
}

/** Sends a few at a time; the reminder timer comes back for the rest. Weeks with nothing on send nothing. */
export async function sendWeeklies(now = Date.now()) {
  if (!mailOn || !(thursday(now, "Pacific/Kiritimati") || thursday(now, "Etc/GMT+12") || thursday(now, "UTC"))) return 0;
  const oldest = new Date(now - 4 * 86_400_000).toISOString().slice(0, 10);
  const due = await db.select({ id: digests.userId, areaId: digests.areaId, lang: digests.lang, email: user.email }).from(digests).innerJoin(user, eq(user.id, digests.userId))
    .where(and(eq(user.emailVerified, true), or(isNull(digests.sentFor), sql`${digests.sentFor} < ${oldest}`))).limit(60);
  let sent = 0;
  for (const p of due) {
    const area = await areaById(Number(p.areaId.slice(1))), week = area && thursday(now, area.tz);
    if (!area || !week) continue;
    // Taken before sending, so two timers at once can't both write to the same person.
    const [mine] = await db.update(digests).set({ sentFor: week }).where(and(eq(digests.userId, p.id), or(isNull(digests.sentFor), ne(digests.sentFor, week)))).returning({ id: digests.userId });
    if (!mine) continue;
    const end = fromLocal(`${addDays(week, 4)}T00:00`, area.tz).toISOString(), from = new Date(now).toISOString();
    const best = (await eventsNear(area, p.id)).filter((e) => e.endsAt > from && e.startsAt < end).sort((a, b) => b.interested + 2 * b.going - a.interested - 2 * a.going || a.startsAt.localeCompare(b.startsAt)).slice(0, 6).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    if (!best.length) continue;
    const t = await tFor(p.lang), stop = `${SITE}/weekly?token=${stopToken(p.id)}`;
    const list = best.map((e) => `${e.title}\n${longDay(startDay(e), t)}, ${startClock(e)} · ${e.venue} · ${price(e.price, e.currency, t)}\n${SITE}/e/${e.id}`).join("\n\n");
    if (await sendWeekly(p.email, t("This weekend in {0}", area.name), `${t("Here's what's on around {0} this weekend.", area.name)}\n\n${list}\n\n${t("You asked for this email. Stop it any time: {0}", stop)}`, `${SITE}/api/weekly?token=${stopToken(p.id)}`)) sent++;
  }
  return sent;
}
