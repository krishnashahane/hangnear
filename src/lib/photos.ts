import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";
import sharp from "sharp";
import { localPhotos } from "./env";

export const MAX_BYTES = 4 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);

/** Decodes and redraws the picture, so nothing hidden in the original file (location, scripts, extra data) survives. */
export async function clean(input: Buffer) {
  const open = () => sharp(input, { limitInputPixels: 40_000_000, failOn: "error", animated: false });
  const meta = await open().metadata();
  if (!FORMATS.has(meta.format ?? "") || !meta.width || !meta.height || Math.min(meta.width, meta.height) < 300) throw new Error("unsupported");
  const large = await open().rotate().resize(1280, 1280, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).webp({ quality: 80 }).toBuffer();
  const thumb = await sharp(large).resize(320, 320, { fit: "cover" }).webp({ quality: 76 }).toBuffer();
  return { large, thumb, color: await tint(thumb) };
}

/** A deep version of the picture's main colour, always dark enough for white text. */
export async function tint(image: Buffer) {
  const { dominant: d } = await sharp(image).stats();
  const lum = (0.299 * d.r + 0.587 * d.g + 0.114 * d.b) / 255;
  const k = lum > 0.28 ? 0.28 / lum : 1;
  return `#${[d.r, d.g, d.b].map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("")}`;
}

const dir = () => path.join(process.cwd(), ".tmp", "photos");

export async function store(large: Buffer, thumb: Buffer) {
  const name = randomUUID();
  if (localPhotos) {
    await mkdir(dir(), { recursive: true });
    await Promise.all([writeFile(path.join(dir(), `${name}.webp`), large), writeFile(path.join(dir(), `${name}-s.webp`), thumb)]);
    return { url: `/api/photos/${name}.webp`, thumbUrl: `/api/photos/${name}-s.webp` };
  }
  const save = (n: string, b: Buffer) => put(`events/${n}.webp`, b, { access: "public", contentType: "image/webp", addRandomSuffix: false, cacheControlMaxAge: 31_536_000 });
  const [a, b] = await Promise.all([save(name, large), save(`${name}-s`, thumb)]);
  return { url: a.url, thumbUrl: b.url };
}

export async function discard(photos: { url: string; thumbUrl: string }[]) {
  const urls = photos.flatMap((p) => [p.url, p.thumbUrl]);
  if (!urls.length) return;
  try {
    if (localPhotos) await Promise.all(urls.map((u) => rm(path.join(dir(), path.basename(u)), { force: true })));
    else await del(urls);
  } catch (e) { console.error("photo cleanup failed", e instanceof Error ? e.message : e); }
}
