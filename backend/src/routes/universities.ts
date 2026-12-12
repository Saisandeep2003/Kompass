import { asc, count, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { programs, universities } from "../db/schema";
import { HttpError } from "../http/errors";

/** Public catalogue: university directory, one university, and headline counts. */
export const unis = new Hono();

unis.get("/", async (c) => {
  const db = await getDb();
  const rows = await db.select().from(universities).orderBy(asc(universities.englishName));
  return c.json({ universities: rows });
});

unis.get("/stats", async (c) => {
  const db = await getDb();
  const [u] = await db.select({ n: count() }).from(universities);
  const [p] = await db.select({ n: count() }).from(programs);
  const [s] = await db.select({ n: sql<number>`count(distinct ${universities.stateCode})::int` }).from(universities);
  return c.json({ universities: u.n, programs: p.n, states: s.n });
});

unis.get("/:slug", async (c) => {
  const db = await getDb();
  const [u] = await db.select().from(universities).where(eq(universities.slug, c.req.param("slug"))).limit(1);
  if (!u) throw new HttpError(404, "University not found");
  return c.json({ university: u });
});
