"use strict";

/* Accounts nobody has opened for 90 days are deleted.

   - "Opened" = the last time the account made any request (users.last_seen); an account that never
     came back counts from the day it was created.
   - The clock starts at the day this rule first ran (settings/inactive-policy), so nobody is deleted
     for time that passed before the rule existed.
   - At 75 days a verified email gets one warning; at 90 days the account is removed and told.
   - The root admin, teachers and Admin / Dev / Staff accounts are never deleted this way.
   - There is no scheduler: the server calls maybeSweep() now and then while it handles requests,
     and it only does real work once every 6 hours. */

const authx = require("./authx");
const mail = require("./mail");

const DAY = 86400000;
const DELETE_AFTER_DAYS = 90;
const WARN_AT_DAYS = 75;
const SWEEP_EVERY_MS = 6 * 3600000;
const MAX_DELETES_PER_SWEEP = 40;
const MAX_WARNS_PER_SWEEP = 80;
const SETTINGS = "settings";
const POLICY = "inactive-policy";
const SWEEP = "inactive-sweep";
const WARNED = "inactwarn";

const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);

function createdMs(u) {
  const c = u.createdAt || u.created_at;
  const n = typeof c === "number" ? c : Date.parse(c);
  return Number.isFinite(n) ? n : 0;
}

async function policyStart(repo, now) {
  let p = await safe(() => repo.docGet(SETTINGS, POLICY), null);
  if (!p || !Number(p.startedAt)) {
    p = { startedAt: now };
    await repo.docPut(SETTINGS, POLICY, p);
  }
  return Number(p.startedAt);
}

async function staffIds(repo) {
  const d = await safe(() => repo.docGet(SETTINGS, "staff-roles"), null);
  return new Set(Object.keys((d && d.map) || {}));
}

const isProtected = (u, staff) => Boolean(u.isAdmin || u.canManage || u.role === "teacher" || u.extraRole || staff.has(u.id));

/* the moment the 90 days are counted from */
const lastActive = (u, start) => Math.max(Number(u.lastSeen) || 0, createdMs(u), start);

async function purge(repo, u) {
  const msgs = await safe(() => repo.listAllMessages(5000), []);
  for (const m of msgs.filter((x) => x.authorId === u.id)) await safe(() => repo.deleteMessage(m.id), null);
  const acct = await authx.forgetAccount(repo, u.id);
  await repo.deleteUser(u.id);
  await safe(() => repo.docDelete(WARNED, u.id), null);
  return acct;
}

async function maybeSweep({ repo }) {
  const now = Date.now();
  const start = await policyStart(repo, now);
  const last = await safe(() => repo.docGet(SETTINGS, SWEEP), null);
  if (last && now - Number(last.at) < SWEEP_EVERY_MS) return { skipped: true };
  await repo.docPut(SETTINGS, SWEEP, { at: now });

  const staff = await staffIds(repo);
  const users = (await repo.listUsers()).filter((u) => !isProtected(u, staff));
  let deleted = 0;
  let warned = 0;
  for (const u of users) {
    const idle = now - lastActive(u, start);
    if (idle >= DELETE_AFTER_DAYS * DAY) {
      if (deleted >= MAX_DELETES_PER_SWEEP) continue;
      const acct = await purge(repo, u);
      deleted++;
      await safe(() => repo.docPut("logs", `log-${now}-${u.id}`, { actor: "Hệ thống", action: "auto-delete-inactive", target: `@${u.username} (${DELETE_AFTER_DAYS} ngày không truy cập)` }), null);
      if (acct && acct.email && acct.emailVerified) await mail.sendMail(acct.email, "inactiveDeleted", { name: u.displayName || u.username, days: DELETE_AFTER_DAYS });
    } else if (idle >= WARN_AT_DAYS * DAY && warned < MAX_WARNS_PER_SWEEP) {
      if (await safe(() => repo.docGet(WARNED, u.id), null)) continue;
      const acct = await safe(() => repo.docGet("acct", u.id), null);
      await repo.docPut(WARNED, u.id, { at: now });
      if (acct && acct.email && acct.emailVerified) {
        warned++;
        await mail.sendMail(acct.email, "inactiveWarn", { name: u.displayName || u.username, daysLeft: Math.max(1, Math.ceil((DELETE_AFTER_DAYS * DAY - idle) / DAY)), days: DELETE_AFTER_DAYS });
      }
    }
  }
  return { deleted, warned };
}

/* For the admin dashboard: who is close to deletion, and when the rule can first delete anyone */
async function preview(repo) {
  const now = Date.now();
  const start = await policyStart(repo, now);
  const staff = await staffIds(repo);
  const all = await repo.listUsers();
  const eligible = all.filter((u) => !isProtected(u, staff));
  const rows = eligible
    .map((u) => ({ id: u.id, username: u.username, displayName: u.displayName, lastSeen: Number(u.lastSeen) || 0, daysLeft: Math.ceil((lastActive(u, start) + DELETE_AFTER_DAYS * DAY - now) / DAY) }))
    .filter((r) => r.daysLeft <= DELETE_AFTER_DAYS - 60)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 100);
  return { days: DELETE_AFTER_DAYS, warnAtDays: WARN_AT_DAYS, policyStart: start, firstPossibleDeletion: start + DELETE_AFTER_DAYS * DAY, protectedCount: all.length - eligible.length, total: all.length, soon: rows };
}

module.exports = { maybeSweep, preview, DELETE_AFTER_DAYS, WARN_AT_DAYS, _lastActive: lastActive, _isProtected: isProtected };
