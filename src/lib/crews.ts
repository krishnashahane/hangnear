import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { crewPeople, crews, planOptions, plans, user } from "@/db/schema";
import { tell } from "./notices";
import { notBlocked, person } from "./people";
import { crewPlans } from "./plans";
import type { CrewBrief, CrewPage } from "./types";
import { id as idSchema } from "./validate";

export async function myCrews(me: string): Promise<CrewBrief[]> {
  const rows = await db.select({ id: crews.id, name: crews.name, joined: isNotNull(crewPeople.joinedAt).mapWith(Boolean), people: sql<number>`(select count(*)::int from crew_people x where x.crew_id = ${crews.id} and x.joined_at is not null)` })
    .from(crews).innerJoin(crewPeople, and(eq(crewPeople.crewId, crews.id), eq(crewPeople.userId, me))).where(notBlocked(me, sql`${crews.ownerId}`)).orderBy(asc(crews.name)).limit(100);
  return rows;
}
/** Its members only. Someone who was asked but hasn't said yes sees the name and who asked, nothing more. */
export async function findCrew(id: string, me: string): Promise<CrewPage | null> {
  if (!idSchema.safeParse(id).success) return null;
  const [c] = await db.select({ id: crews.id, name: crews.name, every: crews.every, by: person, joinedAt: crewPeople.joinedAt }).from(crews).innerJoin(user, eq(user.id, crews.ownerId)).innerJoin(crewPeople, and(eq(crewPeople.crewId, crews.id), eq(crewPeople.userId, me))).where(and(eq(crews.id, id), notBlocked(me, user.id)));
  if (!c) return null;
  const { joinedAt, ...head } = c;
  if (!joinedAt) return { ...head, mine: false, joined: false, people: [], next: [], past: [] };
  const [people, dates] = await Promise.all([db.select({ person, joined: isNotNull(crewPeople.joinedAt).mapWith(Boolean) }).from(crewPeople).innerJoin(user, eq(user.id, crewPeople.userId)).where(and(eq(crewPeople.crewId, id), notBlocked(me, user.id))).orderBy(asc(user.name)), crewPlans(id, me)]);
  return { ...head, mine: c.by.id === me, joined: true, people, ...dates };
}

const gap = sql`case ${crews.every} when 'week' then interval '7 days' when 'fortnight' then interval '14 days' else interval '1 month' end`;
/** "When are we meeting?", for crews that asked for it, have nothing planned and haven't met lately. */
export async function nudgeCrews() {
  // Marked and read in one step, so two timers can't both ask.
  const due = await db.update(crews).set({ nudgedAt: new Date() }).where(and(isNotNull(crews.every), sql`coalesce(${crews.nudgedAt}, ${crews.createdAt}) < now() - ${gap}`,
    sql`not exists (select 1 from ${plans} left join ${planOptions} on ${planOptions.id} = ${plans.chosenId} where ${plans.crewId} = ${crews.id} and (${plans.startsAt} > now() or (${planOptions.id} is not null and ${plans.startsAt} > now() - ${gap})))`)).returning({ id: crews.id, name: crews.name });
  for (const c of due) {
    const people = await db.select({ id: crewPeople.userId }).from(crewPeople).where(and(eq(crewPeople.crewId, c.id), isNotNull(crewPeople.joinedAt)));
    if (people.length > 1) await tell(people.map(({ id }) => ({ userId: id, key: `crew-when:${c.id}:${new Date().toISOString().slice(0, 10)}`, title: `${c.name}: when are we meeting?`, body: "Nothing is planned. Pick an evening and let everyone choose.", href: `/crews/${c.id}` })));
  }
}
