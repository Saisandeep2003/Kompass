#!/usr/bin/env node
// Create work units for the agent (a minimal orchestrator) and close runs.
//
//   node tools/work-unit.mjs new <census|programmes|requirements|reverify> [--institution slug] [--programme id]   (filters are always: master's, English-taught)
//   node tools/work-unit.mjs next <requirements|reverify> [--institution slug]   pick the next programme that needs work
//   node tools/work-unit.mjs finish <run_id> <report.json|->                      store the run report
//
// `new` and `next` create a row in ingest.runs and print the work-unit JSON to paste into the agent.
import { env, dbMode, die, out, q, closeDb, localInsert, localRead, localWrite, readJsonArg, institutionIdBySlug, uuid } from "./lib.mjs";

const MODES = ["census", "programmes", "requirements", "reverify"];

function flags(list) {
  const o = {};
  for (let i = 0; i < list.length; i += 2) {
    if (!list[i]?.startsWith("--")) die(`unexpected argument ${list[i]}`, 2);
    o[list[i].slice(2)] = list[i + 1];
  }
  return o;
}

async function createRun(unit) {
  if (dbMode()) {
    const r = await q("insert into ingest.runs (mode, unit, agent_version) values ($1,$2,$3) returning id", [unit.mode, JSON.stringify(unit), env.agentVersion]);
    return r[0].id;
  }
  return localInsert("runs", { id: uuid(), mode: unit.mode, unit, agent_version: env.agentVersion, started_at: new Date().toISOString() }).id;
}

async function programmeInfo(id) {
  if (dbMode()) {
    const r = await q("select p.id, p.slug, i.slug as institution_slug from ingest.programmes p join ingest.institutions i on i.id = p.institution_id where p.id = $1", [id]);
    return r[0];
  }
  return localRead("programmes").find((p) => p.id === id);
}

async function cmdNew([mode, ...rest]) {
  if (!MODES.includes(mode)) die(`mode must be one of ${MODES.join(", ")}`, 2);
  const f = flags(rest);
  // Kompass covers English-taught master's programmes only, so every unit carries that filter.
  if (f.language && f.language !== "en") die("Kompass collects English-taught programmes only; --language must be en (or omitted)", 2);
  const unit = { mode, filters: { degree_level: "master", language: ["en"] } };
  if (mode === "programmes" || mode === "requirements" || mode === "reverify") {
    if (mode === "programmes") {
      if (!f.institution) die("programmes needs --institution <slug>", 2);
      if (!(await institutionIdBySlug(f.institution))) die(`unknown institution ${f.institution}; run a census first or record it with ingest.mjs institution`, 2);
      unit.institution_slug = f.institution;
    } else {
      if (!f.programme) die(`${mode} needs --programme <id> (or use: work-unit.mjs next ${mode})`, 2);
      const p = await programmeInfo(f.programme);
      if (!p) die(`unknown programme ${f.programme}`, 2);
      unit.programme_id = p.id;
      unit.institution_slug = p.institution_slug;
    }
  }
  unit.run_id = await createRun(unit);
  out({ run_id: unit.run_id, mode: unit.mode, institution_slug: unit.institution_slug, programme_id: unit.programme_id, filters: unit.filters });
}

async function cmdNext([mode, ...rest]) {
  if (!["requirements", "reverify"].includes(mode)) die("next supports requirements or reverify", 2);
  const f = flags(rest);
  let p;
  if (dbMode()) {
    const where = mode === "requirements" ? "p.status = 'draft'" : "p.status in ('verified','needs_review') and p.next_check_at <= now()";
    const r = await q(
      `select p.id from ingest.programmes p join ingest.institutions i on i.id = p.institution_id
       where ${where} and ($1::text is null or i.slug = $1) order by p.updated_at limit 1`, [f.institution ?? null]);
    p = r[0];
  } else {
    const now = new Date().toISOString();
    p = localRead("programmes").filter((x) =>
      (mode === "requirements" ? x.status === "draft" : ["verified", "needs_review"].includes(x.status) && x.next_check_at <= now) &&
      (!f.institution || x.institution_slug === f.institution))
      .sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1))[0];
  }
  if (!p) { out({ ok: true, done: true, message: `no programme needs ${mode}` }); return; }
  await cmdNew([mode, "--programme", p.id, ...(f.language ? ["--language", f.language] : [])]);
}

async function cmdFinish([runId, file]) {
  if (!runId) die("usage: finish <run_id> <report.json|->", 2);
  const report = readJsonArg(file);
  if (dbMode()) {
    const r = await q("update ingest.runs set finished_at = now(), report = $2 where id = $1 returning id", [runId, JSON.stringify(report)]);
    if (!r.length) die(`unknown run ${runId}`);
  } else {
    const runs = localRead("runs");
    const run = runs.find((x) => x.id === runId);
    if (!run) die(`unknown run ${runId}`);
    Object.assign(run, { finished_at: new Date().toISOString(), report });
    localWrite("runs", runs);
  }
  out({ ok: true, run_id: runId });
}

const [cmd, ...rest] = process.argv.slice(2);
const commands = { new: cmdNew, next: cmdNext, finish: cmdFinish };
if (!commands[cmd]) die("usage: work-unit.mjs <new|next|finish> ...", 2);
commands[cmd](rest).then(closeDb, async (e) => { await closeDb(); die(String(e?.message || e)); });
