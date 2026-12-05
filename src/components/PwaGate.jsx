import React, { useEffect, useState } from "react";

/* After signing in on a phone or tablet, 6A7 asks to be used from the installed app (PWA).
   "Tiếp tục trên trình duyệt" skips it for good on this device (6a7_pwa_skip in localStorage).
   Desktop browsers (Windows, macOS, Linux) are never asked. */
export const PWA_SKIP_KEY = "6a7_pwa_skip";
export function pwaSkipped() {
  try {
    return localStorage.getItem(PWA_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

/* The Windows / macOS / Linux / Android apps open the site with ?app=<platform>; remember it */
export function nativeApp() {
  try {
    const q = new URLSearchParams(window.location.search).get("app");
    if (q && /^(windows|mac|linux|desktop|android)$/.test(q)) localStorage.setItem("6a7_native", q);
    return localStorage.getItem("6a7_native") || (/6A7App/.test(navigator.userAgent) ? "android" : "");
  } catch {
    return "";
  }
}

export function isStandalone() {
  return Boolean(nativeApp()) || window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches || Boolean(window.navigator.standalone);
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
  return Boolean(mobilePlatform()) && !isStandalone() && !pwaSkipped();
}

/* ---- Install guide: depends on iOS version (Safari's UI changed) and the browser ---- */
const IOS_VERSIONS = [
  { id: "26", label: "iOS 26" },
  { id: "18", label: "iOS 18" },
  { id: "17", label: "iOS 17" },
  { id: "16", label: "iOS 16.4 – 16.7" },
  { id: "old", label: "Cũ hơn 16.4" }
];
const IOS_BROWSERS = [
  { id: "safari", label: "Safari" },
  { id: "chrome", label: "Chrome" },
  { id: "google", label: "Ứng dụng Google" },
  { id: "other", label: "Khác" }
];
const ANDROID_BROWSERS = [
  { id: "chrome", label: "Chrome" },
  { id: "samsung", label: "Samsung Internet" },
  { id: "google", label: "Ứng dụng Google" },
  { id: "other", label: "Khác" }
];

function detectIosVersion() {
  const ua = navigator.userAgent || "";
  /* Safari's "Version/26.0" follows the iOS version (the "OS 18_6" token is frozen on iOS 26) */
  const safariV = /Version\/(\d+)(?:\.(\d+))?/.exec(ua);
  const osV = /OS (\d+)_(\d+)/.exec(ua);
  const major = Number((safariV && safariV[1]) || (osV && osV[1]) || 0);
  const minor = Number((safariV && safariV[2]) || (osV && osV[2]) || 0);
  if (major >= 26) return "26";
  if (major === 18) return "18";
  if (major === 17) return "17";
  if (major === 16 && minor >= 4) return "16";
  if (major && major < 17) return "old";
  return "18";
}

function detectBrowser(platform) {
  const ua = navigator.userAgent || "";
  if (/GSA\//.test(ua)) return "google";
  if (platform === "android") {
    if (/SamsungBrowser/i.test(ua)) return "samsung";
    if (/EdgA|Firefox|OPR|Opera|UCBrowser|YaBrowser|CocCoc|coc_coc/i.test(ua)) return "other";
    return "chrome";
  }
  if (/CriOS/.test(ua)) return "chrome";
  if (/FxiOS|EdgiOS|OPiOS|OPT\//.test(ua)) return "other";
  return "safari";
}

const SITE = "tapthe6a7.space";
const OPEN_IN_SAFARI = [`Sao chép đường link ${SITE} (nút bên dưới).`, "Mở Safari, dán link vào thanh địa chỉ và mở trang.", "Làm theo hướng dẫn cho Safari ở trên (chọn trình duyệt: Safari)."];

function iosSteps(version, browser) {
  if (version === "old") {
    if (browser !== "safari") return { steps: OPEN_IN_SAFARI, note: "Trên iOS cũ hơn 16.4 chỉ Safari mới thêm được ứng dụng vào màn hình chính." };
    return {
      steps: ["Nhấn nút Chia sẻ ⬆️ ở thanh dưới cùng của Safari.", "Kéo xuống, chọn “Thêm vào MH chính”.", "Nhấn “Thêm”, rồi mở 6A7 từ màn hình chính."],
      note: "iOS dưới 16.4 không hỗ trợ thông báo. Hãy cập nhật iOS để nhận thông báo tin nhắn và cuộc gọi."
    };
  }
  if (browser === "google") {
    return { steps: OPEN_IN_SAFARI, note: "Ứng dụng Google không cài được ứng dụng web — hãy mở bằng Safari (hoặc Chrome)." };
  }
  if (browser === "chrome") {
    return {
      steps: [
        "Nhấn nút Chia sẻ ⬆️ ở bên phải thanh địa chỉ (trên cùng).",
        version === "26" ? "Nhấn “Xem thêm” nếu cần, rồi chọn “Thêm vào MH chính”." : "Kéo xuống, chọn “Thêm vào MH chính”.",
        "Nhấn “Thêm”, rồi mở 6A7 từ màn hình chính và đăng nhập."
      ]
    };
  }
  if (browser === "other") {
    return {
      steps: ["Mở menu của trình duyệt (⋯ hoặc ≡) và chọn “Chia sẻ” ⬆️.", "Chọn “Thêm vào MH chính”.", "Nhấn “Thêm”, rồi mở 6A7 từ màn hình chính."],
      note: "Nếu không thấy “Thêm vào MH chính”, hãy mở trang bằng Safari."
    };
  }
  if (version === "26") {
    return {
      steps: [
        "Nhấn nút ⋯ ở góc dưới bên phải (cạnh thanh địa chỉ).",
        "Chọn “Chia sẻ” ⬆️.",
        "Kéo xuống, chọn “Thêm vào MH chính”.",
        "Bật “Mở dưới dạng ứng dụng web”, nhấn “Thêm”, rồi mở 6A7 từ màn hình chính."
      ]
    };
  }
  return {
    steps: [
      "Nhấn nút Chia sẻ ⬆️ ở thanh dưới cùng của Safari (thanh địa chỉ thu gọn: nhấn ⋯ trước).",
      "Kéo xuống, chọn “Thêm vào MH chính” (Add to Home Screen).",
      "Nhấn “Thêm”, rồi mở 6A7 từ màn hình chính và đăng nhập."
    ]
  };
}

function androidSteps(browser, hasPrompt) {
  if (hasPrompt && browser !== "google") return { steps: ["Nhấn nút “Cài ứng dụng 6A7” bên dưới.", "Chọn “Cài đặt”.", "Mở 6A7 từ màn hình chính và đăng nhập."] };
  if (browser === "samsung") return { steps: ["Nhấn Menu ≡ ở góc dưới bên phải.", "Chọn “Thêm trang vào” → “Màn hình chờ”.", "Mở 6A7 từ màn hình chờ và đăng nhập."] };
  if (browser === "google") return { steps: ["Nhấn ⋮ ở góc trên bên phải.", "Chọn “Mở trong Chrome”.", "Trong Chrome: ⋮ → “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”."], note: "Ứng dụng Google không cài được ứng dụng web." };
  if (browser === "other") return { steps: ["Mở menu của trình duyệt (⋮ hoặc ≡).", "Chọn “Cài đặt”, “Ứng dụng” hoặc “Thêm vào màn hình chính”.", "Mở 6A7 từ màn hình chính và đăng nhập."], note: "Nếu không có lựa chọn này, hãy mở trang bằng Chrome." };
  return { steps: ["Nhấn ⋮ ở góc trên bên phải của Chrome.", "Chọn “Cài đặt ứng dụng” (hoặc “Thêm vào màn hình chính” → “Cài đặt”).", "Mở 6A7 từ màn hình chính và đăng nhập."] };
}

function Chips({ label, options, value, onChange }) {
  return (
    <div className="pwa-gate-pick">
      <span>{label}</span>
      <div className="pwa-gate-chips" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? "is-on" : ""} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function PwaGate({ user, onLogout }) {
  const [gate, setGate] = useState(() => needsPwaGate());
  const [prompt, setPrompt] = useState(() => window.__6a7InstallPrompt || null);
  const [installing, setInstalling] = useState(false);
  const platform = mobilePlatform();
  const ios = platform === "iphone" || platform === "ipad";
  const [iosVersion, setIosVersion] = useState(() => detectIosVersion());
  const [browser, setBrowser] = useState(() => detectBrowser(platform));
  const [copied, setCopied] = useState(false);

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

  const guide = ios ? iosSteps(iosVersion, browser) : androidSteps(browser, Boolean(prompt));
  const needsSafari = guide.steps === OPEN_IN_SAFARI;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`https://${SITE}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const skip = () => {
    try {
      localStorage.setItem(PWA_SKIP_KEY, "1");
    } catch {}
    setGate(false);
  };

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
        <img src="/assets/header-avatar.jpg" alt="" width="84" height="84" className="pwa-gate-logo" />
        <h1 id="pwa-gate-title">Cài ứng dụng 6A7 để tiếp tục</h1>
        <p className="pwa-gate-lead">
          Chào {user.displayName || user.username}! Trên điện thoại và máy tính bảng, 6A7 chạy tốt nhất trong ứng dụng đã cài — mở nhanh hơn, mượt hơn và nhận thông báo tốt hơn.
        </p>
        {ios && <Chips label="Phiên bản iOS" options={IOS_VERSIONS} value={iosVersion} onChange={setIosVersion} />}
        <Chips label="Trình duyệt" options={ios ? IOS_BROWSERS : ANDROID_BROWSERS} value={browser} onChange={setBrowser} />
        {ios && <p className="pwa-gate-hint">Xem phiên bản: Cài đặt → Cài đặt chung → Giới thiệu.</p>}
        <ol className="pwa-gate-steps">
          {guide.steps.map((step, i) => (
            <li key={i}><span>{i + 1}</span>{step}</li>
          ))}
        </ol>
        {guide.note && <p className="pwa-gate-note">{guide.note}</p>}
        {needsSafari && (
          <button type="button" className="pwa-gate-btn" onClick={copyLink}>{copied ? "Đã sao chép ✓" : `Sao chép link ${SITE}`}</button>
        )}
        {!ios && prompt && browser !== "google" && (
          <button type="button" className="pwa-gate-btn" onClick={install} disabled={installing}>
            {installing ? "Đang mở trình cài…" : "Cài ứng dụng 6A7"}
          </button>
        )}
        <button type="button" className="pwa-gate-skip" onClick={skip}>Tiếp tục trên trình duyệt, không cài app</button>
        <p className="pwa-gate-hint">Trên trình duyệt vẫn dùng được đầy đủ, chỉ là thông báo có thể đến chậm hơn. Muốn cài lại: Cài đặt → Ứng dụng.</p>
        <button type="button" className="pwa-gate-link" onClick={onLogout}>Đăng xuất</button>
      </div>
    </div>
  );
}
