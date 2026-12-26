import type { MetadataRoute } from "next";
import { SITE } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/account", "/post", "/reports", "/signin", "/signup"] }, sitemap: `${SITE}/sitemap.xml` };
}
