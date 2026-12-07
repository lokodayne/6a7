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
const MAX_BOOSTS_PER_REQUEST = 1000;
const MAX_PENDING_PER_USER = 5;
const MAX_QR_LEN = 1_800_000;

/* Official ZaloPay QR matching the bottom of Home (#donate-support) */
const DEFAULT_QR = "/assets/donate-qr.png";
const DEFAULT_PAYEE = "CAO ANH DUY";
const DEFAULT_ACCOUNT = "99ZP26321M81554467";

/* what each boost level opens — all 5 tiers are live across the web */
const PERKS = [
  { at: 1, id: "wall", icon: "⚡", title: "Bảng vinh danh & Huy hiệu Booster", desc: "Tên bạn xuất hiện trên bảng vinh danh và gắn huy hiệu ⚡ toàn web.", live: true },
  { at: 3, id: "longmsg", icon: "💬", title: "Tin nhắn dài 3.000 ký tự", desc: "Chat được viết dài gấp đôi (mặc định 1.500 ký tự).", live: true },
  { at: 5, id: "namecolor", icon: "✨", title: "Màu tên Hoàng Kim cho Booster", desc: "Tên và huy hiệu của Booster ánh vàng nổi bật trong Chat & Hồ sơ.", live: true },
  { at: 10, id: "theme", icon: "🌈", title: "Chủ đề Island Aurora toàn web", desc: "Mở khóa ánh cực quang & hiệu ứng nâng cao cho toàn bộ lớp 6A7.", live: true },
  { at: 20, id: "gold", icon: "👑", title: "Server Vàng Hoàng Gia 6A7", desc: "Vương miện 👑 vàng cho toàn server trên Header & Dynamic Island.", live: true },
  { at: 50, id: "longmsg2", icon: "📜", title: "Tin nhắn dài 4.000 ký tự", desc: "Cả server viết được tin dài hơn nữa.", live: true },
  { at: 100, id: "checkin", icon: "🎁", title: "Điểm danh thưởng thêm 10 coin", desc: "Nhiệm vụ điểm danh mỗi ngày được cộng thêm 10 coin.", live: true },
  { at: 200, id: "reload", icon: "🔁", title: "Thêm 1 lượt làm lại nhiệm vụ", desc: "Mỗi người có thêm một lượt làm lại nhiệm vụ mỗi ngày.", live: true },
  { at: 500, id: "coin2", icon: "💎", title: "Nhiệm vụ X2 coin vĩnh viễn", desc: "Mọi nhiệm vụ thưởng gấp đôi coin.", live: true },
  { at: 1000, id: "legend", icon: "🏰", title: "Server Huyền Thoại 1000", desc: "Cột mốc cao nhất: tin nhắn dài 6.000 ký tự.", live: true }
];

const MISSIONS = [
  { id: "checkin", title: "Điểm danh hôm nay", desc: "Vào web mỗi ngày", reward: 5, goal: 1 },
  { id: "chat5", title: "Nhắn 5 tin nhắn", desc: "Gửi 5 tin nhắn trong ngày", reward: 10, goal: 5 },
  { id: "streak", title: "Giữ chuỗi 🔥", desc: "Đang có chuỗi từ 3 ngày với một người bạn", reward: 15, goal: 1 },
  { id: "visit_mem", title: "Ghé thăm Kỷ niệm / Lưu bút", desc: "Mở trang Kỷ niệm hoặc Lưu bút hôm nay", reward: 20, goal: 1 },
  { id: "has_friend", title: "Kết nối bạn bè 6A7", desc: "Có ít nhất 1 người bạn trong danh sách bạn bè", reward: 25, goal: 1 },
  { id: "boost_hub", title: "Khám phá Boost & Coin", desc: "Xem bảng Boost Server hôm nay", reward: 25, goal: 1 }
];

const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);

/* shop settings an admin may change (Admin → Siêu công cụ → Cửa hàng) */
const SHOP_DEFAULT = { price: PRICE_VND, coinsPerBoost: COINS_PER_BOOST, closed: false, closedNote: "", qrOn: true, cashOn: true, reloads: 3 };
const intIn = (v, min, max, fallback) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};
async function shopCfg(repo) {
  const d = (await safe(() => repo.docGet("boostcfg", "shop"), null)) || {};
  return {
    price: intIn(d.price, 1000, 1000000, SHOP_DEFAULT.price),
    coinsPerBoost: intIn(d.coinsPerBoost, 10, 100000, SHOP_DEFAULT.coinsPerBoost),
    closed: Boolean(d.closed),
    closedNote: String(d.closedNote || ""),
    qrOn: d.qrOn !== false,
    cashOn: d.cashOn !== false,
    reloads: intIn(d.reloads, 0, 20, SHOP_DEFAULT.reloads)
  };
}
/* mission rewards can be changed or switched off */
async function activeMissions(repo) {
  const d = (await safe(() => repo.docGet("boostcfg", "missions"), null)) || {};
  const off = Array.isArray(d.off) ? d.off : [];
  const rewards = d.rewards || {};
  return MISSIONS.filter((m) => !off.includes(m.id)).map((m) => ({ ...m, reward: intIn(rewards[m.id], 1, 1000, m.reward) }));
}
const ORDER_CODE = /^6A7[A-HJ-NP-Z2-9]{6}$/;
const newOrderCode = () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return "6A7" + [...crypto.randomBytes(6)].map((b) => abc[b % abc.length]).join("");
};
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
  return limitFor(await serverCount(repo));
}
const limitFor = (n) => (n >= 1000 ? 6000 : n >= 50 ? 4000 : n >= 3 ? 3000 : 1500);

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

async function pushNews(repo, uid, text, ok, title) {
  const d = (await safe(() => repo.docGet("boostnews", uid), null)) || { items: [] };
  d.items = [...(d.items || []), { id: rid("bn"), text, ok: Boolean(ok), at: Date.now(), ...(title ? { title } : {}) }].slice(-10);
  await repo.docPut("boostnews", uid, d);
}

/* ---------------- coins ---------------- */
async function coinDoc(repo, uid) {
  return (await safe(() => repo.docGet("coin", uid), null)) || { balance: 0, earned: 0, spent: 0, log: [] };
}
async function progDoc(repo, uid) {
  const d = await safe(() => repo.docGet("coinprog", uid), null);
  const today = dayKey();
  return d && d.day === today ? d : { day: today, msgs: 0, visitedMem: false, visitedBoost: false, claimed: {} };
}
/* called for every message a person sends */
async function countMessage(repo, uid) {
  const p = await progDoc(repo, uid);
  if (p.msgs < 50) {
    p.msgs += 1;
    await repo.docPut("coinprog", uid, p);
  }
}
async function coinMultiplier(repo) {
  const d = await safe(() => repo.docGet("settings", "coin-mult"), null);
  const m = Number(d && d.mult) || 1;
  return m === 2 || (await serverCount(repo)) >= 500 ? 2 : 1;
}
async function grantCoins(repo, uid, delta, why) {
  const n = Math.floor(Number(delta) || 0);
  if (!n) return coinDoc(repo, uid);
  const c = await coinDoc(repo, uid);
  c.balance = Math.max(0, (Number(c.balance) || 0) + n);
  if (n > 0) c.earned = (Number(c.earned) || 0) + n;
  else c.spent = (Number(c.spent) || 0) + Math.abs(n);
  c.log = [...(c.log || []), { at: Date.now(), delta: n, why: clean(why || "Điều chỉnh coin", 80) }].slice(-40);
  await repo.docPut("coin", uid, c);
  return c;
}
async function missionState(repo, uid) {
  const [p, active, friendsRes, mult] = await Promise.all([
    progDoc(repo, uid),
    streak.hasActive(repo, uid),
    safe(() => repo.getFriendshipsForUser(uid), { friends: [] }),
    coinMultiplier(repo)
  ]);
  const hasFriend = (friendsRes && Array.isArray(friendsRes.friends) && friendsRes.friends.length > 0) ? 1 : 0;
  const progress = {
    checkin: 1,
    chat5: Math.min(p.msgs || 0, 5),
    streak: active ? 1 : 0,
    visit_mem: p.visitedMem ? 1 : 0,
    has_friend: hasFriend,
    boost_hub: p.visitedBoost ? 1 : 0
  };
  const bonus = (await serverCount(repo)) >= 100 ? 10 : 0;
  return (await activeMissions(repo)).map((m) => ({
    ...m,
    reward: (m.reward + (m.id === "checkin" ? bonus : 0)) * mult,
    baseReward: m.reward,
    mult,
    progress: progress[m.id] || 0,
    done: (progress[m.id] || 0) >= m.goal,
    claimed: Boolean(p.claimed && p.claimed[m.id])
  }));
}

/* how many times today the finished mission list can still be restarted */
async function reloadState(repo, uid, missions) {
  const [shop, count, p] = await Promise.all([shopCfg(repo), serverCount(repo), progDoc(repo, uid)]);
  const max = shop.reloads > 0 ? shop.reloads + (count >= 200 ? 1 : 0) : 0;
  const used = Number(p.reloads) || 0;
  return { max, used, left: Math.max(0, max - used), allDone: missions.length > 0 && missions.every((m) => m.claimed) };
}

/* ---------------- public API ---------------- */
async function publicInfo(repo, currentUser) {
  const [count, cfg, banner, poll, mult, boosterDocs, users] = await Promise.all([
    serverCount(repo),
    safe(() => repo.docGet("boostcfg", "pay"), null),
    safe(() => repo.docGet("settings", "top-banner"), null),
    safe(() => repo.docGet("settings", "live-poll"), null),
    coinMultiplier(repo),
    safe(() => repo.docList("boostu"), []),
    safe(() => repo.listUsers(), [])
  ]);
  const boosters = (boosterDocs || [])
    .filter((d) => Number(d.count) > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((d) => {
      const u = users.find((x) => x.id === d.id);
      return u ? { id: u.id, username: u.username, name: u.displayName || u.username, count: d.count } : null;
    })
    .filter(Boolean);
  const boosterIds = (boosterDocs || []).filter((d) => Number(d.count) > 0).map((d) => d.id);
  const next = nextPerk(count);
  const pollOut = poll && poll.on && poll.question ? {
    on: true,
    id: poll.id || "poll-1",
    question: poll.question,
    options: Array.isArray(poll.options) ? poll.options : [],
    counts: (Array.isArray(poll.options) ? poll.options : []).map((_, idx) =>
      Object.values(poll.votes || {}).filter((v) => Number(v) === idx).length
    ),
    totalVotes: Object.keys(poll.votes || {}).length,
    myVote: currentUser && poll.votes && poll.votes[currentUser.id] !== undefined ? Number(poll.votes[currentUser.id]) : -1
  } : null;
  const [shop, fx] = await Promise.all([shopCfg(repo), safe(() => repo.docGet("settings", "site-fx"), null)]);
  const out = {
    price: shop.price,
    coinsPerBoost: shop.coinsPerBoost,
    textLimit: limitFor(count),
    maxPerOrder: MAX_BOOSTS_PER_REQUEST,
    shop: { closed: shop.closed, closedNote: shop.closedNote, qrOn: shop.qrOn, cashOn: shop.cashOn },
    fx: { effect: (fx && fx.effect) || "none", countdown: (fx && fx.countdown) || null },
    coinMult: mult,
    server: { count, level: levelOf(count), next: next ? { at: next.at, title: next.title } : null },
    perks: PERKS.map((p) => ({ ...p, unlocked: count >= p.at })),
    boosters,
    boosterIds,
    banner: banner && banner.on && banner.text ? banner : null,
    poll: pollOut,
    pay: {
      payee: (cfg && cfg.payee) || DEFAULT_PAYEE,
      account: (cfg && cfg.account) || DEFAULT_ACCOUNT,
      note: (cfg && cfg.note) || "",
      qr: (cfg && cfg.qr) || DEFAULT_QR
    }
  };
  if (currentUser) {
    const [mine, coin, news, streaksList] = await Promise.all([
      safe(() => repo.docGet("boostu", currentUser.id), null),
      coinDoc(repo, currentUser.id),
      safe(() => repo.docGet("boostnews", currentUser.id), null),
      safe(() => streak.listFor(repo, currentUser.id), [])
    ]);
    const activeStreaks = (streaksList || []).filter((s) => s.visible);
    const maxStreak = activeStreaks.reduce((m, s) => Math.max(m, Number(s.count) || 0), 0);
    out.me = {
      boosts: Number(mine && mine.count) || 0,
      coins: coin.balance,
      news: (news && news.items) || [],
      activeStreaks: activeStreaks.length,
      maxStreak
    };
  }
  return out;
}

async function handlePublic(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, push, background } = ctx;
  if (!/^\/api\/(boost|coins|streaks)(\/|$)/.test(pathname)) return false;

  /* tiny and public: every page load asks for it */
  if (pathname === "/api/boost/fx" && method === "GET") {
    const fx = await safe(() => repo.docGet("settings", "site-fx"), null);
    return sendJson(res, 200, { fx: { effect: (fx && fx.effect) || "none", countdown: (fx && fx.countdown) || null } }), true;
  }
  if (pathname === "/api/boost/info" && method === "GET") return sendJson(res, 200, await publicInfo(repo, currentUser)), true;
  if (!currentUser) return sendJson(res, 401, { error: "Vui lòng đăng nhập." }), true;
  const me = currentUser;

  if (pathname === "/api/streaks" && method === "GET") return sendJson(res, 200, { items: await streak.listFor(repo, me.id) }), true;

  /* the person pays (or hands cash over) and tells us: this creates a pending request for the admins */
  if (pathname === "/api/boost/request" && method === "POST") {
    const body = await readJsonBody(req);
    const method_ = body.method === "cash" ? "cash" : "zalopay";
    const boosts = Math.floor(Number(body.boosts));
    const shop = await shopCfg(repo);
    if (shop.closed) return sendJson(res, 403, { error: shop.closedNote || "Cửa hàng Boost đang tạm đóng." }), true;
    if (method_ === "cash" ? !shop.cashOn : !shop.qrOn) return sendJson(res, 403, { error: "Phương thức thanh toán này đang tạm tắt." }), true;
    if (!(boosts >= 1 && boosts <= MAX_BOOSTS_PER_REQUEST)) return sendJson(res, 400, { error: `Chọn từ 1 đến ${MAX_BOOSTS_PER_REQUEST} boost.` }), true;
    const mine = (await safe(() => repo.docList("boosthist"), [])).filter((h) => h.uid === me.id && h.status === "pending");
    if (mine.length >= MAX_PENDING_PER_USER) return sendJson(res, 429, { error: "Bạn đang có nhiều yêu cầu chờ duyệt. Đợi admin xử lý bớt nhé." }), true;
    const id = rid("bh");
    const orderCode = ORDER_CODE.test(String(body.orderCode || "")) ? String(body.orderCode) : newOrderCode();
    const rec = { id, orderCode, uid: me.id, username: me.username, name: me.display_name || me.username, kind: method_, boosts, amountVnd: boosts * shop.price, status: "pending", note: clean(body.note, 120), createdAt: Date.now() };
    await repo.docPut("boosthist", id, rec);
    const who = rec.name;
    const how = method_ === "cash" ? "tiền mặt" : "ZaloPay QR";
    background(async () => {
      const ids = await staffIds(repo);
      await push.notify(repo, { recipients: ids, exceptId: me.id, payload: { type: "message", title: `💰 ${who} muốn boost ${boosts} (${rec.amountVnd.toLocaleString("vi-VN")}đ)`, body: `Thanh toán bằng ${how}. Mở Admin → Boost & Thanh toán để duyệt.`, tag: `boost-${id}`, url: "/admin?tab=boost" } });
    });
    return sendJson(res, 201, { ok: true, request: rec }), true;
  }

  if (pathname === "/api/boost/poll-vote" && method === "POST") {
    const body = await readJsonBody(req);
    const idx = Math.floor(Number(body.option));
    const poll = await safe(() => repo.docGet("settings", "live-poll"), null);
    if (!poll || !poll.on || !Array.isArray(poll.options) || idx < 0 || idx >= poll.options.length) {
      return sendJson(res, 400, { error: "Bình chọn không tồn tại hoặc đã đóng." }), true;
    }
    poll.votes = { ...(poll.votes || {}), [me.id]: idx };
    await repo.docPut("settings", "live-poll", poll);
    return sendJson(res, 200, { ok: true }), true;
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
    const p = await progDoc(repo, me.id);
    if (!p.visitedBoost) {
      p.visitedBoost = true;
      await repo.docPut("coinprog", me.id, p);
    }
    const [c, missions, mult] = await Promise.all([coinDoc(repo, me.id), missionState(repo, me.id), coinMultiplier(repo)]);
    return sendJson(res, 200, { balance: c.balance, earned: c.earned, spent: c.spent, mult, log: (c.log || []).slice(-20).reverse(), missions, reload: await reloadState(repo, me.id, missions), coinsPerBoost: (await shopCfg(repo)).coinsPerBoost }), true;
  }
  /* start the finished mission list again (a few times a day) */
  if (pathname === "/api/coins/reload" && method === "POST") {
    const state = await reloadState(repo, me.id, await missionState(repo, me.id));
    if (!state.allDone) return sendJson(res, 400, { error: "Nhận hết phần thưởng rồi mới làm lại được." }), true;
    if (!state.left) return sendJson(res, 429, { error: "Hôm nay bạn đã hết lượt làm lại nhiệm vụ. Mai quay lại nhé." }), true;
    const p = await progDoc(repo, me.id);
    await repo.docPut("coinprog", me.id, { day: p.day, msgs: 0, visitedMem: false, visitedBoost: true, claimed: {}, reloads: state.used + 1 });
    return sendJson(res, 200, { ok: true, left: state.left - 1 }), true;
  }
  if (pathname === "/api/coins/ping" && method === "POST") {
    const body = await readJsonBody(req);
    const kind = String(body.kind || "");
    const p = await progDoc(repo, me.id);
    if (kind === "mem" && !p.visitedMem) {
      p.visitedMem = true;
      await repo.docPut("coinprog", me.id, p);
    } else if (kind === "boost" && !p.visitedBoost) {
      p.visitedBoost = true;
      await repo.docPut("coinprog", me.id, p);
    }
    return sendJson(res, 200, { ok: true }), true;
  }
  if (pathname === "/api/coins/giftcode" && method === "POST") {
    const body = await readJsonBody(req);
    const code = clean(body.code, 32).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!code) return sendJson(res, 400, { error: "Nhập mã giftcode nhé." }), true;
    const g = await safe(() => repo.docGet("giftcodes", code), null);
    if (!g || g.disabled) return sendJson(res, 404, { error: "Mã giftcode không tồn tại hoặc đã hết hạn." }), true;
    const usedBy = Array.isArray(g.usedBy) ? g.usedBy : [];
    if (usedBy.includes(me.id)) return sendJson(res, 400, { error: "Bạn đã nhập mã giftcode này rồi." }), true;
    const maxUses = Number(g.maxUses) || 0;
    if (maxUses > 0 && usedBy.length >= maxUses) return sendJson(res, 400, { error: "Mã giftcode đã hết lượt sử dụng." }), true;
    g.usedBy = [...usedBy, me.id];
    await repo.docPut("giftcodes", code, g);
    const coinsAward = Math.max(0, Math.floor(Number(g.coins) || 0));
    const boostsAward = Math.max(0, Math.floor(Number(g.boosts) || 0));
    let balance = (await coinDoc(repo, me.id)).balance;
    if (coinsAward > 0) {
      const updated = await grantCoins(repo, me.id, coinsAward, `Giftcode ${code}`);
      balance = updated.balance;
    }
    if (boostsAward > 0) {
      await addBoosts(repo, me.id, boostsAward);
      const id = rid("bh");
      await repo.docPut("boosthist", id, { id, uid: me.id, username: me.username, name: me.display_name || me.username, kind: "giftcode", boosts: boostsAward, amountVnd: 0, note: `Giftcode ${code}`, status: "approved", createdAt: Date.now(), decidedAt: Date.now(), decidedBy: `code:${code}` });
    }
    return sendJson(res, 200, { ok: true, code, coins: coinsAward, boosts: boostsAward, balance }), true;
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
    if (!(boosts >= 1 && boosts <= MAX_BOOSTS_PER_REQUEST)) return sendJson(res, 400, { error: `Đổi từ 1 đến ${MAX_BOOSTS_PER_REQUEST} boost mỗi lần.` }), true;
    const c = await coinDoc(repo, me.id);
    const cost = boosts * (await shopCfg(repo)).coinsPerBoost;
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
      config: { payee: cfg.payee || DEFAULT_PAYEE, account: cfg.account || DEFAULT_ACCOUNT, note: cfg.note || "", qr: cfg.qr || DEFAULT_QR },
      price: (await shopCfg(repo)).price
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
      if (body.qr === DEFAULT_QR) qr = DEFAULT_QR;
      else if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(body.qr) || body.qr.length > MAX_QR_LEN) return sendJson(res, 400, { error: "Ảnh QR phải là PNG/JPG/WebP và nhỏ hơn khoảng 1.3 MB." }), true;
      else qr = body.qr;
    }
    await repo.docPut("boostcfg", "pay", { payee: clean(body.payee, 80), account: clean(body.account, 40), note: clean(body.note, 200), qr });
    if (log) log("boost:config", "Cập nhật thanh toán");
    return sendJson(res, 200, { ok: true }), true;
  }

  /* admin adds boosts by hand (e.g. cash taken in person) */
  if (pathname === "/api/adminx/boost/grant" && method === "POST") {
    const body = await readJsonBody(req);
    const boosts = Math.floor(Number(body.boosts));
    const user = await safe(async () => (body.userId ? await repo.getUserById(String(body.userId)) : await repo.getUserByUsername(String(body.username || "").trim().replace(/^@/, ""))), null);
    if (!user) return sendJson(res, 404, { error: "Không tìm thấy tài khoản." }), true;
    if (!(boosts >= 1 && boosts <= MAX_BOOSTS_PER_REQUEST)) return sendJson(res, 400, { error: `Số boost từ 1 đến ${MAX_BOOSTS_PER_REQUEST}.` }), true;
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

module.exports = { shopCfg, activeMissions, pushNews, newOrderCode, ORDER_CODE, handlePublic, handleAdmin, countMessage, grantCoins, coinDoc, addBoosts, textLimit, serverCount, PRICE_VND, COINS_PER_BOOST, PERKS, MISSIONS, DEFAULT_QR, DEFAULT_PAYEE, DEFAULT_ACCOUNT, _levelOf: levelOf };
