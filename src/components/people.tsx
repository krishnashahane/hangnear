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
import { Icon } from "./icons";
import { eventPin, useMapPins, useStore } from "./store";
import { dayOf, when } from "@/lib/time";
import { Dialog } from "./ui";

export const Verified = () => <span className="verified"><Icon name="shield" size={17} /><span className="sr"> (checked host)</span></span>;

/** Runs a change and says what happened. */
function useDo() {
  const { say } = useStore();
  const [busy, start] = useTransition();
  return { busy, act: (change: () => Promise<Result>, done?: string, then?: () => void) => start(async () => {
    const r = await attempt(change());
    if (!r.ok) say(r.error); else { if (done) say(done); then?.(); }
  }) };
}

export function FollowButton({ kind, target }: { kind: FollowKind; target: string }) {
  const { follows } = useStore();
  const { busy, act } = useDo();
  const on = follows.some((f) => f.kind === kind && f.target === target);
  return <button type="button" className={`btn small ${on ? "light" : ""}`} aria-pressed={on} disabled={busy} onClick={() => act(() => setFollow(kind, target, !on))}>{on ? "Following" : "Follow"}</button>;
}

export function BlockDialog({ open, onClose, id, name }: { open: boolean; onClose: () => void; id: string; name: string }) {
  const { busy, act } = useDo();
  const router = useRouter();
  return (
    <Dialog open={open} onClose={onClose} title={`Block ${name}?`}>
      <p>You won&apos;t see each other&apos;s events, messages or profile, and you&apos;ll be taken off each other&apos;s guest lists. We don&apos;t tell them. You can undo this in Friends.</p>
      <div className="pair"><button type="button" className="btn light" onClick={onClose}>Cancel</button>
        <button type="button" className="btn bad" disabled={busy} onClick={() => act(() => setBlock(id, true), `${name} is blocked`, () => { onClose(); router.replace("/explore"); })}>Block</button></div>
    </Dialog>
  );
}

function FriendButtons({ id, tie }: { id: string; tie: Tie }) {
  const { busy, act } = useDo();
  if (tie === "asks") return <span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => act(() => addFriend(id), "You're friends now")}>Accept</button><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => dropFriend(id))}>No</button></span>;
  if (tie === "none") return <button type="button" className="btn small" disabled={busy} onClick={() => act(() => addFriend(id), "Asked. They'll see it in Friends.")}>Add friend</button>;
  return <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => dropFriend(id))}>{tie === "asked" ? "Cancel request" : "Remove friend"}</button>;
}

const Face = ({ name }: { name: string }) => <span className="row-icon" aria-hidden="true"><b>{[...name][0]?.toUpperCase()}</b></span>;
export function PersonRow({ person: p, note, children }: { person: Person; note?: string; children?: React.ReactNode }) {
  return <li className="row-card"><Face name={p.name} /><span><Link href={`/u/${p.id}`}><b>{p.name}{p.verified && <Verified />}</b></Link>{note && <small>{note}</small>}</span>{children}</li>;
}

export function ProfileView({ person: p, tie, events, self, score, reviews }: { person: Person; tie: Tie; events: EventItem[]; self: boolean; score: Score | null; reviews: Review[] }) {
  const { me, now } = useStore();
  const { busy, act } = useDo();
  const [block, setBlocking] = useState(false);
  useMapPins(events.map((e) => eventPin(e, when(e, dayOf(now, e.tz)))));
  return (
    <div className="narrow">
      <header className="you"><span className="face" aria-hidden="true">{[...p.name][0]?.toUpperCase()}</span><div><h1>{p.name}{p.verified && <Verified />}</h1><p className="hint">{self ? "This is how others see you" : tie === "friends" ? "You're friends" : tie === "asks" ? "Wants to be friends" : p.verified ? "Checked by hangnear" : "On hangnear"}</p>{score && <p className="hint"><Stars score={score} /></p>}</div></header>
      {!self && <div className="wrap"><FriendButtons id={p.id} tie={tie} /><FollowButton kind="host" target={p.id} /><button type="button" className="btn small light" onClick={() => setBlocking(true)}>Block</button>
        {me?.owner && <button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setVerified(p.id, !p.verified), p.verified ? "Badge removed" : "Marked as checked")}>{p.verified ? "Remove badge" : "Mark as checked host"}</button>}
        {me?.owner && <><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setModerator(p.id, true), "They can now handle reports")}>Make moderator</button><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setModerator(p.id, false), "They're an ordinary member now")}>Remove moderator</button></>}</div>}
      <section className="shelf"><div className="shelf-head"><h2>Coming up</h2></div>
        {events.length ? <ul className="cards">{events.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul> : <p className="hint">Nothing planned right now.</p>}</section>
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
  const { me, say } = useStore();
  const [found, setFound] = useState<Person[] | null>(null);
  const [busy, start] = useTransition();
  const canPick = useSyncExternalStore(never, () => !!contacts()?.select, () => false);
  const invite = async () => {
    const url = `${location.origin}/u/${me!.id}`, text = `Be my friend on hangnear, so we can see what's on together: ${url}`;
    try {
      if (navigator.share) await navigator.share({ title: "hangnear", text });
      else { await navigator.clipboard.writeText(url); say("Your link is copied. Send it to a friend."); }
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) say(`Your link: ${url}`); }
  };
  const pick = () => start(async () => {
    let people: Picked[];
    try { people = await contacts()!.select(["email"], { multiple: true }); } catch { return; } // closed without choosing
    const emails = people.flatMap((p) => p.email ?? []).slice(0, 200);
    if (!emails.length) { say("Those contacts have no email address. Send them your link instead."); return; }
    const r = await matchContacts(emails).catch(() => null);
    if (!r) say("That didn't go through. Check your connection and try again."); else if (!r.ok) say(r.error); else setFound(r.people);
  });
  return (
    <>
      <div className="menu">
        {canPick && <button type="button" onClick={pick} disabled={busy}><Icon name="phone" />{busy ? "Looking…" : "Find friends from contacts"}</button>}
        <button type="button" onClick={invite}><Icon name="share" />Invite a friend</button>
      </div>
      <p className="hint">{canPick ? "You choose which contacts to check. We compare them once and never save them." : "Send your link by WhatsApp, SMS or anything else. When they open it, they can add you."}</p>
      {found && (found.length ? <ul className="plain-list">{found.map((p) => <PersonRow key={p.id} person={p} note="In your contacts"><FriendButtons id={p.id} tie="none" /></PersonRow>)}</ul>
        : <p className="notice" role="status">None of them can be found here yet. Send them your link to get them on board.</p>)}
    </>
  );
}

export function FriendsView({ friends, asks, asked, suggested, blocked }: { friends: Person[]; asks: Person[]; asked: Person[]; suggested: (Person & { shared: number })[]; blocked: Person[] }) {
  const { follows } = useStore();
  const { busy, act } = useDo();
  const list = (title: string, people: (Person & { shared?: number })[], tie: Tie) => people.length > 0 && (
    <section className="shelf"><div className="shelf-head"><h2>{title}</h2></div><ul className="plain-list">{people.map((p) => <PersonRow key={p.id} person={p} note={p.shared ? `${p.shared} ${p.shared === 1 ? "friend" : "friends"} in common` : undefined}><FriendButtons id={p.id} tie={tie} /></PersonRow>)}</ul></section>);
  const place = (f: Follow) => (f.kind === "host" ? `/u/${f.target}` : f.kind === "place" ? `/p/${f.target}` : null);
  return (
    <div className="narrow">
      <h1 className="page-title">Friends</h1>
      <FindPeople />
      {list("Want to be friends", asks, "asks")}
      {list("Your friends", friends, "friends")}
      {!friends.length && !asks.length && <Empty title="No friends here yet"><p>Friends can see which events you&apos;re into, and you can see theirs.</p></Empty>}
      {list("People you may know", suggested, "none")}
      {list("Waiting for an answer", asked, "asked")}
      {follows.length > 0 && <section className="shelf"><div className="shelf-head"><h2>Following</h2></div><ul className="plain-list">{follows.map((f) => <li key={f.kind + f.target} className="row-card"><span className="row-icon"><Icon name={f.kind === "host" ? "user" : f.kind === "place" ? "star" : "pin"} size={26} /></span><span>{place(f) ? <Link href={place(f)!}><b>{f.label}</b></Link> : <b>{f.label}</b>}<small>{f.kind === "host" ? "Host" : f.kind === "place" ? "Place" : "City or town"}</small></span><FollowButton kind={f.kind} target={f.target} /></li>)}</ul></section>}
      {blocked.length > 0 && <section className="shelf"><div className="shelf-head"><h2>Blocked</h2></div><ul className="plain-list">{blocked.map((p) => <li key={p.id} className="row-card"><Face name={p.name} /><span><b>{p.name}</b></span><button type="button" className="btn small light" disabled={busy} onClick={() => act(() => setBlock(p.id, false), `${p.name} is unblocked`)}>Unblock</button></li>)}</ul></section>}
    </div>
  );
}

export function PrivacyChoices({ start }: { start: { shareActivity: boolean; findable: boolean } }) {
  const { act } = useDo();
  const [now, flip] = useOptimistic(start, (x, c: Partial<typeof start>) => ({ ...x, ...c }));
  const row = (key: "shareActivity" | "findable", title: string, about: string) => (
    <label className="row-card"><span className="row-icon"><Icon name={key === "findable" ? "search" : "community"} size={26} /></span><span><b>{title}</b><small>{about}</small></span>
      <input type="checkbox" className="tick" checked={now[key]} onChange={(e) => { const on = e.target.checked; act(() => { flip({ [key]: on }); return setPrivacy(key, on); }, "Saved"); }} /></label>);
  return (
    <section className="shelf"><div className="shelf-head"><h2>Privacy</h2></div>
      {row("shareActivity", "Show friends what I'm into", "Events you're interested in or going to")}
      {row("findable", "Let contacts find me", "People who already have your email can see your name, once your email is confirmed")}
    </section>
  );
}
