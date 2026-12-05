"use strict";

/* Outgoing SMS (one-time codes only). All credentials are server-side env vars.
   SMS_PROVIDER picks the gateway:
     esms    → eSMS.vn (Vietnam): ESMS_API_KEY, ESMS_SECRET_KEY, ESMS_BRANDNAME (registered brandname)
     twilio  → Twilio: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM (number) or TWILIO_MESSAGING_SERVICE_SID
     textbee → textbee.dev (sends from your own Android phone's SIM): TEXTBEE_API_KEY, optional TEXTBEE_DEVICE_ID
   SMS_ALLOWED_PREFIXES  comma list of allowed country prefixes (default "+84"), stops SMS-pumping fraud to foreign numbers
   SMS_DAILY_LIMIT       max SMS per day for the whole site (default 300; 45 for textbee = under its free 50/day), caps the bill if someone abuses it
   SMS_CAPTURE_FILE      local/test only (refused on Vercel/production): appends each SMS as JSON instead of sending */

const fs = require("fs");

const isProd = () => Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";

function provider() {
  if (process.env.SMS_CAPTURE_FILE && !isProd()) return "capture";
  const p = String(process.env.SMS_PROVIDER || "").toLowerCase();
  if (p === "esms" && process.env.ESMS_API_KEY && process.env.ESMS_SECRET_KEY) return "esms";
  if (p === "textbee" && process.env.TEXTBEE_API_KEY) return "textbee";
  if (p === "twilio" && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID)) return "twilio";
  return "";
}
const smsConfigured = () => Boolean(provider());

/* "0912 345 678", "84912345678", "+84 912-345-678" → "+84912345678"; "" when invalid */
function normPhone(raw) {
  let p = String(raw || "").replace(/[\s().-]/g, "");
  if (/^0\d{9}$/.test(p)) p = `+84${p.slice(1)}`;
  else if (/^84\d{9}$/.test(p)) p = `+${p}`;
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : "";
}
const allowedPrefixes = () => String(process.env.SMS_ALLOWED_PREFIXES || "+84").split(",").map((s) => s.trim()).filter(Boolean);
const phoneAllowed = (p) => allowedPrefixes().some((pre) => p.startsWith(pre));
const maskPhone = (p) => (p ? `${p.slice(0, 3)}•••••${p.slice(-3)}` : "");
/* local form for display: +84912345678 → 0912 345 678 */
const prettyPhone = (p) => (p && p.startsWith("+84") ? `0${p.slice(3)}`.replace(/^(\d{4})(\d{3})(\d+)$/, "$1 $2 $3") : p || "");

async function underDailyCap(repo) {
  if (!repo) return true;
  const day = new Date().toISOString().slice(0, 10);
  const limit = Number(process.env.SMS_DAILY_LIMIT) || (provider() === "textbee" ? 45 : 300);
  try {
    const d = (await repo.docGet("smscount", day)) || {};
    const n = Number(d.n) || 0;
    if (n >= limit) return false;
    await repo.docPut("smscount", day, { n: n + 1 });
  } catch {}
  return true;
}

/* never throws: { ok, error } */
async function sendSms(to, text, repo) {
  const kind = provider();
  if (!kind) return { ok: false, error: "not-configured" };
  const phone = normPhone(to);
  if (!phone || !phoneAllowed(phone)) return { ok: false, error: "bad-number" };
  if (!(await underDailyCap(repo))) return { ok: false, error: "daily-limit" };
  try {
    if (kind === "capture") {
      fs.appendFileSync(process.env.SMS_CAPTURE_FILE, `${JSON.stringify({ to: phone, text, at: Date.now() })}\n`);
      return { ok: true };
    }
    if (kind === "esms") {
      const r = await fetch("https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ApiKey: process.env.ESMS_API_KEY,
          SecretKey: process.env.ESMS_SECRET_KEY,
          Brandname: process.env.ESMS_BRANDNAME || "",
          SmsType: "2",
          IsUnicode: "0",
          Phone: phone.replace(/^\+/, ""),
          Content: text
        }),
        signal: AbortSignal.timeout(12000)
      });
      const data = await r.json().catch(() => ({}));
      return String(data.CodeResult) === "100" ? { ok: true } : { ok: false, error: `esms-${data.CodeResult || r.status}` };
    }
    if (kind === "textbee") {
      const body = { recipients: [phone], message: text };
      if (process.env.TEXTBEE_DEVICE_ID) body.deviceId = process.env.TEXTBEE_DEVICE_ID;
      const r = await fetch("https://api.textbee.dev/api/v1/gateway/send-sms", {
        method: "POST",
        headers: { "x-api-key": process.env.TEXTBEE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000)
      });
      const data = await r.json().catch(() => ({}));
      return r.ok && !(data.data && data.data.success === false) ? { ok: true } : { ok: false, error: r.status === 429 ? "daily-limit" : `textbee-${r.status}` };
    }
    /* twilio */
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const form = new URLSearchParams({ To: phone, Body: text });
    if (process.env.TWILIO_MESSAGING_SERVICE_SID) form.set("MessagingServiceSid", process.env.TWILIO_MESSAGING_SERVICE_SID);
    else form.set("From", process.env.TWILIO_FROM);
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(12000)
    });
    return r.ok ? { ok: true } : { ok: false, error: `twilio-${r.status}` };
  } catch (e) {
    return { ok: false, error: "send-failed" };
  }
}

module.exports = { sendSms, smsConfigured, normPhone, phoneAllowed, maskPhone, prettyPhone };
