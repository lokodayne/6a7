import React, { useEffect, useState } from "react";
import { useToast } from "../context/ToastContext";

export default function SecurityShield() {
  const { showToast } = useToast();
  const [devtoolsDetected, setDevtoolsDetected] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      const key = String(e.key || "").toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isF12 = key === "f12" || e.keyCode === 123;
      const isDevShortcut = ctrlOrMeta && e.shiftKey && (key === "i" || key === "j" || key === "c" || key === "k");
      const isViewSource = ctrlOrMeta && !e.shiftKey && key === "u";
      const isMacDev = e.metaKey && e.altKey && (key === "i" || key === "j" || key === "c" || key === "u");

      if (isF12 || isDevShortcut || isViewSource || isMacDev) {
        e.preventDefault();
        e.stopPropagation();
        showToast("Tính năng xem mã nguồn / DevTools đã được tắt trên trang 6A7.");
        return false;
      }
      return undefined;
    };

    const onContextMenu = (e) => {
      const target = e.target;
      const isEditable =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (!isEditable) {
        e.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("contextmenu", onContextMenu, true);

    /* Detect docked DevTools: the inner viewport shrinks by > 280px while the outer window
       keeps the same size. Window resizes, zoom, sidebars and device emulation re-baseline
       instead of triggering (prevents false positives for normal visitors). */
    let base = { ow: window.outerWidth, oh: window.outerHeight, iw: window.innerWidth, ih: window.innerHeight };
    let timer = null;
    if (!navigator.webdriver && !import.meta.env.DEV) {
      timer = window.setInterval(() => {
        const ow = window.outerWidth;
        const oh = window.outerHeight;
        const iw = window.innerWidth;
        const ih = window.innerHeight;
        const sameOuter = Math.abs(ow - base.ow) < 8 && Math.abs(oh - base.oh) < 8;
        if (!sameOuter || iw > base.iw || ih > base.ih || ow < 900) {
          base = { ow, oh, iw, ih };
          setDevtoolsDetected(false);
          return;
        }
        setDevtoolsDetected(base.iw - iw > 280 || base.ih - ih > 280);
      }, 1500);
    }

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      if (timer) window.clearInterval(timer);
    };
  }, [showToast]);

  if (!devtoolsDetected) return null;

  return (
    <div className="sec-shield-overlay" role="alertdialog" aria-modal="true">
      <div className="sec-shield-card">
        <h2>🔒 Bảo vệ mã nguồn 6A7</h2>
        <p style={{ marginBottom: 16 }}>
          Vui lòng đóng công cụ nhà phát triển (DevTools) để tiếp tục sử dụng trang lớp 6A7 – THCS Vân Đồn.
        </p>
        <button type="button" className="eco-btn is-primary" onClick={() => setDevtoolsDetected(false)}>
          Đã đóng DevTools — Tiếp tục
        </button>
      </div>
    </div>
  );
}
