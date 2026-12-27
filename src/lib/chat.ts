import "server-only";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { chatReads, events, going, messages, notices, reactions, user } from "@/db/schema";
import { notBlocked, person } from "./people";
import type { ChatPage } from "./types";
import { id as idSchema } from "./validate";

/** The chat stays open for a day after the event, then it is closed to everyone. */
export const CHAT_AFTER_MS = 86_400_000;

/** Only the host and people who are coming may read or write. */
export async function chatAccess(eventId: unknown, me: string): Promise<{ id: string; title: string; ownerId: string; tz: string; host: boolean; closesAt: string } | null> {
  if (!idSchema.safeParse(eventId).success) return null;
  const [e] = await db.select({ id: events.id, title: events.title, ownerId: events.ownerId, tz: events.tz, status: events.status, endsAt: events.endsAt, state: going.state }).from(events)
    .leftJoin(going, and(eq(going.eventId, events.id), eq(going.userId, me))).where(and(eq(events.id, eventId as string), notBlocked(me, events.ownerId)));
  const host = e?.ownerId === me;
  if (!e || e.status !== "approved" || (!host && e.state !== "going")) return null;
  const closes = e.endsAt.getTime() + CHAT_AFTER_MS;
  return closes > Date.now() ? { id: e.id, title: e.title, ownerId: e.ownerId, tz: e.tz, host, closesAt: new Date(closes).toISOString() } : null;
}

const PAGE = 50;
/** Up to 50 messages, oldest first: the latest, or those before the one given. Leaves out anyone blocked either way. */
export async function page(eventId: string, me: string, before?: string): Promise<ChatPage> {
  const seen = and(eq(messages.eventId, eventId), notBlocked(me, user.id));
  const answered = alias(messages, "answered"), author = alias(user, "author");
  const [rows, [pin], [n]] = await Promise.all([
    db.select({ id: messages.id, body: messages.body, at: messages.createdAt, who: person, replyId: answered.id, replyBody: sql<string>`left(${answered.body}, 140)`, replyName: author.name }).from(messages).innerJoin(user, eq(user.id, messages.userId))
      .leftJoin(answered, eq(answered.id, messages.replyTo)).leftJoin(author, and(eq(author.id, answered.userId), notBlocked(me, sql`${author.id}`)))
      .where(and(seen, before ? sql`(${messages.createdAt}, ${messages.id}) < (select b.created_at, b.id from messages b where b.id = ${before} and b.event_id = ${eventId})` : undefined))
      .orderBy(desc(messages.createdAt), desc(messages.id)).limit(PAGE + 1),
    db.select({ id: messages.id, name: user.name, body: messages.body }).from(messages).innerJoin(user, eq(user.id, messages.userId)).where(and(seen, isNotNull(messages.pinnedAt))).limit(1),
    db.select({ n: count() }).from(going).where(and(eq(going.eventId, eventId), eq(going.state, "going"))),
  ]);
  const shown = rows.slice(0, PAGE).reverse();
  const marks = shown.length ? await db.select({ id: reactions.messageId, emoji: reactions.emoji, n: sql<number>`count(*)::int`, mine: sql<boolean>`bool_or(${reactions.userId} = ${me})` }).from(reactions)
    .where(and(inArray(reactions.messageId, shown.map((r) => r.id)), notBlocked(me, sql`${reactions.userId}`))).groupBy(reactions.messageId, reactions.emoji).orderBy(desc(sql`count(*)`), reactions.emoji) : [];
  return {
    more: rows.length > PAGE, pinned: pin ?? null, people: n!.n + 1,
    lines: shown.map((r) => ({ id: r.id, body: r.body, at: r.at.toISOString(), person: r.who, mine: r.who.id === me, reply: r.replyId && r.replyName !== null ? { id: r.replyId, name: r.replyName, body: r.replyBody } : null, reactions: marks.filter((m) => m.id === r.id).map(({ emoji, n, mine }) => ({ emoji, n, mine })) })),
  };
}

export async function myReading(eventId: string, me: string) {
  const [r] = await db.select({ readAt: chatReads.readAt, muted: chatReads.muted }).from(chatReads).where(and(eq(chatReads.eventId, eventId), eq(chatReads.userId, me)));
  return { readAt: r?.readAt.toISOString() ?? null, muted: r?.muted ?? false };
}
/** How many messages from others are waiting, up to 100. */
export async function unreadIn(eventId: string, me: string) {
  const some = db.select({ id: messages.id }).from(messages).leftJoin(chatReads, and(eq(chatReads.eventId, messages.eventId), eq(chatReads.userId, me)))
    .where(and(eq(messages.eventId, eventId), ne(messages.userId, me), notBlocked(me, sql`${messages.userId}`), or(isNull(chatReads.readAt), gt(messages.createdAt, chatReads.readAt)))).limit(100).as("some");
  const [r] = await db.select({ n: count() }).from(some);
  return r!.n;
}
/** Remembers that everything so far has been read. Writes only when something changed or every ten seconds. */
export async function markRead(eventId: string, me: string) {
  const [moved] = await db.insert(chatReads).values({ eventId, userId: me }).onConflictDoUpdate({
    target: [chatReads.eventId, chatReads.userId], set: { readAt: sql`now()` },
    setWhere: sql`${chatReads.readAt} < now() - interval '10 seconds' or exists (select 1 from messages m where m.event_id = ${eventId} and m.created_at > ${chatReads.readAt})`,
  }).returning({ at: chatReads.readAt });
  if (moved) await db.update(notices).set({ readAt: new Date() }).where(and(eq(notices.userId, me), eq(notices.href, `/e/${eventId}/chat`), isNull(notices.readAt)));
}

/** Clears the chats of events that ended over a month ago. */
export const clearOldChats = () => db.delete(messages).where(inArray(messages.eventId, db.select({ id: events.id }).from(events).where(lt(events.endsAt, new Date(Date.now() - 31 * 86_400_000)))));
