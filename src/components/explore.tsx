"use client";

import Link from "next/link";
import { CATEGORIES } from "@/lib/catalog";
import { weekendPicks } from "@/lib/search";
import { startClock, startDay, when } from "@/lib/time";
import type { EventItem } from "@/lib/types";
import { EventCard, PlaceCard, PlacePoster, Shelf } from "./cards";
import { CategoryIcon, Icon } from "./icons";
import { FollowButton } from "./people";
import { TopBar } from "./shell";
import { eventPin, placePin, useMapPins, useStore } from "./store";

const Slides = ({ events }: { events: EventItem[] }) => <div className="slides" data-rows={Math.min(3, events.length)}>{events.slice(0, 12).map((e) => <EventCard key={e.id} event={e} />)}</div>;

export function ExploreView({ followed, likes }: { followed: EventItem[]; likes: Record<string, number> }) {
  const { events, places, today, now, area, fresh, away, here, withFriends } = useStore();
  const soon = events.filter((e) => Date.parse(e.startsAt) <= now + 2 * 3_600_000).sort((a, b) => (here ? away(a)! - away(b)! : 0));
  const pals = events.filter((e) => withFriends[e.id]);
  const tonight = events.filter((e) => startDay(e) === today);
  const popular = events.filter((e) => e.interested > 0).sort((a, b) => b.interested - a.interested);
  const picks = weekendPicks(events, likes, new Set(followed.map((e) => e.id)), withFriends, today);
  const free = events.filter((e) => e.price === 0);
  const near = here ? [...places].sort((a, b) => away(a)! - away(b)!) : places;
  useMapPins([...events.slice(0, 60).map((e) => eventPin(e, startDay(e) === today ? startClock(e) : when(e, today))), ...places.map(placePin)]);
  return (
    <>
      <TopBar />
      <h1 className="sr">Explore {area.name}</h1>
      <div className="chips two" role="group" aria-label="Browse by category">
        {CATEGORIES.map((c) => <Link key={c.id} href={`/search?c=${c.id}`} className="chip"><CategoryIcon id={c.id} size={20} />{c.name}</Link>)}
      </div>
      {soon.length > 0 && <Shelf title="Happening now" href="/map" label="See what's on now on the map"><Slides events={soon} /></Shelf>}
      {picks.length > 0 && <Shelf title="Picked for your weekend"><Slides events={picks} /></Shelf>}
      {pals.length > 0 && <Shelf title="Friends are into"><Slides events={pals} /></Shelf>}
      {followed.length > 0 && <Shelf title="From who you follow"><Slides events={followed} /></Shelf>}
      {tonight.length > 0 && <Shelf title="On today" href="/calendar" label="Open today in the calendar"><Slides events={tonight} /></Shelf>}
      {popular.length > 0 && <Shelf title="People are keen on"><Slides events={popular} /></Shelf>}
      {events.length > 0 ? <Shelf title="Coming up" href="/search" label="See all upcoming events"><Slides events={events} /></Shelf> : (
        <div className="first">
          <div className="first-photos" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {places.slice(0, 3).map((p) => <img key={p.id} src={p.thumb} alt="" width={320} height={320} />)}
          </div>
          <h2>Be first in {area.name}</h2>
          <p>No events are posted here yet. A walk, a gig, a book swap: if people can turn up, it belongs here.</p>
          <Link href="/post" className="btn sun"><Icon name="plus" size={18} />Post the first event</Link>
        </div>
      )}
      {free.length > 0 && <Shelf title="Free to join" href="/search?q=free" label="See all free events"><Slides events={free} /></Shelf>}
      {!places.length && <p className="hint finding" role="status">{fresh ? `We don't know any famous places around ${area.name} yet. The map still has every street.` : `Finding places around ${area.name}…`}</p>}
      {places.length > 0 && <Shelf title={here ? "Places near you" : `Places in ${area.name}`} href="/map" label="See places on the map"><div className="posters">{near.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>}
      {near.some((p) => p.tags.includes("outdoors")) && <Shelf title="Out in the open"><div className="slides" data-rows="2">{near.filter((p) => p.tags.includes("outdoors")).map((p) => <PlaceCard key={p.id} place={p} />)}</div></Shelf>}
      {area.id.startsWith("c") && <div className="row-card"><span className="row-icon"><Icon name="pin" size={28} /></span><span><b>{area.name}</b><small>Follow it to see its events wherever you are</small></span><FollowButton kind="city" target={area.id} /></div>}
      <Link href="/trip" className="row-card"><span className="row-icon"><Icon name="calendar" size={28} /></span><span><b>Plan a trip</b><small>Pick a city and dates to see what&apos;s on</small></span><Icon name="right" /></Link>
      <Link href="/world" className="row-card"><span className="row-icon"><Icon name="globe" size={28} /></span><span><b>Browse the world</b><small>Every country, region, city and town</small></span><Icon name="right" /></Link>
      <footer className="foot"><Link href="/credits">Photo credits</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
    </>
  );
}
