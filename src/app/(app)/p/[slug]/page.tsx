import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlaceView } from "@/components/place-view";
import { eventsAtPlace } from "@/lib/data";
import { getViewer } from "@/lib/auth";
import { needViewer } from "@/lib/guard";
import { findPlace } from "@/lib/outside";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = (await getViewer()) && (await findPlace((await params).slug));
  if (!p) return { title: "Place not found" };
  return { title: p.name, description: p.about, openGraph: { title: p.name, description: p.about, images: [p.image] }, twitter: { card: "summary_large_image" } };
}

export default async function Page({ params }: Props) {
  const me = await needViewer();
  const p = await findPlace((await params).slug);
  if (!p) notFound();
  return <PlaceView place={p} events={await eventsAtPlace(p.id, me.id)} />;
}
