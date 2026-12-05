import React, { useEffect, useState } from "react";
import { PWA_DISMISSED_KEY } from "../lib/api";
import { pwaSkipped } from "./PwaGate";

function detectMobileBrowser() {
  const ua = navigator.userAgent || "";
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches || Boolean(window.navigator.standalone);
  if (isStandalone) return null;

  const isIPad = /iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);

  /* Hide completely on Desktop (Windows/macOS/Linux non-iPad) */
  if (!isIPhone && !isIPad && !isAndroid) return null;

  if (isIPhone || isIPad) {
    const device = isIPad ? "iPad" : "iPhone";
    const isCriOS = /CriOS/i.test(ua);
    const isFxiOS = /FxiOS/i.test(ua);
    if (isCriOS || isFxiOS) {
      return {
        device,
        nativePrompt: false,
        title: `Cài ứng dụng 6A7 trên ${device}`,
        desc: "Mở trang bằng Safari hoặc nhấn nút Chia sẻ (↑) → Thêm vào MH chính.",
        btnLabel: "Đã hiểu"
      };
    }
    return {
      device,
      nativePrompt: false,
      title: `Cài ứng dụng 6A7 trên ${device}`,
      desc: "Nhấn nút Chia sẻ (↑) trên Safari → chọn \"Thêm vào MH chính\" (Add to Home Screen).",
      btnLabel: "Đã hiểu"
    };
  }

  /* Android */
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isFirefox = /Firefox/i.test(ua);
  return {
    device: "Android",
    nativePrompt: !isFirefox,
    title: "Cài ứng dụng 6A7 cho Android",
    desc: isSamsung
      ? "Nhấn biểu tượng Tải xuống hoặc Menu (≡) → Thêm trang vào Màn hình chờ."
      : isFirefox
        ? "Nhấn Menu (⋮) trên Firefox → chọn \"Cài đặt\" (Install)."
        : "Nhấn Cài đặt để thêm 6A7 ra màn hình chính như ứng dụng riêng.",
    btnLabel: "Cài đặt"
  };
}

export default function PwaBanner() {
  const [info, setInfo] = useState(null);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(PWA_DISMISSED_KEY) === "1");

  useEffect(() => {
    const detected = detectMobileBrowser();
    if (!detected) return undefined;
    setInfo(detected);

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  if (!info || dismissed || pwaSkipped()) return null;

  const dismiss = () => {
    sessionStorage.setItem(PWA_DISMISSED_KEY, "1");
    setDismissed(true);
  };

  const handleAction = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch {}
      setDeferredPrompt(null);
      dismiss();
    } else {
      dismiss();
    }
  };

  return (
    <aside id="pwa-banner" className="pwa-banner" aria-label="Cài đặt ứng dụng 6A7">
      <img src="/assets/pwa-192.png" alt="Logo 6A7" className="pwa-icon" width="44" height="44" />
      <div className="pwa-copy">
        <strong id="pwa-title">{info.title}</strong>
        <p id="pwa-desc">{info.desc}</p>
      </div>
      <div className="pwa-actions">
        <button type="button" id="pwa-action-btn" className="pwa-install-btn" onClick={handleAction}>
          {deferredPrompt ? "Cài đặt" : info.btnLabel}
        </button>
        <button type="button" id="pwa-dismiss-btn" className="pwa-dismiss-btn" aria-label="Ẩn thông báo cài đặt" onClick={dismiss}>
          ✕
        </button>
      </div>
    </aside>
  );
}
