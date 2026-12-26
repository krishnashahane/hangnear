import type * as ML from "maplibre-gl";

let ready: Promise<{ ml: typeof ML; style: ML.StyleSpecification }> | null = null;

/** Loads the map library and hangnear's colours once, only when a map is needed. */
export function loadMap() {
  ready ??= (async () => {
    const [ml, style] = await Promise.all([
      import("maplibre-gl"),
      fetch("https://tiles.openfreemap.org/styles/positron").then((r) => { if (!r.ok) throw new Error("map style"); return r.json() as Promise<ML.StyleSpecification>; }),
    ]);
    ml.setWorkerUrl(new URL("/vendor/maplibre-gl-worker.mjs", location.origin).href);
    return { ml, style: warm(style) };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

/** A tile that fails to arrive, or a page closed mid-download, isn't an error worth alarming anyone about. */
export const calm = (m: ML.Map) => m.on("error", (e) => console.warn("map:", e.error?.message));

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
