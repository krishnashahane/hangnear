import type { Metadata } from "next";
import { NumbersView } from "@/components/numbers";
import { myEvents } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { returning } from "@/lib/host";
import { numbersFor } from "@/lib/views";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("How your events are doing"), robots: { index: false } }; }
export default async function Page() {
  const me = await needViewer("/your-events");
  const [events, numbers, back] = await Promise.all([myEvents(me.id), numbersFor(me.id), returning(me.id)]);
  return <NumbersView events={events} numbers={numbers} back={back} />;
}
