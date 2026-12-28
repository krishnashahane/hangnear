"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { categoryById, REPORT_REASONS } from "@/lib/catalog";
import { deleteEvent, reportEvent } from "@/lib/event-actions";
import { directions, distance } from "@/lib/geo";
import { dayOf, isZone, toLocal, when, whenRange } from "@/lib/time";
import type { Ask, EventItem, EventStatus, LinkAsk, Memory, Pal, Person, Rsvp } from "@/lib/types";
import { price } from "@/lib/money";
import { Hero } from "./hero";
import { CategoryIcon, Icon } from "./icons";
import { Memories, RateCard } from "./after-event";
import { EventCard, Shelf } from "./cards";
import { GoingCard } from "./going";
import { MiniMap } from "./mini-map";
import { AskCard, DownDialog } from "./down";
import { BlockDialog, Verified } from "./people";
import { ShareDialog } from "./share-card";
import { SoloCard } from "./solo";
import { eventPin, useMapPins, useStore } from "./store";
import { Dialog } from "./ui";
import { attempt } from "@/lib/online";
import { useT } from "@/i18n/client";

export function EventView({ event: e, mine, status = "approved", note, ended, rsvp = null, friends = [], series = [], chat = null, memories = [], there = false, rated = null, asks = [], pals = [], link = null, solo, fits = true, checked = false, pending = false }: { /** The link this person made for friends who aren't here. */ link?: LinkAsk | null; /** Their small group of people going alone; undefined if they aren't going. */ solo?: Person[] | null; /** Whether they may join, if it's for women or students. */ fits?: boolean; /** The host checked them in. */ checked?: boolean; /** "Down?" from friends. */ asks?: Ask[]; /** Friends to ask along. */ pals?: Pal[]; /** Only a quick preview: what depends on the person comes with the full page. */ pending?: boolean; memories?: Memory[]; there?: boolean; rated?: { stars: number; body: string } | null; event: EventItem; rsvp?: Rsvp; friends?: string[]; series?: EventItem[]; /** Unread messages, or null without a chat. */ chat?: number | null; mine?: boolean; status?: EventStatus; note?: string | null; ended?: boolean }) {
  const t = useT();
  const { now, away, isSaved, toggle, me, say, need, resume, setResume } = useStore();
  const router = useRouter();
  const [sharing, setSharing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const [down, setDown] = useState(false);
  // Carrying on with what they tapped before signing up.
  const back = resume && "id" in resume && resume.id === e.id && !pending ? resume.do : null;
  const [remove, setRemove] = useState(false);
  const [block, setBlock] = useState(false);
  const [busy, start] = useTransition();
  useMapPins([eventPin(e, when(e, dayOf(now, e.tz), t))]);
  const d = away(e);
  const on = isSaved(e.id);
  // Only the browser knows the visitor's own time zone.
  const zone = useSyncExternalStore(() => () => {}, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => e.tz);
  const yours = isZone(zone) && toLocal(e.startsAt, zone) !== toLocal(e.startsAt, e.tz) && when({ ...e, tz: zone }, dayOf(now, zone), t);
  const live = status === "approved";
  return (
    <article className="detail">
      <Hero id={e.id} photo={e.photo} color={e.color} alt={t("Photo for {0}", e.title)}
        menu={<button type="button" className="round glass" disabled={pending} onClick={() => setMenu(true)} aria-label={t("More options")} aria-haspopup="dialog"><Icon name="more" /></button>} />
      <h1>{e.title}</h1>
      <p className="facts">
        <span><Icon name="calendar" size={18} />{whenRange(e, dayOf(now, e.tz), t)}</span>
        {(e.going > 0 || e.spots) && <span><Icon name="community" size={18} />{e.spots ? t("{0} of {1} going", e.going, e.spots) : t("{0} going", e.going)}</span>}
        {e.interested > 0 && <span><Icon name="flame" size={18} />{t("{0} interested", e.interested)}</span>}
        {d !== null && <span><Icon name="pin" size={18} />{distance(d)}</span>}
        {e.audience !== "all" && <span><Icon name="shield" size={18} />{e.audience === "women" ? t("Women only") : t("Students only")}</span>}
        {/* Arrives after the page does, so it sits in the gap below: if it pushed the buttons down, a tap would land beside them. */}
        {yours && <small className="yours">{t("{0} your time", yours)}</small>}
      </p>
      {!live && <p className="notice">{t("This event isn't public.")}{note && <><br />{note}</>}</p>}
      {ended && <p className="notice">{t("This event has finished.")}</p>}
      {friends.length > 0 && <p className="notice good-notice">{friends.length > 3 ? t("{0} and {1} more friends are into this.", friends.slice(0, 3).join(", "), friends.length - 3) : t(friends.length === 1 ? "{0} is into this." : "{0} are into this.", friends.join(", "))}</p>}
      {live && !ended && asks.map((a) => <AskCard key={a.id} ask={a} />)}
      {live && !ended && !pending && <GoingCard event={e} mine={!!mine} rsvp={rsvp} fits={fits} />}
      {live && !ended && solo !== undefined && <SoloCard eventId={e.id} group={solo} />}
      {live && !ended && rsvp?.state === "going" && <Link href={`/home-safe?event=${e.id}`} className="row-card"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{t("Home safe")}</b><small>{t("A friend is told if you don't say you're home")}</small></span><Icon name="right" /></Link>}
      {chat !== null && <Link href={`/e/${e.id}/chat`} className="row-card"><span className="row-icon"><Icon name="chat" size={28} /></span><span><b>{t("Group chat")}</b><small>{t("For everyone who's coming. Closes a day after.")}</small></span>{chat > 0 && <span className="count">{t("{0} new", chat > 99 ? "99+" : chat)}</span>}<Icon name="right" /></Link>}
      <div className="row-card"><span className="row-icon"><CategoryIcon id={e.category} size={28} /></span><span>{e.hostId ? <Link href={`/u/${e.hostId}`}><b>{t("Posted by {0}", e.host)}{e.verified && <Verified />}</b></Link> : <b>{e.host ? t("Posted by {0}", e.host) : t("Posted by a member")}{e.verified && <Verified />}</b>}<small>{e.byVenue && `${t("From the venue itself")} · `}{t(categoryById(e.category).name)} · {price(e.price, e.currency, t)}</small></span></div>
      <div className="row-card">
        <span className="row-icon"><Icon name="pin" size={28} /></span>
        <span>{e.placeId ? <Link href={`/p/${e.placeId}`}><b>{e.venue}</b></Link> : <b>{e.venue}</b>}<small>{e.address}{!e.address.includes(e.city) && `, ${e.city}`}{!e.address.includes(e.country) && `, ${e.country}`}</small></span>
        <a className="round" href={directions(e)} target="_blank" rel="noopener noreferrer" aria-label={t("Directions to {0} (opens Google Maps)", e.venue)}><Icon name="arrow" /></a>
      </div>
      {ended && there && !mine && (checked ? <RateCard eventId={e.id} host={e.host} mine={rated} /> : <p className="hint">{t("Only people the host checked in can rate it.")}</p>)}
      {there && e.currency === "INR" && <Link href={`/split?event=${e.id}`} className="row-card"><span className="row-icon"><Icon name="ticket" size={28} /></span><span><b>{t("Split the bill")}</b><small>{t("Friends pay you straight by UPI")}</small></span><Icon name="right" /></Link>}
      <Memories eventId={e.id} list={memories} canAdd={there} host={!!mine} />
      <h2>{t("Details")}</h2>
      <p className="prose">{e.details}</p>
      {e.link && <a className="btn light" href={e.link} target="_blank" rel="noopener noreferrer nofollow ugc"><Icon name={e.price > 0 && !e.ticketed ? "ticket" : "globe"} size={19} />{e.price > 0 && !e.ticketed && `${t("Get tickets")} · `}{new URL(e.link).hostname.replace(/^www\./, "")}</a>}
      <div className="only-small-block"><MiniMap at={e} label={t("Map showing {0}", e.venue)} /></div>
      {series.length > 0 && <Shelf title={t("More dates")}><ul className="cards">{series.map((x) => <li key={x.id}><EventCard event={x} /></li>)}</ul></Shelf>}
      {live && (
        <div className="action-bar">
          {!ended && <button type="button" className="btn main" data-on={on} aria-pressed={on} onClick={() => toggle(e)}><Icon name={on ? "starred" : "star"} size={23} />{t("Interested")}</button>}
          {!ended && <button type="button" className="btn light down" disabled={pending} onClick={() => (me ? setDown(true) : need({ do: "down", id: e.id }))} aria-haspopup="dialog">{t("Down?")}</button>}
          <button type="button" className="round big" disabled={pending} onClick={() => setSharing(true)} aria-label={t("Share")} aria-haspopup="dialog"><Icon name="share" size={24} /></button>
        </div>
      )}
      <ShareDialog event={e} open={sharing} onClose={() => setSharing(false)} />
      <Dialog open={menu} onClose={() => setMenu(false)} title={t("Options")}>
        <div className="menu">
          {live && <a href={`/e/${e.id}/calendar`} download><Icon name="calendar" />{t("Add to my calendar")}</a>}
          {live && !ended && <Link href={`/vote?with=${e.id}`}><Icon name="check" />{t("Let friends vote on it")}</Link>}
          {mine && <Link href="/your-events"><Icon name="list" />{t("Views and sign-ups")}</Link>}
          {mine && <Link href={`/post/${e.id}`}><Icon name="edit" />{t("Edit event")}</Link>}
          {mine && <Link href={`/post?copy=${e.id}`}><Icon name="copy" />{t("Copy to a new date")}</Link>}
          {mine && <button type="button" onClick={() => { setMenu(false); setRemove(true); }}><Icon name="trash" />{t("Delete event")}</button>}
          {live && !mine && <button type="button" onClick={() => { setMenu(false); if (me) setReport(true); else need({ do: "report", id: e.id }); }}><Icon name="flag" />{t("Report event")}</button>}
          {!mine && !!me && <button type="button" onClick={() => { setMenu(false); setBlock(true); }}><Icon name="close" />{t("Block {0}", e.host)}</button>}
          <a href={directions(e)} target="_blank" rel="noopener noreferrer"><Icon name="arrow" />{t("Get directions")}</a>
        </div>
      </Dialog>
      <DownDialog event={e} pals={pals} link={link} open={!ended && (down || back === "down")} onClose={() => { setDown(false); setResume(null); }} />
      <Dialog open={report || (back === "report" && !mine)} onClose={() => { setReport(false); setResume(null); }} title={t("What's wrong?")}>
        <form className="form" action={(f) => start(async () => {
          const r = await attempt(reportEvent({ eventId: e.id, reason: f.get("reason"), details: f.get("details") }));
          if (r.ok) { setReport(false); setResume(null); say(t("Thanks. We'll look into it.")); } else say(t.known(r.error));
        })}>
          <fieldset className="radios"><legend className="sr">{t("Reason")}</legend>{REPORT_REASONS.map((r, i) => <label key={r}><input type="radio" name="reason" value={r} defaultChecked={i === 0} />{t(r)}</label>)}</fieldset>
          <div className="field"><label htmlFor="report-details">{t("Anything to add? (optional)")}</label><textarea id="report-details" name="details" maxLength={500} /></div>
          <button className="btn wide" disabled={busy}>{t("Send report")}</button>
        </form>
      </Dialog>
      <BlockDialog open={block} onClose={() => setBlock(false)} id={e.hostId} name={e.host} />
      <Dialog open={remove} onClose={() => setRemove(false)} title={t("Delete this event?")}>
        <p>{t("It will disappear for everyone, along with its photo. This can't be undone.")}</p>
        {series.length > 0 && <button type="button" className="btn bad" disabled={busy} onClick={() => start(async () => { const r = await attempt(deleteEvent(e.id, true)); if (r.ok) { say(t("Events deleted")); router.replace("/account"); } else say(t.known(r.error)); })}>{t("Delete this and all later dates")}</button>}
        <div className="pair"><button type="button" className="btn light" onClick={() => setRemove(false)}>{t("Keep it")}</button>
          <button type="button" className="btn bad" disabled={busy} onClick={() => start(async () => { const r = await attempt(deleteEvent(e.id)); if (r.ok) { say(t("Event deleted")); router.replace("/account"); } else say(t.known(r.error)); })}>{t("Delete")}</button></div>
      </Dialog>
    </article>
  );
}
