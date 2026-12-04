"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const ROOT_DIR = path.resolve(__dirname, "..");

/* Load .env (MONGODB_URI, ADMIN_PASSWORD, ...) when running locally. Hosting platforms
   such as Vercel inject environment variables directly, so a missing file is fine. */
try {
  if (typeof process.loadEnvFile === "function" && fs.existsSync(path.join(ROOT_DIR, ".env"))) process.loadEnvFile(path.join(ROOT_DIR, ".env"));
} catch (err) {
  console.warn("[db] .env not loaded:", err.message);
}
/* SQLITE_PATH lets you point the server at another database file (e.g. a test copy) */
const LOCAL_SQLITE_PATH = process.env.SQLITE_PATH ? path.resolve(process.env.SQLITE_PATH) : path.join(ROOT_DIR, "data", "6a7.sqlite");
const TMP_SQLITE_PATH = path.join(os.tmpdir(), "6a7.sqlite");
const TMP_JSON_PATH = path.join(os.tmpdir(), "6a7-serverless.json");
const ADMIN_USERNAME = "6a7";

const CHANNELS = Object.freeze([
  { id: "sanh-chung", name: "sảnh-chung", type: "text", topic: "Kênh trò chuyện chung của tập thể lớp 6A7 – THCS Vân Đồn" },
  { id: "hoc-tap", name: "học-tập", type: "text", topic: "Trao đổi bài học, gửi tài liệu và bài làm HTML" },
  { id: "ky-niem-6a7", name: "kỷ-niệm-6a7", type: "text", topic: "Chia sẻ ảnh, ghi âm và khoảnh khắc lớp 6A7" },
  { id: "phong-thoai", name: "Phòng Thoại 6A7", type: "voice", topic: "Gọi thoại trực tiếp lớp 6A7" },
  { id: "phong-video", name: "Phòng Video 6A7", type: "video", topic: "Gọi video trực tiếp & chia sẻ màn hình lớp 6A7" }
]);

const TEXT_CHANNEL_IDS = new Set(["sanh-chung", "hoc-tap", "ky-niem-6a7"]);
const CALL_ROOM_IDS = new Set(["phong-thoai", "phong-video"]);

const RESERVED_ROOT_SLUGS = new Set([
  "", "index", "root", "home", "main", "default",
  "app", "styles", "style", "hub", "i18n", "sw", "service-worker",
  "manifest", "favicon", "robots", "sitemap", "ads",
  "assets", "asset", "api", "lib", "data", "server",
  "vercel", "package", "schema", "node_modules", "public", "static",
  "_next", "well-known", "hero", "about", "memories",
  "social", "chat", "dashboard", "games", "office", "projects",
  "education", "donate", "submissions", "login", "register",
  "logout", "auth", "profile", "admin", "settings", "call", "htmltest",
  "members", "albums", "events", "timeline", "guestbook", "yearbook", "media", "ai", "robots-txt", "offline", "download"
]);

const AVATAR_COLORS = ["#1D63DC", "#0F2547", "#0284C7", "#0EA5E9", "#2563EB", "#1E40AF", "#0369A1", "#334E68"];

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  display_name TEXT NOT NULL,
  pronouns TEXT NOT NULL DEFAULT '',
  custom_status TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  presence TEXT NOT NULL DEFAULT 'online',
  avatar_color TEXT NOT NULL,
  badges_json TEXT NOT NULL DEFAULT '["6A7"]',
  role TEXT NOT NULL DEFAULT 'student',
  stars INTEGER NOT NULL DEFAULT 0,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '',
  attachment_kind TEXT,
  attachment_name TEXT,
  attachment_mime TEXT,
  attachment_size INTEGER,
  attachment_duration INTEGER,
  attachment_data TEXT,
  reactions_json TEXT NOT NULL DEFAULT '{}',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_channel_time ON messages(channel, created_at);
CREATE TABLE IF NOT EXISTS submissions (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  html_content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS call_participants (
  room_id TEXT NOT NULL,
  peer_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted INTEGER NOT NULL DEFAULT 0,
  video INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (room_id, peer_id)
);
CREATE TABLE IF NOT EXISTS call_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL,
  from_peer_id TEXT NOT NULL,
  to_peer_id TEXT NOT NULL,
  sig_type TEXT NOT NULL,
  sig_data TEXT NOT NULL,
  created_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_call_signals_target ON call_signals(room_id, to_peer_id, created_ms);
CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL,
  addressee_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chat_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  members_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  slug TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'web',
  author_id TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'student',
  thumbnail_data TEXT,
  payload_data TEXT NOT NULL,
  likes_json TEXT NOT NULL DEFAULT '[]',
  comments_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS classroom_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  author_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS docs (
  coll TEXT NOT NULL,
  id TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (coll, id)
);
CREATE INDEX IF NOT EXISTS idx_docs_coll ON docs(coll, created_at);
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'image',
  name TEXT NOT NULL DEFAULT '',
  owner_id TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

/* Shared doc formatter for the generic content store (memories, albums, events, ...) */
function formatDoc(coll, id, data, createdAt, updatedAt) {
  const obj = data && typeof data === "object" ? data : {};
  return { ...obj, id, coll, createdAt: obj.createdAt || createdAt, updatedAt: updatedAt || createdAt };
}

/* ---------- Crypto & Serialization Helpers ---------- */
function safeParseJson(raw, fallback) {
  try {
    const val = typeof raw === "string" ? JSON.parse(raw) : raw;
    return val !== null && val !== undefined ? val : fallback;
  } catch {
    return fallback;
  }
}

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), s, 64).toString("hex");
  return { salt: s, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(String(password), String(salt), 64);
  const expected = Buffer.from(String(expectedHash), "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function signAdminToken(userRow, secret) {
  return signToken(
    { scope: "admin", id: userRow.id, username: userRow.username, exp: Date.now() + 12 * 3600000 },
    secret
  );
}

function verifyAdminToken(token, secret) {
  const payload = verifyToken(token, secret);
  if (!payload || payload.scope !== "admin") return null;
  if (String(payload.username || "").toLowerCase() !== ADMIN_USERNAME) return null;
  return payload;
}

function getAvatarColor(username) {
  let hash = 0;
  const s = String(username || "6a7");
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/* Real online status: someone counts as online only while they have the site open
   (heartbeat at least every ~45 s). Their chosen status (idle / dnd) is kept while online;
   "invisible" or no recent activity shows as offline. */
const ONLINE_WINDOW_MS = 75000;
function effectivePresence(row) {
  const chosen = row.presence || "online";
  if (chosen === "invisible") return "offline";
  const seen = Number(row.last_seen) || 0;
  return seen && Date.now() - seen < ONLINE_WINDOW_MS ? chosen : "offline";
}

function formatUserRow(row) {
  if (!row) return null;
  let badges = ["6A7"];
  try {
    const parsed = JSON.parse(row.badges_json || '["6A7"]');
    if (Array.isArray(parsed) && parsed.length) badges = parsed;
  } catch {}
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.displayName || row.username,
    pronouns: row.pronouns || "",
    customStatus: row.custom_status || row.customStatus || "",
    bio: row.bio || "",
    presence: effectivePresence(row),
    presenceSetting: row.presence || "online",
    lastSeen: Number(row.last_seen) || 0,
    avatarColor: row.avatar_color || row.avatarColor || "#1D63DC",
    badges,
    role: row.real_role ? (row.real_role === "teacher" ? "teacher" : "student") : row.role === "teacher" ? "teacher" : "student",
    extraRole: row.extra_role || "",
    canManage: row.role === "teacher" || String(row.username || "").toLowerCase() === ADMIN_USERNAME,
    stars: Number(row.stars) || 0,
    isAdmin: String(row.username || "").toLowerCase() === ADMIN_USERNAME,
    createdAt: row.created_at || row.createdAt
  };
}

function makeDmChannelId(uidA, uidB) {
  return "dm:" + [String(uidA), String(uidB)].sort().join(":");
}

function collidesWithRootFilesystem(slug) {
  const candidates = [
    slug, `${slug}.html`, `${slug}.htm`, `${slug}.js`, `${slug}.css`,
    `${slug}.json`, `${slug}.sql`, `${slug}.webmanifest`, `${slug}.png`, `${slug}.jpg`, `${slug}.ico`
  ];
  const dirs = [ROOT_DIR, path.join(ROOT_DIR, "public"), path.join(ROOT_DIR, "dist")];
  for (const dir of dirs) {
    for (const name of candidates) {
      try {
        if (fs.existsSync(path.join(dir, name))) return true;
      } catch {}
    }
  }
  return false;
}

function ensureColumn(db, table, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnName} ${columnDef};`);
  }
}

/* ========================================================================
   ENGINE 1: Native Node.js SQLite (data/6a7.sqlite in-folder — Local only)
   ======================================================================== */
function tryCreateSqliteRepo() {
  if (process.env.VERCEL) return null;
  let db = null;
  let targetPath = LOCAL_SQLITE_PATH;
  try {
    const { createRequire } = require("module");
    const dynamicRequire = createRequire(__filename);
    const { DatabaseSync } = dynamicRequire(["node", "sqlite"].join(":"));
    let useTmp = false;
    try {
      const dir = path.dirname(LOCAL_SQLITE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
    } catch {
      useTmp = true;
    }
    if (useTmp) {
      targetPath = TMP_SQLITE_PATH;
      if (!fs.existsSync(TMP_SQLITE_PATH) && fs.existsSync(LOCAL_SQLITE_PATH)) {
        try { fs.copyFileSync(LOCAL_SQLITE_PATH, TMP_SQLITE_PATH); } catch {}
      }
    }

    db = new DatabaseSync(targetPath);
    db.exec("PRAGMA journal_mode = DELETE; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
    db.exec(SCHEMA_SQL);

    /* Non-destructive migrations for existing SQLite files */
    ensureColumn(db, "users", "role", "TEXT NOT NULL DEFAULT 'student'");
    ensureColumn(db, "users", "stars", "INTEGER NOT NULL DEFAULT 0");
    ensureColumn(db, "users", "last_seen", "INTEGER NOT NULL DEFAULT 0");
    ensureColumn(db, "messages", "reactions_json", "TEXT NOT NULL DEFAULT '{}'");
    ensureColumn(db, "messages", "pinned", "INTEGER NOT NULL DEFAULT 0");

    /* Ensure Admin 6a7 / tapthe6a7 and Admin PIN 1315 exist */
    const existingAdmin = db.prepare("SELECT id FROM users WHERE username = ?").get(ADMIN_USERNAME);
    if (!existingAdmin) {
      const cred = hashPassword(process.env.ADMIN_PASSWORD || "tapthe6a7");
      db.prepare(
        `INSERT INTO users (id, username, display_name, pronouns, custom_status, bio, presence, avatar_color, badges_json, role, stars, salt, password_hash, created_at)
         VALUES (?, ?, ?, '', '', '', 'online', '#0F2547', '["Admin","6A7"]', 'teacher', 0, ?, ?, ?)`
      ).run("admin-6a7", ADMIN_USERNAME, "Admin 6A7", cred.salt, cred.hash, new Date().toISOString());
    } else {
      db.prepare("UPDATE users SET role = 'teacher' WHERE lower(username) = ? AND role != 'teacher'").run(ADMIN_USERNAME);
    }
    if (!db.prepare("SELECT value FROM app_meta WHERE key = 'admin_pin_hash'").get()) {
      const pinCred = hashPassword(process.env.ADMIN_PIN || "1315");
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('admin_pin_salt', ?)").run(pinCred.salt);
      db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('admin_pin_hash', ?)").run(pinCred.hash);
    }
  } catch {
    try { if (db && typeof db.close === "function") db.close(); } catch {}
    return null;
  }

  return {
    engine: "sqlite-local",
    filePath: targetPath,
    getDbSizeBytes() {
      try { return fs.existsSync(targetPath) ? fs.statSync(targetPath).size : 0; } catch { return 0; }
    },
    getAuthSecret() {
      if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
      const row = db.prepare("SELECT value FROM app_meta WHERE key = 'auth_secret'").get();
      if (row && row.value) return row.value;
      const gen = crypto.randomBytes(32).toString("hex");
      db.prepare("INSERT OR IGNORE INTO app_meta (key, value) VALUES ('auth_secret', ?)").run(gen);
      return (db.prepare("SELECT value FROM app_meta WHERE key = 'auth_secret'").get() || {}).value || gen;
    },
    verifyAdminPin(pin) {
      const s = db.prepare("SELECT value FROM app_meta WHERE key = 'admin_pin_salt'").get();
      const h = db.prepare("SELECT value FROM app_meta WHERE key = 'admin_pin_hash'").get();
      return Boolean(s && h && verifyPassword(String(pin || "").trim(), s.value, h.value));
    },
    getUserById(id) {
      return db.prepare("SELECT * FROM users WHERE id = ?").get(id) || null;
    },
    ensureUserFromTokenPayload(payload) {
      if (!payload || !payload.id || !payload.username) return null;
      return this.getUserById(payload.id) || this.getUserByUsername(payload.username) || null;
    },
    getUserByUsername(username) {
      return db.prepare("SELECT * FROM users WHERE username = ?").get(username) || null;
    },
    listUsers() {
      return db.prepare(
        `SELECT * FROM users ORDER BY CASE presence WHEN 'online' THEN 0 WHEN 'idle' THEN 1 WHEN 'dnd' THEN 2 ELSE 3 END, username ASC`
      ).all().map(formatUserRow);
    },
    createUser(u) {
      const role = u.role === "teacher" ? "teacher" : "student";
      db.prepare(
        `INSERT INTO users (id, username, display_name, pronouns, custom_status, bio, presence, avatar_color, badges_json, role, stars, salt, password_hash, created_at)
         VALUES (?, ?, ?, '', '', '', 'online', ?, ?, ?, 0, ?, ?, ?)`
      ).run(u.id, u.username, u.displayName, u.avatarColor, JSON.stringify(u.badges || ["6A7"]), role, u.salt, u.passwordHash, u.createdAt);
      return this.getUserById(u.id);
    },
    updateUserProfile(id, fields) {
      const role = fields.role === "teacher" ? "teacher" : fields.role === "student" ? "student" : null;
      if (role) {
        db.prepare("UPDATE users SET display_name = ?, pronouns = ?, custom_status = ?, bio = ?, presence = ?, role = ? WHERE id = ?")
          .run(fields.displayName, fields.pronouns, fields.customStatus, fields.bio, fields.presence, role, id);
      } else {
        db.prepare("UPDATE users SET display_name = ?, pronouns = ?, custom_status = ?, bio = ?, presence = ? WHERE id = ?")
          .run(fields.displayName, fields.pronouns, fields.customStatus, fields.bio, fields.presence, id);
      }
      return this.getUserById(id);
    },
    touchUser(id, at) {
      db.prepare("UPDATE users SET last_seen = ? WHERE id = ?").run(at === undefined ? Date.now() : at, id);
    },
    awardUserStars(id, delta) {
      db.prepare("UPDATE users SET stars = MAX(0, COALESCE(stars, 0) + ?) WHERE id = ?").run(Number(delta) || 1, id);
      return formatUserRow(this.getUserById(id));
    },
    setUserRole(id, role) {
      const clean = role === "teacher" ? "teacher" : "student";
      db.prepare("UPDATE users SET role = ? WHERE id = ?").run(clean, id);
      return formatUserRow(this.getUserById(id));
    },
    adminUpdateUser(id, fields) {
      db.prepare("UPDATE users SET display_name = ?, badges_json = ? WHERE id = ?")
        .run(fields.displayName, JSON.stringify(fields.badges), id);
      if (fields.salt && fields.passwordHash) {
        db.prepare("UPDATE users SET salt = ?, password_hash = ? WHERE id = ?").run(fields.salt, fields.passwordHash, id);
      }
      return this.getUserById(id);
    },
    deleteUser(id) {
      db.prepare("DELETE FROM friendships WHERE requester_id = ? OR addressee_id = ?").run(id, id);
      db.prepare("DELETE FROM users WHERE id = ?").run(id);
    },

    /* ---------- Channel Access ---------- */
    getGroupById(groupId) {
      const row = db.prepare("SELECT * FROM chat_groups WHERE id = ?").get(groupId);
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        ownerId: row.owner_id,
        members: safeParseJson(row.members_json, []),
        createdAt: row.created_at
      };
    },
    canAccessChannel(userId, channel) {
      if (TEXT_CHANNEL_IDS.has(channel)) return true;
      if (!userId) return false;
      if (channel.startsWith("dm:")) {
        const parts = channel.split(":");
        return parts.length === 3 && (parts[1] === userId || parts[2] === userId);
      }
      if (channel.startsWith("grp:")) {
        const g = this.getGroupById(channel.slice(4));
        return Boolean(g && g.members.includes(userId));
      }
      return false;
    },
    canAccessCallRoom(userId, roomId) {
      if (CALL_ROOM_IDS.has(roomId)) return true;
      return this.canAccessChannel(userId, roomId);
    },

    /* ---------- Friends & Private Groups ---------- */
    sendFriendRequest(requesterId, targetUsername) {
      const target = this.getUserByUsername(String(targetUsername || "").trim());
      if (!target) return { ok: false, error: `Không tìm thấy người dùng "@${targetUsername}".` };
      if (target.id === requesterId) return { ok: false, error: "Bạn không thể tự kết bạn với chính mình." };
      const existing = db.prepare(
        `SELECT * FROM friendships
          WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`
      ).get(requesterId, target.id, target.id, requesterId);
      if (existing) {
        if (existing.status === "accepted") return { ok: false, error: `Bạn và @${target.username} đã là bạn bè.` };
        if (existing.requester_id === target.id) {
          db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(existing.id);
          return { ok: true, status: "accepted", message: `Đã trở thành bạn bè với @${target.username}!` };
        }
        return { ok: false, error: `Đã gửi lời mời kết bạn tới @${target.username} trước đó.` };
      }
      const id = `fr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      db.prepare("INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)")
        .run(id, requesterId, target.id, new Date().toISOString());
      return { ok: true, status: "pending", message: `Đã gửi lời mời kết bạn tới @${target.username}!` };
    },
    respondFriendRequest(userId, requestId, accept) {
      const row = db.prepare("SELECT * FROM friendships WHERE id = ?").get(requestId);
      if (!row || row.addressee_id !== userId) return { ok: false, error: "Không tìm thấy lời mời kết bạn." };
      if (accept) {
        db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(requestId);
        return { ok: true, status: "accepted" };
      }
      db.prepare("DELETE FROM friendships WHERE id = ?").run(requestId);
      return { ok: true, status: "declined" };
    },
    removeFriend(userId, friendUserId) {
      db.prepare(
        `DELETE FROM friendships
          WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)`
      ).run(userId, friendUserId, friendUserId, userId);
    },
    getFriendshipsForUser(userId) {
      if (!userId) return { friends: [], incoming: [], outgoing: [] };
      const rows = db.prepare("SELECT * FROM friendships WHERE requester_id = ? OR addressee_id = ? ORDER BY created_at DESC").all(userId, userId);
      const friends = [];
      const incoming = [];
      const outgoing = [];
      for (const r of rows) {
        const otherId = r.requester_id === userId ? r.addressee_id : r.requester_id;
        const other = formatUserRow(this.getUserById(otherId));
        if (!other) continue;
        if (r.status === "accepted") {
          friends.push({ requestId: r.id, dmChannel: makeDmChannelId(userId, other.id), user: other });
        } else if (r.addressee_id === userId) {
          incoming.push({ requestId: r.id, user: other, createdAt: r.created_at });
        } else {
          outgoing.push({ requestId: r.id, user: other, createdAt: r.created_at });
        }
      }
      return { friends, incoming, outgoing };
    },
    createGroup({ name, ownerId, memberUsernames }) {
      const id = `g${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
      const memberSet = new Set([ownerId]);
      for (const uname of memberUsernames || []) {
        const u = this.getUserByUsername(String(uname || "").trim().replace(/^@/, ""));
        if (u) memberSet.add(u.id);
      }
      const members = Array.from(memberSet);
      const now = new Date().toISOString();
      db.prepare("INSERT INTO chat_groups (id, name, owner_id, members_json, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(id, String(name || "Nhóm 6A7").trim().slice(0, 48), ownerId, JSON.stringify(members), now);
      return this.listGroupsForUser(ownerId).find((g) => g.id === id);
    },
    addGroupMember(groupId, requesterId, targetUsername) {
      const g = this.getGroupById(groupId);
      if (!g || !g.members.includes(requesterId)) return { ok: false, error: "Bạn không thuộc nhóm này." };
      const u = this.getUserByUsername(String(targetUsername || "").trim().replace(/^@/, ""));
      if (!u) return { ok: false, error: `Không tìm thấy @${targetUsername}.` };
      if (g.members.includes(u.id)) return { ok: false, error: `@${u.username} đã có trong nhóm.` };
      g.members.push(u.id);
      db.prepare("UPDATE chat_groups SET members_json = ? WHERE id = ?").run(JSON.stringify(g.members), groupId);
      return { ok: true, group: this.listGroupsForUser(requesterId).find((x) => x.id === groupId) };
    },
    leaveGroup(groupId, userId) {
      const g = this.getGroupById(groupId);
      if (!g) return;
      const next = g.members.filter((m) => m !== userId);
      if (next.length === 0) db.prepare("DELETE FROM chat_groups WHERE id = ?").run(groupId);
      else db.prepare("UPDATE chat_groups SET members_json = ? WHERE id = ?").run(JSON.stringify(next), groupId);
    },
    listGroupsForUser(userId) {
      if (!userId) return [];
      const rows = db.prepare("SELECT * FROM chat_groups ORDER BY created_at DESC").all();
      const out = [];
      for (const row of rows) {
        const memberIds = safeParseJson(row.members_json, []);
        if (!memberIds.includes(userId)) continue;
        const memberObjs = memberIds.map((mid) => formatUserRow(this.getUserById(mid))).filter(Boolean);
        out.push({
          id: row.id,
          channelId: `grp:${row.id}`,
          name: row.name,
          ownerId: row.owner_id,
          members: memberObjs,
          createdAt: row.created_at
        });
      }
      return out;
    },

    /* ---------- Messages ---------- */
    listMessages(channel, limit) {
      const rows = db.prepare(
        `SELECT m.*, u.username, u.display_name, u.avatar_color, u.role
           FROM messages m JOIN users u ON u.id = m.author_id
          WHERE m.channel = ? ORDER BY m.created_at ASC LIMIT ?`
      ).all(channel, limit || 100);
      return rows.map((r) => ({
        id: r.id,
        channel: r.channel,
        authorId: r.author_id,
        username: r.username,
        displayName: r.display_name,
        avatarColor: r.avatar_color,
        role: r.role || "student",
        text: r.text || "",
        reactions: safeParseJson(r.reactions_json, {}),
        pinned: Boolean(r.pinned),
        attachment: r.attachment_data
          ? {
              kind: r.attachment_kind || "file",
              name: r.attachment_name || "file",
              mime: r.attachment_mime || "application/octet-stream",
              size: Number(r.attachment_size) || 0,
              durationSec: Number(r.attachment_duration) || 0,
              dataUrl: r.attachment_data
            }
          : null,
        createdAt: r.created_at
      }));
    },
    getMessageAttachment(id) {
      const r = db.prepare("SELECT channel, attachment_mime, attachment_name, attachment_data FROM messages WHERE id = ?").get(id);
      return r && r.attachment_data ? { channel: r.channel, mime: r.attachment_mime || "application/octet-stream", name: r.attachment_name || "file", dataUrl: r.attachment_data } : null;
    },
    listAllMessages(limit) {
      return db.prepare(
        `SELECT m.id, m.channel, m.author_id, m.text, m.attachment_kind, m.attachment_name, m.attachment_size, m.created_at,
                u.username, u.display_name
           FROM messages m JOIN users u ON u.id = m.author_id
          ORDER BY m.created_at DESC LIMIT ?`
      ).all(limit || 200).map((r) => ({
        id: r.id,
        channel: r.channel,
        authorId: r.author_id,
        username: r.username,
        displayName: r.display_name,
        text: r.text || "",
        attachmentKind: r.attachment_kind || "",
        attachmentName: r.attachment_name || "",
        attachmentSize: Number(r.attachment_size) || 0,
        createdAt: r.created_at
      }));
    },
    countMessages() {
      return Number((db.prepare("SELECT COUNT(*) AS c FROM messages").get() || {}).c) || 0;
    },
    createMessage(m) {
      const att = m.attachment;
      db.prepare(
        `INSERT INTO messages (id, channel, author_id, text, attachment_kind, attachment_name, attachment_mime, attachment_size, attachment_duration, attachment_data, reactions_json, pinned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', 0, ?)`
      ).run(
        m.id, m.channel, m.authorId, m.text || "",
        att ? att.kind : null, att ? att.name : null, att ? att.mime : null,
        att ? att.size ?? null : null, att ? att.durationSec ?? null : null, att ? att.dataUrl ?? null : null,
        m.createdAt
      );
    },
    toggleMessageReaction(msgId, userId, emoji) {
      const row = db.prepare("SELECT id, reactions_json FROM messages WHERE id = ?").get(msgId);
      if (!row) return null;
      const map = safeParseJson(row.reactions_json, {});
      const list = Array.isArray(map[emoji]) ? map[emoji] : [];
      const idx = list.indexOf(userId);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(userId);
      if (list.length) map[emoji] = list;
      else delete map[emoji];
      db.prepare("UPDATE messages SET reactions_json = ? WHERE id = ?").run(JSON.stringify(map), msgId);
      return map;
    },
    toggleMessagePin(msgId) {
      const row = db.prepare("SELECT id, pinned FROM messages WHERE id = ?").get(msgId);
      if (!row) return null;
      const next = row.pinned ? 0 : 1;
      db.prepare("UPDATE messages SET pinned = ? WHERE id = ?").run(next, msgId);
      return Boolean(next);
    },
    deleteMessage(id) {
      db.prepare("DELETE FROM messages WHERE id = ?").run(id);
    },
    clearMessages(channel) {
      if (channel === "all") db.prepare("DELETE FROM messages").run();
      else db.prepare("DELETE FROM messages WHERE channel = ?").run(channel);
    },

    /* ---------- HTML Submissions ---------- */
    getSubmission(slug) {
      return db.prepare("SELECT * FROM submissions WHERE slug = ?").get(slug) || null;
    },
    listSubmissions(includeLength) {
      const rows = db.prepare(
        `SELECT s.slug, s.title, s.file_name, s.updated_at, LENGTH(s.html_content) AS html_len,
                u.username AS author_username, u.display_name AS author_display_name
           FROM submissions s JOIN users u ON u.id = s.author_id
          ORDER BY s.updated_at DESC`
      ).all();
      return rows.map((r) => {
        const base = {
          slug: r.slug,
          title: r.title,
          fileName: r.file_name,
          authorUsername: r.author_username,
          authorDisplayName: r.author_display_name,
          urlPath: `/${r.slug}`,
          updatedAt: r.updated_at
        };
        if (includeLength) base.sizeBytes = Number(r.html_len) || 0;
        return base;
      });
    },
    upsertSubmission(sub, isUpdate) {
      if (isUpdate) {
        db.prepare("UPDATE submissions SET title = ?, file_name = ?, html_content = ?, updated_at = ? WHERE slug = ?")
          .run(sub.title, sub.fileName, sub.htmlContent, sub.updatedAt, sub.slug);
      } else {
        db.prepare("INSERT INTO submissions (slug, title, file_name, author_id, html_content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(sub.slug, sub.title, sub.fileName, sub.authorId, sub.htmlContent, sub.createdAt, sub.updatedAt);
      }
    },
    deleteSubmission(slug) {
      db.prepare("DELETE FROM submissions WHERE slug = ?").run(slug);
    },

    /* ---------- Community Projects (Web, HTML Game, Art, PPT, Word, Excel) ---------- */
    listProjects(limit) {
      const rows = db.prepare(
        `SELECT p.id, p.slug, p.title, p.description, p.category, p.author_id, p.author_role, p.thumbnail_data,
                p.likes_json, p.comments_json, p.created_at, u.username, u.display_name, u.avatar_color
           FROM projects p LEFT JOIN users u ON u.id = p.author_id
          ORDER BY p.created_at DESC LIMIT ?`
      ).all(limit || 60);
      return rows.map((r) => ({
        id: r.id,
        slug: r.slug || "",
        title: r.title,
        description: r.description || "",
        category: r.category,
        authorId: r.author_id,
        authorUsername: r.username || "6a7",
        authorDisplayName: r.display_name || "Thành viên 6A7",
        authorColor: r.avatar_color || "#1D63DC",
        authorRole: r.author_role || "student",
        thumbnailData: r.thumbnail_data || "",
        likes: safeParseJson(r.likes_json, []),
        comments: safeParseJson(r.comments_json, []),
        createdAt: r.created_at
      }));
    },
    getProjectById(id) {
      const r = db.prepare(
        `SELECT p.*, u.username, u.display_name, u.avatar_color
           FROM projects p LEFT JOIN users u ON u.id = p.author_id
          WHERE p.id = ?`
      ).get(id);
      if (!r) return null;
      return {
        id: r.id,
        slug: r.slug || "",
        title: r.title,
        description: r.description || "",
        category: r.category,
        authorId: r.author_id,
        authorUsername: r.username || "6a7",
        authorDisplayName: r.display_name || "Thành viên 6A7",
        authorColor: r.avatar_color || "#1D63DC",
        authorRole: r.author_role || "student",
        thumbnailData: r.thumbnail_data || "",
        payloadData: r.payload_data,
        likes: safeParseJson(r.likes_json, []),
        comments: safeParseJson(r.comments_json, []),
        createdAt: r.created_at
      };
    },
    createProject(proj) {
      db.prepare(
        `INSERT INTO projects (id, slug, title, description, category, author_id, author_role, thumbnail_data, payload_data, likes_json, comments_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?)`
      ).run(
        proj.id, proj.slug || null, proj.title, proj.description || "", proj.category,
        proj.authorId, proj.authorRole || "student", proj.thumbnailData || null,
        proj.payloadData, proj.createdAt
      );
      return this.getProjectById(proj.id);
    },
    toggleProjectLike(projectId, userId) {
      const row = db.prepare("SELECT id, likes_json FROM projects WHERE id = ?").get(projectId);
      if (!row) return null;
      const likes = safeParseJson(row.likes_json, []);
      const idx = likes.indexOf(userId);
      if (idx >= 0) likes.splice(idx, 1);
      else likes.push(userId);
      db.prepare("UPDATE projects SET likes_json = ? WHERE id = ?").run(JSON.stringify(likes), projectId);
      return likes;
    },
    addProjectComment(projectId, comment) {
      const row = db.prepare("SELECT id, comments_json FROM projects WHERE id = ?").get(projectId);
      if (!row) return null;
      const comments = safeParseJson(row.comments_json, []);
      comments.push(comment);
      db.prepare("UPDATE projects SET comments_json = ? WHERE id = ?").run(JSON.stringify(comments.slice(-60)), projectId);
      return comments;
    },
    deleteProject(id) {
      db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    },

    /* ---------- Classroom Hub (Announcements, Homework, Polls, Arcade Leaderboard) ---------- */
    listClassroomItems() {
      const rows = db.prepare(
        `SELECT c.*, u.username, u.display_name, u.role
           FROM classroom_items c LEFT JOIN users u ON u.id = c.author_id
          ORDER BY c.created_at DESC LIMIT 120`
      ).all();
      return rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: r.title,
        data: safeParseJson(r.data_json, {}),
        authorId: r.author_id,
        authorUsername: r.username || "6a7",
        authorDisplayName: r.display_name || "6A7",
        authorRole: r.role || "student",
        createdAt: r.created_at
      }));
    },
    createClassroomItem(item) {
      db.prepare("INSERT INTO classroom_items (id, kind, title, data_json, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(item.id, item.kind, item.title, JSON.stringify(item.data || {}), item.authorId, item.createdAt);
      return item;
    },
    updateClassroomItemData(id, dataObj) {
      db.prepare("UPDATE classroom_items SET data_json = ? WHERE id = ?").run(JSON.stringify(dataObj || {}), id);
    },
    getClassroomItemById(id) {
      const r = db.prepare("SELECT * FROM classroom_items WHERE id = ?").get(id);
      if (!r) return null;
      return { id: r.id, kind: r.kind, title: r.title, data: safeParseJson(r.data_json, {}), authorId: r.author_id, createdAt: r.created_at };
    },
    deleteClassroomItem(id) {
      db.prepare("DELETE FROM classroom_items WHERE id = ?").run(id);
    },

    /* ---------- Generic Content Store (v2) ---------- */
    docList(coll) {
      return db.prepare("SELECT * FROM docs WHERE coll = ? ORDER BY created_at DESC").all(coll)
        .map((r) => formatDoc(r.coll, r.id, safeParseJson(r.data_json, {}), r.created_at, r.updated_at));
    },
    docGet(coll, id) {
      const r = db.prepare("SELECT * FROM docs WHERE coll = ? AND id = ?").get(coll, id);
      return r ? formatDoc(r.coll, r.id, safeParseJson(r.data_json, {}), r.created_at, r.updated_at) : null;
    },
    docPut(coll, id, data) {
      const now = new Date().toISOString();
      const clean = { ...(data || {}) };
      delete clean.id; delete clean.coll; delete clean.updatedAt;
      const existing = db.prepare("SELECT created_at FROM docs WHERE coll = ? AND id = ?").get(coll, id);
      if (existing) {
        db.prepare("UPDATE docs SET data_json = ?, updated_at = ? WHERE coll = ? AND id = ?").run(JSON.stringify(clean), now, coll, id);
      } else {
        const created = clean.createdAt || now;
        db.prepare("INSERT INTO docs (coll, id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(coll, id, JSON.stringify(clean), created, now);
      }
      return this.docGet(coll, id);
    },
    docDelete(coll, id) {
      db.prepare("DELETE FROM docs WHERE coll = ? AND id = ?").run(coll, id);
    },
    docCounts() {
      const out = {};
      for (const r of db.prepare("SELECT coll, COUNT(*) AS c FROM docs GROUP BY coll").all()) out[r.coll] = Number(r.c) || 0;
      return out;
    },
    docTrim(coll, keep) {
      db.prepare(
        "DELETE FROM docs WHERE coll = ? AND id NOT IN (SELECT id FROM docs WHERE coll = ? ORDER BY created_at DESC LIMIT ?)"
      ).run(coll, coll, keep);
    },
    mediaPut(m) {
      db.prepare(
        `INSERT OR REPLACE INTO media (id, mime, size, kind, name, owner_id, width, height, data, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(m.id, m.mime, m.size || 0, m.kind || "image", m.name || "", m.ownerId || "", m.width || 0, m.height || 0, m.data, m.createdAt || new Date().toISOString());
      return this.mediaMeta(m.id);
    },
    mediaGet(id) {
      return db.prepare("SELECT * FROM media WHERE id = ?").get(id) || null;
    },
    mediaMeta(id) {
      const r = db.prepare("SELECT id, mime, size, kind, name, owner_id, width, height, created_at FROM media WHERE id = ?").get(id);
      return r ? { id: r.id, mime: r.mime, size: Number(r.size) || 0, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, createdAt: r.created_at } : null;
    },
    mediaList() {
      return db.prepare("SELECT id, mime, size, kind, name, owner_id, width, height, created_at FROM media ORDER BY created_at DESC").all()
        .map((r) => ({ id: r.id, mime: r.mime, size: Number(r.size) || 0, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, createdAt: r.created_at }));
    },
    mediaDelete(id) {
      db.prepare("DELETE FROM media WHERE id = ?").run(id);
    },
    exportContent() {
      return {
        docs: db.prepare("SELECT * FROM docs").all().map((r) => ({ coll: r.coll, id: r.id, data: safeParseJson(r.data_json, {}), createdAt: r.created_at, updatedAt: r.updated_at })),
        media: db.prepare("SELECT * FROM media").all().map((r) => ({ id: r.id, mime: r.mime, size: r.size, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, data: r.data, createdAt: r.created_at })),
        projects: db.prepare("SELECT * FROM projects").all().map((r) => ({ id: r.id, slug: r.slug, title: r.title, description: r.description, category: r.category, authorId: r.author_id, authorRole: r.author_role, thumbnailData: r.thumbnail_data, payloadData: r.payload_data, likes: safeParseJson(r.likes_json, []), comments: safeParseJson(r.comments_json, []), createdAt: r.created_at })),
        submissions: db.prepare("SELECT * FROM submissions").all().map((r) => ({ slug: r.slug, title: r.title, fileName: r.file_name, authorId: r.author_id, htmlContent: r.html_content, createdAt: r.created_at, updatedAt: r.updated_at })),
        classroomItems: db.prepare("SELECT * FROM classroom_items").all().map((r) => ({ id: r.id, kind: r.kind, title: r.title, data: safeParseJson(r.data_json, {}), authorId: r.author_id, createdAt: r.created_at }))
      };
    },
    importContent(payload) {
      let docs = 0;
      let media = 0;
      let extras = 0;
      const now = new Date().toISOString();
      db.exec("BEGIN");
      try {
        for (const d of payload.docs || []) {
          if (!d || !d.coll || !d.id) continue;
          db.prepare("INSERT OR REPLACE INTO docs (coll, id, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
            .run(String(d.coll), String(d.id), JSON.stringify(d.data || {}), d.createdAt || now, d.updatedAt || now);
          docs++;
        }
        for (const m of payload.media || []) {
          if (!m || !m.id || !m.data) continue;
          this.mediaPut(m);
          media++;
        }
        for (const p of payload.projects || []) {
          if (!p || !p.id || !p.title || !p.payloadData) continue;
          db.prepare("INSERT OR REPLACE INTO projects (id, slug, title, description, category, author_id, author_role, thumbnail_data, payload_data, likes_json, comments_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .run(String(p.id), p.slug || null, String(p.title), String(p.description || ""), String(p.category || "web"), String(p.authorId || "admin-6a7"), String(p.authorRole || "student"), p.thumbnailData || null, String(p.payloadData), JSON.stringify(p.likes || []), JSON.stringify(p.comments || []), p.createdAt || now);
          extras++;
        }
        for (const c of payload.classroomItems || []) {
          if (!c || !c.id || !c.kind || !c.title) continue;
          db.prepare("INSERT OR REPLACE INTO classroom_items (id, kind, title, data_json, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(String(c.id), String(c.kind), String(c.title), JSON.stringify(c.data || {}), String(c.authorId || "admin-6a7"), c.createdAt || now);
          extras++;
        }
        for (const sub of payload.submissions || []) {
          if (!sub || !sub.slug || !sub.htmlContent) continue;
          const authorExists = this.getUserById(sub.authorId) ? sub.authorId : "admin-6a7";
          db.prepare("INSERT OR REPLACE INTO submissions (slug, title, file_name, author_id, html_content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .run(String(sub.slug), String(sub.title || sub.slug), String(sub.fileName || "index.html"), authorExists, String(sub.htmlContent), sub.createdAt || now, sub.updatedAt || now);
          extras++;
        }
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return { docs, media, extras };
    },

    /* ---------- Calls ---------- */
    pruneStaleCalls() {
      const now = Date.now();
      db.prepare("DELETE FROM call_participants WHERE last_seen < ?").run(now - 45000);
      db.prepare("DELETE FROM call_signals WHERE created_ms < ?").run(now - 60000);
    },
    getCallCounts() {
      const counts = {};
      for (const r of db.prepare("SELECT room_id, COUNT(*) AS cnt FROM call_participants WHERE last_seen > ? GROUP BY room_id").all(Date.now() - 45000)) {
        counts[r.room_id] = Number(r.cnt) || 0;
      }
      return counts;
    },
    listCallParticipants(roomId) {
      return db.prepare(
        `SELECT cp.peer_id, cp.user_id, cp.muted, cp.video, cp.last_seen, u.username, u.display_name, u.avatar_color
           FROM call_participants cp JOIN users u ON u.id = cp.user_id
          WHERE cp.room_id = ? ORDER BY cp.last_seen DESC`
      ).all(roomId).map((r) => ({
        peerId: r.peer_id,
        userId: r.user_id,
        username: r.username,
        displayName: r.display_name,
        avatarColor: r.avatar_color,
        muted: Boolean(r.muted),
        video: Boolean(r.video),
        lastSeen: r.last_seen
      }));
    },
    listAllCalls() {
      return db.prepare(
        `SELECT cp.room_id, cp.peer_id, cp.muted, cp.video, cp.last_seen, u.username, u.display_name
           FROM call_participants cp JOIN users u ON u.id = cp.user_id
          ORDER BY cp.last_seen DESC`
      ).all().map((r) => ({
        roomId: r.room_id,
        peerId: r.peer_id,
        username: r.username,
        displayName: r.display_name,
        muted: Boolean(r.muted),
        video: Boolean(r.video),
        lastSeen: r.last_seen
      }));
    },
    joinCall(c) {
      db.prepare("INSERT OR REPLACE INTO call_participants (room_id, peer_id, user_id, muted, video, last_seen) VALUES (?, ?, ?, ?, ?, ?)")
        .run(c.roomId, c.peerId, c.userId, c.muted ? 1 : 0, c.video ? 1 : 0, Date.now());
      return this.listCallParticipants(c.roomId);
    },
    addSignal(sig) {
      db.prepare("INSERT INTO call_signals (room_id, from_peer_id, to_peer_id, sig_type, sig_data, created_ms) VALUES (?, ?, ?, ?, ?, ?)")
        .run(sig.roomId, sig.fromPeerId, sig.toPeerId, sig.type, JSON.stringify(sig.data || null), Date.now());
    },
    pollCall(roomId, peerId, muted, video) {
      db.prepare("UPDATE call_participants SET muted = ?, video = ?, last_seen = ? WHERE room_id = ? AND peer_id = ?")
        .run(muted ? 1 : 0, video ? 1 : 0, Date.now(), roomId, peerId);
      const rows = db.prepare("SELECT id, from_peer_id, to_peer_id, sig_type, sig_data FROM call_signals WHERE room_id = ? AND to_peer_id = ? ORDER BY id ASC")
        .all(roomId, peerId);
      if (rows.length) db.prepare("DELETE FROM call_signals WHERE room_id = ? AND to_peer_id = ?").run(roomId, peerId);
      return {
        participants: this.listCallParticipants(roomId),
        signals: rows.map((r) => ({
          id: r.id,
          fromPeerId: r.from_peer_id,
          toPeerId: r.to_peer_id,
          type: r.sig_type,
          data: safeParseJson(r.sig_data, null)
        }))
      };
    },
    leaveCall(roomId, peerId) {
      db.prepare("DELETE FROM call_participants WHERE room_id = ? AND peer_id = ?").run(roomId, peerId);
    },
    clearAllCalls() {
      db.prepare("DELETE FROM call_participants").run();
      db.prepare("DELETE FROM call_signals").run();
    }
  };
}

/* ========================================================================
   ENGINE 2: Pure-JS Serverless Fallback (100% crash-proof on Vercel Node 18/20/22)
   ======================================================================== */
function createServerlessFallbackRepo() {
  function seedState() {
    const adminCred = hashPassword(process.env.ADMIN_PASSWORD || "tapthe6a7");
    const pinCred = hashPassword(process.env.ADMIN_PIN || "1315");
    return {
      meta: {
        auth_secret: process.env.AUTH_SECRET || "6a7-thcs-vandon-fallback-secret-key",
        admin_pin_salt: pinCred.salt,
        admin_pin_hash: pinCred.hash
      },
      users: [
        {
          id: "admin-6a7",
          username: ADMIN_USERNAME,
          display_name: "Admin 6A7",
          pronouns: "",
          custom_status: "",
          bio: "",
          presence: "online",
          avatar_color: "#0F2547",
          badges_json: '["Admin","6A7"]',
          role: "teacher",
          stars: 0,
          salt: adminCred.salt,
          password_hash: adminCred.hash,
          created_at: new Date().toISOString()
        }
      ],
      messages: [],
      submissions: [],
      friendships: [],
      chat_groups: [],
      projects: [],
      classroom_items: [],
      docs: [],
      media: [],
      call_participants: [],
      call_signals: []
    };
  }

  let mem = null;
  let lastMtimeMs = 0;
  function load() {
    try {
      if (fs.existsSync(TMP_JSON_PATH)) {
        const st = fs.statSync(TMP_JSON_PATH);
        if (!mem || st.mtimeMs > lastMtimeMs) {
          const parsed = JSON.parse(fs.readFileSync(TMP_JSON_PATH, "utf8"));
          if (parsed && Array.isArray(parsed.users)) {
            parsed.friendships = parsed.friendships || [];
            parsed.chat_groups = parsed.chat_groups || [];
            parsed.projects = parsed.projects || [];
            parsed.classroom_items = parsed.classroom_items || [];
            parsed.docs = parsed.docs || [];
            parsed.media = parsed.media || [];
            mem = parsed;
            lastMtimeMs = st.mtimeMs;
            return mem;
          }
        }
        if (mem) return mem;
      }
    } catch {}
    if (mem) return mem;
    mem = seedState();
    save();
    return mem;
  }

  function save() {
    try {
      fs.writeFileSync(TMP_JSON_PATH, JSON.stringify(mem), "utf8");
      lastMtimeMs = fs.statSync(TMP_JSON_PATH).mtimeMs;
    } catch {}
  }

  function findUser(id) {
    return load().users.find((u) => u.id === id) || null;
  }

  return {
    engine: "json-serverless",
    filePath: TMP_JSON_PATH,
    getDbSizeBytes() {
      try { return fs.existsSync(TMP_JSON_PATH) ? fs.statSync(TMP_JSON_PATH).size : 0; } catch { return 0; }
    },
    getAuthSecret() {
      return process.env.AUTH_SECRET || load().meta.auth_secret;
    },
    verifyAdminPin(pin) {
      const m = load().meta;
      return verifyPassword(String(pin || "").trim(), m.admin_pin_salt, m.admin_pin_hash);
    },
    getUserById(id) {
      return findUser(id);
    },
    ensureUserFromTokenPayload(payload) {
      if (!payload || !payload.id || !payload.username) return null;
      const byId = findUser(payload.id);
      if (byId) return byId;
      const byName = this.getUserByUsername(payload.username);
      if (byName) return byName;
      const randCred = hashPassword(crypto.randomBytes(24).toString("hex"));
      return this.createUser({
        id: String(payload.id),
        username: String(payload.username),
        displayName: String(payload.displayName || payload.username).slice(0, 32),
        avatarColor: String(payload.avatarColor || getAvatarColor(payload.username)),
        badges: Array.isArray(payload.badges) && payload.badges.length ? payload.badges : ["6A7"],
        role: payload.role === "teacher" ? "teacher" : "student",
        salt: randCred.salt,
        passwordHash: randCred.hash,
        createdAt: new Date().toISOString()
      });
    },
    getUserByUsername(username) {
      const needle = String(username || "").toLowerCase();
      return load().users.find((u) => u.username.toLowerCase() === needle) || null;
    },
    listUsers() {
      const order = { online: 0, idle: 1, dnd: 2, invisible: 3 };
      return load().users
        .slice()
        .sort((a, b) => (order[a.presence] ?? 4) - (order[b.presence] ?? 4) || a.username.localeCompare(b.username))
        .map(formatUserRow);
    },
    createUser(u) {
      const s = load();
      const row = {
        id: u.id,
        username: u.username,
        display_name: u.displayName,
        pronouns: "",
        custom_status: "",
        bio: "",
        presence: "online",
        avatar_color: u.avatarColor,
        badges_json: JSON.stringify(u.badges || ["6A7"]),
        role: u.role === "teacher" ? "teacher" : "student",
        stars: 0,
        salt: u.salt,
        password_hash: u.passwordHash,
        created_at: u.createdAt
      };
      s.users.push(row);
      save();
      return row;
    },
    updateUserProfile(id, fields) {
      const row = findUser(id);
      if (!row) return null;
      row.display_name = fields.displayName;
      row.pronouns = fields.pronouns;
      row.custom_status = fields.customStatus;
      row.bio = fields.bio;
      row.presence = fields.presence;
      if (fields.role === "teacher" || fields.role === "student") row.role = fields.role;
      save();
      return row;
    },
    touchUser(id, at) {
      const row = findUser(id);
      if (!row) return;
      row.last_seen = at === undefined ? Date.now() : at;
      save();
    },
    awardUserStars(id, delta) {
      const row = findUser(id);
      if (!row) return null;
      row.stars = Math.max(0, (Number(row.stars) || 0) + (Number(delta) || 1));
      save();
      return formatUserRow(row);
    },
    setUserRole(id, role) {
      const row = findUser(id);
      if (!row) return null;
      row.role = role === "teacher" ? "teacher" : "student";
      save();
      return formatUserRow(row);
    },
    adminUpdateUser(id, fields) {
      const row = findUser(id);
      if (!row) return null;
      row.display_name = fields.displayName;
      row.badges_json = JSON.stringify(fields.badges);
      if (fields.salt && fields.passwordHash) {
        row.salt = fields.salt;
        row.password_hash = fields.passwordHash;
      }
      save();
      return row;
    },
    deleteUser(id) {
      const s = load();
      s.users = s.users.filter((u) => u.id !== id);
      s.messages = s.messages.filter((m) => m.author_id !== id);
      s.submissions = s.submissions.filter((sub) => sub.author_id !== id);
      s.friendships = s.friendships.filter((f) => f.requester_id !== id && f.addressee_id !== id);
      s.call_participants = s.call_participants.filter((cp) => cp.user_id !== id);
      save();
    },

    getGroupById(groupId) {
      const g = load().chat_groups.find((x) => x.id === groupId);
      if (!g) return null;
      return { id: g.id, name: g.name, ownerId: g.owner_id, members: g.members || [], createdAt: g.created_at };
    },
    canAccessChannel(userId, channel) {
      if (TEXT_CHANNEL_IDS.has(channel)) return true;
      if (!userId) return false;
      if (channel.startsWith("dm:")) {
        const parts = channel.split(":");
        return parts.length === 3 && (parts[1] === userId || parts[2] === userId);
      }
      if (channel.startsWith("grp:")) {
        const g = this.getGroupById(channel.slice(4));
        return Boolean(g && g.members.includes(userId));
      }
      return false;
    },
    canAccessCallRoom(userId, roomId) {
      if (CALL_ROOM_IDS.has(roomId)) return true;
      return this.canAccessChannel(userId, roomId);
    },

    sendFriendRequest(requesterId, targetUsername) {
      const s = load();
      const target = this.getUserByUsername(String(targetUsername || "").trim());
      if (!target) return { ok: false, error: `Không tìm thấy người dùng "@${targetUsername}".` };
      if (target.id === requesterId) return { ok: false, error: "Bạn không thể tự kết bạn với chính mình." };
      const existing = s.friendships.find(
        (f) => (f.requester_id === requesterId && f.addressee_id === target.id) || (f.requester_id === target.id && f.addressee_id === requesterId)
      );
      if (existing) {
        if (existing.status === "accepted") return { ok: false, error: `Bạn và @${target.username} đã là bạn bè.` };
        if (existing.requester_id === target.id) {
          existing.status = "accepted";
          save();
          return { ok: true, status: "accepted", message: `Đã trở thành bạn bè với @${target.username}!` };
        }
        return { ok: false, error: `Đã gửi lời mời kết bạn tới @${target.username} trước đó.` };
      }
      s.friendships.push({
        id: `fr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        requester_id: requesterId,
        addressee_id: target.id,
        status: "pending",
        created_at: new Date().toISOString()
      });
      save();
      return { ok: true, status: "pending", message: `Đã gửi lời mời kết bạn tới @${target.username}!` };
    },
    respondFriendRequest(userId, requestId, accept) {
      const s = load();
      const row = s.friendships.find((f) => f.id === requestId && f.addressee_id === userId);
      if (!row) return { ok: false, error: "Không tìm thấy lời mời kết bạn." };
      if (accept) {
        row.status = "accepted";
        save();
        return { ok: true, status: "accepted" };
      }
      s.friendships = s.friendships.filter((f) => f.id !== requestId);
      save();
      return { ok: true, status: "declined" };
    },
    removeFriend(userId, friendUserId) {
      const s = load();
      s.friendships = s.friendships.filter(
        (f) => !((f.requester_id === userId && f.addressee_id === friendUserId) || (f.requester_id === friendUserId && f.addressee_id === userId))
      );
      save();
    },
    getFriendshipsForUser(userId) {
      if (!userId) return { friends: [], incoming: [], outgoing: [] };
      const rows = load().friendships.filter((f) => f.requester_id === userId || f.addressee_id === userId);
      const friends = [];
      const incoming = [];
      const outgoing = [];
      for (const r of rows) {
        const otherId = r.requester_id === userId ? r.addressee_id : r.requester_id;
        const other = formatUserRow(findUser(otherId));
        if (!other) continue;
        if (r.status === "accepted") friends.push({ requestId: r.id, dmChannel: makeDmChannelId(userId, other.id), user: other });
        else if (r.addressee_id === userId) incoming.push({ requestId: r.id, user: other, createdAt: r.created_at });
        else outgoing.push({ requestId: r.id, user: other, createdAt: r.created_at });
      }
      return { friends, incoming, outgoing };
    },
    createGroup({ name, ownerId, memberUsernames }) {
      const s = load();
      const id = `g${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
      const memberSet = new Set([ownerId]);
      for (const uname of memberUsernames || []) {
        const u = this.getUserByUsername(String(uname || "").trim().replace(/^@/, ""));
        if (u) memberSet.add(u.id);
      }
      s.chat_groups.unshift({
        id,
        name: String(name || "Nhóm 6A7").trim().slice(0, 48),
        owner_id: ownerId,
        members: Array.from(memberSet),
        created_at: new Date().toISOString()
      });
      save();
      return this.listGroupsForUser(ownerId).find((g) => g.id === id);
    },
    addGroupMember(groupId, requesterId, targetUsername) {
      const s = load();
      const g = s.chat_groups.find((x) => x.id === groupId);
      if (!g || !(g.members || []).includes(requesterId)) return { ok: false, error: "Bạn không thuộc nhóm này." };
      const u = this.getUserByUsername(String(targetUsername || "").trim().replace(/^@/, ""));
      if (!u) return { ok: false, error: `Không tìm thấy @${targetUsername}.` };
      if (g.members.includes(u.id)) return { ok: false, error: `@${u.username} đã có trong nhóm.` };
      g.members.push(u.id);
      save();
      return { ok: true, group: this.listGroupsForUser(requesterId).find((x) => x.id === groupId) };
    },
    leaveGroup(groupId, userId) {
      const s = load();
      const g = s.chat_groups.find((x) => x.id === groupId);
      if (!g) return;
      g.members = (g.members || []).filter((m) => m !== userId);
      if (g.members.length === 0) s.chat_groups = s.chat_groups.filter((x) => x.id !== groupId);
      save();
    },
    listGroupsForUser(userId) {
      if (!userId) return [];
      return load().chat_groups
        .filter((g) => (g.members || []).includes(userId))
        .map((g) => ({
          id: g.id,
          channelId: `grp:${g.id}`,
          name: g.name,
          ownerId: g.owner_id,
          members: (g.members || []).map((mid) => formatUserRow(findUser(mid))).filter(Boolean),
          createdAt: g.created_at
        }));
    },

    listMessages(channel, limit) {
      const s = load();
      return s.messages
        .filter((m) => m.channel === channel)
        .slice(-(limit || 100))
        .map((m) => {
          const u = findUser(m.author_id) || { username: "6a7", display_name: "6A7", avatar_color: "#1D63DC", role: "student" };
          return {
            id: m.id,
            channel: m.channel,
            authorId: m.author_id,
            username: u.username,
            displayName: u.display_name,
            avatarColor: u.avatar_color,
            role: u.role || "student",
            text: m.text || "",
            reactions: m.reactions || {},
            pinned: Boolean(m.pinned),
            attachment: m.attachment || null,
            createdAt: m.created_at
          };
        });
    },
    getMessageAttachment(id) {
      const m = load().messages.find((x) => x.id === id);
      return m && m.attachment && m.attachment.dataUrl ? { channel: m.channel, mime: m.attachment.mime || "application/octet-stream", name: m.attachment.name || "file", dataUrl: m.attachment.dataUrl } : null;
    },
    listAllMessages(limit) {
      const s = load();
      return s.messages
        .slice()
        .reverse()
        .slice(0, limit || 200)
        .map((m) => {
          const u = findUser(m.author_id) || { username: "6a7", display_name: "6A7" };
          return {
            id: m.id,
            channel: m.channel,
            authorId: m.author_id,
            username: u.username,
            displayName: u.display_name,
            text: m.text || "",
            attachmentKind: m.attachment ? m.attachment.kind : "",
            attachmentName: m.attachment ? m.attachment.name : "",
            attachmentSize: m.attachment ? m.attachment.size : 0,
            createdAt: m.created_at
          };
        });
    },
    countMessages() {
      return load().messages.length;
    },
    createMessage(m) {
      const s = load();
      s.messages.push({
        id: m.id,
        channel: m.channel,
        author_id: m.authorId,
        text: m.text || "",
        attachment: m.attachment || null,
        reactions: {},
        pinned: false,
        created_at: m.createdAt
      });
      if (s.messages.length > 600) s.messages = s.messages.slice(-600);
      save();
    },
    toggleMessageReaction(msgId, userId, emoji) {
      const s = load();
      const m = s.messages.find((x) => x.id === msgId);
      if (!m) return null;
      m.reactions = m.reactions || {};
      const list = Array.isArray(m.reactions[emoji]) ? m.reactions[emoji] : [];
      const idx = list.indexOf(userId);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(userId);
      if (list.length) m.reactions[emoji] = list;
      else delete m.reactions[emoji];
      save();
      return m.reactions;
    },
    toggleMessagePin(msgId) {
      const s = load();
      const m = s.messages.find((x) => x.id === msgId);
      if (!m) return null;
      m.pinned = !m.pinned;
      save();
      return Boolean(m.pinned);
    },
    deleteMessage(id) {
      const s = load();
      s.messages = s.messages.filter((m) => m.id !== id);
      save();
    },
    clearMessages(channel) {
      const s = load();
      s.messages = channel === "all" ? [] : s.messages.filter((m) => m.channel !== channel);
      save();
    },

    getSubmission(slug) {
      return load().submissions.find((x) => x.slug === slug) || null;
    },
    listSubmissions(includeLength) {
      return load().submissions
        .slice()
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
        .map((r) => {
          const u = findUser(r.author_id) || { username: "6a7", display_name: "6A7" };
          const base = {
            slug: r.slug,
            title: r.title,
            fileName: r.file_name,
            authorUsername: u.username,
            authorDisplayName: u.display_name,
            urlPath: `/${r.slug}`,
            updatedAt: r.updated_at
          };
          if (includeLength) base.sizeBytes = (r.html_content || "").length;
          return base;
        });
    },
    upsertSubmission(sub, isUpdate) {
      const s = load();
      const existing = s.submissions.find((x) => x.slug === sub.slug);
      if (existing || isUpdate) {
        if (existing) {
          existing.title = sub.title;
          existing.file_name = sub.fileName;
          existing.html_content = sub.htmlContent;
          existing.updated_at = sub.updatedAt;
        }
      } else {
        s.submissions.push({
          slug: sub.slug,
          title: sub.title,
          file_name: sub.fileName,
          author_id: sub.authorId,
          html_content: sub.htmlContent,
          created_at: sub.createdAt,
          updated_at: sub.updatedAt
        });
      }
      save();
    },
    deleteSubmission(slug) {
      const s = load();
      s.submissions = s.submissions.filter((x) => x.slug !== slug);
      save();
    },

    listProjects(limit) {
      return load().projects.slice(0, limit || 60).map((p) => {
        const u = findUser(p.author_id) || { username: "6a7", display_name: "Thành viên 6A7", avatar_color: "#1D63DC" };
        return {
          id: p.id,
          slug: p.slug || "",
          title: p.title,
          description: p.description || "",
          category: p.category,
          authorId: p.author_id,
          authorUsername: u.username,
          authorDisplayName: u.display_name,
          authorColor: u.avatar_color,
          authorRole: p.author_role || "student",
          thumbnailData: p.thumbnail_data || "",
          likes: p.likes || [],
          comments: p.comments || [],
          createdAt: p.created_at
        };
      });
    },
    getProjectById(id) {
      const p = load().projects.find((x) => x.id === id);
      if (!p) return null;
      const u = findUser(p.author_id) || { username: "6a7", display_name: "Thành viên 6A7", avatar_color: "#1D63DC" };
      return {
        id: p.id,
        slug: p.slug || "",
        title: p.title,
        description: p.description || "",
        category: p.category,
        authorId: p.author_id,
        authorUsername: u.username,
        authorDisplayName: u.display_name,
        authorColor: u.avatar_color,
        authorRole: p.author_role || "student",
        thumbnailData: p.thumbnail_data || "",
        payloadData: p.payload_data,
        likes: p.likes || [],
        comments: p.comments || [],
        createdAt: p.created_at
      };
    },
    createProject(proj) {
      const s = load();
      s.projects.unshift({
        id: proj.id,
        slug: proj.slug || "",
        title: proj.title,
        description: proj.description || "",
        category: proj.category,
        author_id: proj.authorId,
        author_role: proj.authorRole || "student",
        thumbnail_data: proj.thumbnailData || "",
        payload_data: proj.payloadData,
        likes: [],
        comments: [],
        created_at: proj.createdAt
      });
      if (s.projects.length > 80) s.projects = s.projects.slice(0, 80);
      save();
      return this.getProjectById(proj.id);
    },
    toggleProjectLike(projectId, userId) {
      const s = load();
      const p = s.projects.find((x) => x.id === projectId);
      if (!p) return null;
      p.likes = p.likes || [];
      const idx = p.likes.indexOf(userId);
      if (idx >= 0) p.likes.splice(idx, 1);
      else p.likes.push(userId);
      save();
      return p.likes;
    },
    addProjectComment(projectId, comment) {
      const s = load();
      const p = s.projects.find((x) => x.id === projectId);
      if (!p) return null;
      p.comments = p.comments || [];
      p.comments.push(comment);
      if (p.comments.length > 60) p.comments = p.comments.slice(-60);
      save();
      return p.comments;
    },
    deleteProject(id) {
      const s = load();
      s.projects = s.projects.filter((x) => x.id !== id);
      save();
    },

    listClassroomItems() {
      return load().classroom_items.slice(0, 120).map((c) => {
        const u = findUser(c.author_id) || { username: "6a7", display_name: "6A7", role: "student" };
        return {
          id: c.id,
          kind: c.kind,
          title: c.title,
          data: c.data || {},
          authorId: c.author_id,
          authorUsername: u.username,
          authorDisplayName: u.display_name,
          authorRole: u.role || "student",
          createdAt: c.created_at
        };
      });
    },
    createClassroomItem(item) {
      const s = load();
      s.classroom_items.unshift({
        id: item.id,
        kind: item.kind,
        title: item.title,
        data: item.data || {},
        author_id: item.authorId,
        created_at: item.createdAt
      });
      if (s.classroom_items.length > 150) s.classroom_items = s.classroom_items.slice(0, 150);
      save();
      return item;
    },
    updateClassroomItemData(id, dataObj) {
      const s = load();
      const c = s.classroom_items.find((x) => x.id === id);
      if (c) {
        c.data = dataObj || {};
        save();
      }
    },
    getClassroomItemById(id) {
      const c = load().classroom_items.find((x) => x.id === id);
      if (!c) return null;
      return { id: c.id, kind: c.kind, title: c.title, data: c.data || {}, authorId: c.author_id, createdAt: c.created_at };
    },
    deleteClassroomItem(id) {
      const s = load();
      s.classroom_items = s.classroom_items.filter((x) => x.id !== id);
      save();
    },

    pruneStaleCalls() {
      const s = load();
      const now = Date.now();
      const pBefore = s.call_participants.length;
      const sBefore = s.call_signals.length;
      s.call_participants = s.call_participants.filter((c) => c.last_seen >= now - 45000);
      s.call_signals = s.call_signals.filter((sig) => sig.created_ms >= now - 60000);
      if (s.call_participants.length !== pBefore || s.call_signals.length !== sBefore) save();
    },
    getCallCounts() {
      const counts = {};
      for (const c of load().call_participants) if (Number(c.last_seen) > Date.now() - 45000) counts[c.room_id] = (counts[c.room_id] || 0) + 1;
      return counts;
    },
    listCallParticipants(roomId) {
      return load().call_participants
        .filter((c) => c.room_id === roomId)
        .map((c) => {
          const u = findUser(c.user_id) || { username: "6a7", display_name: "6A7", avatar_color: "#1D63DC" };
          return {
            peerId: c.peer_id,
            userId: c.user_id,
            username: u.username,
            displayName: u.display_name,
            avatarColor: u.avatar_color,
            muted: Boolean(c.muted),
            video: Boolean(c.video),
            lastSeen: c.last_seen
          };
        });
    },
    listAllCalls() {
      return load().call_participants.map((c) => {
        const u = findUser(c.user_id) || { username: "6a7", display_name: "6A7" };
        return {
          roomId: c.room_id,
          peerId: c.peer_id,
          username: u.username,
          displayName: u.display_name,
          muted: Boolean(c.muted),
          video: Boolean(c.video),
          lastSeen: c.last_seen
        };
      });
    },
    joinCall(c) {
      const s = load();
      s.call_participants = s.call_participants.filter((x) => !(x.room_id === c.roomId && x.peer_id === c.peerId));
      s.call_participants.push({
        room_id: c.roomId,
        peer_id: c.peerId,
        user_id: c.userId,
        muted: Boolean(c.muted),
        video: Boolean(c.video),
        last_seen: Date.now()
      });
      save();
      return this.listCallParticipants(c.roomId);
    },
    addSignal(sig) {
      const s = load();
      s.call_signals.push({
        id: Date.now() + Math.random(),
        room_id: sig.roomId,
        from_peer_id: sig.fromPeerId,
        to_peer_id: sig.toPeerId,
        sig_type: sig.type,
        sig_data: sig.data,
        created_ms: Date.now()
      });
      save();
    },
    pollCall(roomId, peerId, muted, video) {
      const s = load();
      const me = s.call_participants.find((x) => x.room_id === roomId && x.peer_id === peerId);
      if (me) {
        me.muted = Boolean(muted);
        me.video = Boolean(video);
        me.last_seen = Date.now();
      }
      const inbox = [];
      const keep = [];
      for (const sig of s.call_signals) {
        if (sig.room_id === roomId && sig.to_peer_id === peerId) {
          inbox.push({ id: sig.id, fromPeerId: sig.from_peer_id, toPeerId: sig.to_peer_id, type: sig.sig_type, data: sig.sig_data });
        } else {
          keep.push(sig);
        }
      }
      s.call_signals = keep;
      save();
      return { participants: this.listCallParticipants(roomId), signals: inbox };
    },
    leaveCall(roomId, peerId) {
      const s = load();
      s.call_participants = s.call_participants.filter((x) => !(x.room_id === roomId && x.peer_id === peerId));
      save();
    },
    clearAllCalls() {
      const s = load();
      s.call_participants = [];
      s.call_signals = [];
      save();
    },

    /* ---------- Generic Content Store (v2) ---------- */
    docList(coll) {
      return load().docs
        .filter((d) => d.coll === coll)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((d) => formatDoc(d.coll, d.id, d.data, d.created_at, d.updated_at));
    },
    docGet(coll, id) {
      const d = load().docs.find((x) => x.coll === coll && x.id === id);
      return d ? formatDoc(d.coll, d.id, d.data, d.created_at, d.updated_at) : null;
    },
    docPut(coll, id, data) {
      const s = load();
      const now = new Date().toISOString();
      const clean = { ...(data || {}) };
      delete clean.id; delete clean.coll; delete clean.updatedAt;
      const existing = s.docs.find((x) => x.coll === coll && x.id === id);
      if (existing) {
        existing.data = clean;
        existing.updated_at = now;
      } else {
        s.docs.push({ coll, id, data: clean, created_at: clean.createdAt || now, updated_at: now });
      }
      save();
      return this.docGet(coll, id);
    },
    docDelete(coll, id) {
      const s = load();
      s.docs = s.docs.filter((x) => !(x.coll === coll && x.id === id));
      save();
    },
    docCounts() {
      const out = {};
      for (const d of load().docs) out[d.coll] = (out[d.coll] || 0) + 1;
      return out;
    },
    docTrim(coll, keep) {
      const s = load();
      const mine = s.docs.filter((d) => d.coll === coll).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      const drop = new Set(mine.slice(keep).map((d) => d.id));
      if (!drop.size) return;
      s.docs = s.docs.filter((d) => !(d.coll === coll && drop.has(d.id)));
      save();
    },
    mediaPut(m) {
      const s = load();
      s.media = s.media.filter((x) => x.id !== m.id);
      s.media.push({
        id: m.id, mime: m.mime, size: m.size || 0, kind: m.kind || "image", name: m.name || "",
        owner_id: m.ownerId || "", width: m.width || 0, height: m.height || 0, data: m.data,
        created_at: m.createdAt || new Date().toISOString()
      });
      save();
      return this.mediaMeta(m.id);
    },
    mediaGet(id) {
      return load().media.find((x) => x.id === id) || null;
    },
    mediaMeta(id) {
      const r = load().media.find((x) => x.id === id);
      return r ? { id: r.id, mime: r.mime, size: r.size, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, createdAt: r.created_at } : null;
    },
    mediaList() {
      return load().media
        .slice()
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((r) => ({ id: r.id, mime: r.mime, size: r.size, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, createdAt: r.created_at }));
    },
    mediaDelete(id) {
      const s = load();
      s.media = s.media.filter((x) => x.id !== id);
      save();
    },
    exportContent() {
      const s = load();
      return {
        docs: s.docs.map((d) => ({ coll: d.coll, id: d.id, data: d.data, createdAt: d.created_at, updatedAt: d.updated_at })),
        media: s.media.map((r) => ({ id: r.id, mime: r.mime, size: r.size, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, data: r.data, createdAt: r.created_at })),
        projects: s.projects.map((p) => ({ id: p.id, slug: p.slug, title: p.title, description: p.description, category: p.category, authorId: p.author_id, authorRole: p.author_role, thumbnailData: p.thumbnail_data, payloadData: p.payload_data, likes: p.likes || [], comments: p.comments || [], createdAt: p.created_at })),
        submissions: s.submissions.map((sub) => ({ slug: sub.slug, title: sub.title, fileName: sub.file_name, authorId: sub.author_id, htmlContent: sub.html_content, createdAt: sub.created_at, updatedAt: sub.updated_at })),
        classroomItems: s.classroom_items.map((c) => ({ id: c.id, kind: c.kind, title: c.title, data: c.data || {}, authorId: c.author_id, createdAt: c.created_at }))
      };
    },
    importContent(payload) {
      const s = load();
      let docs = 0;
      let media = 0;
      let extras = 0;
      const now = new Date().toISOString();
      for (const d of payload.docs || []) {
        if (!d || !d.coll || !d.id) continue;
        s.docs = s.docs.filter((x) => !(x.coll === d.coll && x.id === d.id));
        s.docs.push({ coll: String(d.coll), id: String(d.id), data: d.data || {}, created_at: d.createdAt || now, updated_at: d.updatedAt || now });
        docs++;
      }
      for (const m of payload.media || []) {
        if (!m || !m.id || !m.data) continue;
        s.media = s.media.filter((x) => x.id !== m.id);
        s.media.push({ id: m.id, mime: m.mime, size: m.size || 0, kind: m.kind || "image", name: m.name || "", owner_id: m.ownerId || "", width: m.width || 0, height: m.height || 0, data: m.data, created_at: m.createdAt || now });
        media++;
      }
      for (const p of payload.projects || []) {
        if (!p || !p.id || !p.title || !p.payloadData) continue;
        s.projects = s.projects.filter((x) => x.id !== p.id);
        s.projects.push({ id: String(p.id), slug: p.slug || "", title: String(p.title), description: String(p.description || ""), category: String(p.category || "web"), author_id: String(p.authorId || "admin-6a7"), author_role: String(p.authorRole || "student"), thumbnail_data: p.thumbnailData || "", payload_data: String(p.payloadData), likes: p.likes || [], comments: p.comments || [], created_at: p.createdAt || now });
        extras++;
      }
      for (const c of payload.classroomItems || []) {
        if (!c || !c.id || !c.kind || !c.title) continue;
        s.classroom_items = s.classroom_items.filter((x) => x.id !== c.id);
        s.classroom_items.push({ id: String(c.id), kind: String(c.kind), title: String(c.title), data: c.data || {}, author_id: String(c.authorId || "admin-6a7"), created_at: c.createdAt || now });
        extras++;
      }
      for (const sub of payload.submissions || []) {
        if (!sub || !sub.slug || !sub.htmlContent) continue;
        s.submissions = s.submissions.filter((x) => x.slug !== sub.slug);
        s.submissions.push({ slug: String(sub.slug), title: String(sub.title || sub.slug), file_name: String(sub.fileName || "index.html"), author_id: String(sub.authorId || "admin-6a7"), html_content: String(sub.htmlContent), created_at: sub.createdAt || now, updated_at: sub.updatedAt || now });
        extras++;
      }
      save();
      return { docs, media, extras };
    }
  };
}

/* Engine selection (async):
   - MONGODB_URI set  -> MongoDB (Atlas). Connection errors are thrown, never silently
     replaced by another engine, so data never splits across two databases.
   - otherwise        -> local SQLite file, or the JSON fallback on serverless hosts. */
let repoPromise = null;
function getRepo() {
  if (!repoPromise) {
    repoPromise = (async () => {
      /* 1) Supabase (Postgres over HTTPS: no connection pool to warm up on Vercel) */
      if (process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)) {
        const { createSupabaseRepo } = require("./supabase");
        return createSupabaseRepo(module.exports);
      }
      /* 2) MongoDB */
      if (process.env.MONGODB_URI) {
        const { createMongoRepo } = require("./mongo");
        return createMongoRepo(module.exports);
      }
      return tryCreateSqliteRepo() || createServerlessFallbackRepo();
    })().catch((err) => {
      repoPromise = null;
      console.error("[db] Could not open the database:", err && err.message);
      throw err;
    });
  }
  return repoPromise;
}

async function validateSlug(repo, rawSlug, currentUser) {
  const cleaned = String(rawSlug || "").trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  if (!cleaned) {
    return { ok: false, code: "EMPTY_SLUG", normalized: "", reason: "Vui lòng nhập đường dẫn." };
  }
  if (cleaned.includes("/") || cleaned.includes(".") || cleaned.includes("..")) {
    return { ok: false, code: "INVALID_PATH", normalized: cleaned, reason: "Đường dẫn chỉ gồm 1 cấp, không chứa dấu chấm hoặc dấu gạch chéo." };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(cleaned)) {
    return { ok: false, code: "INVALID_FORMAT", normalized: cleaned, reason: "Chỉ dùng chữ thường a-z, số 0-9 và dấu gạch ngang (2–60 ký tự)." };
  }
  if (RESERVED_ROOT_SLUGS.has(cleaned) || /^google[a-z0-9]*$/i.test(cleaned) || collidesWithRootFilesystem(cleaned)) {
    return { ok: false, code: "ROOT_COLLISION", normalized: cleaned, reason: `Đường dẫn "/${cleaned}" trùng với đường dẫn gốc (root) hoặc tệp hệ thống.` };
  }
  const existing = await repo.getSubmission(cleaned);
  if (existing) {
    if (currentUser && existing.author_id === currentUser.id) {
      return { ok: true, isUpdate: true, normalized: cleaned, reason: `Hợp lệ — sẽ cập nhật bài làm của bạn tại /${cleaned}.` };
    }
    return { ok: false, code: "SLUG_TAKEN", normalized: cleaned, reason: `Đường dẫn "/${cleaned}" đã có thành viên khác sử dụng.` };
  }
  return { ok: true, isUpdate: false, normalized: cleaned, reason: `Đường dẫn "/${cleaned}" hợp lệ và không trùng root.` };
}

module.exports = {
  ROOT_DIR,
  ADMIN_USERNAME,
  CHANNELS,
  TEXT_CHANNEL_IDS,
  CALL_ROOM_IDS,
  getRepo,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  signAdminToken,
  verifyAdminToken,
  getAvatarColor,
  formatUserRow,
  validateSlug,
  makeDmChannelId,
  formatDoc
};
