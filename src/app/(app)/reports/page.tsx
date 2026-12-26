import type { Metadata } from "next";
import { ReportsView } from "@/components/reports";
import { openReports } from "@/lib/data";
import { needAbility } from "@/lib/access";

export const metadata: Metadata = { title: "Reports", robots: { index: false } };
export default async function Page() {
  await needAbility("reports.read");
  return <ReportsView reports={await openReports()} />;
}
