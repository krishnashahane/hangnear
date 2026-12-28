import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SplitView } from "@/components/split";
import { needViewer } from "@/lib/guard";
import { findSplit } from "@/lib/splits";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Split the bill"), robots: { index: false } }; }
/** Only for whoever paid and the friends who share it. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer(), split = await findSplit((await params).id, me.id);
  if (!split) notFound();
  return <SplitView split={split} />;
}
