import React from "react";
import { useLook } from "../app/looks";
import { initialsOf } from "../lib/api";
import { GEN_BANNERS, GEN_DECORATIONS, GEN_FONTS, GEN_FRAMES, GEN_NAME_COLORS, GEN_SWATCHES, ensureFont, genBanner, genDecorationArt, genFrame } from "./cosmeticsGen";

/* ======================================================================
   Catalogs: avatar decorations, profile frames, name fonts & colours,
   banners. All original artwork drawn with SVG / CSS.
   ====================================================================== */

export const NAME_FONTS = [
  { id: "none", label: "Mặc định", family: "inherit" },
  { id: "pacifico", label: "Pacifico", family: "'Pacifico', cursive", gf: "Pacifico" },
  { id: "lobster", label: "Lobster", family: "'Lobster', cursive", gf: "Lobster" },
  { id: "dancing", label: "Dancing", family: "'Dancing Script', cursive", gf: "Dancing Script:wght@700" },
  { id: "bungee", label: "Bungee", family: "'Bungee', sans-serif", gf: "Bungee" },
  { id: "comfortaa", label: "Comfortaa", family: "'Comfortaa', sans-serif", gf: "Comfortaa:wght@700" },
  { id: "baloo", label: "Baloo", family: "'Baloo 2', sans-serif", gf: "Baloo 2:wght@800" },
  { id: "playfair", label: "Playfair", family: "'Playfair Display', serif", gf: "Playfair Display:ital,wght@1,800" },
  { id: "patrick", label: "Viết tay", family: "'Patrick Hand', cursive", gf: "Patrick Hand" },
  { id: "itim", label: "Itim", family: "'Itim', cursive", gf: "Itim" },
  { id: "charm", label: "Charm", family: "'Charm', cursive", gf: "Charm:wght@700" },
  { id: "unbounded", label: "Unbounded", family: "'Unbounded', sans-serif" },
  { id: "mono", label: "Code", family: "'JetBrains Mono', monospace" },
  ...GEN_FONTS
];

export const NAME_COLORS = [
  { id: "none", label: "Mặc định" },
  { id: "pink", label: "Hồng", css: { color: "#ff6fb1" } },
  { id: "sky", label: "Xanh trời", css: { color: "#38b6ff" } },
  { id: "mint", label: "Bạc hà", css: { color: "#2fd39a" } },
  { id: "gold", label: "Vàng", css: { color: "#f5b014" } },
  { id: "violet", label: "Tím", css: { color: "#9b6bff" } },
  { id: "red", label: "Đỏ", css: { color: "#ff4d5e" } },
  { id: "sunset", label: "Hoàng hôn", grad: "linear-gradient(90deg,#ff7e5f,#feb47b,#ff5e9c)" },
  { id: "ocean", label: "Đại dương", grad: "linear-gradient(90deg,#2193b0,#6dd5ed,#4facfe)" },
  { id: "candy", label: "Kẹo ngọt", grad: "linear-gradient(90deg,#f093fb,#f5576c,#ffd86f)" },
  { id: "forest", label: "Rừng xanh", grad: "linear-gradient(90deg,#11998e,#38ef7d,#a8e063)" },
  { id: "aurora", label: "Cực quang ✨", grad: "linear-gradient(90deg,#00f5a0,#00d9f5,#9b6bff,#00f5a0)", anim: "flow" },
  { id: "fire", label: "Lửa ✨", grad: "linear-gradient(90deg,#ff512f,#f09819,#ffdd00,#ff512f)", anim: "flow" },
  { id: "rainbow", label: "Cầu vồng ✨", grad: "linear-gradient(90deg,#ff4d5e,#ffb84d,#ffe94d,#4dff88,#4dc3ff,#9b6bff,#ff4d5e)", anim: "flow" },
  { id: "shine", label: "Vàng lấp lánh ✨", grad: "linear-gradient(100deg,#c98a00 20%,#fff6c9 40%,#f5b014 60%,#c98a00 80%)", anim: "shine" },
  { id: "neon", label: "Neon ✨", css: { color: "#7df9ff" }, anim: "glow" },
  ...GEN_NAME_COLORS,
  { id: "custom", label: "Tự chọn" }
];
const COLOR_MAP = new Map(NAME_COLORS.map((c) => [c.id, c]));
const FONT_MAP = new Map(NAME_FONTS.map((f) => [f.id, f]));

export const BANNERS = [
  { id: "aurora", label: "Cực quang" },
  { id: "sunset", label: "Hoàng hôn" },
  { id: "ocean", label: "Sóng biển" },
  { id: "starry", label: "Trời sao" },
  { id: "sakura", label: "Hoa đào rơi" },
  { id: "lava", label: "Dung nham" },
  { id: "candy", label: "Kẹo bông" },
  { id: "galaxy", label: "Thiên hà" },
  { id: "snow", label: "Tuyết" },
  { id: "grid", label: "Neon grid" },
  { id: "forest", label: "Rừng sương" },
  { id: "bubble", label: "Bong bóng" },
  ...GEN_BANNERS
];

export const FRAMES = [
  { id: "ice", label: "Pha lê băng" },
  { id: "lava", label: "Dung nham" },
  { id: "gold", label: "Hoàng kim" },
  { id: "sakura", label: "Hoa anh đào" },
  { id: "galaxy", label: "Thiên hà" },
  { id: "cyber", label: "Cyber neon" },
  { id: "comic", label: "Truyện tranh" },
  { id: "royal", label: "Hoàng gia" },
  { id: "pixel", label: "Pixel" },
  { id: "gothic", label: "Gai đêm" },
  { id: "forest", label: "Dây leo" },
  { id: "rainbow", label: "Cầu vồng" },
  ...GEN_FRAMES
];
const FRAME_IDS = new Set(FRAMES.map((f) => f.id));
const BANNER_IDS = new Set(BANNERS.map((b) => b.id));

const BASE_SWATCHES = [
  ["#1d63dc", "#7b2ff7"],
  ["#ff6fb1", "#ffd86f"],
  ["#0f2027", "#2c5364"],
  ["#11998e", "#38ef7d"],
  ["#232526", "#414345"],
  ["#ff512f", "#dd2476"],
  ["#4facfe", "#00f2fe"],
  ["#f6d365", "#fda085"],
  ["#5f2c82", "#49a09d"],
  ["#141e30", "#243b55"]
];
export const PROFILE_SWATCHES = [...BASE_SWATCHES, ...GEN_SWATCHES.filter(([a, b]) => !BASE_SWATCHES.some(([x, y]) => x === a && y === b))];

/* ---------- Avatar decorations (viewBox 140, avatar circle r=50 at 70,70) ---------- */
const G = (id, stops) => (
  <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
    {stops.map((c, i) => <stop key={i} offset={i / (stops.length - 1)} stopColor={c} />)}
  </linearGradient>
);

const star = (x, y, r, fill, cls = "") => (
  <path className={cls} style={{ transformOrigin: `${x}px ${y}px` }} fill={fill}
    d={`M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z`} />
);

const snowflake = (x, y, r, cls) => (
  <g className={cls} style={{ transformOrigin: `${x}px ${y}px` }} stroke="#fff" strokeWidth="2.2" strokeLinecap="round">
    {[0, 60, 120].map((a) => (
      <g key={a} transform={`rotate(${a} ${x} ${y})`}>
        <line x1={x} y1={y - r} x2={x} y2={y + r} />
        <line x1={x - r * 0.3} y1={y - r * 0.72} x2={x} y2={y - r * 0.45} />
        <line x1={x + r * 0.3} y1={y - r * 0.72} x2={x} y2={y - r * 0.45} />
        <line x1={x - r * 0.3} y1={y + r * 0.72} x2={x} y2={y + r * 0.45} />
        <line x1={x + r * 0.3} y1={y + r * 0.72} x2={x} y2={y + r * 0.45} />
      </g>
    ))}
  </g>
);

const heart = (x, y, s, fill, cls) => (
  <path className={cls} fill={fill} transform={`translate(${x} ${y}) scale(${s})`}
    d="M0 3C-2-1-8-1-8 4c0 4 5 7 8 10 3-3 8-6 8-10 0-5-6-5-8-1z" />
);

const DECOS = {
  crown: (
    <>
      <defs>{G("dg-gold", ["#fff3b0", "#f5b014", "#b97800"])}</defs>
      <circle cx="70" cy="70" r="53" fill="none" stroke="url(#dg-gold)" strokeWidth="7" />
      <circle cx="70" cy="70" r="53" fill="none" stroke="#fff8d6" strokeWidth="1.4" strokeDasharray="4 10" className="dz-spin-slow" />
      <path d="M44 22 L50 4 L60 16 L70 0 L80 16 L90 4 L96 22 Z" fill="url(#dg-gold)" stroke="#a66b00" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="70" cy="13" r="3.6" fill="#3ee7ff" /><circle cx="54" cy="16" r="2.6" fill="#ff5e9c" /><circle cx="86" cy="16" r="2.6" fill="#ff5e9c" />
      <circle cx="70" cy="123" r="4.5" fill="#3ee7ff" stroke="#a66b00" strokeWidth="1.5" />
      <circle cx="40" cy="113" r="3" fill="#3ee7ff" /><circle cx="100" cy="113" r="3" fill="#3ee7ff" />
      {star(112, 30, 6, "#fff", "dz-twinkle")}{star(26, 104, 5, "#fff", "dz-twinkle dz-d2")}
    </>
  ),
  frost: (
    <>
      <circle cx="70" cy="70" r="53" fill="none" stroke="#9fe3ff" strokeWidth="6" />
      <circle cx="70" cy="70" r="53" fill="none" stroke="#e9fbff" strokeWidth="1.5" strokeDasharray="2 7" />
      <g fill="#4fc3f7">{snowflake(112, 26, 15, "dz-spin")}</g>
      {snowflake(126, 54, 8, "dz-spin-rev")}
      {snowflake(96, 12, 6, "dz-spin")}
      {snowflake(22, 112, 7, "dz-spin-rev")}
    </>
  ),
  spooky: (
    <>
      <defs>{G("dg-pump", ["#ffb347", "#ff7b00", "#d35400"])}</defs>
      <circle cx="70" cy="70" r="53" fill="none" stroke="url(#dg-pump)" strokeWidth="8" />
      <circle cx="70" cy="70" r="53" fill="none" stroke="#ffd79a" strokeWidth="1.5" strokeDasharray="10 6" opacity=".7" />
      <g className="dz-flap" style={{ transformOrigin: "34px 112px" }}>
        <path d="M34 106c-6-10-18-12-28-6 6 2 8 6 7 10 4-3 8-2 10 2 2-4 6-6 11-6zM34 106c6-10 18-12 28-6-6 2-8 6-7 10-4-3-8-2-10 2-2-4-6-6-11-6z" fill="#7b3fe4" />
        <circle cx="34" cy="108" r="5" fill="#5b2bb5" /><circle cx="32.5" cy="107" r="1" fill="#fff" /><circle cx="35.5" cy="107" r="1" fill="#fff" />
      </g>
      <text x="108" y="28" fontSize="18" className="dz-bob">🎃</text>
    </>
  ),
  neko: (
    <>
      <path d="M26 44 L30 6 L58 26 Z" fill="#2b2b38" stroke="#fff" strokeWidth="2" strokeLinejoin="round" className="dz-ear-l" style={{ transformOrigin: "40px 34px" }} />
      <path d="M33 34 L35 15 L50 26 Z" fill="#ff9ec7" />
      <path d="M114 44 L110 6 L82 26 Z" fill="#2b2b38" stroke="#fff" strokeWidth="2" strokeLinejoin="round" className="dz-ear-r" style={{ transformOrigin: "100px 34px" }} />
      <path d="M107 34 L105 15 L90 26 Z" fill="#ff9ec7" />
      <g stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".9">
        <line x1="6" y1="84" x2="28" y2="88" /><line x1="4" y1="96" x2="27" y2="95" />
        <line x1="134" y1="84" x2="112" y2="88" /><line x1="136" y1="96" x2="113" y2="95" />
      </g>
      <text x="100" y="128" fontSize="14" className="dz-bob">🐾</text>
    </>
  ),
  halo: (
    <>
      <ellipse cx="70" cy="12" rx="30" ry="7" fill="none" stroke="#fff3a6" strokeWidth="4" className="dz-float" />
      <ellipse cx="70" cy="12" rx="30" ry="7" fill="none" stroke="#ffd700" strokeWidth="1.5" className="dz-float" />
      <g className="dz-wing-l" style={{ transformOrigin: "22px 76px" }} fill="#fff" stroke="#cfe7ff" strokeWidth="1.5">
        <path d="M22 70 C4 60 0 80 2 92 C8 86 12 88 14 94 C16 88 20 88 24 92 Z" />
      </g>
      <g className="dz-wing-r" style={{ transformOrigin: "118px 76px" }} fill="#fff" stroke="#cfe7ff" strokeWidth="1.5">
        <path d="M118 70 C136 60 140 80 138 92 C132 86 128 88 126 94 C124 88 120 88 116 92 Z" />
      </g>
      {star(118, 30, 5, "#fff3a6", "dz-twinkle")}{star(22, 34, 4, "#fff3a6", "dz-twinkle dz-d2")}
    </>
  ),
  neon: (
    <>
      <defs>
        <linearGradient id="dg-neon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#00f0ff" /><stop offset=".5" stopColor="#ff00d4" /><stop offset="1" stopColor="#7cff00" /></linearGradient>
        <filter id="dg-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <g className="dz-spin" style={{ transformOrigin: "70px 70px" }} filter="url(#dg-glow)">
        <circle cx="70" cy="70" r="54" fill="none" stroke="url(#dg-neon)" strokeWidth="4" strokeDasharray="60 14 6 14" />
      </g>
      <g className="dz-spin-rev" style={{ transformOrigin: "70px 70px" }}>
        <circle cx="70" cy="70" r="59" fill="none" stroke="#00f0ff" strokeWidth="1.2" strokeDasharray="2 8" opacity=".8" />
      </g>
    </>
  ),
  flame: (
    <>
      <defs>
        <linearGradient id="dg-fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#ff3d00" /><stop offset=".6" stopColor="#ff9100" /><stop offset="1" stopColor="#ffe57f" /></linearGradient>
      </defs>
      <circle cx="70" cy="70" r="53" fill="none" stroke="#ff6d00" strokeWidth="3" opacity=".8" />
      {[[30, 124, 1], [48, 132, 1.25], [70, 136, 1.45], [92, 132, 1.25], [110, 124, 1], [18, 108, 0.8], [122, 108, 0.8]].map(([x, y, s], i) => (
        <path key={i} className={`dz-flick dz-d${i % 3}`} style={{ transformOrigin: `${x}px ${y}px` }} fill="url(#dg-fl)"
          d={`M${x} ${y} c${-9 * s} ${-6 * s} ${-8 * s} ${-18 * s} 0 ${-28 * s} c${2 * s} ${8 * s} ${10 * s} ${10 * s} ${8 * s} ${20 * s} c0 ${5 * s} ${-4 * s} ${8 * s} ${-8 * s} ${8 * s}z`} />
      ))}
    </>
  ),
  moon: (
    <>
      <g className="dz-spin-slow" style={{ transformOrigin: "70px 70px" }}>
        {star(70, 6, 5, "#fff6b0")}{star(128, 70, 4, "#cfe0ff")}{star(70, 134, 4, "#fff6b0")}{star(12, 70, 5, "#cfe0ff")}
        {star(114, 24, 3, "#fff")}{star(26, 116, 3, "#fff")}
      </g>
      <path d="M118 10a22 22 0 1 0 16 34 18 18 0 1 1-16-34z" fill="#ffe680" stroke="#fff6b0" strokeWidth="1.5" className="dz-bob" />
      <circle cx="70" cy="70" r="53" fill="none" stroke="#9bb5ff" strokeWidth="2" strokeDasharray="1 6" />
    </>
  ),
  sakura: (
    <>
      <path d="M4 34 C30 30 40 18 58 6" stroke="#7a4a3a" strokeWidth="4" fill="none" strokeLinecap="round" />
      {[[20, 30], [40, 20], [56, 8], [10, 40]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-5" rx="3.6" ry="5.5" fill="#ffb7d5" transform={`rotate(${a})`} />)}
          <circle r="2" fill="#ff6fa5" />
        </g>
      ))}
      {[[100, 30, 0], [120, 70, 1], [110, 110, 2], [30, 120, 1]].map(([x, y, d], i) => (
        <ellipse key={i} cx={x} cy={y} rx="3.5" ry="5.5" fill="#ffc4dc" className={`dz-petal dz-d${d}`} style={{ transformOrigin: `${x}px ${y}px` }} />
      ))}
    </>
  ),
  hearts: (
    <>
      <g className="dz-spin-slow" style={{ transformOrigin: "70px 70px" }}>
        {heart(70, 4, 1.2, "#ff4d7e")}{heart(130, 66, 0.9, "#ff8fb1")}{heart(70, 128, 1, "#ff4d7e")}{heart(10, 66, 0.9, "#ff8fb1")}
        {heart(114, 20, 0.7, "#ffb3c9")}{heart(26, 112, 0.7, "#ffb3c9")}
      </g>
      <circle cx="70" cy="70" r="53" fill="none" stroke="#ff8fb1" strokeWidth="3" strokeDasharray="3 5" />
    </>
  ),
  headset: (
    <>
      <path d="M22 76 C18 20 122 20 118 76" fill="none" stroke="#1b1f3a" strokeWidth="9" strokeLinecap="round" />
      <path d="M22 76 C18 20 122 20 118 76" fill="none" stroke="#3d5afe" strokeWidth="3" strokeLinecap="round" className="dz-pulse" />
      <rect x="6" y="64" width="20" height="34" rx="8" fill="#1b1f3a" stroke="#00e5ff" strokeWidth="2.5" />
      <rect x="114" y="64" width="20" height="34" rx="8" fill="#1b1f3a" stroke="#00e5ff" strokeWidth="2.5" />
      <g className="dz-eq" fill="#00e5ff">
        <rect x="11" y="74" width="2.5" height="14" /><rect x="15" y="70" width="2.5" height="22" /><rect x="19" y="76" width="2.5" height="10" />
        <rect x="119" y="74" width="2.5" height="14" /><rect x="123" y="70" width="2.5" height="22" /><rect x="127" y="76" width="2.5" height="10" />
      </g>
    </>
  ),
  portal: (
    <>
      <defs>
        <radialGradient id="dg-portal"><stop offset=".72" stopColor="#7c4dff" stopOpacity="0" /><stop offset=".86" stopColor="#7c4dff" /><stop offset="1" stopColor="#00e5ff" stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="70" cy="70" r="68" fill="url(#dg-portal)" className="dz-pulse" />
      <g className="dz-spin" style={{ transformOrigin: "70px 70px" }}>
        <circle cx="70" cy="70" r="56" fill="none" stroke="#b388ff" strokeWidth="3" strokeDasharray="30 10 4 10" />
      </g>
      <g className="dz-spin-rev" style={{ transformOrigin: "70px 70px" }}>
        <circle cx="70" cy="70" r="62" fill="none" stroke="#00e5ff" strokeWidth="1.6" strokeDasharray="14 18" />
      </g>
    </>
  ),
  bolt: (
    <>
      <circle cx="70" cy="70" r="53" fill="none" stroke="#00e5ff" strokeWidth="2.5" opacity=".7" />
      <g fill="none" stroke="#b2fcff" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
        <path className="dz-zap" d="M108 10 L98 30 L110 30 L96 54" />
        <path className="dz-zap dz-d1" d="M16 92 L30 100 L22 108 L36 120" />
        <path className="dz-zap dz-d2" d="M128 96 L118 104 L128 110 L114 124" />
      </g>
      <path d="M116 4 L104 26 L116 26 L100 50" fill="none" stroke="#fff176" strokeWidth="4" strokeLinejoin="round" className="dz-zap dz-d1" />
    </>
  ),
  bubbles: (
    <>
      <circle cx="70" cy="70" r="53" fill="none" stroke="#4fc3f7" strokeWidth="3" opacity=".6" />
      {[[22, 120, 7, 0], [116, 126, 5, 1], [128, 90, 4, 2], [12, 80, 4, 1], [100, 116, 3, 0], [40, 132, 3.5, 2]].map(([x, y, r, d], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="rgba(255,255,255,.25)" stroke="#b3ecff" strokeWidth="1.5" className={`dz-rise dz-d${d}`} />
      ))}
      <text x="104" y="30" fontSize="18" className="dz-bob">🐠</text>
    </>
  ),
  leaf: (
    <>
      <circle cx="70" cy="70" r="53" fill="none" stroke="#6b8e23" strokeWidth="3" />
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        const x = 70 + Math.cos(a) * 54;
        const y = 70 + Math.sin(a) * 54;
        return <ellipse key={i} cx={x} cy={y} rx="7" ry="3.4" fill={i % 2 ? "#7cb342" : "#aed581"} transform={`rotate(${(a * 180) / Math.PI + 60} ${x} ${y})`} />;
      })}
      <circle cx="104" cy="22" r="4" fill="#ff7043" /><circle cx="36" cy="118" r="3.5" fill="#ffca28" />
    </>
  ),
  rainbow: (
    <>
      {["#ff4d5e", "#ffb84d", "#ffe94d", "#4dff88", "#4dc3ff", "#9b6bff"].map((c, i) => (
        <path key={c} d={`M${8 + i * 4} 70 A${62 - i * 4} ${62 - i * 4} 0 0 1 ${132 - i * 4} 70`} fill="none" stroke={c} strokeWidth="4" />
      ))}
      <text x="0" y="82" fontSize="16" className="dz-bob">☁️</text>
      <text x="116" y="82" fontSize="16" className="dz-bob dz-d1">☁️</text>
    </>
  )
};

export const DECORATIONS = [
  { id: "crown", label: "Vương miện" },
  { id: "frost", label: "Bông tuyết" },
  { id: "spooky", label: "Bí ngô & dơi" },
  { id: "neko", label: "Tai mèo" },
  { id: "halo", label: "Thiên thần" },
  { id: "neon", label: "Vòng neon" },
  { id: "flame", label: "Ngọn lửa" },
  { id: "moon", label: "Trăng sao" },
  { id: "sakura", label: "Hoa đào" },
  { id: "hearts", label: "Trái tim" },
  { id: "headset", label: "Tai nghe" },
  { id: "portal", label: "Cổng không gian" },
  { id: "bolt", label: "Tia sét" },
  { id: "bubbles", label: "Bong bóng" },
  { id: "leaf", label: "Vòng lá" },
  { id: "rainbow", label: "Cầu vồng" },
  ...GEN_DECORATIONS
];

export function Decoration({ id }) {
  const art = DECOS[id] || genDecorationArt(id);
  if (!art) return null;
  return (
    <svg className={`lk-deco lk-deco-${id}`} viewBox="0 0 140 140" aria-hidden="true">
      {art}
    </svg>
  );
}

/* ---------- Avatar with photo + decoration ---------- */
export function LookAvatar({ uid, name, color, size = 40, presence, look: lookProp, deco = true, className = "" }) {
  const stored = useLook(uid);
  const look = lookProp || stored;
  const [broken, setBroken] = React.useState(false);
  const src = !broken && look.avatar;
  React.useEffect(() => setBroken(false), [look.avatar]);
  return (
    <span className={`lk-av${className ? ` ${className}` : ""}`} style={{ width: size, height: size }}>
      <span className="lk-av-face" style={{ background: src ? "#111" : color || "var(--accent, #1d63dc)", fontSize: size * 0.4 }}>
        {src ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : initialsOf(name || "?")}
      </span>
      {deco && look.deco && size >= 22 && <Decoration id={look.deco} />}
      {presence && <i className={`lk-presence is-${presence}`} aria-hidden="true" />}
    </span>
  );
}

/* ---------- Styled display name ---------- */
export function nameStyle(look) {
  if (!look) return {};
  const style = {};
  const font = FONT_MAP.get(look.nameFont);
  if (font && font.id !== "none") {
    if (font.gf) ensureFont(font.gf);
    style.fontFamily = font.family;
  }
  const col = COLOR_MAP.get(look.nameColor);
  if (look.nameColor === "custom" && look.nameHex) style.color = look.nameHex;
  else if (col && col.css) Object.assign(style, col.css);
  else if (col && col.grad) {
    style.backgroundImage = col.grad;
    style.WebkitBackgroundClip = "text";
    style.backgroundClip = "text";
    style.color = "transparent";
    style.WebkitTextFillColor = "transparent";
  }
  return style;
}
export function nameClass(look) {
  const col = look && COLOR_MAP.get(look.nameColor);
  return col && col.anim ? `lk-name is-${col.anim}` : "lk-name";
}
export function LookName({ uid, look: lookProp, children, as: Tag = "span", className = "" }) {
  const stored = useLook(uid);
  const look = lookProp || stored;
  return (
    <Tag className={`${nameClass(look)}${className ? ` ${className}` : ""}`} style={nameStyle(look)}>
      {children}
    </Tag>
  );
}

/* ---------- Banner ---------- */
export function LookBanner({ look, fallback = "#1d63dc", className = "", children }) {
  const l = look || {};
  if (l.banner === "image" && l.bannerImg) {
    return (
      <div className={`lk-banner is-image ${className}`} style={{ backgroundImage: `url(${l.bannerImg})` }}>
        {children}
      </div>
    );
  }
  const gb = l.banner && genBanner(l.banner);
  if (gb) {
    return (
      <div className={`lk-banner ${gb.cls} ${className}`} style={gb.style}>
        <i className="lk-bn-fx" aria-hidden="true" />
        {children}
      </div>
    );
  }
  if (l.banner && BANNER_IDS.has(l.banner)) {
    return (
      <div className={`lk-banner lk-bn-${l.banner} ${className}`}>
        <i className="lk-bn-fx" aria-hidden="true" />
        {children}
      </div>
    );
  }
  const bg = l.c1 ? `linear-gradient(135deg, ${l.c1}, ${l.c2 || l.c1})` : fallback;
  return (
    <div className={`lk-banner ${className}`} style={{ background: bg }}>
      {children}
    </div>
  );
}

/* Profile card colours + frame class */
export function cardStyle(look) {
  if (!look || !look.c1) return undefined;
  return { "--lk-c1": look.c1, "--lk-c2": look.c2 || look.c1 };
}
export function frameClass(look) {
  if (!look || !look.frame || !FRAME_IDS.has(look.frame)) return "";
  const g = genFrame(look.frame);
  return g ? g.cls : `lk-frame lk-fr-${look.frame}`;
}
export function frameStyle(look) {
  const g = look && look.frame && genFrame(look.frame);
  return g ? g.style : undefined;
}
