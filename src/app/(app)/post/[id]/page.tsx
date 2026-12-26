import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostForm } from "@/components/post-form";
import { findEvent } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { toLocal } from "@/lib/time";

export const metadata: Metadata = { title: "Edit event", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await needViewer(`/post/${id}`);
  const found = await findEvent(id, me.id, false);
  if (!found?.mine) notFound();
  const e = found.event;
  return <PostForm id={e.id} start={{
    title: e.title, category: e.category, details: e.details, city: e.city, placeId: e.placeId, venue: e.venue, address: e.address, lat: e.lat, lng: e.lng,
    startsAt: toLocal(e.startsAt), endsAt: toLocal(e.endsAt), price: String(e.price), link: e.link ?? "", photoId: found.photoId!, photo: e.photo,
  }} />;
}
