import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PollView } from "@/components/together";
import { needViewer } from "@/lib/guard";
import { findPoll } from "@/lib/together";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Pick something together"), robots: { index: false } }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer(), poll = await findPoll((await params).id, me.id);
  if (!poll) notFound();
  return <PollView poll={poll} />;
}
