import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { secret, SITE } from "./env";
import { hasMfa } from "./mfa";
import { hashPassword, verifyPassword } from "./password";
import type { Role, Who } from "./policy";
import { lockdown } from "./watch";
import { mailOn, sendChanged, sendConfirm, sendReset } from "./mail";

/** Whole seconds until this account can sign in again. */
export async function lockedFor(by: { id: string } | { email: string }) {
  const [u] = await db.select({ until: schema.user.lockedUntil }).from(schema.user).where("id" in by ? eq(schema.user.id, by.id) : eq(schema.user.email, by.email));
  return Math.max(0, Math.ceil(((u?.until?.getTime() ?? 0) - Date.now()) / 1000));
}

/** Whose second step has just been checked, for the length of one request. */
const proven = new AsyncLocalStorage<string>();
export const withProof = <T,>(userId: string, f: () => Promise<T>) => proven.run(userId, f);

/** Every way of signing in creates a session, so this is the one gate. A path that forgets the second step is refused, not let through. */
async function gate(userId: string) {
  const no = (code: string) => { throw new APIError("FORBIDDEN", { code, message: "Refused" }); };
  if (await lockedFor({ id: userId })) no("LOCKED");
  if (await lockdown()) { const [u] = await db.select({ role: schema.user.role }).from(schema.user).where(eq(schema.user.id, userId)); if (u?.role !== "owner") no("PAUSED"); }
  if (proven.getStore() !== userId && await hasMfa(userId)) no("MFA");
}

/**
 * Better Auth is only ever called from server actions. Its HTTP endpoints are
 * deliberately not mounted, so there is no second way in past our rate limits.
 */
export const auth = betterAuth({
  baseURL: SITE,
  secret: secret(),
  trustedOrigins: [SITE],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    password: { hash: hashPassword, verify: verifyPassword },
    enabled: true, minPasswordLength: 10, maxPasswordLength: 128, resetPasswordTokenExpiresIn: 30 * 60, revokeSessionsOnPasswordReset: true,
    // Sent after the answer, so how long the page takes never shows whether an account exists.
    sendResetPassword: async ({ user, token }) => { after(() => sendReset(user.email, token)); },
    onPasswordReset: async ({ user }) => { after(() => sendChanged(user.email)); },
  },
  emailVerification: { sendOnSignUp: mailOn, expiresIn: 24 * 3600, sendVerificationEmail: async ({ user, token }) => { after(() => sendConfirm(user.email, token)); } },
  user: { additionalFields: { role: { type: "string", input: false, defaultValue: "member" } } },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
  databaseHooks: { session: { create: { before: async (s) => gate(s.userId) } } },
  advanced: { cookiePrefix: "hangnear", ipAddress: { disableIpTracking: true } },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});

/** Once email works, posting, messaging and asking people to be friends need a confirmed address. */
export const mustConfirm = (me: Viewer) => mailOn && !me.confirmed;

/** Reads cookies as they stand now, including any just set by a sign-in or password change in this same request. */
export const sessionHeaders = async () => new Headers({ cookie: (await cookies()).toString() });

export type Viewer = Who & { name: string; email: string; owner: boolean; session: string };

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const s = await auth.api.getSession({ headers: await sessionHeaders() });
  if (!s) return null;
  const role = s.user.role as Role;
  return { id: s.user.id, name: s.user.name, email: s.user.email, role, owner: role === "owner", confirmed: s.user.emailVerified, mfa: await hasMfa(s.user.id), since: s.session.createdAt.getTime(), session: s.session.id };
});
