import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostForm } from "@/components/post-form";
import { findEvent } from "@/lib/data";
import { findPlace } from "@/lib/outside";
import { needViewer } from "@/lib/guard";
import { canSell } from "@/lib/tickets";
import { toLocal } from "@/lib/time";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Edit event"), robots: { index: false } }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await needViewer(`/post/${id}`);
  const found = await findEvent(id, me.id, false);
  if (!found?.mine) notFound();
  const e = found.event;
  return <PostForm id={e.id} sells={await canSell(me.id)} place={e.placeId ? await findPlace(e.placeId) : null} start={{
    title: e.title, category: e.category, details: e.details, town: `${e.city}, ${e.country}`, tz: e.tz, currency: e.currency, placeId: e.placeId, venue: e.venue, address: e.address, lat: e.lat, lng: e.lng,
    startsAt: toLocal(e.startsAt, e.tz), endsAt: toLocal(e.endsAt, e.tz), price: String(e.price), link: e.link ?? "", photoId: found.photoId!, photo: e.photo, spots: e.spots ? String(e.spots) : "", ticketed: e.ticketed, every: "", times: "4",
  }} />;
}
