"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { events, going } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { pushUnsent } from "./push";
import { CONFIRM, EVENT_GONE, no, SIGN_IN } from "./replies";
import type { Result } from "./types";
import { firstIssue, id as idSchema, noteInput } from "./validate";

/** A short message from the host to everyone who is coming, as a notification. A few a day, so it stays useful. */
export async function messageGuests(eventId: string, text: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, text);
  if (!idSchema.safeParse(eventId).success) return EVENT_GONE;
  const v = noteInput.safeParse(text);
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  const [e] = await db.select({ id: events.id, title: events.title }).from(events).where(and(eq(events.id, eventId), eq(events.ownerId, me.id), eq(events.status, "approved"), gt(events.endsAt, new Date(Date.now() - 86_400_000))));
  if (!e) return EVENT_GONE;
  const people = await db.select({ id: going.userId }).from(going).where(and(eq(going.eventId, e.id), eq(going.state, "going"))).limit(5000);
  if (!people.length) return no("Nobody has said they're coming yet.");
  if (!(await allow("host-note", `${me.id}:${e.id}`, 3, 86_400)) || !(await allow("host-notes", me.id, 10, 86_400))) return no("You can send 3 messages a day for each event.");
  const n = randomUUID();
  await tell(people.map(({ id }) => ({ userId: id, key: `host:${e.id}:${n}`, title: `${e.title}: a message from the host`, body: v.data, href: `/e/${e.id}` })));
  after(pushUnsent);
  return { ok: true };
}
