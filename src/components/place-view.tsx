"use client";

import Link from "next/link";
import { useState } from "react";
import { directions, distance } from "@/lib/geo";
import type { EventItem, Person, Place } from "@/lib/types";
import { Empty, EventCard } from "./cards";
import { Hero, useShare } from "./hero";
import { Icon } from "./icons";
import { AskCheck } from "./checks";
import { FollowButton, Verified } from "./people";
import { MiniMap } from "./mini-map";
import { placePin, useMapPins, useStore } from "./store";
import { useT } from "@/i18n/client";

export function PlaceView({ place: p, events, host, mine }: { place: Place; events: EventItem[]; /** Whoever runs it, once checked. */ host: Person | null; mine: boolean }) {
  const t = useT();
  const { away, me, need } = useStore();
  const [claim, setClaim] = useState(false);
  const share = useShare();
  const [tab, setTab] = useState<"events" | "about">(events.length ? "events" : "about");
  useMapPins([placePin(p)]);
  const d = away(p);
  const tabs = [["events", t("Events")], ["about", t("About")]] as const;
  return (
    <article className="detail">
      <Hero id={p.id} photo={p.image} color={p.color} alt={p.osm ? t("Example photo") : p.name}
        menu={<button type="button" className="round glass" onClick={() => share(p.name)} aria-label={t("Share")}><Icon name="share" /></button>} />
      <h1>{p.name}</h1>
      <p className="facts"><span>{t(p.kind)}</span>{p.area && <span>{p.area}</span>}{d !== null && <span><Icon name="pin" size={18} />{distance(d)}</span>}</p>
      {p.osm && <p className="hint example">{t("We don't have a photo of this place yet, so this one shows another of the same kind.")}</p>}
      <div className="quick">
        {p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`}><Icon name="phone" size={24} />{t("Call")}</a>}
        <a href={directions(p)} target="_blank" rel="noopener noreferrer"><Icon name="arrow" size={24} />{t("Directions")}</a>
        {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer"><Icon name="globe" size={24} />{t("Website")}</a>}
      </div>
      <div className="row-card"><span className="row-icon"><Icon name="star" size={28} /></span><span><b>{t("Follow {0}", p.name)}</b><small>{t("New events here show up in Explore")}</small></span><FollowButton kind="place" target={p.id} /></div>
      {mine ? <Link href={`/post?place=${p.id}&every=week`} className="row-card"><span className="row-icon"><Icon name="plus" size={28} /></span><span><b>{t("Post your weekly night")}</b><small>{t("You run this place, so its events say they're from the venue")}</small></span><Icon name="right" /></Link>
        : host ? <div className="row-card"><span className="row-icon"><Icon name="user" size={28} /></span><span>{me ? <Link href={`/u/${host.id}`}><b>{t("Run by {0}", host.name)}<Verified /></b></Link> : <b>{t("Run by a checked member")}</b>}<small>{t("Checked by hangnear")}</small></span></div>
        : <button type="button" className="link claim" onClick={() => (me ? setClaim(true) : need({ do: "open", path: `/p/${p.id}` }))} aria-haspopup="dialog">{t("I run this place")}</button>}
      <AskCheck kind="place" placeId={p.id} open={claim} onClose={() => setClaim(false)} />
      <div className="tabbed" role="tablist" aria-label={t("Place information")}
        onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const t = tab === "events" ? "about" : "events"; setTab(t); document.getElementById(`tab-${t}`)?.focus(); } }}>
        {tabs.map(([id, name]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="place-panel" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{name}</button>)}
      </div>
      <div id="place-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "events" ? (events.length ? <ul className="cards">{events.map((e) => <li key={e.id}><EventCard event={e} /></li>)}</ul>
          : <Empty title={t("Nothing posted here yet")}><p>{t("Hosting something at {0}?", p.name)}</p><Link href={`/post?place=${p.id}`} className="btn">{t("Post an event")}</Link></Empty>) : (
          <div className="about">
            {p.about && <p className="prose">{p.about}</p>}
            {p.article && <p className="hint">{t.rich("Text from {0}, {1}.", <a className="link" href={p.article} target="_blank" rel="noopener noreferrer">Wikipedia</a>, <a className="link" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer license">CC BY-SA 4.0</a>)}</p>}
            {p.osm && <p className="prose">{t.rich("This place is on the map thanks to {0}. If something is wrong, anyone can correct it there.", <a className="link" href={p.osm} target="_blank" rel="noopener noreferrer">OpenStreetMap</a>)}</p>}
            <div className="only-small-block"><MiniMap at={p} label={t("Map showing {0}", p.name)} /></div>
            <p className="hint">{t("Check opening times before you go; we don't have them.")}{p.credit && <> {t("Photo:")} <a className="link" href={p.credit.source} target="_blank" rel="noopener noreferrer">{p.credit.author}</a>, {p.credit.licenseUrl ? <a className="link" href={p.credit.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.credit.license}</a> : p.credit.license}, {t("resized.")}</>}</p>
          </div>
        )}
      </div>
    </article>
  );
}
