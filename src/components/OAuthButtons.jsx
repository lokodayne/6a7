import React, { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";

/* Google / Zalo sign-in. The server signs a state that carries a random nonce; after the
   provider redirects back, the nonce redeems a session. The tab (or installed app) that
   started the sign-in also polls with the same nonce, so it signs in even when the
   provider page came back in a different browser window. */

const PENDING_KEY = "6a7_oauth_pending";

const randomNonce = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function startOAuth(provider, mode = "login") {
  const nonce = randomNonce();
  const data = await apiRequest("/api/auth/oauth/start", { method: "POST", body: { provider, mode, nonce }, ...(mode === "login" ? { token: "" } : {}) });
  localStorage.setItem(PENDING_KEY, JSON.stringify({ nonce: data.nonce || nonce, at: Date.now(), mode, provider }));
  window.location.href = data.url;
}

export function readPendingOAuth() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    if (p && Date.now() - p.at < 6 * 60000) return p;
  } catch {}
  localStorage.removeItem(PENDING_KEY);
  return null;
}
export const clearPendingOAuth = () => localStorage.removeItem(PENDING_KEY);

export async function redeemOAuth(nonce) {
  try {
    return await apiRequest("/api/auth/oauth/redeem", { method: "POST", body: { nonce }, token: "" });
  } catch {
    return null;
  }
}

/* ---------- logos ---------- */
const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);
const ZaloLogo = () => (
  <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
    <rect width="48" height="48" rx="12" fill="#0068FF" />
    <path fill="#fff" d="M24 10c-9.4 0-17 6.2-17 13.9 0 4.4 2.5 8.3 6.4 10.9l-1.2 4.6c-.1.5.4.9.9.6l5.4-3.1c1.8.5 3.6.7 5.5.7 9.4 0 17-6.2 17-13.9S33.4 10 24 10z" />
    <text x="24" y="28.5" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="900" fontSize="10.5" fill="#0068FF">Zalo</text>
  </svg>
);

function Burst({ seed }) {
  if (!seed) return null;
  return (
    <span className="oa-burst" key={seed} aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} style={{ "--a": `${i * 36}deg`, "--d": `${(i % 3) * 40}ms` }} />
      ))}
    </span>
  );
}

export function OAuthButton({ provider, mode = "login", label, onError, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [burst, setBurst] = useState(0);
  const ref = useRef(null);
  const name = provider === "google" ? "Google" : "Zalo";
  const go = async (e) => {
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty("--rx", `${e.clientX - r.left}px`);
    ref.current.style.setProperty("--ry", `${e.clientY - r.top}px`);
    setBurst(Date.now());
    if (busy) return;
    setBusy(true);
    try {
      await startOAuth(provider, mode);
    } catch (err) {
      setBusy(false);
      onError?.(err.message || `Không mở được đăng nhập ${name}.`);
    }
  };
  return (
    <button
      ref={ref}
      type="button"
      className={`oa-btn is-${provider}${busy ? " is-busy" : ""}${compact ? " is-compact" : ""}`}
      onClick={go}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
      }}
    >
      <span className="oa-glow" aria-hidden="true" />
      <span className="oa-logo">{provider === "google" ? <GoogleLogo /> : <ZaloLogo />}</span>
      <span className="oa-label">{busy ? "Đang mở…" : label || `Tiếp tục với ${name}`}</span>
      <span className="oa-shine" aria-hidden="true" />
      {burst > 0 && <span className="oa-ripple" key={burst} aria-hidden="true" />}
      <Burst seed={burst} />
    </button>
  );
}

/* Zalo sign-in is hidden: Zalo only gives account info to servers inside Vietnam and the
   web runs in Singapore. Turn back on (here + ZALO_ENABLED=1 on the server) once a Vietnam relay exists. */
export const ZALO_ON = false;

export function OAuthRow({ onError, mode = "login" }) {
  return (
    <div className="oa-row">
      <OAuthButton provider="google" mode={mode} onError={onError} />
      {ZALO_ON && <OAuthButton provider="zalo" mode={mode} onError={onError} />}
    </div>
  );
}

export function OrDivider({ text = "hoặc" }) {
  return (
    <div className="oa-or" role="separator">
      <span>{text}</span>
    </div>
  );
}

/* Watches for a finished sign-in: ?oauth=… in the URL, or a pending one started here. */
export function useOAuthReturn(onDone, onError) {
  const cb = useRef({ onDone, onError });
  cb.current = { onDone, onError };
  useEffect(() => {
    const url = new URL(window.location.href);
    const err = url.searchParams.get("oauth_error");
    const nonce = url.searchParams.get("oauth");
    if (err || nonce) {
      url.searchParams.delete("oauth_error");
      url.searchParams.delete("oauth");
      window.history.replaceState(null, "", url.pathname + (url.search || "") + url.hash);
    }
    if (err) {
      clearPendingOAuth();
      cb.current.onError?.(err);
    }
    let stopped = false;
    const finish = (data) => {
      if (stopped || !data || (!data.token && !data.need2fa)) return false;
      stopped = true;
      clearPendingOAuth();
      cb.current.onDone?.(data);
      return true;
    };
    if (nonce) redeemOAuth(nonce).then((d) => finish(d) || cb.current.onError?.("Phiên đăng nhập đã hết hạn, thử lại nhé."));
    let timer = null;
    const poll = async () => {
      const p = readPendingOAuth();
      if (!p || stopped || document.hidden) return;
      finish(await redeemOAuth(p.nonce));
    };
    if (!nonce) {
      /* the installed app may resume (not reload) after the provider page closes */
      timer = window.setInterval(poll, 2500);
      document.addEventListener("visibilitychange", poll);
    }
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);
}
