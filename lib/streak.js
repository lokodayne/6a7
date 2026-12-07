"use strict";

/* Chuỗi (streak) like TikTok, between FRIENDS only.
   - A day counts when BOTH friends have written in their private chat that day (Vietnam time).
   - The streak is shown once it reaches 3 days.
   - If no day with both of them passes for more than 2 days, the streak is lost.
   Doc: streak/<a~b> { a, b, day, sent:{uid:true}, count, best, lastBoth } */

const DAY = 86400000;
const TZ = 7 * 3600000;
const SHOW_FROM = 3;
const GRACE_DAYS = 2;

const dayNum = (ms) => Math.floor((ms + TZ) / DAY);
const pairId = (a, b) => [String(a), String(b)].sort().join("~");
const safe = (fn, fallback) => Promise.resolve().then(fn).catch(() => fallback);

/* friends of a user, cached 60 s so a chat message does not cost a database query each time */
const friendCache = new Map();
async function friendIds(repo, uid) {
  const hit = friendCache.get(uid);
  if (hit && Date.now() - hit.at < 60000) return hit.ids;
  const f = await safe(() => repo.getFriendshipsForUser(uid), { friends: [] });
  const ids = new Set((f.friends || []).map((x) => String(x.user && x.user.id)));
  friendCache.set(uid, { at: Date.now(), ids });
  if (friendCache.size > 500) friendCache.clear();
  return ids;
}

/* The state of a streak right now (a streak that missed more than 2 days is already gone) */
function view(doc, now = Date.now()) {
  const today = dayNum(now);
  const last = doc.lastBoth == null ? null : Number(doc.lastBoth);
  const alive = last !== null && today - last <= GRACE_DAYS;
  const count = alive ? Number(doc.count) || 0 : 0;
  const doneToday = last === today;
  const sent = doc.day === today ? doc.sent || {} : {};
  return {
    count,
    visible: count >= SHOW_FROM,
    warming: alive && count > 0 && count < SHOW_FROM,
    best: Number(doc.best) || 0,
    doneToday,
    /* the last chance is today: nothing exchanged for 2 days */
    atRisk: alive && !doneToday && last !== null && today - last >= GRACE_DAYS,
    lost: !alive && (Number(doc.count) || 0) >= SHOW_FROM,
    sentToday: Object.keys(sent)
  };
}

/* Call after a message is saved in a private chat ("dm:<a>:<b>") */
async function onMessage(repo, channel, authorId, now = Date.now()) {
  if (!String(channel).startsWith("dm:")) return null;
  const parts = String(channel).split(":").slice(1);
  if (parts.length !== 2 || !parts.includes(String(authorId))) return null;
  const other = parts.find((x) => x !== String(authorId));
  if (!other || !(await friendIds(repo, String(authorId))).has(other)) return null; /* friends only */
  const id = pairId(authorId, other);
  const [a, b] = id.split("~");
  const today = dayNum(now);
  const doc = (await safe(() => repo.docGet("streak", id), null)) || { a, b, count: 0, best: 0, lastBoth: null, day: today, sent: {} };
  if (doc.day !== today) {
    doc.day = today;
    doc.sent = {};
  }
  doc.sent[String(authorId)] = true;
  if (doc.sent[a] && doc.sent[b] && doc.lastBoth !== today) {
    doc.count = doc.lastBoth != null && today - Number(doc.lastBoth) <= GRACE_DAYS ? (Number(doc.count) || 0) + 1 : 1;
    doc.best = Math.max(Number(doc.best) || 0, doc.count);
    doc.lastBoth = today;
  }
  await repo.docPut("streak", id, doc);
  return view(doc, now);
}

const listCache = new Map();
async function listFor(repo, uid, now = Date.now()) {
  const hit = listCache.get(uid);
  if (hit && now - hit.at < 8000) return hit.items;
  const all = await safe(() => repo.docList("streak"), []);
  const items = all
    .filter((d) => d.a === String(uid) || d.b === String(uid))
    .map((d) => ({ friendId: d.a === String(uid) ? d.b : d.a, ...view(d, now) }))
    .filter((x) => x.count > 0 || x.lost);
  listCache.set(uid, { at: now, items });
  if (listCache.size > 500) listCache.clear();
  return items;
}

/* Is any of the user's streaks alive (3+ days)? Used by the daily coin mission */
async function hasActive(repo, uid) {
  return (await listFor(repo, uid)).some((x) => x.visible);
}

function forgetCaches() {
  friendCache.clear();
  listCache.clear();
}

async function listAll(repo, now = Date.now()) {
  const all = await safe(() => repo.docList("streak"), []);
  return all.map((d) => ({ id: d.id, a: d.a, b: d.b, ...view(d, now) }));
}

async function setStreak(repo, uidA, uidB, count, now = Date.now()) {
  const id = pairId(uidA, uidB);
  const [a, b] = id.split("~");
  const today = dayNum(now);
  const n = Math.max(0, Math.min(9999, Math.floor(Number(count) || 0)));
  const prev = (await safe(() => repo.docGet("streak", id), null)) || { a, b, count: 0, best: 0, lastBoth: null, day: today, sent: {} };
  const doc = {
    a,
    b,
    count: n,
    best: Math.max(Number(prev.best) || 0, n),
    lastBoth: n > 0 ? today : null,
    day: today,
    sent: n > 0 ? { [a]: true, [b]: true } : {}
  };
  await repo.docPut("streak", id, doc);
  forgetCaches();
  return view(doc, now);
}

module.exports = { onMessage, listFor, listAll, setStreak, hasActive, view, dayNum, pairId, forgetCaches, SHOW_FROM, GRACE_DAYS };
