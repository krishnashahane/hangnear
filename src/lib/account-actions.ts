"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { photos, user } from "@/db/schema";
import { auth, getViewer, lockedFor, sessionHeaders } from "./auth";
import { address, allow } from "./limit";
import { mailOn } from "./mail";
import { lockIfBad } from "./lock";
import { discard } from "./photos";
import type { Result } from "./types";
import { emailField, firstIssue, nameField, newPassword, safeNext, signInInput, signUpInput } from "./validate";

const fail = (error: string, field?: string): Result => ({ ok: false, error, field });
const SLOW = fail("Too many tries. Please wait a few minutes.");
const SIGN_IN = fail("Please sign in first.");
const text = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : ""; };

export async function signUp(_: Result | null, form: FormData): Promise<Result> {
  const v = signUpInput.safeParse({ name: text(form, "name"), email: text(form, "email"), password: text(form, "password") });
  if (!v.success) return firstIssue(v.error);
  if (!(await allow("signup", await address(), 8, 3600))) return SLOW;
  try {
    await auth.api.signUpEmail({ body: v.data, headers: await sessionHeaders() });
  } catch {
    return fail("We couldn't create that account. If you already have one, sign in instead.");
  }
  redirect(safeNext(form.get("next")));
}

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
  try {
    await auth.api.signInEmail({ body: v.data, headers: await sessionHeaders() });
  } catch (e) {
    // Only reached with the right password, so it tells a stranger nothing.
    if ((e as { body?: { code?: string } }).body?.code === "LOCKED") return fail(`Your account is locked for using a word that isn't allowed. Try again in ${await lockedFor({ email: v.data.email })} seconds.`);
    return fail("That email and password don't match.");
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
    await auth.api.changePassword({
      body: { currentPassword: text(form, "current").slice(0, 128), newPassword: next.data, revokeOtherSessions: true },
      headers: await sessionHeaders(),
    });
  } catch {
    return fail("Your current password isn't right.", "current");
  }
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
  await db.delete(user).where(eq(user.id, me.id));
  await discard(mine);
  redirect("/?bye=1");
}
