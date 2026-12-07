"use strict";

/* Siêu công cụ (v2): statistics, a 360° view of one account, mass messages and gifts,
   shop settings, order fixes, moderation and site effects. Routes: /api/adminx/plus/*
   Called by lib/adminx.js after it has checked that the caller is staff. */

const crypto = require("crypto");
const authx = require("./authx");
const boost = require("./boost");
const streak = require("./streak");

const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);
const clean = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const text = (s, n) => String(s == null ? "" : s).trim().slice(0, n);
const DAY = 86400000;
const dayKey = (ms) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
const timeOf = (v) => (typeof v === "number" ? v : Date.parse(v || 0) || 0);
const PUBLIC_CHANNELS = ["sanh-chung", "hoc-tap", "ky-niem-6a7"];
const EFFECTS = ["none", "snow", "sakura", "leaves", "confetti", "stars"];
const AUDIENCES = ["all", "students", "boosters", "inactive7", "active7"];
const MONEY_KINDS = ["zalopay", "cash"];

const csv = (rows) => "﻿" + rows.map((r) => r.map((v) => {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; /* no spreadsheet formulas from user-chosen names */
  return `"${s.replace(/"/g, '""')}"`;
}).join(",")).join("\r\n");

async function audienceOf(repo, kind) {
  const users = await safe(() => repo.listUsers(), []);
  const now = Date.now();
  const seen = (u) => timeOf(u.lastSeen || u.last_seen);
  if (kind === "students") return users.filter((u) => !u.isAdmin && u.role !== "teacher");
  if (kind === "inactive7") return users.filter((u) => now - seen(u) > 7 * DAY);
  if (kind === "active7") return users.filter((u) => now - seen(u) <= 7 * DAY);
  if (kind === "boosters") {
    const ids = new Set((await safe(() => repo.docList("boostu"), [])).filter((d) => Number(d.count) > 0).map((d) => d.id));
    return users.filter((u) => ids.has(u.id));
  }
  return users;
}

async function insights(repo) {
  const now = Date.now();
  const [users, orders, coinDocs, boostDocs, streaks, counts, size, msgs] = await Promise.all([
    safe(() => repo.listUsers(), []),
    safe(() => repo.docList("boosthist"), []),
    safe(() => repo.docList("coin"), []),
    safe(() => repo.docList("boostu"), []),
    safe(() => streak.listAll(repo), []),
    safe(() => repo.docCounts(), null),
    safe(() => repo.getDbSizeBytes(), 0),
    safe(() => repo.listAllMessages(3000), [])
  ]);
  const name = new Map(users.map((u) => [u.id, u.displayName || u.username]));
  const days = [];
  for (let i = 29; i >= 0; i--) days.push(dayKey(now - i * DAY));
  const zero = () => Object.fromEntries(days.map((d) => [d, 0]));
  const revenue = zero();
  const signups = zero();
  const messages = zero();
  const paid = orders.filter((o) => o.status === "approved" && MONEY_KINDS.includes(o.kind));
  const byMethod = { zalopay: 0, cash: 0 };
  const byPayer = {};
  for (const o of paid) {
    const amount = Number(o.amountVnd) || 0;
    const d = dayKey(timeOf(o.decidedAt || o.createdAt));
    if (d in revenue) revenue[d] += amount;
    byMethod[o.kind] += amount;
    byPayer[o.uid] = (byPayer[o.uid] || 0) + amount;
  }
  for (const u of users) {
    const d = dayKey(timeOf(u.createdAt));
    if (d in signups) signups[d] += 1;
  }
  const hours = Array.from({ length: 24 }, () => 0);
  for (const m of msgs) {
    const t = timeOf(m.createdAt);
    const d = dayKey(t);
    if (d in messages) messages[d] += 1;
    hours[new Date(t + 7 * 3600000).getUTCHours()] += 1;
  }
  const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, value]) => ({ id, name: name.get(id) || "(đã xóa)", value }));
  const series = (o) => days.map((d) => ({ day: d, n: o[d] }));
  return {
    totals: {
      users: users.length,
      revenueVnd: paid.reduce((s, o) => s + (Number(o.amountVnd) || 0), 0),
      orders: orders.length,
      pending: orders.filter((o) => o.status === "pending").length,
      rejected: orders.filter((o) => o.status === "rejected").length,
      boosts: await boost.serverCount(repo),
      boosters: boostDocs.filter((d) => Number(d.count) > 0).length,
      coinsHeld: coinDocs.reduce((s, d) => s + (Number(d.balance) || 0), 0),
      coinsEarned: coinDocs.reduce((s, d) => s + (Number(d.earned) || 0), 0),
      coinsSpent: coinDocs.reduce((s, d) => s + (Number(d.spent) || 0), 0),
      streaks: streaks.filter((s) => s.visible).length,
      active24h: users.filter((u) => now - timeOf(u.lastSeen || u.last_seen) < DAY).length,
      active7d: users.filter((u) => now - timeOf(u.lastSeen || u.last_seen) < 7 * DAY).length,
      dbBytes: Number(size) || 0
    },
    byMethod,
    revenue: series(revenue),
    signups: series(signups),
    messages: series(messages),
    hours,
    topPayers: top(byPayer),
    topCoins: top(Object.fromEntries(coinDocs.map((d) => [d.id, Number(d.balance) || 0]))),
    topBoosters: top(Object.fromEntries(boostDocs.map((d) => [d.id, Number(d.count) || 0]))),
    collections: counts
  };
}

async function userCard(repo, row) {
  const uid = row.id;
  const [coin, mine, orders, streaks, friends, notes, warns, sec] = await Promise.all([
    boost.coinDoc(repo, uid),
    safe(() => repo.docGet("boostu", uid), null),
    safe(() => repo.docList("boosthist"), []),
    safe(() => streak.listFor(repo, uid), []),
    safe(() => repo.getFriendshipsForUser(uid), { friends: [] }),
    safe(() => repo.docGet("adminnote", uid), null),
    safe(() => repo.docGet("userwarn", uid), null),
    safe(() => authx.adminSummary(repo), {})
  ]);
  const s = sec[uid] || {};
  return {
    id: uid,
    username: row.username,
    name: row.display_name || row.displayName || row.username,
    role: row.role || "student",
    stars: Number(row.stars) || 0,
    createdAt: row.created_at || row.createdAt || "",
    lastSeen: Number(row.last_seen || row.lastSeen) || 0,
    coins: { balance: coin.balance, earned: coin.earned || 0, spent: coin.spent || 0, log: (coin.log || []).slice(-12).reverse() },
    boosts: Number(mine && mine.count) || 0,
    orders: orders.filter((o) => o.uid === uid).sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt)).slice(0, 20),
    streaks: streaks.length,
    friends: (friends.friends || []).length,
    emailVerified: Boolean(s.emailVerified),
    twofa: Boolean(s.twofa && (s.twofa.email || s.twofa.totp)),
    lastLogin: s.lastLogin || 0,
    note: (notes && notes.text) || "",
    warnings: ((warns && warns.items) || []).slice().reverse()
  };
}

/* ctx: handleAdminX's context + { log, needLevel, getTarget, isRoot, actor } */
async function handlePlus(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, log, needLevel, getTarget, isRoot, actor, parsedUrl, push, background } = ctx;
  if (!pathname.startsWith("/api/adminx/plus/")) return false;
  const route = pathname.slice("/api/adminx/plus/".length);
  const q = (k) => String((parsedUrl && parsedUrl.searchParams.get(k)) || "");
  const ok = (data) => (sendJson(res, 200, data), true);
  const fail = (status, error) => (sendJson(res, status, { error }), true);
  const notify = (ids, title, body) => {
    if (push && background) background(() => push.notify(repo, { recipients: ids, exceptId: currentUser.id, payload: { type: "announce", title, body: body.slice(0, 160), tag: `plus-${Date.now()}`, url: "/dashboard" } }));
  };

  if (method === "GET") {
    if (route === "insights") return ok(await insights(repo));
    if (route === "user") {
      const name = q("q").trim().replace(/^@/, "").toLowerCase();
      if (!name) return fail(400, "Nhập username.");
      let row = await safe(() => repo.getUserByUsername(name), null);
      if (!row) {
        const hit = (await safe(() => repo.listUsers(), [])).find((u) => `${u.username} ${u.displayName}`.toLowerCase().includes(name));
        row = hit ? await safe(() => repo.getUserById(hit.id), null) : null;
      }
      if (!row) return fail(404, "Không tìm thấy tài khoản.");
      return ok({ user: await userCard(repo, row) });
    }
    if (route === "messages") {
      const term = q("q").trim().toLowerCase();
      const ch = q("channel");
      const items = (await safe(() => repo.listAllMessages(3000), []))
        .filter((m) => PUBLIC_CHANNELS.includes(m.channel) && (!ch || m.channel === ch))
        .filter((m) => !term || `${m.text} ${m.username} ${m.displayName} ${m.attachmentName || ""}`.toLowerCase().includes(term))
        .slice(0, 80)
        .map((m) => ({ id: m.id, channel: m.channel, username: m.username, name: m.displayName, text: String(m.text || "").slice(0, 400), file: m.attachmentName || "", createdAt: m.createdAt }));
      return ok({ items });
    }
    if (route === "projects") {
      const items = (await safe(() => repo.listProjects(100), [])).map((p) => ({ id: p.id, title: p.title, author: p.authorName || p.username || p.authorId, createdAt: p.createdAt }));
      return ok({ items });
    }
    if (route === "shop") {
      const [shop, missions, cfg] = await Promise.all([boost.shopCfg(repo), safe(() => repo.docGet("boostcfg", "missions"), null), safe(() => repo.docGet("settings", "site-fx"), null)]);
      return ok({
        shop,
        missions: boost.MISSIONS.map((m) => ({ id: m.id, title: m.title, reward: (missions && missions.rewards && missions.rewards[m.id]) || m.reward, on: !((missions && missions.off) || []).includes(m.id) })),
        fx: { effect: (cfg && cfg.effect) || "none", countdown: (cfg && cfg.countdown) || null },
        effects: EFFECTS
      });
    }
    if (route === "export-users") {
      const [users, coinDocs, boostDocs] = await Promise.all([repo.listUsers(), safe(() => repo.docList("coin"), []), safe(() => repo.docList("boostu"), [])]);
      const coins = new Map(coinDocs.map((d) => [d.id, d.balance]));
      const boosts = new Map(boostDocs.map((d) => [d.id, d.count]));
      const rows = [["Username", "Tên", "Vai trò", "Coin", "Boost", "Ngày tạo", "Hoạt động cuối"]].concat(users.map((u) => {
        const seen = timeOf(u.lastSeen || u.last_seen);
        return [u.username, u.displayName, u.role, coins.get(u.id) || 0, boosts.get(u.id) || 0, String(u.createdAt || "").slice(0, 10), seen ? new Date(seen).toISOString().slice(0, 16) : ""];
      }));
      log("plus:export-users", `${users.length} tài khoản`);
      return ok({ filename: `6a7-tai-khoan-${dayKey(Date.now())}.csv`, csv: csv(rows), count: users.length });
    }
    return false;
  }
  if (method !== "POST") return false;
  const body = await readJsonBody(req);

  /* ---- one account ---- */
  if (route === "user-action") {
    const action = String(body.action || "");
    if (action === "note") {
      const row = await safe(() => repo.getUserById(String(body.userId || "")), null);
      if (!row) return fail(404, "Không tìm thấy tài khoản.");
      await repo.docPut("adminnote", row.id, { text: text(body.text, 600), by: actor, at: Date.now() });
      return ok({ ok: true });
    }
    if (["coins-set", "stars", "logout"].includes(action) && needLevel(3, "làm thao tác này")) return true;
    const { row, error } = await getTarget(body.userId);
    if (error) return true;
    if (action === "warn" || action === "message") {
      const msg = text(body.text, 400);
      if (!msg) return fail(400, "Nhập nội dung.");
      if (action === "warn") {
        const d = (await safe(() => repo.docGet("userwarn", row.id), null)) || { items: [] };
        await repo.docPut("userwarn", row.id, { items: [...d.items, { text: msg, by: actor, at: Date.now() }].slice(-20) });
      }
      const title = action === "warn" ? "⚠️ Cảnh cáo từ quản trị viên" : `💌 Lời nhắn từ ${actor}`;
      await boost.pushNews(repo, row.id, msg, action !== "warn", title);
      notify([row.id], title, msg);
    } else if (action === "clear-warnings") {
      await repo.docDelete("userwarn", row.id);
    } else if (action === "logout") {
      await authx.revokeAll(repo, row.id);
    } else if (action === "reset-missions") {
      await repo.docDelete("coinprog", row.id);
    } else if (action === "coins-set") {
      const value = Math.floor(Number(body.value));
      if (!(value >= 0 && value <= 1000000)) return fail(400, "Số coin từ 0 đến 1.000.000.");
      const c = await boost.coinDoc(repo, row.id);
      await boost.grantCoins(repo, row.id, value - (Number(c.balance) || 0), "Admin đặt lại số dư");
    } else if (action === "stars") {
      const value = Math.floor(Number(body.value));
      if (!value || Math.abs(value) > 100) return fail(400, "Số sao từ -100 đến 100.");
      await repo.awardUserStars(row.id, value);
    } else return fail(400, "Thao tác không hợp lệ.");
    log(`plus:${action}`, `@${row.username}`);
    return ok({ ok: true });
  }

  /* ---- many accounts ---- */
  if (route === "broadcast") {
    if (needLevel(3, "gửi lời nhắn hàng loạt")) return true;
    const kind = AUDIENCES.includes(body.audience) ? body.audience : "all";
    const title = clean(body.title, 80);
    const msg = text(body.text, 400);
    if (!title || !msg) return fail(400, "Nhập tiêu đề và nội dung.");
    const list = (await audienceOf(repo, kind)).filter((u) => u.id !== currentUser.id).slice(0, 500);
    for (const u of list) await boost.pushNews(repo, u.id, msg, true, title);
    if (body.push && list.length) notify(list.map((u) => u.id), title, msg);
    log("plus:broadcast", `${kind} · ${list.length} người · ${title}`);
    return ok({ ok: true, people: list.length });
  }
  if (route === "raffle") {
    if (needLevel(3, "quay thưởng")) return true;
    const winners = Math.floor(Number(body.winners));
    const coins = Math.floor(Number(body.coins));
    if (!(winners >= 1 && winners <= 20)) return fail(400, "Số người trúng từ 1 đến 20.");
    if (!(coins >= 1 && coins <= 5000)) return fail(400, "Phần thưởng từ 1 đến 5000 coin.");
    const pool = (await audienceOf(repo, AUDIENCES.includes(body.audience) ? body.audience : "active7")).filter((u) => !u.isAdmin && u.id !== currentUser.id);
    if (!pool.length) return fail(400, "Không có ai trong nhóm này.");
    const picked = [];
    while (picked.length < winners && pool.length) picked.push(pool.splice(crypto.randomInt(pool.length), 1)[0]);
    for (const u of picked) {
      await boost.grantCoins(repo, u.id, coins, "Trúng quay thưởng");
      await boost.pushNews(repo, u.id, `Bạn vừa trúng ${coins} coin trong đợt quay thưởng của lớp!`, true, "🎰 Trúng thưởng!");
    }
    log("plus:raffle", `${picked.map((u) => `@${u.username}`).join(", ")} +${coins}`);
    return ok({ ok: true, winners: picked.map((u) => ({ username: u.username, name: u.displayName || u.username })), coins });
  }
  if (route === "giftcodes-bulk") {
    if (needLevel(3, "tạo giftcode")) return true;
    const count = Math.floor(Number(body.count));
    const coins = Math.max(0, Math.min(5000, Math.floor(Number(body.coins) || 0)));
    const boosts = Math.max(0, Math.min(20, Math.floor(Number(body.boosts) || 0)));
    if (!(count >= 1 && count <= 50)) return fail(400, "Tạo từ 1 đến 50 mã mỗi lần.");
    if (!coins && !boosts) return fail(400, "Mã phải có coin hoặc boost.");
    const codes = [];
    for (let i = 0; i < count; i++) {
      const code = `QUA-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      await repo.docPut("giftcodes", code, { code, coins, boosts, maxUses: 1, usedBy: [], createdAt: Date.now(), createdBy: actor });
      codes.push(code);
    }
    log("plus:giftcodes", `${count} mã · ${coins} coin · ${boosts} boost`);
    return ok({ ok: true, codes });
  }
  if (route === "logout-all") {
    if (!isRoot) return fail(403, "Chỉ admin gốc mới đăng xuất được tất cả.");
    const list = (await safe(() => repo.listUsers(), [])).filter((u) => u.id !== currentUser.id);
    for (const u of list) await authx.revokeAll(repo, u.id);
    log("plus:logout-all", `${list.length} tài khoản`);
    return ok({ ok: true, people: list.length });
  }

  /* ---- orders and the server boost count ---- */
  if (route === "order") {
    if (needLevel(3, "sửa đơn hàng")) return true;
    const rec = await safe(() => repo.docGet("boosthist", String(body.id || "")), null);
    if (!rec) return fail(404, "Không tìm thấy đơn.");
    if (body.action === "refund") {
      if (rec.status !== "approved") return fail(409, "Chỉ hoàn tác được đơn đã duyệt.");
      const n = Number(rec.boosts) || 0;
      const server = await boost.serverCount(repo);
      await repo.docPut("boost", "server", { count: Math.max(0, server - n), updatedAt: Date.now() });
      const u = await safe(() => repo.docGet("boostu", rec.uid), null);
      await repo.docPut("boostu", rec.uid, { count: Math.max(0, (Number(u && u.count) || 0) - n) });
      if (rec.kind === "coin" && rec.coins) await boost.grantCoins(repo, rec.uid, Number(rec.coins), "Hoàn coin đơn đã hủy");
      await repo.docPut("boosthist", rec.id, { ...rec, status: "refunded", decidedAt: Date.now(), decidedBy: actor, decidedNote: clean(body.note, 160) });
      await boost.pushNews(repo, rec.uid, `Đơn ${rec.orderCode || ""} (+${n} boost) đã được hoàn tác. Liên hệ quản trị viên nếu bạn cần hoàn tiền.`, false, "↩️ Đơn đã hoàn tác");
    } else if (body.action === "delete") {
      if (rec.status === "approved" || rec.status === "pending") return fail(409, "Chỉ xóa được đơn đã từ chối, hủy hoặc hoàn tác.");
      await repo.docDelete("boosthist", rec.id);
    } else return fail(400, "Thao tác không hợp lệ.");
    log(`plus:order-${body.action}`, `@${rec.username} · ${rec.boosts} boost`);
    return ok({ ok: true });
  }
  if (route === "server-boost") {
    if (!isRoot) return fail(403, "Chỉ admin gốc mới đặt lại số boost.");
    const count = Math.floor(Number(body.count));
    if (!(count >= 0 && count <= 100000)) return fail(400, "Số boost không hợp lệ.");
    await repo.docPut("boost", "server", { count, updatedAt: Date.now() });
    log("plus:server-boost", String(count));
    return ok({ ok: true, count });
  }

  /* ---- shop, missions, site effects ---- */
  if (route === "shop") {
    if (needLevel(3, "đổi giá và cửa hàng")) return true;
    const price = Math.floor(Number(body.price));
    const coinsPerBoost = Math.floor(Number(body.coinsPerBoost));
    if (!(price >= 1000 && price <= 1000000)) return fail(400, "Giá từ 1.000đ đến 1.000.000đ.");
    if (!(coinsPerBoost >= 10 && coinsPerBoost <= 100000)) return fail(400, "Số coin đổi 1 boost từ 10 đến 100.000.");
    await repo.docPut("boostcfg", "shop", { price, coinsPerBoost, closed: Boolean(body.closed), closedNote: clean(body.closedNote, 160), qrOn: body.qrOn !== false, cashOn: body.cashOn !== false, reloads: Math.max(0, Math.min(20, Math.floor(Number(body.reloads ?? 3)) || 0)) });
    log("plus:shop", `${price}đ · ${coinsPerBoost} coin${body.closed ? " · đóng" : ""}`);
    return ok({ ok: true, shop: await boost.shopCfg(repo) });
  }
  if (route === "missions") {
    if (needLevel(3, "sửa nhiệm vụ")) return true;
    const rewards = {};
    const off = [];
    for (const m of Array.isArray(body.missions) ? body.missions : []) {
      if (!boost.MISSIONS.some((x) => x.id === m.id)) continue;
      const r = Math.floor(Number(m.reward));
      if (r >= 1 && r <= 1000) rewards[m.id] = r;
      if (m.on === false) off.push(m.id);
    }
    await repo.docPut("boostcfg", "missions", { rewards, off });
    log("plus:missions", `tắt ${off.length}`);
    return ok({ ok: true });
  }
  if (route === "fx") {
    if (needLevel(3, "đổi hiệu ứng web")) return true;
    const effect = EFFECTS.includes(body.effect) ? body.effect : "none";
    const at = Date.parse(body.countdown && body.countdown.at);
    const title = clean(body.countdown && body.countdown.title, 80);
    const countdown = title && Number.isFinite(at) ? { title, at: new Date(at).toISOString() } : null;
    await repo.docPut("settings", "site-fx", { effect, countdown });
    log("plus:fx", `${effect}${countdown ? ` · ${title}` : ""}`);
    return ok({ ok: true });
  }

  /* ---- moderation ---- */
  if (route === "message-delete") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 50);
    const known = new Set((await safe(() => repo.listAllMessages(3000), [])).filter((m) => PUBLIC_CHANNELS.includes(m.channel)).map((m) => m.id));
    const targets = ids.filter((id) => known.has(id));
    for (const id of targets) await repo.deleteMessage(id);
    if (targets.length) log("plus:message-delete", `${targets.length} tin`);
    return ok({ ok: true, removed: targets.length });
  }
  if (route === "project-delete") {
    if (needLevel(3, "xóa dự án")) return true;
    const p = await safe(() => repo.getProjectById(String(body.id || "")), null);
    if (!p) return fail(404, "Không tìm thấy dự án.");
    await repo.deleteProject(p.id);
    log("plus:project-delete", p.title);
    return ok({ ok: true });
  }
  return false;
}

module.exports = { handlePlus, insights, audienceOf, EFFECTS };
