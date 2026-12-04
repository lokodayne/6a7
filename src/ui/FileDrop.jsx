// Lucian UX/UI Prompt #432 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#432
import React, { useEffect, useRef, useState } from "react";

/* Drop zone: border comes alive on drag, the file drops in, a ring fills, a green check pops.
   onFile(file) is called once the file passes the size check. */
const COL = { pdf: "#E5484D", png: "#8E4EC6", jpg: "#0090FF", jpeg: "#0090FF", gif: "#0090FF", webp: "#0090FF", html: "#E8590C", htm: "#E8590C", json: "#2F9E44", doc: "#2B63D9", docx: "#2B63D9", zip: "#C27A12" };
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const size = (b) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))}KB` : `${(b / 1048576).toFixed(1)}MB`);

export default function FileDrop({ accept, maxBytes = 10 * 1048576, title = "Thả tệp vào đây", hint, chosen, onFile, id, label = "Tải tệp lên" }) {
  const root = useRef(null);
  const ring = useRef(null);
  const file = useRef(null);
  const [cls, setCls] = useState("");
  const [drag, setDrag] = useState(false);
  const [cur, setCur] = useState(null); /* { name, ext, color, pct, note } */
  const [live, setLive] = useState("");
  const busy = useRef(false);
  const depth = useRef(0);
  const timers = useRef([]);
  const raf = useRef(0);
  useEffect(() => () => { timers.current.forEach(clearTimeout); cancelAnimationFrame(raf.current); }, []);
  const later = (fn, ms) => timers.current.push(setTimeout(() => root.current && fn(), ms));

  const upload = (f) => {
    if (busy.current || !f) return;
    busy.current = true;
    const ext = ((/\.([a-z0-9]+)$/i.exec(f.name) || [])[1] || "file").toLowerCase();
    const tooBig = f.size > maxBytes;
    const rm = reduced();
    setCur({ name: f.name, ext: ext.slice(0, 4).toUpperCase(), color: COL[ext] || "#6B7280", pct: 0, note: "" });
    setCls("is-up");
    if (ring.current) ring.current.style.strokeDashoffset = "289";
    if (!tooBig) onFile?.(f);
    const t0 = performance.now() + (rm ? 0 : 450);
    const dur = rm ? 300 : 1500;
    cancelAnimationFrame(raf.current);
    const step = (now) => {
      if (!root.current) return;
      const k = Math.max(0, Math.min(1, (now - t0) / dur));
      let e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      if (tooBig) e = Math.min(e, 0.18);
      if (ring.current) ring.current.style.strokeDashoffset = (289 * (1 - e)).toFixed(1);
      if (k < 1) {
        setCur((c) => c && { ...c, pct: Math.round(e * 100) });
        raf.current = requestAnimationFrame(step);
        return;
      }
      if (tooBig) {
        setCls("is-up is-err");
        setCur((c) => c && { ...c, note: `Quá ${size(maxBytes)}` });
        setLive(`${f.name}: quá ${size(maxBytes)}`);
      } else {
        setCls("is-up is-done");
        setCur((c) => c && { ...c, note: size(f.size) });
        setLive(`Đã tải ${f.name}`);
      }
      later(() => {
        setCls((c) => `${c} is-out`);
        later(() => { setCls(""); busy.current = false; }, 350);
      }, rm ? 900 : 1700);
    };
    raf.current = requestAnimationFrame(step);
  };

  return (
    <div ref={root} className={`ux u432 ${cls}${drag ? " is-drag" : ""}${chosen ? " has-file" : ""}`}>
      <div
        className="u432-dz"
        id={id}
        tabIndex={0}
        role="button"
        aria-label={chosen ? `${label}: ${chosen.name}` : label}
        onClick={(e) => { if (!busy.current && e.target !== file.current) file.current?.click(); }}
        onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !busy.current) { e.preventDefault(); file.current?.click(); } }}
        onDragEnter={(e) => { e.preventDefault(); depth.current += 1; if (!busy.current) setDrag(true); }}
        onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"; }}
        onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); depth.current = 0; setDrag(false); const f = e.dataTransfer?.files?.[0]; if (f) upload(f); }}
      >
        <div className="u432-idle">
          <span className="u432-ar" aria-hidden="true">
            {chosen ? (
              <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            ) : (
              <svg viewBox="0 0 24 24"><path d="M12 16V5M7 9.5 12 4.5l5 5" /><path d="M5 15v2.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V15" /></svg>
            )}
          </span>
          <b>{chosen ? chosen.name : title}</b>
          <b aria-hidden="true">Thả ra để tải lên</b>
          <small>
            {chosen ? <>{chosen.meta} · </> : "hoặc "}
            <button type="button" className="u432-br" tabIndex={-1}>{chosen ? "đổi tệp" : "chọn tệp"}</button>
            {hint ? ` · ${hint}` : ` · tối đa ${size(maxBytes)}`}
          </small>
        </div>
        <div className="u432-up" aria-hidden="true">
          <div className="u432-st">
            <svg className="u432-ring" viewBox="0 0 100 100"><circle className="tk" cx="50" cy="50" r="46" /><circle ref={ring} className="pg" cx="50" cy="50" r="46" /></svg>
            <svg className="u432-doc" viewBox="0 0 50 62">
              <path className="pp" d="M6 1h26l15 15v39a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6z" />
              <path className="fd" d="M32 1v10a5 5 0 0 0 5 5h10z" />
              <rect className="ln" x="9" y="22" width="24" height="3" rx="1.5" />
              <rect className="ln" x="9" y="29" width="30" height="3" rx="1.5" />
              <rect className="tg" x="-4" y="40" width="28" height="14" rx="3.5" style={{ "--c": cur?.color }} />
              <text x="10" y="50" textAnchor="middle">{cur?.ext || "FILE"}</text>
            </svg>
            <span className="u432-ok"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
          </div>
          <p className="u432-nm">{cur?.name} <small>· {cur?.note || `${cur?.pct || 0}%`}</small></p>
        </div>
        <input ref={file} className="u432-file" type="file" accept={accept} tabIndex={-1} aria-hidden="true" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <p className="ux-live" role="status">{live}</p>
    </div>
  );
}
