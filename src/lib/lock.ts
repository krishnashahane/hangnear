import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { session, user } from "@/db/schema";
import { auth, sessionHeaders } from "./auth";
import { badWord } from "./words";

const LOCK_MS = 2 * 60_000;

/** A word that isn't allowed signs the person out everywhere and locks their account for two minutes. */
export async function lockIfBad(userId: string, ...texts: unknown[]) {
  const word = texts.map((t) => (typeof t === "string" ? badWord(t.slice(0, 3000)) : null)).find(Boolean);
  if (!word) return;
  await db.update(user).set({ lockedUntil: new Date(Date.now() + LOCK_MS) }).where(eq(user.id, userId));
  await auth.api.signOut({ headers: await sessionHeaders() }).catch(() => {}); // also clears the cookie
  await db.delete(session).where(eq(session.userId, userId));
  // Lets the sign-in page say exactly why. A cookie, so nobody can put words there with a link.
  (await cookies()).set("why", word.slice(0, 30), { path: "/signin", maxAge: LOCK_MS / 1000, httpOnly: true, sameSite: "lax", secure: process.env.VERCEL === "1" });
  redirect("/signin?locked=1");
}
