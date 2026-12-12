import { Hono } from "hono";
import { requireUser, type AppEnv } from "../http/middleware";
import { loadWorkspace } from "../services/workspace";

/** GET /api/workspace — the signed-in user's profile, documents, matches, gaps and next actions. */
export const workspace = new Hono<AppEnv>();
workspace.get("/", requireUser, async (c) => c.json(await loadWorkspace(c.get("user").id)));
