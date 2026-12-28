"use client";

import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES } from "@/lib/catalog";
import { dayNumber, longDay, weekdayShort, weekOf } from "@/lib/time";
import type { Pub } from "@/lib/display";
import type { Place } from "@/lib/types";
import type { Landmark } from "@/lib/world-places";
import { CategoryIcon, Icon, type IconName } from "./icons";

const NAMES = ["Calendar", "Map", "Explore", "Place"] as const;
/* The edges of /landing-map.webp in degrees, so pins sit where the places really are. */
const EDGE = { west: 73.79847, east: 73.91833, north: 18.60318, south: 18.38727 };
const PINS = ["vetal-tekdi", "aga-khan-palace", "parvati-hill", "katraj-zoo"];
/* eslint-disable @next/next/no-img-element */

function Bar({ on }: { on: number }) {
  const tabs: IconName[] = ["calendar", "map", "explore", "search"];
  return <div className="p-tabs">{tabs.map((t, i) => <span key={t} data-on={i === on}><Icon name={t} size={22} />{["Calendar", "Map", "Explore", "Search"][i]}</span>)}</div>;
}
const Top = ({ city = "Pune" }: { city?: string }) => <div className="p-top"><span className="city-pin"><Icon name="pin" size={18} /></span><span><b>{city}</b><small>India</small></span></div>;
type Item = { id: string; name: string; kind: string; thumb: string; area?: string };
const Row = ({ p, city }: { p: Item; city?: string }) => <div className="p-row"><img src={p.thumb} alt="" width={320} height={320} draggable={false} /><span><b>{p.name}</b><small>{p.kind}</small><small>{p.area || city}</small></span></div>;
type Shown = { places: Place[]; star: Place; landmarks: Landmark[]; pubs: { pune: Pub[]; mumbai: Pub[] }; today: string };
const spotOf = (p: { lat: number; lng: number }) => ({ left: ((p.lng - EDGE.west) / (EDGE.east - EDGE.west)) * 100, top: ((EDGE.north - p.lat) / (EDGE.north - EDGE.south)) * 100 });

/** Pins that have room for themselves and their name. */
function roomy(places: Place[], pubs: Pub[]) {
  const out: ((Place | Pub) & { left: number; top: number })[] = [];
  for (const p of [...pubs, ...places.filter((x) => PINS.includes(x.id))]) {
    const at = spotOf(p);
    if (out.length < 7 && at.left > 14 && at.left < 86 && at.top > 16 && at.top < 86 && out.every((o) => Math.abs(o.left - at.left) > 31 || Math.abs(o.top - at.top) > 14)) out.push({ ...p, ...at });
  }
  return out;
}

function Screen({ kind, places, star, landmarks, pubs, today }: Shown & { kind: number }) {
  if (kind === 0) return (
    <><div className="p-body"><Top /><div className="p-week">{weekOf(today).map((d) => <span key={d} data-on={d === today}><small>{weekdayShort(d)}</small><b>{dayNumber(d)}</b></span>)}</div>
      <div className="p-sheet"><i /><h3>{longDay(today)}</h3><p>Go somewhere today</p>{pubs.pune.slice(0, 4).map((p) => <Row key={p.id} p={p} city="Pune · Example photo" />)}{places.filter((p) => !["shaniwar-wada", "sinhagad"].includes(p.id)).slice(0, 5 - Math.min(4, pubs.pune.length)).map((p) => <Row key={p.id} p={p} />)}</div></div><Bar on={0} /></>
  );
  if (kind === 1) return (
    <><div className="p-body p-map"><Top />{roomy(places, pubs.pune).map((p) => <span key={p.id} className="p-pin" style={{ left: `${p.left}%`, top: `${p.top}%` }}><img src={p.thumb} alt="" width={320} height={320} draggable={false} /><b>{p.name}</b></span>)}<em>© OpenStreetMap</em></div><Bar on={1} /></>
  );
  if (kind === 2) return (
    <><div className="p-body"><Top city="Mumbai" /><div className="p-chips">{CATEGORIES.slice(0, 6).map((c) => <span key={c.id}><CategoryIcon id={c.id} size={15} />{c.name}</span>)}</div>
      {pubs.mumbai.length > 0 && <><h3>Pubs and bars</h3>{pubs.mumbai.slice(0, 3).map((p) => <Row key={p.id} p={p} city="Mumbai · Example photo" />)}</>}
      <h3>Famous around the world</h3><div className="p-posters">{landmarks.slice(0, 3).map((p) => <span key={p.id}><img src={p.thumb} alt="" width={320} height={320} draggable={false} /><b>{p.name}</b></span>)}</div>
      <div className="p-more">{landmarks.slice(3, 7).map((p) => <Row key={p.id} p={{ ...p, kind: p.area, area: "" }} />)}</div></div><Bar on={2} /></>
  );
  return (
    <div className="p-body p-place" style={{ "--tint": star.color } as React.CSSProperties}><img src={star.image} alt="" width={640} height={640} fetchPriority="low" draggable={false} /><h3>{star.name}</h3><p>{star.kind} · {star.area}</p>
      <div className="p-quick"><span><Icon name="arrow" />Directions</span><span><Icon name="share" />Share</span></div><p className="p-about">{star.about}</p>
      <h3 className="p-next">Famous around the world</h3><div className="p-posters">{landmarks.slice(3, 6).map((p) => <span key={p.id}><img src={p.thumb} alt="" width={320} height={320} draggable={false} /><b>{p.name}</b></span>)}</div></div>
  );
}

/** A deck of hangnear's own screens. Swipe or tap to shuffle; it leans toward the pointer. */
export function Phones(shown: Shown) {
  const [top, setTop] = useState(0);
  const [touched, setTouched] = useState(false);
  const dragged = useRef(false);
  const still = useReducedMotion();
  const x = useMotionValue(0), y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [7, -7]), { stiffness: 120, damping: 16 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-10, 10]), { stiffness: 120, damping: 16 });
  useEffect(() => {
    if (touched || still) return;
    const t = setInterval(() => { if (!document.hidden) setTop((n) => (n + 1) % 4); }, 3800);
    return () => clearInterval(t);
  }, [touched, still]);
  const flip = (n: number) => { setTouched(true); setTop((t) => (t + n + 4) % 4); };
  return (
    <div className="deck-wrap">
      <motion.div className="deck" style={{ rotateX: rx, rotateY: ry }} aria-hidden="true"
        onPointerMove={(e) => { if (e.pointerType !== "mouse") return; const b = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - b.left) / b.width - 0.5); y.set((e.clientY - b.top) / b.height - 0.5); }}
        onPointerLeave={() => { x.set(0); y.set(0); }}>
        <AnimatePresence initial={false}>
          {[0, 1, 2, 3].map((k) => {
            const at = (k - top + 4) % 4;
            return (
              <motion.div key={k} className="phone" initial={false}
                animate={{ rotate: [0, 4, -4, 2][at], x: ["0%", "5%", "-5%", "0%"][at], scale: at === 0 ? 1 : 0.95, y: at === 0 ? 0 : 10 }} style={{ zIndex: 4 - at }} transition={{ type: "spring", stiffness: 190, damping: 23 }}
                drag={at === 0 ? "x" : false} dragSnapToOrigin dragElastic={0.6} dragConstraints={{ left: 0, right: 0 }} onPointerDown={() => { dragged.current = false; }} onDragStart={() => { dragged.current = true; }} onClick={() => { if (at === 0 && !dragged.current) flip(1); }}
                onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 50) flip(i.offset.x < 0 ? 1 : -1); }}>
                <Screen kind={k} {...shown} />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </motion.div>
      <div className="deck-dots" role="group" aria-label="Preview screens">{NAMES.map((n, i) => <button key={n} type="button" aria-pressed={i === top} onClick={() => { setTouched(true); setTop(i); }}><span className="sr">{n}</span></button>)}</div>
    </div>
  );
}
