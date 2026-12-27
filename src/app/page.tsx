import Link from "next/link";
import { preload } from "react-dom";
import { Mark } from "@/components/icons";
import { Phones } from "@/components/phones";
import { pubsOnDisplay } from "@/lib/display";
import { placeById, PLACES } from "@/lib/places";
import { dayOf } from "@/lib/time";
import { LANDMARKS } from "@/lib/world-places";
import "./landing.css";
import { LangPicker } from "@/i18n/client";
import { getT } from "@/i18n/server";

export const metadata = { alternates: { canonical: "/" } };

export default async function Home({ searchParams }: { searchParams: Promise<{ bye?: string }> }) {
  const t = await getT();
  const { bye } = await searchParams;
  // The largest picture here. It sits in the stylesheet, so without this the browser finds it late.
  preload("/landing-map.webp", { as: "image", fetchPriority: "high" });
  return (
    <div className="landing">
      <main id="main" tabIndex={-1}>
        <section className="pitch">
          <p className="wordmark"><Mark size={46} />hangnear</p>
          {bye === "1" && <p className="bye" role="status">{t("Your account has been deleted.")}</p>}
          <h1>{t("Find things to do near you")}</h1>
          <p className="lede">{t("Browse free. Sign up to save or post.")}</p>
          <div className="cta"><Link href="/calendar" className="btn sun">{t("Open hangnear")}</Link><Link href="/post" className="btn ghost">{t("Post an event")}</Link></div>
        </section>
        <Phones places={PLACES.filter((p) => p.city === "pune")} star={placeById("gateway-of-india")!} landmarks={LANDMARKS} pubs={await pubsOnDisplay()} today={dayOf(new Date(), "Asia/Kolkata")} />
      </main>
      <footer><Link href="/privacy">{t("Privacy")}</Link><Link href="/terms">{t("Terms")}</Link><Link href="/credits">{t("Photo credits")}</Link><a href="https://github.com/krishnashahane/hangnear" target="_blank" rel="noopener noreferrer">{t("Source code")}</a><LangPicker /></footer>
    </div>
  );
}
