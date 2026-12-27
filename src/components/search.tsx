"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { categoryById, CATEGORIES } from "@/lib/catalog";
import { findEvents, findPlaces, understand } from "@/lib/search";
import { dayOf, when } from "@/lib/time";
import type { CategoryId } from "@/lib/types";
import { Empty, EventCard, PlaceCard } from "./cards";
import { FilterChips, useFiltered } from "./filters";
import { Icon } from "./icons";
import { TopBar } from "./shell";
import { AreaRows, useAreas } from "./where";
import { eventPin, placePin, useMapPins, useStore } from "./store";
import { useT } from "@/i18n/client";

const IDEAS = ["free this weekend", "pubs and bars", "monuments", "live music", "museum", "yoga", "markets", "tonight"];

export function SearchView() {
  const t = useT();
  const { events, places, today, now, area, categories } = useStore();
  const params = useSearchParams();
  const only = CATEGORIES.find((c) => c.id === params.get("c"))?.id as CategoryId | undefined;
  const [text, setText] = useState((params.get("q") ?? "").slice(0, 80));
  const query = useDeferredValue(text);
  const box = useRef<HTMLInputElement>(null);
  const type = (v: string) => {
    setText(v);
    const p = new URLSearchParams();
    if (v.trim()) p.set("q", v.trim());
    if (only) p.set("c", only);
    window.history.replaceState(null, "", p.size ? `/search?${p}` : "/search");
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof Element && e.target.closest("input,textarea,select,dialog"))) { e.preventDefault(); box.current?.focus(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const { areas } = useAreas(text);
  const f = understand(query);
  const found = findEvents(events, f, today).filter((e) => !only || e.category === only);
  const { base, shown } = useFiltered(found, true);
  const wanted = only ? [...categories, only] : categories;
  const spots = findPlaces(places, f).filter((p) => !wanted.length || wanted.some((c) => p.tags.includes(c)));
  useMapPins([...shown.map((e) => eventPin(e, when(e, dayOf(now, e.tz), t))), ...spots.map(placePin)]);
  const total = shown.length + spots.length;

  return (
    <>
      <TopBar />
      <h1 className="sr">{t("Search {0}", area.name)}</h1>
      <form role="search" className="search-box" onSubmit={(e) => { e.preventDefault(); box.current?.blur(); }}>
        <Icon name="search" size={23} />
        <input ref={box} type="search" value={text} onChange={(e) => type(e.target.value)} maxLength={80} placeholder={t("Search {0}", area.name)} aria-label={t("Search events and places in {0}", area.name)} enterKeyHint="search" autoComplete="off" />
        {text && <button type="button" className="round flat" onClick={() => { type(""); box.current?.focus(); }} aria-label={t("Clear search")}><Icon name="close" /></button>}
      </form>
      <FilterChips events={base} dates />
      {only && <p className="showing">{t("Showing {0}", t(categoryById(only).name))} <Link className="link" href="/search">{t("Show everything")}</Link></p>}
      {!text && !only && <div className="ideas"><p className="hint">{t("Try")}</p><div className="wrap">{IDEAS.map((i) => <button key={i} type="button" className="chip" onClick={() => type(i)}>{i}</button>)}</div></div>}
      <p className="sr" role="status">{t(total === 1 ? "{0} result" : "{0} results", total)}</p>
      {shown.length > 0 && <section className="results"><h2>{t("Events")}</h2><ul className="cards">{shown.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul></section>}
      {shown.length === 0 && spots.length > 0 && <p className="none">{events.length ? t("No events match.") : t("No events are posted in {0} yet.", area.name)} <Link className="link" href="/post">{t("Post one")}</Link></p>}
      {spots.length > 0 && <section className="results"><h2>{t("Places")}</h2><ul className="cards">{spots.map((p) => <li key={p.id}><PlaceCard place={p} /></li>)}</ul></section>}
      {areas.length > 0 && <section className="results"><h2>{t("Go to")}</h2><AreaRows areas={areas.slice(0, 6)} then="/explore" /></section>}
      {total === 0 && !areas.length && <Empty title={t("No matches")} photo={places[0] && places[0].thumb}><p>{t("Try fewer words, or a different day.")}</p></Empty>}
    </>
  );
}
