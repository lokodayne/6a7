"use strict";

/* Client-side (React) page routes. Anything here is served index.html instead of
   being treated as a student HTML slug. Keep in sync with vercel.json + public/sw.js. */
const SPA_SECTIONS = [
  "chat", "dashboard", "about", "members", "memories", "albums", "events",
  "timeline", "guestbook", "games", "yearbook", "settings", "admin", "offline", "download"
];

function isSpaPath(pathname) {
  const p = String(pathname || "/").toLowerCase();
  if (p === "/") return true;
  const first = p.replace(/^\/+/, "").split("/")[0];
  return SPA_SECTIONS.includes(first);
}

module.exports = { SPA_SECTIONS, isSpaPath };
