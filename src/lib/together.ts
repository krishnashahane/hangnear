import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, freeTonight, pollEvents, polls, pollVotes, user } from "@/db/schema";
import { eventsByIds } from "./data";
import { blockedEither, friendIds, notBlocked, person } from "./people";
import type { EventItem, Person } from "./types";
import { id as idSchema } from "./validate";

/** Friends who said they're free, and whether this person did. */
export async function freeNow(me: string): Promise<{ on: boolean; friends: Person[] }> {
  const close = await friendIds(me), now = new Date();
  const [mine, friends] = await Promise.all([
    db.select({ id: freeTonight.userId }).from(freeTonight).where(and(eq(freeTonight.userId, me), gt(freeTonight.until, now))),
    close.length ? db.select(person).from(freeTonight).innerJoin(user, eq(user.id, freeTonight.userId)).where(and(inArray(freeTonight.userId, close), gt(freeTonight.until, now), notBlocked(me, user.id))).orderBy(asc(user.name)).limit(100) : [],
  ]);
  return { on: mine.length > 0, friends };
}

export type PollChoice = { event: EventItem; voters: Person[]; mine: boolean };
export type PollPage = { id: string; title: string; by: Person; mine: boolean; closed: boolean; choices: PollChoice[] };

/** For anyone signed in who was given the link, unless the two have blocked each other. */
export async function findPoll(id: string, me: string): Promise<PollPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [p] = await db.select({ id: polls.id, title: polls.title, closedAt: polls.closedAt, by: person }).from(polls).innerJoin(user, eq(user.id, polls.ownerId)).where(eq(polls.id, id));
  if (!p || (p.by.id !== me && await blockedEither(me, p.by.id))) return null;
  const [ids, votes] = await Promise.all([
    db.select({ id: pollEvents.eventId }).from(pollEvents).where(eq(pollEvents.pollId, id)),
    db.select({ eventId: pollVotes.eventId, person }).from(pollVotes).innerJoin(user, eq(user.id, pollVotes.userId)).where(and(eq(pollVotes.pollId, id), notBlocked(me, user.id))).orderBy(asc(pollVotes.createdAt)).limit(1000),
  ]);
  const list = await eventsByIds(ids.map((x) => x.id), me);
  const choices = list.map((event) => { const voters = votes.filter((v) => v.eventId === event.id).map((v) => v.person); return { event, voters, mine: voters.some((v) => v.id === me) }; });
  return { id: p.id, title: p.title, by: p.by, mine: p.by.id === me, closed: !!p.closedAt, choices };
}

/** Votes this person started or took part in, newest first. */
export async function myPolls(me: string) {
  return db.select({ id: polls.id, title: polls.title, closed: isNotNull(polls.closedAt).mapWith(Boolean), people: sql<number>`(select count(distinct ${pollVotes.userId})::int from ${pollVotes} where ${pollVotes.pollId} = ${polls.id})` })
    .from(polls).where(and(sql`(${polls.ownerId} = ${me} or exists (select 1 from ${pollVotes} where ${pollVotes.pollId} = ${polls.id} and ${pollVotes.userId} = ${me}))`, notBlocked(me, sql`${polls.ownerId}`)))
    .orderBy(desc(polls.createdAt)).limit(20);
}

/** Old votes and last night's plans are thrown away. */
export async function clearOld() {
  await db.delete(freeTonight).where(lt(freeTonight.until, new Date()));
  await db.delete(polls).where(and(lt(polls.createdAt, sql`now() - interval '30 days'`), sql`not exists (select 1 from ${pollEvents} join ${events} on ${events.id} = ${pollEvents.eventId} where ${pollEvents.pollId} = ${polls.id} and ${events.endsAt} > now())`));
}
