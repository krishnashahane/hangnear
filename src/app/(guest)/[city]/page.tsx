import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { GuestEvents, GuestPlaces } from "@/components/guest";
import { cityEvents, cityPath, cityPlaces, openCity, unhurried } from "@/lib/open";
import { getT } from "@/i18n/server";

type Props = { params: Promise<{ city: string }> };
const several = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await openCity((await params).city);
  if (!a) return { title: "Page not found", robots: { index: false } };
  const [events, { own }, url] = await Promise.all([cityEvents(a), cityPlaces(a), cityPath(a)]);
  const title = `Things to do in ${a.name}, ${a.country}`;
  const some = [events.length && several(events.length, "upcoming event", "upcoming events"), own.length && `${several(own.length, "place", "places")} to visit, such as ${own.slice(0, 2).map((p) => p.name).join(" and ")}`].filter(Boolean).join(", and ");
  const description = some ? `${a.name}: ${some}. ${events.length ? "With dates, prices and directions." : "With photos and directions."}` : `Nothing is posted in ${a.name} yet.`;
  const image = events[0]?.photo ?? own[0]?.image;
  return { title, description, alternates: { canonical: url }, ...(!some && { robots: { index: false } }), openGraph: { siteName: "hangnear", type: "website", url, title, description, images: [image ?? "/opengraph-image"] }, twitter: { card: "summary_large_image", title, description, images: [image ?? "/opengraph-image"] } };
}

export default async function Page({ params }: Props) {
  await unhurried();
  const t = await getT(), s = (await params).city, a = await openCity(s);
  if (!a) notFound();
  const path = await cityPath(a);
  if (path !== `/${s}`) permanentRedirect(path);
  const [events, { own, more }] = await Promise.all([cityEvents(a), cityPlaces(a)]);
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Things to do in {0}", a.name)}</h1>
      <p className="hint">{a.sub}</p>
      <section className="shelf"><div className="shelf-head"><h2>{t("Coming up")}</h2><Link className="btn small sun" href="/signin?next=/post" prefetch={false}>{t("Post event")}</Link></div>
        {events.length ? <GuestEvents events={events} /> : <p className="hint">{t("Nothing posted here yet")}</p>}</section>
      {own.length + more.length > 0 && <section className="shelf"><div className="shelf-head"><h2>{t("Places in {0}", a.name)}</h2></div><GuestPlaces places={[...own, ...more]} /></section>}
    </div>
  );
}
