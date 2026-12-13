#!/usr/bin/env node
// Write agent output to the ingest store (Supabase in DB mode, local JSON otherwise).
//
//   node tools/ingest.mjs institution <file.json|->   upsert one institution or an array
//   node tools/ingest.mjs programme   <file.json|->   upsert one programme or an array (prints ids)
//   node tools/ingest.mjs pass        <file.json|->   record one extraction pass (1, 2 or 3) with evidence
//   node tools/ingest.mjs final       <file.json|->   record final values; the tool decides verified / needs_review
//   node tools/ingest.mjs review      <file.json|->   open a review-queue item
//
// File shapes are documented in data-agent/README.md. Every write validates its input first and
// refuses anything that breaks the rules (unknown field, stated value without evidence, ...).
import {
  dbMode, die, out, readJsonArg, q, db, closeDb, localUpsert, localInsert, localRead, localWrite,
  institutionIdBySlug, sourceIdBySha, FIELDS, STATUSES,
} from "./lib.mjs";

const INSTITUTION_TYPES = ["university", "university_of_applied_sciences", "art_music", "theology", "administrative", "other"];
const SPONSORSHIP = ["public", "private", "church"];
const PROGRAMME_STATUS = ["draft", "needs_review", "discontinued", "rejected"]; // "verified" is only set by `final`

const asArray = (x) => (Array.isArray(x) ? x : [x]);
function need(obj, keys, where) {
  for (const k of keys) if (obj[k] === undefined || obj[k] === null || obj[k] === "") die(`${where}: missing "${k}"`);
}

function checkField(f, where, { requireEvidence }) {
  if (!FIELDS.includes(f.field)) die(`${where}: unknown field "${f.field}"`);
  if (!STATUSES.includes(f.status)) die(`${where}: ${f.field}: status must be one of ${STATUSES.join(", ")}`);
  if (f.status === "stated" && (f.value === null || f.value === undefined)) die(`${where}: ${f.field}: "stated" needs a value`);
  if (f.status === "not_stated" && f.value !== null && f.value !== undefined) die(`${where}: ${f.field}: "not_stated" must have value null`);
  const ev = f.evidence ?? [];
  if (requireEvidence && ["stated", "conflict", "ambiguous", "not_applicable"].includes(f.status) && ev.length === 0) {
    die(`${where}: ${f.field}: status "${f.status}" needs at least one evidence item`);
  }
  for (const e of ev) {
    need(e, ["source_sha256", "quote"], `${where}: ${f.field} evidence`);
    if (e.quote.length < 3 || e.quote.length > 400) die(`${where}: ${f.field}: quote must be 3–400 characters`);
  }
}

async function insertEvidence(programmeId, field, extractionId, evidence, client) {
  for (const e of evidence ?? []) {
    const sourceId = await sourceIdBySha(e.source_sha256, client);
    if (!sourceId) die(`evidence for ${field}: no source with sha256 ${e.source_sha256}. Fetch it with fetch-store first.`);
    const row = {
      programme_id: programmeId, field, extraction_id: extractionId, source_id: sourceId,
      locator: e.locator ?? null, quote: e.quote, quote_translation_en: e.quote_translation_en ?? null, quote_found: false,
    };
    if (dbMode()) {
      await client.query(
        `insert into ingest.evidence (programme_id, field, extraction_id, source_id, locator, quote, quote_translation_en)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [row.programme_id, row.field, row.extraction_id, row.source_id, row.locator, row.quote, row.quote_translation_en],
      );
    } else localInsert("evidence", { ...row, source_sha256: e.source_sha256 });
  }
}

// ---------- commands ----------
async function institution(input) {
  const ids = [];
  for (const r of asArray(input)) {
    need(r, ["slug", "name_de", "type", "sponsorship", "federal_state", "website"], "institution");
    if (!INSTITUTION_TYPES.includes(r.type)) die(`institution ${r.slug}: type must be one of ${INSTITUTION_TYPES.join(", ")}`);
    if (!SPONSORSHIP.includes(r.sponsorship)) die(`institution ${r.slug}: sponsorship must be one of ${SPONSORSHIP.join(", ")}`);
    const row = {
      slug: r.slug, name_de: r.name_de, name_en: r.name_en ?? null, type: r.type, sponsorship: r.sponsorship,
      federal_state: r.federal_state, city: r.city ?? null, website: r.website, hochschulkompass_url: r.hochschulkompass_url ?? null,
      status: r.status ?? "active", run_id: r.run_id ?? null, verified_at: r.verified ? new Date().toISOString() : null,
    };
    if (dbMode()) {
      // The university list belongs to the app (public.universities); the agent never copies or edits it.
      // It records only its own status per university, and sends anything new or different to review.
      const [app] = await q("select id, name_de, website from ingest.institutions where slug = $1", [r.slug]);
      if (!app) {
        await q(`insert into ingest.review_queue (reason, details) values ('unknown_institution', $1)`, [JSON.stringify(row)]);
        ids.push({ slug: r.slug, id: null, review: "unknown_institution: not in the app's university list; queued for review, not added" });
        continue;
      }
      await q(
        `insert into ingest.institution_status (university_id, status, hochschulkompass_url, run_id, verified_at)
         values ($1,$2,$3,$4,$5)
         on conflict (university_id) do update set status=excluded.status,
           hochschulkompass_url=coalesce(excluded.hochschulkompass_url, ingest.institution_status.hochschulkompass_url),
           run_id=excluded.run_id, verified_at=coalesce(excluded.verified_at, ingest.institution_status.verified_at), updated_at=now()`,
        [app.id, row.status, row.hochschulkompass_url, row.run_id, row.verified_at],
      );
      const norm = (u) => String(u ?? "").toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
      const differs = [];
      if (row.name_de.trim() !== app.name_de.trim()) differs.push({ field: "name", app: app.name_de, agent: row.name_de });
      if (norm(row.website) !== norm(app.website)) differs.push({ field: "website", app: app.website, agent: row.website });
      if (differs.length) {
        await q(`insert into ingest.review_queue (institution_id, reason, details) values ($1, 'institution_details_differ', $2)`,
          [app.id, JSON.stringify({ slug: r.slug, differs })]);
      }
      ids.push({ slug: r.slug, id: app.id, ...(differs.length ? { review: "institution_details_differ" } : {}) });
    } else ids.push({ slug: r.slug, id: localUpsert("institutions", { ...row, updated_at: new Date().toISOString() }, ["slug"]).id });
  }
  out({ ok: true, institutions: ids });
}

async function programme(input) {
  const ids = [];
  for (const r of asArray(input)) {
    need(r, ["institution_slug", "slug", "name_original", "degree"], "programme");
    if (r.status && !PROGRAMME_STATUS.includes(r.status)) die(`programme ${r.slug}: status must be one of ${PROGRAMME_STATUS.join(", ")} ("verified" is set by the final step)`);
    const instId = await institutionIdBySlug(r.institution_slug);
    if (!instId) die(`programme ${r.slug}: unknown institution "${r.institution_slug}". Record the institution first.`);
    const row = {
      institution_id: instId, slug: r.slug, name_original: r.name_original, name_en: r.name_en ?? null, degree: r.degree,
      kind: r.kind ?? null, languages: r.languages ?? [], duration_semesters: r.duration_semesters ?? null,
      programme_ects: r.programme_ects ?? null, programme_url: r.programme_url ?? null, status: r.status ?? "draft", run_id: r.run_id ?? null,
    };
    if (dbMode()) {
      const res = await q(
        `insert into ingest.programmes (institution_id, slug, name_original, name_en, degree, kind, languages, duration_semesters, programme_ects, programme_url, status, run_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         on conflict (institution_id, slug) do update set name_original=excluded.name_original, name_en=excluded.name_en,
           degree=excluded.degree, kind=excluded.kind, languages=excluded.languages, duration_semesters=excluded.duration_semesters,
           programme_ects=excluded.programme_ects, programme_url=excluded.programme_url,
           status=case when ingest.programmes.status='verified' and excluded.status='draft' then 'verified' else excluded.status end,
           run_id=excluded.run_id, updated_at=now()
         returning id, status`,
        Object.values(row),
      );
      ids.push({ slug: r.slug, id: res[0].id, status: res[0].status });
    } else {
      const s = localUpsert("programmes", { ...row, institution_slug: r.institution_slug, updated_at: new Date().toISOString() }, ["institution_id", "slug"]);
      ids.push({ slug: r.slug, id: s.id, status: s.status });
    }
  }
  out({ ok: true, programmes: ids });
}

async function programmeExists(id) {
  if (dbMode()) return (await q("select 1 from ingest.programmes where id = $1", [id])).length > 0;
  return localRead("programmes").some((p) => p.id === id);
}

async function pass(input) {
  need(input, ["programme_id", "run_id", "pass", "fields"], "pass");
  if (![1, 2, 3].includes(input.pass)) die("pass: pass must be 1, 2 or 3");
  if (!(await programmeExists(input.programme_id))) die(`pass: unknown programme_id ${input.programme_id}`);
  if (input.pass !== 3) {
    const missing = FIELDS.filter((f) => !input.fields.some((x) => x.field === f));
    if (missing.length) die(`pass ${input.pass}: every field must be present (use status "not_stated" when no source states it). Missing: ${missing.join(", ")}`);
  }
  input.fields.forEach((f, i) => checkField(f, `pass ${input.pass} fields[${i}]`, { requireEvidence: true }));

  if (dbMode()) {
    const client = await (await db()).connect();
    try {
      await client.query("begin");
      for (const f of input.fields) {
        const r = await client.query(
          `insert into ingest.extractions (programme_id, field, pass, value, status, note, run_id) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
          [input.programme_id, f.field, input.pass, f.value == null ? null : JSON.stringify(f.value), f.status, f.note ?? null, input.run_id],
        );
        await insertEvidence(input.programme_id, f.field, r.rows[0].id, f.evidence, client);
      }
      await client.query("commit");
    } catch (e) { await client.query("rollback"); throw e; } finally { client.release(); }
  } else {
    for (const f of input.fields) {
      const ex = localInsert("extractions", {
        programme_id: input.programme_id, field: f.field, pass: input.pass, value: f.value ?? null, status: f.status, note: f.note ?? null, run_id: input.run_id,
      });
      await insertEvidence(input.programme_id, f.field, ex.id, f.evidence);
    }
  }
  out({ ok: true, programme_id: input.programme_id, pass: input.pass, fields: input.fields.length, next: "run tools/verify.mjs after both passes" });
}

async function review(input) {
  need(input, ["reason"], "review");
  const row = {
    programme_id: input.programme_id ?? null,
    institution_id: input.institution_slug ? await institutionIdBySlug(input.institution_slug) : null,
    field: input.field ?? null, reason: input.reason, details: input.details ?? null, status: "open",
  };
  if (row.field && !FIELDS.includes(row.field)) die(`review: unknown field ${row.field}`);
  if (dbMode()) {
    const r = await q(
      `insert into ingest.review_queue (programme_id, institution_id, field, reason, details) values ($1,$2,$3,$4,$5) returning id`,
      [row.programme_id, row.institution_id, row.field, row.reason, row.details ? JSON.stringify(row.details) : null],
    );
    out({ ok: true, review_id: r[0].id });
  } else out({ ok: true, review_id: localInsert("review_queue", row).id });
}

// Same rule as the database trigger ingest.assert_verifiable(), applied before writing.
async function verifiable(programmeId) {
  const problems = [];
  let reqs, ev, open;
  if (dbMode()) {
    reqs = await q("select field, status from ingest.requirements where programme_id = $1", [programmeId]);
    ev = await q("select field from ingest.evidence where programme_id = $1 and quote_found", [programmeId]);
    open = await q("select field, reason from ingest.review_queue where programme_id = $1 and status = 'open'", [programmeId]);
  } else {
    reqs = localRead("requirements").filter((r) => r.programme_id === programmeId);
    ev = localRead("evidence").filter((e) => e.programme_id === programmeId && e.quote_found);
    open = localRead("review_queue").filter((r) => r.programme_id === programmeId && r.status === "open");
  }
  const proven = new Set(ev.map((e) => e.field));
  for (const f of FIELDS) {
    const r = reqs.find((x) => x.field === f);
    if (!r) problems.push(`${f}: missing`);
    else if (["ambiguous", "conflict"].includes(r.status)) problems.push(`${f}: ${r.status}`);
    else if (r.status === "stated" && !proven.has(f)) problems.push(`${f}: no evidence passed the quote check`);
  }
  for (const o of open) problems.push(`open review item: ${o.field ?? "programme"} (${o.reason})`);
  return problems;
}

async function final(input) {
  need(input, ["programme_id", "run_id", "fields"], "final");
  if (!(await programmeExists(input.programme_id))) die(`final: unknown programme_id ${input.programme_id}`);
  input.fields.forEach((f, i) => checkField(f, `final fields[${i}]`, { requireEvidence: false }));
  const now = new Date().toISOString();
  const nextCheck = input.next_check_at ?? new Date(Date.now() + 180 * 86400_000).toISOString();

  if (dbMode()) {
    const client = await (await db()).connect();
    try {
      await client.query("begin");
      for (const f of input.fields) {
        await client.query(
          `insert into ingest.requirements (programme_id, field, value, status, note, verified_at, run_id) values ($1,$2,$3,$4,$5,$6,$7)
           on conflict (programme_id, field) do update set value=excluded.value, status=excluded.status, note=excluded.note,
             verified_at=excluded.verified_at, run_id=excluded.run_id`,
          [input.programme_id, f.field, f.value == null ? null : JSON.stringify(f.value), f.status, f.note ?? null, now, input.run_id],
        );
        if (f.evidence?.length) await insertEvidence(input.programme_id, f.field, null, f.evidence, client);
      }
      await client.query("commit");
    } catch (e) { await client.query("rollback"); throw e; } finally { client.release(); }
  } else {
    for (const f of input.fields) {
      localUpsert("requirements", {
        programme_id: input.programme_id, field: f.field, value: f.value ?? null, status: f.status, note: f.note ?? null, verified_at: now, run_id: input.run_id,
      }, ["programme_id", "field"]);
      if (f.evidence?.length) await insertEvidence(input.programme_id, f.field, null, f.evidence);
    }
  }

  const problems = await verifiable(input.programme_id);
  const status = problems.length === 0 ? "verified" : "needs_review";
  const confidence = status === "verified" ? (input.confidence ?? "medium") : "low";
  if (dbMode()) {
    await q(
      `update ingest.programmes set status=$2, confidence=$3, verified_at=case when $2='verified' then now() else verified_at end,
         next_check_at=$4, run_id=$5, updated_at=now() where id=$1`,
      [input.programme_id, status, confidence, nextCheck, input.run_id],
    );
  } else {
    const rows = localRead("programmes");
    const p = rows.find((r) => r.id === input.programme_id);
    Object.assign(p, { status, confidence, next_check_at: nextCheck, run_id: input.run_id, updated_at: now, ...(status === "verified" ? { verified_at: now } : {}) });
    localWrite("programmes", rows);
  }
  out({ ok: true, programme_id: input.programme_id, status, confidence, problems });
}

const [cmd, file] = process.argv.slice(2);
const commands = { institution, programme, pass, final, review };
if (!commands[cmd]) die(`usage: ingest.mjs <${Object.keys(commands).join("|")}> <file.json|->`, 2);
commands[cmd](readJsonArg(file)).then(closeDb, async (e) => { await closeDb(); die(String(e?.message || e)); });
