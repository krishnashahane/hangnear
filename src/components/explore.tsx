"use client";

import Link from "next/link";
import { CATEGORIES } from "@/lib/catalog";
import { isBar, isMonument, weekendPicks } from "@/lib/search";
import { startClock, startDay, when } from "@/lib/time";
import type { EventItem, Place } from "@/lib/types";
import { EventCard, PlaceCard, PlacePoster, Shelf } from "./cards";
import { CategoryIcon, Icon } from "./icons";
import { FollowButton } from "./people";
import { TopBar } from "./shell";
import { eventPin, placePin, useMapPins, useStore } from "./store";
import { useT } from "@/i18n/client";

const Slides = ({ events }: { events: EventItem[] }) => <div className="slides" data-rows={Math.min(3, events.length)}>{events.slice(0, 12).map((e) => <EventCard key={e.id} event={e} />)}</div>;

const Spots = ({ places }: { places: Place[] }) => <div className="slides" data-rows={Math.min(3, places.length)}>{places.slice(0, 24).map((p) => <PlaceCard key={p.id} place={p} />)}</div>;

export function ExploreView({ followed, likes, famous }: { famous: Place[]; followed: EventItem[]; likes: Record<string, number> }) {
  const t = useT();
  const { events, places, today, now, area, fresh, away, here, withFriends } = useStore();
  const soon = events.filter((e) => Date.parse(e.startsAt) <= now + 2 * 3_600_000).sort((a, b) => (here ? away(a)! - away(b)! : 0));
  const pals = events.filter((e) => withFriends[e.id]);
  const tonight = events.filter((e) => startDay(e) === today);
  const popular = events.filter((e) => e.interested > 0).sort((a, b) => b.interested - a.interested);
  const picks = weekendPicks(events, likes, new Set(followed.map((e) => e.id)), withFriends, today);
  const free = events.filter((e) => e.price === 0);
  const near = here ? [...places].sort((a, b) => away(a)! - away(b)!) : places;
  const pictured = near.filter((p) => !p.osm), bars = near.filter(isBar), monuments = near.filter(isMonument);
  useMapPins([...events.slice(0, 60).map((e) => eventPin(e, startDay(e) === today ? startClock(e) : when(e, today, t))), ...places.map(placePin)]);
  return (
    <>
      <TopBar />
      <h1 className="sr">{t("Explore {0}", area.name)}</h1>
      <div className="chips two" role="group" aria-label={t("Browse by category")}>
        {CATEGORIES.map((c) => <Link key={c.id} href={`/search?c=${c.id}`} className="chip"><CategoryIcon id={c.id} size={20} />{t(c.name)}</Link>)}
      </div>
      <Link href="/tonight" className="row-card"><span className="row-icon"><Icon name="flame" size={28} /></span><span><b>{t("Tonight near me")}</b><small>{t("What's on in the next few hours, and who's going")}</small></span><Icon name="right" /></Link>
      {soon.length > 0 && <Shelf title={t("Happening now")} href="/map" label={t("See what's on now on the map")}><Slides events={soon} /></Shelf>}
      {picks.length > 0 && <Shelf title={t("Picked for your weekend")}><Slides events={picks} /></Shelf>}
      {pals.length > 0 && <Shelf title={t("Friends are into")}><Slides events={pals} /></Shelf>}
      {followed.length > 0 && <Shelf title={t("From who you follow")}><Slides events={followed} /></Shelf>}
      {tonight.length > 0 && <Shelf title={t("On today")} href="/calendar" label={t("Open today in the calendar")}><Slides events={tonight} /></Shelf>}
      {popular.length > 0 && <Shelf title={t("People are keen on")}><Slides events={popular} /></Shelf>}
      {events.length > 0 ? <Shelf title={t("Coming up")} href="/search" label={t("See all upcoming events")}><Slides events={events} /></Shelf> : <p className="first"><b>{t("Be the first to host here")}</b><Link href="/post" className="btn small sun"><Icon name="plus" size={18} />{t("Post event")}</Link></p>}
      {free.length > 0 && <Shelf title={t("Free to join")} href="/search?q=free" label={t("See all free events")}><Slides events={free} /></Shelf>}
      {!places.length && <p className="hint finding" role="status">{fresh ? t("We don't know any famous places around {0} yet. The map still has every street.", area.name) : t("Finding places around {0}…", area.name)}</p>}
      {pictured.length > 0 && <Shelf title={here ? t("Places near you") : t("Places in {0}", area.name)} href="/map" label={t("See places on the map")}><div className="posters">{pictured.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>}
      {bars.length > 0 && <Shelf title={t("Pubs and bars")} href="/search?q=bars" label={t("See all pubs and bars")}><Spots places={bars} /></Shelf>}
      {monuments.length > 0 && <Shelf title={t("Monuments and landmarks")} href="/search?q=monuments" label={t("See all monuments and landmarks")}><Spots places={monuments} /></Shelf>}
      {near.some((p) => p.tags.includes("outdoors")) && <Shelf title={t("Out in the open")}><div className="slides" data-rows="2">{near.filter((p) => p.tags.includes("outdoors")).map((p) => <PlaceCard key={p.id} place={p} />)}</div></Shelf>}
      {famous.length > 0 && <Shelf title={t("Famous around the world")} href="/world" label={t("Browse the world")}><div className="posters">{famous.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>}
      {area.id.startsWith("c") && <div className="row-card"><span className="row-icon"><Icon name="pin" size={28} /></span><span><b>{area.name}</b><small>{t("Follow it to see its events wherever you are")}</small></span><FollowButton kind="city" target={area.id} /></div>}
      <Link href="/trip" className="row-card"><span className="row-icon"><Icon name="calendar" size={28} /></span><span><b>{t("Plan a trip")}</b><small>{t("Pick a city and dates to see what's on")}</small></span><Icon name="right" /></Link>
      <Link href="/world" className="row-card"><span className="row-icon"><Icon name="globe" size={28} /></span><span><b>{t("Browse the world")}</b><small>{t("Every country, region, city and town")}</small></span><Icon name="right" /></Link>
      <footer className="foot"><Link href="/credits">{t("Photo credits")}</Link><Link href="/privacy">{t("Privacy")}</Link><Link href="/terms">{t("Terms")}</Link></footer>
    </>
  );
}
