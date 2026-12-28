import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlaceView } from "@/components/place-view";
import { runBy } from "@/lib/checks";
import { eventsAtPlace } from "@/lib/data";
import { maybeViewer } from "@/lib/guard";
import { findPlace } from "@/lib/outside";
import { blockedEither } from "@/lib/people";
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
  const [events, runs] = await Promise.all([eventsAtPlace(p.id, me?.id ?? null), runBy(p.id)]);
  const host = runs && !(me && await blockedEither(me.id, runs.id)) ? runs : null;
  // Someone without an account learns that it's looked after, not by whom.
  return <PlaceView place={p} events={events} host={host && (me ? host : { id: "", name: "", verified: false })} mine={!!me && host?.id === me.id} />;
}
