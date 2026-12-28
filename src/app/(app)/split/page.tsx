import type { Metadata } from "next";
import { SplitsView } from "@/components/split";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { circle } from "@/lib/people";
import { findPlan } from "@/lib/plans";
import { mySplits } from "@/lib/splits";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Split the bill"), robots: { index: false } }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ event?: string | string[]; plan?: string | string[] }> }) {
  const me = await needViewer(), { event, plan } = await searchParams;
  const [{ friends }, list, e, p] = await Promise.all([circle(me.id), mySplits(me.id), typeof event === "string" ? findEvent(event, me.id, false) : null, typeof plan === "string" ? findPlan(plan, me.id) : null]);
  return <SplitsView list={list} friends={friends} what={e?.event.title ?? p?.title ?? ""} />;
}
