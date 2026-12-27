"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { attempt } from "@/lib/online";
import type { Address, Match, Point } from "@/lib/types";
import { goTo } from "@/lib/world-actions";
import { Icon, type IconName } from "./icons";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

const ICON: Record<Match["type"], IconName> = { country: "globe", state: "map", city: "pin" };

/** Moves the app somewhere else, then shows what is there. */
export function useGo() {
  const t = useT();
  const { say } = useStore();
  const router = useRouter();
  const [busy, start] = useTransition();
  const go = (to: string | (Point & { label?: string }), then?: string) => start(async () => {
    const r = await attempt(goTo(to));
    if (!r.ok) say(t.known(r.error));
    else if (then) router.push(then);
  });
  return { go, busy };
}

/** Countries, regions, cities and towns whose name starts with the text. */
export function useAreas(text: string) {
  const q = text.trim();
  const [found, setFound] = useState<{ q: string; areas: Match[] }>({ q: "", areas: [] });
  useEffect(() => {
    if (!q) return;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/areas?q=${encodeURIComponent(q)}`, { signal: stop.signal });
        const j = await r.json() as { areas?: Match[] };
        setFound({ q, areas: j.areas ?? [] });
      } catch { if (!stop.signal.aborted) setFound({ q, areas: [] }); }
    }, 180);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q]);
  return { areas: q ? found.areas : [], done: found.q === q };
}

export function AreaRows({ areas, onGo, then, onPick }: { areas: Match[]; onGo?: () => void; then?: string; onPick?: (m: Match) => void }) {
  const { go, busy } = useGo();
  return (
    <ul className="where-list">
      {areas.map((a) => {
        const inside = <><span className="row-icon"><Icon name={ICON[a.type]} size={22} /></span><span><b>{a.name}</b><small>{a.sub}</small></span></>;
        return (
          <li key={a.type + a.id}>
            {a.type === "city" ? <button type="button" disabled={busy} onClick={() => { if (onPick) onPick(a); else go(a.id, then); onGo?.(); }}>{inside}</button> : <Link href={`/world/${a.id}`} onClick={onGo}>{inside}</Link>}
          </li>
        );
      })}
    </ul>
  );
}

/** Street and address search. It asks an outside service, so it only runs when someone presses the button. */
export function Streets({ text, onPick }: { text: string; onPick: (a: Address) => void }) {
  const t = useT();
  const [state, set] = useState<{ q: string; list?: Address[]; error?: string } | null>(null);
  const q = text.trim();
  const mine = state?.q === q ? state : null;
  const look = async () => {
    set({ q });
    try {
      const r = await fetch(`/api/areas?street=1&q=${encodeURIComponent(q)}`);
      const j = await r.json() as { streets?: Address[]; error?: string };
      set({ q, list: j.streets, error: j.error });
    } catch { set({ q, error: t("That didn't go through. Check your connection and try again.") }); }
  };
  return (
    <div className="streets">
      {!mine?.list && <button type="button" className="btn light wide" disabled={q.length < 3 || (!!mine && !mine.error)} onClick={look}><Icon name="search" size={18} />{mine && !mine.error ? t("Looking…") : t("Search streets and addresses")}</button>}
      {mine?.error && <p className="error" role="alert">{mine.error}</p>}
      {mine?.list && (mine.list.length ? <ul className="where-list" aria-label={t("Streets and addresses")}>{mine.list.map((a, i) => (
        <li key={i}><button type="button" onClick={() => onPick(a)}><span className="row-icon"><Icon name="arrow" size={22} /></span><span><b>{a.name}</b><small>{a.sub}</small></span></button></li>
      ))}</ul> : <p className="hint" role="status">{t("No street or address found. Add the city's name, or tap the spot on the map.")}</p>)}
    </div>
  );
}

export function WhereTo({ close }: { close: () => void }) {
  const t = useT();
  const { area, here, locate, locating, say } = useStore();
  const { go, busy } = useGo();
  const [text, setText] = useState("");
  const { areas, done } = useAreas(text);
  const around = () => {
    if (!("geolocation" in navigator)) { say(t("This browser can't share your location.")); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => { go({ lat: Math.round(p.coords.latitude * 100) / 100, lng: Math.round(p.coords.longitude * 100) / 100 }); close(); },
      () => say(t("Location is off. You can turn it on in your browser settings.")), { timeout: 10_000, maximumAge: 300_000 },
    );
  };
  return (
    <div className="where">
      <div className="search-box"><Icon name="search" size={22} /><input type="search" autoFocus value={text} maxLength={120} onChange={(e) => setText(e.target.value)} aria-label={t("Search any city, town, region, country or street")} placeholder={t("Any place on Earth")} autoComplete="off" /></div>
      <p className="sr" role="status">{text.trim() && done ? t("{0} found", areas.length) : ""}</p>
      {text.trim() ? <>
        <AreaRows areas={areas} onGo={close} />
        {done && !areas.length && <p className="hint">{t("No city, region or country starts with that. It might be a street or a neighbourhood:")}</p>}
        <Streets text={text} onPick={(a) => { go({ lat: a.lat, lng: a.lng, label: a.name }); close(); }} />
      </> : <>
        <p className="now">{t.rich("You're exploring {0}, {1}", <b>{area.name}</b>, area.sub)}</p>
        <div className="menu">
          <button type="button" onClick={around} disabled={busy}><Icon name="pin" />{t("Explore around me")}</button>
          <Link href="/world" onClick={close}><Icon name="globe" />{t("Browse the world")}</Link>
          <button type="button" onClick={() => { locate(); close(); }} disabled={locating}><Icon name="arrow" />{here ? t("Update my distance") : t("Show distances from me")}</button>
        </div>
        <p className="hint">{t("Distances are worked out on this device. “Explore around me” sends us your area, rounded to about 1 km.")}</p>
      </>}
    </div>
  );
}
