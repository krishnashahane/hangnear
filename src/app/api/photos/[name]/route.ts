import { readFile } from "node:fs/promises";
import path from "node:path";
import { localPhotos } from "@/lib/env";

/** Serves test photos from disk. On the real site this is always a 404 because photos live in Blob storage. */
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!localPhotos || !/^[0-9a-f-]{36}(-s)?\.webp$/.test(name)) return new Response("Not found", { status: 404 });
  try {
    const file = await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), ".tmp", "photos", name));
    return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch { return new Response("Not found", { status: 404 }); }
}
