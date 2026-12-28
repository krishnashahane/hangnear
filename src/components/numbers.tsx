"use client";

import Link from "next/link";
import { price } from "@/lib/money";
import { dayOf, when } from "@/lib/time";
import type { MyEvent, Person } from "@/lib/types";
import type { Numbers } from "@/lib/views";
import { Icon } from "./icons";
import { PersonRow } from "./people";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

const NONE: Numbers = { views: 0, week: 0, came: 0, sold: 0, earned: 0 };
/** How each of someone's own events is doing. */
export function NumbersView({ events, numbers, back }: { events: MyEvent[]; numbers: Record<string, Numbers>; /** People who came more than once. */ back: (Person & { times: number })[] }) {
  const t = useT();
  const { now } = useStore();
  const of = (e: MyEvent) => numbers[e.id] ?? NONE, sum = (f: (e: MyEvent) => number) => events.reduce((n, e) => n + f(e), 0);
  const tile = (label: string, n: number, small?: string) => <div><dt>{label}</dt><dd>{n.toLocaleString(t.lang)}{small && <small>{small}</small>}</dd></div>;
  return (
    <div className="narrow">
      <Link href="/account" className="link back"><Icon name="left" size={18} />{t("Your account")}</Link>
      <h1 className="page-title">{t("How your events are doing")}</h1>
      {!events.length ? <><p className="notice">{t("Post an event and its numbers show up here.")}</p><Link href="/post" className="btn sun">{t("Post event")}</Link></> : <>
        <dl className="tiles">{tile(t("Views"), sum((e) => of(e).views), t("{0} in the last 7 days", sum((e) => of(e).week)))}{tile(t("Interested"), sum((e) => e.interested))}{tile(t("Going"), sum((e) => e.going))}{tile(t("Checked in"), sum((e) => of(e).came))}</dl>
        <ul className="plain-list">{events.map((e) => { const n = of(e), over = Date.parse(e.endsAt) <= now; return (
          <li key={e.id} className="numbers"><Link href={`/e/${e.id}`}><b>{e.title}</b><small>{when(e, dayOf(now, e.tz), t)}</small></Link>
            <dl className="tiles">{tile(t("Views"), n.views)}{tile(t("Interested"), e.interested)}{tile(t("Going"), e.going)}{tile(t("Checked in"), n.came, over && e.going > 0 ? t("{0}% turned up", Math.round((n.came / e.going) * 100)) : undefined)}</dl><p className="wrap"><Link className="btn small light" href={`/post?copy=${e.id}`}>{t("Copy to a new date")}<span className="sr"> {e.title}</span></Link>{!over && e.going > 0 && <Link className="btn small light" href={`/e/${e.id}/guests`}>{t("Message everyone going")}<span className="sr"> {e.title}</span></Link>}</p>{(e.ticketed || n.sold > 0) && <p className="hint">{t("Tickets sold: {0}. Your part so far: {1}, paid out after the event.", n.sold, n.sold ? price(n.earned, "INR", t) : "₹0")}</p>}</li>); })}</ul>
        <section className="shelf"><div className="shelf-head"><h2>{t("Who comes back")}</h2></div>{back.length ? <ul className="plain-list">{back.map((p) => <PersonRow key={p.id} person={p} note={t("Came {0} times", p.times)} />)}</ul> : <p className="hint">{t("People who come to two or more of your events show up here.")}</p>}</section>
        <p className="hint">{t("Each person counts once a day. We never keep who looked. Turnout only knows the people you checked in.")}</p></>}
    </div>
  );
}
