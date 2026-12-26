"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig } from "motion/react";
import { useState, useSyncExternalStore, useTransition } from "react";
import { CITIES } from "@/lib/catalog";
import { chooseCity } from "@/lib/event-actions";
import { useVisits } from "./hero";
import { Icon, type IconName, Mark } from "./icons";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { attempt } from "@/lib/online";

const MapView = dynamic(() => import("./map-view"), { ssr: false, loading: () => <div className="map-wait" /> });

const TABS: { href: string; name: string; icon: IconName }[] = [
  { href: "/calendar", name: "Calendar", icon: "calendar" }, { href: "/map", name: "Map", icon: "map" },
  { href: "/explore", name: "Explore", icon: "explore" }, { href: "/search", name: "Search", icon: "search" },
];
const WIDE = "(min-width: 1000px)";
const useWide = () => useSyncExternalStore(
  (f) => { const m = matchMedia(WIDE); m.addEventListener("change", f); return () => m.removeEventListener("change", f); },
  () => matchMedia(WIDE).matches, () => false,
);

export function AppShell({ nonce, children }: { nonce?: string; children: React.ReactNode }) {
  const path = usePathname();
  useVisits(path);
  const wide = useWide();
  const { me } = useStore();
  const detail = /^\/(e|p)\//.test(path);
  const split = detail || TABS.some((t) => t.href === path);
  const onMap = path === "/map";
  return (
    <MotionConfig reducedMotion="user" nonce={nonce}>
      <div className="app" data-view={onMap ? "map" : split ? "split" : "plain"} data-detail={detail || undefined}>
        <nav className="tabs" aria-label="Main">
          <Link href="/" className="brand" aria-label="hangnear home"><Mark size={34} /></Link>
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}><Icon name={t.icon} size={26} /><span>{t.name}</span></Link>
          ))}
          <span className="rail-end">
            <Link href="/post" aria-current={path === "/post" ? "page" : undefined}><Icon name="plus" size={26} /><span>Post</span></Link>
            <Link href={me ? "/account" : "/signin"} aria-current={path === "/account" ? "page" : undefined}><Icon name="user" size={26} /><span>{me ? "You" : "Sign in"}</span></Link>
          </span>
        </nav>
        <main id="main" tabIndex={-1} className="pane">{children}</main>
        {split && (wide || onMap) && <aside className="map-side" aria-label="Map"><MapView /></aside>}
      </div>
    </MotionConfig>
  );
}

export function TopBar({ children }: { children?: React.ReactNode }) {
  const { city, me, here, locate, locating, say } = useStore();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  return (
    <header className="top">
      <button type="button" className="city" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="city-pin"><Icon name="pin" size={22} /></span>
        <span><b>{city.name}<Icon name="down" size={16} /></b><small>{here ? "Distances from you" : "Change city"}</small></span>
      </button>
      <span className="top-end">
        {children}
        <Link href="/post" className="round only-small" aria-label="Post an event"><Icon name="plus" /></Link>
        <Link href={me ? "/account" : "/signin"} className="round only-small" aria-label={me ? "Your account" : "Sign in"}>
          {me ? <span className="initial">{[...me.name][0]?.toUpperCase()}</span> : <Icon name="user" />}
          {!!me?.waiting && <span className="badge"><span className="sr">Waiting for review: </span>{me.waiting}</span>}
        </Link>
      </span>
      <Dialog open={open} onClose={() => setOpen(false)} title="Where to?">
        <div className="city-list">
          {CITIES.map((c) => (
            <button key={c.id} type="button" className="city-row" aria-pressed={c.id === city.id} disabled={busy}
              onClick={() => start(async () => { const r = await attempt(chooseCity(c.id)); setOpen(false); if (!r.ok) say(r.error); })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/places/${{ pune: "shaniwar-wada", mumbai: "gateway-of-india", bengaluru: "bengaluru-palace", delhi: "india-gate" }[c.id]}-s.webp`} alt="" width={320} height={320} />
              <b>{c.name}</b>{c.id === city.id && <Icon name="check" />}
            </button>
          ))}
        </div>
        <button type="button" className="btn light wide" onClick={() => { locate(); setOpen(false); }} disabled={locating}><Icon name="arrow" size={18} />{here ? "Update my location" : "Show distances from me"}</button>
        <p className="hint">Your location stays on this device. We never receive or store it.</p>
      </Dialog>
    </header>
  );
}
