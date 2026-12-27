"use client";

import { useActionState, useTransition } from "react";
import { attempt } from "@/lib/online";
import { setWeekly, stopByLink } from "@/lib/weekly-actions";
import { Icon } from "./icons";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

/** Opening the link changes nothing, because mail scanners open links too. */
export function StopWeekly({ token }: { token: string }) {
  const t = useT(), [done, act, busy] = useActionState(stopByLink, null);
  if (done?.ok) return <p className="notice" role="status">{t("Done. You won't get the weekend email any more.")}</p>;
  return <form className="form" action={act}><input type="hidden" name="token" value={token} />{done && !done.ok && <p className="error" role="alert">{t.known(done.error)}</p>}<button className="btn wide" disabled={busy}>{t("Stop the email")}</button></form>;
}

export function WeeklyChoice({ town }: { /** Where it's on for, or null when it's off. */ town: string | null }) {
  const t = useT(), { area, say } = useStore(), [busy, start] = useTransition();
  return (
    <label className="row-card"><span className="row-icon"><Icon name="bell" size={26} /></span><span><b>{t("Weekend email")}</b><small>{town ? t("Every Thursday, for {0}", town) : t("The best of what's on, every Thursday. For {0}.", area.name)}</small></span>
      <input type="checkbox" className="tick" checked={town !== null} disabled={busy} onChange={(e) => { const on = e.target.checked; start(async () => { const r = await attempt(setWeekly(on)); say(r.ok ? t("Saved") : t.known(r.error)); }); }} /></label>
  );
}
