import type { Metadata } from "next";
import { PlanMaker } from "@/components/plans";
import { myCrews } from "@/lib/crews";
import { needViewer } from "@/lib/guard";
import { circle } from "@/lib/people";
import { addDays, dayOf } from "@/lib/time";
import { currentArea } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Plan an evening"), robots: { index: false } }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ crew?: string | string[] }> }) {
  const me = await needViewer(), { crew } = await searchParams, [{ friends }, crews, area] = await Promise.all([circle(me.id), myCrews(me.id), currentArea()]);
  const mine = crews.filter((c) => c.joined);
  return <PlanMaker friends={friends} crews={mine} crew={mine.find((c) => c.id === crew)?.id ?? null} tomorrow={addDays(dayOf(new Date(), area.tz), 1)} />;
}
