/** Shrinks a photo in the browser before sending it, so uploads are quick on mobile data. */
async function shrink(file: File) {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("photo"))), "image/jpeg", 0.86));
}

export async function sendPhoto(file: File): Promise<{ ok: true; id: string; url: string } | { ok: false; error: string }> {
  try {
    // The bytes themselves, not a file handle: Safari can send a handle as an empty upload.
    const r = await fetch("/api/photos", { method: "POST", body: await (await shrink(file)).arrayBuffer(), headers: { "Content-Type": "image/jpeg" } });
    const j = await r.json() as { id?: string; url?: string; error?: string };
    return r.ok && j.id && j.url ? { ok: true, id: j.id, url: j.url } : { ok: false, error: j.error ?? "That photo didn't upload. Please try again." };
  } catch { return { ok: false, error: "That photo couldn't be read. Try a JPG, PNG or WebP." }; }
}
