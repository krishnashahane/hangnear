import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { after } from "next/server";
import { fullDay, GuestHero } from "@/components/guest";
import { CategoryIcon, Icon } from "@/components/icons";
import { categoryById } from "@/lib/catalog";
import { SITE } from "@/lib/env";
import { directions } from "@/lib/geo";
import { price } from "@/lib/money";
import { cityOf, cityPath, openEvent, type OpenEvent, openPlace, unhurried } from "@/lib/open";
import { eventPath, placePath, safeJson } from "@/lib/slug";
import { dayOf, offsetTime, shortDay, startClock, startDay, whenRange } from "@/lib/time";
import { address } from "@/lib/limit";
import { countView } from "@/lib/views";
import { getT } from "@/i18n/server";

type Props = { params: Promise<{ slug: string }> };
const short = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, "")}…`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await openEvent((await params).slug);
  if (!e) return { title: "Event not found", robots: { index: false } };
  const day = startDay(e), title = `${e.title}, ${shortDay(day)} ${day.slice(0, 4)}, ${e.city}`, url = eventPath(e);
  const description = short(`${fullDay(e)}, ${startClock(e)} at ${e.venue}, ${e.city}. ${price(e.price, e.currency)}. ${e.details.replace(/\s+/g, " ")}`, 158);
  return { title, description, alternates: { canonical: url }, ...(Date.parse(e.endsAt) < Date.now() && { robots: { index: false } }), openGraph: { siteName: "hangnear", type: "website", url, title, description, images: [{ url: e.photo, alt: e.title }] }, twitter: { card: "summary_large_image", title, description, images: [e.photo] } };
}

/** The same facts as on the page, in the form search engines read. */
const facts = (e: OpenEvent) => ({
  "@context": "https://schema.org", "@type": "Event", name: e.title, description: e.details, image: [new URL(e.photo, SITE).href], url: SITE + eventPath(e),
  startDate: offsetTime(e.startsAt, e.tz), endDate: offsetTime(e.endsAt, e.tz),
  eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
  location: { "@type": "Place", name: e.venue, address: { "@type": "PostalAddress", streetAddress: e.address, addressLocality: e.city, ...(e.cc !== "XX" && { addressCountry: e.cc }) }, geo: { "@type": "GeoCoordinates", latitude: e.lat, longitude: e.lng } },
  isAccessibleForFree: e.price === 0, offers: { "@type": "Offer", price: e.price, priceCurrency: e.currency, url: SITE + eventPath(e) },
  ...(e.organiser && { organizer: { "@type": "Person", name: e.organiser } }),
});

export default async function Page({ params }: Props) {
  await unhurried();
  const t = await getT(), s = (await params).slug, e = await openEvent(s);
  if (!e) notFound();
  if (eventPath(e) !== `/events/${s}`) permanentRedirect(eventPath(e));
  const [city, place, h] = await Promise.all([cityOf(e), e.placeId ? openPlace(e.placeId) : null, headers()]);
  const from = await address(), agent = h.get("user-agent");
  after(() => countView(e.id, from, agent));
  const ended = new Date(e.endsAt) < new Date(), join = `/e/${e.id}`;
  return (
    <article className="detail">
      {!ended && <script type="application/ld+json" nonce={h.get("x-nonce") ?? undefined} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: safeJson(facts(e)) }} />}
      <GuestHero photo={e.photo} color={e.color} alt={t("Photo for {0}", e.title)} />
      <h1>{e.title}</h1>
      <p className="facts"><span><Icon name="calendar" size={18} /><time dateTime={e.startsAt}>{fullDay(e, t)}</time></span><span>{whenRange(e, dayOf(new Date(), e.tz), t)}</span></p>
      {ended ? <p className="notice">{t("This event has finished.")}</p>
        : <div className="pair"><Link className="btn sun" href={join} prefetch={false}>{e.ticketed ? t("Buy ticket · {0}", price(e.price, e.currency, t)) : t("I'm going")}</Link><Link className="btn light" href={join} prefetch={false}><Icon name="star" size={20} />{t("Interested")}</Link></div>}
      <div className="row-card"><span className="row-icon"><CategoryIcon id={e.category} size={28} /></span><span><b>{t(categoryById(e.category).name)}</b><small>{price(e.price, e.currency, t)}{e.organiser && ` · ${t("Posted by {0}", e.organiser)}`}{e.audience !== "all" && ` · ${e.audience === "women" ? t("Women only") : t("Students only")}`}</small></span></div>
      <div className="row-card">
        <span className="row-icon"><Icon name="pin" size={28} /></span>
        <span>{place ? <Link href={placePath(place)} prefetch={false}><b>{e.venue}</b></Link> : <b>{e.venue}</b>}<small>{e.address}{!e.address.includes(e.city) && `, ${e.city}`}{!e.address.includes(e.country) && `, ${e.country}`}</small></span>
        <a className="round" href={directions(e)} target="_blank" rel="noopener noreferrer" aria-label={t("Directions to {0} (opens Google Maps)", e.venue)}><Icon name="arrow" /></a>
      </div>
      <h2>{t("Details")}</h2>
      <p className="prose">{e.details}</p>
      {e.link && <a className="btn light" href={e.link} target="_blank" rel="noopener noreferrer nofollow ugc"><Icon name={e.price > 0 && !e.ticketed ? "ticket" : "globe"} size={19} />{e.price > 0 && !e.ticketed && `${t("Get tickets")} · `}{new URL(e.link).hostname.replace(/^www\./, "")}</a>}
      {city && <Link className="row-card" href={await cityPath(city)} prefetch={false}><span className="row-icon"><Icon name="explore" size={28} /></span><span><b>{t("More in {0}", city.name)}</b><small>{t("Events and places")}</small></span><Icon name="right" /></Link>}
      {!ended && <p className="hint"><Link className="link" href={join} prefetch={false}>{t("Report event")}</Link></p>}
    </article>
  );
}
