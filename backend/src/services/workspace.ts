import { asc, eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { applications, chatMessages, courses, documents, profiles, programs, universities, type Profile, type Program, type University } from "../db/schema";
import { areaEcts, germanGrade, totalEcts } from "../domain/academics";
import { isArea } from "../domain/areas";
import { aggregateGaps, nextActions } from "../domain/insights";
import { CEFR, evaluate, needsAps, profileCompleteness, rankMatches, type ApplicantProfile, type Cefr, type MatchResult } from "../domain/matching";
import { aiEnabled } from "./ai";
import { notionConfigured } from "./notion";

export async function getOrCreateProfile(userId: string): Promise<Profile> {
  const db = await getDb();
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (p) return p;
  const [created] = await db.insert(profiles).values({ userId }).onConflictDoNothing().returning();
  if (created) return created;
  const [again] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return again!;
}

/** Maps DB rows to the pure applicant model used by the matching engine. */
export function toApplicant(p: Profile, cs: { name: string; credits: number; grade: string | null; area: string | null; semester: number | null }[]): ApplicantProfile {
  const bands = [p.ieltsListening, p.ieltsReading, p.ieltsWriting, p.ieltsSpeaking].filter((b): b is number => b != null);
  return {
    degreeCountry: p.degreeCountry,
    degreeName: p.degreeName,
    degreeField: isArea(p.degreeField) ? p.degreeField : null,
    degreeYears: p.degreeYears,
    totalCredits: p.totalCredits,
    creditSystem: p.creditSystem,
    gradeValue: p.gradeValue,
    gradeMax: p.gradeMax,
    gradeMin: p.gradeMin,
    courses: cs.map((c) => ({ name: c.name, credits: c.credits, grade: c.grade, area: isArea(c.area) ? c.area : null, semester: c.semester })),
    ieltsOverall: p.ieltsOverall,
    ieltsMinBand: bands.length === 4 ? Math.min(...bands) : null,
    toeflTotal: p.toeflTotal,
    germanLevel: (CEFR as readonly string[]).includes(p.germanLevel ?? "") ? (p.germanLevel as Cefr) : null,
    englishMediumDegree: p.englishMediumDegree,
    apsStatus: p.apsStatus,
    greTotal: p.greTotal,
    workExperienceMonths: p.workExperienceMonths,
  };
}

export type ProgramWithUni = Program & { university: University };
export type MatchRow = MatchResult & { program: ProgramWithUni };

// The catalogue changes only on seed/sync, so cache it briefly in memory.
let catalogCache: { at: number; rows: ProgramWithUni[] } | null = null;
export async function loadCatalog(): Promise<ProgramWithUni[]> {
  if (catalogCache && Date.now() - catalogCache.at < 60_000) return catalogCache.rows;
  const db = await getDb();
  const rows = await db.select().from(programs).innerJoin(universities, eq(programs.universityId, universities.id)).orderBy(asc(universities.englishName), asc(programs.name));
  const out = rows.map((r) => ({ ...r.programs, university: r.universities }));
  catalogCache = { at: Date.now(), rows: out };
  return out;
}
export const invalidateCatalog = () => void (catalogCache = null);

/** Everything the frontend tabs need about the signed-in user, in one response. */
export async function loadWorkspace(userId: string) {
  const db = await getDb();
  const profile = await getOrCreateProfile(userId);
  const courseRows = await db.select().from(courses).where(eq(courses.userId, userId)).orderBy(asc(courses.position));
  const docs = await db.select().from(documents).where(eq(documents.userId, userId)).orderBy(asc(documents.createdAt));
  const apps = await db.select().from(applications).where(eq(applications.userId, userId));
  const applicant = toApplicant(profile, courseRows);
  const catalog = await loadCatalog();
  const matches: MatchRow[] = rankMatches(
    catalog.map((program) => ({ ...evaluate(applicant, { id: program.id, requirements: program.requirements, language: program.language, tuitionPerSemester: program.tuitionPerSemester }), program })),
  );
  const completeness = profileCompleteness(applicant, docs.map((d) => d.type));
  const gaps = aggregateGaps(matches);
  return {
    profile,
    courses: courseRows,
    documents: docs.map(({ storageKey: _key, ...d }) => d),
    applications: apps,
    applicant,
    matches,
    totals: { ects: totalEcts(applicant), areas: areaEcts(applicant), germanGrade: germanGrade(applicant.gradeValue, applicant.gradeMax, applicant.gradeMin) },
    completeness,
    insights: {
      gaps,
      actions: nextActions({ completeness, gaps, shortlisted: apps.length, apsNeeded: needsAps(profile.degreeCountry), apsStatus: profile.apsStatus }),
    },
    features: { ai: aiEnabled(), notion: notionConfigured() },
  };
}

export type Workspace = Awaited<ReturnType<typeof loadWorkspace>>;

export async function chatHistory(userId: string, limit = 200) {
  const db = await getDb();
  const rows = await db.select().from(chatMessages).where(eq(chatMessages.userId, userId)).orderBy(asc(chatMessages.createdAt)).limit(limit);
  return rows.map((r) => ({ id: r.id, role: r.role, content: r.content }));
}
