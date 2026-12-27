import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProfileView } from "@/components/people";
import { reviewsOf, scoreOf } from "@/lib/after-event";
import { eventsBy } from "@/lib/data";
import { hasMuted } from "@/lib/down";
import { needViewer } from "@/lib/guard";
import { someone, tie } from "@/lib/people";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("Profile"), robots: { index: false } }; }
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await needViewer();
  const person = await someone(me.id, (await params).id);
  if (!person) notFound();
  const [ties, events, score, reviews, muted] = await Promise.all([tie(me.id, person.id), eventsBy(person.id, me.id), scoreOf(person.id), reviewsOf(person.id, me.id), hasMuted(me.id, person.id)]);
  return <ProfileView person={person} tie={ties} events={events} muted={muted} self={person.id === me.id} score={score} reviews={reviews} />;
}
