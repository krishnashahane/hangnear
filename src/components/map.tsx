"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { dayOf, when } from "@/lib/time";
import { Empty, EventCard, PlaceCard } from "./cards";
import { FilterChips, useFiltered } from "./filters";
import { Icon } from "./icons";
import { TopBar } from "./shell";
import { eventPin, placePin, useMapPins, useStore } from "./store";
import { useT } from "@/i18n/client";

export function MapPanel() {
  const t = useT();
  const { events, places, now, picked, setPicked, categories, free, span } = useStore();
  const [open, setOpen] = useState(false);
  const { base, shown } = useFiltered(events, true);
  const spots = free || span !== "any" ? [] : places.filter((p) => !categories.length || categories.some((c) => p.tags.includes(c)));
  useMapPins([...shown.map((e) => eventPin(e, when(e, dayOf(now, e.tz), t))), ...spots.map(placePin)]);
  const near = picked && new Set(picked);
  const ev = near ? shown.filter((e) => near.has(e.id)) : shown;
  const pl = near ? spots.filter((p) => near.has(p.id)) : spots;
  const body = (
    <>
      <div className="list-head"><h2>{near ? t("At this spot") : t("On the map")}</h2>{near && <button type="button" className="btn small light" onClick={() => setPicked(null)}>{t("Show all")}</button>}</div>
      <ul className="cards">{ev.map((e) => <li key={e.id}><EventCard event={e} /></li>)}{pl.map((p) => <li key={p.id}><PlaceCard place={p} /></li>)}</ul>
      {!ev.length && !pl.length && <Empty title={t("Nothing here")}><p>{t("Try a different day or category.")}</p></Empty>}
    </>
  );
  const sheet = open || !!near;
  const close = () => { setOpen(false); setPicked(null); };
  return (
    <>
      <TopBar />
      <h1 className="sr">{t("Map")}</h1>
      <FilterChips events={base} dates />
      <div className="map-list">{body}</div>
      {!sheet && <button type="button" className="btn show-list" onClick={() => setOpen(true)}><Icon name="list" />{t("Show list")}</button>}
      <AnimatePresence>
        {sheet && (
          <motion.section key="sheet" className="map-sheet" aria-label={t("List of what's on the map")} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 38 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.9 }} dragSnapToOrigin onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) close(); }}>
            <button type="button" className="grab" onClick={close} aria-label={t("Close list")}><span /></button>
            <div className="map-sheet-body" onPointerDownCapture={(e) => e.stopPropagation()}>{body}</div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
