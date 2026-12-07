import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { useToast } from "../context/ToastContext";
import "../styles/island.css";
import "../styles/boost.css";

/* Server boost · coins · payment history (dashboard tab "Boost & Coin") */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const KIND = { zalopay: "ZaloPay QR", cash: "Tiền mặt", coin: "Đổi coin", manual: "Admin cộng" };
const STATUS = { pending: ["⏳", "Chờ duyệt"], approved: ["✅", "Đã duyệt"], rejected: ["❌", "Từ chối"], cancelled: ["↩️", "Đã hủy"] };

function Progress({ value, max }) {
  const pct = Math.max(4, Math.min(100, Math.round((value / Math.max(1, max)) * 100)));
  return <div className="bp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{ width: `${pct}%` }} /></div>;
}

export default function BoostPane({ user }) {
  const { showToast } = useToast();
  const [info, setInfo] = useState(null);
  const [coins, setCoins] = useState(null);
  const [hist, setHist] = useState([]);
  const [qty, setQty] = useState(1);
  const [method, setMethod] = useState("zalopay");
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState(null); /* the request the user is waiting on / just finished */
  const lastStatus = useRef("");

  const load = useCallback(async () => {
    try {
      const [i, c, h] = await Promise.all([apiRequest("/api/boost/info"), apiRequest("/api/coins"), apiRequest("/api/boost/history")]);
      setInfo(i);
      setCoins(c);
      setHist(h.items || []);
      return h.items || [];
    } catch (e) {
      showToast(e.message, { type: "error" });
      return [];
    }
  }, [showToast]);
  useEffect(() => { load(); }, [load]);

  /* while a request is waiting for the admin, look every 4 s: approve = finished screen, reject = not done */
  const pending = hist.find((h) => h.status === "pending");
  useEffect(() => {
    if (!pending) return undefined;
    const id = window.setInterval(() => load(), 4000);
    return () => window.clearInterval(id);
  }, [pending?.id, load]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!done) return;
    const now = hist.find((h) => h.id === done.id);
    if (now && now.status !== "pending" && lastStatus.current !== now.status) {
      lastStatus.current = now.status;
      setDone(now);
      apiRequest("/api/boost/ack", { method: "POST" }).catch(() => {}); /* the result is on screen: no second popup */
    }
  }, [hist, done]);

  const send = async () => {
    setBusy("req");
    try {
      const r = await apiRequest("/api/boost/request", { method: "POST", body: { method, boosts: qty } });
      lastStatus.current = "pending";
      setDone(r.request);
      load();
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy("");
    }
  };
  const cancel = async (id) => {
    try { await apiRequest(`/api/boost/request?id=${encodeURIComponent(id)}`, { method: "DELETE" }); setDone(null); load(); } catch (e) { showToast(e.message, { type: "error" }); }
  };
  const claim = async (m) => {
    setBusy(m.id);
    try {
      const r = await apiRequest("/api/coins/claim", { method: "POST", body: { id: m.id } });
      showToast(`🪙 +${r.reward} coin!`, { type: "success" });
      load();
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };
  const redeem = async (n) => {
    setBusy("redeem");
    try {
      await apiRequest("/api/coins/redeem", { method: "POST", body: { boosts: n } });
      showToast(`⚡ Đã đổi ${n} boost cho server. Cảm ơn bạn!`, { type: "success" });
      load();
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };

  if (!info || !coins) return <div className="dash-pane"><p className="ui-muted">Đang tải…</p></div>;
  const sv = info.server;
  const nextAt = sv.next ? sv.next.at : sv.count;
  const total = info.price * qty;

  /* ---- finished / waiting screen ---- */
  if (done) {
    const st = done.status;
    return (
      <div className="dash-pane bp-wrap">
        <div className="ai-card bp-state">
          {st === "pending" && (<>
            <div className="bp-big" aria-hidden="true">⏳</div>
            <h3>Đã gửi cho admin</h3>
            <p>Yêu cầu <b>{done.boosts} boost</b> ({vnd(done.amountVnd)}) bằng <b>{KIND[done.kind]}</b> đang chờ admin xác nhận. Màn hình này tự cập nhật khi admin duyệt.</p>
            <div className="bp-spin" aria-hidden="true" />
            <button type="button" className="ai-btn is-ghost" onClick={() => cancel(done.id)}>Hủy yêu cầu</button>
          </>)}
          {st === "approved" && (<>
            <div className="bp-big bp-pop" aria-hidden="true">🎉</div>
            <h3>Hoàn tất! +{done.boosts} boost</h3>
            <p>Admin đã xác nhận {vnd(done.amountVnd)}. Server đang có <b>{sv.count}</b> boost. Cảm ơn bạn đã ủng hộ!</p>
            <button type="button" className="ai-btn is-big" onClick={() => { setDone(null); load(); }}>Xong</button>
          </>)}
          {st === "rejected" && (<>
            <div className="bp-big" aria-hidden="true">🙁</div>
            <h3>Chưa được duyệt</h3>
            <p>{done.decidedNote ? `Lý do: ${done.decidedNote}. ` : ""}Chưa có boost nào được cộng. Bạn có thể liên hệ admin hoặc gửi lại yêu cầu.</p>
            <button type="button" className="ai-btn is-big" onClick={() => { setDone(null); load(); }}>Đã hiểu</button>
          </>)}
          {st === "cancelled" && (<><h3>Đã hủy yêu cầu</h3><button type="button" className="ai-btn" onClick={() => setDone(null)}>Quay lại</button></>)}
        </div>
      </div>
    );
  }

  return (
    <div className="dash-pane bp-wrap">
      <section className="ai-card bp-hero">
        <div className="bp-hero-top">
          <span className="ai-card-icon" aria-hidden="true">⚡</span>
          <div>
            <h3 className="ai-card-title">Server Boost</h3>
            <p className="bp-sub">{sv.count} boost · Cấp {sv.level}/{info.perks.length}{info.me ? ` · Bạn đã boost ${info.me.boosts}` : ""}</p>
          </div>
        </div>
        <Progress value={sv.count} max={nextAt || 1} />
        <p className="bp-sub">{sv.next ? `Còn ${sv.next.at - sv.count} boost nữa để mở “${sv.next.title}”` : "Đã mở khóa mọi tính năng!"}</p>
        <ul className="bp-perks">
          {info.perks.map((p) => (
            <li key={p.id} className={p.unlocked ? "is-on" : ""}>
              <span aria-hidden="true">{p.unlocked ? "✅" : "🔒"}</span>
              <div><b>{p.icon} {p.title}</b> <small>({p.at} boost{!p.live ? " · sắp mở" : ""})</small><p>{p.desc}</p></div>
            </li>
          ))}
        </ul>
      </section>

      <section className="ai-card bp-buy">
        <h3 className="ai-card-title">Boost server · {vnd(info.price)} / boost</h3>
        <div className="bp-qty">
          <button type="button" className="ai-btn is-sm" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Giảm">−</button>
          <strong>{qty}</strong>
          <button type="button" className="ai-btn is-sm" onClick={() => setQty((q) => Math.min(40, q + 1))} aria-label="Tăng">＋</button>
          <span className="bp-total">{vnd(total)}</span>
        </div>
        <div className="bp-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={method === "zalopay"} className={method === "zalopay" ? "is-on" : ""} onClick={() => setMethod("zalopay")}>📱 ZaloPay QR</button>
          <button type="button" role="tab" aria-selected={method === "cash"} className={method === "cash" ? "is-on" : ""} onClick={() => setMethod("cash")}>💵 Tiền mặt</button>
        </div>
        {method === "zalopay" ? (
          <div className="bp-pay">
            {info.pay.qr ? <img className="bp-qr" src={info.pay.qr} alt="Mã QR ZaloPay" /> : <p className="ui-muted">Admin chưa đăng mã QR. Hãy chọn Tiền mặt hoặc nhắn admin.</p>}
            {info.pay.payee && <p><b>Người nhận:</b> {info.pay.payee}</p>}
            <p><b>Số tiền:</b> {vnd(total)}</p>
            <p><b>Nội dung:</b> BOOST @{user.username}</p>
            {info.pay.note && <p className="ui-muted">{info.pay.note}</p>}
            <p className="ui-muted">Quét mã bằng ZaloPay, chuyển đúng số tiền rồi bấm nút bên dưới. Admin sẽ kiểm tra và xác nhận.</p>
          </div>
        ) : (
          <div className="bp-pay">
            <p>Đưa <b>{vnd(total)}</b> tiền mặt trực tiếp cho admin, rồi bấm nút bên dưới. Admin sẽ nhận thông báo và xác nhận.</p>
          </div>
        )}
        <button type="button" className="ai-btn is-big is-block" disabled={busy === "req" || Boolean(pending)} onClick={send}>
          {pending ? "Bạn đang có yêu cầu chờ duyệt" : method === "cash" ? "Tôi đã đưa tiền mặt" : "Tôi đã chuyển tiền"}
        </button>
        {pending && <button type="button" className="ai-btn is-ghost is-block" onClick={() => setDone(pending)}>Xem yêu cầu đang chờ</button>}
      </section>

      <section className="ai-card bp-coins">
        <h3 className="ai-card-title">🪙 Coin: {coins.balance}</h3>
        <p className="bp-sub">Làm nhiệm vụ mỗi ngày để kiếm coin. {coins.coinsPerBoost} coin = 1 boost server.</p>
        <ul className="bp-missions">
          {coins.missions.map((m) => (
            <li key={m.id}>
              <div><b>{m.title}</b> <small>+{m.reward} coin</small><p>{m.desc} ({m.progress}/{m.goal})</p></div>
              <button type="button" className="ai-btn is-sm" disabled={!m.done || m.claimed || busy === m.id} onClick={() => claim(m)}>{m.claimed ? "Đã nhận" : m.done ? "Nhận" : "Chưa xong"}</button>
            </li>
          ))}
        </ul>
        <div className="bp-redeem">
          <button type="button" className="ai-btn" disabled={coins.balance < coins.coinsPerBoost || busy === "redeem"} onClick={() => redeem(1)}>Đổi 1 boost ({coins.coinsPerBoost} coin)</button>
          <button type="button" className="ai-btn is-ghost" disabled={coins.balance < coins.coinsPerBoost * 5 || busy === "redeem"} onClick={() => redeem(5)}>Đổi 5 boost</button>
        </div>
      </section>

      {info.boosters.length > 0 && (
        <section className="ai-card">
          <h3 className="ai-card-title">🏆 Bảng vinh danh Booster</h3>
          <ol className="bp-wall">{info.boosters.map((b) => <li key={b.id}><span>{b.name}</span><b>⚡ {b.count}</b></li>)}</ol>
        </section>
      )}

      <section className="ai-card">
        <h3 className="ai-card-title">🧾 Lịch sử thanh toán</h3>
        {hist.length === 0 ? <p className="ui-muted">Chưa có giao dịch nào.</p> : (
          <ul className="bp-hist">
            {hist.map((h) => (
              <li key={h.id}>
                <span aria-hidden="true">{STATUS[h.status]?.[0]}</span>
                <div><b>{h.boosts} boost</b> · {KIND[h.kind] || h.kind}{h.kind === "coin" ? ` (${h.coins} coin)` : h.amountVnd ? ` · ${vnd(h.amountVnd)}` : ""}<small>{when(h.createdAt)} · {STATUS[h.status]?.[1]}{h.decidedNote ? ` · ${h.decidedNote}` : ""}</small></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
