import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CrewView } from "@/components/plans";
import { findCrew } from "@/lib/crews";
import { needViewer } from "@/lib/guard";
import { circle } from "@/lib/people";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Crew"), robots: { index: false } }; }
/** Only for its members, and anyone who was asked to join. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer(), [crew, { friends }] = await Promise.all([findCrew((await params).id, me.id), circle(me.id)]);
  if (!crew) notFound();
  return <CrewView crew={crew} friends={crew.mine ? friends : []} />;
}
