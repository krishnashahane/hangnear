"use client";

import { useState } from "react";
import { CATEGORIES } from "@/lib/catalog";
import { daysIn, type Span, SPANS } from "@/lib/search";
import { onDay } from "@/lib/time";
import type { EventItem } from "@/lib/types";
import { CategoryIcon, Icon } from "./icons";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { useT } from "@/i18n/client";

/** The shared category, free and date filters. */
export function useFiltered(events: EventItem[], useSpan: boolean) {
  const { categories, free, span, today } = useStore();
  const days = useSpan ? daysIn(span, today) : null;
  const base = events.filter((e) => (!free || e.price === 0) && (!days || days.some((d) => onDay(e, d))));
  return { base, shown: base.filter((e) => !categories.length || categories.includes(e.category)) };
}

export function FilterChips({ events, dates }: { events: EventItem[]; dates?: boolean }) {
  const t = useT();
  const { categories, pick, free, setFree, span, setSpan, clear } = useStore();
  const [open, setOpen] = useState(false);
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  const sorted = [...CATEGORIES].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const active = categories.length + (free ? 1 : 0) + (dates && span !== "any" ? 1 : 0);
  return (
    <>
      <div className="chips" role="group" aria-label={t("Filters")}>
        <button type="button" className="chip" data-on={active > 0} onClick={() => setOpen(true)} aria-haspopup="dialog"><Icon name="filter" size={18} />{t("Filters")}{active > 0 && <span className="count">{active}</span>}</button>
        {dates && <button type="button" className="chip" onClick={() => setOpen(true)} data-on={span !== "any"} aria-haspopup="dialog">{t(SPANS.find((s) => s.id === span)!.name)}<Icon name="down" size={16} /></button>}
        <button type="button" className="chip" aria-pressed={free} onClick={() => setFree(!free)}><Icon name="ticket" size={18} />{t("Free")}</button>
        {sorted.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={categories.includes(c.id)} onClick={() => pick(c.id)}>
            <CategoryIcon id={c.id} size={18} />{t(c.name)}{counts.has(c.id) && <span>({counts.get(c.id)})</span>}
          </button>
        ))}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("Filters")}>
        {dates && <div><p className="legend">{t("When")}</p><div className="wrap">{SPANS.map((s) => <button key={s.id} type="button" className="chip" aria-pressed={span === s.id} onClick={() => setSpan(s.id as Span)}>{t(s.name)}</button>)}</div></div>}
        <div><p className="legend">{t("Price")}</p><div className="wrap"><button type="button" className="chip" aria-pressed={!free} onClick={() => setFree(false)}>{t("Any price")}</button><button type="button" className="chip" aria-pressed={free} onClick={() => setFree(true)}>{t("Free only")}</button></div></div>
        <div><p className="legend">{t("What")}</p><div className="wrap">{CATEGORIES.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={categories.includes(c.id)} onClick={() => pick(c.id)}><CategoryIcon id={c.id} size={18} />{t(c.name)}</button>)}</div></div>
        <div className="pair"><button type="button" className="btn light" onClick={clear}>{t("Clear all")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Done")}</button></div>
      </Dialog>
    </>
  );
}
