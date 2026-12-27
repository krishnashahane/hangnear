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

/** Green parks, blue water, yellow main roads and dark, clear names. */
function colourful(style: Style): Style {
  const drop = /^(building-3d|poi_r20|poi_r7|road_one_way|landuse_(pitch|track|cemetery|hospital|school)$|label_state|boundary_3)/;
  const fill: Record<string, string> = { park: "#b4e2a0", landcover_wood: "#a3d68d", landcover_grass: "#c4eab2", landuse_residential: "#f0eae1", water: "#84c8f5", building: "#e4dacd" };
  return {
    ...style,
    layers: style.layers.filter((l) => !drop.test(l.id)).map((l) => {
      const paint = (p: Record<string, unknown>) => ({ ...l, paint: { ...l.paint, ...p } }) as ML.LayerSpecification;
      if (l.type === "background") return paint({ "background-color": "#f8f5ef" });
      if (l.type === "fill" && fill[l.id]) return { ...paint({ "fill-color": fill[l.id], "fill-opacity": 1, ...(l.id === "building" && { "fill-outline-color": "#d2c5b4" }) }), ...(l.id === "building" && { maxzoom: 24 }) } as ML.LayerSpecification;
      if (l.type === "line" && /^waterway/.test(l.id)) return paint({ "line-color": "#84c8f5" });
      if (l.type === "line" && /(motorway|trunk_primary|secondary_tertiary)/.test(l.id)) {
        if (/casing/.test(l.id)) return paint({ "line-color": /secondary/.test(l.id) ? "#e6c65c" : "#dda21c" });
        return paint({ "line-color": /motorway/.test(l.id) ? "#ffc02e" : /trunk/.test(l.id) ? "#ffd452" : "#ffe993" });
      }
      if (l.type === "symbol" && /^(label_|airport|highway-name|poi_)/.test(l.id)) return paint({ "text-color": /^label_/.test(l.id) ? "#1c2733" : "#43505c", "text-halo-color": "#fff", "text-halo-width": 1.6, "text-halo-blur": 0 });
      if (l.type === "symbol" && /^water/.test(l.id)) return paint({ "text-color": "#0f5a91", "text-halo-color": "#e6f5ff", "text-halo-width": 1.2 });
      return l;
    }),
  };
}
