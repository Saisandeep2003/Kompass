import { getDb } from "../src/db/client";
import { seedCatalog } from "../src/db/seed";

(async () => {
  const db = await getDb();
  const overwrite = process.argv.includes("--overwrite");
  const r = await seedCatalog(db, { overwrite });
  console.log(`✓ Seeded ${r.universities} universities and ${r.programs} programs${overwrite ? " (editorial fields overwritten)" : ""}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
