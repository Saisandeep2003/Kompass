import { eq, sql } from "drizzle-orm";
import universitiesJson from "../../data/universities.json";
import { PROGRAMS } from "../../data/programs";
import type { DB } from "./client";
import { programs, universities } from "./schema";

type UniJson = (typeof universitiesJson)[number];

/**
 * Idempotent upsert of the university directory and program catalogue.
 * Editorial fields that admins may change later in Notion (admission URL, link status,
 * notes) are only overwritten when `overwrite` is true.
 */
export async function seedCatalog(db: DB, { overwrite = false } = {}) {
  const unis = universitiesJson as UniJson[];
  for (const u of unis) {
    const values = {
      slug: u.slug,
      name: u.name,
      englishName: u.englishName,
      city: u.city,
      state: u.state,
      stateCode: u.stateCode,
      type: u.type,
      sponsor: u.sponsor,
      website: u.website,
      admissionUrl: u.admissionUrl,
      linkStatus: u.linkStatus,
      applicationRoute: u.applicationRoute,
      tuitionNonEu: u.tuitionNonEu,
      notes: u.notes,
      lastVerified: u.lastVerified,
    };
    const set = overwrite
      ? { ...values, updatedAt: sql`now()` }
      : { name: values.name, englishName: values.englishName, city: values.city, state: values.state, stateCode: values.stateCode, type: values.type, sponsor: values.sponsor, website: values.website, tuitionNonEu: values.tuitionNonEu };
    await db.insert(universities).values(values).onConflictDoUpdate({ target: universities.slug, set });
  }

  const idBySlug = new Map((await db.select({ id: universities.id, slug: universities.slug }).from(universities)).map((r) => [r.slug, r.id]));
  for (const p of PROGRAMS) {
    const universityId = idBySlug.get(p.uniSlug);
    if (!universityId) throw new Error(`Program "${p.name}" references unknown university slug "${p.uniSlug}"`);
    const values = {
      universityId,
      name: p.name,
      degree: p.degree,
      field: p.field,
      language: p.language,
      semesters: p.semesters,
      intakes: p.intakes,
      deadlineNonEu: p.deadlineNonEu,
      tuitionPerSemester: p.tuitionPerSemester,
      url: p.url,
      verified: p.verified,
      requirements: p.requirements,
    };
    await db
      .insert(programs)
      .values(values)
      .onConflictDoUpdate({ target: [programs.universityId, programs.name], set: { ...values, updatedAt: sql`now()` } });
  }
  return { universities: unis.length, programs: PROGRAMS.length };
}

export async function universityBySlug(db: DB, slug: string) {
  const [u] = await db.select().from(universities).where(eq(universities.slug, slug)).limit(1);
  return u ?? null;
}
