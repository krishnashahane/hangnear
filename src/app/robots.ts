import type { MetadataRoute } from "next";
import { SITE } from "@/lib/env";

/** Whole addresses, so "/friends" doesn't also hide a city called Friendswood. */
const PRIVATE = ["account", "calendar", "checks", "confirm", "crews", "down", "explore", "forgot", "friends", "home-safe", "map", "notices", "plans", "post", "reports", "reset", "search", "security", "signin", "signup", "split", "tonight", "trip", "u", "verify", "vote", "weekly", "world", "your-events"].flatMap((p) => [`/${p}$`, `/${p}/`, `/${p}?`]);
/** Asks search engines to skip the app, whose events and places have pages of their own. What keeps private pages private is the sign-in check, not this. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", ...PRIVATE] }, sitemap: `${SITE}/sitemap.xml` };
}
