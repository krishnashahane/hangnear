"use client";

import Link from "next/link";
import { useState, ViewTransition } from "react";
import { flushSync } from "react-dom";
import { distance } from "@/lib/geo";
import { price } from "@/lib/money";
import { dayOf, when } from "@/lib/time";
import type { EventItem, Place } from "@/lib/types";
import { Icon } from "./icons";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

/** A photo that can't load leaves its plain tile, not a broken picture. It may have failed before the page was ready to notice. */
const blank = (img: HTMLImageElement | null) => { if (img?.complete && !img.naturalWidth) img.style.visibility = "hidden"; };

/** Only the tapped card's photo takes part in the transition, so an item can safely appear in several lists. */
function Shell({ href, morph, hotKey, className, children }: { href: string; morph: string; hotKey: string; className: string; children: (img: (src: string) => React.ReactNode) => React.ReactNode }) {
  const [armed, arm] = useState(false);
  const { setHot } = useStore();
  const photo = (src: string) => {
    // eslint-disable-next-line @next/next/no-img-element -- already sized when stored
    const img = <img className="thumb" src={src} alt="" width={320} height={320} loading="lazy" decoding="async" ref={blank} onError={(e) => blank(e.currentTarget)} />;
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
  const t = useT();
  const { now, away, isSaved, withFriends } = useStore();
  const d = away(e), pals = withFriends[e.id];
  const time = Date.parse(e.endsAt) <= now ? t("Finished") : Date.parse(e.startsAt) <= now ? t("On now") : when(e, dayOf(now, e.tz), t);
  return (
    <Shell href={`/e/${e.id}`} morph={`photo-${e.id}`} hotKey={e.id} className={plain ? "card plain" : "card"}>
      {(img) => <>
        <span className="thumb-wrap">{img(e.thumb)}{isSaved(e.id) && <span className="saved"><Icon name="starred" size={13} /><span className="sr">{t("Interested")}</span></span>}</span>
        <span className="card-text">
          <b>{e.title}</b>
          <span className="meta">
            <span><Icon name="calendar" size={15} />{time}</span>
            {e.interested > 0 && <span><Icon name="flame" size={15} />{e.interested}<span className="sr">{t("interested")}</span></span>}
            {d !== null && <span><Icon name="pin" size={15} />{distance(d)}</span>}
          </span>
          <span className="meta second"><span>{e.venue}</span><span>{price(e.price, e.currency, t)}</span>{e.host && <span>{t("Posted by {0}", e.host)}</span>}</span>
          {pals && <span className="meta"><span><Icon name="community" size={15} />{pals[0]}{pals.length > 1 && t(" and {0} more", pals.length - 1)}</span></span>}
        </span>
      </>}
    </Shell>
  );
}

export function PlaceCard({ place: p }: { place: Place }) {
  const t = useT();
  const { away } = useStore();
  const d = away(p);
  return (
    <Shell href={`/p/${p.id}`} morph={`photo-${p.id}`} hotKey={p.id} className="card">
      {(img) => <>
        <span className="thumb-wrap">{img(p.thumb)}</span>
        <span className="card-text"><b>{p.name}</b><span className="meta"><span>{t(p.kind)}</span>{d !== null && <span><Icon name="pin" size={15} />{distance(d)}</span>}</span><span className="meta second"><span>{p.area || (p.osm ? t("Example photo") : t("From Wikipedia"))}</span></span></span>
      </>}
    </Shell>
  );
}

/** Large picture card for the places shelf. */
export function PlacePoster({ place: p }: { place: Place }) {
  const t = useT();
  return (
    <Shell href={`/p/${p.id}`} morph={`photo-${p.id}`} hotKey={p.id} className="poster">
      {(img) => <>{img(p.thumb)}<span className="poster-text"><b>{p.name}</b><span>{t(p.kind)}</span></span></>}
    </Shell>
  );
}

export function Shelf({ title, href, label, children }: { title: string; href?: string; label?: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <section className="shelf">
      <div className="shelf-head"><h2>{title}</h2>{href && <Link href={href} className="round" aria-label={label ?? t("See all: {0}", title)}><Icon name="forward" /></Link>}</div>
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
