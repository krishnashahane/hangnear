import type { Metadata } from "next";
import { ReportsView } from "@/components/reports";
import { openReports } from "@/lib/data";
import { needAbility } from "@/lib/access";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Reports"), robots: { index: false } }; }
export default async function Page() {
  await needAbility("reports.read");
  return <ReportsView reports={await openReports()} />;
}
