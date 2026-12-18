// A local stand-in for Supabase, for tests and offline development: real Postgres (PGlite) with the project's
// real SQL files, behind the small part of Supabase's REST API that this site uses. One connection, so it
// can't show locking problems. `npm run dev:fake` runs the whole site on it, with no Supabase account or keys;
// sign-in emails don't exist there, so it prints a cookie to paste in the browser console instead.
import { PGlite } from "@electric-sql/pglite";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const sql = (f) => readFileSync(new URL(`../supabase/${f}`, import.meta.url), "utf8");
const ident = (s) => {
  if (!/^[a-z_]+$/.test(s)) throw new Error(`bad identifier ${s}`);
  return s;
};
const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };

/** A fake access token: the server believes whatever user id is in it. */
export const token = (id) => ["e30", Buffer.from(JSON.stringify({ sub: id })).toString("base64url"), "x"].join(".");

/** @param {{ port?: number, between?: (db: PGlite) => Promise<unknown> }} [options] */
export async function start({ port = 0, between } = {}) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);`);
  await db.exec(sql("schema.sql"));
  await between?.(db); // lets a test add old-style data before the migration
  await db.exec(sql("002_pvp.sql"));

  async function rest(req, url, body) {
    const params = [];
    const bind = (v) => `$${params.push(v)}`;
    const name = url.pathname.slice("/rest/v1/".length);
    const run = (q) => db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      return (await tx.query(q, params)).rows;
    });

    if (name.startsWith("rpc/")) {
      const fn = ident(name.slice(4));
      const args = Object.entries(body).map(([k, v]) => `${ident(k)} => ${bind(v !== null && typeof v === "object" ? JSON.stringify(v) : v)}`);
      return { rows: (await run(`select to_json(${fn}(${args})) as r`))[0].r };
    }

    const table = ident(name);
    const where = [];
    for (const [col, raw] of url.searchParams) {
      if (["select", "order", "limit", "columns", "on_conflict"].includes(col)) continue;
      const [, not, op, v] = raw.match(/^(not\.)?(\w+)\.(.*)$/);
      const c = ident(col);
      const cond =
        op === "is" ? `${c} is ${v === "null" ? "null" : ident(v)}`
        : op === "in" ? `${c}::text in (${v.slice(1, -1).split(",").map((x) => bind(x.replace(/^"|"$/g, "")))})`
        : `${c} ${OPS[op]} ${bind(v)}`;
      where.push(not ? `not (${cond})` : cond);
    }
    const filter = where.length ? `where ${where.join(" and ")}` : "";
    const prefer = req.headers.prefer ?? "";
    const select = url.searchParams.get("select") ?? "*";
    const cols = select === "*" ? "*" : select.split(",").map(ident).join();
    const json = (q) => `with t as (${q}) select coalesce(json_agg(t), '[]') as r from t`;

    if (req.method === "HEAD") return { count: (await run(`select count(*)::int as n from ${table} ${filter}`))[0].n };
    let q;
    if (req.method === "GET") {
      const order = url.searchParams.get("order")?.split(".");
      const limit = url.searchParams.get("limit");
      q = `select ${cols} from ${table} ${filter} ${order ? `order by ${ident(order[0])} ${order[1] === "desc" ? "desc" : "asc"}` : ""} ${limit ? `limit ${+limit}` : ""}`;
    } else if (req.method === "DELETE") {
      q = `delete from ${table} ${filter} returning ${cols}`;
    } else if (req.method === "PATCH") {
      const set = Object.keys(body).map((k) => `${ident(k)} = n.${k}`);
      // qualify filters: the new values share column names with the table
      q = `update ${table} set ${set} from json_populate_record(null::${table}, ${bind(JSON.stringify(body))}) n ${filter.replace(/(where|and) (not \()?(\w+)/g, `$1 $2${table}.$3`)} returning ${cols === "*" ? `${table}.*` : cols.split(",").map((c) => `${table}.${c}`)}`;
    } else {
      const rows = Array.isArray(body) ? body : [body];
      const keys = Object.keys(rows[0]).map(ident);
      const merge = prefer.includes("merge-duplicates") ? `on conflict (player_id) do update set ${keys.map((k) => `${k} = excluded.${k}`)}` : "";
      q = `insert into ${table} (${keys}) select ${keys} from json_populate_recordset(null::${table}, ${bind(JSON.stringify(rows))}) ${merge} returning ${cols}`;
    }
    const rows = (await run(json(q)))[0].r;
    return { rows: req.method === "GET" || prefer.includes("return=representation") ? rows : undefined };
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const send = (status, data, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(data === undefined ? undefined : JSON.stringify(data));
    };
    try {
      let text = "";
      for await (const chunk of req) text += chunk;
      if (url.pathname === "/auth/v1/settings") return send(200, { external: { google: false } });
      if (url.pathname === "/auth/v1/user") {
        const id = JSON.parse(Buffer.from(req.headers.authorization.split(".")[1], "base64url")).sub;
        return send(200, { id, aud: "authenticated", email: "player@example.com" });
      }
      const { rows, count } = await rest(req, url, text ? JSON.parse(text) : null);
      if (count !== undefined) return send(200, undefined, { "content-range": `*/${count}` });
      if (rows === undefined) return send(204);
      if (req.headers.accept?.includes("pgrst.object")) {
        if (rows.length !== 1) return send(406, { code: "PGRST116", message: "not a single row", details: `The result contains ${rows.length} rows` });
        return send(200, rows[0]);
      }
      send(200, rows);
    } catch (e) {
      send(e.code === "23505" ? 409 : 400, { code: e.code, message: e.message });
    }
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  return { db, url: `http://127.0.0.1:${server.address().port}`, stop: () => (server.close(), server.closeAllConnections(), db.close()) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url, db } = await start({ port: 54321 });
  for (const n of [1, 2]) {
    const id = `00000000-0000-0000-0000-00000000000${n}`;
    await db.query("insert into auth.users values ($1)", [id]);
    const session = { access_token: token(id), refresh_token: "x", token_type: "bearer", expires_at: 4102444800, user: { id } };
    console.log(`player ${n}: document.cookie = "sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}; path=/"`);
  }
  spawn("npx next dev", { shell: true, stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake", SUPABASE_SERVICE_ROLE_KEY: "fake" } }).on("exit", () => process.exit());
}
