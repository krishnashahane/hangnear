"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { categoryById, CATEGORIES } from "@/lib/catalog";
import { km } from "@/lib/geo";
import { forgetSearches, noSearches, onSearches, recentSearches, rememberSearch } from "@/lib/recent";
import { elsewhere, IDEAS, look, shuffled, timed, understand } from "@/lib/search";
import { dayOf, when } from "@/lib/time";
import type { CategoryId, EventItem, Place } from "@/lib/types";
import { Empty, EventCard, PlaceCard, PlacePoster, Shelf } from "./cards";
import { FilterChips, useFiltered } from "./filters";
import { Icon } from "./icons";
import { TopBar } from "./shell";
import { AreaRows, Streets, useAreas, useGo } from "./where";
import { eventPin, placePin, useMapPins, useStore } from "./store";
import { useT } from "@/i18n/client";

const PAGE = 20;
type Sort = "best" | "soon" | "near";
type Far = { events: EventItem[]; places: Place[] };
const NOWHERE: Far = { events: [], places: [] };

/** What fits outside the area being explored. */
function useFar(text: string, area: string) {
  const q = text.trim(), worth = q.length > 2 && understand(q).words.length > 0, key = `${area}|${q}`;
  const [got, set] = useState<{ key: string; far: Far }>({ key: "", far: NOWHERE });
  useEffect(() => {
    if (!worth) return;
    const stop = new AbortController();
    const wait = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: stop.signal }), j = await r.json() as Partial<Far>;
        set({ key, far: { events: j.events ?? [], places: j.places ?? [] } });
      } catch { if (!stop.signal.aborted) set({ key, far: NOWHERE }); }
    }, 350);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [q, worth, key]);
  return { far: worth && got.key === key ? got.far : NOWHERE, done: !worth || got.key === key };
}

/** Famous places by name, anywhere. It asks Wikipedia, so it waits for a press. */
function Famous({ text }: { text: string }) {
  const t = useT(), q = text.trim();
  const [state, set] = useState<{ q: string; list?: Place[]; error?: string } | null>(null), mine = state?.q === q ? state : null;
  const ask = async () => {
    set({ q });
    try {
      const r = await fetch(`/api/search?famous=1&q=${encodeURIComponent(q)}`), j = await r.json() as { places?: Place[]; error?: string };
      set({ q, list: j.error ? undefined : j.places ?? [], error: j.error });
    } catch { set({ q, error: "That didn't go through. Check your connection and try again." }); }
  };
  if (mine?.list) return mine.list.length ? <ul className="cards" aria-label={t("Famous places")}>{mine.list.map((p) => <li key={p.id}><PlaceCard place={p} /></li>)}</ul> : <p className="hint" role="status">{t("No famous place has that name.")}</p>;
  return <>
    <button type="button" className="btn light wide" disabled={!!mine && !mine.error} onClick={ask}><Icon name="globe" size={18} />{mine && !mine.error ? t("Looking…") : t("Search famous places worldwide")}</button>
    {mine?.error && <p className="error" role="alert">{t.known(mine.error)}</p>}
  </>;
}

/** One thing at a time, picked at random. The same one doesn't come back until every other has been shown. */
function Surprise({ events, places, seed }: { events: EventItem[]; places: Place[]; seed: string }) {
  const t = useT();
  const [n, set] = useState(-1);
  const pool = shuffled([...events.map((event) => ({ event, place: null })), ...places.map((place) => ({ event: null, place }))], `surprise ${seed}`), it = n < 0 ? null : pool[n % pool.length];
  if (pool.length < 2) return null;
  return (
    <section className="surprise">
      <button type="button" className="row-card" onClick={() => set(n + 1)}><span className="row-icon"><Icon name="flame" size={28} /></span><span><b>{it ? t("Another one") : t("Surprise me")}</b><small>{t("Something real near here, picked at random")}</small></span><Icon name="right" /></button>
      <div aria-live="polite">{it?.event ? <EventCard key={it.event.id} event={it.event} /> : it?.place ? <PlaceCard key={it.place.id} place={it.place} /> : null}</div>
    </section>
  );
}

/** A long list, a page at a time. */
function Results<T extends { id: string }>({ title, items, card, note }: { title: string; items: T[]; card: (x: T) => React.ReactNode; note?: React.ReactNode }) {
  const t = useT(), first = items[0]?.id ?? "";
  const [more, set] = useState({ first: "", n: PAGE }), n = more.first === first ? more.n : PAGE; // a new search starts from the top
  if (!items.length) return null;
  return (
    <section className="results"><h2>{title}</h2>{note}
      <ul className="cards">{items.slice(0, n).map((x) => <li key={x.id}>{card(x)}</li>)}</ul>
      {items.length > n && <button type="button" className="btn light wide" onClick={() => set({ first, n: n + PAGE })}>{t("Show more ({0})", items.length - n)}</button>}
    </section>
  );
}

export function SearchView() {
  const t = useT();
  const { events, places, today, now, area, categories, free, span, clear, here, fresh } = useStore();
  const params = useSearchParams(), asked = (params.get("q") ?? "").slice(0, 80);
  const only = CATEGORIES.find((c) => c.id === params.get("c"))?.id as CategoryId | undefined;
  const [text, setText] = useState(asked), [sort, setSort] = useState<Sort>("best");
  const query = useDeferredValue(text);
  const box = useRef<HTMLInputElement>(null), wrote = useRef(asked), wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const recent = useSyncExternalStore(onSearches, recentSearches, noSearches);
  const { go } = useGo();

  // Safari refuses a page that changes its address too often, so the address follows once typing pauses.
  const save = (v: string) => {
    clearTimeout(wait.current);
    const q = v.trim();
    if (q === wrote.current) return;
    wrote.current = q;
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (only) p.set("c", only);
    window.history.replaceState(null, "", p.size ? `/search?${p}` : "/search");
  };
  const type = (v: string, now?: boolean) => { setText(v); clearTimeout(wait.current); if (now) save(v); else wait.current = setTimeout(() => save(v), 400); };
  useEffect(() => () => clearTimeout(wait.current), []);
  // A link or the back button changed the address: the box follows it. React can be a step behind while someone types, so the browser's own address decides.
  useEffect(() => {
    if (location.pathname !== "/search") return;
    const real = (new URLSearchParams(location.search).get("q") ?? "").slice(0, 80);
    if (real === wrote.current) return;
    clearTimeout(wait.current);
    wrote.current = real;
    setText(real);
  }, [params]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof Element && e.target.closest("input,textarea,select,dialog"))) { e.preventDefault(); box.current?.focus(); }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const typed = text.trim(), there = elsewhere(typed);
  const { areas, done: knowsAreas } = useAreas(there?.where ?? typed), { far, done: knowsFar } = useFar(typed, area.id);
  const got = look(query, events, places, today), f = got.f;
  const middle = here ?? area, near = <T extends { lat: number; lng: number }>(all: T[]) => (sort === "near" ? [...all].sort((a, b) => km(middle, a) - km(middle, b)) : all);
  const { base, shown: found } = useFiltered(got.events.filter((e) => !only || e.category === only), true);
  const shown = sort === "soon" ? [...found].sort((a, b) => a.startsAt.localeCompare(b.startsAt)) : near(found);
  const wanted = only ? [...categories, only] : categories;
  const spots = near(got.places.filter((p) => !wanted.length || wanted.some((c) => p.tags.includes(c))));
  useMapPins([...shown.map((e) => eventPin(e, when(e, dayOf(now, e.tz), t))), ...spots.map(placePin)]);
  const total = shown.length + spots.length, seed = `${today} ${area.id}`, filtered = categories.length > 0 || free || span !== "any";
  const start = !typed && !only && !filtered, looking = !!typed && !(knowsAreas && knowsFar && fresh && text === query);
  const ideas = shuffled(IDEAS, seed).filter((i) => { const g = look(i, events, places, today); return g.how === "all" && (timed(g.f) ? g.events.length : g.events.length + g.places.length) > 0; }).slice(0, 8);
  const picks = shuffled(places.filter((p) => !p.osm), seed).slice(0, 8);
  const farAway = far.events.length + far.places.length;

  return (
    <>
      <TopBar />
      <h1 className="sr">{t("Search {0}", area.name)}</h1>
      <form role="search" className="search-box" onSubmit={(e) => { e.preventDefault(); save(text); rememberSearch(text); box.current?.blur(); }}>
        <Icon name="search" size={23} />
        <input ref={box} type="search" value={text} onChange={(e) => type(e.target.value)} onBlur={() => save(text)} maxLength={80} placeholder={t("Search {0}", area.name)} aria-label={t("Search events and places in {0}", area.name)} enterKeyHint="search" autoComplete="off" />
        {text && <button type="button" className="round flat" onClick={() => { type("", true); box.current?.focus(); }} aria-label={t("Clear search")}><Icon name="close" /></button>}
      </form>
      <FilterChips events={base} dates />
      {only && <p className="showing">{t("Showing {0}", t(categoryById(only).name))} <Link className="link" href="/search">{t("Show everything")}</Link></p>}
      {start && recent.length > 0 && <div className="ideas"><p className="hint">{t("Lately, on this device")} <button type="button" className="link" onClick={forgetSearches}>{t("Forget these")}</button></p><div className="wrap">{recent.map((i) => <button key={i} type="button" className="chip" onClick={() => type(i, true)}><Icon name="search" size={16} />{i}</button>)}</div></div>}
      {start && ideas.length > 0 && <div className="ideas"><p className="hint">{t("Try")}</p><div className="wrap">{ideas.map((i) => <button key={i} type="button" className="chip" onClick={() => type(t(i), true)}>{t(i)}</button>)}</div></div>}
      <p className="sr" role="status">{t(total === 1 ? "{0} result" : "{0} results", total)}</p>
      {start && <Surprise events={events} places={places} seed={seed} />}
      {start && picks.length > 2 && <Shelf title={t("Today's picks")}><div className="posters">{picks.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>}

      <div onClickCapture={(e) => { if (typed && (e.target as Element).closest('a[href^="/e/"],a[href^="/p/"]')) rememberSearch(text); }}>
        {there && areas.length > 0 && <section className="results"><h2>{there.what ? t("Look for “{0}” in", there.what) : t("Go to")}</h2><AreaRows areas={areas.slice(0, 4)} then={there.what ? `/search?q=${encodeURIComponent(there.what)}` : "/explore"} /></section>}
        {got.how === "meant" && total > 0 && <p className="showing" role="status">{t.rich("Showing results for {0}", <button type="button" className="link" onClick={() => type(got.said, true)}>{got.said}</button>)}</p>}
        {got.how === "some" && total > 0 && !(there && areas.length > 0) && <p className="showing" role="status">{t("Nothing has all of those words. These come close.")}</p>}
        {typed && total > 1 && <div className="wrap" role="group" aria-label={t("Sort by")}>{([["best", "Best match"], ["soon", "Soonest"], ["near", "Nearest"]] as const).map(([id, name]) => (id !== "soon" || shown.length > 1) && <button key={id} type="button" className="chip" aria-pressed={sort === id} onClick={() => setSort(id)}>{t(name)}</button>)}</div>}
        <Results title={t("Events")} items={shown} card={(e) => <EventCard event={e} />} />
        {shown.length === 0 && spots.length > 0 && <p className="none">{events.length ? t("No events match.") : t("No events are posted in {0} yet.", area.name)} {filtered && events.length > 0 ? <button type="button" className="link" onClick={clear}>{t("Clear filters")}</button> : <Link className="link" href="/post">{t("Post one")}</Link>}</p>}
        <Results title={timed(f) && !f.words.length ? t("Places to go any day") : t("Places")} items={spots} card={(p) => <PlaceCard place={p} />} />
        {!there && areas.length > 0 && <section className="results"><h2>{t("Go to")}</h2><AreaRows areas={areas.slice(0, 6)} then="/explore" /></section>}
        {farAway > 0 && <Results title={t("Further away")} items={[...far.events, ...far.places]} card={(x) => ("startsAt" in x ? <EventCard event={x} /> : <PlaceCard place={x} />)} />}
        {total === 0 && !areas.length && !farAway && (looking ? <p className="hint finding" role="status">{t("Looking…")}</p> : <Empty title={t("No matches")} photo={places[0] && places[0].thumb}><p>{t("Try fewer words, or a different day.")}</p>{filtered && <button type="button" className="btn small" onClick={clear}>{t("Clear filters")}</button>}</Empty>)}
      </div>
      {typed.length > 2 && f.words.length > 0 && <section className="results further"><h2>{t("Still looking?")}</h2><Famous text={typed} /><Streets text={typed} onPick={(a) => go({ lat: a.lat, lng: a.lng, label: a.name }, "/explore")} /></section>}
      {typed && total === 0 && !looking && picks.length > 2 && <Shelf title={t("Meanwhile, worth a look")}><div className="posters">{picks.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>}
    </>
  );
}
