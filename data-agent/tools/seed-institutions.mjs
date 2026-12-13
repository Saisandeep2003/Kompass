#!/usr/bin/env node
// Give the agent its list of universities.
// - Postgres mode (DATABASE_URL set): nothing is copied. The agent reads the app's own table
//   public.universities (through the view ingest.institutions). This only checks that the list is there;
//   if it is empty, run the app migrations first: cd backend && npm run db:migrate
// - Local mode (no database): copies ../backend/data/universities.json into the local store.
//
//   node tools/seed-institutions.mjs [path/to/universities.json]
//
// The agent still checks each institution's details during `programmes` runs. This only gives it a starting list.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dbMode, q, closeDb } from "./lib.mjs";

if (dbMode()) {
  let n = 0;
  try {
    n = (await q("select count(*)::int n from ingest.institutions"))[0].n;
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: `cannot read the app's universities (${e.message}). Run: cd backend && npm run db:migrate, then apply supabase/0001-0003.` }));
    process.exitCode = 2;
  }
  await closeDb();
  if (process.exitCode) process.exit();
  if (!n) { console.error(JSON.stringify({ ok: false, error: "public.universities is empty. Run: cd backend && npm run db:migrate" })); process.exit(2); }
  if (process.argv[2]) console.error("note: in Postgres mode the file argument is ignored; universities come from the app's table.");
  console.log(JSON.stringify({ ok: true, universities: n, source: "public.universities (shared with the app, not copied)",
    example_next_step: "node tools/work-unit.mjs new programmes --institution technical-university-of-munich --language en" }, null, 2));
  process.exit(0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? path.resolve(here, "../../backend/data/universities.json");
if (!fs.existsSync(file)) {
  console.error(JSON.stringify({ ok: false, error: `not found: ${file}. Pass the path to universities.json.` }));
  process.exit(2);
}

const TYPE = {
  "University": "university",
  "Technical University": "university",
  "University of Applied Sciences": "university_of_applied_sciences",
  "Art & Music": "art_music",
  "Specialised University": "other",
};
const SPONSOR = { public: "public", private: "private", church: "church" };

const rows = JSON.parse(fs.readFileSync(file, "utf8")).map((u) => ({
  slug: u.slug,
  name_de: u.name,
  name_en: u.englishName || null,
  type: TYPE[u.type] ?? "other",
  sponsorship: SPONSOR[String(u.sponsor).toLowerCase()] ?? "public",
  federal_state: u.state,
  city: u.city || null,
  website: u.website,
}));

const r = spawnSync(process.execPath, [path.join(here, "ingest.mjs"), "institution", "-"], {
  input: JSON.stringify(rows),
  encoding: "utf8",
});
if (r.status !== 0) {
  process.stderr.write(r.stderr || r.stdout);
  process.exit(r.status ?? 1);
}
console.log(JSON.stringify({ ok: true, seeded: rows.length, example_next_step: `node tools/work-unit.mjs new programmes --institution ${rows[0].slug} --language en` }, null, 2));
