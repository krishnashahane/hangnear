import { expect, test } from "vitest";
import { type Line, lineHash, problem, type Seal, sealText, START } from "@/lib/audit-chain";
import { newPair, signText } from "@/lib/crypto";
import { type Ability, decide, type Role, type Who } from "@/lib/policy";
import { codeAt, fromBase32, matchStep, newSecret, stepAt } from "@/lib/totp";

test("authenticator codes match RFC 6238, work once, and allow a slightly wrong clock", () => {
  const rfc = Buffer.from("12345678901234567890");
  for (const [t, want] of [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2000000000, "69279037"], [20000000000, "65353130"]] as const) expect(codeAt(rfc, Math.floor(t / 30), 8)).toBe(want);
  expect(fromBase32("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ").equals(rfc)).toBe(true);
  const s = newSecret(), now = 1_800_000_000_000, at = stepAt(now), c = (n: number) => codeAt(fromBase32(s), at + n);
  expect(fromBase32(s)).toHaveLength(20);
  expect(matchStep(s, c(0), 0, now)).toBe(at);
  expect(matchStep(s, c(-1), 0, now)).toBe(at - 1);
  expect(matchStep(s, c(0), at, now)).toBeNull(); // already used
  expect(matchStep(s, c(3), 0, now)).toBeNull();
  for (const bad of ["", "12345", "abcdef", "1234567", " 12345"]) expect(matchStep(s, bad, 0, now)).toBeNull();
});

const pair = newPair("ed25519");
function log(n: number) { const out: Line[] = []; for (let i = 1; i <= n; i++) { const l = { seq: i, at: new Date(i * 1000).toISOString(), action: "x", actor: null, detail: { b: i, a: "é" }, prev: out.at(-1)?.hash ?? START }; out.push({ ...l, hash: lineHash(l) }); } return out; }
const sealed = (l: Line, p = pair): Seal => { const s = { seq: l.seq, hash: l.hash, at: l.at, key: p.public }; return { ...s, signature: signText(p.secret, sealText(s)) }; };
test("any change to the log shows", () => {
  const l = log(6), s = [sealed(l[3]!), sealed(l[5]!)], ok = [pair.public], edit = (i: number, x: Partial<Line>) => l.map((y, j) => (j === i ? { ...y, ...x } : y));
  expect(problem(l, s, ok)).toBeNull();
  expect(problem(l.map((x) => ({ ...x, detail: { a: x.detail.a!, b: x.detail.b! } })), s, ok)).toBeNull(); // the database may reorder keys
  expect(problem(edit(2, { action: "y" }), s, ok)).toMatch(/line 3 was changed/);
  expect(problem(edit(2, { actor: "me" }), s, ok)).toMatch(/line 3/);
  expect(problem(l.filter((_, i) => i !== 2), s, ok)).toMatch(/line 3 is missing/);
  expect(problem(l.slice(0, 5), s, ok)).toMatch(/cut short/);
  // Someone who rewrites everything after line 2 and recomputes every hash is still caught by the seals.
  const fake = log(2); for (let i = 3; i <= 6; i++) { const x = { seq: i, at: l[i - 1]!.at, action: "forged", actor: null, detail: {}, prev: fake.at(-1)!.hash }; fake.push({ ...x, hash: lineHash(x) }); }
  expect(problem(fake, [], ok)).toBeNull();
  expect(problem(fake, s, ok)).toMatch(/line 4 doesn't match/);
  expect(problem(fake, [sealed(fake[5]!, newPair("ed25519"))], ok)).toMatch(/isn't genuine/);
});

test("permissions: refused unless listed, and never on a password alone", () => {
  const at = 1e12, who = (role: Role, x: Partial<Who> = {}): Who => ({ id: "u", role, confirmed: true, mfa: true, since: at - 60_000, ...x });
  const all: Ability[] = ["reports.read", "reports.decide", "content.remove", "host.verify", "role.change", "security.read", "security.act"];
  for (const a of all) {
    expect(decide(null, a, { at }).ok).toBe(false);
    expect(decide(who("member"), a, { at }).ok).toBe(false);
    expect(decide(who("owner"), a, { at }).ok).toBe(true);
    expect(decide(who("owner", { mfa: false }), a, { at })).toEqual({ ok: false, why: "mfa" });
    for (const odd of ["__proto__", "constructor", "admin", ""]) expect(decide(who(odd as Role), a, { at }).ok).toBe(false);
  }
  expect(all.filter((a) => decide(who("moderator"), a, { at }).ok)).toEqual(["reports.read", "reports.decide", "content.remove"]);
  expect(decide(who("owner", { since: at - 31 * 60_000 }), "role.change", { at })).toEqual({ ok: false, why: "stale" });
  expect(decide(who("owner", { since: at + 5000 }), "role.change", { at }).ok).toBe(false);
  expect(decide(who("owner", { since: NaN }), "role.change", { at }).ok).toBe(false);
  expect(decide(who("moderator"), "reports.decide", { at, about: { ownerId: "u" } })).toEqual({ ok: false, why: "self" });
  expect(decide(who("moderator"), "reports.read", { at, lockdown: true })).toEqual({ ok: false, why: "lockdown" });
});
