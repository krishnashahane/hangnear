"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { events, solos } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { tell } from "./notices";
import { pushUnsent } from "./push";
import { CONFIRM, EVENT_GONE, no, SIGN_IN, SLOW } from "./replies";
import { joinSolo } from "./solo";
import type { Result } from "./types";
import { id as idSchema } from "./validate";

/** "I'm going on my own": joins a small group of others who said the same, or leaves it. */
export async function setSolo(eventId: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(eventId).success || typeof on !== "boolean") return EVENT_GONE;
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("solo", me.id, 20, 3600))) return SLOW;
  if (!on) await db.delete(solos).where(and(eq(solos.eventId, eventId), eq(solos.userId, me.id)));
  else {
    const others = await joinSolo(eventId, me.id);
    if (!others) return no("Say you're going first.");
    const [e] = await db.select({ title: events.title }).from(events).where(eq(events.id, eventId));
    await tell(others.map((userId) => ({ userId, key: `solo:${eventId}:${me.id}`, title: `${me.name} is going alone too`, body: `Say hello in the group chat for ${e?.title}.`, href: `/e/${eventId}` })));
    after(pushUnsent);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
