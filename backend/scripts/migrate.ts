import { getDb } from "../src/db/client";

getDb()
  .then(() => {
    console.log("✓ Database migrated (and catalogue seeded if empty)");
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
