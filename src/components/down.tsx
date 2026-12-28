"use client";

import Link from "next/link";
import { answerDown, askDown, setMute } from "@/lib/down-actions";
import { dropAskLink, makeAskLink } from "@/lib/link-actions";
import { dayOf, when } from "@/lib/time";
import type { Ask, EventItem, LinkAsk, Pal } from "@/lib/types";
import { Icon } from "./icons";
import { PersonRow, useDo } from "./people";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { useT } from "@/i18n/client";

/** Yes and No, or what was already said. */
export function Answer({ ask: a }: { ask: Ask }) {
  const t = useT();
  const { busy, act } = useDo();
  if (a.answer) return <span className="row-end"><span className="hint">{a.answer === "yes" ? t("You said yes") : t("You said no")}</span></span>;
  const say = (yes: boolean) => act(() => answerDown(a.id, yes), t("We told {0}", a.from.name));
  return <span className="row-end"><button type="button" className="btn small" disabled={busy} onClick={() => say(true)}>{t("Yes")}</button><button type="button" className="btn small light" disabled={busy} onClick={() => say(false)}>{t("No")}</button></span>;
}

/** "Down?" from a friend, on the event's own page. */
export const AskCard = ({ ask: a }: { ask: Ask }) => {
  const t = useT();
  return <div className="row-card stacked asked"><span className="row-icon"><Icon name="community" size={28} /></span><span><Link href={`/u/${a.from.id}`}><b>{a.from.name}</b></Link><small>{t("wants to go. You in?")}</small></span><Answer ask={a} /></div>;
};

export function MuteButton({ id, name, muted }: { id: string; name: string; muted: boolean }) {
  const t = useT();
  const { busy, act } = useDo();
  return <button type="button" className="btn small light" aria-pressed={muted} disabled={busy} onClick={() => act(() => setMute(id, !muted), muted ? t("{0} can ask you along again", name) : t("You won't get invites from {0}", name))}>{muted ? t("Unmute invites") : t("Mute invites")}</button>;
}

/** For friends who aren't on hangnear: they answer from a link, without an account. */
function LinkPart({ event: e, link }: { event: EventItem; link: LinkAsk | null }) {
  const t = useT();
  const { busy, act } = useDo();
  const { now, say } = useStore();
  if (!link) return <div className="menu"><button type="button" disabled={busy} onClick={() => act(() => makeAskLink(e.id))}><Icon name="chat" />{t("Ask on WhatsApp")}</button></div>;
  const url = `${location.origin}/down/${link.code}`, text = t("I want to go to {0}, {1} at {2}. You in? Tap to say yes or no: {3}", e.title, when(e, dayOf(now, e.tz), t), e.venue, url);
  const copy = async () => { try { await navigator.clipboard.writeText(url); say(t("Link copied")); } catch { say(t("Your link: {0}", url)); } };
  return (
    <>
      <div className="menu"><a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" />{t("Send it on WhatsApp")}</a><button type="button" onClick={copy}><Icon name="copy" />{t("Copy the link")}</button><button type="button" disabled={busy} onClick={() => act(() => dropAskLink(e.id), t("The link is off"))}><Icon name="close" />{t("Turn the link off")}</button></div>
      <p className="hint">{t("They say yes or no from the link, no account needed. Anyone who has it can answer.")}</p>
      {link.answers.length > 0 && <ul className="plain-list" aria-label={t("Answers from your link")}>{link.answers.map((a) => <li key={a.id} className="row-card"><span className="row-icon" aria-hidden="true"><b>{[...a.name][0]?.toUpperCase()}</b></span><span><b>{a.name}</b><small>{a.answer === "yes" ? t("Is in!") : t("Can't make it")}</small></span><Icon name={a.answer === "yes" ? "check" : "close"} size={24} /></li>)}</ul>}
    </>
  );
}

/** Picks a friend to ask along. The server checks that they really are friends, and that it's the first time. */
export function DownDialog({ event: e, pals, link, open, onClose }: { event: EventItem; pals: Pal[]; link: LinkAsk | null; open: boolean; onClose: () => void }) {
  const t = useT();
  const { busy, act } = useDo();
  return (
    <Dialog open={open} onClose={onClose} title={t("Who's down?")}>
      <LinkPart event={e} link={link} />
      {pals.length ? <>
        <p className="hint">{t("Pick a friend. They get one invite, and you hear back when they answer.")}</p>
        <ul className="plain-list">{pals.map(({ person: p, answer }) => (
          <PersonRow key={p.id} person={p} note={answer === undefined ? undefined : answer === "yes" ? t("Is in!") : answer === "no" ? t("Can't make it") : t("Asked, no answer yet")}>
            {answer === undefined ? <button type="button" className="btn small" disabled={busy} onClick={() => act(() => askDown(e.id, p.id), t("Asked {0}", p.name))}>{t("Ask")}<span className="sr"> {p.name}</span></button> : <Icon name={answer === "yes" ? "check" : answer === "no" ? "close" : "bell"} size={24} />}
          </PersonRow>))}</ul>
      </> : <><p>{t("You can ask friends along once you've added some on hangnear.")}</p><Link className="btn wide" href="/friends">{t("Find friends")}</Link></>}
    </Dialog>
  );
}
