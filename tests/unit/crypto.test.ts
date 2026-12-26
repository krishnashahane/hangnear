import { createCipheriv, diffieHellman, generateKeyPairSync } from "node:crypto";
import { hashPassword as scrypt } from "better-auth/crypto";
import { expect, test } from "vitest";
import { goodSignature, hkdf, keyIdOf, lockValue, newPair, newSealKeys, open, openSealed, openValue, privateKey, publicKey, publicOf, relock, seal, sealTo, signText, un64 } from "@/lib/crypto";
import { hashPassword, outdated, verifyPassword } from "@/lib/password";

const hex = (s: string) => Buffer.from(s, "hex"), u = (s: string) => hex(s).toString("base64url");
const k = (id: string, n: number) => ({ id, key: Buffer.alloc(32, n) });

test("published answers: HKDF (RFC 5869 A.3), X25519 (RFC 7748 6.1), Ed25519 (RFC 8032 7.1), AES-256-GCM (NIST case 14)", () => {
  expect(hkdf(hex("0b".repeat(22)), "", Buffer.alloc(0), 42).toString("hex")).toBe("8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8"); // A.3
  const alice = u("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a"), bob = u("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f");
  expect(un64(publicOf("x25519", alice)).toString("hex")).toBe("8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a");
  expect(diffieHellman({ privateKey: privateKey("x25519", alice), publicKey: publicKey("x25519", bob) }).toString("hex")).toBe("4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");
  const secret = u("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"), pub = u("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
  expect(publicOf("ed25519", secret)).toBe(pub);
  expect(un64(signText(secret, "")).toString("hex")).toBe("e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
  const c = createCipheriv("aes-256-gcm", Buffer.alloc(32), Buffer.alloc(12));
  expect(c.update(Buffer.alloc(16)).toString("hex") + (c.final(), "")).toBe("cea7403d4d606b6e074ec5d3baf39d18");
  expect(c.getAuthTag().toString("hex")).toBe("d0d1c8a799996bf0265b98b5d48ab919");
});

test("a value opens only with the right key, in the right place, unchanged", () => {
  const s = lockValue(k("k1", 1), "secret ✓", "mfa|user-1");
  expect(openValue(k("k1", 1), s, "mfa|user-1")).toBe("secret ✓");
  expect(lockValue(k("k1", 1), "secret ✓", "mfa|user-1")).not.toBe(s);
  expect(() => openValue(k("k1", 2), s, "mfa|user-1")).toThrow();
  expect(() => openValue(k("k1", 1), s, "mfa|user-2")).toThrow(); // copied to another account
  for (let i = 0; i < s.length; i += 3) { const bad = s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1); expect(() => openValue(k("k1", 1), bad, "mfa|user-1"), `changed at ${i}`).toThrow(); }
  for (const junk of ["", "v1.k1..", "v2.k1.a.b", "v1.k1.AAAA.AAAA"]) expect(() => openValue(k("k1", 1), junk, "x")).toThrow();
});
test("changing the key re-locks only the small key, and the old key stops working", () => {
  const s = lockValue(k("k1", 1), "hello", "a"), t = relock(k("k1", 1), k("k2", 2), s, "a");
  expect(t.split(".")[3]).toBe(s.split(".")[3]);
  expect(keyIdOf(t)).toBe("k2");
  expect(openValue(k("k2", 2), t, "a")).toBe("hello");
  expect(() => openValue(k("k1", 1), t, "a")).toThrow();
});
test("random numbers used once never repeat, and short tags are refused", () => {
  const seen = new Set(Array.from({ length: 5000 }, () => seal(Buffer.alloc(32), Buffer.from("x"), "").subarray(0, 12).toString("hex")));
  expect(seen.size).toBe(5000);
  expect(() => open(Buffer.alloc(32), Buffer.alloc(27), "")).toThrow();
  expect(() => seal(Buffer.alloc(16), Buffer.from("x"), "")).toThrow();
});
test("a sealed backup needs all three private keys, and weak or hostile keys are refused", () => {
  const me = newSealKeys(), other = newSealKeys(), box = sealTo(me.public, Buffer.from("backup"), "backup");
  expect(openSealed(me.secret, box, "backup").toString()).toBe("backup");
  expect(() => openSealed({ ...me.secret, rsa: other.secret.rsa }, box, "backup")).toThrow();
  expect(() => openSealed({ ...me.secret, x25519: other.secret.x25519 }, box, "backup")).toThrow();
  expect(() => openSealed({ ...me.secret, lattice: other.secret.lattice }, box, "backup")).toThrow(); // all but the lattice key
  expect(() => openSealed(me.secret, box, "other use")).toThrow();
  for (const at of [0, 40, 543, 544, 2111, 2112, 2130, box.length - 1]) { const bad = Buffer.from(box); bad[at]! ^= 1; expect(() => openSealed(me.secret, bad, "backup"), `changed at ${at}`).toThrow(); }
  expect(() => sealTo({ ...me.public, x25519: Buffer.alloc(32).toString("base64url") }, Buffer.from("x"), "backup")).toThrow();
  const weak = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "der", type: "spki" }).toString("base64url");
  expect(() => sealTo({ ...me.public, rsa: weak }, Buffer.from("x"), "backup")).toThrow("RSA-4096");
}, 60_000);
test("signatures fail for changed text, another key or junk", () => {
  const a = newPair("ed25519"), b = newPair("ed25519"), s = signText(a.secret, "log 5");
  expect(goodSignature(a.public, "log 5", s)).toBe(true);
  expect(goodSignature(a.public, "log 6", s)).toBe(false);
  expect(goodSignature(b.public, "log 5", s)).toBe(false);
  expect(goodSignature(a.public, "log 5", "")).toBe(false);
});
test("passwords use Argon2id, and older hashes still work until they are replaced", async () => {
  const h = await hashPassword("monsoon-lantern-42");
  expect(h.startsWith("$argon2id$v=19$m=65536,t=3,p=4$")).toBe(true);
  expect(outdated(h)).toBe(false);
  expect(await verifyPassword({ hash: h, password: "monsoon-lantern-42" })).toBe(true);
  expect(await verifyPassword({ hash: h, password: "monsoon-lantern-43" })).toBe(false);
  const old = await scrypt("monsoon-lantern-42");
  expect(outdated(old)).toBe(true);
  expect(await verifyPassword({ hash: old, password: "monsoon-lantern-42" })).toBe(true);
  expect(await verifyPassword({ hash: "junk", password: "x" })).toBe(false);
});
