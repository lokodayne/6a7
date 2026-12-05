"use strict";

/* ==========================================================================
   6A7 — v2 API (moved to lib/v2.js so Vercel only exposes api/hub.js & api/render.js)
   Generic content store (memories, albums, events, students, guestbook, ...),
   media serving, smart categorization, moderation, analytics, real AI, backup & health.
   All routes live under /api/v2/* and are dispatched from api/hub.js.
   ========================================================================== */

const crypto = require("crypto");
const dbLib = require("./db");
const { isSpaPath } = require("./routes");

const MAX_MEDIA_DATAURL = 4.3 * 1024 * 1024;
const STARTED_AT = Date.now();
const VALID_CATEGORIES = new Set(["class-photo", "event", "study", "sport", "trip", "celebration", "daily-life", "art", "other"]);

/* ---------- small helpers ---------- */
const str = (v, max = 200) => String(v == null ? "" : v).trim().slice(0, max);
const strArr = (v, maxItems = 20, maxLen = 40) =>
  (Array.isArray(v) ? v : String(v || "").split(","))
    .map((s) => str(s, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const isDateTime = (v) => !Number.isNaN(Date.parse(String(v || ""))) && /^\d{4}-\d{2}-\d{2}/.test(String(v || ""));
const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const newId = (p) => `${p}-${Date.now().toString(36)}${crypto.randomBytes(3).toString("hex")}`;

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || "unknown";
}

/* In-memory sliding-window rate limiter (per process) */
const buckets = new Map();
function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    buckets.set(key, list);
    return true;
  }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 5000) buckets.clear();
  return false;
}

function parseYouTubeId(url) {
  const s = String(url || "").trim();
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(s) ? s : "";
}

/* Deterministic smart category inference from real user-provided title, tags & eventId */
function inferCategory(b) {
  const explicit = str(b.category, 30).toLowerCase();
  if (VALID_CATEGORIES.has(explicit)) return explicit;
  const hay = `${b.title || ""} ${(Array.isArray(b.tags) ? b.tags.join(" ") : b.tags || "")} ${b.caption || ""}`.toLowerCase();
  if (/(dã ngoại|chuyến đi|tham quan|trip|picnic|du lịch)/.test(hay)) return "trip";
  if (/(thể thao|bóng đá|bóng rổ|cầu lông|chạy|hội khỏe|sport)/.test(hay)) return "sport";
  if (/(học tập|bài tập|kiểm tra|thi cử|thí nghiệm|study|exam|lớp học)/.test(hay)) return "study";
  if (/(vẽ|tranh|mỹ thuật|nhạc|văn nghệ|hát|art|music)/.test(hay)) return "art";
  if (/(sinh nhật|tết|20\/11|khai giảng|bế giảng|trung thu|lễ|celebrat|birthday)/.test(hay)) return "celebration";
  if (/(tập thể|cả lớp|class-photo|ảnh lớp|kỷ yếu)/.test(hay)) return "class-photo";
  if (str(b.eventId, 80)) return "event";
  return "";
}

/* ---------- collection sanitizers ---------- */
const SANITIZERS = {
  memories(b) {
    const kind = ["image", "video", "youtube"].includes(b.kind) ? b.kind : "image";
    return {
      title: str(b.title, 120),
      caption: str(b.caption, 1200),
      kind,
      category: inferCategory(b),
      mediaId: str(b.mediaId, 80),
      thumbId: str(b.thumbId, 80),
      youtubeId: kind === "youtube" ? parseYouTubeId(b.youtubeId || b.youtubeUrl) : "",
      takenAt: isDate(b.takenAt) ? b.takenAt : "",
      albumIds: strArr(b.albumIds, 12, 80),
      eventId: str(b.eventId, 80),
      tags: strArr(b.tags, 16, 32).map((t) => t.toLowerCase()),
      people: strArr(b.people, 40, 80),
      place: str(b.place, 120),
      lat: num(b.lat),
      lng: num(b.lng),
      pairId: str(b.pairId, 80),
      featured: Boolean(b.featured),
      width: Number(b.width) || 0,
      height: Number(b.height) || 0
    };
  },
  albums(b) {
    return {
      title: str(b.title, 100),
      description: str(b.description, 600),
      coverMemoryId: str(b.coverMemoryId, 80),
      eventId: str(b.eventId, 80),
      color: str(b.color, 20)
    };
  },
  events(b) {
    return {
      title: str(b.title, 120),
      description: str(b.description, 2000),
      startsAt: isDateTime(b.startsAt) ? str(b.startsAt, 30) : "",
      endsAt: isDateTime(b.endsAt) ? str(b.endsAt, 30) : "",
      location: str(b.location, 140),
      category: str(b.category, 40) || "class",
      coverMediaId: str(b.coverMediaId, 80)
    };
  },
  students(b) {
    const bd = String(b.birthday || "").trim();
    return {
      name: str(b.name, 60),
      nickname: str(b.nickname, 40),
      username: str(b.username, 24).replace(/^@/, ""),
      birthday: /^(\d{4}-)?\d{2}-\d{2}$/.test(bd) ? bd : "",
      gender: ["male", "female", "other", ""].includes(b.gender) ? b.gender : "",
      interests: strArr(b.interests, 12, 30),
      classRole: str(b.classRole, 60),
      intro: str(b.intro, 800),
      quote: str(b.quote, 200),
      avatarId: str(b.avatarId, 80),
      achievements: (Array.isArray(b.achievements) ? b.achievements : [])
        .slice(0, 30)
        .map((a) => ({ title: str(a && a.title, 100), date: isDate(a && a.date) ? a.date : "" }))
        .filter((a) => a.title),
      order: Number(b.order) || 0
    };
  },
  achievements(b) {
    return {
      title: str(b.title, 120),
      description: str(b.description, 600),
      date: isDate(b.date) ? b.date : "",
      icon: str(b.icon, 8) || "🏆"
    };
  },
  tracks(b) {
    return { title: str(b.title, 100), artist: str(b.artist, 80), mediaId: str(b.mediaId, 80) };
  }
};

/* Who may write each collection: "staff" = admin or teacher; "member" = any signed-in account */
const WRITE_ROLE = { memories: "member", albums: "staff", events: "staff", students: "staff", achievements: "staff", tracks: "staff" };
const REQUIRED = { memories: "title", albums: "title", events: "title", students: "name", achievements: "title", tracks: "title" };

/* ---------- REAL AI ONLY (Anthropic OR Gemini — strictly disabled without real API key) ---------- */
function aiProvider() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "anthropic";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "";
}
function aiEnabled() {
  return Boolean(aiProvider());
}
function aiModelName() {
  const p = aiProvider();
  if (p === "anthropic") return process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514";
  if (p === "gemini") return process.env.GEMINI_MODEL || "gemini-2.5-flash";
  return "none";
}

let anthropicClient = null;
function getAnthropicClient() {
  if (anthropicClient) return anthropicClient;
  const mod = require("@anthropic-ai/sdk");
  const Anthropic = mod.default || mod;
  anthropicClient = new Anthropic();
  return anthropicClient;
}

function extractJson(text) {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
  return JSON.parse(candidate);
}

async function callRealAiJson({ promptText, image, maxTokens = 1500 }) {
  const provider = aiProvider();
  if (provider === "anthropic") {
    const client = getAnthropicClient();
    const content = [];
    if (image) {
      content.push({ type: "image", source: { type: "base64", media_type: image.mime, data: image.data } });
    }
    content.push({ type: "text", text: promptText + "\n\nRespond ONLY with valid raw JSON (no markdown fences, no commentary)." });
    const response = await client.messages.create({
      model: aiModelName(),
      max_tokens: maxTokens,
      messages: [{ role: "user", content }]
    });
    if (response.stop_reason === "refusal") {
      const err = new Error("AI declined this request.");
      err.status = 422;
      throw err;
    }
    const text = (response.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    return extractJson(text);
  }
  if (provider === "gemini") {
    const model = aiModelName();
    const parts = [];
    if (image) {
      parts.push({ inline_data: { mime_type: image.mime, data: image.data } });
    }
    parts.push({ text: promptText + "\n\nRespond ONLY with valid raw JSON." });
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: maxTokens }
      })
    });
    if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
    const data = await r.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
    return extractJson(text);
  }
  const err = new Error("AI chưa được cấu hình (cần ANTHROPIC_API_KEY hoặc GEMINI_API_KEY trên máy chủ).");
  err.status = 503;
  throw err;
}

/* ---------- main handler ---------- */
async function handleV2(ctx) {
  const { req, res, pathname, method, parsedUrl, repo, secret, currentUser, readJsonBody, sendJson } = ctx;
  const sub = pathname.slice("/api/v2".length) || "/";

  const adminSession = dbLib.verifyAdminToken(String(req.headers["x-admin-token"] || "").trim(), secret);
  const isAdmin = Boolean(adminSession) || Boolean(currentUser && (String(currentUser.username).toLowerCase() === dbLib.ADMIN_USERNAME || currentUser.extra_role === "admin"));
  const isTeacher = Boolean(currentUser && currentUser.role === "teacher");
  const isStaff = isAdmin || isTeacher;
  const actorName = currentUser ? currentUser.display_name || currentUser.username : adminSession ? "Admin 6A7" : "guest";

  const logAction = async (action, target) => {
    try {
      (await repo.docPut("logs", newId("log"), { actor: actorName, actorId: currentUser ? currentUser.id : "admin", action, target: str(target, 160) }));
      if (Math.random() < 0.05) (await repo.docTrim("logs", 500));
    } catch {}
  };

  const getSettings = async () => (await repo.docGet("settings", "site")) || {};

  /* ===== MEDIA: binary serving ===== */
  if (sub.startsWith("/media/") && method === "GET") {
    const id = decodeURIComponent(sub.slice(7)).replace(/[^a-zA-Z0-9_-]/g, "");
    const row = (await repo.mediaGet(id));
    if (!row) return sendJson(res, 404, { error: "Không tìm thấy tệp." });
    const buf = Buffer.from(row.data, "base64");
    res.statusCode = 200;
    res.setHeader("Content-Type", row.mime);
    res.setHeader("Content-Length", buf.length);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(buf);
    return;
  }

  /* ===== MEDIA: upload (signed-in members) ===== */
  if (sub === "/media" && method === "POST") {
    if (!currentUser && !adminSession) return sendJson(res, 401, { error: "Vui lòng đăng nhập để tải tệp lên." });
    if (rateLimited(`upload:${clientIp(req)}`, 40, 10 * 60000)) return sendJson(res, 429, { error: "Bạn tải lên quá nhanh, vui lòng thử lại sau ít phút." });
    const body = await readJsonBody(req);
    const dataUrl = String(body.dataUrl || "");
    const m = dataUrl.match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
    if (!m) return sendJson(res, 400, { error: "Tệp không hợp lệ." });
    if (dataUrl.length > MAX_MEDIA_DATAURL) return sendJson(res, 413, { error: "Tệp quá lớn (tối đa khoảng 3 MB sau khi nén)." });
    const mime = m[1].toLowerCase();
    const allowed = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp3|ogg|wav|webm|mp4|aac|x-m4a))$/;
    if (!allowed.test(mime)) return sendJson(res, 415, { error: `Định dạng ${mime} chưa được hỗ trợ.` });
    const kind = mime.split("/")[0];
    const meta = (await repo.mediaPut({
      id: newId("m"),
      mime,
      size: Math.floor((m[2].length * 3) / 4),
      kind,
      name: str(body.name, 120),
      ownerId: currentUser ? currentUser.id : "admin",
      width: Number(body.width) || 0,
      height: Number(body.height) || 0,
      data: m[2]
    }));
    return sendJson(res, 201, { media: meta, url: `/api/v2/media/${meta.id}` });
  }

  /* ===== SITE BOOTSTRAP (public) ===== */
  if (sub === "/site" && method === "GET") {
    const uid = currentUser ? currentUser.id : "";
    const memories = (await repo.docList("memories")).filter((d) => d.status === "published" || isStaff || (uid && d.authorId === uid));
    const now = Date.now();
    const capsules = (await repo.docList("capsules")).map((c) => {
      const open = Date.parse(c.openAt) <= now;
      return {
        id: c.id,
        title: c.title,
        authorName: c.authorName,
        authorId: c.authorId,
        openAt: c.openAt,
        createdAt: c.createdAt,
        isOpen: open,
        message: open || (uid && c.authorId === uid) ? c.message : ""
      };
    });
    const accounts = {};
    for (const a of (await repo.docList("accounts"))) if (a.avatarId) accounts[a.id] = a.avatarId;
    return sendJson(res, 200, {
      settings: (await getSettings()),
      memories,
      albums: (await repo.docList("albums")),
      events: (await repo.docList("events")),
      /* visitors never see birthdays or usernames of students */
      students: (await repo.docList("students")).map((st) => (currentUser || isStaff ? st : { ...st, birthday: "", username: "" })),
      guestbook: (await repo.docList("guestbook")).filter((g) => g.status !== "hidden" || isStaff),
      achievements: (await repo.docList("achievements")),
      tracks: (await repo.docList("tracks")),
      capsules,
      accounts,
      commentCounts: (await repo.docList("comments")).filter((c) => c.status !== "hidden").reduce((acc, c) => {
        const k = `${c.targetType}:${c.targetId}`;
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, {}),
      viewer: { isAdmin, isTeacher, isStaff },
      flags: require("./adminx").publicFlags(await require("./adminx").loadFlags(repo)),
      ai: { enabled: aiEnabled(), provider: aiProvider() }
    });
  }

  /* ===== GENERIC COLLECTION CRUD: /api/v2/c/:coll ===== */
  const cm = sub.match(/^\/c\/([a-z]+)$/);
  if (cm && SANITIZERS[cm[1]]) {
    const coll = cm[1];
    const role = WRITE_ROLE[coll];
    const id = str(parsedUrl.searchParams.get("id"), 80);

    if (method === "POST") {
      if (role === "staff" && !isStaff) return sendJson(res, 403, { error: "Chỉ giáo viên hoặc quản trị viên mới có quyền này." });
      if (role === "member" && !currentUser && !adminSession) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
      const body = await readJsonBody(req);
      const clean = SANITIZERS[coll](body);
      if (!clean[REQUIRED[coll]]) return sendJson(res, 400, { error: "Vui lòng điền đầy đủ thông tin bắt buộc." });
      if (coll === "students") {
        /* the class has a fixed roster: never store the same person twice */
        const key = (v) => String(v || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim();
        const exists = (await repo.docList("students")).some((x) => key(x.name) === key(clean.name));
        if (exists) return sendJson(res, 409, { error: `"${clean.name}" đã có trong danh sách lớp.` });
      }
      if (coll === "memories") {
        if (clean.kind === "youtube" && !clean.youtubeId) return sendJson(res, 400, { error: "Liên kết YouTube không hợp lệ." });
        if (clean.kind !== "youtube" && !clean.mediaId) return sendJson(res, 400, { error: "Vui lòng chọn ảnh hoặc video." });
        clean.status = isStaff ? "published" : "pending";
        clean.authorId = currentUser ? currentUser.id : "admin";
        clean.authorName = actorName;
        clean.reactions = {};
        clean.views = 0;
      }
      const doc = (await repo.docPut(coll, newId(coll.slice(0, 3)), clean));
      logAction(`create:${coll}`, clean.title || clean.name);
      return sendJson(res, 201, { doc });
    }

    if (method === "PATCH") {
      const existing = (await repo.docGet(coll, id));
      if (!existing) return sendJson(res, 404, { error: "Không tìm thấy mục này." });
      const body = await readJsonBody(req);
      const ownsPending = coll === "memories" && currentUser && existing.authorId === currentUser.id && existing.status === "pending";
      const isLinkedStudent = coll === "students" && currentUser && existing.username && existing.username.toLowerCase() === String(currentUser.username).toLowerCase();
      if (!isStaff && !ownsPending && !isLinkedStudent) return sendJson(res, 403, { error: "Bạn không có quyền sửa mục này." });

      let next;
      if (isLinkedStudent && !isStaff) {
        const own = SANITIZERS.students({ ...existing, ...body });
        next = { ...existing, nickname: own.nickname, intro: own.intro, quote: own.quote, interests: own.interests, avatarId: own.avatarId };
      } else {
        next = { ...existing, ...SANITIZERS[coll]({ ...existing, ...body }) };
        if (coll === "memories" && isStaff && ["published", "pending", "hidden"].includes(body.status)) next.status = body.status;
      }
      const doc = (await repo.docPut(coll, id, next));
      logAction(`update:${coll}`, doc.title || doc.name);
      return sendJson(res, 200, { doc });
    }

    if (method === "DELETE") {
      const existing = (await repo.docGet(coll, id));
      if (!existing) return sendJson(res, 404, { error: "Không tìm thấy mục này." });
      const ownsIt = coll === "memories" && currentUser && existing.authorId === currentUser.id;
      if (!isStaff && !ownsIt) return sendJson(res, 403, { error: "Bạn không có quyền xóa mục này." });
      (await repo.docDelete(coll, id));
      if (coll === "memories") {
        for (const c of (await repo.docList("comments"))) if (c.targetType === "memory" && c.targetId === id) (await repo.docDelete("comments", c.id));
      }
      logAction(`delete:${coll}`, existing.title || existing.name);
      return sendJson(res, 200, { ok: true });
    }
  }

  /* ===== MEMORY REACTIONS & VIEWS ===== */
  if (sub === "/react" && method === "POST") {
    if (!currentUser) return sendJson(res, 401, { error: "Đăng nhập để thả cảm xúc." });
    const body = await readJsonBody(req);
    const coll = body.coll === "guestbook" ? "guestbook" : "memories";
    const emoji = str(body.emoji, 8);
    if (!["❤️", "😂", "😮", "🥹", "🔥", "👏"].includes(emoji)) return sendJson(res, 400, { error: "Cảm xúc không hợp lệ." });
    const doc = (await repo.docGet(coll, str(body.id, 80)));
    if (!doc) return sendJson(res, 404, { error: "Không tìm thấy." });
    const reactions = doc.reactions && typeof doc.reactions === "object" ? doc.reactions : {};
    const list = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
    const i = list.indexOf(currentUser.id);
    if (i >= 0) list.splice(i, 1);
    else list.push(currentUser.id);
    if (list.length) reactions[emoji] = list;
    else delete reactions[emoji];
    (await repo.docPut(coll, doc.id, { ...doc, reactions }));
    return sendJson(res, 200, { reactions });
  }

  if (sub === "/view" && method === "POST") {
    const body = await readJsonBody(req);
    const id = str(body.id, 80);
    if (!rateLimited(`view:${clientIp(req)}:${id}`, 1, 30 * 60000)) {
      const doc = (await repo.docGet("memories", id));
      if (doc) (await repo.docPut("memories", id, { ...doc, views: (Number(doc.views) || 0) + 1 }));
    }
    return sendJson(res, 200, { ok: true });
  }

  /* ===== GUESTBOOK & GREETINGS ===== */
  if (sub === "/guestbook" && method === "POST") {
    if (rateLimited(`gb:${clientIp(req)}`, 5, 10 * 60000)) return sendJson(res, 429, { error: "Bạn gửi quá nhanh. Hãy thử lại sau vài phút nhé." });
    const body = await readJsonBody(req);
    const name = str(body.name, 40) || (currentUser ? currentUser.display_name : "");
    const message = str(body.message, 600);
    if (name.length < 2) return sendJson(res, 400, { error: "Vui lòng nhập tên (ít nhất 2 ký tự)." });
    if (message.length < 3) return sendJson(res, 400, { error: "Lời nhắn cần ít nhất 3 ký tự." });
    const settings = (await getSettings());
    const doc = (await repo.docPut("guestbook", newId("gb"), {
      name,
      message,
      color: ["sky", "lavender", "mint", "peach", "lemon", "rose"].includes(body.color) ? body.color : "sky",
      kind: body.kind === "greeting" ? "greeting" : "guestbook",
      toStudentId: str(body.toStudentId, 80),
      authorId: currentUser ? currentUser.id : "",
      status: settings.guestbookModeration && !isStaff ? "hidden" : "visible",
      reactions: {}
    }));
    return sendJson(res, 201, { doc, pending: doc.status === "hidden" });
  }

  if (sub === "/guestbook" && method === "PATCH") {
    if (!isStaff) return sendJson(res, 403, { error: "Không có quyền." });
    const id = str(parsedUrl.searchParams.get("id"), 80);
    const doc = (await repo.docGet("guestbook", id));
    if (!doc) return sendJson(res, 404, { error: "Không tìm thấy." });
    const body = await readJsonBody(req);
    const status = body.status === "hidden" ? "hidden" : "visible";
    logAction(`moderate:guestbook:${status}`, doc.name);
    return sendJson(res, 200, { doc: (await repo.docPut("guestbook", id, { ...doc, status, pinned: Boolean(body.pinned ?? doc.pinned) })) });
  }

  if (sub === "/guestbook" && method === "DELETE") {
    if (!isStaff) return sendJson(res, 403, { error: "Không có quyền." });
    const id = str(parsedUrl.searchParams.get("id"), 80);
    (await repo.docDelete("guestbook", id));
    logAction("delete:guestbook", id);
    return sendJson(res, 200, { ok: true });
  }

  /* ===== COMMENTS ===== */
  if (sub === "/comments" && method === "GET") {
    const type = str(parsedUrl.searchParams.get("type"), 20);
    const target = str(parsedUrl.searchParams.get("id"), 80);
    const all = (await repo.docList("comments"));
    const list = target ? all.filter((c) => c.targetType === type && c.targetId === target) : isStaff ? all : [];
    return sendJson(res, 200, {
      comments: list.filter((c) => c.status !== "hidden" || isStaff).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    });
  }

  if (sub === "/comments" && method === "POST") {
    if (!currentUser) return sendJson(res, 401, { error: "Đăng nhập để bình luận." });
    if (rateLimited(`cm:${currentUser.id}`, 12, 5 * 60000)) return sendJson(res, 429, { error: "Bạn bình luận quá nhanh." });
    const body = await readJsonBody(req);
    const text = str(body.text, 500);
    const targetType = ["memory", "event", "album"].includes(body.targetType) ? body.targetType : "";
    if (!targetType || !body.targetId) return sendJson(res, 400, { error: "Thiếu mục cần bình luận." });
    if (text.length < 1) return sendJson(res, 400, { error: "Bình luận trống." });
    const doc = (await repo.docPut("comments", newId("cm"), {
      targetType,
      targetId: str(body.targetId, 80),
      text,
      authorId: currentUser.id,
      authorName: currentUser.display_name || currentUser.username,
      authorUsername: currentUser.username,
      status: "visible"
    }));
    return sendJson(res, 201, { doc });
  }

  if (sub === "/comments" && (method === "DELETE" || method === "PATCH")) {
    const id = str(parsedUrl.searchParams.get("id"), 80);
    const doc = (await repo.docGet("comments", id));
    if (!doc) return sendJson(res, 404, { error: "Không tìm thấy bình luận." });
    const own = currentUser && doc.authorId === currentUser.id;
    if (!isStaff && !(own && method === "DELETE")) return sendJson(res, 403, { error: "Không có quyền." });
    if (method === "DELETE") {
      (await repo.docDelete("comments", id));
      logAction("delete:comment", doc.text);
      return sendJson(res, 200, { ok: true });
    }
    const body = await readJsonBody(req);
    const status = body.status === "hidden" ? "hidden" : "visible";
    logAction(`moderate:comment:${status}`, doc.text);
    return sendJson(res, 200, { doc: (await repo.docPut("comments", id, { ...doc, status })) });
  }

  /* ===== TIME CAPSULES ===== */
  if (sub === "/capsules" && method === "POST") {
    if (!currentUser) return sendJson(res, 401, { error: "Đăng nhập để gửi thư vào hộp thời gian." });
    const body = await readJsonBody(req);
    const message = str(body.message, 2000);
    const openAt = str(body.openAt, 30);
    if (message.length < 5) return sendJson(res, 400, { error: "Lá thư cần ít nhất 5 ký tự." });
    if (!isDateTime(openAt) || Date.parse(openAt) < Date.now() + 86400000) {
      return sendJson(res, 400, { error: "Ngày mở hộp phải sau hôm nay ít nhất 1 ngày." });
    }
    const doc = (await repo.docPut("capsules", newId("cap"), {
      title: str(body.title, 80) || "Thư gửi tương lai",
      message,
      openAt,
      authorId: currentUser.id,
      authorName: currentUser.display_name || currentUser.username
    }));
    return sendJson(res, 201, { doc: { ...doc, isOpen: false } });
  }

  if (sub === "/capsules" && method === "DELETE") {
    const id = str(parsedUrl.searchParams.get("id"), 80);
    const doc = (await repo.docGet("capsules", id));
    if (!doc) return sendJson(res, 404, { error: "Không tìm thấy." });
    if (!isAdmin && !(currentUser && doc.authorId === currentUser.id)) return sendJson(res, 403, { error: "Không có quyền." });
    (await repo.docDelete("capsules", id));
    return sendJson(res, 200, { ok: true });
  }

  /* ===== PERSONAL: prefs sync & account avatar ===== */
  if (sub === "/me/prefs") {
    if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." });
    if (method === "GET") return sendJson(res, 200, { prefs: ((await repo.docGet("prefs", currentUser.id)) || {}).value || null });
    if (method === "PUT") {
      const body = await readJsonBody(req);
      const raw = JSON.stringify(body.prefs || {});
      if (raw.length > 20000) return sendJson(res, 400, { error: "Dữ liệu tùy chỉnh quá lớn." });
      (await repo.docPut("prefs", currentUser.id, { value: JSON.parse(raw) }));
      return sendJson(res, 200, { ok: true });
    }
  }

  if (sub === "/me/avatar" && method === "PUT") {
    if (!currentUser) return sendJson(res, 401, { error: "Chưa đăng nhập." });
    const body = await readJsonBody(req);
    const avatarId = str(body.avatarId, 80);
    if (avatarId && !(await repo.mediaMeta(avatarId))) return sendJson(res, 400, { error: "Ảnh đại diện không hợp lệ." });
    (await repo.docPut("accounts", currentUser.id, { avatarId }));
    return sendJson(res, 200, { avatarId });
  }

  /* ===== ANALYTICS (anonymous page-view counter for valid routes only) ===== */
  if (sub === "/track" && method === "POST") {
    const body = await readJsonBody(req);
    const p = str(body.path, 80).split("?")[0] || "/";
    if (isSpaPath(p) && !rateLimited(`trk:${clientIp(req)}:${p}`, 1, 60000)) {
      const day = new Date().toISOString().slice(0, 10);
      const doc = (await repo.docGet("analytics", day)) || { views: 0, paths: {} };
      const paths = doc.paths || {};
      paths[p] = (paths[p] || 0) + 1;
      (await repo.docPut("analytics", day, { views: (Number(doc.views) || 0) + 1, paths }));
    }
    return sendJson(res, 200, { ok: true });
  }

  /* ===== REAL AI (only active when ANTHROPIC_API_KEY or GEMINI_API_KEY is configured) ===== */
  if (sub === "/ai/caption" && method === "POST") {
    if (!currentUser && !adminSession) return sendJson(res, 401, { error: "Vui lòng đăng nhập." });
    if (!aiEnabled()) return sendJson(res, 503, { error: "AI chưa được cấu hình. Quản trị viên cần đặt ANTHROPIC_API_KEY hoặc GEMINI_API_KEY trên máy chủ." });
    if (rateLimited(`ai:${clientIp(req)}`, 20, 10 * 60000)) return sendJson(res, 429, { error: "Bạn dùng AI quá nhanh, hãy thử lại sau." });
    const body = await readJsonBody(req);
    const row = (await repo.mediaGet(str(body.mediaId, 80)));
    if (!row || !/^image\/(jpeg|png|webp|gif)$/.test(row.mime)) return sendJson(res, 400, { error: "AI chỉ đọc được ảnh JPEG/PNG/WebP/GIF." });
    const lang = body.lang === "en" ? "English" : "Vietnamese";
    try {
      const out = await callRealAiJson({
        maxTokens: 1200,
        image: { mime: row.mime, data: row.data },
        promptText:
          `This photo belongs to the memory archive of Class 6A7 (a Vietnamese secondary school class). ` +
          `Write in ${lang}. Return JSON with keys: "title" (warm short title, max 8 words), ` +
          `"caption" (1-2 sentence description of what is visibly happening; do not guess personal names), ` +
          `"tags" (array of 3-6 lowercase short tags), and "category" (one of: class-photo, event, study, sport, trip, celebration, daily-life, art, other).` +
          (body.hint ? ` Context from uploader: ${str(body.hint, 300)}` : "")
      });
      const cat = str(out.category, 30).toLowerCase();
      return sendJson(res, 200, {
        title: str(out.title, 120),
        caption: str(out.caption, 1200),
        tags: strArr(out.tags, 8, 32).map((t) => t.toLowerCase()),
        category: VALID_CATEGORIES.has(cat) ? cat : "other"
      });
    } catch (err) {
      return sendJson(res, err.status || 502, { error: err.status === 422 || err.status === 503 ? err.message : "Không gọi được dịch vụ AI. Vui lòng kiểm tra khóa API và thử lại." });
    }
  }

  if (sub === "/ai/albums" && method === "POST") {
    if (!isStaff) return sendJson(res, 403, { error: "Chỉ giáo viên hoặc quản trị viên." });
    if (!aiEnabled()) return sendJson(res, 503, { error: "AI chưa được cấu hình (cần ANTHROPIC_API_KEY hoặc GEMINI_API_KEY)." });
    const memories = (await repo.docList("memories")).filter((m) => m.status === "published");
    if (memories.length < 3) return sendJson(res, 400, { error: "Cần ít nhất 3 kỷ niệm để AI gợi ý album." });
    const lines = memories.slice(0, 300).map((m) =>
      JSON.stringify({ id: m.id, title: m.title, caption: (m.caption || "").slice(0, 160), tags: m.tags, category: m.category || "", date: m.takenAt, place: m.place })
    );
    try {
      const out = await callRealAiJson({
        maxTokens: 2500,
        promptText:
          `Group these Class 6A7 memories into 2-6 meaningful photo albums (by event, season, or theme). ` +
          `Return JSON: {"albums":[{"title":"Vietnamese title","description":"one sentence Vietnamese description","memoryIds":["id1","id2"]}]}. ` +
          `Only use ids present in this list:\n\n` + lines.join("\n")
      });
      const valid = new Set(memories.map((m) => m.id));
      const albums = (out.albums || [])
        .map((a) => ({ title: str(a.title, 100), description: str(a.description, 400), memoryIds: (a.memoryIds || []).filter((id) => valid.has(id)) }))
        .filter((a) => a.title && a.memoryIds.length);
      return sendJson(res, 200, { albums });
    } catch (err) {
      return sendJson(res, err.status || 502, { error: err.status === 503 ? err.message : "Không gọi được dịch vụ AI. Vui lòng thử lại sau." });
    }
  }

  /* ===== ADMIN (requires admin session token) ===== */
  if (sub.startsWith("/admin/")) {
    /* Admin (account 6a7 + PIN) and teachers (GVCN) can manage everything here */
    if (!adminSession && !isAdmin && !isTeacher) return sendJson(res, 401, { error: "Chỉ quản trị viên hoặc giáo viên mới có quyền này." });

    if (sub === "/admin/overview" && method === "GET") {
      const days = [];
      for (let i = 29; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const doc = (await repo.docGet("analytics", d));
        days.push({ day: d, views: doc ? Number(doc.views) || 0 : 0, paths: doc ? doc.paths || {} : {} });
      }
      const topPaths = {};
      for (const d of days) for (const [p, n] of Object.entries(d.paths)) topPaths[p] = (topPaths[p] || 0) + n;
      const mediaList = (await repo.mediaList());
      const mem = process.memoryUsage();
      return sendJson(res, 200, {
        analytics: { days: days.map((d) => ({ day: d.day, views: d.views })), topPaths: Object.entries(topPaths).sort((a, b) => b[1] - a[1]).slice(0, 12) },
        counts: { ...(await repo.docCounts()), users: (await repo.listUsers()).length, messages: (await repo.countMessages()), mediaFiles: mediaList.length },
        pending: {
          memories: (await repo.docList("memories")).filter((m) => m.status === "pending").length,
          guestbook: (await repo.docList("guestbook")).filter((g) => g.status === "hidden").length
        },
        health: {
          engine: repo.engine,
          dbSizeBytes: (await repo.getDbSizeBytes()),
          mediaBytes: mediaList.reduce((s, m) => s + (Number(m.size) || 0), 0),
          uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
          nodeVersion: process.version,
          memoryRssMb: Math.round(mem.rss / 1048576),
          heapUsedMb: Math.round(mem.heapUsed / 1048576),
          aiEnabled: aiEnabled(),
          aiModel: aiModelName(),
          persistent: ["sqlite-local", "mongodb", "supabase"].includes(repo.engine)
        }
      });
    }

    if (sub === "/admin/user-role" && method === "PATCH") {
      const body = await readJsonBody(req);
      const userId = str(body.userId, 80);
      const target = (await repo.getUserById(userId));
      if (!target) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." });
      let updated = dbLib.formatUserRow(target);
      if (body.role === "teacher" || body.role === "student") {
        if (!isAdmin) return sendJson(res, 403, { error: "Chỉ quản trị viên mới đổi được vai trò." });
        if (String(target.username || "").toLowerCase() === dbLib.ADMIN_USERNAME && body.role !== "teacher") {
          return sendJson(res, 400, { error: "Không thể hạ vai trò của tài khoản quản trị gốc 6a7." });
        }
        updated = (await repo.setUserRole(userId, body.role));
        logAction(`role:${body.role}`, `@${target.username}`);
      }
      if (body.starDelta) {
        const delta = Math.max(-50, Math.min(50, Number(body.starDelta) || 0));
        if (delta !== 0) {
          updated = (await repo.awardUserStars(userId, delta));
          logAction(`stars:${delta > 0 ? "+" : ""}${delta}`, `@${target.username}`);
        }
      }
      return sendJson(res, 200, { user: updated });
    }

    if (sub === "/admin/logs" && method === "GET") {
      return sendJson(res, 200, { logs: (await repo.docList("logs")).slice(0, 300) });
    }

    if (sub === "/admin/settings" && method === "PUT") {
      const body = await readJsonBody(req);
      const s = body.settings || {};
      const prev = (await getSettings());
      const schedule = s.schedule && typeof s.schedule === "object" ? s.schedule : prev.schedule || null;
      const seating = s.seating && typeof s.seating === "object" ? s.seating : prev.seating || null;
      const next = {
        className: str(s.className, 40) || "6A7",
        schoolName: str(s.schoolName, 80),
        foundedAt: isDate(s.foundedAt) ? s.foundedAt : "",
        graduationAt: isDateTime(s.graduationAt) ? str(s.graduationAt, 30) : "",
        memberCount: Math.max(0, Math.min(200, Number(s.memberCount) || 0)),
        motto: str(s.motto, 200),
        story: str(s.story, 4000),
        seoTitle: str(s.seoTitle, 70),
        seoDescription: str(s.seoDescription, 170),
        mapLat: num(s.mapLat),
        mapLng: num(s.mapLng),
        mapLabel: str(s.mapLabel, 120),
        banner: str(s.banner, 200),
        guestbookModeration: Boolean(s.guestbookModeration),
        /* Spotify intro music: keep only "<type>/<id>" from an open.spotify.com link */
        spotify: (() => {
          const m = /(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(playlist|album|track|artist|show|episode)[/:]([A-Za-z0-9]{10,40})/.exec(String(s.spotify || ""));
          return m ? `${m[1]}/${m[2]}` : s.spotify === "" ? "" : prev.spotify || "";
        })(),
        schedule: schedule ? JSON.parse(JSON.stringify(schedule).slice(0, 20000)) : null,
        seating: seating ? JSON.parse(JSON.stringify(seating).slice(0, 20000)) : null
      };
      logAction("update:settings", "site");
      return sendJson(res, 200, { settings: (await repo.docPut("settings", "site", next)) });
    }

    if (sub === "/admin/media" && method === "GET") {
      const used = new Set();
      for (const m of (await repo.docList("memories"))) { if (m.mediaId) used.add(m.mediaId); if (m.thumbId) used.add(m.thumbId); }
      for (const s of (await repo.docList("students"))) if (s.avatarId) used.add(s.avatarId);
      for (const e of (await repo.docList("events"))) if (e.coverMediaId) used.add(e.coverMediaId);
      for (const t of (await repo.docList("tracks"))) if (t.mediaId) used.add(t.mediaId);
      for (const a of (await repo.docList("accounts"))) if (a.avatarId) used.add(a.avatarId);
      return sendJson(res, 200, { media: (await repo.mediaList()).map((m) => ({ ...m, inUse: used.has(m.id) })) });
    }

    if (sub === "/admin/media" && method === "DELETE") {
      const id = str(parsedUrl.searchParams.get("id"), 80);
      (await repo.mediaDelete(id));
      logAction("delete:media", id);
      return sendJson(res, 200, { ok: true });
    }

    if (sub === "/admin/backup" && method === "GET") {
      const content = (await repo.exportContent());
      logAction("backup:download", `${content.docs.length} docs`);
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", `attachment; filename="6a7-backup-${new Date().toISOString().slice(0, 10)}.json"`);
      res.end(JSON.stringify({ format: "6a7-backup", version: 2, exportedAt: new Date().toISOString(), engine: repo.engine, ...content }));
      return;
    }

    if (sub === "/admin/restore" && method === "POST") {
      const body = await readJsonBody(req);
      if (!body || body.format !== "6a7-backup" || !Array.isArray(body.docs)) return sendJson(res, 400, { error: "Tệp sao lưu không đúng định dạng 6a7-backup." });
      const result = (await repo.importContent(body));
      logAction("backup:restore", `${result.docs} docs, ${result.media} media`);
      return sendJson(res, 200, { ok: true, ...result });
    }

    return sendJson(res, 404, { error: "Không tìm thấy Admin v2 endpoint." });
  }

  return sendJson(res, 404, { error: "Không tìm thấy API v2 endpoint." });
}

module.exports = { handleV2, rateLimited, clientIp };
