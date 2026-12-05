/* End-to-end security tests: starts the real server on a throwaway SQLite database,
   captures outgoing email to a file (MAIL_CAPTURE_FILE, refused in production) and
   drives the public HTTP API exactly like the website does.
   Run: node --test tests/  */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "6a7-sec-"));
const DB = path.join(TMP, "test.sqlite");
const MAILS = path.join(TMP, "mail.jsonl");
const SMSES = path.join(TMP, "sms.jsonl");
const PORT = 18000 + Math.floor(Math.random() * 2000);
const BASE = `http://127.0.0.1:${PORT}`;
let server;
let ipSeq = 0;
const freshIp = () => `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

async function api(pathname, { method = "GET", body, token, ip, headers = {} } = {}) {
  const r = await fetch(BASE + pathname, {
    method,
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip || freshIp(),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await r.json(); } catch {}
  return { status: r.status, data, headers: r.headers };
}
const mails = () => (fs.existsSync(MAILS) ? fs.readFileSync(MAILS, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const lastMail = (to, template) => mails().filter((m) => m.to === to && (!template || m.template === template)).pop();
const linkToken = (m) => (m.vars.url.match(/token=([A-Za-z0-9_-]+)/) || [])[1];
const uniq = (p) => `${p}${crypto.randomBytes(3).toString("hex")}`;
const smses = () => (fs.existsSync(SMSES) ? fs.readFileSync(SMSES, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const lastSmsCode = (e164) => {
  const m = smses().filter((x) => x.to === e164).pop();
  return m && (m.text.match(/\b(\d{6})\b/) || [])[1];
};
const newPhone = () => `09${String(crypto.randomInt(0, 1e8)).padStart(8, "0")}`;
const e164 = (local) => `+84${local.slice(1)}`;

/* RFC 6238 code from the base32 secret the server shows during setup */
const { _totpAt, _b32decode } = require("../lib/authx");
const totpNow = (b32, offset = 0) => _totpAt(_b32decode(b32), Math.floor(Date.now() / 30000) + offset);

async function register(opts = {}) {
  const username = opts.username || uniq("u");
  const email = opts.email || `${username}@example.test`;
  const password = opts.password || "Lop6a7Test!9";
  const ip = freshIp();
  const r = await api("/api/auth/register", { method: "POST", ip, body: { username, email, password, confirmPassword: password, displayName: opts.displayName || username } });
  return { ...r, username, email, password };
}
async function registerVerified(opts) {
  const u = await register(opts);
  assert.equal(u.status, 201, JSON.stringify(u.data));
  const v = await api("/api/auth/email/verify", { method: "POST", body: { token: linkToken(lastMail(u.email, "verify")) } });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  return { ...u, token: u.data.token, id: u.data.user.id };
}
const login = (ident, password, ip) => api("/api/auth/login", { method: "POST", ip, body: { username: ident, password } });

test.before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), SQLITE_PATH: DB, MAIL_CAPTURE_FILE: MAILS, SMS_CAPTURE_FILE: SMSES, SMS_PROVIDER: "", ESMS_API_KEY: "", TWILIO_ACCOUNT_SID: "", SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SECRET_KEY: "", MONGODB_URI: "", RESEND_API_KEY: "", SMTP_HOST: "", VERCEL: "", NODE_ENV: "test" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  server.stderr.on("data", (d) => process.env.DEBUG_TESTS && process.stderr.write(d));
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/app/releases`).catch(() => null);
      if (r) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("server did not start");
});
test.after(() => {
  server && server.kill();
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
});

/* ---------------- registration ---------------- */
test("registration validates email, password strength and confirmation", async () => {
  const bad = [
    [{ email: "not-an-email", password: "Lop6a7Test!9" }, "email"],
    [{ email: "a@example.test", password: "short1" }, "password"],
    [{ email: "a@example.test", password: "onlyletters" }, "password"],
    [{ email: "a@example.test", password: "12345678" }, "password"]
  ];
  for (const [b, field] of bad) {
    const r = await api("/api/auth/register", { method: "POST", body: { username: uniq("v"), ...b } });
    assert.equal(r.status, 400, JSON.stringify(r.data));
    assert.equal(r.data.field, field);
  }
  const mismatch = await api("/api/auth/register", { method: "POST", body: { username: uniq("v"), email: "m@example.test", password: "Lop6a7Test!9", confirmPassword: "Different9!" } });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.data.field, "confirm");
});

test("registration sends a real verification email; duplicates are refused", async () => {
  const u = await register();
  assert.equal(u.status, 201);
  assert.ok(u.data.token);
  assert.equal(u.data.verifySent, true);
  const m = lastMail(u.email, "verify");
  assert.ok(m, "verification email captured");
  assert.match(m.vars.url, /^https:\/\/tapthe6a7\.space\/\?auth=verify&token=/);
  assert.match(m.text, /24 giờ/);
  const dupName = await register({ username: u.username, email: `${uniq("x")}@example.test` });
  assert.equal(dupName.status, 409);
  const dupMail = await register({ email: u.email.toUpperCase() });
  assert.equal(dupMail.status, 409);
  assert.equal(dupMail.data.field, "email");
});

test("display names cannot carry HTML", async () => {
  const u = await register({ displayName: "<img src=x onerror=alert(1)>Bé" });
  assert.equal(u.status, 201);
  assert.ok(!/[<>]/.test(u.data.user.displayName), u.data.user.displayName);
});

/* ---------------- verification gate ---------------- */
test("unverified accounts can read but not post; verification link is single use", async () => {
  const u = await register();
  const token = u.data.token;
  const post = await api("/api/messages", { method: "POST", token, body: { channel: "sanh-chung", text: "xin chào" } });
  assert.equal(post.status, 403);
  assert.equal(post.data.needVerify, true);
  const read = await api("/api/auth/me", { token });
  assert.equal(read.status, 200);

  const bogus = await api("/api/auth/email/verify", { method: "POST", body: { token: "A".repeat(32) } });
  assert.equal(bogus.status, 400);
  const raw = linkToken(lastMail(u.email, "verify"));
  const ok = await api("/api/auth/email/verify", { method: "POST", body: { token: raw } });
  assert.equal(ok.status, 200);
  const again = await api("/api/auth/email/verify", { method: "POST", body: { token: raw } });
  assert.equal(again.status, 400, "link cannot be reused");

  const post2 = await api("/api/messages", { method: "POST", token, body: { channel: "sanh-chung", text: "xin chào" } });
  assert.notEqual(post2.status, 403, JSON.stringify(post2.data));
  assert.ok(lastMail(u.email, "welcome"), "welcome email after verification");
});

/* ---------------- login ---------------- */
test("login works with username or email; wrong password is rejected", async () => {
  const u = await registerVerified();
  assert.equal((await login(u.username, u.password)).status, 200);
  const byMail = await login(u.email.toUpperCase(), u.password);
  assert.equal(byMail.status, 200);
  assert.ok(byMail.data.token);
  const wrong = await login(u.email, "Wrong-pass-123");
  assert.equal(wrong.status, 401);
  assert.equal((await login("nobody@example.test", "Whatever123")).status, 401);
});

test("brute force: account locks after 8 failures and the owner is warned", async () => {
  const u = await registerVerified();
  for (let i = 0; i < 8; i++) {
    const r = await login(u.username, `Wrong${i}abc`);
    assert.equal(r.status, 401);
  }
  const locked = await login(u.username, u.password);
  assert.equal(locked.status, 429, "correct password is refused while locked");
  assert.ok(lastMail(u.email, "suspicious"), "suspicious-activity email");
});

test("new-device sign-in sends a notification email", async () => {
  const u = await registerVerified();
  /* same device as registration: no notice */
  await login(u.username, u.password);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(lastMail(u.email, "login"), undefined);
  /* a different browser/OS: notice with the device name */
  await api("/api/auth/login", { method: "POST", body: { username: u.username, password: u.password }, headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1" } });
  await new Promise((r) => setTimeout(r, 300));
  const m = lastMail(u.email, "login");
  assert.ok(m, "login notice sent");
  assert.equal(m.vars.isNew, true);
  assert.match(m.vars.meta.device, /iOS/);
});

/* ---------------- sessions ---------------- */
test("sessions: list, revoke one, revoke others, logout", { timeout: 60000 }, async () => {
  const u = await registerVerified();
  const a = (await login(u.username, u.password)).data.token;
  const b = (await login(u.username, u.password)).data.token;
  const sec = await api("/api/account/security", { token: a });
  assert.equal(sec.status, 200);
  assert.ok(sec.data.sessions.length >= 3);
  assert.equal(sec.data.sessions.filter((s) => s.current).length, 1);

  const others = await api("/api/account/sessions/revoke", { method: "POST", token: a, body: { others: true } });
  assert.equal(others.status, 200);
  assert.equal((await api("/api/auth/me", { token: b })).status, 401, "other device signed out");
  assert.equal((await api("/api/auth/me", { token: u.token })).status, 401, "registration session signed out");
  assert.equal((await api("/api/auth/me", { token: a })).status, 200, "this device stays signed in");

  const c = (await login(u.username, u.password)).data.token;
  const list = (await api("/api/account/security", { token: a })).data.sessions;
  const cSid = list.find((s) => !s.current).sid;
  assert.equal((await api("/api/account/sessions/revoke", { method: "POST", token: a, body: { sid: cSid } })).status, 200);
  assert.equal((await api("/api/auth/me", { token: c })).status, 401, "single session revoked");

  /* after every per-instance cache has expired (20 s) this device must still be signed in */
  await new Promise((r) => setTimeout(r, 21000));
  assert.equal((await api("/api/auth/me", { token: a })).status, 200, "still signed in after caches expire");
  assert.equal((await api("/api/auth/me", { token: b })).status, 401);

  assert.equal((await api("/api/auth/logout", { method: "POST", token: a })).status, 200);
  assert.equal((await api("/api/auth/me", { token: a })).status, 401, "logout ends this session");
});

test("expired or tampered tokens are rejected", async () => {
  const dbLib = require("../lib/db");
  const expired = dbLib.signToken({ id: "1", exp: Date.now() - 1000 }, "s");
  assert.equal(dbLib.verifyToken(expired, "s"), null);
  const u = await registerVerified();
  const [data, sig] = u.token.split(".");
  const payload = JSON.parse(Buffer.from(data, "base64url").toString());
  payload.role = "teacher";
  const forged = `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
  assert.equal((await api("/api/auth/me", { token: forged })).status, 401);
});

/* ---------------- password reset ---------------- */
test("forgot password: no account enumeration, single-use short-lived link, sessions revoked", async () => {
  const u = await registerVerified();
  const before = mails().length;
  const unknown = await api("/api/auth/forgot", { method: "POST", body: { email: "ghost@example.test" } });
  const known = await api("/api/auth/forgot", { method: "POST", body: { email: u.email } });
  assert.equal(unknown.status, 200);
  assert.equal(known.status, 200);
  assert.deepEqual(unknown.data, known.data, "same answer for unknown and known addresses");
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(mails().slice(before).filter((m) => m.to === "ghost@example.test").length, 0);
  const m = lastMail(u.email, "reset");
  assert.ok(m);
  assert.match(m.text, /30 phút/);
  const raw = linkToken(m);

  const weak = await api("/api/auth/reset", { method: "POST", body: { token: raw, password: "weak" } });
  assert.equal(weak.status, 400);
  const ok = await api("/api/auth/reset", { method: "POST", body: { token: raw, password: "NewPass6a7!x" } });
  assert.equal(ok.status, 200);
  const reuse = await api("/api/auth/reset", { method: "POST", body: { token: raw, password: "Another6a7!x" } });
  assert.equal(reuse.status, 400, "reset link is single use");
  assert.equal((await api("/api/auth/me", { token: u.token })).status, 401, "old sessions revoked");
  assert.equal((await login(u.username, u.password)).status, 401);
  assert.equal((await login(u.username, "NewPass6a7!x")).status, 200);
  assert.ok(lastMail(u.email, "security"), "password-change confirmation email");
});

test("forgot password is rate limited per IP", async () => {
  const ip = freshIp();
  let last;
  for (let i = 0; i < 7; i++) last = await api("/api/auth/forgot", { method: "POST", ip, body: { email: `x${i}@example.test` } });
  assert.equal(last.status, 429);
});

test("changing password needs the current one and signs out other devices", async () => {
  const u = await registerVerified();
  const other = (await login(u.username, u.password)).data.token;
  assert.equal((await api("/api/account/password", { method: "POST", token: u.token, body: { current: "nope", next: "Fresh6a7pass!" } })).status, 401);
  const ok = await api("/api/account/password", { method: "POST", token: u.token, body: { current: u.password, next: "Fresh6a7pass!" } });
  assert.equal(ok.status, 200);
  assert.equal((await api("/api/auth/me", { token: other })).status, 401);
  assert.equal((await api("/api/auth/me", { token: u.token })).status, 200);
});

/* ---------------- 2FA ---------------- */
test("TOTP: setup needs password, login needs code, codes cannot be replayed, ticket is not a session", async () => {
  const u = await registerVerified();
  assert.equal((await api("/api/account/2fa/totp/setup", { method: "POST", token: u.token, body: { password: "wrong" } })).status, 401);
  const setup = await api("/api/account/2fa/totp/setup", { method: "POST", token: u.token, body: { password: u.password } });
  assert.equal(setup.status, 200);
  assert.match(setup.data.otpauth, /^otpauth:\/\/totp\//);
  const b32 = setup.data.secret.replace(/\s/g, "");
  assert.equal((await api("/api/account/2fa/totp/enable", { method: "POST", token: u.token, body: { code: "000000" } })).status, 400);
  const setupCode = totpNow(b32);
  const en = await api("/api/account/2fa/totp/enable", { method: "POST", token: u.token, body: { code: setupCode } });
  assert.equal(en.status, 200, JSON.stringify(en.data));
  assert.equal(en.data.backupCodes.length, 10);
  assert.ok(lastMail(u.email, "security"), "2FA activation email");

  const step1 = await login(u.username, u.password);
  assert.equal(step1.status, 200);
  assert.equal(step1.data.need2fa, true);
  assert.ok(!step1.data.token, "no session before the second step");
  assert.deepEqual(step1.data.methods.sort(), ["backup", "totp"]);
  assert.equal((await api("/api/auth/me", { token: step1.data.ticket })).status, 401, "2FA ticket cannot be used as a session");

  /* the exact code already used during setup must not work again */
  const replay = await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: step1.data.ticket, method: "totp", code: setupCode } });
  assert.equal(replay.status, 401, "an already-used TOTP code cannot be replayed");
  const next = totpNow(b32, 1); /* accepted window is ±1 step */
  const ok = await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: step1.data.ticket, method: "totp", code: next } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.ok(ok.data.token);
  const again = await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: step1.data.ticket, method: "totp", code: next } });
  assert.equal(again.status, 401, "ticket is single use");

  /* backup codes work once */
  const s2 = await login(u.username, u.password);
  const code = en.data.backupCodes[0];
  assert.equal((await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s2.data.ticket, method: "backup", code } })).status, 200);
  const s3 = await login(u.username, u.password);
  assert.equal((await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s3.data.ticket, method: "backup", code } })).status, 401, "backup code is single use");

  /* disabling needs the password */
  assert.equal((await api("/api/account/2fa/disable", { method: "POST", token: ok.data.token, body: { password: "bad", method: "all" } })).status, 401);
  assert.equal((await api("/api/account/2fa/disable", { method: "POST", token: ok.data.token, body: { password: u.password, method: "all" } })).status, 200);
  const plain = await login(u.username, u.password);
  assert.ok(plain.data.token, "no second step after disabling");
});

test("email OTP: code by email, wrong code refused, single use, attempts limited", async () => {
  const u = await registerVerified();
  const en = await api("/api/account/2fa/email/enable", { method: "POST", token: u.token, body: { password: u.password } });
  assert.equal(en.status, 200, JSON.stringify(en.data));
  const s1 = await login(u.username, u.password);
  assert.ok(s1.data.methods.includes("email"));
  assert.equal((await api("/api/auth/2fa/send", { method: "POST", body: { ticket: s1.data.ticket } })).status, 200);
  const code = lastMail(u.email, "otp").vars.code;
  assert.match(code, /^\d{6}$/);
  const wrong = code === "123456" ? "654321" : "123456";
  assert.equal((await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s1.data.ticket, method: "email", code: wrong } })).status, 401);
  const ok = await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s1.data.ticket, method: "email", code } });
  assert.equal(ok.status, 200);
  const s2 = await login(u.username, u.password);
  assert.equal((await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s2.data.ticket, method: "email", code } })).status, 401, "OTP is single use");

  /* 6 wrong codes lock the second step */
  let r;
  for (let i = 0; i < 7; i++) r = await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s2.data.ticket, method: "email", code: String(100000 + i) } });
  assert.equal(r.status, 429);
});

/* ---------------- authorization ---------------- */
test("role-based access: visitors and members cannot use admin APIs", async () => {
  const u = await registerVerified();
  assert.equal((await api("/api/adminx/users")).status, 401);
  assert.equal((await api("/api/adminx/users", { token: u.token })).status, 403);
  assert.equal((await api("/api/adminx/security", { token: u.token })).status, 403);
  assert.equal((await api("/api/adminx/role", { method: "POST", token: u.token, body: { userId: u.id, role: "admin" } })).status, 403);
  assert.equal((await api("/api/account/security")).status, 401);
  /* the role inside a token is never trusted: see the tampered-token test */
});

test("admins see verification/2FA status and the security log; can verify an email", async () => {
  const t = await registerVerified();
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(DB);
  db.prepare("update users set role='teacher' where id=?").run(t.id);
  db.close();
  const s = await register(); /* unverified student */
  const users = await api("/api/adminx/users", { token: t.token });
  assert.equal(users.status, 200);
  const row = users.data.users.find((x) => x.id === s.data.user.id);
  assert.equal(row.security.emailVerified, false);
  assert.ok(row.security.pendingEmail.includes("•"), "teachers only see masked addresses");
  const log = await api("/api/adminx/security", { token: t.token });
  assert.equal(log.status, 200);
  assert.ok(log.data.events.some((e) => e.type === "register"));
  assert.equal((await api("/api/adminx/verify-email", { method: "POST", token: t.token, body: { userId: s.data.user.id } })).status, 200);
  const post = await api("/api/messages", { method: "POST", token: s.data.token, body: { channel: "sanh-chung", text: "đã xác minh" } });
  assert.notEqual(post.status, 403);
});

/* ---------------- privacy ---------------- */
test("data export has no secrets; account deletion needs password + confirmation", async () => {
  const u = await registerVerified();
  const ex = await api("/api/account/export", { token: u.token });
  assert.equal(ex.status, 200);
  const blob = JSON.stringify(ex.data);
  assert.ok(!/password_hash|passwordHash|"salt"|totpEnc|backup"/.test(blob), "no secrets in export");
  assert.equal(ex.data.account.email, u.email);
  assert.equal((await api("/api/account/delete", { method: "POST", token: u.token, body: { password: u.password, confirm: "no" } })).status, 400);
  assert.equal((await api("/api/account/delete", { method: "POST", token: u.token, body: { password: "bad", confirm: "XÓA" } })).status, 401);
  assert.equal((await api("/api/account/delete", { method: "POST", token: u.token, body: { password: u.password, confirm: "XÓA" } })).status, 200);
  assert.equal((await login(u.username, u.password)).status, 401);
  assert.equal((await register({ email: u.email })).status, 201, "address is free again");
});

test("visitors do not receive student birthdays", async () => {
  const site = await api("/api/v2/site");
  assert.equal(site.status, 200);
  for (const s of site.data.students || []) assert.equal(s.birthday, "");
});

/* ---------------- HTTP hardening ---------------- */
test("security headers and no permissive CORS", async () => {
  const r = await fetch(`${BASE}/`);
  assert.match(r.headers.get("content-security-policy") || "", /default-src 'self'/);
  assert.match(r.headers.get("content-security-policy") || "", /frame-ancestors 'self'/);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(r.headers.get("referrer-policy"));
  assert.ok(r.headers.get("permissions-policy"));
  const pre = await fetch(`${BASE}/api/auth/login`, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
  assert.equal(pre.headers.get("access-control-allow-origin"), null);
});

test("CSRF: requests without the bearer token are anonymous (no cookie auth)", async () => {
  const u = await registerVerified();
  const r = await fetch(`${BASE}/api/profile`, { method: "PATCH", headers: { "content-type": "application/json", cookie: `token=${u.token}` }, body: JSON.stringify({ displayName: "hacked" }) });
  assert.equal(r.status, 401);
});

test("admin 'sign out everywhere' ends the user's sessions", async () => {
  const t = await registerVerified();
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(DB);
  db.prepare("update users set role='teacher' where id=?").run(t.id);
  db.close();
  const s = await registerVerified();
  assert.equal((await api("/api/adminx/logout", { method: "POST", token: t.token, body: { userId: s.id } })).status, 200);
  assert.equal((await api("/api/auth/me", { token: s.token })).status, 401);
  assert.equal((await api("/api/auth/me", { token: t.token })).status, 200);
});

/* ---------------- phone number / SMS ---------------- */
async function registerPhone(phone) {
  const username = uniq("p");
  const password = "Lop6a7Sms!9";
  const r = await api("/api/auth/register", { method: "POST", body: { username, contact: "phone", phone, password, confirmPassword: password } });
  return { ...r, username, password };
}

test("sign-up with a phone number: SMS code verifies it, duplicates refused, login by phone", async () => {
  const phone = newPhone();
  const u = await registerPhone(phone);
  assert.equal(u.status, 201, JSON.stringify(u.data));
  assert.equal(u.data.phoneSent, true);
  const token = u.data.token;
  assert.equal((await api("/api/messages", { method: "POST", token, body: { channel: "sanh-chung", text: "hi" } })).status, 403, "read-only until verified");

  const code = lastSmsCode(e164(phone));
  assert.match(code, /^\d{6}$/);
  const wrong = code === "111111" ? "222222" : "111111";
  assert.equal((await api("/api/account/phone/verify", { method: "POST", token, body: { code: wrong } })).status, 400);
  assert.equal((await api("/api/account/phone/verify", { method: "POST", token, body: { code } })).status, 200);
  assert.equal((await api("/api/account/phone/verify", { method: "POST", token, body: { code } })).status, 400, "code is single use");
  assert.notEqual((await api("/api/messages", { method: "POST", token, body: { channel: "sanh-chung", text: "hi" } })).status, 403);

  const dup = await registerPhone(phone.replace(/^0/, "+84"));
  assert.equal(dup.status, 409);
  assert.equal(dup.data.field, "phone");
  const byPhone = await login(phone.replace(/(\d{4})(\d{3})/, "$1 $2 "), u.password);
  assert.equal(byPhone.status, 200, JSON.stringify(byPhone.data));
  const sec = await api("/api/account/security", { token });
  assert.equal(sec.data.phoneVerified, true);
  assert.ok(!JSON.stringify(sec.data).includes(code), "no codes in the API");
});

test("foreign numbers are refused (SMS fraud protection)", async () => {
  const r = await registerPhone("+12025550123");
  assert.equal(r.status, 400);
  assert.equal(r.data.field, "phone");
  assert.equal(smses().filter((m) => m.to === "+12025550123").length, 0);
});

test("sign-up without email or phone works right away and sends nothing", async () => {
  const before = mails().length + smses().length;
  const username = uniq("n");
  const r = await api("/api/auth/register", { method: "POST", body: { username, contact: "none", password: "Lop6a7None!9", confirmPassword: "Lop6a7None!9" } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.notEqual((await api("/api/messages", { method: "POST", token: r.data.token, body: { channel: "sanh-chung", text: "hi" } })).status, 403);
  assert.equal(mails().length + smses().length, before);
  assert.equal((await login(username, "Lop6a7None!9")).status, 200);
});

test("forgot password by SMS: no enumeration, code resets once, sessions revoked", async () => {
  const phone = newPhone();
  const u = await registerPhone(phone);
  await api("/api/account/phone/verify", { method: "POST", token: u.data.token, body: { code: lastSmsCode(e164(phone)) } });
  const unknown = await api("/api/auth/forgot", { method: "POST", body: { phone: newPhone() } });
  const known = await api("/api/auth/forgot", { method: "POST", body: { phone } });
  assert.equal(unknown.status, 200);
  assert.equal(known.status, 200);
  assert.equal(unknown.data.message, known.data.message, "same answer either way");
  const code = lastSmsCode(e164(phone));
  const wrong = code === "333333" ? "444444" : "333333";
  assert.equal((await api("/api/auth/reset", { method: "POST", body: { phone, code: wrong, password: "NewPass6a7x" } })).status, 400);
  assert.equal((await api("/api/auth/reset", { method: "POST", body: { phone, code, password: "NewPass6a7x" } })).status, 200);
  assert.equal((await api("/api/auth/reset", { method: "POST", body: { phone, code, password: "Other6a7pass" } })).status, 400, "single use");
  assert.equal((await api("/api/auth/me", { token: u.data.token })).status, 401, "old sessions revoked");
  assert.equal((await login(u.username, "NewPass6a7x")).status, 200);
});

test("SMS two-step sign-in", async () => {
  const phone = newPhone();
  const u = await registerPhone(phone);
  const token = u.data.token;
  assert.equal((await api("/api/account/2fa/sms/enable", { method: "POST", token, body: { password: u.password } })).status, 400, "needs a verified phone");
  await api("/api/account/phone/verify", { method: "POST", token, body: { code: lastSmsCode(e164(phone)) } });
  const en = await api("/api/account/2fa/sms/enable", { method: "POST", token, body: { password: u.password } });
  assert.equal(en.status, 200, JSON.stringify(en.data));
  assert.equal(en.data.backupCodes.length, 10);
  const s1 = await login(u.username, u.password);
  assert.equal(s1.data.need2fa, true);
  assert.ok(s1.data.methods.includes("sms"));
  assert.ok(!s1.data.token);
  assert.equal((await api("/api/auth/2fa/send", { method: "POST", body: { ticket: s1.data.ticket, method: "sms" } })).status, 200);
  const ok = await api("/api/auth/2fa/verify", { method: "POST", body: { ticket: s1.data.ticket, method: "sms", code: lastSmsCode(e164(phone)) } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.ok(ok.data.token);
});
