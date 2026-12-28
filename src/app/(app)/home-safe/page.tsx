import type { Metadata } from "next";
import { HomeSafeView } from "@/components/safe";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { circle } from "@/lib/people";
import { findPlan } from "@/lib/plans";
import { safeTrips } from "@/lib/safe";
import { toLocal } from "@/lib/time";
import { currentArea } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Home safe"), robots: { index: false } }; }
const HOUR = 3_600_000;
export default async function Page({ searchParams }: { searchParams: Promise<{ event?: string | string[]; plan?: string | string[] }> }) {
  const me = await needViewer(), { event, plan } = await searchParams;
  const [{ friends }, trips, area, e, p] = await Promise.all([circle(me.id), safeTrips(me.id), currentArea(), typeof event === "string" ? findEvent(event, me.id, false) : null, typeof plan === "string" ? findPlan(plan, me.id) : null]);
  // An hour after it ends, or about when an evening would.
  const end = e ? Date.parse(e.event.endsAt) + HOUR : p ? Date.parse(p.startsAt) + 4 * HOUR : 0, now = new Date().getTime();
  const due = end > now && end < now + 47 * HOUR ? end : now + 4 * HOUR;
  return <HomeSafeView {...trips} friends={friends} what={(e?.event.title ?? p?.title ?? "").slice(0, 80)} due={toLocal(new Date(due), area.tz)} />;
}
