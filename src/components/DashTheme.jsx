import React, { useEffect, useRef } from "react";

/* Animated pixel-art backgrounds for the dashboard. Drawn at 1/PX resolution on a
   canvas and scaled up with crisp pixels. Static scenery is cached; only particles
   and a few moving layers are redrawn each frame (~30 fps, paused when hidden). */

const PX = 4;

const rng = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => {
  const A = hex(a);
  const B = hex(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
};
/* Banded vertical gradient: the stepped look of pixel art */
function bands(ctx, w, y0, y1, stops, n = 12) {
  const h = y1 - y0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const seg = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1)));
    const lt = t * (stops.length - 1) - seg;
    ctx.fillStyle = mix(stops[seg], stops[seg + 1], lt);
    ctx.fillRect(0, Math.floor(y0 + (h * i) / n), w, Math.ceil(h / n) + 1);
  }
}
function hills(ctx, w, h, base, amp, freq, phase, color) {
  ctx.fillStyle = color;
  for (let x = 0; x < w; x++) {
    const y = Math.round(base + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase * 3) * amp * 0.35);
    ctx.fillRect(x, y, 1, h - y);
  }
}
function pine(ctx, x, y, s, col, snow) {
  for (let i = 0; i < s; i++) {
    const half = Math.floor((i / s) * s * 0.45) + 1;
    ctx.fillStyle = col;
    ctx.fillRect(x - half, y - s + i, half * 2 + 1, 1);
    if (snow && i % 4 === 0) {
      ctx.fillStyle = "#f4fbff";
      ctx.fillRect(x - half, y - s + i, half + 1, 1);
    }
  }
  ctx.fillStyle = "#5b3b2a";
  ctx.fillRect(x, y, 1, Math.max(2, s / 6));
}
function cloud(ctx, x, y, s, col) {
  ctx.fillStyle = col;
  ctx.fillRect(x, y + s, s * 6, s * 2);
  ctx.fillRect(x + s, y, s * 2, s);
  ctx.fillRect(x + s * 3, y - s, s * 2, s * 2);
  ctx.fillRect(x + s * 5, y + s * 0.5, s * 2, s * 1.5);
}

/* ---------------------------- Themes ---------------------------- */
export const SCENES = [
  { id: "cloud", label: "Mây Trôi", tone: "light" },
  { id: "aurora", label: "Cực Quang", tone: "dark" },
  { id: "koi", label: "Hồ Cá Koi", tone: "dark" },
  { id: "jelly", label: "Sứa Biển", tone: "dark" },
  { id: "boats", label: "Thuyền Giấy", tone: "light" },
  { id: "sakura", label: "Anh Đào", tone: "light" },
  { id: "firefly", label: "Đom Đóm", tone: "dark" },
  { id: "moon", label: "Đêm Trăng", tone: "dark" },
  { id: "dunes", label: "Đồi Cát", tone: "dark" },
  { id: "rain", label: "Mưa Phố", tone: "dark" },
  { id: "snow", label: "Tuyết Rơi", tone: "light" },
  { id: "lantern", label: "Đèn Trời", tone: "dark" },
  { id: "meadow", label: "Đồng Cỏ", tone: "light" }
];

/* Colour moods: every scene × every mood = 13 × 9 = 117 themes. Applied as a CSS filter
   on the canvas, so they cost nothing extra to draw. */
export const THEME_MOODS = [
  { id: "", label: "Gốc", filter: "" },
  { id: "dusk", label: "Hoàng hôn", filter: "hue-rotate(-28deg) saturate(1.25)" },
  { id: "candy", label: "Kẹo ngọt", filter: "hue-rotate(55deg) saturate(1.2)" },
  { id: "jade", label: "Ngọc bích", filter: "hue-rotate(115deg)" },
  { id: "dream", label: "Mộng tím", filter: "hue-rotate(200deg) saturate(1.1)" },
  { id: "rose", label: "Hồng phấn", filter: "hue-rotate(285deg) saturate(1.15)" },
  { id: "vivid", label: "Rực rỡ", filter: "saturate(1.9) contrast(1.05)" },
  { id: "retro", label: "Cổ điển", filter: "sepia(.65) saturate(1.2)" },
  { id: "mono", label: "Trắng đen", filter: "grayscale(1) contrast(1.1)" }
];
const MOOD = Object.fromEntries(THEME_MOODS.map((m) => [m.id, m]));
export function parseTheme(id) {
  const [scene, mood = ""] = String(id || "").split("-");
  return { scene, mood: MOOD[mood] ? mood : "" };
}
export const DASH_THEMES = [
  { id: "none", label: "Mặc định", tone: "light", scene: "none", mood: "" },
  ...SCENES.flatMap((sc) => THEME_MOODS.map((m) => ({ id: m.id ? `${sc.id}-${m.id}` : sc.id, label: m.id ? `${sc.label} · ${m.label}` : sc.label, tone: sc.tone, scene: sc.id, mood: m.id })))
];

const SPEC = {
  cloud: {
    scene(ctx, w, h) {
      bands(ctx, w, 0, h, ["#8ccaf7", "#bfe3ff", "#eaf6ff"], 14);
    },
    count: (w) => Math.max(5, Math.round(w / 45)),
    spawn: (r, w, h, init) => ({ x: init ? r() * w : -40, y: r() * h * 0.85, s: 1 + Math.floor(r() * 3), v: 3 + r() * 6, c: r() < 0.5 ? "#ffffff" : "#f2f9ff" }),
    step: (p, dt, w) => { p.x += p.v * dt; return p.x < w + 10; },
    draw: (ctx, p) => cloud(ctx, Math.round(p.x), Math.round(p.y), p.s, p.c)
  },
  aurora: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#020818", "#06183a", "#0b2a4a"], 14);
      for (let i = 0; i < w * h * 0.004; i++) { ctx.fillStyle = r() < 0.2 ? "#cfe0ff" : "#ffffff"; ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h * 0.7), 1, 1); }
      hills(ctx, w, h, h * 0.86, 4, 0.03, 1, "#02101f");
    },
    layer(ctx, w, h, t) {
      const cols = ["rgba(0,255,170,0.20)", "rgba(80,200,255,0.16)", "rgba(150,90,255,0.14)"];
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = cols[k];
        for (let x = 0; x < w; x += 1) {
          const y = h * (0.22 + k * 0.08) + Math.sin(x * 0.025 + t * 0.6 + k) * h * 0.06 + Math.sin(x * 0.07 - t * 0.9) * h * 0.02;
          const len = h * 0.18 + Math.sin(x * 0.05 + t + k * 2) * h * 0.06;
          ctx.fillRect(x, Math.round(y), 1, Math.round(len));
        }
      }
    },
    count: () => 0
  },
  koi: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#0c3b3a", "#0f4c49", "#145c55"], 10);
      for (let i = 0; i < 9; i++) {
        const x = r() * w; const y = r() * h; const s = 6 + r() * 7;
        ctx.fillStyle = "#2e7d32"; ctx.beginPath(); ctx.arc(x, y, s, 0.4, Math.PI * 2); ctx.lineTo(x, y); ctx.fill();
        if (r() < 0.4) { ctx.fillStyle = "#f8bbd0"; ctx.fillRect(Math.round(x - 1), Math.round(y - 2), 3, 3); }
      }
    },
    count: () => 7,
    spawn: (r, w, h) => ({ cx: r() * w, cy: r() * h, rad: 18 + r() * 40, a: r() * 6.28, v: (r() < 0.5 ? -1 : 1) * (0.15 + r() * 0.2), c: ["#ff7043", "#ffffff", "#ffb74d", "#ff5252"][Math.floor(r() * 4)] }),
    step: (p, dt) => { p.a += p.v * dt; return true; },
    draw: (ctx, p) => {
      const x = p.cx + Math.cos(p.a) * p.rad; const y = p.cy + Math.sin(p.a) * p.rad * 0.6;
      const dx = -Math.sin(p.a) * Math.sign(p.v); const dy = Math.cos(p.a) * 0.6 * Math.sign(p.v);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i < 4 ? p.c : "#ffe0b2";
        const s = i < 2 ? 2 : 1;
        ctx.fillRect(Math.round(x - dx * i * 1.4), Math.round(y - dy * i * 1.4), s, s);
      }
    }
  },
  jelly: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#0b2447", "#0a1a3a", "#050d24"], 14);
      ctx.fillStyle = "rgba(120,200,255,0.06)";
      for (let i = 0; i < 6; i++) { const x = r() * w; ctx.fillRect(Math.round(x), 0, 2 + Math.round(r() * 4), h); }
    },
    count: () => 8,
    spawn: (r, w, h, init) => ({ x: r() * w, y: init ? r() * h : h + 10, v: 3 + r() * 4, ph: r() * 6, c: ["#ff9ecf", "#b39dff", "#80deea"][Math.floor(r() * 3)], s: 3 + Math.floor(r() * 3) }),
    step: (p, dt, w, h, t) => { p.y -= p.v * dt * (0.6 + 0.6 * Math.max(0, Math.sin(t * 2 + p.ph))); return p.y > -20; },
    draw: (ctx, p, t) => {
      const x = Math.round(p.x); const y = Math.round(p.y); const s = p.s;
      ctx.fillStyle = p.c;
      ctx.fillRect(x - s, y, s * 2 + 1, s);
      ctx.fillRect(x - s + 1, y - 1, s * 2 - 1, 1);
      for (let k = -s + 1; k <= s - 1; k += 2) {
        for (let j = 0; j < s * 2; j++) { ctx.globalAlpha = 1 - j / (s * 2); ctx.fillRect(x + k + Math.round(Math.sin(t * 3 + j * 0.6 + k) * 0.8), y + s + j, 1, 1); }
      }
      ctx.globalAlpha = 1;
    }
  },
  boats: {
    scene(ctx, w, h) {
      bands(ctx, w, 0, h * 0.55, ["#bfe9f5", "#d9f4fb", "#eefbff"], 8);
      bands(ctx, w, h * 0.55, h, ["#7fd3e6", "#5fc0d8", "#46a9c6"], 10);
    },
    layer(ctx, w, h, t) {
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      for (let row = 0; row < 6; row++) {
        const y = Math.round(h * 0.6 + row * h * 0.07);
        for (let x = ((t * 6 * (row % 2 ? 1 : -1)) % 24) - 24; x < w; x += 24) ctx.fillRect(Math.round(x + row * 7), y, 5, 1);
      }
    },
    count: () => 6,
    spawn: (r, w, h, init) => ({ x: init ? r() * w : -12, y: h * (0.58 + r() * 0.36), v: 2 + r() * 3, ph: r() * 6, c: ["#ffffff", "#ffe082", "#f8bbd0"][Math.floor(r() * 3)] }),
    step: (p, dt, w) => { p.x += p.v * dt; return p.x < w + 12; },
    draw: (ctx, p, t) => {
      const x = Math.round(p.x); const y = Math.round(p.y + Math.sin(t * 2 + p.ph));
      ctx.fillStyle = p.c;
      ctx.fillRect(x - 4, y, 9, 1); ctx.fillRect(x - 3, y + 1, 7, 1); ctx.fillRect(x - 1, y - 3, 3, 3); ctx.fillRect(x, y - 5, 1, 2);
      ctx.fillStyle = "rgba(0,60,90,0.25)"; ctx.fillRect(x - 3, y + 2, 7, 1);
    }
  },
  sakura: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#ffe6f0", "#fff1f6", "#fde4ec"], 12);
      ctx.fillStyle = "#6d4c41";
      for (let i = 0; i < 70; i++) ctx.fillRect(Math.round(w - i * 1.4), Math.round(i * 0.8 + Math.sin(i * 0.2) * 2), 2, 2);
      for (let i = 0; i < 220; i++) { ctx.fillStyle = ["#ffb7d5", "#ff8fbf", "#ffd1e3"][i % 3]; ctx.fillRect(Math.round(w - r() * 110), Math.round(r() * 70), 2, 2); }
      hills(ctx, w, h, h * 0.9, 3, 0.02, 2, "#f8c8d8");
    },
    count: (w) => Math.round(w / 9),
    spawn: (r, w, h, init) => ({ x: r() * w * 1.2, y: init ? r() * h : -4, vy: 4 + r() * 6, vx: -3 - r() * 4, ph: r() * 6, c: r() < 0.5 ? "#ff8fbf" : "#ffb7d5" }),
    step: (p, dt, w, h, t) => { p.y += p.vy * dt; p.x += (p.vx + Math.sin(t * 2 + p.ph) * 4) * dt; return p.y < h + 4 && p.x > -4; },
    draw: (ctx, p, t) => { ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.sin(t * 4 + p.ph) > 0 ? 2 : 1, 1); }
  },
  firefly: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#071a12", "#0c2a1c", "#123524"], 12);
      for (let i = 0; i < 14; i++) pine(ctx, Math.round(r() * w), Math.round(h * (0.7 + r() * 0.3)), 14 + Math.round(r() * 22), "#081d13");
      hills(ctx, w, h, h * 0.93, 2, 0.05, 0, "#05140d");
    },
    count: (w) => Math.round(w / 12),
    spawn: (r, w, h) => ({ x: r() * w, y: h * (0.2 + r() * 0.75), ph: r() * 6, sp: 0.5 + r() }),
    step: (p, dt, w, h, t) => { p.x += Math.sin(t * p.sp + p.ph) * 3 * dt; p.y += Math.cos(t * p.sp * 0.8 + p.ph) * 2 * dt; return true; },
    draw: (ctx, p, t) => {
      const a = 0.5 + 0.5 * Math.sin(t * 3 * p.sp + p.ph);
      if (a < 0.15) return;
      ctx.fillStyle = `rgba(220,255,120,${a * 0.25})`; ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
      ctx.fillStyle = `rgba(240,255,170,${a})`; ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
  },
  moon: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#0d1333", "#1a2257", "#2d3a7a"], 14);
      for (let i = 0; i < w * h * 0.003; i++) { ctx.fillStyle = "#e8ecff"; ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h * 0.8), 1, 1); }
      const mx = Math.round(w * 0.78); const my = Math.round(h * 0.22); const R = Math.max(8, Math.round(Math.min(w, h) * 0.07));
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
        const d = x * x + y * y;
        if (d <= R * R) { ctx.fillStyle = d > (R - 1) * (R - 1) ? "#e6dca0" : (x + y) % 7 === 0 && d < R * R * 0.6 ? "#efe6b4" : "#fff6cc"; ctx.fillRect(mx + x, my + y, 1, 1); }
      }
      ctx.fillStyle = "rgba(255,246,204,0.06)"; ctx.beginPath(); ctx.arc(mx, my, R * 2.6, 0, 7); ctx.fill();
      hills(ctx, w, h, h * 0.84, 5, 0.018, 0.5, "#141a40");
      hills(ctx, w, h, h * 0.92, 3, 0.04, 2, "#0b0f28");
    },
    count: () => 4,
    spawn: (r, w, h, init) => ({ x: init ? r() * w : -30, y: h * (0.08 + r() * 0.4), v: 1.5 + r() * 2.5, s: 1 }),
    step: (p, dt, w) => { p.x += p.v * dt; return p.x < w + 10; },
    draw: (ctx, p) => cloud(ctx, Math.round(p.x), Math.round(p.y), p.s, "rgba(160,175,230,0.35)")
  },
  dunes: {
    scene(ctx, w, h) {
      bands(ctx, w, 0, h * 0.7, ["#2b1b3d", "#7a3b5c", "#e0785a", "#f6b26b"], 14);
      const sx = Math.round(w * 0.5); const sy = Math.round(h * 0.6); const R = Math.max(10, Math.round(h * 0.1));
      ctx.fillStyle = "#ffe0a3";
      for (let y = -R; y <= 0; y++) { const half = Math.round(Math.sqrt(R * R - y * y)); ctx.fillRect(sx - half, sy + y, half * 2, 1); }
      hills(ctx, w, h, h * 0.62, 6, 0.012, 0, "#b85a3c");
      hills(ctx, w, h, h * 0.72, 7, 0.016, 2, "#8e3f2e");
      hills(ctx, w, h, h * 0.84, 6, 0.02, 4, "#5e2a24");
    },
    count: (w) => Math.round(w / 10),
    spawn: (r, w, h, init) => ({ x: init ? r() * w : w + 2, y: h * (0.6 + r() * 0.4), v: 10 + r() * 18 }),
    step: (p, dt) => { p.x -= p.v * dt; return p.x > -2; },
    draw: (ctx, p) => { ctx.fillStyle = "rgba(255,214,150,0.5)"; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 1); }
  },
  rain: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#141a2b", "#1c2438", "#252f46"], 12);
      let x = 0;
      while (x < w) {
        const bw = 10 + Math.floor(r() * 22); const bh = Math.floor(h * (0.25 + r() * 0.45));
        ctx.fillStyle = r() < 0.5 ? "#0f1422" : "#121a2b";
        ctx.fillRect(x, h - bh, bw, bh);
        for (let wy = h - bh + 3; wy < h - 3; wy += 4) for (let wx = x + 2; wx < x + bw - 2; wx += 3) {
          if (r() < 0.28) { ctx.fillStyle = ["#ffd27a", "#ffe9a8", "#8fd3ff"][Math.floor(r() * 3)]; ctx.fillRect(wx, wy, 1, 2); }
        }
        x += bw + Math.floor(r() * 3);
      }
    },
    count: (w) => Math.round(w / 2.2),
    spawn: (r, w, h, init) => ({ x: r() * (w + 40), y: init ? r() * h : -6, v: 110 + r() * 70 }),
    step: (p, dt, w, h) => { p.y += p.v * dt; p.x -= p.v * 0.18 * dt; return p.y < h; },
    draw: (ctx, p) => { ctx.fillStyle = "rgba(170,200,255,0.45)"; ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 3); }
  },
  snow: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#b9cfe6", "#d6e5f3", "#eef5fb"], 12);
      hills(ctx, w, h, h * 0.84, 4, 0.02, 0, "#f6fbff");
      for (let i = 0; i < 10; i++) {
        const x = r() < 0.5 ? Math.round(r() * w * 0.25) : Math.round(w * 0.75 + r() * w * 0.25);
        pine(ctx, x, Math.round(h * (0.86 + r() * 0.1)), 18 + Math.round(r() * 26), "#2e5d4b", true);
      }
    },
    count: (w) => Math.round(w / 4),
    spawn: (r, w, h, init) => ({ x: r() * w, y: init ? r() * h : -2, v: 6 + r() * 10, ph: r() * 6, s: r() < 0.2 ? 2 : 1 }),
    step: (p, dt, w, h, t) => { p.y += p.v * dt; p.x += Math.sin(t + p.ph) * 4 * dt; return p.y < h; },
    draw: (ctx, p) => { ctx.fillStyle = "#ffffff"; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); }
  },
  lantern: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h, ["#120d2a", "#2a1640", "#4a2048"], 14);
      for (let i = 0; i < w * h * 0.002; i++) { ctx.fillStyle = "#ffe9c4"; ctx.fillRect(Math.floor(r() * w), Math.floor(r() * h * 0.6), 1, 1); }
      bands(ctx, w, h * 0.82, h, ["#1d1430", "#0e0a1c"], 5);
    },
    count: (w) => Math.max(10, Math.round(w / 22)),
    spawn: (r, w, h, init) => ({ x: r() * w, y: init ? r() * h : h + 6, v: 3 + r() * 5, ph: r() * 6, s: r() < 0.3 ? 2 : 1 }),
    step: (p, dt, w, h, t) => { p.y -= p.v * dt; p.x += Math.sin(t * 0.7 + p.ph) * 1.5 * dt; return p.y > -8; },
    draw: (ctx, p, t) => {
      const x = Math.round(p.x); const y = Math.round(p.y); const s = p.s;
      const f = 0.75 + 0.25 * Math.sin(t * 5 + p.ph);
      ctx.fillStyle = `rgba(255,170,60,${0.18 * f})`; ctx.fillRect(x - 2 * s, y - 2 * s, 5 * s, 7 * s);
      ctx.fillStyle = "#ff9d3b"; ctx.fillRect(x - s, y, 3 * s, 3 * s);
      ctx.fillStyle = "#ffd27a"; ctx.fillRect(x, y + s, s, s);
      ctx.fillStyle = "#b8501d"; ctx.fillRect(x - s, y + 3 * s, 3 * s, 1);
    }
  },
  meadow: {
    scene(ctx, w, h, r) {
      bands(ctx, w, 0, h * 0.7, ["#9fd8ff", "#c9ecff", "#eaf8ff"], 10);
      hills(ctx, w, h, h * 0.66, 6, 0.012, 1, "#9ccc65");
      hills(ctx, w, h, h * 0.76, 5, 0.02, 3, "#7cb342");
      const tx = Math.round(w * 0.8); const ty = Math.round(h * 0.7);
      ctx.fillStyle = "#6d4c41"; ctx.fillRect(tx, ty - 18, 3, 20);
      for (let i = 0; i < 160; i++) { const a = r() * 6.28; const d = r() * 12; ctx.fillStyle = ["#558b2f", "#689f38", "#7cb342"][i % 3]; ctx.fillRect(Math.round(tx + 1 + Math.cos(a) * d), Math.round(ty - 24 + Math.sin(a) * d * 0.8), 2, 2); }
      for (let i = 0; i < w * 0.5; i++) { ctx.fillStyle = ["#fff176", "#ffffff", "#f48fb1"][i % 3]; ctx.fillRect(Math.round(r() * w), Math.round(h * (0.8 + r() * 0.2)), 1, 1); }
    },
    count: () => 6,
    spawn: (r, w, h, init) => ({ x: init ? r() * w : -40, y: r() * h * 0.4, s: 1 + Math.floor(r() * 2), v: 2 + r() * 4, ph: r() * 6 }),
    step: (p, dt, w) => { p.x += p.v * dt; return p.x < w + 10; },
    draw: (ctx, p) => cloud(ctx, Math.round(p.x), Math.round(p.y), p.s, "#ffffff")
  }
};

export function ThemeCanvas({ theme: themeId, className = "", animate = true, scale = PX }) {
  const ref = useRef(null);
  const { scene: theme, mood } = parseTheme(themeId);
  useEffect(() => {
    const spec = SPEC[theme];
    const canvas = ref.current;
    if (!spec || !canvas) return undefined;
    const ctx = canvas.getContext("2d");
    const bg = document.createElement("canvas");
    const bctx = bg.getContext("2d");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let parts = [];
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let t = 0;
    const r = rng(theme.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483646 || 1);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const nw = Math.max(16, Math.ceil(rect.width / scale));
      const nh = Math.max(16, Math.ceil(rect.height / scale));
      if (nw === w && nh === h) return;
      w = nw;
      h = nh;
      canvas.width = w;
      canvas.height = h;
      bg.width = w;
      bg.height = h;
      const sr = rng(12345);
      spec.scene(bctx, w, h, sr);
      const n = spec.count ? spec.count(w, h) : 0;
      parts = Array.from({ length: n }, () => spec.spawn(r, w, h, true));
    };
    const frame = (dt) => {
      t += dt;
      ctx.drawImage(bg, 0, 0);
      if (spec.layer) spec.layer(ctx, w, h, t);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (!spec.step(p, dt, w, h, t)) parts[i] = spec.spawn(r, w, h, false);
        spec.draw(ctx, parts[i], t);
      }
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) { last = now; return; }
      acc += now - last;
      last = now;
      if (acc < 33) return;
      frame(Math.min(0.1, acc / 1000));
      acc = 0;
    };
    resize();
    for (let i = 0; i < 40; i++) frame(0.05);
    if (animate && !reduced) raf = requestAnimationFrame(loop);
    const ro = new ResizeObserver(() => { resize(); if (!animate || reduced) frame(0.05); });
    ro.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [theme, animate, scale]);
  if (!SPEC[theme]) return null;
  const filter = MOOD[mood].filter;
  return <canvas ref={ref} className={`dash-theme-canvas ${className}`} style={filter ? { filter } : undefined} aria-hidden="true" />;
}

export function themeTone(id) {
  const { scene } = parseTheme(id);
  return (SCENES.find((x) => x.id === scene) || { tone: "light" }).tone;
}
