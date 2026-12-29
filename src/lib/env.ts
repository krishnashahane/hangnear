import "server-only";

const local = process.env.VERCEL !== "1";

/** The one address this deployment answers to. */
export const SITE = process.env.SITE_URL
  ?? (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://hangnear.vercel.app");

/** Outside services, swappable for a self-hosted or paid copy, and for stand-ins in tests. */
export const WIKI = process.env.WIKI_URL ?? "https://en.wikipedia.org/w/api.php";
/** Where the map's own data is listed. Pubs, bars and monuments are read from it. */
export const TILES = (local && process.env.TILES_URL) || "https://tiles.openfreemap.org/planet";
export const GEOCODER = process.env.GEOCODER_URL ?? "https://photon.komoot.io";

/** Where people start when they haven't chosen a place and the connection doesn't say, as "latitude,longitude". Left out, the app asks them. */
export const HOME = (() => { const [lat, lng] = (process.env.HOME_SPOT ?? "").split(",").map((x) => (x.trim() ? Number(x) : NaN)); return { lat: lat ?? NaN, lng: lng ?? NaN }; })();

export function secret() {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET must be at least 32 characters");
  return s;
}

/** Tests and local work store photos on disk; Vercel always uses Blob. */
export const localPhotos = local && process.env.LOCAL_PHOTOS === "1";
