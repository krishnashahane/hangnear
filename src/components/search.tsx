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

const IDEAS = ["free this weekend", "live music", "museum", "yoga", "markets", "tonight"];

export function SearchView() {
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
  useMapPins([...shown.map((e) => eventPin(e, when(e, dayOf(now, e.tz)))), ...spots.map(placePin)]);
  const total = shown.length + spots.length;

  return (
    <>
      <TopBar />
      <h1 className="sr">Search {area.name}</h1>
      <form role="search" className="search-box" onSubmit={(e) => { e.preventDefault(); box.current?.blur(); }}>
        <Icon name="search" size={23} />
        <input ref={box} type="search" value={text} onChange={(e) => type(e.target.value)} maxLength={80} placeholder={`Search ${area.name}`} aria-label={`Search events and places in ${area.name}`} enterKeyHint="search" autoComplete="off" />
        {text && <button type="button" className="round flat" onClick={() => { type(""); box.current?.focus(); }} aria-label="Clear search"><Icon name="close" /></button>}
      </form>
      <FilterChips events={base} dates />
      {only && <p className="showing">Showing {categoryById(only).name} <Link className="link" href="/search">Show everything</Link></p>}
      {!text && !only && <div className="ideas"><p className="hint">Try</p><div className="wrap">{IDEAS.map((i) => <button key={i} type="button" className="chip" onClick={() => type(i)}>{i}</button>)}</div></div>}
      <p className="sr" role="status">{total} result{total === 1 ? "" : "s"}</p>
      {shown.length > 0 && <section className="results"><h2>Events</h2><ul className="cards">{shown.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul></section>}
      {shown.length === 0 && spots.length > 0 && <p className="none">{events.length ? "No events match." : `No events are posted in ${area.name} yet.`} <Link className="link" href="/post">Post one</Link></p>}
      {spots.length > 0 && <section className="results"><h2>Places</h2><ul className="cards">{spots.map((p) => <li key={p.id}><PlaceCard place={p} /></li>)}</ul></section>}
      {areas.length > 0 && <section className="results"><h2>Go to</h2><AreaRows areas={areas.slice(0, 6)} then="/explore" /></section>}
      {total === 0 && !areas.length && <Empty title="No matches" photo={places[0] && places[0].thumb}><p>Try fewer words, or a different day.</p></Empty>}
    </>
  );
}
