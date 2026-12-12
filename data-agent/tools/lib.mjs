// Shared helpers for the Kompass data-agent tools.
// Two modes:
//   DB mode    – DATABASE_URL is set: rows go to the `ingest` schema of that Postgres. Source files go to
//                Supabase Storage when SUPABASE_URL is set, otherwise they stay on disk (AGENT_STATE_DIR).
//   Local mode – no DATABASE_URL: rows go to JSON files in LOCAL_DIR (default ./local-ingest).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

// ---------- env ----------
export function loadEnv() {
  const file = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}
loadEnv();

export const env = {
  databaseUrl: process.env.DATABASE_URL || "",
  supabaseUrl: (process.env.SUPABASE_URL || "").replace(/\/$/, ""),
  serviceKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  // Optional contact put in the User-Agent so site owners can reach you: an email or a URL (e.g. your GitHub repo).
  contact: (process.env.KOMPASS_CONTACT || process.env.KOMPASS_OPS_EMAIL || "").trim(),
  localDir: path.resolve(process.env.LOCAL_DIR || "local-ingest"),
  stateDir: path.resolve(process.env.AGENT_STATE_DIR || path.join(os.homedir(), ".kompass-agent")),
  minIntervalMs: Number(process.env.MIN_INTERVAL_MS || 1000),
  agentVersion: process.env.AGENT_VERSION || "kompass-data-agent/1.0",
};
// DB mode: DATABASE_URL, or the standard Postgres variables (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD).
export const dbMode = () => Boolean(env.databaseUrl || process.env.PGHOST || process.env.PGDATABASE);

/** Where the database lives, for choosing TLS: localhost and unix sockets need none by default. */
export function dbHost() {
  if (env.databaseUrl) {
    try { return new URL(env.databaseUrl).hostname || "localhost"; } catch { return ""; }
  }
  return process.env.PGHOST || "localhost";
}
const isLocalHost = (h) => ["localhost", "127.0.0.1", "::1", "[::1]", ""].includes(h) || h.startsWith("/");

export function die(msg, code = 1) {
  process.stderr.write(JSON.stringify({ ok: false, error: msg }) + "\n");
  process.exit(code);
}
export function out(obj) {
  process.stdout.write(JSON.stringify(obj, null, 2) + "\n");
}
export function readJsonArg(p) {
  if (!p) die("missing JSON file argument");
  const raw = p === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(p, "utf8");
  return JSON.parse(raw);
}
export const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
export const uuid = () => crypto.randomUUID();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- text normalisation (used by the quote check) ----------
export function normalizeText(s) {
  return String(s ?? "")
    .normalize("NFKC")
    .replace(/­/g, "") // soft hyphen
    .replace(/\[page \d+\]/gi, " ") // page markers written by fetch-store
    .replace(/([A-Za-zÀ-ÿ])-\s*\n\s*([a-zà-ÿ])/g, "$1$2") // hyphenated line breaks
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// ---------- canonical JSON (used by the pass-agreement check) ----------
export function canonical(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(canonical).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  if (typeof v === "object") {
    const o = {};
    for (const k of Object.keys(v).sort()) {
      const c = canonical(v[k]);
      if (c !== null && !(Array.isArray(c) && c.length === 0)) o[k] = c;
    }
    return o;
  }
  if (typeof v === "string") return v.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
  return v;
}
export const sameValue = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

// ---------- DB ----------
let pool;
export async function db() {
  if (!dbMode()) throw new Error("db() called in local mode");
  if (!pool) {
    const { default: pg } = await import("pg");
    // TLS: PGSSLMODE wins; otherwise none for a local server, encrypted for a remote one (Supabase etc.).
    const mode = (process.env.PGSSLMODE || "").toLowerCase();
    const wantTls = mode ? mode !== "disable" : !isLocalHost(dbHost());
    const ssl = !wantTls
      ? false
      : process.env.PGSSLROOTCERT
        ? { ca: fs.readFileSync(process.env.PGSSLROOTCERT, "utf8") }
        : { rejectUnauthorized: false };
    // Without DATABASE_URL, node-postgres reads PGHOST, PGPORT, PGDATABASE, PGUSER and PGPASSWORD itself.
    pool = new pg.Pool({ connectionString: env.databaseUrl || undefined, ssl, max: 2 });
  }
  return pool;
}
export async function q(text, params = []) {
  const p = await db();
  return (await p.query(text, params)).rows;
}
export async function closeDb() {
  if (pool) await pool.end();
}

// ---------- local JSON tables (local mode) ----------
const tablePath = (t) => path.join(env.localDir, `${t}.json`);
export function localRead(table) {
  const p = tablePath(table);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : [];
}
export function localWrite(table, rows) {
  fs.mkdirSync(env.localDir, { recursive: true });
  const tmp = tablePath(table) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(rows, null, 2));
  fs.renameSync(tmp, tablePath(table));
}
/** Upsert by key fields; returns the stored row. */
export function localUpsert(table, row, keys) {
  const rows = localRead(table);
  const i = rows.findIndex((r) => keys.every((k) => r[k] === row[k]));
  let stored;
  if (i >= 0) {
    stored = { ...rows[i], ...row, id: rows[i].id ?? row.id };
    rows[i] = stored;
  } else {
    stored = { id: row.id ?? uuid(), ...row };
    rows.push(stored);
  }
  localWrite(table, rows);
  return stored;
}
export function localInsert(table, row) {
  const rows = localRead(table);
  const stored = { id: uuid(), created_at: new Date().toISOString(), ...row };
  rows.push(stored);
  localWrite(table, rows);
  return stored;
}

// ---------- Storage / file cache ----------
export const cacheDir = () => path.join(dbMode() ? env.stateDir : env.localDir, "sources");

export async function putObject(objectPath, body, contentType) {
  // Always keep a local copy so the agent can read the text with its own file tools.
  const local = path.join(cacheDir(), objectPath);
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, body);
  if (!dbMode() || !env.supabaseUrl) return { local, remote: null }; // plain Postgres: snapshots stay on disk
  if (!env.serviceKey) die("SUPABASE_URL is set but SUPABASE_SECRET_KEY is missing (needed for Storage uploads)");
  const res = await fetch(`${env.supabaseUrl}/storage/v1/object/sources/${objectPath}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.serviceKey}`,
      apikey: env.serviceKey,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body,
  });
  if (!res.ok) die(`Storage upload failed for ${objectPath}: ${res.status} ${await res.text()}`);
  return { local, remote: `sources/${objectPath}` };
}

export async function getSourceText(sha) {
  const local = path.join(cacheDir(), `${sha}.txt`);
  if (fs.existsSync(local)) return fs.readFileSync(local, "utf8");
  if (!dbMode() || !env.supabaseUrl) return null;
  const res = await fetch(`${env.supabaseUrl}/storage/v1/object/sources/${sha}.txt`, {
    headers: { Authorization: `Bearer ${env.serviceKey}`, apikey: env.serviceKey },
  });
  if (!res.ok) return null;
  const text = await res.text();
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, text);
  return text;
}

// ---------- shared lookups ----------
export async function institutionIdBySlug(slug) {
  if (!slug) return null;
  if (dbMode()) {
    const r = await q("select id from ingest.institutions where slug = $1", [slug]);
    return r[0]?.id ?? null;
  }
  return localRead("institutions").find((r) => r.slug === slug)?.id ?? null;
}
export async function sourceIdBySha(sha, client) {
  if (dbMode()) {
    const sql = "select id from ingest.sources where sha256 = $1 order by fetched_at desc limit 1";
    const r = client ? (await client.query(sql, [sha])).rows : await q(sql, [sha]);
    return r[0]?.id ?? null;
  }
  return localRead("sources").find((r) => r.sha256 === sha)?.id ?? null;
}

export const FIELDS = [
  "language_of_instruction", "intakes", "degree_required", "min_ects_total", "ects_by_area",
  "min_grade", "english_requirement", "german_requirement", "standardized_tests",
  "aptitude_procedure", "admission_restricted", "work_experience", "documents_required",
  "application_portal", "vpd_required", "aps_required", "deadlines", "tuition_non_eu",
  "semester_contribution",
];
export const STATUSES = ["stated", "not_stated", "not_applicable", "ambiguous", "conflict"];
