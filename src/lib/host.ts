import "server-only";
import { and, count, eq, isNotNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, going, user } from "@/db/schema";
import { tell } from "./notices";
import { notBlocked, person } from "./people";
import type { Person } from "./types";

/** They were checked in, or were on the list of an event where nobody was. */
const came = or(isNotNull(going.checkedInAt), sql`not exists (select 1 from going g where g.event_id = ${events.id} and g.checked_in_at is not null)`);
/** People who came to at least two of this host's past events, most often first. The host already saw each name on a guest list. */
export const returning = (hostId: string): Promise<(Person & { times: number })[]> =>
  db.select({ ...person, times: count() }).from(going).innerJoin(events, eq(events.id, going.eventId)).innerJoin(user, eq(user.id, going.userId))
    .where(and(eq(events.ownerId, hostId), eq(events.status, "approved"), lt(events.endsAt, new Date()), eq(going.state, "going"), came, notBlocked(hostId, user.id)))
    .groupBy(user.id).having(sql`count(*) > 1`).orderBy(sql`count(*) desc`, user.name).limit(60);

/** An hour after an event ends, asks everyone who was there to add their photos. Once each. */
export async function askAlbums() {
  const over = await db.select({ id: events.id, title: events.title, ownerId: events.ownerId }).from(events)
    .where(and(eq(events.status, "approved"), lt(events.endsAt, sql`now() - interval '1 hour'`), sql`${events.endsAt} > now() - interval '1 day'`)).limit(2000);
  for (const e of over) {
    const people = await db.select({ id: going.userId }).from(going).innerJoin(events, eq(events.id, going.eventId)).where(and(eq(going.eventId, e.id), eq(going.state, "going"), came)).limit(5000);
    if (people.length) await tell([...people.map((p) => p.id), e.ownerId].map((userId) => ({ userId, key: `album:${e.id}`, title: `Add your photos from ${e.title}`, body: "Everyone who was there shares one album.", href: `/e/${e.id}` })));
  }
}
