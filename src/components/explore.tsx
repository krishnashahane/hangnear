"use client";

import Link from "next/link";
import { CATEGORIES } from "@/lib/catalog";
import { clock, dayOf, when } from "@/lib/time";
import type { EventItem } from "@/lib/types";
import { EventCard, PlaceCard, PlacePoster, Shelf } from "./cards";
import { CategoryIcon, Icon } from "./icons";
import { TopBar } from "./shell";
import { eventPin, placePin, useMapPins, useStore } from "./store";

const Slides = ({ events }: { events: EventItem[] }) => <div className="slides" data-rows={Math.min(3, events.length)}>{events.slice(0, 12).map((e) => <EventCard key={e.id} event={e} />)}</div>;

export function ExploreView() {
  const { events, places, today, city, away, here } = useStore();
  const tonight = events.filter((e) => dayOf(e.startsAt) === today);
  const popular = events.filter((e) => e.interested > 0).sort((a, b) => b.interested - a.interested);
  const free = events.filter((e) => e.price === 0);
  const near = here ? [...places].sort((a, b) => away(a)! - away(b)!) : places;
  useMapPins([...events.slice(0, 60).map((e) => eventPin(e, dayOf(e.startsAt) === today ? clock(e.startsAt) : when(e.startsAt, today))), ...places.map(placePin)]);
  return (
    <>
      <TopBar />
      <h1 className="sr">Explore {city.name}</h1>
      <div className="chips two" role="group" aria-label="Browse by category">
        {CATEGORIES.map((c) => <Link key={c.id} href={`/search?c=${c.id}`} className="chip"><CategoryIcon id={c.id} size={20} />{c.name}</Link>)}
      </div>
      {tonight.length > 0 && <Shelf title="On today" href="/calendar" label="Open today in the calendar"><Slides events={tonight} /></Shelf>}
      {popular.length > 0 && <Shelf title="People are keen on"><Slides events={popular} /></Shelf>}
      {events.length > 0 ? <Shelf title="Coming up" href="/search" label="See all upcoming events"><Slides events={events} /></Shelf> : (
        <div className="first">
          <div className="first-photos" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {places.slice(0, 3).map((p) => <img key={p.id} src={`/places/${p.id}-s.webp`} alt="" width={320} height={320} />)}
          </div>
          <h2>Be first in {city.name}</h2>
          <p>No events are posted here yet. A walk, a gig, a book swap: if people can turn up, it belongs here.</p>
          <Link href="/post" className="btn sun"><Icon name="plus" size={18} />Post the first event</Link>
        </div>
      )}
      {free.length > 0 && <Shelf title="Free to join" href="/search?q=free" label="See all free events"><Slides events={free} /></Shelf>}
      <Shelf title={here ? "Places near you" : `Places in ${city.name}`} href="/map" label="See places on the map"><div className="posters">{near.map((p) => <PlacePoster key={p.id} place={p} />)}</div></Shelf>
      <Shelf title="Out in the open"><div className="slides" data-rows="2">{near.filter((p) => p.tags.includes("outdoors")).map((p) => <PlaceCard key={p.id} place={p} />)}</div></Shelf>
      <footer className="foot"><Link href="/credits">Photo credits</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
    </>
  );
}
