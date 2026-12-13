/**
 * Copies programmes the data agent has verified (Supabase `ingest` schema) into the app's catalogue.
 *   npm run ingest:promote
 * Needs DATABASE_URL pointing at the Supabase database that holds both `ingest` and `public`.
 */
import { getDb } from "../src/db/client";
import { promoteVerified } from "../src/services/promote";

(async () => {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the Supabase database that holds the ingest schema");
  const db = await getDb();
  const r = await promoteVerified(db);
  console.log(`✓ Promoted ${r.promoted} verified programme(s)`);
  for (const s of r.skipped) console.log(`  skipped ${s.programme}: ${s.reason}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
