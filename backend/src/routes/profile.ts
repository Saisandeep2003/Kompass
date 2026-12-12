import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { courses, profiles } from "../db/schema";
import { AREAS } from "../domain/areas";
import { CEFR } from "../domain/matching";
import { jsonBody } from "../http/errors";
import { requireUser, type AppEnv } from "../http/middleware";
import { getOrCreateProfile } from "../services/workspace";

const n = (min: number, max: number) => z.number().min(min).max(max).nullable();

const Body = z.object({
  profile: z
    .object({
      degreeCountry: z.string().trim().min(2).max(60),
      degreeName: z.string().trim().max(120),
      degreeField: z.enum(AREAS).nullable(),
      university: z.string().trim().max(160),
      degreeYears: z.number().int().min(2).max(6),
      totalCredits: n(1, 1000),
      creditSystem: z.enum(["proportional", "ects", "us_semester"]),
      gradeValue: n(0, 1000),
      gradeMax: n(0, 1000),
      gradeMin: n(0, 1000),
      ieltsOverall: n(0, 9),
      ieltsListening: n(0, 9),
      ieltsReading: n(0, 9),
      ieltsWriting: n(0, 9),
      ieltsSpeaking: n(0, 9),
      toeflTotal: z.number().int().min(0).max(120).nullable(),
      germanLevel: z.enum(CEFR).nullable(),
      englishMediumDegree: z.boolean(),
      apsStatus: z.enum(["none", "applied", "received"]),
      greTotal: z.number().int().min(260).max(340).nullable(),
      workExperienceMonths: z.number().int().min(0).max(600),
      targetIntake: z.string().trim().max(40),
    })
    .partial(),
  courses: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(160),
        credits: z.number().min(0).max(60),
        grade: z.string().trim().max(12).nullable().optional(),
        area: z.enum(AREAS).nullable().optional(),
        semester: z.number().int().min(1).max(16).nullable().optional(),
      }),
    )
    .max(200)
    .optional(),
});

/** PUT /api/profile — update profile fields and/or replace the course list. */
export const profile = new Hono<AppEnv>();
profile.put("/", requireUser, async (c) => {
  const user = c.get("user");
  const body = Body.parse(await jsonBody(c));
  const db = await getDb();
  await getOrCreateProfile(user.id);
  if (body.profile && Object.keys(body.profile).length) {
    const p = body.profile;
    if (p.gradeMax != null && p.gradeMin != null && p.gradeMin >= p.gradeMax) {
      return c.json({ error: "Minimum pass mark must be lower than the best possible grade" }, 422);
    }
    await db.update(profiles).set({ ...p, updatedAt: sql`now()` }).where(eq(profiles.userId, user.id));
  }
  if (body.courses) {
    await db.transaction(async (tx) => {
      await tx.delete(courses).where(eq(courses.userId, user.id));
      if (body.courses!.length)
        await tx.insert(courses).values(body.courses!.map((c, i) => ({ userId: user.id, name: c.name, credits: c.credits, grade: c.grade ?? null, area: c.area ?? null, semester: c.semester ?? null, position: i })));
    });
  }
  return c.json({ ok: true });
});
