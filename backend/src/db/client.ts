import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { ensureMigrated } from "./migrate";

export type DB = NodePgDatabase<typeof schema>;

declare global {
  var __kompassDb: Promise<DB> | undefined;
}

async function create(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  let db: DB;
  if (url) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10) });
    db = drizzlePg(pool, { schema });
  } else {
    // Embedded Postgres (WASM) for local development & single-node deployments.
    const { PGlite } = await import("@electric-sql/pglite");
    const client = new PGlite(process.env.PGLITE_DIR ?? "./data/pglite");
    db = drizzlePglite(client, { schema }) as unknown as DB;
  }
  await ensureMigrated(db);
  return db;
}

/** Lazily-initialised singleton (survives hot reloads in dev). */
export function getDb(): Promise<DB> {
  if (!globalThis.__kompassDb) globalThis.__kompassDb = create();
  return globalThis.__kompassDb;
}

export { schema };
