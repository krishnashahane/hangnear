/** Loads the GeoNames gazetteer (geonames.org, CC BY 4.0) into the database in one transaction, so readers never see half of it. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Pool, PoolClient } from "pg";
import { fold } from "../src/lib/fold";

const FROM = "https://download.geonames.org/export/dump/";
export type World = { countries: string; states: string; cities: string };

async function download(): Promise<World> {
  const get = async (f: string) => { const r = await fetch(FROM + f, { signal: AbortSignal.timeout(180_000) }); if (!r.ok) throw new Error(`${f}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
  const [countries, states, zip] = await Promise.all([get("countryInfo.txt"), get("admin1CodesASCII.txt"), get("cities500.zip")]);
  const dir = mkdtempSync(join(tmpdir(), "world-"));
  try {
    writeFileSync(join(dir, "c.zip"), zip);
    execFileSync("unzip", ["-q", "c.zip", "cities500.txt"], { cwd: dir });
    return { countries: countries.toString(), states: states.toString(), cities: readFileSync(join(dir, "cities500.txt"), "utf8") };
  } finally { rmSync(dir, { recursive: true }); }
}

/** Sends columns as arrays: thousands of rows per round trip, with every value still a parameter. */
async function insert(c: PoolClient, table: string, columns: [string, string][], rows: unknown[][]) {
  for (let i = 0; i < rows.length; i += 10_000) {
    const part = rows.slice(i, i + 10_000);
    await c.query(`insert into ${table} (${columns.map((x) => x[0])}) select * from unnest(${columns.map((x, n) => `$${n + 1}::${x[1]}[]`)})`, columns.map((_, n) => part.map((r) => r[n])));
  }
}

export async function loadWorld(pool: Pool, given?: World) {
  const w = given ?? (await download());
  const lines = (s: string) => s.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.replace(/\r$/, "").split("\t"));
  const gone = new Set(["AN", "CS"]); // countries that no longer exist
  const countries = lines(w.countries).filter((r) => !gone.has(r[0]!)).map((r) => [r[0], r[4], fold(r[4]!), r[8], r[10] || "USD", Number(r[7]) || 0]);
  const states = lines(w.states).map((r) => [r[0], r[0]!.slice(0, 2), r[1], fold(r[1]!)]);
  const known = new Set(states.map((s) => s[0]));
  const areas: unknown[][] = [], names: unknown[][] = [];
  for (const r of lines(w.cities)) {
    if (/^PPL[HQWX]$/.test(r[7]!) && r[7] !== "PPLX") continue; // abandoned or historical
    const id = Number(r[0]), population = Number(r[14]) || 0, state = `${r[8]}.${r[10]}`;
    areas.push([id, r[1], r[8], known.has(state) ? state : null, Number(r[4]), Number(r[5]), population, r[17]]);
    const own = fold(r[1]!), keys = new Set([own, fold(r[2]!)]);
    if (population >= 15_000 || r[7] === "PPLC") for (const a of r[3]!.split(",")) if (a.length > 1 && a.length < 60 && !/^https?:/.test(a) && !/^[A-Z]{3}$/.test(a)) keys.add(fold(a));
    for (const k of keys) if (k) names.push([k, id, k === own ? population : Math.round(population / 10)]);
  }
  if (!given && (areas.length < 200_000 || countries.length < 240 || states.length < 3_000)) throw new Error("The download looks incomplete; nothing was changed");
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("delete from area_names; delete from areas; delete from states; delete from countries");
    await insert(c, "countries", [["cc", "text"], ["name", "text"], ["key", "text"], ["continent", "text"], ["currency", "text"], ["population", "int"]], countries);
    await insert(c, "states", [["code", "text"], ["cc", "text"], ["name", "text"], ["key", "text"]], states);
    await insert(c, "areas", [["id", "int"], ["name", "text"], ["cc", "text"], ["state", "text"], ["lat", "float8"], ["lng", "float8"], ["population", "int"], ["tz", "text"]], areas);
    await insert(c, "area_names", [["key", "text"], ["area_id", "int"], ["weight", "int"]], names);
    await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  await pool.query("analyze areas; analyze area_names");
  console.log(`Loaded ${countries.length} countries, ${states.length} states and regions, ${areas.length} cities and towns, ${names.length} names`);
}
