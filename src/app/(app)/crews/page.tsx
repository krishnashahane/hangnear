import type { Metadata } from "next";
import { CrewsView } from "@/components/plans";
import { myCrews } from "@/lib/crews";
import { needViewer } from "@/lib/guard";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Your crews"), robots: { index: false } }; }
export default async function Page() {
  const me = await needViewer("/crews");
  return <CrewsView crews={await myCrews(me.id)} />;
}
