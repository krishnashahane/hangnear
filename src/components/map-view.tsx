"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MapGL, Marker } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Icon } from "./icons";
import { calm, loadMap } from "./map-core";
import { type Pin, useStore } from "./store";

type Stack = { pins: Pin[]; lat: number; lng: number };

/** Groups pins that would overlap on screen. */
function group(map: MapGL, pins: Pin[]): Stack[] {
  const out: (Stack & { x: number; y: number })[] = [];
  for (const p of pins) {
    const { x, y } = map.project([p.lng, p.lat]);
    const near = out.find((s) => Math.abs(s.x - x) < 84 && Math.abs(s.y - y) < 96);
    if (near) near.pins.push(p);
    else out.push({ pins: [p], lat: p.lat, lng: p.lng, x, y });
  }
  return out;
}

function draw(s: Stack) {
  const b = document.createElement("button");
  const top = s.pins[0]!;
  b.type = "button";
  b.className = top.place ? "pin place" : "pin";
  b.dataset.keys = s.pins.map((p) => p.key).join(" ");
  const more = s.pins.length - 1;
  b.setAttribute("aria-label", `${top.title}, ${top.sub}${more ? `, and ${more} more` : ""}`);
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
  sub.textContent = more ? `See ${more} more` : top.sub;
  b.append(photos, name, sub);
  return b;
}

export default function MapView() {
  const { pins, hot, city, here, locate, setArea } = useStore();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapGL | null>(null);
  const marks = useRef(new Map<string, Marker>());
  const me = useRef<Marker | null>(null);
  const [state, setState] = useState<"wait" | "ready" | "failed">("wait");
  const [round, setRound] = useState(0);
  const [resets, setResets] = useState(0);

  const open = useEffectEvent((s: Stack) => {
    const m = map.current!;
    if (s.pins.length === 1) { router.push(s.pins[0]!.href); return; }
    const lats = s.pins.map((p) => p.lat), lngs = s.pins.map((p) => p.lng);
    const wide = Math.max(...lats) - Math.min(...lats) + Math.max(...lngs) - Math.min(...lngs);
    if (wide > 0.002 && m.getZoom() < 16) m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 110, maxZoom: 17 });
    else if (location.pathname === "/map") setArea(s.pins.map((p) => p.key));
    else router.push(s.pins[0]!.href);
  });

  const place = useEffectEvent(async () => {
    const m = map.current;
    if (!m) return;
    const { ml } = await loadMap();
    const keep = new Set<string>();
    for (const s of group(m, pins)) {
      const key = s.pins.map((p) => p.key + p.sub).join(" ");
      keep.add(key);
      if (marks.current.has(key)) continue;
      const el = draw(s);
      el.addEventListener("click", (e) => { e.stopPropagation(); open(s); });
      marks.current.set(key, new ml.Marker({ element: el, anchor: "top", offset: [0, -34] }).setLngLat([s.lng, s.lat]).addTo(m));
    }
    for (const [k, mark] of marks.current) if (!keep.has(k)) { mark.remove(); marks.current.delete(k); }
  });

  const frame = useEffectEvent((still: boolean) => {
    const m = map.current;
    if (!m) return;
    const one = pins.length === 1 ? pins[0]! : null;
    if (one) { m.flyTo({ center: [one.lng, one.lat], zoom: 15, animate: !still }); return; }
    // Frame the middle of the city; a far-off hill fort should not zoom everything out.
    const near = pins.filter((p) => Math.abs(p.lat - city.lat) < 0.09 && Math.abs(p.lng - city.lng) < 0.09);
    if (!near.length) { m.easeTo({ center: [city.lng, city.lat], zoom: 12, animate: !still }); return; }
    const lats = near.map((p) => p.lat), lngs = near.map((p) => p.lng);
    m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top: 150, bottom: 130, left: 56, right: 56 }, maxZoom: 15, animate: !still });
  });

  const start = useEffectEvent(() => ({ center: [city.lng, city.lat] as [number, number], zoom: 12 }));
  useEffect(() => {
    let dead = false;
    const drawn = marks.current;
    loadMap().then(({ ml, style }) => {
      if (dead || !box.current) return;
      const m = new ml.Map({ container: box.current, style, ...start(), minZoom: 8, maxZoom: 18, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      m.touchZoomRotate.disableRotation();
      map.current = m;
      calm(m);
      m.once("idle", () => { if (box.current) box.current.dataset.drawn = "true"; });
      m.on("moveend", () => place());
      m.once("style.load", () => { if (!dead) { setState("ready"); frame(true); place(); } });
    }).catch(() => { if (!dead) setState("failed"); });
    return () => { dead = true; drawn.clear(); me.current = null; map.current?.remove(); map.current = null; };
  }, [round]);

  useEffect(() => { if (state === "ready") { frame(false); place(); } }, [pins, state, resets]);
  useEffect(() => {
    if (!box.current) return;
    for (const el of box.current.querySelectorAll<HTMLElement>(".pin")) el.classList.toggle("hot", !!hot && !!el.dataset.keys?.split(" ").includes(hot));
  }, [hot, pins, state]);
  useEffect(() => {
    if (!here || state !== "ready") return;
    loadMap().then(({ ml }) => {
      const m = map.current;
      if (!m) return;
      if (!me.current) { const dot = document.createElement("span"); dot.className = "me"; dot.setAttribute("role", "img"); dot.setAttribute("aria-label", "You are here"); me.current = new ml.Marker({ element: dot }).setLngLat([here.lng, here.lat]).addTo(m); }
      me.current.setLngLat([here.lng, here.lat]);
      m.flyTo({ center: [here.lng, here.lat], zoom: 14 });
    });
  }, [here, state]);

  return (
    <div className="map">
      <div ref={box} className="map-box" data-state={state} />
      {state === "failed" && <div className="map-failed" role="alert"><p>The map didn&apos;t load.</p><button type="button" className="btn small" onClick={() => { setState("wait"); setRound(round + 1); }}>Try again</button></div>}
      <div className="map-tools">
        <button type="button" className="round" onClick={() => setResets(resets + 1)} aria-label="Reset the map"><Icon name="reset" /></button>
        <button type="button" className="round" onClick={locate} aria-label="Show where I am"><Icon name="arrow" /></button>
      </div>
    </div>
  );
}
