import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlaceView } from "@/components/place-view";
import { eventsAtPlace } from "@/lib/data";
import { maybeViewer } from "@/lib/guard";
import { findPlace } from "@/lib/outside";
import { placePath } from "@/lib/slug";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await findPlace((await params).slug);
  if (!p) return { title: "Place not found" };
  // What we only know from the map or Wikipedia adds nothing to a search.
  return { title: p.name, description: p.about || `${p.name}: ${p.kind}`, robots: { index: !p.osm && !p.article }, alternates: { canonical: placePath(p) }, openGraph: { title: p.name, description: p.about, images: [p.image] }, twitter: { card: "summary_large_image" } };
}

export default async function Page({ params }: Props) {
  const me = await maybeViewer();
  const p = await findPlace((await params).slug);
  if (!p) notFound();
  return <PlaceView place={p} events={await eventsAtPlace(p.id, me?.id ?? null)} />;
}
