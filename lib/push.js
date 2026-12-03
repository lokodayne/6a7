/* Web Push for chat messages and calls.
   VAPID keys come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, or are derived from the
   site's auth secret (stable across deploys, nothing extra to configure).
   Subscriptions live in the private docs collection "push" (never exposed by /api/v2/c). */
const crypto = require("crypto");

/* web-push v4 is ESM-only: load it with import() so it also works where require(esm) doesn't */
let webpushPromise = null;
let loadError = "";
function loadWebPush() {
  if (!webpushPromise) {
    webpushPromise = import("web-push")
      .then((m) => m.default || m)
      .catch((err) => {
        loadError = String((err && err.message) || err).split(String.fromCharCode(10))[0].slice(0, 200);
        return null;
      });
  }
  return webpushPromise;
}
async function available() {
  return Boolean(await loadWebPush());
}

const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const cache = new Map();

async function vapidKeys(repo) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  const secret = await repo.getAuthSecret();
  if (cache.has(secret)) return cache.get(secret);
  const ecdh = crypto.createECDH("prime256v1");
  let counter = 0;
  for (;;) {
    const priv = crypto.createHmac("sha256", String(secret)).update(`6a7-vapid-${counter}`).digest();
    try {
      ecdh.setPrivateKey(priv);
      const keys = { publicKey: b64url(ecdh.getPublicKey()), privateKey: b64url(priv) };
      cache.set(secret, keys);
      return keys;
    } catch {
      counter += 1;
    }
  }
}

const subId = (endpoint) => crypto.createHash("sha256").update(String(endpoint)).digest("hex").slice(0, 40);

async function saveSubscription(repo, userId, sub) {
  if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    return false;
  }
  await repo.docPut("push", subId(sub.endpoint), {
    userId,
    endpoint: sub.endpoint.slice(0, 1000),
    keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) }
  });
  return true;
}

async function removeSubscription(repo, endpoint) {
  if (endpoint) await repo.docDelete("push", subId(endpoint));
}

/* recipients: array of user ids, or "all". exceptId is never notified. */
async function notify(repo, { recipients, exceptId, payload }) {
  const webpush = await loadWebPush();
  if (!webpush) return { sent: 0 };
  const subs = (await repo.docList("push")).filter(
    (s) => s.userId !== exceptId && (recipients === "all" || (Array.isArray(recipients) && recipients.includes(s.userId)))
  );
  if (!subs.length) return { sent: 0 };
  const { publicKey, privateKey } = await vapidKeys(repo);
  const body = JSON.stringify(payload);
  let sent = 0;
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, {
          TTL: payload.type === "call" ? 60 : 3600,
          urgency: payload.type === "call" ? "high" : "normal",
          timeout: 4000,
          vapidDetails: { subject: "https://tapthe6a7.space", publicKey, privateKey }
        });
        sent += 1;
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) await repo.docDelete("push", s.id).catch(() => {});
      }
    })
  );
  return { sent };
}

/* Who should hear about activity in a chat channel or call room. */
async function channelRecipients(repo, channel) {
  if (channel.startsWith("dm:")) return channel.split(":").slice(1);
  if (channel.startsWith("grp:")) {
    const grp = await repo.getGroupById(channel.slice(4));
    return grp ? grp.members : [];
  }
  return "all";
}

module.exports = { vapidKeys, saveSubscription, removeSubscription, notify, channelRecipients, available, getLoadError: () => loadError };
