import { eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { digests, events, freeTonight, going, invites, memories, messages, mutes, orders, photos, polls, pollVotes, ratings, reactions, reports } from "@/db/schema";
import { getViewer } from "@/lib/auth";
import { myEvents, savedEvents } from "@/lib/data";
import { myNotices } from "@/lib/notices";
import { blockedBy, circle, following, privacyOf } from "@/lib/people";

export async function GET() {
  const me = await getViewer();
  if (!me) return Response.json({ error: "Please sign in first." }, { status: 401 });
  const [posted, saved, sent, joined, written, reacted, people, follows, blocked, privacy, notices, rated, memoryPhotos, asked, voted, free, weekly, tickets, invited, muted] = await Promise.all([
    myEvents(me.id), savedEvents(me.id),
    db.select({ eventId: reports.eventId, reason: reports.reason, details: reports.details, createdAt: reports.createdAt }).from(reports).where(eq(reports.reporterId, me.id)),
    db.select({ id: events.id, title: events.title, startsAt: events.startsAt, state: going.state, checkedInAt: going.checkedInAt }).from(going).innerJoin(events, eq(events.id, going.eventId)).where(eq(going.userId, me.id)),
    db.select({ eventId: messages.eventId, body: messages.body, createdAt: messages.createdAt }).from(messages).where(eq(messages.userId, me.id)),
    db.select({ messageId: reactions.messageId, emoji: reactions.emoji }).from(reactions).where(eq(reactions.userId, me.id)),
    circle(me.id), following(me.id), blockedBy(me.id), privacyOf(me.id), myNotices(me.id),
    db.select({ eventId: ratings.eventId, stars: ratings.stars, body: ratings.body, createdAt: ratings.createdAt }).from(ratings).where(eq(ratings.userId, me.id)),
    db.select({ eventId: memories.eventId, url: photos.url, createdAt: memories.createdAt }).from(memories).innerJoin(photos, eq(photos.id, memories.photoId)).where(eq(memories.userId, me.id)),
    db.select({ id: polls.id, title: polls.title, createdAt: polls.createdAt }).from(polls).where(eq(polls.ownerId, me.id)),
    db.select({ voteId: pollVotes.pollId, eventId: pollVotes.eventId, createdAt: pollVotes.createdAt }).from(pollVotes).where(eq(pollVotes.userId, me.id)),
    db.select({ until: freeTonight.until }).from(freeTonight).where(eq(freeTonight.userId, me.id)),
    db.select({ areaId: digests.areaId, language: digests.lang, lastSentFor: digests.sentFor }).from(digests).where(eq(digests.userId, me.id)),
    db.select({ id: orders.id, eventId: orders.eventId, paise: orders.amount, state: orders.state, paidAt: orders.paidAt }).from(orders).where(eq(orders.userId, me.id)),
    db.select({ eventId: invites.eventId, sentByMe: sql<boolean>`${invites.fromId} = ${me.id}`, answer: invites.answer, createdAt: invites.createdAt }).from(invites).where(or(eq(invites.fromId, me.id), eq(invites.toId, me.id))),
    db.select({ id: mutes.mutedId }).from(mutes).where(eq(mutes.userId, me.id)),
  ]);
  return new Response(JSON.stringify({ name: me.name, email: me.email, posted, interested: saved.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt })), going: joined, messages: written, reactions: reacted, twoStepSignIn: me.mfa, ...people, follows, blocked, privacy, notifications: notices, ratings: rated, memories: memoryPhotos, votesStarted: asked, votesCast: voted, tickets, invites: invited, muted: muted.map((x) => x.id), weekendEmail: weekly[0] ?? null, freeUntil: free[0]?.until ?? null, reports: sent }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="hangnear-my-data.json"', "Cache-Control": "no-store" },
  });
}
