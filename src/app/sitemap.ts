import type { MetadataRoute } from "next";
import { CITIES } from "@/lib/catalog";
import { cityEvents } from "@/lib/data";
import { SITE } from "@/lib/env";
import { PLACES } from "@/lib/places";

export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const events = (await Promise.all(CITIES.map((c) => cityEvents(c.id)))).flat();
  return ["", "/calendar", "/map", "/explore", "/search", "/credits", "/privacy", "/terms", ...PLACES.map((p) => `/p/${p.id}`), ...events.map((e) => `/e/${e.id}`)].map((u) => ({ url: SITE + u }));
}
