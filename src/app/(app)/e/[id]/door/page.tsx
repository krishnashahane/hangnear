import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DoorView } from "@/components/going";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { byCode } from "@/lib/rsvp";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Check in"), robots: { index: false }, referrer: "no-referrer" }; }
/** Where a scanned ticket opens. Only for the event's host. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string | string[] }> }) {
  const me = await needViewer();
  const found = await findEvent((await params).id, me.id, false);
  if (!found?.mine) notFound();
  const { c } = await searchParams, code = typeof c === "string" ? c.slice(0, 64) : "";
  return <DoorView event={{ id: found.event.id, title: found.event.title }} code={code} guest={await byCode(found.event.id, code)} />;
}
