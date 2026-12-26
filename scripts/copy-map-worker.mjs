// The map draws in a background worker. Serving it ourselves keeps it inside our security policy.
import { copyFile, mkdir } from "node:fs/promises";

const from = new URL("../node_modules/maplibre-gl/dist/", import.meta.url);
const to = new URL("../public/vendor/", import.meta.url);
await mkdir(to, { recursive: true });
await copyFile(new URL("maplibre-gl-worker.mjs", from), new URL("maplibre-gl-worker.mjs", to));
