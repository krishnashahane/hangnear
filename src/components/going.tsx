"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { encode } from "uqr";
import { buyTicket, checkIn, setGoing } from "@/lib/going-actions";
import { messageGuests } from "@/lib/host-actions";
import { attempt } from "@/lib/online";
import { price } from "@/lib/money";
import type { EventItem, Person, Rsvp } from "@/lib/types";
import { Icon } from "./icons";
import { PersonRow } from "./people";
import { useStore } from "./store";
import { Dialog, Field } from "./ui";
import { useT } from "@/i18n/client";

export function Qr({ text, label }: { text: string; label?: string }) {
  const t = useT(), { data, size } = encode(text, { ecc: "M", border: 3 });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? t("Your ticket as a QR code")} shapeRendering="crispEdges"><path fill="#fff" d={`M0 0h${size}v${size}H0z`} /><path d={path} /></svg>;
}

export function GoingCard({ event: e, mine, rsvp, fits }: { event: EventItem; mine: boolean; rsvp: Rsvp; fits: boolean }) {
  const t = useT();
  const { say, now, me, need } = useStore();
  const [busy, start] = useTransition();
  const [ticket, setTicket] = useState(false);
  const full = e.spots !== null && e.going >= e.spots;
  const set = (on: boolean) => start(async () => {
    const r = await attempt(setGoing(e.id, on)) as Awaited<ReturnType<typeof setGoing>>;
    say(!r.ok ? t.known(r.error) : !on ? (r.money === "back" ? t("You're off the list, and your money is on its way back") : t("You're off the list")) : r.state === "waiting" ? t("It's full, so you're on the waitlist") : t("You're going!"));
  });
  const paying = e.ticketed && !rsvp;
  const buy = () => start(async () => { const r = await attempt(buyTicket(e.id)) as Awaited<ReturnType<typeof buyTicket>>; if (r.ok && r.url) location.assign(r.url); else if (!r.ok) say(t.known(r.error)); });
  // What someone gets back depends on when they leave, so it's said before they decide.
  const late = Date.parse(e.startsAt) - now < 86_400_000, [sure, setSure] = useState(false);
  if (mine) return <Link href={`/e/${e.id}/guests`} className="row-card"><span className="row-icon"><Icon name="list" size={28} /></span><span><b>{t("Guest list")}</b><small>{e.spots ? t("{0} coming, {1} spots.", e.going, e.spots) : t("{0} coming.", e.going)} {t("Check people in at the door.")}</small></span><Icon name="right" /></Link>;
  if (me && !rsvp && !fits) return <div className="row-card stacked"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{e.audience === "women" ? t("Women only") : t("Students only")}</b><small>{t("You need to be checked once before you can join.")}</small></span><span className="row-end"><Link className="btn small" href="/verify">{t("Get checked")}</Link></span></div>;
  return (
    <div className="row-card stacked">
      <span className="row-icon"><Icon name="ticket" size={28} /></span>
      <span><b>{!rsvp ? (full ? t("This one is full") : t("Coming along?")) : rsvp.state === "going" ? (rsvp.checkedIn ? t("You're checked in") : t("You're going")) : t("You're on the waitlist")}</b>
        <small>{paying ? (full ? t("All tickets are taken") : t("Pay by UPI or card. Full refund until a day before.")) : !rsvp ? (full ? t("Join the waitlist and a free spot is yours automatically") : e.spots ? t(e.spots - e.going === 1 ? "{0} spot left" : "{0} spots left", e.spots - e.going) : t("Tell the host you're coming")) : rsvp.state === "going" ? t("Show your ticket at the door") : rsvp.ahead ? t("{0} ahead of you", rsvp.ahead) : t("You're next in line")}</small></span>
      <span className="row-end">
        {rsvp?.state === "going" && !rsvp.checkedIn && <button type="button" className="btn small" onClick={() => setTicket(true)}>{t("Ticket")}</button>}
        <button type="button" className={`btn small ${rsvp ? "light" : ""}`} disabled={busy || (paying && full)} onClick={() => (!me ? need(paying ? { do: "open", path: `/e/${e.id}` } : { do: "going", id: e.id }) : paying ? buy() : rsvp && e.ticketed ? setSure(true) : set(!rsvp))}>{paying ? (full ? t("Sold out") : t("Buy ticket · {0}", price(e.price, e.currency, t))) : rsvp ? t("Leave") : full ? t("Join waitlist") : t("I'm going")}</button>
      </span>
      {rsvp && e.ticketed && <Dialog open={sure} onClose={() => setSure(false)} title={t("Give up your ticket?")}>
        <p>{late ? t("The event starts in less than a day, so you only get your money back if the host changed it after you paid, or cancels it.") : t("You get all your money back. Banks usually take a few days.")}</p>
        <div className="pair"><button type="button" className="btn light" onClick={() => setSure(false)}>{t("Keep it")}</button><button type="button" className="btn bad" disabled={busy} onClick={() => { setSure(false); set(false); }}>{t("Leave")}</button></div></Dialog>}
      {rsvp && <Dialog open={ticket} onClose={() => setTicket(false)} title={t("Your ticket")}>
        <TicketCode id={e.id} code={rsvp.code} />
        <p className="hint">{t("The host scans this with their phone's camera. It works once, so don't share it.")}</p>
      </Dialog>}
    </div>
  );
}
const TicketCode = ({ id, code }: { id: string; code: string }) => <Qr text={`${location.origin}/e/${id}/door?c=${code}`} />;

/** One short note to everyone who's coming, as a notification. */
function MessageGuests({ id, n }: { id: string; n: number }) {
  const t = useT();
  const { say } = useStore();
  const [open, setOpen] = useState(false), [bad, setBad] = useState(""), [busy, start] = useTransition();
  return (
    <>
      <button type="button" className="btn small light" onClick={() => setOpen(true)} aria-haspopup="dialog"><Icon name="chat" size={18} />{t("Message everyone going")}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("Message everyone going")}>
        <form className="form" onSubmit={(ev) => { ev.preventDefault(); const text = String(new FormData(ev.currentTarget).get("text") ?? ""); start(async () => { const r = await attempt(messageGuests(id, text)); if (r.ok) { setOpen(false); setBad(""); say(t("Sent")); } else setBad(t.known(r.error)); }); }}>
          <Field label={t("Message")} name="text" error={bad} hint={t(n === 1 ? "Goes to {0} person as a notification. Up to 3 a day." : "Goes to {0} people as a notification. Up to 3 a day.", n)}>{(p) => <input {...p} required maxLength={300} />}</Field>
          <button className="btn wide" disabled={busy}>{t("Send")}</button>
        </form>
      </Dialog>
    </>
  );
}

type Guest = Person & { state: "going" | "waiting"; checkedIn: boolean };
export function GuestList({ event: e, guests }: { event: { id: string; title: string }; guests: Guest[] }) {
  const t = useT();
  const { say } = useStore();
  const [busy, start] = useTransition();
  const coming = guests.filter((g) => g.state === "going"), waiting = guests.filter((g) => g.state === "waiting");
  return (
    <div className="narrow">
      <Link href={`/e/${e.id}`} className="link back"><Icon name="left" size={18} />{e.title}</Link>
      <h1 className="page-title">{t("Guest list")}</h1>
      <p className="hint">{t("{0} of {1} checked in. Point your phone's camera at a guest's ticket, or tap Check in.", coming.filter((g) => g.checkedIn).length, coming.length)}</p>
      {coming.length > 0 && <MessageGuests id={e.id} n={coming.length} />}
      <ul className="plain-list">{coming.map((g) => <PersonRow key={g.id} person={g} note={g.checkedIn ? t("Checked in") : undefined}>{g.checkedIn ? <Icon name="check" size={26} /> : <button type="button" className="btn small" disabled={busy} onClick={() => start(async () => { const r = await attempt(checkIn(e.id, { userId: g.id })); say(r.ok ? t("{0} is in", g.name) : t.known(r.error)); })}>{t("Check in")}<span className="sr"> {g.name}</span></button>}</PersonRow>)}</ul>
      {!coming.length && <p className="notice">{t("Nobody has said they're coming yet. Share your event to get the word out.")}</p>}
      {waiting.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Waitlist")}</h2></div><ul className="plain-list">{waiting.map((g) => <PersonRow key={g.id} person={g} />)}</ul></section>}
    </div>
  );
}

/** Where a scanned ticket lands. Nothing changes until the host taps the button. */
export function DoorView({ event: e, code, guest }: { event: { id: string; title: string }; code: string; guest: (Person & { state: string; checkedIn: boolean }) | null }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const no = !guest ? t("That ticket isn't for this event.") : guest.checkedIn && !said ? t("Already checked in.") : guest.state !== "going" ? t("They're still on the waitlist.") : null;
  return (
    <div className="narrow">
      <p className="hint">{e.title}</p><h1 className="page-title">{guest?.name ?? t("Unknown ticket")}</h1>
      {said ? <p className={`notice ${said.ok ? "good-notice" : ""}`} role="status">{said.text}</p> : no ? <p className="notice" role="alert">{no}</p>
        : <button type="button" className="btn wide" disabled={busy} onClick={() => start(async () => { const r = await attempt(checkIn(e.id, { code })); setSaid({ ok: r.ok, text: r.ok ? t("{0} is in. Enjoy!", guest!.name) : t.known(r.error) }); })}>{t("Check in")}</button>}
      <p><Link className="link" href={`/e/${e.id}/guests`}>{t("Guest list")}</Link></p>
    </div>
  );
}
