import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest, getStoredToken } from "../lib/api";
import SandboxFrame from "../ui/SandboxFrame";

const IDEAS = [
  { t: "🐍 Rắn chữ", p: "Rắn săn mồi ăn chữ cái tiếng Anh, ăn đúng chữ tiếp theo trong từ được cộng điểm, sai thì mất đuôi" },
  { t: "🎈 Bắn bóng toán", p: "Bắn bóng bay có phép tính, bắn quả có đáp án đúng, càng lâu càng nhanh" },
  { t: "🐱 Mèo chạy", p: "Mèo nhảy qua chướng ngại vật kiểu chạy vô tận, có xu, nhảy đôi và tăng tốc dần" },
  { t: "🃏 Lật thẻ", p: "Lật thẻ trí nhớ với emoji động vật, có đồng hồ đếm ngược và 3 cấp độ" },
  { t: "🗺️ Đố địa lý", p: "Đố vui địa lý Việt Nam 4 đáp án, 15 câu, có pháo hoa khi đúng" },
  { t: "🚀 Né thiên thạch", p: "Phi thuyền né thiên thạch, nhặt sao để tăng khiên, có boss mỗi 30 giây" },
  { t: "🍉 Chém trái cây", p: "Vuốt để chém trái cây bay lên, tránh bom, có combo" },
  { t: "🧱 Phá gạch", p: "Phá gạch với thanh đỡ, có vật phẩm rơi ra: bóng đôi, thanh dài, laser" },
  { t: "⌨️ Gõ phím", p: "Luyện gõ phím: từ tiếng Việt rơi xuống, gõ đúng để phá, có cấp độ" },
  { t: "🐦 Chim bay", p: "Chim vỗ cánh bay qua khe ống, chạm hoặc bấm phím cách để bay" },
  { t: "🧩 2048", p: "Game 2048 với emoji món ăn Việt Nam thay cho số, vuốt hoặc phím mũi tên" },
  { t: "🏎️ Đua xe", p: "Đua xe nhìn từ trên xuống, né xe khác, nhặt xăng, đường cong dần" },
  { t: "🎯 Phản xạ", p: "Bấm vào mục tiêu xuất hiện ngẫu nhiên càng nhanh càng tốt, 30 giây" },
  { t: "🧪 Hóa học vui", p: "Ghép nguyên tố để tạo chất (H2O, CO2, NaCl…), có giải thích ngắn" },
  { t: "🎵 Nhịp điệu", p: "Game nhịp điệu 4 làn, nốt rơi xuống, nhạc tạo bằng Web Audio" },
  { t: "🏰 Thủ thành", p: "Thủ thành đơn giản: đặt tháp bắn quái đi theo đường, 10 đợt" }
];
const STYLES = ["Pixel art 8-bit", "Dễ thương pastel", "Neon tương lai", "Hoạt hình vui nhộn", "Tối giản"];
const LEVELS = ["Dễ", "Vừa", "Khó"];
const WAIT = ["Đang phác thảo luật chơi…", "Đang vẽ nhân vật…", "Đang lập trình va chạm…", "Đang thêm hiệu ứng lấp lánh…", "Sắp xong rồi…"];
const LIB_KEY = "6a7_ai_games_v1";

const loadLib = () => {
  try {
    const v = JSON.parse(localStorage.getItem(LIB_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const saveLib = (list) => {
  /* keep the newest games that fit in storage */
  for (let n = list.length; n > 0; n--) {
    try {
      localStorage.setItem(LIB_KEY, JSON.stringify(list.slice(0, n)));
      return list.slice(0, n);
    } catch {}
  }
  return [];
};

/* Read the NDJSON stream from /api/ai/game */
async function streamGame(body, onEvent) {
  const res = await fetch("/api/ai/game", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getStoredToken()}` },
    body: JSON.stringify({ ...body, stream: true })
  });
  if (!res.ok || !res.body) {
    let msg = `Yêu cầu thất bại (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch {}
    if (res.status === 504) msg = "Máy chủ chờ AI quá lâu. Thử mô tả ngắn gọn hơn nhé.";
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let done = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (!line.trim()) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      if (ev.t === "err") throw new Error(ev.error || "AI lỗi.");
      if (ev.t === "done") done = ev;
      onEvent(ev);
    }
  }
  if (!done) throw new Error("Kết nối bị ngắt giữa chừng (máy chủ hết thời gian). Thử lại nhé.");
  return done;
}

export default function AiGameMaker({ onPublished, onToast }) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("");
  const [level, setLevel] = useState("Vừa");
  const [html, setHtml] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [code, setCode] = useState("");
  const [model, setModel] = useState("");
  const [refine, setRefine] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [versions, setVersions] = useState([]);
  const [lib, setLib] = useState(loadLib);
  const [view, setView] = useState("play");
  const [elapsed, setElapsed] = useState(0);
  const frameRef = useRef(null);
  const codeRef = useRef(null);
  const stageRef = useRef(null);

  useEffect(() => {
    apiRequest("/api/ai/status").then((r) => setEnabled(Boolean(r.enabled))).catch(() => {});
  }, []);
  useEffect(() => {
    if (!busy) return undefined;
    setStep(0);
    const t0 = Date.now();
    const id = window.setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      setElapsed(s);
      setStep(Math.min(WAIT.length - 1, Math.floor(s / 6)));
    }, 500);
    return () => window.clearInterval(id);
  }, [busy]);
  useEffect(() => {
    if (codeRef.current) codeRef.current.scrollTop = codeRef.current.scrollHeight;
  }, [code]);

  const run = async (text, base) => {
    if (busy) return;
    if (String(text).trim().length < 4) return onToast("Mô tả game dài hơn chút nhé.");
    const extra = base ? "" : `${style ? ` Phong cách đồ họa: ${style}.` : ""} Độ khó: ${level}.`;
    setBusy(true);
    setCode("");
    setModel("");
    try {
      const r = await streamGame({ prompt: `${text}${extra}`, base: base || "" }, (ev) => {
        if (ev.t === "d") setCode((c) => c + ev.s);
        if (ev.t === "model") setModel(ev.m);
      });
      if (base) setVersions((v) => [base, ...v].slice(0, 10));
      setHtml(r.html);
      setView("play");
      const name = (base && title) || r.title || text.slice(0, 40);
      setTitle(name);
      setRefine("");
      setLib((l) => saveLib([{ id: Date.now(), title: name, prompt: text, html: r.html, at: new Date().toISOString() }, ...l.filter((g) => g.html !== base)].slice(0, 12)));
      onToast(base ? "🛠️ Đã cập nhật game!" : "🎮 Game của bạn đã sẵn sàng!");
      window.setTimeout(() => stageRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    } catch (err) {
      onToast(err.message || "AI đang bận, thử lại sau nhé.");
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = `${(title || "game-ai").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40)}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(html);
      onToast("📋 Đã sao chép mã game.");
    } catch {
      onToast("Không sao chép được.");
    }
  };
  const undo = () => {
    if (!versions.length) return;
    setHtml(versions[0]);
    setVersions((v) => v.slice(1));
    onToast("↩️ Đã quay lại bản trước.");
  };

  const publish = async () => {
    if (!title.trim()) return onToast("Đặt tên cho game trước nhé.");
    setPublishing(true);
    try {
      await apiRequest("/api/projects", {
        method: "POST",
        body: { title: title.trim().slice(0, 100), description: `Game tạo bằng AI: ${prompt.slice(0, 300)}`, category: "game", payloadData: html }
      });
      onToast("🚀 Đã đăng game lên kho game của lớp!");
      onPublished?.();
    } catch (err) {
      onToast(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const lines = useMemo(() => (code ? code.split("\n").length : 0), [code]);

  return (
    <section className="ai-maker glass-card">
      <header className="ai-head">
        <span className="ai-orb" aria-hidden="true"><i /><i /><i /></span>
        <div>
          <h3>Xưởng Game AI</h3>
          <p>Mô tả trò chơi bạn muốn, AI sẽ lập trình nó trong vài chục giây. Bạn sẽ thấy AI viết code trực tiếp.</p>
        </div>
      </header>

      {!enabled && <p className="ai-off">Máy chủ chưa bật AI. Nhờ admin thêm API key nhé.</p>}

      <div className="ai-input">
        <textarea
          rows={3}
          maxLength={1200}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run(prompt); }}
          placeholder="Ví dụ: game bắt trái cây rơi, trái vàng +5 điểm, bom thì mất mạng, có 3 mạng…"
          disabled={busy}
        />
        <button type="button" className="ai-go" disabled={busy || !enabled} onClick={() => run(prompt)}>
          {busy ? <span className="ai-spin" aria-hidden="true" /> : "✨"} {busy ? "Đang tạo…" : "Tạo game"}
        </button>
      </div>
      <div className="ai-opts">
        <span>Phong cách:</span>
        {STYLES.map((s) => (
          <button key={s} type="button" className={`ai-opt${style === s ? " is-on" : ""}`} onClick={() => setStyle(style === s ? "" : s)} disabled={busy}>{s}</button>
        ))}
        <span>Độ khó:</span>
        {LEVELS.map((l) => (
          <button key={l} type="button" className={`ai-opt${level === l ? " is-on" : ""}`} onClick={() => setLevel(l)} disabled={busy}>{l}</button>
        ))}
      </div>
      <div className="ai-ideas">
        {IDEAS.map((idea) => (
          <button key={idea.t} type="button" className="ai-idea" title={idea.p} onClick={() => setPrompt(idea.p)} disabled={busy}>{idea.t}</button>
        ))}
        <button type="button" className="ai-idea is-dice" onClick={() => setPrompt(IDEAS[Math.floor(Math.random() * IDEAS.length)].p)} disabled={busy}>🎲 Ngẫu nhiên</button>
      </div>

      {busy && (
        <div className="ai-wait" role="status">
          <div className="ai-wait-top">
            <span className="ai-pixels" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ "--i": i }} />)}</span>
            <p>{code ? `AI đang viết code… ${lines} dòng` : WAIT[step]} <small>{elapsed}s{model ? ` · ${model}` : ""}</small></p>
          </div>
          {code && <pre ref={codeRef} className="ai-live-code">{code.slice(-4000)}</pre>}
        </div>
      )}

      {html && !busy && (
        <div className="ai-result" ref={stageRef}>
          <div className="ai-view-tabs">
            <button type="button" className={view === "play" ? "is-on" : ""} onClick={() => setView("play")}>🎮 Chơi</button>
            <button type="button" className={view === "code" ? "is-on" : ""} onClick={() => setView("code")}>🧑‍💻 Xem code</button>
          </div>
          <div className="ai-stage">
            {view === "play" ? <SandboxFrame ref={frameRef} title={title || "Game AI"} html={html} /> : <pre className="ai-code-view">{html}</pre>}
          </div>
          <div className="ai-tools">
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Tên game" />
            <button type="button" className="cz-btn" onClick={() => frameRef.current?.fullscreen()}>⛶ Toàn màn hình</button>
            <button type="button" className="cz-btn" onClick={() => frameRef.current?.reload()}>↻ Chơi lại</button>
            {versions.length > 0 && <button type="button" className="cz-btn" onClick={undo}>↩️ Bản trước</button>}
            <button type="button" className="cz-btn" onClick={copy}>📋 Sao chép</button>
            <button type="button" className="cz-btn" onClick={download}>⬇ Tải .html</button>
            <button type="button" className="cz-btn is-primary" disabled={publishing} onClick={publish}>{publishing ? "Đang đăng…" : "🚀 Đăng cho cả lớp"}</button>
          </div>
          <div className="ai-refine">
            <input value={refine} onChange={(e) => setRefine(e.target.value)} placeholder="Muốn sửa gì? VD: thêm nhạc nền, nhân vật màu hồng, khó hơn…" maxLength={600} onKeyDown={(e) => e.key === "Enter" && run(refine, html)} />
            <button type="button" className="cz-btn is-primary" onClick={() => run(refine, html)}>Sửa bằng AI</button>
          </div>
          <div className="ai-quickfix">
            {["Sửa lỗi để game chạy được", "Thêm nhạc nền và hiệu ứng âm thanh", "Thêm nút điều khiển cảm ứng to hơn", "Làm đồ họa đẹp hơn", "Thêm cấp độ và boss", "Thêm bảng xếp hạng điểm"].map((q) => (
              <button key={q} type="button" className="ai-idea" onClick={() => run(q, html)}>{q}</button>
            ))}
          </div>
        </div>
      )}

      {lib.length > 0 && (
        <div className="ai-lib">
          <h4>Game của tôi <small>(lưu trên máy này)</small></h4>
          <div className="ai-lib-list">
            {lib.map((g) => (
              <div key={g.id} className="ai-lib-item">
                <button type="button" onClick={() => { setHtml(g.html); setTitle(g.title); setPrompt(g.prompt || ""); setVersions([]); setView("play"); }}>
                  <b>{g.title}</b>
                  <small>{new Date(g.at).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small>
                </button>
                <button type="button" className="ai-lib-del" aria-label="Xóa" onClick={() => setLib((l) => saveLib(l.filter((x) => x.id !== g.id)))}>×</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
