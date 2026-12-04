"use strict";

/* Account management for the admin dashboard: roles (Học sinh / QTV chat / Giáo viên),
   account locks (khóa tài khoản), password resets and a rich user list.
   Root admin (6a7) can grant every role; teachers can grant Học sinh / QTV chat. */

const crypto = require("crypto");

const BAN_COLL = "userban";
const MODS_COLL = "settings";
const MODS_ID = "chat-mods";
const MUTE_COLL = "chatmute";
const ROLES = ["student", "mod", "teacher"];

const lc = (s) => String(s || "").toLowerCase();
const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);

/* small in-memory cache so the ban check costs nothing on most requests */
const banCache = new Map();
async function banOf(repo, userId) {
  if (!userId) return null;
  const hit = banCache.get(userId);
  if (hit && Date.now() - hit.at < 20000) return hit.ban;
  const d = await safe(() => repo.docGet(BAN_COLL, userId), null);
  const ban = d && (!d.until || Number(d.until) > Date.now()) ? { until: Number(d.until) || 0, reason: d.reason || "", by: d.by || "" } : null;
  banCache.set(userId, { at: Date.now(), ban });
  if (banCache.size > 2000) banCache.clear();
  return ban;
}
function banMessage(ban) {
  const until = ban.until ? ` đến ${new Date(ban.until).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })}` : "";
  return `Tài khoản đã bị quản trị viên khóa${until}${ban.reason ? ` (lý do: ${ban.reason})` : ""}.`;
}

async function loadMods(repo) {
  const d = await safe(() => repo.docGet(MODS_COLL, MODS_ID), null);
  return Array.isArray(d && d.ids) ? d.ids.map(String) : [];
}

async function handleAdminX(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, ADMIN_USERNAME, formatUserRow, hashPassword } = ctx;
  if (!pathname.startsWith("/api/adminx/")) return false;
  const isRoot = Boolean(currentUser && lc(currentUser.username) === ADMIN_USERNAME);
  const isTeacher = Boolean(currentUser && currentUser.role === "teacher");
  if (!isRoot && !isTeacher) return sendJson(res, 403, { error: "Chỉ admin hoặc giáo viên mới dùng được trang quản lý." }), true;
  const actor = currentUser.display_name || currentUser.username;
  const log = (action, target) =>
    safe(() => repo.docPut("logs", `log-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`, { actor, actorId: currentUser.id, action, target: String(target || "").slice(0, 160) }), null);

  const getTarget = async (id) => {
    const row = await safe(() => repo.getUserById(String(id || "")), null);
    if (!row) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." }), { error: true };
    const rootTarget = lc(row.username) === ADMIN_USERNAME;
    if (row.id === currentUser.id) return sendJson(res, 400, { error: "Không thể tự thay đổi tài khoản của chính mình ở đây." }), { error: true };
    if (rootTarget) return sendJson(res, 403, { error: "Không thể thay đổi tài khoản quản trị gốc 6a7." }), { error: true };
    if (!isRoot && row.role === "teacher") return sendJson(res, 403, { error: "Chỉ admin mới quản lý được tài khoản giáo viên." }), { error: true };
    return { row };
  };

  /* ---- full user list with roles, mutes, locks and activity ---- */
  if (pathname === "/api/adminx/users" && method === "GET") {
    const [users, mods, muteDocs, banDocs, msgs] = await Promise.all([
      repo.listUsers(),
      loadMods(repo),
      safe(() => repo.docList(MUTE_COLL), []),
      safe(() => repo.docList(BAN_COLL), []),
      safe(() => repo.listAllMessages(2000), [])
    ]);
    const now = Date.now();
    const count = {};
    const lastMsg = {};
    for (const m of msgs || []) {
      count[m.authorId] = (count[m.authorId] || 0) + 1;
      if (!lastMsg[m.authorId] || m.createdAt > lastMsg[m.authorId]) lastMsg[m.authorId] = m.createdAt;
    }
    const mutes = Object.fromEntries((muteDocs || []).filter((d) => Number(d.until) > now).map((d) => [d.id, { until: Number(d.until), by: d.by || "" }]));
    const bans = Object.fromEntries((banDocs || []).filter((d) => !d.until || Number(d.until) > now).map((d) => [d.id, { until: Number(d.until) || 0, reason: d.reason || "", by: d.by || "", at: d.createdAt }]));
    const list = users.map((u) => ({
      ...u,
      roleKey: u.isAdmin ? "admin" : u.role === "teacher" ? "teacher" : mods.includes(u.id) ? "mod" : "student",
      messages: count[u.id] || 0,
      lastMessageAt: lastMsg[u.id] || "",
      mutedUntil: mutes[u.id] ? mutes[u.id].until : 0,
      ban: bans[u.id] || null
    }));
    return sendJson(res, 200, { users: list, me: { isRoot, isTeacher }, roles: ROLES }), true;
  }

  /* ---- change role ---- */
  if (pathname === "/api/adminx/role" && method === "POST") {
    const body = await readJsonBody(req);
    const role = String(body.role || "");
    if (!ROLES.includes(role)) return sendJson(res, 400, { error: "Vai trò không hợp lệ." }), true;
    if (role === "teacher" && !isRoot) return sendJson(res, 403, { error: "Chỉ admin mới cấp được vai trò Giáo viên." }), true;
    const ids = (Array.isArray(body.userIds) ? body.userIds : [body.userId]).map(String).filter(Boolean).slice(0, 200);
    if (!ids.length) return sendJson(res, 400, { error: "Chưa chọn tài khoản." }), true;
    const mods = new Set(await loadMods(repo));
    const done = [];
    const skipped = [];
    for (const id of ids) {
      const row = await safe(() => repo.getUserById(id), null);
      if (!row || row.id === currentUser.id || lc(row.username) === ADMIN_USERNAME || (!isRoot && row.role === "teacher")) {
        skipped.push(row ? row.username : id);
        continue;
      }
      const dbRole = role === "teacher" ? "teacher" : "student";
      if (row.role !== dbRole) await repo.setUserRole(row.id, dbRole);
      if (role === "mod") mods.add(row.id);
      else mods.delete(row.id);
      done.push(row.username);
    }
    await repo.docPut(MODS_COLL, MODS_ID, { ids: [...mods] });
    const label = { student: "Học sinh", mod: "QTV chat", teacher: "Giáo viên" }[role];
    if (done.length) log(`role:${role}`, done.map((u) => `@${u}`).join(", "));
    return sendJson(res, 200, { ok: true, role, label, updated: done, skipped }), true;
  }

  /* ---- lock / unlock account ---- */
  if (pathname === "/api/adminx/ban" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    const hours = Math.max(0, Math.min(24 * 365, Number(body.hours) || 0));
    if (body.off) {
      await repo.docDelete(BAN_COLL, row.id);
      banCache.delete(row.id);
      log("unban", `@${row.username}`);
      return sendJson(res, 200, { ok: true, ban: null }), true;
    }
    const ban = { until: hours ? Date.now() + hours * 3600000 : 0, reason: String(body.reason || "").trim().slice(0, 140), by: actor };
    await repo.docPut(BAN_COLL, row.id, ban);
    banCache.delete(row.id);
    log(`ban:${hours ? `${hours}h` : "forever"}`, `@${row.username}${ban.reason ? ` — ${ban.reason}` : ""}`);
    return sendJson(res, 200, { ok: true, ban }), true;
  }

  /* ---- reset password: returns a fresh random password once ---- */
  if (pathname === "/api/adminx/reset-password" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
    const bytes = crypto.randomBytes(10);
    let pw = "";
    for (let i = 0; i < 10; i++) pw += alphabet[bytes[i] % alphabet.length];
    const c = hashPassword(pw);
    const f = formatUserRow(row);
    await repo.adminUpdateUser(row.id, { displayName: row.display_name, badges: f.badges, salt: c.salt, passwordHash: c.hash });
    log("reset-password", `@${row.username}`);
    return sendJson(res, 200, { ok: true, password: pw }), true;
  }

  /* ---- rename / badges ---- */
  if (pathname === "/api/adminx/profile" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    const f = formatUserRow(row);
    const displayName = typeof body.displayName === "string" && body.displayName.trim() ? body.displayName.trim().slice(0, 32) : row.display_name;
    let badges = f.badges;
    if (Array.isArray(body.badges)) {
      const b = body.badges.map((s) => String(s || "").trim().slice(0, 20)).filter(Boolean).slice(0, 5);
      if (b.length) badges = b;
    }
    const updated = await repo.adminUpdateUser(row.id, { displayName, badges, salt: null, passwordHash: null });
    log("profile", `@${row.username} → ${displayName}`);
    return sendJson(res, 200, { ok: true, user: formatUserRow(updated) }), true;
  }

  return false;
}

module.exports = { handleAdminX, banOf, banMessage, ROLES };
