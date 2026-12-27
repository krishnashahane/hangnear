import type { Metadata } from "next";
import { after } from "next/server";
import { WorldView } from "@/components/world";
import { eventCounts } from "@/lib/data";
import { maybeViewer } from "@/lib/guard";
import { learnWonders, wonders } from "@/lib/outside";
import { allCountries } from "@/lib/world";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t("The whole world") }; }
export default async function Page() {
  await maybeViewer();
  const [countries, counts, famous] = await Promise.all([allCountries(), eventCounts(), wonders()]);
  const n = new Map(counts.map((c) => [c.cc, c.n]));
  if (!famous.length) after(learnWonders);
  return <WorldView famous={famous} countries={countries.map((c) => ({ cc: c.cc, name: c.name, continent: c.continent, events: n.get(c.cc) ?? 0 }))} />;
}
