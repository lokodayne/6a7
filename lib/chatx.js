"use strict";

/* Chat extras: reply, edit, recall (thu hồi), @mentions, chat moderators and mutes.
   Works on every storage backend: per-message extras live in the generic doc store
   (collection "mm:<channel>"), so the message tables never change shape. */

const MODS_COLL = "settings";
const MODS_ID = "chat-mods";
const MUTE_COLL = "chatmute";
const metaColl = (channel) => `mm:${channel}`;
const ALL_TOKENS = new Set(["everyone", "all", "tatca", "moinguoi"]);
const META_KEEP = 600;
const BADWORDS_ID = "chat-badwords";

/* ---------- Bad-word filter (admin-editable list) ---------- */
const DEFAULT_BADWORDS = [
  "dm", "dmm", "đm", "đmm", "dcm", "đcm", "dkm", "đkm", "dume", "đume", "đụ", "đụ má", "đụ mẹ", "đù má", "đù mẹ", "du ma",
  "địt", "dit me", "địt mẹ", "đĩ", "lồn", "loz", "l0n", "buồi", "cặc", "cc", "vl", "vcl", "vkl", "vãi lồn", "vãi lòn",
  "clm", "cmm", "cmn", "đéo", "fuck", "fck", "shit", "bitch", "óc chó", "ngu như chó"
];
let badCache = { at: 0, words: null, re: null };
const escRe = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function cleanWords(list) {
  const out = [];
  const seen = new Set();
  for (const w of Array.isArray(list) ? list : []) {
    const t = String(w || "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 40);
    if (t.length >= 2 && !seen.has(t)) { seen.add(t); out.push(t); }
    if (out.length >= 500) break;
  }
  return out;
}
const SEP = "[\\s._*-]*";
/* each letter may repeat ("duuume") and be split by spaces/dots/dashes ("d.u m e") */
function buildBadRe(words) {
  const alts = words
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((w) => [...w].map((ch) => (ch === " " ? "" : `${escRe(ch)}+`)).filter(Boolean).join(SEP));
  if (!alts.length) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}
async function loadBadWords(repo, fresh) {
  if (!fresh && badCache.words && Date.now() - badCache.at < 30000) return badCache;
  const d = await safe(() => repo.docGet(MODS_COLL, BADWORDS_ID), null);
  const words = d && Array.isArray(d.words) ? cleanWords(d.words) : DEFAULT_BADWORDS.slice();
  badCache = { at: Date.now(), words, re: buildBadRe(words) };
  return badCache;
}
function censorWith(re, text) {
  if (!re || !text) return { text, hit: false };
  let hit = false;
  const out = String(text).normalize("NFC").replace(re, (m) => {
    hit = true;
    return m.replace(/[^\s]/g, "*");
  });
  return { text: out, hit };
}
async function censor(repo, text) {
  const { re } = await loadBadWords(repo);
  return censorWith(re, text);
}

const lc = (s) => String(s || "").toLowerCase();
/* repos may be sync (sqlite) or async: always get a promise */
const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);

function isRootAdmin(user, ADMIN_USERNAME) {
  return Boolean(user && lc(user.username) === ADMIN_USERNAME);
}

async function loadMods(repo) {
  const d = await safe(() => repo.docGet(MODS_COLL, MODS_ID), null);
  return Array.isArray(d && d.ids) ? d.ids.map(String) : [];
}

async function loadMutes(repo) {
  const now = Date.now();
  const list = await safe(() => repo.docList(MUTE_COLL), []);
  const out = {};
  for (const d of list || []) if (Number(d.until) > now) out[d.id] = { until: Number(d.until), by: d.by || "" };
  return out;
}

/* What the signed-in user may do in a channel */
/* Per-channel rules set by admins: { [channel]: { locked: bool, slow: seconds } } */
const RULES_ID = "chat-rules";
let rulesCache = { at: 0, map: null };
async function loadRules(repo, fresh) {
  if (!fresh && rulesCache.map && Date.now() - rulesCache.at < 10000) return rulesCache.map;
  const d = await safe(() => repo.docGet(MODS_COLL, RULES_ID), null);
  const map = d && d.map && typeof d.map === "object" ? d.map : {};
  rulesCache = { at: Date.now(), map };
  return map;
}
async function saveRules(repo, map) {
  await repo.docPut(MODS_COLL, RULES_ID, { map });
  rulesCache = { at: Date.now(), map };
}

async function permsFor(repo, user, channel, { ADMIN_USERNAME, mods }) {
  if (!user) return { canModerate: false, canManageMods: false, isMod: false };
  const root = isRootAdmin(user, ADMIN_USERNAME);
  const teacher = user.role === "teacher";
  const modList = mods || (await loadMods(repo));
  const isMod = root || teacher || modList.includes(user.id);
  let canModerate = false;
  if (channel.startsWith("dm:")) canModerate = false; /* private chats: only your own messages */
  else if (channel.startsWith("grp:")) {
    const grp = await safe(() => repo.getGroupById(channel.slice(4)), null);
    canModerate = Boolean(grp && (grp.ownerId === user.id || isMod));
  } else canModerate = isMod;
  return { canModerate, canManageMods: root || teacher, isMod };
}

/* "@minhanh hi @all" → { ids:[...], all:true } (only real usernames count) */
function parseMentions(text, users) {
  const ids = new Set();
  let all = false;
  const byName = new Map((users || []).map((u) => [lc(u.username), u.id]));
  for (const m of String(text || "").matchAll(/(^|[^\w@])@([\p{L}\p{N}_.-]{2,32})/gu)) {
    const name = lc(m[2]).replace(/[.\-]+$/, "");
    if (ALL_TOKENS.has(name)) all = true;
    else if (byName.has(name)) ids.add(byName.get(name));
  }
  return { ids: [...ids], all };
}

const snippet = (m) => {
  const t = String(m.text || "").replace(/\s+/g, " ").trim();
  if (t) return t.slice(0, 140);
  const a = m.attachment;
  return a ? (a.kind === "image" ? "📷 Ảnh" : a.kind === "audio" ? "🎤 Tin nhắn thoại" : `📎 ${a.name || "Tệp"}`) : "";
};

/* Merge edits / replies / mentions into messages and add "đã thu hồi" placeholders */
function decorate(messages, metaDocs, users, limit) {
  const metas = new Map((metaDocs || []).map((d) => [d.id, d]));
  const userById = new Map((users || []).map((u) => [u.id, u]));
  const live = new Set(messages.map((m) => m.id));
  const out = messages.map((m) => {
    const meta = metas.get(m.id);
    if (!meta) return m;
    const next = { ...m };
    if (typeof meta.text === "string") next.text = meta.text;
    if (meta.editedAt) next.editedAt = meta.editedAt;
    if (meta.replyTo) next.replyTo = { ...meta.replyTo, gone: !live.has(meta.replyTo.id) && Boolean(metas.get(meta.replyTo.id)?.tomb) };
    if (meta.mentions && meta.mentions.length) next.mentions = meta.mentions;
    if (meta.mentionAll) next.mentionAll = true;
    return next;
  });
  /* tombstones inside the loaded window */
  const oldest = messages.length >= (limit || 100) && messages[0] ? Date.parse(messages[0].createdAt) : 0;
  for (const d of metaDocs || []) {
    if (!d.tomb || live.has(d.id)) continue;
    const at = Date.parse(d.tomb.createdAt);
    if (!at || at < oldest) continue;
    const u = userById.get(d.tomb.authorId) || {};
    out.push({
      id: d.id,
      channel: d.tomb.channel,
      authorId: d.tomb.authorId,
      username: u.username || "",
      displayName: u.displayName || u.username || "Thành viên",
      avatarColor: u.avatarColor || "#64748b",
      role: u.role || "student",
      text: "",
      reactions: {},
      pinned: false,
      attachment: null,
      createdAt: d.tomb.createdAt,
      recalled: d.tomb.by === "mod" ? "mod" : "self",
      recalledBy: d.tomb.modName || ""
    });
  }
  out.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return out;
}

async function findMessage(repo, channel, id) {
  const list = await repo.listMessages(channel, 300);
  return (list || []).find((m) => m.id === id) || null;
}

function trimLater(background, repo, channel) {
  background(() => repo.docTrim(metaColl(channel), META_KEEP));
}

/* Routes. Returns true when handled. */
async function handleChatX(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, ADMIN_USERNAME, background } = ctx;
  const need = () => sendJson(res, 401, { error: "Vui lòng đăng nhập." });

  /* ---- edit ---- */
  if (pathname === "/api/messages/edit" && method === "POST") {
    if (!currentUser) return need(), true;
    const body = await readJsonBody(req);
    const channel = String(body.channel || "");
    const id = String(body.messageId || "");
    const text = String(body.text || "").trim().slice(0, await require("./boost").textLimit(repo));
    if (!channel || !id) return sendJson(res, 400, { error: "Thiếu tin nhắn." }), true;
    if (!(await repo.canAccessChannel(currentUser.id, channel))) return sendJson(res, 403, { error: "Không có quyền." }), true;
    const msg = await findMessage(repo, channel, id);
    if (!msg) return sendJson(res, 404, { error: "Không tìm thấy tin nhắn (có thể đã bị thu hồi)." }), true;
    if (msg.authorId !== currentUser.id) return sendJson(res, 403, { error: "Bạn chỉ sửa được tin nhắn của mình." }), true;
    if (!text && !msg.attachment) return sendJson(res, 400, { error: "Tin nhắn không được để trống. Muốn xóa hãy dùng Thu hồi." }), true;
    const users = await repo.listUsers();
    const cz = await censor(repo, text);
    const mentions = parseMentions(cz.text, users);
    const prev = (await repo.docGet(metaColl(channel), id)) || {};
    const { id: _i, coll: _c, updatedAt: _u, ...keep } = prev;
    const editedAt = new Date().toISOString();
    await repo.docPut(metaColl(channel), id, { ...keep, createdAt: msg.createdAt, text: cz.text, editedAt, mentions: mentions.ids, mentionAll: mentions.all });
    trimLater(background, repo, channel);
    return sendJson(res, 200, { ok: true, text: cz.text, editedAt, censored: cz.hit }), true;
  }

  /* ---- recall (author) / delete (moderator) ---- */
  if (pathname === "/api/messages/recall" && method === "POST") {
    if (!currentUser) return need(), true;
    const body = await readJsonBody(req);
    const channel = String(body.channel || "");
    const id = String(body.messageId || "");
    if (!channel || !id) return sendJson(res, 400, { error: "Thiếu tin nhắn." }), true;
    if (!(await repo.canAccessChannel(currentUser.id, channel))) return sendJson(res, 403, { error: "Không có quyền." }), true;
    const msg = await findMessage(repo, channel, id);
    if (!msg) return sendJson(res, 404, { error: "Tin nhắn không còn tồn tại." }), true;
    const mine = msg.authorId === currentUser.id;
    if (!mine) {
      const p = await permsFor(repo, currentUser, channel, { ADMIN_USERNAME });
      if (!p.canModerate) return sendJson(res, 403, { error: "Chỉ quản trị viên mới xóa được tin nhắn của người khác." }), true;
      const author = (await repo.listUsers()).find((u) => u.id === msg.authorId);
      if (author && lc(author.username) === ADMIN_USERNAME && !isRootAdmin(currentUser, ADMIN_USERNAME)) {
        return sendJson(res, 403, { error: "Không thể xóa tin nhắn của quản trị viên gốc." }), true;
      }
    }
    /* the content is really deleted; only a "đã thu hồi" marker stays */
    await repo.deleteMessage(id);
    await repo.docPut(metaColl(channel), id, {
      createdAt: msg.createdAt,
      tomb: {
        channel,
        authorId: msg.authorId,
        createdAt: msg.createdAt,
        by: mine ? "self" : "mod",
        modName: mine ? "" : currentUser.display_name || currentUser.username
      }
    });
    trimLater(background, repo, channel);
    return sendJson(res, 200, { ok: true, by: mine ? "self" : "mod" }), true;
  }

  /* ---- bad-word list (root admin + teachers) ---- */
  if (pathname === "/api/chat/badwords" && (method === "GET" || method === "POST")) {
    if (!currentUser) return need(), true;
    if (!isRootAdmin(currentUser, ADMIN_USERNAME) && currentUser.role !== "teacher") {
      return sendJson(res, 403, { error: "Chỉ admin hoặc giáo viên mới sửa được danh sách từ cấm." }), true;
    }
    if (method === "POST") {
      const body = await readJsonBody(req);
      const words = body.reset ? DEFAULT_BADWORDS.slice() : cleanWords(body.words);
      await repo.docPut(MODS_COLL, BADWORDS_ID, { words });
    }
    const { words } = await loadBadWords(repo, true);
    return sendJson(res, 200, { words, defaults: DEFAULT_BADWORDS }), true;
  }

  /* ---- moderators: add / remove (root admin + teachers) ---- */
  if (pathname === "/api/chat/mods" && method === "POST") {
    if (!currentUser) return need(), true;
    if (!isRootAdmin(currentUser, ADMIN_USERNAME) && currentUser.role !== "teacher") {
      return sendJson(res, 403, { error: "Chỉ admin hoặc giáo viên mới chỉ định quản trị viên chat." }), true;
    }
    const body = await readJsonBody(req);
    const uid = String(body.userId || "");
    if (!uid) return sendJson(res, 400, { error: "Thiếu người dùng." }), true;
    const mods = new Set(await loadMods(repo));
    if (body.on) mods.add(uid);
    else mods.delete(uid);
    await repo.docPut(MODS_COLL, MODS_ID, { ids: [...mods] });
    return sendJson(res, 200, { ok: true, mods: [...mods] }), true;
  }

  /* ---- mute / unmute (moderators) ---- */
  if (pathname === "/api/chat/mute" && method === "POST") {
    if (!currentUser) return need(), true;
    const body = await readJsonBody(req);
    const uid = String(body.userId || "");
    const minutes = Math.max(0, Math.min(60 * 24 * 7, Number(body.minutes) || 0));
    const p = await permsFor(repo, currentUser, "sanh-chung", { ADMIN_USERNAME });
    if (!p.isMod) return sendJson(res, 403, { error: "Chỉ quản trị viên mới cấm chat được." }), true;
    if (!uid || uid === currentUser.id) return sendJson(res, 400, { error: "Không hợp lệ." }), true;
    const target = (await repo.listUsers()).find((u) => u.id === uid);
    if (!target) return sendJson(res, 404, { error: "Không tìm thấy người dùng." }), true;
    if (lc(target.username) === ADMIN_USERNAME || target.role === "teacher") {
      return sendJson(res, 403, { error: "Không thể cấm chat admin hoặc giáo viên." }), true;
    }
    if (!minutes) await repo.docDelete(MUTE_COLL, uid);
    else await repo.docPut(MUTE_COLL, uid, { until: Date.now() + minutes * 60000, by: currentUser.display_name || currentUser.username });
    return sendJson(res, 200, { ok: true, mutes: await loadMutes(repo) }), true;
  }

  return false;
}

/* Called by POST /api/messages before saving: mute check, reply snapshot, mentions */
async function prepareSend(repo, currentUser, channel, body, { ADMIN_USERNAME }) {
  if (!channel.startsWith("dm:")) {
    const mute = await safe(() => repo.docGet(MUTE_COLL, currentUser.id), null);
    if (mute && Number(mute.until) > Date.now()) {
      const mins = Math.ceil((Number(mute.until) - Date.now()) / 60000);
      return { error: `Bạn đang bị quản trị viên cấm chat thêm ${mins >= 60 ? `${Math.ceil(mins / 60)} giờ` : `${mins} phút`}.` };
    }
  }
  /* channel lock / slow mode (admins, teachers and chat mods are exempt) */
  if (!channel.startsWith("dm:") && !channel.startsWith("grp:")) {
    const rule = (await loadRules(repo))[channel];
    if (rule && (rule.locked || rule.slow)) {
      const exempt = isRootAdmin(currentUser, ADMIN_USERNAME) || currentUser.role === "teacher" || (await loadMods(repo)).includes(currentUser.id);
      if (!exempt) {
        if (rule.locked) return { error: "Kênh này đang được quản trị viên khóa, tạm thời chỉ đọc." };
        const key = `${channel}|${currentUser.id}`;
        const last = await safe(() => repo.docGet("chatslow", key), null);
        const wait = Number(rule.slow) * 1000 - (Date.now() - Number((last && last.at) || 0));
        if (wait > 0) return { error: `Kênh đang bật chế độ chậm: chờ thêm ${Math.ceil(wait / 1000)} giây rồi gửi tiếp nhé.` };
        safe(() => repo.docPut("chatslow", key, { at: Date.now() }), null);
      }
    }
  }
  const cz = await censor(repo, String(body.text || ""));
  const text = cz.text;
  const users = await repo.listUsers();
  const mentions = parseMentions(text, users);
  let replyTo = null;
  const rid = String(body.replyTo || "");
  if (rid) {
    const orig = await findMessage(repo, channel, rid);
    if (orig) {
      const metaPrev = await safe(() => repo.docGet(metaColl(channel), rid), null);
      const u = users.find((x) => x.id === orig.authorId) || {};
      replyTo = {
        id: orig.id,
        authorId: orig.authorId,
        name: u.displayName || orig.displayName || orig.username || "",
        text: snippet({ ...orig, text: metaPrev && typeof metaPrev.text === "string" ? metaPrev.text : orig.text })
      };
    }
  }
  return { mentions, replyTo, users, text, censored: cz.hit };
}

async function afterSend(repo, background, { id, channel, createdAt, mentions, replyTo }) {
  if (!replyTo && !mentions.ids.length && !mentions.all) return;
  await repo.docPut(metaColl(channel), id, {
    createdAt,
    ...(replyTo ? { replyTo } : {}),
    mentions: mentions.ids,
    mentionAll: mentions.all
  });
  trimLater(background, repo, channel);
}

/* Extra data for the chat poll */
async function chatState(repo, currentUser, channel, { ADMIN_USERNAME }) {
  const [metaDocs, mods, mutes, rules] = await Promise.all([
    safe(() => repo.docList(metaColl(channel)), []),
    loadMods(repo),
    loadMutes(repo),
    loadRules(repo)
  ]);
  const perms = await permsFor(repo, currentUser, channel, { ADMIN_USERNAME, mods });
  return {
    metaDocs,
    chat: {
      ...perms,
      mods,
      mutes,
      myMuteUntil: currentUser && mutes[currentUser.id] ? mutes[currentUser.id].until : 0,
      rule: rules[channel] || null
    }
  };
}

module.exports = { loadRules, saveRules, loadMods, censorWith, buildBadRe, DEFAULT_BADWORDS, handleChatX, prepareSend, afterSend, chatState, decorate, parseMentions };
