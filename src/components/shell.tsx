"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig } from "motion/react";
import { useState, useSyncExternalStore } from "react";
import { useVisits } from "./hero";
import { Icon, type IconName, Mark } from "./icons";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { WhereTo } from "./where";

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

/** The key this document was opened with. Later replies from the server carry newer ones, which the browser would refuse. */
const useNonce = (first?: string) => useSyncExternalStore(() => () => {}, () => document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || first, () => first);

export function AppShell({ nonce: given, children }: { nonce?: string; children: React.ReactNode }) {
  const nonce = useNonce(given);
  const path = usePathname();
  useVisits(path);
  const wide = useWide();
  const { me } = useStore();
  const detail = /^\/(e|p)\/[^/]+$/.test(path);
  const split = detail || /^\/u\/[^/]+$/.test(path) || TABS.some((t) => t.href === path);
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
  const { area, me, here } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <header className="top">
      <button type="button" className="city" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="city-pin"><Icon name="pin" size={22} /></span>
        <span><b><span className="city-name">{area.name}</span><Icon name="down" size={16} /></b><small>{here ? "Distances from you" : area.country === area.name ? "Go anywhere" : area.country}</small></span>
      </button>
      <span className="top-end">
        {children}
        <Link href="/notices" className="round" aria-label={me?.unread ? `Notifications, ${me.unread} new` : "Notifications"}><Icon name="bell" />{!!me?.unread && <span className="badge" aria-hidden="true">{Math.min(me.unread, 99)}</span>}</Link>
        <Link href="/post" className="round only-small" aria-label="Post an event"><Icon name="plus" /></Link>
        <Link href={me ? "/account" : "/signin"} className="round only-small" aria-label={me ? "Your account" : "Sign in"}>
          {me ? <span className="initial">{[...me.name][0]?.toUpperCase()}</span> : <Icon name="user" />}
          {!!me && me.waiting + me.asks > 0 && <span className="badge"><span className="sr">Waiting for you: </span>{me.waiting + me.asks}</span>}
        </Link>
      </span>
      <Dialog open={open} onClose={() => setOpen(false)} title="Where to?">
        <WhereTo close={() => setOpen(false)} />
      </Dialog>
    </header>
  );
}
