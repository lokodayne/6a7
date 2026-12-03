#!/usr/bin/env node
"use strict";

/* Import a 6A7 SQLite database (e.g. a file from data/backups) into MongoDB.

   Usage:
     node scripts/migrate-sqlite-to-mongo.js [path/to/file.sqlite] [--wipe]

   - Reads MONGODB_URI (and optional MONGODB_DB, default "6a7") from the environment or .env.
   - Default source: data/6a7.sqlite (falls back to latest file in data/backups if missing)
   - Safe to re-run: every row is upserted by its id, so nothing is duplicated.
   - --wipe empties the target collections first (use when you want MongoDB to match
     the SQLite file exactly, discarding anything written to MongoDB since).
   - The SQLite file is opened read-only and never modified. */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
try {
  if (fs.existsSync(path.join(ROOT, ".env")) && process.loadEnvFile) process.loadEnvFile(path.join(ROOT, ".env"));
} catch {}

function defaultSqlitePath() {
  const primary = path.join(ROOT, "data", "6a7.sqlite");
  if (fs.existsSync(primary)) return primary;
  const backupDir = path.join(ROOT, "data", "backups");
  if (fs.existsSync(backupDir)) {
    const backups = fs.readdirSync(backupDir).filter((f) => f.endsWith(".sqlite")).sort();
    if (backups.length) return path.join(backupDir, backups[backups.length - 1]);
  }
  return primary;
}

const args = process.argv.slice(2);
const wipe = args.includes("--wipe");
const source = path.resolve(args.find((a) => !a.startsWith("--")) || defaultSqlitePath());

const parse = (raw, fallback) => {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return v === null || v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
};

async function main() {
  if (!process.env.MONGODB_URI) {
    console.error("MONGODB_URI is not set. Add it to .env (see .env.example).");
    process.exit(1);
  }
  if (!fs.existsSync(source)) {
    console.error(`SQLite file not found: ${source}`);
    process.exit(1);
  }

  const { DatabaseSync } = require("node:sqlite");
  const sql = new DatabaseSync(source, { readOnly: true });
  const tables = new Set(sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  const rows = (t) => (tables.has(t) ? sql.prepare(`SELECT * FROM ${t}`).all().map((r) => ({ ...r })) : []);

  const data = {
    meta: rows("app_meta").map((r) => ({ _id: r.key, value: r.value })),
    users: rows("users").map((r) => ({ ...r, _id: r.id, username_lc: String(r.username).toLowerCase(), stars: Number(r.stars) || 0 })),
    messages: rows("messages").map((r) => ({
      _id: r.id,
      id: r.id,
      channel: r.channel,
      author_id: r.author_id,
      text: r.text || "",
      attachment: r.attachment_data
        ? {
            kind: r.attachment_kind || "file",
            name: r.attachment_name || "file",
            mime: r.attachment_mime || "application/octet-stream",
            size: Number(r.attachment_size) || 0,
            durationSec: Number(r.attachment_duration) || 0,
            dataUrl: r.attachment_data
          }
        : null,
      reactions: parse(r.reactions_json, {}),
      pinned: Boolean(r.pinned),
      created_at: r.created_at
    })),
    submissions: rows("submissions").map((r) => ({ ...r, _id: r.slug })),
    friendships: rows("friendships").map((r) => ({ ...r, _id: r.id })),
    chat_groups: rows("chat_groups").map(({ members_json, ...r }) => ({ ...r, _id: r.id, members: parse(members_json, []) })),
    projects: rows("projects").map(({ likes_json, comments_json, ...r }) => ({ ...r, _id: r.id, likes: parse(likes_json, []), comments: parse(comments_json, []) })),
    classroom_items: rows("classroom_items").map(({ data_json, ...r }) => ({ ...r, _id: r.id, data: parse(data_json, {}) })),
    docs: rows("docs").map((r) => ({ _id: `${r.coll}:${r.id}`, coll: r.coll, id: r.id, data: parse(r.data_json, {}), created_at: r.created_at, updated_at: r.updated_at })),
    media: rows("media").map((r) => ({ ...r, _id: r.id }))
  };
  sql.close();

  const { MongoClient } = require("mongodb");
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000, appName: "6a7-migrate" });
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "6a7");
  console.log(`Source : ${source}`);
  console.log(`Target : MongoDB database "${db.databaseName}"${wipe ? " (wiping target collections first)" : ""}\n`);

  try {
    for (const [name, docs] of Object.entries(data)) {
      const coll = db.collection(name);
      if (wipe) await coll.deleteMany({});
      if (name === "users") {
        /* drop a different account holding the same username (e.g. an auto-seeded admin) */
        for (const u of docs) await coll.deleteMany({ username_lc: u.username_lc, _id: { $ne: u._id } });
      }
      if (docs.length) {
        await coll.bulkWrite(
          docs.map((d) => ({ replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } })),
          { ordered: false }
        );
      }
      const total = await coll.countDocuments();
      console.log(`${name.padEnd(16)} imported ${String(docs.length).padStart(5)}   now in MongoDB ${String(total).padStart(5)}`);
    }
    await db.collection("users").createIndex({ username_lc: 1 }, { unique: true });
    console.log("\nDone. Start the site with MONGODB_URI set and it will use MongoDB.");
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});
