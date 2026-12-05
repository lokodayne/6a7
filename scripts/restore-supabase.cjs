/* Restore a backup made by backup-supabase.cjs. Rows are UPSERTED by primary key: nothing that exists
   is deleted, so it is safe to run on a live database (it brings back deleted / changed rows).
   Usage: $env:SUPABASE_URL=...; $env:SUPABASE_SERVICE_ROLE_KEY=...; node scripts/restore-supabase.cjs data/backups/supabase-....json
   Add --dry-run to only print what would be restored. */
"use strict";

const fs = require("fs");
const { createClient } = require("@supabase/supabase-js");

/* primary keys (docs uses coll + id) */
const KEYS = { app_meta: "key", docs: "coll,id", submissions: "slug", call_participants: "room_id,peer_id" };

async function main() {
  const file = process.argv[2];
  const dry = process.argv.includes("--dry-run");
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!file || !url || !key) {
    console.error("Usage: node scripts/restore-supabase.cjs <backup.json> [--dry-run]  (needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)");
    process.exit(1);
  }
  const backup = JSON.parse(fs.readFileSync(file, "utf8"));
  const sb = createClient(url, key, { auth: { persistSession: false } });
  for (const [table, rows] of Object.entries(backup.tables)) {
    if (!rows.length || table.startsWith("call_")) continue; /* live call state is not worth restoring */
    console.log(`${table.padEnd(18)} ${rows.length} rows${dry ? " (dry run)" : ""}`);
    if (dry) continue;
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await sb.from(table).upsert(rows.slice(i, i + 500), { onConflict: KEYS[table] || "id" });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
  }
  console.log(dry ? "\nDry run finished." : "\nRestore finished.");
}

main().catch((e) => {
  console.error("Restore failed:", e.message);
  process.exit(1);
});
