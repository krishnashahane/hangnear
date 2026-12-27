import type { Metadata } from "next";
import { TripView } from "@/components/trip";
import { eventsBetween } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { placesAround } from "@/lib/outside";
import { addDays, dayOf, daysBetween, fromLocal, isDay } from "@/lib/time";
import { areaFrom, currentArea } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Plan a trip"), robots: { index: false } }; }
type Q = { at?: string | string[]; from?: string | string[]; to?: string | string[] };
/** What's on somewhere between two dates, on that place's own calendar. */
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const me = await needViewer(), q = await searchParams;
  const area = (typeof q.at === "string" && /^c\d{1,9}$/.test(q.at) ? await areaFrom(q.at) : null) ?? await currentArea();
  const today = dayOf(new Date(), area.tz);
  const from = isDay(q.from) && q.from >= today && q.from <= addDays(today, 365) ? q.from : today;
  const to = isDay(q.to) && q.to >= from && daysBetween(from, q.to) <= 30 ? q.to : addDays(from, 2);
  const [events, { places }] = await Promise.all([eventsBetween(area, fromLocal(`${from}T00:00`, area.tz), fromLocal(`${addDays(to, 1)}T00:00`, area.tz), me.id), placesAround(area)]);
  return <TripView key={`${area.id}${from}${to}`} area={area} from={from} to={to} today={today} events={events} places={places.slice(0, 12)} />;
}
