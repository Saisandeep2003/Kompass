#!/usr/bin/env node
// File-based job queue shared by the three agent terminals (main, collector, verifier).
// Jobs are JSON files that move between folders in work/queue/:
//
//   collect/ → verify/ → check/ → done/ | needs_review/ | failed/
//
// A worker claims a job by renaming it into "<stage>.inflight/" (atomic, so two terminals never
// take the same job) and moves it on when its step is finished.
//
//   node tools/queue.mjs status                                   counts per stage
//   node tools/queue.mjs enqueue-university <slug> [--language en] list a university's programmes
//   node tools/queue.mjs enqueue-programmes <slug> [--language en] [--limit N]
//                                                                 one job per draft programme
//   node tools/queue.mjs recover [--minutes 60]                   put stuck in-flight jobs back
//   node tools/queue.mjs show <job_id>                            print one job
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dbMode, q, closeDb, localRead, cacheDir, uuid, out, die, institutionIdBySlug } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const QDIR = path.resolve(process.env.QUEUE_DIR || "work/queue");
export const STAGES = ["collect", "verify", "check", "done", "needs_review", "failed"];
export const MAX_ATTEMPTS = 3;

const dir = (stage) => path.join(QDIR, stage);
for (const s of STAGES) {
  fs.mkdirSync(dir(s), { recursive: true });
  fs.mkdirSync(dir(`${s}.inflight`), { recursive: true });
}

function writeJob(stage, job) {
  const file = path.join(dir(stage), `${job.id}.json`);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(job, null, 2));
  fs.renameSync(tmp, file);
  return file;
}

export function newJob(stage, fields) {
  const job = { id: uuid(), attempts: 0, created_at: new Date().toISOString(), history: [], ...fields };
  job.history.push({ at: job.created_at, stage, note: "created" });
  writeJob(stage, job);
  return job;
}

/** Claim the oldest job in a stage, or null. */
export function claim(stage, worker = "worker") {
  const files = fs.readdirSync(dir(stage)).filter((f) => f.endsWith(".json"))
    .map((f) => ({ f, t: fs.statSync(path.join(dir(stage), f)).mtimeMs }))
    .sort((a, b) => a.t - b.t);
  for (const { f } of files) {
    const from = path.join(dir(stage), f);
    const to = path.join(dir(`${stage}.inflight`), f);
    try { fs.renameSync(from, to); } catch { continue; } // another terminal took it
    const job = JSON.parse(fs.readFileSync(to, "utf8"));
    job.claimed_by = worker;
    job.claimed_at = new Date().toISOString();
    fs.writeFileSync(to, JSON.stringify(job, null, 2));
    return { ...job, _stage: stage };
  }
  return null;
}

/** Move a claimed job to its next stage, merging a patch. */
export function advance(job, toStage, patch = {}, note = "") {
  const from = job._stage;
  const { _stage, ...rest } = job;
  const next = { ...rest, ...patch, claimed_by: undefined, claimed_at: undefined };
  next.history = [...(rest.history ?? []), { at: new Date().toISOString(), stage: toStage, from, note }];
  writeJob(toStage, next);
  fs.rmSync(path.join(dir(`${from}.inflight`), `${job.id}.json`), { force: true });
  return next;
}

/** Record a failure: retry in the same stage up to MAX_ATTEMPTS, then move to failed/. */
export function fail(job, error) {
  const attempts = (job.attempts ?? 0) + 1;
  const to = attempts >= MAX_ATTEMPTS ? "failed" : job._stage;
  return advance(job, to, { attempts, last_error: String(error).slice(0, 2000) }, `error: ${String(error).slice(0, 200)}`);
}

export function recover(minutes = 60) {
  const moved = [];
  for (const s of STAGES) {
    const inflight = dir(`${s}.inflight`);
    for (const f of fs.readdirSync(inflight).filter((x) => x.endsWith(".json"))) {
      const p = path.join(inflight, f);
      if (Date.now() - fs.statSync(p).mtimeMs > minutes * 60_000) {
        fs.renameSync(p, path.join(dir(s), f));
        moved.push({ job: f.replace(/\.json$/, ""), stage: s });
      }
    }
  }
  return moved;
}

export function allJobs() {
  const jobs = [];
  for (const s of STAGES) for (const d of [s, `${s}.inflight`]) {
    for (const f of fs.readdirSync(dir(d)).filter((x) => x.endsWith(".json"))) {
      jobs.push({ ...JSON.parse(fs.readFileSync(path.join(dir(d), f), "utf8")), _stage: d });
    }
  }
  return jobs;
}

export function status() {
  const counts = {};
  for (const s of STAGES) {
    counts[s] = fs.readdirSync(dir(s)).filter((x) => x.endsWith(".json")).length;
    const n = fs.readdirSync(dir(`${s}.inflight`)).filter((x) => x.endsWith(".json")).length;
    if (n) counts[`${s} (in progress)`] = n;
  }
  return counts;
}

/** Sources saved under a run, read from the ingest store (never from an agent's reply). */
export async function sourcesForRun(runId) {
  const rows = dbMode()
    ? await q("select sha256, kind, url, title from ingest.sources where run_id = $1 order by fetched_at", [runId])
    : localRead("sources").filter((s) => s.run_id === runId);
  const seen = new Set();
  return rows.filter((r) => !seen.has(r.sha256) && seen.add(r.sha256))
    .map((r) => ({ sha256: r.sha256, kind: r.kind, url: r.url, title: r.title ?? null, text_file: path.join(cacheDir(), `${r.sha256}.txt`) }));
}

/** How many extraction rows a pass wrote for a programme in a run (proves the agent recorded it). */
export async function passRows(programmeId, runId, pass) {
  if (dbMode()) {
    const r = await q("select count(*)::int as n from ingest.extractions where programme_id = $1 and run_id = $2 and pass = $3", [programmeId, runId, pass]);
    return r[0].n;
  }
  return localRead("extractions").filter((x) => x.programme_id === programmeId && x.run_id === runId && x.pass === pass).length;
}

export function runTool(script, args, input) {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], {
    input: input === undefined ? undefined : typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  let parsed = null;
  try { parsed = JSON.parse(r.stdout); } catch {}
  if (r.status !== 0) {
    let err = r.stderr || r.stdout;
    try { err = JSON.parse(r.stderr).error; } catch {}
    throw new Error(`${script} ${args[0] ?? ""} failed: ${err}`);
  }
  return parsed ?? r.stdout;
}

async function draftProgrammes(slug) {
  if (dbMode()) {
    return q(
      `select p.id, p.slug from ingest.programmes p join ingest.institutions i on i.id = p.institution_id
       where i.slug = $1 and p.status = 'draft' order by p.updated_at`, [slug]);
  }
  return localRead("programmes").filter((p) => p.institution_slug === slug && p.status === "draft");
}

export async function enqueueUniversity(slug, language) {
  if (!(await institutionIdBySlug(slug))) die(`unknown institution ${slug}. Run: node tools/seed-institutions.mjs`);
  const busy = allJobs().find((j) => j.kind === "programmes" && j.institution_slug === slug && !["done", "failed"].includes(j._stage));
  if (busy) return { skipped: true, reason: `a listing job for ${slug} is already in ${busy._stage}` };
  const unit = runTool("work-unit.mjs", ["new", "programmes", "--institution", slug, ...(language ? ["--language", language] : [])]);
  return newJob("collect", { kind: "programmes", run_id: unit.run_id, institution_slug: slug, filters: unit.filters });
}

export async function enqueueProgrammes(slug, language, limit = Infinity) {
  const queued = new Set(allJobs().filter((j) => j.kind === "requirements" && !["done", "failed", "needs_review"].includes(j._stage)).map((j) => j.programme_id));
  const created = [];
  for (const p of await draftProgrammes(slug)) {
    if (created.length >= limit) break;
    if (queued.has(p.id)) continue;
    const unit = runTool("work-unit.mjs", ["new", "requirements", "--programme", p.id, ...(language ? ["--language", language] : [])]);
    created.push(newJob("collect", {
      kind: "requirements", run_id: unit.run_id, programme_id: p.id, programme_slug: p.slug,
      institution_slug: slug, filters: unit.filters,
    }));
  }
  return created;
}

// ---------- CLI ----------
async function cli() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = (name) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
  switch (cmd) {
    case "status": out({ queue: QDIR, ...status() }); break;
    case "enqueue-university": {
      if (!rest[0]) die("usage: enqueue-university <slug> [--language en]", 2);
      out(await enqueueUniversity(rest[0], flag("language"))); break;
    }
    case "enqueue-programmes": {
      if (!rest[0]) die("usage: enqueue-programmes <slug> [--language en] [--limit N]", 2);
      const jobs = await enqueueProgrammes(rest[0], flag("language"), Number(flag("limit") ?? Infinity));
      out({ queued: jobs.length, jobs: jobs.map((j) => ({ id: j.id, programme: j.programme_slug })) }); break;
    }
    case "recover": out({ moved_back: recover(Number(flag("minutes") ?? 60)) }); break;
    case "show": {
      const j = allJobs().find((x) => x.id === rest[0]);
      if (!j) die(`no job ${rest[0]}`); out(j); break;
    }
    default: die("usage: queue.mjs <status|enqueue-university|enqueue-programmes|recover|show> ...", 2);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli().then(closeDb, async (e) => { await closeDb(); die(String(e?.stack || e)); });
}
