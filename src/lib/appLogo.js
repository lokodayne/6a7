/* The installed apps (desktop, Android, PWA) show the logo as the text 6A7 over the class photo;
   the website keeps the round avatar. Safe to call before the app has started. */
const WEB = "/assets/header-avatar.jpg";
const APP = "/assets/logo-app.png";

export function inInstalledApp() {
  try {
    const q = new URLSearchParams(window.location.search).get("app");
    if (q && /^(windows|mac|linux|desktop|android)$/.test(q)) return true;
    if (localStorage.getItem("6a7_native")) return true;
    if (/6A7App/.test(navigator.userAgent)) return true;
    const m = (s) => window.matchMedia?.(s).matches;
    return Boolean(m("(display-mode: standalone)") || m("(display-mode: fullscreen)") || window.navigator.standalone);
  } catch {
    return false;
  }
}

export const logoSrc = () => (inInstalledApp() ? APP : WEB);
/* the installed apps are called "6A7 Space"; the website keeps "6A7" */
export const brandName = () => (inInstalledApp() ? "6A7 Space" : "6A7");
