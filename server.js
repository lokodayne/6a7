"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const security = require("./lib/security");

try {
  const envFile = path.join(__dirname, ".env");
  if (fs.existsSync(envFile) && process.loadEnvFile) process.loadEnvFile(envFile);
} catch {}

const apiHandler = require("./api/hub");
const renderHandler = require("./api/render");
const { isSpaPath } = require("./lib/routes");
const dbLib = require("./lib/db");

const DIST_DIR = path.join(__dirname, "dist");
const DATA_DIR = path.join(__dirname, "data");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const PORT = Number(process.env.PORT) || 8765;
const HOST = process.env.HOST || "127.0.0.1";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".webm": "video/webm"
};
const COMPRESSIBLE = new Set([".html", ".css", ".js", ".mjs", ".json", ".webmanifest", ".svg", ".txt"]);
const STREAMABLE_MEDIA = new Set([".mp4", ".webm"]);

/* ---------- Automatic local database backup (keeps the 7 most recent daily copies) ---------- */
function backupDatabase() {
  /* With MongoDB, use Atlas backups or Admin → Backup (JSON) instead of copying the SQLite file */
  if (process.env.MONGODB_URI || process.env.SUPABASE_URL) return;
  try {
    const src = path.join(DATA_DIR, "6a7.sqlite");
    if (!fs.existsSync(src)) return;
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const target = path.join(BACKUP_DIR, `6a7-${new Date().toISOString().slice(0, 10)}.sqlite`);
    if (!fs.existsSync(target)) fs.copyFileSync(src, target);
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^6a7-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f)).sort();
    for (const old of files.slice(0, Math.max(0, files.length - 7))) fs.unlinkSync(path.join(BACKUP_DIR, old));
  } catch (err) {
    console.warn("[backup] skipped:", err.message);
  }
}

/* ---------- SEO: inject admin-configured title/description into index.html ---------- */
function escAttr(s) {
  return String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
async function injectSeo(html) {
  try {
    const s = (await (await dbLib.getRepo()).docGet("settings", "site")) || {};
    let out = html;
    if (s.seoTitle) {
      out = out.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(s.seoTitle)}</title>`)
        .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escAttr(s.seoTitle)}$2`);
    }
    if (s.seoDescription) {
      out = out.replace(/(<meta name="description" content=")[^"]*(")/, `$1${escAttr(s.seoDescription)}$2`)
        .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${escAttr(s.seoDescription)}$2`);
    }
    return out;
  } catch {
    return html;
  }
}

function send(req, res, status, contentType, body, ext) {
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  for (const [k, v] of Object.entries(security.BASE_HEADERS)) if (k !== "Strict-Transport-Security") res.setHeader(k, v);
  if (ext === ".html") res.setHeader("Content-Security-Policy", String(req.url || "").startsWith("/sandbox.html") ? security.CSP_SANDBOX : security.CSP_APP.replace("; upgrade-insecure-requests", ""));
  const accepts = String(req.headers["accept-encoding"] || "");
  if (COMPRESSIBLE.has(ext) && body.length > 1024 && accepts.includes("gzip")) {
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    res.end(zlib.gzipSync(body));
    return;
  }
  res.end(body);
}

function serveStaticFile(req, res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  if (STREAMABLE_MEDIA.has(ext)) {
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.statusCode = 404;
        res.end("Not Found");
        return;
      }
      const total = stat.size;
      const range = String(req.headers.range || "");
      res.setHeader("Content-Type", contentType);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      if (range.startsWith("bytes=")) {
        const [rawStart, rawEnd] = range.slice(6).split("-");
        const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
        const end = rawEnd ? Math.min(total - 1, Number.parseInt(rawEnd, 10)) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start > end || start >= total) {
          res.statusCode = 416;
          res.setHeader("Content-Range", `bytes */${total}`);
          res.end();
          return;
        }
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
        res.setHeader("Content-Length", String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Length", String(total));
      fs.createReadStream(filePath).pipe(res);
    });
    return;
  }
  fs.readFile(filePath, async (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.end("Not Found");
      return;
    }
    if (ext === ".html" || filePath.endsWith("sw.js")) {
      res.setHeader("Cache-Control", "no-cache");
    } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } else {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
    const body = ext === ".html" && filePath.endsWith(`dist${path.sep}index.html`) ? Buffer.from(await injectSeo(data.toString("utf8"))) : data;
    send(req, res, 200, contentType, body, ext);
  });
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  let pathname = "/";
  try {
    pathname = decodeURIComponent(parsedUrl.pathname);
  } catch {
    res.statusCode = 400;
    res.end("Bad Request");
    return;
  }

  if (pathname.startsWith("/api/")) {
    apiHandler(req, res);
    return;
  }

  /* SPA page routes served directly via index.html */
  if (isSpaPath(pathname)) {
    serveStaticFile(req, res, path.join(DIST_DIR, "index.html"));
    return;
  }

  const safeRel = path.normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "").replace(/^[/\\]+/, "");
  const candidate = path.join(DIST_DIR, safeRel);
  if (candidate.startsWith(DIST_DIR)) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      serveStaticFile(req, res, candidate);
      return;
    }
    const dirIndex = path.join(candidate, "index.html");
    if (fs.existsSync(dirIndex) && fs.statSync(dirIndex).isFile()) {
      serveStaticFile(req, res, dirIndex);
      return;
    }
  }

  /* Dynamic student HTML pages & HTML games at /<slug> */
  if (/^\/[a-zA-Z0-9_-]+\/?$/.test(pathname)) {
    renderHandler(req, res);
    return;
  }

  res.statusCode = 404;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Not Found");
});

backupDatabase();
setInterval(backupDatabase, 6 * 3600000).unref();

server.listen(PORT, HOST, () => {
  console.log(`6A7 React Portal Server running at http://${HOST}:${PORT}`);
});
