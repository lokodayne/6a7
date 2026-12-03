#!/usr/bin/env node
"use strict";

/* Copy all 6A7 data from MongoDB (Atlas) into Supabase.

   Usage:  npm run migrate:supabase
   Needs in .env: MONGODB_URI (+ optional MONGODB_DB), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
   Run supabase/schema.sql in the Supabase SQL Editor first.

   - MongoDB is only read, never changed.
   - Safe to re-run: rows are upserted by primary key, nothing is duplicated.
   - Call signaling tables are skipped (they only hold live, seconds-old data). */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
try {
  if (fs.existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));
} catch {}

const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
for (const [name, val] of [["MONGODB_URI", process.env.MONGODB_URI], ["SUPABASE_URL", process.env.SUPABASE_URL], ["SUPABASE_SERVICE_ROLE_KEY", KEY]]) {
  if (!val) {
    console.error(`${name} is not set in .env`);
    process.exit(1);
  }
}

const strip = ({ _id, ...rest }) => rest;
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

const TABLES = [
  ["app_meta", "key", (d) => ({ key: d._id, value: String(d.value) })],
  ["users", "id", (d) => ({ ...pick(strip(d), ["id", "username", "username_lc", "display_name", "pronouns", "custom_status", "bio", "presence", "avatar_color", "badges_json", "role", "stars", "salt", "password_hash", "created_at"]), username_lc: String(d.username || "").toLowerCase(), last_seen: Number(d.last_seen) || 0 })],
  ["messages", "id", (d) => pick(strip(d), ["id", "channel", "author_id", "text", "attachment", "reactions", "pinned", "created_at"])],
  ["submissions", "slug", (d) => pick(strip(d), ["slug", "title", "file_name", "author_id", "html_content", "created_at", "updated_at"])],
  ["friendships", "id", (d) => pick(strip(d), ["id", "requester_id", "addressee_id", "status", "created_at"])],
  ["chat_groups", "id", (d) => ({ ...pick(strip(d), ["id", "name", "owner_id", "created_at"]), members: d.members || [] })],
  ["projects", "id", (d) => ({ ...pick(strip(d), ["id", "slug", "title", "description", "category", "author_id", "author_role", "thumbnail_data", "payload_data", "created_at"]), likes: d.likes || [], comments: d.comments || [] })],
  ["classroom_items", "id", (d) => ({ ...pick(strip(d), ["id", "kind", "title", "author_id", "created_at"]), data: d.data || {} })],
  ["docs", "coll,id", (d) => ({ coll: d.coll, id: d.id, data: d.data || {}, created_at: d.created_at || new Date().toISOString(), updated_at: d.updated_at || d.created_at || new Date().toISOString() })],
  ["media", "id", (d) => ({ ...pick(strip(d), ["id", "mime", "size", "kind", "name", "owner_id", "width", "height", "data", "created_at"]), id: d.id || d._id })]
];

async function main() {
  const { MongoClient } = require("mongodb");
  const { createClient } = require("@supabase/supabase-js");
  const mongo = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000, appName: "6a7-to-supabase" });
  await mongo.connect();
  const mdb = mongo.db(process.env.MONGODB_DB || "6a7");
  const sb = createClient(process.env.SUPABASE_URL, KEY, { auth: { persistSession: false } });

  console.log(`Source: MongoDB "${mdb.databaseName}"  →  Target: ${new URL(process.env.SUPABASE_URL).host}\n`);
  try {
    for (const [table, conflict, map] of TABLES) {
      const sourceName = table === "app_meta" ? "meta" : table;
      const rows = (await mdb.collection(sourceName).find({}).toArray()).map(map);
      /* media rows can be large (base64): send in small batches */
      const size = table === "media" ? 4 : table === "messages" ? 50 : 200;
      for (let i = 0; i < rows.length; i += size) {
        const { error } = await sb.from(table).upsert(rows.slice(i, i + size), { onConflict: conflict });
        if (error) throw new Error(`${table}: ${error.message}`);
      }
      const { count, error } = await sb.from(table).select("*", { count: "exact", head: true });
      if (error) throw new Error(`${table} count: ${error.message}`);
      console.log(`${table.padEnd(16)} copied ${String(rows.length).padStart(5)}   now in Supabase ${String(count).padStart(5)}`);
    }
    console.log("\nDone. Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY and the site will use Supabase.");
  } finally {
    await mongo.close();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err.message);
  if (/relation .* does not exist|Could not find the table/i.test(err.message)) {
    console.error("→ Run supabase/schema.sql in the Supabase SQL Editor first.");
  }
  process.exit(1);
});
