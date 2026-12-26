import sharp from "sharp";
import { expect, test } from "vitest";
import { clean } from "@/lib/photos";

const picture = (w = 800, h = 600) => sharp({ create: { width: w, height: h, channels: 3, background: "#e8d020" } });

test("location and other hidden data are removed", async () => {
  const input = await picture().withExif({ IFD0: { Copyright: "secret" }, IFD3: { GPSLatitude: "18/1 31/1 0/1" } }).jpeg().toBuffer();
  expect((await sharp(input).metadata()).exif).toBeDefined();
  const { large, thumb, color } = await clean(input);
  for (const b of [large, thumb]) { const m = await sharp(b).metadata(); expect(m.format).toBe("webp"); expect(m.exif ?? m.xmp ?? m.iptc).toBeUndefined(); }
  expect(color).toMatch(/^#[0-9a-f]{6}$/);
});
test.each([
  ["SVG", async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><script>alert(1)</script></svg>')],
  ["HTML", async () => Buffer.from("<html><script>alert(1)</script></html>")], ["GIF", () => picture().gif().toBuffer()], ["TIFF", () => picture().tiff().toBuffer()],
  ["tiny picture", () => picture(100, 100).png().toBuffer()], ["huge pixel count", () => picture(9000, 9000).png().toBuffer()], ["cut-off file", async () => (await picture().jpeg().toBuffer()).subarray(0, 400)],
])("refuses %s", async (_, make) => { await expect(clean(await make())).rejects.toThrow(); });
