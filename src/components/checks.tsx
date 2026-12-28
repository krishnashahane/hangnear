"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { askCheck, decideCheck, dropCheck } from "@/lib/check-actions";
import { attempt } from "@/lib/online";
import type { Person } from "@/lib/types";
import { Empty } from "./cards";
import { Icon } from "./icons";
import { useDo } from "./people";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { useT } from "@/i18n/client";

type Kind = "host" | "place" | "women" | "students";
type Mine = { id: string; kind: Kind; placeId: string; placeName: string; state: "open" | "yes" | "no" };
type Row = Mine & { note: string; person: Person };

const TEXT: Record<Kind, { name: string; about: string; how: string }> = {
  host: { name: "Checked host", about: "A badge next to your name, and your name on your public events.", how: "Links to your page, club or past events, so we can see it's you." },
  women: { name: "Women-only events", about: "Join and post events for women.", how: "A public profile of yours, or a member we already checked who knows you." },
  students: { name: "Students-only events", about: "Join and post events for students. Lasts a year.", how: "Your college and course, and a public page or society we can look at." },
  place: { name: "Your place", about: "Your name on its page, and its events marked as posted by the venue.", how: "Your role, and the place's own website or page that shows you run it." },
};

/** Sends what someone wants checked. Documents are turned away on purpose: we don't want to hold them. */
export function AskCheck({ kind, placeId = "", open, onClose }: { kind: Kind; placeId?: string; open: boolean; onClose: () => void }) {
  const t = useT();
  const { say } = useStore();
  const [bad, setBad] = useState(""), [busy, start] = useTransition();
  return (
    <Dialog open={open} onClose={onClose} title={t("Ask to be checked")}>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); const note = String(new FormData(ev.currentTarget).get("note") ?? ""); start(async () => {
        const r = await attempt(askCheck({ kind, placeId, note }));
        if (r.ok) { setBad(""); onClose(); say(r.id === "yes" ? t("Done. Your college address was enough.") : t("Sent. We'll tell you when it's been checked.")); } else setBad(t.known(r.error));
      }); }}>
        <Field label={t("How can we check?")} name="note" error={bad} hint={`${t(TEXT[kind].how)} ${t("Never send ID cards or documents. What you write is erased once we decide.")}`}>{(p) => <textarea {...p} maxLength={500} required={kind !== "students"} />}</Field>
        <button className="btn wide" disabled={busy}>{t("Send")}</button>
      </form>
    </Dialog>
  );
}

const STATE = { open: "Being checked", yes: "Checked", no: "Not this time" } as const;
export function VerifyView({ mine, host }: { mine: Mine[]; host: boolean }) {
  const t = useT();
  const { busy, act } = useDo();
  const [ask, setAsk] = useState<Kind | null>(null);
  const places = mine.filter((c) => c.kind === "place");
  return (
    <div className="narrow">
      <Link href="/account" className="link back"><Icon name="left" size={18} />{t("Your account")}</Link>
      <h1 className="page-title">{t("Get checked")}</h1>
      <p className="hint">{t("A person looks at every request. What you're checked for is never shown to other members, except the host badge and places you run.")}</p>
      {(["host", "women", "students"] as const).map((k) => { const c = mine.find((x) => x.kind === k), given = c?.state === "yes" || (k === "host" && host); return (
        <div key={k} className="row-card stacked"><span className="row-icon"><Icon name={k === "students" ? "learning" : k === "women" ? "community" : "shield"} size={28} /></span><span><b>{t(TEXT[k].name)}</b><small>{given ? t(STATE.yes) : c && c.state === "open" ? t(STATE.open) : c ? t("We couldn't check that. You can try again.") : t(TEXT[k].about)}</small></span>
          <span className="row-end">{!given && c?.state !== "open" ? <button type="button" className="btn small" onClick={() => setAsk(k)} aria-haspopup="dialog">{t("Ask")}<span className="sr"> {t(TEXT[k].name)}</span></button> : c && <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => dropCheck(c.id), t("Removed"))}>{given ? t("Give up") : t("Take back")}<span className="sr"> {t(TEXT[k].name)}</span></button>}</span></div>); })}
      <section className="shelf"><div className="shelf-head"><h2>{t("Places you run")}</h2></div>
        {places.map((c) => <div key={c.id} className="row-card stacked"><span className="row-icon"><Icon name="pin" size={26} /></span><span><Link href={`/p/${c.placeId}`}><b>{c.placeName}</b></Link><small>{t(STATE[c.state])}</small></span><span className="row-end"><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => dropCheck(c.id), t("Removed"))}>{t("Remove")}<span className="sr"> {c.placeName}</span></button></span></div>)}
        <p className="hint">{t("Run a pub, café or hall? Find it on the map, open its page and tap “I run this place”.")}</p></section>
      <AskCheck kind={ask ?? "host"} open={!!ask} onClose={() => setAsk(null)} />
    </div>
  );
}

/** For the site owner. */
export function ChecksView({ open, given }: { open: Row[]; given: Row[] }) {
  const t = useT();
  const { busy, act } = useDo();
  const about = (c: Row) => t.rich("{0}: {1}", <Link className="link" href={`/u/${c.person.id}`}>{c.person.name}</Link>, <b>{t(TEXT[c.kind].name)}</b>);
  const at = (c: Row) => c.kind === "place" && <> · <Link className="link" href={`/p/${c.placeId}`}>{c.placeName}</Link></>;
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Requests to check")}</h1>
      {!open.length && <Empty title={t("All clear")}><p>{t("When someone asks to be checked, it shows up here.")}</p></Empty>}
      {open.map((c) => <article key={c.id} className="panel"><p>{about(c)}{at(c)}</p><p className="prose">{c.note}</p>
        <div className="pair"><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => decideCheck(c.id, false), t("Turned down"))}>{t("No")}</button><button type="button" className="btn small" disabled={busy} onClick={() => act(() => decideCheck(c.id, true), t("Marked as checked"))}>{t("Yes, checked")}</button></div></article>)}
      {given.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Checked")}</h2></div><ul className="plain-list">{given.map((c) => <li key={c.id} className="row-card"><span className="row-icon"><Icon name="shield" size={26} /></span><span>{about(c)}{at(c)}</span><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => decideCheck(c.id, false), t("Taken back"))}>{t("Take back")}<span className="sr"> {c.person.name}</span></button></li>)}</ul></section>}
    </div>
  );
}
