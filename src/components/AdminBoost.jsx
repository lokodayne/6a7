import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";
import { Button, useConfirm } from "../ui/primitives";
import "../styles/boost.css";

/* Admin: approve / reject boost payments, ZaloPay QR config (defaults to /assets/donate-qr.png), manual boost & coin grants, filterable CSV payment history */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const KIND = { zalopay: "ZaloPay QR", cash: "Tiền mặt", coin: "Đổi Coin", manual: "Admin cộng", giftcode: "Giftcode" };
const ST = { approved: "✅ Hoàn tất", rejected: "❌ Từ chối", cancelled: "↩️ Đã hủy", pending: "⏳ Chờ duyệt" };

export default function AdminBoost() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ payee: "CAO ANH DUY", account: "99ZP26321M81554467", note: "", qr: "/assets/donate-qr.png" });
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState("");
  const [grant, setGrant] = useState({ username: "", boosts: 1, note: "" });
  const [coinForm, setCoinForm] = useState({ username: "", delta: 100, reason: "Admin thưởng coin" });
  const [histFilter, setHistFilter] = useState("all");
  const [histQ, setHistQ] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await apiRequest("/api/adminx/boost");
      setData(r);
      setCfg((c) => (c.loaded ? c : { ...r.config, loaded: true }));
    } catch (e) { showToast(e.message, { type: "error" }); }
  }, [showToast]);
  useEffect(() => {
    load();
    const id = window.setInterval(() => !document.hidden && load(), 8000);
    return () => window.clearInterval(id);
  }, [load]);

  const decide = async (rec, action) => {
    if (action === "approve" && !(await confirm({ title: `Đồng ý +${rec.boosts} boost?`, text: `@${rec.username} · ${KIND[rec.kind]} · ${vnd(rec.amountVnd)}. Chỉ bấm khi bạn đã nhận đủ tiền.`, confirmLabel: "Đồng ý (+Boost)" }))) return;
    setBusy(rec.id);
    try {
      await apiRequest("/api/adminx/boost/decide", { method: "POST", body: { id: rec.id, action, note: reasons[rec.id] || "" } });
      showToast(action === "approve" ? `✅ Đã duyệt & cộng +${rec.boosts} boost!` : "❌ Đã từ chối — chưa cộng boost.", { type: "success" });
      load();
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };

  const pickQr = (file) => {
    if (!file) return;
    if (file.size > 1_300_000) return showToast("Ảnh QR tối đa khoảng 1.3 MB.", { type: "error" });
    const rd = new FileReader();
    rd.onload = () => setCfg((c) => ({ ...c, qr: String(rd.result) }));
    rd.readAsDataURL(file);
  };
  const saveCfg = async () => {
    setBusy("cfg");
    try {
      await apiRequest("/api/adminx/boost/config", { method: "POST", body: { payee: cfg.payee, account: cfg.account, note: cfg.note, qr: cfg.qr } });
      showToast("Đã lưu thông tin thanh toán ZaloPay.", { type: "success" });
      load();
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };
  const doGrant = async (e) => {
    e.preventDefault();
    setBusy("grant");
    try {
      await apiRequest("/api/adminx/boost/grant", { method: "POST", body: grant });
      showToast(`⚡ Đã cộng +${grant.boosts} boost cho @${grant.username.replace(/^@/, "")}.`, { type: "success" });
      setGrant({ username: "", boosts: 1, note: "" });
      load();
    } catch (err) { showToast(err.message, { type: "error" }); } finally { setBusy(""); }
  };
  const doGrantCoin = async (e) => {
    e.preventDefault();
    setBusy("coin");
    try {
      const r = await apiRequest("/api/adminx/coins/grant", { method: "POST", body: coinForm });
      showToast(`🪙 Đã cập nhật ${Number(coinForm.delta) > 0 ? "+" : ""}${coinForm.delta} coin cho @${coinForm.username.replace(/^@/, "")} (Số dư: ${r.balance}).`, { type: "success" });
      setCoinForm({ username: "", delta: 100, reason: "Admin thưởng coin" });
    } catch (err) { showToast(err.message, { type: "error" }); } finally { setBusy(""); }
  };

  const filteredHistory = useMemo(() => {
    const list = data?.history || [];
    const q = histQ.trim().toLowerCase();
    return list.filter((h) => {
      if (histFilter !== "all" && h.kind !== histFilter) return false;
      if (q && !`${h.username} ${h.name} ${h.note || ""} ${h.decidedBy || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, histFilter, histQ]);

  const exportCsv = () => {
    const rows = [["ID", "Username", "Phương thức", "Boost", "Số tiền (VNĐ)", "Coin", "Trạng thái", "Thời gian", "Người duyệt", "Ghi chú"]].concat(
      filteredHistory.map((h) => [
        h.id, `@${h.username}`, KIND[h.kind] || h.kind, h.boosts, h.amountVnd || 0, h.coins || 0,
        ST[h.status] || h.status, h.createdAt ? new Date(h.createdAt).toISOString() : "", h.decidedBy || "", h.decidedNote || h.note || ""
      ])
    );
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `lich-su-thanh-toan-6a7-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!data) return <div className="ui-card ctl-card"><p className="ui-muted">Đang tải dữ liệu Boost &amp; Thanh toán…</p></div>;

  return (
    <>
      <section className="ui-card ctl-card" id="admin-boost">
        <h3>💰 Duyệt thanh toán Boost {data.pending.length > 0 && <span className="an-left is-hot">({data.pending.length} chờ duyệt)</span>}</h3>
        <p className="ui-muted ctl-note">
          Server hiện có <b>⚡ {data.server.count} Boost</b> · Tổng tiền đã duyệt: <b>{vnd(data.totals.paidVnd)}</b>.
          Bấm <b>Đồng ý</b> để hoàn tất giao diện người mua và +Boost ngay; bấm <b>Từ chối</b> nếu chưa nhận được tiền.
        </p>
        {data.pending.length === 0 ? <p className="ui-muted">✅ Hiện không có yêu cầu thanh toán nào đang chờ duyệt.</p> : (
          <ul className="ab-list">
            {data.pending.map((r) => (
              <li key={r.id} className="ab-row">
                <div>
                  <strong>@{r.username}</strong> ({r.name}) · <b>+{r.boosts} Boost</b> · <b>{vnd(r.amountVnd)}</b> · {KIND[r.kind]}
                  <br />
                  <small className="ui-muted">{when(r.createdAt)}{r.note ? ` · Ghi chú: “${r.note}”` : ""}</small>
                </div>
                <input
                  className="ui-input"
                  style={{ maxWidth: 220 }}
                  placeholder="Lý do từ chối (nếu từ chối)"
                  value={reasons[r.id] || ""}
                  onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))}
                  aria-label="Lý do từ chối"
                />
                <div className="ab-btns">
                  <Button size="sm" loading={busy === r.id} onClick={() => decide(r, "approve")}>✅ Đồng ý (+{r.boosts})</Button>
                  <Button size="sm" variant="danger" disabled={busy === r.id} onClick={() => decide(r, "reject")}>❌ Từ chối</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="ab-grid">
        <section className="ui-card ctl-card">
          <h3>📱 Cấu hình Mã QR ZaloPay</h3>
          <p className="ui-muted ctl-note">Mặc định dùng ảnh QR ZaloPay chính thức của lớp (/assets/donate-qr.png · 99ZP26321M81554467 · CAO ANH DUY). Bạn có thể thay ảnh QR riêng bất cứ lúc nào.</p>
          <div className="ctl-form">
            <img className="ab-qr-prev" src={cfg.qr || "/assets/donate-qr.png"} alt="QR ZaloPay hiện tại" />
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickQr(e.target.files && e.target.files[0])} aria-label="Chọn ảnh QR mới" />
            {cfg.qr && cfg.qr !== "/assets/donate-qr.png" && (
              <Button size="sm" variant="soft" onClick={() => setCfg((c) => ({ ...c, qr: "/assets/donate-qr.png" }))}>Dùng lại QR mặc định</Button>
            )}
            <input className="ui-input" placeholder="Số tài khoản ZaloPay" value={cfg.account || ""} maxLength={40} onChange={(e) => setCfg({ ...cfg, account: e.target.value })} />
            <input className="ui-input" placeholder="Tên người nhận" value={cfg.payee || ""} maxLength={80} onChange={(e) => setCfg({ ...cfg, payee: e.target.value })} />
            <textarea className="ui-input" rows={2} placeholder="Ghi chú thêm cho người chuyển" value={cfg.note || ""} maxLength={200} onChange={(e) => setCfg({ ...cfg, note: e.target.value })} />
            <Button loading={busy === "cfg"} onClick={saveCfg}>💾 Lưu cấu hình QR</Button>
          </div>
        </section>

        <section className="ui-card ctl-card">
          <h3>⚡ Cộng Boost &amp; 🪙 Điều chỉnh Coin thủ công</h3>
          <form className="ctl-form" onSubmit={doGrant} style={{ marginBottom: 16 }}>
            <strong style={{ fontSize: "0.9rem" }}>Cộng Server Boost (+Boost)</strong>
            <input className="ui-input" placeholder="Username (VD: duycaoanhhere)" value={grant.username} onChange={(e) => setGrant({ ...grant, username: e.target.value })} required />
            <input className="ui-input" type="number" min={1} max={100} value={grant.boosts} onChange={(e) => setGrant({ ...grant, boosts: e.target.value })} aria-label="Số boost" />
            <input className="ui-input" placeholder="Ghi chú (VD: Đưa 5k tiền mặt)" value={grant.note} onChange={(e) => setGrant({ ...grant, note: e.target.value })} />
            <Button type="submit" loading={busy === "grant"}>⚡ Cộng Boost</Button>
          </form>
          <form className="ctl-form" onSubmit={doGrantCoin}>
            <strong style={{ fontSize: "0.9rem" }}>Cộng / Trừ Coin cho thành viên</strong>
            <input className="ui-input" placeholder="Username (VD: 000)" value={coinForm.username} onChange={(e) => setCoinForm({ ...coinForm, username: e.target.value })} required />
            <input className="ui-input" type="number" min={-50000} max={50000} value={coinForm.delta} onChange={(e) => setCoinForm({ ...coinForm, delta: e.target.value })} aria-label="Số coin (+ hoặc -)" />
            <input className="ui-input" placeholder="Lý do" value={coinForm.reason} onChange={(e) => setCoinForm({ ...coinForm, reason: e.target.value })} />
            <Button type="submit" variant="soft" loading={busy === "coin"}>🪙 Cập nhật Coin</Button>
          </form>
        </section>
      </div>

      <section className="ui-card ctl-card">
        <div className="ab-bar-head">
          <h3>🧾 Lịch sử thanh toán ({filteredHistory.length})</h3>
          <Button size="sm" variant="secondary" onClick={exportCsv} disabled={!filteredHistory.length}>⬇ Xuất CSV</Button>
        </div>
        <div className="ui-row" style={{ marginTop: 8, flexWrap: "wrap" }}>
          <input className="ui-input" style={{ maxWidth: 240 }} type="search" value={histQ} onChange={(e) => setHistQ(e.target.value)} placeholder="🔍 Tìm @username, ghi chú..." aria-label="Tìm lịch sử thanh toán" />
          <div className="bp-filters">
            {[["all", "Tất cả"], ["zalopay", "ZaloPay"], ["cash", "Tiền mặt"], ["coin", "Đổi Coin"], ["manual", "Thủ công"], ["giftcode", "Giftcode"]].map(([k, lbl]) => (
              <button key={k} type="button" className={`bp-qchip${histFilter === k ? " is-on" : ""}`} onClick={() => setHistFilter(k)}>{lbl}</button>
            ))}
          </div>
        </div>
        {filteredHistory.length === 0 ? <p className="ui-muted" style={{ marginTop: 10 }}>Chưa có giao dịch phù hợp.</p> : (
          <ul className="ab-list">
            {filteredHistory.map((h) => (
              <li key={h.id} className="ab-row">
                <div>
                  <strong>@{h.username}</strong> · +{h.boosts} boost · {KIND[h.kind] || h.kind}
                  {h.amountVnd ? ` · ${vnd(h.amountVnd)}` : ""}
                  {h.kind === "coin" ? ` · ${h.coins} coin` : ""}
                  <br />
                  <small className="ui-muted">
                    {when(h.createdAt)}
                    {h.decidedBy ? ` · Duyệt bởi: ${h.decidedBy}` : ""}
                    {h.note ? ` · “${h.note}”` : ""}
                    {h.decidedNote ? ` · Phản hồi: ${h.decidedNote}` : ""}
                  </small>
                </div>
                <span>{ST[h.status] || h.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
