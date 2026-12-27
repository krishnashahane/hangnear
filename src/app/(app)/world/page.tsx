import type { Metadata } from "next";
import { WorldView } from "@/components/world";
import { eventCounts } from "@/lib/data";
import { needViewer } from "@/lib/guard";
import { allCountries } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("The whole world") }; }
export default async function Page() {
  await needViewer();
  const [countries, counts] = await Promise.all([allCountries(), eventCounts()]);
  const n = new Map(counts.map((c) => [c.cc, c.n]));
  return <WorldView countries={countries.map((c) => ({ cc: c.cc, name: c.name, continent: c.continent, events: n.get(c.cc) ?? 0 }))} />;
}
