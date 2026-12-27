import type { Metadata } from "next";
import { StopWeekly } from "@/components/weekly";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Weekend email"), robots: { index: false }, referrer: "no-referrer" }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams, t = await getT();
  return <><h1>{t("Stop the weekend email?")}</h1><StopWeekly token={typeof token === "string" ? token : ""} /></>;
}
