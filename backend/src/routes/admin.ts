import { asc, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { getDb } from "../db/client";
import { universities } from "../db/schema";
import { jsonBody } from "../http/errors";
import { requireAdmin, requireUser, type AppEnv } from "../http/middleware";
import { notionConfigured, syncNotion } from "../services/notion";
import { checkMany } from "../services/portals";
import { promoteVerified } from "../services/promote";
import { invalidateCatalog } from "../services/workspace";

const Action = z.object({
  action: z.enum(["check", "notion", "promote"]),
  slugs: z.array(z.string().max(120)).max(250).optional(),
  notionMode: z.enum(["push", "pull", "both"]).default("both"),
});

/** Admin only: portal-monitor overview, run admission-page checks, run the Notion sync, promote agent-verified programmes. */
export const admin = new Hono<AppEnv>();
admin.use("*", requireUser, requireAdmin);

admin.get("/portals", async (c) => {
  const db = await getDb();
  const rows = await db.select().from(universities).orderBy(asc(universities.englishName));
  return c.json({ universities: rows, notion: notionConfigured() });
});

admin.post("/portals", async (c) => {
  const body = Action.parse(await jsonBody(c));
  const db = await getDb();
  if (body.action === "notion") {
    if (!notionConfigured()) return c.json({ error: "Notion is not configured (NOTION_TOKEN, NOTION_DATA_SOURCE_ID)" }, 400);
    const result = await syncNotion(db, body.notionMode);
    invalidateCatalog();
    return c.json({ result });
  }
  if (body.action === "promote") {
    if (!process.env.DATABASE_URL) return c.json({ error: "Promotion needs DATABASE_URL pointing at the Supabase database with the ingest schema" }, 400);
    const result = await promoteVerified(db);
    invalidateCatalog();
    return c.json({ result });
  }
  const list = body.slugs?.length
    ? await db.select().from(universities).where(inArray(universities.slug, body.slugs))
    : await db.select().from(universities).orderBy(asc(universities.portalCheckedAt)).limit(40);
  return c.json({ results: await checkMany(db, list) });
});
