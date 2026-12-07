import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";
import { Button, useConfirm } from "../ui/primitives";
import "../styles/boost.css";

/* Admin: approve / reject boost payments, upload the ZaloPay QR, add boosts by hand, see all payment history */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const KIND = { zalopay: "ZaloPay QR", cash: "Tiền mặt", coin: "Đổi coin", manual: "Admin cộng" };
const ST = { approved: "✅ Đã duyệt", rejected: "❌ Từ chối", cancelled: "↩️ Đã hủy" };

export default function AdminBoost() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ payee: "", note: "", qr: "" });
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState("");
  const [coinF, setCoinF] = useState({ username: "", amount: 50, all: false });
  const [grant, setGrant] = useState({ username: "", boosts: 1, note: "" });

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
    if (action === "approve" && !(await confirm({ title: `Đồng ý +${rec.boosts} boost?`, text: `@${rec.username} · ${KIND[rec.kind]} · ${vnd(rec.amountVnd)}. Chỉ bấm khi bạn đã nhận đủ tiền.`, confirmLabel: "Đồng ý" }))) return;
    setBusy(rec.id);
    try {
      await apiRequest("/api/adminx/boost/decide", { method: "POST", body: { id: rec.id, action, note: reasons[rec.id] || "" } });
      showToast(action === "approve" ? `✅ Đã cộng ${rec.boosts} boost.` : "Đã từ chối, chưa cộng boost.", { type: "success" });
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
      await apiRequest("/api/adminx/boost/config", { method: "POST", body: { payee: cfg.payee, note: cfg.note, qr: cfg.qr } });
      showToast("Đã lưu thông tin thanh toán.", { type: "success" });
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };
  const doGrant = async (e) => {
    e.preventDefault();
    setBusy("grant");
    try {
      await apiRequest("/api/adminx/boost/grant", { method: "POST", body: grant });
      showToast(`⚡ Đã cộng ${grant.boosts} boost cho @${grant.username.replace(/^@/, "")}.`, { type: "success" });
      setGrant({ username: "", boosts: 1, note: "" });
      load();
    } catch (err) { showToast(err.message, { type: "error" }); } finally { setBusy(""); }
  };

  const doCoins = async (e) => {
    e.preventDefault();
    if (coinF.all && !(await confirm({ title: `Tặng ${coinF.amount} coin cho cả lớp?`, text: "Mọi tài khoản sẽ nhận coin ngay.", confirmLabel: "Tặng" }))) return;
    setBusy("coin");
    try {
      const r = await apiRequest("/api/adminx/boost/coins", { method: "POST", body: coinF });
      showToast(`🪙 Đã cập nhật coin cho ${r.people} người.`, { type: "success" });
    } catch (err) { showToast(err.message, { type: "error" }); } finally { setBusy(""); }
  };
  const exportCsv = () => {
    const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").split(",").join(" ");
    const rows = [["thoi_gian", "username", "boost", "hinh_thuc", "so_tien", "trang_thai", "nguoi_duyet", "ghi_chu"], ...[...data.pending, ...data.history].map((h) => [new Date(h.createdAt).toISOString(), h.username, h.boosts, KIND[h.kind] || h.kind, h.amountVnd || 0, h.status, h.decidedBy || "", h.decidedNote || h.note || ""])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(clean).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "lich-su-boost.csv" });
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  if (!data) return null;
  return (
    <>
      <section className="ui-card ctl-card" id="admin-boost">
        <h3>💰 Duyệt thanh toán boost {data.pending.length > 0 && <span className="an-left is-hot">({data.pending.length} chờ)</span>}</h3>
        <p className="ui-muted ctl-note">Server có {data.server.count} boost · tổng tiền đã duyệt {vnd(data.totals.paidVnd)}. Đồng ý = +boost cho server và báo cho người dùng. Từ chối = không cộng gì.</p>
        {data.pending.length === 0 ? <p className="ui-muted">Không có yêu cầu nào đang chờ.</p> : (
          <ul className="ab-list">
            {data.pending.map((r) => (
              <li key={r.id} className="ab-row">
                <div><strong>@{r.username}</strong> · {r.boosts} boost · {vnd(r.amountVnd)} · {KIND[r.kind]}<br /><small className="ui-muted">{when(r.createdAt)}</small></div>
                <input className="ui-input" style={{ maxWidth: 220 }} placeholder="Lý do từ chối (không bắt buộc)" value={reasons[r.id] || ""} onChange={(e) => setReasons((x) => ({ ...x, [r.id]: e.target.value }))} aria-label="Lý do từ chối" />
                <div className="ab-btns">
                  <Button size="sm" loading={busy === r.id} onClick={() => decide(r, "approve")}>✅ Đồng ý</Button>
                  <Button size="sm" variant="danger" disabled={busy === r.id} onClick={() => decide(r, "reject")}>❌ Từ chối</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ui-card ctl-card">
        <h3>📱 Mã QR ZaloPay</h3>
        <p className="ui-muted ctl-note">Tải ảnh QR ZaloPay của bạn lên. Người dùng sẽ thấy ảnh này khi chọn “ZaloPay QR”.</p>
        <div className="ctl-form">
          {cfg.qr && <img className="ab-qr-prev" src={cfg.qr} alt="QR hiện tại" />}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickQr(e.target.files && e.target.files[0])} aria-label="Chọn ảnh QR" />
          {cfg.qr && <Button size="sm" variant="soft" onClick={() => setCfg((c) => ({ ...c, qr: "" }))}>Gỡ ảnh QR</Button>}
          <input className="ui-input" placeholder="Tên người nhận (hiện cho người chuyển)" value={cfg.payee} maxLength={80} onChange={(e) => setCfg({ ...cfg, payee: e.target.value })} />
          <textarea className="ui-input" rows={2} placeholder="Ghi chú (VD: chuyển xong nhắn admin nếu quá 10 phút chưa duyệt)" value={cfg.note} maxLength={200} onChange={(e) => setCfg({ ...cfg, note: e.target.value })} />
          <Button loading={busy === "cfg"} onClick={saveCfg}>Lưu</Button>
        </div>
      </section>

      <section className="ui-card ctl-card">
        <h3>⚡ Cộng boost thủ công</h3>
        <form className="ctl-form" onSubmit={doGrant}>
          <input className="ui-input" placeholder="Username (VD: lan01)" value={grant.username} onChange={(e) => setGrant({ ...grant, username: e.target.value })} required />
          <input className="ui-input" type="number" min={1} max={100} value={grant.boosts} onChange={(e) => setGrant({ ...grant, boosts: e.target.value })} aria-label="Số boost" />
          <input className="ui-input" placeholder="Ghi chú" value={grant.note} onChange={(e) => setGrant({ ...grant, note: e.target.value })} />
          <Button type="submit" loading={busy === "grant"}>Cộng boost</Button>
        </form>
      </section>

      <section className="ui-card ctl-card">
        <h3>🪙 Tặng / trừ coin</h3>
        <form className="ctl-form" onSubmit={doCoins}>
          <label className="ctl-check"><input type="checkbox" checked={coinF.all} onChange={(e) => setCoinF({ ...coinF, all: e.target.checked })} /> Tặng cho cả lớp</label>
          {!coinF.all && <input className="ui-input" placeholder="Username" value={coinF.username} onChange={(e) => setCoinF({ ...coinF, username: e.target.value })} required />}
          <input className="ui-input" type="number" min={-5000} max={5000} value={coinF.amount} onChange={(e) => setCoinF({ ...coinF, amount: e.target.value })} aria-label="Số coin" />
          <Button type="submit" loading={busy === "coin"}>Cập nhật coin</Button>
        </form>
      </section>

      <section className="ui-card ctl-card">
        <h3>🧾 Lịch sử thanh toán (200 gần nhất)</h3>
        <div><Button size="sm" variant="soft" onClick={exportCsv}>⬇️ Tải CSV</Button></div>
        {data.history.length === 0 ? <p className="ui-muted">Chưa có giao dịch.</p> : (
          <ul className="ab-list">
            {data.history.map((h) => (
              <li key={h.id} className="ab-row">
                <div><strong>@{h.username}</strong> · {h.boosts} boost · {KIND[h.kind] || h.kind}{h.amountVnd ? ` · ${vnd(h.amountVnd)}` : ""}{h.kind === "coin" ? ` · ${h.coins} coin` : ""}<br /><small className="ui-muted">{when(h.createdAt)}{h.decidedBy ? ` · ${h.decidedBy}` : ""}{h.decidedNote ? ` · ${h.decidedNote}` : ""}</small></div>
                <span>{ST[h.status] || h.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
