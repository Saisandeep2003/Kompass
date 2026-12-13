import { eq, sql } from "drizzle-orm";
import type { DB } from "../db/client";
import { programs, universities } from "../db/schema";
import { type Area, classifyCourse } from "../domain/areas";
import { CEFR, type Cefr, type ProgramRequirements } from "../domain/matching";

/**
 * Promotion: copies programmes the data agent has fully verified (Supabase `ingest` schema,
 * view `ingest.v_verified_programmes`) into the app's `programs` table, which the matching
 * engine reads. Only `stated` values are used; anything not stated stays empty rather than guessed.
 */

type FieldStatus = "stated" | "not_stated" | "not_applicable" | "ambiguous" | "conflict";

/** One row of ingest.v_verified_programmes (only the columns used here). */
export interface IngestRow {
  id: string;
  institution_slug: string;
  name_original: string;
  name_en: string | null;
  degree: string;
  languages: string[] | null;
  duration_semesters: number | null;
  programme_url: string | null;
  verified_at: string | Date | null;
  requirements: Record<string, { value: unknown; status: FieldStatus }>;
}

export type PromotedProgram = Omit<typeof programs.$inferInsert, "universityId" | "url"> & { url: string | null };

const FIELD_LABELS: Record<string, string> = {
  language_of_instruction: "Language of instruction",
  intakes: "Intakes",
  degree_required: "Required bachelor's degree",
  min_ects_total: "Minimum total ECTS",
  ects_by_area: "Subject-area ECTS",
  min_grade: "Minimum grade",
  english_requirement: "English requirement",
  german_requirement: "German requirement",
  standardized_tests: "GRE / GMAT",
  aptitude_procedure: "Aptitude procedure",
  admission_restricted: "Admission restriction",
  work_experience: "Work experience",
  documents_required: "Required documents",
  application_portal: "Application route",
  vpd_required: "VPD",
  aps_required: "APS",
  deadlines: "Non-EU deadlines",
  tuition_non_eu: "Non-EU tuition",
  semester_contribution: "Semester contribution",
};

// German subject names the English-oriented course classifier does not catch.
const GERMAN_AREAS: Array<[RegExp, Area]> = [
  [/informatik/i, "computer_science"],
  [/elektrotechnik|elektronik|nachrichtentechnik/i, "electrical"],
  [/maschinenbau|fertigung|produktionstechnik/i, "mechanical"],
  [/physik/i, "physics"],
  [/bauingenieur|umweltingenieur/i, "civil"],
  [/werkstoff/i, "materials"],
  [/volkswirtschaft/i, "economics"],
  [/betriebswirtschaft|wirtschaftswissenschaft/i, "business"],
];

/** Maps a subject name from a regulation ("Mathematics", "Informatik") to a Kompass area, or null. */
export function toArea(subject: unknown): Area | null {
  if (typeof subject !== "string" || !subject.trim()) return null;
  for (const [re, area] of GERMAN_AREAS) if (re.test(subject)) return area;
  const a = classifyCourse(subject);
  return a === "other" || a === "project" || a === "humanities" ? null : a;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Turns one verified ingest programme into `programs` column values. Pure: no I/O. */
export function mapIngestProgramme(row: IngestRow): PromotedProgram {
  const stated = (field: string): unknown => (row.requirements?.[field]?.status === "stated" ? row.requirements[field].value : null);

  // Subject-area minimums: keep the highest requirement per area.
  const areaMax = new Map<Area, number>();
  for (const item of Array.isArray(stated("ects_by_area")) ? (stated("ects_by_area") as unknown[]) : []) {
    const o = obj(item);
    const area = toArea(o.area);
    const ects = num(o.min_ects);
    if (area && ects != null && ects > 0) areaMax.set(area, Math.max(areaMax.get(area) ?? 0, ects));
  }

  const degreeReq = obj(stated("degree_required"));
  const relatedFields = [...new Set((Array.isArray(degreeReq.subjects) ? degreeReq.subjects : []).map(toArea).filter((a): a is Area => a != null))];

  const english = obj(stated("english_requirement"));
  const ielts = obj(english.ielts);
  const toefl = obj(english.toefl_ibt);
  const germanCefr = obj(stated("german_requirement")).cefr;
  const gre = obj(obj(stated("standardized_tests")).gre);
  const work = obj(stated("work_experience"));

  const requirements: ProgramRequirements = {
    minTotalEcts: num(obj(stated("min_ects_total")).ects) ?? 180,
    areaMinimums: [...areaMax].map(([area, ects]) => ({ area, ects })),
    maxGermanGrade: num(obj(stated("min_grade")).german_grade),
    competitiveGrade: null,
    minIelts: num(ielts.overall),
    minIeltsBand: num(ielts.min_band),
    minToefl: num(toefl.overall),
    minGerman: (CEFR as readonly string[]).includes(germanCefr as string) ? (germanCefr as Cefr) : null,
    greRequired: gre.required === true,
    minWorkMonths: work.required === true ? (num(work.months) ?? 0) : 0,
    relatedFields,
    acceptsMoi: false,
  };

  // Language: prefer the stated requirement, else the programme's own language list.
  const langs = new Set((Array.isArray(obj(stated("language_of_instruction")).languages) ? (obj(stated("language_of_instruction")).languages as string[]) : (row.languages ?? [])).map((l) => String(l).toLowerCase()));
  // The matching engine treats any "German" in `language` as needing German proficiency, so a programme
  // that can be completed fully in English is "English" unless a German level is stated as required.
  const language = !langs.has("en") && langs.has("de") ? "German" : langs.has("en") && requirements.minGerman ? "English/German" : "English";

  const intakesV = obj(stated("intakes"));
  const intakes = intakesV.winter && intakesV.summer ? "Winter & Summer" : intakesV.summer ? "Summer" : intakesV.winter ? "Winter" : "See official page";

  const deadlineRows = (Array.isArray(stated("deadlines")) ? (stated("deadlines") as unknown[]) : [])
    .map(obj)
    .filter((d) => d.applicant_group === "non_eu" || d.applicant_group === "all" || d.applicant_group == null)
    .map((d) => `${d.date}${d.cycle ? ` (${d.cycle})` : d.intake ? ` (${d.intake})` : ""}`);
  const deadlineNonEu = deadlineRows.length ? deadlineRows.join(" · ") : "See official page";

  const name = (row.name_en || row.name_original).trim();
  const verifiedAt = row.verified_at ? new Date(row.verified_at) : null;

  return {
    name,
    degree: row.degree,
    field: relatedFields[0] ?? toArea(name) ?? "other",
    language,
    semesters: row.duration_semesters ?? 4,
    intakes,
    deadlineNonEu,
    tuitionPerSemester: Math.round(num(obj(stated("tuition_non_eu")).eur_per_semester) ?? 0),
    url: row.programme_url,
    verified: Object.entries(row.requirements ?? {})
      .filter(([, v]) => v?.status === "stated")
      .map(([f]) => FIELD_LABELS[f] ?? f),
    requirements,
    source: "agent",
    ingestProgrammeId: row.id,
    verifiedAt,
  };
}

export interface PromoteResult {
  promoted: number;
  skipped: { programme: string; reason: string }[];
}

const normDegree = (d: string) => d.toLowerCase().replace(/[^a-z]/g, "");
const normName = (n: string) =>
  n.toLowerCase().replace(/\s*\((m|ma|msc|meng|mba|llm|med|mfa|mmus|master)[^)]*\)\s*$/i, "").replace(/\s+/g, " ").trim();

/** True when an existing `programs` row is the same programme as a promoted one (same degree, same name). */
export function sameProgramme(a: { name: string; degree: string }, b: { name: string; degree: string }): boolean {
  return normDegree(a.degree) === normDegree(b.degree) && normName(a.name) === normName(b.name);
}

/**
 * Upserts every verified ingest programme into `programs`. Matches an existing row by
 * ingest id first, then by university + name (so a curated seed row is taken over, not
 * duplicated). Never deletes. Needs the `ingest` schema in the same database (Supabase).
 */
export async function promoteVerified(db: DB): Promise<PromoteResult> {
  const res = await db.execute(sql`select * from ingest.v_verified_programmes`);
  const rows = (res as unknown as { rows: IngestRow[] }).rows;
  const unis = new Map((await db.select({ id: universities.id, slug: universities.slug, admissionUrl: universities.admissionUrl }).from(universities)).map((u) => [u.slug, u]));
  const out: PromoteResult = { promoted: 0, skipped: [] };

  for (const row of rows) {
    const uni = unis.get(row.institution_slug);
    if (!uni) {
      out.skipped.push({ programme: row.name_en || row.name_original, reason: `unknown university slug "${row.institution_slug}"` });
      continue;
    }
    const mapped = mapIngestProgramme(row);
    const values = { ...mapped, universityId: uni.id, url: mapped.url || uni.admissionUrl };
    await db.transaction(async (tx) => {
      const [byIngest] = await tx.select({ id: programs.id }).from(programs).where(eq(programs.ingestProgrammeId, row.id)).limit(1);
      // Same university, same degree, same name ignoring case, spacing and a trailing "(M.Sc.)":
      // a hand-written seed row is taken over instead of getting a near-duplicate next to it.
      const [byName] = byIngest
        ? []
        : (await tx.select({ id: programs.id, name: programs.name, degree: programs.degree }).from(programs).where(eq(programs.universityId, uni.id)))
            .filter((p) => sameProgramme(p, values));
      const existing = byIngest ?? byName;
      if (existing) await tx.update(programs).set({ ...values, updatedAt: sql`now()` }).where(eq(programs.id, existing.id));
      else await tx.insert(programs).values(values);
    });
    out.promoted++;
  }
  return out;
}
