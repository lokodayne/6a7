/* 6A7 audio engine — everything is synthesized live with the Web Audio API:
   - generative music "scenes" (no audio files needed)
   - admin-uploaded tracks streamed through the same graph
   - ambient soundscapes (rain, wind, waves) from filtered noise
   - tiny UI sound effects
   An AnalyserNode feeds the visualizer. Nothing starts until a user gesture. */

let ctx = null;
let master = null;
let musicBus = null;
let ambientBus = null;
let analyser = null;
let sfxEnabled = false;
const listeners = new Set();

const state = {
  playing: false,
  source: "scene", // scene | track
  index: 0,
  volume: 0.55,
  muted: false,
  ambient: { rain: 0, wind: 0, waves: 0 },
  tracks: []
};

function emit() {
  listeners.forEach((fn) => fn({ ...state, ambient: { ...state.ambient } }));
}
export function subscribeAudio(fn) {
  listeners.add(fn);
  fn({ ...state });
  return () => listeners.delete(fn);
}
export const getAudioState = () => state;

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  analyser = ctx.createAnalyser();
  analyser.fftSize = 128;
  analyser.smoothingTimeConstant = 0.82;
  musicBus = ctx.createGain();
  ambientBus = ctx.createGain();
  musicBus.connect(master);
  ambientBus.connect(master);
  master.connect(analyser);
  analyser.connect(ctx.destination);
  applyVolume();
  return ctx;
}
export const getAnalyser = () => analyser;

function applyVolume() {
  if (!master) return;
  const v = state.muted ? 0 : state.volume;
  master.gain.setTargetAtTime(v, ctx.currentTime, 0.08);
}

/* ---------- noise buffer shared by ambient + percussion ---------- */
let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    last = (last + 0.02 * w) / 1.02; // brown-ish
    d[i] = last * 3.5 * 0.6 + w * 0.4 * 0.25;
  }
  return noiseBuf;
}

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function voice(freq, t, dur, { type = "sine", gain = 0.12, attack = 0.02, release = 0.6, cutoff = 2400, dest = musicBus, detune = 0 } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const f = ctx.createBiquadFilter();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = detune;
  f.type = "lowpass";
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
  o.connect(f).connect(g).connect(dest);
  o.start(t);
  o.stop(t + dur + release + 0.05);
}

function perc(t, { hp = 6000, gain = 0.05, dur = 0.05 } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = noise();
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(musicBus);
  s.start(t, Math.random());
  s.stop(t + dur + 0.02);
}

function kick(t, gain = 0.3) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(musicBus);
  o.start(t);
  o.stop(t + 0.32);
}

/* ---------- Generative scenes ---------- */
const PENTA = [0, 2, 4, 7, 9];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const SCENES = [
  {
    id: "dawn",
    vi: "Bình minh sân trường",
    en: "Schoolyard Dawn",
    bpm: 64,
    chords: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 69]],
    step(t, beat, bar, spb) {
      if (beat === 0) this.chords[bar % 4].forEach((n, i) => voice(midi(n - 12), t, spb * 3.6, { type: "triangle", gain: 0.035, attack: 0.8, release: 1.6, cutoff: 1200, detune: i * 3 }));
      if (Math.random() < 0.45) voice(midi(72 + pick(PENTA) + (Math.random() < 0.3 ? 12 : 0)), t + (Math.random() < 0.5 ? spb / 2 : 0), 0.2, { gain: 0.05, release: 1.2, cutoff: 3200 });
    }
  },
  {
    id: "lofi",
    vi: "Lofi giờ ra chơi",
    en: "Recess Lo-fi",
    bpm: 78,
    chords: [[62, 65, 69, 72], [55, 59, 62, 65], [60, 64, 67, 71], [57, 60, 64, 67]],
    step(t, beat, bar, spb) {
      const ch = this.chords[bar % 4];
      if (beat === 0) ch.forEach((n, i) => voice(midi(n), t, spb * 3.4, { type: "sine", gain: 0.03, attack: 0.05, release: 0.9, cutoff: 900, detune: (i - 2) * 6 }));
      if (beat === 0 || beat === 2) kick(t, 0.22);
      if (beat === 1 || beat === 3) perc(t, { hp: 1800, gain: 0.06, dur: 0.12 });
      perc(t + spb / 2, { hp: 7000, gain: 0.018, dur: 0.04 });
      if (beat % 2 === 0) voice(midi(ch[0] - 24), t, spb * 1.6, { type: "triangle", gain: 0.08, release: 0.2, cutoff: 400 });
      if (Math.random() < 0.3) voice(midi(ch[Math.floor(Math.random() * 4)] + 12), t + spb * 0.5, 0.15, { type: "triangle", gain: 0.03, release: 0.5, cutoff: 1800 });
    }
  },
  {
    id: "night",
    vi: "Piano đêm hè",
    en: "Summer Night Piano",
    bpm: 70,
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
    step(t, beat, bar, spb) {
      const ch = this.chords[bar % 4];
      voice(midi(ch[beat % 3] + (beat === 3 ? 12 : 0)), t, 0.3, { type: "triangle", gain: 0.06, release: 1.6, cutoff: 1900 });
      if (beat === 0) voice(midi(ch[0] - 12), t, spb * 3, { type: "sine", gain: 0.06, release: 1.5, cutoff: 600 });
      if (Math.random() < 0.35) voice(midi(69 + pick(PENTA) + 12), t + spb * 0.5, 0.2, { type: "sine", gain: 0.035, release: 1.8, cutoff: 3000 });
    }
  },
  {
    id: "musicbox",
    vi: "Hộp nhạc hoài niệm",
    en: "Nostalgic Music Box",
    bpm: 96,
    chords: [[72, 76, 79, 84], [69, 72, 76, 81], [65, 69, 72, 77], [67, 71, 74, 79]],
    step(t, beat, bar) {
      const ch = this.chords[bar % 4];
      voice(midi(ch[beat]), t, 0.08, { type: "sine", gain: 0.05, attack: 0.005, release: 1.1, cutoff: 6000 });
      voice(midi(ch[beat] + 12), t, 0.05, { type: "sine", gain: 0.012, attack: 0.005, release: 0.8, cutoff: 8000 });
      if (beat === 0) voice(midi(ch[0] - 24), t, 1.2, { type: "sine", gain: 0.05, release: 1.4, cutoff: 500 });
    }
  }
];

let sched = null;
let trackEl = null;
let trackNode = null;

function stopAll() {
  if (sched) {
    window.clearInterval(sched.id);
    sched = null;
  }
  if (trackEl) {
    trackEl.pause();
  }
}

function startScene(scene) {
  const spb = 60 / scene.bpm;
  let next = ctx.currentTime + 0.12;
  let beat = 0;
  let bar = 0;
  const id = window.setInterval(() => {
    while (next < ctx.currentTime + 0.25) {
      scene.step(next, beat, bar, spb);
      next += spb;
      beat = (beat + 1) % 4;
      if (beat === 0) bar++;
    }
  }, 60);
  sched = { id };
}

function startTrack(track) {
  if (!trackEl) {
    trackEl = new Audio();
    trackEl.crossOrigin = "anonymous";
    trackEl.preload = "none";
    trackEl.addEventListener("ended", () => next());
    trackNode = ctx.createMediaElementSource(trackEl);
    trackNode.connect(musicBus);
  }
  trackEl.src = `/api/v2/media/${encodeURIComponent(track.mediaId)}`;
  trackEl.play().catch(() => {});
}

export function playlist() {
  return [
    ...SCENES.map((s) => ({ kind: "scene", id: s.id, vi: s.vi, en: s.en })),
    ...state.tracks.filter((t) => t.mediaId).map((t) => ({ kind: "track", id: t.id, vi: t.title, en: t.title, artist: t.artist, mediaId: t.mediaId }))
  ];
}

export function setTracks(tracks) {
  state.tracks = Array.isArray(tracks) ? tracks : [];
  emit();
}

export function play(index = state.index) {
  if (!ensureCtx()) return;
  ctx.resume();
  stopAll();
  const list = playlist();
  const i = ((index % list.length) + list.length) % list.length;
  const item = list[i];
  state.index = i;
  state.source = item.kind;
  if (item.kind === "scene") startScene(SCENES.find((s) => s.id === item.id));
  else startTrack(item);
  state.playing = true;
  emit();
}

export function pause() {
  stopAll();
  state.playing = false;
  emit();
}
export function toggle() {
  if (state.playing) pause();
  else play();
}
export function next() {
  play(state.index + 1);
}
export function prev() {
  play(state.index - 1);
}
export function setVolume(v) {
  state.volume = Math.max(0, Math.min(1, Number(v)));
  applyVolume();
  emit();
}
export function setMuted(m) {
  state.muted = Boolean(m);
  applyVolume();
  emit();
}

/* ---------- Ambient soundscapes ---------- */
const ambientNodes = {};
function buildAmbient(kind) {
  const src = ctx.createBufferSource();
  src.buffer = noise();
  src.loop = true;
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  g.gain.value = 0;
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  if (kind === "rain") {
    f.type = "highpass";
    f.frequency.value = 900;
    lfo.frequency.value = 0.15;
    lfoGain.gain.value = 120;
  } else if (kind === "wind") {
    f.type = "bandpass";
    f.frequency.value = 500;
    f.Q.value = 0.8;
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 300;
  } else {
    f.type = "lowpass";
    f.frequency.value = 700;
    lfo.frequency.value = 0.11;
    lfoGain.gain.value = 450;
  }
  lfo.connect(lfoGain).connect(f.frequency);
  src.connect(f).connect(g).connect(ambientBus);
  src.start(0, Math.random() * 1.5);
  lfo.start();
  return { g };
}
export function setAmbient(kind, level) {
  if (!ensureCtx()) return;
  ctx.resume();
  state.ambient[kind] = Math.max(0, Math.min(1, Number(level)));
  if (!ambientNodes[kind]) ambientNodes[kind] = buildAmbient(kind);
  const scale = kind === "rain" ? 0.35 : kind === "wind" ? 0.5 : 0.6;
  ambientNodes[kind].g.gain.setTargetAtTime(state.ambient[kind] * scale, ctx.currentTime, 0.4);
  emit();
}

/* ---------- UI sound effects ---------- */
export function setSfxEnabled(on) {
  sfxEnabled = Boolean(on);
}
export function sfx(type = "tap") {
  if (!sfxEnabled) return;
  if (!ensureCtx()) return;
  ctx.resume();
  const t = ctx.currentTime;
  const out = master;
  if (type === "tap") voice(1320, t, 0.01, { gain: 0.04, attack: 0.003, release: 0.06, cutoff: 5000, dest: out });
  else if (type === "success") {
    voice(880, t, 0.06, { gain: 0.05, attack: 0.005, release: 0.2, dest: out });
    voice(1318, t + 0.08, 0.08, { gain: 0.05, attack: 0.005, release: 0.3, dest: out });
  } else if (type === "error") voice(220, t, 0.12, { type: "triangle", gain: 0.06, release: 0.2, dest: out });
  else if (type === "whoosh") {
    const s = ctx.createBufferSource();
    s.buffer = noise();
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    s.connect(f).connect(g).connect(out);
    s.start(t);
    s.stop(t + 0.32);
  }
}
