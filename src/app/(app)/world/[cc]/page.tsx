import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AreaView } from "@/components/world";
import { eventsIn } from "@/lib/data";
import { maybeViewer } from "@/lib/guard";
import { countryBy, pageNumber, statesIn, townsIn } from "@/lib/world";
import { getT } from "@/i18n/server";

type Props = { params: Promise<{ cc: string }>; searchParams: Promise<{ page?: string | string[] }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await countryBy((await params).cc))?.name ?? "Country not found" };
}

export default async function Page({ params, searchParams }: Props) {
  const t = await getT();
  const me = await maybeViewer();
  const c = await countryBy((await params).cc);
  if (!c) notFound();
  const page = pageNumber((await searchParams).page), path = `/world/${c.cc.toLowerCase()}`;
  const [states, { towns, more }, events] = await Promise.all([statesIn(c.cc), townsIn(c.cc, null, page), eventsIn(c.cc, null, me?.id ?? null)]);
  return <AreaView title={c.name} up={{ href: "/world", name: t("The whole world") }} states={states.map((s) => ({ href: `${path}/${s.code.slice(3).toLowerCase()}`, name: s.name }))} towns={towns} more={more} events={events} path={path} page={page} />;
}
