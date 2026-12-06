"use strict";

/* Outgoing email for account security.
   Transports (first configured wins, all secrets are server-side env vars only):
   1. RESEND_API_KEY            → Resend HTTP API (needs a verified sending domain)
   2. SMTP_HOST/SMTP_USER/SMTP_PASS (+ SMTP_PORT 465 or 587) → any SMTP server, e.g. Gmail with an app password
   MAIL_FROM sets the sender, e.g. "6A7 Animation <noreply@tapthe6a7.space>".
   MAIL_CAPTURE_FILE (local/test only, refused on Vercel/production) appends each email as JSON instead of sending. */

const net = require("net");
const tls = require("tls");
const fs = require("fs");

const SITE = process.env.PUBLIC_SITE_URL || "https://tapthe6a7.space";
const isProd = () => Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";

function transport() {
  if (process.env.MAIL_CAPTURE_FILE && !isProd()) return "capture";
  if (process.env.RESEND_API_KEY) return "resend";
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  return "";
}
const mailConfigured = () => Boolean(transport());
const fromAddress = () => process.env.MAIL_FROM || (process.env.SMTP_USER ? `6A7 Animation <${process.env.SMTP_USER}>` : "6A7 Animation <noreply@tapthe6a7.space>");

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------- templates: one responsive, table-based layout (works in Gmail / Outlook / phones) ---------- */
function layout({ title, intro, button, code, lines = [], footnote }) {
  const btn = button
    ? `<tr><td align="center" style="padding:8px 0 22px"><a href="${esc(button.url)}" style="display:inline-block;background:#2f6fed;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:999px;font-size:15px">${esc(button.label)}</a></td></tr>
       <tr><td style="font-size:12px;color:#6b7a90;padding-bottom:14px;word-break:break-all">Nếu nút không hoạt động, mở liên kết này: <a href="${esc(button.url)}" style="color:#2f6fed">${esc(button.url)}</a></td></tr>`
    : "";
  /* the code as separate boxes, one digit each (tables so Outlook keeps the layout) */
  const digits = code ? String(code).split("") : [];
  const cell = (d) => `<td style="padding:0 3px"><div style="width:40px;height:52px;line-height:52px;text-align:center;font:700 26px/52px 'Courier New',monospace;color:#13203a;background:#ffffff;border:1px solid #c9d6f5;border-radius:10px">${esc(d)}</div></td>`;
  const codeBlock = code
    ? `<tr><td align="center" style="padding:6px 0 20px"><table role="presentation" cellpadding="0" cellspacing="0" style="background:#f1f5ff;border:1px solid #d6e1ff;border-radius:16px"><tr><td align="center" style="padding:14px 16px 6px;font:600 13px/1.4 Arial,sans-serif;color:#4a5878">Mã xác minh của bạn</td></tr><tr><td align="center" style="padding:4px 13px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${digits.map(cell).join("")}</tr></table></td></tr></table><div style="font:12px/1.5 Arial,sans-serif;color:#6b7690;padding-top:8px">Mã: <span style="font-family:'Courier New',monospace;font-weight:700;color:#13203a;letter-spacing:2px">${esc(code)}</span></div></td></tr>`
    : "";
  const rows = lines.map((l) => `<tr><td style="font-size:14px;line-height:1.6;color:#33415c;padding-bottom:10px">${l}</td></tr>`).join("");
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 8px 28px rgba(19,32,58,.08)">
<tr><td style="background:linear-gradient(135deg,#2f9bf0,#5b6cf5);background-color:#3d7ff2;padding:22px 28px;color:#ffffff">
  <div style="font-size:22px;font-weight:800;letter-spacing:.5px">6A7 Animation</div>
  <div style="font-size:12px;opacity:.9">THCS Vân Đồn · tapthe6a7.space</div>
</td></tr>
<tr><td style="padding:26px 28px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  <tr><td style="font-size:19px;font-weight:700;color:#13203a;padding-bottom:12px">${esc(title)}</td></tr>
  ${intro ? `<tr><td style="font-size:14px;line-height:1.6;color:#33415c;padding-bottom:16px">${intro}</td></tr>` : ""}
  ${codeBlock}${btn}${rows}
</table></td></tr>
<tr><td style="padding:14px 28px 24px;font-size:12px;line-height:1.6;color:#8090a8;border-top:1px solid #edf1f7">
  ${footnote || "Nếu bạn không thực hiện thao tác này, hãy bỏ qua email hoặc đổi mật khẩu ngay tại tapthe6a7.space."}<br>
  Email tự động từ 6A7 Animation — vui lòng không trả lời.
</td></tr></table></td></tr></table></body></html>`;
}

const toText = (html) =>
  html.replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, "$2 ($1)").replace(/<br\s*\/?>/g, "\n").replace(/<\/(tr|div|p)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n\s*\n+/g, "\n\n").trim();

const when = (ms) => new Date(ms || Date.now()).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const deviceLine = (meta) => (meta ? `Thiết bị: <b>${esc(meta.device || "không rõ")}</b> · IP: ${esc(meta.ip || "?")} · lúc ${esc(when(meta.at))}` : "");

const TEMPLATES = {
  verify: ({ name, url, hours, code, codeMinutes }) => ({
    subject: code ? `${code} là mã xác minh email 6A7 của bạn` : "Xác minh email tài khoản 6A7",
    html: layout({
      title: `Chào ${name}, xác minh email của bạn`,
      intro: code
        ? "Nhập mã 6 số bên dưới vào trang 6A7 để xác minh email và mở đầy đủ tính năng (chat, đăng kỷ niệm, tải tệp…). Hoặc bấm nút xác minh."
        : "Bấm nút bên dưới để xác minh địa chỉ email và mở đầy đủ tính năng tài khoản 6A7 (chat, đăng kỷ niệm, tải tệp…).",
      code,
      button: { label: "Xác minh email", url },
      lines: [
        ...(code ? [`Mã hết hạn sau <b>${esc(codeMinutes)} phút</b>.`] : []),
        `Liên kết hết hạn sau <b>${esc(hours)} giờ</b> và chỉ dùng được một lần.`
      ],
      footnote: "Nếu bạn không đăng ký tài khoản 6A7, hãy bỏ qua email này — tài khoản sẽ không được kích hoạt."
    })
  }),
  welcome: ({ name }) => ({
    subject: "Chào mừng bạn đến với 6A7!",
    html: layout({
      title: `Chào mừng ${name}!`,
      intro: "Email của bạn đã được xác minh. Giờ bạn có thể chat, gọi video và lưu giữ kỷ niệm cùng cả lớp.",
      button: { label: "Mở 6A7", url: `${SITE}/dashboard` },
      lines: ["Mẹo bảo mật: bật xác minh 2 bước trong <b>Cài đặt → Bảo mật tài khoản</b>."]
    })
  }),
  reset: ({ name, url, minutes }) => ({
    subject: "Đặt lại mật khẩu 6A7",
    html: layout({
      title: `Đặt lại mật khẩu cho ${name}`,
      intro: "Có người (hy vọng là bạn) vừa yêu cầu đặt lại mật khẩu tài khoản 6A7.",
      button: { label: "Đặt mật khẩu mới", url },
      lines: [`Liên kết hết hạn sau <b>${esc(minutes)} phút</b> và chỉ dùng được một lần. Đặt lại mật khẩu sẽ đăng xuất mọi thiết bị.`],
      footnote: "Nếu bạn không yêu cầu, hãy bỏ qua email này — mật khẩu của bạn vẫn giữ nguyên."
    })
  }),
  otp: ({ name, code, minutes, purpose }) => ({
    subject: `${code} là mã xác minh 6A7 của bạn`,
    html: layout({
      title: `Mã xác minh cho ${name}`,
      intro: `Dùng mã này để ${esc(purpose || "đăng nhập")}:`,
      code,
      lines: [`Mã hết hạn sau <b>${esc(minutes)} phút</b> và chỉ dùng được một lần. Không chia sẻ mã cho bất kỳ ai, kể cả người tự nhận là quản trị viên.`]
    })
  }),
  login: ({ name, meta, isNew }) => ({
    subject: isNew ? "Đăng nhập 6A7 từ thiết bị mới" : "Có lượt đăng nhập mới vào 6A7",
    html: layout({
      title: isNew ? `${name}, tài khoản vừa đăng nhập từ thiết bị mới` : `${name}, có lượt đăng nhập mới`,
      intro: deviceLine(meta),
      button: { label: "Xem các phiên đăng nhập", url: `${SITE}/settings#security` },
      lines: ["Nếu là bạn, không cần làm gì thêm. Nếu không phải bạn, hãy đổi mật khẩu và đăng xuất các thiết bị lạ ngay."]
    })
  }),
  suspicious: ({ name, meta, count }) => ({
    subject: "Cảnh báo: nhiều lần đăng nhập sai vào tài khoản 6A7",
    html: layout({
      title: `${name}, có ${count} lần nhập sai mật khẩu`,
      intro: `${deviceLine(meta)}<br>Tài khoản đã được tạm khóa đăng nhập 15 phút để bảo vệ bạn.`,
      button: { label: "Đổi mật khẩu", url: `${SITE}/settings#security` },
      lines: ["Nếu là bạn quên mật khẩu, dùng “Quên mật khẩu” ở màn hình đăng nhập. Nên bật xác minh 2 bước."]
    })
  }),
  security: ({ name, what, meta }) => ({
    subject: `Thay đổi bảo mật tài khoản 6A7: ${what}`,
    html: layout({
      title: `${name}, tài khoản vừa thay đổi bảo mật`,
      intro: `<b>${esc(what)}</b>`,
      lines: [deviceLine(meta), "Nếu không phải bạn, hãy đặt lại mật khẩu ngay và liên hệ quản trị viên lớp."].filter(Boolean),
      button: { label: "Kiểm tra bảo mật", url: `${SITE}/settings#security` }
    })
  }),
  inactiveWarn: ({ name, daysLeft, days }) => ({
    subject: `Tài khoản 6A7 sẽ bị xóa sau ${daysLeft} ngày nếu bạn không quay lại`,
    html: layout({
      title: `${name}, lâu rồi bạn chưa vào 6A7`,
      intro: `Tài khoản không truy cập quá <b>${esc(days)} ngày</b> sẽ bị xóa tự động cùng tin nhắn và dữ liệu của tài khoản. Còn khoảng <b>${esc(daysLeft)} ngày</b>.`,
      button: { label: "Vào lại 6A7", url: `${SITE}/dashboard` },
      lines: ["Chỉ cần đăng nhập một lần là bộ đếm được tính lại từ đầu."]
    })
  }),
  inactiveDeleted: ({ name, days }) => ({
    subject: "Tài khoản 6A7 của bạn đã bị xóa vì không hoạt động",
    html: layout({
      title: `${name}, tài khoản đã bị xóa`,
      intro: `Tài khoản không được truy cập suốt <b>${esc(days)} ngày</b> nên đã bị xóa theo quy định của 6A7.`,
      lines: ["Bạn vẫn có thể tạo tài khoản mới bằng chính email này bất cứ lúc nào."],
      button: { label: "Tạo tài khoản mới", url: `${SITE}/` }
    })
  })
};

/* ---------- transports ---------- */
async function sendResend(msg) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: fromAddress(), to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text })
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/* Minimal SMTP client: implicit TLS on 465, STARTTLS otherwise; AUTH LOGIN. Enough for Gmail / Outlook / Zoho / Brevo. */
function sendSmtp(msg) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = fromAddress();
  const fromEmail = (from.match(/<([^>]+)>/) || [null, from])[1];
  const b64 = (s) => Buffer.from(String(s), "utf8").toString("base64");
  const boundary = `b6a7${Date.now().toString(36)}`;
  const data = [
    `From: ${from.replace(/^([^<]+)</, (m, n) => `=?UTF-8?B?${b64(n.trim())}?= <`)}`,
    `To: <${msg.to}>`,
    `Subject: =?UTF-8?B?${b64(msg.subject)}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@${fromEmail.split("@")[1] || "tapthe6a7.space"}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(msg.text).replace(/.{1,76}/g, "$&\r\n"),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(msg.html).replace(/.{1,76}/g, "$&\r\n"),
    `--${boundary}--`,
    ""
  ].join("\r\n");

  return new Promise((resolve, reject) => {
    let sock;
    let buf = "";
    let waiter = null;
    const timer = setTimeout(() => fail(new Error("SMTP timeout")), 20000);
    const fail = (e) => {
      clearTimeout(timer);
      try { sock && sock.destroy(); } catch {}
      reject(e);
    };
    const onData = (d) => {
      buf += d.toString("utf8");
      /* a reply is complete when its last line is "NNN text" (not "NNN-text") */
      const lines = buf.split("\r\n");
      const last = lines[lines.length - 2];
      if (last && /^\d{3} /.test(last) && waiter) {
        const code = Number(last.slice(0, 3));
        const text = buf;
        buf = "";
        const w = waiter;
        waiter = null;
        w(code, text);
      }
    };
    const expect = (ok) => new Promise((res2, rej2) => {
      waiter = (code, text) => (ok.includes(code) ? res2(text) : rej2(new Error(`SMTP ${code}: ${text.trim().slice(0, 160)}`)));
    });
    const cmd = (line, ok) => { const p = expect(ok); sock.write(`${line}\r\n`); return p; };
    const attach = (s) => { sock = s; sock.on("data", onData); sock.on("error", fail); };

    const run = async () => {
      await expect([220]);
      await cmd(`EHLO tapthe6a7.space`, [250]);
      if (port !== 465) {
        await cmd("STARTTLS", [220]);
        sock.removeListener("data", onData);
        await new Promise((r2, j2) => {
          const t = tls.connect({ socket: sock, servername: host }, r2);
          t.on("error", j2);
          attach(t);
        });
        await cmd(`EHLO tapthe6a7.space`, [250]);
      }
      await cmd("AUTH LOGIN", [334]);
      await cmd(b64(user), [334]);
      await cmd(b64(pass), [235]);
      await cmd(`MAIL FROM:<${fromEmail}>`, [250]);
      await cmd(`RCPT TO:<${msg.to}>`, [250, 251]);
      await cmd("DATA", [354]);
      await cmd(`${data.replace(/\r\n\./g, "\r\n..")}\r\n.`, [250]);
      try { await cmd("QUIT", [221]); } catch {}
      clearTimeout(timer);
      sock.end();
      resolve();
    };
    if (port === 465) attach(tls.connect({ host, port, servername: host }, () => run().catch(fail)));
    else attach(net.connect({ host, port }, () => run().catch(fail)));
  });
}

/* Sends one templated email. Never throws: returns { ok, error } so callers decide what to tell the user. */
async function sendMail(to, template, vars) {
  const addr = String(to || "").trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(addr)) return { ok: false, error: "bad-address" };
  const t = TEMPLATES[template];
  if (!t) return { ok: false, error: "no-template" };
  const safeVars = { ...vars, name: esc(vars && vars.name ? vars.name : "bạn") };
  const { subject, html } = t(safeVars);
  const msg = { to: addr, subject, html, text: toText(html) };
  const kind = transport();
  try {
    if (kind === "capture") {
      fs.appendFileSync(process.env.MAIL_CAPTURE_FILE, `${JSON.stringify({ at: Date.now(), template, to: addr, subject, text: msg.text, vars: { ...vars, name: vars && vars.name } })}\n`);
    } else if (kind === "resend") await sendResend(msg);
    else if (kind === "smtp") await sendSmtp(msg);
    else return { ok: false, error: "not-configured" };
    return { ok: true };
  } catch (err) {
    console.error("[mail]", template, err && err.message);
    return { ok: false, error: "send-failed" };
  }
}

module.exports = { sendMail, mailConfigured, transport, SITE, esc };
