/**
 * Owner tools, run only from a trusted computer with DATABASE_URL set.
 *   pnpm admin migrate
 *   pnpm admin world                      load every country, state, city and town (safe to repeat)
 *   pnpm admin people                     newest accounts and their ids
 *   pnpm admin owner <account id>         make that account the site owner
 *   pnpm admin password <account id>      set a new random password and sign them out everywhere
 */
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { loadWorld } from "./world";

const [command, id] = process.argv.slice(2);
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
  } else { console.log("Commands: migrate, world, people, owner <id>, password <id>"); process.exitCode = 1; }
} finally { await pool.end(); }
