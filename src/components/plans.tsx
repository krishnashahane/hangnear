"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { attempt } from "@/lib/online";
import { answerCrew, askCrew, dropCrew, dropPlan, findOptions, leaveCrew, saveCrew, settlePlan, sitOut, startPlan, votePlan } from "@/lib/plan-actions";
import { addDays, clock, dayOf, longDay, relativeDay, when } from "@/lib/time";
import type { CrewBrief, CrewPage, EventItem, Every, Person, Place, PlanBrief, PlanPage } from "@/lib/types";
import { Empty, EventCard, PlaceCard } from "./cards";
import { useShare } from "./hero";
import { Icon } from "./icons";
import { PersonRow, useDo } from "./people";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { useT } from "@/i18n/client";

const PlanRow = ({ plan: p }: { plan: PlanBrief }) => {
  const t = useT(), { now } = useStore();
  return <li><Link href={`/plans/${p.id}`} className="row-card"><span className="row-icon"><Icon name={p.on ? "check" : "calendar"} size={26} /></span><span><b>{p.title}</b><small>{relativeDay(dayOf(p.startsAt, p.tz), dayOf(now, p.tz), t)}, {clock(p.startsAt, p.tz)} · {p.on ? t("It's on") : t("Still choosing")}</small></span><Icon name="right" /></Link></li>;
};

export function PlansView({ plans, crews }: { plans: PlanBrief[]; crews: CrewBrief[] }) {
  const t = useT();
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Plans")}</h1>
      <Link href="/plans/new" className="btn wide sun"><Icon name="plus" size={20} />{t("Plan an evening")}</Link>
      {plans.length ? <ul className="plain-list">{plans.map((p) => <PlanRow key={p.id} plan={p} />)}</ul> : <Empty title={t("Nothing planned yet")}><p>{t("Pick friends and a free evening. We find real options, and it's on once enough of you say yes.")}</p></Empty>}
      <section className="shelf"><div className="shelf-head"><h2>{t("Your crews")}</h2><Link href="/crews" className="round" aria-label={t("Your crews")}><Icon name="forward" /></Link></div>
        {crews.length ? <ul className="plain-list">{crews.map((c) => <CrewRow key={c.id} crew={c} />)}</ul> : <p className="hint">{t("A crew is a group you meet often, with its own calendar.")} <Link className="link" href="/crews">{t("Make one")}</Link></p>}</section>
    </div>
  );
}

type Option = { key: string; send: { eventId: string } | { placeId: string }; name: string; note: string; thumb: string };
const toOption = (now: number, t: ReturnType<typeof useT>) => (x: EventItem | Place): Option => ("startsAt" in x
  ? { key: x.id, send: { eventId: x.id }, name: x.title, note: `${when(x, dayOf(now, x.tz), t)} · ${x.venue}`, thumb: x.thumb }
  : { key: x.id, send: { placeId: x.id }, name: x.name, note: [t(x.kind), x.area].filter(Boolean).join(" · "), thumb: x.thumb });

/** Friends and an evening go in; real things to do come out. Whoever plans it picks which ones the others see. */
export function PlanMaker({ friends, crews, crew, tomorrow }: { friends: Person[]; crews: CrewBrief[]; crew: string | null; tomorrow: string }) {
  const t = useT();
  const { now, say, area } = useStore();
  const router = useRouter();
  const [who, setWho] = useState<string[]>([]);
  const [crewId, setCrewId] = useState<string | null>(crew);
  const [day, setDay] = useState(tomorrow), [time, setTime] = useState("19:00");
  const [found, setFound] = useState<Option[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [bad, setBad] = useState<{ field?: string; error: string } | null>(null);
  const [busy, start] = useTransition();
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const people = crewId ? crews.find((c) => c.id === crewId)?.people ?? 1 : who.length + 1;
  const problem = (r: { error: string; field?: string }) => { setBad(r); say(t.known(r.error)); };
  const look = () => start(async () => {
    setBad(null);
    const r = await findOptions(`${day}T${time}`).catch(() => null);
    if (!r) { say(t("That didn't go through. Check your connection and try again.")); return; }
    if (!r.ok) { problem(r); return; }
    const all = [...r.events, ...r.places].map(toOption(now, t));
    setFound(all); setPicked(all.slice(0, 3).map((o) => o.key));
  });
  const changed = () => { setFound(null); setPicked([]); };
  if (!friends.length && !crews.length) return <div className="narrow"><h1 className="page-title">{t("Plan an evening")}</h1><p>{t("Add a friend first, so there's someone to plan with.")}</p><Link className="btn wide" href="/friends">{t("Find friends")}</Link></div>;
  return (
    <div className="narrow">
      <Link href="/plans" className="link back"><Icon name="left" size={18} />{t("Plans")}</Link>
      <h1 className="page-title">{t("Plan an evening")}</h1>
      <form className="form" onSubmit={(ev) => { ev.preventDefault(); if (!found) { look(); return; } const f = new FormData(ev.currentTarget); start(async () => {
        const r = await attempt(startPlan({ title: String(f.get("title") ?? ""), when: `${day}T${time}`, crewId, friends: crewId ? [] : who, goal: Number(f.get("goal")), options: found.filter((o) => picked.includes(o.key)).map((o) => o.send) }));
        if (r.ok) { say(t("Sent. We'll tell you when it's on.")); router.push(`/plans/${r.id}`); } else problem(r);
      }); }}>
        <Field label={t("What are you planning?")} name="title" error={bad?.field === "title" && t.known(bad.error)}>{(p) => <input {...p} type="text" maxLength={80} required defaultValue={t("Evening out")} />}</Field>
        <div className="dates">
          <Field label={t("Day")} name="day">{(p) => <input {...p} type="date" required value={day} min={dayOf(now, area.tz)} max={addDays(dayOf(now, area.tz), 119)} onChange={(e) => { setDay(e.target.value); changed(); }} />}</Field>
          <Field label={t("Time")} name="time" error={bad?.field === "time" && t.known(bad.error)}>{(p) => <input {...p} type="time" required value={time} onChange={(e) => { setTime(e.target.value); changed(); }} />}</Field>
        </div>
        {crews.length > 0 && <Field label={t("Who's coming?")} name="crew">{(p) => <select {...p} value={crewId ?? ""} onChange={(e) => setCrewId(e.target.value || null)}><option value="">{t("Pick friends")}</option>{crews.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>}
        {!crewId && (friends.length ? <fieldset className="poll-pick"><legend>{t("Friends to ask")}</legend>{friends.map((f) => <label key={f.id} className="row-card"><span className="row-icon" aria-hidden="true"><b>{[...f.name][0]?.toUpperCase()}</b></span><span><b>{f.name}</b></span><input type="checkbox" className="tick" checked={who.includes(f.id)} disabled={!who.includes(f.id) && who.length >= 30} onChange={() => setWho((x) => flip(x, f.id))} /></label>)}</fieldset> : <p className="hint">{t("Add a friend first, so there's someone to plan with.")}</p>)}
        <Field label={t("It's on when this many say yes")} name="goal" hint={t("Counting you. Everyone is told the moment it's on.")}>{(p) => <select {...p} key={people} defaultValue={Math.max(2, Math.min(4, people))}>{Array.from({ length: Math.max(1, Math.min(20, people) - 1) }, (_, i) => <option key={i} value={i + 2}>{i + 2}</option>)}</select>}</Field>
        {found && (found.length < 2 ? <p className="notice" role="status">{t("We don't know enough around {0} for that evening yet. Try another day, or move to another part of town.", area.name)}</p>
          : <fieldset className="poll-pick"><legend>{t("Pick 2 or 3 options")}</legend>{found.map((o) => <label key={o.key} className="row-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={o.thumb} alt="" width={56} height={56} loading="lazy" /><span><b>{o.name}</b><small>{o.note}</small></span>
            <input type="checkbox" className="tick" checked={picked.includes(o.key)} disabled={!picked.includes(o.key) && picked.length >= 3} onChange={() => setPicked((x) => flip(x, o.key))} /></label>)}<p className="hint">{t("Check opening times before you go; we don't have them.")}</p></fieldset>)}
        {bad && !["title", "time"].includes(bad.field ?? "") && <p className="error" role="alert">{t.known(bad.error)}</p>}
        <button className="btn wide" disabled={busy || (!!found && (picked.length < 2 || (!crewId && !who.length)))}>{busy ? t("One moment…") : found ? t("Ask them") : t("Find options near {0}", area.name)}</button>
      </form>
    </div>
  );
}

export function PlanView({ plan: p }: { plan: PlanPage }) {
  const t = useT();
  const { now } = useStore();
  const { busy, act } = useDo();
  const router = useRouter(), share = useShare();
  const [remove, setRemove] = useState(false);
  const day = dayOf(p.startsAt, p.tz), chosen = p.options.find((o) => o.id === p.chosen), over = p.over || Date.parse(p.startsAt) <= now;
  const me = useStore().me!.id, out = p.people.find((x) => x.person.id === me)?.out;
  return (
    <div className="narrow">
      <Link href="/plans" className="link back"><Icon name="left" size={18} />{t("Plans")}</Link>
      <h1 className="page-title">{p.title}</h1>
      <p className="hint">{longDay(day, t)}, {clock(p.startsAt, p.tz)}{p.crew && <> · <Link className="link" href={`/crews/${p.crew.id}`}>{p.crew.name}</Link></>}</p>
      {chosen ? <p className="notice good-notice" role="status"><b>{t("It's on!")}</b> {chosen.name}{chosen.event?.id && <> · <Link className="link" href={`/e/${chosen.event.id}`}>{t("Say you're going")}</Link></>}</p>
        : !over && <p className="notice" role="status">{p.mine ? t("It's on once {0} of you pick the same one.", p.goal) : t("{0} is asking. It's on once {1} people pick the same one.", p.by.name, p.goal)}</p>}
      <ul className="poll">{p.options.map((o) => { const gone = !o.event && !o.place, open = !over && !gone && !(o.event && Date.parse(o.event.endsAt) <= now); return (
        <li key={o.id} data-lead={o.id === p.chosen}>
          {o.event ? <EventCard event={o.event} /> : o.place ? <PlaceCard place={o.place} /> : <p className="hint">{t("{0} isn't available any more.", o.name)}</p>}
          <div className="poll-row"><span><b>{t("{0} of {1}", o.voters.length, p.goal)}</b><small>{o.voters.map((v) => v.name).join(", ")}</small></span>
            {open && <button type="button" className={`btn small ${o.mine ? "" : "light"}`} aria-pressed={o.mine} aria-label={t("I'm in for {0}", o.name)} disabled={busy} onClick={() => act(() => votePlan(p.id, o.id, !o.mine))}>{o.mine && <Icon name="check" size={18} />}{t("I'm in")}</button>}</div>
          {p.mine && open && !chosen && <button type="button" className="link" disabled={busy} onClick={() => act(() => settlePlan(p.id, o.id))}>{t("Go with this one")}<span className="sr"> {o.name}</span></button>}
        </li>); })}</ul>
      <div className="wrap">
        {!over && !out && <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => sitOut(p.id), t("They'll see you can't make it"))}>{t("I can't make it")}</button>}
        {chosen && <button type="button" className="btn small light" onClick={() => share(p.title)}><Icon name="share" size={18} />{t("Share")}</button>}
        {chosen && !over && <Link className="btn small light" href={`/home-safe?plan=${p.id}`}>{t("Home safe")}</Link>}
        <Link className="btn small light" href={`/split?plan=${p.id}`}>{t("Split the bill")}</Link>
        {p.mine && <button type="button" className="btn small light" onClick={() => setRemove(true)}>{t("Call it off")}</button>}
      </div>
      <section className="shelf"><div className="shelf-head"><h2>{t("Who's asked")}</h2></div><ul className="plain-list">{p.people.map((x) => <PersonRow key={x.person.id} person={x.person} note={x.out ? t("Can't make it") : x.voted ? t("Has picked") : t("No answer yet")} />)}</ul></section>
      <Dialog open={remove} onClose={() => setRemove(false)} title={t("Call it off?")}><p>{t("The plan is deleted and everyone who was coming is told.")}</p>
        <div className="pair"><button type="button" className="btn light" onClick={() => setRemove(false)}>{t("Keep it")}</button><button type="button" className="btn bad" disabled={busy} onClick={() => act(() => dropPlan(p.id), t("Called off"), () => router.replace("/plans"))}>{t("Call it off")}</button></div></Dialog>
    </div>
  );
}

const CrewRow = ({ crew: c }: { crew: CrewBrief }) => { const t = useT(); return <li><Link href={`/crews/${c.id}`} className={`row-card ${c.joined ? "" : "fresh"}`}><span className="row-icon"><Icon name="community" size={26} /></span><span><b>{c.name}</b><small>{!c.joined ? t("You've been asked to join") : t(c.people === 1 ? "{0} person" : "{0} people", c.people)}</small></span><Icon name="right" /></Link></li>; };

const EVERY: [Every | "", string][] = [["", "Never"], ["week", "Every week"], ["fortnight", "Every 2 weeks"], ["month", "Every month"]];
function CrewForm({ crew, done }: { crew?: CrewPage; done: (id: string) => void }) {
  const t = useT();
  const { say } = useStore();
  const [bad, setBad] = useState<{ field?: string; error: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <form className="form" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget); start(async () => { const r = await attempt(saveCrew({ id: crew?.id ?? null, name: String(f.get("name") ?? ""), every: String(f.get("every") ?? "") || null })); if (r.ok) done(r.id!); else { setBad(r); say(t.known(r.error)); } }); }}>
      <Field label={t("Crew name")} name="name" error={!!bad && t.known(bad.error)}>{(p) => <input {...p} required maxLength={40} defaultValue={crew?.name} placeholder={t("Friday football")} />}</Field>
      <Field label={t("Ask “when are we meeting?”")} name="every" hint={t("Only when nothing is planned and you haven't met lately.")}>{(p) => <select {...p} defaultValue={crew ? crew.every ?? "" : "fortnight"}>{EVERY.map(([v, name]) => <option key={v} value={v}>{t(name)}</option>)}</select>}</Field>
      <button className="btn wide" disabled={busy}>{crew ? t("Save") : t("Make the crew")}</button>
    </form>
  );
}

export function CrewsView({ crews }: { crews: CrewBrief[] }) {
  const t = useT(), router = useRouter();
  return (
    <div className="narrow">
      <Link href="/plans" className="link back"><Icon name="left" size={18} />{t("Plans")}</Link>
      <h1 className="page-title">{t("Your crews")}</h1>
      <p className="hint">{t("A crew is a group you meet often, with its own calendar.")}</p>
      {crews.length > 0 && <ul className="plain-list">{crews.map((c) => <CrewRow key={c.id} crew={c} />)}</ul>}
      <section className="shelf"><div className="shelf-head"><h2>{t("Make a crew")}</h2></div><CrewForm done={(id) => router.push(`/crews/${id}`)} /></section>
    </div>
  );
}

export function CrewView({ crew: c, friends }: { crew: CrewPage; friends: Person[] }) {
  const t = useT();
  const { me } = useStore();
  const { busy, act } = useDo();
  const router = useRouter();
  const [open, setOpen] = useState<"edit" | "add" | "leave" | null>(null);
  const close = () => setOpen(null), leave = () => router.replace("/crews");
  if (!c.joined) return (
    <div className="narrow"><h1 className="page-title">{c.name}</h1><p>{t("{0} wants you in this crew.", c.by.name)}</p>
      <div className="pair"><button type="button" className="btn" disabled={busy} onClick={() => act(() => answerCrew(c.id, true), t("You're in"))}>{t("Join")}</button><button type="button" className="btn light" disabled={busy} onClick={() => act(() => answerCrew(c.id, false), undefined, leave)}>{t("No")}</button></div></div>);
  const inside = new Set(c.people.map((p) => p.person.id)), more = friends.filter((f) => !inside.has(f.id));
  return (
    <div className="narrow">
      <Link href="/crews" className="link back"><Icon name="left" size={18} />{t("Your crews")}</Link>
      <h1 className="page-title">{c.name}</h1>
      <Link href={`/plans/new?crew=${c.id}`} className="btn wide sun"><Icon name="plus" size={20} />{t("Plan an evening")}</Link>
      <section className="shelf"><div className="shelf-head"><h2>{t("Crew calendar")}</h2></div>
        {c.next.length ? <ul className="plain-list">{c.next.map((p) => <PlanRow key={p.id} plan={p} />)}</ul> : <p className="hint">{t("Nothing planned. When are we meeting?")}</p>}
        {c.past.length > 0 && <><h3>{t("Last times")}</h3><ul className="plain-list">{c.past.map((p) => <PlanRow key={p.id} plan={p} />)}</ul></>}</section>
      <section className="shelf"><div className="shelf-head"><h2>{t("Who's in")}</h2>{c.mine && <button type="button" className="round" onClick={() => setOpen("add")} aria-label={t("Add a friend")} aria-haspopup="dialog"><Icon name="plus" /></button>}</div>
        <ul className="plain-list">{c.people.map(({ person: p, joined }) => <PersonRow key={p.id} person={p} note={joined ? undefined : t("Asked, no answer yet")}>{c.mine && p.id !== me!.id && <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => leaveCrew(c.id, p.id), t("Removed"))}>{t("Remove")}<span className="sr"> {p.name}</span></button>}</PersonRow>)}</ul></section>
      <div className="wrap">{c.mine && <button type="button" className="btn small light" onClick={() => setOpen("edit")}>{t("Change crew")}</button>}<button type="button" className="btn small light" onClick={() => setOpen("leave")}>{c.mine ? t("Delete crew") : t("Leave crew")}</button></div>
      <Dialog open={open === "edit"} onClose={close} title={t("Change crew")}><CrewForm crew={c} done={close} /></Dialog>
      <Dialog open={open === "add"} onClose={close} title={t("Add a friend")}>{more.length ? <ul className="plain-list">{more.map((f) => <PersonRow key={f.id} person={f}><button type="button" className="btn small" disabled={busy} onClick={() => act(() => askCrew(c.id, f.id), t("Asked {0}", f.name))}>{t("Ask")}<span className="sr"> {f.name}</span></button></PersonRow>)}</ul> : <p>{t("All your friends are here already.")}</p>}</Dialog>
      <Dialog open={open === "leave"} onClose={close} title={c.mine ? t("Delete this crew?") : t("Leave this crew?")}><p>{c.mine ? t("The crew goes for everyone. Plans already made stay.") : t("You'll also leave its plans. Someone has to ask you to come back.")}</p>
        <div className="pair"><button type="button" className="btn light" onClick={close}>{t("Keep it")}</button><button type="button" className="btn bad" disabled={busy} onClick={() => act(() => (c.mine ? dropCrew(c.id) : leaveCrew(c.id, me!.id)), undefined, leave)}>{c.mine ? t("Delete crew") : t("Leave crew")}</button></div></Dialog>
    </div>
  );
}
