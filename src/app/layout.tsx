import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import { headers } from "next/headers";
import { EARLY_TAPS } from "@/lib/early-taps";
import { SITE } from "@/lib/env";
import { Words } from "@/i18n/client";
import { currentBook, currentLang, getT } from "@/i18n/server";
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
  ...(process.env.GOOGLE_SITE_VERIFICATION && { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }),
  formatDetection: { telephone: false, address: false, email: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f5eee7" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Every page is rendered per request, so each gets its own script key.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const [lang, book, t] = await Promise.all([currentLang(), currentBook(), getT()]);
  return (
    <html lang={lang === "en" ? "en-IN" : lang} className={`${body.variable} ${head.variable}`}>
      <body><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: EARLY_TAPS }} /><a className="skip" href="#main">{t("Skip to content")}</a><Words lang={lang} book={book}>{children}</Words></body>
    </html>
  );
}
