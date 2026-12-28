import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlanView } from "@/components/plans";
import { needViewer } from "@/lib/guard";
import { findPlan } from "@/lib/plans";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Plan"), robots: { index: false } }; }
/** Only for the people who were asked. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer(), plan = await findPlan((await params).id, me.id);
  if (!plan) notFound();
  return <PlanView plan={plan} />;
}
