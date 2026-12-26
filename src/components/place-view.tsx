"use client";

import Link from "next/link";
import { useState } from "react";
import { directions, distance } from "@/lib/geo";
import type { EventItem, Place } from "@/lib/types";
import { Empty, EventCard } from "./cards";
import { Hero, useShare } from "./hero";
import { Icon } from "./icons";
import { FollowButton } from "./people";
import { MiniMap } from "./mini-map";
import { placePin, useMapPins, useStore } from "./store";

export function PlaceView({ place: p, events }: { place: Place; events: EventItem[] }) {
  const { away } = useStore();
  const share = useShare();
  const [tab, setTab] = useState<"events" | "about">(events.length ? "events" : "about");
  useMapPins([placePin(p)]);
  const d = away(p);
  const tabs = [["events", "Events"], ["about", "About"]] as const;
  return (
    <article className="detail">
      <Hero id={p.id} photo={p.image} color={p.color} alt={p.name}
        menu={<button type="button" className="round glass" onClick={() => share(p.name)} aria-label="Share"><Icon name="share" /></button>} />
      <h1>{p.name}</h1>
      <p className="facts"><span>{p.kind}</span>{p.area && <span>{p.area}</span>}{d !== null && <span><Icon name="pin" size={18} />{distance(d)}</span>}</p>
      <div className="quick">
        {p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`}><Icon name="phone" size={24} />Call</a>}
        <a href={directions(p)} target="_blank" rel="noopener noreferrer"><Icon name="arrow" size={24} />Directions</a>
        {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer"><Icon name="globe" size={24} />Website</a>}
      </div>
      <div className="row-card"><span className="row-icon"><Icon name="star" size={28} /></span><span><b>Follow {p.name}</b><small>New events here show up in Explore</small></span><FollowButton kind="place" target={p.id} /></div>
      <div className="tabbed" role="tablist" aria-label="Place information"
        onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const t = tab === "events" ? "about" : "events"; setTab(t); document.getElementById(`tab-${t}`)?.focus(); } }}>
        {tabs.map(([id, name]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="place-panel" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{name}</button>)}
      </div>
      <div id="place-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "events" ? (events.length ? <ul className="cards">{events.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul>
          : <Empty title="Nothing posted here yet"><p>Hosting something at {p.name}?</p><Link href={`/post?place=${p.id}`} className="btn">Post an event</Link></Empty>) : (
          <div className="about">
            {p.about && <p className="prose">{p.about}</p>}
            {p.article && <p className="hint">Text from <a className="link" href={p.article} target="_blank" rel="noopener noreferrer">Wikipedia</a>, <a className="link" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer license">CC BY-SA 4.0</a>.</p>}
            <div className="only-small-block"><MiniMap at={p} label={`Map showing ${p.name}`} /></div>
            <p className="hint">Check opening times before you go; we don&apos;t have them.{p.credit && <> Photo: <a className="link" href={p.credit.source} target="_blank" rel="noopener noreferrer">{p.credit.author}</a>, {p.credit.licenseUrl ? <a className="link" href={p.credit.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.credit.license}</a> : p.credit.license}, resized.</>}</p>
          </div>
        )}
      </div>
    </article>
  );
}
