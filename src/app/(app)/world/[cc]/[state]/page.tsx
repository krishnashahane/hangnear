import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AreaView } from "@/components/world";
import { eventsIn } from "@/lib/data";
import { maybeViewer } from "@/lib/guard";
import { countryBy, pageNumber, stateBy, townsIn } from "@/lib/world";

type Props = { params: Promise<{ cc: string; state: string }>; searchParams: Promise<{ page?: string | string[] }> };
const load = async ({ params }: Props) => { const { cc, state } = await params; return stateBy(`${cc}.${state}`.toUpperCase().slice(0, 20)); };
export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await load(props))?.name ?? "Region not found" };
}

export default async function Page(props: Props) {
  const me = await maybeViewer();
  const s = await load(props);
  const c = s && (await countryBy(s.cc));
  if (!s || !c) notFound();
  const page = pageNumber((await props.searchParams).page), up = `/world/${c.cc.toLowerCase()}`;
  const [{ towns, more }, events] = await Promise.all([townsIn(s.cc, s.code, page), eventsIn(s.cc, s.code, me?.id ?? null)]);
  return <AreaView title={s.name} up={{ href: up, name: c.name }} towns={towns} more={more} events={events} path={`${up}/${s.code.slice(3).toLowerCase()}`} page={page} />;
}
