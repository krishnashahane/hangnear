"use client";

import Link from "next/link";
import type { EventItem, Person } from "@/lib/types";
import { clock } from "@/lib/time";
import { Empty, EventCard } from "./cards";
import { Icon } from "./icons";
import { TopBar } from "./shell";
import { eventPin, useMapPins, useStore } from "./store";
import { FreeTonight } from "./together";
import { useT } from "@/i18n/client";

const HOUR = 3_600_000;
/** The next few hours on one screen: what's on, when, and who's going. Guests see how many, never who. */
export function TonightView({ free }: { free: { on: boolean; friends: Person[] } | null }) {
  const t = useT();
  const { events, now, area, away, here, locate, locating, withFriends } = useStore();
  const near = (list: EventItem[]) => (here ? [...list].sort((a, b) => away(a)! - away(b)!) : list);
  const on = near(events.filter((e) => Date.parse(e.startsAt) <= now && Date.parse(e.endsAt) > now));
  const soon = events.filter((e) => { const s = Date.parse(e.startsAt) - now; return s > 0 && s <= 6 * HOUR; });
  useMapPins([...on, ...soon].map((e) => eventPin(e, clock(e.startsAt, e.tz))));
  const starts = (e: EventItem) => { const min = Math.round((Date.parse(e.startsAt) - now) / 60_000); return min < 60 ? t("Starts in {0} min", Math.max(1, min)) : t("Starts at {0}", clock(e.startsAt, e.tz)); };
  const who = (e: EventItem) => { const pals = withFriends[e.id]; return [e.spots ? t("{0} of {1} going", e.going, e.spots) : t("{0} going", e.going), pals && (pals.length > 1 ? t(pals.length === 2 ? "{0} and {1} more friend" : "{0} and {1} more friends", pals[0]!, pals.length - 1) : pals[0]!)].filter(Boolean).join(" · "); };
  const list = (all: EventItem[], note: (e: EventItem) => string) => <ul className="poll">{all.map((e) => <li key={e.id}><EventCard event={e} /><div className="poll-row"><span><b>{note(e)}</b><small>{who(e)}</small></span></div></li>)}</ul>;
  return (
    <>
      <TopBar />
      <h1 className="page-title">{t("Tonight near {0}", area.name)}</h1>
      {!here && <button type="button" className="btn small light" disabled={locating} onClick={locate}><Icon name="pin" size={18} />{locating ? t("Finding you…") : t("Closest first")}</button>}
      {on.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("On now")}</h2></div>{list(on, (e) => t("Until {0}", clock(e.endsAt, e.tz)))}</section>}
      {soon.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("In the next few hours")}</h2></div>{list(soon, starts)}</section>}
      {!on.length && !soon.length && <Empty title={t("Nothing in the next few hours")}><p>{t("Be the first: post something, or plan an evening with friends.")}</p><div className="pair"><Link href="/post" className="btn">{t("Post event")}</Link><Link href="/plans/new" className="btn light">{t("Plan an evening")}</Link></div></Empty>}
      {free && <FreeTonight on={free.on} friends={free.friends} />}
    </>
  );
}
