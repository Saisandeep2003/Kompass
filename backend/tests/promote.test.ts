import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { mapIngestProgramme, sameProgramme, toArea, type IngestRow } from "../src/services/promote";

process.env.PGLITE_DIR = "memory://";
process.env.NODE_ENV = "test";

const s = (value: unknown) => ({ value, status: "stated" as const });
const none = { value: null, status: "not_stated" as const };

function row(over: Partial<IngestRow> = {}): IngestRow {
  return {
    id: randomUUID(),
    institution_slug: "technical-university-of-munich",
    name_original: "Informatik",
    name_en: "Informatics",
    degree: "M.Sc.",
    languages: ["en"],
    duration_semesters: 4,
    programme_url: "https://example.edu/informatics",
    verified_at: "2027-01-10T00:00:00Z",
    requirements: {
      min_ects_total: s({ ects: 210 }),
      ects_by_area: s([
        { area: "Mathematik", min_ects: 18, wording: "…" },
        { area: "Computer Science", min_ects: 60, wording: "…" },
        { area: "Informatik", min_ects: 40, wording: "…" },
      ]),
      degree_required: s({ level: "bachelor", subjects: ["Informatik", "related"] }),
      min_grade: s({ german_grade: 2.5 }),
      english_requirement: s({ ielts: { overall: 6.5, min_band: 6 }, toefl_ibt: { overall: 88 } }),
      german_requirement: { value: null, status: "not_applicable" },
      standardized_tests: s({ gre: { required: true } }),
      work_experience: s({ required: false, months: 0 }),
      intakes: s({ winter: true, summer: true }),
      deadlines: s([
        { intake: "winter", applicant_group: "non_eu", date: "2027-05-31", cycle: "WiSe 2027/28" },
        { intake: "winter", applicant_group: "eu", date: "2027-07-15", cycle: "WiSe 2027/28" },
      ]),
      tuition_non_eu: s({ eur_per_semester: 6000 }),
      aps_required: none,
    },
    ...over,
  };
}

describe("mapIngestProgramme", () => {
  it("maps stated requirements onto the matching model", () => {
    const m = mapIngestProgramme(row());
    expect(m.name).toBe("Informatics");
    expect(m.requirements.minTotalEcts).toBe(210);
    expect(m.requirements.areaMinimums).toEqual([
      { area: "mathematics", ects: 18 },
      { area: "computer_science", ects: 60 }, // highest of the two CS rows
    ]);
    expect(m.requirements.relatedFields).toEqual(["computer_science"]);
    expect(m.requirements.maxGermanGrade).toBe(2.5);
    expect(m.requirements.minIelts).toBe(6.5);
    expect(m.requirements.minIeltsBand).toBe(6);
    expect(m.requirements.minToefl).toBe(88);
    expect(m.requirements.minGerman).toBeNull();
    expect(m.requirements.greRequired).toBe(true);
    expect(m.requirements.minWorkMonths).toBe(0);
    expect(m.intakes).toBe("Winter & Summer");
    expect(m.deadlineNonEu).toBe("2027-05-31 (WiSe 2027/28)");
    expect(m.tuitionPerSemester).toBe(6000);
    expect(m.field).toBe("computer_science");
    expect(m.source).toBe("agent");
    expect(m.verified).toContain("Minimum total ECTS");
    expect(m.verified).not.toContain("APS");
  });

  it("never invents values that are not stated", () => {
    const m = mapIngestProgramme(row({ requirements: { min_ects_total: none, english_requirement: { value: { ielts: { overall: 7 } }, status: "ambiguous" } } }));
    expect(m.requirements.minTotalEcts).toBe(180);
    expect(m.requirements.minIelts).toBeNull();
    expect(m.requirements.areaMinimums).toEqual([]);
    expect(m.deadlineNonEu).toBe("See official page");
    expect(m.intakes).toBe("See official page");
    expect(m.verified).toEqual([]);
  });

  it("keeps English-or-German programmes English unless German is required", () => {
    const either = mapIngestProgramme(row({ languages: ["en", "de"], requirements: { language_of_instruction: s({ languages: ["en", "de"], share: "partial" }) } }));
    expect(either.language).toBe("English");
    const both = mapIngestProgramme(row({ languages: ["en", "de"], requirements: { german_requirement: s({ cefr: "B2" }) } }));
    expect(both.language).toBe("English/German");
    expect(mapIngestProgramme(row({ languages: ["de"], requirements: {} })).language).toBe("German");
  });

  it("classifies German and English subject names", () => {
    expect(toArea("Elektrotechnik")).toBe("electrical");
    expect(toArea("Mathematics")).toBe("mathematics");
    expect(toArea("related")).toBeNull();
  });
});

describe("sameProgramme", () => {
  it("matches names that differ only in case, spacing or a trailing degree, never across degrees", () => {
    expect(sameProgramme({ name: "Informatics", degree: "M.Sc." }, { name: "informatics  (M.Sc.)", degree: "MSc" })).toBe(true);
    expect(sameProgramme({ name: "Management", degree: "M.Sc." }, { name: "Management", degree: "MBA" })).toBe(false);
    expect(sameProgramme({ name: "Informatics: Games Engineering", degree: "M.Sc." }, { name: "Informatics", degree: "M.Sc." })).toBe(false);
  });
});

describe("promoteVerified", () => {
  // Stand-in for Supabase's ingest.v_verified_programmes view, with the same columns the service reads.
  beforeAll(async () => {
    const { getDb } = await import("../src/db/client");
    const db = await getDb();
    await db.execute(sql`create schema if not exists ingest`);
    await db.execute(sql`create table ingest.v_verified_programmes (id uuid, institution_slug text, name_original text, name_en text, degree text, languages text[], duration_semesters int, programme_url text, verified_at timestamptz, requirements jsonb)`);
  });

  async function insert(r: IngestRow) {
    const { getDb } = await import("../src/db/client");
    const db = await getDb();
    await db.execute(
      sql`insert into ingest.v_verified_programmes values (${r.id}, ${r.institution_slug}, ${r.name_original}, ${r.name_en}, ${r.degree}, ${`{${(r.languages ?? []).join(",")}}`}, ${r.duration_semesters}, ${r.programme_url}, ${r.verified_at}, ${JSON.stringify(r.requirements)}::jsonb)`,
    );
  }

  it("takes over the matching seed row, adds new ones, skips unknown universities and is idempotent", async () => {
    const { getDb } = await import("../src/db/client");
    const { promoteVerified } = await import("../src/services/promote");
    const db = await getDb();
    const count = async () => ((await db.execute(sql`select count(*)::int as n from programs`)) as unknown as { rows: { n: number }[] }).rows[0].n;
    const before = await count();

    await insert(row()); // same university + name as the seeded "Informatics" at TUM
    await insert(row({ name_en: "Agent-Only Programme", name_original: "Agent-Only Programme" }));
    await insert(row({ institution_slug: "no-such-university" }));

    const r1 = await promoteVerified(db);
    expect(r1.promoted).toBe(2);
    expect(r1.skipped).toHaveLength(1);
    expect(await count()).toBe(before + 1);

    const informatics = ((await db.execute(sql`select source, requirements from programs p join universities u on u.id = p.university_id where u.slug = 'technical-university-of-munich' and p.name = 'Informatics'`)) as unknown as { rows: { source: string; requirements: { minTotalEcts: number } }[] }).rows;
    expect(informatics).toHaveLength(1);
    expect(informatics[0].source).toBe("agent");
    expect(informatics[0].requirements.minTotalEcts).toBe(210);

    const r2 = await promoteVerified(db);
    expect(r2.promoted).toBe(2);
    expect(await count()).toBe(before + 1);
  });
});
