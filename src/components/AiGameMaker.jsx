import React, { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";

const IDEAS = [
  "Rắn săn mồi ăn chữ cái tiếng Anh, ăn đúng chữ trong từ được cộng điểm",
  "Bắn bóng bay có phép tính, bắn quả có đáp án đúng",
  "Mèo nhảy qua chướng ngại vật kiểu chạy vô tận, có xu và tăng tốc dần",
  "Lật thẻ trí nhớ với emoji động vật, có đồng hồ đếm ngược",
  "Đố vui địa lý Việt Nam 4 đáp án, có hiệu ứng pháo hoa khi đúng",
  "Phi thuyền né thiên thạch, nhặt sao để tăng khiên"
];
const WAIT = ["Đang phác thảo luật chơi…", "Đang vẽ nhân vật…", "Đang lập trình va chạm…", "Đang thêm hiệu ứng lấp lánh…", "Sắp xong rồi…"];

export default function AiGameMaker({ onPublished, onToast }) {
  const [prompt, setPrompt] = useState("");
  const [html, setHtml] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [refine, setRefine] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const frameRef = useRef(null);

  useEffect(() => {
    apiRequest("/api/ai/status").then((r) => setEnabled(Boolean(r.enabled))).catch(() => {});
  }, []);
  useEffect(() => {
    if (!busy) return undefined;
    setStep(0);
    const id = window.setInterval(() => setStep((s) => Math.min(WAIT.length - 1, s + 1)), 6000);
    return () => window.clearInterval(id);
  }, [busy]);

  const run = async (text, base) => {
    if (busy) return;
    if (String(text).trim().length < 4) return onToast("Mô tả game dài hơn chút nhé.");
    setBusy(true);
    try {
      const r = await apiRequest("/api/ai/game", { method: "POST", body: { prompt: text, base: base || "" } });
      setHtml(r.html);
      setTitle((t) => (base && t) || r.title || text.slice(0, 40));
      setRefine("");
      onToast(base ? "🛠️ Đã cập nhật game!" : "🎮 Game của bạn đã sẵn sàng!");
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

  return (
    <section className="ai-maker glass-card">
      <header className="ai-head">
        <span className="ai-orb" aria-hidden="true"><i /><i /><i /></span>
        <div>
          <h3>Xưởng Game AI</h3>
          <p>Mô tả trò chơi bạn muốn, AI sẽ lập trình nó trong vài chục giây.</p>
        </div>
      </header>

      {!enabled && <p className="ai-off">Máy chủ chưa bật AI. Nhờ admin thêm API key nhé.</p>}

      <div className="ai-input">
        <textarea
          rows={3}
          maxLength={1200}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ví dụ: game bắt trái cây rơi, trái vàng +5 điểm, bom thì mất mạng, có 3 mạng…"
          disabled={busy}
        />
        <button type="button" className="ai-go" disabled={busy || !enabled} onClick={() => run(prompt)}>
          {busy ? <span className="ai-spin" aria-hidden="true" /> : "✨"} {busy ? "Đang tạo…" : "Tạo game"}
        </button>
      </div>
      <div className="ai-ideas">
        {IDEAS.map((idea) => (
          <button key={idea} type="button" className="ai-idea" onClick={() => setPrompt(idea)} disabled={busy}>{idea}</button>
        ))}
      </div>

      {busy && (
        <div className="ai-wait" role="status">
          <span className="ai-pixels" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ "--i": i }} />)}</span>
          <p>{WAIT[step]}</p>
        </div>
      )}

      {html && !busy && (
        <div className="ai-result">
          <div className="ai-stage">
            <iframe ref={frameRef} title={title || "Game AI"} sandbox="allow-scripts allow-pointer-lock" srcDoc={html} />
          </div>
          <div className="ai-tools">
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Tên game" />
            <button type="button" className="cz-btn" onClick={() => frameRef.current?.requestFullscreen?.()}>⛶ Toàn màn hình</button>
            <button type="button" className="cz-btn" onClick={() => { const f = frameRef.current; if (f) f.srcdoc = html + " "; }}>↻ Chơi lại</button>
            <button type="button" className="cz-btn" onClick={download}>⬇ Tải .html</button>
            <button type="button" className="cz-btn is-primary" disabled={publishing} onClick={publish}>{publishing ? "Đang đăng…" : "🚀 Đăng cho cả lớp"}</button>
          </div>
          <div className="ai-refine">
            <input value={refine} onChange={(e) => setRefine(e.target.value)} placeholder="Muốn sửa gì? VD: thêm nhạc nền, nhân vật màu hồng, khó hơn…" maxLength={600} onKeyDown={(e) => e.key === "Enter" && run(refine, html)} />
            <button type="button" className="cz-btn is-primary" onClick={() => run(refine, html)}>Sửa bằng AI</button>
          </div>
        </div>
      )}
    </section>
  );
}
