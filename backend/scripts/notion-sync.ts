/**
 * Syncs the university directory with Notion.
 *   npm run notion:sync            # pull editor changes, then push new rows + portal status
 *   npm run notion:sync -- push    # DB → Notion only
 *   npm run notion:sync -- pull    # Notion → DB only
 */
import { getDb } from "../src/db/client";
import { syncNotion } from "../src/services/notion";

(async () => {
  const mode = (process.argv[2] as "push" | "pull" | "both") ?? "both";
  const db = await getDb();
  const r = await syncNotion(db, mode);
  console.log(`✓ Notion sync (${mode}): ${r.notionRows} rows in Notion, ${r.pulled} pulled, ${r.created} created, ${r.updated} refreshed`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
