import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestList } from "@/components/going";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { guests } from "@/lib/rsvp";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Guest list"), robots: { index: false } }; }
/** Only for the event's host. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer();
  const found = await findEvent((await params).id, me.id, false);
  if (!found?.mine) notFound();
  return <GuestList event={{ id: found.event.id, title: found.event.title }} guests={await guests(found.event.id)} />;
}
