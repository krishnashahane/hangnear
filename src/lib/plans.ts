import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { crews, events, mutes, planOptions, planPeople, plans, planVotes, user } from "@/db/schema";
import { taste } from "./after-event";
import { eventsByIds, eventsNear } from "./data";
import { km } from "./geo";
import { tell } from "./notices";
import { findPlace, placesAround } from "./outside";
import { friendsAt, notBlocked, person } from "./people";
import { isBar } from "./search";
import { clock, dayOf, relativeDay } from "./time";
import type { EventItem, Person, Place, PlanBrief, PlanPage } from "./types";
import { id as idSchema } from "./validate";
import type { Area } from "./types";

const HOUR = 3_600_000;
export const at = (d: Date, tz: string) => `${relativeDay(dayOf(d, tz), dayOf(new Date(), tz))}, ${clock(d, tz)}`;
/** Leaves out people who muted this person's invites. */
export async function unmuted(from: string, to: string[]) {
  if (!to.length) return [];
  const quiet = new Set((await db.select({ id: mutes.userId }).from(mutes).where(and(eq(mutes.mutedId, from), inArray(mutes.userId, to)))).map((r) => r.id));
  return to.filter((x) => !quiet.has(x));
}

/**
 * Real things to do around that time, best first: events friends are into and the person's own taste lead,
 * then pubs, bars and well-known places. Nothing is made up; if there are few, there are few.
 */
export async function optionsFor(me: string, area: Area, start: Date): Promise<{ events: EventItem[]; places: Place[] }> {
  const [near, likes, around] = await Promise.all([eventsNear(area, me), taste(me), placesAround(area)]);
  const t = start.getTime(), fits = near.filter((e) => { const s = Date.parse(e.startsAt); return s >= t - 2 * HOUR && s <= t + 6 * HOUR && s > Date.now() && e.audience === "all" && (e.spots === null || e.going < e.spots); });
  const pals = await friendsAt(me, fits.map((e) => e.id)), most = Math.max(1, ...Object.values(likes));
  const score = (e: EventItem) => 3 * Math.min(3, pals[e.id]?.length ?? 0) + 2 * ((likes[e.category] ?? 0) / most) + Math.min(20, e.going) / 20;
  const best = [...fits].sort((a, b) => score(b) - score(a)).slice(0, 8);
  // Close by, and different places on different days, so it isn't always the same pub.
  const turn = Math.floor(t / (24 * HOUR)), close = around.places.filter((p) => km(p, area) <= 12);
  const spin = (list: Place[]) => (list.length ? [...list.slice(turn % list.length), ...list.slice(0, turn % list.length)] : []);
  const bars = spin(close.filter(isBar).slice(0, 12)), sights = spin(close.filter((p) => !isBar(p)).slice(0, 12));
  const places = Array.from({ length: 12 }, (_, i) => [bars[i], sights[i]]).flat().filter((p): p is Place => !!p).slice(0, 9);
  return { events: best, places };
}

const chosenExists = sql<boolean>`exists (select 1 from ${planOptions} o left join ${events} ev on ev.id = o.event_id where o.id = ${plans.chosenId} and (o.event_id is null or ev.status = 'approved'))`;
const inPlan = (me: string) => sql`exists (select 1 from ${planPeople} where ${planPeople.planId} = ${plans.id} and ${planPeople.userId} = ${me})`;

export async function findPlan(id: string, me: string): Promise<PlanPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [p] = await db.select({ id: plans.id, title: plans.title, startsAt: plans.startsAt, tz: plans.tz, goal: plans.goal, chosenId: plans.chosenId, on: chosenExists, crewId: crews.id, crew: crews.name, by: person }).from(plans)
    .innerJoin(user, eq(user.id, plans.ownerId)).leftJoin(crews, eq(crews.id, plans.crewId)).where(and(eq(plans.id, id), inPlan(me), notBlocked(me, sql`${plans.ownerId}`)));
  if (!p) return null;
  const [options, votes, people] = await Promise.all([
    db.select().from(planOptions).where(eq(planOptions.planId, id)).orderBy(asc(planOptions.n)),
    db.select({ optionId: planVotes.optionId, person }).from(planVotes).innerJoin(user, eq(user.id, planVotes.userId)).where(and(eq(planVotes.planId, id), notBlocked(me, user.id))).orderBy(asc(planVotes.createdAt)),
    db.select({ person, out: planPeople.out }).from(planPeople).innerJoin(user, eq(user.id, planPeople.userId)).where(and(eq(planPeople.planId, id), notBlocked(me, user.id))).orderBy(asc(user.name)),
  ]);
  const [shown, places] = await Promise.all([eventsByIds(options.flatMap((o) => o.eventId ?? []), me), Promise.all(options.map((o) => (o.placeId ? findPlace(o.placeId) : null)))]);
  const voted = new Set(votes.map((v) => v.person.id));
  return {
    id: p.id, title: p.title, startsAt: p.startsAt.toISOString(), tz: p.tz, goal: p.goal, by: p.by, mine: p.by.id === me, crew: p.crewId && p.crew ? { id: p.crewId, name: p.crew } : null,
    chosen: p.on ? p.chosenId : null, over: p.startsAt.getTime() + 6 * HOUR < Date.now(),
    options: options.map((o, i) => { const voters: Person[] = votes.filter((v) => v.optionId === o.id).map((v) => v.person); return { id: o.id, name: o.name, event: shown.find((e) => e.id === o.eventId) ?? null, place: places[i] ?? null, voters, mine: voters.some((v) => v.id === me) }; }),
    people: people.map((x) => ({ ...x, voted: voted.has(x.person.id) })),
  };
}

const brief = { id: plans.id, title: plans.title, startsAt: plans.startsAt, tz: plans.tz, on: chosenExists, people: sql<number>`(select count(*)::int from ${planPeople} where ${planPeople.planId} = ${plans.id} and not ${planPeople.out})` };
const toBrief = (r: { id: string; title: string; startsAt: Date; tz: string; on: boolean; people: number }): PlanBrief => ({ ...r, startsAt: r.startsAt.toISOString() });
/** Plans this person is part of that are still ahead, soonest first. */
export const myPlans = async (me: string) => (await db.select(brief).from(plans).where(and(inPlan(me), notBlocked(me, sql`${plans.ownerId}`), gt(plans.startsAt, sql`now() - interval '6 hours'`))).orderBy(asc(plans.startsAt)).limit(40)).map(toBrief);
/** A crew's own calendar: what's ahead, then the last times they met. Only plans this person is part of. */
export async function crewPlans(crewId: string, me: string) {
  const mine = and(eq(plans.crewId, crewId), inPlan(me)), edge = sql`now() - interval '6 hours'`;
  const [next, past] = await Promise.all([
    db.select(brief).from(plans).where(and(mine, gt(plans.startsAt, edge))).orderBy(asc(plans.startsAt)).limit(30),
    db.select(brief).from(plans).where(and(mine, lte(plans.startsAt, edge), chosenExists)).orderBy(desc(plans.startsAt)).limit(12),
  ]);
  return { next: next.map(toBrief), past: past.map(toBrief) };
}

/** Says "it's on" to everyone who hasn't dropped out. */
export async function tellOn(planId: string) {
  const [p] = await db.select({ id: plans.id, title: plans.title, startsAt: plans.startsAt, tz: plans.tz, ownerId: plans.ownerId, optionId: planOptions.id, name: planOptions.name, evAt: events.startsAt, evTz: events.tz,
    n: sql<number>`(select count(*)::int from ${planVotes} where ${planVotes.optionId} = ${planOptions.id})` }).from(plans).innerJoin(planOptions, eq(planOptions.id, plans.chosenId)).leftJoin(events, eq(events.id, planOptions.eventId)).where(eq(plans.id, planId));
  if (!p) return;
  const people = await db.select({ id: planPeople.userId }).from(planPeople).where(and(eq(planPeople.planId, planId), eq(planPeople.out, false)));
  await tell(people.map(({ id }) => ({ userId: id, key: `plan-on:${p.id}:${p.optionId}`, title: `It's on! ${p.title}`, body: `${p.name}, ${p.evAt ? at(p.evAt, p.evTz!) : at(p.startsAt, p.tz)}. ${p.n} in so far.`, href: `/plans/${p.id}` })));
}

/** On the day, a few hours before. */
export async function plansSoon() {
  const rows = await db.select({ id: plans.id, title: plans.title, startsAt: plans.startsAt, tz: plans.tz, name: planOptions.name }).from(plans).innerJoin(planOptions, eq(planOptions.id, plans.chosenId))
    .where(and(isNotNull(plans.confirmedAt), chosenExists, gt(plans.startsAt, new Date()), lt(plans.startsAt, new Date(Date.now() + 4 * HOUR)))).limit(2000);
  for (const p of rows) {
    const people = await db.select({ id: planPeople.userId }).from(planPeople).where(and(eq(planPeople.planId, p.id), eq(planPeople.out, false)));
    await tell(people.map(({ id }) => ({ userId: id, key: `plan-soon:${p.id}:${p.startsAt.getTime()}`, title: `Today: ${p.title}`, body: `${p.name}, ${clock(p.startsAt, p.tz)}.`, href: `/plans/${p.id}` })));
  }
}
/** Evenings long past are thrown away, except a crew's, which stay in its calendar for a year. */
export const clearPlans = () => db.delete(plans).where(sql`${plans.startsAt} < now() - case when ${isNull(plans.crewId)} then interval '90 days' else interval '1 year' end`);
