"use client";

import { useRouter } from "next/navigation";
import { useEffect, ViewTransition } from "react";
import { Icon } from "./icons";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

let inApp = 0;
/** Counts pages shown inside the app, so Back knows whether it has somewhere to go. */
export function useVisits(path: string) { useEffect(() => { inApp++; }, [path]); }

/**
 * The photo grows out of the card that was tapped. On a page's first load there is no card, and animating while the
 * page is still arriving makes Safari ignore every tap, so the server leaves the animation out.
 */
const Morph = ({ name, children }: { name: string; children: React.ReactNode }) => (typeof window === "undefined" ? children : <ViewTransition name={name} share="morph" default="none">{children}</ViewTransition>);

export function Hero({ id, photo, color, alt, menu }: { id: string; photo: string; color: string; alt: string; menu?: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  return (
    <div className="hero" style={{ "--tint": color } as React.CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <span className="hero-blur" aria-hidden="true"><img src={photo} alt="" width={640} height={640} /></span>
      <div className="hero-bar">
        <button type="button" className="round glass" onClick={() => (inApp > 1 ? router.back() : router.push("/explore"))} aria-label={t("Back")}><Icon name="back" /></button>
        {menu}
      </div>
      <Morph name={`photo-${id}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hero-photo" src={photo} alt={alt} width={640} height={640} fetchPriority="high" />
      </Morph>
    </div>
  );
}

export function useShare() {
  const t = useT();
  const { say } = useStore();
  return async (title: string) => {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); say(t("Link copied")); }
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) say(t("Copy the link from the address bar.")); }
  };
}
