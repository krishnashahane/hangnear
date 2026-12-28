import "server-only";
import { and, count, desc, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatReads, events, follows, going, interests, notices, user } from "@/db/schema";
import { clearOldChats } from "./chat";
import { clearChecks } from "./checks";
import { nudgeCrews } from "./crews";
import { asksByNotice } from "./down";
import { askAlbums } from "./host";
import { allow } from "./limit";
import { notBlocked } from "./people";
import { clearPlans, plansSoon } from "./plans";
import { pushUnsent } from "./push";
import { chaseSafe, clearSafe } from "./safe";
import { clearSplits } from "./splits";
import { clearOld } from "./together";
import { tidyOrders } from "./tickets";
import { sendWeeklies } from "./weekly";
import { clock, relativeDay, dayOf } from "./time";
import type { Notice } from "./types";

type Note = { userId: string; key: string; title: string; body: string; href: string };
/** Saves notices; anyone already told about the same thing is skipped. */
export async function tell(list: Note[]) {
  for (let i = 0; i < list.length; i += 500) await db.insert(notices).values(list.slice(i, i + 500)).onConflictDoNothing();
}
type Ev = { id: string; title: string; startsAt: Date; tz: string; venue: string };
const at = (e: Ev) => `${relativeDay(dayOf(e.startsAt, e.tz), dayOf(new Date(), e.tz))}, ${clock(e.startsAt, e.tz)}`;

/** Everyone coming to or interested in an event. */
export async function audience(eventId: string) {
  const [a, b] = await Promise.all([db.select({ id: going.userId }).from(going).where(eq(going.eventId, eventId)), db.select({ id: interests.userId }).from(interests).where(eq(interests.eventId, eventId))]);
  return [...new Set([...a, ...b].map((x) => x.id))];
}
export const tellChanged = async (e: Ev, what: string) => tell((await audience(e.id)).map((userId) => ({ userId, key: `changed:${e.id}:${e.startsAt.getTime()}:${e.venue}`, title: `${e.title} has changed`, body: `${what} It's now ${at(e)} at ${e.venue}.`, href: `/e/${e.id}` })));
export const tellCancelled = (e: Ev, people: string[]) => tell(people.map((userId) => ({ userId, key: `cancelled:${e.id}`, title: `${e.title} was cancelled`, body: `It was planned for ${at(e)} at ${e.venue}.`, href: "/calendar" })));
export async function tellSpot(eventId: string, people: string[]) {
  if (!people.length) return;
  const [e] = await db.select().from(events).where(eq(events.id, eventId));
  if (e) await tell(people.map((userId) => ({ userId, key: `spot:${e.id}:${Date.now()}`, title: "You got a spot!", body: `You're off the waitlist for ${e.title}, ${at(e)}.`, href: `/e/${e.id}` })));
}
/** Says a chat has something new: once, until they read it. Skips anyone reading right now, or who muted it. */
export async function tellChat(e: { id: string; title: string; ownerId: string }, from: string) {
  const people = await db.select({ id: user.id, readAt: chatReads.readAt }).from(user)
    .leftJoin(going, and(eq(going.eventId, e.id), eq(going.userId, user.id))).leftJoin(chatReads, and(eq(chatReads.eventId, e.id), eq(chatReads.userId, user.id)))
    .where(and(ne(user.id, from), or(eq(user.id, e.ownerId), eq(going.state, "going")), notBlocked(from, user.id), notBlocked(e.ownerId, user.id),
      or(isNull(chatReads.readAt), and(eq(chatReads.muted, false), lt(chatReads.readAt, sql`now() - interval '20 seconds'`))))).limit(5000);
  await tell(people.map(({ id, readAt }) => ({ userId: id, key: `chat:${e.id}:${readAt?.getTime() ?? 0}`, title: `New messages in ${e.title}`, body: "Open the group chat to read them.", href: `/e/${e.id}/chat` })));
}
/** Tells followers about something new from a host, or at a place they follow. */
export async function tellFollowers(e: Ev & { ownerId: string; placeId: string | null; city: string }, host: string) {
  const people = await db.selectDistinct({ id: follows.userId }).from(follows)
    .where(and(ne(follows.userId, e.ownerId), notBlocked(e.ownerId, sql`${follows.userId}`), or(and(eq(follows.kind, "host"), eq(follows.target, e.ownerId)), e.placeId ? and(eq(follows.kind, "place"), eq(follows.target, e.placeId)) : undefined))).limit(5000);
  await tell(people.map(({ id }) => ({ userId: id, key: `new:${e.id}`, title: `New from ${host}`, body: `${e.title}, ${at(e)} in ${e.city}.`, href: `/e/${e.id}` })));
}

/** Reminders a day and an hour before. Safe to run as often as you like, even twice at once. */
export async function tick() {
  await chaseSafe().catch((e) => console.error("home safe failed", e instanceof Error ? e.name : "unknown")); // first, because someone may be waiting for it
  const now = Date.now();
  const soon = await db.select({ id: events.id, title: events.title, startsAt: events.startsAt, tz: events.tz, venue: events.venue }).from(events)
    .where(and(eq(events.status, "approved"), gt(events.startsAt, new Date(now)), lt(events.startsAt, new Date(now + 86_400_000)))).limit(5000);
  for (const e of soon) {
    const hour = e.startsAt.getTime() - now <= 75 * 60_000, key = `${hour ? "hour" : "day"}:${e.id}:${e.startsAt.getTime()}`;
    const people = await audience(e.id);
    await tell(people.map((userId) => ({ userId, key, title: hour ? `Starting soon: ${e.title}` : `Coming up: ${e.title}`, body: `${at(e)} at ${e.venue}.`, href: `/e/${e.id}` })));
  }
  await db.delete(notices).where(lt(notices.createdAt, new Date(now - 60 * 86_400_000)));
  await clearOldChats();
  await clearOld();
  await plansSoon();
  await nudgeCrews();
  await askAlbums();
  await Promise.all([clearPlans(), clearSafe(), clearSplits(), clearChecks()]);
  const refunded = await tidyOrders();
  const pushed = await pushUnsent();
  return { events: soon.length, pushed, refunded, weekly: await sendWeeklies() };
}

export async function myNotices(me: string): Promise<Notice[]> {
  const rows = await db.select().from(notices).where(eq(notices.userId, me)).orderBy(desc(notices.createdAt)).limit(60);
  const asks = await asksByNotice(me, rows.map((n) => n.key));
  return rows.map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, at: n.createdAt.toISOString(), unread: !n.readAt, ...(asks.has(n.key) && { ask: asks.get(n.key) }) }));
}
export async function unread(me: string) {
  const [r] = await db.select({ n: count() }).from(notices).where(and(eq(notices.userId, me), isNull(notices.readAt)));
  return r?.n ?? 0;
}

let last = 0;
/** At most once every five minutes across all servers, however busy the site is. */
export async function tickSometimes() {
  if (Date.now() - last < 300_000) return;
  last = Date.now();
  if (await allow("tick", "all", 1, 300)) await tick().catch((e) => console.error("reminders failed", e instanceof Error ? e.name : "unknown"));
}
