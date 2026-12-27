import "server-only";
import { notFound, redirect } from "next/navigation";
import { note } from "./audit";
import { getViewer, type Viewer } from "./auth";
import { needViewer } from "./guard";
import { type Ability, decide, type Role, type Verdict } from "./policy";
import { allow } from "./limit";
import type { Result } from "./types";
import { count, lockdown } from "./watch";

type About = { ownerId?: string | null; role?: Role };
const SAY = {
  role: "You don't have access to that.", self: "Someone else has to decide this one, because it's about you.", lockdown: "hangnear is paused right now.",
  mfa: "Turn on two-step sign-in in your account first.", stale: "For your safety, sign out and in again, then do this within half an hour.",
} as const;

async function ask(ability: Ability, about?: About): Promise<{ me: Viewer | null; verdict: Verdict }> {
  const me = await getViewer(), verdict = decide(me, ability, { at: Date.now(), lockdown: await lockdown(), about });
  // Log lines can never be deleted, so nobody gets to add them without end. The hourly count still sees every try.
  if (!verdict.ok) { await count("denied"); if (me && await allow("denied-note", me.id, 5, 3600)) await note("denied", me.id, { ability, why: verdict.why }); }
  return { me, verdict };
}
/** For actions: the person, or the refusal to send back. Every privileged change goes through here. */
export async function allowed(ability: Ability, about?: About): Promise<{ me: Viewer; no: null } | { me: null; no: Result }> {
  const { me, verdict } = await ask(ability, about);
  return verdict.ok ? { me: me!, no: null } : { me: null, no: { ok: false, error: SAY[verdict.why] } };
}
/** For pages. People without the role see an ordinary "not found", so the page isn't advertised. Guests are asked to sign in, as on every private page. */
export async function needAbility(ability: Ability) {
  await needViewer();
  const { me, verdict } = await ask(ability);
  if (verdict.ok) return me!;
  if (verdict.why === "mfa" || verdict.why === "stale") redirect("/account?secure=1");
  notFound();
}
