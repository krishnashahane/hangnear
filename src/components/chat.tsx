"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useT } from "@/i18n/client";
import { muteChat, pinMessage, react, removeMessage, sendMessage } from "@/lib/going-actions";
import { attempt } from "@/lib/online";
import { clock, dayOf, daysBetween, longDay } from "@/lib/time";
import type { ChatLine, ChatPage, Result } from "@/lib/types";
import { REACTIONS } from "@/lib/reactions";
import { Icon } from "./icons";
import { useStore } from "./store";
import { Dialog } from "./ui";

type Waiting = { id: string; body: string; reply: ChatLine["reply"]; failed: boolean };
const letter = (name: string) => [...name][0]?.toUpperCase();
const never = () => () => {};
const near = (a: ChatLine, b: ChatLine) => a.person.id === b.person.id && Date.parse(b.at) - Date.parse(a.at) < 5 * 60_000;
/** What scrolls: the panel on a computer, the page on a phone. */
function scrollerOf(el: HTMLElement) {
  for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  return document.scrollingElement!;
}
/** Keeps older messages already on screen, and trusts the server for the latest ones. */
function merge(old: ChatPage, now: ChatPage): ChatPage {
  const at = now.lines.length ? old.lines.findIndex((l) => l.id === now.lines[0]!.id) : -1;
  return at > 0 ? { ...now, lines: [...old.lines.slice(0, at), ...now.lines], more: old.more } : now;
}

export function ChatView({ event: e, start, reading }: { event: { id: string; title: string; host: boolean; ownerId: string; tz: string }; start: ChatPage; reading: { readAt: string | null; muted: boolean } }) {
  const t = useT();
  const { say, me, now } = useStore();
  const [chat, setChat] = useState(start);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [text, setText] = useState("");
  const [answering, setAnswering] = useState<ChatLine["reply"]>(null);
  const [chosen, setChosen] = useState<ChatLine | null>(null);
  const [closed, setClosed] = useState(false);
  const [muted, setMuted] = useState(reading.muted);
  const [away, setAway] = useState(false); // scrolled up, reading older messages
  const [missed, setMissed] = useState(false);
  const [older, setOlder] = useState(false);
  const [, go] = useTransition();
  const zone = useSyncExternalStore(never, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => e.tz);
  const list = useRef<HTMLUListElement>(null), end = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null);
  const keep = useRef<{ id: string; top: number } | null>(null), atEnd = useRef(true), turn = useRef(0), used = useRef(0), shown = useRef(start.lines.at(-1)?.id);
  const { lines } = chat, last = lines.at(-1);
  // Where the unread part begins, as it was when the page opened.
  const [firstNew] = useState(() => (reading.readAt ? start.lines.find((l) => !l.mine && l.at > reading.readAt!)?.id : undefined));

  const load = useCallback(async () => {
    const mine = ++turn.current;
    const r = await fetch(`/api/chat?event=${e.id}`).catch(() => null);
    if (!r || mine <= used.current) return; // offline, or something newer is already on screen
    if (r.status === 404 || r.status === 401) { setClosed(true); return; }
    if (!r.ok) return;
    const page = await r.json() as ChatPage;
    if (mine <= used.current) return;
    used.current = mine;
    const newest = page.lines.at(-1);
    if (newest && newest.id !== shown.current) { if (shown.current && !newest.mine && !atEnd.current) setMissed(true); shown.current = newest.id; }
    setChat((old) => { const next = merge(old, page); return JSON.stringify(next) === JSON.stringify(old) ? old : next; });
    setWaiting((w) => (w.some((x) => page.lines.some((l) => l.id === x.id)) ? w.filter((x) => !page.lines.some((l) => l.id === x.id)) : w));
  }, [e.id]);
  useEffect(() => {
    const asked = turn, done = used, look = () => { if (document.visibilityState === "visible") void load(); };
    look();
    const timer = setInterval(look, 4000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); done.current = asked.current; };
  }, [load]);

  useEffect(() => {
    const watch = new IntersectionObserver(([x]) => { atEnd.current = x!.isIntersecting; setAway(!x!.isIntersecting); if (x!.isIntersecting) setMissed(false); }, { rootMargin: "0px 0px 120px 0px" });
    if (end.current) watch.observe(end.current);
    return () => watch.disconnect();
  }, []);
  const toEnd = () => { if (end.current) { const s = scrollerOf(end.current); s.scrollTop = s.scrollHeight; } };
  // New messages bring the page down only if the reader was already at the end.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current || atEnd.current) toEnd();
    opened.current = true;
  }, [last?.id]);
  // Older messages arrive above without moving what is being read.
  useLayoutEffect(() => {
    const k = keep.current, el = k && document.getElementById(`m-${k.id}`);
    if (k && el) { scrollerOf(el).scrollTop += el.getBoundingClientRect().top - k.top; keep.current = null; }
  }, [lines]);
  useLayoutEffect(() => { const b = box.current; if (b) { b.style.height = "auto"; b.style.height = `${Math.min(b.scrollHeight, 160)}px`; } }, [text]);

  const earlier = async () => {
    const first = lines[0];
    if (!first || older) return;
    setOlder(true);
    const r = await fetch(`/api/chat?event=${e.id}&before=${first.id}`).catch(() => null);
    if (r?.ok) {
      const page = await r.json() as ChatPage, el = document.getElementById(`m-${first.id}`);
      if (el) keep.current = { id: first.id, top: el.getBoundingClientRect().top };
      setChat((c) => (c.lines[0]?.id === first.id ? { ...c, lines: [...page.lines, ...c.lines], more: page.more } : c));
    } else say(t("That didn't go through. Check your connection and try again."));
    setOlder(false);
  };
  const deliver = (m: Waiting) => go(async () => {
    const r = await attempt(sendMessage({ id: m.id, eventId: e.id, body: m.body, replyTo: m.reply?.id ?? null }));
    if (r.ok) { await load(); return; }
    say(t.known(r.error));
    setWaiting((w) => w.map((x) => (x.id === m.id ? { ...x, failed: true } : x)));
  });
  const send = () => {
    const body = text.trim();
    if (!body) return;
    const m: Waiting = { id: crypto.randomUUID(), body, reply: answering, failed: false };
    setWaiting((w) => [...w, m]); setText(""); setAnswering(null);
    requestAnimationFrame(toEnd);
    deliver(m);
  };
  const change = (work: () => Promise<Result>, done?: string) => go(async () => {
    const r = await attempt(work());
    if (!r.ok) say(t.known(r.error)); else if (done) say(done);
    await load();
  });
  const mark = (l: ChatLine, emoji: string) => {
    const had = l.reactions.find((x) => x.mine)?.emoji, next = had === emoji ? null : emoji;
    used.current = turn.current; // answers already on their way don't know about this yet
    setChat((c) => ({ ...c, lines: c.lines.map((x) => {
      if (x.id !== l.id) return x;
      const rest = x.reactions.map((r) => (r.mine ? { ...r, n: r.n - 1, mine: false } : r)).filter((r) => r.n > 0);
      return { ...x, reactions: !next ? rest : rest.some((r) => r.emoji === next) ? rest.map((r) => (r.emoji === next ? { ...r, n: r.n + 1, mine: true } : r)) : [...rest, { emoji: next, n: 1, mine: true }] };
    }) }));
    change(() => react(l.id, next));
  };
  const jump = (id: string) => { const el = document.getElementById(`m-${id}`); if (el) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); } else say(t("That message is further up. Tap Earlier messages.")); };
  const today = dayOf(now, zone);
  const dayName = (day: string) => { const n = daysBetween(day, today); return n === 0 ? t("Today") : n === 1 ? t("Yesterday") : longDay(day, t); };
  const quote = (r: NonNullable<ChatLine["reply"]>) => <><b>{r.name}</b><span>{r.body}</span></>;
  const mayDelete = chosen && (chosen.mine || e.host || me?.owner);

  return (
    <div className="narrow chat">
      <Link href={`/e/${e.id}`} className="link back"><Icon name="left" size={18} />{e.title}</Link>
      <header className="chat-head">
        <div><h1 className="page-title">{t("Group chat")}</h1><p className="hint">{chat.people > 1 ? t("{0} people. Closes a day after the event.", chat.people) : t("Only you so far. Closes a day after the event.")}</p></div>
        <button type="button" className="btn small light" aria-pressed={muted} onClick={() => { const to = !muted; setMuted(to); go(async () => { const r = await attempt(muteChat(e.id, to)); if (!r.ok) setMuted(!to); say(!r.ok ? t.known(r.error) : to ? t("Muted. We won't tell you about new messages.") : t("We'll tell you about new messages.")); }); }}><Icon name="bell" size={18} />{muted ? t("Muted") : t("Mute")}</button>
      </header>
      {chat.pinned && <div className="chat-pin"><Icon name="pin" size={20} /><button type="button" onClick={() => jump(chat.pinned!.id)}><b>{t("Pinned by the host")}</b><span>{chat.pinned.body}</span></button>
        {e.host && <button type="button" className="chat-x" aria-label={t("Unpin")} onClick={() => change(() => pinMessage(chat.pinned!.id, false))}><Icon name="close" size={16} /></button>}</div>}
      {chat.more && <button type="button" className="btn small light chat-earlier" disabled={older} onClick={() => void earlier()}>{older ? t("Loading…") : t("Earlier messages")}</button>}
      <ul className="chat-lines" ref={list} aria-live="polite" aria-relevant="additions">{lines.flatMap((l, i) => {
        const before = lines[i - 1], day = dayOf(l.at, zone), newDay = !before || dayOf(before.at, zone) !== day, fresh = l.id === firstNew;
        const first = newDay || fresh || !near(before!, l), next = lines[i + 1], tail = !next || !near(l, next) || dayOf(next.at, zone) !== day;
        return [
          newDay && <li key={`d-${day}`} className="chat-day">{dayName(day)}</li>,
          fresh && <li key="new" className="chat-day" data-new="true">{t("New messages")}</li>,
          <li key={l.id} id={`m-${l.id}`} tabIndex={-1} data-mine={l.mine} data-first={first}>
            {!l.mine && <span className="chat-face" aria-hidden="true">{first && letter(l.person.name)}</span>}
            <div className="chat-side">
              {first && !l.mine && <p className="chat-name"><Link href={`/u/${l.person.id}`}><b>{l.person.name}</b></Link>{l.person.id === e.ownerId && <span className="chat-host">{t("Host")}</span>}</p>}
              <div className="chat-row">
                <div className="bubble">{l.reply && <button type="button" className="chat-quote" onClick={() => jump(l.reply!.id)}>{quote(l.reply)}</button>}<p>{l.body}</p></div>
                <button type="button" className="chat-more" aria-label={t("Options for message: {0}", l.body.slice(0, 40))} onClick={() => setChosen(l)}><Icon name="more" size={18} /></button>
              </div>
              {l.reactions.length > 0 && <div className="chat-marks">{l.reactions.map((r) => <button key={r.emoji} type="button" aria-pressed={r.mine} aria-label={`${r.emoji} ${r.n}`} disabled={closed} onClick={() => mark(l, r.emoji)}>{r.emoji}<span>{r.n}</span></button>)}</div>}
              {tail && <time dateTime={l.at}>{clock(l.at, zone)}</time>}
            </div>
          </li>];
      })}
        {waiting.filter((w) => !lines.some((l) => l.id === w.id)).map((w) => <li key={w.id} data-mine="true" data-first="true"><div className="chat-side">
          <div className="chat-row"><div className="bubble" data-waiting="true">{w.reply && <span className="chat-quote">{quote(w.reply)}</span>}<p>{w.body}</p></div></div>
          {w.failed ? <span className="chat-failed"><b>{t("Not sent")}</b><button type="button" className="link" onClick={() => { setWaiting((all) => all.map((x) => (x.id === w.id ? { ...x, failed: false } : x))); deliver(w); }}>{t("Try again")}</button><button type="button" className="link" onClick={() => setWaiting((all) => all.filter((x) => x.id !== w.id))}>{t("Discard")}</button></span> : <time>{t("Sending…")}</time>}
        </div></li>)}
      </ul>
      {!lines.length && !waiting.length && <p className="notice">{t("Say hello. Everyone who's coming can read this.")}</p>}
      <div ref={end} className="chat-end" />
      {closed ? <p className="notice" role="status">{t("This chat is closed.")}</p> : (
        <form className="chat-box" onSubmit={(ev) => { ev.preventDefault(); send(); }}>
          {away && missed && <button type="button" className="btn small chat-jump" onClick={toEnd}><Icon name="down" size={18} />{t("New messages")}</button>}
          {answering && <div className="chat-answering"><span className="chat-quote">{quote(answering)}</span><button type="button" className="chat-x" aria-label={t("Cancel reply")} onClick={() => setAnswering(null)}><Icon name="close" size={16} /></button></div>}
          <div className="chat-write">
            <label className="sr" htmlFor="chat-text">{t("Message")}</label>
            <textarea id="chat-text" ref={box} rows={1} value={text} maxLength={1000} autoComplete="off" placeholder={t("Message")} onChange={(ev) => setText(ev.target.value)}
              onKeyDown={(ev) => { if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) { ev.preventDefault(); send(); } }} />
            <button className="round" disabled={!text.trim()} aria-label={t("Send")}><Icon name="forward" /></button>
          </div>
        </form>)}
      <Dialog open={!!chosen} onClose={() => setChosen(null)} title={t("Message")}>{chosen && <>
        <p className="chat-picked">{chosen.body}</p>
        {!closed && <div className="chat-react" role="group" aria-label={t("React")}>{REACTIONS.map((x) => <button key={x} type="button" aria-label={x} aria-pressed={chosen.reactions.some((r) => r.mine && r.emoji === x)} onClick={() => { mark(chosen, x); setChosen(null); }}>{x}</button>)}</div>}
        <div className="menu">
          {!closed && <button type="button" onClick={() => { setAnswering({ id: chosen.id, name: chosen.person.name, body: chosen.body.slice(0, 140) }); setChosen(null); setTimeout(() => box.current?.focus(), 0); }}><Icon name="reply" />{t("Reply")}</button>}
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(chosen.body).then(() => say(t("Copied")), () => say(t("Couldn't copy that."))); setChosen(null); }}><Icon name="copy" />{t("Copy text")}</button>
          {e.host && !closed && (chat.pinned?.id === chosen.id
            ? <button type="button" onClick={() => { change(() => pinMessage(chosen.id, false)); setChosen(null); }}><Icon name="pin" />{t("Unpin")}</button>
            : <button type="button" onClick={() => { change(() => pinMessage(chosen.id, true), t("Pinned for everyone")); setChosen(null); }}><Icon name="pin" />{t("Pin to the top")}</button>)}
          {!chosen.mine && <Link href={`/u/${chosen.person.id}`}><Icon name="user" />{t("See profile or block")}</Link>}
          {mayDelete && <button type="button" className="danger" onClick={() => { const id = chosen.id; change(async () => { const r = await removeMessage(id); if (r.ok) setChat((c) => ({ ...c, lines: c.lines.filter((x) => x.id !== id) })); return r; }, t("Message deleted")); setChosen(null); }}><Icon name="trash" />{t("Delete message")}</button>}
        </div></>}
      </Dialog>
    </div>
  );
}
