import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const g = globalThis as unknown as { pool?: Pool };

function pool() {
  if (!g.pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL ?? 5), idleTimeoutMillis: 10_000 });
    g.pool.on("error", (e) => console.error("database pool", e.message));
  }
  return g.pool;
}

export const db = drizzle({ client: pool(), schema });
