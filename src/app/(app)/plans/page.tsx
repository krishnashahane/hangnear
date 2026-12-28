import type { Metadata } from "next";
import { PlansView } from "@/components/plans";
import { myCrews } from "@/lib/crews";
import { needViewer } from "@/lib/guard";
import { myPlans } from "@/lib/plans";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Plans"), robots: { index: false } }; }
export default async function Page() {
  const me = await needViewer("/plans"), [plans, crews] = await Promise.all([myPlans(me.id), myCrews(me.id)]);
  return <PlansView plans={plans} crews={crews} />;
}
