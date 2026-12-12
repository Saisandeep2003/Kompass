#!/usr/bin/env node
// Automated verification for one programme (Step D of the agent prompt). Run it after passes 1 and 2.
//
//   node tools/verify.mjs <programme_id>
//
// 1. Quote check   – every evidence quote must occur in the stored text of its source
//                    (after normalising whitespace, hyphenation, quotes and dashes). Sets quote_found.
// 2. Range check   – values must be on real scales (IELTS 0–9 in 0.5 steps, TOEFL 0–120, grade 1.0–4.0 ...).
// 3. Agreement     – pass 1 and pass 2 must give the same status and the same normalised value.
//
// Prints a per-field report. Fields with ready=false need adjudication (pass 3) or review.
// Exit code 0 always when the check ran; read `summary` to decide what to do next.
import { dbMode, die, out, q, closeDb, localRead, localWrite, getSourceText, normalizeText, sameValue, FIELDS } from "./lib.mjs";

const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const inRange = (x, lo, hi) => isNum(x) && x >= lo && x <= hi;

function cycleCutoff(intake, cycle) {
  const y = Number(String(cycle ?? "").match(/(20\d\d)/)?.[1]);
  if (!y) return null;
  return intake === "summer" ? new Date(Date.UTC(y, 3, 1)) : new Date(Date.UTC(y, 9, 1));
}

/** Returns a list of human-readable problems for one value. */
export function rangeErrors(field, v, all = {}) {
  const e = [];
  if (v === null || v === undefined) return e;
  switch (field) {
    case "english_requirement": {
      if (v.cefr != null && !CEFR.includes(v.cefr)) e.push(`cefr ${v.cefr} is not A1–C2`);
      for (const k of ["overall", "min_band"]) {
        const x = v.ielts?.[k];
        if (x != null && !(inRange(x, 0, 9) && Number.isInteger(x * 2))) e.push(`ielts.${k} ${x} is not 0–9 in steps of 0.5`);
      }
      for (const k of ["overall", "min_section"]) {
        const x = v.toefl_ibt?.[k];
        if (x != null && !(inRange(x, 0, k === "overall" ? 120 : 30) && Number.isInteger(x))) e.push(`toefl_ibt.${k} ${x} out of range`);
      }
      break;
    }
    case "german_requirement":
      if (v.cefr != null && !CEFR.includes(v.cefr)) e.push(`cefr ${v.cefr} is not A1–C2`);
      break;
    case "min_grade":
      if (v.german_grade != null && !inRange(v.german_grade, 1, 4)) e.push(`german_grade ${v.german_grade} is not 1.0–4.0`);
      break;
    case "min_ects_total":
      if (!(Number.isInteger(v.ects) && v.ects > 0 && v.ects <= 240)) e.push(`ects ${v.ects} must be an integer 1–240`);
      break;
    case "ects_by_area": {
      if (!Array.isArray(v)) { e.push("must be an array"); break; }
      let sum = 0;
      for (const a of v) {
        if (!a.area) e.push("item without area");
        if (!(Number.isInteger(a.min_ects) && a.min_ects > 0 && a.min_ects <= 240)) e.push(`${a.area}: min_ects ${a.min_ects} must be an integer 1–240`);
        else sum += a.min_ects;
      }
      const total = all.min_ects_total?.ects;
      if (isNum(total) && sum > total) e.push(`area ECTS sum ${sum} exceeds min_ects_total ${total}`);
      break;
    }
    case "deadlines": {
      if (!Array.isArray(v)) { e.push("must be an array"); break; }
      for (const d of v) {
        const t = Date.parse(d.date);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? "") || Number.isNaN(t)) { e.push(`date "${d.date}" is not an ISO date`); continue; }
        if (!["winter", "summer"].includes(d.intake)) e.push(`intake "${d.intake}" must be winter or summer`);
        const cut = cycleCutoff(d.intake, d.cycle);
        if (cut && t >= cut.getTime()) e.push(`${d.intake} deadline ${d.date} is not before the ${d.cycle} start`);
        if (!d.cycle) e.push(`deadline ${d.date} has no cycle; staleness cannot be checked`);
      }
      break;
    }
    case "tuition_non_eu":
      if (v.eur_per_semester != null && !inRange(v.eur_per_semester, 0, 30000)) e.push(`eur_per_semester ${v.eur_per_semester} out of range`);
      break;
    case "semester_contribution":
      if (v.eur != null && !inRange(v.eur, 0, 1000)) e.push(`eur ${v.eur} out of range`);
      break;
    case "standardized_tests": {
      for (const k of ["quant", "verbal"]) {
        const x = v.gre?.min?.[k];
        if (x != null && !inRange(x, 130, 170)) e.push(`gre.${k} ${x} is not 130–170`);
      }
      const g = v.gmat?.min?.total;
      if (g != null && !inRange(g, 200, 805)) e.push(`gmat.total ${g} out of range`);
      break;
    }
    case "aps_required":
      for (const c of v.countries ?? []) if (!/^[A-Z]{2}$/.test(c)) e.push(`country "${c}" is not an ISO 3166 alpha-2 code`);
      break;
    case "work_experience":
      if (v.months != null && !(Number.isInteger(v.months) && v.months >= 0 && v.months <= 240)) e.push(`months ${v.months} out of range`);
      break;
  }
  return e;
}

async function load(programmeId) {
  if (dbMode()) {
    const evidence = await q(
      `select e.id, e.field, e.quote, e.extraction_id, s.sha256, x.pass
       from ingest.evidence e join ingest.sources s on s.id = e.source_id left join ingest.extractions x on x.id = e.extraction_id
       where e.programme_id = $1`, [programmeId]);
    const extractions = await q(
      `select distinct on (field, pass) id, field, pass, value, status, note from ingest.extractions
       where programme_id = $1 order by field, pass, created_at desc`, [programmeId]);
    return { evidence, extractions };
  }
  const ex = localRead("extractions").filter((x) => x.programme_id === programmeId);
  const latest = new Map();
  for (const x of ex) {
    const k = `${x.field}|${x.pass}`;
    if (!latest.has(k) || latest.get(k).created_at <= x.created_at) latest.set(k, x);
  }
  const passOf = new Map(ex.map((x) => [x.id, x.pass]));
  const evidence = localRead("evidence").filter((e) => e.programme_id === programmeId)
    .map((e) => ({ ...e, sha256: e.source_sha256, pass: passOf.get(e.extraction_id) ?? null }));
  return { evidence, extractions: [...latest.values()] };
}

async function main() {
  const programmeId = process.argv[2];
  if (!programmeId) die("usage: verify.mjs <programme_id>", 2);
  const { evidence, extractions } = await load(programmeId);
  if (extractions.length === 0) die(`no extractions recorded for programme ${programmeId}`);

  // 1. quote check
  const texts = new Map();
  const results = [];
  for (const e of evidence) {
    if (!texts.has(e.sha256)) texts.set(e.sha256, normalizeText(await getSourceText(e.sha256)));
    const hay = texts.get(e.sha256);
    const found = Boolean(hay) && hay.includes(normalizeText(e.quote));
    results.push({ ...e, found });
  }
  if (dbMode()) {
    const ok = results.filter((r) => r.found).map((r) => r.id);
    const bad = results.filter((r) => !r.found).map((r) => r.id);
    if (ok.length) await q("update ingest.evidence set quote_found = true where id = any($1::uuid[])", [ok]);
    if (bad.length) await q("update ingest.evidence set quote_found = false where id = any($1::uuid[])", [bad]);
  } else {
    const all = localRead("evidence");
    const byId = new Map(results.map((r) => [r.id, r.found]));
    for (const e of all) if (byId.has(e.id)) e.quote_found = byId.get(e.id);
    localWrite("evidence", all);
  }

  // 2 + 3. per-field report
  const byPass = (p) => Object.fromEntries(extractions.filter((x) => x.pass === p).map((x) => [x.field, x]));
  const p1 = byPass(1), p2 = byPass(2), p3 = byPass(3);
  const values1 = Object.fromEntries(Object.entries(p1).map(([k, x]) => [k, x.value]));
  const values2 = Object.fromEntries(Object.entries(p2).map(([k, x]) => [k, x.value]));
  const proven = (field, pass) => results.some((r) => r.field === field && r.pass === pass && r.found);

  const fields = {};
  const summary = { ready: 0, needs_adjudication: 0, quotes_checked: results.length, quotes_dropped: results.filter((r) => !r.found).length };
  for (const f of FIELDS) {
    const a = p1[f], b = p2[f], c = p3[f];
    const rep = {
      pass1: a ? { status: a.status, value: a.value } : null,
      pass2: b ? { status: b.status, value: b.value } : null,
      agree: Boolean(a && b && a.status === b.status && sameValue(a.value, b.value)),
      range_errors: [
        ...(a ? rangeErrors(f, a.value, values1).map((m) => `pass1: ${m}`) : []),
        ...(b ? rangeErrors(f, b.value, values2).map((m) => `pass2: ${m}`) : []),
      ],
      unproven: [],
      dropped_quotes: results.filter((r) => r.field === f && !r.found).map((r) => ({ pass: r.pass, quote: r.quote })),
    };
    for (const [p, x] of [[1, a], [2, b]]) if (x && x.status === "stated" && !proven(f, p)) rep.unproven.push(`pass${p}: stated without a quote found in the source`);
    if (c) {
      rep.pass3 = { status: c.status, value: c.value, range_errors: rangeErrors(f, c.value, values1), proven: c.status !== "stated" || proven(f, 3) };
    }
    rep.ready = rep.agree && rep.range_errors.length === 0 && rep.unproven.length === 0 && !["ambiguous", "conflict"].includes(a?.status);
    rep.next = rep.ready
      ? "write pass-1 value as final"
      : c
        ? (rep.pass3.range_errors.length === 0 && rep.pass3.proven && !["ambiguous", "conflict"].includes(c.status) ? "write pass-3 value as final" : "open a review item")
        : (["ambiguous", "conflict"].includes(a?.status) && rep.agree ? "write as final with that status and open a review item" : "run adjudication (pass 3) for this field");
    if (rep.ready) summary.ready++; else summary.needs_adjudication++;
    fields[f] = rep;
  }
  out({ ok: true, programme_id: programmeId, summary, fields });
}

main().then(closeDb, async (e) => { await closeDb(); die(String(e?.stack || e)); });
