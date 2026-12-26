import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { alerts, devices, notices, signals, switches, user } from "@/db/schema";
import { checkLog, note, sealLog } from "./audit";
import { unusual } from "./unusual";
import { code, rotate } from "./vault";

/** What we count, and how many in an hour are worth a look on a quiet site. */
const FLOOR = { "signin.fail": 40, signup: 25, "limit.hit": 60, denied: 5, "mfa.fail": 15, report: 15 } as const;
export type Signal = keyof typeof FLOOR;
const thisHour = sql`date_trunc('hour', now())`;
export const count = (kind: Signal) => db.insert(signals).values({ kind, hour: thisHour, n: 1 }).onConflictDoUpdate({ target: [signals.kind, signals.hour], set: { n: sql`${signals.n} + 1` } }).then(() => {}, () => {});

/** Tells the site owner, once for each `key`. */
export async function alert(key: string, what: string) {
  const [made] = await db.insert(alerts).values({ key, what }).onConflictDoNothing().returning({ id: alerts.id });
  if (!made) return;
  await note("alert", null, { what: key });
  const owners = await db.select({ id: user.id }).from(user).where(eq(user.role, "owner"));
  if (owners.length) await db.insert(notices).values(owners.map((o) => ({ userId: o.id, key: `alert:${key}`.slice(0, 200), title: "Security alert", body: what, href: "/security" }))).onConflictDoNothing();
}

let seen = { at: 0, on: false };
/** Emergency switch: pauses sign-ups, sign-ins and every change for everyone but the owner. */
export async function lockdown() {
  if (Date.now() - seen.at > 5000) { const [s] = await db.select({ on: switches.on }).from(switches).where(eq(switches.name, "lockdown")); seen = { at: Date.now(), on: !!s?.on }; }
  return seen.on;
}
export async function setLockdown(on: boolean) {
  await db.insert(switches).values({ name: "lockdown", on }).onConflictDoUpdate({ target: switches.name, set: { on, at: new Date() } });
  seen = { at: 0, on };
}

/** Tells people when their account is opened from a browser we haven't seen it in. */
export async function newDevice(userId: string) {
  const jar = await cookies();
  let id = jar.get("device")?.value ?? "";
  if (!/^[\w-]{43}$/.test(id)) id = randomBytes(32).toString("base64url");
  jar.set("device", id, { path: "/", maxAge: 400 * 86_400, httpOnly: true, sameSite: "lax", secure: process.env.VERCEL === "1" });
  const hash = code("device", `${userId}|${id}`);
  const known = await db.select({ hash: devices.hash }).from(devices).where(eq(devices.userId, userId));
  await db.insert(devices).values({ userId, hash }).onConflictDoUpdate({ target: [devices.userId, devices.hash], set: { lastAt: new Date() } });
  if (known.length && !known.some((d) => d.hash === hash)) await db.insert(notices).values({ userId, key: `device:${hash}`, title: "New sign-in to your account", body: "Someone signed in from a new browser or device. If that wasn't you, change your password now.", href: "/account" }).onConflictDoNothing();
}

/** Runs with the reminders. Each part is separate, so one failing doesn't stop the rest. */
export async function patrol() {
  const failed: string[] = [], run = async (name: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { failed.push(name); console.error("patrol", name, e instanceof Error ? e.name : "unknown"); } };
  await run("anomalies", async () => {
    const week = await db.select().from(signals).where(gte(signals.hour, sql`now() - interval '7 days'`)).orderBy(desc(signals.hour));
    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    for (const kind of Object.keys(FLOOR) as Signal[]) for (const at of [hour, hour - 3_600_000]) {
      const mine = week.filter((r) => r.kind === kind), now = mine.find((r) => r.hour.getTime() === at)?.n ?? 0;
      if (unusual(mine.filter((r) => r.hour.getTime() < at).map((r) => r.n), now, FLOOR[kind])) await alert(`${kind}:${new Date(at).toISOString().slice(0, 13)}`, `Unusual activity: ${now} × ${kind} in an hour.`);
    }
  });
  await run("keys", async () => { const r = await rotate(); if (r.made) await note("keys.rotated", null, { moved: r.moved, erased: r.erased }); if (r.stuck) await alert("vault-stuck", "A stored secret couldn't be opened while changing keys."); });
  await run("log", async () => { const { problem } = await checkLog(); if (problem) await alert(`log:${problem}`, `The audit log doesn't add up: ${problem}.`); else await sealLog(); });
  await run("tidy", async () => { await db.delete(signals).where(lt(signals.hour, sql`now() - interval '30 days'`)); await db.delete(devices).where(lt(devices.lastAt, sql`now() - interval '400 days'`)); });
  if (failed.length) await alert(`patrol:${failed.join()}:${new Date().toISOString().slice(0, 10)}`, `A security check couldn't run: ${failed.join(", ")}.`).catch(() => {});
  return { failed };
}
export const openAlerts = () => db.select().from(alerts).where(isNull(alerts.resolvedAt)).orderBy(desc(alerts.createdAt)).limit(50);
export const closeAlert = (id: string) => db.update(alerts).set({ resolvedAt: new Date() }).where(and(eq(alerts.id, id), isNull(alerts.resolvedAt)));
