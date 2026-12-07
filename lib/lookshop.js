"use strict";

/* Profile customisation is not free.
   - Staff (Admin, Giáo viên, Dev, Manager) have everything.
   - Anyone who has boosted the server at least once has everything.
   - Everybody else buys items one by one with coins. Removing an item is always free, and whatever
     a person already wears stays until they change it.
   Doc: lookown/<uid> { items: ["deco:xyz", ...] } */

const dbLib = require("./db");
const boost = require("./boost");

const PRICES = { avatar: 20, deco: 40, frame: 60, nameFont: 30, nameColor: 30, banner: 50, bannerImage: 100, colors: 30, theme: 80 };
const LABELS = { avatar: "Ảnh đại diện", deco: "Trang trí avatar", frame: "Khung hồ sơ", nameFont: "Phông tên", nameColor: "Màu tên", banner: "Banner", bannerImage: "Banner ảnh riêng", colors: "Màu hồ sơ", theme: "Giao diện" };
const ITEM_RE = /^(avatar|bannerImage|colors)$|^(deco|frame|nameFont|nameColor|banner|theme):[a-z0-9-]{1,32}$/;

const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);
const priceOf = (key) => PRICES[String(key).split(":")[0]] || 0;
/* a theme is bought per scene, all its colour moods come with it */
const keyOf = (field, value) => `${field}:${field === "theme" ? String(value).split("-")[0] : value}`;

async function fullAccess(repo, user) {
  if (user.role === "teacher" || user.extra_role || String(user.username || "").toLowerCase() === dbLib.ADMIN_USERNAME) return "staff";
  const b = await safe(() => repo.docGet("boostu", user.id), null);
  return Number(b && b.count) > 0 ? "boost" : "";
}
async function owned(repo, uid) {
  const d = await safe(() => repo.docGet("lookown", uid), null);
  return Array.isArray(d && d.items) ? d.items : [];
}

async function status(repo, user) {
  const [full, items, coin] = await Promise.all([fullAccess(repo, user), owned(repo, user.id), boost.coinDoc(repo, user.id)]);
  return { full, owned: items, balance: coin.balance, prices: PRICES };
}

/* which items would this save newly put on? prev = stored look, next = cleaned look, body = request */
function needed(prev, next, body) {
  const need = [];
  for (const field of ["deco", "frame", "nameFont", "nameColor", "theme"]) {
    if (next[field] && keyOf(field, next[field]) !== (prev[field] ? keyOf(field, prev[field]) : "")) need.push(keyOf(field, next[field]));
  }
  if (next.banner && next.banner !== "image" && next.banner !== prev.banner) need.push(keyOf("banner", next.banner));
  if (["c1", "c2"].some((k) => next[k] && next[k] !== prev[k])) need.push("colors");
  if (next.nameHex && next.nameHex !== prev.nameHex && next.nameColor === "custom") need.push("nameColor:custom");
  if (body.avatarData) need.push("avatar");
  if (body.bannerData) need.push("bannerImage");
  return [...new Set(need)];
}

/* "" when the save is allowed, otherwise what still has to be bought */
async function missing(repo, user, prev, next, body) {
  const need = needed(prev, next, body);
  if (!need.length || (await fullAccess(repo, user))) return [];
  const have = new Set(await owned(repo, user.id));
  return need.filter((k) => !have.has(k));
}

async function buy(repo, user, keys) {
  const list = [...new Set((Array.isArray(keys) ? keys : []).map(String))].filter((k) => ITEM_RE.test(k)).slice(0, 20);
  if (!list.length) return { status: 400, error: "Chưa chọn món nào." };
  if (await fullAccess(repo, user)) return { status: 400, error: "Bạn đã được dùng toàn bộ tùy chỉnh, không cần mua." };
  const have = new Set(await owned(repo, user.id));
  const buying = list.filter((k) => !have.has(k));
  const cost = buying.reduce((s, k) => s + priceOf(k), 0);
  const coin = await boost.coinDoc(repo, user.id);
  if (coin.balance < cost) return { status: 400, error: `Cần ${cost} coin, bạn có ${coin.balance}.` };
  let balance = coin.balance;
  if (cost) balance = (await boost.grantCoins(repo, user.id, -cost, `Mua tùy chỉnh: ${buying.map((k) => LABELS[k.split(":")[0]]).join(", ")}`)).balance;
  await repo.docPut("lookown", user.id, { items: [...have, ...buying].slice(-2000) });
  return { status: 200, bought: buying, cost, balance };
}

module.exports = { status, missing, buy, needed, fullAccess, priceOf, keyOf, PRICES };
