import "server-only";

const local = process.env.VERCEL !== "1";

/** The one address this deployment answers to. */
export const SITE = process.env.SITE_URL
  ?? (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://hangnear.vercel.app");

export function secret() {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET must be at least 32 characters");
  return s;
}

/** Tests and local work store photos on disk; Vercel always uses Blob. */
export const localPhotos = local && process.env.LOCAL_PHOTOS === "1";
