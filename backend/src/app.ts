import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { logger } from "hono/logger";
import { onError } from "./http/errors";
import { sameOrigin, type AppEnv } from "./http/middleware";
import { account } from "./routes/account";
import { admin } from "./routes/admin";
import { apps } from "./routes/applications";
import { assistant } from "./routes/assistant";
import { auth } from "./routes/auth";
import { docs } from "./routes/documents";
import { health } from "./routes/health";
import { profile } from "./routes/profile";
import { unis } from "./routes/universities";
import { workspace } from "./routes/workspace";

/** Builds the API app (exported separately from the server so tests can call it in-process). */
export function createApp() {
  const app = new Hono<AppEnv>();
  if (process.env.NODE_ENV !== "test") app.use("*", logger());
  app.use("*", secureHeaders());
  app.use("/api/*", sameOrigin);
  app.route("/api/health", health);
  app.route("/api/auth", auth);
  app.route("/api/workspace", workspace);
  app.route("/api/profile", profile);
  app.route("/api/documents", docs);
  app.route("/api/applications", apps);
  app.route("/api/assistant", assistant);
  app.route("/api/account", account);
  app.route("/api/universities", unis);
  app.route("/api/admin", admin);
  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError(onError);
  return app;
}
