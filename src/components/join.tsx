"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { setInterest } from "@/lib/event-actions";
import { setGoing } from "@/lib/going-actions";
import { attempt } from "@/lib/online";
import { setFollow } from "@/lib/people-actions";
import type { FollowKind } from "@/lib/types";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { useT } from "@/i18n/client";
import type { T } from "@/i18n/say";

/** Something a guest tapped that needs an account. */
export type Want = { do: "save" | "going" | "report" | "down"; id: string } | { do: "follow"; kind: FollowKind; target: string } | { do: "open"; path: string };

type Follow = Extract<Want, { do: "follow" }>;

/** Pages that need an account. The server checks this itself; here it only decides when to ask. */
export const PRIVATE = /^\/(post|account|notices|friends|vote|plans|crews|home-safe|split|verify|checks|your-events|security|reports|u)(\/|\?|$)|^\/e\/[^/]+\/(chat|guests|door)/;

/*
 * What to finish after signing up waits in this tab only, for half an hour. It is never put in a web address,
 * so a link from someone else can't make a new member save, join or follow anything.
 */
const KEY = "hangnear-want", MINUTES = 30;
const isPath = (v: unknown): v is string => typeof v === "string" && /^\/(?![/\\])/.test(v) && v.length < 300;
const isId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);
function keep(w: Want) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...w, at: Date.now() })); } catch { /* private window: they can tap again */ } }
function take(): Want | null {
  try {
    const w = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as (Record<string, unknown> & { at: number }) | null;
    sessionStorage.removeItem(KEY);
    if (!w || !(Date.now() - w.at < MINUTES * 60_000)) return null;
    if (w.do === "open") return isPath(w.path) ? { do: "open", path: w.path } : null;
    if (w.do === "follow") return ["host", "place", "city"].includes(w.kind as string) && isId(w.target) ? { do: "follow", kind: w.kind as FollowKind, target: w.target } : null;
    return ["save", "going", "report", "down"].includes(w.do as string) && isId(w.id) ? { do: w.do as "save", id: w.id } : null;
  } catch { return null; }
}

const title = (w: Want, t: T) => ({
  save: () => t("Sign up to save this"), going: () => t("Sign up to say you're going"), report: () => t("Sign up to report this"), down: () => t("Sign up to ask a friend along"), follow: () => t("Sign up to follow this"), open: () => t("Sign up to carry on"),
})[w.do]();

/** Asks a guest to sign up or sign in, then finishes what they tapped once they're back. */
export function JoinDialog() {
  const t = useT(), path = usePathname(), router = useRouter();
  const { me, wanted, need, setResume, say } = useStore();
  const finish = useEffectEvent(async () => {
    const w = take();
    if (!w) return;
    if (w.do === "open") { if (w.path !== location.pathname + location.search) router.push(w.path); return; }
    if (w.do === "report" || w.do === "down") { setResume(w); return; }
    if (w.do === "going") {
      const r = await attempt(setGoing(w.id, true)) as Awaited<ReturnType<typeof setGoing>>;
      say(!r.ok ? t.known(r.error) : r.state === "waiting" ? t("It's full, so you're on the waitlist") : t("You're going!"));
      return;
    }
    const r = await attempt(w.do === "save" ? setInterest(w.id, true) : setFollow((w as Follow).kind, (w as Follow).target, true));
    say(!r.ok ? t.known(r.error) : w.do === "save" ? t("Saved") : t("Following"));
  });
  const id = me?.id;
  useEffect(() => { if (id) void finish(); }, [id]);
  if (me) return null;
  const next = encodeURIComponent(wanted?.do === "open" ? wanted.path : path);
  const go = () => { if (wanted) keep(wanted); need(null); };
  return (
    <Dialog open={!!wanted} onClose={() => need(null)} title={wanted ? title(wanted, t) : ""}>
      <p>{t("It's free. We'll finish this for you as soon as you're in.")}</p>
      <div className="join-pick">
        <Link className="btn sun wide" href={`/signup?next=${next}`} onClick={go}>{t("Sign up")}</Link>
        <Link className="btn light wide" href={`/signin?next=${next}`} onClick={go}>{t("I have an account")}</Link>
      </div>
      <p className="hint">{t("You can keep looking around without one.")}</p>
    </Dialog>
  );
}
