"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { categoryById, cityById } from "@/lib/catalog";
import { closeReport, reviewEvent } from "@/lib/event-actions";
import { directions } from "@/lib/geo";
import { whenRange } from "@/lib/time";
import type { MyEvent, Result } from "@/lib/types";
import { Empty, rupees } from "./cards";
import { useStore } from "./store";
import { attempt } from "@/lib/online";

type Waiting = MyEvent & { updatedAt: string };
type Report = { id: string; reason: string; details: string; eventId: string; title: string; status: string };

export function ReviewView({ queue, reports }: { queue: Waiting[]; reports: Report[] }) {
  const { say } = useStore();
  const [busy, start] = useTransition();
  const run = (f: () => Promise<Result>, done: string) => start(async () => { const r = await attempt(f()); say(r.ok ? done : r.error); });
  return (
    <div className="narrow">
      <h1 className="page-title">Review queue</h1>
      {!queue.length && !reports.length && <Empty title="All clear"><p>New events and reports will show up here.</p></Empty>}
      {queue.map((e) => <Item key={e.id + e.updatedAt} e={e} busy={busy} decide={(decision, note) => run(() => reviewEvent({ eventId: e.id, updatedAt: e.updatedAt, decision, note }), decision === "approved" ? "Approved and public" : "Turned down")} />)}
      {reports.length > 0 && <section className="shelf"><div className="shelf-head"><h2>Reports</h2></div>{reports.map((r) => (
        <div key={r.id} className="panel"><p><b>{r.reason}</b> on <Link className="link" href={`/e/${r.eventId}`}>{r.title}</Link></p>{r.details && <p className="prose">{r.details}</p>}
          <div className="pair"><button type="button" className="btn small light" disabled={busy} onClick={() => run(() => closeReport(r.id, false), "Report closed")}>Leave it up</button><button type="button" className="btn small bad" disabled={busy} onClick={() => run(() => closeReport(r.id, true), "Event taken down")}>Take it down</button></div></div>
      ))}</section>}
    </div>
  );
}

function Item({ e, busy, decide }: { e: Waiting; busy: boolean; decide: (d: "approved" | "rejected", note: string) => void }) {
  const { today } = useStore();
  const [note, setNote] = useState("");
  return (
    <article className="panel review">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={e.photo} alt={`Photo for ${e.title}`} />
      <h2>{e.title}</h2>
      <dl><dt>Who</dt><dd>{e.host}</dd><dt>When</dt><dd>{whenRange(e.startsAt, e.endsAt, today)}</dd><dt>Where</dt><dd><a className="link" href={directions(e)} target="_blank" rel="noopener noreferrer">{e.venue}</a>, {e.address}{!e.address.includes(cityById(e.city)!.name) && `, ${cityById(e.city)!.name}`}</dd><dt>What</dt><dd>{categoryById(e.category).name}, {rupees(e.price)}</dd>{e.link && <><dt>Link</dt><dd><a className="link" href={e.link} target="_blank" rel="noopener noreferrer nofollow">{e.link}</a></dd></>}</dl>
      <p className="prose">{e.details}</p>
      <div className="field"><label htmlFor={`note-${e.id}`}>Reason, if you turn it down</label><input id={`note-${e.id}`} value={note} maxLength={300} onChange={(x) => setNote(x.target.value)} /></div>
      <div className="pair"><button type="button" className="btn light" disabled={busy} onClick={() => decide("rejected", note)}>Turn down</button><button type="button" className="btn" disabled={busy} onClick={() => decide("approved", "")}>Approve</button></div>
    </article>
  );
}
