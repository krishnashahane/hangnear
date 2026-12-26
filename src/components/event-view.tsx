"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { categoryById, REPORT_REASONS } from "@/lib/catalog";
import { deleteEvent, reportEvent } from "@/lib/event-actions";
import { directions, distance } from "@/lib/geo";
import { dayOf, isZone, toLocal, when, whenRange } from "@/lib/time";
import type { EventItem, EventStatus, Memory, Rsvp } from "@/lib/types";
import { price } from "@/lib/money";
import { Hero, useShare } from "./hero";
import { CategoryIcon, Icon } from "./icons";
import { Memories, RateCard } from "./after-event";
import { EventCard, Shelf } from "./cards";
import { GoingCard } from "./going";
import { MiniMap } from "./mini-map";
import { BlockDialog, Verified } from "./people";
import { eventPin, useMapPins, useStore } from "./store";
import { Dialog } from "./ui";
import { attempt } from "@/lib/online";

export function EventView({ event: e, mine, status = "approved", note, ended, rsvp = null, friends = [], series = [], chat = false, memories = [], there = false, rated = null, pending = false }: { /** Only a quick preview: what depends on the person comes with the full page. */ pending?: boolean; memories?: Memory[]; there?: boolean; rated?: { stars: number; body: string } | null; event: EventItem; rsvp?: Rsvp; friends?: string[]; series?: EventItem[]; chat?: boolean; mine?: boolean; status?: EventStatus; note?: string | null; ended?: boolean }) {
  const { now, away, isSaved, toggle, me, say } = useStore();
  const router = useRouter();
  const share = useShare();
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const [remove, setRemove] = useState(false);
  const [block, setBlock] = useState(false);
  const [busy, start] = useTransition();
  useMapPins([eventPin(e, when(e, dayOf(now, e.tz)))]);
  const d = away(e);
  const on = isSaved(e.id);
  // Only the browser knows the visitor's own time zone.
  const zone = useSyncExternalStore(() => () => {}, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => e.tz);
  const yours = isZone(zone) && toLocal(e.startsAt, zone) !== toLocal(e.startsAt, e.tz) && when({ ...e, tz: zone }, dayOf(now, zone));
  const live = status === "approved";
  return (
    <article className="detail">
      <Hero id={e.id} photo={e.photo} color={e.color} alt={`Photo for ${e.title}`}
        menu={<button type="button" className="round glass" disabled={pending} onClick={() => setMenu(true)} aria-label="More options" aria-haspopup="dialog"><Icon name="more" /></button>} />
      <h1>{e.title}</h1>
      <p className="facts">
        <span><Icon name="calendar" size={18} />{whenRange(e, dayOf(now, e.tz))}</span>
        {(e.going > 0 || e.spots) && <span><Icon name="community" size={18} />{e.going}{e.spots && ` of ${e.spots}`} going</span>}
        {e.interested > 0 && <span><Icon name="flame" size={18} />{e.interested} interested</span>}
        {d !== null && <span><Icon name="pin" size={18} />{distance(d)}</span>}
        {/* Arrives after the page does, so it sits in the gap below: if it pushed the buttons down, a tap would land beside them. */}
        {yours && <small className="yours">{yours} your time</small>}
      </p>
      {!live && <p className="notice">This event isn&apos;t public.{note && <><br />{note}</>}</p>}
      {ended && <p className="notice">This event has finished.</p>}
      {friends.length > 0 && <p className="notice good-notice">{friends.slice(0, 3).join(", ")}{friends.length > 3 && ` and ${friends.length - 3} more friends`} {friends.length === 1 ? "is" : "are"} into this.</p>}
      {live && !ended && !pending && <GoingCard event={e} mine={!!mine} rsvp={rsvp} />}
      {chat && <Link href={`/e/${e.id}/chat`} className="row-card"><span className="row-icon"><Icon name="chat" size={28} /></span><span><b>Group chat</b><small>For everyone who&apos;s coming. Closes a day after.</small></span><Icon name="right" /></Link>}
      <div className="row-card"><span className="row-icon"><CategoryIcon id={e.category} size={28} /></span><span><Link href={`/u/${e.hostId}`}><b>Posted by {e.host}{e.verified && <Verified />}</b></Link><small>{categoryById(e.category).name} · {price(e.price, e.currency)}</small></span></div>
      <div className="row-card">
        <span className="row-icon"><Icon name="pin" size={28} /></span>
        <span>{e.placeId ? <Link href={`/p/${e.placeId}`}><b>{e.venue}</b></Link> : <b>{e.venue}</b>}<small>{e.address}{!e.address.includes(e.city) && `, ${e.city}`}{!e.address.includes(e.country) && `, ${e.country}`}</small></span>
        <a className="round" href={directions(e)} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${e.venue} (opens Google Maps)`}><Icon name="arrow" /></a>
      </div>
      {ended && there && !mine && <RateCard eventId={e.id} host={e.host} mine={rated} />}
      <Memories eventId={e.id} list={memories} canAdd={there} host={!!mine} />
      <h2>Details</h2>
      <p className="prose">{e.details}</p>
      {e.link && <a className="btn light" href={e.link} target="_blank" rel="noopener noreferrer nofollow ugc"><Icon name="globe" size={19} />{new URL(e.link).hostname.replace(/^www\./, "")}</a>}
      <div className="only-small-block"><MiniMap at={e} label={`Map showing ${e.venue}`} /></div>
      {series.length > 0 && <Shelf title="More dates"><ul className="cards">{series.map((x) => <li key={x.id}><EventCard event={x} /></li>)}</ul></Shelf>}
      {live && (
        <div className="action-bar">
          {!ended && <button type="button" className="btn main" data-on={on} aria-pressed={on} onClick={() => toggle(e)}><Icon name={on ? "starred" : "star"} size={23} />Interested</button>}
          <button type="button" className="round big" onClick={() => share(e.title)} aria-label="Share"><Icon name="share" size={24} /></button>
        </div>
      )}
      <Dialog open={menu} onClose={() => setMenu(false)} title="Options">
        <div className="menu">
          {live && <a href={`/e/${e.id}/calendar`} download><Icon name="calendar" />Add to my calendar</a>}
          {mine && <Link href={`/post/${e.id}`}><Icon name="edit" />Edit event</Link>}
          {mine && <button type="button" onClick={() => { setMenu(false); setRemove(true); }}><Icon name="trash" />Delete event</button>}
          {live && !mine && (me ? <button type="button" onClick={() => { setMenu(false); setReport(true); }}><Icon name="flag" />Report event</button> : <Link href={`/signin?next=/e/${e.id}`}><Icon name="flag" />Sign in to report</Link>)}
          {!mine && <button type="button" onClick={() => { setMenu(false); setBlock(true); }}><Icon name="close" />Block {e.host}</button>}
          <a href={directions(e)} target="_blank" rel="noopener noreferrer"><Icon name="arrow" />Get directions</a>
        </div>
      </Dialog>
      <Dialog open={report} onClose={() => setReport(false)} title="What's wrong?">
        <form className="form" action={(f) => start(async () => {
          const r = await attempt(reportEvent({ eventId: e.id, reason: f.get("reason"), details: f.get("details") }));
          if (r.ok) { setReport(false); say("Thanks. We'll look into it."); } else say(r.error);
        })}>
          <fieldset className="radios"><legend className="sr">Reason</legend>{REPORT_REASONS.map((r, i) => <label key={r}><input type="radio" name="reason" value={r} defaultChecked={i === 0} />{r}</label>)}</fieldset>
          <div className="field"><label htmlFor="report-details">Anything to add? (optional)</label><textarea id="report-details" name="details" maxLength={500} /></div>
          <button className="btn wide" disabled={busy}>Send report</button>
        </form>
      </Dialog>
      <BlockDialog open={block} onClose={() => setBlock(false)} id={e.hostId} name={e.host} />
      <Dialog open={remove} onClose={() => setRemove(false)} title="Delete this event?">
        <p>It will disappear for everyone, along with its photo. This can&apos;t be undone.</p>
        {series.length > 0 && <button type="button" className="btn bad" disabled={busy} onClick={() => start(async () => { const r = await attempt(deleteEvent(e.id, true)); if (r.ok) { say("Events deleted"); router.replace("/account"); } else say(r.error); })}>Delete this and all later dates</button>}
        <div className="pair"><button type="button" className="btn light" onClick={() => setRemove(false)}>Keep it</button>
          <button type="button" className="btn bad" disabled={busy} onClick={() => start(async () => { const r = await attempt(deleteEvent(e.id)); if (r.ok) { say("Event deleted"); router.replace("/account"); } else say(r.error); })}>Delete</button></div>
      </Dialog>
    </article>
  );
}
