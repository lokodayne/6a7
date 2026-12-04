import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";
import { Button, EmptyState, Skeleton, useConfirm } from "../ui/primitives";

/* Trung tâm điều hành: live stats, running calls, announcements, channel lock / slow mode, raid clean-up.
   Refreshes itself every 10 s while open. */

const SLOW = [
  [0, "Tắt"],
  [5, "5 giây"],
  [10, "10 giây"],
  [30, "30 giây"],
  [60, "1 phút"],
  [300, "5 phút"]
];
const PURGE = [
  [10, "10 phút qua"],
  [60, "1 giờ qua"],
  [360, "6 giờ qua"],
  [1440, "24 giờ qua"]
];
const since = (ms) => {
  if (!ms) return "";
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 1 ? "vừa xong" : m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`;
};

export default function AdminControl() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [ann, setAnn] = useState({ channel: "sanh-chung", text: "", everyone: true, pin: true });
  const [purge, setPurge] = useState({ channel: "sanh-chung", minutes: 10 });

  const load = useCallback(async () => {
    try {
      setData(await apiRequest("/api/adminx/control"));
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    const id = window.setInterval(() => !document.hidden && load(), 10000);
    return () => window.clearInterval(id);
  }, [load]);

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) showToast(typeof ok === "function" ? ok(r) : ok, { type: "success" });
      await load();
      return r;
    } catch (e) {
      showToast(e.message, { type: "error" });
      return null;
    } finally {
      setBusy("");
    }
  };

  const endCall = async (c) => {
    if (!c.stuck && !(await confirm({ title: `Kết thúc ${c.label}?`, text: `${c.people.length} người đang trong cuộc gọi sẽ bị ngắt.`, danger: true, confirmLabel: "Kết thúc" }))) return;
    run(`call:${c.room}`, () => apiRequest("/api/adminx/call/end", { method: "POST", body: { room: c.room } }), c.stuck ? "Đã dọn cuộc gọi bị kẹt." : "Đã kết thúc cuộc gọi.");
  };
  const setRule = (ch, patch) =>
    run(`rule:${ch.id}`, () => apiRequest("/api/adminx/rules", { method: "POST", body: { channel: ch.id, ...ch.rule, ...patch } }), (r) =>
      `${ch.label}: ${r.rule.locked ? "đã khóa (chỉ đọc)" : "đang mở"}${r.rule.slow ? ` · chế độ chậm ${r.rule.slow}s` : ""}`);
  const announce = async (e) => {
    e.preventDefault();
    if (!ann.text.trim()) return showToast("Nhập nội dung thông báo trước nhé.", { type: "error" });
    const r = await run("announce", () => apiRequest("/api/adminx/announce", { method: "POST", body: ann }), "📢 Đã đăng thông báo.");
    if (r) setAnn((a) => ({ ...a, text: "" }));
  };
  const purgeChannel = async () => {
    const ch = data.channels.find((c) => c.id === purge.channel);
    const label = PURGE.find(([m]) => m === purge.minutes)?.[1];
    if (!(await confirm({ title: `Xóa mọi tin nhắn ${label} ở ${ch?.label}?`, text: "Dùng khi kênh bị spam. Không thể hoàn tác.", danger: true, confirmLabel: "Xóa tin nhắn" }))) return;
    run("purge", () => apiRequest("/api/adminx/purge-channel", { method: "POST", body: purge }), (r) => `Đã xóa ${r.deleted} tin nhắn.`);
  };

  if (err && !data) return <EmptyState icon="⚠️" title="Không mở được trung tâm điều hành" text={err} action={<Button onClick={load}>Thử lại</Button>} />;
  const st = data?.stats;
  const maxDay = Math.max(1, ...(st?.perDay || []).map((d) => d.n));
  const strong = data && (data.me.isRoot || data.me.level >= 3);

  return (
    <div className="ctl">
      <div className="acx-stats ctl-stats">
        {[
          ["👥", "Tài khoản", st?.users],
          ["🆕", "Mới 7 ngày", st?.newUsers7d],
          ["🟢", "Đang online", st?.online],
          ["💬", "Tin nhắn 24h", st?.messages24h],
          ["🙋", "Người nhắn 24h", st?.active24h],
          ["📞", "Cuộc gọi đang mở", data?.calls.length]
        ].map(([ic, label, n]) => (
          <div key={label} className="acx-stat is-static">
            <span aria-hidden="true">{ic}</span>
            <b>{data ? n ?? 0 : "–"}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>

      <div className="ctl-grid">
        <section className="ui-card ctl-card">
          <h3>📈 Tin nhắn 14 ngày qua</h3>
          {!data ? (
            <Skeleton w="100%" h={120} r={12} />
          ) : (
            <div className="ctl-bars" role="img" aria-label={`Tin nhắn mỗi ngày, cao nhất ${maxDay}`}>
              {st.perDay.map((d) => (
                <div key={d.day} className="ctl-bar" title={`${d.day.slice(8)}/${d.day.slice(5, 7)}: ${d.n} tin`}>
                  <i style={{ height: `${Math.max(3, (d.n / maxDay) * 100)}%` }} />
                  <small>{d.day.slice(8)}</small>
                </div>
              ))}
            </div>
          )}
          <h4>🏆 Nhắn nhiều nhất 7 ngày</h4>
          {!data ? <Skeleton w="70%" h={14} /> : st.top.length ? (
            <ol className="ctl-top">{st.top.map((t) => <li key={t.id}><span>{t.name}</span><b>{t.n}</b></li>)}</ol>
          ) : <p className="ui-muted">Chưa có tin nhắn.</p>}
        </section>

        <section className="ui-card ctl-card">
          <h3>📞 Cuộc gọi đang mở</h3>
          {!data ? <Skeleton w="100%" h={60} r={12} /> : data.calls.length ? (
            <ul className="ctl-calls">
              {data.calls.map((c) => (
                <li key={c.room} className={c.stuck ? "is-stuck" : ""}>
                  <div>
                    <b>{c.label}</b>
                    <small>
                      {c.stuck ? "⚠️ Bị kẹt: không còn ai trong phòng" : `${c.people.length} người: ${c.people.map((p) => `${p.name}${p.video ? " 🎥" : ""}${p.muted ? " 🔇" : ""}`).join(", ")}`}
                      {c.startedAt ? ` · ${since(c.startedAt)}` : ""}{c.by ? ` · bắt đầu bởi ${c.by}` : ""}
                    </small>
                  </div>
                  <Button size="sm" variant={c.stuck ? "soft" : "danger"} loading={busy === `call:${c.room}`} onClick={() => endCall(c)}>{c.stuck ? "🧹 Dọn" : "⛔ Kết thúc"}</Button>
                </li>
              ))}
            </ul>
          ) : <p className="ui-muted">Không có cuộc gọi nào.</p>}
        </section>

        <section className="ui-card ctl-card">
          <h3>📢 Đăng thông báo</h3>
          <form onSubmit={announce} className="ctl-form">
            <select className="ui-input" value={ann.channel} onChange={(e) => setAnn({ ...ann, channel: e.target.value })} aria-label="Kênh">
              {(data?.channels || [{ id: "sanh-chung", label: "#sảnh-chung" }]).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <textarea className="ui-input" rows={3} maxLength={1500} value={ann.text} onChange={(e) => setAnn({ ...ann, text: e.target.value })} placeholder="VD: Thứ 2 nhớ mang áo đồng phục thể dục nhé cả lớp!" aria-label="Nội dung thông báo" />
            <label className="ctl-check"><input type="checkbox" checked={ann.everyone} onChange={(e) => setAnn({ ...ann, everyone: e.target.checked })} /> Gắn @everyone và gửi thông báo đẩy cho cả lớp</label>
            <label className="ctl-check"><input type="checkbox" checked={ann.pin} onChange={(e) => setAnn({ ...ann, pin: e.target.checked })} /> Ghim lên đầu kênh</label>
            <Button type="submit" loading={busy === "announce"}>📢 Đăng</Button>
          </form>
        </section>

        <section className="ui-card ctl-card">
          <h3>🔐 Quy tắc kênh chat</h3>
          <p className="ui-muted ctl-note">Khóa = chỉ đọc. Chế độ chậm = mỗi người phải chờ giữa 2 tin. Admin, giáo viên, dev, staff và QTV chat không bị giới hạn.</p>
          {!data ? <Skeleton w="100%" h={90} r={12} /> : (
            <ul className="ctl-rules">
              {data.channels.map((c) => (
                <li key={c.id}>
                  <b>{c.label}</b>
                  <label className="ctl-check">
                    <input type="checkbox" checked={c.rule.locked} disabled={busy === `rule:${c.id}`} onChange={(e) => setRule(c, { locked: e.target.checked })} /> 🔒 Khóa
                  </label>
                  <select className="ui-input" value={c.rule.slow || 0} disabled={busy === `rule:${c.id}`} onChange={(e) => setRule(c, { slow: Number(e.target.value) })} aria-label={`Chế độ chậm ${c.label}`}>
                    {SLOW.map(([v, l]) => <option key={v} value={v}>🐢 {l}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          )}
        </section>

        {strong && (
          <section className="ui-card ctl-card is-danger">
            <h3>🧹 Dọn kênh bị spam</h3>
            <p className="ui-muted ctl-note">Xóa mọi tin nhắn trong một khoảng thời gian gần đây của một kênh.</p>
            <div className="ctl-form is-row">
              <select className="ui-input" value={purge.channel} onChange={(e) => setPurge({ ...purge, channel: e.target.value })} aria-label="Kênh cần dọn">
                {(data?.channels || []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select className="ui-input" value={purge.minutes} onChange={(e) => setPurge({ ...purge, minutes: Number(e.target.value) })} aria-label="Khoảng thời gian">
                {PURGE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <Button variant="danger" loading={busy === "purge"} onClick={purgeChannel} disabled={!data}>Xóa tin nhắn</Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
