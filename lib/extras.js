"use strict";

/* Profile looks (avatar, decoration, frame, name style, banner, colours, dashboard theme),
   Google / Zalo sign-in, and the AI game maker. Mounted from api/hub.js. */

const crypto = require("crypto");
const dbLib = require("./db");
const lookshop = require("./lookshop");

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
      return { sub: String(u.sub), name: u.name || u.given_name || "", email: u.email || "", emailVerified: u.email_verified !== false, picture: u.picture || "" };
    }
  },
  zalo: {
    /* off until a Vietnam relay exists: Zalo refuses profile reads from non-Vietnam servers */
    configured: () => Boolean(process.env.ZALO_ENABLED === "1" && process.env.ZALO_APP_ID && process.env.ZALO_APP_SECRET),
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
      if (!tok.access_token) {
        console.warn("[zalo] token error", tok.error, tok.error_name || "", tok.error_description || tok.message || "");
        throw new Error(`Zalo từ chối mã đăng nhập${tok.error_description || tok.error_name ? ` (${tok.error_description || tok.error_name})` : ""}. Thử lại nhé.`);
      }
      /* Zalo v4 wants appsecret_proof = HMAC-SHA256(access_token, app secret) on Graph calls */
      const proof = crypto.createHmac("sha256", process.env.ZALO_APP_SECRET).update(tok.access_token).digest("hex");
      const me = async (fields) => {
        const ur = await fetch(`https://graph.zalo.me/v2.0/me?fields=${fields}`, { headers: { access_token: tok.access_token, appsecret_proof: proof } });
        return ur.json().catch(() => ({}));
      };
      let u = await me("id,name,picture");
      if (!u.id) {
        console.warn("[zalo] me error", u.error, u.message || "");
        const u2 = await me("id");
        if (u2.id) u = u2;
        else if (u2.message) u = { ...u, message: u.message || u2.message };
      }
      if (!u.id) {
        const why = String(u.message || (u.error ? `mã ${u.error}` : ""));
        if (/not inside vietnam|ip address/i.test(why)) {
          throw new Error("Zalo chỉ cho máy chủ đặt tại Việt Nam đọc thông tin tài khoản, mà máy chủ của web đang ở Singapore nên Zalo từ chối. Tạm thời hãy đăng nhập bằng Google hoặc tài khoản 6A7.");
        }
        throw new Error(`Không đọc được tài khoản Zalo${why ? ` (${why})` : ""}. Kiểm tra app Zalo đã bật quyền "Thông tin người dùng" chưa.`);
      }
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
  const blocked = await require("./adminx").signupBlock(repo, "", true);
  if (blocked) throw new Error(blocked);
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
const AI_SYSTEM = `Bạn là lập trình viên game HTML5 giỏi, viết game cho học sinh lớp 6 (Việt Nam).
Hãy viết MỘT file HTML hoàn chỉnh, tự chứa (CSS + JS nội tuyến) cho trò chơi người dùng mô tả.
Quy tắc bắt buộc:
- Không tải tài nguyên bên ngoài (không CDN, không font web, không ảnh/âm thanh từ mạng). Vẽ bằng canvas/CSS/emoji, âm thanh bằng Web Audio API.
- Chơi được bằng bàn phím, chuột VÀ cảm ứng (nút ảo trên màn hình điện thoại). Co giãn theo khung (dùng window.innerWidth/innerHeight, xử lý resize), không cuộn trang, chặn cuộn khi chạm.
- Giao diện tiếng Việt, đẹp, màu tươi, có màn hình bắt đầu, hướng dẫn ngắn, điểm số, kỷ lục và nút chơi lại.
- Kỷ lục lưu bằng localStorage nhưng PHẢI bọc try/catch (game có thể chạy trong iframe bị chặn bộ nhớ).
- Game phải chạy ngay khi bấm Bắt đầu, vòng lặp bằng requestAnimationFrame, không dùng alert/prompt/confirm.
- Nội dung phù hợp học sinh: không bạo lực máu me, không nội dung người lớn.
- Mã gọn, chạy ngay, không lỗi cú pháp. Dưới 40KB.
Chỉ trả về mã HTML, bắt đầu bằng <!DOCTYPE html>, không giải thích, không markdown.`;

const AI_MODELS_DEFAULT = "gemini-3.6-flash,gemini-3-flash-preview,gemini-3.5-flash,gemini-2.5-flash,gemini-flash-latest";

function aiGenConfig(model, thinking) {
  const cfg = { temperature: 0.8, maxOutputTokens: 20000 };
  if (thinking) {
    if (/^gemini-2\./.test(model)) cfg.thinkingConfig = { thinkingBudget: 0 };
    else if (/^gemini-3/.test(model)) cfg.thinkingConfig = { thinkingLevel: "minimal" };
  }
  return cfg;
}

function aiFriendlyError(status, message) {
  const m = String(message || "");
  if (status === 503 || /overload|high demand|unavailable/i.test(m)) return "AI đang quá tải (Google báo bận). Mình đã thử nhiều model nhưng đều bận, thử lại sau 1–2 phút nhé.";
  if (status === 429 || /quota|rate/i.test(m)) return "Đã hết lượt AI miễn phí trong lúc này. Thử lại sau ít phút nhé.";
  if (status === 401 || status === 403 || /api key/i.test(m)) return "API key AI trên máy chủ không hợp lệ. Nhờ admin kiểm tra GEMINI_API_KEY.";
  if (/safety|blocked/i.test(m)) return "AI từ chối yêu cầu này. Thử mô tả game khác nhé.";
  return m ? `AI lỗi: ${m.slice(0, 160)}` : "AI đang bận, thử lại sau nhé.";
}

function extractHtml(text) {
  let html = String(text || "").replace(/^[\s\S]*?```(?:html)?\s*/i, (m) => (/```/.test(m) ? "" : m)).replace(/```[\s\S]*$/, "").trim();
  const start = html.search(/<!DOCTYPE html|<html/i);
  if (start > 0) html = html.slice(start);
  return html;
}

/* Streams one game from Gemini. onChunk(text) gets every piece as it arrives so the
   browser can show the code being written; the whole call stays under the Vercel limit. */
async function aiStream(prompt, base, { onChunk, onModel, deadline } = {}) {
  const key = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
  if (!key) {
    const e = new Error("Máy chủ chưa có API key AI.");
    e.status = 503;
    throw e;
  }
  const userText = base
    ? `Đây là game hiện tại:\n\n${base}\n\nHãy sửa/nâng cấp game theo yêu cầu sau và trả về TOÀN BỘ file HTML mới (giữ nguyên những phần đang chạy tốt): ${prompt}`
    : `Tạo game: ${prompt}`;
  const models = (process.env.GEMINI_MODEL || AI_MODELS_DEFAULT).split(",").map((s) => s.trim()).filter(Boolean);
  const end = deadline || Date.now() + 55000;
  let lastErr = "AI đang bận, thử lại sau nhé.";
  for (const model of models) {
    for (const thinking of [true, false]) {
      if (end - Date.now() < 12000) break;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), Math.max(1000, end - Date.now()));
      let text = "";
      let started = false;
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
          method: "POST",
          signal: ctl.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: AI_SYSTEM }] },
            contents: [{ role: "user", parts: [{ text: userText }] }],
            generationConfig: aiGenConfig(model, thinking)
          })
        });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          const msg = (j.error && j.error.message) || "";
          if (r.status === 400 && /thinking/i.test(msg) && thinking) continue; /* retry without the thinking option */
          lastErr = aiFriendlyError(r.status, msg);
          if (r.status === 401 || r.status === 403) break;
          break; /* next model */
        }
        if (onModel) onModel(model);
        started = true;
        let finish = "";
        let buf = "";
        const dec = new TextDecoder();
        for await (const chunk of r.body) {
          buf += dec.decode(chunk, { stream: true });
          let nl;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line.startsWith("data:")) continue;
            let j;
            try { j = JSON.parse(line.slice(5)); } catch { continue; }
            const c = j.candidates && j.candidates[0];
            const piece = ((c && c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
            if (piece) {
              text += piece;
              if (onChunk) onChunk(piece);
            }
            if (c && c.finishReason) finish = c.finishReason;
          }
        }
        const html = extractHtml(text);
        if (!/<script/i.test(html) || !/<\/html>\s*$/i.test(html)) {
          lastErr = finish === "MAX_TOKENS" ? "Game quá dài nên AI viết chưa xong. Thử mô tả gọn hơn nhé." : aiFriendlyError(0, finish === "SAFETY" ? "safety" : "AI không trả về game hoàn chỉnh, thử lại nhé.");
          if (started) throw Object.assign(new Error(lastErr), { status: 502 });
          break;
        }
        const titleMatch = html.match(/<title>([^<]{1,80})<\/title>/i);
        return { html, title: titleMatch ? titleMatch[1].trim() : "", model };
      } catch (err) {
        if (err.status) throw err;
        lastErr = err.name === "AbortError" ? "AI viết quá lâu nên bị dừng. Thử mô tả ngắn gọn hơn nhé." : aiFriendlyError(0, err.message);
        if (started) throw Object.assign(new Error(lastErr), { status: 504 });
        break;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  const e = new Error(lastErr);
  e.status = 502;
  throw e;
}

/* ---------------- Router ---------------- */
async function handleExtras(ctx) {
  const { req, res, pathname, method, parsedUrl, repo, secret, currentUser, readJsonBody, sendJson, issueUserToken, rateLimited, clientIp, finishLogin, onOAuthProfile } = ctx;

  /* ---- looks ---- */
  if (pathname === "/api/looks" && method === "GET") {
    res.setHeader("Cache-Control", "no-store");
    return sendJson(res, 200, { looks: await getLooksMap(repo) }), true;
  }
  if (pathname === "/api/looks/me" && method === "GET") {
    if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." }), true;
    const doc = await repo.docGet("looks", currentUser.id);
    return sendJson(res, 200, { look: publicLook(currentUser.id, doc) || {}, links: (doc && doc.links) || {}, providers: providerStatus(), shop: await lookshop.status(repo, currentUser) }), true;
  }
  if (pathname === "/api/looks/buy" && method === "POST") {
    if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." }), true;
    const { status, ...result } = await lookshop.buy(repo, currentUser, (await readJsonBody(req)).items);
    return sendJson(res, status, result), true;
  }
  if (pathname === "/api/looks/me" && method === "PUT") {
    if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." }), true;
    const body = await readJsonBody(req);
    const prev = (await repo.docGet("looks", currentUser.id)) || {};
    const { id, coll, updatedAt, ...prevData } = prev;
    const next = cleanLook(prevData, body);
    const locked = await lookshop.missing(repo, currentUser, prevData, next, body);
    if (locked.length) {
      const cost = locked.reduce((s, k) => s + lookshop.priceOf(k), 0);
      return sendJson(res, 403, { error: `Có ${locked.length} món chưa mua (${cost} coin). Mua bằng coin hoặc boost server 1 lần để mở toàn bộ.`, locked, cost }), true;
    }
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
      if (onOAuthProfile) await onOAuthProfile(userRow, prof).catch(() => {});
      /* sign-in goes through the same session + 2FA step as a password login */
      const out = st.m === "link" || !finishLogin ? { token: issueUserToken(userRow, secret) } : await finishLogin(userRow, provider);
      await repo.docPut("oauthcode", st.n, { ...out, uid: userRow.id, exp: Date.now() + 5 * 60000, linked: st.m === "link" ? provider : "" });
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
    await repo.docDelete("oauthcode", nonce); /* single use */
    if (doc.need2fa) return sendJson(res, 200, { need2fa: true, ticket: doc.ticket, methods: doc.methods, emailHint: doc.emailHint }), true;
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
    const t0 = Date.now();
    if (!currentUser) return sendJson(res, 401, { error: "Đăng nhập để tạo game bằng AI." }), true;
    const body = await readJsonBody(req);
    const prompt = String(body.prompt || "").trim().slice(0, 1200);
    const base = typeof body.base === "string" && body.base.length < 120000 ? body.base : "";
    if (prompt.length < 4) return sendJson(res, 400, { error: "Mô tả game dài hơn chút nhé." }), true;
    if (rateLimited(`ai:${currentUser.id}`, 12, 10 * 60000) || rateLimited(`ai-ip:${clientIp(req)}`, 24, 10 * 60000)) {
      return sendJson(res, 429, { error: "Bạn tạo game hơi nhanh rồi, nghỉ vài phút rồi thử tiếp nhé." }), true;
    }
    const deadline = t0 + 56000;
    if (!body.stream) {
      try {
        return sendJson(res, 200, await aiStream(prompt, base, { deadline })), true;
      } catch (err) {
        return sendJson(res, err.status || 500, { error: err.message }), true;
      }
    }
    /* Streamed as NDJSON: {t:"model"} once, {t:"d"} code pieces, then {t:"done"} or {t:"err"} */
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no");
    const send = (o) => { try { res.write(`${JSON.stringify(o)}
`); } catch {} };
    send({ t: "start" });
    try {
      const out = await aiStream(prompt, base, { deadline, onModel: (m) => send({ t: "model", m }), onChunk: (s) => send({ t: "d", s }) });
      send({ t: "done", ...out });
    } catch (err) {
      send({ t: "err", error: err.message || "AI lỗi." });
    }
    res.end();
    return true;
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
