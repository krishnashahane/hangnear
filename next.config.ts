import type { NextConfig } from "next";

const READER = "tesseract.js,tesseract.js-core,bmp-js,is-url,node-fetch,regenerator-runtime,wasm-feature-detect,zlibjs,whatwg-url,tr46,webidl-conversions";
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  output: process.env.STANDALONE === "1" ? "standalone" : undefined, // only for the container image
  serverExternalPackages: ["@node-rs/argon2", "tesseract.js"], // compiled programs, loaded as they are
  // The poster reader opens these files by name while running, so they have to travel with it. Packages find each other
  // through links that aren't packed, so each one is also listed under the packages that use it.
  outputFileTracingIncludes: { "/api/poster": ["./node_modules/@tesseract.js-data/eng/4.0.0_best_int/*", `./node_modules/.pnpm/{${READER}}@*/node_modules/{${READER}}/**/*.{js,cjs,json,wasm}`] },
  productionBrowserSourceMaps: false,
  experimental: { serverActions: { bodySizeLimit: "64kb" } },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=()" },
      ],
    },
    // Files only: the pages under /places must always be fresh.
    { source: "/:folder(places|vendor|world|kinds)/:file([\\w-]+\\.(?:webp|mjs|svg))", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
  ],
};

export default config;
