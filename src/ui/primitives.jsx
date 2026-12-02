import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useMagnetic, useNow, useTilt } from "./motion";
import { mediaUrl } from "../app/SiteDataContext";
import { sfx } from "../shell/audio";

/* ---------- Buttons ---------- */
export function Button({ variant = "primary", size = "md", icon, iconRight, magnetic = false, loading = false, className = "", children, href, ...rest }) {
  const mref = useMagnetic(0.22);
  const cls = `ui-btn is-${variant} is-${size}${magnetic ? " is-magnetic" : ""}${loading ? " is-loading" : ""} ${className}`;
  const inner = (
    <>
      {loading ? <span className="ui-spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size={size === "sm" ? 14 : 16} /> : null}
      {children && <span className="ui-btn-label">{children}</span>}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 14 : 16} />}
    </>
  );
  const onPointerDown = () => sfx("tap");
  if (href) {
    return (
      <a ref={magnetic ? mref : undefined} href={href} className={cls} onPointerDown={onPointerDown} {...rest}>
        {inner}
      </a>
    );
  }
  return (
    <button ref={magnetic ? mref : undefined} type="button" className={cls} disabled={loading || rest.disabled} aria-busy={loading || undefined} onPointerDown={onPointerDown} {...rest}>
      {inner}
    </button>
  );
}

export function IconButton({ icon, label, className = "", size = 18, ...rest }) {
  return (
    <button type="button" className={`ui-icon-btn ${className}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

/* ---------- Tilt card ---------- */
export function TiltCard({ as: Tag = "div", max = 7, className = "", children, ...rest }) {
  const ref = useTilt(max);
  return (
    <Tag ref={ref} className={`ui-tilt ${className}`} {...rest}>
      {children}
      <span className="ui-tilt-glare" aria-hidden="true" />
    </Tag>
  );
}

/* ---------- Text reveal: splits into words that rise in sequence ---------- */
export function SplitText({ text, as: Tag = "span", className = "", delay = 0, step = 55 }) {
  const words = String(text || "").split(/(\s+)/);
  let i = 0;
  return (
    <Tag className={`ui-split ${className}`} data-reveal="split" aria-label={text}>
      {words.map((w, idx) =>
        /^\s+$/.test(w) ? (
          w
        ) : (
          <span key={idx} className="ui-split-w" aria-hidden="true">
            <span style={{ transitionDelay: `${delay + i++ * step}ms` }}>{w}</span>
          </span>
        )
      )}
    </Tag>
  );
}

export function SectionHead({ kicker, title, subtitle, align = "left", action }) {
  return (
    <div className={`ui-section-head is-${align}`}>
      <div>
        {kicker && (
          <p className="ui-kicker" data-reveal="">
            {kicker}
          </p>
        )}
        {title && <SplitText as="h2" className="ui-h2" text={title} />}
        {subtitle && (
          <p className="ui-sub" data-reveal="" style={{ "--d": "120ms" }}>
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="ui-section-action">{action}</div>}
    </div>
  );
}

export function PageHero({ kicker, title, subtitle, children, art, tone = "sky" }) {
  return (
    <header className={`pg-hero is-${tone}`}>
      <div className="ui-container pg-hero-inner">
        <div className="pg-hero-copy">
          {kicker && (
            <p className="ui-kicker" data-reveal="">
              {kicker}
            </p>
          )}
          <SplitText as="h1" className="ui-h1" text={title} />
          {subtitle && (
            <p className="pg-hero-sub" data-reveal="" style={{ "--d": "160ms" }}>
              {subtitle}
            </p>
          )}
          {children && (
            <div className="pg-hero-actions" data-reveal="" style={{ "--d": "240ms" }}>
              {children}
            </div>
          )}
        </div>
        {art && <div className="pg-hero-art" data-reveal="scale">{art}</div>}
      </div>
    </header>
  );
}

/* ---------- Breadcrumbs ---------- */
export function Breadcrumbs({ items }) {
  return (
    <nav className="ui-crumbs" aria-label="Breadcrumb">
      <ol>
        {items.map((it, i) => (
          <li key={i}>
            {it.href && i < items.length - 1 ? <a href={it.href}>{it.label}</a> : <span aria-current="page">{it.label}</span>}
            {i < items.length - 1 && <Icon name="chevronLeft" size={12} className="ui-crumb-sep" />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- Chips & segmented control ---------- */
export function Chip({ active, children, onClick, icon, count }) {
  return (
    <button type="button" className={`ui-chip${active ? " is-active" : ""}`} aria-pressed={Boolean(active)} onClick={onClick}>
      {icon && <span aria-hidden="true">{icon}</span>}
      {children}
      {count !== undefined && <span className="ui-chip-count">{count}</span>}
    </button>
  );
}

export function Segmented({ value, onChange, options, label }) {
  const wrap = useRef(null);
  const [glider, setGlider] = useState({ x: 0, w: 0 });
  useEffect(() => {
    const el = wrap.current?.querySelector(`[data-val="${CSS.escape(String(value))}"]`);
    if (el) setGlider({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, options.length]);
  return (
    <div className="ui-seg" role="tablist" aria-label={label} ref={wrap}>
      <span className="ui-seg-glider" style={{ transform: `translateX(${glider.x}px)`, width: glider.w }} aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          data-val={o.value}
          aria-selected={value === o.value}
          className={`ui-seg-btn${value === o.value ? " is-active" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={14} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- Avatars ---------- */
const AV_TONES = ["#bfe0ff", "#d9d2ff", "#c8f1e6", "#ffd9e6", "#ffe2c4", "#d6ecff", "#e6e0ff"];
export function Avatar({ name, mediaId, src, size = 44, className = "", ring = false }) {
  const s = String(name || "?").trim();
  const initials = s.split(/\s+/).slice(-2).map((p) => p.charAt(0)).join("").toUpperCase() || "?";
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const url = src || (mediaId ? mediaUrl(mediaId) : "");
  return (
    <span className={`ui-avatar${ring ? " has-ring" : ""} ${className}`} style={{ width: size, height: size, "--av-bg": AV_TONES[h % AV_TONES.length], fontSize: size * 0.38 }}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" width={size} height={size} /> : <span aria-hidden="true">{initials}</span>}
    </span>
  );
}

/* ---------- Loading / empty / error states ---------- */
export function Skeleton({ h = 16, w = "100%", r = 10, className = "" }) {
  return <span className={`ui-skel ${className}`} style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />;
}

export function SkeletonGrid({ count = 6, h = 220 }) {
  return (
    <div className="ui-skel-grid" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} h={h + ((i * 37) % 90)} r={22} />
      ))}
    </div>
  );
}

export function EmptyState({ icon = "✨", title, text, action }) {
  return (
    <div className="ui-empty" data-reveal="scale">
      <div className="ui-empty-art" aria-hidden="true">
        <span className="ui-empty-blob" />
        <span className="ui-empty-icon">{icon}</span>
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div className="ui-empty-action">{action}</div>}
    </div>
  );
}

export function ErrorState({ title, text, onRetry }) {
  const { L } = useI18n();
  return (
    <div className="ui-empty is-error" role="alert">
      <div className="ui-empty-art" aria-hidden="true">
        <span className="ui-empty-blob" />
        <span className="ui-empty-icon">🌧️</span>
      </div>
      <h3>{title || L("Ôi, có chút trục trặc", "Oops, something went wrong")}</h3>
      <p>{text || L("Không tải được dữ liệu. Kiểm tra kết nối mạng rồi thử lại nhé.", "We couldn't load this. Check your connection and try again.")}</p>
      {onRetry && (
        <Button variant="secondary" icon="undo" onClick={onRetry}>
          {L("Thử lại", "Try again")}
        </Button>
      )}
    </div>
  );
}

/* ---------- Modal (focus-trapped, Esc to close, portal) ---------- */
export function Modal({ open, onClose, title, children, size = "md", className = "", labelledBy }) {
  const panel = useRef(null);
  const lastFocus = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    lastFocus.current = document.activeElement;
    document.body.classList.add("is-modal-open");
    const t = window.setTimeout(() => {
      const f = panel.current?.querySelector("[autofocus], input, textarea, select, button:not(.ui-modal-x)");
      (f || panel.current)?.focus();
    }, 30);
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const items = panel.current.querySelectorAll('a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])');
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("is-modal-open");
      lastFocus.current?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="ui-modal-root" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        className={`ui-modal is-${size} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy || (title ? "ui-modal-title" : undefined)}
        tabIndex={-1}
      >
        {title && (
          <header className="ui-modal-head">
            <h2 id="ui-modal-title">{title}</h2>
            <IconButton icon="x" label="Đóng" className="ui-modal-x" onClick={onClose} />
          </header>
        )}
        <div className="ui-modal-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

/* ---------- Confirmation dialogs: const ok = await confirm({...}) ---------- */
const ConfirmCtx = createContext(() => Promise.resolve(false));
export function ConfirmProvider({ children }) {
  const { L } = useI18n();
  const [req, setReq] = useState(null);
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setReq({ ...opts, resolve });
      }),
    []
  );
  const close = (v) => {
    req?.resolve(v);
    setReq(null);
  };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal open={Boolean(req)} onClose={() => close(false)} size="sm" title={req?.title || L("Xác nhận", "Confirm")}>
        <p className="ui-confirm-text">{req?.text}</p>
        <div className="ui-modal-actions">
          <Button variant="ghost" onClick={() => close(false)}>
            {req?.cancelLabel || L("Hủy", "Cancel")}
          </Button>
          <Button variant={req?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
            {req?.confirmLabel || L("Đồng ý", "Confirm")}
          </Button>
        </div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

/* ---------- Form fields with validation messages ---------- */
export function Field({ label, error, hint, children, id, required, counter }) {
  return (
    <div className={`ui-field${error ? " has-error" : ""}`}>
      {label && (
        <label htmlFor={id} className="ui-label">
          {label}
          {required && <span className="ui-req" aria-hidden="true"> *</span>}
          {counter && <span className="ui-counter">{counter}</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="ui-field-error" id={id ? `${id}-err` : undefined} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="ui-field-hint">{hint}</p>
      ) : null}
    </div>
  );
}

/* ---------- Countdown ---------- */
export function useCountdown(targetMs) {
  const now = useNow(1000);
  return useMemo(() => {
    const diff = Math.max(0, targetMs - now);
    return {
      done: diff <= 0,
      d: Math.floor(diff / 86400000),
      h: Math.floor((diff / 3600000) % 24),
      m: Math.floor((diff / 60000) % 60),
      s: Math.floor((diff / 1000) % 60)
    };
  }, [targetMs, now]);
}

export function Countdown({ target, compact = false }) {
  const { L } = useI18n();
  const c = useCountdown(target);
  const cells = [
    [c.d, L("ngày", "days")],
    [c.h, L("giờ", "hrs")],
    [c.m, L("phút", "min")],
    [c.s, L("giây", "sec")]
  ];
  return (
    <div className={`ui-countdown${compact ? " is-compact" : ""}`} role="timer" aria-live="off">
      {cells.map(([v, l], i) => (
        <div key={i} className="ui-cd-cell">
          <span className="ui-cd-num" key={v}>
            {String(v).padStart(2, "0")}
          </span>
          <span className="ui-cd-label">{l}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- Reactions bar ---------- */
export const REACTIONS = ["❤️", "😂", "😮", "🥹", "🔥", "👏"];
export function ReactionBar({ reactions = {}, userId, onReact, compact = false }) {
  return (
    <div className={`ui-reactions${compact ? " is-compact" : ""}`} role="group" aria-label="Reactions">
      {REACTIONS.map((e) => {
        const list = Array.isArray(reactions[e]) ? reactions[e] : [];
        const mine = userId && list.includes(userId);
        if (compact && !list.length) return null;
        return (
          <button key={e} type="button" className={`ui-react${mine ? " is-mine" : ""}`} aria-pressed={Boolean(mine)} onClick={() => onReact(e)}>
            <span className="ui-react-e">{e}</span>
            {list.length > 0 && <span className="ui-react-n">{list.length}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Misc formatting ---------- */
export function formatDate(iso, lang = "vi", opts = { day: "numeric", month: "long", year: "numeric" }) {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", opts);
}

export function timeAgo(iso, lang = "vi") {
  const diff = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(diff)) return "";
  const rtf = new Intl.RelativeTimeFormat(lang === "en" ? "en" : "vi", { numeric: "auto" });
  const units = [
    [60, "second"],
    [3600, "minute", 60],
    [86400, "hour", 3600],
    [604800, "day", 86400],
    [2629800, "week", 604800],
    [31557600, "month", 2629800],
    [Infinity, "year", 31557600]
  ];
  for (const [limit, unit, div = 1] of units) if (Math.abs(diff) < limit) return rtf.format(-Math.round(diff / div), unit);
  return "";
}
