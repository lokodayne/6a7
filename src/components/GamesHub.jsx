import FileDrop from "../ui/FileDrop";
import React, { useEffect, useRef, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest, validateSlugClient } from "../lib/api";

/* ========================================================================
   1 & 2. CAMERA INTERACTIVE AR GAMES (Real Webcam Pixel-Motion Detection + Mouse/Touch Fallback)
   ======================================================================== */
function CameraMotionGame({ mode, onScoreSave }) {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const [status, setStatus] = useState("Nhấn Bắt đầu Camera (hoặc chơi bằng chuột/cảm ứng nếu không có webcam).");
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(40);
  const [usingCamera, setUsingCamera] = useState(false);
  const scoreRef = useRef(0);
  const pointerRef = useRef({ x: 240, y: 180, active: false });

  useEffect(() => {
    if (!running) return undefined;
    let stream = null;
    let rafId = 0;
    let stopped = false;
    scoreRef.current = 0;
    setScore(0);
    setTimeLeft(40);

    const W = 480;
    const H = 340;
    const off = document.createElement("canvas");
    off.width = 96;
    off.height = 68;
    const offCtx = off.getContext("2d", { willReadFrequently: true });
    let prevFrame = null;

    let catcherX = W / 2;
    let items = [];
    if (mode === "bubble") {
      items = Array.from({ length: 7 }, () => ({
        x: 50 + Math.random() * (W - 100),
        y: 50 + Math.random() * (H - 100),
        r: 26 + Math.random() * 14,
        vy: -(0.6 + Math.random() * 1.1),
        color: ["#38bdf8", "#a855f7", "#34d399", "#fbbf24", "#f472b6"][Math.floor(Math.random() * 5)]
      }));
    }

    const startTime = Date.now();
    const timer = window.setInterval(() => {
      const rem = Math.max(0, 40 - Math.floor((Date.now() - startTime) / 1000));
      setTimeLeft(rem);
      if (rem <= 0) {
        setRunning(false);
        onScoreSave(mode === "bubble" ? "AR Đập Bong Bóng Camera" : "AR Bắt Sao Camera", scoreRef.current);
      }
    }, 500);

    (async () => {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" } });
          if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
            setUsingCamera(true);
            setStatus("📷 Đang dùng Camera AR — Hãy vẫy tay / di chuyển trước camera!");
          }
        }
      } catch {
        setUsingCamera(false);
        setStatus("Không bật được Camera — đang chạy chế độ Chuột / Chạm tay dự phòng!");
      }
    })();

    const loop = () => {
      if (stopped) return;
      rafId = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");

      /* Background: mirrored live webcam OR night sky fallback */
      const vid = videoRef.current;
      let motionGrid = null;
      if (vid && vid.readyState >= 2) {
        ctx.save();
        ctx.translate(W, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(vid, 0, 0, W, H);
        ctx.restore();

        offCtx.save();
        offCtx.translate(96, 0);
        offCtx.scale(-1, 1);
        offCtx.drawImage(vid, 0, 0, 96, 68);
        offCtx.restore();
        const cur = offCtx.getImageData(0, 0, 96, 68).data;
        if (prevFrame) {
          motionGrid = cur;
          let sumX = 0;
          let count = 0;
          for (let y = 0; y < 68; y += 2) {
            for (let x = 0; x < 96; x += 2) {
              const i = (y * 96 + x) * 4;
              const diff = Math.abs(cur[i] - prevFrame[i]) + Math.abs(cur[i + 1] - prevFrame[i + 1]) + Math.abs(cur[i + 2] - prevFrame[i + 2]);
              if (diff > 75) {
                sumX += (x / 96) * W;
                count++;
              }
            }
          }
          if (count > 12) catcherX += ((sumX / count) - catcherX) * 0.35;
        }
        prevFrame = new Uint8ClampedArray(cur);
      } else {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, W, H);
        if (pointerRef.current.active) catcherX += (pointerRef.current.x - catcherX) * 0.35;
      }

      if (mode === "catch") {
        if (Math.random() < 0.045) {
          items.push({ x: 24 + Math.random() * (W - 48), y: -12, vy: 2.3 + Math.random() * 2.2, bomb: Math.random() < 0.2 });
        }
        /* Draw basket */
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(catcherX - 42, H - 30, 84, 16);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 12px sans-serif";
        ctx.fillText("6A7", catcherX - 12, H - 18);

        for (let i = items.length - 1; i >= 0; i--) {
          const it = items[i];
          it.y += it.vy;
          ctx.font = "24px sans-serif";
          ctx.fillText(it.bomb ? "💣" : "⭐", it.x - 12, it.y);
          if (it.y >= H - 36 && it.y <= H - 8 && Math.abs(it.x - catcherX) < 48) {
            scoreRef.current = Math.max(0, scoreRef.current + (it.bomb ? -15 : 10));
            setScore(scoreRef.current);
            items.splice(i, 1);
          } else if (it.y > H + 20) {
            items.splice(i, 1);
          }
        }
      } else {
        /* Bubble Pop AR: check motion pixels inside each bubble OR pointer hit */
        for (const b of items) {
          b.y += b.vy;
          if (b.y < -b.r) { b.y = H + b.r; b.x = 40 + Math.random() * (W - 80); }
          let hit = false;
          if (motionGrid && prevFrame) {
            const gx = Math.floor((b.x / W) * 96);
            const gy = Math.floor((b.y / H) * 68);
            let hits = 0;
            for (let dy = -3; dy <= 3; dy++) {
              for (let dx = -3; dx <= 3; dx++) {
                const px = Math.max(0, Math.min(95, gx + dx));
                const py = Math.max(0, Math.min(67, gy + dy));
                const idx = (py * 96 + px) * 4;
                const d = Math.abs(motionGrid[idx] - prevFrame[idx]) + Math.abs(motionGrid[idx + 1] - prevFrame[idx + 1]);
                if (d > 65) hits++;
              }
            }
            if (hits > 6) hit = true;
          }
          if (pointerRef.current.active && Math.hypot(pointerRef.current.x - b.x, pointerRef.current.y - b.y) < b.r + 8) {
            hit = true;
          }
          if (hit) {
            scoreRef.current += 10;
            setScore(scoreRef.current);
            b.y = H + b.r;
            b.x = 40 + Math.random() * (W - 80);
          }
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fillStyle = b.color + "99";
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 14px sans-serif";
          ctx.fillText("+10", b.x - 13, b.y + 5);
        }
      }
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      window.clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [running, mode, onScoreSave]);

  const updatePointer = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    pointerRef.current = {
      x: ((clientX - rect.left) / rect.width) * 480,
      y: ((clientY - rect.top) / rect.height) * 340,
      active: true
    };
  };

  return (
    <div className="game-stage-box">
      <h4 style={{ margin: "0 0 6px" }}>
        {mode === "bubble" ? "📷 AR Đập Bong Bóng Bằng Camera" : "📷 AR Bắt Sao Bằng Camera"}
      </h4>
      <p style={{ margin: "0 0 10px", fontSize: "0.85rem", color: "#cbd5e1" }}>{status}</p>
      <div style={{ display: "flex", gap: 16, justifyContent: "center", marginBottom: 8 }}>
        <strong>Điểm: {score}</strong>
        <strong>Thời gian: {timeLeft}s</strong>
        <span>{usingCamera ? "🟢 Camera đang bật" : "🖱️ Di chuột/Chạm tay"}</span>
      </div>
      <video ref={videoRef} playsInline muted style={{ display: "none" }} />
      <canvas
        ref={canvasRef}
        width={480}
        height={340}
        className="game-canvas"
        onMouseMove={updatePointer}
        onTouchMove={updatePointer}
      />
      <button type="button" className="eco-btn is-primary" onClick={() => setRunning((r) => !r)}>
        {running ? "Dừng trò chơi" : "▶ Bắt đầu Camera AR"}
      </button>
    </div>
  );
}

/* ========================================================================
   3. SNAKE 6A7
   ======================================================================== */
function SnakeGame({ onScoreSave }) {
  const canvasRef = useRef(null);
  const [score, setScore] = useState(0);
  const [running, setRunning] = useState(false);
  const dirRef = useRef({ x: 1, y: 0 });

  useEffect(() => {
    if (!running) return undefined;
    const grid = 20;
    const cell = 17;
    let snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    let food = { x: 14, y: 10 };
    let pts = 0;
    dirRef.current = { x: 1, y: 0 };
    setScore(0);

    const onKey = (e) => {
      const k = e.key;
      if (k === "ArrowUp" && dirRef.current.y !== 1) dirRef.current = { x: 0, y: -1 };
      if (k === "ArrowDown" && dirRef.current.y !== -1) dirRef.current = { x: 0, y: 1 };
      if (k === "ArrowLeft" && dirRef.current.x !== 1) dirRef.current = { x: -1, y: 0 };
      if (k === "ArrowRight" && dirRef.current.x !== -1) dirRef.current = { x: 1, y: 0 };
    };
    window.addEventListener("keydown", onKey);

    const timer = window.setInterval(() => {
      const head = { x: snake[0].x + dirRef.current.x, y: snake[0].y + dirRef.current.y };
      if (head.x < 0 || head.x >= grid || head.y < 0 || head.y >= grid || snake.some((s) => s.x === head.x && s.y === head.y)) {
        setRunning(false);
        onScoreSave("Rắn Săn Mồi 6A7", pts);
        return;
      }
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) {
        pts += 10;
        setScore(pts);
        food = { x: Math.floor(Math.random() * grid), y: Math.floor(Math.random() * grid) };
      } else {
        snake.pop();
      }
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#020617";
      ctx.fillRect(0, 0, grid * cell, grid * cell);
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(food.x * cell + 2, food.y * cell + 2, cell - 4, cell - 4);
      snake.forEach((s, i) => {
        ctx.fillStyle = i === 0 ? "#38bdf8" : "#1d63dc";
        ctx.fillRect(s.x * cell + 1, s.y * cell + 1, cell - 2, cell - 2);
      });
    }, 125);

    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearInterval(timer);
    };
  }, [running, onScoreSave]);

  return (
    <div className="game-stage-box">
      <h4>🐍 Rắn Săn Mồi 6A7 — Điểm: {score}</h4>
      <canvas ref={canvasRef} width={340} height={340} className="game-canvas" />
      <div style={{ display: "flex", gap: 6, justifyContent: "center", marginBottom: 10 }}>
        <button type="button" className="eco-btn" onClick={() => { if (dirRef.current.y !== 1) dirRef.current = { x: 0, y: -1 }; }}>⬆</button>
        <button type="button" className="eco-btn" onClick={() => { if (dirRef.current.x !== 1) dirRef.current = { x: -1, y: 0 }; }}>⬅</button>
        <button type="button" className="eco-btn" onClick={() => { if (dirRef.current.y !== -1) dirRef.current = { x: 0, y: 1 }; }}>⬇</button>
        <button type="button" className="eco-btn" onClick={() => { if (dirRef.current.x !== -1) dirRef.current = { x: 1, y: 0 }; }}>➡</button>
      </div>
      <button type="button" className="eco-btn is-primary" onClick={() => setRunning((r) => !r)}>
        {running ? "Dừng" : "▶ Chơi ngay"}
      </button>
    </div>
  );
}

/* ========================================================================
   4. MEMORY MATCH 4x4
   ======================================================================== */
const MEM_ICONS = ["🚀", "📚", "🎨", "⚽", "🎵", "🌟", "🧩", "💻"];
function MemoryMatchGame({ onScoreSave }) {
  const makeDeck = () =>
    [...MEM_ICONS, ...MEM_ICONS].sort(() => Math.random() - 0.5).map((icon, idx) => ({ id: idx, icon, matched: false }));
  const [cards, setCards] = useState(makeDeck);
  const [flipped, setFlipped] = useState([]);
  const [moves, setMoves] = useState(0);

  const flip = (idx) => {
    if (flipped.length === 2 || flipped.includes(idx) || cards[idx].matched) return;
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next;
      if (cards[a].icon === cards[b].icon) {
        const updated = cards.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
        setCards(updated);
        setFlipped([]);
        if (updated.every((c) => c.matched)) {
          onScoreSave("Lật Thẻ Trí Nhớ 6A7", Math.max(20, 200 - moves * 5));
        }
      } else {
        window.setTimeout(() => setFlipped([]), 650);
      }
    }
  };

  return (
    <div className="game-stage-box">
      <h4>🧠 Lật Thẻ Trí Nhớ — Số lượt: {moves}</h4>
      <div className="memory-grid">
        {cards.map((c, i) => {
          const open = c.matched || flipped.includes(i);
          return (
            <button key={c.id} type="button" className={`memory-tile${open ? " is-open" : ""}`} onClick={() => flip(i)}>
              {open ? c.icon : "6A7"}
            </button>
          );
        })}
      </div>
      <button type="button" className="eco-btn is-primary" onClick={() => { setCards(makeDeck()); setFlipped([]); setMoves(0); }}>
        🔄 Chơi lại
      </button>
    </div>
  );
}

/* ========================================================================
   5. SPEED MATH SPRINT
   ======================================================================== */
function SpeedMathGame({ onScoreSave }) {
  const genQ = () => {
    const ops = ["+", "-", "×"];
    const op = ops[Math.floor(Math.random() * ops.length)];
    const a = op === "×" ? 2 + Math.floor(Math.random() * 11) : 10 + Math.floor(Math.random() * 45);
    const b = op === "×" ? 2 + Math.floor(Math.random() * 11) : 5 + Math.floor(Math.random() * 35);
    const ans = op === "+" ? a + b : op === "-" ? a - b : a * b;
    const opts = new Set([ans]);
    while (opts.size < 4) opts.add(ans + Math.floor(Math.random() * 15) - 7);
    return { text: `${a} ${op} ${b} = ?`, ans, options: Array.from(opts).sort(() => Math.random() - 0.5) };
  };
  const [q, setQ] = useState(genQ);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);

  const pick = (v) => {
    if (v === q.ans) {
      const nextScore = score + 10 + streak * 2;
      setScore(nextScore);
      setStreak((s) => s + 1);
      setQ(genQ());
    } else {
      if (score > 0) onScoreSave("Siêu Tính Nhẩm 6A7", score);
      setStreak(0);
      setScore(0);
      setQ(genQ());
    }
  };

  return (
    <div className="game-stage-box">
      <h4>🧮 Siêu Tính Nhẩm — Điểm: {score} • Chuỗi: 🔥{streak}</h4>
      <div style={{ fontSize: "2rem", fontWeight: 800, margin: "18px 0" }}>{q.text}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(110px, 160px))", gap: 10, justifyContent: "center" }}>
        {q.options.map((opt) => (
          <button key={opt} type="button" className="eco-btn is-primary" style={{ fontSize: "1.1rem", padding: "12px" }} onClick={() => pick(opt)}>
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ========================================================================
   6. TYPING RACER VI/EN
   ======================================================================== */
const SENTENCES = [
  "Lop 6A7 THCS Van Don Quan 4 doan ket hoc tot cham ngoan.",
  "Mot tap the nhieu ca tinh cung viet nen nhung ky niem dep.",
  "React Vite JavaScript HTML CSS giup chung ta sang tao web.",
  "Learning together every day builds bright futures for Class 6A7."
];
function TypingGame({ onScoreSave }) {
  const [idx, setIdx] = useState(0);
  const [val, setVal] = useState("");
  const [startMs, setStartMs] = useState(0);
  const [wpm, setWpm] = useState(0);
  const target = SENTENCES[idx];

  const onChange = (next) => {
    if (!startMs) setStartMs(Date.now());
    setVal(next);
    if (next === target) {
      const mins = Math.max(0.05, (Date.now() - (startMs || Date.now())) / 60000);
      const calc = Math.round(target.split(" ").length / mins);
      setWpm(calc);
      onScoreSave("Đua Gõ Phím 6A7 (WPM)", calc);
      setVal("");
      setStartMs(0);
      setIdx((i) => (i + 1) % SENTENCES.length);
    }
  };

  return (
    <div className="game-stage-box">
      <h4>⌨️ Đua Gõ Phím — Tốc độ gần nhất: {wpm} WPM</h4>
      <p style={{ fontSize: "1.05rem", background: "#1e293b", padding: 14, borderRadius: 12, color: "#93c5fd" }}>{target}</p>
      <input
        type="text"
        className="eco-input"
        style={{ maxWidth: 520, margin: "10px auto" }}
        value={val}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Gõ chính xác câu phía trên..."
      />
    </div>
  );
}

/* ========================================================================
   7. CARO 10x10 (5-in-a-Row vs AI or 2 Players)
   ======================================================================== */
function checkCaroWin(board, size, r, c, sym) {
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  for (const [dr, dc] of dirs) {
    let count = 1;
    for (const step of [1, -1]) {
      let nr = r + dr * step;
      let nc = c + dc * step;
      while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === sym) {
        count++;
        nr += dr * step;
        nc += dc * step;
      }
    }
    if (count >= 5) return true;
  }
  return false;
}

function CaroGame({ onScoreSave }) {
  const N = 10;
  const [board, setBoard] = useState(() => Array(N * N).fill(""));
  const [turn, setTurn] = useState("X");
  const [vsAi, setVsAi] = useState(true);
  const [winner, setWinner] = useState("");

  const play = (idx) => {
    if (board[idx] || winner) return;
    const next = board.slice();
    next[idx] = turn;
    const r = Math.floor(idx / N);
    const c = idx % N;
    if (checkCaroWin(next, N, r, c, turn)) {
      setBoard(next);
      setWinner(turn);
      if (turn === "X") onScoreSave("Cờ Caro 6A7", 100);
      return;
    }
    if (!vsAi) {
      setBoard(next);
      setTurn(turn === "X" ? "O" : "X");
      return;
    }
    /* Smart neighbor AI move */
    const empties = next.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    if (!empties.length) { setBoard(next); setWinner("Hòa"); return; }
    let pick = empties[Math.floor(Math.random() * empties.length)];
    for (const eIdx of empties) {
      const er = Math.floor(eIdx / N);
      const ec = eIdx % N;
      if (Math.abs(er - r) <= 1 && Math.abs(ec - c) <= 1) { pick = eIdx; break; }
    }
    next[pick] = "O";
    if (checkCaroWin(next, N, Math.floor(pick / N), pick % N, "O")) setWinner("O");
    setBoard(next);
  };

  return (
    <div className="game-stage-box">
      <h4>❌⭕ Cờ Caro 10×10 (5 ô thẳng hàng) — {winner ? `Thắng: ${winner}` : `Lượt: ${turn}`}</h4>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 8 }}>
        <button type="button" className="eco-btn" onClick={() => { setVsAi((v) => !v); setBoard(Array(N * N).fill("")); setWinner(""); setTurn("X"); }}>
          Chế độ: {vsAi ? "Đấu Máy (AI)" : "2 Người chơi"}
        </button>
        <button type="button" className="eco-btn is-primary" onClick={() => { setBoard(Array(N * N).fill("")); setWinner(""); setTurn("X"); }}>
          Ván mới
        </button>
      </div>
      <div className="caro-board">
        {board.map((cell, i) => (
          <button key={i} type="button" className="caro-cell" style={{ color: cell === "X" ? "#38bdf8" : "#fb7185" }} onClick={() => play(i)}>
            {cell}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ========================================================================
   8. BRICK BREAKER
   ======================================================================== */
function BrickBreakerGame({ onScoreSave }) {
  const canvasRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const padXRef = useRef(150);

  useEffect(() => {
    if (!running) return undefined;
    const W = 380;
    const H = 280;
    let bx = W / 2;
    let by = H - 40;
    let vx = 3;
    let vy = -3;
    let pts = 0;
    setScore(0);
    const bricks = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 7; c++) bricks.push({ x: 14 + c * 51, y: 24 + r * 22, w: 45, h: 14, alive: true });
    }
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      bx += vx;
      by += vy;
      if (bx < 8 || bx > W - 8) vx *= -1;
      if (by < 8) vy *= -1;
      if (by > H - 24 && bx > padXRef.current - 44 && bx < padXRef.current + 44) vy = -Math.abs(vy);
      if (by > H + 10) {
        setRunning(false);
        onScoreSave("Phá Gạch 6A7", pts);
        return;
      }
      for (const b of bricks) {
        if (b.alive && bx > b.x && bx < b.x + b.w && by > b.y && by < b.y + b.h) {
          b.alive = false;
          vy *= -1;
          pts += 15;
          setScore(pts);
        }
      }
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#020617";
      ctx.fillRect(0, 0, W, H);
      bricks.forEach((b) => {
        if (!b.alive) return;
        ctx.fillStyle = "#60a5fa";
        ctx.fillRect(b.x, b.y, b.w, b.h);
      });
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(padXRef.current - 42, H - 18, 84, 10);
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#fbbf24";
      ctx.fill();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, onScoreSave]);

  const movePad = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    padXRef.current = Math.max(42, Math.min(338, ((cx - rect.left) / rect.width) * 380));
  };

  return (
    <div className="game-stage-box">
      <h4>🧱 Phá Gạch Arcade — Điểm: {score}</h4>
      <canvas ref={canvasRef} width={380} height={280} className="game-canvas" onMouseMove={movePad} onTouchMove={movePad} />
      <button type="button" className="eco-btn is-primary" onClick={() => setRunning((r) => !r)}>
        {running ? "Dừng" : "▶ Bắt đầu Phá Gạch"}
      </button>
    </div>
  );
}

/* ========================================================================
   9. SKY FLYER 6A7 (Flappy Obstacle Jumper)
   ======================================================================== */
function SkyFlyerGame({ onScoreSave }) {
  const canvasRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const flapRef = useRef(() => {});

  useEffect(() => {
    if (!running) return undefined;
    const W = 380;
    const H = 260;
    let y = H / 2;
    let vy = 0;
    let pipes = [{ x: W, gapY: 110, passed: false }];
    let pts = 0;
    setScore(0);
    flapRef.current = () => { vy = -5.4; };
    const onKey = (e) => { if (e.code === "Space") { e.preventDefault(); vy = -5.4; } };
    window.addEventListener("keydown", onKey);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      vy += 0.28;
      y += vy;
      if (pipes[pipes.length - 1].x < W - 165) {
        pipes.push({ x: W + 20, gapY: 65 + Math.random() * 120, passed: false });
      }
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#0c4a6e";
      ctx.fillRect(0, 0, W, H);
      for (const p of pipes) {
        p.x -= 2.3;
        ctx.fillStyle = "#34d399";
        ctx.fillRect(p.x, 0, 36, p.gapY - 46);
        ctx.fillRect(p.x, p.gapY + 46, 36, H - (p.gapY + 46));
        if (!p.passed && p.x + 36 < 70) { p.passed = true; pts += 1; setScore(pts); }
        if (70 + 10 > p.x && 70 - 10 < p.x + 36 && (y - 10 < p.gapY - 46 || y + 10 > p.gapY + 46)) {
          setRunning(false);
          onScoreSave("Sky Flyer 6A7", pts * 10);
          return;
        }
      }
      pipes = pipes.filter((p) => p.x > -45);
      if (y < 0 || y > H) { setRunning(false); onScoreSave("Sky Flyer 6A7", pts * 10); return; }
      ctx.beginPath();
      ctx.arc(70, y, 12, 0, Math.PI * 2);
      ctx.fillStyle = "#fde047";
      ctx.fill();
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", onKey); };
  }, [running, onScoreSave]);

  return (
    <div className="game-stage-box">
      <h4>🐦 Sky Flyer 6A7 — Điểm: {score}</h4>
      <canvas ref={canvasRef} width={380} height={260} className="game-canvas" onClick={() => flapRef.current()} />
      <p style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>Nhấn vào khung game hoặc phím Space để bay!</p>
      <button type="button" className="eco-btn is-primary" onClick={() => setRunning((r) => !r)}>
        {running ? "Dừng" : "▶ Bay ngay"}
      </button>
    </div>
  );
}

/* ========================================================================
   10. COLOR REFLEX / WHACK TARGET
   ======================================================================== */
function ReflexGame({ onScoreSave }) {
  const [active, setActive] = useState(-1);
  const [score, setScore] = useState(0);
  const [running, setRunning] = useState(false);
  const scoreRef = useRef(0);

  useEffect(() => {
    if (!running) return undefined;
    scoreRef.current = 0;
    setScore(0);
    let ticks = 0;
    const t = window.setInterval(() => {
      ticks++;
      if (ticks > 28) {
        setRunning(false);
        setActive(-1);
        onScoreSave("Phản Xạ Ánh Sáng 6A7", scoreRef.current);
        return;
      }
      setActive(Math.floor(Math.random() * 9));
    }, 680);
    return () => window.clearInterval(t);
  }, [running, onScoreSave]);

  const hit = (idx) => {
    if (!running) return;
    if (idx === active) {
      scoreRef.current += 10;
      setScore(scoreRef.current);
      setActive(-1);
    }
  };

  return (
    <div className="game-stage-box">
      <h4>⚡ Phản Xạ Ánh Sáng — Điểm: {score}</h4>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 84px)", gap: 10, justifyContent: "center", margin: "14px auto" }}>
        {Array.from({ length: 9 }, (_, i) => (
          <button
            key={i}
            type="button"
            className="memory-tile"
            style={{ background: active === i ? "#f59e0b" : "#1e293b", borderColor: active === i ? "#fef08a" : "#334155" }}
            onClick={() => hit(i)}
          >
            {active === i ? "⚡" : ""}
          </button>
        ))}
      </div>
      <button type="button" className="eco-btn is-primary" onClick={() => setRunning((r) => !r)}>
        {running ? "Đang chơi..." : "▶ Bắt đầu 20 giây"}
      </button>
    </div>
  );
}

/* ========================================================================
   MAIN GAMES HUB (10 Minigames + Camera AR + HTML Game Publisher)
   ======================================================================== */
const GAMES_CATALOG = [
  { id: "cam-catch", name: "1. AR Bắt Sao Camera", badge: "CAMERA AR", camera: true, desc: "Di chuyển người/tay trước camera để bắt sao rơi và né bom!" },
  { id: "cam-bubble", name: "2. AR Đập Bong Bóng Camera", badge: "CAMERA AR", camera: true, desc: "Vẫy tay trực tiếp trên khung hình webcam để đập bong bóng!" },
  { id: "snake", name: "3. Rắn Săn Mồi 6A7", badge: "ARCADE", desc: "Điều khiển rắn ăn mồi ghi điểm cao bằng phím mũi tên hoặc nút cảm ứng." },
  { id: "memory", name: "4. Lật Thẻ Trí Nhớ", badge: "TRÍ TUỆ", desc: "Ghi nhớ vị trí 8 cặp biểu tượng 6A7 trong ít lượt nhất." },
  { id: "math", name: "5. Siêu Tính Nhẩm", badge: "HỌC TẬP", desc: "Thử thách tính nhẩm nhanh Cộng, Trừ, Nhân tăng chuỗi combo." },
  { id: "typing", name: "6. Đua Gõ Phím WPM", badge: "KỸ NĂNG", desc: "Luyện tốc độ gõ 10 ngón tiếng Việt & tiếng Anh đo WPM thật." },
  { id: "caro", name: "7. Cờ Caro 10×10", badge: "CHIẾN THUẬT", desc: "Cờ Caro 5 ô thẳng hàng đấu AI thông minh hoặc 2 người chơi." },
  { id: "brick", name: "8. Phá Gạch Arcade", badge: "ARCADE", desc: "Hứng bóng phá sạch tường gạch neon 6A7." },
  { id: "sky", name: "9. Sky Flyer 6A7", badge: "PHẢN XẠ", desc: "Nhấn Space hoặc chạm màn hình vượt chướng ngại vật trên không." },
  { id: "reflex", name: "10. Phản Xạ Ánh Sáng", badge: "TỐC ĐỘ", desc: "Chạm thật nhanh vào ô tia chớp sáng lên trong 20 giây." }
];

export default function GamesHub({ projects, classroomItems, onRefresh, onOpenProject }) {
  const { showToast } = useToast();
  const [activeGame, setActiveGame] = useState("cam-catch");
  const [subTab, setSubTab] = useState("play"); // "play" | "publish-html" | "community"
  const [gameSlug, setGameSlug] = useState("");
  const [gameTitle, setGameTitle] = useState("");
  const [gameDesc, setGameDesc] = useState("");
  const [gameHtml, setGameHtml] = useState("");
  const [publishing, setPublishing] = useState(false);

  const saveScore = async (gameName, score) => {
    if (!score || score <= 0) return;
    try {
      await apiRequest("/api/classroom", {
        method: "POST",
        body: { kind: "arcade_score", title: gameName, data: { score } }
      });
      showToast(`🏆 Đã lưu điểm ${score} cho ${gameName}!`);
      onRefresh();
    } catch {}
  };

  const publishHtmlGame = async (e) => {
    e.preventDefault();
    if (!gameTitle.trim() || !gameHtml.trim()) {
      return showToast("Vui lòng nhập tên trò chơi và tải/dán mã HTML!");
    }
    if (gameSlug.trim()) {
      const check = validateSlugClient(gameSlug);
      if (!check.ok) return showToast(check.reason);
    }
    setPublishing(true);
    try {
      await apiRequest("/api/projects", {
        method: "POST",
        body: {
          title: gameTitle.trim(),
          description: gameDesc.trim(),
          slug: gameSlug.trim().toLowerCase(),
          category: "game",
          payloadData: gameHtml
        }
      });
      showToast("🎮 Đã đăng trò chơi HTML thành công!");
      setGameTitle("");
      setGameDesc("");
      setGameSlug("");
      setGameHtml("");
      setSubTab("community");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const onHtmlFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setGameHtml(String(reader.result || ""));
      if (!gameTitle) setGameTitle(file.name.replace(/\.html?$/i, ""));
    };
    reader.readAsText(file, "utf-8");
  };

  const htmlGames = (projects || []).filter((p) => p.category === "game");
  const scores = (classroomItems || [])
    .filter((i) => i.kind === "arcade_score")
    .sort((a, b) => (Number(b.data?.score) || 0) - (Number(a.data?.score) || 0))
    .slice(0, 10);

  return (
    <div className="dash-pane">
      <div className="dash-pane-intro">
        <h3>🎮 Khu Trò Chơi 6A7 (10 Minigame + Camera AR + Đăng Game HTML)</h3>
        <p>Chơi 10 trò chơi giải trí &amp; học tập (có tương tác Camera AR), đua bảng xếp hạng lớp hoặc tự tải lên trò chơi bằng HTML!</p>
      </div>

      <div className="eco-tabs">
        <button type="button" className={`eco-tab${subTab === "play" ? " is-active" : ""}`} onClick={() => setSubTab("play")}>
          🕹️ 10 Minigame &amp; Camera AR
        </button>
        <button type="button" className={`eco-tab${subTab === "publish-html" ? " is-active" : ""}`} onClick={() => setSubTab("publish-html")}>
          ⬆️ Đăng Trò Chơi Bằng HTML
        </button>
        <button type="button" className={`eco-tab${subTab === "community" ? " is-active" : ""}`} onClick={() => setSubTab("community")}>
          🌟 Game HTML Lớp Đăng ({htmlGames.length})
        </button>
      </div>

      {subTab === "play" && (
        <>
          <div style={{ marginBottom: 18 }}>
            {activeGame === "cam-catch" && <CameraMotionGame mode="catch" onScoreSave={saveScore} />}
            {activeGame === "cam-bubble" && <CameraMotionGame mode="bubble" onScoreSave={saveScore} />}
            {activeGame === "snake" && <SnakeGame onScoreSave={saveScore} />}
            {activeGame === "memory" && <MemoryMatchGame onScoreSave={saveScore} />}
            {activeGame === "math" && <SpeedMathGame onScoreSave={saveScore} />}
            {activeGame === "typing" && <TypingGame onScoreSave={saveScore} />}
            {activeGame === "caro" && <CaroGame onScoreSave={saveScore} />}
            {activeGame === "brick" && <BrickBreakerGame onScoreSave={saveScore} />}
            {activeGame === "sky" && <SkyFlyerGame onScoreSave={saveScore} />}
            {activeGame === "reflex" && <ReflexGame onScoreSave={saveScore} />}
          </div>

          <div className="eco-grid-3" style={{ marginBottom: 20 }}>
            {GAMES_CATALOG.map((g) => (
              <div key={g.id} className="eco-card" style={{ borderColor: activeGame === g.id ? "#1d63dc" : undefined }}>
                <span className={`eco-badge${g.camera ? " is-camera" : ""}`}>{g.badge}</span>
                <h4>{g.name}</h4>
                <p>{g.desc}</p>
                <button type="button" className={`eco-btn${activeGame === g.id ? " is-primary" : ""}`} onClick={() => setActiveGame(g.id)}>
                  {activeGame === g.id ? "Đang mở" : "Chơi ngay"}
                </button>
              </div>
            ))}
          </div>

          <div className="eco-card">
            <h4>🏆 Bảng Xếp Hạng Điểm Cao Lớp 6A7</h4>
            {scores.length === 0 ? (
              <p>Chơi bất kỳ minigame nào ở trên để ghi danh lên bảng xếp hạng!</p>
            ) : (
              <div style={{ display: "grid", gap: 6 }}>
                {scores.map((s, idx) => (
                  <div key={s.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px", background: "#f8fafc", borderRadius: 10 }}>
                    <span>#{idx + 1} <strong>{s.authorDisplayName}</strong> • {s.title}</span>
                    <strong style={{ color: "#1d63dc" }}>{s.data?.score || 0} điểm</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {subTab === "publish-html" && (
        <form className="eco-card" style={{ maxWidth: 740, display: "grid", gap: 12 }} onSubmit={publishHtmlGame}>
          <h4>⬆️ Đăng Trò Chơi Tự Tạo Bằng HTML</h4>
          <p>Tải file `.html` trò chơi của bạn hoặc dán mã nguồn vào dưới đây để cả lớp cùng chơi trực tiếp!</p>
          <input type="text" className="eco-input" value={gameTitle} onChange={(e) => setGameTitle(e.target.value)} placeholder="Tên trò chơi HTML..." required />
          <input type="text" className="eco-input" value={gameDesc} onChange={(e) => setGameDesc(e.target.value)} placeholder="Hướng dẫn cách chơi ngắn..." />
          <input type="text" className="eco-input" value={gameSlug} onChange={(e) => setGameSlug(e.target.value)} placeholder="Đường dẫn riêng tùy chọn (ví dụ: game-cua-toi — tự kiểm tra không trùng root)" />
          <FileDrop accept=".html,.htm,text/html" maxBytes={2 * 1024 * 1024} title="Thả file .html trò chơi vào đây" label="Chọn file HTML trò chơi" chosen={gameHtml ? { name: gameTitle ? `${gameTitle}.html` : "game.html", meta: `${Math.round(gameHtml.length / 1024)} KB mã` } : null} onFile={onHtmlFile} />
          <textarea
            className="eco-textarea"
            rows={8}
            value={gameHtml}
            onChange={(e) => setGameHtml(e.target.value)}
            placeholder="Dán mã HTML trò chơi tại đây (hoặc chọn file .html ở trên)..."
            required
          />
          <button type="submit" className="eco-btn is-primary" disabled={publishing}>
            {publishing ? "Đang xuất bản..." : "🚀 Xuất bản Trò Chơi HTML"}
          </button>
        </form>
      )}

      {subTab === "community" && (
        <div className="eco-grid-3">
          {htmlGames.length === 0 ? (
            <div className="eco-card">
              <p>Chưa có trò chơi HTML nào được đăng. Hãy là người đầu tiên đăng game HTML của bạn!</p>
            </div>
          ) : (
            htmlGames.map((g) => (
              <div key={g.id} className="eco-card">
                <span className="eco-badge">HTML GAME</span>
                <h4>🎮 {g.title}</h4>
                <p>{g.description || `Tác giả: @${g.authorUsername}`}</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="eco-btn is-primary" onClick={() => onOpenProject(g.id)}>▶ Chơi ngay</button>
                  {g.slug && <a href={`/${g.slug}`} target="_blank" rel="noopener noreferrer" className="eco-btn">Mở /{g.slug} ↗</a>}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
