"use strict";

/* Server boost, coins and payment history.

   - 1 boost = 5.000đ. More boosts on the server unlock more perks for the whole web.
   - Pay by ZaloPay QR or by cash handed to an admin. Either way the user sends a request, the admins
     are told, and the admin presses Đồng ý (+boosts) or Từ chối (nothing changes).
   - Coins are earned with daily missions; 100 coins = 1 boost.

   Docs:
     boost/server              { count }                         boosts on the whole server
     boostu/<uid>              { count }                         boosts one person has given
     boosthist/<id>            payment / coin / manual history (also the pending requests)
     boostcfg/pay              { payee, note, qr }               what the pay screen shows
     boostnews/<uid>           { items:[{id,text,ok,at}] }       "admin approved / rejected" the user has not seen
     coin/<uid>                { balance, earned, spent, log }
     coinprog/<uid>            { day, msgs, claimed:{missionId:true} }                                      */

const crypto = require("crypto");
const streak = require("./streak");

const PRICE_VND = 5000;
const COINS_PER_BOOST = 100;
const MAX_BOOSTS_PER_REQUEST = 40;
const MAX_PENDING_PER_USER = 5;
const MAX_QR_LEN = 1_800_000;

/* what each boost level opens. `live` = already working on the site, the rest is announced as "sắp mở" */
const PERKS = [
  { at: 1, id: "wall", icon: "⚡", title: "Bảng vinh danh Booster", desc: "Tên bạn nằm trên bảng vinh danh của server.", live: true },
  { at: 3, id: "longmsg", icon: "💬", title: "Tin nhắn dài 3000 ký tự", desc: "Chat được viết dài gấp đôi (mặc định 1500).", live: true },
  { at: 5, id: "namecolor", icon: "🎨", title: "Màu tên Booster", desc: "Tên người boost đổi sang màu vàng trong chat.", live: false },
  { at: 10, id: "theme", icon: "🌈", title: "Giao diện đặc biệt cho cả lớp", desc: "Mở bộ giao diện nền động cho mọi thành viên.", live: false },
  { at: 20, id: "gold", icon: "👑", title: "Server vàng", desc: "Huy hiệu vàng cho cả server và khung đặc biệt.", live: false }
];

const MISSIONS = [
  { id: "checkin", title: "Điểm danh hôm nay", desc: "Vào web mỗi ngày", reward: 5, goal: 1 },
  { id: "chat5", title: "Nhắn 5 tin nhắn", desc: "Gửi 5 tin nhắn trong ngày", reward: 10, goal: 5 },
  { id: "streak", title: "Giữ chuỗi 🔥", desc: "Đang có chuỗi từ 3 ngày với một người bạn", reward: 15, goal: 1 }
];

const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);
const dayKey = (ms = Date.now()) => new Date(ms + 7 * 3600000).toISOString().slice(0, 10);
const clean = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);
const rid = (p) => `${p}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;

const levelOf = (count) => PERKS.filter((p) => count >= p.at).length;
const nextPerk = (count) => PERKS.find((p) => count < p.at) || null;

async function serverCount(repo) {
  const d = await safe(() => repo.docGet("boost", "server"), null);
  return Math.max(0, Number(d && d.count) || 0);
}
/* chat limit grows with boosts (used by api/hub.js) */
async function textLimit(repo) {
  return (await serverCount(repo)) >= 3 ? 3000 : 1500;
}

async function addBoosts(repo, uid, n) {
  const server = await serverCount(repo);
  await repo.docPut("boost", "server", { count: server + n, updatedAt: Date.now() });
  const u = await safe(() => repo.docGet("boostu", uid), null);
  await repo.docPut("boostu", uid, { count: (Number(u && u.count) || 0) + n });
}

async function staffIds(repo) {
  const users = await safe(() => repo.listUsers(), []);
  return users.filter((u) => u.isAdmin || u.canManage || u.role === "teacher" || u.extraRole === "admin" || u.extraRole === "dev" || u.extraRole === "manager").map((u) => u.id);
}

async function pushNews(repo, uid, text, ok) {
  const d = (await safe(() => repo.docGet("boostnews", uid), null)) || { items: [] };
  d.items = [...(d.items || []), { id: rid("bn"), text, ok: Boolean(ok), at: Date.now() }].slice(-10);
  await repo.docPut("boostnews", uid, d);
}

/* ---------------- coins ---------------- */
async function coinDoc(repo, uid) {
  return (await safe(() => repo.docGet("coin", uid), null)) || { balance: 0, earned: 0, spent: 0, log: [] };
}
async function progDoc(repo, uid) {
  const d = await safe(() => repo.docGet("coinprog", uid), null);
  const today = dayKey();
  return d && d.day === today ? d : { day: today, msgs: 0, claimed: {} };
}
/* called for every message a person sends */
async function countMessage(repo, uid) {
  const p = await progDoc(repo, uid);
  if (p.msgs < 50) {
    p.msgs += 1;
    await repo.docPut("coinprog", uid, p);
  }
}
async function missionState(repo, uid) {
  const p = await progDoc(repo, uid);
  const active = await streak.hasActive(repo, uid);
  const progress = { checkin: 1, chat5: Math.min(p.msgs, 5), streak: active ? 1 : 0 };
  return MISSIONS.map((m) => ({ ...m, progress: progress[m.id], done: progress[m.id] >= m.goal, claimed: Boolean(p.claimed[m.id]) }));
}

/* ---------------- public API ---------------- */
async function publicInfo(repo, currentUser) {
  const [count, cfg] = await Promise.all([serverCount(repo), safe(() => repo.docGet("boostcfg", "pay"), null)]);
  const users = await safe(() => repo.listUsers(), []);
  const boosters = (await safe(() => repo.docList("boostu"), []))
    .filter((d) => Number(d.count) > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((d) => {
      const u = users.find((x) => x.id === d.id);
      return u ? { id: u.id, name: u.displayName || u.username, count: d.count } : null;
    })
    .filter(Boolean);
  const next = nextPerk(count);
  const out = {
    price: PRICE_VND,
    coinsPerBoost: COINS_PER_BOOST,
    server: { count, level: levelOf(count), next: next ? { at: next.at, title: next.title } : null },
    perks: PERKS.map((p) => ({ ...p, unlocked: count >= p.at })),
    boosters,
    pay: { payee: (cfg && cfg.payee) || "", note: (cfg && cfg.note) || "", qr: (cfg && cfg.qr) || "" }
  };
  if (currentUser) {
    const [mine, coin, news] = await Promise.all([safe(() => repo.docGet("boostu", currentUser.id), null), coinDoc(repo, currentUser.id), safe(() => repo.docGet("boostnews", currentUser.id), null)]);
    out.me = { boosts: Number(mine && mine.count) || 0, coins: coin.balance, news: (news && news.items) || [] };
  }
  return out;
}

async function handlePublic(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, push, background } = ctx;
  if (!/^\/api\/(boost|coins|streaks)(\/|$)/.test(pathname)) return false;

  if (pathname === "/api/boost/info" && method === "GET") return sendJson(res, 200, await publicInfo(repo, currentUser)), true;
  if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." }), true;
  const me = currentUser;

  if (pathname === "/api/streaks" && method === "GET") return sendJson(res, 200, { items: await streak.listFor(repo, me.id) }), true;

  /* the person pays (or hands cash over) and tells us: this creates a pending request for the admins */
  if (pathname === "/api/boost/request" && method === "POST") {
    const body = await readJsonBody(req);
    const method_ = body.method === "cash" ? "cash" : "zalopay";
    const boosts = Math.floor(Number(body.boosts));
    if (!(boosts >= 1 && boosts <= MAX_BOOSTS_PER_REQUEST)) return sendJson(res, 400, { error: `Chọn từ 1 đến ${MAX_BOOSTS_PER_REQUEST} boost.` }), true;
    const mine = (await safe(() => repo.docList("boosthist"), [])).filter((h) => h.uid === me.id && h.status === "pending");
    if (mine.length >= MAX_PENDING_PER_USER) return sendJson(res, 429, { error: "Bạn đang có nhiều yêu cầu chờ duyệt. Đợi admin xử lý bớt nhé." }), true;
    const id = rid("bh");
    const rec = { id, uid: me.id, username: me.username, name: me.display_name || me.username, kind: method_, boosts, amountVnd: boosts * PRICE_VND, status: "pending", note: clean(body.note, 120), createdAt: Date.now() };
    await repo.docPut("boosthist", id, rec);
    const who = rec.name;
    const how = method_ === "cash" ? "tiền mặt" : "ZaloPay QR";
    background(async () => {
      const ids = await staffIds(repo);
      await push.notify(repo, { recipients: ids, exceptId: me.id, payload: { type: "message", title: `💰 ${who} muốn boost ${boosts} (${rec.amountVnd.toLocaleString("vi-VN")}đ)`, body: `Thanh toán bằng ${how}. Mở Admin → Điều hành để duyệt.`, tag: `boost-${id}`, url: "/admin?tab=control" } });
    });
    return sendJson(res, 201, { ok: true, request: rec }), true;
  }

  if (pathname === "/api/boost/history" && method === "GET") {
    const items = (await safe(() => repo.docList("boosthist"), [])).filter((h) => h.uid === me.id).sort((a, b) => b.createdAt - a.createdAt).slice(0, 100);
    return sendJson(res, 200, { items }), true;
  }
  if (pathname === "/api/boost/request" && method === "DELETE") {
    const id = String((ctx.parsedUrl && ctx.parsedUrl.searchParams.get("id")) || "");
    const rec = await safe(() => repo.docGet("boosthist", id), null);
    if (!rec || rec.uid !== me.id || rec.status !== "pending") return sendJson(res, 404, { error: "Không có yêu cầu đang chờ này." }), true;
    await repo.docPut("boosthist", id, { ...rec, status: "cancelled", decidedAt: Date.now(), decidedBy: me.username });
    return sendJson(res, 200, { ok: true }), true;
  }
  if (pathname === "/api/boost/ack" && method === "POST") {
    await repo.docPut("boostnews", me.id, { items: [] });
    return sendJson(res, 200, { ok: true }), true;
  }

  /* ---- coins ---- */
  if (pathname === "/api/coins" && method === "GET") {
    const c = await coinDoc(repo, me.id);
    return sendJson(res, 200, { balance: c.balance, earned: c.earned, spent: c.spent, log: (c.log || []).slice(-20).reverse(), missions: await missionState(repo, me.id), coinsPerBoost: COINS_PER_BOOST }), true;
  }
  if (pathname === "/api/coins/claim" && method === "POST") {
    const body = await readJsonBody(req);
    const state = (await missionState(repo, me.id)).find((m) => m.id === String(body.id || ""));
    if (!state) return sendJson(res, 404, { error: "Không có nhiệm vụ này." }), true;
    if (state.claimed) return sendJson(res, 400, { error: "Bạn đã nhận phần thưởng hôm nay rồi." }), true;
    if (!state.done) return sendJson(res, 400, { error: "Chưa hoàn thành nhiệm vụ này." }), true;
    const p = await progDoc(repo, me.id);
    p.claimed[state.id] = true;
    await repo.docPut("coinprog", me.id, p);
    const c = await coinDoc(repo, me.id);
    c.balance += state.reward;
    c.earned += state.reward;
    c.log = [...(c.log || []), { at: Date.now(), delta: state.reward, why: state.title }].slice(-40);
    await repo.docPut("coin", me.id, c);
    return sendJson(res, 200, { ok: true, balance: c.balance, reward: state.reward }), true;
  }
  if (pathname === "/api/coins/redeem" && method === "POST") {
    const body = await readJsonBody(req);
    const boosts = Math.floor(Number(body.boosts) || 1);
    if (!(boosts >= 1 && boosts <= 20)) return sendJson(res, 400, { error: "Đổi từ 1 đến 20 boost mỗi lần." }), true;
    const c = await coinDoc(repo, me.id);
    const cost = boosts * COINS_PER_BOOST;
    if (c.balance < cost) return sendJson(res, 400, { error: `Cần ${cost} coin, bạn có ${c.balance}.` }), true;
    c.balance -= cost;
    c.spent += cost;
    c.log = [...(c.log || []), { at: Date.now(), delta: -cost, why: `Đổi ${boosts} boost` }].slice(-40);
    await repo.docPut("coin", me.id, c);
    await addBoosts(repo, me.id, boosts);
    const id = rid("bh");
    await repo.docPut("boosthist", id, { id, uid: me.id, username: me.username, name: me.display_name || me.username, kind: "coin", boosts, coins: cost, amountVnd: 0, status: "approved", createdAt: Date.now(), decidedAt: Date.now(), decidedBy: "coin" });
    return sendJson(res, 200, { ok: true, balance: c.balance, boosts }), true;
  }
  return false;
}

/* ---------------- admin API (/api/adminx/boost*) ---------------- */
async function handleAdmin(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, log, push, background } = ctx;
  if (!/^\/api\/adminx\/boost(\/|$)/.test(pathname)) return false;

  if (pathname === "/api/adminx/boost" && method === "GET") {
    const all = (await safe(() => repo.docList("boosthist"), [])).sort((a, b) => b.createdAt - a.createdAt);
    const cfg = (await safe(() => repo.docGet("boostcfg", "pay"), null)) || {};
    const paid = all.filter((h) => h.status === "approved" && h.kind !== "coin").reduce((s, h) => s + (Number(h.amountVnd) || 0), 0);
    return sendJson(res, 200, {
      pending: all.filter((h) => h.status === "pending").reverse(),
      history: all.filter((h) => h.status !== "pending").slice(0, 200),
      server: { count: await serverCount(repo) },
      totals: { paidVnd: paid, pending: all.filter((h) => h.status === "pending").length },
      config: { payee: cfg.payee || "", note: cfg.note || "", qr: cfg.qr || "" },
      price: PRICE_VND
    }), true;
  }

  if (pathname === "/api/adminx/boost/count" && method === "GET") {
    const n = (await safe(() => repo.docList("boosthist"), [])).filter((h) => h.status === "pending").length;
    return sendJson(res, 200, { pending: n }), true;
  }

  if (pathname === "/api/adminx/boost/decide" && method === "POST") {
    const body = await readJsonBody(req);
    const rec = await safe(() => repo.docGet("boosthist", String(body.id || "")), null);
    if (!rec) return sendJson(res, 404, { error: "Không tìm thấy yêu cầu." }), true;
    if (rec.status !== "pending") return sendJson(res, 409, { error: "Yêu cầu này đã được xử lý rồi." }), true;
    const approve = body.action === "approve";
    const note = clean(body.note, 160);
    await repo.docPut("boosthist", rec.id, { ...rec, status: approve ? "approved" : "rejected", decidedAt: Date.now(), decidedBy: currentUser.display_name || currentUser.username, decidedNote: note });
    if (approve) await addBoosts(repo, rec.uid, rec.boosts);
    await pushNews(repo, rec.uid, approve ? `✅ Thanh toán ${rec.amountVnd.toLocaleString("vi-VN")}đ đã được duyệt: +${rec.boosts} boost cho server. Cảm ơn bạn!` : `❌ Yêu cầu boost ${rec.boosts} bị từ chối${note ? `: ${note}` : "."} Chưa có boost nào được cộng.`, approve);
    if (log) log(approve ? "boost:approve" : "boost:reject", `@${rec.username} · ${rec.boosts} boost · ${rec.kind}`);
    background(() => push.notify(repo, { recipients: [rec.uid], payload: { type: "message", title: approve ? `✅ +${rec.boosts} boost đã được duyệt` : "❌ Yêu cầu boost bị từ chối", body: approve ? "Cảm ơn bạn đã ủng hộ server 6A7!" : note || "Chưa có boost nào được cộng.", tag: `boostres-${rec.id}`, url: "/dashboard?tab=boost" } }));
    return sendJson(res, 200, { ok: true, status: approve ? "approved" : "rejected", server: await serverCount(repo) }), true;
  }

  if (pathname === "/api/adminx/boost/config" && method === "POST") {
    const body = await readJsonBody(req);
    const cur = (await safe(() => repo.docGet("boostcfg", "pay"), null)) || {};
    let qr = cur.qr || "";
    if (body.qr === "") qr = "";
    else if (typeof body.qr === "string") {
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.qr) || body.qr.length > MAX_QR_LEN) return sendJson(res, 400, { error: "Ảnh QR phải là PNG/JPG/WebP và nhỏ hơn khoảng 1.3 MB." }), true;
      qr = body.qr;
    }
    await repo.docPut("boostcfg", "pay", { payee: clean(body.payee, 80), note: clean(body.note, 200), qr });
    if (log) log("boost:config", "Cập nhật thanh toán");
    return sendJson(res, 200, { ok: true }), true;
  }

  /* admin adds boosts by hand (e.g. cash taken in person) */
  if (pathname === "/api/adminx/boost/grant" && method === "POST") {
    const body = await readJsonBody(req);
    const boosts = Math.floor(Number(body.boosts));
    const user = await safe(async () => (body.userId ? await repo.getUserById(String(body.userId)) : await repo.getUserByUsername(String(body.username || "").trim().replace(/^@/, ""))), null);
    if (!user) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." }), true;
    if (!(boosts >= 1 && boosts <= 100)) return sendJson(res, 400, { error: "Số boost từ 1 đến 100." }), true;
    await addBoosts(repo, user.id, boosts);
    const id = rid("bh");
    await repo.docPut("boosthist", id, { id, uid: user.id, username: user.username, name: user.display_name || user.displayName || user.username, kind: "manual", boosts, amountVnd: 0, status: "approved", note: clean(body.note, 120), createdAt: Date.now(), decidedAt: Date.now(), decidedBy: currentUser.display_name || currentUser.username });
    if (log) log("boost:grant", `@${user.username} +${boosts}`);
    return sendJson(res, 200, { ok: true }), true;
  }
  /* give (or take) coins: one person, or everybody ("tặng coin cả lớp") */
  if (pathname === "/api/adminx/boost/coins" && method === "POST") {
    const body = await readJsonBody(req);
    const amount = Math.trunc(Number(body.amount));
    if (!amount || Math.abs(amount) > 5000) return sendJson(res, 400, { error: "Số coin từ -5000 đến 5000 (khác 0)." }), true;
    const why = clean(body.note, 60) || (amount > 0 ? "Admin tặng" : "Admin trừ");
    let targets = [];
    if (body.all) targets = (await safe(() => repo.listUsers(), [])).map((u) => u.id);
    else {
      const u = await safe(() => repo.getUserByUsername(String(body.username || "").trim().replace(/^@/, "")), null);
      if (!u) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." }), true;
      targets = [u.id];
    }
    if (body.all && amount < 0) return sendJson(res, 400, { error: "Chỉ tặng coin cho cả lớp, không trừ cả lớp." }), true;
    for (const id of targets) {
      const c = await coinDoc(repo, id);
      c.balance = Math.max(0, c.balance + amount);
      if (amount > 0) c.earned += amount;
      c.log = [...(c.log || []), { at: Date.now(), delta: amount, why }].slice(-40);
      await repo.docPut("coin", id, c);
    }
    if (log) log("coin:grant", `${body.all ? "cả lớp" : "@" + body.username} ${amount > 0 ? "+" : ""}${amount}`);
    return sendJson(res, 200, { ok: true, people: targets.length }), true;
  }
  return false;
}

module.exports = { handlePublic, handleAdmin, countMessage, textLimit, serverCount, PRICE_VND, COINS_PER_BOOST, PERKS, MISSIONS, _levelOf: levelOf };
