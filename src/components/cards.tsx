"use client";

import Link from "next/link";
import { useState, ViewTransition } from "react";
import { flushSync } from "react-dom";
import { distance } from "@/lib/geo";
import { when } from "@/lib/time";
import type { EventItem, Place } from "@/lib/types";
import { Icon } from "./icons";
import { useStore } from "./store";

const rupees = (n: number) => (n === 0 ? "Free" : `₹${n.toLocaleString("en-IN")}`);
export { rupees };

/** Only the tapped card's photo takes part in the transition, so an item can safely appear in several lists. */
function Shell({ href, morph, hotKey, className, children }: { href: string; morph: string; hotKey: string; className: string; children: (img: (src: string) => React.ReactNode) => React.ReactNode }) {
  const [armed, arm] = useState(false);
  const { setHot } = useStore();
  const photo = (src: string) => {
    // eslint-disable-next-line @next/next/no-img-element -- already sized when stored
    const img = <img className="thumb" src={src} alt="" width={320} height={320} loading="lazy" decoding="async" />;
    return armed ? <ViewTransition name={morph} share="morph" default="none">{img}</ViewTransition> : img;
  };
  return (
    <Link href={href} className={className} onClick={() => flushSync(() => arm(true))}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHot(hotKey); }} onPointerLeave={() => setHot(null)} onFocus={() => setHot(hotKey)} onBlur={() => setHot(null)}>
      {children(photo)}
    </Link>
  );
}

export function EventCard({ event: e, plain }: { event: EventItem; plain?: boolean }) {
  const { today, now, away, isSaved } = useStore();
  const d = away(e);
  const time = Date.parse(e.endsAt) <= now ? "Finished" : Date.parse(e.startsAt) <= now ? "On now" : when(e.startsAt, today);
  return (
    <Shell href={`/e/${e.id}`} morph={`photo-${e.id}`} hotKey={e.id} className={plain ? "card plain" : "card"}>
      {(img) => <>
        <span className="thumb-wrap">{img(e.thumb)}{isSaved(e.id) && <span className="saved"><Icon name="starred" size={13} /><span className="sr">Interested</span></span>}</span>
        <span className="card-text">
          <b>{e.title}</b>
          <span className="meta">
            <span><Icon name="calendar" size={15} />{time}</span>
            {e.interested > 0 && <span><Icon name="flame" size={15} />{e.interested}<span className="sr"> interested</span></span>}
            {d !== null && <span><Icon name="pin" size={15} />{distance(d)}</span>}
          </span>
          <span className="meta second"><span>{e.venue}</span><span>{rupees(e.price)}</span></span>
        </span>
      </>}
    </Shell>
  );
}

export function PlaceCard({ place: p }: { place: Place }) {
  const { away } = useStore();
  const d = away(p);
  return (
    <Shell href={`/p/${p.id}`} morph={`photo-${p.id}`} hotKey={p.id} className="card">
      {(img) => <>
        <span className="thumb-wrap">{img(`/places/${p.id}-s.webp`)}</span>
        <span className="card-text"><b>{p.name}</b><span className="meta"><span>{p.kind}</span>{d !== null && <span><Icon name="pin" size={15} />{distance(d)}</span>}</span><span className="meta second"><span>{p.area}</span></span></span>
      </>}
    </Shell>
  );
}

/** Large picture card for the places shelf. */
export function PlacePoster({ place: p }: { place: Place }) {
  return (
    <Shell href={`/p/${p.id}`} morph={`photo-${p.id}`} hotKey={p.id} className="poster">
      {(img) => <>{img(`/places/${p.id}-s.webp`)}<span className="poster-text"><b>{p.name}</b><span>{p.kind}</span></span></>}
    </Shell>
  );
}

export function Shelf({ title, href, label, children }: { title: string; href?: string; label?: string; children: React.ReactNode }) {
  return (
    <section className="shelf">
      <div className="shelf-head"><h2>{title}</h2>{href && <Link href={href} className="round" aria-label={label ?? `See all: ${title}`}><Icon name="forward" /></Link>}</div>
      {children}
    </section>
  );
}

export function Empty({ title, children, photo }: { title: string; children?: React.ReactNode; photo?: string }) {
  return (
    <div className="empty">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={photo} alt="" width={320} height={320} />}
      <h3>{title}</h3>{children}
    </div>
  );
}
