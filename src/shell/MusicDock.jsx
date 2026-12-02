import React, { useEffect, useRef, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { usePrefs } from "../app/PrefsContext";
import * as audio from "./audio";

export function useAudioState() {
  const [s, setS] = useState(audio.getAudioState());
  useEffect(() => audio.subscribeAudio(setS), []);
  return s;
}

/* Frequency-bar visualizer; only draws while music plays and the dock is open */
export function Visualizer({ active, bars = 28, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    const analyser = audio.getAnalyser();
    if (!analyser || !ctx) return undefined;
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    let last = 0;
    const readAccent = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#2f9bf0";
    let color = readAccent();

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const nextH = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
    };
    syncSize();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    if (ro) ro.observe(canvas);
    else window.addEventListener("resize", syncSize);

    const mo = new MutationObserver(() => {
      color = readAccent();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent", "data-theme"] });

    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      if (document.hidden || now - last < 33) return;
      last = now;
      const w = canvas.width;
      const h = canvas.height;
      if (!w || !h) return;
      analyser.getByteFrequencyData(data);
      ctx.clearRect(0, 0, w, h);
      const bw = w / bars;
      ctx.fillStyle = color;
      for (let i = 0; i < bars; i++) {
        const v = data[Math.floor((i / bars) * data.length * 0.8)] / 255;
        const bh = Math.max(3, v * h * 0.92);
        const x = i * bw + bw * 0.2;
        ctx.globalAlpha = 0.35 + v * 0.65;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x, h - bh, bw * 0.6, bh, 4) : ctx.rect(x, h - bh, bw * 0.6, bh);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", syncSize);
      mo.disconnect();
    };
  }, [active, bars]);
  return <canvas ref={ref} className={`md-viz ${className}`} aria-hidden="true" />;
}

export default function MusicDock({ open, onClose }) {
  const { L } = useI18n();
  const { prefs, setPref } = usePrefs();
  const s = useAudioState();
  const list = audio.playlist();
  const current = list[s.index] || list[0];

  useEffect(() => {
    audio.setVolume(prefs.musicVolume ?? 0.55);
  }, [prefs.musicVolume]);

  return (
    <aside className={`md-dock${open ? " is-open" : ""}`} aria-label={L("Trình phát nhạc", "Music player")} aria-hidden={!open}>
      <div className="md-head">
        <div>
          <p className="md-kicker">{s.playing ? L("Đang phát", "Now playing") : L("Nhạc nền 6A7", "6A7 soundtrack")}</p>
          <p className="md-title">{current ? L(current.vi, current.en) : "—"}</p>
          <p className="md-sub">{current?.kind === "scene" ? L("Nhạc tạo trực tiếp bằng Web Audio", "Generated live with Web Audio") : current?.artist || L("Bài hát lớp tải lên", "Class upload")}</p>
        </div>
        <button type="button" className="ui-icon-btn" aria-label={L("Đóng", "Close")} onClick={onClose} tabIndex={open ? 0 : -1}>
          <Icon name="x" size={16} />
        </button>
      </div>
      <Visualizer active={open && s.playing} />
      <div className="md-controls">
        <button type="button" className="ui-icon-btn" aria-label={L("Bài trước", "Previous")} onClick={audio.prev} tabIndex={open ? 0 : -1}>
          <Icon name="chevronLeft" size={18} />
        </button>
        <button type="button" className="md-play" aria-label={s.playing ? L("Tạm dừng", "Pause") : L("Phát", "Play")} onClick={audio.toggle} tabIndex={open ? 0 : -1}>
          {s.playing ? <span className="md-pause" aria-hidden="true"><i /><i /></span> : <Icon name="play" size={20} filled />}
        </button>
        <button type="button" className="ui-icon-btn md-next" aria-label={L("Bài tiếp", "Next")} onClick={audio.next} tabIndex={open ? 0 : -1}>
          <Icon name="chevronLeft" size={18} />
        </button>
        <button type="button" className={`ui-icon-btn${s.muted ? " is-on" : ""}`} aria-pressed={s.muted} aria-label={s.muted ? L("Bật tiếng", "Unmute") : L("Tắt tiếng", "Mute")} onClick={() => audio.setMuted(!s.muted)} tabIndex={open ? 0 : -1}>
          <span aria-hidden="true">{s.muted ? "🔇" : "🔊"}</span>
        </button>
      </div>
      <label className="md-range">
        <span>{L("Âm lượng", "Volume")}</span>
        <input type="range" min="0" max="1" step="0.01" value={prefs.musicVolume ?? 0.55} onChange={(e) => setPref("musicVolume", Number(e.target.value))} tabIndex={open ? 0 : -1} />
      </label>
      <div className="md-section">
        <p className="md-h">{L("Danh sách phát", "Playlist")}</p>
        <ol className="md-list">
          {list.map((item, i) => (
            <li key={item.id}>
              <button type="button" className={i === s.index ? "is-current" : ""} onClick={() => audio.play(i)} tabIndex={open ? 0 : -1}>
                <span className="md-n">{i === s.index && s.playing ? "♪" : i + 1}</span>
                <span>{L(item.vi, item.en)}</span>
                <small>{item.kind === "scene" ? "Live" : "MP3"}</small>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="md-section">
        <p className="md-h">{L("Âm thanh môi trường", "Ambient sounds")}</p>
        {[
          ["rain", "🌧️", L("Mưa", "Rain")],
          ["wind", "🍃", L("Gió", "Wind")],
          ["waves", "🌊", L("Sóng", "Waves")]
        ].map(([k, e, label]) => (
          <label key={k} className="md-range is-ambient">
            <span>{e} {label}</span>
            <input type="range" min="0" max="1" step="0.05" value={s.ambient[k]} onChange={(ev) => audio.setAmbient(k, ev.target.value)} tabIndex={open ? 0 : -1} />
          </label>
        ))}
      </div>
    </aside>
  );
}
