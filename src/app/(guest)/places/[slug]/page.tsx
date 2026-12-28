import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { GuestEvents, GuestHero } from "@/components/guest";
import { Icon } from "@/components/icons";
import { directions } from "@/lib/geo";
import { cityOf, cityPath, openEventsAt, openPlace, unhurried } from "@/lib/open";
import { placePath } from "@/lib/slug";
import { getT } from "@/i18n/server";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await openPlace((await params).slug);
  if (!p) return { title: "Place not found", robots: { index: false } };
  const [city, events] = await Promise.all([cityOf(p), openEventsAt(p.id)]);
  const title = `${p.name}${city && !p.name.includes(city.name) ? `, ${city.name}` : ""}: ${p.kind.toLowerCase()} and events`, url = placePath(p);
  const about = p.about || `${p.name}: ${p.kind}${city ? ` in ${city.name}, ${city.country}` : ""}.`, description = about.length > 158 ? `${about.slice(0, 157).replace(/\s+\S*$/, "")}…` : about;
  // Text that is only Wikipedia's adds nothing to a search, until something is on there.
  return { title, description, alternates: { canonical: url }, ...((p.osm || p.article) && !events.length && { robots: { index: false } }), openGraph: { siteName: "hangnear", type: "website", url, title, description, images: [{ url: p.image, alt: p.osm ? "Example photo" : p.name }] }, twitter: { card: "summary_large_image", title, description, images: [p.image] } };
}

export default async function Page({ params }: Props) {
  await unhurried();
  const t = await getT(), s = (await params).slug, p = await openPlace(s);
  if (!p) notFound();
  if (placePath(p) !== `/places/${s}`) permanentRedirect(placePath(p));
  const [events, city] = await Promise.all([openEventsAt(p.id), cityOf(p)]);
  return (
    <article className="detail">
      <GuestHero photo={p.image} color={p.color} alt={p.osm ? t("Example photo") : p.name} />
      <h1>{p.name}</h1>
      <p className="facts"><span>{t(p.kind)}</span>{p.area && <span>{p.area}</span>}</p>
      {p.osm && <p className="hint example">{t("We don't have a photo of this place yet, so this one shows another of the same kind.")}</p>}
      <div className="quick">
        <a href={directions(p)} target="_blank" rel="noopener noreferrer"><Icon name="arrow" size={24} />{t("Directions")}</a>
        {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer"><Icon name="globe" size={24} />{t("Website")}</a>}
      </div>
      {p.about && <><h2>{t("About")}</h2><p className="prose">{p.about}</p></>}
      {p.article && <p className="hint">{t.rich("Text from {0}, {1}.", <a className="link" href={p.article} target="_blank" rel="noopener noreferrer">Wikipedia</a>, <a className="link" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer license">CC BY-SA 4.0</a>)}</p>}
      {p.osm && <p className="hint">{t.rich("This place is on the map thanks to {0}. If something is wrong, anyone can correct it there.", <a className="link" href={p.osm} target="_blank" rel="noopener noreferrer">OpenStreetMap</a>)}</p>}
      {p.credit && <p className="hint">{t("Photo:")} <a className="link" href={p.credit.source} target="_blank" rel="noopener noreferrer">{p.credit.author}</a>, {p.credit.licenseUrl ? <a className="link" href={p.credit.licenseUrl} target="_blank" rel="noopener noreferrer license">{p.credit.license}</a> : p.credit.license}, {t("resized.")}</p>}
      <h2>{t("Coming up")}</h2>
      {events.length ? <GuestEvents events={events} /> : <><p className="hint">{t("Nothing posted here yet")}</p><Link className="btn small sun" href={`/signin?next=${encodeURIComponent(`/post?place=${p.id}`)}`} prefetch={false}>{t("Post event")}</Link></>}
      {city && <Link className="row-card" href={await cityPath(city)} prefetch={false}><span className="row-icon"><Icon name="explore" size={28} /></span><span><b>{t("More in {0}", city.name)}</b><small>{t("Events and places")}</small></span><Icon name="right" /></Link>}
    </article>
  );
}
