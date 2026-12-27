"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { digests } from "@/db/schema";
import { currentLang } from "@/i18n/server";
import { getViewer, mustConfirm } from "./auth";
import { allow } from "./limit";
import { mailOn } from "./mail";
import type { Result } from "./types";
import { stopWeekly, whose } from "./weekly";
import { areaAt, currentArea } from "./world";

const fail = (error: string): Result => ({ ok: false, error });

/** For the town being explored right now. */
export async function setWeekly(on: boolean): Promise<Result> {
  const me = await getViewer();
  if (!me) return fail("Please sign in first.");
  if (typeof on !== "boolean") return fail("Try that again.");
  if (!(await allow("weekly", me.id, 30, 3600))) return fail("That's a lot at once. Please wait a little.");
  if (!on) await stopWeekly(me.id);
  else {
    if (!mailOn) return fail("Emails aren't set up yet.");
    if (mustConfirm(me)) return fail("Confirm your email first. You can get a new link in your account.");
    const here = await currentArea(), town = here.id.startsWith("c") ? here : await areaAt(here.lat, here.lng);
    if (!town.id.startsWith("c")) return fail("Choose a town or city first.");
    const row = { areaId: town.id, lang: await currentLang() };
    await db.insert(digests).values({ userId: me.id, ...row }).onConflictDoUpdate({ target: digests.userId, set: row });
  }
  revalidatePath("/account");
  return { ok: true };
}
/** From the link in the email, without signing in. */
export async function stopByLink(_: Result | null, form: FormData): Promise<Result> {
  const id = whose(form.get("token"));
  if (!id) return fail("This link doesn't work. You can turn the email off in your account.");
  await stopWeekly(id);
  return { ok: true };
}
