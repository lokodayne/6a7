/* Full backup of the production Supabase database to a local JSON file.
   Usage (PowerShell):
     $env:SUPABASE_URL="https://<project>.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="<service role key>"; npm run backup
   Output: data/backups/supabase-YYYY-MM-DD-HHmm.json (data/backups is git-ignored-by-convention: never commit it,
   it contains password hashes and private messages). Restore: scripts/restore-supabase.cjs <file>. */
"use strict";

const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const TABLES = ["app_meta", "users", "messages", "submissions", "friendships", "chat_groups", "projects", "classroom_items", "docs", "media", "call_participants", "call_signals"];

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first (never commit or share them).");
    process.exit(1);
  }
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const out = { createdAt: new Date().toISOString(), source: url.replace(/^https?:\/\//, ""), tables: {} };
  for (const t of TABLES) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(t).select("*").range(from, from + 999);
      if (error) throw new Error(`${t}: ${error.message}`);
      rows.push(...data);
      if (data.length < 1000) break;
    }
    out.tables[t] = rows;
    console.log(`${t.padEnd(18)} ${rows.length} rows`);
  }
  const dir = path.join(__dirname, "..", "data", "backups");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace("T", "-").replace(":", "");
  const file = path.join(dir, `supabase-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(`\nSaved ${file} (${(fs.statSync(file).size / 1048576).toFixed(2)} MB)`);
}

main().catch((e) => {
  console.error("Backup failed:", e.message);
  process.exit(1);
});
