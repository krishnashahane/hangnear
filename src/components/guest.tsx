import Link from "next/link";
import { price } from "@/lib/money";
import type { OpenEvent } from "@/lib/open";
import { eventPath, placePath } from "@/lib/slug";
import { longDay, monthYear, startClock, startDay } from "@/lib/time";
import { Icon } from "./icons";
import { getT } from "@/i18n/server";

/* Parts of the public pages. All of it is made on the server, with no scripts of its own. */

/** The full date, because a page kept by a search engine outlives "tomorrow". */
export const fullDay = (e: OpenEvent, t?: Parameters<typeof longDay>[1]) => `${longDay(startDay(e), t)} ${monthYear(startDay(e)).slice(-4)}`;

export function GuestHero({ photo, color, alt }: { photo: string; color: string; alt: string }) {
  return (
    <div className="hero" style={{ "--tint": color } as React.CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized when stored */}
      <img className="hero-photo" src={photo} alt={alt} width={640} height={640} fetchPriority="high" />
    </div>
  );
}

export async function GuestEvents({ events }: { events: OpenEvent[] }) {
  const t = await getT();
  return (
    <ul className="cards">{events.map((e) => (
      <li key={e.id}><Link href={eventPath(e)} prefetch={false} className="card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="thumb-wrap"><img className="thumb" src={e.thumb} alt="" width={320} height={320} loading="lazy" decoding="async" /></span>
        <span className="card-text"><b>{e.title}</b><span className="meta"><span><Icon name="calendar" size={15} />{fullDay(e, t)}, {startClock(e)}</span></span><span className="meta second"><span>{e.venue}</span><span>{price(e.price, e.currency, t)}</span></span></span>
      </Link></li>))}</ul>
  );
}

export async function GuestPlaces({ places }: { places: { id: string; name: string; kind: string; thumb: string }[] }) {
  const t = await getT();
  return (
    <ul className="cards">{places.map((p) => (
      <li key={p.id}><Link href={placePath(p)} prefetch={false} className="card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <span className="thumb-wrap"><img className="thumb" src={p.thumb} alt="" width={320} height={320} loading="lazy" decoding="async" /></span>
        <span className="card-text"><b>{p.name}</b><span className="meta"><span>{t(p.kind)}</span></span></span>
      </Link></li>))}</ul>
  );
}
