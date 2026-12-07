"use strict";

/* Account management for the admin dashboard: roles, account locks (khóa tài khoản),
   password resets and a rich user list.
   Roles, lowest to highest: Học sinh · QTV chat · Manager · Giáo viên = Dev · Admin · Admin gốc (6a7).
   - "teacher" is stored on the user row; "dev" and "manager" live in settings/staff-roles and
     get teacher-level access to the dashboard at request time (see api/hub.js).
   - Admin gốc grants everything; Giáo viên / Dev grant up to Manager; Manager grants QTV chat / Học sinh.
   - Nobody but the root admin can change an account at or above their own level. */

const crypto = require("crypto");
const authx = require("./authx");
const notices = require("./notices");
const inactive = require("./inactive");
const boost = require("./boost");
const adminplus = require("./adminplus");
const streak = require("./streak");

const BAN_COLL = "userban";
const MODS_COLL = "settings";
const MODS_ID = "chat-mods";
const MUTE_COLL = "chatmute";
const ROLES = ["student", "mod", "manager", "teacher", "dev", "admin"];
const EXTRA_ID = "staff-roles";
const EXTRA_ROLES = ["dev", "manager", "admin"];
const LABEL = { student: "Học sinh", mod: "QTV chat", manager: "Manager", teacher: "Giáo viên", dev: "Dev", admin: "Admin" };
const LEVEL = { student: 0, mod: 1, staff: 2, manager: 2, teacher: 3, dev: 3, admin: 8, root: 9 };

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
/* dev / staff map, cached like bans */
let extraCache = { at: 0, map: null };
async function loadExtra(repo, fresh) {
  if (!fresh && extraCache.map && Date.now() - extraCache.at < 20000) return extraCache.map;
  const d = await safe(() => repo.docGet(MODS_COLL, EXTRA_ID), null);
  const map = d && d.map && typeof d.map === "object" ? d.map : {};
  extraCache = { at: Date.now(), map };
  return map;
}
async function extraRoleOf(repo, userId) {
  if (!userId) return "";
  const map = await loadExtra(repo);
  const r = map[userId] === "staff" ? "manager" : map[userId]; /* "Staff" was renamed to "Manager" */
  return EXTRA_ROLES.includes(r) ? r : "";
}

/* "Đăng xuất mọi thiết bị": tokens issued before this time stop working */
const revokeCache = new Map();
const TOKEN_TTL = 30 * 86400000;
async function tokenRevoked(repo, userId, payload) {
  /* only pre-upgrade tokens (no session id) use this; session tokens are revoked by removing the session */
  if (!userId || !payload || payload.sid) return false;
  const hit = revokeCache.get(userId);
  let before = 0;
  if (hit && Date.now() - hit.at < 20000) before = hit.before;
  else {
    const d = await safe(() => repo.docGet("sessrevoke", userId), null);
    before = Number(d && d.before) || 0;
    revokeCache.set(userId, { at: Date.now(), before });
    if (revokeCache.size > 2000) revokeCache.clear();
  }
  const issuedAt = Number(payload.exp || 0) - TOKEN_TTL;
  return before > 0 && issuedAt < before;
}

/* Site switches: maintenance mode and who may create accounts */
const FLAGS_ID = "site-flags";
const DEFAULT_FLAGS = { maintenance: { on: false, message: "" }, signup: { mode: "open", code: "" } };
let flagsCache = { at: 0, flags: null };
async function loadFlags(repo, fresh) {
  if (!fresh && flagsCache.flags && Date.now() - flagsCache.at < 10000) return flagsCache.flags;
  const d = await safe(() => repo.docGet("settings", FLAGS_ID), null);
  const flags = {
    maintenance: { ...DEFAULT_FLAGS.maintenance, ...((d && d.maintenance) || {}) },
    signup: { ...DEFAULT_FLAGS.signup, ...((d && d.signup) || {}) }
  };
  flagsCache = { at: Date.now(), flags };
  return flags;
}
/* what everyone may see (the invite code itself stays secret) */
function publicFlags(flags) {
  return { maintenance: { on: Boolean(flags.maintenance.on), message: flags.maintenance.message || "" }, signup: flags.signup.mode };
}
/* returns an error message, or "" when this sign-up may go ahead */
async function signupBlock(repo, inviteCode, viaOAuth) {
  const { signup } = await loadFlags(repo);
  if (signup.mode === "closed") return "Web đang tạm ngừng đăng ký tài khoản mới. Hỏi quản trị viên lớp nhé.";
  if (signup.mode === "code") {
    if (viaOAuth) return "Đăng ký mới cần mã mời: hãy tạo tài khoản bằng username & mật khẩu và nhập mã mời.";
    if (String(inviteCode || "").trim().toLowerCase() !== String(signup.code || "").trim().toLowerCase() || !signup.code) return "Cần mã mời đúng để tạo tài khoản. Hỏi quản trị viên lớp để lấy mã.";
  }
  return "";
}

const CHANNEL_LABEL = { "sanh-chung": "#sảnh-chung", "hoc-tap": "#học-tập", "ky-niem-6a7": "#kỷ-niệm-6a7" };
const ROOM_LABEL = { "phong-thoai": "Phòng thoại", "phong-video": "Phòng video" };
const dayOf = (iso) => {
  const d = new Date(new Date(iso).getTime() + 7 * 3600000); /* Vietnam time */
  return d.toISOString().slice(0, 10);
};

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
  if (!isRoot && !isTeacher) return sendJson(res, 403, { error: "Chỉ Admin, Giáo viên, Dev hoặc Manager mới dùng được trang quản lý." }), true;
  const myRole = isRoot ? "root" : currentUser.extra_role || "teacher";
  const myLevel = LEVEL[myRole] || 0;
  const levelOfRow = (row, mods, extra) =>
    lc(row.username) === ADMIN_USERNAME ? 9 : LEVEL[extra[row.id]] || (row.role === "teacher" ? 3 : mods.has(row.id) ? 1 : 0);
  const actor = currentUser.display_name || currentUser.username;
  const log = (action, target) =>
    safe(() => repo.docPut("logs", `log-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`, { actor, actorId: currentUser.id, action, target: String(target || "").slice(0, 160) }), null);

  const getTarget = async (id) => {
    const row = await safe(() => repo.getUserById(String(id || "")), null);
    if (!row) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." }), { error: true };
    const rootTarget = lc(row.username) === ADMIN_USERNAME;
    if (row.id === currentUser.id) return sendJson(res, 400, { error: "Không thể tự thay đổi tài khoản của chính mình ở đây." }), { error: true };
    if (rootTarget) return sendJson(res, 403, { error: "Không thể thay đổi tài khoản quản trị gốc 6a7." }), { error: true };
    if (!isRoot) {
      const [mods, extra] = await Promise.all([loadMods(repo), loadExtra(repo, true)]);
      if (levelOfRow(row, new Set(mods), extra) >= myLevel) return sendJson(res, 403, { error: "Bạn không quản lý được tài khoản cùng cấp hoặc cao hơn mình." }), { error: true };
    }
    return { row };
  };

  /* ---- server boost payments ---- */
  if (/^\/api\/adminx\/boost(\/|$)/.test(pathname)) return boost.handleAdmin({ ...ctx, log });

  /* ---- site notices and the 90-day inactivity preview ---- */
  if (pathname === "/api/adminx/notices") return notices.handleAdmin({ ...ctx, log });
  if (pathname === "/api/adminx/inactive" && method === "GET") return sendJson(res, 200, await inactive.preview(repo)), true;

  /* ---- full user list with roles, mutes, locks, coins, boosts and activity ---- */
  if (pathname === "/api/adminx/users" && method === "GET") {
    const [users, mods, extra, muteDocs, banDocs, msgs, sec, coinDocs, boostDocs] = await Promise.all([
      repo.listUsers(),
      loadMods(repo),
      loadExtra(repo, true),
      safe(() => repo.docList(MUTE_COLL), []),
      safe(() => repo.docList(BAN_COLL), []),
      safe(() => repo.listAllMessages(2000), []),
      safe(() => authx.adminSummary(repo), {}),
      safe(() => repo.docList("coin"), []),
      safe(() => repo.docList("boostu"), [])
    ]);
    const now = Date.now();
    /* full addresses only for Admin / root; others see a masked one */
    const showEmail = (e) => (myLevel >= 8 ? e : authx.maskEmail(e));
    const count = {};
    const lastMsg = {};
    for (const m of msgs || []) {
      count[m.authorId] = (count[m.authorId] || 0) + 1;
      if (!lastMsg[m.authorId] || m.createdAt > lastMsg[m.authorId]) lastMsg[m.authorId] = m.createdAt;
    }
    const mutes = Object.fromEntries((muteDocs || []).filter((d) => Number(d.until) > now).map((d) => [d.id, { until: Number(d.until), by: d.by || "" }]));
    const bans = Object.fromEntries((banDocs || []).filter((d) => !d.until || Number(d.until) > now).map((d) => [d.id, { until: Number(d.until) || 0, reason: d.reason || "", by: d.by || "", at: d.createdAt }]));
    const coinMap = Object.fromEntries((coinDocs || []).map((d) => [d.id, Number(d.balance) || 0]));
    const boostMap = Object.fromEntries((boostDocs || []).map((d) => [d.id, Number(d.count) || 0]));
    const list = users.map((u) => {
      const er = extra[u.id] === "staff" ? "manager" : extra[u.id];
      return {
        ...u,
        roleKey: u.isAdmin ? "root" : EXTRA_ROLES.includes(er) ? er : u.role === "teacher" ? "teacher" : mods.includes(u.id) ? "mod" : "student",
        messages: count[u.id] || 0,
        lastMessageAt: lastMsg[u.id] || "",
        coins: coinMap[u.id] || 0,
        boosts: boostMap[u.id] || 0,
        mutedUntil: mutes[u.id] ? mutes[u.id].until : 0,
        security: sec[u.id]
          ? { ...sec[u.id], email: showEmail(sec[u.id].email), pendingEmail: showEmail(sec[u.id].pendingEmail) }
          : { email: "", pendingEmail: "", emailVerified: false, requireVerify: false, twofa: { email: false, totp: false }, lastLogin: 0 },
        ban: bans[u.id] || null
      };
    });
    const grantable = ROLES.filter((r) => isRoot || LEVEL[r] < myLevel);
    return sendJson(res, 200, { users: list, me: { isRoot, isTeacher, role: myRole, level: myLevel, grantable }, roles: ROLES, labels: LABEL }), true;
  }

  /* ---- change role ---- */
  if (pathname === "/api/adminx/role" && method === "POST") {
    const body = await readJsonBody(req);
    const role = String(body.role || "");
    if (!ROLES.includes(role)) return sendJson(res, 400, { error: "Vai trò không hợp lệ." }), true;
    if (!isRoot && LEVEL[role] >= myLevel) return sendJson(res, 403, { error: `Bạn không cấp được vai trò ${LABEL[role]}.` }), true;
    const ids = (Array.isArray(body.userIds) ? body.userIds : [body.userId]).map(String).filter(Boolean).slice(0, 200);
    if (!ids.length) return sendJson(res, 400, { error: "Chưa chọn tài khoản." }), true;
    const mods = new Set(await loadMods(repo));
    const extra = { ...(await loadExtra(repo, true)) };
    const done = [];
    const skipped = [];
    for (const id of ids) {
      const row = await safe(() => repo.getUserById(id), null);
      if (!row || row.id === currentUser.id || lc(row.username) === ADMIN_USERNAME || (!isRoot && levelOfRow(row, mods, extra) >= myLevel)) {
        skipped.push(row ? row.username : id);
        continue;
      }
      const dbRole = role === "teacher" ? "teacher" : "student";
      if (row.role !== dbRole) await repo.setUserRole(row.id, dbRole);
      /* dev / staff also moderate chat */
      if (role === "mod" || role === "manager" || role === "dev" || role === "admin") mods.add(row.id);
      else mods.delete(row.id);
      if (EXTRA_ROLES.includes(role)) extra[row.id] = role;
      else delete extra[row.id];
      done.push(row.username);
    }
    await repo.docPut(MODS_COLL, MODS_ID, { ids: [...mods] });
    await repo.docPut(MODS_COLL, EXTRA_ID, { map: extra });
    extraCache = { at: Date.now(), map: extra };
    const label = LABEL[role];
    if (done.length) log(`role:${role}`, done.map((u) => `@${u}`).join(", "));
    return sendJson(res, 200, { ok: true, role, label, updated: done, skipped }), true;
  }

  /* ---- security: event log, manual email verification, 2FA reset ---- */
  if (pathname === "/api/adminx/security" && method === "GET") {
    if (!isRoot && myLevel < 3) return sendJson(res, 403, { error: "Chỉ admin, giáo viên hoặc dev mới xem được nhật ký bảo mật." }), true;
    const list = (await safe(() => repo.docList("secevents"), []))
      .sort((a, b) => Number(b.at) - Number(a.at))
      .slice(0, 300)
      .map((e) => ({ at: e.at, type: e.type, username: e.username, ip: myLevel >= 8 ? e.ip : "", device: e.device, detail: e.detail }));
    return sendJson(res, 200, { events: list }), true;
  }
  if (pathname === "/api/adminx/verify-email" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    const r = await authx.adminVerifyEmail(repo, row.id);
    if (r.error) return sendJson(res, 400, r), true;
    await authx.logEvent(repo, row, "email-verified-by-admin", req, actor);
    log("verify-email", `@${row.username}`);
    return sendJson(res, 200, { ok: true }), true;
  }
  if (pathname === "/api/adminx/reset-2fa" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    await authx.adminReset2fa(repo, row.id);
    await authx.revokeAll(repo, row.id);
    await authx.logEvent(repo, row, "2fa-reset-by-admin", req, actor);
    log("reset-2fa", `@${row.username}`);
    return sendJson(res, 200, { ok: true }), true;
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
    await authx.revokeAll(repo, row.id); /* the old password's sessions stop working */
    await authx.logEvent(repo, row, "password-reset-by-admin", req, actor);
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

  /* =================== Trung tâm điều hành =================== */
  const chatx = require("./chatx");
  const { push, background } = ctx;
  const needLevel = (n, what) => {
    if (isRoot || myLevel >= n) return false;
    sendJson(res, 403, { error: `Chỉ ${n >= 3 ? "admin, giáo viên hoặc dev" : "admin, giáo viên, dev hoặc staff"} mới ${what}.` });
    return true;
  };

  /* v2 "Siêu công cụ" */
  if (pathname.startsWith("/api/adminx/plus/")) return adminplus.handlePlus({ ...ctx, log, needLevel, getTarget, isRoot, actor });

  /* overview: stats, live calls, channel rules */
  if (pathname === "/api/adminx/control" && method === "GET") {
    const [users, msgs, calls, callDocs, rules] = await Promise.all([
      repo.listUsers(),
      safe(() => repo.listAllMessages(3000), []),
      safe(() => repo.listAllCalls(), []),
      safe(() => repo.docList("calls"), []),
      chatx.loadRules(repo, true)
    ]);
    const now = Date.now();
    const pub = (msgs || []).filter((m) => !String(m.channel).startsWith("dm:"));
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(dayOf(new Date(now - i * 86400000).toISOString()));
    const perDay = Object.fromEntries(days.map((d) => [d, 0]));
    const top = {};
    const active24 = new Set();
    let m24 = 0;
    for (const m of msgs || []) {
      const t = Date.parse(m.createdAt);
      const d = dayOf(m.createdAt);
      if (d in perDay) perDay[d] += 1;
      if (now - t < 86400000) { m24 += 1; active24.add(m.authorId); }
      if (now - t < 7 * 86400000 && !/^msg-call/.test(m.id)) top[m.authorId] = (top[m.authorId] || 0) + 1;
    }
    const byId = new Map(users.map((u) => [u.id, u]));
    const live = (calls || []).filter((c) => now - Number(c.lastSeen) < 45000);
    const rooms = {};
    for (const c of live) (rooms[c.roomId] = rooms[c.roomId] || []).push({ name: c.displayName || c.username, video: c.video, muted: c.muted });
    for (const d of callDocs || []) rooms[d.id] = rooms[d.id] || [];
    const callList = Object.entries(rooms)
      .filter(([room]) => !room.startsWith("dm:") || isRoot)
      .map(([room, people]) => {
        const doc = (callDocs || []).find((d) => d.id === room) || {};
        const starter = byId.get(doc.by);
        return { room, label: ROOM_LABEL[room] || (room.startsWith("grp:") ? "Cuộc gọi nhóm" : "Cuộc gọi riêng"), people, startedAt: Number(doc.startedAt) || 0, by: starter ? starter.displayName : "", stuck: people.length === 0 };
      });
    return sendJson(res, 200, {
      me: { isRoot, role: myRole, level: myLevel },
      stats: {
        users: users.length,
        newUsers7d: users.filter((u) => now - Date.parse(u.createdAt || 0) < 7 * 86400000).length,
        online: users.filter((u) => u.presence === "online" || u.presence === "idle" || u.presence === "dnd").length,
        messages24h: m24,
        active24h: active24.size,
        publicMessages: pub.length,
        perDay: days.map((d) => ({ day: d, n: perDay[d] })),
        top: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ id, name: (byId.get(id) || {}).displayName || "?", n }))
      },
      calls: callList,
      flags: await loadFlags(repo, true),
      app: ctx.appRelease ? await safe(() => ctx.appRelease(), null) : null,
      channels: Object.entries(CHANNEL_LABEL).map(([id, label]) => ({ id, label, rule: rules[id] || { locked: false, slow: 0 } }))
    }), true;
  }

  /* maintenance mode + sign-up rules */
  if (pathname === "/api/adminx/flags" && method === "POST") {
    if (needLevel(3, "đổi chế độ bảo trì / đăng ký")) return true;
    const body = await readJsonBody(req);
    const cur = await loadFlags(repo, true);
    const next = {
      maintenance: body.maintenance ? { on: Boolean(body.maintenance.on), message: String(body.maintenance.message || "").trim().slice(0, 300) } : cur.maintenance,
      signup: body.signup
        ? { mode: ["open", "closed", "code"].includes(body.signup.mode) ? body.signup.mode : "open", code: String(body.signup.code || "").trim().slice(0, 40) }
        : cur.signup
    };
    if (next.signup.mode === "code" && !next.signup.code) return sendJson(res, 400, { error: "Nhập mã mời trước khi bật chế độ cần mã mời." }), true;
    await repo.docPut("settings", FLAGS_ID, next);
    flagsCache = { at: Date.now(), flags: next };
    if (body.maintenance) log("maintenance", next.maintenance.on ? `bật: ${next.maintenance.message || "(không lời nhắn)"}` : "tắt");
    if (body.signup) log("signup", next.signup.mode);
    return sendJson(res, 200, { ok: true, flags: next }), true;
  }

  /* push notification to everyone's devices (no chat message) */
  if (pathname === "/api/adminx/push" && method === "POST") {
    if (needLevel(3, "gửi thông báo đẩy cho cả lớp")) return true;
    const body = await readJsonBody(req);
    const title = String(body.title || "").trim().slice(0, 80);
    const text = String(body.body || "").trim().slice(0, 200);
    if (!title) return sendJson(res, 400, { error: "Nhập tiêu đề thông báo." }), true;
    const url = /^\/[a-z0-9/?=&_.-]*$/i.test(String(body.url || "")) ? String(body.url) : "/dashboard";
    if (push && background) background(() => push.notify(repo, { recipients: "all", exceptId: "", payload: { type: "announce", title: `📣 ${title}`, body: text, tag: `push-${Date.now()}`, url } }));
    log("push", title);
    return sendJson(res, 200, { ok: true }), true;
  }

  /* chat history of a public channel as CSV */
  if (pathname === "/api/adminx/export" && method === "GET") {
    const ch = String(ctx.parsedUrl ? ctx.parsedUrl.searchParams.get("channel") || "" : "");
    if (!CHANNEL_LABEL[ch]) return sendJson(res, 400, { error: "Kênh không hợp lệ." }), true;
    const list = (await safe(() => repo.listAllMessages(5000), [])).filter((m) => m.channel === ch).reverse();
    const esc = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const csv = [["Thời gian", "Tên", "Username", "Nội dung", "Tệp"]]
      .concat(list.map((m) => [new Date(m.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }), m.displayName, m.username, m.text, m.attachmentName || ""]))
      .map((r) => r.map(esc).join(","))
      .join("\r\n");
    log("export", `${CHANNEL_LABEL[ch]} · ${list.length} tin`);
    return sendJson(res, 200, { filename: `6a7-${ch}-${new Date().toISOString().slice(0, 10)}.csv`, csv: `\ufeff${csv}`, count: list.length }), true;
  }

  /* force-end a call (also clears calls stuck with nobody inside) */
  if (pathname === "/api/adminx/call/end" && method === "POST") {
    const body = await readJsonBody(req);
    const room = String(body.room || "");
    if (!room || (room.startsWith("dm:") && !isRoot)) return sendJson(res, 400, { error: "Phòng gọi không hợp lệ." }), true;
    const parts = (await safe(() => repo.listAllCalls(), [])).filter((c) => c.roomId === room);
    for (const p of parts) await safe(() => repo.leaveCall(room, p.peerId), null);
    const doc = await safe(() => repo.docGet("calls", room), null);
    await safe(() => repo.docDelete("calls", room), null);
    if (doc) {
      const dur = Math.max(0, (Date.now() - Number(doc.startedAt || Date.now())) / 1000);
      await safe(() => repo.createMessage({
        id: `msg-callend-adm-${Date.now()}`,
        channel: doc.channel || "sanh-chung",
        authorId: doc.by || currentUser.id,
        text: `📞 Cuộc gọi ${doc.video ? "video" : "thoại"} đã được quản trị viên kết thúc`,
        attachment: { kind: "call", event: "end", room, video: Boolean(doc.video), durationSec: Math.round(dur), name: "call", mime: "", size: 0 },
        createdAt: new Date().toISOString()
      }), null);
    }
    log("call:end", ROOM_LABEL[room] || room);
    return sendJson(res, 200, { ok: true, removed: parts.length }), true;
  }

  /* channel lock / slow mode */
  if (pathname === "/api/adminx/rules" && method === "POST") {
    const body = await readJsonBody(req);
    const ch = String(body.channel || "");
    if (!CHANNEL_LABEL[ch]) return sendJson(res, 400, { error: "Kênh không hợp lệ." }), true;
    const map = { ...(await chatx.loadRules(repo, true)) };
    const slow = [0, 5, 10, 30, 60, 300].includes(Number(body.slow)) ? Number(body.slow) : 0;
    map[ch] = { locked: Boolean(body.locked), slow };
    if (!map[ch].locked && !slow) delete map[ch];
    await chatx.saveRules(repo, map);
    log("chat:rules", `${CHANNEL_LABEL[ch]} → ${body.locked ? "khóa" : "mở"}${slow ? `, chậm ${slow}s` : ""}`);
    return sendJson(res, 200, { ok: true, rule: map[ch] || { locked: false, slow: 0 } }), true;
  }

  /* announcement into a channel (optionally @everyone + push to all) */
  if (pathname === "/api/adminx/announce" && method === "POST") {
    const body = await readJsonBody(req);
    const ch = String(body.channel || "sanh-chung");
    if (!CHANNEL_LABEL[ch]) return sendJson(res, 400, { error: "Kênh không hợp lệ." }), true;
    const raw = String(body.text || "").trim().slice(0, 1500);
    if (!raw) return sendJson(res, 400, { error: "Nội dung thông báo đang trống." }), true;
    const text = `📢 THÔNG BÁO: ${raw}${body.everyone && !/@(everyone|all)\b/i.test(raw) ? " @everyone" : ""}`;
    const id = `msg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const createdAt = new Date().toISOString();
    await repo.createMessage({ id, channel: ch, authorId: currentUser.id, text, attachment: null, createdAt });
    if (body.pin) await safe(() => repo.toggleMessagePin(id), null);
    const mentions = chatx.parseMentions(text, await repo.listUsers());
    await safe(() => chatx.afterSend(repo, background, { id, channel: ch, createdAt, mentions, replyTo: null }), null);
    if (body.everyone && push && background) {
      background(() => push.notify(repo, {
        recipients: "all",
        exceptId: currentUser.id,
        payload: { type: "message", title: `📢 Thông báo từ ${actor}`, body: raw.slice(0, 160), channel: ch, tag: `announce-${id}`, url: `/chat?channel=${encodeURIComponent(ch)}` }
      }));
    }
    log("announce", `${CHANNEL_LABEL[ch]}: ${raw.slice(0, 80)}`);
    return sendJson(res, 200, { ok: true, id }), true;
  }

  /* wipe a channel's recent messages (spam raid) */
  if (pathname === "/api/adminx/purge-channel" && method === "POST") {
    if (needLevel(3, "dọn cả kênh")) return true;
    const body = await readJsonBody(req);
    const ch = String(body.channel || "");
    if (!CHANNEL_LABEL[ch]) return sendJson(res, 400, { error: "Kênh không hợp lệ." }), true;
    const minutes = Math.max(1, Math.min(7 * 1440, Number(body.minutes) || 10));
    const since = Date.now() - minutes * 60000;
    const list = (await safe(() => repo.listAllMessages(3000), [])).filter((m) => m.channel === ch && Date.parse(m.createdAt) >= since);
    for (const m of list) await safe(() => repo.deleteMessage(m.id), null);
    log("purge:channel", `${CHANNEL_LABEL[ch]} · ${minutes} phút · ${list.length} tin`);
    return sendJson(res, 200, { ok: true, deleted: list.length }), true;
  }

  /* delete one person's recent public messages */
  if (pathname === "/api/adminx/purge-user" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    const minutes = Number(body.minutes) || 0; /* 0 = everything loaded */
    const since = minutes ? Date.now() - minutes * 60000 : 0;
    const list = (await safe(() => repo.listAllMessages(3000), [])).filter((m) => m.authorId === row.id && !String(m.channel).startsWith("dm:") && Date.parse(m.createdAt) >= since);
    for (const m of list) await safe(() => repo.deleteMessage(m.id), null);
    log("purge:user", `@${row.username} · ${minutes ? `${minutes} phút` : "tất cả"} · ${list.length} tin`);
    return sendJson(res, 200, { ok: true, deleted: list.length }), true;
  }

  /* one person's recent public messages (DMs stay private) */
  if (pathname === "/api/adminx/user-messages" && method === "GET") {
    const uid = String(ctx.parsedUrl ? ctx.parsedUrl.searchParams.get("userId") || "" : "");
    const list = (await safe(() => repo.listAllMessages(3000), []))
      .filter((m) => m.authorId === uid && !String(m.channel).startsWith("dm:"))
      .slice(0, 60)
      .map((m) => ({ id: m.id, channel: m.channel, where: CHANNEL_LABEL[m.channel] || (String(m.channel).startsWith("grp:") ? "nhóm" : m.channel), text: m.text, attachment: m.attachmentKind || "", createdAt: m.createdAt }));
    return sendJson(res, 200, { messages: list }), true;
  }

  /* sign a person out on every device */
  if (pathname === "/api/adminx/logout" && method === "POST") {
    const body = await readJsonBody(req);
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    await authx.revokeAll(repo, row.id); /* ends every session and every older token */
    revokeCache.delete(row.id);
    await authx.logEvent(repo, row, "logout-all-by-admin", req, actor);
    log("logout-all", `@${row.username}`);
    return sendJson(res, 200, { ok: true }), true;
  }

  /* ---- admin grant/deduct coins ---- */
  if (pathname === "/api/adminx/coins/grant" && method === "POST") {
    const body = await readJsonBody(req);
    const delta = Math.floor(Number(body.delta));
    if (!delta || Math.abs(delta) > 100000) return sendJson(res, 400, { error: "Số coin phải khác 0 và nhỏ hơn 100.000." }), true;
    const user = await safe(async () => (body.userId ? await repo.getUserById(String(body.userId)) : await repo.getUserByUsername(String(body.username || "").trim().replace(/^@/, ""))), null);
    if (!user) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." }), true;
    const c = await boost.grantCoins(repo, user.id, delta, body.reason || `Admin ${actor}`);
    log("coins:grant", `@${user.username} ${delta > 0 ? "+" : ""}${delta}`);
    return sendJson(res, 200, { ok: true, balance: c.balance }), true;
  }

  /* ---- admin streak inspector & restorer ---- */
  if (pathname === "/api/adminx/streaks" && method === "GET") {
    const [all, users] = await Promise.all([streak.listAll(repo), repo.listUsers()]);
    const byId = Object.fromEntries((users || []).map((u) => [u.id, u]));
    const items = all
      .map((s) => ({
        ...s,
        userA: byId[s.a] ? { id: s.a, username: byId[s.a].username, displayName: byId[s.a].displayName } : { id: s.a, username: s.a, displayName: s.a },
        userB: byId[s.b] ? { id: s.b, username: byId[s.b].username, displayName: byId[s.b].displayName } : { id: s.b, username: s.b, displayName: s.b }
      }))
      .sort((x, y) => (y.count || 0) - (x.count || 0) || (y.best || 0) - (x.best || 0));
    return sendJson(res, 200, { items }), true;
  }
  if (pathname === "/api/adminx/streaks/set" && method === "POST") {
    const body = await readJsonBody(req);
    const findU = async (val) => {
      const v = String(val || "").trim().replace(/^@/, "");
      if (!v) return null;
      return (await safe(() => repo.getUserById(v), null)) || (await safe(() => repo.getUserByUsername(v), null));
    };
    const ua = await findU(body.a);
    const ub = await findU(body.b);
    if (!ua || !ub || ua.id === ub.id) return sendJson(res, 400, { error: "Chọn 2 tài khoản khác nhau hợp lệ." }), true;
    const n = Math.max(0, Math.min(9999, Math.floor(Number(body.count) || 0)));
    const st = await streak.setStreak(repo, ua.id, ub.id, n);
    log("streak:set", `@${ua.username} & @${ub.username} -> ${n} ngày`);
    return sendJson(res, 200, { ok: true, streak: st }), true;
  }

  /* ---- giftcodes manager ---- */
  if (pathname === "/api/adminx/giftcodes" && method === "GET") {
    const list = (await safe(() => repo.docList("giftcodes"), [])).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    return sendJson(res, 200, { items: list }), true;
  }
  if (pathname === "/api/adminx/giftcodes" && method === "POST") {
    const body = await readJsonBody(req);
    const code = String(body.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
    if (code.length < 3) return sendJson(res, 400, { error: "Mã giftcode cần ít nhất 3 ký tự chữ/số." }), true;
    const coins = Math.max(0, Math.min(50000, Math.floor(Number(body.coins) || 0)));
    const boosts = Math.max(0, Math.min(50, Math.floor(Number(body.boosts) || 0)));
    if (!coins && !boosts) return sendJson(res, 400, { error: "Chọn thưởng Coin hoặc Boost > 0." }), true;
    const maxUses = Math.max(0, Math.min(1000, Math.floor(Number(body.maxUses) || 0)));
    const rec = { code, coins, boosts, maxUses, usedBy: [], createdAt: Date.now(), by: actor };
    await repo.docPut("giftcodes", code, rec);
    log("giftcode:create", `${code} (+${coins} coin, +${boosts} boost)`);
    return sendJson(res, 201, { ok: true, item: rec }), true;
  }
  if (pathname === "/api/adminx/giftcodes" && method === "DELETE") {
    const code = String((ctx.parsedUrl && ctx.parsedUrl.searchParams.get("code")) || "").trim().toUpperCase();
    if (!code) return sendJson(res, 400, { error: "Thiếu mã giftcode." }), true;
    await safe(() => repo.docDelete("giftcodes", code), null);
    log("giftcode:delete", code);
    return sendJson(res, 200, { ok: true }), true;
  }

  /* ---- 1001 Admin Toolkit (banner, X2 coin, airdrop, live poll, bulk ops, DB ping) ---- */
  if (pathname === "/api/adminx/toolkit" && method === "GET") {
    const t0 = Date.now();
    const [banner, coinMult, poll, giftcodes, streaks, memories, guestbook, users, boostCount] = await Promise.all([
      safe(() => repo.docGet("settings", "top-banner"), null),
      safe(() => repo.docGet("settings", "coin-mult"), null),
      safe(() => repo.docGet("settings", "live-poll"), null),
      safe(() => repo.docList("giftcodes"), []),
      streak.listAll(repo),
      safe(() => repo.docList("memories"), []),
      safe(() => repo.docList("guestbook"), []),
      repo.listUsers(),
      boost.serverCount(repo)
    ]);
    const latencyMs = Date.now() - t0;
    const byId = Object.fromEntries((users || []).map((u) => [u.id, u]));
    return sendJson(res, 200, {
      engine: repo.engine || "unknown",
      latencyMs,
      counts: {
        users: (users || []).length,
        boosts: boostCount,
        pendingMemories: (memories || []).filter((m) => m.status === "pending").length,
        pendingGuestbook: (guestbook || []).filter((g) => g.status === "pending").length,
        activeStreaks: streaks.filter((s) => s.visible).length,
        giftcodes: (giftcodes || []).length
      },
      banner: banner || { on: false, style: "info", icon: "📢", text: "", linkText: "", linkHref: "" },
      coinMult: coinMult || { mult: 1, label: "" },
      poll: poll || { on: false, question: "", options: [], votes: {} },
      giftcodes: (giftcodes || []).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)),
      streaks: streaks
        .map((s) => ({
          ...s,
          nameA: byId[s.a] ? `${byId[s.a].displayName} (@${byId[s.a].username})` : s.a,
          nameB: byId[s.b] ? `${byId[s.b].displayName} (@${byId[s.b].username})` : s.b
        }))
        .sort((x, y) => (y.count || 0) - (x.count || 0) || (y.best || 0) - (x.best || 0))
    }), true;
  }
  if (pathname === "/api/adminx/toolkit" && method === "POST") {
    const body = await readJsonBody(req);
    const act = String(body.action || "");
    if (act === "banner") {
      const b = {
        on: Boolean(body.on),
        style: ["info", "celebrate", "warn", "boost"].includes(body.style) ? body.style : "info",
        icon: String(body.icon || "📢").slice(0, 8),
        text: String(body.text || "").trim().slice(0, 200),
        linkText: String(body.linkText || "").trim().slice(0, 40),
        linkHref: String(body.linkHref || "").trim().slice(0, 140),
        updatedAt: Date.now()
      };
      await repo.docPut("settings", "top-banner", b);
      log("toolkit:banner", b.on ? `Bật: ${b.text.slice(0, 60)}` : "Tắt banner");
      return sendJson(res, 200, { ok: true, banner: b }), true;
    }
    if (act === "coin-mult") {
      const mult = Number(body.mult) === 2 ? 2 : 1;
      const rec = { mult, label: mult === 2 ? "Sự kiện X2 Coin" : "", updatedAt: Date.now() };
      await repo.docPut("settings", "coin-mult", rec);
      log("toolkit:coin-mult", `X${mult} Coin`);
      return sendJson(res, 200, { ok: true, coinMult: rec }), true;
    }
    if (act === "airdrop-coins") {
      const amount = Math.floor(Number(body.amount));
      if (!(amount >= 1 && amount <= 5000)) return sendJson(res, 400, { error: "Số coin airdrop từ 1 đến 5.000." }), true;
      const reason = String(body.reason || "Airdrop toàn lớp 6A7").trim().slice(0, 80);
      const users = await repo.listUsers();
      for (const u of users) await boost.grantCoins(repo, u.id, amount, reason);
      log("toolkit:airdrop", `+${amount} coin cho ${users.length} tài khoản`);
      return sendJson(res, 200, { ok: true, count: users.length, amount }), true;
    }
    if (act === "live-poll") {
      const on = Boolean(body.on);
      const question = String(body.question || "").trim().slice(0, 160);
      const options = (Array.isArray(body.options) ? body.options : String(body.options || "").split("\n"))
        .map((x) => String(x || "").trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6);
      if (on && (!question || options.length < 2)) return sendJson(res, 400, { error: "Cần câu hỏi và ít nhất 2 lựa chọn." }), true;
      const prev = (await safe(() => repo.docGet("settings", "live-poll"), null)) || {};
      const resetVotes = Boolean(body.resetVotes) || prev.question !== question;
      const rec = { id: `poll-${Date.now().toString(36)}`, on, question, options, votes: resetVotes ? {} : prev.votes || {}, updatedAt: Date.now() };
      await repo.docPut("settings", "live-poll", rec);
      log("toolkit:poll", on ? `Mở: ${question.slice(0, 60)}` : "Đóng bình chọn");
      return sendJson(res, 200, { ok: true, poll: rec }), true;
    }
    if (act === "approve-all-pending") {
      const [mems, gbs] = await Promise.all([safe(() => repo.docList("memories"), []), safe(() => repo.docList("guestbook"), [])]);
      let approved = 0;
      for (const m of (mems || []).filter((x) => x.status === "pending")) {
        await repo.docPut("memories", m.id, { ...m, status: "published" });
        approved++;
      }
      for (const g of (gbs || []).filter((x) => x.status === "pending")) {
        await repo.docPut("guestbook", g.id, { ...g, status: "published" });
        approved++;
      }
      log("toolkit:approve-all", `Duyệt ${approved} mục chờ`);
      return sendJson(res, 200, { ok: true, approved }), true;
    }
    if (act === "cleanup-expired") {
      const now = Date.now();
      let cleaned = 0;
      for (const coll of ["otp", "rl", "oauthcode"]) {
        const docs = await safe(() => repo.docList(coll), []);
        for (const d of docs || []) {
          const exp = Number(d.exp || d.until || d.expiresAt || 0);
          if ((exp && exp < now) || (d.createdAt && now - Date.parse(d.createdAt) > 24 * 3600000)) {
            await safe(() => repo.docDelete(coll, d.id), null);
            cleaned++;
          }
        }
      }
      log("toolkit:cleanup", `Dọn ${cleaned} bản ghi tạm hết hạn`);
      return sendJson(res, 200, { ok: true, cleaned }), true;
    }
    if (act === "ping-db") {
      const t0 = Date.now();
      const users = await repo.listUsers();
      const latencyMs = Date.now() - t0;
      return sendJson(res, 200, { ok: true, engine: repo.engine || "unknown", latencyMs, users: users.length }), true;
    }
    return sendJson(res, 400, { error: "Thao tác không hợp lệ." }), true;
  }

  return false;
}

module.exports = { handleAdminX, banOf, banMessage, extraRoleOf, tokenRevoked, loadFlags, publicFlags, signupBlock, ROLES, LABEL };
