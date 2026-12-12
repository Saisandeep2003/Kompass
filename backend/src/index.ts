import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { config } from "./config";
import { getDb } from "./db/client";

// Migrate + seed before accepting traffic, then start the HTTP server.
await getDb();
const server = serve({ fetch: createApp().fetch, port: config.port }, (info) => console.log(`Kompass API listening on http://localhost:${info.port}`));

for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, () => {
    server.close();
    process.exit(0);
  });
