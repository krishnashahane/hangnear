import { ml_kem1024 as lattice } from "@noble/post-quantum/ml-kem.js";
import { constants, createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, type KeyObject, privateDecrypt, publicEncrypt, randomBytes, sign, verify } from "node:crypto";

/*
 * Small, boring wrappers around Node's own OpenSSL. No home-made ciphers, only standard parts put together:
 * AES-256-GCM (SP 800-38D), HKDF-SHA-256 (RFC 5869), X25519 (RFC 7748), Ed25519 (RFC 8032), RSA-OAEP (RFC 8017).
 */
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");
export const un64 = (s: string) => Buffer.from(s, "base64url");

export const hkdf = (key: Uint8Array, info: string, salt: Uint8Array = Buffer.alloc(0), length = 32) => Buffer.from(hkdfSync("sha256", key, salt, info, length));

/** iv (12) + tag (16) + ciphertext. A new random iv every time; `aad` ties the result to where it belongs. */
export function seal(key: Uint8Array, plain: Uint8Array, aad: string) {
  if (key.length !== 32) throw new Error("AES-256 needs a 32-byte key");
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 }).setAAD(Buffer.from(aad));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
/** Throws if a single bit changed, the key is wrong, or it was moved from somewhere else. */
export function open(key: Uint8Array, box: Uint8Array, aad: string) {
  if (key.length !== 32 || box.length < 28) throw new Error("can't open");
  const b = Buffer.from(box), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(aad)).setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

/**
 * Envelope: every value gets its own random key, and only that small key is locked with the current key.
 * Changing the current key means re-locking 32 bytes, never touching the value.
 */
export type Key = { id: string; key: Uint8Array };
export function lockValue(k: Key, plain: string, where: string) {
  const own = randomBytes(32);
  try { return `v1.${k.id}.${b64(seal(k.key, own, `key|${k.id}|${where}`))}.${b64(seal(own, Buffer.from(plain), `value|${where}`))}`; } finally { own.fill(0); }
}
export const keyIdOf = (s: string) => /^v1\.([\w-]{1,40})\.[\w-]+\.[\w-]+$/.exec(s)?.[1] ?? null;
function ownKey(k: Key, s: string, where: string) {
  if (keyIdOf(s) !== k.id) throw new Error("can't open");
  return open(k.key, un64(s.split(".")[2]!), `key|${k.id}|${where}`);
}
export const openValue = (k: Key, s: string, where: string) => { const own = ownKey(k, s, where); try { return open(own, un64(s.split(".")[3]!), `value|${where}`).toString(); } finally { own.fill(0); } };
export const relock = (from: Key, to: Key, s: string, where: string) => { const own = ownKey(from, s, where); try { return `v1.${to.id}.${b64(seal(to.key, own, `key|${to.id}|${where}`))}.${s.split(".")[3]}`; } finally { own.fill(0); } };

/* Raw 32-byte keys, wrapped in the fixed headers OpenSSL expects. */
const HEAD = { x25519: { pub: "302a300506032b656e032100", priv: "302e020100300506032b656e04220420" }, ed25519: { pub: "302a300506032b6570032100", priv: "302e020100300506032b657004220420" } } as const;
type Curve = keyof typeof HEAD;
const raw = (s: string) => { const b = un64(s); if (b.length !== 32) throw new Error("bad key"); return b; };
export const publicKey = (c: Curve, s: string): KeyObject => createPublicKey({ key: Buffer.concat([Buffer.from(HEAD[c].pub, "hex"), raw(s)]), format: "der", type: "spki" });
export const privateKey = (c: Curve, s: string): KeyObject => createPrivateKey({ key: Buffer.concat([Buffer.from(HEAD[c].priv, "hex"), raw(s)]), format: "der", type: "pkcs8" });
const rawPublic = (k: KeyObject) => b64(k.export({ format: "der", type: "spki" }).subarray(-32));
export const publicOf = (c: Curve, secret: string) => rawPublic(createPublicKey(privateKey(c, secret)));
export function newPair(c: Curve) {
  const { privateKey: s, publicKey: p } = c === "x25519" ? generateKeyPairSync("x25519") : generateKeyPairSync("ed25519");
  return { secret: b64(s.export({ format: "der", type: "pkcs8" }).subarray(-32)), public: rawPublic(p) };
}

export const signText = (secret: string, text: string) => b64(sign(null, Buffer.from(text), privateKey("ed25519", secret)));
export function goodSignature(pub: string, text: string, sig: string) { try { return verify(null, Buffer.from(text), publicKey("ed25519", pub), un64(sig)); } catch { return false; } }

/**
 * Locks data so only the holder of ALL THREE private keys can open it: an X25519 exchange with a throwaway key, a random
 * secret under RSA-4096 (OAEP, SHA-256), and the lattice-based ML-KEM-1024 (FIPS 203). HKDF mixes the three, then AES-256-GCM
 * locks the data. A large quantum computer would break the first two but, as far as anyone knows, not the third; the third is
 * newer and its library hasn't had an outside audit, which is why it never stands alone.
 * Whoever locks it, including our own server, can't open it again.
 */
export type SealKeys = { x25519: string; rsa: string; lattice: string };
const RSA_BYTES = 512, LATTICE_BYTES = 1568, HEAD_BYTES = 32 + RSA_BYTES + LATTICE_BYTES;
const oaep = (key: KeyObject, use: string) => ({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256", oaepLabel: Buffer.from(use) });
const rsaKey = (k: KeyObject) => { if (k.asymmetricKeyType !== "rsa" || k.asymmetricKeyDetails?.modulusLength !== RSA_BYTES * 8) throw new Error("RSA-4096 needed"); return k; };
export function newSealKeys(): { secret: SealKeys; public: SealKeys } {
  const x = newPair("x25519"), r = generateKeyPairSync("rsa", { modulusLength: RSA_BYTES * 8, publicExponent: 65537 }), l = lattice.keygen();
  return { secret: { x25519: x.secret, rsa: b64(r.privateKey.export({ format: "der", type: "pkcs8" })), lattice: b64(l.secretKey) }, public: { x25519: x.public, rsa: b64(r.publicKey.export({ format: "der", type: "spki" })), lattice: b64(l.publicKey) } };
}
/** Everything both sides saw goes into the key, so no part can be swapped for another. */
function mix(shared: Buffer, extra: Buffer, third: Uint8Array, seen: Uint8Array[], use: string) {
  if (shared.every((x) => x === 0)) throw new Error("bad key"); // a hostile public key that forces a known secret
  const salt = createHash("sha256"); for (const p of seen) salt.update(p);
  return hkdf(Buffer.concat([shared, extra, third]), `hangnear sealed v1|${use}`, salt.digest());
}
export function sealTo(to: SealKeys, plain: Uint8Array, use: string) {
  const once = newPair("x25519"), shared = diffieHellman({ privateKey: privateKey("x25519", once.secret), publicKey: publicKey("x25519", to.x25519) });
  const extra = randomBytes(32), wrapped = publicEncrypt(oaep(rsaKey(createPublicKey({ key: un64(to.rsa), format: "der", type: "spki" })), use), extra);
  const { cipherText, sharedSecret } = lattice.encapsulate(new Uint8Array(un64(to.lattice)));
  return Buffer.concat([un64(once.public), wrapped, cipherText, seal(mix(shared, extra, sharedSecret, [un64(once.public), wrapped, cipherText, un64(to.x25519), un64(to.rsa), un64(to.lattice)], use), plain, use)]);
}
export function openSealed(secret: SealKeys, box: Uint8Array, use: string) {
  const b = Buffer.from(box), once = b.subarray(0, 32), wrapped = b.subarray(32, 32 + RSA_BYTES), third = b.subarray(32 + RSA_BYTES, HEAD_BYTES), rsa = rsaKey(createPrivateKey({ key: un64(secret.rsa), format: "der", type: "pkcs8" }));
  const shared = diffieHellman({ privateKey: privateKey("x25519", secret.x25519), publicKey: publicKey("x25519", b64(once)) });
  const mine = [un64(publicOf("x25519", secret.x25519)), createPublicKey(rsa).export({ format: "der", type: "spki" }), lattice.getPublicKey(new Uint8Array(un64(secret.lattice)))];
  return open(mix(shared, privateDecrypt(oaep(rsa, use), wrapped), lattice.decapsulate(new Uint8Array(third), new Uint8Array(un64(secret.lattice))), [once, wrapped, third, ...mine], use), b.subarray(HEAD_BYTES), use);
}
