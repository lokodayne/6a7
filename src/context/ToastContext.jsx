// Lucian UX/UI Prompt #435 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#435
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

const ToastContext = createContext({ showToast: () => {} });

/* Stacked toasts (deck of up to three; hover/focus fans them out and pauses the timers,
   swipe sideways or press × to dismiss, an action turns the toast into its "done" state).
   API unchanged: showToast("text") or showToast("text", { type, duration, action: { label, onClick, doneText } }) */
const H = 56;
const GAP = 8;
const MAX = 3;
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function Toaster({ items, onGone }) {
  const rg = useRef(null);
  const els = useRef(new Map());
  const meta = useRef(new Map()); /* id -> { left, t0, tm, dx, v, gone } */
  const [open, setOpenState] = useState(false);
  const openRef = useRef(false);
  const leaveT = useRef(0);
  const [, force] = useState(0);

  const live = () => items.filter((t) => !meta.current.get(t.id)?.gone);

  const layout = useCallback(() => {
    const list = live();
    const n = list.length;
    let acc = 0;
    for (let k = n - 1; k >= 0; k--) {
      const t = list[k];
      const el = els.current.get(t.id);
      if (!el) continue;
      const i = n - 1 - k;
      const h = el.offsetHeight || H;
      const y = openRef.current ? -acc : -i * 11;
      const s = openRef.current ? 1 : 1 - i * 0.055;
      el.style.setProperty("--y", `${y}px`);
      el.style.setProperty("--s", s.toFixed(3));
      el.style.setProperty("--o", i < MAX ? "1" : "0");
      el.style.zIndex = String(20 - i);
      el.classList.toggle("is-back", !openRef.current && i > 0);
      acc += h + GAP;
    }
    if (rg.current) {
      const top = list.length ? els.current.get(list[list.length - 1].id)?.offsetHeight || H : H;
      rg.current.style.height = `${openRef.current && n > 1 ? acc - GAP : top + 20}px`;
    }
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  const dismiss = useCallback((id, dir, quiet) => {
    const m = meta.current.get(id);
    const el = els.current.get(id);
    if (!m || m.gone) return;
    m.gone = true;
    clearTimeout(m.tm);
    const done = () => {
      meta.current.delete(id);
      onGone(id);
    };
    if (!el) return done();
    if (el.contains(document.activeElement)) {
      const other = items.filter((t) => t.id !== id && !meta.current.get(t.id)?.gone).pop();
      const target = other && els.current.get(other.id)?.querySelector(".u435-x");
      if (target) target.focus({ preventScroll: true });
      else document.activeElement.blur?.();
    }
    el.style.pointerEvents = "none";
    layout();
    if (reduced() || !el.animate) return done();
    const y = el.style.getPropertyValue("--y") || "0px";
    const s = Number(el.style.getPropertyValue("--s") || 1);
    if (dir) {
      const v = Math.max(1.2, Math.abs(m.v || 0));
      const dist = 380;
      const dur = Math.max(160, Math.min(320, dist / v));
      el.classList.add("is-drag");
      el.animate(
        [
          { transform: `translate3d(${m.dx || 0}px,${y},0) scale(${s})`, opacity: 1 },
          { transform: `translate3d(${dir * dist}px,${y},0) scale(${s}) rotate(${dir * 6}deg)`, opacity: 0 }
        ],
        { duration: dur, easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" }
      ).onfinish = done;
    } else {
      el.animate(
        [{ opacity: quiet ? 0 : 1 }, { transform: `translate3d(0,calc(${y} + 14px),0) scale(${s * 0.94})`, opacity: 0 }],
        { duration: 260, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" }
      ).onfinish = done;
    }
  }, [items, layout, onGone]);

  const timer = useCallback((id) => {
    const m = meta.current.get(id);
    if (!m || m.gone) return;
    clearTimeout(m.tm);
    m.t0 = Date.now();
    if (!openRef.current) m.tm = setTimeout(() => dismiss(id), m.left);
  }, [dismiss]);

  const bar = useCallback((id, ms) => {
    const m = meta.current.get(id);
    const el = els.current.get(id);
    if (!m || !el) return;
    const pb = el.querySelector(".u435-pb");
    pb.innerHTML = "";
    const i = document.createElement("i");
    i.style.animationDuration = `${ms}ms`;
    pb.appendChild(i);
    m.left = ms;
    timer(id);
  }, [timer]);

  /* new toasts: enter animation, timers, keep at most MAX visible */
  useLayoutEffect(() => {
    let added = false;
    for (const t of items) {
      if (meta.current.has(t.id)) continue;
      meta.current.set(t.id, { left: t.duration, t0: Date.now(), tm: 0, gone: false });
      const el = els.current.get(t.id);
      added = true;
      if (el && !reduced()) {
        el.classList.add("is-in");
        el.style.setProperty("--y", "84px");
        el.style.setProperty("--s", ".9");
        el.style.setProperty("--o", "0");
        el.style.transition = "none";
        void el.offsetWidth;
        el.style.transition = "";
      }
      bar(t.id, t.duration);
    }
    if (added) {
      const l = live();
      if (l.length > MAX) dismiss(l[0].id, 0, true);
    }
    layout();
  });

  useEffect(() => () => meta.current.forEach((m) => clearTimeout(m.tm)), []);

  const setOpen = useCallback((v) => {
    if (openRef.current === v) return;
    openRef.current = v;
    setOpenState(v);
    meta.current.forEach((m, id) => {
      if (m.gone) return;
      if (v) {
        clearTimeout(m.tm);
        m.left = Math.max(500, m.left - (Date.now() - m.t0));
      } else timer(id);
    });
    layout();
  }, [layout, timer]);

  const runAction = (t) => {
    const m = meta.current.get(t.id);
    if (!m || m.undone) return;
    m.undone = true;
    try { t.action.onClick(); } catch {}
    const el = els.current.get(t.id);
    if (el) {
      el.classList.add("is-undo");
      const bs = el.querySelectorAll(".u435-tx b");
      bs[0]?.setAttribute("aria-hidden", "true");
      bs[1]?.removeAttribute("aria-hidden");
      el.querySelector(".u435-x")?.focus({ preventScroll: true });
    }
    bar(t.id, 2000);
    force((n) => n + 1);
  };

  /* drag state lives in meta so a re-render mid-swipe keeps it */
  const swipeHandlers = (t) => {
    const end = (e) => {
      const m = meta.current.get(t.id);
      if (!m || !m.on) return;
      m.on = false;
      const a = m.last[0];
      const b = m.last[m.last.length - 1];
      m.v = b && a && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
      const el = e.currentTarget;
      el.style.opacity = "";
      if (Math.abs(m.dx) > 80 || Math.abs(m.v) > 0.6) {
        dismiss(t.id, (Math.abs(m.v) > 0.6 ? m.v : m.dx) > 0 ? 1 : -1);
        return;
      }
      el.classList.remove("is-drag");
      el.style.setProperty("--x", "0px");
      m.dx = 0;
    };
    return {
      onPointerDown: (e) => {
        const m = meta.current.get(t.id);
        if (e.button !== 0 || e.target.closest("button") || !m || m.gone) return;
        Object.assign(m, { on: true, x0: e.clientX, dx: 0, v: 0, last: [[e.clientX, e.timeStamp]] });
        e.currentTarget.classList.add("is-drag");
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
      },
      onPointerMove: (e) => {
        const m = meta.current.get(t.id);
        if (!m || !m.on) return;
        m.dx = e.clientX - m.x0;
        m.last.push([e.clientX, e.timeStamp]);
        if (m.last.length > 5) m.last.shift();
        e.currentTarget.style.setProperty("--x", `${m.dx.toFixed(1)}px`);
        e.currentTarget.style.opacity = String(Math.max(0.35, 1 - Math.abs(m.dx) / 320));
      },
      onPointerUp: end,
      onPointerCancel: end
    };
  };

  return (
    <div className="ux u435">
      <section
        ref={rg}
        className={`u435-rg${open ? " is-paused" : ""}${items.length ? " has-toasts" : ""}`}
        aria-label="Thông báo"
        onPointerEnter={() => { clearTimeout(leaveT.current); setOpen(true); }}
        onPointerLeave={() => {
          clearTimeout(leaveT.current);
          leaveT.current = setTimeout(() => { if (!rg.current?.contains(document.activeElement)) setOpen(false); }, 120);
        }}
        onFocus={() => setOpen(true)}
        onBlur={(e) => { if (!rg.current?.contains(e.relatedTarget)) setOpen(false); }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          const el = e.target.closest(".u435-t");
          const t = el && items.find((x) => els.current.get(x.id) === el);
          if (t) { e.preventDefault(); e.stopPropagation(); dismiss(t.id); }
        }}
      >
        {items.map((t) => (
          <div
            key={t.id}
            ref={(el) => { if (el) els.current.set(t.id, el); else els.current.delete(t.id); }}
            className={`u435-t is-${t.type}`}
            role={t.type === "error" ? "alert" : "status"}
            {...swipeHandlers(t)}
          >
            <span className="u435-ic" aria-hidden="true">
              <span className="ok">
                <svg viewBox="0 0 24 24">{t.type === "error" ? <path d="M12 6.5v7M12 17.5v.01" /> : t.type === "info" ? <path d="M12 11v6M12 7.2v.01" /> : <path d="m6 12.5 4 4 8-9" />}</svg>
              </span>
              <span className="bk"><svg viewBox="0 0 24 24"><path d="M9 14 4.5 9.5 9 5" /><path d="M4.5 9.5h9a5.5 5.5 0 0 1 0 11H11" /></svg></span>
            </span>
            <span className="u435-tx"><b>{t.text}</b><b aria-hidden="true">{t.action ? t.action.doneText || (/hoàn tác|undo/i.test(t.action.label) ? "Đã hoàn tác" : `✓ ${t.action.label}`) : ""}</b></span>
            {t.action && <button type="button" className="u435-un" onClick={() => runAction(t)}>{t.action.label}</button>}
            <button type="button" className="u435-x" aria-label="Đóng thông báo" onClick={() => dismiss(t.id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
            <span className="u435-pb" aria-hidden="true" />
          </div>
        ))}
      </section>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);

  const showToast = useCallback((msg, opts = {}) => {
    const text = String(msg || "");
    if (!text) return;
    const id = ++seq.current;
    const guessed = /lỗi|thất bại|không|sai|error|failed|invalid|bị khóa|cấm/i.test(text) ? "error" : /^đã|thành công|✅|xong|saved|success/i.test(text) ? "success" : "info";
    const type = opts.type === "success" || opts.type === "error" || opts.type === "info" ? opts.type : guessed;
    const duration = opts.duration || (type === "error" ? 5200 : 4500);
    setToasts((list) => [...list.slice(-8), { id, text, type, action: opts.action || null, duration }]);
  }, []);
  const onGone = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toaster items={toasts} onGone={onGone} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
