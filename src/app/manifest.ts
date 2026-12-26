import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "hangnear", short_name: "hangnear", description: "What's on around you.", start_url: "/calendar", scope: "/", display: "standalone",
    background_color: "#f5eee7", theme_color: "#f5eee7",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
