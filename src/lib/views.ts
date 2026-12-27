import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, eventViews, going, orders } from "@/db/schema";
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

export type Numbers = { views: number; week: number; came: number; sold: number; earned: number };
/** Totals for one host's events, by event. */
export async function numbersFor(ownerId: string): Promise<Record<string, Numbers>> {
  const [seen, door, sales] = await Promise.all([
    db.select({ id: eventViews.eventId, views: sql<number>`sum(${eventViews.n})::int`, week: sql<number>`coalesce(sum(${eventViews.n}) filter (where ${gte(eventViews.day, sql`(now() at time zone 'utc')::date - 6`)}), 0)::int` })
      .from(eventViews).innerJoin(events, eq(events.id, eventViews.eventId)).where(eq(events.ownerId, ownerId)).groupBy(eventViews.eventId),
    db.select({ id: going.eventId, came: sql<number>`count(${going.checkedInAt})::int` })
      .from(going).innerJoin(events, eq(events.id, going.eventId)).where(and(eq(events.ownerId, ownerId), eq(going.state, "going"))).groupBy(going.eventId),
    // Tickets they still have to stand by, and the part that is theirs, in whole rupees.
    db.select({ id: orders.eventId, sold: sql<number>`count(*)::int`, earned: sql<number>`(sum(${orders.amount} - ${orders.fee}) / 100)::int` }).from(orders).where(and(eq(orders.hostId, ownerId), inArray(orders.state, ["paid", "kept"]))).groupBy(orders.eventId),
  ]);
  const out: Record<string, Numbers> = {};
  const at = (id: string) => (out[id] ??= { views: 0, week: 0, came: 0, sold: 0, earned: 0 });
  for (const r of seen) Object.assign(at(r.id), { views: r.views, week: r.week });
  for (const r of door) at(r.id).came = r.came;
  for (const r of sales) if (r.id) Object.assign(at(r.id), { sold: r.sold, earned: r.earned });
  return out;
}
