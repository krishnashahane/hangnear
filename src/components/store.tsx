"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { setInterest } from "@/lib/event-actions";
import { km } from "@/lib/geo";
import { dayOf } from "@/lib/time";
import type { Span } from "@/lib/search";
import type { CategoryId, Area, EventItem, Follow, Place, Point } from "@/lib/types";
import { attempt } from "@/lib/online";
import type { Want } from "./join";
import { useT } from "@/i18n/client";

export type Pin = { key: string; title: string; sub: string; href: string; thumb: string; lat: number; lng: number; place?: boolean; /** From the map's own data, with an icon in place of a photo. */ plain?: boolean };
export type Me = { id: string; name: string; owner: boolean; waiting: number; asks: number; unread: number } | null;
type Data = { area: Area; fresh: boolean; events: EventItem[]; places: Place[]; saved: string[]; follows: Follow[]; withFriends: Record<string, string[]>; me: Me; today: string; now: number };

type Store = Omit<Data, "saved"> & {
  isSaved: (id: string) => boolean;
  toggle: (e: { id: string }) => void;
  here: Point | null; locate: () => void; locating: boolean; away: (p: Point) => number | null;
  categories: CategoryId[]; pick: (c: CategoryId) => void; span: Span; setSpan: (s: Span) => void; free: boolean; setFree: (f: boolean) => void; clear: () => void;
  pins: Pin[]; setPins: (p: Pin[]) => void; hot: string | null; setHot: (k: string | null) => void;
  picked: string[] | null; setPicked: (keys: string[] | null) => void;
  say: (message: string) => void;
  /** Asks a guest to sign up first, and what for. */
  wanted: Want | null; need: (w: Want | null) => void;
  /** What someone was about to do before they signed up, for the page that can carry on with it. */
  resume: Want | null; setResume: (w: Want | null) => void;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = use(Ctx);
  if (!s) throw new Error("useStore outside the app");
  return s;
};

export function StoreProvider({ data, children }: { data: Data; children: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [saved, flip] = useOptimistic(data.saved, (now: string[], c: { id: string; on: boolean }) =>
    c.on ? [...now, c.id] : now.filter((x) => x !== c.id));
  const [, start] = useTransition();
  const [here, setHere] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [categories, setCategories] = useState<CategoryId[]>([]);
  const [span, setSpan] = useState<Span>("any");
  const [free, setFree] = useState(false);
  const [pins, setPins] = useState<Pin[]>([]);
  const [hot, setHot] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [wanted, need] = useState<Want | null>(null);
  const [resume, setResume] = useState<Want | null>(null);
  const [note, setNote] = useState<{ text: string; n: number } | null>(null);

  const say = useCallback((text: string) => setNote((p) => ({ text, n: (p?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3200);
    return () => clearTimeout(t);
  }, [note]);

  // Coming back to a tab left open overnight should show the new day.
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible" && dayOf(Date.now(), data.area.tz) !== data.today) router.refresh(); };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [data.today, data.area.tz, router]);

  // The first person to look somewhere waits a moment while its famous places are found; after that they are remembered.
  // They arrive on their own, so nothing the person is doing meanwhile gets interrupted.
  const [found, setFound] = useState<{ id: string; places: Place[] } | null>(null);
  const spot = data.area.id, asked = useRef("");
  useEffect(() => {
    if (data.fresh || asked.current === spot) return;
    asked.current = spot;
    fetch("/api/nearby").then((r) => (r.ok ? r.json() : null))
      .then((j: { id: string; places: Place[] } | null) => setFound({ id: spot, places: j?.id === spot ? j.places : data.places }))
      .catch(() => setFound({ id: spot, places: data.places })); // no places is fine; the rest still works
  }, [data.fresh, data.places, spot]);
  const learned = found?.id === spot && !data.fresh ? found.places : null;

  const store = useMemo<Store>(() => {
    const set = new Set(saved);
    return {
      ...data, ...(learned && { places: learned, fresh: true }),
      isSaved: (id) => set.has(id),
      toggle: ({ id }) => {
        if (!data.me) { need({ do: "save", id }); return; }
        const on = !set.has(id);
        start(async () => {
          flip({ id, on });
          const r = await attempt(setInterest(id, on));
          if (!r.ok) say(t.known(r.error));
        });
      },
      here, locating,
      locate: () => {
        if (!("geolocation" in navigator)) { say(t("This browser can't share your location.")); return; }
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
          (p) => { setHere({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocating(false); },
          () => { setLocating(false); say(t("Location is off. You can turn it on in your browser settings.")); },
          { timeout: 10_000, maximumAge: 300_000 },
        );
      },
      away: (p) => (here ? km(here, p) : null),
      categories, pick: (c) => setCategories((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c])),
      span, setSpan, free, setFree, clear: () => { setCategories([]); setSpan("any"); setFree(false); },
      pins, setPins, hot, setHot, picked, setPicked, say, wanted, need, resume, setResume,
    };
  }, [data, learned, saved, here, locating, categories, span, free, pins, hot, picked, wanted, resume, flip, say, t]);

  return <Ctx value={store}>{children}{note && <div key={note.n} className="toast" role="status">{note.text}</div>}</Ctx>;
}

export const eventPin = (e: EventItem, sub: string): Pin => ({ key: e.id, title: e.title, sub, href: `/e/${e.id}`, thumb: e.thumb, lat: e.lat, lng: e.lng });
export const placePin = (p: Place): Pin => ({ key: p.id, title: p.name, sub: p.kind, href: `/p/${p.id}`, thumb: p.thumb, lat: p.lat, lng: p.lng, place: true, plain: !!p.osm });

/** Puts a page's items on the map beside it. */
export function useMapPins(pins: Pin[]) {
  const { setPins, setHot } = useStore();
  const key = pins.map((p) => p.key + p.sub).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when the items really changed
  useEffect(() => { setPins(pins); setHot(null); }, [key]);
}
