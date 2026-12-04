import { useEffect, useState } from "react";

/* Tiny History-API router with View Transitions + global <a> interception.
   Routes are plain paths; pages read params from route.parts / route.query. */

export const SPA_SECTIONS = [
  "chat", "dashboard", "about", "members", "memories", "albums", "events",
  "timeline", "guestbook", "games", "yearbook", "settings", "admin", "offline", "download"
];

export function isSpaPath(pathname) {
  const p = String(pathname || "/").toLowerCase();
  if (p === "/") return true;
  return SPA_SECTIONS.includes(p.replace(/^\/+/, "").split("/")[0]);
}

function readRoute() {
  const { pathname, search, hash } = window.location;
  const parts = pathname.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  return {
    path: pathname,
    section: (parts[0] || "home").toLowerCase(),
    parts,
    param: parts[1] || "",
    query: Object.fromEntries(new URLSearchParams(search)),
    hash: hash.replace(/^#/, ""),
    key: pathname + search
  };
}

const listeners = new Set();
let current = typeof window !== "undefined" ? readRoute() : null;

function emit() {
  current = readRoute();
  listeners.forEach((fn) => fn(current));
}

function prefersReducedMotion() {
  return document.documentElement.classList.contains("reduce-motion");
}

export function navigate(to, { replace = false, keepScroll = false } = {}) {
  const url = new URL(to, window.location.origin);
  const next = url.pathname + url.search + url.hash;
  const sameSection = url.pathname === window.location.pathname;
  const apply = () => {
    if (replace) window.history.replaceState({}, "", next);
    else if (next !== window.location.pathname + window.location.search + window.location.hash) window.history.pushState({}, "", next);
    emit();
    if (url.hash) {
      window.requestAnimationFrame(() => document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: "smooth" }));
    } else if (!keepScroll && !sameSection) {
      window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    }
  };
  if (!sameSection && document.startViewTransition && !prefersReducedMotion() && !document.hidden) {
    document.startViewTransition(apply);
  } else {
    apply();
  }
}

export function setQuery(patch, { replace = true } = {}) {
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (v === "" || v === null || v === undefined || v === false) params.delete(k);
    else params.set(k, String(v));
  }
  const qs = params.toString();
  navigate(window.location.pathname + (qs ? `?${qs}` : ""), { replace, keepScroll: true });
}

export function useRoute() {
  const [route, setRoute] = useState(current || readRoute());
  useEffect(() => {
    listeners.add(setRoute);
    return () => listeners.delete(setRoute);
  }, []);
  return route;
}

let installed = false;
export function installLinkInterceptor() {
  if (installed) return;
  installed = true;
  window.addEventListener("popstate", emit);
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("download") || a.dataset.native !== undefined) return;
    const url = new URL(a.href, window.location.origin);
    if (url.origin !== window.location.origin || !isSpaPath(url.pathname)) return;
    if (url.pathname === window.location.pathname && url.hash && !url.search) return; // in-page anchor
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  });
}
