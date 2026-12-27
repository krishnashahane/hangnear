import "server-only";
import path from "node:path";
import sharp from "sharp";
import { createWorker, OEM, PSM } from "tesseract.js";
import type { PosterLine } from "./poster";

/** A JPEG, PNG or WebP by its first bytes. Anything else, such as an SVG, is never opened at all. */
const isPhoto = (b: Buffer) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP");
let busy = 0;
/** Reads the words in a picture on our own server. The picture is neither kept nor sent to anyone. Null when too many are being read. */
export async function readWords(input: Buffer): Promise<PosterLine[] | null> {
  if (!isPhoto(input)) throw new Error("unsupported");
  if (busy >= 2) return null;
  busy++;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined, timer: NodeJS.Timeout | undefined, over = false;
  try {
    // Redrawn first, so the reader never sees the original file.
    const image = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error", animated: false }).rotate().resize(1600, 1600, { fit: "inside" }).flatten({ background: "#fff" }).grayscale().normalise().toBuffer();
    const { channels: [tone] } = await sharp(image).stats(), page = await (tone!.mean < 110 ? sharp(image).negate() : sharp(image)).png().toBuffer(); // dark words on light are read best
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("too slow")), 25_000); });
    // Starting up counts too: if a file is missing, the reader never answers at all.
    const starting = createWorker("eng", OEM.LSTM_ONLY, { langPath: path.join(process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int"), cacheMethod: "none", gzip: true });
    starting.then((w) => { if (over) void w.terminate(); }, () => {});
    worker = await Promise.race([starting, late]);
    await Promise.race([worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO }), late]); // otherwise lines set far apart are skipped
    const { data } = await Promise.race([worker.recognize(page, {}, { blocks: true, text: false }), late]);
    return (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).filter((l) => l.confidence > 45).slice(0, 80)
      .map((l) => ({ text: l.text.slice(0, 200), height: l.words.length ? Math.max(...l.words.map((w) => w.bbox.y1 - w.bbox.y0)) : l.bbox.y1 - l.bbox.y0 }));
  } finally { over = true; clearTimeout(timer); await worker?.terminate().catch(() => {}); busy--; }
}
