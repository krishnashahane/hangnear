"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useSyncExternalStore, useTransition } from "react";
import { attempt } from "@/lib/online";
import { addFriend, dropFriend, matchContacts, setBlock, setFollow, setPrivacy, setVerified } from "@/lib/people-actions";
import { setModerator } from "@/lib/security-actions";
import type { EventItem, Follow, FollowKind, Person, Result, Review, Score, Tie } from "@/lib/types";
import { Reviews, Stars } from "./after-event";
import { Empty, EventCard } from "./cards";
import { MuteButton } from "./down";
import { Icon } from "./icons";
import { eventPin, useMapPins, useStore } from "./store";
import { FreeTonight } from "./together";
import { dayOf, when } from "@/lib/time";
import { Dialog } from "./ui";
import { useT } from "@/i18n/client";

export const Verified = () => { const t = useT(); return <span className="verified"><Icon name="shield" size={17} /><span className="sr">{t("(checked host)")}</span></span>; };

/** Runs a change and says what happened. */
export function useDo() {
  const t = useT();
  const { say } = useStore();
  const [busy, start] = useTransition();
  return { busy, act: (change: () => Promise<Result>, done?: string, then?: () => void) => start(async () => {
    const r = await attempt(change());
    if (!r.ok) say(t.known(r.error)); else { if (done) say(done); then?.(); }
  }) };
}

export function FollowButton({ kind, target }: { kind: FollowKind; target: string }) {
  const t = useT();
  const { follows, me, need } = useStore();
  const { busy, act } = useDo();
  const on = follows.some((f) => f.kind === kind && f.target === target);
  return <button type="button" className={`btn small ${on ? "light" : ""}`} aria-pressed={on} disabled={busy} onClick={() => (me ? act(() => setFollow(kind, target, !on)) : need({ do: "follow", kind, target }))}>{on ? t("Following") : t("Follow")}</button>;
}

export function BlockDialog({ open, onClose, id, name }: { open: boolean; onClose: () => void; id: string; name: string }) {
  const t = useT();
  const { busy, act } = useDo();
  const router = useRouter();
  return (
    <Dialog open={open} onClose={onClose} title={t("Block {0}?", name)}>
      <p>{t("You won't see each other's events, messages or profile, and you'll be taken off each other's guest lists. We don't tell them. You can undo this in Friends.")}</p>
      <div className="pair"><button type="button" className="btn light" onClick={onClose}>{t("Cancel")}</button>
        <button type="button" className="btn bad" disabled={busy} onClick={() => act(() => setBlock(id, true), t("{0} is blocked", name), () => { onClose(); router.replace("/explore"); })}>{t("Block")}</button></div>
    </Dialog>
  );
}

function FriendButtons({ id, tie }: { id: string; tie: Tie }) {
  const t = useT();
  const { busy, act } = useDo();
  if (tie === "asks") return <span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => act(() => addFriend(id), t("You're friends now"))}>{t("Accept")}</button><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => dropFriend(id))}>{t("No")}</button></span>;
  if (tie === "none") return <button type="button" className="btn small" disabled={busy} onClick={() => act(() => addFriend(id), t("Asked. They'll see it in Friends."))}>{t("Add friend")}</button>;
  return <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => dropFriend(id))}>{tie === "asked" ? t("Cancel request") : t("Remove friend")}</button>;
}

const Face = ({ name }: { name: string }) => <span className="row-icon" aria-hidden="true"><b>{[...name][0]?.toUpperCase()}</b></span>;
export function PersonRow({ person: p, note, children }: { person: Person; note?: string; children?: React.ReactNode }) {
  return <li className="row-card"><Face name={p.name} /><span><Link href={`/u/${p.id}`}><b>{p.name}{p.verified && <Verified />}</b></Link>{note && <small>{note}</small>}</span>{children}</li>;
}

export function ProfileView({ person: p, tie, events, self, muted, score, reviews }: { muted: boolean; person: Person; tie: Tie; events: EventItem[]; self: boolean; score: Score | null; reviews: Review[] }) {
  const t = useT();
  const { me, now } = useStore();
  const { busy, act } = useDo();
  const [block, setBlocking] = useState(false);
  useMapPins(events.map((e) => eventPin(e, when(e, dayOf(now, e.tz), t))));
  return (
    <div className="narrow">
      <header className="you"><span className="face" aria-hidden="true">{[...p.name][0]?.toUpperCase()}</span><div><h1>{p.name}{p.verified && <Verified />}</h1><p className="hint">{self ? t("This is how others see you") : tie === "friends" ? t("You're friends") : tie === "asks" ? t("Wants to be friends") : p.verified ? t("Checked by hangnear") : t("On hangnear")}</p>{score && <p className="hint"><Stars score={score} /></p>}</div></header>
      {!self && <div className="wrap"><FriendButtons id={p.id} tie={tie} /><FollowButton kind="host" target={p.id} />{(tie === "friends" || muted) && <MuteButton id={p.id} name={p.name} muted={muted} />}<button type="button" className="btn small light" onClick={() => setBlocking(true)}>{t("Block")}</button>
        {me?.owner && <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setVerified(p.id, !p.verified), p.verified ? t("Badge removed") : t("Marked as checked"))}>{p.verified ? t("Remove badge") : t("Mark as checked host")}</button>}
        {me?.owner && <><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setModerator(p.id, true), t("They can now handle reports"))}>{t("Make moderator")}</button><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setModerator(p.id, false), t("They're an ordinary member now"))}>{t("Remove moderator")}</button></>}</div>}
      <section className="shelf"><div className="shelf-head"><h2>{t("Coming up")}</h2></div>
        {events.length ? <ul className="cards">{events.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul> : <p className="hint">{t("Nothing planned right now.")}</p>}</section>
      <Reviews list={reviews} />
      <BlockDialog open={block} onClose={() => setBlocking(false)} id={p.id} name={p.name} />
    </div>
  );
}

type Picked = { email?: string[] };
type Contacts = { select: (what: string[], how: { multiple: boolean }) => Promise<Picked[]> };
const contacts = () => (navigator as Navigator & { contacts?: Contacts }).contacts;
const never = () => () => {};

/** Finds friends from the phone's contacts, where the browser allows it, and sends invites everywhere else. */
function FindPeople() {
  const t = useT();
  const { me, say } = useStore();
  const [found, setFound] = useState<Person[] | null>(null);
  const [busy, start] = useTransition();
  const canPick = useSyncExternalStore(never, () => !!contacts()?.select, () => false);
  const invite = async () => {
    const url = `${location.origin}/u/${me!.id}`, text = t("Be my friend on hangnear, so we can see what's on together: {0}", url);
    try {
      if (navigator.share) await navigator.share({ title: "hangnear", text });
      else { await navigator.clipboard.writeText(url); say(t("Your link is copied. Send it to a friend.")); }
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) say(t("Your link: {0}", url)); }
  };
  const pick = () => start(async () => {
    let people: Picked[];
    try { people = await contacts()!.select(["email"], { multiple: true }); } catch { return; } // closed without choosing
    const emails = people.flatMap((p) => p.email ?? []).slice(0, 200);
    if (!emails.length) { say(t("Those contacts have no email address. Send them your link instead.")); return; }
    const r = await matchContacts(emails).catch(() => null);
    if (!r) say(t("That didn't go through. Check your connection and try again.")); else if (!r.ok) say(t.known(r.error)); else setFound(r.people);
  });
  return (
    <>
      <div className="menu">
        {canPick && <button type="button" onClick={pick} disabled={busy}><Icon name="phone" />{busy ? t("Looking…") : t("Find friends from contacts")}</button>}
        <button type="button" onClick={invite}><Icon name="share" />{t("Invite a friend")}</button>
      </div>
      <p className="hint">{canPick ? t("You choose which contacts to check. We compare them once and never save them.") : t("Send your link by WhatsApp, SMS or anything else. When they open it, they can add you.")}</p>
      {found && (found.length ? <ul className="plain-list">{found.map((p) => <PersonRow key={p.id} person={p} note={t("In your contacts")}><FriendButtons id={p.id} tie="none" /></PersonRow>)}</ul>
        : <p className="notice" role="status">{t("None of them can be found here yet. Send them your link to get them on board.")}</p>)}
    </>
  );
}

export function FriendsView({ friends, asks, asked, suggested, blocked, free }: { free: { on: boolean; friends: Person[] }; friends: Person[]; asks: Person[]; asked: Person[]; suggested: (Person & { shared: number })[]; blocked: Person[] }) {
  const t = useT();
  const { follows } = useStore();
  const { busy, act } = useDo();
  const list = (title: string, people: (Person & { shared?: number })[], tie: Tie) => people.length > 0 && (
    <section className="shelf"><div className="shelf-head"><h2>{title}</h2></div><ul className="plain-list">{people.map((p) => <PersonRow key={p.id} person={p} note={p.shared ? t(p.shared === 1 ? "{0} friend in common" : "{0} friends in common", p.shared) : undefined}><FriendButtons id={p.id} tie={tie} /></PersonRow>)}</ul></section>);
  const place = (f: Follow) => (f.kind === "host" ? `/u/${f.target}` : f.kind === "place" ? `/p/${f.target}` : null);
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Friends")}</h1>
      {friends.length > 0 && <FreeTonight on={free.on} friends={free.friends} />}
      <Link href="/plans" className="row-card vote-link"><span className="row-icon"><Icon name="calendar" size={28} /></span><span><b>{t("Plans and crews")}</b><small>{t("Pick an evening. It's on once enough of you say yes")}</small></span><Icon name="right" /></Link>
      <Link href="/home-safe" className="row-card"><span className="row-icon"><Icon name="shield" size={28} /></span><span><b>{t("Home safe")}</b><small>{t("A friend is told if you don't say you're home")}</small></span><Icon name="right" /></Link>
      <Link href="/split" className="row-card"><span className="row-icon"><Icon name="ticket" size={28} /></span><span><b>{t("Split the bill")}</b><small>{t("Friends pay you straight by UPI")}</small></span><Icon name="right" /></Link>
      <Link href="/vote" className="row-card vote-link"><span className="row-icon"><Icon name="check" size={28} /></span><span><b>{t("Pick something together")}</b><small>{t("Send friends a few events and let everyone vote")}</small></span><Icon name="right" /></Link>
      <FindPeople />
      {list(t("Want to be friends"), asks, "asks")}
      {list(t("Your friends"), friends, "friends")}
      {!friends.length && !asks.length && <Empty title={t("No friends here yet")}><p>{t("Friends can see which events you're into, and you can see theirs.")}</p></Empty>}
      {list(t("People you may know"), suggested, "none")}
      {list(t("Waiting for an answer"), asked, "asked")}
      {follows.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Following")}</h2></div><ul className="plain-list">{follows.map((f) => <li key={f.kind + f.target} className="row-card"><span className="row-icon"><Icon name={f.kind === "host" ? "user" : f.kind === "place" ? "star" : "pin"} size={26} /></span><span>{place(f) ? <Link href={place(f)!}><b>{f.label}</b></Link> : <b>{f.label}</b>}<small>{f.kind === "host" ? t("Host") : f.kind === "place" ? t("Place") : t("City or town")}</small></span><FollowButton kind={f.kind} target={f.target} /></li>)}</ul></section>}
      {blocked.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Blocked")}</h2></div><ul className="plain-list">{blocked.map((p) => <li key={p.id} className="row-card"><Face name={p.name} /><span><b>{p.name}</b></span><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setBlock(p.id, false), t("{0} is unblocked", p.name))}>{t("Unblock")}</button></li>)}</ul></section>}
    </div>
  );
}

export function PrivacyChoices({ start }: { start: { shareActivity: boolean; findable: boolean } }) {
  const t = useT();
  const { act } = useDo();
  const [now, flip] = useOptimistic(start, (x, c: Partial<typeof start>) => ({ ...x, ...c }));
  const row = (key: "shareActivity" | "findable", title: string, about: string) => (
    <label className="row-card"><span className="row-icon"><Icon name={key === "findable" ? "search" : "community"} size={26} /></span><span><b>{title}</b><small>{about}</small></span>
      <input type="checkbox" className="tick" checked={now[key]} onChange={(e) => { const on = e.target.checked; act(() => { flip({ [key]: on }); return setPrivacy(key, on); }, t("Saved")); }} /></label>);
  return (
    <section className="shelf"><div className="shelf-head"><h2>{t("Privacy")}</h2></div>
      {row("shareActivity", t("Show friends what I'm into"), t("Events you're interested in or going to"))}
      {row("findable", t("Let contacts find me"), t("People who already have your email can see your name, once your email is confirmed"))}
    </section>
  );
}
