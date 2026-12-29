"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MotionConfig } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useVisits } from "./hero";
import { Icon, type IconName, Mark } from "./icons";
import { JoinDialog, PRIVATE } from "./join";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { WhereTo } from "./where";
import { useT } from "@/i18n/client";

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
  const t = useT();
  const nonce = useNonce(given);
  const path = usePathname();
  useVisits(path);
  const wide = useWide();
  const { me, need } = useStore();
  // A guest who taps something that needs an account is asked first, instead of being sent away.
  const ask = (e: React.MouseEvent) => {
    if (me || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.("a[href]"), to = a?.getAttribute("href") ?? "";
    if (!PRIVATE.test(to)) return;
    e.preventDefault(); e.stopPropagation();
    need({ do: "open", path: to });
  };
  const detail = /^\/(e|p)\/[^/]+$/.test(path);
  const split = detail || path === "/tonight" || /^\/u\/[^/]+$/.test(path) || TABS.some((x) => x.href === path);
  const onMap = path === "/map";
  return (
    <MotionConfig reducedMotion="user" nonce={nonce}>
      <div className="app" data-view={onMap ? "map" : split ? "split" : "plain"} data-detail={detail || undefined} onClickCapture={ask}>
        <nav className="tabs" aria-label={t("Main")}>
          <Link href="/" className="brand" aria-label={t("hangnear home")}><Mark size={34} /></Link>
          {TABS.map((x) => (
            <Link key={x.href} href={x.href} aria-current={path === x.href ? "page" : undefined}><Icon name={x.icon} size={26} /><span>{t(x.name)}</span></Link>
          ))}
          <span className="rail-end">
            <Link href="/post" aria-current={path === "/post" ? "page" : undefined}><Icon name="plus" size={26} /><span>{t("Post")}</span></Link>
            <Link href={me ? "/account" : `/signin?next=${encodeURIComponent(path)}`} aria-current={path === "/account" ? "page" : undefined}><Icon name="user" size={26} /><span>{me ? t("You") : t("Sign in")}</span></Link>
          </span>
        </nav>
        <main id="main" tabIndex={-1} className="pane">{children}</main>
        <JoinDialog />
        {split && (wide || onMap) && <aside className="map-side" aria-label={t("Map")}><MapView /></aside>}
      </div>
    </MotionConfig>
  );
}

/** Asked once a visit, not on every page. */
let asked = false;

export function TopBar({ children }: { children?: React.ReactNode }) {
  const t = useT();
  const { area, me, here } = useStore(), path = usePathname();
  const [open, setOpen] = useState(!!area.unsure && !asked);
  useEffect(() => { if (area.unsure) asked = true; }, [area.unsure]);
  return (
    <header className="top">
      <button type="button" className="city" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="city-pin"><Icon name="pin" size={22} /></span>
        <span><b><span className="city-name">{area.name}</span><Icon name="down" size={16} /></b><small>{here ? t("Distances from you") : area.country === area.name ? t("Go anywhere") : area.country}</small></span>
      </button>
      <span className="top-end">
        {children}
        <Link href="/notices" className="round" aria-label={me?.unread ? t("Notifications, {0} new", me.unread) : t("Notifications")}><Icon name="bell" />{!!me?.unread && <span className="badge" aria-hidden="true">{Math.min(me.unread, 99)}</span>}</Link>
        <Link href="/post" className="round only-small" aria-label={t("Post an event")}><Icon name="plus" /></Link>
        <Link href={me ? "/account" : `/signin?next=${encodeURIComponent(path)}`} className="round only-small" aria-label={me ? t("Your account") : t("Sign in")}>
          {me ? <span className="initial">{[...me.name][0]?.toUpperCase()}</span> : <Icon name="user" />}
          {!!me && me.waiting + me.asks > 0 && <span className="badge"><span className="sr">{t("Waiting for you:")}</span>{me.waiting + me.asks}</span>}
        </Link>
      </span>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("Where to?")}>
        <WhereTo close={() => setOpen(false)} />
      </Dialog>
    </header>
  );
}
