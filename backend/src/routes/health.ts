import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { getDb } from "../db/client";
import { aiEnabled } from "../services/ai";

/** GET /api/health — liveness + database check for load balancers and Docker. */
export const health = new Hono();
health.get("/", async (c) => {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return c.json({ ok: true, db: "up", ai: aiEnabled() });
  } catch {
    return c.json({ ok: false, db: "down" }, 503);
  }
});
