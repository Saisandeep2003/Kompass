#!/usr/bin/env node
// Seed the ingest store with the 213 universities already in the Kompass project.
// Reads ../backend/data/universities.json directly. The Kompass app does NOT need to be running.
//
//   node tools/seed-institutions.mjs [path/to/universities.json]
//
// The agent still checks each institution's details during `programmes` runs. This only gives it a starting list.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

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
