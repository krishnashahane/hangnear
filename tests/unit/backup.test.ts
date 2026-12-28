import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
import { newSealKeys } from "@/lib/crypto";
import { backup, read, restore, TABLES } from "../../scripts/backup";

const LEFT_OUT = ["session", "verification", "hits", "countries", "states", "areas", "area_names", "spots", "answers"];
async function fresh() {
  const db = await PGlite.create();
  for (const f of readdirSync("src/db/migrations").filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(`src/db/migrations/${f}`, "utf8"));
  return { db, run: (t: string, v?: unknown[]) => db.query<Record<string, unknown>>(t, v) };
}
test("a backup opens only with the private keys, restores exactly, and never over existing data", async () => {
  const a = await fresh(), b = await fresh(), keys = newSealKeys();
  // A table added later must be either backed up or left out on purpose.
  const all = (await a.run("select table_name t from information_schema.tables where table_schema = 'public'")).rows.map((r) => r.t as string);
  expect(all.sort()).toEqual([...TABLES, ...LEFT_OUT].sort());

  await a.run(`insert into "user"(id, name, email) values ('u1', 'Zoë', 'z@test.invalid'), ('u2', 'Ravi', 'r@test.invalid')`);
  await a.run("insert into mfa(user_id, secret, recovery) values ('u1', 'v1.k.a.b', '[\"x\"]')");
  await a.run("insert into audit_log(seq, at, action, detail, prev, hash) values (1, '2026-12-27T01:02:03.456Z', 'x', '{\"a\":1}', 'p', 'h')");
  await a.run("insert into session(id, token, user_id, expires_at) values ('s', 'secret-token', 'u1', now())");
  // A chat where the first message was changed after hundreds of others, so it sits last on disk but must be restored first.
  const E = "00000000-0000-4000-8000-000000000001", M = "00000000-0000-4000-8000-000000000002";
  await a.run(`insert into photos(id, owner_id, url, thumb_url, color) values ('${E}', 'u1', 'https://x.test/a', 'https://x.test/b', '#ffffff')`);
  await a.run(`insert into events(id, owner_id, photo_id, city, cc, country, tz, currency, category, title, details, venue, address, lat, lng, starts_at, ends_at) values ('${E}', 'u1', '${E}', 'Pune', 'IN', 'India', 'Asia/Kolkata', 'INR', 'food', 'Chai walk', 'A walk with chai for everyone.', 'Gate', 'Road', 18.5, 73.8, now(), now() + interval '1 hour')`);
  await a.run(`insert into messages(id, event_id, user_id, body, created_at) values ('${M}', '${E}', 'u1', 'Meet here', now() - interval '1 day')`);
  await a.run(`insert into messages(event_id, user_id, body, reply_to) select '${E}', 'u2', 'Reply ' || n, '${M}' from generate_series(1, 600) n`);
  await a.run(`update messages set pinned_at = now() where id = '${M}'`);
  await a.run(`insert into reactions values ('${M}', 'u2', '🎉')`); await a.run(`insert into chat_reads(event_id, user_id) values ('${E}', 'u2')`);
  await a.run(`insert into polls(id, owner_id, title) values ('${M}', 'u1', 'Sunday')`); await a.run(`insert into poll_events values ('${M}', '${E}')`); await a.run(`insert into poll_votes(poll_id, event_id, user_id) values ('${M}', '${E}', 'u2')`);
  await a.run("insert into free_tonight values ('u2', now())"); await a.run("insert into digests(user_id, area_id) values ('u2', 'c1')"); await a.run("insert into mutes(user_id, muted_id) values ('u1', 'u2')"); await a.run(`insert into invites(event_id, from_id, to_id) values ('${E}', 'u1', 'u2')`); await a.run("insert into payees(user_id, account_id) values ('u1', 'acc_madeUp12345')"); await a.run(`insert into orders(event_id, user_id, host_id, amount, fee, hold_until, ends_at) values ('${E}', 'u2', 'u1', 20000, 1000, now(), now())`); await a.run(`insert into event_views values ('${E}', '2026-12-27', 3)`);
  // Everything friends do together, in the order the tables point at each other.
  await a.run(`insert into link_asks(id, event_id, from_id, code) values ('${M}', '${E}', 'u1', 'code')`); await a.run(`insert into link_answers(ask_id, guest, name, answer) values ('${M}', 'g', 'Mo', 'yes')`);
  await a.run(`insert into crews(id, owner_id, name) values ('${M}', 'u1', 'Football')`); await a.run(`insert into crew_people(crew_id, user_id) values ('${M}', 'u2')`);
  await a.run(`insert into plans(id, owner_id, crew_id, title, starts_at, tz, chosen_id) values ('${M}', 'u1', '${M}', 'Friday', now(), 'Asia/Kolkata', '${E}')`); await a.run(`insert into plan_options(id, plan_id, event_id, name, n) values ('${E}', '${M}', '${E}', 'Chai', 0)`);
  await a.run(`insert into plan_people(plan_id, user_id) values ('${M}', 'u2')`); await a.run(`insert into plan_votes(plan_id, option_id, user_id) values ('${M}', '${E}', 'u2')`);
  await a.run("insert into home_safe(user_id, friend_id, what, tz, due_at) values ('u1', 'u2', 'Dinner', 'Asia/Kolkata', now())");
  await a.run(`insert into going(event_id, user_id, state, code) values ('${E}', 'u2', 'going', 'pass') on conflict do nothing`); await a.run(`insert into solos(event_id, user_id, n) values ('${E}', 'u2', 1)`);
  await a.run(`insert into splits(id, owner_id, what, total, upi) values ('${M}', 'u1', 'Dinner', 1000, 'z@bank')`); await a.run(`insert into split_people(split_id, user_id, amount) values ('${M}', 'u2', 500)`);
  await a.run("insert into checks(user_id, kind) values ('u1', 'women')"); await a.run("insert into badges(user_id, kind) values ('u1', 'women')");
  const { box, counts } = await backup(a.run, keys.public);
  expect(counts).toMatchObject({ user: 2, mfa: 1, audit_log: 1 });
  expect(box.includes("test.invalid")).toBe(false);
  expect(() => read(box, newSealKeys().secret)).toThrow();
  const bad = Buffer.from(box); bad[bad.length - 5]! ^= 1;
  expect(() => read(bad, keys.secret)).toThrow();

  const got = read(box, keys.secret);
  expect(JSON.stringify(got.tables)).not.toContain("secret-token");
  await restore(b.run, got.tables);
  for (const t of TABLES) expect((await b.run(`select to_jsonb(t) r from "${t}" t order by 1`)).rows, t).toEqual((await a.run(`select to_jsonb(t) r from "${t}" t order by 1`)).rows);
  await expect(restore(b.run, got.tables)).rejects.toThrow("empty database");

  // A backup from before a column was added still goes back in.
  const c = await fresh(), old = structuredClone(got.tables) as Record<string, Record<string, unknown>[]>;
  for (const r of old.events!) delete r.audience;
  await restore(c.run, old as typeof got.tables);
  expect((await c.run("select audience from events")).rows).toEqual([{ audience: "all" }]);


  for (const q of ["update audit_log set action = 'y'", "delete from audit_log", "truncate audit_log"]) await expect(b.run(q), q).rejects.toThrow("only be added to");
}, 60_000);
