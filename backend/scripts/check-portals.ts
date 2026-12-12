/**
 * Detects changes on university admission pages. Run on a schedule (e.g. daily cron / GitHub Action):
 *   npm run portals:check            # all universities
 *   npm run portals:check -- tum     # slugs containing "tum"
 * Changed pages are flagged in the admin panel and (after `npm run notion:sync`) in Notion.
 */
import { getDb } from "../src/db/client";
import { universities } from "../src/db/schema";
import { checkMany } from "../src/services/portals";

(async () => {
  const db = await getDb();
  const filter = process.argv[2];
  let list = await db.select().from(universities);
  if (filter) list = list.filter((u) => u.slug.includes(filter));
  console.log(`Checking ${list.length} admission pages…`);
  const results = await checkMany(db, list, 6);
  const changed = results.filter((r) => r.changed);
  const failed = results.filter((r) => r.error || (r.status ?? 0) >= 400);
  for (const c of changed) console.log(`△ CHANGED  ${c.slug}  ${c.url}`);
  for (const f of failed) console.log(`✕ FAILED   ${f.slug}  ${f.url}  ${f.error ?? f.status}`);
  console.log(`Done: ${results.length} checked, ${changed.length} changed, ${failed.length} unreachable.`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
