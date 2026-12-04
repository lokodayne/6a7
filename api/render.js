"use strict";
const { withStorageShim } = require("../lib/security");

const dbLib = require("../lib/db");

const HTMLTEST_PAGE = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>HTML Test – 6A7</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      color: #0a192f;
      background: radial-gradient(circle at 15% 15%, #dbeafe, #eef6ff 55%, #e0f2fe 100%);
    }
    .card {
      width: min(100%, 540px);
      padding: 36px 30px;
      border-radius: 28px;
      background: rgba(255, 255, 255, 0.9);
      border: 1px solid #ffffff;
      box-shadow: 0 24px 60px rgba(15, 37, 71, 0.12);
      text-align: center;
    }
    .pill {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 999px;
      background: #dbeafe;
      color: #1d63dc;
      font-size: 13px;
      font-weight: 700;
    }
    h1 { margin: 16px 0 10px; font-size: clamp(1.7rem, 4vw, 2.3rem); }
    p { margin: 0 0 22px; color: #334e68; line-height: 1.6; }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 22px;
      border-radius: 999px;
      background: linear-gradient(135deg, #0f2547, #1d63dc);
      color: #ffffff;
      font-weight: 700;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main class="card">
    <span class="pill">6A7 • /htmltest</span>
    <h1>Trang thử nghiệm HTML 6A7</h1>
    <p>Trang mẫu chạy trực tiếp tại đường dẫn <strong>/htmltest</strong>. Đăng nhập trên trang chính và tải lên file <code>.html</code> để xuất bản trang web của riêng bạn.</p>
    <a href="/">← Quay lại trang lớp 6A7</a>
  </main>
</body>
</html>`;

function renderNotFound(slug) {
  const safeSlug = String(slug || "").replace(/[<>&"']/g, "");
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Không tìm thấy /${safeSlug} – 6A7</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; font-family: system-ui, sans-serif; background: #eef6ff; color: #0a192f; }
    .box { max-width: 460px; padding: 32px; border-radius: 24px; background: #ffffff; box-shadow: 0 20px 50px rgba(15, 37, 71, 0.1); text-align: center; }
    h1 { margin: 0 0 10px; font-size: 1.55rem; }
    p { margin: 0 0 20px; color: #334e68; line-height: 1.6; }
    a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 20px; border-radius: 999px; background: #1d63dc; color: #fff; text-decoration: none; font-weight: 700; margin: 4px; }
    a.sec { background: #e0f2fe; color: #0f2547; }
  </style>
</head>
<body>
  <main class="box">
    <h1>Chưa có bài làm tại /${safeSlug}</h1>
    <p>Đường dẫn này chưa có bài làm HTML nào được xuất bản.</p>
    <a href="/">Về trang chính 6A7</a>
    <a class="sec" href="/htmltest">Xem mẫu /htmltest</a>
  </main>
</body>
</html>`;
}

async function handler(req, res) {
  try {
    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const querySlug = parsedUrl.searchParams.get("slug");
    const pathSlug = parsedUrl.pathname.replace(/^\/+|\/+$/g, "");
    const slug = String(querySlug || pathSlug || "").trim().toLowerCase();

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");

    if (slug === "htmltest") {
      res.setHeader("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-modals allow-popups");
      res.statusCode = 200;
      res.end(HTMLTEST_PAGE);
      return;
    }

    const repo = (await dbLib.getRepo());
    const row = (await repo.getSubmission(slug));

    if (!row) {
      res.statusCode = 404;
      res.end(renderNotFound(slug));
      return;
    }

    res.setHeader(
      "Content-Security-Policy",
      "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads"
    );
    res.statusCode = 200;
    res.end(withStorageShim(row.html_content));
  } catch (_err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(renderNotFound("error"));
  }
}

module.exports = handler;
