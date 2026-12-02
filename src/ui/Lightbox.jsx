import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { memorySrc, memoryThumb, mediaUrl } from "../app/SiteDataContext";
import { activity } from "../app/activity";
import { navigate } from "../app/router";
import { v2 } from "../lib/media";

const LbCtx = createContext({ open: () => {} });
export const useLightbox = () => useContext(LbCtx);

export function LightboxProvider({ children }) {
  const [state, setState] = useState(null); // { items, index, autoplay }
  const open = useCallback((items, index = 0, opts = {}) => {
    const list = (items || []).filter(Boolean);
    if (!list.length) return;
    setState({ items: list, index: Math.max(0, Math.min(index, list.length - 1)), autoplay: Boolean(opts.autoplay) });
  }, []);
  const close = useCallback(() => setState(null), []);
  return (
    <LbCtx.Provider value={{ open }}>
      {children}
      {state && <Lightbox {...state} onClose={close} />}
    </LbCtx.Provider>
  );
}

function Lightbox({ items, index: startIndex, autoplay, onClose }) {
  const { L, lang } = useI18n();
  const [index, setIndex] = useState(startIndex);
  const [playing, setPlaying] = useState(autoplay);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showInfo, setShowInfo] = useState(true);
  const rootRef = useRef(null);
  const drag = useRef(null);
  const pinch = useRef(null);
  const swipe = useRef(null);
  const item = items[index];
  const count = items.length;

  const go = useCallback(
    (d) => {
      setIndex((i) => (i + d + count) % count);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
    [count]
  );

  /* track views */
  useEffect(() => {
    if (!item || !item.id || item.ephemeral) return;
    activity.viewed(item.id);
    if (!item.builtin) v2("/view", { method: "POST", body: { id: item.id } }).catch(() => {});
  }, [item]);

  /* slideshow */
  useEffect(() => {
    if (!playing || count < 2) return undefined;
    const id = window.setTimeout(() => go(1), 4200);
    return () => window.clearTimeout(id);
  }, [playing, index, go, count]);

  /* keyboard */
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(5, z * 1.4));
      else if (e.key === "-") setZoom((z) => Math.max(1, z / 1.4));
      else if (e.key.toLowerCase() === "f") toggleFs();
      else if (e.key.toLowerCase() === "i") setShowInfo((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    rootRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, [go, onClose]);

  useEffect(() => {
    if (zoom === 1) setPan({ x: 0, y: 0 });
  }, [zoom]);

  /* preload neighbours */
  useEffect(() => {
    [items[(index + 1) % count], items[(index - 1 + count) % count]].forEach((m) => {
      if (m && m.kind !== "video" && m.kind !== "youtube") {
        const img = new Image();
        img.src = memorySrc(m);
      }
    });
  }, [index, items, count]);

  function toggleFs() {
    const el = rootRef.current;
    if (!document.fullscreenElement) el?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }

  const onWheel = (e) => {
    if (item.kind !== "image" && item.kind !== undefined) return;
    setZoom((z) => Math.max(1, Math.min(5, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))));
  };

  const onPointerDown = (e) => {
    if (e.pointerType === "touch" && pinch.current) return;
    if (zoom > 1) drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    else swipe.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const onPointerMove = (e) => {
    if (drag.current) setPan({ x: drag.current.px + (e.clientX - drag.current.x), y: drag.current.py + (e.clientY - drag.current.y) });
  };
  const onPointerUp = (e) => {
    if (swipe.current) {
      const dx = e.clientX - swipe.current.x;
      const dy = e.clientY - swipe.current.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) && Date.now() - swipe.current.t < 600) go(dx < 0 ? 1 : -1);
      else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) onClose();
    }
    drag.current = null;
    swipe.current = null;
  };
  const onTouchStart = (e) => {
    if (e.touches.length === 2) {
      const [a, b] = e.touches;
      pinch.current = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: zoom };
      swipe.current = null;
    }
  };
  const onTouchMove = (e) => {
    if (pinch.current && e.touches.length === 2) {
      const [a, b] = e.touches;
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      setZoom(Math.max(1, Math.min(5, (pinch.current.z * d) / pinch.current.d)));
    }
  };
  const onTouchEnd = (e) => {
    if (e.touches.length < 2) pinch.current = null;
  };

  const title = lang === "en" && item.titleEn ? item.titleEn : item.title;
  const caption = lang === "en" && item.captionEn ? item.captionEn : item.caption;

  return createPortal(
    <div className="lb-root" ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
      <div className="lb-backdrop" style={{ backgroundImage: `url(${memoryThumb(item) || memorySrc(item)})` }} />
      <div className="lb-top">
        <span className="lb-count">
          {index + 1} / {count}
        </span>
        <div className="lb-tools">
          {count > 1 && (
            <button type="button" className={`lb-btn${playing ? " is-on" : ""}`} onClick={() => setPlaying((p) => !p)} aria-pressed={playing} title={L("Trình chiếu (Space)", "Slideshow (Space)")}>
              {playing ? <span className="md-pause" aria-hidden="true"><i /><i /></span> : <Icon name="play" size={16} filled />}
              <span className="lb-btn-label">{L("Trình chiếu", "Slideshow")}</span>
            </button>
          )}
          {(item.kind === "image" || !item.kind) && (
            <>
              <button type="button" className="lb-btn" onClick={() => setZoom((z) => Math.max(1, z / 1.4))} aria-label={L("Thu nhỏ", "Zoom out")} disabled={zoom <= 1}>
                −
              </button>
              <span className="lb-zoom">{Math.round(zoom * 100)}%</span>
              <button type="button" className="lb-btn" onClick={() => setZoom((z) => Math.min(5, z * 1.4))} aria-label={L("Phóng to", "Zoom in")}>
                +
              </button>
            </>
          )}
          <button type="button" className="lb-btn" onClick={() => setShowInfo((v) => !v)} aria-pressed={showInfo} title={L("Thông tin (I)", "Info (I)")}>
            <Icon name="fileText" size={16} />
          </button>
          <button type="button" className="lb-btn" onClick={toggleFs} title={L("Toàn màn hình (F)", "Fullscreen (F)")}>
            <Icon name="maximize" size={16} />
          </button>
          <button type="button" className="lb-btn lb-close" onClick={onClose} aria-label={L("Đóng", "Close")}>
            <Icon name="x" size={18} />
          </button>
        </div>
      </div>

      <div
        className="lb-stage"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2.4))}
      >
        <div key={item.id} className="lb-media">
          {item.kind === "video" ? (
            <video src={memorySrc(item)} poster={memoryThumb(item) || undefined} controls playsInline autoPlay className="lb-video" />
          ) : item.kind === "youtube" ? (
            <iframe
              className="lb-yt"
              src={`https://www.youtube-nocookie.com/embed/${item.youtubeId}?autoplay=1&rel=0`}
              title={title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <img
              src={memorySrc(item)}
              alt={title}
              draggable="false"
              style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`, cursor: zoom > 1 ? "grab" : "zoom-in" }}
            />
          )}
        </div>
        {count > 1 && (
          <>
            <button type="button" className="lb-nav is-prev" onClick={() => go(-1)} aria-label={L("Ảnh trước", "Previous")}>
              <Icon name="chevronLeft" size={26} />
            </button>
            <button type="button" className="lb-nav is-next" onClick={() => go(1)} aria-label={L("Ảnh tiếp", "Next")}>
              <Icon name="chevronLeft" size={26} />
            </button>
          </>
        )}
        {playing && <span className="lb-timer" key={`t-${index}`} aria-hidden="true" />}
      </div>

      {showInfo && (
        <div className="lb-info">
          <div>
            <p className="lb-title">{title}</p>
            {caption && <p className="lb-caption">{caption}</p>}
          </div>
          {!item.builtin && item.id && (
            <button
              type="button"
              className="lb-btn"
              onClick={() => {
                onClose();
                navigate(`/memories/${item.id}`);
              }}
            >
              {L("Xem chi tiết", "Details")} <Icon name="arrowRight" size={14} />
            </button>
          )}
        </div>
      )}

      {count > 1 && (
        <div className="lb-strip" role="tablist" aria-label={L("Danh sách ảnh", "Thumbnails")}>
          {items.map((m, i) => (
            <button key={m.id || i} type="button" role="tab" aria-selected={i === index} className={i === index ? "is-active" : ""} onClick={() => { setIndex(i); setZoom(1); }}>
              {memoryThumb(m) ? <img src={memoryThumb(m)} alt="" loading="lazy" /> : <span>▶</span>}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body
  );
}
