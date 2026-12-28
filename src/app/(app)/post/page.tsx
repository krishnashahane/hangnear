import type { Metadata } from "next";
import { PostForm } from "@/components/post-form";
import { badgesOf } from "@/lib/checks";
import { findEvent } from "@/lib/data";
import { copyOf } from "@/lib/draft";
import { needViewer } from "@/lib/guard";
import { findPlace } from "@/lib/outside";
import { canSell } from "@/lib/tickets";
import { areaAt, areaFrom } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Post an event") }; }
export default async function Page({ searchParams }: { searchParams: Promise<{ at?: string | string[]; place?: string | string[]; copy?: string | string[]; every?: string | string[] }> }) {
  const me = await needViewer();
  const { at, place, copy, every } = await searchParams, [sells, badges] = await Promise.all([canSell(me.id), badgesOf(me.id).then((b) => [...b])]);
  const old = typeof copy === "string" ? await findEvent(copy, me.id, false) : null;
  if (old?.mine) return <PostForm key={copy as string} id={null} sells={sells} badges={badges} place={old.event.placeId ? await findPlace(old.event.placeId) : null} start={copyOf(old.event, old.photoId!)} />;
  const spot = typeof place === "string" ? await findPlace(place) : null;
  const area = spot ? await areaAt(spot.lat, spot.lng) : typeof at === "string" ? await areaFrom(at) : null;
  return <PostForm key={`${area?.id}${spot?.id}`} id={null} sells={sells} badges={badges} every={every === "week" ? "week" : ""} at={area} place={spot} />;
}
