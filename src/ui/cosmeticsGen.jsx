import React from "react";

/* ======================================================================
   Generated cosmetics: every shape / pattern comes in every palette, so each
   category has well over 100 choices while the bundle stays small.
   Ids are short, lowercase and match the server's /^[a-z0-9-]{1,32}$/.
   ====================================================================== */

export const PALETTES = [
  { id: "pink", label: "Hồng", c: ["#ff6fb1", "#ffd1e6", "#e0217a"] },
  { id: "sky", label: "Xanh trời", c: ["#38b6ff", "#d3f0ff", "#1d63dc"] },
  { id: "mint", label: "Bạc hà", c: ["#2fd39a", "#cbf8e8", "#0f9d6c"] },
  { id: "gold", label: "Vàng kim", c: ["#f5b014", "#fff3b0", "#b97800"] },
  { id: "violet", label: "Tím", c: ["#9b6bff", "#e6dbff", "#6a2fe0"] },
  { id: "red", label: "Đỏ", c: ["#ff4d5e", "#ffd3d8", "#c81d32"] },
  { id: "orange", label: "Cam", c: ["#ff8a3d", "#ffe2cc", "#d95400"] },
  { id: "cyan", label: "Ngọc", c: ["#22e3f0", "#cffcff", "#0891b2"] },
  { id: "ice", label: "Băng", c: ["#a8e4ff", "#ffffff", "#5ab4e6"] },
  { id: "night", label: "Đêm", c: ["#6372ff", "#b9c2ff", "#23206b"] },
  { id: "lime", label: "Chanh", c: ["#a3e635", "#eefcd2", "#4d7c0f"] },
  { id: "candy", label: "Kẹo", c: ["#f093fb", "#ffe6fd", "#f5576c"] },
  { id: "silver", label: "Bạc", c: ["#d9dee7", "#ffffff", "#7b8494"] }
];
const PAL = Object.fromEntries(PALETTES.map((p) => [p.id, p]));

/* ---------------------------------------------------------------- decorations */
const star = (x, y, r, fill, cls = "", key) => (
  <path key={key} className={cls} style={{ transformOrigin: `${x}px ${y}px` }} fill={fill}
    d={`M${x} ${y - r}L${x + r * 0.28} ${y - r * 0.28}L${x + r} ${y}L${x + r * 0.28} ${y + r * 0.28}L${x} ${y + r}L${x - r * 0.28} ${y + r * 0.28}L${x - r} ${y}L${x - r * 0.28} ${y - r * 0.28}Z`} />
);
const heart = (x, y, s, fill, key) => (
  <path key={key} fill={fill} transform={`translate(${x} ${y}) scale(${s})`} d="M0 3C-2-1-8-1-8 4c0 4 5 7 8 10 3-3 8-6 8-10 0-5-6-5-8-1z" />
);
const ring = (a, w = 3, dash) => <circle cx="70" cy="70" r="53" fill="none" stroke={a} strokeWidth={w} strokeDasharray={dash} />;
const around = (n, r, fn) => Array.from({ length: n }, (_, i) => {
  const t = (i / n) * Math.PI * 2 - Math.PI / 2;
  return fn(70 + Math.cos(t) * r, 70 + Math.sin(t) * r, i, t);
});

const SHAPES = {
  orbit: { label: "Quỹ đạo", art: ([a, b, c], g) => (
    <>
      <defs><linearGradient id={g} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={b} /><stop offset="1" stopColor={a} /></linearGradient></defs>
      {ring(`url(#${g})`, 4)}
      <g className="dz-spin" style={{ transformOrigin: "70px 70px" }}>
        <circle cx="70" cy="70" r="61" fill="none" stroke={a} strokeWidth="1" strokeDasharray="2 6" opacity=".7" />
        <circle cx="70" cy="9" r="6" fill={a} stroke={b} strokeWidth="2" /><circle cx="131" cy="70" r="3.5" fill={c} /><circle cx="27" cy="113" r="4.5" fill={b} />
      </g>
    </>
  ) },
  stars: { label: "Sao xoay", art: ([a, b]) => (
    <>
      {ring(a, 2.5, "1 5")}
      <g className="dz-spin-slow" style={{ transformOrigin: "70px 70px" }}>
        {around(8, 60, (x, y, i) => star(x, y, i % 2 ? 4 : 6.5, i % 2 ? b : a, `dz-twinkle dz-d${i % 3}`, i))}
      </g>
    </>
  ) },
  hearts: { label: "Tim bay", art: ([a, b, c]) => (
    <>
      {ring(b, 3, "3 5")}
      <g className="dz-spin-slow" style={{ transformOrigin: "70px 70px" }}>
        {around(6, 60, (x, y, i) => heart(x, y - 6, i % 2 ? 0.8 : 1.1, i % 2 ? b : a, i))}
      </g>
      <g className="dz-bob">{heart(118, 16, 0.9, c, "x")}</g>
    </>
  ) },
  petals: { label: "Cánh hoa", art: ([a, b, c]) => (
    <>
      {around(14, 56, (x, y, i, t) => <ellipse key={i} cx={x} cy={y} rx="7.5" ry="3.6" fill={i % 2 ? a : b} transform={`rotate(${(t * 180) / Math.PI + 90} ${x} ${y})`} />)}
      {[[112, 22, 0], [24, 30, 1], [120, 116, 2]].map(([x, y, d], i) => (
        <ellipse key={`p${i}`} cx={x} cy={y} rx="3.4" ry="5.4" fill={c} className={`dz-petal dz-d${d}`} style={{ transformOrigin: `${x}px ${y}px` }} />
      ))}
    </>
  ) },
  sparkle: { label: "Lấp lánh", art: ([a, b, c]) => (
    <>
      {ring(a, 1.6)}
      {[[114, 22, 9], [26, 30, 6], [128, 92, 5], [18, 104, 7.5], [96, 128, 4.5], [70, 4, 4]].map(([x, y, r], i) => star(x, y, r, [a, b, c][i % 3], `dz-twinkle dz-d${i % 3}`, i))}
    </>
  ) },
  cat: { label: "Tai mèo", art: ([a, b, c]) => (
    <>
      <path d="M26 44 L30 6 L58 26 Z" fill={a} stroke="#fff" strokeWidth="2" strokeLinejoin="round" className="dz-ear-l" style={{ transformOrigin: "40px 34px" }} />
      <path d="M33 34 L35 15 L50 26 Z" fill={b} />
      <path d="M114 44 L110 6 L82 26 Z" fill={a} stroke="#fff" strokeWidth="2" strokeLinejoin="round" className="dz-ear-r" style={{ transformOrigin: "100px 34px" }} />
      <path d="M107 34 L105 15 L90 26 Z" fill={b} />
      <g stroke={c} strokeWidth="2" strokeLinecap="round" opacity=".85"><line x1="6" y1="84" x2="28" y2="88" /><line x1="4" y1="96" x2="27" y2="95" /><line x1="134" y1="84" x2="112" y2="88" /><line x1="136" y1="96" x2="113" y2="95" /></g>
    </>
  ) },
  bunny: { label: "Tai thỏ", art: ([a, b]) => (
    <>
      <g className="dz-ear-l" style={{ transformOrigin: "48px 30px" }}><ellipse cx="46" cy="4" rx="11" ry="26" fill={a} stroke="#fff" strokeWidth="2" transform="rotate(-14 46 4)" /><ellipse cx="46" cy="6" rx="5" ry="17" fill={b} transform="rotate(-14 46 6)" /></g>
      <g className="dz-ear-r" style={{ transformOrigin: "92px 30px" }}><ellipse cx="94" cy="4" rx="11" ry="26" fill={a} stroke="#fff" strokeWidth="2" transform="rotate(14 94 4)" /><ellipse cx="94" cy="6" rx="5" ry="17" fill={b} transform="rotate(14 94 6)" /></g>
    </>
  ) },
  horns: { label: "Sừng nhỏ", art: ([a, b, c]) => (
    <>
      <path d="M38 30 C30 18 32 6 42 0 C40 10 46 18 52 24 Z" fill={a} stroke={c} strokeWidth="1.5" />
      <path d="M102 30 C110 18 108 6 98 0 C100 10 94 18 88 24 Z" fill={a} stroke={c} strokeWidth="1.5" />
      {ring(b, 2, "6 4")}
      <path d="M122 118 q8 4 6 12 q-4 -6 -10 -4 z" fill={a} className="dz-bob" />
    </>
  ) },
  wings: { label: "Đôi cánh", art: ([a, b]) => (
    <>
      <g className="dz-wing-l" style={{ transformOrigin: "22px 76px" }} fill={b} stroke={a} strokeWidth="1.8">
        <path d="M22 66 C0 52 -4 80 0 96 C8 88 12 90 14 98 C16 90 20 90 26 94 Z" />
        <path d="M18 72 C8 66 6 78 8 86" fill="none" />
      </g>
      <g className="dz-wing-r" style={{ transformOrigin: "118px 76px" }} fill={b} stroke={a} strokeWidth="1.8">
        <path d="M118 66 C140 52 144 80 140 96 C132 88 128 90 126 98 C124 90 120 90 114 94 Z" />
        <path d="M122 72 C132 66 134 78 132 86" fill="none" />
      </g>
      {ring(a, 1.5, "1 4")}
    </>
  ) },
  crown: { label: "Vương miện", art: ([a, b, c], g) => (
    <>
      <defs><linearGradient id={g} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={b} /><stop offset="1" stopColor={a} /></linearGradient></defs>
      <path d="M46 24 L52 6 L61 17 L70 2 L79 17 L88 6 L94 24 Z" fill={`url(#${g})`} stroke={c} strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="70" cy="15" r="3.2" fill="#fff" /><circle cx="56" cy="18" r="2.2" fill={c} /><circle cx="84" cy="18" r="2.2" fill={c} />
      {ring(a, 3)}
      {star(116, 34, 5, b, "dz-twinkle")}
    </>
  ) },
  bubbles: { label: "Bong bóng", art: ([a, b]) => (
    <>
      {ring(a, 2.5, "8 4")}
      {[[22, 120, 7, 0], [116, 126, 5, 1], [128, 90, 4, 2], [12, 80, 4.5, 1], [100, 116, 3, 0], [40, 132, 3.5, 2], [124, 40, 5, 0]].map(([x, y, r, d], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={b} fillOpacity=".35" stroke={a} strokeWidth="1.5" className={`dz-rise dz-d${d}`} />
      ))}
    </>
  ) },
  notes: { label: "Nốt nhạc", art: ([a, b, c]) => (
    <>
      {ring(a, 2, "10 3 2 3")}
      {[[110, 26, "♪", 18, 0], [20, 40, "♫", 16, 1], [124, 104, "♬", 15, 2], [26, 118, "♩", 14, 1]].map(([x, y, ch, fs, d], i) => (
        <text key={i} x={x} y={y} fontSize={fs} fill={i % 2 ? b : c} stroke={a} strokeWidth=".6" className={`dz-bob dz-d${d}`} textAnchor="middle">{ch}</text>
      ))}
    </>
  ) }
};

export const GEN_DECORATIONS = [];
const GEN_DECO_ART = {};
for (const [shape, def] of Object.entries(SHAPES)) {
  for (const p of PALETTES) {
    const id = `g-${shape}-${p.id}`;
    GEN_DECORATIONS.push({ id, label: `${def.label} ${p.label}`, group: def.label });
    GEN_DECO_ART[id] = { shape, pal: p.id };
  }
}
export function genDecorationArt(id) {
  const d = GEN_DECO_ART[id];
  if (!d) return null;
  return SHAPES[d.shape].art(PAL[d.pal].c, `gd-${id}`);
}

/* ---------------------------------------------------------------- frames */
const FRAME_TYPES = [
  ["glow", "Phát sáng"], ["duo", "Chuyển sắc"], ["spin", "Xoay vòng"], ["dash", "Nét đứt"], ["double", "Viền đôi"],
  ["pulse", "Nhịp đập"], ["dots", "Chấm bi"], ["corners", "Góc khung"], ["shimmer", "Ánh kim"], ["stitch", "Đường may"]
];
export const GEN_FRAMES = [];
const GEN_FRAME = {};
for (const [type, label] of FRAME_TYPES) {
  for (const p of PALETTES) {
    const id = `x-${type}-${p.id}`;
    GEN_FRAMES.push({ id, label: `${label} ${p.label}`, group: label });
    GEN_FRAME[id] = { type, c: PAL[p.id].c };
  }
}
export function genFrame(id) {
  const f = GEN_FRAME[id];
  if (!f) return null;
  return { cls: `lk-frame lk-frx lk-frx-${f.type}`, style: { "--f1": f.c[0], "--f2": f.c[1], "--f3": f.c[2] } };
}

/* ---------------------------------------------------------------- banners */
const BANNER_TYPES = [
  ["grad", "Chuyển sắc"], ["radial", "Ánh tâm"], ["stripes", "Sọc chạy"], ["dots", "Chấm bi"],
  ["waves", "Sóng"], ["grid", "Lưới neon"], ["sparkle", "Lấp lánh"], ["mesh", "Mây màu"]
];
export const GEN_BANNERS = [];
const GEN_BANNER = {};
for (const [type, label] of BANNER_TYPES) {
  for (const p of PALETTES) {
    const id = `x-${type}-${p.id}`;
    GEN_BANNERS.push({ id, label: `${label} ${p.label}`, group: label });
    GEN_BANNER[id] = { type, c: PAL[p.id].c };
  }
}
export function genBanner(id) {
  const b = GEN_BANNER[id];
  if (!b) return null;
  return { cls: `lk-bnx lk-bnx-${b.type}`, style: { "--b1": b.c[0], "--b2": b.c[1], "--b3": b.c[2] } };
}

/* ---------------------------------------------------------------- name colours */
const EXTRA_SOLIDS = [
  ["white", "Trắng", "#ffffff"], ["black", "Đen", "#111827"], ["coral", "San hô", "#ff7f6e"], ["peach", "Đào", "#ffb38a"],
  ["teal", "Xanh két", "#14b8a6"], ["indigo", "Chàm", "#4f46e5"], ["brown", "Nâu", "#a0522d"], ["olive", "Ô liu", "#808000"],
  ["lavender", "Oải hương", "#b497ff"], ["navy", "Xanh hải quân", "#1e3a8a"]
];
export const GEN_NAME_COLORS = [];
for (const p of PALETTES) GEN_NAME_COLORS.push({ id: `s-${p.id}`, label: p.label, css: { color: p.c[0] }, group: "Màu đơn" });
for (const p of PALETTES) GEN_NAME_COLORS.push({ id: `d-${p.id}`, label: `${p.label} đậm`, css: { color: p.c[2] }, group: "Màu đơn" });
for (const [id, label, col] of EXTRA_SOLIDS) GEN_NAME_COLORS.push({ id: `s-${id}`, label, css: { color: col }, group: "Màu đơn" });
for (let i = 0; i < PALETTES.length; i++) {
  for (let j = i + 1; j < PALETTES.length; j++) {
    const A = PALETTES[i];
    const B = PALETTES[j];
    GEN_NAME_COLORS.push({ id: `g-${A.id}-${B.id}`, label: `${A.label} → ${B.label}`, grad: `linear-gradient(90deg,${A.c[0]},${B.c[0]})`, group: "Chuyển sắc" });
  }
}
for (const p of PALETTES) GEN_NAME_COLORS.push({ id: `f-${p.id}`, label: `${p.label} chảy ✨`, grad: `linear-gradient(90deg,${p.c[0]},${p.c[1]},${p.c[2]},${p.c[0]})`, anim: "flow", group: "Hiệu ứng" });
for (const p of PALETTES) GEN_NAME_COLORS.push({ id: `n-${p.id}`, label: `Neon ${p.label} ✨`, css: { color: p.c[0], "--lk-glow": p.c[0] }, anim: "glow", group: "Hiệu ứng" });
for (const p of PALETTES) GEN_NAME_COLORS.push({ id: `w-${p.id}`, label: `${p.label} lấp lánh ✨`, grad: `linear-gradient(100deg,${p.c[2]} 20%,${p.c[1]} 40%,${p.c[0]} 60%,${p.c[2]} 80%)`, anim: "shine", group: "Hiệu ứng" });

/* ---------------------------------------------------------------- profile colour pairs */
export const GEN_SWATCHES = [];
for (let i = 0; i < PALETTES.length; i++) {
  GEN_SWATCHES.push([PALETTES[i].c[0], PALETTES[i].c[2]]);
  for (let j = i + 1; j < PALETTES.length; j++) GEN_SWATCHES.push([PALETTES[i].c[0], PALETTES[j].c[0]]);
}
for (const p of PALETTES) GEN_SWATCHES.push([p.c[2], "#0b1020"]);

/* ---------------------------------------------------------------- name fonts (Google Fonts, loaded on demand) */
const FONT_FAMILIES = [
  "Be Vietnam Pro", "Montserrat", "Montserrat Alternates", "Nunito", "Quicksand", "Roboto", "Roboto Slab", "Roboto Mono", "Merriweather", "Oswald",
  "Raleway", "Josefin Sans", "Lexend", "Lexend Deca", "Lexend Zetta", "Lexend Giga", "Mali", "Sriracha", "Chakra Petch", "Bai Jamjuree",
  "Kanit", "Saira", "Saira Stencil One", "Play", "Philosopher", "Pangolin", "Grandstander", "Fuzzy Bubbles", "Shantell Sans", "Coiny",
  "Chonburi", "Pattaya", "Taviraj", "Trirong", "Athiti", "Krub", "KoHo", "Kodchasan", "Niramit", "Fahkwang",
  "Srisakdi", "Thasadith", "K2D", "Mitr", "Prompt", "Pridi", "Maitree", "Sarabun", "Charmonman", "Arsenal",
  "Podkova", "Prata", "Yeseva One", "Anton", "Great Vibes", "Vujahday Script", "Updock", "Moon Dance", "Square Peg", "Explora",
  "Ingrid Darling", "Babylonica", "Puppies Play", "Twinkle Star", "Kolker Brush", "Grape Nuts", "Imperial Script", "Island Moments", "Love Light", "Water Brush",
  "Hurricane", "Comforter", "Comforter Brush", "Festive", "Fuggles", "Gwendolyn", "Inspiration", "Ballet", "Birthstone", "Birthstone Bounce",
  "Mea Culpa", "Meow Script", "Ms Madi", "Lavishly Yours", "Send Flowers", "Splash", "Tapestry", "The Nautigal", "Whisper", "Waterfall",
  "Smooch", "Sedgwick Ave", "Sedgwick Ave Display", "Paytone One", "Big Shoulders Display", "Darker Grotesque", "Tektur", "Pixelify Sans", "Lora", "Space Grotesk",
  "Inter", "Open Sans", "Noto Serif", "Alegreya", "Amatic SC", "EB Garamond", "Dosis", "Asap", "Barlow", "Encode Sans",
  "Exo 2", "Signika", "Cabin", "Lemonada", "Vina Sans", "Shalimar", "Luxurious Roman", "Estonia", "Passions Conflict", "Bungee Shade",
  "Bungee Inline", "Bungee Outline", "Bungee Spice", "Baloo Bhai 2", "Baloo Chettan 2", "Baloo Da 2", "Baloo Paaji 2", "Baloo Tamma 2", "Baloo Thambi 2", "Baloo Bhaijaan 2"
];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
export const GEN_FONTS = FONT_FAMILIES.map((f) => ({ id: `f-${slug(f)}`.slice(0, 32), label: f, family: `'${f}', system-ui, sans-serif`, gf: f }));

/* Google Fonts: one stylesheet per family so a missing one can't break the rest.
   Font files only download once text in that font is actually on screen. */
const loaded = new Set();
export function ensureFont(family) {
  if (!family || typeof document === "undefined" || loaded.has(family)) return;
  loaded.add(family);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${String(family).replace(/ /g, "+")}&display=swap`;
  document.head.appendChild(link);
}
