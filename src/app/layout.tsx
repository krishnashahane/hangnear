import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { headers } from "next/headers";
import { EARLY_TAPS } from "@/lib/early-taps";
import { SITE } from "@/lib/env";
import "./base.css";
import "./shell.css";
import "./cards.css";
import "./pages.css";

const body = Figtree({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const head = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-head", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "hangnear: what's on around you", template: "%s · hangnear" },
  description: "Find things to do around you, in any city, town or street in the world, and post your own.",
  applicationName: "hangnear",
  appleWebApp: { capable: true, title: "hangnear", statusBarStyle: "default" },
  openGraph: { siteName: "hangnear", type: "website", locale: "en_IN" },
  formatDetection: { telephone: false, address: false, email: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f5eee7" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Every page is rendered per request, so each gets its own script key.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en-IN" className={`${body.variable} ${head.variable}`}>
      <body><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: EARLY_TAPS }} /><a className="skip" href="#main">Skip to content</a>{children}</body>
    </html>
  );
}
