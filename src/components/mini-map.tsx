"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Point } from "@/lib/types";
import { Icon } from "./icons";
import { makeMap } from "./map-core";
import { useT } from "@/i18n/client";

/** A small map. With onPick, dragging it moves the spot under the fixed pin. A new zoom moves closer or further away. */
export function MiniMap({ at, onPick, label, zoom = 14.5 }: { at: Point; onPick?: (p: Point) => void; label: string; zoom?: number }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const picking = !!onPick;
  const picked = useEffectEvent((p: Point) => onPick?.(p));
  const { lat, lng } = at;
  const start = useRef({ ...at, zoom });
  const zoomBy = useRef<((n: number) => void) | null>(null);
  const move = useRef<((p: Point, zoom?: number) => void) | null>(null);
  const near = useRef(zoom);
  useEffect(() => {
    start.current = { lat, lng, zoom }; // for a map that is still loading
    move.current?.({ lat, lng }, near.current === zoom ? undefined : zoom);
    near.current = zoom;
  }, [lat, lng, zoom]);
  useEffect(() => {
    let dead = false, remove = () => {};
    const el = box.current!;
    const see = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      see.disconnect();
      makeMap({ container: el, center: [start.current.lng, start.current.lat], zoom: start.current.zoom, interactive: picking, cooperativeGestures: false }).then(({ m }) => {
        if (dead) { m.remove(); return; }
        remove = () => m.remove();
        move.current = (p, z) => { const c = m.getCenter(); if (z !== undefined || Math.abs(c.lat - p.lat) + Math.abs(c.lng - p.lng) > 1e-5) m.jumpTo({ center: [p.lng, p.lat], ...(z !== undefined && { zoom: z }) }); };
        move.current(start.current, start.current.zoom);
        zoomBy.current = (n) => m.zoomTo(m.getZoom() + n);
        // A tap puts the pin there; dragging moves the map under it.
        if (picking) m.on("click", (ev) => { const p = { lat: +ev.lngLat.lat.toFixed(6), lng: +ev.lngLat.lng.toFixed(6) }; m.easeTo({ center: [p.lng, p.lat] }); picked(p); });
        if (picking) m.on("moveend", (ev) => { if ("originalEvent" in ev && ev.originalEvent) { const c = m.getCenter(); picked({ lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }); } });
      }).catch(() => { if (!dead) setFailed(true); });
    }, { rootMargin: "200px" });
    see.observe(el);
    return () => { dead = true; see.disconnect(); move.current = null; zoomBy.current = null; remove(); };
  }, [picking]);
  return (
    <div className="mini-map" data-pick={picking} role="group" aria-label={label}>
      <div ref={box} />{failed ? <p>{t("The map didn't load.")}</p> : <span className="mini-pin"><Icon name="pin" size={42} /></span>}
      {picking && !failed && <span className="map-zoom">
        <button type="button" onClick={() => zoomBy.current?.(1)} aria-label={t("Zoom in")}><Icon name="plus" size={20} /></button>
        <button type="button" onClick={() => zoomBy.current?.(-1)} aria-label={t("Zoom out")}><Icon name="minus" size={20} /></button>
      </span>}
    </div>
  );
}
