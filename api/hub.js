"use strict";

const crypto = require("crypto");
const dbLib = require("../lib/db");
const v2 = require("../lib/v2");
const push = require("../lib/push");
const extras = require("../lib/extras");
const chatx = require("../lib/chatx");
const adminx = require("../lib/adminx");
const notices = require("../lib/notices");
const inactive = require("../lib/inactive");
const boost = require("../lib/boost");
const streak = require("../lib/streak");
const authx = require("../lib/authx");

/* Keep work alive after the response on Vercel (waitUntil); plain promise locally. */
let vercelWaitUntil = null;
try {
  vercelWaitUntil = require("@vercel/functions").waitUntil;
} catch {
  vercelWaitUntil = null;
}
function background(task) {
  const p = Promise.resolve().then(task).catch((err) => console.error("[bg]", err && err.message));
  try {
    if (vercelWaitUntil) vercelWaitUntil(p);
  } catch {}
  return p;
}

const CALL_ROOM_LABEL = { "phong-thoai": "Phòng thoại", "phong-video": "Phòng video" };
const callChannelOf = (roomId) => (roomId.startsWith("dm:") || roomId.startsWith("grp:") ? roomId : "sanh-chung");
const fmtDuration = (sec) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} giờ ${m} phút`;
  if (m) return `${m} phút ${s % 60} giây`;
  return `${s} giây`;
};

/* Post "call ended" notices for rooms that emptied out (idempotent: fixed message id). */
async function finalizeCalls(repo, counts, callDocs) {
  const now = Date.now();
  for (const c of callDocs || []) {
    if ((counts[c.id] || 0) > 0 || now - Number(c.startedAt || 0) < 8000) continue;
    await Promise.resolve().then(() => repo.docDelete("calls", c.id)).catch(() => {});
    const dur = (now - Number(c.startedAt || now)) / 1000;
    await Promise.resolve(
      repo.createMessage({
        id: `msg-callend-${crypto.createHash("sha1").update(`${c.id}|${c.startedAt}`).digest("hex").slice(0, 16)}`,
        channel: c.channel || callChannelOf(c.id),
        authorId: c.by,
        text: `📞 Cuộc gọi ${c.video ? "video" : "thoại"} đã kết thúc · ${fmtDuration(dur)}`,
        attachment: { kind: "call", event: "end", room: c.id, video: Boolean(c.video), durationSec: Math.round(dur), name: "call", mime: "", size: 0 },
        createdAt: new Date().toISOString()
      })
    ).catch(() => {});
  }
}

const MAX_BODY_BYTES = 4.5 * 1024 * 1024;
const MAX_ATTACHMENT_LEN = 3.2 * 1024 * 1024;
const MAX_HTML_LEN = 1.5 * 1024 * 1024;
const MAX_PROJECT_LEN = 3.5 * 1024 * 1024;

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === "object") return resolve(req.body);
    if (typeof req.body === "string") {
      try { return resolve(req.body ? JSON.parse(req.body) : {}); }
      catch { return reject(new Error("INVALID_JSON")); }
    }
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(new Error("INVALID_JSON")); }
    });
    req.on("error", reject);
  });
}

function resolveApiPathname(parsedUrl) {
  const rewritten = parsedUrl.searchParams.get("__path");
  if (rewritten) {
    return "/api/" + String(rewritten).replace(/^\/+|\/+$/g, "");
  }
  return parsedUrl.pathname.replace(/\/+$/, "") || "/";
}

/* Replace inline base64 attachments with a URL so chat polls stay small */
/* <img>/<audio> requests carry no login token, so private-chat files get a signed link
   that only people who can already read the message ever receive. */
const attSig = (secret, id) => crypto.createHmac("sha256", String(secret)).update(`att|${id}`).digest("hex").slice(0, 32);
function lightMessages(list, secret) {
  return (list || []).map((m) => {
    if (!m.attachment || !m.attachment.dataUrl) return m;
    const { dataUrl, ...att } = m.attachment;
    return { ...m, attachment: { ...att, url: `/api/messages/att/${encodeURIComponent(m.id)}?k=${attSig(secret, m.id)}` } };
  });
}

function issueUserToken(userRow, secret, sid) {
  const formatted = dbLib.formatUserRow(userRow);
  return dbLib.signToken(
    {
      id: userRow.id,
      username: userRow.username,
      displayName: formatted.displayName,
      avatarColor: formatted.avatarColor,
      badges: formatted.badges,
      role: formatted.role,
      ...(sid ? { sid } : {}),
      exp: Date.now() + 30 * 86400000
    },
    secret
  );
}

async function getAuthUser(req, repo, secret) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return null;
  const payload = dbLib.verifyToken(auth.slice(7).trim(), secret);
  /* scoped tokens (admin console, 2FA tickets) are never account sessions */
  if (!payload || !payload.id || payload.scope) return null;
  if (await adminx.tokenRevoked(repo, payload.id, payload)) return null; /* "đăng xuất mọi thiết bị" */
  if (!(await authx.sessionValid(repo, payload))) return null; /* session revoked or signed out */
  req.__tokenPayload = payload;
  const row = await repo.getUserById(payload.id);
  if (row) authx.touchSession(repo, payload, req).catch(() => {});
  return row || (await repo.ensureUserFromTokenPayload(payload));
}

/* Latest "app-v*" GitHub release → download links per platform (cached per instance) */
const APP_REPO = process.env.APP_RELEASE_REPO || "lokodayne/6a7";
let releaseCache = { at: 0, data: null };
function platformOf(name) {
  const n = name.toLowerCase();
  if (n.endsWith(".apk")) return { os: "android", kind: "APK" };
  if (n.endsWith(".dmg")) return { os: "mac", kind: "DMG" };
  if (n.endsWith(".app.tar.gz")) return null;
  if (n.endsWith("-setup.exe") || n.endsWith(".exe")) return { os: "windows", kind: "EXE" };
  if (n.endsWith(".msi")) return { os: "windows", kind: "MSI" };
  if (n.endsWith(".appimage")) return { os: "linux", kind: "AppImage" };
  if (n.endsWith(".deb")) return { os: "linux", kind: "DEB" };
  if (n.endsWith(".rpm")) return { os: "linux", kind: "RPM" };
  return null;
}
async function latestAppRelease() {
  if (releaseCache.data && Date.now() - releaseCache.at < 300000) return releaseCache.data;
  let data = { ok: false, version: "", assets: [], downloads: 0 };
  try {
    const r = await fetch(`https://api.github.com/repos/${APP_REPO}/releases?per_page=10`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "6a7-site" }
    });
    if (r.ok) {
      const list = await r.json();
      /* newest files for each OS: a release still building keeps showing the previous files for the other OSes */
      const rels = (Array.isArray(list) ? list : []).filter((x) => !x.draft && /^app-v/.test(x.tag_name || ""));
      const assets = [];
      const have = new Set();
      let total = 0;
      let newest = null;
      for (const rel of rels) {
        const mine = (rel.assets || [])
          .map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size, downloads: a.download_count || 0, version: String(rel.tag_name).replace(/^app-v/, ""), ...platformOf(a.name) }))
          .filter((a) => a.os);
        total += mine.reduce((n, a) => n + a.downloads, 0);
        const fresh = mine.filter((a) => !have.has(a.os));
        if (fresh.length && !newest) newest = rel;
        assets.push(...fresh);
        for (const a of fresh) have.add(a.os);
      }
      if (newest) {
        data = {
          ok: true,
          version: String(newest.tag_name).replace(/^app-v/, ""),
          publishedAt: newest.published_at,
          page: newest.html_url,
          assets,
          downloads: total
        };
      }
    }
  } catch {}
  if (data.ok || !releaseCache.data) releaseCache = { at: Date.now(), data };
  return releaseCache.data;
}

async function handler(req, res) {
  try {
    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = resolveApiPathname(parsedUrl);
    const method = (req.method || "GET").toUpperCase();

    const repo = (await dbLib.getRepo());
    const secret = (await repo.getAuthSecret());
    /* Call cleanup: awaited only on call routes; elsewhere at most every 15 s, off the response path */
    if (pathname.startsWith("/api/call/")) await repo.pruneStaleCalls();
    else if (Date.now() - (globalThis.__6a7LastPrune || 0) > 15000) {
      globalThis.__6a7LastPrune = Date.now();
      background(() => repo.pruneStaleCalls());
    }
    let currentUser = await getAuthUser(req, repo, secret);
    /* Locked accounts act as signed out everywhere */
    if (currentUser && String(currentUser.username || "").toLowerCase() !== dbLib.ADMIN_USERNAME) {
      const ban = await adminx.banOf(repo, currentUser.id);
      if (ban) {
        if (pathname === "/api/bootstrap" || pathname === "/api/chat/sync" || pathname.startsWith("/api/auth/")) currentUser = null;
        else return sendJson(res, 403, { error: adminx.banMessage(ban), banned: true });
      }
    }
    /* Admin / Dev / Staff accounts get teacher-level access for this request (the stored role is untouched) */
    if (currentUser && currentUser.role !== "teacher") {
      const xr = await adminx.extraRoleOf(repo, currentUser.id);
      if (xr) currentUser = { ...currentUser, real_role: currentUser.role, role: "teacher", extra_role: xr };
    }

    /* ---------- New accounts must verify their email before posting anything ---------- */
    if (currentUser && method !== "GET" && !/^\/api\/(auth|account|presence|push|notices|chat\/(typing|sync)|bootstrap|app)(\/|$)/.test(pathname)) {
      if (await authx.needsVerification(repo, currentUser)) {
        return sendJson(res, 403, { error: "Xác minh email trước để dùng tính năng này. Kiểm tra hộp thư (cả mục Spam) hoặc gửi lại email trong Cài đặt → Bảo mật.", needVerify: true });
      }
    }

    /* ---------- Account security: email, password reset, 2FA, sessions, export, delete ---------- */
    if (/^\/api\/(auth\/(forgot|reset|email\/verify|2fa\/(send|verify)|logout)|account\/)/.test(pathname)) {
      const handled = await authx.handleAuthX({
        req, res, pathname, method, repo, secret, currentUser, readJsonBody, sendJson, background,
        issueUserToken, tokenPayload: req.__tokenPayload || null
      });
      if (handled) return;
    }

    /* ---------- App downloads: latest GitHub release, cached 5 min ---------- */
    if (pathname === "/api/app/releases" && method === "GET") {
      return sendJson(res, 200, await latestAppRelease());
    }

    /* ---------- Real online status (heartbeat) ---------- */
    if (pathname === "/api/presence" && method === "POST") {
      if (!currentUser) return sendJson(res, 200, { ok: false });
      const off = parsedUrl.searchParams.get("off") === "1";
      await repo.touchUser(currentUser.id, off ? 0 : Date.now());
      return sendJson(res, 200, { ok: true });
    }
    /* Any signed-in request counts as activity; written at most every 25 s */
    if (currentUser && Date.now() - (Number(currentUser.last_seen) || 0) > 25000) {
      currentUser.last_seen = Date.now();
      Promise.resolve().then(() => repo.touchUser(currentUser.id)).catch(() => {});
    }

    /* Accounts nobody opened for 90 days are deleted: checked now and then, off the response path */
    if (Date.now() - (globalThis.__6a7LastSweep || 0) > 3600000) {
      globalThis.__6a7LastSweep = Date.now();
      background(() => inactive.maybeSweep({ repo, background }).catch((e) => console.error("[inactive]", e && e.message)));
    }

    /* ---------- Server boost, coins, streaks ---------- */
    if (/^\/api\/(boost|coins|streaks)(\/|$)/.test(pathname)) {
      const handled = await boost.handlePublic({ req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, parsedUrl, push, background });
      if (handled) return;
    }

    /* ---------- Site notices (popup on entering the web) ---------- */
    if (pathname === "/api/notices" || pathname === "/api/notices/seen") {
      const handled = await notices.handlePublic({ req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, parsedUrl });
      if (handled) return;
    }

    /* ---------- Looks, Google/Zalo sign-in, AI game maker ---------- */
    if (/^\/api\/(looks|ai)(\/|$)/.test(pathname) || /^\/api\/auth\/(providers|oauth\/|google\/|zalo\/)/.test(pathname)) {
      const handled = await extras.handleExtras({
        req, res, pathname, method, parsedUrl, repo, secret, currentUser, readJsonBody, sendJson,
        issueUserToken, rateLimited: v2.rateLimited, clientIp: v2.clientIp,
        finishLogin: (row, how) => authx.finishLogin({ repo, secret, issueUserToken, background }, row, req, how),
        onOAuthProfile: (row, prof) => authx.onOAuthProfile(repo, row, prof)
      });
      if (handled) return;
    }

    /* ---------- Account management (roles, locks, password resets) ---------- */
    if (pathname.startsWith("/api/adminx/")) {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const handled = await adminx.handleAdminX({
        req, res, pathname, method, repo, currentUser, readJsonBody, sendJson,
        ADMIN_USERNAME: dbLib.ADMIN_USERNAME, formatUserRow: dbLib.formatUserRow, hashPassword: dbLib.hashPassword,
        parsedUrl, push, background, appRelease: latestAppRelease
      });
      if (handled) return;
      return sendJson(res, 404, { error: "Không tìm thấy." });
    }

    /* ---------- Chat: edit, recall, moderators, mutes ---------- */
    if (pathname === "/api/messages/edit" || pathname === "/api/messages/recall" || pathname === "/api/chat/mods" || pathname === "/api/chat/mute" || pathname === "/api/chat/badwords") {
      const handled = await chatx.handleChatX({ req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, ADMIN_USERNAME: dbLib.ADMIN_USERNAME, background });
      if (handled) return;
    }

    /* ---------- v2 Memory Platform API ---------- */
    if (pathname === "/api/v2" || pathname.startsWith("/api/v2/")) {
      return await v2.handleV2({ req, res, pathname, method, parsedUrl, repo, secret, currentUser, readJsonBody, sendJson });
    }

    /* ---------- Brute-force protection on credential endpoints ---------- */
    if ((pathname === "/api/auth/login" || pathname === "/api/admin/login") && method === "POST") {
      if (v2.rateLimited(`login:${pathname}:${v2.clientIp(req)}`, 10, 10 * 60000)) {
        return sendJson(res, 429, { error: "Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi 10 phút rồi thử lại." });
      }
    }

    /* ---------- REGISTER (username + password + email to verify, or no email) ----------
       With an email the account must verify it before posting. Without one it works right away
       but only an admin can reset its password. */
    if (pathname === "/api/auth/register" && method === "POST") {
      if (v2.rateLimited(`register:${v2.clientIp(req)}`, 6, 60 * 60000)) {
        return sendJson(res, 429, { error: "Bạn tạo tài khoản quá nhiều lần. Đợi 1 giờ rồi thử lại." });
      }
      const body = await readJsonBody(req);
      const rawUser = String(body.username || "").trim();
      const password = String(body.password || "");
      const noEmail = body.contact === "none";
      const email = noEmail ? "" : authx.normEmail(body.email);
      const displayName = String(body.displayName || rawUser).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 32) || rawUser;
      /* Sign-up always creates a student; only admins can grant other roles */
      const role = "student";

      if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(rawUser)) {
        return sendJson(res, 400, { error: "Username dài 3–24 ký tự, chỉ gồm chữ, số, _, ., -." });
      }
      if (!noEmail && !authx.validEmail(email)) return sendJson(res, 400, { error: "Nhập email hợp lệ để xác minh tài khoản.", field: "email" });
      const weak = authx.passwordProblem(password, rawUser);
      if (weak) return sendJson(res, 400, { error: weak, field: "password" });
      if (body.confirmPassword !== undefined && String(body.confirmPassword) !== password) {
        return sendJson(res, 400, { error: "Hai mật khẩu chưa khớp.", field: "confirm" });
      }
      if ((await repo.getUserByUsername(rawUser))) {
        return sendJson(res, 409, { error: "Username này đã tồn tại. Hãy chọn tên khác hoặc đăng nhập.", field: "username" });
      }
      if (email && (await authx.emailOwner(repo, email))) {
        return sendJson(res, 409, { error: "Email này đã được dùng cho một tài khoản khác. Đăng nhập hoặc dùng “Quên mật khẩu”.", field: "email" });
      }
      const blocked = await adminx.signupBlock(repo, body.inviteCode, false);
      if (blocked) return sendJson(res, 403, { error: blocked, needCode: /mã mời/.test(blocked) });

      const { salt, hash } = dbLib.hashPassword(password);
      const id = String(crypto.randomInt(100000000000, 999999999999));
      const userRow = (await repo.createUser({
        id,
        username: rawUser,
        displayName,
        avatarColor: dbLib.getAvatarColor(rawUser),
        badges: ["6A7"],
        role,
        salt,
        passwordHash: hash,
        createdAt: new Date().toISOString()
      }));

      const out = await authx.onRegister({ repo, secret, issueUserToken, background }, userRow, email, req);
      return sendJson(res, 201, { token: out.token, user: dbLib.formatUserRow(userRow), contact: noEmail ? "none" : "email", verifySent: out.verifySent, mailReady: out.mailReady, email: authx.maskEmail(email) });
    }

    /* ---------- LOGIN (username or email; per-account lockout; second step when 2FA is on) ---------- */
    if (pathname === "/api/auth/login" && method === "POST") {
      const body = await readJsonBody(req);
      const ident = String(body.username || body.email || "").trim().slice(0, 120);
      const password = String(body.password || "");
      const userRow = ident.includes("@") ? await authx.findUserByEmail(repo, authx.normEmail(ident)) : await repo.getUserByUsername(ident);
      const lockKey = userRow ? `acct:${userRow.id}` : `name:${ident.toLowerCase()}`;
      if (await authx.loginLocked(repo, lockKey)) {
        return sendJson(res, 429, { error: "Tài khoản tạm khóa đăng nhập 15 phút vì nhập sai nhiều lần. Dùng “Quên mật khẩu” nếu cần." });
      }
      if (!userRow || !dbLib.verifyPassword(password, userRow.salt, userRow.password_hash)) {
        await authx.loginFailed({ repo, background }, lockKey, userRow, req);
        return sendJson(res, 401, { error: "Sai username/email hoặc mật khẩu." });
      }
      await authx.loginOk(repo, lockKey);
      const lockBan = String(userRow.username || "").toLowerCase() === dbLib.ADMIN_USERNAME ? null : await adminx.banOf(repo, userRow.id);
      if (lockBan) {
        return sendJson(res, 403, { error: adminx.banMessage(lockBan), banned: true });
      }
      if (userRow.presence === "invisible") {
        (await repo.updateUserProfile(userRow.id, {
          displayName: userRow.display_name,
          pronouns: userRow.pronouns || "",
          customStatus: userRow.custom_status || "",
          bio: userRow.bio || "",
          presence: "online"
        }));
        userRow.presence = "online";
      }

      const out = await authx.finishLogin({ repo, secret, issueUserToken, background }, userRow, req, "password");
      return sendJson(res, 200, out);
    }

    /* ---------- AUTH ME & PROFILE ---------- */
    if (pathname === "/api/auth/me" && method === "GET") {
      if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." });
      return sendJson(res, 200, { user: dbLib.formatUserRow(currentUser) });
    }

    if (pathname === "/api/profile" && method === "PATCH") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để sửa hồ sơ." });
      const body = await readJsonBody(req);
      const updated = (await repo.updateUserProfile(currentUser.id, {
        displayName: typeof body.displayName === "string" && body.displayName.trim() ? body.displayName.trim().slice(0, 32) : currentUser.display_name,
        pronouns: typeof body.pronouns === "string" ? body.pronouns.trim().slice(0, 24) : currentUser.pronouns,
        customStatus: typeof body.customStatus === "string" ? body.customStatus.trim().slice(0, 60) : currentUser.custom_status,
        bio: typeof body.bio === "string" ? body.bio.trim().slice(0, 160) : currentUser.bio,
        presence: ["online", "idle", "dnd", "invisible"].includes(body.presence) ? body.presence : currentUser.presence,
        role: undefined /* users cannot change their own role; admin only */
      }));
      return sendJson(res, 200, { user: dbLib.formatUserRow(updated) });
    }

    /* ---------- BOOTSTRAP ---------- */
    if (pathname === "/api/bootstrap" && method === "GET") {
      const reqCh = parsedUrl.searchParams.get("channel") || "sanh-chung";
      const activeChannel = (await repo.canAccessChannel(currentUser ? currentUser.id : null, reqCh)) ? reqCh : "sanh-chung";
      const [bootMsgs, bootUsers, bootX] = await Promise.all([
        repo.listMessages(activeChannel, 100),
        repo.listUsers(),
        chatx.chatState(repo, currentUser, activeChannel, { ADMIN_USERNAME: dbLib.ADMIN_USERNAME })
      ]);
      return sendJson(res, 200, {
        dbEngine: repo.engine,
        chat: bootX.chat,
        user: dbLib.formatUserRow(currentUser),
        channels: dbLib.CHANNELS,
        activeChannel,
        messages: lightMessages(chatx.decorate(bootMsgs, bootX.metaDocs, bootUsers, 100), secret),
        members: bootUsers,
        submissions: (await repo.listSubmissions(false)),
        friends: currentUser ? (await repo.getFriendshipsForUser(currentUser.id)) : { friends: [], incoming: [], outgoing: [] },
        groups: currentUser ? (await repo.listGroupsForUser(currentUser.id)) : [],
        projects: (await repo.listProjects(60)),
        classroom: (await repo.listClassroomItems()),
        callCounts: (await repo.getCallCounts())
      });
    }

    /* ---------- CHAT SYNC: small payload polled by the chat page ---------- */
    if (pathname === "/api/chat/sync" && method === "GET") {
      const reqCh = parsedUrl.searchParams.get("channel") || "sanh-chung";
      const uid = currentUser ? currentUser.id : null;
      const activeChannel = (await repo.canAccessChannel(uid, reqCh)) ? reqCh : "sanh-chung";
      const [messages, members, friends, groups, callCounts, typingDocs, callDocs, xs] = await Promise.all([
        repo.listMessages(activeChannel, 100),
        repo.listUsers(),
        uid ? repo.getFriendshipsForUser(uid) : { friends: [], incoming: [], outgoing: [] },
        uid ? repo.listGroupsForUser(uid) : [],
        repo.getCallCounts(),
        repo.docList("typing"),
        repo.docList("calls"),
        chatx.chatState(repo, currentUser, activeChannel, { ADMIN_USERNAME: dbLib.ADMIN_USERNAME })
      ]);
      const typingList = typingDocs || [];
      if (callDocs.length) background(() => finalizeCalls(repo, callCounts, callDocs));
      const now = Date.now();
      const typing = typingList
        .filter((t) => t.channel === activeChannel && now - Number(t.at) < 6000 && t.userId !== uid)
        .map((t) => ({ userId: t.userId, name: t.name }));
      return sendJson(res, 200, { activeChannel, messages: lightMessages(chatx.decorate(messages, xs.metaDocs, members, 100), secret), members, friends, groups, callCounts, typing, chat: xs.chat });
    }

    /* ---------- "Ai đó đang soạn tin": short-lived typing records ---------- */
    if (pathname === "/api/chat/typing" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." });
      const body = await readJsonBody(req);
      const channel = String(body.channel || "").trim().slice(0, 80);
      if (!channel || !(await repo.canAccessChannel(currentUser.id, channel))) return sendJson(res, 403, { error: "Không có quyền." });
      const id = `${channel}|${currentUser.id}`;
      if (body.stop) await repo.docDelete("typing", id);
      else await repo.docPut("typing", id, { channel, userId: currentUser.id, name: currentUser.display_name || currentUser.username, at: Date.now() });
      return sendJson(res, 200, { ok: true });
    }

    /* ---------- CHAT ATTACHMENTS served as binary (cacheable) ---------- */
    if (pathname.startsWith("/api/messages/att/") && method === "GET") {
      const id = decodeURIComponent(pathname.slice("/api/messages/att/".length));
      const att = await repo.getMessageAttachment(id);
      const k = String(parsedUrl.searchParams.get("k") || "");
      const signed = /^[0-9a-f]{32}$/.test(k) && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(attSig(secret, id)));
      if (!att || !(signed || (await repo.canAccessChannel(currentUser ? currentUser.id : null, att.channel)))) {
        return sendJson(res, 404, { error: "Không tìm thấy tệp." });
      }
      /* data:<mime>[;param=x]*[;base64],<data>  (recorders add ;codecs=opus) */
      const m = String(att.dataUrl).match(/^data:([^;,]*)((?:;[^;,]*)*?)(;base64)?,(.*)$/s);
      if (!m) return sendJson(res, 404, { error: "Tệp hỏng." });
      const buf = m[3] ? Buffer.from(m[4], "base64") : Buffer.from(decodeURIComponent(m[4]), "utf8");
      const mime = String(att.mime || m[1] || "").split(";")[0].trim().toLowerCase();
      /* Only plain media renders inline; anything else (html, svg, js...) is forced to download */
      const safeInline = /^(image\/(png|jpe?g|gif|webp)|audio\/[\w.+-]+|video\/(mp4|webm))$/i.test(mime);
      res.setHeader("Content-Type", safeInline ? mime : "application/octet-stream");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
      res.setHeader("Content-Disposition", `${safeInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(att.name)}`);
      /* Safari only plays audio/video when byte ranges work */
      const range = String(req.headers.range || "").match(/^bytes=(\d*)-(\d*)$/);
      if (range && (range[1] || range[2])) {
        let start = range[1] ? Number(range[1]) : Math.max(0, buf.length - Number(range[2]));
        let end = range[1] && range[2] ? Math.min(Number(range[2]), buf.length - 1) : buf.length - 1;
        if (start >= buf.length || start > end) {
          res.statusCode = 416;
          res.setHeader("Content-Range", `bytes */${buf.length}`);
          return res.end();
        }
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${start}-${end}/${buf.length}`);
        res.setHeader("Content-Length", end - start + 1);
        return res.end(buf.subarray(start, end + 1));
      }
      res.statusCode = 200;
      res.setHeader("Content-Length", buf.length);
      res.end(buf);
      return;
    }

    /* ---------- FRIENDS (Add by Username, Accept/Decline, Remove) ---------- */
    if (pathname === "/api/friends" && method === "GET") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      return sendJson(res, 200, { friends: (await repo.getFriendshipsForUser(currentUser.id)) });
    }
    if (pathname === "/api/friends/request" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để kết bạn." });
      const body = await readJsonBody(req);
      const targetUsername = String(body.username || "").trim().replace(/^@/, "");
      if (!targetUsername) return sendJson(res, 400, { error: "Vui lòng nhập username cần kết bạn." });
      const result = (await repo.sendFriendRequest(currentUser.id, targetUsername));
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, { ...result, friends: (await repo.getFriendshipsForUser(currentUser.id)) });
    }

    if (pathname === "/api/friends/respond" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const result = (await repo.respondFriendRequest(currentUser.id, String(body.requestId || ""), body.action === "accept"));
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, { ...result, friends: (await repo.getFriendshipsForUser(currentUser.id)) });
    }

    if (pathname === "/api/friends" && method === "DELETE") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const friendId = String(parsedUrl.searchParams.get("friendId") || "").trim();
      if (!friendId) return sendJson(res, 400, { error: "Thiếu friendId." });
      (await repo.removeFriend(currentUser.id, friendId));
      return sendJson(res, 200, { ok: true, friends: (await repo.getFriendshipsForUser(currentUser.id)) });
    }

    /* ---------- PRIVATE GROUPS ---------- */
    if (pathname === "/api/groups" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để tạo nhóm riêng." });
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim().slice(0, 48);
      if (!name) return sendJson(res, 400, { error: "Vui lòng nhập tên nhóm." });
      const rawMembers = Array.isArray(body.memberUsernames)
        ? body.memberUsernames
        : String(body.memberUsernames || "").split(",").map((s) => s.trim()).filter(Boolean);
      const group = (await repo.createGroup({ name, ownerId: currentUser.id, memberUsernames: rawMembers }));
      return sendJson(res, 201, { group, groups: (await repo.listGroupsForUser(currentUser.id)) });
    }

    if (pathname === "/api/groups/members" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const result = (await repo.addGroupMember(String(body.groupId || ""), currentUser.id, String(body.username || "")));
      if (!result.ok) return sendJson(res, 400, { error: result.error });
      return sendJson(res, 200, { ...result, groups: (await repo.listGroupsForUser(currentUser.id)) });
    }

    if (pathname === "/api/groups" && method === "DELETE") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const groupId = String(parsedUrl.searchParams.get("groupId") || "").trim();
      if (!groupId) return sendJson(res, 400, { error: "Thiếu groupId." });
      (await repo.leaveGroup(groupId, currentUser.id));
      return sendJson(res, 200, { ok: true, groups: (await repo.listGroupsForUser(currentUser.id)) });
    }

    /* ---------- MESSAGES (Class Channels, Private DMs, Private Groups) ---------- */
    if (pathname === "/api/messages" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để gửi tin nhắn." });
      const body = await readJsonBody(req);
      const channel = String(body.channel || "sanh-chung").trim();
      if (!(await repo.canAccessChannel(currentUser.id, channel))) {
        return sendJson(res, 403, { error: "Bạn không có quyền nhắn tin trong kênh hoặc nhóm này." });
      }
      let text = String(body.text || "").trim().slice(0, await boost.textLimit(repo));
      let att = null;

      if (body.attachment && typeof body.attachment === "object") {
        const a = body.attachment;
        const dataUrl = String(a.dataUrl || "");
        if (!dataUrl.startsWith("data:") || dataUrl.length > MAX_ATTACHMENT_LEN) {
          return sendJson(res, 400, { error: "Tệp đính kèm quá lớn (tối đa ~2.2 MB) hoặc không hợp lệ." });
        }
        att = {
          kind: ["image", "audio", "file"].includes(a.kind) ? a.kind : "file",
          name: String(a.name || "file").slice(0, 120),
          mime: String(a.mime || "application/octet-stream").split(";")[0].trim().slice(0, 80) || "application/octet-stream",
          size: Math.max(0, Number(a.size) || 0),
          durationSec: Math.max(0, Math.min(300, Number(a.durationSec) || 0)),
          dataUrl
        };
      }
      if (!text && !att) return sendJson(res, 400, { error: "Tin nhắn không được để trống." });
      const prep = await chatx.prepareSend(repo, currentUser, channel, { text, replyTo: body.replyTo }, { ADMIN_USERNAME: dbLib.ADMIN_USERNAME });
      if (prep.error) return sendJson(res, 403, { error: prep.error });
      text = prep.text;

      const id = `msg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const now = new Date().toISOString();
      (await repo.createMessage({ id, channel, authorId: currentUser.id, text, attachment: att, createdAt: now }));
      await chatx.afterSend(repo, background, { id, channel, createdAt: now, mentions: prep.mentions, replyTo: prep.replyTo });
      background(async () => {
        await boost.countMessage(repo, currentUser.id);
        if (channel.startsWith("dm:")) await streak.onMessage(repo, channel, currentUser.id);
      });
      Promise.resolve().then(() => repo.docDelete("typing", `${channel}|${currentUser.id}`)).catch(() => {});
      background(async () => {
        const recipients = await push.channelRecipients(repo, channel);
        const who = currentUser.display_name || currentUser.username;
        const where = channel.startsWith("dm:") ? "" : channel.startsWith("grp:") ? " (nhóm)" : ` · #${channel}`;
        const preview = text || (att ? (att.kind === "image" ? "📷 Đã gửi một ảnh" : att.kind === "audio" ? "🎤 Tin nhắn thoại" : `📎 ${att.name}`) : "");
        const url = `/chat?channel=${encodeURIComponent(channel)}`;
        const tagged = prep.mentions.all ? [] : prep.mentions.ids.filter((x) => x !== currentUser.id);
        if (prep.mentions.all || tagged.length) {
          await push.notify(repo, {
            recipients: prep.mentions.all ? recipients : tagged,
            exceptId: currentUser.id,
            payload: { type: "message", title: `${who} đã nhắc đến ${prep.mentions.all ? "mọi người" : "bạn"}${where}`, body: preview.slice(0, 160), channel, tag: `mention-${id}`, url }
          });
        }
        const rest = recipients === "all" ? (tagged.length ? (await repo.listUsers()).map((u) => u.id).filter((x) => !tagged.includes(x)) : "all") : recipients.filter((x) => !tagged.includes(x));
        if (!prep.mentions.all && (rest === "all" || rest.length)) await push.notify(repo, {
          recipients: rest,
          exceptId: currentUser.id,
          payload: { type: "message", title: `${who}${where}`, body: preview.slice(0, 160), channel, tag: `chat-${channel}`, url }
        });
      });

      return sendJson(res, 201, {
        message: {
          id,
          channel,
          authorId: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.display_name,
          avatarColor: currentUser.avatar_color,
          role: currentUser.real_role || currentUser.role || "student",
          text,
          reactions: {},
          pinned: false,
          attachment: att,
          createdAt: now,
          ...(prep.censored ? { censored: true } : {}),
          ...(prep.replyTo ? { replyTo: prep.replyTo } : {}),
          ...(prep.mentions.ids.length ? { mentions: prep.mentions.ids } : {}),
          ...(prep.mentions.all ? { mentionAll: true } : {})
        }
      });
    }

    if (pathname === "/api/messages/react" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const emoji = String(body.emoji || "").trim().slice(0, 8);
      if (!body.messageId || !emoji) return sendJson(res, 400, { error: "Thiếu dữ liệu cảm xúc." });
      const reactions = (await repo.toggleMessageReaction(String(body.messageId), currentUser.id, emoji));
      if (!reactions) return sendJson(res, 404, { error: "Không tìm thấy tin nhắn." });
      return sendJson(res, 200, { reactions });
    }

    if (pathname === "/api/messages/pin" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const pinned = (await repo.toggleMessagePin(String(body.messageId || "")));
      if (pinned === null) return sendJson(res, 404, { error: "Không tìm thấy tin nhắn." });
      return sendJson(res, 200, { pinned });
    }

    /* ---------- WEB PUSH (notifications for messages & calls) ---------- */
    if (pathname === "/api/push/key" && method === "GET") {
      if (!(await push.available())) return sendJson(res, 503, { error: "Thông báo đẩy chưa sẵn sàng.", detail: push.getLoadError() });
      return sendJson(res, 200, { publicKey: (await push.vapidKeys(repo)).publicKey });
    }
    if (pathname === "/api/push/subscribe" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const ok = await push.saveSubscription(repo, currentUser.id, body.subscription);
      return sendJson(res, ok ? 200 : 400, ok ? { ok: true } : { error: "Đăng ký thông báo không hợp lệ." });
    }
    if (pathname === "/api/push/unsubscribe" && method === "POST") {
      const body = await readJsonBody(req);
      await push.removeSubscription(repo, String(body.endpoint || ""));
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/api/push/test" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const r = await push.notify(repo, {
        recipients: [currentUser.id],
        payload: { type: "message", title: "6A7", body: "Thông báo đã được bật ✅", tag: "push-test", url: "/chat" }
      });
      return sendJson(res, 200, r);
    }

    /* ---------- WEBRTC CALL SIGNALING (Public & Private DM/Group Rooms) ---------- */
    if (pathname === "/api/call/join" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để tham gia cuộc gọi." });
      const body = await readJsonBody(req);
      const roomId = String(body.channel || "phong-thoai").trim();
      if (!(await repo.canAccessCallRoom(currentUser.id, roomId))) return sendJson(res, 403, { error: "Không có quyền vào phòng gọi này." });
      const peerId = String(body.peerId || "").trim().slice(0, 64);
      if (!peerId) return sendJson(res, 400, { error: "Thiếu peerId." });
      const before = ((await repo.getCallCounts()) || {})[roomId] || 0;
      const participants = (await repo.joinCall({ roomId, peerId, userId: currentUser.id, muted: body.muted, video: body.video }));
      if (before === 0 && !(await repo.docGet("calls", roomId))) {
        const video = roomId === "phong-video" || Boolean(body.video);
        const channel = callChannelOf(roomId);
        const who = currentUser.display_name || currentUser.username;
        const startedAt = Date.now();
        await repo.docPut("calls", roomId, { startedAt, by: currentUser.id, video, channel });
        const label = CALL_ROOM_LABEL[roomId] ? ` trong ${CALL_ROOM_LABEL[roomId]}` : "";
        await Promise.resolve(
          repo.createMessage({
            id: `msg-call-${startedAt}-${crypto.randomBytes(2).toString("hex")}`,
            channel,
            authorId: currentUser.id,
            text: `📞 ${who} đã bắt đầu cuộc gọi ${video ? "video" : "thoại"}${label}`,
            attachment: { kind: "call", event: "start", room: roomId, video, name: "call", mime: "", size: 0, durationSec: 0 },
            createdAt: new Date(startedAt).toISOString()
          })
        ).catch(() => {});
        background(async () => {
          await push.notify(repo, {
            recipients: await push.channelRecipients(repo, roomId),
            exceptId: currentUser.id,
            payload: {
              type: "call",
              title: `📞 ${who} đang gọi ${video ? "video" : "thoại"}`,
              body: roomId.startsWith("dm:") ? "Nhấn để tham gia cuộc gọi" : `${CALL_ROOM_LABEL[roomId] || "Cuộc gọi nhóm"} · nhấn để tham gia`,
              channel,
              room: roomId,
              tag: `call-${roomId}`,
              url: `/chat?channel=${encodeURIComponent(channel)}&call=${encodeURIComponent(roomId)}`
            }
          });
        });
      }
      return sendJson(res, 200, { roomId, participants });
    }

    if (pathname === "/api/call/signal" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." });
      const body = await readJsonBody(req);
      const roomId = String(body.channel || "phong-thoai").trim();
      if (!(await repo.canAccessCallRoom(currentUser.id, roomId))) return sendJson(res, 403, { error: "Không có quyền." });
      if (!body.fromPeerId || !body.toPeerId || !body.type) return sendJson(res, 400, { error: "Dữ liệu signaling không hợp lệ." });
      (await repo.addSignal({ roomId, fromPeerId: String(body.fromPeerId), toPeerId: String(body.toPeerId), type: String(body.type), data: body.data || null }));
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === "/api/call/poll" && method === "GET") {
      if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." });
      const roomId = String(parsedUrl.searchParams.get("channel") || "phong-thoai").trim();
      if (!(await repo.canAccessCallRoom(currentUser.id, roomId))) return sendJson(res, 403, { error: "Không có quyền." });
      const peerId = String(parsedUrl.searchParams.get("peerId") || "").trim().slice(0, 64);
      if (!peerId) return sendJson(res, 400, { error: "Thiếu peerId." });
      const muted = parsedUrl.searchParams.get("muted") === "1";
      const video = parsedUrl.searchParams.get("video") === "1";
      /* Re-register if this peer was pruned (e.g. a throttled background tab) so it never "drops out" */
      await repo.joinCall({ roomId, peerId, userId: currentUser.id, muted, video });
      const result = (await repo.pollCall(roomId, peerId, muted, video));
      return sendJson(res, 200, { roomId, participants: result.participants, signals: result.signals });
    }

    if (pathname === "/api/call/leave" && method === "POST") {
      const body = await readJsonBody(req);
      const roomId = String(body.channel || "phong-thoai").trim();
      const peerId = String(body.peerId || "");
      if (peerId) (await repo.leaveCall(roomId, peerId));
      background(async () => {
        const doc = await repo.docGet("calls", roomId);
        if (doc) await finalizeCalls(repo, (await repo.getCallCounts()) || {}, [{ ...doc, startedAt: Math.min(Number(doc.startedAt), Date.now() - 8000) }]);
      });
      return sendJson(res, 200, { ok: true });
    }

    /* ---------- HTML SUBMISSIONS ---------- */
    if (pathname === "/api/submissions/check" && method === "GET") {
      const rawSlug = parsedUrl.searchParams.get("slug") || "";
      return sendJson(res, 200, (await dbLib.validateSlug(repo, rawSlug, currentUser)));
    }

    if (pathname === "/api/submissions" && method === "GET") {
      return sendJson(res, 200, { submissions: (await repo.listSubmissions(false)) });
    }

    if (pathname === "/api/submissions" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để đăng bài làm HTML." });
      const body = await readJsonBody(req);
      const check = (await dbLib.validateSlug(repo, body.slug, currentUser));
      if (!check.ok) return sendJson(res, 400, { error: check.reason, code: check.code });

      const title = String(body.title || "").trim().slice(0, 100);
      const htmlContent = String(body.htmlContent || "");
      const fileName = String(body.fileName || `${check.normalized}.html`).trim().slice(0, 120);
      if (!title) return sendJson(res, 400, { error: "Vui lòng nhập tiêu đề bài làm." });
      if (!htmlContent.trim() || htmlContent.length > MAX_HTML_LEN) {
        return sendJson(res, 400, { error: "Nội dung file HTML rỗng hoặc vượt quá giới hạn 1.5 MB." });
      }
      if (!/<[a-z][\s\S]*>/i.test(htmlContent)) {
        return sendJson(res, 400, { error: "File tải lên cần chứa mã HTML hợp lệ." });
      }

      const now = new Date().toISOString();
      (await repo.upsertSubmission(
        { slug: check.normalized, title, fileName, authorId: currentUser.id, htmlContent, createdAt: now, updatedAt: now },
        check.isUpdate
      ));
      (await repo.createMessage({
        id: `msg-sub-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
        channel: "hoc-tap",
        authorId: currentUser.id,
        text: `Đã đăng bài làm "${title}" tại /${check.normalized}`,
        attachment: null,
        createdAt: now
      }));

      return sendJson(res, check.isUpdate ? 200 : 201, {
        submission: {
          slug: check.normalized,
          title,
          fileName,
          authorUsername: currentUser.username,
          authorDisplayName: currentUser.display_name,
          urlPath: `/${check.normalized}`,
          updatedAt: now
        }
      });
    }

    /* ---------- COMMUNITY PROJECTS SHOWCASE (Web, HTML Game, Art, PPT, Word, Excel) ---------- */
    if (pathname === "/api/projects" && method === "GET") {
      const id = String(parsedUrl.searchParams.get("id") || "").trim();
      if (id) {
        const proj = (await repo.getProjectById(id));
        if (!proj) return sendJson(res, 404, { error: "Không tìm thấy dự án." });
        return sendJson(res, 200, { project: proj });
      }
      return sendJson(res, 200, { projects: (await repo.listProjects(60)) });
    }

    if (pathname === "/api/projects" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để đăng dự án." });
      const body = await readJsonBody(req);
      const title = String(body.title || "").trim().slice(0, 100);
      const description = String(body.description || "").trim().slice(0, 400);
      const category = ["web", "game", "art", "ppt", "word", "excel"].includes(body.category) ? body.category : "web";
      const payloadData = typeof body.payloadData === "string" ? body.payloadData : JSON.stringify(body.payloadData || "");
      const thumbnailData = String(body.thumbnailData || "").slice(0, 1.8 * 1024 * 1024);

      if (!title) return sendJson(res, 400, { error: "Vui lòng nhập tên dự án." });
      if (!payloadData || payloadData.length > MAX_PROJECT_LEN) {
        return sendJson(res, 400, { error: "Nội dung dự án rỗng hoặc vượt quá giới hạn 3.5 MB." });
      }

      let finalSlug = "";
      const now = new Date().toISOString();
      if ((category === "web" || category === "game") && body.slug && String(body.slug).trim()) {
        const check = (await dbLib.validateSlug(repo, body.slug, currentUser));
        if (!check.ok) return sendJson(res, 400, { error: check.reason, code: check.code });
        finalSlug = check.normalized;
        (await repo.upsertSubmission(
          { slug: finalSlug, title, fileName: `${finalSlug}.html`, authorId: currentUser.id, htmlContent: payloadData, createdAt: now, updatedAt: now },
          check.isUpdate
        ));
      }

      const id = `prj-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const project = (await repo.createProject({
        id,
        slug: finalSlug,
        title,
        description,
        category,
        authorId: currentUser.id,
        authorRole: currentUser.real_role || currentUser.role || "student",
        thumbnailData,
        payloadData,
        createdAt: now
      }));

      return sendJson(res, 201, { project });
    }

    if (pathname === "/api/projects/like" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để thả tim." });
      const body = await readJsonBody(req);
      const likes = (await repo.toggleProjectLike(String(body.projectId || ""), currentUser.id));
      if (!likes) return sendJson(res, 404, { error: "Không tìm thấy dự án." });
      return sendJson(res, 200, { likes });
    }

    if (pathname === "/api/projects/comment" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập để bình luận." });
      const body = await readJsonBody(req);
      const text = String(body.text || "").trim().slice(0, 300);
      if (!text) return sendJson(res, 400, { error: "Nội dung bình luận trống." });
      const comments = (await repo.addProjectComment(String(body.projectId || ""), {
        id: `c-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
        authorId: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.display_name,
        text,
        createdAt: new Date().toISOString()
      }));
      if (!comments) return sendJson(res, 404, { error: "Không tìm thấy dự án." });
      return sendJson(res, 201, { comments });
    }

    if (pathname === "/api/projects" && method === "DELETE") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const id = String(parsedUrl.searchParams.get("id") || "").trim();
      const proj = (await repo.getProjectById(id));
      if (!proj) return sendJson(res, 404, { error: "Không tìm thấy dự án." });
      const isAdmin = String(currentUser.username || "").toLowerCase() === dbLib.ADMIN_USERNAME || currentUser.extra_role === "admin";
      if (proj.authorId !== currentUser.id && !isAdmin) return sendJson(res, 403, { error: "Bạn không có quyền xóa dự án này." });
      (await repo.deleteProject(id));
      return sendJson(res, 200, { ok: true, deletedId: id });
    }

    /* ---------- CLASSROOM & ARCADE HUB ---------- */
    if (pathname === "/api/classroom" && method === "GET") {
      return sendJson(res, 200, { items: (await repo.listClassroomItems()) });
    }

    if (pathname === "/api/classroom" && method === "POST") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const action = String(body.action || "create");

      if (action === "vote") {
        const item = (await repo.getClassroomItemById(String(body.itemId || "")));
        if (!item || item.kind !== "poll") return sendJson(res, 404, { error: "Không tìm thấy bình chọn." });
        const optIdx = Number(body.optionIndex);
        const votes = item.data.votes || {};
        if (!Array.isArray(item.data.options) || optIdx < 0 || optIdx >= item.data.options.length) {
          return sendJson(res, 400, { error: "Lựa chọn không hợp lệ." });
        }
        votes[currentUser.id] = optIdx;
        item.data.votes = votes;
        (await repo.updateClassroomItemData(item.id, item.data));
        return sendJson(res, 200, { ok: true, items: (await repo.listClassroomItems()) });
      }

      if (action === "award_star") {
        const target = (await repo.getUserByUsername(String(body.username || "").trim().replace(/^@/, "")));
        if (!target) return sendJson(res, 404, { error: "Không tìm thấy học sinh." });
        const updated = (await repo.awardUserStars(target.id, Number(body.delta) || 1));
        return sendJson(res, 200, { ok: true, user: updated });
      }

      const kind = ["announcement", "homework", "poll", "arcade_score"].includes(body.kind) ? body.kind : "announcement";
      const title = String(body.title || "").trim().slice(0, 140);
      if (!title) return sendJson(res, 400, { error: "Thiếu tiêu đề." });
      const id = `cls-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
      (await repo.createClassroomItem({
        id,
        kind,
        title,
        data: body.data || {},
        authorId: currentUser.id,
        createdAt: new Date().toISOString()
      }));
      return sendJson(res, 201, { ok: true, id, items: (await repo.listClassroomItems()) });
    }

    if (pathname === "/api/classroom" && method === "DELETE") {
      if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const id = String(parsedUrl.searchParams.get("id") || "").trim();
      const item = (await repo.getClassroomItemById(id));
      if (!item) return sendJson(res, 404, { error: "Không tìm thấy mục." });
      const isAdmin = String(currentUser.username || "").toLowerCase() === dbLib.ADMIN_USERNAME || currentUser.extra_role === "admin";
      if (item.authorId !== currentUser.id && !isAdmin && currentUser.role !== "teacher") {
        return sendJson(res, 403, { error: "Không có quyền xóa mục này." });
      }
      (await repo.deleteClassroomItem(id));
      return sendJson(res, 200, { ok: true, items: (await repo.listClassroomItems()) });
    }

    /* ---------- ADMIN AUTH & DASHBOARD CRUD ---------- */
    if (pathname === "/api/admin/login" && method === "POST") {
      const body = await readJsonBody(req);
      if (!(await repo.verifyAdminPin(body.pin))) {
        return sendJson(res, 401, { error: "Mã PIN quản trị không chính xác." });
      }
      const adminRow = (await repo.getUserByUsername(dbLib.ADMIN_USERNAME));
      if (!adminRow) return sendJson(res, 500, { error: "Không tìm thấy tài khoản quản trị." });

      const alreadyAdmin = currentUser && String(currentUser.username || "").toLowerCase() === dbLib.ADMIN_USERNAME;
      if (!alreadyAdmin || body.password) {
        const rawUser = String(body.username || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (rawUser !== dbLib.ADMIN_USERNAME || !dbLib.verifyPassword(password, adminRow.salt, adminRow.password_hash)) {
          return sendJson(res, 401, { error: "Sai tài khoản hoặc mật khẩu quản trị." });
        }
      }

      return sendJson(res, 200, {
        adminToken: dbLib.signAdminToken(adminRow, secret),
        token: issueUserToken(adminRow, secret),
        user: dbLib.formatUserRow(adminRow)
      });
    }

    if (pathname.startsWith("/api/admin/")) {
      const adminSession = dbLib.verifyAdminToken(String(req.headers["x-admin-token"] || "").trim(), secret);
      /* Teachers (GVCN) manage everything too, except the root admin account */
      const isRootAdminUser = Boolean(currentUser && String(currentUser.username || "").toLowerCase() === dbLib.ADMIN_USERNAME);
      const isTeacherUser = Boolean(currentUser && currentUser.role === "teacher");
      if (!adminSession && !isRootAdminUser && !isTeacherUser) {
        return sendJson(res, 401, { error: "Chỉ quản trị viên hoặc giáo viên mới có quyền này." });
      }

      if (pathname === "/api/admin/dashboard" && method === "GET") {
        const users = (await repo.listUsers());
        const messages = (await repo.listAllMessages(200));
        const submissions = (await repo.listSubmissions(true));
        const calls = (await repo.listAllCalls());
        return sendJson(res, 200, {
          stats: {
            userCount: users.length,
            messageCount: (await repo.countMessages()),
            submissionCount: submissions.length,
            activeCalls: calls.length,
            dbSizeBytes: (await repo.getDbSizeBytes()),
            dbEngine: repo.engine
          },
          users,
          messages,
          submissions,
          calls
        });
      }

      if (pathname === "/api/admin/users" && method === "POST") {
        const body = await readJsonBody(req);
        const rawUser = String(body.username || "").trim();
        const password = String(body.password || "");
        const displayName = String(body.displayName || rawUser).trim().slice(0, 32) || rawUser;
        if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(rawUser)) return sendJson(res, 400, { error: "Username dài 3–24 ký tự." });
        if (password.length < 4 || password.length > 128) return sendJson(res, 400, { error: "Mật khẩu 4–128 ký tự." });
        if ((await repo.getUserByUsername(rawUser))) return sendJson(res, 409, { error: "Username đã tồn tại." });
        const { salt, hash } = dbLib.hashPassword(password);
        const id = String(Math.floor(100000000000 + Math.random() * 899999999999));
        const created = (await repo.createUser({
          id,
          username: rawUser,
          displayName,
          avatarColor: dbLib.getAvatarColor(rawUser),
          badges: ["6A7"],
          role: "student" /* new accounts are students; promote with "Đặt làm GV" */,
          salt,
          passwordHash: hash,
          createdAt: new Date().toISOString()
        }));
        return sendJson(res, 201, { user: dbLib.formatUserRow(created) });
      }

      if (pathname === "/api/admin/users" && method === "PATCH") {
        const body = await readJsonBody(req);
        const target = (await repo.getUserById(String(body.id || "").trim()));
        if (!target) return sendJson(res, 404, { error: "Không tìm thấy người dùng." });
        if (String(target.username || "").toLowerCase() === dbLib.ADMIN_USERNAME && !adminSession && !isRootAdminUser) {
          return sendJson(res, 403, { error: "Chỉ quản trị viên mới sửa được tài khoản quản trị gốc." });
        }
        const displayName = typeof body.displayName === "string" && body.displayName.trim() ? body.displayName.trim().slice(0, 32) : target.display_name;
        let badges = dbLib.formatUserRow(target).badges;
        if (typeof body.badges === "string") {
          const parsed = body.badges.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 5);
          if (parsed.length) badges = parsed;
        }
        let salt = null;
        let passwordHash = null;
        if (typeof body.newPassword === "string" && body.newPassword.length > 0) {
          if (body.newPassword.length < 4 || body.newPassword.length > 128) {
            return sendJson(res, 400, { error: "Mật khẩu mới phải từ 4 đến 128 ký tự." });
          }
          const c = dbLib.hashPassword(body.newPassword);
          salt = c.salt;
          passwordHash = c.hash;
        }
        const updated = (await repo.adminUpdateUser(target.id, { displayName, badges, salt, passwordHash }));
        return sendJson(res, 200, { user: dbLib.formatUserRow(updated) });
      }

      if (pathname === "/api/admin/users" && method === "DELETE") {
        const id = String(parsedUrl.searchParams.get("id") || "").trim();
        const target = (await repo.getUserById(id));
        if (!target) return sendJson(res, 404, { error: "Không tìm thấy người dùng." });
        if (String(target.username || "").toLowerCase() === dbLib.ADMIN_USERNAME) {
          return sendJson(res, 400, { error: "Không thể xóa tài khoản quản trị gốc 6a7." });
        }
        await authx.forgetAccount(repo, id); /* frees the email so it can sign up again */
        (await repo.deleteUser(id));
        return sendJson(res, 200, { ok: true, deletedId: id });
      }

      if (pathname === "/api/admin/messages" && method === "DELETE") {
        const msgId = String(parsedUrl.searchParams.get("id") || "").trim();
        const channel = String(parsedUrl.searchParams.get("channel") || "").trim();
        if (msgId) {
          (await repo.deleteMessage(msgId));
          return sendJson(res, 200, { ok: true, deletedId: msgId });
        }
        if (channel === "all" || dbLib.TEXT_CHANNEL_IDS.has(channel)) {
          (await repo.clearMessages(channel));
          return sendJson(res, 200, { ok: true, cleared: channel });
        }
        return sendJson(res, 400, { error: "Thiếu id tin nhắn hoặc kênh hợp lệ." });
      }

      if (pathname === "/api/admin/submission-source" && method === "GET") {
        const slug = String(parsedUrl.searchParams.get("slug") || "").trim().toLowerCase();
        const row = (await repo.getSubmission(slug));
        if (!row) return sendJson(res, 404, { error: "Không tìm thấy bài làm." });
        return sendJson(res, 200, { slug: row.slug, title: row.title, fileName: row.file_name, htmlContent: row.html_content });
      }

      if (pathname === "/api/admin/submissions" && method === "POST") {
        const body = await readJsonBody(req);
        const adminRow = (await repo.getUserByUsername(dbLib.ADMIN_USERNAME));
        const cleaned = String(body.slug || "").trim().toLowerCase().replace(/^\/+|\/+$/g, "");
        const existing = (await repo.getSubmission(cleaned));
        if (!existing) {
          const check = (await dbLib.validateSlug(repo, cleaned, adminRow));
          if (!check.ok) return sendJson(res, 400, { error: check.reason });
        }
        const title = String(body.title || "").trim().slice(0, 100);
        const htmlContent = String(body.htmlContent || "");
        if (!title || !htmlContent.trim() || htmlContent.length > MAX_HTML_LEN) {
          return sendJson(res, 400, { error: "Thiếu tiêu đề hoặc mã HTML không hợp lệ." });
        }
        const now = new Date().toISOString();
        (await repo.upsertSubmission(
          { slug: cleaned, title, fileName: `${cleaned}.html`, authorId: adminRow.id, htmlContent, createdAt: now, updatedAt: now },
          Boolean(existing)
        ));
        return sendJson(res, existing ? 200 : 201, { ok: true, slug: cleaned });
      }

      if (pathname === "/api/admin/submissions" && method === "DELETE") {
        const slug = String(parsedUrl.searchParams.get("slug") || "").trim().toLowerCase();
        if (!slug) return sendJson(res, 400, { error: "Thiếu slug bài làm." });
        (await repo.deleteSubmission(slug));
        return sendJson(res, 200, { ok: true, deletedSlug: slug });
      }

      if (pathname === "/api/admin/calls" && method === "DELETE") {
        const room = String(parsedUrl.searchParams.get("room") || "").trim();
        const peerId = String(parsedUrl.searchParams.get("peerId") || "").trim();
        if (room === "all") {
          (await repo.clearAllCalls());
          return sendJson(res, 200, { ok: true, cleared: "all" });
        }
        if (room && peerId) {
          (await repo.leaveCall(room, peerId));
          return sendJson(res, 200, { ok: true, kicked: peerId });
        }
        return sendJson(res, 400, { error: "Thiếu tham số phòng gọi." });
      }

      return sendJson(res, 404, { error: "Không tìm thấy Admin API endpoint." });
    }

    return sendJson(res, 404, { error: "Không tìm thấy API endpoint." });
  } catch (err) {
    if (err && err.message === "BODY_TOO_LARGE") return sendJson(res, 413, { error: "Dữ liệu vượt quá giới hạn 4.5 MB." });
    if (err && err.message === "INVALID_JSON") return sendJson(res, 400, { error: "Định dạng JSON không hợp lệ." });
    console.error("[api] " + (req.method || "GET") + " " + req.url + ":", err && err.stack ? err.stack : err);
    return sendJson(res, 500, { error: "Lỗi máy chủ nội bộ." });
  }
}

module.exports = handler;
