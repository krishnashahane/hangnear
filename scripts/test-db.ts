/** A throwaway in-memory Postgres for tests and local work. Never touches the real database. */
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { Pool } from "pg";
import { mailbox, outside } from "./test-outside";
import { loadWorld } from "./world";

const port = Number(process.env.TEST_DB_PORT ?? 55432);
const db = await PGlite.create();
for (const f of readdirSync("src/db/migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`src/db/migrations/${f}`, "utf8"));
await new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 20 }).start();
const pool = new Pool({ connectionString: `postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`, max: 1 });
const file = (f: string) => readFileSync(`tests/world/${f}.txt`, "utf8");
await loadWorld(pool, { countries: file("countries"), states: file("states"), cities: file("cities") }); // a pocket-sized world
await pool.end();
outside(port + 1);
mailbox(Number(process.env.MAIL_PORT ?? 55434));
console.log(`test database ready on ${port}`);
