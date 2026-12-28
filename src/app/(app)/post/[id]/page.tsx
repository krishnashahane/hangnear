import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostForm } from "@/components/post-form";
import { badgesOf } from "@/lib/checks";
import { findEvent } from "@/lib/data";
import { draftOf } from "@/lib/draft";
import { findPlace } from "@/lib/outside";
import { needViewer } from "@/lib/guard";
import { canSell } from "@/lib/tickets";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Edit event"), robots: { index: false } }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await needViewer(`/post/${id}`);
  const found = await findEvent(id, me.id, false);
  if (!found?.mine) notFound();
  const e = found.event;
  return <PostForm id={e.id} sells={await canSell(me.id)} badges={[...(await badgesOf(me.id))]} place={e.placeId ? await findPlace(e.placeId) : null} start={draftOf(e, found.photoId!)} />;
}
