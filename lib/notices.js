"use strict";

/* Site notices ("thông báo vào web"): an admin posts one or many; everybody who opens the site sees
   each one once in a popup and taps OK. After OK it never comes back for that person.

     notice/<id>          { title, body, at, by }          what the admin wrote
     noticeseen/<uid>     { ids: [id, …] }                 what a signed-in person already dismissed

   Visitors who are not signed in remember their OKs in the browser and send them as ?seen=… */

const crypto = require("crypto");

const COLL = "notice";
const SEEN = "noticeseen";
const MAX_TITLE = 80;
const MAX_BODY = 2000;
const MAX_PER_POST = 20;
const MAX_ACTIVE = 200;
const MAX_SEEN = 600;

const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);
const clean = (s, n) => String(s == null ? "" : s).replace(/\r\n/g, "\n").trim().slice(0, n);
const publicShape = (d) => ({ id: d.id, title: d.title || "", body: d.body || "", at: Number(d.at) || 0 });

async function listAll(repo) {
  const docs = await safe(() => repo.docList(COLL), []);
  return docs.filter((d) => d && d.id && (d.title || d.body)).sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
}

/* GET /api/notices · POST /api/notices/seen — open to everyone */
async function handlePublic(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, parsedUrl } = ctx;
  if (pathname === "/api/notices" && method === "GET") {
    const all = await listAll(repo);
    let seen = new Set(String((parsedUrl && parsedUrl.searchParams.get("seen")) || "").split(",").filter(Boolean).slice(0, MAX_SEEN));
    if (currentUser) {
      const d = await safe(() => repo.docGet(SEEN, currentUser.id), null);
      for (const id of (d && Array.isArray(d.ids) ? d.ids : [])) seen.add(String(id));
    }
    return sendJson(res, 200, { items: all.filter((n) => !seen.has(n.id)).map(publicShape) }), true;
  }
  if (pathname === "/api/notices/seen" && method === "POST") {
    if (!currentUser) return sendJson(res, 200, { ok: true, saved: false }), true; /* guests keep it in the browser */
    const body = await readJsonBody(req);
    const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map((x) => String(x || "")).filter((x) => /^n-[\w-]{4,60}$/.test(x)).slice(0, 50);
    if (!ids.length) return sendJson(res, 400, { error: "Thiếu mã thông báo." }), true;
    const d = await safe(() => repo.docGet(SEEN, currentUser.id), null);
    const merged = [...new Set([...(d && Array.isArray(d.ids) ? d.ids : []), ...ids])].slice(-MAX_SEEN);
    await repo.docPut(SEEN, currentUser.id, { ids: merged });
    return sendJson(res, 200, { ok: true, saved: true }), true;
  }
  return false;
}

/* /api/adminx/notices — called from handleAdminX, which has already checked the caller is staff */
async function handleAdmin(ctx) {
  const { req, res, pathname, method, repo, currentUser, readJsonBody, sendJson, log, parsedUrl } = ctx;
  if (pathname !== "/api/adminx/notices") return false;

  if (method === "GET") {
    const all = await listAll(repo);
    return sendJson(res, 200, { items: all.reverse().map((d) => ({ ...publicShape(d), by: d.by || "" })), max: MAX_ACTIVE }), true;
  }

  if (method === "POST") {
    const body = await readJsonBody(req);
    const raw = Array.isArray(body.items) ? body.items : [body];
    const items = raw.map((x) => ({ title: clean(x && x.title, MAX_TITLE), body: clean(x && x.body, MAX_BODY) })).filter((x) => x.title || x.body);
    if (!items.length) return sendJson(res, 400, { error: "Nhập tiêu đề hoặc nội dung cho ít nhất một thông báo." }), true;
    if (items.length > MAX_PER_POST) return sendJson(res, 400, { error: `Mỗi lần đăng tối đa ${MAX_PER_POST} thông báo.` }), true;
    if ((await listAll(repo)).length + items.length > MAX_ACTIVE) return sendJson(res, 400, { error: `Đã có quá nhiều thông báo (tối đa ${MAX_ACTIVE}). Hãy xóa bớt thông báo cũ.` }), true;
    const base = Date.now();
    const made = [];
    for (let i = 0; i < items.length; i++) {
      const id = `n-${base.toString(36)}${i}-${crypto.randomBytes(3).toString("hex")}`;
      /* +i keeps the order the admin typed them in */
      await repo.docPut(COLL, id, { title: items[i].title || "Thông báo", body: items[i].body, at: base + i, by: currentUser.display_name || currentUser.username });
      made.push(id);
    }
    if (log) log("notice:add", `${made.length} thông báo: ${items.map((x) => x.title || x.body.slice(0, 30)).join(" | ").slice(0, 120)}`);
    return sendJson(res, 201, { ok: true, added: made.length }), true;
  }

  if (method === "DELETE") {
    let ids = [];
    const q = parsedUrl && parsedUrl.searchParams.get("ids");
    if (q) ids = q.split(",");
    else {
      const body = await readJsonBody(req).catch(() => ({}));
      ids = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
    }
    ids = ids.map((x) => String(x || "").trim()).filter((x) => /^n-[\w-]{4,60}$/.test(x)).slice(0, 200);
    if (!ids.length) return sendJson(res, 400, { error: "Chọn ít nhất một thông báo để xóa." }), true;
    let removed = 0;
    for (const id of ids) {
      if (await safe(() => repo.docGet(COLL, id), null)) {
        await repo.docDelete(COLL, id);
        removed++;
      }
    }
    if (log) log("notice:delete", `${removed} thông báo`);
    return sendJson(res, 200, { ok: true, removed }), true;
  }
  return false;
}

module.exports = { handlePublic, handleAdmin };
