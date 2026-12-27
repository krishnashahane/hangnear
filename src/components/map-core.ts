import type * as ML from "maplibre-gl";

export type View = "map" | "satellite";
type Style = ML.StyleSpecification;

/** Meant to be public: MapTiler only accepts it from this site's address. Without it there is no satellite view. */
const KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? "";
export const hasSatellite = !!KEY;
const CHOICE = "map-view";
let down = false; // satellite failed on this visit, so new maps don't wait for it again

/** What this browser chose last. */
export function chosen(): View {
  if (!KEY || down) return "map";
  try { return localStorage.getItem(CHOICE) === "map" ? "map" : "satellite"; } catch { return "satellite"; }
}
export function choose(view: View) {
  down = false;
  try { localStorage.setItem(CHOICE, view); } catch { /* storage is off, so it lasts until the page closes */ }
}

let ready: Promise<{ ml: typeof ML; plain: Style }> | null = null;

/** Loads the map library and the drawn map once, only when a map is needed. */
export function loadMap() {
  ready ??= (async () => {
    const [ml, style] = await Promise.all([
      import("maplibre-gl"),
      fetch("https://tiles.openfreemap.org/styles/liberty").then((r) => { if (!r.ok) throw new Error("map style"); return r.json() as Promise<Style>; }),
    ]);
    ml.setWorkerUrl(new URL("/vendor/maplibre-gl-worker.mjs", location.origin).href);
    return { ml, plain: colourful(style) };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

let photos: Promise<Style> | null = null;
/** MapTiler Satellite Hybrid, shown exactly as MapTiler makes it. */
function satellite() {
  photos ??= fetch(`https://api.maptiler.com/maps/hybrid-v4/style.json?key=${encodeURIComponent(KEY)}`, { signal: AbortSignal.timeout(8000) })
    .then((r) => { if (!r.ok) throw new Error(`satellite style ${r.status}`); return r.json() as Promise<Style>; });
  photos.catch(() => { photos = null; });
  return photos;
}

/** Makes a map that can switch views, credits whoever made each one, and goes back to the drawn map if satellite photos don't arrive. */
export async function makeMap(options: Omit<ML.MapOptions, "style">, onView?: (view: View, failed: boolean) => void) {
  const { ml, plain } = await loadMap();
  let now: View = chosen(), failed = false, first = plain;
  if (now === "satellite") try { first = await satellite(); } catch { now = "map"; failed = down = true; }
  const m = new ml.Map({ ...options, style: first, attributionControl: { compact: true }, dragRotate: false });
  const box = m.getContainer();
  const logo = document.createElement("a");
  logo.className = "map-logo"; logo.href = "https://www.maptiler.com"; logo.target = "_blank"; logo.rel = "noopener noreferrer";
  let gone = false, turn = 0, bad = 0, good = false, fold: ReturnType<typeof setTimeout>, wait: ReturnType<typeof setTimeout>;

  const settle = () => {
    box.dataset.view = now;
    clearTimeout(fold); clearTimeout(wait);
    bad = 0; good = false;
    const credit = () => box.querySelector(".maplibregl-ctrl-attrib");
    credit()?.classList.add("maplibregl-compact-show"); credit()?.setAttribute("open", "");
    if (now === "satellite") {
      if (!logo.firstChild) { const i = document.createElement("img"); i.src = "https://api.maptiler.com/resources/logo.svg"; i.alt = "MapTiler logo"; i.width = 80; i.height = 24; logo.append(i); }
      box.append(logo);
      const late = () => { if (good) return; if (document.hidden) wait = setTimeout(late, 5000); else giveUp(); };
      wait = setTimeout(late, 15_000);
    } else {
      logo.remove();
      // OpenStreetMap allows folding its credit into the "i" button after five seconds. MapTiler wants its own kept in view, so that one stays.
      fold = setTimeout(() => { credit()?.classList.remove("maplibregl-compact-show"); credit()?.removeAttribute("open"); }, 5000);
    }
  };
  const giveUp = () => {
    if (gone || now !== "satellite") return;
    turn++; down = true; now = "map";
    m.setStyle(plain, { diff: false }); settle(); onView?.("map", true);
  };
  const show = async (view: View) => {
    const mine = ++turn;
    let style = plain;
    if (view === "satellite") try { style = await satellite(); } catch { if (!gone && mine === turn) { down = true; onView?.("map", true); } return; }
    if (gone || mine !== turn || view === now) return;
    now = view;
    m.setStyle(style, { diff: false }); settle(); onView?.(view, false);
  };

  const raster = (id?: string) => !!id && m.getStyle()?.sources[id]?.type === "raster";
  m.on("data", (e) => { if (now === "satellite" && !good && e.dataType === "source" && e.tile && raster(e.sourceId)) good = true; });
  // A tile that fails to arrive, or a page closed mid-download, isn't an error worth alarming anyone about.
  m.on("error", (e) => {
    const { sourceId } = e as { sourceId?: string }, status = (e.error as { status?: number } | undefined)?.status;
    console.warn("map:", e.error?.message?.replaceAll(KEY || "\0", "…"));
    if (now !== "satellite" || status === 404 || !raster(sourceId)) return; // 404: no closer photo of this spot, so the wider one stays
    if (++bad >= 3 && (!good || status === 401 || status === 403 || status === 429 || bad >= 30)) giveUp();
  });
  m.on("remove", () => { gone = true; clearTimeout(fold); clearTimeout(wait); });
  settle();
  onView?.(now, failed);
  return { m, show };
}

/** Soft green parks, blue water, yellow main roads that grow as you come closer, and few, clear names. */
function colourful(style: Style): Style {
  const drop = /^(building-3d|road_one_way|landuse_(pitch|track|cemetery|hospital|school)$|label_state|boundary_3|park_outline|(road|bridge|tunnel)_(transit_rail|major_rail_hatching))/;
  const by = (...stops: (number | string)[]) => ["interpolate", ["linear"], ["zoom"], ...stops];
  const grow = (...stops: number[]) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops];
  const fill: Record<string, Record<string, unknown>> = {
    park: { "fill-color": "#c3e8b2", "fill-outline-color": "#abd997" },
    landcover_wood: { "fill-color": by(8, "#d5ebc9", 13, "#c5e4b5"), "fill-antialias": true },
    landcover_grass: { "fill-color": "#d9f0cc", "fill-antialias": true },
    landcover_sand: { "fill-color": "#f7ebc6" },
    landuse_residential: { "fill-color": "#f2ede5" },
    water: { "fill-color": "#93cff5", "fill-outline-color": "#6fb8e8" },
    building: { "fill-color": "#ebe4da", "fill-outline-color": "#d9cfc1", "fill-opacity": by(13, 0, 14.5, 1) },
  };
  /** Colour, edge and widths of each kind of main road. The edge is always a little wider than the road. */
  const road = (id: string) => /motorway|trunk_primary/.test(id)
    ? { color: /motorway/.test(id) ? "#ffc53d" : "#ffd966", edge: "#e3aa2c", wide: [5, 0.5, 9, 1.3, 12, 3, 15, 8, 20, 26] }
    : { color: "#fff0b8", edge: "#e5cf8c", wide: [8, 0.3, 11, 1, 13, 2.4, 15, 6, 20, 20] };
  // One name per place, in Spanish for people who read the app in Spanish, otherwise in English, otherwise as written there.
  const lang = document.documentElement.lang.slice(0, 2);
  const name = ["coalesce", ...(lang === "es" ? [["get", "name:es"]] : []), ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
  /** Bigger, bolder names for bigger places, so the map reads at a glance. */
  const names: Record<string, Record<string, unknown>> = {
    label_other: { "text-font": ["Noto Sans Regular"], "text-transform": "none", "text-letter-spacing": 0.02, "text-size": by(12, 11, 16, 14) },
    label_village: { "text-size": by(9, 11, 14, 15) },
    label_town: { "text-font": ["Noto Sans Bold"], "text-size": by(6, 11, 12, 15, 15, 18) },
    label_city: { "text-font": ["Noto Sans Bold"], "text-size": by(4, 12, 8, 15, 12, 20) },
    label_city_capital: { "text-font": ["Noto Sans Bold"], "text-size": by(4, 13, 8, 17, 12, 22) },
  };
  return {
    ...style,
    layers: style.layers.filter((l) => !drop.test(l.id)).map((raw) => {
      const own = raw.type === "symbol" && !/shield/.test(raw.id);
      const l = (own ? { ...raw, layout: { ...raw.layout, "text-field": name, ...(/^poi_/.test(raw.id) && { "text-font": ["Noto Sans Regular"] }), ...names[raw.id] } } : raw) as ML.LayerSpecification;
      const paint = (p: Record<string, unknown>, more: object = {}) => ({ ...l, ...more, paint: { ...l.paint, ...p } }) as ML.LayerSpecification;
      if (l.type === "background") return paint({ "background-color": "#f9f6f0" });
      if (l.type === "fill" && fill[l.id]) return paint({ "fill-opacity": 1, ...fill[l.id] }, l.id === "building" ? { maxzoom: 24 } : {});
      if (l.type === "line" && /^waterway/.test(l.id)) return paint({ "line-color": "#93cff5" });
      if (l.type === "line" && /(motorway|trunk_primary|secondary_tertiary)/.test(l.id) && !/_link/.test(l.id)) {
        const { color, edge, wide } = road(l.id);
        return /casing/.test(l.id) ? paint({ "line-color": edge, "line-width": grow(...wide.map((n, i) => (i % 2 ? n + (n < 2 ? 0.7 : 1.6) : n))) }) : paint({ "line-color": color, "line-width": grow(...wide) });
      }
      if (l.type === "line" && /link/.test(l.id)) return paint({ "line-color": /casing/.test(l.id) ? "#e3aa2c" : "#ffd966" });
      if (l.type === "line" && /(minor|street|service_track)_casing/.test(l.id)) return paint({ "line-color": by(13, "#ece6dc", 15, "#ddd5c9") });
      if (l.type === "symbol" && /^label_/.test(l.id)) {
        const small = l.id === "label_other";
        return paint({ "text-color": small ? "#6b635a" : "#23282f", "text-halo-color": "#fffdf9", "text-halo-width": 1.5, "text-halo-blur": 0.4 }, small ? { minzoom: 12 } : {});
      }
      if (l.type === "symbol" && /^(airport|highway-name|poi_)/.test(l.id)) return paint({ "text-color": "#5d5a55", "text-halo-color": "#fffdf9", "text-halo-width": 1.4, "text-halo-blur": 0 });
      if (l.type === "symbol" && /^highway-shield-non-us/.test(l.id)) return paint({ "icon-opacity": 0.85 }, { minzoom: 11 });
      if (l.type === "symbol" && /^water/.test(l.id)) return paint({ "text-color": "#2370a8", "text-halo-color": "#e6f5ff", "text-halo-width": 1.1 });
      return l;
    }),
  };
}
