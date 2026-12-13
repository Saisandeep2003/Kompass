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
import { dbMode, q, closeDb, localRead, localWrite, cacheDir, uuid, out, die, institutionIdBySlug } from "./lib.mjs";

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
  let rows;
  if (dbMode()) {
    rows = await q(
      `select s.sha256, s.kind, s.url, s.title from ingest.run_sources rs join ingest.sources s on s.id = rs.source_id
       where rs.run_id = $1 order by rs.linked_at`, [runId]);
  } else {
    const byId = new Map(localRead("sources").map((s) => [s.id, s]));
    rows = localRead("run_sources").filter((l) => l.run_id === runId)
      .sort((a, b) => (a.linked_at < b.linked_at ? -1 : 1)).map((l) => byId.get(l.source_id)).filter(Boolean);
  }
  const seen = new Set();
  return rows.filter((r) => !seen.has(r.sha256) && seen.add(r.sha256))
    .map((r) => ({ sha256: r.sha256, kind: r.kind, url: r.url, title: r.title ?? null, text_file: path.join(cacheDir(), `${r.sha256}.txt`) }));
}

/**
 * Pages already saved for a university and fresh enough to reuse, most shared first. Programme pages are left out:
 * each programme has its own. Agents link one with `fetch-store.mjs --run <run_id> --reuse <sha256>` instead of
 * fetching it again. Only source metadata is listed, never extracted values, so the Verifier stays blind.
 */
export async function universitySources(slug, maxDays = Number(process.env.REUSE_MAX_DAYS || 30), limit = 40) {
  if (!slug) return [];
  const since = new Date(Date.now() - maxDays * 86_400_000).toISOString();
  let rows;
  if (dbMode()) {
    rows = await q(
      `select s.sha256, s.kind, s.url, s.title, s.fetched_at, count(distinct rs.run_id)::int as used_by_runs
       from ingest.sources s join ingest.institutions i on i.id = s.institution_id
       left join ingest.run_sources rs on rs.source_id = s.id
       where i.slug = $1 and s.kind <> 'programme_page' and s.fetched_at >= $2
       group by s.id order by used_by_runs desc, s.fetched_at desc limit $3`, [slug, since, limit]);
  } else {
    const inst = localRead("institutions").find((i) => i.slug === slug);
    const links = localRead("run_sources");
    rows = localRead("sources")
      .filter((s) => inst && s.institution_id === inst.id && s.kind !== "programme_page" && s.fetched_at >= since)
      .map((s) => ({ ...s, used_by_runs: new Set(links.filter((l) => l.source_id === s.id).map((l) => l.run_id)).size }))
      .sort((a, b) => b.used_by_runs - a.used_by_runs || (a.fetched_at < b.fetched_at ? 1 : -1)).slice(0, limit);
  }
  const seen = new Set();
  return rows.filter((r) => !seen.has(r.sha256) && seen.add(r.sha256))
    .map((r) => ({ sha256: r.sha256, kind: r.kind, title: r.title ?? null, url: r.url,
      fetched: String(r.fetched_at instanceof Date ? r.fetched_at.toISOString() : r.fetched_at).slice(0, 10), used_by_runs: r.used_by_runs }));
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

// ---------- all universities ----------
/** Every institution with its status and programme counts, universities first, then by name. */
export async function institutionOverview() {
  if (dbMode()) {
    return q(
      `select i.slug, i.status, i.type, i.name_de,
              count(p.id)::int as programmes,
              count(p.id) filter (where p.status = 'draft')::int as drafts
       from ingest.institutions i left join ingest.programmes p on p.institution_id = i.id
       group by i.slug, i.status, i.type, i.name_de
       order by case i.type when 'university' then 0 when 'university_of_applied_sciences' then 1 else 2 end, i.name_de`);
  }
  const progs = localRead("programmes");
  const rank = { university: 0, university_of_applied_sciences: 1 };
  return localRead("institutions")
    .map((i) => {
      const mine = progs.filter((p) => p.institution_slug === i.slug);
      return { slug: i.slug, status: i.status ?? "active", type: i.type, name_de: i.name_de, programmes: mine.length, drafts: mine.filter((p) => p.status === "draft").length };
    })
    .sort((a, b) => (rank[a.type] ?? 2) - (rank[b.type] ?? 2) || a.name_de.localeCompare(b.name_de));
}

/** Mark an institution after its listing: 'no_masters' (none found) or 'needs_review' (the agents disagreed on all). */
export async function setInstitutionStatus(slug, statusValue) {
  if (dbMode()) {
    await q(
      `insert into ingest.institution_status (university_id, status)
       select id, $2 from ingest.institutions where slug = $1
       on conflict (university_id) do update set status = excluded.status, updated_at = now()`, [slug, statusValue]);
    return;
  }
  const rows = localRead("institutions");
  const row = rows.find((r) => r.slug === slug);
  if (row) { row.status = statusValue; row.updated_at = new Date().toISOString(); localWrite("institutions", rows); }
}

/**
 * Keep the collect/ folder topped up to `target` jobs, across all institutions.
 * First the requirement jobs of universities already listed, then listing jobs for the next unlisted ones,
 * so finished universities complete before new ones start. Returns what it queued and what is left.
 */
export async function topUp({ target = 6, language } = {}) {
  const active = allJobs().filter((j) => !["done", "failed", "needs_review"].includes(j._stage.replace(".inflight", "")));
  let waiting = active.filter((j) => j._stage === "collect").length;
  const queued = { requirements: 0, listings: 0 };
  if (waiting >= target) return { queued, waiting };

  const overview = await institutionOverview();
  const listingActive = new Set(active.filter((j) => j.kind === "programmes").map((j) => j.institution_slug));

  for (const inst of overview.filter((i) => i.drafts > 0)) {
    if (waiting >= target) break;
    const jobs = await enqueueProgrammes(inst.slug, language, target - waiting);
    queued.requirements += jobs.length;
    waiting += jobs.length;
  }
  for (const inst of overview.filter((i) => i.programmes === 0 && i.status === "active" && !listingActive.has(i.slug))) {
    if (waiting >= target) break;
    // A listing already finished for this university (e.g. it is waiting in done/) is not repeated.
    if (allJobs().some((j) => j.kind === "programmes" && j.institution_slug === inst.slug)) continue;
    const j = await enqueueUniversity(inst.slug, language);
    if (!j.skipped) { queued.listings++; waiting++; }
  }
  const remaining = overview.filter((i) => i.status === "active" && (i.programmes === 0 || i.drafts > 0)).length;
  return { queued, waiting, institutions_with_work_left: remaining };
}

/** One-glance progress: universities and programmes by status, open review items, queue, and usage so far. */
export async function summary() {
  const count = (rows, key) => rows.reduce((m, r) => ((m[r[key] ?? "active"] = (m[r[key] ?? "active"] ?? 0) + 1), m), {});
  let institutions, programmes, openReviews, runs;
  if (dbMode()) {
    institutions = await q("select status from ingest.institutions");
    programmes = await q("select status from ingest.programmes");
    openReviews = (await q("select count(*)::int n from ingest.review_queue where status = 'open'"))[0].n;
    runs = await q("select report from ingest.runs where finished_at is not null");
  } else {
    institutions = localRead("institutions");
    programmes = localRead("programmes");
    openReviews = localRead("review_queue").filter((r) => r.status === "open").length;
    runs = localRead("runs").filter((r) => r.finished_at);
  }
  const overview = await institutionOverview();
  let usage = 0;
  for (const r of runs) for (const v of Object.values(r.report?.cost_usd ?? {})) usage += Number(v) || 0;
  return {
    universities: { total: institutions.length, by_status: count(institutions, "status"),
      not_listed_yet: overview.filter((i) => i.programmes === 0 && i.status === "active").length },
    programmes: { total: programmes.length, by_status: count(programmes, "status") },
    open_review_items: openReviews,
    queue: status(),
    finished_runs: runs.length,
    usage_estimate_usd: Number(usage.toFixed(2)),
    note: "Only status 'verified' programmes are safe to show in the app (view ingest.v_verified_programmes). On a Pro/Max login, usage_estimate_usd is Claude Code's estimate, not a bill.",
  };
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
    case "summary": out(await summary()); break;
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
