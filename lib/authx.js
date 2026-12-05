"use strict";

/* Account security: email addresses + verification, password reset, server-side sessions,
   two-factor sign-in (email code, authenticator app / TOTP, backup codes), login history,
   security events, rate limits, data export and account deletion.

   Storage (all in the existing `docs` table, so no existing rows or columns change):
     acct/<uid>         { email, emailVerified, pendingEmail, phone, phoneVerified, pendingPhone, requireVerify,
                          twofa:{ email, sms, totp, totpEnc, totpStep, backup:[hmac] }, lastLogin }
     emailidx/<sha>     { uid }                       one doc per verified/claimed address (uniqueness)
     phoneidx/<sha>     { uid }                       same for phone numbers (E.164)
     authtok/<sha>      { uid, kind, email, exp }     verification / reset links, stored hashed, single use
     otp/<uid>          { hash, exp, tries, purpose } email / SMS codes, hashed, single use
     sessions/<uid>     { list:[{ sid, at, seen, ip, device }] }
     seclog/<uid>       { list:[{ at, type, ip, device, detail }] }   per-user login history
     secevents/<id>     admin-visible security events (trimmed to 600)
     rl/<sha>           { hits:[ms] }                 rate limits that hold across server instances */

const crypto = require("crypto");
const dbLib = require("./db");
const mail = require("./mail");
const sms = require("./sms");

const VERIFY_HOURS = 24;
const RESET_MINUTES = 30;
const OTP_MINUTES = 10;
const TICKET_MINUTES = 10;
const MAX_SESSIONS = 15;
const LOCK_FAILS = 8;
const LOCK_MS = 15 * 60000;

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const keyed = (secret, s) => crypto.createHmac("sha256", `${secret}|authx`).update(String(s)).digest("hex");
const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);
const now = () => Date.now();
const normEmail = (e) => String(e || "").trim().toLowerCase();
const validEmail = (e) => /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i.test(e) && e.length <= 120;
const eq = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const maskEmail = (e) => {
  const [u, d] = String(e || "").split("@");
  if (!d) return "";
  return `${u.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, u.length - 2)))}@${d}`;
};
const isRootRow = (row) => String((row && row.username) || "").toLowerCase() === dbLib.ADMIN_USERNAME;

/* ---------- request metadata ---------- */
function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return (fwd || (req.socket && req.socket.remoteAddress) || "").replace(/^::ffff:/, "").slice(0, 45);
}
function deviceOf(req) {
  const ua = String(req.headers["user-agent"] || "");
  const app = /6A7App\/Android/.test(ua) ? "App 6A7 Android" : /Tauri|tauri/.test(ua) ? "App 6A7 máy tính" : "";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Thiết bị lạ";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "trình duyệt";
  return app ? `${app} · ${os}` : `${br} · ${os}`;
}
const metaOf = (req) => ({ ip: clientIp(req), device: deviceOf(req), at: now() });

/* ---------- small per-instance caches (short, so revocations spread within seconds) ---------- */
const acctCache = new Map();
const sessCache = new Map();
const cacheGet = (map, k, ttl) => {
  const h = map.get(k);
  return h && now() - h.at < ttl ? h.v : undefined;
};
const cacheSet = (map, k, v) => {
  map.set(k, { at: now(), v });
  if (map.size > 3000) map.clear();
};

async function getAcct(repo, uid, fresh) {
  if (!fresh) {
    const hit = cacheGet(acctCache, uid, 15000);
    if (hit !== undefined) return hit;
  }
  const d = (await safe(() => repo.docGet("acct", uid), null)) || {};
  const { id, coll, updatedAt, createdAt, ...rest } = d;
  const a = { twofa: {}, ...rest };
  a.twofa = { email: false, sms: false, totp: false, backup: [], ...(a.twofa || {}) };
  cacheSet(acctCache, uid, a);
  return a;
}
async function putAcct(repo, uid, acct) {
  await repo.docPut("acct", uid, acct);
  cacheSet(acctCache, uid, acct);
}

/* ---------- rate limits stored in the database (work across serverless instances) ---------- */
async function hits(repo, key, windowMs) {
  const d = await safe(() => repo.docGet("rl", sha(key)), null);
  return ((d && d.hits) || []).filter((t) => now() - t < windowMs);
}
async function addHit(repo, key, windowMs) {
  const list = [...(await hits(repo, key, windowMs)), now()].slice(-50);
  await safe(() => repo.docPut("rl", sha(key), { hits: list, exp: now() + windowMs }), null);
  return list.length;
}
const clearHits = (repo, key) => safe(() => repo.docDelete("rl", sha(key)), null);
async function overLimit(repo, key, max, windowMs) {
  return (await hits(repo, key, windowMs)).length >= max;
}
/* drop expired limiter docs now and then */
let lastSweep = 0;
function sweep(repo) {
  if (now() - lastSweep < 3600000) return;
  lastSweep = now();
  safe(async () => {
    for (const d of await repo.docList("rl")) if (Number(d.exp) < now()) await repo.docDelete("rl", d.id);
    for (const d of await repo.docList("authtok")) if (Number(d.exp) < now() - 86400000) await repo.docDelete("authtok", d.id);
    await repo.docTrim("secevents", 600);
  }, null);
}

/* ---------- security log ---------- */
async function logEvent(repo, row, type, req, detail) {
  const meta = req ? metaOf(req) : { ip: "", device: "", at: now() };
  const entry = { at: meta.at, type, ip: meta.ip, device: meta.device, detail: String(detail || "").slice(0, 200) };
  if (row && row.id) {
    const d = (await safe(() => repo.docGet("seclog", row.id), null)) || {};
    await safe(() => repo.docPut("seclog", row.id, { list: [entry, ...(d.list || [])].slice(0, 60) }), null);
  }
  await safe(() => repo.docPut("secevents", `e${meta.at}-${crypto.randomBytes(3).toString("hex")}`, { ...entry, uid: (row && row.id) || "", username: (row && row.username) || "" }), null);
  sweep(repo);
}

/* ---------- sessions ---------- */
async function loadSessions(repo, uid, fresh) {
  if (!fresh) {
    const hit = cacheGet(sessCache, uid, 15000);
    if (hit !== undefined) return hit;
  }
  const d = await safe(() => repo.docGet("sessions", uid), null);
  const list = (d && Array.isArray(d.list) ? d.list : []).filter((s) => now() - Number(s.at) < 30 * 86400000);
  cacheSet(sessCache, uid, list);
  return list;
}
async function saveSessions(repo, uid, list) {
  await repo.docPut("sessions", uid, { list });
  cacheSet(sessCache, uid, list);
}

/* tokens issued from now on carry a session id; older tokens (no sid) keep working until they expire
   or "sign out other devices" is used (that sets sessrevoke, handled in adminx.tokenRevoked) */
async function sessionValid(repo, payload) {
  if (!payload || !payload.sid) return true;
  const list = await loadSessions(repo, payload.id);
  const s = list.find((x) => x.sid === payload.sid);
  if (!s) {
    /* cache may be stale on this instance: check once against the database */
    const fresh = await loadSessions(repo, payload.id, true);
    return fresh.some((x) => x.sid === payload.sid);
  }
  return true;
}
async function touchSession(repo, payload, req) {
  if (!payload || !payload.sid) return;
  const list = await loadSessions(repo, payload.id);
  const s = list.find((x) => x.sid === payload.sid);
  if (!s || now() - Number(s.seen || 0) < 10 * 60000) return;
  const fresh = await loadSessions(repo, payload.id, true);
  const t = fresh.find((x) => x.sid === payload.sid);
  if (!t) return;
  t.seen = now();
  t.ip = clientIp(req);
  await safe(() => saveSessions(repo, payload.id, fresh), null);
}

/* creates a session + token; emails a sign-in notice when the device is new */
async function startSession(ctx, row, req, how) {
  const { repo, secret, issueUserToken } = ctx;
  const meta = metaOf(req);
  const sid = crypto.randomBytes(12).toString("hex");
  const list = await loadSessions(repo, row.id, true);
  const known = list.some((s) => s.device === meta.device) || ((await safe(() => repo.docGet("seclog", row.id), null)) || { list: [] }).list.some((e) => e.type === "login" && e.device === meta.device);
  const next = [{ sid, at: meta.at, seen: meta.at, ip: meta.ip, device: meta.device, how }, ...list].slice(0, MAX_SESSIONS);
  await saveSessions(repo, row.id, next);
  const acct = await getAcct(repo, row.id, true);
  acct.lastLogin = meta.at;
  await safe(() => putAcct(repo, row.id, acct), null);
  if (how !== "register") {
    await logEvent(repo, row, "login", req, how);
    if (acct.email && acct.emailVerified && (!known || list.length === 0)) {
      ctx.background(() => mail.sendMail(acct.email, "login", { name: row.display_name || row.username, meta, isNew: !known }));
    }
  }
  return { token: issueUserToken(row, secret, sid), sid };
}

/* ---------- tickets for the second sign-in step (separate key from normal tokens) ---------- */
const ticketKey = (secret) => `${secret}|2fa-ticket`;
const makeTicket = (secret, uid, how) => dbLib.signToken({ scope: "2fa", id: uid, how, n: crypto.randomBytes(12).toString("hex"), exp: now() + TICKET_MINUTES * 60000 }, ticketKey(secret));
function readTicket(secret, ticket) {
  const p = dbLib.verifyToken(String(ticket || ""), ticketKey(secret));
  return p && p.scope === "2fa" ? p : null;
}

const has2fa = (acct) => Boolean(acct.twofa.totp || acct.twofa.email || acct.twofa.sms);
function methodsOf(acct) {
  const m = [];
  if (acct.twofa.totp) m.push("totp");
  if (acct.twofa.email && acct.email && acct.emailVerified) m.push("email");
  if (acct.twofa.sms && acct.phone && acct.phoneVerified) m.push("sms");
  if (has2fa(acct) && acct.twofa.backup.length) m.push("backup");
  return m;
}

/* after the password (or Google) check: either a session, or "enter your code" */
async function finishLogin(ctx, row, req, how) {
  const acct = await getAcct(ctx.repo, row.id, true);
  const methods = methodsOf(acct);
  if (methods.some((m) => m !== "backup")) {
    return { need2fa: true, ticket: makeTicket(ctx.secret, row.id, how), methods, emailHint: maskEmail(acct.email), phoneHint: sms.maskPhone(acct.phone) };
  }
  const s = await startSession(ctx, row, req, how);
  return { token: s.token, user: dbLib.formatUserRow(row) };
}

/* ---------- one-time codes ---------- */
/* channel "email" → to = verified address, "sms" → to = E.164 number */
async function sendCode(ctx, row, { purpose, label, channel, to }) {
  const { repo, secret } = ctx;
  if (!to) return { ok: false, error: channel === "sms" ? "Tài khoản chưa có số điện thoại đã xác minh." : "Tài khoản chưa có email đã xác minh." };
  if (await overLimit(repo, `otp-send:${row.id}`, 4, 10 * 60000)) return { ok: false, status: 429, error: "Bạn đã yêu cầu quá nhiều mã. Đợi 10 phút rồi thử lại." };
  await addHit(repo, `otp-send:${row.id}`, 10 * 60000);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await repo.docPut("otp", row.id, { hash: keyed(secret, `${row.id}|${purpose}|${code}`), exp: now() + OTP_MINUTES * 60000, tries: 0, purpose });
  if (channel === "sms") {
    /* plain ASCII: one SMS segment on every Vietnamese network */
    const r = await sms.sendSms(to, `6A7: Ma xac minh cua ban la ${code} (${label}). Het han sau ${OTP_MINUTES} phut. Khong chia se ma nay cho bat ky ai.`, repo);
    if (!r.ok) {
      const error = r.error === "not-configured" ? "Máy chủ chưa cấu hình gửi SMS." : r.error === "daily-limit" ? "Hôm nay hệ thống đã gửi hết số SMS cho phép. Thử lại ngày mai." : r.error === "bad-number" ? "Số điện thoại này không nhận được SMS từ 6A7." : "Gửi SMS thất bại, thử lại sau.";
      return { ok: false, status: r.error === "bad-number" ? 400 : 503, error };
    }
    return { ok: true, phoneHint: sms.maskPhone(to) };
  }
  const r = await mail.sendMail(to, "otp", { name: row.display_name || row.username, code, minutes: OTP_MINUTES, purpose: label });
  if (!r.ok) return { ok: false, status: 503, error: r.error === "not-configured" ? "Máy chủ chưa cấu hình gửi email." : "Gửi email thất bại, thử lại sau." };
  return { ok: true, emailHint: maskEmail(to) };
}
async function checkOtp(ctx, uid, purpose, code) {
  const { repo, secret } = ctx;
  const d = await safe(() => repo.docGet("otp", uid), null);
  if (!d || d.purpose !== purpose || Number(d.exp) < now()) return false;
  if (Number(d.tries) >= 5) {
    await safe(() => repo.docDelete("otp", uid), null);
    return false;
  }
  const ok = /^\d{6}$/.test(code) && eq(d.hash, keyed(secret, `${uid}|${purpose}|${code}`));
  if (ok) await repo.docDelete("otp", uid); /* single use */
  else await safe(() => repo.docPut("otp", uid, { ...d, id: undefined, coll: undefined, tries: Number(d.tries) + 1 }), null);
  return ok;
}

/* ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ---------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32encode(buf) {
  let bits = 0;
  let val = 0;
  let out = "";
  for (const byte of buf) {
    val = (val << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32decode(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let val = 0;
  const out = [];
  for (const ch of clean) {
    val = (val << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
function totpAt(key, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, "0");
}
/* returns the matched time step (for replay protection) or -1 */
function totpMatch(key, code, lastStep) {
  if (!/^\d{6}$/.test(code)) return -1;
  const cur = Math.floor(now() / 30000);
  for (const step of [cur - 1, cur, cur + 1]) {
    if (step <= Number(lastStep || 0)) continue;
    if (eq(totpAt(key, step), code)) return step;
  }
  return -1;
}
/* the authenticator secret is stored encrypted (AES-256-GCM, key derived from the server secret) */
function seal(secret, buf) {
  const key = crypto.createHash("sha256").update(`${secret}|totp-key`).digest();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
function unseal(secret, s) {
  try {
    const [iv, tag, enc] = String(s).split(".").map((x) => Buffer.from(x, "base64url"));
    const key = crypto.createHash("sha256").update(`${secret}|totp-key`).digest();
    const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]);
  } catch {
    return null;
  }
}

/* ---------- backup codes: shown once, stored as keyed hashes ---------- */
function newBackupCodes(secret, uid) {
  const codes = [];
  for (let i = 0; i < 10; i++) {
    const raw = b32encode(crypto.randomBytes(5)).slice(0, 8).toLowerCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return { codes, hashes: codes.map((c) => keyed(secret, `${uid}|backup|${c.replace("-", "")}`)) };
}
async function useBackupCode(ctx, uid, code) {
  const acct = await getAcct(ctx.repo, uid, true);
  const h = keyed(ctx.secret, `${uid}|backup|${String(code || "").toLowerCase().replace(/[^a-z0-9]/g, "")}`);
  const idx = acct.twofa.backup.findIndex((x) => eq(x, h));
  if (idx < 0) return false;
  acct.twofa.backup.splice(idx, 1); /* single use */
  await putAcct(ctx.repo, uid, acct);
  return true;
}

/* ---------- passwords ---------- */
const COMMON = new Set(["12345678", "123456789", "1234567890", "password", "password1", "matkhau", "matkhau123", "qwerty123", "abc12345", "11111111", "88888888", "iloveyou", "123123123", "6a7vandon", "vandon6a7", "admin123", "abcd1234"]);
function passwordProblem(pw, username) {
  const p = String(pw || "");
  if (p.length < 8) return "Mật khẩu cần ít nhất 8 ký tự.";
  if (p.length > 128) return "Mật khẩu tối đa 128 ký tự.";
  if (!/[a-zA-Z]/.test(p) || !/\d/.test(p)) return "Mật khẩu cần có cả chữ và số.";
  if (COMMON.has(p.toLowerCase())) return "Mật khẩu này quá phổ biến, hãy chọn mật khẩu khác.";
  if (username && p.toLowerCase().includes(String(username).toLowerCase())) return "Mật khẩu không được chứa username.";
  return "";
}
async function setPassword(repo, row, pw) {
  const c = dbLib.hashPassword(pw);
  const f = dbLib.formatUserRow(row);
  await repo.adminUpdateUser(row.id, { displayName: row.display_name, badges: f.badges, salt: c.salt, passwordHash: c.hash });
}
/* every session and every older token stops working */
async function revokeAll(repo, uid, keepSid) {
  const list = keepSid ? (await loadSessions(repo, uid, true)).filter((s) => s.sid === keepSid) : [];
  await saveSessions(repo, uid, list);
  await repo.docPut("sessrevoke", uid, { before: now() });
}

/* ---------- emails & one-time links ---------- */
async function emailOwner(repo, email) {
  const d = await safe(() => repo.docGet("emailidx", sha(normEmail(email))), null);
  return d && d.uid ? d.uid : "";
}
async function findUserByEmail(repo, email) {
  const uid = await emailOwner(repo, email);
  return uid ? safe(() => repo.getUserById(uid), null) : null;
}
async function phoneOwner(repo, phone) {
  const d = phone ? await safe(() => repo.docGet("phoneidx", sha(phone)), null) : null;
  return d && d.uid ? d.uid : "";
}
async function findUserByPhone(repo, phone) {
  const uid = await phoneOwner(repo, phone);
  return uid ? safe(() => repo.getUserById(uid), null) : null;
}
async function makeLink(repo, uid, kind, email, ttlMs) {
  const raw = crypto.randomBytes(24).toString("base64url");
  await repo.docPut("authtok", sha(raw), { uid, kind, email: email || "", exp: now() + ttlMs });
  return raw;
}
async function takeLink(repo, raw, kind) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(raw || ""))) return null;
  const id = sha(raw);
  const d = await safe(() => repo.docGet("authtok", id), null);
  if (!d || d.kind !== kind) return null;
  await repo.docDelete("authtok", id); /* single use, even when expired */
  return Number(d.exp) >= now() ? d : null;
}
async function sendVerify(ctx, row, email) {
  const raw = await makeLink(ctx.repo, row.id, "verify", email, VERIFY_HOURS * 3600000);
  return mail.sendMail(email, "verify", { name: row.display_name || row.username, url: `${mail.SITE}/?auth=verify&token=${raw}`, hours: VERIFY_HOURS });
}

/* called by the register route after the user row exists.
   contact: { email } → verify by link, { phone } → verify by SMS code, {} → no contact (works right away,
   but the password can only be recovered by an admin) */
async function onRegister(ctx, row, contact, req) {
  const email = contact.email || "";
  const phone = contact.phone || "";
  const acct = { email: "", emailVerified: false, pendingEmail: email, phone: "", phoneVerified: false, pendingPhone: phone, requireVerify: Boolean(email || phone), twofa: { email: false, sms: false, totp: false, backup: [] } };
  await putAcct(ctx.repo, row.id, acct);
  let verifySent = false;
  let phoneSent = false;
  let phoneError = "";
  if (email) {
    await ctx.repo.docPut("emailidx", sha(email), { uid: row.id, pending: true, at: now() });
    verifySent = (await sendVerify(ctx, row, email)).ok;
  }
  if (phone) {
    await ctx.repo.docPut("phoneidx", sha(phone), { uid: row.id, pending: true, at: now() });
    const r = await sendCode(ctx, row, { purpose: `phone:${phone}`, label: "xac minh so dien thoai", channel: "sms", to: phone });
    phoneSent = r.ok;
    phoneError = r.ok ? "" : r.error;
  }
  await logEvent(ctx.repo, row, "register", req, email ? maskEmail(email) : phone ? sms.maskPhone(phone) : "không email/SĐT");
  const s = await startSession(ctx, row, req, "register");
  return { token: s.token, verifySent, phoneSent, phoneError, mailReady: mail.mailConfigured(), smsReady: sms.smsConfigured() };
}

/* Google sign-in: a verified Google address can fill an empty account email */
async function onOAuthProfile(repo, row, prof) {
  const email = normEmail(prof && prof.email);
  if (!email || !validEmail(email) || prof.emailVerified === false) return;
  const acct = await getAcct(repo, row.id, true);
  if (acct.email) return;
  const owner = await emailOwner(repo, email);
  if (owner && owner !== row.id) return;
  acct.email = email;
  acct.emailVerified = true;
  acct.emailVerifiedAt = now();
  acct.pendingEmail = "";
  await putAcct(repo, row.id, acct);
  await repo.docPut("emailidx", sha(email), { uid: row.id, at: now() });
}

/* accounts made after the upgrade can read everything but must verify before posting */
async function needsVerification(repo, user) {
  if (!user || user.role === "teacher" || isRootRow(user)) return false;
  const acct = await getAcct(repo, user.id);
  return Boolean(acct.requireVerify && !acct.emailVerified && !acct.phoneVerified);
}

/* login failures: per account and per IP, locks after LOCK_FAILS for 15 minutes */
async function loginLocked(repo, key) {
  return overLimit(repo, `fail:${key}`, LOCK_FAILS, LOCK_MS);
}
async function loginFailed(ctx, key, row, req) {
  const n = await addHit(ctx.repo, `fail:${key}`, LOCK_MS);
  if (row) {
    await logEvent(ctx.repo, row, "login-failed", req, `lần ${n}`);
    if (n === LOCK_FAILS) {
      await logEvent(ctx.repo, row, "locked", req, "khóa đăng nhập 15 phút");
      const acct = await getAcct(ctx.repo, row.id);
      if (acct.email && acct.emailVerified) ctx.background(() => mail.sendMail(acct.email, "suspicious", { name: row.display_name || row.username, meta: metaOf(req), count: n }));
    }
  }
}
const loginOk = (repo, key) => clearHits(repo, `fail:${key}`);

/* summary for the admin account list */
async function adminSummary(repo) {
  const out = {};
  for (const d of await safe(() => repo.docList("acct"), [])) {
    out[d.id] = {
      email: d.email || "",
      pendingEmail: d.pendingEmail || "",
      emailVerified: Boolean(d.emailVerified),
      phone: d.phone || "",
      pendingPhone: d.pendingPhone || "",
      phoneVerified: Boolean(d.phoneVerified),
      requireVerify: Boolean(d.requireVerify),
      twofa: { email: Boolean(d.twofa && d.twofa.email), sms: Boolean(d.twofa && d.twofa.sms), totp: Boolean(d.twofa && d.twofa.totp) },
      lastLogin: Number(d.lastLogin) || 0
    };
  }
  return out;
}

/* ================= routes ================= */
async function handleAuthX(ctx) {
  const { req, res, pathname, method, repo, secret, readJsonBody, sendJson, background } = ctx;
  let { currentUser } = ctx;
  if (!/^\/api\/(auth\/(forgot|reset|email\/verify|2fa\/(send|verify)|logout)|account\/)/.test(pathname)) return false;
  const done = (status, body) => (sendJson(res, status, body), true);
  const ip = clientIp(req);
  const tooMany = (msg) => done(429, { error: msg || "Bạn thao tác quá nhanh. Đợi vài phút rồi thử lại." });

  /* ----- public: second sign-in step ----- */
  if (pathname === "/api/auth/2fa/send" && method === "POST") {
    const body = await readJsonBody(req);
    const t = readTicket(secret, body.ticket);
    if (!t) return done(401, { error: "Phiên đăng nhập đã hết hạn. Đăng nhập lại nhé." });
    const row = await repo.getUserById(t.id);
    if (!row) return done(401, { error: "Phiên đăng nhập đã hết hạn." });
    const acct = await getAcct(repo, row.id, true);
    const channel = body.method === "sms" ? "sms" : "email";
    if (!methodsOf(acct).includes(channel)) return done(400, { error: channel === "sms" ? "Tài khoản không bật mã qua SMS." : "Tài khoản không bật mã qua email." });
    const r = channel === "sms"
      ? await sendCode(ctx, row, { purpose: "login", label: "dang nhap", channel, to: acct.phone })
      : await sendCode(ctx, row, { purpose: "login", label: "đăng nhập vào 6A7", channel, to: acct.email });
    return r.ok ? done(200, { ok: true, emailHint: r.emailHint, phoneHint: r.phoneHint }) : done(r.status || 400, { error: r.error });
  }
  if (pathname === "/api/auth/2fa/verify" && method === "POST") {
    const body = await readJsonBody(req);
    const t = readTicket(secret, body.ticket);
    if (!t) return done(401, { error: "Phiên đăng nhập đã hết hạn. Đăng nhập lại nhé." });
    if ((await safe(() => repo.docGet("authtok", sha(`ticket|${t.n}`)), null))) return done(401, { error: "Mã đăng nhập này đã được dùng. Đăng nhập lại nhé." });
    if (await overLimit(repo, `2fa:${t.id}`, 6, LOCK_MS)) return tooMany("Nhập sai quá nhiều lần. Đợi 15 phút rồi thử lại.");
    const row = await repo.getUserById(t.id);
    if (!row) return done(401, { error: "Phiên đăng nhập đã hết hạn." });
    const acct = await getAcct(repo, row.id, true);
    const methods = methodsOf(acct);
    const how = String(body.method || "");
    const code = String(body.code || "").trim().replace(/\s/g, "");
    let ok = false;
    if (how === "totp" && methods.includes("totp")) {
      const key = unseal(secret, acct.twofa.totpEnc);
      const step = key ? totpMatch(key, code, acct.twofa.totpStep) : -1;
      if (step >= 0) {
        acct.twofa.totpStep = step; /* the same code can never be used twice */
        await putAcct(repo, row.id, acct);
        ok = true;
      }
    } else if ((how === "email" || how === "sms") && methods.includes(how)) ok = await checkOtp(ctx, row.id, "login", code);
    else if (how === "backup" && methods.includes("backup")) {
      ok = await useBackupCode(ctx, row.id, code);
      if (ok) await logEvent(repo, row, "backup-code-used", req, "");
    }
    if (!ok) {
      await addHit(repo, `2fa:${t.id}`, LOCK_MS);
      await logEvent(repo, row, "2fa-failed", req, how);
      return done(401, { error: "Mã không đúng hoặc đã hết hạn." });
    }
    await clearHits(repo, `2fa:${t.id}`);
    await repo.docPut("authtok", sha(`ticket|${t.n}`), { kind: "used-ticket", exp: Number(t.exp) });
    const s = await startSession(ctx, row, req, `${t.how || "password"}+${how}`);
    return done(200, { token: s.token, user: dbLib.formatUserRow(row) });
  }

  /* ----- public: email verification link ----- */
  if (pathname === "/api/auth/email/verify" && method === "POST") {
    if (await overLimit(repo, `verify-ip:${ip}`, 20, 10 * 60000)) return tooMany();
    await addHit(repo, `verify-ip:${ip}`, 10 * 60000);
    const body = await readJsonBody(req);
    const tok = await takeLink(repo, body.token, "verify");
    if (!tok) return done(400, { error: "Liên kết xác minh không hợp lệ hoặc đã hết hạn. Gửi lại email xác minh trong Cài đặt." });
    const row = await repo.getUserById(tok.uid);
    if (!row) return done(400, { error: "Tài khoản không còn tồn tại." });
    const email = normEmail(tok.email);
    const owner = await emailOwner(repo, email);
    if (owner && owner !== row.id) return done(409, { error: "Email này đã thuộc về một tài khoản khác." });
    const acct = await getAcct(repo, row.id, true);
    const old = acct.email && acct.email !== email ? acct.email : "";
    acct.email = email;
    acct.emailVerified = true;
    acct.emailVerifiedAt = now();
    if (acct.pendingEmail === email) acct.pendingEmail = "";
    await putAcct(repo, row.id, acct);
    await repo.docPut("emailidx", sha(email), { uid: row.id, at: now() });
    if (old) {
      await safe(() => repo.docDelete("emailidx", sha(old)), null);
      background(() => mail.sendMail(old, "security", { name: row.display_name || row.username, what: `Email tài khoản đã đổi sang ${maskEmail(email)}`, meta: metaOf(req) }));
    } else background(() => mail.sendMail(email, "welcome", { name: row.display_name || row.username }));
    await logEvent(repo, row, "email-verified", req, maskEmail(email));
    return done(200, { ok: true, email: maskEmail(email) });
  }

  /* ----- public: forgot / reset password (never reveals whether an address exists) ----- */
  if (pathname === "/api/auth/forgot" && method === "POST") {
    const body = await readJsonBody(req);
    if (body.phone !== undefined) {
      const phone = sms.normPhone(body.phone);
      if (!phone) return done(400, { error: "Số điện thoại không hợp lệ." });
      if (await overLimit(repo, `forgot-ip:${ip}`, 6, 30 * 60000)) return tooMany("Bạn đã yêu cầu quá nhiều lần. Đợi 30 phút rồi thử lại.");
      await addHit(repo, `forgot-ip:${ip}`, 30 * 60000);
      if (!sms.smsConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi SMS. Dùng email hoặc nhờ quản trị viên đặt lại mật khẩu." });
      const row = await findUserByPhone(repo, phone);
      const acct = row ? await getAcct(repo, row.id, true) : null;
      if (row && acct && acct.phone === phone && acct.phoneVerified && !(await overLimit(repo, `forgot-user:${row.id}`, 3, 60 * 60000))) {
        await addHit(repo, `forgot-user:${row.id}`, 60 * 60000);
        await sendCode(ctx, row, { purpose: "reset", label: "dat lai mat khau", channel: "sms", to: phone });
        await logEvent(repo, row, "reset-requested", req, "SMS");
      }
      return done(200, { ok: true, message: `Nếu số này thuộc một tài khoản 6A7 đã xác minh, bạn sẽ nhận được mã 6 số qua SMS (hết hạn sau ${OTP_MINUTES} phút).` });
    }
    const email = normEmail(body.email);
    const generic = { ok: true, message: "Nếu email này thuộc một tài khoản 6A7, bạn sẽ nhận được liên kết đặt lại mật khẩu trong vài phút." };
    if (!validEmail(email)) return done(400, { error: "Email không hợp lệ." });
    if (await overLimit(repo, `forgot-ip:${ip}`, 6, 30 * 60000)) return tooMany("Bạn đã yêu cầu quá nhiều lần. Đợi 30 phút rồi thử lại.");
    await addHit(repo, `forgot-ip:${ip}`, 30 * 60000);
    if (!mail.mailConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi email. Nhờ quản trị viên đặt lại mật khẩu giúp bạn." });
    const row = await findUserByEmail(repo, email);
    const acct = row ? await getAcct(repo, row.id, true) : null;
    if (row && acct && acct.email === email && acct.emailVerified && !(await overLimit(repo, `forgot-user:${row.id}`, 3, 60 * 60000))) {
      await addHit(repo, `forgot-user:${row.id}`, 60 * 60000);
      const raw = await makeLink(repo, row.id, "reset", email, RESET_MINUTES * 60000);
      background(() => mail.sendMail(email, "reset", { name: row.display_name || row.username, url: `${mail.SITE}/?auth=reset&token=${raw}`, minutes: RESET_MINUTES }));
      await logEvent(repo, row, "reset-requested", req, "");
    }
    return done(200, generic);
  }
  if (pathname === "/api/auth/reset" && method === "POST") {
    if (await overLimit(repo, `reset-ip:${ip}`, 15, 30 * 60000)) return tooMany();
    await addHit(repo, `reset-ip:${ip}`, 30 * 60000);
    const body = await readJsonBody(req);
    if (body.phone !== undefined) {
      /* reset with the SMS code */
      const phone = sms.normPhone(body.phone);
      const bad = () => done(400, { error: "Mã không đúng hoặc đã hết hạn." });
      const weak = passwordProblem(body.password, "");
      if (weak) return done(400, { error: weak });
      const row = phone ? await findUserByPhone(repo, phone) : null;
      const acct = row ? await getAcct(repo, row.id, true) : null;
      if (!row || !acct.phoneVerified || acct.phone !== phone) return bad();
      const problem = passwordProblem(body.password, row.username);
      if (problem) return done(400, { error: problem });
      if (!(await checkOtp(ctx, row.id, "reset", String(body.code || "").trim()))) return bad();
      await setPassword(repo, row, String(body.password));
      await revokeAll(repo, row.id);
      await loginOk(repo, `acct:${row.id}`);
      await logEvent(repo, row, "password-reset", req, "SMS");
      if (acct.email && acct.emailVerified) background(() => mail.sendMail(acct.email, "security", { name: row.display_name || row.username, what: "Mật khẩu đã được đặt lại bằng mã SMS (mọi thiết bị đã bị đăng xuất)", meta: metaOf(req) }));
      return done(200, { ok: true });
    }
    const peekId = /^[A-Za-z0-9_-]{20,64}$/.test(String(body.token || "")) ? sha(body.token) : "";
    const peek = peekId ? await safe(() => repo.docGet("authtok", peekId), null) : null;
    if (!peek || peek.kind !== "reset" || Number(peek.exp) < now()) return done(400, { error: "Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn." });
    const row = await repo.getUserById(peek.uid);
    if (!row) return done(400, { error: "Tài khoản không còn tồn tại." });
    const problem = passwordProblem(body.password, row.username);
    if (problem) return done(400, { error: problem }); /* link stays valid so the user can retry */
    const tok = await takeLink(repo, body.token, "reset");
    if (!tok) return done(400, { error: "Liên kết đã được dùng." });
    await setPassword(repo, row, String(body.password));
    await revokeAll(repo, row.id);
    await loginOk(repo, `acct:${row.id}`);
    await logEvent(repo, row, "password-reset", req, "");
    const acct = await getAcct(repo, row.id, true);
    if (acct.email) background(() => mail.sendMail(acct.email, "security", { name: row.display_name || row.username, what: "Mật khẩu đã được đặt lại (mọi thiết bị đã bị đăng xuất)", meta: metaOf(req) }));
    return done(200, { ok: true });
  }

  /* ----- sign out this device ----- */
  if (pathname === "/api/auth/logout" && method === "POST") {
    const p = ctx.tokenPayload;
    if (p && p.sid) {
      const list = (await loadSessions(repo, p.id, true)).filter((s) => s.sid !== p.sid);
      await saveSessions(repo, p.id, list);
    }
    return done(200, { ok: true });
  }

  /* ----- everything below needs a signed-in account ----- */
  if (!currentUser) return done(401, { error: "Vui lòng đăng nhập." });
  const row = await repo.getUserById(currentUser.id);
  if (!row) return done(401, { error: "Vui lòng đăng nhập." });
  const name = row.display_name || row.username;
  const mySid = ctx.tokenPayload && ctx.tokenPayload.sid;
  const body = method === "POST" ? await readJsonBody(req) : {};
  /* sensitive changes need the current password (rate limited like sign-in) */
  const confirmPassword = async () => {
    if (await loginLocked(repo, `acct:${row.id}`)) return done(429, { error: "Nhập sai mật khẩu quá nhiều lần. Đợi 15 phút rồi thử lại." });
    if (!dbLib.verifyPassword(String(body.password || ""), row.salt, row.password_hash)) {
      await loginFailed(ctx, `acct:${row.id}`, row, req);
      return done(401, { error: "Mật khẩu hiện tại không đúng." });
    }
    return false;
  };
  const notify = async (what) => {
    await logEvent(repo, row, "security-change", req, what);
    const acct = await getAcct(repo, row.id, true);
    if (acct.email && acct.emailVerified) background(() => mail.sendMail(acct.email, "security", { name, what, meta: metaOf(req) }));
  };

  if (pathname === "/api/account/security" && method === "GET") {
    const acct = await getAcct(repo, row.id, true);
    const sessions = (await loadSessions(repo, row.id, true)).map((s) => ({ sid: s.sid, device: s.device, ip: s.ip, at: s.at, seen: s.seen, current: s.sid === mySid }));
    const log = ((await safe(() => repo.docGet("seclog", row.id), null)) || { list: [] }).list.slice(0, 25);
    return done(200, {
      email: acct.email,
      emailVerified: Boolean(acct.emailVerified),
      pendingEmail: acct.pendingEmail || "",
      phone: sms.prettyPhone(acct.phone),
      phoneVerified: Boolean(acct.phoneVerified),
      pendingPhone: sms.prettyPhone(acct.pendingPhone),
      requireVerify: Boolean(acct.requireVerify),
      twofa: { email: Boolean(acct.twofa.email), sms: Boolean(acct.twofa.sms), totp: Boolean(acct.twofa.totp), backupLeft: acct.twofa.backup.length },
      sessions,
      legacySession: !mySid,
      log,
      mailReady: mail.mailConfigured(),
      smsReady: sms.smsConfigured()
    });
  }

  /* ----- phone number (verified by an SMS code) ----- */
  const phoneCode = async (acct, phone) => {
    if (!sms.smsConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi SMS." });
    const r = await sendCode(ctx, row, { purpose: `phone:${phone}`, label: "xac minh so dien thoai", channel: "sms", to: phone });
    return r.ok ? done(200, { ok: true, pendingPhone: sms.prettyPhone(phone), phoneHint: r.phoneHint }) : done(r.status || 400, { error: r.error });
  };
  if (pathname === "/api/account/phone" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const phone = sms.normPhone(body.phone);
    if (!phone) return done(400, { error: "Số điện thoại không hợp lệ (ví dụ 0912 345 678)." });
    if (!sms.phoneAllowed(phone)) return done(400, { error: "Hiện chỉ hỗ trợ số điện thoại Việt Nam." });
    const owner = await phoneOwner(repo, phone);
    if (owner && owner !== row.id) return done(409, { error: "Số điện thoại này đã được dùng cho tài khoản khác." });
    const acct = await getAcct(repo, row.id, true);
    if (acct.phone === phone && acct.phoneVerified) return done(400, { error: "Đây đã là số điện thoại của bạn." });
    acct.pendingPhone = phone;
    await putAcct(repo, row.id, acct);
    await logEvent(repo, row, "phone-change-requested", req, sms.maskPhone(phone));
    return phoneCode(acct, phone);
  }
  if (pathname === "/api/account/phone/resend" && method === "POST") {
    const acct = await getAcct(repo, row.id, true);
    if (!acct.pendingPhone) return done(400, { error: "Không có số điện thoại nào đang chờ xác minh." });
    return phoneCode(acct, acct.pendingPhone);
  }
  if (pathname === "/api/account/phone/verify" && method === "POST") {
    if (await overLimit(repo, `phone-verify:${row.id}`, 8, LOCK_MS)) return tooMany("Nhập sai quá nhiều lần. Đợi 15 phút rồi thử lại.");
    const acct = await getAcct(repo, row.id, true);
    const phone = acct.pendingPhone;
    if (!phone) return done(400, { error: "Không có số điện thoại nào đang chờ xác minh." });
    if (!(await checkOtp(ctx, row.id, `phone:${phone}`, String(body.code || "").trim()))) {
      await addHit(repo, `phone-verify:${row.id}`, LOCK_MS);
      return done(400, { error: "Mã không đúng hoặc đã hết hạn." });
    }
    const owner = await phoneOwner(repo, phone);
    if (owner && owner !== row.id) return done(409, { error: "Số điện thoại này đã thuộc về tài khoản khác." });
    const old = acct.phone && acct.phone !== phone ? acct.phone : "";
    acct.phone = phone;
    acct.phoneVerified = true;
    acct.phoneVerifiedAt = now();
    acct.pendingPhone = "";
    await putAcct(repo, row.id, acct);
    await repo.docPut("phoneidx", sha(phone), { uid: row.id, at: now() });
    if (old) await safe(() => repo.docDelete("phoneidx", sha(old)), null);
    await notify(`Số điện thoại tài khoản đã được xác minh: ${sms.maskPhone(phone)}`);
    return done(200, { ok: true, phone: sms.prettyPhone(phone) });
  }
  if (pathname === "/api/account/phone/remove" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const acct = await getAcct(repo, row.id, true);
    for (const p of [acct.phone, acct.pendingPhone]) if (p) await safe(() => repo.docDelete("phoneidx", sha(p)), null);
    acct.phone = "";
    acct.phoneVerified = false;
    acct.pendingPhone = "";
    acct.twofa.sms = false;
    if (!has2fa(acct)) acct.twofa.backup = [];
    await putAcct(repo, row.id, acct);
    await notify("Đã gỡ số điện thoại khỏi tài khoản");
    return done(200, { ok: true });
  }

  if (pathname === "/api/account/email" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const email = normEmail(body.email);
    if (!validEmail(email)) return done(400, { error: "Email không hợp lệ." });
    const owner = await emailOwner(repo, email);
    if (owner && owner !== row.id) return done(409, { error: "Email này đã được dùng cho tài khoản khác." });
    if (!mail.mailConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi email, chưa thể xác minh địa chỉ mới." });
    if (await overLimit(repo, `verify-send:${row.id}`, 4, 60 * 60000)) return tooMany("Bạn đã gửi quá nhiều email xác minh. Đợi 1 giờ rồi thử lại.");
    await addHit(repo, `verify-send:${row.id}`, 60 * 60000);
    const acct = await getAcct(repo, row.id, true);
    acct.pendingEmail = email;
    await putAcct(repo, row.id, acct);
    const r = await sendVerify(ctx, row, email);
    await logEvent(repo, row, "email-change-requested", req, maskEmail(email));
    return r.ok ? done(200, { ok: true, pendingEmail: email }) : done(503, { error: "Gửi email xác minh thất bại, thử lại sau." });
  }
  if (pathname === "/api/account/email/resend" && method === "POST") {
    const acct = await getAcct(repo, row.id, true);
    const email = acct.pendingEmail || (!acct.emailVerified ? acct.email : "");
    if (!email) return done(400, { error: "Không có email nào đang chờ xác minh." });
    if (!mail.mailConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi email." });
    if (await overLimit(repo, `verify-send:${row.id}`, 4, 60 * 60000)) return tooMany("Bạn đã gửi quá nhiều email xác minh. Đợi 1 giờ rồi thử lại.");
    await addHit(repo, `verify-send:${row.id}`, 60 * 60000);
    const r = await sendVerify(ctx, row, email);
    return r.ok ? done(200, { ok: true }) : done(503, { error: "Gửi email thất bại, thử lại sau." });
  }

  if (pathname === "/api/account/password" && method === "POST") {
    if (await loginLocked(repo, `acct:${row.id}`)) return done(429, { error: "Nhập sai mật khẩu quá nhiều lần. Đợi 15 phút rồi thử lại." });
    if (!dbLib.verifyPassword(String(body.current || ""), row.salt, row.password_hash)) {
      await loginFailed(ctx, `acct:${row.id}`, row, req);
      return done(401, { error: "Mật khẩu hiện tại không đúng." });
    }
    const problem = passwordProblem(body.next, row.username);
    if (problem) return done(400, { error: problem });
    await setPassword(repo, row, String(body.next));
    await revokeAll(repo, row.id, mySid); /* other devices are signed out */
    await notify("Mật khẩu đã được đổi (các thiết bị khác đã bị đăng xuất)");
    const fresh = await repo.getUserById(row.id);
    /* a pre-upgrade token has no session: hand out a new one so this device stays signed in */
    const token = mySid ? null : (await startSession(ctx, fresh, req, "password-change")).token;
    return done(200, { ok: true, token });
  }

  /* ----- two-factor ----- */
  if (pathname === "/api/account/2fa/totp/setup" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const key = crypto.randomBytes(20);
    const acct = await getAcct(repo, row.id, true);
    acct.twofa.pendingTotp = seal(secret, key);
    acct.twofa.pendingAt = now();
    await putAcct(repo, row.id, acct);
    const b32 = b32encode(key);
    const label = encodeURIComponent(`6A7:${row.username}`);
    return done(200, { secret: b32.replace(/(.{4})/g, "$1 ").trim(), otpauth: `otpauth://totp/${label}?secret=${b32}&issuer=6A7%20Animation&algorithm=SHA1&digits=6&period=30` });
  }
  if (pathname === "/api/account/2fa/totp/enable" && method === "POST") {
    const acct = await getAcct(repo, row.id, true);
    if (!acct.twofa.pendingTotp || now() - Number(acct.twofa.pendingAt) > 15 * 60000) return done(400, { error: "Phiên cài đặt đã hết hạn, bắt đầu lại nhé." });
    if (await overLimit(repo, `2fa-setup:${row.id}`, 8, LOCK_MS)) return tooMany();
    const key = unseal(secret, acct.twofa.pendingTotp);
    const step = key ? totpMatch(key, String(body.code || "").replace(/\s/g, ""), 0) : -1;
    if (step < 0) {
      await addHit(repo, `2fa-setup:${row.id}`, LOCK_MS);
      return done(400, { error: "Mã chưa đúng. Kiểm tra giờ trên điện thoại và nhập mã mới nhất." });
    }
    const first = !has2fa(acct);
    acct.twofa.totp = true;
    acct.twofa.totpEnc = acct.twofa.pendingTotp;
    acct.twofa.totpStep = step;
    delete acct.twofa.pendingTotp;
    delete acct.twofa.pendingAt;
    let codes = null;
    if (first || !acct.twofa.backup.length) {
      const b = newBackupCodes(secret, row.id);
      acct.twofa.backup = b.hashes;
      codes = b.codes;
    }
    await putAcct(repo, row.id, acct);
    await notify("Đã bật xác minh 2 bước bằng ứng dụng xác thực");
    return done(200, { ok: true, backupCodes: codes });
  }
  if (pathname === "/api/account/2fa/email/enable" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const acct = await getAcct(repo, row.id, true);
    if (!acct.email || !acct.emailVerified) return done(400, { error: "Cần xác minh email trước khi bật mã qua email." });
    if (!mail.mailConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi email." });
    const first = !has2fa(acct);
    acct.twofa.email = true;
    let codes = null;
    if (first || !acct.twofa.backup.length) {
      const b = newBackupCodes(secret, row.id);
      acct.twofa.backup = b.hashes;
      codes = b.codes;
    }
    await putAcct(repo, row.id, acct);
    await notify("Đã bật xác minh 2 bước bằng mã qua email");
    return done(200, { ok: true, backupCodes: codes });
  }
  if (pathname === "/api/account/2fa/sms/enable" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const acct = await getAcct(repo, row.id, true);
    if (!acct.phone || !acct.phoneVerified) return done(400, { error: "Cần xác minh số điện thoại trước khi bật mã qua SMS." });
    if (!sms.smsConfigured()) return done(503, { error: "Máy chủ chưa cấu hình gửi SMS." });
    const first = !has2fa(acct);
    acct.twofa.sms = true;
    let codes = null;
    if (first || !acct.twofa.backup.length) {
      const b = newBackupCodes(secret, row.id);
      acct.twofa.backup = b.hashes;
      codes = b.codes;
    }
    await putAcct(repo, row.id, acct);
    await notify("Đã bật xác minh 2 bước bằng mã qua SMS");
    return done(200, { ok: true, backupCodes: codes });
  }
  if (pathname === "/api/account/2fa/disable" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const which = String(body.method || "");
    const acct = await getAcct(repo, row.id, true);
    if (which === "totp" || which === "all") {
      acct.twofa.totp = false;
      delete acct.twofa.totpEnc;
      delete acct.twofa.totpStep;
    }
    if (which === "email" || which === "all") acct.twofa.email = false;
    if (which === "sms" || which === "all") acct.twofa.sms = false;
    if (!has2fa(acct)) acct.twofa.backup = [];
    await putAcct(repo, row.id, acct);
    await notify(which === "totp" ? "Đã tắt xác minh 2 bước bằng ứng dụng xác thực" : which === "email" ? "Đã tắt xác minh 2 bước bằng email" : which === "sms" ? "Đã tắt xác minh 2 bước bằng SMS" : "Đã tắt toàn bộ xác minh 2 bước");
    return done(200, { ok: true });
  }
  if (pathname === "/api/account/2fa/backup" && method === "POST") {
    const stop = await confirmPassword();
    if (stop) return stop;
    const acct = await getAcct(repo, row.id, true);
    if (!has2fa(acct)) return done(400, { error: "Bật xác minh 2 bước trước đã." });
    const b = newBackupCodes(secret, row.id);
    acct.twofa.backup = b.hashes;
    await putAcct(repo, row.id, acct);
    await notify("Đã tạo bộ mã dự phòng mới (mã cũ hết hiệu lực)");
    return done(200, { ok: true, backupCodes: b.codes });
  }

  /* ----- sessions ----- */
  if (pathname === "/api/account/sessions/revoke" && method === "POST") {
    if (body.others) {
      await revokeAll(repo, row.id, mySid);
      await notify("Đã đăng xuất mọi thiết bị khác");
      const token = mySid ? null : (await startSession(ctx, row, req, "revoke-others")).token;
      return done(200, { ok: true, token });
    }
    const sid = String(body.sid || "");
    const list = await loadSessions(repo, row.id, true);
    if (!list.some((s) => s.sid === sid)) return done(404, { error: "Không tìm thấy phiên này." });
    await saveSessions(repo, row.id, list.filter((s) => s.sid !== sid));
    await logEvent(repo, row, "session-revoked", req, sid.slice(0, 6));
    return done(200, { ok: true });
  }

  /* ----- your data ----- */
  if (pathname === "/api/account/export" && method === "GET") {
    if (await overLimit(repo, `export:${row.id}`, 5, 60 * 60000)) return tooMany();
    await addHit(repo, `export:${row.id}`, 60 * 60000);
    const acct = await getAcct(repo, row.id, true);
    const mine = (list) => (list || []).filter((d) => d.authorId === row.id);
    const [msgs, memories, guestbook, comments, looks, log] = await Promise.all([
      safe(() => repo.listAllMessages(5000), []),
      safe(() => repo.docList("memories"), []),
      safe(() => repo.docList("guestbook"), []),
      safe(() => repo.docList("comments"), []),
      safe(() => repo.docGet("looks", row.id), null),
      safe(() => repo.docGet("seclog", row.id), null)
    ]);
    await logEvent(repo, row, "data-export", req, "");
    return done(200, {
      exportedAt: new Date().toISOString(),
      profile: dbLib.formatUserRow(row),
      account: { email: acct.email, emailVerified: Boolean(acct.emailVerified), phone: acct.phone || "", phoneVerified: Boolean(acct.phoneVerified), twofa: { email: Boolean(acct.twofa.email), sms: Boolean(acct.twofa.sms), totp: Boolean(acct.twofa.totp) } },
      sessions: (await loadSessions(repo, row.id, true)).map(({ device, ip: sip, at, seen }) => ({ device, ip: sip, at, seen })),
      securityLog: (log && log.list) || [],
      messages: msgs.filter((m) => m.authorId === row.id).map((m) => ({ channel: m.channel, text: m.text, createdAt: m.createdAt, attachment: m.attachmentName || "" })),
      memories: mine(memories),
      guestbook: mine(guestbook),
      comments: mine(comments),
      looks: looks || null
    });
  }
  if (pathname === "/api/account/delete" && method === "POST") {
    if (isRootRow(row)) return done(400, { error: "Không thể xóa tài khoản quản trị gốc." });
    if (String(body.confirm || "") !== "XÓA") return done(400, { error: "Gõ đúng chữ XÓA để xác nhận." });
    const stop = await confirmPassword();
    if (stop) return stop;
    const acct = await getAcct(repo, row.id, true);
    const msgs = await safe(() => repo.listAllMessages(5000), []);
    for (const m of msgs.filter((x) => x.authorId === row.id)) await safe(() => repo.deleteMessage(m.id), null);
    for (const d of await safe(() => repo.docList("oauth"), [])) if (d.uid === row.id) await safe(() => repo.docDelete("oauth", d.id), null);
    for (const coll of ["acct", "sessions", "seclog", "otp", "looks", "accounts", "sessrevoke", "chatmute", "userban"]) await safe(() => repo.docDelete(coll, row.id), null);
    for (const e of [acct.email, acct.pendingEmail]) if (e) await safe(() => repo.docDelete("emailidx", sha(e)), null);
    for (const p of [acct.phone, acct.pendingPhone]) if (p) await safe(() => repo.docDelete("phoneidx", sha(p)), null);
    await repo.deleteUser(row.id);
    acctCache.delete(row.id);
    sessCache.delete(row.id);
    await logEvent(repo, { id: "", username: row.username }, "account-deleted", req, `@${row.username}`);
    if (acct.email && acct.emailVerified) background(() => mail.sendMail(acct.email, "security", { name, what: "Tài khoản 6A7 của bạn đã bị xóa vĩnh viễn theo yêu cầu", meta: metaOf(req) }));
    return done(200, { ok: true });
  }

  return done(404, { error: "Không tìm thấy." });
}

/* admin helpers (called from adminx with its own permission checks) */
async function adminVerifyEmail(repo, uid) {
  const acct = await getAcct(repo, uid, true);
  const email = acct.pendingEmail || acct.email;
  if (!email && acct.pendingPhone) {
    /* phone-only account: mark the number as verified instead */
    const owner = await phoneOwner(repo, acct.pendingPhone);
    if (owner && owner !== uid) return { error: "Số điện thoại này đã thuộc về tài khoản khác." };
    acct.phone = acct.pendingPhone;
    acct.phoneVerified = true;
    acct.phoneVerifiedAt = now();
    acct.pendingPhone = "";
    await putAcct(repo, uid, acct);
    await repo.docPut("phoneidx", sha(acct.phone), { uid, at: now() });
    return { ok: true };
  }
  if (!email) return { error: "Tài khoản này chưa có email hay số điện thoại." };
  const owner = await emailOwner(repo, email);
  if (owner && owner !== uid) return { error: "Email này đã thuộc về tài khoản khác." };
  acct.email = email;
  acct.emailVerified = true;
  acct.emailVerifiedAt = now();
  acct.pendingEmail = "";
  await putAcct(repo, uid, acct);
  await repo.docPut("emailidx", sha(email), { uid, at: now() });
  return { ok: true };
}
async function adminReset2fa(repo, uid) {
  const acct = await getAcct(repo, uid, true);
  acct.twofa = { email: false, sms: false, totp: false, backup: [] };
  await putAcct(repo, uid, acct);
  return { ok: true };
}

module.exports = {
  handleAuthX,
  startSession,
  finishLogin,
  sessionValid,
  touchSession,
  needsVerification,
  loginLocked,
  loginFailed,
  loginOk,
  passwordProblem,
  findUserByEmail,
  findUserByPhone,
  emailOwner,
  phoneOwner,
  onRegister,
  onOAuthProfile,
  logEvent,
  adminSummary,
  adminVerifyEmail,
  adminReset2fa,
  revokeAll,
  normEmail,
  validEmail,
  maskEmail,
  clientIp,
  metaOf,
  /* exposed for tests */
  _totpAt: totpAt,
  _b32decode: b32decode
};
