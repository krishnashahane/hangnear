import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlaceView } from "@/components/place-view";
import { cityEvents } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { placeById, placePhoto } from "@/lib/places";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = placeById((await params).slug);
  if (!p) return { title: "Place not found" };
  return { title: p.name, description: p.about, openGraph: { title: p.name, description: p.about, images: [placePhoto(p.id)] }, twitter: { card: "summary_large_image" } };
}

export default async function Page({ params }: Props) {
  await needViewer();
  const p = placeById((await params).slug);
  if (!p) notFound();
  return <PlaceView place={p} events={(await cityEvents(p.city)).filter((e) => e.placeId === p.id)} />;
}
