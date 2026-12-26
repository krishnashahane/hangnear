import "server-only";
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
import { mailOn, sendChanged, sendConfirm, sendReset } from "./mail";

/** Whole seconds until this account can sign in again. */
export async function lockedFor(by: { id: string } | { email: string }) {
  const [u] = await db.select({ until: schema.user.lockedUntil }).from(schema.user).where("id" in by ? eq(schema.user.id, by.id) : eq(schema.user.email, by.email));
  return Math.max(0, Math.ceil(((u?.until?.getTime() ?? 0) - Date.now()) / 1000));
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
    enabled: true, minPasswordLength: 10, maxPasswordLength: 128, resetPasswordTokenExpiresIn: 30 * 60, revokeSessionsOnPasswordReset: true,
    // Sent after the answer, so how long the page takes never shows whether an account exists.
    sendResetPassword: async ({ user, token }) => { after(() => sendReset(user.email, token)); },
    onPasswordReset: async ({ user }) => { after(() => sendChanged(user.email)); },
  },
  emailVerification: { sendOnSignUp: mailOn, expiresIn: 24 * 3600, sendVerificationEmail: async ({ user, token }) => { after(() => sendConfirm(user.email, token)); } },
  user: { additionalFields: { role: { type: "string", input: false, defaultValue: "member" } } },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
  // Every way of signing in creates a session, so this is the one place a lock has to be checked.
  databaseHooks: { session: { create: { before: async (s) => { if (await lockedFor({ id: s.userId })) throw new APIError("FORBIDDEN", { code: "LOCKED", message: "Locked" }); } } } },
  advanced: { cookiePrefix: "hangnear", ipAddress: { disableIpTracking: true } },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});

/** Once email works, posting, messaging and asking people to be friends need a confirmed address. */
export const mustConfirm = (me: Viewer) => mailOn && !me.confirmed;

/** Reads cookies as they stand now, including any just set by a sign-in or password change in this same request. */
export const sessionHeaders = async () => new Headers({ cookie: (await cookies()).toString() });

export type Viewer = { id: string; name: string; email: string; owner: boolean; confirmed: boolean };

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const s = await auth.api.getSession({ headers: await sessionHeaders() });
  if (!s) return null;
  return { id: s.user.id, name: s.user.name, email: s.user.email, owner: s.user.role === "owner", confirmed: s.user.emailVerified };
});
