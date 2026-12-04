"use strict";

/* Profile looks (avatar, decoration, frame, name style, banner, colours, dashboard theme),
   Google / Zalo sign-in, and the AI game maker. Mounted from api/hub.js. */

const crypto = require("crypto");
const dbLib = require("./db");

const ID_RE = /^[a-z0-9-]{1,32}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const IMG_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR = 420 * 1024;
const MAX_BANNER = 2.4 * 1024 * 1024;

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hmac = (secret, s) => crypto.createHmac("sha256", String(secret)).update(s).digest();
const shortHash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 10);

/* ---------------- Looks ---------------- */
const LOOK_FIELDS = ["frame", "deco", "nameFont", "nameColor", "banner", "theme", "effect"];

function cleanLook(prev, body) {
  const out = { ...(prev || {}) };
  for (const k of LOOK_FIELDS) {
    if (body[k] === undefined) continue;
    const v = String(body[k] || "");
    if (!v || v === "none") delete out[k];
    else if (ID_RE.test(v)) out[k] = v;
  }
  for (const k of ["c1", "c2", "nameHex"]) {
    if (body[k] === undefined) continue;
    const v = String(body[k] || "");
    if (HEX_RE.test(v)) out[k] = v.toLowerCase();
    else delete out[k];
  }
  return out;
}

function publicLook(uid, doc) {
  if (!doc) return null;
  const { id, coll, createdAt, updatedAt, links, ...rest } = doc;
  const look = { ...rest };
  if (rest.avatarV) look.avatar = `/api/looks/img/${encodeURIComponent(uid)}/avatar?v=${rest.avatarV}`;
  else if (rest.avatarExt) look.avatar = rest.avatarExt;
  if (rest.bannerV) look.bannerImg = `/api/looks/img/${encodeURIComponent(uid)}/banner?v=${rest.bannerV}`;
  delete look.avatarV;
  delete look.bannerV;
  delete look.avatarExt;
  return look;
}

async function getLooksMap(repo) {
  const docs = await repo.docList("looks");
  const out = {};
  for (const d of docs || []) {
    const pl = publicLook(d.id, d);
    if (pl) out[d.id] = pl;
  }
  return out;
}

/* ---------------- OAuth ---------------- */
function baseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, "");
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
  const proto = req.headers["x-forwarded-proto"] || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${String(proto).split(",")[0]}://${host}`;
}

const PROVIDERS = {
  google: {
    configured: () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    authUrl(redirect, state) {
      const q = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        redirect_uri: redirect,
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account"
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
    },
    async profile(code, redirect) {
      const tr = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirect,
          grant_type: "authorization_code"
        })
      });
      const tok = await tr.json().catch(() => ({}));
      if (!tok.access_token) throw new Error("Google từ chối mã đăng nhập.");
      const ur = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${tok.access_token}` } });
      const u = await ur.json().catch(() => ({}));
      if (!u.sub) throw new Error("Không đọc được tài khoản Google.");
      return { sub: String(u.sub), name: u.name || u.given_name || "", email: u.email || "", picture: u.picture || "" };
    }
  },
  zalo: {
    configured: () => Boolean(process.env.ZALO_APP_ID && process.env.ZALO_APP_SECRET),
    authUrl(redirect, state, challenge) {
      const q = new URLSearchParams({ app_id: process.env.ZALO_APP_ID, redirect_uri: redirect, code_challenge: challenge, state });
      return `https://oauth.zaloapp.com/v4/permission?${q}`;
    },
    async profile(code, redirect, verifier) {
      const tr = await fetch("https://oauth.zaloapp.com/v4/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", secret_key: process.env.ZALO_APP_SECRET },
        body: new URLSearchParams({ app_id: process.env.ZALO_APP_ID, code, grant_type: "authorization_code", code_verifier: verifier })
      });
      const tok = await tr.json().catch(() => ({}));
      if (!tok.access_token) throw new Error("Zalo từ chối mã đăng nhập.");
      const ur = await fetch("https://graph.zalo.me/v2.0/me?fields=id,name,picture", { headers: { access_token: tok.access_token } });
      const u = await ur.json().catch(() => ({}));
      if (!u.id) throw new Error("Không đọc được tài khoản Zalo.");
      return { sub: String(u.id), name: u.name || "", email: "", picture: (u.picture && u.picture.data && u.picture.data.url) || "" };
    }
  }
};

function signState(secret, obj) {
  const body = b64url(JSON.stringify(obj));
  return `${body}.${b64url(hmac(secret, `state|${body}`)).slice(0, 32)}`;
}
function readState(secret, s) {
  const [body, sig] = String(s || "").split(".");
  if (!body || !sig) return null;
  const want = b64url(hmac(secret, `state|${body}`)).slice(0, 32);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const obj = JSON.parse(Buffer.from(body.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    if (!obj || Date.now() - Number(obj.t) > 15 * 60000) return null;
    return obj;
  } catch {
    return null;
  }
}
const pkceVerifier = (secret, nonce) => b64url(hmac(secret, `pkce|${nonce}`)) + b64url(hmac(secret, `pkce2|${nonce}`)).slice(0, 20);

function slugUser(name, email) {
  const base = String((email && email.split("@")[0]) || name || "ban6a7")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, ".")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 18);
  return base.length >= 3 ? base : `ban.${base || "6a7"}`;
}

async function findOrCreateOAuthUser(repo, provider, prof) {
  const key = `${provider}-${prof.sub}`;
  const link = await repo.docGet("oauth", key);
  if (link && link.uid) {
    const u = await repo.getUserById(link.uid);
    if (u) return { user: u, created: false };
  }
  let username = slugUser(prof.name, prof.email);
  for (let i = 0; i < 30 && (await repo.getUserByUsername(username)); i++) {
    username = `${username.slice(0, 18)}${Math.floor(10 + Math.random() * 989)}`;
  }
  const { salt, hash } = dbLib.hashPassword(crypto.randomBytes(24).toString("hex"));
  const id = String(Math.floor(100000000000 + Math.random() * 899999999999));
  const userRow = await repo.createUser({
    id,
    username,
    displayName: String(prof.name || username).trim().slice(0, 32) || username,
    avatarColor: dbLib.getAvatarColor(username),
    badges: ["6A7"],
    role: "student",
    salt,
    passwordHash: hash,
    createdAt: new Date().toISOString()
  });
  await repo.docPut("oauth", key, { uid: id, provider, createdAt: new Date().toISOString() });
  const look = { links: { [provider]: true } };
  if (/^https:\/\//.test(prof.picture || "")) look.avatarExt = prof.picture;
  await repo.docPut("looks", id, look);
  return { user: userRow, created: true };
}

/* ---------------- AI game maker ---------------- */
const AI_SYSTEM = `Bạn là lập trình viên game HTML5 cho học sinh lớp 6 (Việt Nam).
Hãy viết MỘT file HTML hoàn chỉnh, tự chứa (CSS + JS nội tuyến) cho trò chơi người dùng mô tả.
Quy tắc bắt buộc:
- Không tải tài nguyên bên ngoài (không CDN, không font web, không ảnh từ mạng). Vẽ bằng canvas/CSS/emoji.
- Chơi được bằng cả bàn phím và cảm ứng (nút ảo trên màn hình điện thoại), co giãn theo khung, không cuộn trang.
- Giao diện tiếng Việt, đẹp, màu tươi, có màn hình bắt đầu, điểm số, kỷ lục (localStorage) và nút chơi lại.
- Nội dung phù hợp học sinh: không bạo lực máu me, không nội dung người lớn.
- Mã gọn, chạy ngay, không lỗi. Dưới 60KB.
Chỉ trả về mã HTML, bắt đầu bằng <!DOCTYPE html>, không giải thích.`;

async function aiGenerate(prompt, base) {
  const key = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
  if (!key) {
    const e = new Error("Máy chủ chưa có API key AI.");
    e.status = 503;
    throw e;
  }
  const userText = base
    ? `Đây là game hiện tại:\n\n${base}\n\nHãy sửa/nâng cấp game theo yêu cầu sau và trả về TOÀN BỘ file HTML mới: ${prompt}`
    : `Tạo game: ${prompt}`;
  const models = (process.env.GEMINI_MODEL || "gemini-2.5-flash,gemini-flash-latest").split(",").map((s) => s.trim()).filter(Boolean);
  let lastErr = "AI đang bận, thử lại sau nhé.";
  for (const model of models) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 55000);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        signal: ctl.signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: AI_SYSTEM }] },
          contents: [{ role: "user", parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.8, maxOutputTokens: 24000, thinkingConfig: { thinkingBudget: 0 } }
        })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        lastErr = (j.error && j.error.message) || `AI lỗi ${r.status}`;
        continue;
      }
      const text = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [])
        .map((p) => p.text || "")
        .join("");
      let html = text.replace(/^[\s\S]*?```(?:html)?\s*/i, (m) => (/```/.test(m) ? "" : m)).replace(/```[\s\S]*$/, "").trim();
      const start = html.search(/<!DOCTYPE html|<html/i);
      if (start > 0) html = html.slice(start);
      if (!/<html|<body|<canvas|<script/i.test(html)) {
        lastErr = "AI không trả về game hợp lệ, thử mô tả rõ hơn nhé.";
        continue;
      }
      const titleMatch = html.match(/<title>([^<]{1,80})<\/title>/i);
      return { html, title: titleMatch ? titleMatch[1].trim() : "", model };
    } catch (err) {
      lastErr = err.name === "AbortError" ? "AI trả lời quá lâu, thử lại với mô tả ngắn hơn." : err.message;
    } finally {
      clearTimeout(timer);
    }
  }
  const e = new Error(lastErr);
  e.status = 502;
  throw e;
}

/* ---------------- Router ---------------- */
async function handleExtras(ctx) {
  const { req, res, pathname, method, parsedUrl, repo, secret, currentUser, readJsonBody, sendJson, issueUserToken, rateLimited, clientIp } = ctx;

  /* ---- looks ---- */
  if (pathname === "/api/looks" && method === "GET") {
    res.setHeader("Cache-Control", "no-store");
    return sendJson(res, 200, { looks: await getLooksMap(repo) }), true;
  }
  if (pathname === "/api/looks/me" && method === "GET") {
    if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." }), true;
    const doc = await repo.docGet("looks", currentUser.id);
    return sendJson(res, 200, { look: publicLook(currentUser.id, doc) || {}, links: (doc && doc.links) || {}, providers: providerStatus() }), true;
  }
  if (pathname === "/api/looks/me" && method === "PUT") {
    if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." }), true;
    const body = await readJsonBody(req);
    const prev = (await repo.docGet("looks", currentUser.id)) || {};
    const { id, coll, updatedAt, ...prevData } = prev;
    const next = cleanLook(prevData, body);
    for (const kind of ["avatar", "banner"]) {
      const field = `${kind}Data`;
      if (body[field] === undefined) continue;
      const data = String(body[field] || "");
      const imgId = `${currentUser.id}-${kind}`;
      if (!data) {
        await repo.docDelete("lookimg", imgId).catch(() => {});
        delete next[`${kind}V`];
        if (kind === "avatar") delete next.avatarExt;
        continue;
      }
      if (!IMG_RE.test(data)) return sendJson(res, 400, { error: "Ảnh không hợp lệ (chỉ PNG, JPG, WEBP, GIF)." }), true;
      if (data.length > (kind === "avatar" ? MAX_AVATAR : MAX_BANNER)) {
        return sendJson(res, 400, { error: kind === "avatar" ? "Ảnh đại diện quá lớn." : "Ảnh banner quá lớn (tối đa ~1.7 MB)." }), true;
      }
      await repo.docPut("lookimg", imgId, { dataUrl: data });
      next[`${kind}V`] = shortHash(data);
      if (kind === "avatar") delete next.avatarExt;
    }
    const saved = await repo.docPut("looks", currentUser.id, next);
    return sendJson(res, 200, { look: publicLook(currentUser.id, saved) }), true;
  }
  if (pathname.startsWith("/api/looks/img/") && method === "GET") {
    const [uid, kind] = pathname.slice("/api/looks/img/".length).split("/").map(decodeURIComponent);
    if (!uid || !["avatar", "banner"].includes(kind)) return sendJson(res, 404, { error: "Không có ảnh." }), true;
    const doc = await repo.docGet("lookimg", `${uid}-${kind}`);
    const m = doc && String(doc.dataUrl || "").match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
    if (!m) return sendJson(res, 404, { error: "Không có ảnh." }), true;
    const buf = Buffer.from(m[2], "base64");
    res.statusCode = 200;
    res.setHeader("Content-Type", m[1]);
    res.setHeader("Content-Length", buf.length);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", parsedUrl.searchParams.get("v") ? "public, max-age=31536000, immutable" : "public, max-age=60");
    res.end(buf);
    return true;
  }

  /* ---- OAuth ---- */
  if (pathname === "/api/auth/providers" && method === "GET") {
    return sendJson(res, 200, providerStatus()), true;
  }
  if (pathname === "/api/auth/oauth/start" && method === "POST") {
    const body = await readJsonBody(req);
    const provider = String(body.provider || "");
    const p = PROVIDERS[provider];
    if (!p) return sendJson(res, 400, { error: "Không hỗ trợ cách đăng nhập này." }), true;
    if (!p.configured()) {
      return sendJson(res, 503, { error: `Đăng nhập ${provider === "google" ? "Google" : "Zalo"} chưa được bật trên máy chủ.` }), true;
    }
    const mode = body.mode === "link" ? "link" : "login";
    if (mode === "link" && !currentUser) return sendJson(res, 401, { error: "Đăng nhập trước để liên kết." }), true;
    const nonce = /^[a-f0-9]{32,64}$/.test(String(body.nonce || "")) ? String(body.nonce) : crypto.randomBytes(20).toString("hex");
    const state = signState(secret, { p: provider, m: mode, u: mode === "link" ? currentUser.id : "", n: nonce, t: Date.now() });
    const redirect = `${baseUrl(req)}/api/auth/${provider}/callback`;
    const challenge = b64url(crypto.createHash("sha256").update(pkceVerifier(secret, nonce)).digest());
    return sendJson(res, 200, { url: p.authUrl(redirect, state, challenge), nonce }), true;
  }
  const cb = pathname.match(/^\/api\/auth\/(google|zalo)\/callback$/);
  if (cb && method === "GET") {
    const provider = cb[1];
    const back = (q) => {
      res.statusCode = 302;
      res.setHeader("Location", `/?${new URLSearchParams(q)}`);
      res.setHeader("Cache-Control", "no-store");
      res.end();
      return true;
    };
    const st = readState(secret, parsedUrl.searchParams.get("state"));
    if (!st || st.p !== provider) return back({ oauth_error: "Phiên đăng nhập đã hết hạn, thử lại nhé." });
    const code = parsedUrl.searchParams.get("code");
    if (!code) return back({ oauth_error: "Bạn đã hủy đăng nhập." });
    try {
      const redirect = `${baseUrl(req)}/api/auth/${provider}/callback`;
      const prof = await PROVIDERS[provider].profile(code, redirect, pkceVerifier(secret, st.n));
      let userRow;
      if (st.m === "link") {
        userRow = await repo.getUserById(st.u);
        if (!userRow) return back({ oauth_error: "Không tìm thấy tài khoản để liên kết." });
        const key = `${provider}-${prof.sub}`;
        const existing = await repo.docGet("oauth", key);
        if (existing && existing.uid && existing.uid !== userRow.id) {
          return back({ oauth_error: `Tài khoản ${provider === "google" ? "Google" : "Zalo"} này đã gắn với một tài khoản 6A7 khác.` });
        }
        await repo.docPut("oauth", key, { uid: userRow.id, provider, createdAt: new Date().toISOString() });
        const look = (await repo.docGet("looks", userRow.id)) || {};
        const { id, coll, updatedAt, ...lookData } = look;
        lookData.links = { ...(lookData.links || {}), [provider]: true };
        if (!lookData.avatarV && !lookData.avatarExt && /^https:\/\//.test(prof.picture || "")) lookData.avatarExt = prof.picture;
        await repo.docPut("looks", userRow.id, lookData);
      } else {
        userRow = (await findOrCreateOAuthUser(repo, provider, prof)).user;
      }
      const token = issueUserToken(userRow, secret);
      await repo.docPut("oauthcode", st.n, { token, exp: Date.now() + 5 * 60000, linked: st.m === "link" ? provider : "" });
      return back({ oauth: st.n });
    } catch (err) {
      return back({ oauth_error: err.message || "Đăng nhập thất bại." });
    }
  }
  if (pathname === "/api/auth/oauth/redeem" && method === "POST") {
    const body = await readJsonBody(req);
    const nonce = String(body.nonce || "");
    if (!/^[a-f0-9]{32,64}$/.test(nonce)) return sendJson(res, 400, { error: "Mã không hợp lệ." }), true;
    const doc = await repo.docGet("oauthcode", nonce);
    if (!doc || Number(doc.exp) < Date.now()) return sendJson(res, 404, { pending: true }), true;
    const payload = dbLib.verifyToken(doc.token, secret);
    const u = payload && (await repo.getUserById(payload.id));
    if (!u) return sendJson(res, 404, { pending: true }), true;
    return sendJson(res, 200, { token: doc.token, user: dbLib.formatUserRow(u), linked: doc.linked || "" }), true;
  }
  if (pathname === "/api/auth/oauth/unlink" && method === "POST") {
    if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." }), true;
    const body = await readJsonBody(req);
    const provider = String(body.provider || "");
    if (!PROVIDERS[provider]) return sendJson(res, 400, { error: "Sai nhà cung cấp." }), true;
    const all = await repo.docList("oauth");
    for (const d of all || []) if (d.uid === currentUser.id && d.provider === provider) await repo.docDelete("oauth", d.id).catch(() => {});
    const look = (await repo.docGet("looks", currentUser.id)) || {};
    const { id, coll, updatedAt, ...lookData } = look;
    lookData.links = { ...(lookData.links || {}) };
    delete lookData.links[provider];
    await repo.docPut("looks", currentUser.id, lookData);
    return sendJson(res, 200, { ok: true }), true;
  }

  /* ---- AI game maker ---- */
  if (pathname === "/api/ai/game" && method === "POST") {
    if (!currentUser) return sendJson(res, 401, { error: "Đăng nhập để tạo game bằng AI." }), true;
    if (rateLimited(`ai:${currentUser.id}`, 8, 10 * 60000) || rateLimited(`ai-ip:${clientIp(req)}`, 16, 10 * 60000)) {
      return sendJson(res, 429, { error: "Bạn tạo game hơi nhanh rồi, nghỉ 10 phút rồi thử tiếp nhé." }), true;
    }
    const body = await readJsonBody(req);
    const prompt = String(body.prompt || "").trim().slice(0, 1200);
    const base = typeof body.base === "string" && body.base.length < 120000 ? body.base : "";
    if (prompt.length < 4) return sendJson(res, 400, { error: "Mô tả game dài hơn chút nhé." }), true;
    try {
      const out = await aiGenerate(prompt, base);
      return sendJson(res, 200, out), true;
    } catch (err) {
      return sendJson(res, err.status || 500, { error: err.message }), true;
    }
  }
  if (pathname === "/api/ai/status" && method === "GET") {
    return sendJson(res, 200, { enabled: Boolean(process.env.GEMINI_API_KEY || process.env.AI_API_KEY) }), true;
  }
  return false;
}

function providerStatus() {
  return { google: PROVIDERS.google.configured(), zalo: PROVIDERS.zalo.configured() };
}

module.exports = { handleExtras, getLooksMap };
