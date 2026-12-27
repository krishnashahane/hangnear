"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { addMemory, rate, removeMemory } from "@/lib/after-actions";
import { attempt } from "@/lib/online";
import { sendPhoto } from "@/lib/send-photo";
import type { Memory, Review, Score } from "@/lib/types";
import { Icon } from "./icons";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

export const Stars = ({ score }: { score: Score }) => { const t = useT(); return <span><Icon name="starred" size={17} style={{ color: "var(--sun)", verticalAlign: "-3px" }} /> {t(score.count === 1 ? "{0} from {1} rating" : "{0} from {1} ratings", score.average.toFixed(1), score.count)}</span>; };

export function Memories({ eventId, list, canAdd, host }: { eventId: string; list: Memory[]; canAdd: boolean; host: boolean }) {
  const t = useT();
  const { say, me } = useStore();
  const [busy, start] = useTransition();
  const picker = useRef<HTMLInputElement>(null);
  const add = (file: File | undefined) => file && start(async () => {
    const up = await sendPhoto(file);
    if (!up.ok) { say(up.error); return; }
    const r = await attempt(addMemory(eventId, up.id));
    say(r.ok ? t("Added") : t.known(r.error));
  });
  // A photo picked before the page finished loading its code would otherwise be lost without a word.
  const early = useEffectEvent(() => { const input = picker.current; if (input?.files?.[0]) { add(input.files[0]); input.value = ""; } });
  useEffect(() => early(), []);
  if (!list.length && !canAdd) return null;
  return (
    <section><h2>{t("Photo memories")}</h2>
      <ul className="photos">
        {list.map((m) => <li key={m.id}><a href={m.url} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={m.thumb} alt={t("Photo by {0}", m.by.name)} width={320} height={320} loading="lazy" /></a>
          {(m.mine || host || me?.owner) && <button type="button" disabled={busy} aria-label={t("Remove photo by {0}", m.by.name)} onClick={() => start(async () => { const r = await attempt(removeMemory(m.id)); say(r.ok ? t("Removed") : t.known(r.error)); })}><Icon name="trash" size={17} /></button>}</li>)}
        {canAdd && <li><label className="add"><span><Icon name="camera" size={26} /><br />{busy ? t("Adding…") : t("Add photo")}</span><input ref={picker} type="file" accept="image/jpeg,image/png,image/webp,image/heic" disabled={busy} onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }} /></label></li>}
      </ul>
      {canAdd && <p className="hint">{t("Only people who were there can add photos. Everyone on hangnear can see them, so ask before posting someone's face.")}</p>}
    </section>
  );
}

export function RateCard({ eventId, host, mine }: { eventId: string; host: string; mine: { stars: number; body: string } | null }) {
  const t = useT();
  const { say } = useStore();
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [busy, start] = useTransition();
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await attempt(rate({ eventId, stars, body })); say(r.ok ? t("Thanks for rating") : t.known(r.error)); }); }}>
      <h2>{t("How was it?")}</h2>
      <fieldset className="stars"><legend className="sr">{t("Stars")}</legend>{[1, 2, 3, 4, 5].map((n) => <label key={n} data-on={n <= stars}><input type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)} /><Icon name="starred" size={30} /><span className="sr">{n} {n === 1 ? "star" : "stars"}</span></label>)}</fieldset>
      <div className="field"><label htmlFor="rate-text">{t("Anything to add? (optional)")}</label><textarea id="rate-text" value={body} maxLength={300} onChange={(e) => setBody(e.target.value)} /></div>
      <p className="hint">{t("Shown with your name on {0}'s profile.", host)}</p>
      <button className="btn wide" disabled={busy || !stars}>{mine ? t("Update rating") : t("Send rating")}</button>
    </form>
  );
}

export const Reviews = ({ list }: { list: Review[] }) => { const t = useT(); return list.length > 0 && (
  <section className="shelf"><div className="shelf-head"><h2>{t("Ratings")}</h2></div>{list.map((r) => <article key={r.id} className="panel"><p><b>{r.by}</b> <span aria-hidden="true">{"★".repeat(r.stars)}</span><span className="sr">{t("{0} of 5 stars", r.stars)}</span></p>{r.body && <p className="prose">{r.body}</p>}</article>)}</section>); };
