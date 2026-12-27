"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Point } from "@/lib/types";
import { Icon } from "./icons";
import { calm, loadMap } from "./map-core";
import { useT } from "@/i18n/client";

/** A small map. With onPick, dragging it moves the spot under the fixed pin. */
export function MiniMap({ at, onPick, label }: { at: Point; onPick?: (p: Point) => void; label: string }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const picking = !!onPick;
  const picked = useEffectEvent((p: Point) => onPick?.(p));
  const { lat, lng } = at;
  const start = useRef(at);
  const move = useRef<((p: Point) => void) | null>(null);
  useEffect(() => { move.current?.({ lat, lng }); }, [lat, lng]);
  useEffect(() => {
    let dead = false, remove = () => {};
    const el = box.current!;
    const see = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      see.disconnect();
      loadMap().then(({ ml, style }) => {
        if (dead) return;
        const m = new ml.Map({ container: el, style, center: [start.current.lng, start.current.lat], zoom: 14.5, interactive: picking, attributionControl: { compact: true }, dragRotate: false, cooperativeGestures: false });
        calm(m);
        remove = () => m.remove();
        move.current = (p) => { const c = m.getCenter(); if (Math.abs(c.lat - p.lat) + Math.abs(c.lng - p.lng) > 1e-5) m.jumpTo({ center: [p.lng, p.lat] }); };
        if (picking) m.on("moveend", (ev) => { if ("originalEvent" in ev && ev.originalEvent) { const c = m.getCenter(); picked({ lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }); } });
      }).catch(() => { if (!dead) setFailed(true); });
    }, { rootMargin: "200px" });
    see.observe(el);
    return () => { dead = true; see.disconnect(); move.current = null; remove(); };
  }, [picking]);
  return (
    <div className="mini-map" role="group" aria-label={label}>
      <div ref={box} />{failed ? <p>{t("The map didn't load.")}</p> : <span className="mini-pin"><Icon name="pin" size={42} /></span>}
    </div>
  );
}
