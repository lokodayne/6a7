import React, { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { isStandalone, mobilePlatform } from "./PwaGate";

/* Ask for notification permission (in the installed app, and on desktop browsers),
   then register a Web Push subscription so new messages and calls show up even
   when 6A7 is closed. iOS only allows this inside the installed app (iOS 16.4+). */

const DISMISS_KEY = "6a7_notify_dismissed";

export function pushSupported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function keyToBytes(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function ensurePushSubscription() {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await apiRequest("/api/push/key");
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    /* re-subscribe if the server key changed */
    const current = sub.options && sub.options.applicationServerKey;
    if (current) {
      const a = new Uint8Array(current);
      const b = keyToBytes(publicKey);
      if (a.length !== b.length || a.some((v, i) => v !== b[i])) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
    }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) });
  await apiRequest("/api/push/subscribe", { method: "POST", body: { subscription: sub.toJSON() } });
  return true;
}

export default function NotifyPrompt({ user, onToast }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !pushSupported()) return setShow(false);
    if (Notification.permission === "granted") {
      ensurePushSubscription().catch(() => {});
      return setShow(false);
    }
    const mobile = Boolean(mobilePlatform());
    if (mobile && !isStandalone()) return setShow(false); /* phones: only inside the installed app */
    const dismissed = Number(localStorage.getItem(DISMISS_KEY) || 0);
    setShow(Notification.permission === "default" && Date.now() - dismissed > 3 * 86400000);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!show) return null;

  const enable = async () => {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        await ensurePushSubscription();
        onToast?.("Đã bật thông báo tin nhắn và cuộc gọi 🔔");
        apiRequest("/api/push/test", { method: "POST" }).catch(() => {});
      } else {
        onToast?.("Bạn đã tắt thông báo. Có thể bật lại trong Cài đặt của máy.");
      }
    } catch (err) {
      onToast?.(err.message || "Không bật được thông báo.");
    }
    setBusy(false);
    setShow(false);
  };

  const later = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setShow(false);
  };

  return (
    <div className="notify-prompt" role="dialog" aria-labelledby="notify-title">
      <span className="notify-prompt-ico" aria-hidden="true">🔔</span>
      <div className="notify-prompt-text">
        <strong id="notify-title">Bật thông báo?</strong>
        <p>Nhận báo ngay khi có tin nhắn mới hoặc có người gọi bạn, kể cả khi đã đóng 6A7.</p>
      </div>
      <div className="notify-prompt-actions">
        <button type="button" className="notify-prompt-btn" onClick={enable} disabled={busy}>{busy ? "Đang bật…" : "Cho phép"}</button>
        <button type="button" className="notify-prompt-later" onClick={later}>Để sau</button>
      </div>
    </div>
  );
}
