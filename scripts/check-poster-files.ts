/**
 * Runs the poster reader from only the files that are sent to the server, after a build: pnpm check-poster
 * Everything is found on a developer's computer, so a file that was left out would otherwise only be noticed live.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const list = ".next/server/app/api/poster/route.js.nft.json", box = mkdtempSync(path.join(tmpdir(), "poster-"));
try {
  for (const f of (JSON.parse(readFileSync(list, "utf8")) as { files: string[] }).files) {
    const from = path.normalize(path.join(path.dirname(list), f)), to = path.join(box, from), is = lstatSync(from, { throwIfNoEntry: false });
    if (!is || !from.startsWith("node_modules/")) continue;
    mkdirSync(path.dirname(to), { recursive: true });
    if (is.isSymbolicLink()) symlinkSync(readlinkSync(from), to); else if (is.isFile()) copyFileSync(from, to);
  }
  const letters = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="100%" height="100%" fill="#fff"/><text x="450" y="180" font-family="Helvetica, Arial, DejaVu Sans, sans-serif" font-size="110" font-weight="bold" text-anchor="middle">SUNDAY</text></svg>`;
  await sharp(Buffer.from(letters)).png().toFile(path.join(box, "poster.png"));
  writeFileSync(path.join(box, "read.cjs"), `const { createWorker } = require("./node_modules/tesseract.js"), path = require("node:path");
setTimeout(() => { console.error("The reader never answered"); process.exit(1); }, 40000);
(async () => {
  const w = await createWorker("eng", 1, { langPath: path.join(__dirname, "node_modules/@tesseract.js-data/eng/4.0.0_best_int"), cacheMethod: "none", gzip: true });
  process.stdout.write((await w.recognize(path.join(__dirname, "poster.png"))).data.text, () => process.exit(0));
})();`);
  const words = execFileSync(process.execPath, ["read.cjs"], { cwd: box, encoding: "utf8" }).trim();
  if (!/SUNDAY/i.test(words)) throw new Error(`The poster said SUNDAY, but the reader saw "${words}"`);
  console.log("The poster reader works with only the files that are sent");
} finally { rmSync(box, { recursive: true, force: true }); }
