"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { addDays, dayNumber, daysBetween, isDay, longDay, monthYear, onDay, relativeDay, startClock, startDay, weekdayShort, weekOf } from "@/lib/time";
import { mixed } from "@/lib/search";
import { EventCard, Empty, PlacePoster } from "./cards";
import { FilterChips, useFiltered } from "./filters";
import { Icon } from "./icons";
import { TopBar } from "./shell";
import { eventPin, placePin, useMapPins, useStore } from "./store";
import { useT } from "@/i18n/client";

export function CalendarView() {
  const t = useT();
  const { events, places, today, isSaved } = useStore();
  const asked = useSearchParams().get("day");
  const day = isDay(asked) && Math.abs(daysBetween(today, asked)) <= 366 ? asked : today;
  const [way, setWay] = useState(1);
  const [month, setMonth] = useState(false);
  const dragged = useRef(false);

  const go = (d: string) => {
    if (d < today) d = today;
    if (d === day || daysBetween(today, d) > 366) return;
    setWay(d > day ? 1 : -1);
    window.history.replaceState(null, "", d === today ? "/calendar" : `/calendar?day=${d}`);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input,textarea,select,dialog,.map-side,.chips")) return;
      if (e.key === "ArrowLeft") go(addDays(day, -1));
      if (e.key === "ArrowRight") go(addDays(day, 1));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const { base, shown } = useFiltered(events.filter((e) => onDay(e, day)), false);
  const next = events.find((e) => startDay(e) > day);
  useMapPins(shown.length ? shown.map((e) => eventPin(e, startClock(e))) : places.map(placePin));

  const first = `${day.slice(0, 7)}-01`;
  const weeks = month
    ? Array.from({ length: 6 }, (_, i) => weekOf(addDays(weekOf(first)[0]!, i * 7))).filter((w) => w.some((d) => d.slice(0, 7) === day.slice(0, 7)))
    : [weekOf(day)];
  const step = (n: number) => go(month ? shiftMonth(day, n) : addDays(day, n * 7));

  return (
    <>
      <TopBar>{day !== today && <button type="button" className="btn small light" onClick={() => go(today)}>{t("Today")}</button>}</TopBar>
      <h1 className="sr">{t("Calendar")}</h1>
      <div className="weeks">
        <AnimatePresence initial={false}>
          {month && (
            <motion.div className="month-head" initial={{ height: 0, opacity: 0 }} animate={{ height: 48, opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <button type="button" className="round flat" onClick={() => step(-1)} aria-label={t("Previous month")}><Icon name="left" /></button><b>{monthYear(day, t)}</b>
              <button type="button" className="round flat" onClick={() => step(1)} aria-label={t("Next month")}><Icon name="right" /></button>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="week-names" aria-hidden="true">{weekOf(day).map((d) => <span key={d}>{weekdayShort(d, t)}</span>)}</div>
        <motion.div drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.25} dragSnapToOrigin style={{ touchAction: "pan-y" }}
          onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 60 || Math.abs(i.velocity.x) > 500) step(i.offset.x < 0 ? 1 : -1); }}>
          {weeks.map((w) => (
            <div className="week" key={w[0]}>
              {w.map((d) => {
                const on = events.filter((e) => onDay(e, d));
                const mine = on.find((e) => isSaved(e.id));
                return (
                  <button key={d} type="button" className="day" disabled={d < today} data-out={month && d.slice(0, 7) !== day.slice(0, 7)} aria-current={d === day ? "date" : undefined}
                    onClick={() => go(d)} aria-label={`${longDay(d, t)}, ${t(on.length === 1 ? "{0} event" : "{0} events", on.length)}${mine ? t(", one you saved") : ""}`}>
                    {d === day && <motion.span layoutId="day" className="day-dot" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {mine && d !== day ? <img src={mine.thumb} alt="" width={320} height={320} draggable={false} /> : <span>{dayNumber(d)}</span>}
                    {on.length > 0 && !mine && d !== day && <i />}
                  </button>
                );
              })}
            </div>
          ))}
        </motion.div>
      </div>

      <section className="sheet" aria-label={longDay(day, t)}>
        <motion.button type="button" className="grab" aria-expanded={month} aria-label={month ? t("Show one week") : t("Show the whole month")} onClick={() => { if (!dragged.current) setMonth(!month); dragged.current = false; }} onDragStart={() => { dragged.current = true; }} onPointerDown={() => { dragged.current = false; }}
          drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={0.5} dragSnapToOrigin style={{ touchAction: "none" }}
          onDragEnd={(_, i) => { if (Math.abs(i.offset.y) > 24) setMonth(i.offset.y > 0); }}><span /></motion.button>
        <div className="day-head">
          <button type="button" className="round flat" onClick={() => go(addDays(day, -1))} disabled={day <= today} aria-label={t("Previous day")}><Icon name="left" /></button>
          <h2 aria-live="polite">{longDay(day, t)}</h2>
          <button type="button" className="round flat" onClick={() => go(addDays(day, 1))} aria-label={t("Next day")}><Icon name="right" /></button>
        </div>
        <FilterChips events={base} />
        <AnimatePresence mode="popLayout" initial={false} custom={way}>
          <motion.div key={day} custom={way} initial={{ x: way * 70, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: way * -70, opacity: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className="day-body" drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2} dragSnapToOrigin style={{ touchAction: "pan-y" }}
            onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 80 || Math.abs(i.velocity.x) > 600) go(addDays(day, i.offset.x < 0 ? 1 : -1)); }}>
            {shown.length > 0 ? <ul className="cards">{shown.map((e) => <li key={e.id}><EventCard event={e} plain /></li>)}</ul> : (
              <>
                <Empty title={base.length ? t("Nothing matches those filters") : t("Nothing posted for this day yet")}>
                  <p>{base.length ? t("Try taking one off.") : t("Know about something? Put it on the calendar for everyone nearby.")}</p>
                  <div className="pair">{next && <button type="button" className="btn light" onClick={() => go(startDay(next))}>{t("Next: {0}", relativeDay(startDay(next), today, t))}</button>}<Link href="/post" className="btn">{t("Post an event")}</Link></div>
                </Empty>
                {places.length > 0 && <div className="shelf"><div className="shelf-head"><h2>{t("Or just go somewhere")}</h2></div><div className="posters" onPointerDownCapture={(e) => e.stopPropagation()}>{mixed(places, 6, 6).map((p) => <PlacePoster key={p.id} place={p} />)}</div></div>}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </section>
    </>
  );
}

function shiftMonth(day: string, n: number) {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1, 12)).toISOString().slice(0, 10);
}
