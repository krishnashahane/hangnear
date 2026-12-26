/** A throwaway in-memory Postgres for tests and local work. Never touches the real database. */
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const port = Number(process.env.TEST_DB_PORT ?? 55432);
const db = await PGlite.create();
for (const f of readdirSync("src/db/migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`src/db/migrations/${f}`, "utf8"));
await new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 20 }).start();
console.log(`test database ready on ${port}`);
