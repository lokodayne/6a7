import React, { useCallback, useEffect, useRef, useState } from "react";
import Icon from "../Icons";

/* Full-screen viewer for images sent in chat: close (✕ / Esc / tap backdrop),
   zoom with buttons, mouse wheel, double-click/double-tap or pinch, drag to pan. */

const MIN = 1;
const MAX = 5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function openChatImage(src, name) {
  window.dispatchEvent(new CustomEvent("cx-open-image", { detail: { src, name } }));
}

export default function ImageViewer() {
  const [img, setImg] = useState(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef(0);

  const close = useCallback(() => setImg(null), []);
  const reset = useCallback(() => setView({ s: 1, x: 0, y: 0 }), []);
  const zoomBy = useCallback((f) => setView((v) => {
    const s = clamp(v.s * f, MIN, MAX);
    return s === 1 ? { s: 1, x: 0, y: 0 } : { s, x: v.x * (s / v.s), y: v.y * (s / v.s) };
  }), []);

  useEffect(() => {
    const onOpen = (e) => {
      setImg(e.detail);
      setView({ s: 1, x: 0, y: 0 });
    };
    window.addEventListener("cx-open-image", onOpen);
    return () => window.removeEventListener("cx-open-image", onOpen);
  }, []);

  useEffect(() => {
    if (!img) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") close();
      else if (e.key === "+" || e.key === "=") zoomBy(1.4);
      else if (e.key === "-") zoomBy(1 / 1.4);
      else if (e.key === "0") reset();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [img, close, zoomBy, reset]);

  if (!img) return null;

  const onWheel = (e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      gesture.current = { type: "pinch", dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), start: view };
    } else {
      gesture.current = { type: "pan", x: e.clientX, y: e.clientY, start: view };
      const now = Date.now();
      if (now - lastTap.current < 280) {
        setView((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }));
        gesture.current = null;
      }
      lastTap.current = now;
    }
  };

  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.type === "pinch") {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const s = clamp(g.start.s * (d / g.dist), MIN, MAX);
      setView(s === 1 ? { s: 1, x: 0, y: 0 } : { ...g.start, s });
    } else if (g.start.s > 1) {
      setView({ ...g.start, x: g.start.x + (e.clientX - g.x), y: g.start.y + (e.clientY - g.y) });
    }
  };

  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else if (pointers.current.size === 1) {
      const [p] = [...pointers.current.values()];
      gesture.current = { type: "pan", x: p.x, y: p.y, start: view };
    }
  };

  return (
    <div className="cx-viewer" role="dialog" aria-modal="true" aria-label="Xem ảnh" onClick={(e) => e.target === e.currentTarget && view.s === 1 && close()}>
      <div className="cx-viewer-bar">
        <span className="cx-viewer-name">{img.name || "Ảnh"}</span>
        <div className="cx-viewer-tools">
          <button type="button" onClick={() => zoomBy(1 / 1.4)} disabled={view.s <= MIN} aria-label="Thu nhỏ">−</button>
          <button type="button" className="cx-viewer-pct" onClick={reset} aria-label="Về kích thước gốc">{Math.round(view.s * 100)}%</button>
          <button type="button" onClick={() => zoomBy(1.4)} disabled={view.s >= MAX} aria-label="Phóng to">+</button>
          <a href={img.src} download={img.name || "anh-6a7"} aria-label="Tải ảnh"><Icon name="download" size={16} /></a>
          <button type="button" className="cx-viewer-close" onClick={close} aria-label="Đóng"><Icon name="x" size={18} /></button>
        </div>
      </div>
      <div
        className={`cx-viewer-stage${view.s > 1 ? " is-zoomed" : ""}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={(e) => e.target === e.currentTarget && view.s === 1 && close()}
      >
        <img
          src={img.src}
          alt={img.name || ""}
          draggable={false}
          style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.s})` }}
        />
      </div>
      <p className="cx-viewer-hint">Chạm 2 lần hoặc cuộn để phóng to · Esc để đóng</p>
    </div>
  );
}
