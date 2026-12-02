import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const PREFS_KEY = "class6a7_prefs_v2";

export const ACCENTS = {
  sky: { label: ["Xanh trời", "Sky"], color: "#2f9bf0" },
  lavender: { label: ["Oải hương", "Lavender"], color: "#8b7cf6" },
  mint: { label: ["Bạc hà", "Mint"], color: "#1fb59b" },
  rose: { label: ["Hồng", "Rose"], color: "#e8679a" },
  sunset: { label: ["Hoàng hôn", "Sunset"], color: "#ef8a3a" }
};

export const DEFAULT_PREFS = {
  theme: "light", // light | dark (strictly light by default)
  accent: "sky",
  fontScale: 1, // 0.9 | 1 | 1.1 | 1.2
  motion: "system", // system | reduce | full
  effects: "auto", // auto | full | lite
  sound: false,
  cursor: false,
  particles: true,
  contrast: false,
  underlineLinks: false
};

function normalizePrefs(raw) {
  const merged = { ...DEFAULT_PREFS, ...(raw || {}) };
  if (merged.theme !== "dark") merged.theme = "light";
  merged.cursor = false;
  return merged;
}

function loadPrefs() {
  try {
    return normalizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/* Heuristic for weak devices: few cores, little memory, data saver, or slow network */
function detectLowEnd() {
  const n = navigator;
  const cores = n.hardwareConcurrency || 8;
  const mem = n.deviceMemory || 8;
  const conn = n.connection || {};
  return cores <= 4 || mem <= 4 || conn.saveData === true || /2g/.test(conn.effectiveType || "");
}

const PrefsContext = createContext(null);

export function PrefsProvider({ children }) {
  const [prefs, setPrefs] = useState(loadPrefs);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [systemReduce, setSystemReduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const lowEnd = useMemo(detectLowEnd, []);
  const finePointer = useMemo(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches, []);
  const syncRef = useRef(null);

  useEffect(() => {
    const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const a = (e) => setSystemDark(e.matches);
    const b = (e) => setSystemReduce(e.matches);
    mqDark.addEventListener("change", a);
    mqMotion.addEventListener("change", b);
    return () => {
      mqDark.removeEventListener("change", a);
      mqMotion.removeEventListener("change", b);
    };
  }, []);

  const isDark = prefs.theme === "dark";
  const reducedMotion = prefs.motion === "reduce" || (prefs.motion === "system" && systemReduce);
  const lite = prefs.effects === "lite" || (prefs.effects === "auto" && (lowEnd || reducedMotion));
  const isMobile = !finePointer;

  /* Apply to <html> so plain CSS can react */
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = isDark ? "dark" : "light";
    root.dataset.accent = prefs.accent;
    root.style.fontSize = `${Math.round(16 * (Number(prefs.fontScale) || 1))}px`;
    root.classList.toggle("reduce-motion", reducedMotion);
    root.classList.toggle("fx-lite", lite);
    root.classList.toggle("hc", Boolean(prefs.contrast));
    root.classList.toggle("u-links", Boolean(prefs.underlineLinks));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isDark ? "#070f22" : "#f5f9ff");
  }, [isDark, prefs.accent, prefs.fontScale, reducedMotion, lite, prefs.contrast, prefs.underlineLinks]);

  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    if (syncRef.current) syncRef.current(prefs);
  }, [prefs]);

  const setPref = useCallback((key, value) => setPrefs((p) => normalizePrefs({ ...p, [key]: value })), []);
  const resetPrefs = useCallback(() => setPrefs({ ...DEFAULT_PREFS }), []);
  const replacePrefs = useCallback((next) => setPrefs(normalizePrefs(next)), []);
  const registerSync = useCallback((fn) => {
    syncRef.current = fn;
  }, []);

  const value = useMemo(
    () => ({
      prefs,
      setPref,
      resetPrefs,
      replacePrefs,
      registerSync,
      isDark,
      reducedMotion,
      lite,
      lowEnd,
      isMobile,
      finePointer,
      fxOn: !lite && !reducedMotion
    }),
    [prefs, setPref, resetPrefs, replacePrefs, registerSync, isDark, reducedMotion, lite, lowEnd, isMobile, finePointer]
  );
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs() {
  return useContext(PrefsContext);
}
