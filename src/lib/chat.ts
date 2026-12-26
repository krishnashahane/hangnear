import "server-only";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { events, going, messages, user } from "@/db/schema";
import { notBlocked, person } from "./people";
import type { ChatLine } from "./types";
import { id as idSchema } from "./validate";

/** The chat stays open for a day after the event, then it is closed to everyone. */
export const CHAT_AFTER_MS = 86_400_000;

/** Only the host and people who are coming may read or write. */
export async function chatAccess(eventId: unknown, me: string): Promise<{ id: string; title: string; host: boolean; closesAt: string } | null> {
  if (!idSchema.safeParse(eventId).success) return null;
  const [e] = await db.select({ id: events.id, title: events.title, ownerId: events.ownerId, status: events.status, endsAt: events.endsAt, state: going.state }).from(events)
    .leftJoin(going, and(eq(going.eventId, events.id), eq(going.userId, me))).where(and(eq(events.id, eventId as string), notBlocked(me, events.ownerId)));
  const host = e?.ownerId === me;
  if (!e || e.status !== "approved" || (!host && e.state !== "going")) return null;
  const closes = e.endsAt.getTime() + CHAT_AFTER_MS;
  return closes > Date.now() ? { id: e.id, title: e.title, host, closesAt: new Date(closes).toISOString() } : null;
}

/** The latest 100 lines, oldest first, leaving out anyone blocked either way. */
export async function lines(eventId: string, me: string): Promise<ChatLine[]> {
  const rows = await db.select({ id: messages.id, body: messages.body, at: messages.createdAt, who: person }).from(messages).innerJoin(user, eq(user.id, messages.userId))
    .where(and(eq(messages.eventId, eventId), notBlocked(me, user.id))).orderBy(desc(messages.createdAt), desc(messages.id)).limit(100);
  return rows.reverse().map((r) => ({ id: r.id, body: r.body, at: r.at.toISOString(), person: r.who, mine: r.who.id === me }));
}

/** Clears the chats of events that ended over a month ago. */
export const clearOldChats = () => db.delete(messages).where(inArray(messages.eventId, db.select({ id: events.id }).from(events).where(lt(events.endsAt, new Date(Date.now() - 31 * 86_400_000)))));
