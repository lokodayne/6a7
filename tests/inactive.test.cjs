"use strict";
/* 90-day inactivity rule, run against a throw-away SQLite file (never the real database). */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "6a7-inactive-"));
process.env.SQLITE_PATH = path.join(TMP, "t.sqlite");
process.env.MAIL_CAPTURE_FILE = path.join(TMP, "mail.jsonl");
for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "MONGODB_URI", "RESEND_API_KEY", "SMTP_HOST", "VERCEL"]) process.env[k] = "";

const ROOT = path.join(__dirname, "..");
const dbLib = require(path.join(ROOT, "lib/db.js"));
const inactive = require(path.join(ROOT, "lib/inactive.js"));
const authx = require(path.join(ROOT, "lib/authx.js"));

const DAY = 86400000;
const mails = () => (fs.existsSync(process.env.MAIL_CAPTURE_FILE) ? fs.readFileSync(process.env.MAIL_CAPTURE_FILE, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

let repo;
const ids = {};
async function addUser(key, { idleDays, ageDays = idleDays, role = "student", email = "" }) {
  const id = `u-${key}`;
  ids[key] = id;
  const c = dbLib.hashPassword("Lop6a7Test!9");
  await repo.createUser({ id, username: key, displayName: key, avatarColor: "#1D63DC", badges: ["6A7"], role, salt: c.salt, passwordHash: c.hash, createdAt: new Date(Date.now() - ageDays * DAY).toISOString() });
  await repo.touchUser(id, idleDays === null ? 0 : Date.now() - idleDays * DAY);
  if (email) {
    await repo.docPut("acct", id, { email, emailVerified: true });
    await repo.docPut("emailidx", require("crypto").createHash("sha256").update(email).digest("hex"), { uid: id });
  }
}
const exists = async (key) => Boolean(await repo.getUserById(ids[key]));

test.before(async () => {
  repo = await dbLib.getRepo();
  await addUser("gone", { idleDays: 100, email: "gone@example.test" });
  await addUser("soon", { idleDays: 80, email: "soon@example.test" });
  await addUser("fine", { idleDays: 10 });
  await addUser("neverseen", { idleDays: null, ageDays: 200 });
  await addUser("teach", { idleDays: 300, role: "teacher" });
});
test.after(() => {
  /* Windows keeps the sqlite file open until the process ends; a leftover temp dir is harmless */
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
});

test("nobody is deleted for time that passed before the rule existed", async () => {
  const r = await inactive.maybeSweep({ repo });
  assert.equal(r.deleted, 0);
  assert.ok(await exists("gone"));
  assert.ok(await exists("neverseen"));
  const p = await inactive.preview(repo);
  assert.ok(p.firstPossibleDeletion > Date.now() + 80 * DAY, "the first possible deletion is about 90 days away");
});

test("after 90 quiet days: warn at 75, delete at 90, keep teachers and active accounts", async () => {
  /* pretend the rule started 200 days ago and the last sweep was long ago */
  await repo.docPut("settings", "inactive-policy", { startedAt: Date.now() - 200 * DAY });
  await repo.docDelete("settings", "inactive-sweep");
  const r = await inactive.maybeSweep({ repo });
  assert.equal(r.deleted, 2, "gone + neverseen");
  assert.equal(await exists("gone"), false);
  assert.equal(await exists("neverseen"), false);
  assert.ok(await exists("soon"), "80 days is only a warning");
  assert.ok(await exists("fine"));
  assert.ok(await exists("teach"), "teachers are never deleted this way");
  assert.ok(mails().some((m) => m.to === "gone@example.test" && m.template === "inactiveDeleted"));
  assert.ok(mails().some((m) => m.to === "soon@example.test" && m.template === "inactiveWarn"));
});

test("the warning is sent once, and the email of a deleted account is free again", async () => {
  await repo.docDelete("settings", "inactive-sweep");
  await inactive.maybeSweep({ repo });
  assert.equal(mails().filter((m) => m.to === "soon@example.test" && m.template === "inactiveWarn").length, 1);
  assert.equal(await authx.emailOwner(repo, "gone@example.test"), "");
  assert.equal(await authx.emailOwner(repo, "soon@example.test"), ids.soon);
});

test("a second sweep inside 6 hours does nothing", async () => {
  const r = await inactive.maybeSweep({ repo });
  assert.equal(r.skipped, true);
});
