import path from "node:path";
import { sql } from "drizzle-orm";
import type { DB } from "./client";
import { seedCatalog } from "./seed";

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/** Applies pending SQL migrations and seeds the university catalogue on first run. */
export async function ensureMigrated(db: DB) {
  if (process.env.DATABASE_URL) {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: MIGRATIONS });
  } else {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: MIGRATIONS });
  }
  const res = await db.execute(sql`select count(*)::int as n from universities`);
  const rows = (res as unknown as { rows: { n: number }[] }).rows;
  if (!rows[0] || rows[0].n === 0) await seedCatalog(db);
}
