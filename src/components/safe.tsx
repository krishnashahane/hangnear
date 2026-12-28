"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/online";
import { imHome, moreTime, startSafe } from "@/lib/safe-actions";
import { clock, dayOf, relativeDay, toLocal } from "@/lib/time";
import type { Person, SafeTrip } from "@/lib/types";
import { Icon } from "./icons";
import { PersonRow, useDo } from "./people";
import { useStore } from "./store";
import { Field } from "./ui";
import { useT } from "@/i18n/client";

/** One friend is told if you don't say you're home. No location is asked for or kept. */
export function HomeSafeView({ mine, watching, friends, what, due }: { mine: SafeTrip | null; watching: SafeTrip[]; friends: Person[]; what: string; /** On the clock of the place being explored. */ due: string }) {
  const t = useT();
  const { now, area, say } = useStore();
  const { busy, act } = useDo();
  const [sending, start] = useTransition();
  const [bad, setBad] = useState<{ field?: string; error: string } | null>(null);
  const by = (x: SafeTrip) => `${relativeDay(dayOf(x.dueAt, x.tz), dayOf(now, x.tz), t)}, ${clock(x.dueAt, x.tz)}`;
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Home safe")}</h1>
      {mine ? <section className="panel" aria-label={t("Home safe")}>
        <p><b>{mine.what}</b><br />{t("Home by {0}. {1} is told if you don't say you're back.", by(mine), mine.person.name)}</p>
        {mine.late && <p className="notice" role="status">{t("You're past your time, so we told {0}.", mine.person.name)}</p>}
        <div className="pair"><button type="button" className="btn sun" disabled={busy} onClick={() => act(() => imHome(mine.id), t("Good. We told {0}.", mine.person.name))}>{t("I'm home")}</button><button type="button" className="btn light" disabled={busy} onClick={() => act(() => moreTime(mine.id), t("30 more minutes"))}>{t("30 more minutes")}</button></div>
      </section> : friends.length ? <>
        <p className="hint">{t("Pick one friend you trust and when you'll be home. If you don't say you're back, we tell them.")}</p>
        <form className="form" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget), at = String(f.get("dueAt")); start(async () => {
          // The form shows the clock of the place being explored; the server is told the exact moment.
          const { fromLocal } = await import("@/lib/time"), r = await attempt(startSafe({ friendId: String(f.get("friendId")), what: String(f.get("what") ?? ""), dueAt: at ? fromLocal(at, area.tz).toISOString() : "" }));
          if (r.ok) { setBad(null); say(t("Your friend knows. Have fun!")); } else { setBad(r); say(t.known(r.error)); }
        }); }}>
          <Field label={t("Where are you going?")} name="what" error={bad?.field === "what" && t.known(bad.error)}>{(p) => <input {...p} required maxLength={80} defaultValue={what} />}</Field>
          <Field label={t("Home by")} name="dueAt" error={bad?.field === "dueAt" && t.known(bad.error)} hint={t("Local time in {0}.", area.name)}>{(p) => <input {...p} type="datetime-local" required defaultValue={due} min={toLocal(new Date(now), area.tz)} />}</Field>
          <Field label={t("Who should we tell?")} name="friendId">{(p) => <select {...p} required defaultValue=""><option value="" disabled>{t("Pick a friend")}</option>{friends.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>}</Field>
          {bad && !["what", "dueAt"].includes(bad.field ?? "") && <p className="error" role="alert">{t.known(bad.error)}</p>}
          <button className="btn wide" disabled={sending}>{t("Start")}</button>
        </form></> : <><p>{t("Add a friend first, so there's someone we can tell.")}</p><Link className="btn wide" href="/friends">{t("Find friends")}</Link></>}
      <p className="notice"><b>{t("This isn't an emergency service.")}</b> {t("Your friend is told by a notification in hangnear, about 10 to 30 minutes after your time and sometimes later. Ask them to turn on reminders. In danger, call your local emergency number (112 in India).")}</p>
      {watching.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Friends counting on you")}</h2></div><ul className="plain-list">{watching.map((w) => <PersonRow key={w.id} person={w.person} note={w.home ? t("Is home") : w.late ? t("Hasn't said they're home. Call them now.") : t("{0}. Home by {1}.", w.what, by(w))}><Icon name={w.home ? "check" : w.late ? "bell" : "shield"} size={24} /></PersonRow>)}</ul></section>}
    </div>
  );
}
