import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";
import { Button, useConfirm } from "../ui/primitives";

/* Admin: write one or many site notices (the popup everybody sees once), and delete from the list.
   Also shows which accounts are close to the 90-day automatic deletion. */

const blank = () => ({ key: Math.random().toString(36).slice(2), title: "", body: "" });
const fmt = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");

export default function AdminNotices() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [rows, setRows] = useState([blank()]);
  const [list, setList] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState("");
  const [idle, setIdle] = useState(null);

  const load = useCallback(() => {
    apiRequest("/api/adminx/notices").then((r) => setList(r.items || [])).catch(() => setList([]));
    apiRequest("/api/adminx/inactive").then(setIdle).catch(() => setIdle(null));
  }, []);
  useEffect(load, [load]);

  const setRow = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const filled = rows.filter((r) => r.title.trim() || r.body.trim());

  const post = async (e) => {
    e.preventDefault();
    if (!filled.length) return showToast("Nhập tiêu đề hoặc nội dung cho ít nhất một thông báo.", { type: "error" });
    setBusy("post");
    try {
      const r = await apiRequest("/api/adminx/notices", { method: "POST", body: { items: filled.map(({ title, body }) => ({ title, body })) } });
      showToast(`📢 Đã đăng ${r.added} thông báo. Mọi người sẽ thấy khi vào web.`, { type: "success" });
      setRows([blank()]);
      load();
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy("");
    }
  };

  const remove = async (ids) => {
    if (!ids.length) return;
    if (!(await confirm({ title: `Xóa ${ids.length} thông báo?`, text: "Thông báo sẽ biến mất khỏi danh sách và không hiện với ai nữa.", danger: true, confirmLabel: "Xóa" }))) return;
    setBusy("del");
    try {
      const r = await apiRequest(`/api/adminx/notices?ids=${encodeURIComponent(ids.join(","))}`, { method: "DELETE" });
      showToast(`🗑️ Đã xóa ${r.removed} thông báo.`, { type: "success" });
      setPicked(new Set());
      load();
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy("");
    }
  };

  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allPicked = list && list.length > 0 && picked.size === list.length;

  return (
    <>
      <section className="ui-card ctl-card" id="admin-notices">
        <h3>🪧 Thông báo vào web</h3>
        <p className="ui-muted ctl-note">Mỗi thông báo hiện một lần khi ai đó vào web. Bấm OK là không bao giờ hiện lại với người đó. Thêm nhiều dòng để đăng nhiều thông báo cùng lúc.</p>
        <form onSubmit={post} className="ctl-form">
          {rows.map((r, i) => (
            <div key={r.key} className="an-row">
              <input className="ui-input" value={r.title} maxLength={80} onChange={(e) => setRow(r.key, { title: e.target.value })} placeholder={`Tiêu đề ${i + 1}`} aria-label={`Tiêu đề thông báo ${i + 1}`} />
              <textarea className="ui-input" rows={2} maxLength={2000} value={r.body} onChange={(e) => setRow(r.key, { body: e.target.value })} placeholder="Nội dung" aria-label={`Nội dung thông báo ${i + 1}`} />
              {rows.length > 1 && <button type="button" className="an-x" aria-label="Bỏ dòng này" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>✕</button>}
            </div>
          ))}
          <div className="an-actions">
            <Button type="button" size="sm" variant="soft" disabled={rows.length >= 20} onClick={() => setRows((rs) => [...rs, blank()])}>＋ Thêm dòng</Button>
            <Button type="submit" loading={busy === "post"}>📢 Đăng {filled.length > 1 ? `${filled.length} thông báo` : "thông báo"}</Button>
          </div>
        </form>
      </section>

      <section className="ui-card ctl-card">
        <h3>📋 Danh sách thông báo {list ? `(${list.length})` : ""}</h3>
        {list && list.length === 0 && <p className="ui-muted">Chưa có thông báo nào.</p>}
        {list && list.length > 0 && (
          <>
            <div className="an-bar">
              <label className="ctl-check"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(list.map((n) => n.id)))} /> Chọn tất cả</label>
              <Button size="sm" variant="danger" disabled={!picked.size} loading={busy === "del"} onClick={() => remove([...picked])}>🗑️ Xóa đã chọn ({picked.size})</Button>
            </div>
            <ul className="an-list">
              {list.map((n) => (
                <li key={n.id}>
                  <input type="checkbox" checked={picked.has(n.id)} onChange={() => toggle(n.id)} aria-label={`Chọn ${n.title}`} />
                  <div>
                    <strong>{n.title}</strong>
                    {n.body && <p>{n.body}</p>}
                    <small>{fmt(n.at)}{n.by ? ` · ${n.by}` : ""}</small>
                  </div>
                  <Button size="sm" variant="danger" disabled={busy === "del"} onClick={() => remove([n.id])}>Xóa</Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {idle && (
        <section className="ui-card ctl-card">
          <h3>⏳ Tài khoản không truy cập {idle.days} ngày</h3>
          <p className="ui-muted ctl-note">
            Tài khoản không vào web {idle.days} ngày sẽ tự bị xóa (email được báo trước ở ngày {idle.warnAtDays}). Quy tắc bắt đầu tính từ {fmt(idle.policyStart)}, nên sớm nhất {fmt(idle.firstPossibleDeletion)} mới có tài khoản bị xóa. {idle.protectedCount} tài khoản Admin / Giáo viên / Dev / Manager không bao giờ bị xóa.
          </p>
          {idle.soon.length === 0 ? <p className="ui-muted">Chưa có tài khoản nào sắp bị xóa.</p> : (
            <ul className="an-list is-plain">
              {idle.soon.map((u) => (
                <li key={u.id}>
                  <div><strong>{u.displayName || u.username}</strong> <small>@{u.username} · vào lần cuối {fmt(u.lastSeen) || "chưa từng"}</small></div>
                  <span className={`an-left${u.daysLeft <= 7 ? " is-hot" : ""}`}>còn {Math.max(0, u.daysLeft)} ngày</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
