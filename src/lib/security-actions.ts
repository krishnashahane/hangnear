"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { session, user } from "@/db/schema";
import { allowed } from "./access";
import { note, record } from "./audit";
import { auth, getViewer, sessionHeaders, type Viewer } from "./auth";
import { allow } from "./limit";
import { begin, newRecovery, remove, spendAppCode, spendCode } from "./mfa";
import { setupLink } from "./totp";
import type { Result } from "./types";
import { id as idSchema } from "./validate";
import { rotate } from "./vault";
import { closeAlert, count, setLockdown } from "./watch";

const fail = (error: string, field?: string): Result => ({ ok: false, error, field });
const SIGN_IN = fail("Please sign in first."), SLOW = fail("Too many tries. Please wait a few minutes."), WRONG = fail("That code isn't right. Try the newest one in your app.", "code");
const done = (): Result => { revalidatePath("/", "layout"); return { ok: true }; };
const knows = (password: unknown) => sessionHeaders().then((headers) => auth.api.verifyPassword({ body: { password: String(password ?? "").slice(0, 128) }, headers })).then(() => true, () => false);

/** Step one: proves it's them, then gives a new secret for the app. Nothing changes until step two. */
export async function startMfa(password: string): Promise<Result & { secret?: string; link?: string }> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!(await allow("password", me.id, 8, 900))) return SLOW;
  if (!(await knows(password))) return fail("That password isn't right.", "password");
  const secret = await begin(me.id);
  return secret ? { ok: true, secret, link: setupLink(secret, me.email) } : fail("Two-step sign-in is already on.");
}
export async function confirmMfa(code: string): Promise<Result & { codes?: string[] }> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!(await allow("mfa", me.id, 6, 900))) return SLOW;
  if (!(await spendAppCode(me.id, String(code).slice(0, 20), false))) return WRONG;
  const codes = await newRecovery(me.id);
  await signOutOthers(me);
  await note("mfa.on", me.id);
  revalidatePath("/", "layout");
  return { ok: true, codes };
}
/** Needs both the password and a code, so a borrowed open browser can't switch it off. */
export async function stopMfa(password: string, code: string): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!(await allow("password", me.id, 8, 900)) || !(await allow("mfa", me.id, 6, 900))) return SLOW;
  if (!(await knows(password))) return fail("That password isn't right.", "password");
  if (!(await spendCode(me.id, String(code).slice(0, 20)))) { await count("mfa.fail"); return WRONG; }
  await remove(me.id);
  await note("mfa.off", me.id);
  return done();
}
const signOutOthers = async (me: Viewer) => { await db.delete(session).where(and(eq(session.userId, me.id), ne(session.id, me.session))); };

/* Site owner only. The line is written first: if it can't be, nothing happens. */
export async function setModerator(id: string, on: boolean): Promise<Result> {
  const { me, no } = await allowed("role.change");
  if (no) return no;
  if (typeof id !== "string" || typeof on !== "boolean" || id === me.id) return fail("Try that again.");
  const [who] = await db.select({ role: user.role }).from(user).where(eq(user.id, id));
  if (!who || who.role === "owner") return fail("Try that again.");
  await record("role.change", me.id, { to: on ? "moderator" : "member" });
  // New powers, or none, start with a new sign-in. Both happen or neither does, so an old session never gets a new role.
  await db.transaction(async (tx) => {
    await tx.update(user).set({ role: on ? "moderator" : "member" }).where(eq(user.id, id));
    await tx.delete(session).where(eq(session.userId, id));
  });
  return done();
}
export async function resolveAlert(id: string): Promise<Result> {
  const { me, no } = await allowed("security.act");
  if (no) return no;
  if (!idSchema.safeParse(id).success) return fail("Try that again.");
  await record("alert.closed", me.id);
  await closeAlert(id);
  return done();
}
export async function pause(on: boolean): Promise<Result> {
  const { me, no } = await allowed("security.act");
  if (no) return no;
  if (typeof on !== "boolean") return fail("Try that again.");
  await record(on ? "lockdown.on" : "lockdown.off", me.id);
  await setLockdown(on);
  return done();
}
/** After a break-in: everyone else is signed out and the keys that lock stored secrets are replaced. */
export async function respond(): Promise<Result> {
  const { me, no } = await allowed("security.act");
  if (no) return no;
  await record("breach.response", me.id);
  await db.delete(session).where(ne(session.id, me.session));
  await rotate(true);
  return done();
}
