import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { getDb } from "../db/client";
import { applications, programs } from "../db/schema";
import { HttpError, jsonBody } from "../http/errors";
import { requireUser, type AppEnv } from "../http/middleware";

const Add = z.object({ programId: z.uuid() });
const Patch = z.object({
  stage: z.enum(["shortlisted", "preparing", "submitted", "admitted", "rejected"]).optional(),
  notes: z.string().max(4000).optional(),
  checklist: z.record(z.string().max(40), z.boolean()).optional(),
});

/** Shortlist / application tracker: POST adds a program, PATCH moves stage or ticks the checklist, DELETE removes. */
export const apps = new Hono<AppEnv>();
apps.use("*", requireUser);

apps.post("/", async (c) => {
  const { programId } = Add.parse(await jsonBody(c));
  const db = await getDb();
  const [p] = await db.select({ id: programs.id }).from(programs).where(eq(programs.id, programId)).limit(1);
  if (!p) throw new HttpError(404, "Program not found");
  const [row] = await db.insert(applications).values({ userId: c.get("user").id, programId }).onConflictDoNothing().returning();
  return c.json({ application: row ?? null }, 201);
});

apps.patch("/:id", async (c) => {
  const id = z.uuid().parse(c.req.param("id"));
  const body = Patch.parse(await jsonBody(c));
  const db = await getDb();
  const [row] = await db.update(applications).set({ ...body, updatedAt: sql`now()` }).where(and(eq(applications.id, id), eq(applications.userId, c.get("user").id))).returning();
  if (!row) throw new HttpError(404, "Not found");
  return c.json({ application: row });
});

apps.delete("/:id", async (c) => {
  const id = z.uuid().parse(c.req.param("id"));
  const db = await getDb();
  await db.delete(applications).where(and(eq(applications.id, id), eq(applications.userId, c.get("user").id)));
  return c.json({ ok: true });
});
