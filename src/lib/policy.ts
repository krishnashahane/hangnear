/*
 * One place that decides who may do what. Roles give abilities (RBAC); facts about the
 * person, the thing and the moment can only take them away (ABAC). Anything not listed is refused.
 */
export type Role = "member" | "moderator" | "owner";
export type Who = { id: string; role: Role; confirmed: boolean; mfa: boolean; /** When this sign-in happened. */ since: number };
export type Ability = "reports.read" | "reports.decide" | "content.remove" | "host.verify" | "role.change" | "security.read" | "security.act";

const GIVES: Record<Role, readonly Ability[]> = {
  member: [],
  moderator: ["reports.read", "reports.decide", "content.remove"],
  owner: ["reports.read", "reports.decide", "content.remove", "host.verify", "role.change", "security.read", "security.act"],
};
/** Hard to undo or far-reaching: needs a sign-in from the last half hour, not a month-old one. */
const FRESH: readonly Ability[] = ["role.change", "security.act"];
const HALF_HOUR = 30 * 60_000;

export type Verdict = { ok: true } | { ok: false; why: "role" | "mfa" | "stale" | "self" | "lockdown" };
export function decide(who: Who | null, ability: Ability, now: { at: number; lockdown?: boolean; about?: { ownerId?: string | null; role?: Role } }): Verdict {
  if (!who || !Object.hasOwn(GIVES, who.role) || !GIVES[who.role].includes(ability)) return { ok: false, why: "role" };
  if (!who.mfa) return { ok: false, why: "mfa" }; // staff abilities never rest on a password alone
  if (FRESH.includes(ability) && !(now.at - who.since < HALF_HOUR && now.at >= who.since)) return { ok: false, why: "stale" };
  if (ability === "reports.decide" && who.role !== "owner" && now.about?.ownerId === who.id) return { ok: false, why: "self" }; // nobody judges a report about themselves
  if (ability === "content.remove" && who.role !== "owner" && now.about?.role === "owner") return { ok: false, why: "role" };
  if (now.lockdown && who.role !== "owner") return { ok: false, why: "lockdown" };
  return { ok: true };
}
