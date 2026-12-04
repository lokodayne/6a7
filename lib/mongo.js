"use strict";

/* ========================================================================
   ENGINE 3: MongoDB (MongoDB Atlas or any mongodb:// server)
   Enabled automatically when MONGODB_URI is set. Every method returns the
   same shapes as the SQLite / JSON engines in lib/db.js, so the API and the
   website do not change. All methods are async.

   Collections (documents keep the original SQLite column names):
     meta, users, messages, submissions, friendships, chat_groups, projects,
     classroom_items, docs, media, call_participants, call_signals
   ======================================================================== */

const crypto = require("crypto");

const PRESENCE_ORDER = { online: 0, idle: 1, dnd: 2, invisible: 3 };
const NO_ID = { projection: { _id: 0 } };

/* Reuse one client across hot reloads / serverless invocations */
function getClientPromise(uri) {
  const g = globalThis;
  if (!g.__6a7MongoClients) g.__6a7MongoClients = new Map();
  if (!g.__6a7MongoClients.has(uri)) {
    const { MongoClient } = require("mongodb");
    const client = new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 10000, appName: "6a7-animation" });
    const p = client.connect().catch((err) => {
      g.__6a7MongoClients.delete(uri);
      throw err;
    });
    g.__6a7MongoClients.set(uri, p);
  }
  return g.__6a7MongoClients.get(uri);
}

async function ensureIndexes(db) {
  await Promise.all([
    db.collection("users").createIndex({ username_lc: 1 }, { unique: true }),
    db.collection("messages").createIndex({ channel: 1, created_at: 1 }),
    db.collection("messages").createIndex({ created_at: -1 }),
    db.collection("submissions").createIndex({ updated_at: -1 }),
    db.collection("friendships").createIndex({ requester_id: 1 }),
    db.collection("friendships").createIndex({ addressee_id: 1 }),
    db.collection("chat_groups").createIndex({ members: 1 }),
    db.collection("projects").createIndex({ created_at: -1 }),
    db.collection("classroom_items").createIndex({ created_at: -1 }),
    db.collection("docs").createIndex({ coll: 1, created_at: -1 }),
    db.collection("media").createIndex({ created_at: -1 }),
    db.collection("call_participants").createIndex({ room_id: 1, last_seen: -1 }),
    db.collection("call_signals").createIndex({ room_id: 1, to_peer_id: 1, created_ms: 1 })
  ]);
}

async function createMongoRepo(lib) {
  const {
    ADMIN_USERNAME, TEXT_CHANNEL_IDS, CALL_ROOM_IDS,
    hashPassword, verifyPassword, formatUserRow, formatDoc, makeDmChannelId
  } = lib;
  const uri = process.env.MONGODB_URI;
  const client = await getClientPromise(uri);
  const db = client.db(process.env.MONGODB_DB || "6a7");
  const c = (name) => db.collection(name);

  const g = globalThis;
  if (!g.__6a7MongoInit) g.__6a7MongoInit = new Map();
  if (!g.__6a7MongoInit.has(uri)) {
    g.__6a7MongoInit.set(uri, (async () => {
      await ensureIndexes(db);
      /* Seed the admin account and PIN only if they do not exist yet */
      if (!(await c("users").findOne({ username_lc: ADMIN_USERNAME }))) {
        const cred = hashPassword(process.env.ADMIN_PASSWORD || "tapthe6a7");
        await c("users").insertOne({
          _id: "admin-6a7", id: "admin-6a7", username: ADMIN_USERNAME, username_lc: ADMIN_USERNAME,
          display_name: "Admin 6A7", pronouns: "", custom_status: "", bio: "", presence: "online",
          avatar_color: "#0F2547", badges_json: '["Admin","6A7"]', role: "teacher", stars: 0,
          salt: cred.salt, password_hash: cred.hash, created_at: new Date().toISOString()
        });
      }
      if (!(await c("meta").findOne({ _id: "admin_pin_hash" }))) {
        const pin = hashPassword(process.env.ADMIN_PIN || "1315");
        await c("meta").updateOne({ _id: "admin_pin_salt" }, { $set: { value: pin.salt } }, { upsert: true });
        await c("meta").updateOne({ _id: "admin_pin_hash" }, { $set: { value: pin.hash } }, { upsert: true });
      }
    })().catch((err) => {
      g.__6a7MongoInit.delete(uri);
      throw err;
    }));
  }
  await g.__6a7MongoInit.get(uri);

  const getMeta = async (key) => ((await c("meta").findOne({ _id: key })) || {}).value;
  const userMap = async (ids) => {
    const list = await c("users").find({ id: { $in: Array.from(new Set(ids)) } }, NO_ID).toArray();
    return new Map(list.map((u) => [u.id, u]));
  };

  let cachedSecret = null;

  const repo = {
    engine: "mongodb",
    filePath: "",

    async getDbSizeBytes() {
      try {
        const s = await db.stats();
        return Number(s.dataSize || 0) + Number(s.indexSize || 0);
      } catch {
        return 0;
      }
    },
    async getAuthSecret() {
      if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
      if (cachedSecret) return cachedSecret;
      let v = await getMeta("auth_secret");
      if (!v) {
        const gen = crypto.randomBytes(32).toString("hex");
        await c("meta").updateOne({ _id: "auth_secret" }, { $setOnInsert: { value: gen } }, { upsert: true });
        v = await getMeta("auth_secret");
      }
      cachedSecret = v;
      return v;
    },
    async verifyAdminPin(pin) {
      const salt = await getMeta("admin_pin_salt");
      const hash = await getMeta("admin_pin_hash");
      return Boolean(salt && hash && verifyPassword(String(pin || "").trim(), salt, hash));
    },

    /* ---------- Users ---------- */
    async getUserById(id) {
      return (await c("users").findOne({ id: String(id) }, NO_ID)) || null;
    },
    async getUserByUsername(username) {
      return (await c("users").findOne({ username_lc: String(username || "").toLowerCase() }, NO_ID)) || null;
    },
    async ensureUserFromTokenPayload(payload) {
      if (!payload || !payload.id || !payload.username) return null;
      return (await this.getUserById(payload.id)) || (await this.getUserByUsername(payload.username)) || null;
    },
    async listUsers() {
      const rows = await c("users").find({}, NO_ID).toArray();
      return rows
        .sort((a, b) => (PRESENCE_ORDER[a.presence] ?? 4) - (PRESENCE_ORDER[b.presence] ?? 4) || String(a.username).localeCompare(String(b.username)))
        .map(formatUserRow);
    },
    async createUser(u) {
      const row = {
        _id: u.id, id: u.id, username: u.username, username_lc: String(u.username).toLowerCase(),
        display_name: u.displayName, pronouns: "", custom_status: "", bio: "", presence: "online",
        avatar_color: u.avatarColor, badges_json: JSON.stringify(u.badges || ["6A7"]),
        role: u.role === "teacher" ? "teacher" : "student", stars: 0,
        salt: u.salt, password_hash: u.passwordHash, created_at: u.createdAt
      };
      await c("users").insertOne(row);
      return this.getUserById(u.id);
    },
    async updateUserProfile(id, fields) {
      const set = {
        display_name: fields.displayName, pronouns: fields.pronouns, custom_status: fields.customStatus,
        bio: fields.bio, presence: fields.presence
      };
      if (fields.role === "teacher" || fields.role === "student") set.role = fields.role;
      await c("users").updateOne({ id }, { $set: set });
      return this.getUserById(id);
    },
    async touchUser(id, at) {
      await c("users").updateOne({ id }, { $set: { last_seen: at === undefined ? Date.now() : at } });
    },
    async awardUserStars(id, delta) {
      const row = await this.getUserById(id);
      if (!row) return null;
      await c("users").updateOne({ id }, { $set: { stars: Math.max(0, (Number(row.stars) || 0) + (Number(delta) || 1)) } });
      return formatUserRow(await this.getUserById(id));
    },
    async setUserRole(id, role) {
      const res = await c("users").updateOne({ id }, { $set: { role: role === "teacher" ? "teacher" : "student" } });
      if (!res.matchedCount) return null;
      return formatUserRow(await this.getUserById(id));
    },
    async adminUpdateUser(id, fields) {
      const set = { display_name: fields.displayName, badges_json: JSON.stringify(fields.badges) };
      if (fields.salt && fields.passwordHash) {
        set.salt = fields.salt;
        set.password_hash = fields.passwordHash;
      }
      await c("users").updateOne({ id }, { $set: set });
      return this.getUserById(id);
    },
    async deleteUser(id) {
      await Promise.all([
        c("users").deleteOne({ id }),
        c("messages").deleteMany({ author_id: id }),
        c("submissions").deleteMany({ author_id: id }),
        c("friendships").deleteMany({ $or: [{ requester_id: id }, { addressee_id: id }] }),
        c("call_participants").deleteMany({ user_id: id })
      ]);
    },

    /* ---------- Channel access ---------- */
    async getGroupById(groupId) {
      const g2 = await c("chat_groups").findOne({ id: groupId }, NO_ID);
      if (!g2) return null;
      return { id: g2.id, name: g2.name, ownerId: g2.owner_id, members: g2.members || [], createdAt: g2.created_at };
    },
    async canAccessChannel(userId, channel) {
      if (TEXT_CHANNEL_IDS.has(channel)) return true;
      if (!userId) return false;
      if (channel.startsWith("dm:")) {
        const parts = channel.split(":");
        return parts.length === 3 && (parts[1] === userId || parts[2] === userId);
      }
      if (channel.startsWith("grp:")) {
        const grp = await this.getGroupById(channel.slice(4));
        return Boolean(grp && grp.members.includes(userId));
      }
      return false;
    },
    async canAccessCallRoom(userId, roomId) {
      if (CALL_ROOM_IDS.has(roomId)) return true;
      return this.canAccessChannel(userId, roomId);
    },

    /* ---------- Friends & groups ---------- */
    async sendFriendRequest(requesterId, targetUsername) {
      const target = await this.getUserByUsername(String(targetUsername || "").trim());
      if (!target) return { ok: false, error: `Không tìm thấy người dùng "@${targetUsername}".` };
      if (target.id === requesterId) return { ok: false, error: "Bạn không thể tự kết bạn với chính mình." };
      const existing = await c("friendships").findOne({
        $or: [{ requester_id: requesterId, addressee_id: target.id }, { requester_id: target.id, addressee_id: requesterId }]
      });
      if (existing) {
        if (existing.status === "accepted") return { ok: false, error: `Bạn và @${target.username} đã là bạn bè.` };
        if (existing.requester_id === target.id) {
          await c("friendships").updateOne({ _id: existing._id }, { $set: { status: "accepted" } });
          return { ok: true, status: "accepted", message: `Đã trở thành bạn bè với @${target.username}!` };
        }
        return { ok: false, error: `Đã gửi lời mời kết bạn tới @${target.username} trước đó.` };
      }
      const id = `fr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      await c("friendships").insertOne({ _id: id, id, requester_id: requesterId, addressee_id: target.id, status: "pending", created_at: new Date().toISOString() });
      return { ok: true, status: "pending", message: `Đã gửi lời mời kết bạn tới @${target.username}!` };
    },
    async respondFriendRequest(userId, requestId, accept) {
      const row = await c("friendships").findOne({ id: requestId });
      if (!row || row.addressee_id !== userId) return { ok: false, error: "Không tìm thấy lời mời kết bạn." };
      if (accept) {
        await c("friendships").updateOne({ id: requestId }, { $set: { status: "accepted" } });
        return { ok: true, status: "accepted" };
      }
      await c("friendships").deleteOne({ id: requestId });
      return { ok: true, status: "declined" };
    },
    async removeFriend(userId, friendUserId) {
      await c("friendships").deleteMany({
        $or: [{ requester_id: userId, addressee_id: friendUserId }, { requester_id: friendUserId, addressee_id: userId }]
      });
    },
    async getFriendshipsForUser(userId) {
      if (!userId) return { friends: [], incoming: [], outgoing: [] };
      const rows = await c("friendships").find({ $or: [{ requester_id: userId }, { addressee_id: userId }] }).sort({ created_at: -1 }).toArray();
      const users = await userMap(rows.map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id)));
      const friends = [];
      const incoming = [];
      const outgoing = [];
      for (const r of rows) {
        const otherId = r.requester_id === userId ? r.addressee_id : r.requester_id;
        const other = formatUserRow(users.get(otherId));
        if (!other) continue;
        if (r.status === "accepted") friends.push({ requestId: r.id, dmChannel: makeDmChannelId(userId, other.id), user: other });
        else if (r.addressee_id === userId) incoming.push({ requestId: r.id, user: other, createdAt: r.created_at });
        else outgoing.push({ requestId: r.id, user: other, createdAt: r.created_at });
      }
      return { friends, incoming, outgoing };
    },
    async createGroup({ name, ownerId, memberUsernames }) {
      const id = `g${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
      const memberSet = new Set([ownerId]);
      for (const uname of memberUsernames || []) {
        const u = await this.getUserByUsername(String(uname || "").trim().replace(/^@/, ""));
        if (u) memberSet.add(u.id);
      }
      await c("chat_groups").insertOne({
        _id: id, id, name: String(name || "Nhóm 6A7").trim().slice(0, 48), owner_id: ownerId,
        members: Array.from(memberSet), created_at: new Date().toISOString()
      });
      return (await this.listGroupsForUser(ownerId)).find((x) => x.id === id);
    },
    async addGroupMember(groupId, requesterId, targetUsername) {
      const grp = await this.getGroupById(groupId);
      if (!grp || !grp.members.includes(requesterId)) return { ok: false, error: "Bạn không thuộc nhóm này." };
      const u = await this.getUserByUsername(String(targetUsername || "").trim().replace(/^@/, ""));
      if (!u) return { ok: false, error: `Không tìm thấy @${targetUsername}.` };
      if (grp.members.includes(u.id)) return { ok: false, error: `@${u.username} đã có trong nhóm.` };
      await c("chat_groups").updateOne({ id: groupId }, { $addToSet: { members: u.id } });
      return { ok: true, group: (await this.listGroupsForUser(requesterId)).find((x) => x.id === groupId) };
    },
    async leaveGroup(groupId, userId) {
      const grp = await this.getGroupById(groupId);
      if (!grp) return;
      const next = grp.members.filter((m) => m !== userId);
      if (!next.length) await c("chat_groups").deleteOne({ id: groupId });
      else await c("chat_groups").updateOne({ id: groupId }, { $set: { members: next } });
    },
    async listGroupsForUser(userId) {
      if (!userId) return [];
      const rows = await c("chat_groups").find({ members: userId }).sort({ created_at: -1 }).toArray();
      const users = await userMap(rows.flatMap((r) => r.members || []));
      return rows.map((r) => ({
        id: r.id,
        channelId: `grp:${r.id}`,
        name: r.name,
        ownerId: r.owner_id,
        members: (r.members || []).map((mid) => formatUserRow(users.get(mid))).filter(Boolean),
        createdAt: r.created_at
      }));
    },

    /* ---------- Messages ---------- */
    async listMessages(channel, limit) {
      const rows = (await c("messages").find({ channel }).sort({ created_at: -1 }).limit(limit || 100).toArray()).reverse();
      const users = await userMap(rows.map((r) => r.author_id));
      return rows
        .filter((r) => users.has(r.author_id))
        .map((r) => {
          const u = users.get(r.author_id);
          return {
            id: r.id,
            channel: r.channel,
            authorId: r.author_id,
            username: u.username,
            displayName: u.display_name,
            avatarColor: u.avatar_color,
            role: u.role || "student",
            text: r.text || "",
            reactions: r.reactions || {},
            pinned: Boolean(r.pinned),
            attachment: r.attachment || null,
            createdAt: r.created_at
          };
        });
    },
    async getMessageAttachment(id) {
      const r = await c("messages").findOne({ id }, { projection: { channel: 1, attachment: 1 } });
      return r && r.attachment && r.attachment.dataUrl ? { channel: r.channel, mime: r.attachment.mime || "application/octet-stream", name: r.attachment.name || "file", dataUrl: r.attachment.dataUrl } : null;
    },
    async listAllMessages(limit) {
      const rows = await c("messages").find({}, { projection: { "attachment.dataUrl": 0 } }).sort({ created_at: -1 }).limit(limit || 200).toArray();
      const users = await userMap(rows.map((r) => r.author_id));
      return rows
        .filter((r) => users.has(r.author_id))
        .map((r) => {
          const u = users.get(r.author_id);
          return {
            id: r.id,
            channel: r.channel,
            authorId: r.author_id,
            username: u.username,
            displayName: u.display_name,
            text: r.text || "",
            attachmentKind: r.attachment ? r.attachment.kind || "" : "",
            attachmentName: r.attachment ? r.attachment.name || "" : "",
            attachmentSize: r.attachment ? Number(r.attachment.size) || 0 : 0,
            createdAt: r.created_at
          };
        });
    },
    async countMessages() {
      return c("messages").countDocuments();
    },
    async createMessage(m) {
      await c("messages").insertOne({
        _id: m.id, id: m.id, channel: m.channel, author_id: m.authorId, text: m.text || "",
        attachment: m.attachment || null, reactions: {}, pinned: false, created_at: m.createdAt
      });
    },
    async toggleMessageReaction(msgId, userId, emoji) {
      const row = await c("messages").findOne({ id: msgId }, { projection: { reactions: 1 } });
      if (!row) return null;
      const map = row.reactions && typeof row.reactions === "object" ? row.reactions : {};
      const list = Array.isArray(map[emoji]) ? map[emoji] : [];
      const idx = list.indexOf(userId);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(userId);
      if (list.length) map[emoji] = list;
      else delete map[emoji];
      await c("messages").updateOne({ id: msgId }, { $set: { reactions: map } });
      return map;
    },
    async toggleMessagePin(msgId) {
      const row = await c("messages").findOne({ id: msgId }, { projection: { pinned: 1 } });
      if (!row) return null;
      const next = !row.pinned;
      await c("messages").updateOne({ id: msgId }, { $set: { pinned: next } });
      return next;
    },
    async deleteMessage(id) {
      await c("messages").deleteOne({ id });
    },
    async clearMessages(channel) {
      await c("messages").deleteMany(channel === "all" ? {} : { channel });
    },

    /* ---------- HTML submissions ---------- */
    async getSubmission(slug) {
      return (await c("submissions").findOne({ slug }, NO_ID)) || null;
    },
    async listSubmissions(includeLength) {
      const fields = { _id: 0, slug: 1, title: 1, file_name: 1, author_id: 1, updated_at: 1 };
      if (includeLength) fields.html_content = 1;
      const rows = await c("submissions").find({}, { projection: fields }).sort({ updated_at: -1 }).toArray();
      const users = await userMap(rows.map((r) => r.author_id));
      return rows
        .filter((r) => users.has(r.author_id))
        .map((r) => {
          const u = users.get(r.author_id);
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
    async upsertSubmission(sub, isUpdate) {
      if (isUpdate) {
        await c("submissions").updateOne({ slug: sub.slug }, { $set: { title: sub.title, file_name: sub.fileName, html_content: sub.htmlContent, updated_at: sub.updatedAt } });
      } else {
        await c("submissions").insertOne({
          _id: sub.slug, slug: sub.slug, title: sub.title, file_name: sub.fileName, author_id: sub.authorId,
          html_content: sub.htmlContent, created_at: sub.createdAt, updated_at: sub.updatedAt
        });
      }
    },
    async deleteSubmission(slug) {
      await c("submissions").deleteOne({ slug });
    },

    /* ---------- Community projects ---------- */
    async listProjects(limit) {
      const rows = await c("projects").find({}, { projection: { _id: 0, payload_data: 0 } }).sort({ created_at: -1 }).limit(limit || 60).toArray();
      const users = await userMap(rows.map((r) => r.author_id));
      return rows.map((r) => projectOut(r, users.get(r.author_id), false));
    },
    async getProjectById(id) {
      const r = await c("projects").findOne({ id }, NO_ID);
      if (!r) return null;
      return projectOut(r, await this.getUserById(r.author_id), true);
    },
    async createProject(proj) {
      await c("projects").insertOne({
        _id: proj.id, id: proj.id, slug: proj.slug || null, title: proj.title, description: proj.description || "",
        category: proj.category, author_id: proj.authorId, author_role: proj.authorRole || "student",
        thumbnail_data: proj.thumbnailData || null, payload_data: proj.payloadData, likes: [], comments: [], created_at: proj.createdAt
      });
      return this.getProjectById(proj.id);
    },
    async toggleProjectLike(projectId, userId) {
      const row = await c("projects").findOne({ id: projectId }, { projection: { likes: 1 } });
      if (!row) return null;
      const likes = Array.isArray(row.likes) ? row.likes : [];
      const idx = likes.indexOf(userId);
      if (idx >= 0) likes.splice(idx, 1);
      else likes.push(userId);
      await c("projects").updateOne({ id: projectId }, { $set: { likes } });
      return likes;
    },
    async addProjectComment(projectId, comment) {
      const row = await c("projects").findOne({ id: projectId }, { projection: { comments: 1 } });
      if (!row) return null;
      const comments = [...(Array.isArray(row.comments) ? row.comments : []), comment].slice(-60);
      await c("projects").updateOne({ id: projectId }, { $set: { comments } });
      return comments;
    },
    async deleteProject(id) {
      await c("projects").deleteOne({ id });
    },

    /* ---------- Classroom hub ---------- */
    async listClassroomItems() {
      const rows = await c("classroom_items").find({}, NO_ID).sort({ created_at: -1 }).limit(120).toArray();
      const users = await userMap(rows.map((r) => r.author_id));
      return rows.map((r) => {
        const u = users.get(r.author_id);
        return {
          id: r.id,
          kind: r.kind,
          title: r.title,
          data: r.data || {},
          authorId: r.author_id,
          authorUsername: u ? u.username : "6a7",
          authorDisplayName: u ? u.display_name : "6A7",
          authorRole: (u && u.role) || "student",
          createdAt: r.created_at
        };
      });
    },
    async createClassroomItem(item) {
      await c("classroom_items").insertOne({
        _id: item.id, id: item.id, kind: item.kind, title: item.title, data: item.data || {}, author_id: item.authorId, created_at: item.createdAt
      });
      return item;
    },
    async updateClassroomItemData(id, dataObj) {
      await c("classroom_items").updateOne({ id }, { $set: { data: dataObj || {} } });
    },
    async getClassroomItemById(id) {
      const r = await c("classroom_items").findOne({ id }, NO_ID);
      if (!r) return null;
      return { id: r.id, kind: r.kind, title: r.title, data: r.data || {}, authorId: r.author_id, createdAt: r.created_at };
    },
    async deleteClassroomItem(id) {
      await c("classroom_items").deleteOne({ id });
    },

    /* ---------- Generic content store (v2) ---------- */
    async docList(coll) {
      const rows = await c("docs").find({ coll }).sort({ created_at: -1 }).toArray();
      return rows.map((r) => formatDoc(r.coll, r.id, r.data, r.created_at, r.updated_at));
    },
    async docGet(coll, id) {
      const r = await c("docs").findOne({ _id: `${coll}:${id}` });
      return r ? formatDoc(r.coll, r.id, r.data, r.created_at, r.updated_at) : null;
    },
    async docPut(coll, id, data) {
      const now = new Date().toISOString();
      const clean = { ...(data || {}) };
      delete clean.id;
      delete clean.coll;
      delete clean.updatedAt;
      await c("docs").updateOne(
        { _id: `${coll}:${id}` },
        { $set: { coll, id, data: clean, updated_at: now }, $setOnInsert: { created_at: clean.createdAt || now } },
        { upsert: true }
      );
      return this.docGet(coll, id);
    },
    async docDelete(coll, id) {
      await c("docs").deleteOne({ _id: `${coll}:${id}` });
    },
    async docCounts() {
      const out = {};
      for (const r of await c("docs").aggregate([{ $group: { _id: "$coll", n: { $sum: 1 } } }]).toArray()) out[r._id] = r.n;
      return out;
    },
    async docTrim(coll, keep) {
      const old = await c("docs").find({ coll }, { projection: { _id: 1 } }).sort({ created_at: -1 }).skip(keep).toArray();
      if (old.length) await c("docs").deleteMany({ _id: { $in: old.map((d) => d._id) } });
    },

    /* ---------- Media ---------- */
    async mediaPut(m) {
      const row = {
        id: m.id, mime: m.mime, size: m.size || 0, kind: m.kind || "image", name: m.name || "", owner_id: m.ownerId || "",
        width: m.width || 0, height: m.height || 0, data: m.data, created_at: m.createdAt || new Date().toISOString()
      };
      await c("media").replaceOne({ _id: m.id }, row, { upsert: true });
      return this.mediaMeta(m.id);
    },
    async mediaGet(id) {
      return (await c("media").findOne({ _id: id }, NO_ID)) || null;
    },
    async mediaMeta(id) {
      const r = await c("media").findOne({ _id: id }, { projection: { _id: 0, data: 0 } });
      return r ? mediaOut(r) : null;
    },
    async mediaList() {
      const rows = await c("media").find({}, { projection: { _id: 0, data: 0 } }).sort({ created_at: -1 }).toArray();
      return rows.map(mediaOut);
    },
    async mediaDelete(id) {
      await c("media").deleteOne({ _id: id });
    },
    async exportContent() {
      const [docs, media, projects, submissions, classroomItems] = await Promise.all([
        c("docs").find({}).toArray(),
        c("media").find({}, NO_ID).toArray(),
        this.listProjects(),
        this.listSubmissions(),
        this.listClassroomItems()
      ]);
      return {
        docs: docs.map((r) => ({ coll: r.coll, id: r.id, data: r.data || {}, createdAt: r.created_at, updatedAt: r.updated_at })),
        media: media.map((r) => ({ ...mediaOut(r), data: r.data })),
        projects,
        submissions,
        classroomItems
      };
    },
    async importContent(payload) {
      let docs = 0;
      let media = 0;
      const docOps = (payload.docs || [])
        .filter((d) => d && d.coll && d.id)
        .map((d) => ({
          replaceOne: {
            filter: { _id: `${d.coll}:${d.id}` },
            replacement: { coll: String(d.coll), id: String(d.id), data: d.data || {}, created_at: d.createdAt || new Date().toISOString(), updated_at: d.updatedAt || new Date().toISOString() },
            upsert: true
          }
        }));
      if (docOps.length) {
        await c("docs").bulkWrite(docOps, { ordered: false });
        docs = docOps.length;
      }
      for (const m of payload.media || []) {
        if (!m || !m.id || !m.data) continue;
        await this.mediaPut(m);
        media++;
      }
      for (const p of payload.projects || []) {
        if (!p || !p.id) continue;
        await c("projects").replaceOne(
          { _id: p.id },
          {
            id: p.id,
            author_id: p.authorId || "",
            slug: p.slug || "",
            title: p.title || "",
            description: p.description || "",
            category: p.category || "web",
            thumbnail_data: p.thumbnailData || "",
            payload_data: p.payloadData || "",
            likes: Array.isArray(p.likes) ? p.likes : [],
            comments: Array.isArray(p.comments) ? p.comments : [],
            created_at: p.createdAt || new Date().toISOString()
          },
          { upsert: true }
        );
      }
      for (const s of payload.submissions || []) {
        if (!s || !s.slug) continue;
        await c("submissions").replaceOne(
          { _id: s.slug },
          {
            slug: s.slug,
            title: s.title || s.slug,
            author_id: s.authorId || "",
            html_content: s.htmlContent || "",
            updated_at: s.updatedAt || new Date().toISOString()
          },
          { upsert: true }
        );
      }
      for (const it of payload.classroomItems || []) {
        if (!it || !it.id) continue;
        await c("classroom_items").replaceOne(
          { _id: it.id },
          {
            id: it.id,
            kind: it.kind || "note",
            author_id: it.authorId || "",
            title: it.title || "",
            body: it.body || "",
            data: it.data || {},
            created_at: it.createdAt || new Date().toISOString()
          },
          { upsert: true }
        );
      }
      return { docs, media };
    },

    /* ---------- Calls (WebRTC signaling) ---------- */
    async pruneStaleCalls() {
      const now = Date.now();
      await Promise.all([
        c("call_participants").deleteMany({ last_seen: { $lt: now - 45000 } }),
        c("call_signals").deleteMany({ created_ms: { $lt: now - 60000 } })
      ]);
    },
    async getCallCounts() {
      const counts = {};
      for (const r of await c("call_participants").aggregate([{ $match: { last_seen: { $gt: Date.now() - 45000 } } }, { $group: { _id: "$room_id", n: { $sum: 1 } } }]).toArray()) counts[r._id] = r.n;
      return counts;
    },
    async listCallParticipants(roomId) {
      const rows = await c("call_participants").find({ room_id: roomId }).sort({ last_seen: -1 }).toArray();
      const users = await userMap(rows.map((r) => r.user_id));
      return rows
        .filter((r) => users.has(r.user_id))
        .map((r) => {
          const u = users.get(r.user_id);
          return {
            peerId: r.peer_id, userId: r.user_id, username: u.username, displayName: u.display_name,
            avatarColor: u.avatar_color, muted: Boolean(r.muted), video: Boolean(r.video), lastSeen: r.last_seen
          };
        });
    },
    async listAllCalls() {
      const rows = await c("call_participants").find({}).sort({ last_seen: -1 }).toArray();
      const users = await userMap(rows.map((r) => r.user_id));
      return rows
        .filter((r) => users.has(r.user_id))
        .map((r) => {
          const u = users.get(r.user_id);
          return { roomId: r.room_id, peerId: r.peer_id, username: u.username, displayName: u.display_name, muted: Boolean(r.muted), video: Boolean(r.video), lastSeen: r.last_seen };
        });
    },
    async joinCall(cp) {
      await c("call_participants").replaceOne(
        { _id: `${cp.roomId}:${cp.peerId}` },
        { room_id: cp.roomId, peer_id: cp.peerId, user_id: cp.userId, muted: Boolean(cp.muted), video: Boolean(cp.video), last_seen: Date.now() },
        { upsert: true }
      );
      return this.listCallParticipants(cp.roomId);
    },
    async addSignal(sig) {
      await c("call_signals").insertOne({
        room_id: sig.roomId, from_peer_id: sig.fromPeerId, to_peer_id: sig.toPeerId, sig_type: sig.type, sig_data: sig.data || null, created_ms: Date.now()
      });
    },
    async pollCall(roomId, peerId, muted, video) {
      await c("call_participants").updateOne({ _id: `${roomId}:${peerId}` }, { $set: { muted: Boolean(muted), video: Boolean(video), last_seen: Date.now() } });
      const rows = await c("call_signals").find({ room_id: roomId, to_peer_id: peerId }).sort({ created_ms: 1 }).toArray();
      if (rows.length) await c("call_signals").deleteMany({ _id: { $in: rows.map((r) => r._id) } });
      return {
        participants: await this.listCallParticipants(roomId),
        signals: rows.map((r) => ({ id: String(r._id), fromPeerId: r.from_peer_id, toPeerId: r.to_peer_id, type: r.sig_type, data: r.sig_data }))
      };
    },
    async leaveCall(roomId, peerId) {
      await c("call_participants").deleteOne({ _id: `${roomId}:${peerId}` });
    },
    async clearAllCalls() {
      await Promise.all([c("call_participants").deleteMany({}), c("call_signals").deleteMany({})]);
    }
  };

  function projectOut(r, u, withPayload) {
    const out = {
      id: r.id,
      slug: r.slug || "",
      title: r.title,
      description: r.description || "",
      category: r.category,
      authorId: r.author_id,
      authorUsername: u ? u.username : "6a7",
      authorDisplayName: u ? u.display_name : "Thành viên 6A7",
      authorColor: (u && u.avatar_color) || "#1D63DC",
      authorRole: r.author_role || "student",
      thumbnailData: r.thumbnail_data || "",
      likes: r.likes || [],
      comments: r.comments || [],
      createdAt: r.created_at
    };
    if (withPayload) out.payloadData = r.payload_data;
    return out;
  }

  function mediaOut(r) {
    return { id: r.id, mime: r.mime, size: Number(r.size) || 0, kind: r.kind, name: r.name, ownerId: r.owner_id, width: r.width, height: r.height, createdAt: r.created_at };
  }

  return repo;
}

module.exports = { createMongoRepo, getClientPromise };
