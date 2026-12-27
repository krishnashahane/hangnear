/**
 * Owner tools, run only from a trusted computer with DATABASE_URL set.
 *   pnpm admin migrate
 *   pnpm admin world                      load every country, state, city and town (safe to repeat)
 *   pnpm admin people                     newest accounts and their ids
 *   pnpm admin owner <account id>         make that account the site owner
 *   pnpm admin password <account id>      set a new random password and sign them out everywhere
 *   pnpm admin payee <account id> <acc_…> let a host sell tickets, paid into that Razorpay account ("off" stops it)
 *   pnpm admin security-keys              print new values for VAULT_ROOT and AUDIT_SIGNING_KEY
 *   pnpm admin backup-keys <folder>       make the keys for backups. Keep backup-secret.json offline, in two places
 *   pnpm admin backup <folder>            save a locked backup, using backup-public.json from that folder
 *   pnpm admin backup-check <file> <secret.json>     prove a backup opens and is complete
 *   pnpm admin backup-restore <file> <secret.json>   put a backup into an EMPTY database
 *   pnpm admin lockdown on|off            pause everything but the owner
 *   pnpm admin sign-out-all               end every session, for example after a break-in
 */
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { newPair, newSealKeys, type SealKeys } from "../src/lib/crypto";
import { hashPassword } from "../src/lib/password";
import { backup, read, restore } from "./backup";
import { loadWorld } from "./world";

const [command, id = "", extra = ""] = process.argv.slice(2);
const keys = (f: string) => JSON.parse(readFileSync(f, "utf8")) as SealKeys;
const save = (f: string, d: string | Uint8Array) => { if (existsSync(f)) throw new Error(`${f} already exists`); writeFileSync(f, d, { mode: 0o600 }); chmodSync(f, 0o600); };
const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL, max: 1 });
const one = async (sql: string, values: unknown[]) => { if ((await pool.query(sql, values)).rowCount !== 1) throw new Error("No account has that id"); };

try {
  if (command === "migrate") { await migrate(drizzle({ client: pool }), { migrationsFolder: "src/db/migrations" }); console.log("Database is up to date"); }
  else if (command === "world") await loadWorld(pool);
  else if (command === "people") console.table((await pool.query('select id, name, email, role, created_at from "user" order by created_at desc limit 20')).rows);
  else if (command === "owner" && id) { await one("update \"user\" set role = 'owner' where id = $1", [id]); console.log("Done. They are now the site owner."); }
  else if (command === "password" && id) {
    const password = randomBytes(12).toString("base64url");
    await one("update account set password = $2, updated_at = now() where user_id = $1 and provider_id = 'credential'", [id, await hashPassword(password)]);
    await pool.query("delete from session where user_id = $1", [id]);
    console.log(`New password: ${password}\nShare it privately and ask them to change it.`);
  } else if (command === "payee" && id && extra) {
    if (extra === "off") await one("delete from payees where user_id = $1", [id]);
    else await one("insert into payees(user_id, account_id) select id, $2 from \"user\" where id = $1 on conflict (user_id) do update set account_id = excluded.account_id", [id, extra]);
    console.log(extra === "off" ? "They can't sell tickets any more. Tickets already sold still count." : "They can sell tickets now.");
  } else if (command === "security-keys") console.log(`VAULT_ROOT=${randomBytes(32).toString("base64url")}\nAUDIT_SIGNING_KEY=${newPair("ed25519").secret}`);
  else if (command === "backup-keys" && id) {
    const k = newSealKeys();
    save(path.join(id, "backup-secret.json"), JSON.stringify(k.secret)); save(path.join(id, "backup-public.json"), JSON.stringify(k.public));
    console.log("Made both. Move backup-secret.json somewhere offline now. Without it no backup can ever be opened.");
  } else if ((command === "backup" && id) || ((command === "backup-restore" || command === "backup-check") && id && extra)) {
    const c = await pool.connect(), run = (text: string, values?: unknown[]) => c.query(text, values);
    try {
      if (command === "backup") {
        const { box, counts } = await backup(run, keys(path.join(id, "backup-public.json"))), f = path.join(id, `hangnear-${new Date().toISOString().replace(/[:.]/g, "-")}.sealed`);
        save(f, box); console.log(f); console.table(counts);
      } else {
        const b = read(readFileSync(id), keys(extra));
        console.log(`Opened and complete. Made ${b.at}`); console.table(b.counts);
        if (command === "backup-restore") { await restore(run, b.tables); console.log("Restored. Now run: pnpm admin world"); }
      }
    } finally { c.release(); }
  } else if (command === "lockdown" && (id === "on" || id === "off")) { await pool.query('insert into switches(name, "on") values (\'lockdown\', $1) on conflict (name) do update set "on" = $1, at = now()', [id === "on"]); console.log(`Lockdown is ${id}`); }
  else if (command === "sign-out-all") console.log(`${(await pool.query("delete from session")).rowCount} sessions ended`);
  else { console.log("Commands are listed at the top of scripts/admin.ts"); process.exitCode = 1; }
} finally { await pool.end(); }
