import type { MetadataRoute } from "next";
import { SITE } from "@/lib/env";

/** Only the pages that open without an account. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/privacy", "/terms", "/credits"].map((u) => ({ url: SITE + u }));
}
