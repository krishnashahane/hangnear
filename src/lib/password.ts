import { hash, verify } from "@node-rs/argon2";
import { verifyPassword as verifyScrypt } from "better-auth/crypto";

/** Argon2id with the settings RFC 9106 recommends for servers: 64 MB of memory, 3 passes, 4 lanes. */
const COST = { algorithm: 2, memoryCost: 65_536, timeCost: 3, parallelism: 4, outputLen: 32 } as const;
const HEAD = "$argon2id$v=19$m=65536,t=3,p=4$";

export const hashPassword = (password: string) => hash(password, COST);
export async function verifyPassword({ hash: saved, password }: { hash: string; password: string }) {
  try { return saved.startsWith("$argon2id$") ? await verify(saved, password) : await verifyScrypt({ hash: saved, password }); } catch { return false; }
}
/** Older hashes are replaced the next time their owner signs in, the only moment we have the password. */
export const outdated = (saved: string) => !saved.startsWith(HEAD);
