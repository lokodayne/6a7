import React, { useEffect, useState } from "react";

/* After signing in on a phone or tablet, 6A7 must be used from the installed app (PWA).
   Desktop browsers (Windows, macOS, Linux) are never blocked. */

export function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches || Boolean(window.navigator.standalone);
}

export function mobilePlatform() {
  const ua = navigator.userAgent || "";
  const iPad = /iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (/iPhone|iPod/i.test(ua)) return "iphone";
  if (iPad) return "ipad";
  if (/Android/i.test(ua)) return "android";
  return null;
}

export function needsPwaGate() {
  return Boolean(mobilePlatform()) && !isStandalone();
}

function steps(platform, hasPrompt) {
  const ua = navigator.userAgent || "";
  if (platform === "iphone" || platform === "ipad") {
    const notSafari = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    return [
      notSafari ? "Mở trang tapthe6a7.space bằng Safari (cách cài này chỉ có trên Safari)." : "Nhấn nút Chia sẻ ⬆️ ở thanh dưới của Safari.",
      notSafari ? "Nhấn nút Chia sẻ ⬆️ ở thanh dưới." : "Kéo xuống, chọn “Thêm vào MH chính” (Add to Home Screen).",
      notSafari ? "Chọn “Thêm vào MH chính”, rồi mở 6A7 từ màn hình chính." : "Nhấn “Thêm”, rồi mở 6A7 từ màn hình chính và đăng nhập."
    ];
  }
  if (hasPrompt) return ["Nhấn nút “Cài ứng dụng 6A7” bên dưới.", "Chọn “Cài đặt”.", "Mở 6A7 từ màn hình chính và đăng nhập."];
  if (/SamsungBrowser/i.test(ua)) return ["Nhấn Menu ≡ ở góc dưới.", "Chọn “Thêm trang vào” → “Màn hình chờ”.", "Mở 6A7 từ màn hình chờ và đăng nhập."];
  return ["Nhấn Menu ⋮ ở góc trên của trình duyệt.", "Chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”.", "Mở 6A7 từ màn hình chính và đăng nhập."];
}

export default function PwaGate({ user, onLogout }) {
  const [gate, setGate] = useState(() => needsPwaGate());
  const [prompt, setPrompt] = useState(() => window.__6a7InstallPrompt || null);
  const [installing, setInstalling] = useState(false);
  const platform = mobilePlatform();

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      window.__6a7InstallPrompt = e;
      setPrompt(e);
    };
    const onInstalled = () => setGate(needsPwaGate());
    const mq = window.matchMedia("(display-mode: standalone)");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    mq.addEventListener?.("change", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      mq.removeEventListener?.("change", onInstalled);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("is-pwa-gated", Boolean(user && gate));
    return () => document.body.classList.remove("is-pwa-gated");
  }, [user, gate]);

  if (!user || !gate) return null;

  const install = async () => {
    if (!prompt) return;
    setInstalling(true);
    try {
      prompt.prompt();
      await prompt.userChoice;
    } catch {}
    window.__6a7InstallPrompt = null;
    setPrompt(null);
    setInstalling(false);
  };

  return (
    <div className="pwa-gate" role="dialog" aria-modal="true" aria-labelledby="pwa-gate-title">
      <div className="pwa-gate-card">
        <img src="/assets/logo-6a7.svg" alt="" width="84" height="84" className="pwa-gate-logo" />
        <h1 id="pwa-gate-title">Cài ứng dụng 6A7 để tiếp tục</h1>
        <p className="pwa-gate-lead">
          Chào {user.displayName || user.username}! Trên điện thoại và máy tính bảng, 6A7 chỉ dùng được trong ứng dụng đã cài — mở nhanh hơn, mượt hơn và nhận thông báo tốt hơn.
        </p>
        <ol className="pwa-gate-steps">
          {steps(platform, Boolean(prompt)).map((s, i) => (
            <li key={i}><span>{i + 1}</span>{s}</li>
          ))}
        </ol>
        {prompt && (
          <button type="button" className="pwa-gate-btn" onClick={install} disabled={installing}>
            {installing ? "Đang mở trình cài…" : "Cài ứng dụng 6A7"}
          </button>
        )}
        <button type="button" className="pwa-gate-link" onClick={onLogout}>Đăng xuất</button>
      </div>
    </div>
  );
}
