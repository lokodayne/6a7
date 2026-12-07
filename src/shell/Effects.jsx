import React, { Suspense, lazy, useEffect, useRef } from "react";
import { usePrefs } from "../app/PrefsContext";

/* decorative only: if its chunk fails to load, show nothing instead of breaking the page */
const Background3D = lazy(() => import("../components/Background3D").catch(() => ({ default: () => null })));

/* Custom cursor disabled per user preference — always keep native OS cursor */
export function CursorFX() {
  useEffect(() => {
    document.documentElement.classList.remove("has-cursor", "cursor-out");
  }, []);
  return null;
}

/* Floating particles: ~30 soft dots, 30fps cap, pauses when hidden or off-screen tab. */
function Particles() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    const count = window.innerWidth < 760 ? 14 : 30;
    const parts = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 2.2,
      vx: (Math.random() - 0.5) * 0.00012,
      vy: -0.00006 - Math.random() * 0.00016,
      a: 0.25 + Math.random() * 0.5,
      p: Math.random() * Math.PI * 2
    }));
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const color = () => getComputedStyle(document.documentElement).getPropertyValue("--particle").trim() || "120,170,255";
    let rgb = color();
    const obs = new MutationObserver(() => (rgb = color()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || now - last < 33) return;
      const dt = Math.min(64, now - last);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.p += 0.0012 * dt;
        if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        if (p.x < -0.02) p.x = 1.02;
        if (p.x > 1.02) p.x = -0.02;
        const alpha = p.a * (0.6 + 0.4 * Math.sin(p.p));
        ctx.beginPath();
        ctx.fillStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
        ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      obs.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} className="fx-particles" aria-hidden="true" />;
}

/* Background stack: animated gradient mesh + morphing blobs (CSS), particles, and
   on the home page (desktop, full effects) the existing Three.js floating objects. */
export function BackgroundFX({ section }) {
  const { prefs, fxOn, isMobile } = usePrefs();
  return (
    <div className={`fx-bg${section ? ` is-${section}` : ""}`} aria-hidden="true">
      <div className="fx-mesh" />
      <div className="fx-blob fx-blob-a" />
      <div className="fx-blob fx-blob-b" />
      <div className="fx-blob fx-blob-c" />
      <div className="fx-grain" />
      {fxOn && prefs.particles && <Particles />}
      {fxOn && !isMobile && section === "home" && (
        <Suspense fallback={null}>
          <Background3D animated />
        </Suspense>
      )}
    </div>
  );
}
