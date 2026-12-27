"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapGL, Marker } from "maplibre-gl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { directions, km, wrap } from "@/lib/geo";
import { spotKey } from "@/lib/spot-key";
import type { Point } from "@/lib/types";
import { Icon } from "./icons";
import { choose, hasSatellite, loadMap, makeMap, type View } from "./map-core";
import { nameSpot, type Spot } from "./spot";
import { type Pin, useStore } from "./store";
import { useGo } from "./where";
import { useT } from "@/i18n/client";
import type { T } from "@/i18n/say";

/** A street needs a closer look than a city. */
const near0 = (id: string) => (id.startsWith("p") ? 14.5 : 12);
type Stack = { pins: Pin[]; lat: number; lng: number };

/** Groups pins that would overlap on screen. With `each`, every place keeps a pin of its own. */
function group(map: MapGL, pins: Pin[], each: boolean): (Stack & { x: number; y: number })[] {
  const out: (Stack & { x: number; y: number })[] = [];
  for (const p of pins) {
    const { x, y } = map.project([p.lng, p.lat]);
    // Pubs and bars stand close together, so those share a pin until there is room.
    const bar = each && p.place && p.plain;
    const near = each && p.place && !bar ? undefined : out.find((s) => (bar ? s.pins[0]!.plain && Math.abs(s.x - x) < 46 && Math.abs(s.y - y) < 52 : Math.abs(s.x - x) < 84 && Math.abs(s.y - y) < 96));
    if (near) near.pins.push(p);
    else out.push({ pins: [p], lat: p.lat, lng: p.lng, x, y });
  }
  return out;
}

/** An event held at a listed place sits this far to the side of that place's pin, so both can be tapped. */
const ASIDE = 54;

/** Which places have no room for their name: the ones whose name would cover another pin or another name. Events always keep theirs. */
function crowded(all: { x: number; y: number; place: boolean; aside: boolean }[]) {
  const hit = (a: number[], b: number[]) => a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;
  const at = all.map((p) => ({ x: p.x + (p.aside ? ASIDE : 0), y: p.y, place: p.place }));
  const photos = at.map(({ x, y, place }) => (place ? [x - 22, y - 34, x + 22, y + 10] : [x - 36, y - 38, x + 36, y + 32]));
  const names = at.map(({ x, y, place }) => (place ? [x - 59, y + 8, x + 59, y + 60] : [x - 62, y + 28, x + 62, y + 80]));
  const kept = names.filter((_, i) => !at[i]!.place);
  return at.map(({ place }, i) => {
    if (!place) return false;
    const mine = names[i]!;
    if (photos.some((o, j) => j !== i && hit(mine, o)) || kept.some((o) => hit(mine, o) || hit(photos[i]!, o))) return true;
    kept.push(mine);
    return false;
  });
}

function draw(s: Stack, t: T, each: boolean) {
  const b = document.createElement("button");
  const top = s.pins[0]!;
  b.type = "button";
  b.className = top.place ? (each ? "pin place lone" : "pin place") : "pin";
  b.dataset.keys = s.pins.map((p) => p.key).join(" ");
  const more = s.pins.length - 1;
  b.setAttribute("aria-label", `${top.title}, ${top.sub}${more ? t(", and {0} more", more) : ""}`);
  const photos = document.createElement("span");
  photos.className = "stack";
  for (const p of s.pins.slice(0, 3).reverse()) {
    const i = document.createElement("img");
    i.src = p.thumb; i.alt = ""; i.width = 62; i.height = 62; i.draggable = false;
    photos.append(i);
  }
  const name = document.createElement("b");
  name.textContent = top.title;
  const sub = document.createElement("small");
  sub.textContent = more ? t("See {0} more", more) : top.sub;
  const label = document.createElement("span");
  label.className = "pin-name";
  label.append(name, sub);
  b.append(photos, label);
  return b;
}

export default function MapView() {
  const t = useT();
  const { pins, hot, area, here, locate, setPicked, say } = useStore();
  const { go, busy } = useGo();
  const path = usePathname();
  const [spot, setSpot] = useState<Spot | null>(null);
  const [away, setAway] = useState<Point | null>(null);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapGL | null>(null);
  const marks = useRef(new Map<string, Marker>());
  const me = useRef<Marker | null>(null);
  const [state, setState] = useState<"wait" | "ready" | "failed">("wait");
  const [round, setRound] = useState(0);
  const [resets, setResets] = useState(0);
  const [view, setView] = useState<View>("map");
  const show = useRef<((v: View) => Promise<void>) | null>(null);
  const changed = useEffectEvent((v: View, failed: boolean) => { setView(v); if (failed) say(t("Satellite photos aren't loading, so here's the map.")); });

  const open = useEffectEvent((s: Stack) => {
    const m = map.current!;
    if (s.pins.length === 1) { router.push(s.pins[0]!.href); return; }
    const lats = s.pins.map((p) => p.lat), lngs = s.pins.map((p) => p.lng);
    const wide = Math.max(...lats) - Math.min(...lats) + Math.max(...lngs) - Math.min(...lngs);
    if (wide > 0.002 && m.getZoom() < 16) m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 110, maxZoom: 17 });
    else if (location.pathname === "/map") setPicked(s.pins.map((p) => p.key));
    else router.push(s.pins[0]!.href);
  });

  const place = useEffectEvent(async () => {
    const m = map.current;
    if (!m) return;
    const { ml } = await loadMap();
    const keep = new Set<string>();
    const each = path === "/map", stacks = group(m, pins, each), beside = (s: Stack) => each && !s.pins[0]!.place && pins.some((p) => p.place && Math.abs(p.lat - s.lat) < 0.0001 && Math.abs(p.lng - s.lng) < 0.0001);
    const tight = each ? crowded(stacks.map((s) => ({ x: s.x, y: s.y, place: !!s.pins[0]!.place, aside: beside(s) }))) : [];
    for (const [i, s] of stacks.entries()) {
      const top = s.pins[0]!, key = (each ? "each " : "") + s.pins.map((p) => p.key + p.sub).join(" ");
      keep.add(key);
      const old = marks.current.get(key)?.getElement();
      if (old) { old.classList.toggle("bare", !!top.place && !!tight[i]); continue; }
      const el = draw(s, t, each);
      el.classList.toggle("bare", !!top.place && !!tight[i]);
      el.addEventListener("click", (e) => { e.stopPropagation(); open(s); });
      marks.current.set(key, new ml.Marker({ element: el, anchor: "top", offset: [beside(s) ? ASIDE : 0, -34] }).setLngLat([s.lng, s.lat]).addTo(m));
    }
    for (const [k, mark] of marks.current) if (!keep.has(k)) { mark.remove(); marks.current.delete(k); }
  });

  const frame = useEffectEvent((still: boolean) => {
    const m = map.current;
    if (!m) return;
    const one = pins.length === 1 ? pins[0]! : null;
    if (one) { m.flyTo({ center: [one.lng, one.lat], zoom: 15, animate: !still }); return; }
    if (path === "/map" && pins.length) {
      // Longitudes are counted from the area, so places on both sides of the date line stay together.
      const lats = pins.map((p) => p.lat), lngs = pins.map((p) => area.lng + wrap(p.lng - area.lng));
      m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: box.current!.clientWidth < 700 && innerWidth < 1000 ? 190 : 90, bottom: 130, left: 56, right: 56 }, maxZoom: 15, animate: !still });
      return;
    }
    if (area.id.startsWith("p")) { m.easeTo({ center: [area.lng, area.lat], zoom: near0(area.id), animate: !still }); return; }
    // Frame the middle of the city; a far-off hill fort should not zoom everything out.
    const near = pins.filter((p) => Math.abs(p.lat - area.lat) < 0.09 && Math.abs(p.lng - area.lng) < 0.09);
    if (!near.length) { m.easeTo({ center: [area.lng, area.lat], zoom: near0(area.id), animate: !still }); return; }
    const lats = near.map((p) => p.lat), lngs = near.map((p) => p.lng);
    m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 150, bottom: 130, left: 56, right: 56 }, maxZoom: 15, animate: !still });
  });

  const moved = useEffectEvent((c: Point) => setAway(km(c, area) > 12 ? c : null));
  const start = useEffectEvent(() => ({ center: [area.lng, area.lat] as [number, number], zoom: near0(area.id) }));
  useEffect(() => {
    let dead = false;
    const drawn = marks.current;
    makeMap({ container: box.current!, ...start(), minZoom: 1, maxZoom: 18, pitchWithRotate: false }, (v, failed) => { if (!dead) changed(v, failed); }).then(({ m, show: s }) => {
      if (dead) { m.remove(); return; }
      show.current = s;
      m.touchZoomRotate.disableRotation();
      map.current = m;
      m.once("idle", () => { if (box.current) box.current.dataset.drawn = "true"; });
      m.on("moveend", (e) => {
        place();
        if (!("originalEvent" in e) || !e.originalEvent) return;
        const c = m.getCenter();
        moved({ lat: c.lat, lng: wrap(c.lng) });
      });
      m.on("click", (e) => setSpot(nameSpot(m, e.point.x, e.point.y)));
      m.once("style.load", () => { if (!dead) { setState("ready"); frame(true); place(); } });
    }).catch(() => { if (!dead) setState("failed"); });
    return () => { dead = true; drawn.clear(); me.current = null; map.current?.remove(); map.current = null; };
  }, [round]);

  useEffect(() => { if (state === "ready") { frame(false); place(); } }, [pins, state, resets, area.id]);
  const [shown, setShown] = useState(area.id + path);
  if (shown !== area.id + path) { setShown(area.id + path); setSpot(null); setAway(null); }
  useEffect(() => {
    if (!box.current) return;
    for (const el of box.current.querySelectorAll<HTMLElement>(".pin")) el.classList.toggle("hot", !!hot && !!el.dataset.keys?.split(" ").includes(hot));
  }, [hot, pins, state]);
  useEffect(() => {
    if (!here || state !== "ready") return;
    loadMap().then(({ ml }) => {
      const m = map.current;
      if (!m) return;
      if (!me.current) { const dot = document.createElement("span"); dot.className = "me"; dot.setAttribute("role", "img"); dot.setAttribute("aria-label", t("You are here")); me.current = new ml.Marker({ element: dot }).setLngLat([here.lng, here.lat]).addTo(m); }
      me.current.setLngLat([here.lng, here.lat]);
      m.flyTo({ center: [here.lng, here.lat], zoom: 14 });
    });
  }, [here, state, t]);

  return (
    <div className="map">
      <div ref={box} className="map-box" data-state={state} />
      {state === "failed" && <div className="map-failed" role="alert"><p>{t("The map didn't load.")}</p><button type="button" className="btn small" onClick={() => { setState("wait"); setRound(round + 1); }}>{t("Try again")}</button></div>}
      {away && !spot && <button type="button" className="btn small explore-here" disabled={busy} onClick={() => go(away)}>{busy ? t("Moving…") : t("Explore this area")}</button>}
      {spot && (
        <div className="spot" role="dialog" aria-label={spot.name}>
          <div><b>{spot.name}</b><small>{spot.sub}</small></div>
          <button type="button" className="round flat" onClick={() => setSpot(null)} aria-label={t("Close")}><Icon name="close" /></button>
          <div className="wrap">
            <button type="button" className="btn small" disabled={busy} onClick={() => go({ lat: spot.lat, lng: spot.lng, label: spot.name })}>{t("Explore here")}</button>
            <Link href={`/post?at=${encodeURIComponent(spotKey(spot, spot.name, 5))}`} className="btn small light">{t("Post here")}</Link>
            <a href={directions(spot)} target="_blank" rel="noopener noreferrer" className="btn small light">{t("Directions")}</a>
          </div>
        </div>
      )}
      <div className="map-tools">
        {hasSatellite && state === "ready" && <div className="map-switch" role="group" aria-label={t("Map style")}>{(["map", "satellite"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => { choose(v); setView(v); void show.current?.(v); }}>{v === "map" ? t("Map") : t("Satellite")}</button>)}</div>}
        {state === "ready" && <div className="map-zoom" role="group" aria-label={t("Zoom")}>
          <button type="button" onClick={() => map.current?.zoomIn()} aria-label={t("Zoom in")}><Icon name="plus" size={20} /></button>
          <button type="button" onClick={() => map.current?.zoomOut()} aria-label={t("Zoom out")}><Icon name="minus" size={20} /></button>
        </div>}
        <button type="button" className="round" onClick={() => setResets(resets + 1)} aria-label={t("Reset the map")}><Icon name="reset" /></button>
        <button type="button" className="round" onClick={locate} aria-label={t("Show where I am")}><Icon name="arrow" /></button>
      </div>
    </div>
  );
}
