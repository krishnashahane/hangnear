"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { account, photos, user } from "@/db/schema";
import { note } from "./audit";
import { auth, getViewer, lockedFor, sessionHeaders, withProof } from "./auth";
import { address, allow } from "./limit";
import { mailOn } from "./mail";
import { lockIfBad } from "./lock";
import { tell } from "./notices";
import { spendCode } from "./mfa";
import { hashPassword, outdated } from "./password";
import { discard } from "./photos";
import { tellUnwatched } from "./safe";
import type { Result } from "./types";
import { emailField, firstIssue, nameField, newPassword, safeNext, signInInput, signUpInput } from "./validate";
import { count, newDevice } from "./watch";

const fail = (error: string, field?: string): Result => ({ ok: false, error, field });
const SLOW = fail("Too many tries. Please wait a few minutes.");
const SIGN_IN = fail("Please sign in first.");
const text = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };

export async function signUp(_: Result | null, form: FormData): Promise<Result> {
  const v = signUpInput.safeParse({ name: text(form, "name"), email: text(form, "email"), password: text(form, "password") });
  if (!v.success) return firstIssue(v.error);
  if (!(await allow("signup", await address(), 8, 3600))) return SLOW;
  await count("signup");
  try {
    const { user: made } = await auth.api.signUpEmail({ body: v.data, headers: await sessionHeaders() });
    // Remembered from the start, so even the first sign-in from somewhere else is noticed. Failing here mustn't lose the account.
    await newDevice(made.id).catch(() => {});
  } catch {
    return fail("We couldn't create that account. If you already have one, sign in instead.");
  }
  redirect(safeNext(form.get("next")));
}

/** The password was right, but the second step wasn't done or was wrong. */
class Second extends Error {}
const why = (e: unknown) => (e as { body?: { code?: string } } | null)?.body?.code;

export async function signIn(_: Result | null, form: FormData): Promise<Result> {
  const v = signInInput.safeParse({ email: text(form, "email"), password: text(form, "password") });
  if (!v.success) return firstIssue(v.error);
  const ip = await address();
  const within = await Promise.all([
    allow("signin-ip", ip, 30, 900),
    allow("signin-pair", `${ip}|${v.data.email}`, 8, 900),
    allow("signin-email", v.data.email, 40, 3600),
  ]);
  if (within.includes(false)) return SLOW;
  const enter = async () => auth.api.signInEmail({ body: v.data, headers: await sessionHeaders() });
  const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, v.data.email));
  try {
    await enter().catch(async (e) => {
      if (why(e) !== "MFA" || !u) throw e;
      const code = text(form, "code").trim().slice(0, 20);
      if (!code) throw new Second("Enter the 6-digit code from your authenticator app, or a recovery code.");
      if (!(await allow("mfa", u.id, 6, 900))) throw new Second("Too many tries. Please wait a few minutes.");
      if (!(await spendCode(u.id, code))) { await count("mfa.fail"); await note("mfa.fail", u.id); throw new Second("That code isn't right. Try the newest one in your app."); }
      await withProof(u.id, enter);
    });
  } catch (e) {
    // These are only reached with the right password, so they tell a stranger nothing.
    if (e instanceof Second) return fail(e.message, "code");
    if (why(e) === "PAUSED") return fail("hangnear is paused for safety right now. Please try again later.");
    if (why(e) !== "LOCKED") {
      await count("signin.fail");
      // Ten wrong passwords in an hour: tell the person whose account it is, once a day at most.
      if (u && !(await allow("signin-warn", u.id, 10, 3600))) await tell([{ userId: u.id, key: `guessing:${new Date().toISOString().slice(0, 10)}`, title: "Someone is guessing your password", body: "There were many wrong tries to sign in to your account. Two-step sign-in keeps them out even if they get it right.", href: "/account" }]);
    }
    if (why(e) === "LOCKED") return fail(`Your account is locked for using a word that isn't allowed. Try again in ${await lockedFor({ email: v.data.email })} seconds.`);
    return fail("That email and password don't match.");
  }
  if (u) {
    // The one moment we have the password, so an older hash can be replaced with a stronger one.
    const [a] = await db.select({ id: account.id, password: account.password }).from(account).where(and(eq(account.userId, u.id), eq(account.providerId, "credential")));
    if (a?.password && outdated(a.password)) await db.update(account).set({ password: await hashPassword(v.data.password) }).where(and(eq(account.id, a.id), eq(account.password, a.password)));
    await newDevice(u.id);
    await note("signin", u.id);
  }
  redirect(safeNext(form.get("next")));
}

const NO_MAIL = fail("hangnear can't send email yet. Ask the site owner to reset your password.");
/** Always gives the same answer, so it can't be used to find out who has an account. */
export async function forgot(_: Result | null, form: FormData): Promise<Result> {
  if (!mailOn) return NO_MAIL;
  const v = emailField.safeParse(text(form, "email"));
  if (!v.success) return { ...firstIssue(v.error), field: "email" };
  if (!(await allow("forgot-ip", await address(), 8, 3600))) return SLOW;
  if (await allow("forgot-email", v.data, 3, 3600)) await auth.api.requestPasswordReset({ body: { email: v.data } }).catch(() => {});
  return { ok: true };
}
export async function resetPassword(_: Result | null, form: FormData): Promise<Result> {
  if (!mailOn) return NO_MAIL;
  const next = newPassword.safeParse(text(form, "next"));
  if (!next.success) return { ...firstIssue(next.error), field: "next" };
  if (!(await allow("reset", await address(), 10, 3600))) return SLOW;
  try { await auth.api.resetPassword({ body: { newPassword: next.data, token: text(form, "token").slice(0, 200) } }); }
  catch { return fail("That link has expired or was already used. Ask for a new one."); }
  redirect("/signin?reset=1");
}
export async function confirmEmail(_: Result | null, form: FormData): Promise<Result> {
  if (!(await allow("confirm", await address(), 20, 3600))) return SLOW;
  try { await auth.api.verifyEmail({ query: { token: text(form, "token").slice(0, 2000) } }); }
  catch { return fail("That link has expired. Sign in and ask for a new one from your account."); }
  revalidatePath("/", "layout");
  return { ok: true };
}
export async function sendConfirmAgain(): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!mailOn || me.confirmed) return { ok: true };
  if (!(await allow("confirm-send", me.id, 3, 3600))) return fail("We've sent a few already. Check your spam folder, or try again in an hour.");
  await auth.api.sendVerificationEmail({ body: { email: me.email } }).catch(() => {});
  return { ok: true };
}

export async function signOut(): Promise<Result> {
  const done = await auth.api.signOut({ headers: await sessionHeaders() }).then(() => true, () => false);
  if (!done) return { ok: false, error: "You're still signed in. Please try again." };
  redirect("/signin");
}

export async function rename(_: Result | null, form: FormData): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  await lockIfBad(me.id, text(form, "name"));
  const v = nameField.safeParse(text(form, "name"));
  if (!v.success) return { ...firstIssue(v.error), field: "name" };
  if (!(await allow("rename", me.id, 10, 3600))) return SLOW;
  if (v.data === me.name) return { ok: true };
  await db.update(user).set({ name: v.data, updatedAt: new Date() }).where(eq(user.id, me.id));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function changePassword(_: Result | null, form: FormData): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  const next = newPassword.safeParse(text(form, "next"));
  if (!next.success) return { ...firstIssue(next.error), field: "next" };
  if (!(await allow("password", me.id, 8, 900))) return SLOW;
  try {
    const headers = await sessionHeaders();
    // Already signed in, second step included; this only swaps their session for a new one.
    await withProof(me.id, () => auth.api.changePassword({ body: { currentPassword: text(form, "current").slice(0, 128), newPassword: next.data, revokeOtherSessions: true }, headers }));
  } catch {
    return fail("Your current password isn't right.", "current");
  }
  await note("password.changed", me.id);
  return { ok: true };
}

export async function deleteAccount(_: Result | null, form: FormData): Promise<Result> {
  const me = await getViewer();
  if (!me) return SIGN_IN;
  if (!(await allow("password", me.id, 8, 900))) return SLOW;
  try {
    await auth.api.verifyPassword({ body: { password: text(form, "password").slice(0, 128) }, headers: await sessionHeaders() });
  } catch {
    return fail("That password isn't right.", "password");
  }
  const mine = await db.select({ url: photos.url, thumbUrl: photos.thumbUrl }).from(photos).where(eq(photos.ownerId, me.id));
  await auth.api.signOut({ headers: await sessionHeaders() }).catch(() => {});
  await note("account.deleted", me.id);
  await tellUnwatched(me.id);
  await db.delete(user).where(eq(user.id, me.id));
  await discard(mine);
  redirect("/?bye=1");
}
