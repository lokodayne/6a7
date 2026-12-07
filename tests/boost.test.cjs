"use strict";
/* Boost payments, coins and streaks, in-process against a throw-away SQLite file. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "6a7-boost-"));
process.env.SQLITE_PATH = path.join(TMP, "t.sqlite");
for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "MONGODB_URI", "VERCEL"]) process.env[k] = "";

const ROOT = path.join(__dirname, "..");
const dbLib = require(path.join(ROOT, "lib/db.js"));
const boost = require(path.join(ROOT, "lib/boost.js"));
const streak = require(path.join(ROOT, "lib/streak.js"));

const DAY = 86400000;
let repo;
const fakePush = { notify: async () => ({ sent: 0 }) };
const call = async (handler, method, pathname, body, user, extra = {}) => {
  let out = { status: 0, json: null };
  const url = new URL("http://x" + pathname);
  const ok = await handler({
    req: {}, res: {}, pathname: url.pathname, method, repo, currentUser: user, parsedUrl: url,
    readJsonBody: async () => body || {}, sendJson: (_r, status, json) => { out = { status, json }; },
    push: fakePush, background: (fn) => fn(), log: () => {}, ...extra
  });
  return { handled: ok, ...out };
};
const mkUser = async (name, role = "student") => {
  const c = dbLib.hashPassword("Lop6a7Test!9");
  const id = `u-${name}`;
  await repo.createUser({ id, username: name, displayName: name, avatarColor: "#1D63DC", badges: [], role, salt: c.salt, passwordHash: c.hash, createdAt: new Date().toISOString() });
  return { id, username: name, display_name: name, role };
};
let ann, bob, adm;
test.before(async () => {
  repo = await dbLib.getRepo();
  ann = await mkUser("ann");
  bob = await mkUser("bob");
  adm = await mkUser("adm", "teacher");
});
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} });

test("a payment request waits; reject changes nothing; approve adds boosts and tells the user", async () => {
  let r = await call(boost.handlePublic, "POST", "/api/boost/request", { method: "zalopay", boosts: 2 }, ann);
  assert.equal(r.status, 201);
  assert.equal(r.json.request.amountVnd, 10000);
  const first = r.json.request.id;
  let info = await call(boost.handlePublic, "GET", "/api/boost/info", null, ann);
  assert.equal(info.json.server.count, 0, "pending does not count");

  r = await call(boost.handleAdmin, "POST", "/api/adminx/boost/decide", { id: first, action: "reject", note: "chưa thấy tiền" }, adm);
  assert.equal(r.json.status, "rejected");
  info = await call(boost.handlePublic, "GET", "/api/boost/info", null, ann);
  assert.equal(info.json.server.count, 0);
  assert.match(info.json.me.news[0].text, /từ chối/i);
  r = await call(boost.handleAdmin, "POST", "/api/adminx/boost/decide", { id: first, action: "approve" }, adm);
  assert.equal(r.status, 409, "cannot decide twice");

  r = await call(boost.handlePublic, "POST", "/api/boost/request", { method: "cash", boosts: 3 }, ann);
  r = await call(boost.handleAdmin, "POST", "/api/adminx/boost/decide", { id: r.json.request.id, action: "approve" }, adm);
  assert.equal(r.json.server, 3);
  info = await call(boost.handlePublic, "GET", "/api/boost/info", null, ann);
  assert.equal(info.json.server.count, 3);
  assert.equal(info.json.me.boosts, 3);
  assert.ok(info.json.perks.find((p) => p.id === "longmsg").unlocked, "3 boosts unlock the long messages perk");
  assert.equal(await boost.textLimit(repo), 3000);
  const hist = await call(boost.handlePublic, "GET", "/api/boost/history", null, ann);
  assert.deepEqual(hist.json.items.map((h) => h.status).sort(), ["approved", "rejected"]);
});

test("bad amounts and anonymous requests are refused", async () => {
  assert.equal((await call(boost.handlePublic, "POST", "/api/boost/request", { boosts: 0 }, bob)).status, 400);
  assert.equal((await call(boost.handlePublic, "POST", "/api/boost/request", { boosts: 5 }, null)).status, 401);
});

test("coins: missions pay once a day, 100 coins buy one boost", async () => {
  let r = await call(boost.handlePublic, "POST", "/api/coins/claim", { id: "checkin" }, bob);
  assert.equal(r.json.reward, 5);
  r = await call(boost.handlePublic, "POST", "/api/coins/claim", { id: "checkin" }, bob);
  assert.equal(r.status, 400, "second claim the same day");
  r = await call(boost.handlePublic, "POST", "/api/coins/claim", { id: "chat5" }, bob);
  assert.equal(r.status, 400, "not enough messages yet");
  for (let i = 0; i < 5; i++) await boost.countMessage(repo, bob.id);
  r = await call(boost.handlePublic, "POST", "/api/coins/claim", { id: "chat5" }, bob);
  assert.equal(r.json.reward, 10);
  r = await call(boost.handlePublic, "POST", "/api/coins/redeem", { boosts: 1 }, bob);
  assert.equal(r.status, 400, "15 coins is not 100");
  await repo.docPut("coin", bob.id, { balance: 250, earned: 250, spent: 0, log: [] });
  r = await call(boost.handlePublic, "POST", "/api/coins/redeem", { boosts: 2 }, bob);
  assert.equal(r.json.balance, 50);
  const info = await call(boost.handlePublic, "GET", "/api/boost/info", null, bob);
  assert.equal(info.json.server.count, 5);
});

test("QR upload accepts images only", async () => {
  assert.equal((await call(boost.handleAdmin, "POST", "/api/adminx/boost/config", { qr: "data:text/html;base64,AAAA" }, adm)).status, 400);
  assert.equal((await call(boost.handleAdmin, "POST", "/api/adminx/boost/config", { payee: "6A7", qr: "data:image/png;base64,iVBORw0KGgo=" }, adm)).status, 200);
  const info = await call(boost.handlePublic, "GET", "/api/boost/info", null, null);
  assert.equal(info.json.pay.payee, "6A7");
  assert.ok(info.json.pay.qr.startsWith("data:image/png"));
});

test("streak: shows from 3 mutual days, survives a 2-day gap, dies after more", async () => {
  /* friends so the chat counts */
  const sent = await repo.sendFriendRequest(ann.id, "bob");
  assert.ok(sent.ok, JSON.stringify(sent));
  const fr = await repo.getFriendshipsForUser(bob.id);
  await repo.respondFriendRequest(bob.id, fr.incoming[0].requestId, true);
  streak.forgetCaches();
  const ch = dbLib.makeDmChannelId ? dbLib.makeDmChannelId(ann.id, bob.id) : ["dm", ann.id, bob.id].sort().join(":");
  const t0 = Date.UTC(2026, 0, 10, 5); /* some day, Vietnam morning */
  const both = async (t) => { await streak.onMessage(repo, ch, ann.id, t); return streak.onMessage(repo, ch, bob.id, t + 1000); };
  let v = await streak.onMessage(repo, ch, ann.id, t0);
  assert.equal(v.count, 0, "one person alone does not count");
  v = await both(t0);
  assert.equal(v.count, 1);
  v = await both(t0 + DAY);
  assert.equal(v.count, 2);
  assert.equal(v.visible, false);
  v = await both(t0 + 3 * DAY); /* skipped one day: still fine */
  assert.equal(v.count, 3);
  assert.equal(v.visible, true);
  const view = streak.view((await repo.docGet("streak", streak.pairId(ann.id, bob.id))), t0 + 5 * DAY);
  assert.equal(view.count, 3, "2 days after the last mutual day: still alive");
  assert.equal(view.atRisk, true);
  const dead = streak.view((await repo.docGet("streak", streak.pairId(ann.id, bob.id))), t0 + 7 * DAY);
  assert.equal(dead.count, 0);
  assert.equal(dead.lost, true);
  v = await both(t0 + 8 * DAY);
  assert.equal(v.count, 1, "starts over");
});

test("streak ignores people who are not friends", async () => {
  const carl = await mkUser("carl");
  const ch = ["dm", ann.id, carl.id].sort().join(":");
  assert.equal(await streak.onMessage(repo, ch, ann.id), null);
});

test("default ZaloPay QR, giftcodes, and streak restore work end-to-end", async () => {
  /* reset pay config to verify official defaults */
  await repo.docPut("boostcfg", "pay", { payee: "", account: "", note: "", qr: "" });
  const info = await call(boost.handlePublic, "GET", "/api/boost/info", null, ann);
  assert.equal(info.json.pay.qr, "/assets/donate-qr.png");
  assert.equal(info.json.pay.payee, "CAO ANH DUY");
  assert.equal(info.json.pay.account, "99ZP26321M81554467");

  /* giftcode awards coins + boost once per user */
  await repo.docPut("giftcodes", "6A7TEST", { code: "6A7TEST", coins: 40, boosts: 1, maxUses: 5, usedBy: [] });
  let r = await call(boost.handlePublic, "POST", "/api/coins/giftcode", { code: "6a7test" }, ann);
  assert.equal(r.status, 200);
  assert.equal(r.json.coins, 40);
  assert.equal(r.json.boosts, 1);
  r = await call(boost.handlePublic, "POST", "/api/coins/giftcode", { code: "6A7TEST" }, ann);
  assert.equal(r.status, 400, "cannot claim same giftcode twice");

  /* admin streak restore */
  const restored = await streak.setStreak(repo, ann.id, bob.id, 7);
  assert.equal(restored.count, 7);
  assert.equal(restored.visible, true);
});

test("Supabase timestamp column accepts epoch-millisecond createdAt (it used to answer 500)", () => {
  const { timestampColumn } = require(path.join(ROOT, "lib/supabase.js"));
  const now = "2026-01-01T00:00:00.000Z";
  assert.equal(timestampColumn(1796652984631, now), new Date(1796652984631).toISOString());
  assert.equal(timestampColumn("1796652984631", now), new Date(1796652984631).toISOString());
  assert.equal(timestampColumn("2026-12-07T10:00:00.000Z", now), "2026-12-07T10:00:00.000Z");
  assert.equal(timestampColumn(undefined, now), now);
  assert.equal(timestampColumn("rubbish", now), now);
});

test("shop settings change the price and can close the shop; the order code is kept", async () => {
  const adminplus = require(path.join(ROOT, "lib/adminplus.js"));
  const plus = (method, route, body, extra = {}) => call(adminplus.handlePlus, method, `/api/adminx/plus/${route}`, body, adm, {
    needLevel: () => false, isRoot: true, actor: "adm",
    getTarget: async (id) => ({ row: await repo.getUserById(id) }),
    ...extra
  });
  let r = await plus("POST", "shop", { price: 7000, coinsPerBoost: 200 });
  assert.equal(r.status, 200);
  r = await call(boost.handlePublic, "POST", "/api/boost/request", { method: "zalopay", boosts: 2, orderCode: "6A7ABCDEF" }, bob);
  assert.equal(r.status, 201);
  assert.equal(r.json.request.amountVnd, 14000);
  assert.equal(r.json.request.orderCode, "6A7ABCDEF");
  const id = r.json.request.id;

  await plus("POST", "shop", { price: 7000, coinsPerBoost: 200, closed: true, closedNote: "Nghỉ" });
  r = await call(boost.handlePublic, "POST", "/api/boost/request", { method: "cash", boosts: 1 }, bob);
  assert.equal(r.status, 403);
  await plus("POST", "shop", { price: 5000, coinsPerBoost: 100 });

  /* refund takes the boosts back exactly once */
  const before = await boost.serverCount(repo);
  await call(boost.handleAdmin, "POST", "/api/adminx/boost/decide", { id, action: "approve" }, adm);
  assert.equal(await boost.serverCount(repo), before + 2);
  r = await plus("POST", "order", { id, action: "refund" });
  assert.equal(r.status, 200);
  assert.equal(await boost.serverCount(repo), before);
  r = await plus("POST", "order", { id, action: "refund" });
  assert.equal(r.status, 409);

  /* statistics and the one-account card answer */
  r = await plus("GET", "insights");
  assert.equal(r.status, 200);
  assert.equal(r.json.revenue.length, 30);
  r = await plus("GET", "user?q=bob");
  assert.equal(r.json.user.username, "bob");

  /* bulk gift codes work once */
  r = await plus("POST", "giftcodes-bulk", { count: 2, coins: 30 });
  assert.equal(r.json.codes.length, 2);
  const got = await call(boost.handlePublic, "POST", "/api/coins/giftcode", { code: r.json.codes[0] }, ann);
  assert.equal(got.status, 200);
  const again = await call(boost.handlePublic, "POST", "/api/coins/giftcode", { code: r.json.codes[0] }, bob);
  assert.equal(again.status, 400);

  /* only the root admin may rewrite the server count or sign everyone out */
  r = await plus("POST", "server-boost", { count: 99 }, { isRoot: false });
  assert.equal(r.status, 403);
  r = await plus("POST", "logout-all", {}, { isRoot: false });
  assert.equal(r.status, 403);
});

test("profile looks cost coins unless the person is staff or has boosted", async () => {
  const lookshop = require(path.join(ROOT, "lib/lookshop.js"));
  const eve = await mkUser("eve");
  const wear = (user, body) => lookshop.missing(repo, user, {}, body, body);
  assert.deepEqual(await wear(eve, { deco: "crown", theme: "city-dusk" }), ["deco:crown", "theme:city"]);
  assert.deepEqual(await wear(eve, {}), [], "taking things off is free");
  assert.deepEqual(await wear(adm, { deco: "crown" }), [], "staff have everything");
  assert.deepEqual(await wear({ ...eve, role: "teacher", extra_role: "manager" }, { deco: "crown" }), []);

  let r = await lookshop.buy(repo, eve, ["deco:crown"]);
  assert.equal(r.status, 400, "no coins yet");
  await boost.grantCoins(repo, eve.id, 50, "test");
  r = await lookshop.buy(repo, eve, ["deco:crown", "bogus:x"]);
  assert.equal(r.status, 200);
  assert.equal(r.balance, 10);
  assert.deepEqual(await wear(eve, { deco: "crown" }), []);
  assert.deepEqual(await wear(eve, { frame: "gold" }), ["frame:gold"]);

  await boost.addBoosts(repo, eve.id, 1);
  assert.deepEqual(await wear(eve, { frame: "gold", avatarData: "x" }), [], "one boost unlocks all");
});

test("finished missions can be restarted a limited number of times a day; up to 1000 boosts per order", async () => {
  const kim = await mkUser("kim");
  const coins = async () => (await call(boost.handlePublic, "GET", "/api/coins", null, kim)).json;
  let r = await call(boost.handlePublic, "POST", "/api/coins/reload", {}, kim);
  assert.equal(r.status, 400, "not finished yet");
  let rounds = 0;
  for (;;) {
    /* mark everything claimed */
    const today = (await repo.docGet("coinprog", kim.id)) || {};
    const state = await coins();
    const prog = await repo.docGet("coinprog", kim.id);
    await repo.docPut("coinprog", kim.id, { ...today, ...prog, claimed: Object.fromEntries(state.missions.map((m) => [m.id, true])) });
    r = await call(boost.handlePublic, "POST", "/api/coins/reload", {}, kim);
    if (r.status !== 200) break;
    rounds += 1;
    assert.ok(rounds < 10);
    assert.equal((await coins()).missions.some((m) => m.claimed), false);
  }
  assert.equal(r.status, 429);
  assert.ok(rounds >= 3 && rounds <= 4);

  r = await call(boost.handlePublic, "POST", "/api/boost/request", { method: "cash", boosts: 1000 }, kim);
  assert.equal(r.status, 201);
  r = await call(boost.handlePublic, "POST", "/api/boost/request", { method: "cash", boosts: 1001 }, kim);
  assert.equal(r.status, 400);
});
