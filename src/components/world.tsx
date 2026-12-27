"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { fold } from "@/lib/fold";
import type { EventItem, Place } from "@/lib/types";
import { EventCard, PlacePoster } from "./cards";
import { Icon } from "./icons";
import { AreaRows, useAreas, useGo } from "./where";
import { useT } from "@/i18n/client";

type Country = { cc: string; name: string; continent: string; events: number };
const CONTINENTS = [["AS", "Asia"], ["EU", "Europe"], ["AF", "Africa"], ["NA", "North America"], ["SA", "South America"], ["OC", "Oceania"], ["AN", "Antarctica"]] as const;

export function WorldView({ countries, famous }: { famous: Place[]; countries: Country[] }) {
  const t = useT();
  const [text, setText] = useState("");
  const q = fold(useDeferredValue(text));
  const { areas } = useAreas(text);
  const list = countries.filter((c) => fold(c.name).includes(q));
  return (
    <div className="world">
      <h1 className="page-title">{t("The whole world")}</h1>
      <div className="search-box"><Icon name="search" size={22} /><input type="search" value={text} maxLength={80} onChange={(e) => setText(e.target.value)} aria-label={t("Search countries, regions, cities and towns")} placeholder={t("Country, region, city or town")} autoComplete="off" /></div>
      {!q && famous.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Famous around the world")}</h2></div><div className="posters">{famous.map((p) => <PlacePoster key={p.id} place={p} />)}</div></section>}
      {q ? <AreaRows areas={areas} then="/explore" /> : CONTINENTS.map(([id, name]) => {
        const here = list.filter((c) => c.continent === id);
        return here.length > 0 && (
          <section key={id} className="shelf"><div className="shelf-head"><h2>{t(name)}</h2></div>
            <ul className="tiles">{here.map((c) => <li key={c.cc}><Link href={`/world/${c.cc.toLowerCase()}`}>{c.name}{c.events > 0 && <small>{t(c.events === 1 ? "{0} event" : "{0} events", c.events)}</small>}</Link></li>)}</ul></section>
        );
      })}
    </div>
  );
}

type Props = { title: string; up: { href: string; name: string }; states?: { href: string; name: string }[]; towns: { id: number; name: string; population: number }[]; events: EventItem[]; path: string; page: number; more: boolean };
export function AreaView({ title, up, states, towns, events, path, page, more }: Props) {
  const t = useT();
  const { go, busy } = useGo();
  return (
    <div className="world">
      <Link href={up.href} className="link back"><Icon name="left" size={18} />{up.name}</Link>
      <h1 className="page-title">{title}</h1>
      {page === 0 && events.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Coming up")}</h2></div><ul className="cards">{events.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul></section>}
      {page === 0 && !!states?.length && <section className="shelf"><div className="shelf-head"><h2>{t("Regions")}</h2></div><ul className="tiles">{states.map((s) => <li key={s.href}><Link href={s.href}>{s.name}</Link></li>)}</ul></section>}
      <section className="shelf"><div className="shelf-head"><h2>{t("Cities and towns")}</h2></div>
        {towns.length ? <ul className="tiles">{towns.map((x) => <li key={x.id}><button type="button" disabled={busy} onClick={() => go(`c${x.id}`, "/explore")}>{x.name}</button></li>)}</ul> : <p className="hint">{t.rich("Nobody lives here in large enough numbers to be listed. You can still find it on the {0}.", <Link className="link" href="/map">{t("map")}</Link>)}</p>}
        {(page > 0 || more) && <div className="pair">{page > 0 && <Link className="btn light" href={page === 1 ? path : `${path}?page=${page - 1}`}>{t("Bigger")}</Link>}{more && <Link className="btn light" href={`${path}?page=${page + 1}`}>{t("Smaller")}</Link>}</div>}
      </section>
    </div>
  );
}
