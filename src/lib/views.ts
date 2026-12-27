import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, eventViews, going } from "@/db/schema";
import { firstTime } from "./limit";

/** Programs that fetch pages, such as search engines and link previews, aren't people looking. */
const ROBOT = /bot|crawl|spider|slurp|preview|whatsapp|facebookexternalhit|telegram|curl|wget|lighthouse/i;

/** Adds one view, at most once a day for each person. Only the day's total is kept, never who it was. */
export async function countView(eventId: string, who: string, agent: string | null) {
  if (!agent || ROBOT.test(agent)) return;
  try {
    if (!(await firstTime("view", `${eventId}:${who}`, 86_400))) return;
    await db.insert(eventViews).values({ eventId, day: sql`(now() at time zone 'utc')::date`, n: 1 })
      .onConflictDoUpdate({ target: [eventViews.eventId, eventViews.day], set: { n: sql`${eventViews.n} + 1` } });
  } catch (e) { console.error("view not counted", e instanceof Error ? e.name : "unknown"); } // never gets in the way of the page
}

export type Numbers = { views: number; week: number; came: number };
/** Totals for one host's events, by event. */
export async function numbersFor(ownerId: string): Promise<Record<string, Numbers>> {
  const [seen, door] = await Promise.all([
    db.select({ id: eventViews.eventId, views: sql<number>`sum(${eventViews.n})::int`, week: sql<number>`coalesce(sum(${eventViews.n}) filter (where ${gte(eventViews.day, sql`(now() at time zone 'utc')::date - 6`)}), 0)::int` })
      .from(eventViews).innerJoin(events, eq(events.id, eventViews.eventId)).where(eq(events.ownerId, ownerId)).groupBy(eventViews.eventId),
    db.select({ id: going.eventId, came: sql<number>`count(${going.checkedInAt})::int` })
      .from(going).innerJoin(events, eq(events.id, going.eventId)).where(and(eq(events.ownerId, ownerId), eq(going.state, "going"))).groupBy(going.eventId),
  ]);
  const out: Record<string, Numbers> = {};
  const at = (id: string) => (out[id] ??= { views: 0, week: 0, came: 0 });
  for (const r of seen) Object.assign(at(r.id), { views: r.views, week: r.week });
  for (const r of door) at(r.id).came = r.came;
  return out;
}
