/** Backups locked with public keys only. Whoever makes one, including our own server, can't open it. */
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { openSealed, type SealKeys, sealTo } from "../src/lib/crypto";

type Run = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
/** Parents first, so a restore never points at something missing. Left out on purpose: sessions, reset links, counters, and the world map, which `pnpm admin world` reloads. */
export const TABLES = ["user", "account", "photos", "events", "interests", "reports", "blocks", "friends", "mutes", "invites", "follows", "going", "messages", "reactions", "chat_reads", "notices", "pushes", "memories", "ratings", "polls", "poll_events", "poll_votes", "free_tonight", "digests", "link_asks", "link_answers", "crews", "crew_people", "plans", "plan_options", "plan_people", "plan_votes", "home_safe", "solos", "splits", "split_people", "checks", "badges", "payees", "orders", "event_views", "vault_keys", "mfa", "audit_log", "audit_seals", "devices", "signals", "alerts", "switches"] as const;
type File = { version: 1; at: string; counts: Record<string, number>; digest: string; data: string };

export async function backup(run: Run, to: SealKeys) {
  await run("begin isolation level repeatable read read only"); // one moment in time across every table
  const tables: Record<string, unknown[]> = {};
  try { for (const t of TABLES) tables[t] = (await run(`select to_jsonb(t) as r from "${t}" t`)).rows.map((x) => x.r); } finally { await run("commit"); }
  const data = JSON.stringify(tables), counts = Object.fromEntries(TABLES.map((t) => [t, tables[t]!.length]));
  const file: File = { version: 1, at: new Date().toISOString(), counts, digest: createHash("sha256").update(data).digest("hex"), data };
  return { box: sealTo(to, gzipSync(JSON.stringify(file)), "backup"), counts };
}
export function read(box: Uint8Array, secret: SealKeys) {
  const f = JSON.parse(gunzipSync(openSealed(secret, box, "backup"), { maxOutputLength: 1 << 30 }).toString()) as File;
  if (f.version !== 1 || createHash("sha256").update(f.data).digest("hex") !== f.digest) throw new Error("This backup is damaged");
  const tables = JSON.parse(f.data) as Record<string, unknown[]>;
  for (const t of TABLES) if (tables[t]?.length !== f.counts[t]) throw new Error(`This backup is missing rows of ${t}`);
  return { at: f.at, counts: f.counts, tables };
}
/** Only into an empty database, so it can never overwrite anyone. All of it or none of it. */
export async function restore(run: Run, tables: Record<string, unknown[]>) {
  for (const t of TABLES) if ((await run(`select 1 from "${t}" limit 1`)).rows.length) throw new Error(`Restore needs an empty database, and ${t} has rows`);
  await run("begin");
  try {
    for (const t of TABLES) {
      const rows = tables[t] ?? []; // a backup from before a table existed has none
      if (t === "messages") (rows as { created_at: string }[]).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)); // what a reply answers goes first
      // Only the columns the backup has, so one from before a column was added fills it with its usual value.
      const names = Object.keys(rows[0] ?? {}).map((c) => `"${c.replaceAll('"', '""')}"`).join(", ");
      for (let i = 0; i < rows.length; i += 500) await run(`insert into "${t}"(${names}) select ${names} from jsonb_populate_recordset(null::"${t}", $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 500))]);
    }
    await run("commit");
  } catch (e) { await run("rollback"); throw e; }
}
