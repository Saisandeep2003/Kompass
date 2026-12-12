import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { config } from "../config";
import { getDb } from "../db/client";
import { courses, documents, profiles } from "../db/schema";
import { AREAS, classifyCourse } from "../domain/areas";
import { DOCUMENT_TYPES } from "../domain/facts";
import { CEFR } from "../domain/matching";
import { HttpError, jsonBody } from "../http/errors";
import { rateLimit, requireUser, type AppEnv } from "../http/middleware";
import { runExtraction } from "../services/extract";
import { getFile, putFile, removeFile, sniffMime } from "../services/storage";
import { getOrCreateProfile } from "../services/workspace";

const TYPES = DOCUMENT_TYPES.map((d) => d.value) as [string, ...string[]];
const publicDoc = <T extends { storageKey: string }>({ storageKey: _k, ...d }: T) => d;

async function own(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Not found");
  const db = await getDb();
  const [doc] = await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.userId, userId))).limit(1);
  if (!doc) throw new HttpError(404, "Not found");
  return doc;
}

export const docs = new Hono<AppEnv>();
docs.use("*", requireUser);

/** POST /api/documents — multipart upload (type + file); validates, stores privately and extracts data. */
docs.post("/", async (c) => {
  const user = c.get("user");
  rateLimit(`upload:${user.id}`, 30, 60 * 60 * 1000);
  const form = await c.req.parseBody().catch(() => {
    throw new HttpError(400, "Expected multipart form data");
  });
  const type = z.enum(TYPES).parse(form.type);
  const file = form.file;
  if (!(file instanceof File)) throw new HttpError(400, "No file attached");
  if (file.size > config.maxUploadMb * 1024 * 1024) throw new HttpError(413, `Files must be ${config.maxUploadMb} MB or smaller`);
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime) throw new HttpError(415, "Only PDF, PNG, JPG or WebP files are accepted");
  const key = await putFile(user.id, mime, buf);
  const db = await getDb();
  const [doc] = await db.insert(documents).values({ userId: user.id, type, fileName: file.name.slice(0, 200) || "document", mimeType: mime, sizeBytes: buf.length, storageKey: key }).returning();
  return c.json({ document: publicDoc(await runExtraction(doc)) }, 201);
});

/** GET /api/documents/:id — streams the original file back to its owner. */
docs.get("/:id", async (c) => {
  const doc = await own(c.get("user").id, c.req.param("id"));
  const data = await getFile(doc.storageKey);
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": doc.mimeType, "Content-Disposition": `inline; filename="${encodeURIComponent(doc.fileName)}"`, "Cache-Control": "private, no-store" },
  });
});

/** POST /api/documents/:id — re-run extraction. */
docs.post("/:id", async (c) => {
  const doc = await own(c.get("user").id, c.req.param("id"));
  return c.json({ document: publicDoc(await runExtraction(doc)) });
});

docs.delete("/:id", async (c) => {
  const doc = await own(c.get("user").id, c.req.param("id"));
  const db = await getDb();
  await db.delete(documents).where(eq(documents.id, doc.id));
  await removeFile(doc.storageKey);
  return c.json({ ok: true });
});

const Num = z.number().finite().nullable().optional();
const Apply = z.object({
  fields: z
    .object({
      ieltsOverall: Num, ieltsListening: Num, ieltsReading: Num, ieltsWriting: Num, ieltsSpeaking: Num,
      toeflTotal: Num, greTotal: Num, gradeValue: Num, gradeMax: Num, gradeMin: Num, totalCredits: Num, degreeYears: Num,
      germanLevel: z.enum(CEFR).nullable().optional(),
      degreeName: z.string().max(120).nullable().optional(),
      university: z.string().max(160).nullable().optional(),
      apsStatus: z.enum(["received"]).nullable().optional(),
    })
    .default({}),
  courses: z
    .array(z.object({ name: z.string().trim().min(1).max(160), credits: z.number().min(0).max(60), grade: z.string().max(12).nullable().optional(), semester: z.number().int().min(1).max(16).nullable().optional(), area: z.enum(AREAS).nullable().optional() }))
    .max(200)
    .default([]),
  courseMode: z.enum(["replace", "append", "skip"]).default("replace"),
});

/** POST /api/documents/:id/apply — writes the user-reviewed extraction into the profile. */
docs.post("/:id/apply", async (c) => {
  const user = c.get("user");
  const doc = await own(user.id, c.req.param("id"));
  const body = Apply.parse(await jsonBody(c));
  const db = await getDb();
  await getOrCreateProfile(user.id);
  const patch: Record<string, unknown> = Object.fromEntries(Object.entries(body.fields).filter(([, v]) => v != null && v !== ""));
  for (const k of ["toeflTotal", "greTotal", "degreeYears"]) if (patch[k] != null) patch[k] = Math.round(patch[k] as number);
  if (Object.keys(patch).length) await db.update(profiles).set({ ...patch, updatedAt: sql`now()` }).where(eq(profiles.userId, user.id));
  if (body.courses.length && body.courseMode !== "skip") {
    await db.transaction(async (tx) => {
      let start = 0;
      if (body.courseMode === "replace") await tx.delete(courses).where(eq(courses.userId, user.id));
      else start = (await tx.select({ id: courses.id }).from(courses).where(eq(courses.userId, user.id))).length;
      await tx.insert(courses).values(body.courses.map((x, i) => ({ userId: user.id, name: x.name, credits: x.credits, grade: x.grade ?? null, semester: x.semester ?? null, area: x.area ?? classifyCourse(x.name), position: start + i })));
    });
  }
  await db.update(documents).set({ status: "applied" }).where(eq(documents.id, doc.id));
  return c.json({ ok: true });
});
