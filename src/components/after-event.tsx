"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { addMemory, rate, removeMemory } from "@/lib/after-actions";
import { attempt } from "@/lib/online";
import { sendPhoto } from "@/lib/send-photo";
import type { Memory, Review, Score } from "@/lib/types";
import { Icon } from "./icons";
import { useStore } from "./store";

export const Stars = ({ score }: { score: Score }) => <span><Icon name="starred" size={17} style={{ color: "var(--sun)", verticalAlign: "-3px" }} /> {score.average.toFixed(1)} from {score.count} {score.count === 1 ? "rating" : "ratings"}</span>;

export function Memories({ eventId, list, canAdd, host }: { eventId: string; list: Memory[]; canAdd: boolean; host: boolean }) {
  const { say, me } = useStore();
  const [busy, start] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const add = (file: File | undefined) => file && start(async () => {
    const up = await sendPhoto(file);
    if (!up.ok) { say(up.error); return; }
    const r = await attempt(addMemory(eventId, up.id));
    say(r.ok ? "Added" : r.error);
  });
  // A photo picked before the page finished loading its code would otherwise be lost without a word.
  const early = useEffectEvent(() => { const input = picker.current; if (input?.files?.[0]) { add(input.files[0]); input.value = ""; } });
  useEffect(() => early(), []);
  if (!list.length && !canAdd) return null;
  return (
    <section><h2>Photo memories</h2>
      <ul className="photos">
        {list.map((m) => <li key={m.id}><a href={m.url} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={m.thumb} alt={`Photo by ${m.by.name}`} width={320} height={320} loading="lazy" /></a>
          {(m.mine || host || me?.owner) && <button type="button" disabled={busy} aria-label={`Remove photo by ${m.by.name}`} onClick={() => start(async () => { const r = await attempt(removeMemory(m.id)); say(r.ok ? "Removed" : r.error); })}><Icon name="trash" size={17} /></button>}</li>)}
        {canAdd && <li><label className="add"><span><Icon name="camera" size={26} /><br />{busy ? "Adding…" : "Add photo"}</span><input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,image/heic" disabled={busy} onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }} /></label></li>}
      </ul>
      {canAdd && <p className="hint">Only people who were there can add photos. Everyone on hangnear can see them, so ask before posting someone&apos;s face.</p>}
    </section>
  );
}

export function RateCard({ eventId, host, mine }: { eventId: string; host: string; mine: { stars: number; body: string } | null }) {
  const { say } = useStore();
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [busy, start] = useTransition();
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await attempt(rate({ eventId, stars, body })); say(r.ok ? "Thanks for rating" : r.error); }); }}>
      <h2>How was it?</h2>
      <fieldset className="stars"><legend className="sr">Stars</legend>{[1, 2, 3, 4, 5].map((n) => <label key={n} data-on={n <= stars}><input type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)} /><Icon name="starred" size={30} /><span className="sr">{n} {n === 1 ? "star" : "stars"}</span></label>)}</fieldset>
      <div className="field"><label htmlFor="rate-text">Anything to add? (optional)</label><textarea id="rate-text" value={body} maxLength={300} onChange={(e) => setBody(e.target.value)} /></div>
      <p className="hint">Shown with your name on {host}&apos;s profile.</p>
      <button className="btn wide" disabled={busy || !stars}>{mine ? "Update rating" : "Send rating"}</button>
    </form>
  );
}

export const Reviews = ({ list }: { list: Review[] }) => list.length > 0 && (
  <section className="shelf"><div className="shelf-head"><h2>Ratings</h2></div>{list.map((r) => <article key={r.id} className="panel"><p><b>{r.by}</b> <span aria-hidden="true">{"★".repeat(r.stars)}</span><span className="sr">{r.stars} of 5 stars</span></p>{r.body && <p className="prose">{r.body}</p>}</article>)}</section>);
