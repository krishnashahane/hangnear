import type { Metadata } from "next";
import { PostForm } from "@/components/post-form";
import { needViewer } from "@/lib/guard";
import { findPlace } from "@/lib/outside";
import { canSell } from "@/lib/tickets";
import { areaAt, areaFrom } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Post an event") }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ at?: string | string[]; place?: string | string[] }> }) {
  const me = await needViewer();
  const { at, place } = await searchParams;
  const spot = typeof place === "string" ? await findPlace(place) : null;
  const area = spot ? await areaAt(spot.lat, spot.lng) : typeof at === "string" ? await areaFrom(at) : null;
  return <PostForm key={`${area?.id}${spot?.id}`} id={null} sells={await canSell(me.id)} at={area} place={spot} />;
}
