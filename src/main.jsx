import React from "react";
import { createRoot } from "react-dom/client";
import "./styles/portfolio.css";
import "./styles/hub.css";
import "./styles/ecosystem.css";
import "./styles/motion-theme.css";
import "./styles/v2.css";
import "./styles/pages.css";
import "./styles/uxkit.css";
import "./styles/island-theme.css";
import { I18nProvider } from "./context/I18nContext";
import { ToastProvider } from "./context/ToastContext";
import { PrefsProvider } from "./app/PrefsContext";
import App from "./App";
import AppErrorBoundary, { reloadOnceForChunk } from "./ui/AppErrorBoundary";

/* a stale tab asking for a chunk that a new deploy removed: reload once instead of going blank */
window.addEventListener("vite:preloadError", (e) => { if (reloadOnceForChunk()) e.preventDefault(); });

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")).render(
  <AppErrorBoundary>
    <I18nProvider>
      <PrefsProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </PrefsProvider>
    </I18nProvider>
  </AppErrorBoundary>
);
