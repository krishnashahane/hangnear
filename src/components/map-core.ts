import type * as ML from "maplibre-gl";

/** Meant to be public: the provider only accepts it from this site's address. Without it, or if photos stop arriving, the drawn map is used. */
const KEY = process.env.NEXT_PUBLIC_MAP_PHOTO_KEY ?? "";
let photos = !!KEY;

let ready: Promise<{ ml: typeof ML; plain: ML.StyleSpecification; real: ML.StyleSpecification }> | null = null;

/** Loads the map library and hangnear's colours once, only when a map is needed. */
export function loadMap() {
  ready ??= (async () => {
    const [ml, style] = await Promise.all([
      import("maplibre-gl"),
      fetch("https://tiles.openfreemap.org/styles/positron").then((r) => { if (!r.ok) throw new Error("map style"); return r.json() as Promise<ML.StyleSpecification>; }),
    ]);
    ml.setWorkerUrl(new URL("/vendor/maplibre-gl-worker.mjs", location.origin).href);
    return { ml, plain: warm(style), real: photo(style) };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

/** Makes a map that looks after itself: satellite photos when they're available, and a credit that folds away. */
export async function makeMap(options: Omit<ML.MapOptions, "style">) {
  const { ml, plain, real } = await loadMap();
  const m = new ml.Map({ ...options, style: photos ? real : plain, attributionControl: { compact: true }, dragRotate: false });
  const box = m.getContainer(), mark = () => { box.dataset.photo = String(photos); };
  mark();
  let bad = 0, good = false;
  m.on("data", (e) => { if (e.dataType === "source" && e.sourceId === "photo" && e.tile) good = true; });
  // A tile that fails to arrive, or a page closed mid-download, isn't an error worth alarming anyone about.
  m.on("error", (e) => {
    const { sourceId } = e as { sourceId?: string }, status = (e.error as { status?: number } | undefined)?.status;
    console.warn("map:", e.error?.message);
    if (sourceId !== "photo" || status === 404 || !photos && box.dataset.photo === "false") return; // 404: no closer photo of this spot, so the wider one stays
    if (++bad >= 3 && (!good || status === 401 || status === 403 || status === 429 || bad >= 30)) { photos = false; mark(); m.setStyle(plain); }
  });
  // The map's makers must be credited. OpenStreetMap allows folding that into the "i" button after five seconds.
  const fold = setTimeout(() => { const c = box.querySelector(".maplibregl-ctrl-attrib"); c?.classList.remove("maplibregl-compact-show"); c?.removeAttribute("open"); }, 5000);
  m.on("remove", () => clearTimeout(fold));
  return m;
}

/** Real photos from above, with thin roads and the names of places on top. */
function photo(style: ML.StyleSpecification): ML.StyleSpecification {
  const drop = /^(boundary|label_state|highway-shield|road_shield|railway|waterway)|casing|subtle|_area$/;
  return {
    ...style,
    sources: { ...style.sources, photo: { type: "raster", tileSize: 256, maxzoom: 19, tiles: [`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false&token=${encodeURIComponent(KEY)}`], attribution: 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener noreferrer">Esri</a> | Esri, Vantor, Earthstar Geographics, and the GIS User Community' } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": "#27332b" } },
      { id: "photo", type: "raster", source: "photo", paint: { "raster-fade-duration": 200 } },
      ...style.layers.filter((l) => (l.type === "line" || l.type === "symbol") && !drop.test(l.id)).map((l) => (l.type === "line"
        ? { ...l, paint: { ...l.paint, "line-color": "#fff", "line-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.24, 15, 0.18, 17, 0.06] } }
        : { ...l, paint: { ...l.paint, "text-color": "#fff", "text-halo-color": "#10150fcc", "text-halo-width": 1.6, "text-halo-blur": 0.4 } }) as ML.LayerSpecification),
    ],
  };
}

function warm(style: ML.StyleSpecification): ML.StyleSpecification {
  const drop = /^(boundary|label_country|label_state|highway-shield|road_shield|landcover_ice|landcover_glacier)/;
  const paint: Record<string, Record<string, unknown>> = {
    background: { "background-color": "#f7f0e9" }, water: { "fill-color": "#a3d5dd" }, waterway: { "line-color": "#a3d5dd" },
    park: { "fill-color": "#cde6c0", "fill-opacity": 0.9 }, landcover_wood: { "fill-color": "#d5e8c9", "fill-opacity": 0.8 },
    landuse_residential: { "fill-color": "#fbe9da", "fill-opacity": 0.7 }, building: { "fill-color": "#f2e2d3", "fill-outline-color": "#e9d6c4" },
  };
  return {
    ...style,
    layers: style.layers.filter((l) => !drop.test(l.id)).map((l) => {
      if (paint[l.id]) return { ...l, paint: paint[l.id] } as ML.LayerSpecification;
      if (l.type === "line" && /^highway_(minor|major_inner|major_subtle|motorway_inner|motorway_subtle|motorway_bridge_inner)/.test(l.id)) return { ...l, paint: { ...l.paint, "line-color": "#fff" } };
      if (l.type === "line" && /casing/.test(l.id)) return { ...l, paint: { ...l.paint, "line-color": "#ead9c9" } };
      if (l.type === "symbol") return { ...l, paint: { ...l.paint, "text-color": /water/.test(l.id) ? "#2b7480" : "#7a7067", "text-halo-color": "#fffaf5" } };
      return l;
    }),
  };
}
