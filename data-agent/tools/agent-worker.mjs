#!/usr/bin/env node
// One Kompass agent per terminal. Each terminal runs one role in a loop over the shared queue:
//
//   Terminal 1:  node tools/agent-worker.mjs main --all --language en          (every university, keeps running)
//            or: node tools/agent-worker.mjs main --institution <slug> --language en   (one university)
//   Terminal 2:  node tools/agent-worker.mjs collector
//   Terminal 3:  node tools/agent-worker.mjs verifier
//
//   main       queues work, then takes jobs from check/: runs verify.mjs, calls the
//              kompass-adjudicator agent for disputed fields, writes the final result (code decides)
//   collector  takes jobs from collect/, runs the kompass-collector agent (sources + pass 1) → verify/
//   verifier   takes jobs from verify/, runs the kompass-verifier agent (blind pass 2) → check/,
//              or back to collect/ once if it found official sources the Collector missed
//
// Each agent run is a headless Claude Code session: claude -p --agent <name> with only that role's tools.
// Env: CLAUDE_BIN (default "claude"), BUDGET_USD per agent run (default 5), POLL_SECONDS (default 10),
//      AGENT_TIMEOUT_MINUTES (default 45), QUEUE_TARGET (jobs kept waiting in collect/ in --all mode, default 6),
//      LIMIT_PAUSE_MINUTES (wait after a Claude usage limit, default 30).
import { spawn } from "node:child_process";
import readline from "node:readline";
import path from "node:path";
import { closeDb, institutionIdBySlug, dbMode, q, localRead } from "./lib.mjs";
import {
  claim, advance, fail, sourcesForRun, universitySources, passRows, runTool, enqueueUniversity, enqueueProgrammes, status,
  topUp, setInstitutionStatus,
} from "./queue.mjs";

const CLAUDE_BIN = process.env.CLAUDE_BIN || "claude";
const BUDGET = process.env.BUDGET_USD || "5";
const POLL = Number(process.env.POLL_SECONDS || 10) * 1000;
const TIMEOUT = Number(process.env.AGENT_TIMEOUT_MINUTES || 45) * 60_000;
const QUEUE_TARGET = Number(process.env.QUEUE_TARGET || 6);
const LIMIT_PAUSE = Number(process.env.LIMIT_PAUSE_MINUTES || 30) * 60_000;

// A Claude usage limit (five-hour or weekly) is not the job's fault: the job goes back, and the window waits.
class UsageLimit extends Error {}
const LIMIT_TEXT = /usage limit|limit reached|rate[ -]?limit|resets? at|out of (extra )?usage|too many requests/i;
const agentError = (r) => (r.limit ? new UsageLimit(r.error) : new Error(r.error));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ts = () => new Date().toTimeString().slice(0, 8);
const log = (...a) => console.log(`[${ts()}]`, ...a);

// ---------- tool permissions per role (passed on the command line, so they apply without folder trust) ----------
const READ_SOURCES = ["Read(./AGENT_PROMPT.md)", "Read(./local-ingest/sources/**)", "Read(~/.kompass-agent/sources/**)"];
const NEVER = [
  "WebFetch", "Read(./.env)", "Read(./work/queue/**)", "Read(./tools/**)", // the rulebook documents every command and shape
  "Read(./local-ingest/extractions.json)", "Read(./local-ingest/evidence.json)", "Read(./local-ingest/requirements.json)",
  "Bash(cat *)", "Bash(head *)", "Bash(tail *)", "Bash(grep *)", "Bash(less *)", "Bash(more *)", "Bash(curl *)", "Bash(wget *)", "Bash(rm *)",
];
const own = (n) => [`Read(./work/*.pass${n}.json)`, `Edit(./work/*.pass${n}.json)`];
const others = (n) => [1, 2, 3].filter((x) => x !== n).map((x) => `Read(./work/*.pass${x}.json)`);
const TOOLS = {
  "kompass-collector": {
    allow: ["Bash(node tools/fetch-store.mjs *)", "Bash(node tools/ingest.mjs pass *)", "WebSearch", ...READ_SOURCES, ...own(1)],
    deny: [...NEVER, ...others(1)],
  },
  "kompass-verifier": {
    allow: ["Bash(node tools/fetch-store.mjs *)", "Bash(node tools/ingest.mjs pass *)", "WebSearch", ...READ_SOURCES, ...own(2)],
    deny: [...NEVER, ...others(2)],
  },
  "kompass-adjudicator": {
    allow: ["Bash(node tools/ingest.mjs pass *)", ...READ_SOURCES, ...own(3)],
    deny: [...NEVER, ...others(3), "Bash(node tools/fetch-store.mjs *)", "WebSearch"],
  },
};

// ---------- structured answers each agent must return ----------
const PROGRAMME_LIST = {
  type: "object",
  properties: {
    programmes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name_original: { type: "string" }, name_en: { type: ["string", "null"] }, degree: { type: "string" },
          languages: { type: "array", items: { type: "string" } }, programme_url: { type: "string" },
        },
        required: ["name_original", "degree", "languages", "programme_url"],
      },
    },
  },
  required: ["programmes"],
};
const COLLECTED = { type: "object", properties: { done: { type: "boolean" }, note: { type: "string" } }, required: ["done"] };
const VERIFIED = {
  type: "object",
  properties: { missing_sources: { type: "array", items: { type: "object", properties: { url: { type: "string" }, why: { type: "string" } }, required: ["url"] } } },
  required: ["missing_sources"],
};
const ADJUDICATED = {
  type: "object",
  properties: { fields: { type: "array", items: { type: "object", properties: { field: { type: "string" }, status: { type: "string" } }, required: ["field", "status"] } } },
  required: ["fields"],
};

const RULEBOOK = path.resolve("AGENT_PROMPT.md");

// Pages this university already saved, offered for --reuse so shared pages are not fetched once per programme.
async function reusable(job) {
  const list = await universitySources(job.institution_slug);
  if (!list.length) return "";
  return `\n\nAlready saved for this university (fetched in the last ${process.env.REUSE_MAX_DAYS || 30} days). When one of these is a page you need, link it with\n` +
    `  node tools/fetch-store.mjs --run ${job.run_id} --reuse <sha256> --institution ${job.institution_slug}\n` +
    `instead of fetching it again; it prints the same text_file. Fetch anything programme-specific yourself, and fetch a page again with --url if you have reason to think it changed.\n` +
    JSON.stringify(list, null, 1);
}

// ---------- run one headless agent session, showing its tool calls live ----------
let child = null;
function runAgent(agent, prompt, schema) {
  const t = TOOLS[agent];
  const args = [
    "-p", prompt, "--agent", agent,
    // The rulebook goes into the system prompt: identical for every job, so it is cached instead of re-read each run.
    "--append-system-prompt-file", RULEBOOK,
    "--output-format", "stream-json", "--verbose",
    "--json-schema", JSON.stringify(schema),
    "--permission-mode", "dontAsk", "--max-budget-usd", BUDGET,
    "--allowedTools", ...t.allow, "--disallowedTools", ...t.deny,
  ];
  return new Promise((resolve) => {
    child = spawn(CLAUDE_BIN, args, { cwd: process.cwd(), env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let result = null, stderr = "";
    const timer = setTimeout(() => child?.kill("SIGINT"), TIMEOUT);
    child.stderr.on("data", (d) => { stderr += d; });
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      let e; try { e = JSON.parse(line); } catch { return; }
      if (e.type === "assistant") {
        for (const b of e.message?.content ?? []) {
          if (b.type === "tool_use") {
            const detail = b.input?.command ?? b.input?.query ?? b.input?.file_path ?? "";
            log(`   ${agent.replace("kompass-", "")} → ${b.name}${detail ? `: ${String(detail).replace(/\s+/g, " ").slice(0, 110)}` : ""}`);
          }
        }
      }
      if (e.type === "result") result = e;
    });
    child.on("error", (err) => { clearTimeout(timer); child = null; resolve({ ok: false, error: `cannot start ${CLAUDE_BIN}: ${err.message}` }); });
    child.on("close", (code) => {
      clearTimeout(timer); child = null;
      if (!result) {
        return resolve({ ok: false, limit: LIMIT_TEXT.test(stderr), error: `no result from ${agent} (exit ${code}) ${stderr.slice(-500)}` });
      }
      const ok = result.subtype === "success" && !result.is_error && result.structured_output != null;
      const text = String(result.result ?? "");
      const limit = !ok && (result.api_error_status === 429 || LIMIT_TEXT.test(text) || LIMIT_TEXT.test(stderr));
      resolve({ ok, limit, out: result.structured_output, cost: result.total_cost_usd ?? 0, error: ok ? null : `${result.subtype}: ${text.slice(0, 400)}` });
    });
  });
}

const addCost = (job, role, c) => ({ ...(job.cost_usd ?? {}), [role]: Number(((job.cost_usd?.[role] ?? 0) + (c ?? 0)).toFixed(4)) });
const unitOf = (job) => ({ run_id: job.run_id, mode: job.kind, institution_slug: job.institution_slug, programme_id: job.programme_id, filters: job.filters });

// The work unit names the programme, so the agent can find it on the university's site:
// agents may not query the database, and a bare programme_id gives them nothing to search for.
async function programmeUnit(job) {
  const unit = unitOf(job);
  if (!job.programme_id) return unit;
  const p = dbMode()
    ? (await q("select name_original, name_en, degree, languages, programme_url from ingest.programmes where id = $1", [job.programme_id]))[0]
    : localRead("programmes").find((x) => x.id === job.programme_id);
  if (!p) throw new Error(`programme ${job.programme_id} not found in the ingest store`);
  return { ...unit, programme: { name_original: p.name_original, name_en: p.name_en ?? null, degree: p.degree, languages: p.languages ?? [], programme_url: p.programme_url ?? null } };
}

// ---------- collector ----------
async function collectorStep(job) {
  if (job.kind === "programmes") {
    const r = await runAgent("kompass-collector",
      `Work unit:\n${JSON.stringify(unitOf(job))}\n\nList this university's master's programmes from its own website. Final answer: the JSON the schema asks for.`, PROGRAMME_LIST);
    if (!r.ok) throw agentError(r);
    return advance(job, "verify", { collector_list: r.out.programmes, cost_usd: addCost(job, "collector", r.cost) }, `collector listed ${r.out.programmes.length}`);
  }
  const extra = job.extra_sources?.length
    ? `\n\nThe Verifier found these additional official sources. They are already saved; read them, then record pass 1 again covering them:\n${JSON.stringify(job.extra_sources, null, 2)}`
    : "";
  const before = await passRows(job.programme_id, job.run_id, 1);
  const r = await runAgent("kompass-collector",
    `Work unit:\n${JSON.stringify(await programmeUnit(job))}${extra}${await reusable(job)}\n\nCollect the official sources and record pass 1. Final answer: {"done": true, "note": "<one line>"} with no field values.`, COLLECTED);
  if (!r.ok) throw agentError(r);
  if ((await passRows(job.programme_id, job.run_id, 1)) <= before) throw new Error("collector finished without recording pass 1");
  const sources = await sourcesForRun(job.run_id);
  if (!sources.length) throw new Error("collector saved no sources");
  return advance(job, "verify", { sources, extra_sources: [], cost_usd: addCost(job, "collector", r.cost) }, `pass 1 recorded from ${sources.length} sources`);
}

// ---------- verifier ----------
async function verifierStep(job) {
  if (job.kind === "programmes") {
    // Blind: the Verifier gets the unit only, never collector_list.
    const r = await runAgent("kompass-verifier",
      `Work unit:\n${JSON.stringify(unitOf(job))}\n\nIndependently list this university's master's programmes from its own website. Final answer: the JSON the schema asks for.`, PROGRAMME_LIST);
    if (!r.ok) throw agentError(r);
    return advance(job, "check", { verifier_list: r.out.programmes, cost_usd: addCost(job, "verifier", r.cost) }, `verifier listed ${r.out.programmes.length}`);
  }
  // Blind: the Verifier gets the programme id and the saved sources, never pass-1 values.
  const known = new Set((job.sources ?? []).map((s) => s.sha256));
  const before = await passRows(job.programme_id, job.run_id, 2);
  const r = await runAgent("kompass-verifier",
    `Programme: ${job.programme_id}\nRun: ${job.run_id}\nInstitution: ${job.institution_slug}\nSaved sources:\n${JSON.stringify(job.sources, null, 2)}${await reusable(job)}\n\nRecord pass 2 from the saved sources for this run, then do the missing-source check. Final answer: {"missing_sources": [...]}.`, VERIFIED);
  if (!r.ok) throw agentError(r);
  if ((await passRows(job.programme_id, job.run_id, 2)) <= before) throw new Error("verifier finished without recording pass 2");
  const sources = await sourcesForRun(job.run_id);
  const added = sources.filter((s) => !known.has(s.sha256)); // decided from the store, not from the reply
  if (added.length && (job.recollects ?? 0) < 1) {
    return advance(job, "collect", { sources, extra_sources: added, recollects: (job.recollects ?? 0) + 1, cost_usd: addCost(job, "verifier", r.cost) },
      `verifier found ${added.length} missing source(s); back to the collector`);
  }
  return advance(job, "check", { sources, cost_usd: addCost(job, "verifier", r.cost) }, "pass 2 recorded");
}

// ---------- main (the governor: code decides, Claude only adjudicates) ----------
const norm = (s) => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const slugify = (s) => norm(s).replace(/ /g, "-").slice(0, 80);
const keyOf = (p) => `${norm(p.degree)}|${norm(p.name_original)}`;

async function finishListing(job) {
  const a = new Map((job.collector_list ?? []).map((p) => [keyOf(p), p]));
  const b = new Map((job.verifier_list ?? []).map((p) => [keyOf(p), p]));
  const both = [...a.keys()].filter((k) => b.has(k));
  const onlyOne = [...[...a.keys()].filter((k) => !b.has(k)).map((k) => ["collector", a.get(k)]), ...[...b.keys()].filter((k) => !a.has(k)).map((k) => ["verifier", b.get(k)])];
  if (both.length) {
    runTool("ingest.mjs", ["programme", "-"], both.map((k) => {
      const p = a.get(k);
      return { institution_slug: job.institution_slug, slug: slugify(`${p.name_original} ${p.degree}`), name_original: p.name_original, name_en: p.name_en ?? null,
        degree: p.degree, languages: p.languages ?? [], programme_url: p.programme_url, run_id: job.run_id };
    }));
  }
  for (const [by, p] of onlyOne) {
    runTool("ingest.mjs", ["review", "-"], { institution_slug: job.institution_slug, reason: "listed_by_one_agent_only", details: { listed_by: by, programme: p } });
  }
  runTool("work-unit.mjs", ["finish", job.run_id, "-"], { run_id: job.run_id, mode: "programmes", unit: job.institution_slug, agreed: both.length, review_items_opened: onlyOne.length, cost_usd: job.cost_usd });
  if (!both.length) {
    // Nothing to collect here: none found → no_masters; found but never by both → a person checks the review items.
    await setInstitutionStatus(job.institution_slug, onlyOne.length ? "needs_review" : "no_masters");
  }
  const queued = await enqueueProgrammes(job.institution_slug, job.filters?.language?.[0]);
  log(`   main: ${both.length} programmes agreed, ${onlyOne.length} sent to review, ${queued.length} requirement jobs queued`);
  return advance(job, "done", {}, `${both.length} agreed, ${onlyOne.length} to review`);
}

function reasonOf(r) {
  if (r.range_errors?.length) return "range_error";
  if (r.unproven?.length) return "quote_not_found";
  if (!r.agree) return "pass_disagreement";
  return r.pass1?.status ?? "unclear";
}

async function finishRequirements(job) {
  let report = runTool("verify.mjs", [job.programme_id]);
  const disputed = Object.entries(report.fields).filter(([, r]) => r.next.startsWith("run adjudication")).map(([f]) => f);
  let adjudicated = false, cost = 0;
  if (disputed.length) {
    log(`   main: ${disputed.length} disputed field(s): ${disputed.join(", ")} → adjudicator`);
    const payload = disputed.map((f) => {
      const r = report.fields[f];
      return { field: f, pass1: r.pass1, pass2: r.pass2, range_errors: r.range_errors, unproven: r.unproven, dropped_quotes: r.dropped_quotes };
    });
    const r = await runAgent("kompass-adjudicator",
      `Programme: ${job.programme_id}\nRun: ${job.run_id}\nSaved sources:\n${JSON.stringify(job.sources, null, 2)}\n\nDisputed fields:\n${JSON.stringify(payload, null, 2)}\n\nSettle each disputed field and record pass 3. Final answer: {"fields": [{"field", "status"}]}.`, ADJUDICATED);
    if (!r.ok) throw agentError(r);
    adjudicated = true; cost = r.cost;
    report = runTool("verify.mjs", [job.programme_id]);
  }

  const fields = [], reviews = [];
  for (const [f, r] of Object.entries(report.fields)) {
    if (r.next === "write pass-1 value as final") fields.push({ field: f, status: r.pass1.status, value: r.pass1.value ?? null });
    else if (r.next === "write pass-3 value as final") fields.push({ field: f, status: r.pass3.status, value: r.pass3.value ?? null });
    else {
      const unclear = ["ambiguous", "conflict"];
      let st;
      if (r.pass3 && unclear.includes(r.pass3.status)) st = r.pass3.status;
      else if (r.agree && unclear.includes(r.pass1?.status)) st = r.pass1.status;
      else st = r.pass1?.status === "stated" && r.pass2?.status === "stated" && !r.agree ? "conflict" : "ambiguous";
      const keepValue = r.agree && unclear.includes(r.pass1?.status) ? r.pass1.value ?? null : null;
      fields.push({ field: f, status: st, value: keepValue, note: r.next });
      reviews.push({ programme_id: job.programme_id, field: f, reason: reasonOf(r),
        details: { pass1: r.pass1, pass2: r.pass2, pass3: r.pass3 ?? null, range_errors: r.range_errors, unproven: r.unproven, dropped_quotes: r.dropped_quotes } });
    }
  }
  for (const rv of reviews) runTool("ingest.mjs", ["review", "-"], rv);
  const result = runTool("ingest.mjs", ["final", "-"], { programme_id: job.programme_id, run_id: job.run_id, confidence: adjudicated ? "medium" : "high", fields });

  const counts = { stated: 0, not_stated: 0, not_applicable: 0, ambiguous: 0, conflict: 0 };
  for (const f of fields) counts[f.status]++;
  const costs = addCost(job, "adjudicator", cost);
  runTool("work-unit.mjs", ["finish", job.run_id, "-"], {
    run_id: job.run_id, mode: "requirements", unit: job.programme_slug ?? job.programme_id, status: result.status,
    fields: counts, quotes_dropped_by_check: report.summary.quotes_dropped, adjudicated: disputed,
    review_items_opened: reviews.map((x) => ({ field: x.field, reason: x.reason })), recollects: job.recollects ?? 0, cost_usd: costs,
  });
  log(`   main: ${job.programme_slug ?? job.programme_id} → ${result.status.toUpperCase()}${result.problems?.length ? ` (${result.problems.length} open point(s))` : ""}`);
  return advance(job, result.status === "verified" ? "done" : "needs_review", { final_status: result.status, cost_usd: costs }, result.status);
}

async function mainStep(job) {
  return job.kind === "programmes" ? finishListing(job) : finishRequirements(job);
}

async function hasProgrammes(slug) {
  if (dbMode()) {
    const r = await q("select count(*)::int n from ingest.programmes p join ingest.institutions i on i.id = p.institution_id where i.slug = $1", [slug]);
    return r[0].n > 0;
  }
  return localRead("programmes").some((p) => p.institution_slug === slug);
}

// ---------- loop ----------
const ROLES = {
  collector: { stage: "collect", step: collectorStep },
  verifier: { stage: "verify", step: verifierStep },
  main: { stage: "check", step: mainStep },
};

let current = null, stopping = false;
// Ctrl-C in a window sends SIGINT; ./agents.sh stop sends SIGTERM. Both stop gracefully.
const onStop = () => {
  if (stopping) process.exit(130);
  stopping = true;
  log("stopping… (the job in progress goes back to its queue; press Ctrl-C again to force)");
  if (child) child.kill("SIGINT");
};
process.on("SIGINT", onStop);
process.on("SIGTERM", onStop);

async function main() {
  const [role, ...rest] = process.argv.slice(2);
  const flag = (n) => { const i = rest.indexOf(`--${n}`); return i >= 0 ? rest[i + 1] : undefined; };
  if (!ROLES[role]) {
    console.error("usage: node tools/agent-worker.mjs <main|collector|verifier>   main also takes: --all | --institution <slug>, and --language en");
    process.exit(2);
  }
  const { stage, step } = ROLES[role];
  const allMode = role === "main" && rest.includes("--all");
  const language = flag("language");
  if (allMode && flag("institution")) { console.error("use either --all or --institution, not both"); process.exit(2); }
  if (role === "main" && flag("institution")) {
    const slug = flag("institution"), lang = flag("language");
    if (!(await institutionIdBySlug(slug))) { console.error(`unknown institution ${slug}. Run: node tools/seed-institutions.mjs`); process.exit(2); }
    if (await hasProgrammes(slug)) {
      const jobs = await enqueueProgrammes(slug, lang);
      log(`main: queued ${jobs.length} requirement job(s) for ${slug}`);
    } else {
      const j = await enqueueUniversity(slug, lang);
      log(j.skipped ? `main: ${j.reason}` : `main: queued programme listing for ${slug}`);
    }
  }
  log(`${role}: watching work/queue/${stage}/  (${dbMode() ? "Postgres" : "local files"}${allMode ? `, all universities, keeping ${QUEUE_TARGET} jobs queued` : ""}, budget $${BUDGET} per agent run). Ctrl-C to stop.`);
  let idleShown = false, lastTopUp = 0, finishedShown = false;
  while (!stopping) {
    if (allMode && Date.now() - lastTopUp > POLL) {
      lastTopUp = Date.now();
      const t = await topUp({ target: QUEUE_TARGET, language });
      if (t.queued.requirements || t.queued.listings) {
        log(`main: queued ${t.queued.listings} university listing(s) and ${t.queued.requirements} programme job(s) · universities with work left: ${t.institutions_with_work_left}`);
        finishedShown = false;
      } else if (t.institutions_with_work_left === 0 && !finishedShown) {
        log("main: every university is listed and every programme has a result. Waiting for new work (Ctrl-C to stop).");
        finishedShown = true;
      }
    }
    const job = claim(stage, role);
    if (!job) {
      if (!idleShown) { log(`${role}: queue empty, waiting… ${JSON.stringify(status())}`); idleShown = true; }
      await sleep(POLL);
      continue;
    }
    idleShown = false;
    current = job;
    log(`${role}: job ${job.id.slice(0, 8)} · ${job.kind} · ${job.programme_slug ?? job.institution_slug}`);
    try {
      const next = await step(job);
      const last = next.history.at(-1);
      log(`${role}: done → ${last.stage}${last.note ? ` (${last.note})` : ""}`);
    } catch (e) {
      if (stopping) { advance(job, job._stage, {}, "interrupted"); break; }
      if (e instanceof UsageLimit) {
        advance(job, job._stage, {}, "usage limit reached; job put back");
        log(`${role}: Claude usage limit reached. Job put back; pausing ${LIMIT_PAUSE / 60_000} min. (${String(e.message).slice(0, 160)})`);
        const until = Date.now() + LIMIT_PAUSE;
        while (!stopping && Date.now() < until) await sleep(Math.min(5_000, until - Date.now()));
        current = null;
        continue;
      }
      const f = fail(job, e?.message ?? e);
      log(`${role}: FAILED (${f.attempts}/3) → ${f.history.at(-1).stage}: ${String(e?.message ?? e).slice(0, 300)}`);
    }
    current = null;
  }
  await closeDb();
}

main().catch(async (e) => { console.error(e); await closeDb(); process.exit(1); });
