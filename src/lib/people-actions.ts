"use server";

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { blocks, crewPeople, crews, events, follows, friends, going, homeSafe, interests, notices, planPeople, plans, solos, user } from "@/db/schema";
import { allowed } from "./access";
import { record } from "./audit";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { findPlace } from "./outside";
import { tell, tellSpot } from "./notices";
import { blockedEither, findable, someone, tie } from "./people";
import { pushUnsent } from "./push";
import { moveUp } from "./rsvp";
import { tellUnwatched } from "./safe";
import type { FollowKind, Person, Result } from "./types";
import { emailField } from "./validate";
import { areaById } from "./world";

const fail = (error: string): Result => ({ ok: false, error });
const SIGN_IN = fail("Please sign in first.");
const SLOW = fail("That's a lot at once. Please wait a little.");
const CONFIRM = fail("Confirm your email first. You can get a new link in your account.");
const GONE = fail("That person isn't available.");
const isId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
const pair = (a: string, b: string) => or(and(eq(friends.askerId, a), eq(friends.otherId, b)), and(eq(friends.askerId, b), eq(friends.otherId, a)));
const done = (): Result => { revalidatePath("/", "layout"); return { ok: true }; };

/** Asks someone to be friends, or says yes if they asked first. */
export async function addFriend(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!isId(id) || id === me.id || !(await someone(me.id, id))) return GONE;
  if (mustConfirm(me)) return CONFIRM;
  if (!(await allow("friend", me.id, 30, 86_400))) return SLOW;
  const was = await tie(me.id, id);
  if (was === "none" || was === "asks") {
    await tell([{ userId: id, key: `friend:${was}:${me.id}`, title: was === "asks" ? `${me.name} is now your friend` : `${me.name} wants to be friends`, body: was === "asks" ? "You can see what each other is into." : "Say yes or no in Friends.", href: was === "asks" ? `/u/${me.id}` : "/friends" }]);
    after(pushUnsent);
  }
  if (was === "asks") await db.update(friends).set({ acceptedAt: new Date() }).where(and(eq(friends.askerId, id), eq(friends.otherId, me.id), isNull(friends.acceptedAt)));
  else await db.insert(friends).values({ askerId: me.id, otherId: id }).onConflictDoNothing();
  return done();
}
/** Says no, takes back an ask, or ends a friendship. The other person isn't told. */
export async function dropFriend(id: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!isId(id)) return GONE;
  await db.delete(friends).where(pair(me.id, id));
  return done();
}

export async function setBlock(id: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!isId(id) || id === me.id || typeof on !== "boolean") return GONE;
  if (!(await allow("block", me.id, 60, 3600))) return SLOW;
  if (!on) { await db.delete(blocks).where(and(eq(blocks.userId, me.id), eq(blocks.blockedId, id))); return done(); }
  const [them] = await db.select({ id: user.id }).from(user).where(eq(user.id, id));
  if (!them) return GONE;
  await tellUnwatched(me.id, id); // before it's gone
  const freed = await db.transaction(async (tx) => {
    await tx.insert(blocks).values({ userId: me.id, blockedId: id }).onConflictDoNothing();
    await tx.delete(friends).where(pair(me.id, id));
    // Their "Down?" goes from both lists of notifications.
    await tx.delete(notices).where(or(and(eq(notices.userId, me.id), sql`${notices.key} like 'down:%'`, sql`split_part(${notices.key}, ':', 3) = ${id}`), and(eq(notices.userId, id), sql`${notices.key} like 'down:%'`, sql`split_part(${notices.key}, ':', 3) = ${me.id}`)));
    await tx.delete(follows).where(and(eq(follows.kind, "host"), or(and(eq(follows.userId, me.id), eq(follows.target, id)), and(eq(follows.userId, id), eq(follows.target, me.id)))));
    // Neither watches over the other, shares a crew or plan the other made, or stays in the other's small group.
    await tx.delete(homeSafe).where(and(isNull(homeSafe.doneAt), or(and(eq(homeSafe.userId, me.id), eq(homeSafe.friendId, id)), and(eq(homeSafe.userId, id), eq(homeSafe.friendId, me.id)))));
    for (const [guest, host] of [[id, me.id], [me.id, id]] as const) {
      await tx.delete(crewPeople).where(and(eq(crewPeople.userId, guest), inArray(crewPeople.crewId, tx.select({ id: crews.id }).from(crews).where(eq(crews.ownerId, host)))));
      await tx.delete(planPeople).where(and(eq(planPeople.userId, guest), inArray(planPeople.planId, tx.select({ id: plans.id }).from(plans).where(eq(plans.ownerId, host)))));
    }
    await tx.delete(solos).where(and(eq(solos.userId, me.id), sql`exists (select 1 from solos s where s.event_id = ${solos.eventId} and s.n = ${solos.n} and s.user_id = ${id})`));
    // Neither stays on the other's guest list.
    const at = (guest: string, host: string) => ({ g: and(eq(going.userId, guest), inArray(going.eventId, tx.select({ id: events.id }).from(events).where(eq(events.ownerId, host)))), i: and(eq(interests.userId, guest), inArray(interests.eventId, tx.select({ id: events.id }).from(events).where(eq(events.ownerId, host)))) });
    const a = at(id, me.id), b = at(me.id, id);
    await tx.delete(interests).where(or(a.i, b.i));
    return tx.delete(going).where(or(a.g, b.g)).returning({ id: going.eventId });
  });
  for (const e of freed) await tellSpot(e.id, await moveUp(e.id));
  return done();
}

/** The name is looked up here, so nobody can label a follow with anything else. */
export async function setFollow(kind: FollowKind, target: string, on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!["host", "place", "city"].includes(kind) || typeof target !== "string" || target.length > 64 || typeof on !== "boolean") return GONE;
  if (!(await allow("follow", me.id, 60, 3600))) return SLOW;
  if (!on) { await db.delete(follows).where(and(eq(follows.userId, me.id), eq(follows.kind, kind), eq(follows.target, target))); return done(); }
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(follows).where(eq(follows.userId, me.id));
  if (n!.n >= 300) return fail("You follow 300 things already. Unfollow something first.");
  const label = kind === "host" ? (target !== me.id && (await someone(me.id, target))?.name)
    : kind === "place" ? (await findPlace(target))?.name : /^c\d{1,9}$/.test(target) && (await areaById(Number(target.slice(1))))?.name;
  if (!label) return fail("We couldn't find that.");
  await db.insert(follows).values({ userId: me.id, kind, target, label }).onConflictDoNothing();
  return done();
}

/** People picked from this phone's contacts. The addresses are compared once and never kept. */
export async function matchContacts(emails: unknown): Promise<{ ok: true; people: Person[] } | { ok: false; error: string }> {
  const me = await getViewer();
  if (!me) return { ok: false, error: "Please sign in first." };
  if (!Array.isArray(emails) || emails.length > 200) return { ok: false, error: "Pick up to 200 contacts at a time." };
  if (!(await allow("contacts", me.id, 10, 86_400))) return { ok: false, error: "That's a lot at once. Try again tomorrow." };
  const clean = [...new Set(emails.flatMap((x) => { const v = emailField.safeParse(x); return v.success ? [v.data] : []; }))];
  return { ok: true, people: await findable(me.id, clean) };
}

export async function setPrivacy(what: "shareActivity" | "findable", on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if ((what !== "shareActivity" && what !== "findable") || typeof on !== "boolean") return fail("Try that again.");
  await db.update(user).set(what === "findable" ? { findable: on } : { shareActivity: on }).where(eq(user.id, me.id));
  return done();
}

/** Site owner only: marks a host as checked. */
export async function setVerified(id: string, on: boolean): Promise<Result> {
  const { me, no } = await allowed("host.verify");
  if (no) return no;
  if (!isId(id) || typeof on !== "boolean" || await blockedEither(me.id, id)) return GONE;
  await record("host.verify", me.id, { on });
  await db.update(user).set({ verifiedHost: on }).where(eq(user.id, id));
  return done();
}
