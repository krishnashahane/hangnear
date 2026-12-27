"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/online";
import type { PollPage } from "@/lib/together";
import { closePoll, setFreeTonight, startPoll, vote } from "@/lib/together-actions";
import { dayOf, when } from "@/lib/time";
import type { EventItem, Person } from "@/lib/types";
import { EventCard } from "./cards";
import { useShare } from "./hero";
import { Icon } from "./icons";
import { PersonRow } from "./people";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { useT } from "@/i18n/client";

export function FreeTonight({ on, friends }: { on: boolean; friends: Person[] }) {
  const t = useT();
  const { say } = useStore();
  const [busy, start] = useTransition();
  return (
    <section className="shelf"><div className="shelf-head"><h2>{t("Free tonight?")}</h2></div>
      <div className="row-card stacked"><span className="row-icon"><Icon name="flame" size={28} /></span>
        <span><b>{on ? t("Your friends can see you're free") : t("Tell your friends you're free")}</b><small>{t("Only friends see it, and it ends by itself tonight.")}</small></span>
        <span className="row-end"><button type="button" className={`btn small ${on ? "light" : ""}`} aria-pressed={on} disabled={busy} onClick={() => start(async () => { const r = await attempt(setFreeTonight(!on)); say(r.ok ? (on ? t("You're no longer shown as free") : t("Your friends know")) : t.known(r.error)); })}>{on ? t("Not any more") : t("I'm free")}</button></span></div>
      {friends.length > 0 && <ul className="plain-list">{friends.map((p) => <PersonRow key={p.id} person={p} note={t("Free tonight")} />)}</ul>}
    </section>
  );
}

export function PollMaker({ events, first, polls }: { events: EventItem[]; first: string | null; polls: { id: string; title: string; closed: boolean; people: number }[] }) {
  const t = useT();
  const { now, say } = useStore();
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(first ? [first] : []);
  const [busy, start] = useTransition();
  const [error, setError] = useState<{ field?: string; error: string } | null>(null);
  const flip = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Pick something together")}</h1>
      <p className="hint">{t("Choose a few events and send your friends the link. Everyone says which ones suit them.")}</p>
      {polls.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Your votes")}</h2></div><ul className="plain-list">{polls.map((p) => <li key={p.id}><Link href={`/vote/${p.id}`} className="row-card"><span className="row-icon"><Icon name="check" size={26} /></span><span><b>{p.title}</b><small>{p.closed ? t("Finished") : t(p.people === 1 ? "{0} person has voted" : "{0} people have voted", p.people)}</small></span><Icon name="right" /></Link></li>)}</ul></section>}
      {events.length < 2 ? <p className="notice">{t("There need to be at least 2 upcoming events to vote on. Explore another place, or post one yourself.")}</p> : (
        <form className="form" onSubmit={(ev) => { ev.preventDefault(); const title = String(new FormData(ev.currentTarget).get("title") ?? ""); start(async () => {
          const r = await attempt(startPoll({ title, events: picked }));
          if (r.ok) router.push(`/vote/${r.id}`); else { setError(r); say(t.known(r.error)); }
        }); }}>
          <Field label={t("What are you planning?")} name="title" error={error?.field === "title" && t.known(error.error)}>{(p) => <input {...p} type="text" maxLength={80} required placeholder={t("Saturday with friends")} />}</Field>
          <fieldset className="poll-pick"><legend>{t("Pick 2 to 8 events")}</legend>{events.map((e) => <label key={e.id} className="row-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.thumb} alt="" width={56} height={56} loading="lazy" /><span><b>{e.title}</b><small>{when(e, dayOf(now, e.tz), t)} · {e.venue}</small></span>
            <input type="checkbox" className="tick" checked={picked.includes(e.id)} disabled={!picked.includes(e.id) && picked.length >= 8} onChange={() => flip(e.id)} /></label>)}</fieldset>
          <button className="btn wide" disabled={busy || picked.length < 2}>{t("Start the vote")}</button>
        </form>)}
    </div>
  );
}

export function PollView({ poll: p }: { poll: PollPage }) {
  const t = useT();
  const { now, say } = useStore();
  const router = useRouter(), share = useShare();
  const [busy, start] = useTransition();
  const [remove, setRemove] = useState(false);
  const most = Math.max(0, ...p.choices.map((c) => c.voters.length));
  const act = (work: Promise<Awaited<ReturnType<typeof vote>>>, then?: () => void) => start(async () => { const r = await attempt(work); if (r.ok) then?.(); else say(t.known(r.error)); });
  return (
    <div className="narrow">
      <Link href="/vote" className="link back"><Icon name="left" size={18} />{t("Your votes")}</Link>
      <h1 className="page-title">{p.title}</h1>
      <p className="hint">{p.mine ? t("Send the link to your friends. Anyone who has it and an account can vote.") : t("{0} is asking. Say yes to everything that suits you.", p.by.name)} {t("Everyone voting can see each other's names.")}</p>
      {p.closed && <p className="notice" role="status">{t("This vote has finished.")}</p>}
      <div className="wrap"><button type="button" className="btn small sun" onClick={() => share(p.title)}><Icon name="share" size={18} />{t("Share")}</button>
        {p.mine && !p.closed && <button type="button" className="btn small light" disabled={busy} onClick={() => act(closePoll(p.id, "close"))}>{t("Finish the vote")}</button>}
        {p.mine && <button type="button" className="btn small light" onClick={() => setRemove(true)}>{t("Delete")}</button>}</div>
      {!p.choices.length && <p className="notice">{t("These events aren't available any more.")}</p>}
      <ul className="poll">{p.choices.map(({ event: e, voters, mine }) => { const over = Date.parse(e.endsAt) <= now; return (
        <li key={e.id} data-lead={most > 0 && voters.length === most}>
          <EventCard event={e} />
          <div className="poll-row"><span><b>{t(voters.length === 1 ? "{0} vote" : "{0} votes", voters.length)}</b><small>{voters.slice(0, 6).map((v) => v.name).join(", ")}{voters.length > 6 && t(" and {0} more", voters.length - 6)}</small></span>
            {!p.closed && !over && <button type="button" className={`btn small ${mine ? "" : "light"}`} aria-pressed={mine} aria-label={t("Vote for {0}", e.title)} disabled={busy} onClick={() => act(vote(p.id, e.id, !mine))}>{mine && <Icon name="check" size={18} />}{mine ? t("Voted") : t("Vote")}</button>}</div>
        </li>); })}</ul>
      <Dialog open={remove} onClose={() => setRemove(false)} title={t("Delete this vote?")}><p>{t("Everyone's votes go with it. The events stay.")}</p>
        <div className="pair"><button type="button" className="btn light" onClick={() => setRemove(false)}>{t("Keep it")}</button><button type="button" className="btn bad" disabled={busy} onClick={() => act(closePoll(p.id, "delete"), () => router.replace("/vote"))}>{t("Delete")}</button></div></Dialog>
    </div>
  );
}
