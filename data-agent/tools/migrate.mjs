#!/usr/bin/env node
// Bring the database up to date for the data agents. Safe to run any time; ./agents.sh runs it before starting.
//
//   node tools/migrate.mjs            apply what is missing
//   node tools/migrate.mjs --status   show what is applied and what is pending, change nothing
//
// 1. App tables (public.*): runs the backend's Drizzle migrations (cd ../backend && npm run db:migrate),
//    because the agent uses the app's university list. Needs DATABASE_URL; skipped with --skip-app.
// 2. Agent schema (ingest.*): applies every supabase/NNNN_*.sql not yet recorded in ingest.schema_migrations,
//    in name order, each in one transaction together with its record. A database set up by hand before this
//    tool existed is detected, and the files it already has are recorded without being run again.
// Local mode (no database) needs no migrations.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { env, dbMode, db, q, closeDb, out, die } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SQL_DIR = path.resolve(HERE, "../supabase");
const BACKEND = path.resolve(HERE, "../../backend");
const args = process.argv.slice(2);
const statusOnly = args.includes("--status");

if (!dbMode()) { out({ ok: true, mode: "local", message: "local mode (no DATABASE_URL): nothing to migrate" }); process.exit(0); }

const files = fs.readdirSync(SQL_DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(path.join(SQL_DIR, f))).digest("hex");
const exists = async (sqlText) => Boolean((await q(sqlText))[0]?.ok);

// Signs that a hand-applied file is already in the database (for databases set up before this tool).
const ALREADY_THERE = {
  "0001_ingest.sql": "select to_regclass('ingest.runs') is not null as ok",
  "0002_run_sources.sql": "select to_regclass('ingest.run_sources') is not null as ok",
  "0003_use_app_universities.sql": `select to_regclass('ingest.institution_status') is not null and exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'ingest' and c.relname = 'institutions' and c.relkind = 'v') as ok`,
};

function migrateApp() {
  if (args.includes("--skip-app")) return { skipped: "--skip-app" };
  if (!env.databaseUrl) return { skipped: "no DATABASE_URL (PG* variables only): run the backend migrations yourself" };
  if (!fs.existsSync(path.join(BACKEND, "node_modules"))) die(`backend dependencies missing: cd ${BACKEND} && npm install`, 3);
  const r = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "-s", "db:migrate"], {
    cwd: BACKEND, encoding: "utf8", env: { ...process.env, DATABASE_URL: env.databaseUrl },
  });
  if (r.status !== 0) die(`app migrations failed: ${(r.stderr || r.stdout).trim().split("\n").slice(-5).join(" | ")}`, 3);
  return { ok: true, output: r.stdout.trim().split("\n").pop() };
}

async function main() {
  const report = { ok: true, app: null, applied: [], recorded_existing: [], already: [], pending: [], changed_since_applied: [] };

  if (statusOnly) report.app = { skipped: "--status" };
  else report.app = migrateApp();
  if (!(await exists("select to_regclass('public.universities') is not null as ok")))
    die("public.universities not found: run the app migrations first (cd ../backend && npm run db:migrate)", 3);

  const hasLog = await exists("select to_regclass('ingest.schema_migrations') is not null as ok");
  if (!hasLog && !statusOnly) {
    await q(`create schema if not exists ingest;
             create table ingest.schema_migrations (name text primary key, sha256 text not null, applied_at timestamptz not null default now(), how text not null);
             alter table ingest.schema_migrations enable row level security;`);
  }
  const log = hasLog || !statusOnly ? await q("select name, sha256 from ingest.schema_migrations") : [];
  const done = new Map(log.map((r) => [r.name, r.sha256]));

  for (const f of files) {
    if (done.has(f)) {
      report.already.push(f);
      if (done.get(f) !== sha(f)) report.changed_since_applied.push(f);
      continue;
    }
    // A database set up by hand: record what it already has, without running it again.
    if (!done.size && ALREADY_THERE[f] && (await exists(ALREADY_THERE[f]))) {
      if (!statusOnly) await q("insert into ingest.schema_migrations (name, sha256, how) values ($1,$2,'found_existing')", [f, sha(f)]);
      report.recorded_existing.push(f);
      continue;
    }
    if (statusOnly) { report.pending.push(f); continue; }
    const client = await (await db()).connect();
    try {
      await client.query("begin");
      await client.query(fs.readFileSync(path.join(SQL_DIR, f), "utf8"));
      await client.query("insert into ingest.schema_migrations (name, sha256, how) values ($1,$2,'applied')", [f, sha(f)]);
      await client.query("commit");
      report.applied.push(f);
    } catch (e) {
      await client.query("rollback").catch(() => {});
      client.release();
      die(`${f} failed and was rolled back: ${e.message}`, 3);
    }
    client.release();
  }
  if (report.changed_since_applied.length)
    report.note = "These files changed after they were applied and are NOT re-run. Put schema changes in a new NNNN_*.sql file instead.";
  out(report);
}

try { await main(); } finally { await closeDb(); }
