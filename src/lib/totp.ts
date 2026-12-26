import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/* Codes from authenticator apps: RFC 6238 with the settings every app supports (SHA-1, 6 digits, 30 seconds). */
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newSecret = () => Array.from(randomBytes(32), (b) => ABC[b & 31]).join(""); // 160 bits
export function fromBase32(s: string) {
  let bits = 0, n = 0; const out: number[] = [];
  for (const c of s) { const v = ABC.indexOf(c); if (v < 0) throw new Error("bad secret"); n = ((n << 5) | v) & 0xfff; bits += 5; if (bits >= 8) { bits -= 8; out.push((n >> bits) & 255); } }
  return Buffer.from(out);
}
export function codeAt(secret: Buffer, step: number, digits = 6) {
  const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(t).digest(), o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}
export const stepAt = (ms: number) => Math.floor(ms / 30_000);
/** The step a code belongs to: now, or 30 seconds either side for a clock that's off. Null if wrong or not newer than `after`. */
export function matchStep(secret: string, given: string, after: number, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(given)) return null;
  const key = fromBase32(secret), at = stepAt(now);
  let hit: number | null = null;
  for (const s of [at - 1, at, at + 1]) if (timingSafeEqual(Buffer.from(codeAt(key, s)), Buffer.from(given)) && s > after) hit = s; // always tries all three
  return hit;
}
export const setupLink = (secret: string, email: string) => `otpauth://totp/${encodeURIComponent(`hangnear:${email}`)}?secret=${secret}&issuer=hangnear&algorithm=SHA1&digits=6&period=30`;
