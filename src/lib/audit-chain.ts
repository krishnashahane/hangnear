import { createHash } from "node:crypto";
import { goodSignature } from "./crypto";

/* The rules of the log, with no database, so anyone can run the same check on a copy. */
export type Line = { seq: number; at: string; action: string; actor: string | null; detail: Record<string, string | number | boolean>; prev: string; hash: string };
export type Seal = { seq: number; hash: string; at: string; key: string; signature: string };
export const START = "0".repeat(64);
/** Keys in a fixed order: the database doesn't keep the order they were written in. */
const steady = (d: Line["detail"]) => Object.keys(d).sort().map((k) => [k, d[k]]);
export const lineHash = (l: Omit<Line, "hash">) => createHash("sha256").update(JSON.stringify(["hangnear audit v1", l.seq, l.at, l.action, l.actor, steady(l.detail), l.prev])).digest("hex");
export const sealText = (s: Omit<Seal, "signature">) => JSON.stringify(["hangnear seal v1", s.seq, s.hash, s.at, s.key]);

/** Null when everything adds up, otherwise the first thing that doesn't. */
export function problem(lines: Line[], seals: Seal[], trusted: string[], from: { seq: number; hash: string } = { seq: 0, hash: START }): string | null {
  const at = new Map([[from.seq, from.hash]]);
  let { seq, hash } = from;
  for (const l of lines) {
    if (l.seq !== seq + 1) return `line ${seq + 1} is missing`;
    if (l.prev !== hash || l.hash !== lineHash(l)) return `line ${l.seq} was changed`;
    ({ seq, hash } = l); at.set(seq, hash);
  }
  for (const s of seals) {
    if (!trusted.includes(s.key) || !goodSignature(s.key, sealText(s), s.signature)) return `the seal at line ${s.seq} isn't genuine`;
    if (s.seq > seq) return `the log was cut short after line ${seq}`;
    if (s.seq >= from.seq && at.get(s.seq) !== s.hash) return `line ${s.seq} doesn't match its seal`;
  }
  return null;
}
