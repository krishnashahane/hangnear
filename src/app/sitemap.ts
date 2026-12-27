import type { MetadataRoute } from "next";
import { SITE } from "@/lib/env";
import { listing } from "@/lib/open";
import { eventPath, placePath } from "@/lib/slug";

export const dynamic = "force-dynamic"; // a new event is listed, and a deleted one gone, straight away

/** Every public page worth finding. A page's date is when its events last changed, and is left out when we don't know. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { events, places, cities } = await listing();
  const row = (path: string, changed?: Date) => ({ url: SITE + path, ...(changed && { lastModified: changed }) });
  return [...["", "/privacy", "/terms", "/credits"].map((u) => row(u)), ...cities.map((c) => row(c.path, c.changed)), ...places.map((p) => row(placePath(p), p.changed)), ...events.map((e) => row(eventPath(e), e.updatedAt))];
}
