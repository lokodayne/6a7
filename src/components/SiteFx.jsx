import React, { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api";
import "../styles/sitefx.css";

/* Seasonal effect and event countdown that an admin switches on (Admin → Siêu công cụ → Hiệu ứng web) */

const GLYPH = { snow: ["❄", "❅", "•"], sakura: ["🌸"], leaves: ["🍂", "🍁"], confetti: ["🎊", "🎉", "✨"], stars: ["⭐", "✨"] };
const OFF_KEY = "6a7_fx_off";
const HIDE_KEY = "6a7_countdown_hidden";
const read = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

function Countdown({ countdown }) {
  const [now, setNow] = useState(Date.now());
  const [hidden, setHidden] = useState(() => read(HIDE_KEY) === countdown.at + countdown.title);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.floor((Date.parse(countdown.at) - now) / 1000);
  if (hidden || !(left > 0)) return null;
  const d = Math.floor(left / 86400);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    <div className="fx-count" role="timer" aria-label={countdown.title}>
      <span>⏰ {countdown.title}</span>
      <b>{d > 0 ? `${d} ngày ` : ""}{pad(Math.floor(left / 3600) % 24)}:{pad(Math.floor(left / 60) % 60)}:{pad(left % 60)}</b>
      <button type="button" aria-label="Ẩn đếm ngược" onClick={() => { write(HIDE_KEY, countdown.at + countdown.title); setHidden(true); }}>✕</button>
    </div>
  );
}

export default function SiteFx() {
  const [fx, setFx] = useState(null);
  const [off, setOff] = useState(() => read(OFF_KEY) === "1");
  useEffect(() => { apiRequest("/api/boost/fx").then((r) => setFx(r.fx || null)).catch(() => {}); }, []);
  const glyphs = fx ? GLYPH[fx.effect] : null;
  const flakes = useMemo(() => {
    if (!glyphs) return [];
    const total = window.innerWidth < 700 ? 16 : 30;
    return Array.from({ length: total }, (_, i) => ({
      id: i,
      g: glyphs[i % glyphs.length],
      style: { left: `${Math.random() * 100}%`, animationDuration: `${8 + Math.random() * 10}s`, animationDelay: `${-Math.random() * 18}s`, fontSize: `${10 + Math.random() * 14}px` }
    }));
  }, [glyphs]);
  if (!fx) return null;
  return (
    <>
      {glyphs && !off && <div className={`fx-fall is-${fx.effect}`} aria-hidden="true">{flakes.map((f) => <i key={f.id} style={f.style}>{f.g}</i>)}</div>}
      {glyphs && (
        <button type="button" className="fx-toggle" onClick={() => { write(OFF_KEY, off ? "" : "1"); setOff(!off); }} aria-pressed={!off} title={off ? "Bật hiệu ứng" : "Tắt hiệu ứng"}>
          {off ? "▶" : "⏸"}
        </button>
      )}
      {fx.countdown && <Countdown countdown={fx.countdown} />}
    </>
  );
}
