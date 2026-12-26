"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { encode } from "uqr";
import { checkIn, removeMessage, sendMessage, setGoing } from "@/lib/going-actions";
import { attempt } from "@/lib/online";
import type { ChatLine, EventItem, Person, Rsvp } from "@/lib/types";
import { Icon } from "./icons";
import { PersonRow } from "./people";
import { useStore } from "./store";
import { Dialog } from "./ui";

export function Qr({ text, label = "Your ticket as a QR code" }: { text: string; label?: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 3 });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><path fill="#fff" d={`M0 0h${size}v${size}H0z`} /><path d={path} /></svg>;
}

export function GoingCard({ event: e, mine, rsvp }: { event: EventItem; mine: boolean; rsvp: Rsvp }) {
  const { say } = useStore();
  const [busy, start] = useTransition();
  const [ticket, setTicket] = useState(false);
  const full = e.spots !== null && e.going >= e.spots;
  const set = (on: boolean) => start(async () => {
    const r = await attempt(setGoing(e.id, on)) as Awaited<ReturnType<typeof setGoing>>;
    say(!r.ok ? r.error : !on ? "You're off the list" : r.state === "waiting" ? "It's full, so you're on the waitlist" : "You're going!");
  });
  if (mine) return <Link href={`/e/${e.id}/guests`} className="row-card"><span className="row-icon"><Icon name="list" size={28} /></span><span><b>Guest list</b><small>{e.going} coming{e.spots ? `, ${e.spots} spots` : ""}. Check people in at the door.</small></span><Icon name="right" /></Link>;
  return (
    <div className="row-card stacked">
      <span className="row-icon"><Icon name="ticket" size={28} /></span>
      <span><b>{!rsvp ? (full ? "This one is full" : "Coming along?") : rsvp.state === "going" ? (rsvp.checkedIn ? "You're checked in" : "You're going") : "You're on the waitlist"}</b>
        <small>{!rsvp ? (full ? "Join the waitlist and a free spot is yours automatically" : e.spots ? `${e.spots - e.going} ${e.spots - e.going === 1 ? "spot" : "spots"} left` : "Tell the host you're coming") : rsvp.state === "going" ? "Show your ticket at the door" : rsvp.ahead ? `${rsvp.ahead} ahead of you` : "You're next in line"}</small></span>
      <span className="row-end">
        {rsvp?.state === "going" && !rsvp.checkedIn && <button type="button" className="btn small" onClick={() => setTicket(true)}>Ticket</button>}
        <button type="button" className={`btn small ${rsvp ? "light" : ""}`} disabled={busy} onClick={() => set(!rsvp)}>{rsvp ? "Leave" : full ? "Join waitlist" : "I'm going"}</button>
      </span>
      {rsvp && <Dialog open={ticket} onClose={() => setTicket(false)} title="Your ticket">
        <TicketCode id={e.id} code={rsvp.code} />
        <p className="hint">The host scans this with their phone&apos;s camera. It works once, so don&apos;t share it.</p>
      </Dialog>}
    </div>
  );
}
const TicketCode = ({ id, code }: { id: string; code: string }) => <Qr text={`${location.origin}/e/${id}/door?c=${code}`} />;

type Guest = Person & { state: "going" | "waiting"; checkedIn: boolean };
export function GuestList({ event: e, guests }: { event: { id: string; title: string }; guests: Guest[] }) {
  const { say } = useStore();
  const [busy, start] = useTransition();
  const coming = guests.filter((g) => g.state === "going"), waiting = guests.filter((g) => g.state === "waiting");
  return (
    <div className="narrow">
      <Link href={`/e/${e.id}`} className="link back"><Icon name="left" size={18} />{e.title}</Link>
      <h1 className="page-title">Guest list</h1>
      <p className="hint">{coming.filter((g) => g.checkedIn).length} of {coming.length} checked in. Point your phone&apos;s camera at a guest&apos;s ticket, or tap Check in.</p>
      <ul className="plain-list">{coming.map((g) => <PersonRow key={g.id} person={g} note={g.checkedIn ? "Checked in" : undefined}>{g.checkedIn ? <Icon name="check" size={26} /> : <button type="button" className="btn small" disabled={busy} onClick={() => start(async () => { const r = await attempt(checkIn(e.id, { userId: g.id })); say(r.ok ? `${g.name} is in` : r.error); })}>Check in<span className="sr"> {g.name}</span></button>}</PersonRow>)}</ul>
      {!coming.length && <p className="notice">Nobody has said they&apos;re coming yet. Share your event to get the word out.</p>}
      {waiting.length > 0 && <section className="shelf"><div className="shelf-head"><h2>Waitlist</h2></div><ul className="plain-list">{waiting.map((g) => <PersonRow key={g.id} person={g} />)}</ul></section>}
    </div>
  );
}

/** Where a scanned ticket lands. Nothing changes until the host taps the button. */
export function DoorView({ event: e, code, guest }: { event: { id: string; title: string }; code: string; guest: (Person & { state: string; checkedIn: boolean }) | null }) {
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const no = !guest ? "That ticket isn't for this event." : guest.checkedIn && !said ? "Already checked in." : guest.state !== "going" ? "They're still on the waitlist." : null;
  return (
    <div className="narrow">
      <p className="hint">{e.title}</p><h1 className="page-title">{guest?.name ?? "Unknown ticket"}</h1>
      {said ? <p className={`notice ${said.ok ? "good-notice" : ""}`} role="status">{said.text}</p> : no ? <p className="notice" role="alert">{no}</p>
        : <button type="button" className="btn wide" disabled={busy} onClick={() => start(async () => { const r = await attempt(checkIn(e.id, { code })); setSaid({ ok: r.ok, text: r.ok ? `${guest!.name} is in. Enjoy!` : r.error }); })}>Check in</button>}
      <p><Link className="link" href={`/e/${e.id}/guests`}>Guest list</Link></p>
    </div>
  );
}

export function ChatView({ event: e, start: first }: { event: { id: string; title: string; host: boolean }; start: ChatLine[] }) {
  const { say, me } = useStore();
  const [lines, setLines] = useState(first);
  const [text, setText] = useState("");
  const [closed, setClosed] = useState(false);
  const [busy, go] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  const load = useRef(async () => {});
  useEffect(() => {
    let on = true;
    load.current = async () => {
      const r = await fetch(`/api/chat?event=${e.id}`).catch(() => null);
      if (!on || !r) return; // offline: the next try catches up
      if (r.status === 404 || r.status === 401) { setClosed(true); return; }
      if (r.ok) { const j = await r.json() as { lines: ChatLine[] }; if (on) setLines((x) => (x.length === j.lines.length && x.at(-1)?.id === j.lines.at(-1)?.id && x[0]?.id === j.lines[0]?.id ? x : j.lines)); }
    };
    const t = setInterval(() => { if (document.visibilityState === "visible") void load.current(); }, 5000);
    return () => { on = false; clearInterval(t); };
  }, [e.id]);
  const last = lines.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [last]);
  const send = () => go(async () => {
    const r = await attempt(sendMessage(e.id, text));
    if (!r.ok) { say(r.error); return; }
    setText(""); await load.current();
  });
  return (
    <div className="narrow chat">
      <Link href={`/e/${e.id}`} className="link back"><Icon name="left" size={18} />{e.title}</Link>
      <h1 className="page-title">Group chat</h1>
      <ul className="chat-lines" aria-live="polite">{lines.map((l) => <li key={l.id} data-mine={l.mine}>{!l.mine && <Link href={`/u/${l.person.id}`}><b>{l.person.name}</b></Link>}<p>{l.body}</p>
        {(l.mine || e.host || me?.owner) && <button type="button" aria-label={`Delete message: ${l.body.slice(0, 40)}`} onClick={() => go(async () => { const r = await attempt(removeMessage(l.id)); if (!r.ok) say(r.error); await load.current(); })}><Icon name="close" size={15} /></button>}</li>)}</ul>
      {!lines.length && <p className="hint">Say hello. Everyone who&apos;s coming can read this.</p>}
      <div ref={end} />
      {closed ? <p className="notice">This chat is closed.</p> : (
        <form className="chat-box" onSubmit={(ev) => { ev.preventDefault(); if (text.trim() && !busy) send(); }}>
          <label className="sr" htmlFor="chat-text">Message</label><input id="chat-text" value={text} maxLength={1000} autoComplete="off" placeholder="Message" onChange={(ev) => setText(ev.target.value)} />
          <button className="round" disabled={busy || !text.trim()} aria-label="Send"><Icon name="forward" /></button>
        </form>)}
    </div>
  );
}
