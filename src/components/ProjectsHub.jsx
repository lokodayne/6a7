import React, { useEffect, useRef, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest, validateSlugClient } from "../lib/api";
import SandboxFrame from "../ui/SandboxFrame";

const CAT_LABELS = {
  all: "Tất cả",
  web: "🌐 Web HTML",
  game: "🎮 Game HTML",
  art: "🎨 Tranh vẽ"
};

const SLIDE_THEMES = {
  navy: { bg: "linear-gradient(135deg,#0f2547,#1d63dc)", fg: "#ffffff" },
  sky: { bg: "linear-gradient(135deg,#e0f2fe,#ffffff)", fg: "#0f2547" },
  emerald: { bg: "linear-gradient(135deg,#064e3b,#10b981)", fg: "#ffffff" },
  sunset: { bg: "linear-gradient(135deg,#7c2d12,#f97316)", fg: "#ffffff" },
  violet: { bg: "linear-gradient(135deg,#3b0764,#7c3aed)", fg: "#ffffff" },
  dark: { bg: "#0f172a", fg: "#f8fafc" }
};

export function ProjectViewerModal({ projectId, currentUser, onClose, onChanged }) {
  const { showToast } = useToast();
  const [proj, setProj] = useState(null);
  const [loading, setLoading] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (!projectId) {
      setProj(null);
      return;
    }
    setLoading(true);
    setSlideIdx(0);
    apiRequest(`/api/projects?id=${encodeURIComponent(projectId)}`)
      .then((d) => setProj(d.project || null))
      .catch((err) => showToast(err.message))
      .finally(() => setLoading(false));
  }, [projectId, showToast]);

  if (!projectId) return null;

  const toggleLike = async () => {
    if (!currentUser) return showToast("Vui lòng đăng nhập để thả tim!");
    try {
      const res = await apiRequest("/api/projects/like", { method: "POST", body: { projectId } });
      setProj((p) => (p ? { ...p, likes: res.likes } : p));
      onChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const addComment = async (e) => {
    e.preventDefault();
    if (!currentUser) return showToast("Vui lòng đăng nhập để bình luận!");
    if (!commentText.trim()) return;
    try {
      const res = await apiRequest("/api/projects/comment", { method: "POST", body: { projectId, text: commentText.trim() } });
      setProj((p) => (p ? { ...p, comments: res.comments } : p));
      setCommentText("");
      onChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const renderContent = () => {
    if (loading || !proj) return <p>Đang tải dự án...</p>;
    if (proj.category === "art") {
      return <img src={proj.payloadData} alt={proj.title} style={{ maxWidth: "100%", borderRadius: 14, display: "block", margin: "0 auto" }} />;
    }
    if (proj.category === "web" || proj.category === "game") {
      return (
        <div>
          <SandboxFrame
            title={proj.title}
            sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock"
            html={proj.payloadData}
            autoFocus={false}
            style={{ width: "100%", height: 420, border: "1px solid #cbd5e1", borderRadius: 14, background: "#fff" }}
          />
          {proj.slug && (
            <p style={{ marginTop: 8 }}>
              <a href={`/${proj.slug}`} target="_blank" rel="noopener noreferrer" className="eco-btn is-primary">
                Mở toàn màn hình tại /{proj.slug} ↗
              </a>
            </p>
          )}
        </div>
      );
    }
    if (proj.category === "ppt") {
      let slides = [];
      try { slides = JSON.parse(proj.payloadData).slides || []; } catch {}
      const cur = slides[slideIdx] || { title: proj.title, body: "", theme: "navy" };
      const th = SLIDE_THEMES[cur.theme] || SLIDE_THEMES.navy;
      return (
        <div>
          <div className="ppt-stage" style={{ background: th.bg, color: th.fg }}>
            <h2 style={{ margin: 0 }}>{cur.title}</h2>
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "inherit", fontSize: "1.05rem" }}>{cur.body}</pre>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 10 }}>
            <button type="button" className="eco-btn" onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}>← Slide trước</button>
            <span style={{ alignSelf: "center" }}>{slideIdx + 1} / {Math.max(1, slides.length)}</span>
            <button type="button" className="eco-btn" onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}>Slide tiếp →</button>
          </div>
        </div>
      );
    }
    if (proj.category === "word") {
      return (
        <iframe
          title={proj.title}
          sandbox=""
          srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;line-height:1.6}</style></head><body>${proj.payloadData}</body></html>`}
          style={{ width: "100%", height: 380, border: "1px solid #cbd5e1", borderRadius: 14, background: "#fff" }}
        />
      );
    }
    if (proj.category === "excel") {
      let sheet = { cols: ["A", "B", "C", "D"], rows: 10, cells: {} };
      try { sheet = JSON.parse(proj.payloadData); } catch {}
      return (
        <div className="excel-wrap">
          <table className="excel-table">
            <thead>
              <tr><th>#</th>{(sheet.cols || []).map((c) => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.min(18, sheet.rows || 10) }, (_, r) => (
                <tr key={r}>
                  <th>{r + 1}</th>
                  {(sheet.cols || []).map((c) => <td key={c} style={{ padding: "6px 8px" }}>{sheet.cells?.[`${c}${r + 1}`] || ""}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="hub-modal is-open" role="dialog" aria-modal="true" aria-label="Xem dự án 6A7">
      <div className="hub-modal-backdrop" onClick={onClose} />
      <div className="admin-panel" style={{ maxWidth: 880 }}>
        <div className="admin-head">
          <div>
            <h3 style={{ margin: 0 }}>{proj?.title || "Dự án 6A7"}</h3>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "#94a3b8" }}>
              {proj ? `${CAT_LABELS[proj.category] || proj.category} • ${proj.authorDisplayName} (@${proj.authorUsername})` : ""}
            </p>
          </div>
          <button type="button" className="admin-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="admin-body" style={{ display: "grid", gap: 16 }}>
          {renderContent()}
          {proj && (
            <>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <button type="button" className="eco-btn is-primary" onClick={toggleLike}>
                  ❤️ Thích ({proj.likes?.length || 0})
                </button>
                {proj.description && <span style={{ color: "#475569", fontSize: "0.9rem" }}>{proj.description}</span>}
              </div>
              <div style={{ display: "grid", gap: 8 }}>
                <strong>Bình luận ({proj.comments?.length || 0})</strong>
                {(proj.comments || []).map((c) => (
                  <div key={c.id} style={{ padding: "8px 12px", borderRadius: 10, background: "#f1f5f9", color: "#0f172a", fontSize: "0.86rem" }}>
                    <strong>{c.displayName} (@{c.username}):</strong> {c.text}
                  </div>
                ))}
                <form style={{ display: "flex", gap: 8 }} onSubmit={addComment}>
                  <input type="text" className="eco-input" value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Viết bình luận khen ngợi hoặc góp ý..." />
                  <button type="submit" className="eco-btn is-primary">Gửi</button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ProjectsHub({ user, projects, onRefresh, onOpenProject }) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState("gallery"); // "gallery" | "paint" | "playground"
  const [filter, setFilter] = useState("all");

  /* Paint Canvas State */
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState("#1d63dc");
  const [brushSize, setBrushSize] = useState(5);
  const [eraser, setEraser] = useState(false);
  const [artTitle, setArtTitle] = useState("Tranh vẽ 6A7");
  const [artDesc, setArtDesc] = useState("");

  /* HTML Code Playground State */
  const [pgTitle, setPgTitle] = useState("Trang web sáng tạo 6A7");
  const [pgSlug, setPgSlug] = useState("");
  const [pgCategory, setPgCategory] = useState("web");
  const [pgCode, setPgCode] = useState(
    `<!DOCTYPE html>\n<html lang="vi">\n<head>\n<meta charset="UTF-8">\n<style>\nbody{font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:linear-gradient(135deg,#dbeafe,#eff6ff);color:#0f2547}\n.card{background:#fff;padding:32px;border-radius:20px;box-shadow:0 12px 30px rgba(15,37,71,.12);text-align:center}\n</style>\n</head>\n<body>\n<div class="card">\n  <h1>Xin chào từ lớp 6A7!</h1>\n  <p>Tự sửa mã HTML/CSS/JS và nhấn Xuất bản để cả lớp cùng xem.</p>\n</div>\n</body>\n</html>`
  );

  useEffect(() => {
    if (subTab !== "paint") return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
  }, [subTab]);

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: ((cx - rect.left) / rect.width) * 720, y: ((cy - rect.top) / rect.height) * 360 };
  };

  const startDraw = (e) => {
    drawingRef.current = true;
    const ctx = canvasRef.current.getContext("2d");
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const moveDraw = (e) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const p = getPos(e);
    ctx.lineCap = "round";
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = eraser ? "#ffffff" : color;
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const stopDraw = () => { drawingRef.current = false; };

  const publishDrawing = async () => {
    const dataUrl = canvasRef.current?.toDataURL("image/png");
    if (!dataUrl || !artTitle.trim()) return showToast("Nhập tên bức tranh trước khi đăng!");
    try {
      await apiRequest("/api/projects", {
        method: "POST",
        body: { title: artTitle.trim(), description: artDesc.trim(), category: "art", thumbnailData: dataUrl, payloadData: dataUrl }
      });
      showToast("🎨 Đã đăng tranh vẽ lên Phòng Trưng Bày 6A7!");
      setSubTab("gallery");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    }
  };

  const uploadArtImage = (file) => {
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) return showToast("Ảnh tối đa 1.5 MB.");
    const r = new FileReader();
    r.onload = async () => {
      const dataUrl = String(r.result || "");
      try {
        await apiRequest("/api/projects", {
          method: "POST",
          body: { title: artTitle.trim() || file.name, description: artDesc.trim(), category: "art", thumbnailData: dataUrl, payloadData: dataUrl }
        });
        showToast("🖼️ Đã đăng ảnh tranh vẽ lên Dự án!");
        setSubTab("gallery");
        onRefresh();
      } catch (err) { showToast(err.message); }
    };
    r.readAsDataURL(file);
  };

  const publishPlayground = async (e) => {
    e.preventDefault();
    if (pgSlug.trim()) {
      const chk = validateSlugClient(pgSlug);
      if (!chk.ok) return showToast(chk.reason);
    }
    try {
      await apiRequest("/api/projects", {
        method: "POST",
        body: { title: pgTitle.trim(), description: "Tạo bằng Sân chơi Code HTML/CSS/JS 6A7", category: pgCategory, slug: pgSlug.trim().toLowerCase(), payloadData: pgCode }
      });
      showToast("🚀 Đã xuất bản dự án lên Cộng đồng 6A7!");
      setPgSlug("");
      setSubTab("gallery");
      onRefresh();
    } catch (err) { showToast(err.message); }
  };

  const deleteProj = async (id) => {
    if (!window.confirm("Xóa dự án này?")) return;
    try {
      await apiRequest(`/api/projects?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      showToast("Đã xóa dự án.");
      onRefresh();
    } catch (err) { showToast(err.message); }
  };

  const visibleProjects = filter === "all" ? projects : projects.filter((p) => p.category === filter);

  return (
    <div className="dash-pane">
      <div className="dash-pane-intro">
        <h3>🚀 Đăng &amp; Khám Phá Dự Án 6A7 (Vẽ Tranh • Web HTML • Game HTML)</h3>
        <p>Tự vẽ tranh bằng Bảng Vẽ 6A7, lập trình Web/Game HTML trực tiếp hoặc xem dự án của bạn bè và giáo viên.</p>
      </div>

      <div className="eco-tabs">
        <button type="button" className={`eco-tab${subTab === "gallery" ? " is-active" : ""}`} onClick={() => setSubTab("gallery")}>🌟 Thư Viện Dự Án ({projects.length})</button>
        <button type="button" className={`eco-tab${subTab === "paint" ? " is-active" : ""}`} onClick={() => setSubTab("paint")}>🎨 Bảng Vẽ Tranh &amp; Đăng Ảnh</button>
        <button type="button" className={`eco-tab${subTab === "playground" ? " is-active" : ""}`} onClick={() => setSubTab("playground")}>💻 Code Playground HTML/JS</button>
      </div>

      {subTab === "gallery" && (
        <>
          <div className="eco-tabs">
            {Object.entries(CAT_LABELS).map(([k, label]) => (
              <button key={k} type="button" className={`eco-tab${filter === k ? " is-active" : ""}`} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>

          <div className="eco-grid-3">
            {visibleProjects.length === 0 ? (
              <div className="eco-card"><p>Chưa có dự án trong mục này. Hãy tạo bằng Bảng Vẽ hoặc Code Playground!</p></div>
            ) : (
              visibleProjects.map((p) => (
                <article key={p.id} className="eco-card">
                  <div className="proj-thumb">
                    {p.thumbnailData ? <img src={p.thumbnailData} alt={p.title} /> : <span>{(CAT_LABELS[p.category] || "✨").split(" ")[0]}</span>}
                  </div>
                  <span className="eco-badge">{CAT_LABELS[p.category] || p.category}</span>
                  <h4>{p.title}</h4>
                  <p>@{p.authorUsername} • ❤️ {p.likes?.length || 0} • 💬 {p.comments?.length || 0}</p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button type="button" className="eco-btn is-primary" onClick={() => onOpenProject(p.id)}>Xem / Chơi</button>
                    {p.slug && <a href={`/${p.slug}`} target="_blank" rel="noopener noreferrer" className="eco-btn">/{p.slug} ↗</a>}
                    {(user?.id === p.authorId || user?.isAdmin) && (
                      <button type="button" className="eco-btn is-danger" onClick={() => deleteProj(p.id)}>Xóa</button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}

      {subTab === "paint" && (
        <div className="eco-card" style={{ display: "grid", gap: 12 }}>
          <h4>🎨 Bảng Vẽ Tranh Điện Tử 6A7</h4>
          <div className="office-toolbar" style={{ alignItems: "center" }}>
            <input type="color" value={color} onChange={(e) => { setColor(e.target.value); setEraser(false); }} title="Màu cọ" />
            <label style={{ fontSize: "0.82rem" }}>Cỡ bút: <input type="range" min="2" max="28" value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} /></label>
            <button type="button" onClick={() => setEraser((v) => !v)}>{eraser ? "✏️ Đang tẩy" : "🧽 Cục tẩy"}</button>
            <button type="button" onClick={() => {
              const ctx = canvasRef.current.getContext("2d");
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, 720, 360);
            }}>🗑 Xóa trắng</button>
            <button type="button" onClick={() => {
              const a = document.createElement("a");
              a.href = canvasRef.current.toDataURL("image/png");
              a.download = `${artTitle || "tranh-6a7"}.png`;
              a.click();
            }}>⬇ Tải PNG</button>
          </div>
          <canvas
            ref={canvasRef}
            width={720}
            height={360}
            className="paint-canvas"
            onMouseDown={startDraw}
            onMouseMove={moveDraw}
            onMouseUp={stopDraw}
            onMouseLeave={stopDraw}
            onTouchStart={startDraw}
            onTouchMove={moveDraw}
            onTouchEnd={stopDraw}
          />
          <div className="eco-grid-2">
            <input type="text" className="eco-input" value={artTitle} onChange={(e) => setArtTitle(e.target.value)} placeholder="Tên tác phẩm tranh vẽ..." />
            <input type="text" className="eco-input" value={artDesc} onChange={(e) => setArtDesc(e.target.value)} placeholder="Mô tả ngắn..." />
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="eco-btn is-primary" onClick={publishDrawing}>🚀 Đăng Tranh Vẽ Lên Dự Án</button>
            <label className="eco-btn" style={{ cursor: "pointer" }}>
              🖼️ Hoặc Tải Ảnh Từ Máy
              <input type="file" accept="image/*" hidden onChange={(e) => uploadArtImage(e.target.files?.[0])} />
            </label>
          </div>
        </div>
      )}

      {subTab === "playground" && (
        <form className="eco-card" style={{ display: "grid", gap: 12 }} onSubmit={publishPlayground}>
          <h4>💻 Sân Chơi Lập Trình HTML / CSS / JS Trực Tiếp</h4>
          <div className="eco-grid-3">
            <input type="text" className="eco-input" value={pgTitle} onChange={(e) => setPgTitle(e.target.value)} placeholder="Tên dự án..." required />
            <input type="text" className="eco-input" value={pgSlug} onChange={(e) => setPgSlug(e.target.value)} placeholder="Slug tùy chọn (vd: web-cua-em)" />
            <select className="eco-select" value={pgCategory} onChange={(e) => setPgCategory(e.target.value)}>
              <option value="web">🌐 Dự án Web HTML</option>
              <option value="game">🎮 Dự án Game HTML</option>
            </select>
          </div>
          <div className="eco-grid-2">
            <textarea className="eco-textarea" rows={13} value={pgCode} onChange={(e) => setPgCode(e.target.value)} style={{ fontFamily: "monospace", fontSize: "0.82rem" }} />
            <SandboxFrame title="Live Preview" sandbox="allow-scripts" html={pgCode} autoFocus={false} style={{ width: "100%", height: 280, borderRadius: 14, border: "1px solid #cbd5e1", background: "#fff" }} />
          </div>
          <button type="submit" className="eco-btn is-primary" style={{ justifySelf: "start" }}>🚀 Xuất bản Dự án Ngay</button>
        </form>
      )}
    </div>
  );
}
