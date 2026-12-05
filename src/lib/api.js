export const TOKEN_KEY = "class6a7_token_v1";
export const ACCOUNTS_KEY = "class6a7_saved_accounts_v1";
export const PWA_DISMISSED_KEY = "class6a7_pwa_dismissed";
export const ADMIN_TOKEN_KEY = "class6a7_admin_session_v1";

const RESERVED_ROOT_CLIENT = new Set([
  "", "index", "root", "home", "main", "default",
  "app", "styles", "style", "hub", "i18n", "sw", "service-worker",
  "manifest", "favicon", "robots", "sitemap", "ads",
  "assets", "asset", "api", "lib", "data", "server",
  "vercel", "package", "schema", "node_modules", "public", "static",
  "_next", "well-known", "hero", "about", "memories",
  "social", "chat", "dashboard", "games", "office", "projects",
  "education", "donate", "submissions", "login", "register",
  "logout", "auth", "profile", "admin", "settings", "call", "htmltest",
  "members", "albums", "events", "timeline", "guestbook", "yearbook", "media", "ai", "robots-txt", "offline", "download"
]);

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setStoredToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getAdminToken() {
  return sessionStorage.getItem(ADMIN_TOKEN_KEY) || "";
}

export function setAdminToken(token) {
  if (token) sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  else sessionStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function loadSavedAccounts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function rememberAccount(user, token) {
  if (!user || !token) return;
  const list = loadSavedAccounts().filter(
    (a) => String(a.username || "").toLowerCase() !== String(user.username || "").toLowerCase()
  );
  list.unshift({ username: user.username, displayName: user.displayName, token });
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list.slice(0, 5)));
}

export async function apiRequest(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const token = options.token !== undefined ? options.token : getStoredToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(path, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || `Yêu cầu thất bại (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function validateSlugClient(rawSlug) {
  const cleaned = String(rawSlug || "").trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  if (!cleaned) return { ok: false, normalized: "", reason: "" };
  if (cleaned.includes("/") || cleaned.includes(".") || cleaned.includes("..")) {
    return { ok: false, normalized: cleaned, reason: "Đường dẫn chỉ gồm 1 cấp, không chứa dấu chấm hoặc gạch chéo." };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(cleaned)) {
    return { ok: false, normalized: cleaned, reason: "Chỉ dùng chữ thường a-z, số 0-9 và dấu gạch ngang (2–60 ký tự)." };
  }
  if (RESERVED_ROOT_CLIENT.has(cleaned) || /^google[a-z0-9]*$/i.test(cleaned)) {
    return { ok: false, normalized: cleaned, reason: `Đường dẫn "/${cleaned}" trùng với đường dẫn gốc (root) hoặc tệp hệ thống.` };
  }
  return { ok: true, normalized: cleaned, reason: `Hợp lệ — đang kiểm tra /${cleaned}...` };
}

export function formatTime(iso) {
  try {
    return new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function initialsOf(name) {
  const s = String(name || "?").trim();
  return s ? s.charAt(0).toUpperCase() : "?";
}

export function triggerShake(el) {
  if (!el) return;
  el.classList.remove("is-shaking");
  void el.offsetWidth;
  el.classList.add("is-shaking");
}
