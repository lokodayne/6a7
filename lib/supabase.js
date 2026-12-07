"use strict";

/* ========================================================================
   ENGINE 4: Supabase PostgreSQL via HTTPS PostgREST (@supabase/supabase-js)
   Zero TCP/Mongo cold-start overhead on Vercel Serverless / Edge.
   Uses SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY).
   ======================================================================== */

const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");

const PRESENCE_ORDER = { online: 0, idle: 1, dnd: 2, invisible: 3 };

function getSupabaseClient(url, key) {
  const g = globalThis;
  const cacheKey = `${url}::${key.slice(0, 12)}`;
  if (!g.__6a7SupabaseClients) g.__6a7SupabaseClients = new Map();
  if (!g.__6a7SupabaseClients.has(cacheKey)) {
    g.__6a7SupabaseClients.set(
      cacheKey,
      createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { headers: { "X-Client-Info": "6a7-animation/2.0" } }
      })
    );
  }
  return g.__6a7SupabaseClients.get(cacheKey);
}

/* docs.created_at is a timestamptz; callers may keep data.createdAt as epoch milliseconds
   (the value stays untouched inside data, only the column is converted). */
function timestampColumn(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const ms = typeof value === "number" ? value : /^\d{11,}$/.test(String(value)) ? Number(value) : Date.parse(value);
  return Number.isFinite(ms) && Math.abs(ms) < 8.6e15 ? new Date(ms).toISOString() : fallback;
}

function throwIfError(res, context) {
  if (res && res.error) {
    const err = new Error(`[supabase:${context}] ${res.error.message || "Query error"}`);
    err.code = res.error.code;
    throw err;
  }
  return res;
}

async function createSupabaseRepo(lib) {
  const {
    ADMIN_USERNAME, TEXT_CHANNEL_IDS, CALL_ROOM_IDS,
    hashPassword, verifyPassword, formatUserRow, formatDoc, makeDmChannelId
  } = lib;

  const url = String(process.env.SUPABASE_URL || "").trim();
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) are required.");
  }

  const sb = getSupabaseClient(url, key);
  const g = globalThis;
  if (!g.__6a7SupabaseInit) g.__6a7SupabaseInit = new Map();
  const initKey = `${url}::${key.slice(0, 12)}`;

  if (!g.__6a7SupabaseInit.has(initKey)) {
    g.__6a7SupabaseInit.set(
      initKey,
      (async () => {
        const { data: adminRow } = throwIfError(
          await sb.from("users").select("id").eq("username_lc", ADMIN_USERNAME).maybeSingle(),
          "seedAdminCheck"
        );
        if (!adminRow) {
          const cred = hashPassword(process.env.ADMIN_PASSWORD || "tapthe6a7");
          throwIfError(
            await sb.from("users").upsert(
              {
                id: "admin-6a7",
                username: ADMIN_USERNAME,
                username_lc: ADMIN_USERNAME,
                display_name: "Admin 6A7",
                pronouns: "",
                custom_status: "",
                bio: "",
                presence: "online",
                avatar_color: "#0F2547",
                badges_json: '["Admin","6A7"]',
                role: "teacher",
                stars: 0,
                salt: cred.salt,
                password_hash: cred.hash,
                created_at: new Date().toISOString()
              },
              { onConflict: "id" }
            ),
            "seedAdmin"
          );
        }
        const { data: pinRow } = throwIfError(
          await sb.from("app_meta").select("key").eq("key", "admin_pin_hash").maybeSingle(),
          "seedPinCheck"
        );
        if (!pinRow) {
          const pin = hashPassword(process.env.ADMIN_PIN || "1315");
          throwIfError(
            await sb.from("app_meta").upsert(
              [
                { key: "admin_pin_salt", value: pin.salt },
                { key: "admin_pin_hash", value: pin.hash }
              ],
              { onConflict: "key" }
            ),
            "seedPin"
          );
        }
      })().catch((err) => {
        g.__6a7SupabaseInit.delete(initKey);
        throw err;
      })
    );
  }
  await g.__6a7SupabaseInit.get(initKey);

  const getMeta = async (k) => {
    const { data } = throwIfError(await sb.from("app_meta").select("value").eq("key", k).maybeSingle(), "getMeta");
    return data ? data.value : undefined;
  };

  const userMap = async (ids) => {
    const uniq = Array.from(new Set((ids || []).filter(Boolean).map(String)));
    if (!uniq.length) return new Map();
    const { data } = throwIfError(await sb.from("users").select("*").in("id", uniq), "userMap");
    return new Map((data || []).map((u) => [u.id, u]));
  };

  if (!g.__6a7SupabaseSecret) g.__6a7SupabaseSecret = new Map();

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
      likes: Array.isArray(r.likes) ? r.likes : [],
      comments: Array.isArray(r.comments) ? r.comments : [],
      createdAt: r.created_at
    };
    if (withPayload) out.payloadData = r.payload_data;
    return out;
  }

  function mediaOut(r) {
    return {
      id: r.id,
      mime: r.mime,
      size: Number(r.size) || 0,
      kind: r.kind,
      name: r.name,
      ownerId: r.owner_id,
      width: r.width,
      height: r.height,
      createdAt: r.created_at
    };
  }

  const repo = {
    engine: "supabase",
    filePath: url,

    async getDbSizeBytes() {
      try {
        const [{ count: docsN }, { count: mediaN }, { count: msgN }] = await Promise.all([
          sb.from("docs").select("*", { count: "exact", head: true }),
          sb.from("media").select("*", { count: "exact", head: true }),
          sb.from("messages").select("*", { count: "exact", head: true })
        ]);
        return ((docsN || 0) * 1200) + ((mediaN || 0) * 65000) + ((msgN || 0) * 512);
      } catch {
        return 0;
      }
    },

    async getAuthSecret() {
      if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
      if (g.__6a7SupabaseSecret.has(initKey)) return g.__6a7SupabaseSecret.get(initKey);
      let v = await getMeta("auth_secret");
      if (!v) {
        const gen = crypto.randomBytes(32).toString("hex");
        throwIfError(
          await sb.from("app_meta").upsert({ key: "auth_secret", value: gen }, { onConflict: "key", ignoreDuplicates: true }),
          "setAuthSecret"
        );
        v = await getMeta("auth_secret");
      }
      g.__6a7SupabaseSecret.set(initKey, v);
      return v;
    },

    async verifyAdminPin(pin) {
      const [{ data: rows }] = await Promise.all([
        sb.from("app_meta").select("key,value").in("key", ["admin_pin_salt", "admin_pin_hash"])
      ]);
      const map = new Map((rows || []).map((r) => [r.key, r.value]));
      const salt = map.get("admin_pin_salt");
      const hash = map.get("admin_pin_hash");
      return Boolean(salt && hash && verifyPassword(String(pin || "").trim(), salt, hash));
    },

    /* ---------- Users ---------- */
    async getUserById(id) {
      const { data } = throwIfError(await sb.from("users").select("*").eq("id", String(id)).maybeSingle(), "getUserById");
      return data || null;
    },
    async getUserByUsername(username) {
      const { data } = throwIfError(
        await sb.from("users").select("*").eq("username_lc", String(username || "").toLowerCase()).maybeSingle(),
        "getUserByUsername"
      );
      return data || null;
    },
    async ensureUserFromTokenPayload(payload) {
      if (!payload || !payload.id || !payload.username) return null;
      return (await this.getUserById(payload.id)) || (await this.getUserByUsername(payload.username)) || null;
    },
    async listUsers() {
      const { data } = throwIfError(await sb.from("users").select("*"), "listUsers");
      return (data || [])
        .sort((a, b) => (PRESENCE_ORDER[a.presence] ?? 4) - (PRESENCE_ORDER[b.presence] ?? 4) || String(a.username).localeCompare(String(b.username)))
        .map(formatUserRow);
    },
    async createUser(u) {
      const row = {
        id: u.id,
        username: u.username,
        username_lc: String(u.username).toLowerCase(),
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
      const { data } = throwIfError(await sb.from("users").insert(row).select("*").single(), "createUser");
      return data;
    },
    async updateUserProfile(id, fields) {
      const set = {
        display_name: fields.displayName,
        pronouns: fields.pronouns,
        custom_status: fields.customStatus,
        bio: fields.bio,
        presence: fields.presence
      };
      if (fields.role === "teacher" || fields.role === "student") set.role = fields.role;
      const { data } = throwIfError(await sb.from("users").update(set).eq("id", id).select("*").maybeSingle(), "updateUserProfile");
      return data || null;
    },
    async touchUser(id, at) {
      throwIfError(await sb.from("users").update({ last_seen: at === undefined ? Date.now() : at }).eq("id", id), "touchUser");
    },
    async awardUserStars(id, delta) {
      const row = await this.getUserById(id);
      if (!row) return null;
      const next = Math.max(0, (Number(row.stars) || 0) + (Number(delta) || 1));
      const { data } = throwIfError(await sb.from("users").update({ stars: next }).eq("id", id).select("*").maybeSingle(), "awardUserStars");
      return formatUserRow(data);
    },
    async setUserRole(id, role) {
      const { data } = throwIfError(
        await sb.from("users").update({ role: role === "teacher" ? "teacher" : "student" }).eq("id", id).select("*").maybeSingle(),
        "setUserRole"
      );
      return data ? formatUserRow(data) : null;
    },
    async adminUpdateUser(id, fields) {
      const set = { display_name: fields.displayName, badges_json: JSON.stringify(fields.badges) };
      if (fields.salt && fields.passwordHash) {
        set.salt = fields.salt;
        set.password_hash = fields.passwordHash;
      }
      const { data } = throwIfError(await sb.from("users").update(set).eq("id", id).select("*").maybeSingle(), "adminUpdateUser");
      return data || null;
    },
    async deleteUser(id) {
      await Promise.all([
        sb.from("friendships").delete().or(`requester_id.eq.${id},addressee_id.eq.${id}`),
        sb.from("users").delete().eq("id", id)
      ]);
    },

    /* ---------- Channel access ---------- */
    async getGroupById(groupId) {
      const { data } = throwIfError(await sb.from("chat_groups").select("*").eq("id", groupId).maybeSingle(), "getGroupById");
      if (!data) return null;
      return { id: data.id, name: data.name, ownerId: data.owner_id, members: Array.isArray(data.members) ? data.members : [], createdAt: data.created_at };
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
      const { data: rows } = throwIfError(
        await sb
          .from("friendships")
          .select("*")
          .or(`and(requester_id.eq.${requesterId},addressee_id.eq.${target.id}),and(requester_id.eq.${target.id},addressee_id.eq.${requesterId})`)
          .limit(1),
        "sendFriendRequestCheck"
      );
      const existing = rows && rows[0];
      if (existing) {
        if (existing.status === "accepted") return { ok: false, error: `Bạn và @${target.username} đã là bạn bè.` };
        if (existing.requester_id === target.id) {
          throwIfError(await sb.from("friendships").update({ status: "accepted" }).eq("id", existing.id), "acceptFriend");
          return { ok: true, status: "accepted", message: `Đã trở thành bạn bè với @${target.username}!` };
        }
        return { ok: false, error: `Đã gửi lời mời kết bạn tới @${target.username} trước đó.` };
      }
      const id = `fr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      throwIfError(
        await sb.from("friendships").insert({ id, requester_id: requesterId, addressee_id: target.id, status: "pending", created_at: new Date().toISOString() }),
        "insertFriend"
      );
      return { ok: true, status: "pending", message: `Đã gửi lời mời kết bạn tới @${target.username}!` };
    },
    async respondFriendRequest(userId, requestId, accept) {
      const { data: row } = throwIfError(await sb.from("friendships").select("*").eq("id", requestId).maybeSingle(), "respondFriendCheck");
      if (!row || row.addressee_id !== userId) return { ok: false, error: "Không tìm thấy lời mời kết bạn." };
      if (accept) {
        throwIfError(await sb.from("friendships").update({ status: "accepted" }).eq("id", requestId), "respondFriendAccept");
        return { ok: true, status: "accepted" };
      }
      throwIfError(await sb.from("friendships").delete().eq("id", requestId), "respondFriendDecline");
      return { ok: true, status: "declined" };
    },
    async removeFriend(userId, friendUserId) {
      throwIfError(
        await sb
          .from("friendships")
          .delete()
          .or(`and(requester_id.eq.${userId},addressee_id.eq.${friendUserId}),and(requester_id.eq.${friendUserId},addressee_id.eq.${userId})`),
        "removeFriend"
      );
    },
    async getFriendshipsForUser(userId) {
      if (!userId) return { friends: [], incoming: [], outgoing: [] };
      const { data: rows } = throwIfError(
        await sb.from("friendships").select("*").or(`requester_id.eq.${userId},addressee_id.eq.${userId}`).order("created_at", { ascending: false }),
        "getFriendshipsForUser"
      );
      const users = await userMap((rows || []).map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id)));
      const friends = [];
      const incoming = [];
      const outgoing = [];
      for (const r of rows || []) {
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
      throwIfError(
        await sb.from("chat_groups").insert({
          id,
          name: String(name || "Nhóm 6A7").trim().slice(0, 48),
          owner_id: ownerId,
          members: Array.from(memberSet),
          created_at: new Date().toISOString()
        }),
        "createGroup"
      );
      return (await this.listGroupsForUser(ownerId)).find((x) => x.id === id);
    },
    async addGroupMember(groupId, requesterId, targetUsername) {
      const grp = await this.getGroupById(groupId);
      if (!grp || !grp.members.includes(requesterId)) return { ok: false, error: "Bạn không thuộc nhóm này." };
      const u = await this.getUserByUsername(String(targetUsername || "").trim().replace(/^@/, ""));
      if (!u) return { ok: false, error: `Không tìm thấy @${targetUsername}.` };
      if (grp.members.includes(u.id)) return { ok: false, error: `@${u.username} đã có trong nhóm.` };
      const next = [...grp.members, u.id];
      throwIfError(await sb.from("chat_groups").update({ members: next }).eq("id", groupId), "addGroupMember");
      return { ok: true, group: (await this.listGroupsForUser(requesterId)).find((x) => x.id === groupId) };
    },
    async leaveGroup(groupId, userId) {
      const grp = await this.getGroupById(groupId);
      if (!grp) return;
      const next = grp.members.filter((m) => m !== userId);
      if (!next.length) throwIfError(await sb.from("chat_groups").delete().eq("id", groupId), "deleteEmptyGroup");
      else throwIfError(await sb.from("chat_groups").update({ members: next }).eq("id", groupId), "leaveGroup");
    },
    async listGroupsForUser(userId) {
      if (!userId) return [];
      const { data: rows } = throwIfError(
        await sb.from("chat_groups").select("*").contains("members", JSON.stringify([userId])).order("created_at", { ascending: false }),
        "listGroupsForUser"
      );
      const users = await userMap((rows || []).flatMap((r) => r.members || []));
      return (rows || []).map((r) => ({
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
      const { data: descRows } = throwIfError(
        await sb.from("messages").select("*").eq("channel", channel).order("created_at", { ascending: false }).limit(limit || 100),
        "listMessages"
      );
      const rows = (descRows || []).slice().reverse();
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
      const { data: r } = throwIfError(
        await sb.from("messages").select("channel,attachment").eq("id", id).maybeSingle(),
        "getMessageAttachment"
      );
      return r && r.attachment && r.attachment.dataUrl
        ? { channel: r.channel, mime: r.attachment.mime || "application/octet-stream", name: r.attachment.name || "file", dataUrl: r.attachment.dataUrl }
        : null;
    },
    async listAllMessages(limit) {
      const { data: rows } = throwIfError(
        await sb.from("messages").select("id,channel,author_id,text,attachment,created_at").order("created_at", { ascending: false }).limit(limit || 200),
        "listAllMessages"
      );
      const users = await userMap((rows || []).map((r) => r.author_id));
      return (rows || [])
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
      const { count } = throwIfError(await sb.from("messages").select("*", { count: "exact", head: true }), "countMessages");
      return count || 0;
    },
    async createMessage(m) {
      throwIfError(
        await sb.from("messages").insert({
          id: m.id,
          channel: m.channel,
          author_id: m.authorId,
          text: m.text || "",
          attachment: m.attachment || null,
          reactions: {},
          pinned: false,
          created_at: m.createdAt
        }),
        "createMessage"
      );
    },
    async toggleMessageReaction(msgId, userId, emoji) {
      const { data: row } = throwIfError(await sb.from("messages").select("reactions").eq("id", msgId).maybeSingle(), "reactGet");
      if (!row) return null;
      const map = row.reactions && typeof row.reactions === "object" ? { ...row.reactions } : {};
      const list = Array.isArray(map[emoji]) ? [...map[emoji]] : [];
      const idx = list.indexOf(userId);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(userId);
      if (list.length) map[emoji] = list;
      else delete map[emoji];
      throwIfError(await sb.from("messages").update({ reactions: map }).eq("id", msgId), "reactPut");
      return map;
    },
    async toggleMessagePin(msgId) {
      const { data: row } = throwIfError(await sb.from("messages").select("pinned").eq("id", msgId).maybeSingle(), "pinGet");
      if (!row) return null;
      const next = !row.pinned;
      throwIfError(await sb.from("messages").update({ pinned: next }).eq("id", msgId), "pinPut");
      return next;
    },
    async deleteMessage(id) {
      throwIfError(await sb.from("messages").delete().eq("id", id), "deleteMessage");
    },
    async clearMessages(channel) {
      const q = sb.from("messages").delete();
      throwIfError(await (channel === "all" ? q.neq("id", "") : q.eq("channel", channel)), "clearMessages");
    },

    /* ---------- HTML submissions ---------- */
    async getSubmission(slug) {
      const { data } = throwIfError(await sb.from("submissions").select("*").eq("slug", slug).maybeSingle(), "getSubmission");
      return data || null;
    },
    async listSubmissions(includeLength) {
      const cols = includeLength ? "slug,title,file_name,author_id,updated_at,html_content" : "slug,title,file_name,author_id,updated_at";
      const { data: rows } = throwIfError(await sb.from("submissions").select(cols).order("updated_at", { ascending: false }), "listSubmissions");
      const users = await userMap((rows || []).map((r) => r.author_id));
      return (rows || [])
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
    async upsertSubmission(sub) {
      throwIfError(
        await sb.from("submissions").upsert(
          {
            slug: sub.slug,
            title: sub.title,
            file_name: sub.fileName,
            author_id: sub.authorId,
            html_content: sub.htmlContent,
            created_at: sub.createdAt || new Date().toISOString(),
            updated_at: sub.updatedAt || new Date().toISOString()
          },
          { onConflict: "slug" }
        ),
        "upsertSubmission"
      );
    },
    async deleteSubmission(slug) {
      throwIfError(await sb.from("submissions").delete().eq("slug", slug), "deleteSubmission");
    },

    /* ---------- Community projects ---------- */
    async listProjects(limit) {
      const { data: rows } = throwIfError(
        await sb
          .from("projects")
          .select("id,slug,title,description,category,author_id,author_role,thumbnail_data,likes,comments,created_at")
          .order("created_at", { ascending: false })
          .limit(limit || 60),
        "listProjects"
      );
      const users = await userMap((rows || []).map((r) => r.author_id));
      return (rows || []).map((r) => projectOut(r, users.get(r.author_id), false));
    },
    async getProjectById(id) {
      const { data: r } = throwIfError(await sb.from("projects").select("*").eq("id", id).maybeSingle(), "getProjectById");
      if (!r) return null;
      return projectOut(r, await this.getUserById(r.author_id), true);
    },
    async createProject(proj) {
      throwIfError(
        await sb.from("projects").insert({
          id: proj.id,
          slug: proj.slug || null,
          title: proj.title,
          description: proj.description || "",
          category: proj.category,
          author_id: proj.authorId,
          author_role: proj.authorRole || "student",
          thumbnail_data: proj.thumbnailData || null,
          payload_data: proj.payloadData,
          likes: [],
          comments: [],
          created_at: proj.createdAt
        }),
        "createProject"
      );
      return this.getProjectById(proj.id);
    },
    async toggleProjectLike(projectId, userId) {
      const { data: row } = throwIfError(await sb.from("projects").select("likes").eq("id", projectId).maybeSingle(), "likeGet");
      if (!row) return null;
      const likes = Array.isArray(row.likes) ? [...row.likes] : [];
      const idx = likes.indexOf(userId);
      if (idx >= 0) likes.splice(idx, 1);
      else likes.push(userId);
      throwIfError(await sb.from("projects").update({ likes }).eq("id", projectId), "likePut");
      return likes;
    },
    async addProjectComment(projectId, comment) {
      const { data: row } = throwIfError(await sb.from("projects").select("comments").eq("id", projectId).maybeSingle(), "projCmtGet");
      if (!row) return null;
      const comments = [...(Array.isArray(row.comments) ? row.comments : []), comment].slice(-60);
      throwIfError(await sb.from("projects").update({ comments }).eq("id", projectId), "projCmtPut");
      return comments;
    },
    async deleteProject(id) {
      throwIfError(await sb.from("projects").delete().eq("id", id), "deleteProject");
    },

    /* ---------- Classroom hub ---------- */
    async listClassroomItems() {
      const { data: rows } = throwIfError(
        await sb.from("classroom_items").select("*").order("created_at", { ascending: false }).limit(120),
        "listClassroomItems"
      );
      const users = await userMap((rows || []).map((r) => r.author_id));
      return (rows || []).map((r) => {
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
      throwIfError(
        await sb.from("classroom_items").insert({
          id: item.id,
          kind: item.kind,
          title: item.title,
          data: item.data || {},
          author_id: item.authorId,
          created_at: item.createdAt
        }),
        "createClassroomItem"
      );
      return item;
    },
    async updateClassroomItemData(id, dataObj) {
      throwIfError(await sb.from("classroom_items").update({ data: dataObj || {} }).eq("id", id), "updateClassroomItemData");
    },
    async getClassroomItemById(id) {
      const { data: r } = throwIfError(await sb.from("classroom_items").select("*").eq("id", id).maybeSingle(), "getClassroomItemById");
      if (!r) return null;
      return { id: r.id, kind: r.kind, title: r.title, data: r.data || {}, authorId: r.author_id, createdAt: r.created_at };
    },
    async deleteClassroomItem(id) {
      throwIfError(await sb.from("classroom_items").delete().eq("id", id), "deleteClassroomItem");
    },

    /* ---------- Generic content store (v2) ---------- */
    async docList(coll) {
      const { data: rows } = throwIfError(
        await sb.from("docs").select("coll,id,data,created_at,updated_at").eq("coll", coll).order("created_at", { ascending: false }),
        `docList:${coll}`
      );
      return (rows || []).map((r) => formatDoc(r.coll, r.id, r.data, r.created_at, r.updated_at));
    },
    async docListMany(colls) {
      const list = Array.isArray(colls) ? colls.filter(Boolean) : [];
      const out = Object.fromEntries(list.map((c) => [c, []]));
      if (!list.length) return out;
      const { data: rows } = throwIfError(
        await sb.from("docs").select("coll,id,data,created_at,updated_at").in("coll", list).order("created_at", { ascending: false }),
        "docListMany"
      );
      for (const r of rows || []) {
        if (!out[r.coll]) out[r.coll] = [];
        out[r.coll].push(formatDoc(r.coll, r.id, r.data, r.created_at, r.updated_at));
      }
      return out;
    },
    async docGet(coll, id) {
      const { data: r } = throwIfError(
        await sb.from("docs").select("coll,id,data,created_at,updated_at").eq("coll", coll).eq("id", id).maybeSingle(),
        `docGet:${coll}`
      );
      return r ? formatDoc(r.coll, r.id, r.data, r.created_at, r.updated_at) : null;
    },
    async docPut(coll, id, data) {
      const now = new Date().toISOString();
      const clean = { ...(data || {}) };
      delete clean.id;
      delete clean.coll;
      delete clean.updatedAt;
      const { data: row } = throwIfError(
        await sb
          .from("docs")
          .upsert({ coll, id, data: clean, created_at: timestampColumn(clean.createdAt, now), updated_at: now }, { onConflict: "coll,id" })
          .select("coll,id,data,created_at,updated_at")
          .single(),
        `docPut:${coll}`
      );
      return formatDoc(row.coll, row.id, row.data, row.created_at, row.updated_at);
    },
    async docDelete(coll, id) {
      throwIfError(await sb.from("docs").delete().eq("coll", coll).eq("id", id), `docDelete:${coll}`);
    },
    async docCounts() {
      const { data: rows } = throwIfError(await sb.from("docs").select("coll"), "docCounts");
      const out = {};
      for (const r of rows || []) out[r.coll] = (out[r.coll] || 0) + 1;
      return out;
    },
    async docTrim(coll, keep) {
      const { data: old } = throwIfError(
        await sb.from("docs").select("id").eq("coll", coll).order("created_at", { ascending: false }).range(keep, keep + 500),
        "docTrimSelect"
      );
      if (old && old.length) {
        throwIfError(
          await sb.from("docs").delete().eq("coll", coll).in("id", old.map((d) => d.id)),
          "docTrimDelete"
        );
      }
    },

    /* ---------- Media ---------- */
    async mediaPut(m) {
      const row = {
        id: m.id,
        mime: m.mime,
        size: m.size || 0,
        kind: m.kind || "image",
        name: m.name || "",
        owner_id: m.ownerId || "",
        width: m.width || 0,
        height: m.height || 0,
        data: m.data,
        created_at: m.createdAt || new Date().toISOString()
      };
      const { data } = throwIfError(
        await sb.from("media").upsert(row, { onConflict: "id" }).select("id,mime,size,kind,name,owner_id,width,height,created_at").single(),
        "mediaPut"
      );
      return mediaOut(data);
    },
    async mediaGet(id) {
      const { data } = throwIfError(await sb.from("media").select("*").eq("id", id).maybeSingle(), "mediaGet");
      return data || null;
    },
    async mediaMeta(id) {
      const { data } = throwIfError(
        await sb.from("media").select("id,mime,size,kind,name,owner_id,width,height,created_at").eq("id", id).maybeSingle(),
        "mediaMeta"
      );
      return data ? mediaOut(data) : null;
    },
    async mediaList() {
      const { data } = throwIfError(
        await sb.from("media").select("id,mime,size,kind,name,owner_id,width,height,created_at").order("created_at", { ascending: false }),
        "mediaList"
      );
      return (data || []).map(mediaOut);
    },
    async mediaDelete(id) {
      throwIfError(await sb.from("media").delete().eq("id", id), "mediaDelete");
    },
    async exportContent() {
      const [{ data: docs }, { data: media }, projects, submissions, classroomItems] = await Promise.all([
        sb.from("docs").select("coll,id,data,created_at,updated_at"),
        sb.from("media").select("*"),
        this.listProjects(500),
        this.listSubmissions(true),
        this.listClassroomItems()
      ]);
      return {
        docs: (docs || []).map((r) => ({ coll: r.coll, id: r.id, data: r.data || {}, createdAt: r.created_at, updatedAt: r.updated_at })),
        media: (media || []).map((r) => ({ ...mediaOut(r), data: r.data })),
        projects,
        submissions,
        classroomItems
      };
    },
    async importContent(payload) {
      let docs = 0;
      let media = 0;
      const now = new Date().toISOString();
      const docRows = (payload.docs || [])
        .filter((d) => d && d.coll && d.id)
        .map((d) => ({
          coll: String(d.coll),
          id: String(d.id),
          data: d.data || {},
          created_at: d.createdAt || now,
          updated_at: d.updatedAt || now
        }));
      if (docRows.length) {
        throwIfError(await sb.from("docs").upsert(docRows, { onConflict: "coll,id" }), "importDocs");
        docs = docRows.length;
      }
      for (const m of payload.media || []) {
        if (!m || !m.id || !m.data) continue;
        await this.mediaPut(m);
        media++;
      }
      return { docs, media };
    },

    /* ---------- Calls (WebRTC signaling) ---------- */
    async pruneStaleCalls() {
      const now = Date.now();
      await Promise.all([
        sb.from("call_participants").delete().lt("last_seen", now - 45000),
        sb.from("call_signals").delete().lt("created_ms", now - 60000)
      ]);
    },
    async getCallCounts() {
      /* only people still sending heartbeats count, even before the cleanup has run */
      const { data } = throwIfError(await sb.from("call_participants").select("room_id").gt("last_seen", Date.now() - 45000), "getCallCounts");
      const counts = {};
      for (const r of data || []) counts[r.room_id] = (counts[r.room_id] || 0) + 1;
      return counts;
    },
    async listCallParticipants(roomId) {
      const { data: rows } = throwIfError(
        await sb.from("call_participants").select("*").eq("room_id", roomId).order("last_seen", { ascending: false }),
        "listCallParticipants"
      );
      const users = await userMap((rows || []).map((r) => r.user_id));
      return (rows || [])
        .filter((r) => users.has(r.user_id))
        .map((r) => {
          const u = users.get(r.user_id);
          return {
            peerId: r.peer_id,
            userId: r.user_id,
            username: u.username,
            displayName: u.display_name,
            avatarColor: u.avatar_color,
            muted: Boolean(r.muted),
            video: Boolean(r.video),
            lastSeen: Number(r.last_seen)
          };
        });
    },
    async listAllCalls() {
      const { data: rows } = throwIfError(
        await sb.from("call_participants").select("*").order("last_seen", { ascending: false }),
        "listAllCalls"
      );
      const users = await userMap((rows || []).map((r) => r.user_id));
      return (rows || [])
        .filter((r) => users.has(r.user_id))
        .map((r) => {
          const u = users.get(r.user_id);
          return {
            roomId: r.room_id,
            peerId: r.peer_id,
            username: u.username,
            displayName: u.display_name,
            muted: Boolean(r.muted),
            video: Boolean(r.video),
            lastSeen: Number(r.last_seen)
          };
        });
    },
    async joinCall(cp) {
      throwIfError(
        await sb.from("call_participants").upsert(
          {
            room_id: cp.roomId,
            peer_id: cp.peerId,
            user_id: cp.userId,
            muted: Boolean(cp.muted),
            video: Boolean(cp.video),
            last_seen: Date.now()
          },
          { onConflict: "room_id,peer_id" }
        ),
        "joinCall"
      );
      return this.listCallParticipants(cp.roomId);
    },
    async addSignal(sig) {
      throwIfError(
        await sb.from("call_signals").insert({
          room_id: sig.roomId,
          from_peer_id: sig.fromPeerId,
          to_peer_id: sig.toPeerId,
          sig_type: sig.type,
          sig_data: sig.data || null,
          created_ms: Date.now()
        }),
        "addSignal"
      );
    },
    async pollCall(roomId, peerId, muted, video) {
      const [, { data: rows }] = await Promise.all([
        sb
          .from("call_participants")
          .update({ muted: Boolean(muted), video: Boolean(video), last_seen: Date.now() })
          .eq("room_id", roomId)
          .eq("peer_id", peerId),
        sb.from("call_signals").select("*").eq("room_id", roomId).eq("to_peer_id", peerId).order("created_ms", { ascending: true })
      ]);
      if (rows && rows.length) {
        await sb.from("call_signals").delete().in("id", rows.map((r) => r.id));
      }
      return {
        participants: await this.listCallParticipants(roomId),
        signals: (rows || []).map((r) => ({
          id: String(r.id),
          fromPeerId: r.from_peer_id,
          toPeerId: r.to_peer_id,
          type: r.sig_type,
          data: r.sig_data
        }))
      };
    },
    async leaveCall(roomId, peerId) {
      throwIfError(await sb.from("call_participants").delete().eq("room_id", roomId).eq("peer_id", peerId), "leaveCall");
    },
    async clearAllCalls() {
      await Promise.all([
        sb.from("call_participants").delete().neq("room_id", ""),
        sb.from("call_signals").delete().gt("id", 0)
      ]);
    }
  };

  return repo;
}

module.exports = { createSupabaseRepo, timestampColumn };
