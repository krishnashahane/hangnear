import { eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { badges, checks, crewPeople, crews, digests, events, freeTonight, going, homeSafe, invites, linkAnswers, linkAsks, memories, messages, mutes, orders, photos, planPeople, plans, planVotes, polls, pollVotes, ratings, reactions, reports, solos, splitPeople, splits } from "@/db/schema";
import { getViewer } from "@/lib/auth";
import { myEvents, savedEvents } from "@/lib/data";
import { myNotices } from "@/lib/notices";
import { blockedBy, circle, following, privacyOf } from "@/lib/people";

export async function GET() {
  const me = await getViewer();
  if (!me) return Response.json({ error: "Please sign in first." }, { status: 401 });
  const [posted, saved, sent, joined, written, reacted, people, follows, blocked, privacy, notices, rated, memoryPhotos, asked, voted, free, weekly, tickets, invited, muted, links, linkReplies, crewList, planList, planPicks, safe, soloIn, bills, shares, checked, given] = await Promise.all([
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
    db.select({ eventId: linkAsks.eventId, code: linkAsks.code, createdAt: linkAsks.createdAt }).from(linkAsks).where(eq(linkAsks.fromId, me.id)),
    db.select({ eventId: linkAsks.eventId, name: linkAnswers.name, answer: linkAnswers.answer, createdAt: linkAnswers.createdAt }).from(linkAnswers).innerJoin(linkAsks, eq(linkAsks.id, linkAnswers.askId)).where(eq(linkAsks.fromId, me.id)),
    db.select({ id: crews.id, name: crews.name, joinedAt: crewPeople.joinedAt }).from(crewPeople).innerJoin(crews, eq(crews.id, crewPeople.crewId)).where(eq(crewPeople.userId, me.id)),
    db.select({ id: plans.id, title: plans.title, startsAt: plans.startsAt, startedByMe: sql<boolean>`${plans.ownerId} = ${me.id}`, cannotCome: planPeople.out }).from(planPeople).innerJoin(plans, eq(plans.id, planPeople.planId)).where(eq(planPeople.userId, me.id)),
    db.select({ planId: planVotes.planId, optionId: planVotes.optionId, createdAt: planVotes.createdAt }).from(planVotes).where(eq(planVotes.userId, me.id)),
    db.select({ what: homeSafe.what, dueAt: homeSafe.dueAt, doneAt: homeSafe.doneAt, friendId: homeSafe.friendId, createdAt: homeSafe.createdAt }).from(homeSafe).where(eq(homeSafe.userId, me.id)),
    db.select({ eventId: solos.eventId, createdAt: solos.createdAt }).from(solos).where(eq(solos.userId, me.id)),
    db.select({ id: splits.id, what: splits.what, totalPaise: splits.total, upi: splits.upi, createdAt: splits.createdAt }).from(splits).where(eq(splits.ownerId, me.id)),
    db.select({ what: splits.what, paise: splitPeople.amount, paidAt: splitPeople.paidAt }).from(splitPeople).innerJoin(splits, eq(splits.id, splitPeople.splitId)).where(eq(splitPeople.userId, me.id)),
    db.select({ kind: checks.kind, place: checks.placeName, note: checks.note, state: checks.state, createdAt: checks.createdAt }).from(checks).where(eq(checks.userId, me.id)),
    db.select({ kind: badges.kind, until: badges.until }).from(badges).where(eq(badges.userId, me.id)),
  ]);
  return new Response(JSON.stringify({ name: me.name, email: me.email, posted, interested: saved.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt })), going: joined, messages: written, reactions: reacted, twoStepSignIn: me.mfa, ...people, follows, blocked, privacy, notifications: notices, ratings: rated, memories: memoryPhotos, votesStarted: asked, votesCast: voted, tickets, invites: invited, muted: muted.map((x) => x.id), inviteLinks: links, inviteLinkAnswers: linkReplies, crews: crewList, plans: planList, planVotes: planPicks, homeSafe: safe, goingAlone: soloIn, billsStarted: bills, billShares: shares, checksAsked: checked, checkedFor: given, weekendEmail: weekly[0] ?? null, freeUntil: free[0]?.until ?? null, reports: sent }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="hangnear-my-data.json"', "Cache-Control": "no-store" },
  });
}
