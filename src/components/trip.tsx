"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays, longDay, onDay } from "@/lib/time";
import type { Area, EventItem, Place } from "@/lib/types";
import { Empty, EventCard, PlacePoster, Shelf } from "./cards";
import { Icon } from "./icons";
import { Field } from "./ui";
import { AreaRows, useAreas } from "./where";
import { useT } from "@/i18n/client";

export function TripView({ area, from, to, today, events, places }: { area: Area; from: string; to: string; today: string; events: EventItem[]; places: Place[] }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const { areas } = useAreas(q);
  const go = (at: string, a: string, b: string) => router.replace(`/trip?at=${at}&from=${a}&to=${b < a || b > addDays(a, 30) ? addDays(a, 2) : b}`);
  const at = area.id.startsWith("c") ? area.id : "";
  const days = Array.from({ length: 31 }, (_, i) => addDays(from, i)).filter((d) => d <= to);
  const shown = new Set<string>();
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Plan a trip")}</h1>
      <div className="form">
        <div><label className="legend" htmlFor="trip-to">{t("Where to?")}</label><div className="search-box"><Icon name="search" size={24} /><input id="trip-to" type="search" value={q} maxLength={80} autoComplete="off" placeholder={area.name} onChange={(e) => setQ(e.target.value)} /></div>
          {q.trim() && <AreaRows areas={areas.filter((a) => a.type === "city")} onPick={(m) => go(m.id, from, to)} />}</div>
        <div className="dates">
          <Field label={t("From")} name="from">{(p) => <input {...p} type="date" value={from} min={today} max={addDays(today, 365)} onChange={(e) => e.target.value && go(at, e.target.value, to)} />}</Field>
          <Field label={t("To")} name="to">{(p) => <input {...p} type="date" value={to} min={from} max={addDays(from, 30)} onChange={(e) => e.target.value && go(at, from, e.target.value)} />}</Field>
        </div>
      </div>
      <h2 className="shelf">{area.name}, {area.country}</h2>
      {!events.length && <Empty title={t("Nothing posted for those days yet")}><p>{t("Try other dates, or see the places below.")}</p></Empty>}
      {days.map((d) => { const list = events.filter((e) => onDay(e, d) && !shown.has(e.id)); list.forEach((e) => shown.add(e.id)); return list.length > 0 && <section key={d} className="shelf"><div className="shelf-head"><h2>{longDay(d, t)}</h2></div><ul className="cards">{list.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul></section>; })}
      {places.length > 0 && <Shelf title={t("While you're there")}><div className="posters">{places.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>}
    </div>
  );
}
