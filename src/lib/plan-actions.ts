"use server";

import { and, count, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { crewPeople, crews, events, planOptions, planPeople, plans, planVotes } from "@/db/schema";
import { getViewer, mustConfirm } from "./auth";
import { eventsByIds } from "./data";
import { allow } from "./limit";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { findPlace } from "./outside";
import { blockedEither, friendIds } from "./people";
import { at, optionsFor, tellOn, unmuted } from "./plans";
import { pushUnsent } from "./push";
import { CONFIRM, no, SIGN_IN, SLOW } from "./replies";
import { fromLocal } from "./time";
import type { EventItem, Place, Result } from "./types";
import { crewInput, firstIssue, id as idSchema, planInput, planTime } from "./validate";
import { currentArea } from "./world";

const GONE = no("This plan isn't available any more.");
const done = (id?: string): Result => { revalidatePath("/", "layout"); return { ok: true, id }; };
const isFuture = (d: Date) => d.getTime() > Date.now() && d.getTime() < Date.now() + 120 * 86_400_000;
const LATE = no("Choose a time in the next four months.", "time");

/** Real events and places for that evening, around the place being explored. */
export async function findOptions(when: string): Promise<{ ok: true; events: EventItem[]; places: Place[] } | { ok: false; error: string; field?: string }> {
  const me = await getViewer();
  if (!me) return SIGN_IN as { ok: false; error: string };
  if (!planTime.safeParse(when).success) return LATE as { ok: false; error: string };
  if (!(await allow("plan-look", me.id, 60, 3600))) return SLOW as { ok: false; error: string };
  const area = await currentArea(), start = fromLocal(when, area.tz);
  if (!isFuture(start)) return LATE as { ok: false; error: string };
  return { ok: true, ...(await optionsFor(me.id, area, start)) };
}

export async function startPlan(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { title?: unknown } | null)?.title);
  const parsed = planInput.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("plan", me.id, 15, 86_400))) return SLOW;
  const v = parsed.data, area = await currentArea(), startsAt = fromLocal(v.when, area.tz);
  if (!isFuture(startsAt)) return LATE;
  // Friends, or everyone in a crew this person belongs to. Nobody else can be pulled into a plan.
  let who: string[];
  if (v.crewId) {
    const members = await db.select({ id: crewPeople.userId }).from(crewPeople).where(and(eq(crewPeople.crewId, v.crewId), isNotNull(crewPeople.joinedAt)));
    if (!members.some((m) => m.id === me.id)) return no("This crew isn't available any more.");
    who = members.map((m) => m.id);
  } else { const close = new Set(await friendIds(me.id)); who = [...new Set(v.friends)]; if (who.some((x) => !close.has(x))) return no("You can only ask friends."); }
  const cut = await Promise.all(who.map((x) => blockedEither(me.id, x)));
  who = who.filter((x, i) => x !== me.id && !cut[i]);
  if (!who.length) return no("Pick at least one friend.", "friends");
  const ids = v.options.flatMap((o) => ("eventId" in o ? [o.eventId] : []));
  const found = (await eventsByIds(ids, me.id)).filter((e) => Date.parse(e.startsAt) > Date.now() && e.audience === "all");
  const options = await Promise.all(v.options.map(async (o) => { if ("eventId" in o) { const e = found.find((x) => x.id === o.eventId); return e ? { eventId: e.id, placeId: null, name: e.title } : null; } const p = await findPlace(o.placeId); return p ? { eventId: null, placeId: p.id, name: p.name.slice(0, 200) } : null; }));
  if (options.some((o) => !o) || new Set(options.map((o) => o!.eventId ?? o!.placeId)).size !== options.length) return no("One of those isn't available any more. Look again.", "options");
  const goal = Math.min(v.goal, who.length + 1);
  const id = await db.transaction(async (tx) => {
    const [p] = await tx.insert(plans).values({ ownerId: me.id, crewId: v.crewId, title: v.title, startsAt, tz: area.tz, goal }).returning({ id: plans.id });
    await tx.insert(planPeople).values([me.id, ...who].map((userId) => ({ planId: p!.id, userId })));
    await tx.insert(planOptions).values(options.map((o, n) => ({ ...o!, planId: p!.id, n })));
    return p!.id;
  });
  await tell((await unmuted(me.id, who)).map((userId) => ({ userId, key: `plan:${id}`, title: `${me.name} is planning ${v.title}. You in?`, body: `${at(startsAt, area.tz)}. Pick what suits you. It's on once ${goal} people pick the same one.`, href: `/plans/${id}` })));
  after(pushUnsent);
  return done(id);
}

/** The plan, if this person is in it and it can still change. Held, so two last votes can't both decide it. */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function hold(tx: Tx, planId: string, me: string) {
  const [p] = await tx.select().from(plans).where(eq(plans.id, planId)).for("update");
  if (!p || p.startsAt < new Date()) return null;
  const [mine] = await tx.select().from(planPeople).where(and(eq(planPeople.planId, planId), eq(planPeople.userId, me)));
  if (!mine) return null;
  const [chosen] = p.chosenId ? await tx.select({ id: planOptions.id, event: planOptions.eventId, status: events.status }).from(planOptions).leftJoin(events, eq(events.id, planOptions.eventId)).where(eq(planOptions.id, p.chosenId)) : [];
  return { plan: p, on: !!chosen && (!chosen.event || chosen.status === "approved") };
}
const openOption = async (tx: Tx, planId: string, optionId: string) => {
  const [o] = await tx.select({ id: planOptions.id, event: planOptions.eventId, status: events.status, ends: events.endsAt }).from(planOptions).leftJoin(events, eq(events.id, planOptions.eventId)).where(and(eq(planOptions.id, optionId), eq(planOptions.planId, planId)));
  return !!o && (!o.event || (o.status === "approved" && o.ends! > new Date()));
};

/** Says yes to an option, or takes that back. The vote that reaches the goal makes the plan happen. */
export async function votePlan(planId: string, optionId: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(planId).success || !idSchema.safeParse(optionId).success || typeof on !== "boolean") return GONE;
  if (!(await allow("vote", me.id, 200, 3600))) return SLOW;
  const [owner] = await db.select({ id: plans.ownerId }).from(plans).where(eq(plans.id, planId));
  if (!owner || (owner.id !== me.id && await blockedEither(me.id, owner.id))) return GONE;
  const r = await db.transaction(async (tx) => {
    const h = await hold(tx, planId, me.id);
    if (!h || !(await openOption(tx, planId, optionId))) return null;
    if (!on) { await tx.delete(planVotes).where(and(eq(planVotes.optionId, optionId), eq(planVotes.userId, me.id))); return "saved"; }
    await tx.update(planPeople).set({ out: false }).where(and(eq(planPeople.planId, planId), eq(planPeople.userId, me.id)));
    await tx.insert(planVotes).values({ planId, optionId, userId: me.id }).onConflictDoNothing();
    if (h.on) return "saved";
    const [n] = await tx.select({ n: count() }).from(planVotes).where(eq(planVotes.optionId, optionId));
    if (n!.n < h.plan.goal) return "saved";
    await tx.update(plans).set({ chosenId: optionId, confirmedAt: new Date() }).where(eq(plans.id, planId));
    return "on";
  });
  if (!r) return GONE;
  if (r === "on") { await tellOn(planId); after(pushUnsent); }
  return done(r);
}

/** "I can't make it": takes back every vote. */
export async function sitOut(planId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(planId).success) return GONE;
  if (!(await allow("vote", me.id, 200, 3600))) return SLOW;
  const ok = await db.transaction(async (tx) => {
    if (!(await hold(tx, planId, me.id))) return false;
    await tx.delete(planVotes).where(and(eq(planVotes.planId, planId), eq(planVotes.userId, me.id)));
    await tx.update(planPeople).set({ out: true }).where(and(eq(planPeople.planId, planId), eq(planPeople.userId, me.id)));
    return true;
  });
  return ok ? done() : GONE;
}

/** Only whoever started it: settles on one without waiting for more votes. */
export async function settlePlan(planId: string, optionId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(planId).success || !idSchema.safeParse(optionId).success) return GONE;
  if (!(await allow("plan-settle", me.id, 30, 86_400))) return SLOW;
  const ok = await db.transaction(async (tx) => {
    const h = await hold(tx, planId, me.id);
    if (!h || h.plan.ownerId !== me.id || !(await openOption(tx, planId, optionId))) return false;
    await tx.update(plans).set({ chosenId: optionId, confirmedAt: new Date() }).where(eq(plans.id, planId));
    return true;
  });
  if (!ok) return GONE;
  await tellOn(planId);
  after(pushUnsent);
  return done();
}

/** Only whoever started it. Everyone else is told, unless they had already said no. */
export async function dropPlan(planId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(planId).success) return GONE;
  const people = await db.select({ id: planPeople.userId }).from(planPeople).innerJoin(plans, eq(plans.id, planPeople.planId)).where(and(eq(plans.id, planId), eq(plans.ownerId, me.id), eq(planPeople.out, false), ne(planPeople.userId, me.id)));
  const [p] = await db.delete(plans).where(and(eq(plans.id, planId), eq(plans.ownerId, me.id))).returning({ title: plans.title, startsAt: plans.startsAt, tz: plans.tz });
  if (!p) return GONE;
  if (p.startsAt > new Date()) { await tell((await unmuted(me.id, people.map((x) => x.id))).map((userId) => ({ userId, key: `plan-off:${planId}`, title: `${p.title} is off`, body: `${me.name} called it off. It was planned for ${at(p.startsAt, p.tz)}.`, href: "/plans" }))); after(pushUnsent); }
  return done();
}

/* Crews */
const CREW_GONE = no("This crew isn't available any more.");
const MAX_CREW = 30;
export async function saveCrew(input: unknown): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, (input as { name?: unknown } | null)?.name);
  const v = crewInput.safeParse(input);
  if (!v.success) return firstIssue(v.error);
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("crew", me.id, 40, 86_400))) return SLOW;
  const { id, name, every } = v.data;
  if (id) {
    const [r] = await db.update(crews).set({ name, every }).where(and(eq(crews.id, id), eq(crews.ownerId, me.id))).returning({ id: crews.id });
    return r ? done(r.id) : CREW_GONE;
  }
  const [n] = await db.select({ n: count() }).from(crews).where(eq(crews.ownerId, me.id));
  if (n!.n >= 20) return no("You have 20 crews already. Delete one first.");
  const made = await db.transaction(async (tx) => {
    const [c] = await tx.insert(crews).values({ ownerId: me.id, name, every }).returning({ id: crews.id });
    await tx.insert(crewPeople).values({ crewId: c!.id, userId: me.id, joinedAt: new Date() });
    return c!.id;
  });
  return done(made);
}
/** Whoever made the crew asks a friend. They're only in once they say yes. */
export async function askCrew(crewId: string, friendId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(crewId).success) return CREW_GONE;
  if (!(await friendIds(me.id)).includes(friendId) || await blockedEither(me.id, friendId)) return no("You can only ask friends.");
  if (!(await allow("crew-ask", me.id, 60, 86_400))) return SLOW;
  const r = await db.transaction(async (tx) => {
    const [c] = await tx.select().from(crews).where(and(eq(crews.id, crewId), eq(crews.ownerId, me.id))).for("update"); // held, so the crew can't overfill
    if (!c) return null;
    const [n] = await tx.select({ n: count() }).from(crewPeople).where(eq(crewPeople.crewId, crewId));
    if (n!.n >= MAX_CREW) return "full";
    await tx.insert(crewPeople).values({ crewId, userId: friendId }).onConflictDoNothing();
    return c;
  });
  if (!r) return CREW_GONE;
  if (r === "full") return no("A crew can have up to 30 people.");
  await tell((await unmuted(me.id, [friendId])).map((userId) => ({ userId, key: `crew:${crewId}`, title: `${me.name} wants you in ${r.name}`, body: "Say yes to see its calendar and plan together.", href: `/crews/${crewId}` })));
  after(pushUnsent);
  return done();
}
export async function answerCrew(crewId: string, yes: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(crewId).success || typeof yes !== "boolean") return CREW_GONE;
  if (!yes) return leaveCrew(crewId, me.id);
  const [r] = await db.update(crewPeople).set({ joinedAt: new Date() }).where(and(eq(crewPeople.crewId, crewId), eq(crewPeople.userId, me.id))).returning({ id: crewPeople.crewId });
  return r ? done() : CREW_GONE;
}
/** Leaves, or takes someone out of a crew you made. Whoever made it deletes it instead. */
export async function leaveCrew(crewId: string, userId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(crewId).success || typeof userId !== "string") return CREW_GONE;
  const [c] = await db.select({ ownerId: crews.ownerId }).from(crews).where(eq(crews.id, crewId));
  if (!c || userId === c.ownerId || (userId !== me.id && c.ownerId !== me.id)) return CREW_GONE;
  await db.transaction(async (tx) => {
    await tx.delete(crewPeople).where(and(eq(crewPeople.crewId, crewId), eq(crewPeople.userId, userId)));
    // Out of its plans too, except ones they started themselves.
    await tx.delete(planPeople).where(and(eq(planPeople.userId, userId), inArray(planPeople.planId, tx.select({ id: plans.id }).from(plans).where(and(eq(plans.crewId, crewId), ne(plans.ownerId, userId))))));
  });
  return done();
}
export async function dropCrew(crewId: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!idSchema.safeParse(crewId).success) return CREW_GONE;
  const r = await db.delete(crews).where(and(eq(crews.id, crewId), eq(crews.ownerId, me.id))).returning({ id: crews.id });
  return r.length ? done() : CREW_GONE;
}
