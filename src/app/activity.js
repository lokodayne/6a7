import { useEffect, useState } from "react";

/* Local, per-device activity: favorites, recently viewed, counters for daily
   challenges & achievement badges. Nothing here is sent to the server except
   (optionally) via the logged-in prefs sync. */

const KEY = "class6a7_activity_v1";
const listeners = new Set();

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function blank() {
  return {
    favorites: [],
    favAlbums: [],
    recent: [],
    counters: {},
    pages: {},
    daily: { date: today(), done: [] },
    streak: { last: "", count: 0 },
    quizBest: {}
  };
}

let state = (() => {
  try {
    return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY) || "{}") || {}) };
  } catch {
    return blank();
  }
})();

function commit(next) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach((fn) => fn(state));
}

function ensureDay(s) {
  const d = today();
  if (s.daily.date === d) return s;
  return { ...s, daily: { date: d, done: [] } };
}

export const activity = {
  get: () => state,
  toggleFavorite(id) {
    const has = state.favorites.includes(id);
    commit({ ...state, favorites: has ? state.favorites.filter((x) => x !== id) : [id, ...state.favorites].slice(0, 500) });
    if (!has) this.bump("favorites");
    return !has;
  },
  toggleFavAlbum(id) {
    const has = state.favAlbums.includes(id);
    commit({ ...state, favAlbums: has ? state.favAlbums.filter((x) => x !== id) : [id, ...state.favAlbums] });
    return !has;
  },
  viewed(id) {
    commit({ ...state, recent: [id, ...state.recent.filter((x) => x !== id)].slice(0, 24) });
    this.bump("memoriesViewed");
  },
  clearRecent() {
    commit({ ...state, recent: [] });
  },
  bump(counter, by = 1) {
    let s = ensureDay(state);
    const counters = { ...s.counters, [counter]: (s.counters[counter] || 0) + by };
    const dayKey = `${s.daily.date}:${counter}`;
    counters[dayKey] = (counters[dayKey] || 0) + by;
    /* keep only today's per-day keys */
    for (const k of Object.keys(counters)) if (k.includes(":") && !k.startsWith(s.daily.date)) delete counters[k];
    commit({ ...s, counters });
  },
  visitPage(section) {
    let s = ensureDay(state);
    const pages = { ...s.pages, [section]: (s.pages[section] || 0) + 1 };
    const d = today();
    let streak = s.streak || { last: "", count: 0 };
    if (streak.last !== d) {
      const y = new Date(Date.now() - 86400000);
      const yd = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
      streak = { last: d, count: streak.last === yd ? streak.count + 1 : 1 };
    }
    const counters = { ...s.counters };
    const dayKey = `${d}:pages:${section}`;
    counters[dayKey] = (counters[dayKey] || 0) + 1;
    commit({ ...s, pages, streak, counters });
  },
  completeChallenge(id) {
    const s = ensureDay(state);
    if (s.daily.done.includes(id)) return false;
    commit({ ...s, daily: { ...s.daily, done: [...s.daily.done, id] }, counters: { ...s.counters, challenges: (s.counters.challenges || 0) + 1 } });
    return true;
  },
  setQuizBest(kind, score) {
    if ((state.quizBest[kind] || 0) >= score) return;
    commit({ ...state, quizBest: { ...state.quizBest, [kind]: score } });
  },
  reset() {
    commit(blank());
  }
};

export function useActivity() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    return () => listeners.delete(setS);
  }, []);
  return s;
}

/* ---------- Daily challenges: deterministic per day, each tied to a real action ---------- */
export const CHALLENGE_POOL = [
  { id: "view3", counter: "memoriesViewed", goal: 3, vi: "Xem 3 kỷ niệm", en: "View 3 memories", href: "/memories" },
  { id: "fav1", counter: "favorites", goal: 1, vi: "Thêm 1 kỷ niệm vào Yêu thích", en: "Favorite 1 memory", href: "/memories" },
  { id: "quiz1", counter: "quizzes", goal: 1, vi: "Hoàn thành 1 câu đố", en: "Finish 1 quiz", href: "/games#quiz" },
  { id: "game1", counter: "gamesPlayed", goal: 1, vi: "Chơi 1 minigame", en: "Play 1 mini-game", href: "/games#arcade" },
  { id: "guest1", counter: "guestbookSigned", goal: 1, vi: "Viết 1 lời nhắn lưu bút", en: "Sign the guestbook", href: "/guestbook" },
  { id: "random2", counter: "randomDiscover", goal: 2, vi: "Khám phá ngẫu nhiên 2 lần", en: "Discover 2 random memories", href: "/" },
  { id: "react2", counter: "reactions", goal: 2, vi: "Thả 2 cảm xúc", en: "Leave 2 reactions", href: "/memories" },
  { id: "timeline", counter: "pages:timeline", goal: 1, vi: "Ghé thăm Dòng thời gian", en: "Visit the Timeline", href: "/timeline" },
  { id: "members", counter: "pages:members", goal: 1, vi: "Xem danh sách thành viên", en: "Browse the members", href: "/members" },
  { id: "search2", counter: "searches", goal: 2, vi: "Tìm kiếm 2 lần", en: "Search twice", href: "/memories" }
];

export function todaysChallenges() {
  const d = today();
  let seed = 0;
  for (const ch of d) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = CHALLENGE_POOL.slice();
  const out = [];
  while (out.length < 3 && pool.length) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    out.push(pool.splice(seed % pool.length, 1)[0]);
  }
  return out;
}

export function challengeProgress(s, ch) {
  const key = `${s.daily.date}:${ch.counter}`;
  return Math.min(ch.goal, s.counters[key] || 0);
}

/* ---------- Achievement badges, earned from real local activity ---------- */
export const BADGES = [
  { id: "explorer", icon: "🧭", vi: "Nhà thám hiểm", en: "Explorer", descVi: "Xem 10 kỷ niệm", descEn: "View 10 memories", test: (s) => (s.counters.memoriesViewed || 0) >= 10 },
  { id: "archivist", icon: "📚", vi: "Người lưu trữ", en: "Archivist", descVi: "Xem 50 kỷ niệm", descEn: "View 50 memories", test: (s) => (s.counters.memoriesViewed || 0) >= 50 },
  { id: "collector", icon: "💙", vi: "Nhà sưu tầm", en: "Collector", descVi: "Có 5 kỷ niệm yêu thích", descEn: "Keep 5 favorites", test: (s) => s.favorites.length >= 5 },
  { id: "quizmaster", icon: "🧠", vi: "Bậc thầy đố vui", en: "Quiz master", descVi: "Hoàn thành 5 câu đố", descEn: "Finish 5 quizzes", test: (s) => (s.counters.quizzes || 0) >= 5 },
  { id: "gamer", icon: "🎮", vi: "Game thủ 6A7", en: "6A7 gamer", descVi: "Chơi 10 lượt minigame", descEn: "Play 10 games", test: (s) => (s.counters.gamesPlayed || 0) >= 10 },
  { id: "friendly", icon: "✍️", vi: "Thân thiện", en: "Friendly", descVi: "Viết lưu bút", descEn: "Sign the guestbook", test: (s) => (s.counters.guestbookSigned || 0) >= 1 },
  { id: "streak3", icon: "🔥", vi: "Chuỗi 3 ngày", en: "3-day streak", descVi: "Ghé thăm 3 ngày liên tiếp", descEn: "Visit 3 days in a row", test: (s) => (s.streak?.count || 0) >= 3 },
  { id: "challenger", icon: "🏅", vi: "Thử thách gia", en: "Challenger", descVi: "Hoàn thành 5 thử thách ngày", descEn: "Complete 5 daily challenges", test: (s) => (s.counters.challenges || 0) >= 5 },
  { id: "wanderer", icon: "🗺️", vi: "Lữ khách", en: "Wanderer", descVi: "Ghé 8 trang khác nhau", descEn: "Visit 8 different pages", test: (s) => Object.keys(s.pages || {}).length >= 8 }
];
