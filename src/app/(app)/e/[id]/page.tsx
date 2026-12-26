import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EventView } from "@/components/event-view";
import { getViewer } from "@/lib/auth";
import { cityById } from "@/lib/catalog";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { when, dayOf } from "@/lib/time";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const [{ id }, me] = await Promise.all([params, getViewer()]);
  return findEvent(id, me?.id ?? null, me?.owner ?? false);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await load(props);
  if (!found || !(await getViewer())) return { title: "Event not found" };
  const { event: e } = found;
  if (e.status !== "approved") return { title: e.title, robots: { index: false } };
  const description = `${when(e.startsAt, dayOf(new Date(0)))} at ${e.venue}, ${cityById(e.city)!.name}. ${e.details.slice(0, 120)}`;
  return { title: e.title, description, openGraph: { title: e.title, description, images: [{ url: e.photo }] }, twitter: { card: "summary_large_image" } };
}

export default async function Page(props: Props) {
  await needViewer();
  const found = await load(props);
  if (!found) notFound();
  const { event, mine } = found;
  const { status, note, ...item } = event;
  return <EventView event={item} mine={mine} status={status} note={note} ended={new Date(event.endsAt) < new Date()} />;
}
