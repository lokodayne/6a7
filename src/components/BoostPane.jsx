import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { useToast } from "../context/ToastContext";
import "../styles/island.css";
import "../styles/boost.css";
import Checkout from "./Checkout";

/* Server boost · ZaloPay QR (/assets/donate-qr.png) & Cash · Coin quests (100 coin = 1 boost) · Giftcodes · Payment history */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const KIND = { zalopay: "ZaloPay QR", cash: "Tiền mặt", coin: "Đổi Coin", manual: "Admin cộng", giftcode: "Giftcode" };
const VIEWS = [["server", "⚡ Server"], ["coin", "🪙 Coin"], ["orders", "🧾 Đơn hàng"]];
const STATUS = { pending: ["⏳", "Chờ Admin duyệt"], approved: ["✅", "Hoàn tất"], rejected: ["❌", "Từ chối"], cancelled: ["↩️", "Đã hủy"], refunded: ["↩️", "Đã hoàn tác"] };

function Progress({ value, max }) {
  const pct = Math.max(4, Math.min(100, Math.round((value / Math.max(1, max)) * 100)));
  return <div className="bp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{ width: `${pct}%` }} /></div>;
}

export default function BoostPane({ user }) {
  const { showToast } = useToast();
  const [info, setInfo] = useState(null);
  const [coins, setCoins] = useState(null);
  const [hist, setHist] = useState([]);
  const [view, setView] = useState("server");
  const [checkout, setCheckout] = useState(null); /* null, {} for a new order, or { order } */
  const [giftcode, setGiftcode] = useState("");
  const [histFilter, setHistFilter] = useState("all");
  const [busy, setBusy] = useState("");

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

  /* keep an open request up to date */
  const pending = hist.find((h) => h.status === "pending");
  useEffect(() => {
    if (!pending) return undefined;
    const id = window.setInterval(() => !document.hidden && load(), 8000);
    return () => window.clearInterval(id);
  }, [pending?.id, load]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeCheckout = useCallback(() => { setCheckout(null); load(); }, [load]);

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
      showToast(`⚡ Hoàn tất! Đã đổi ${n * (coins?.coinsPerBoost || 100)} coin thành +${n} Server Boost!`, { type: "success" });
      load();
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };
  const reload = async () => {
    setBusy("reload");
    try {
      const r = await apiRequest("/api/coins/reload", { method: "POST" });
      showToast(`🔁 Đã làm mới nhiệm vụ. Còn ${r.left} lượt hôm nay.`, { type: "success" });
      load();
    } catch (e) { showToast(e.message, { type: "error" }); } finally { setBusy(""); }
  };
  const claimGift = async (e) => {
    e.preventDefault();
    if (!giftcode.trim()) return;
    setBusy("gift");
    try {
      const r = await apiRequest("/api/coins/giftcode", { method: "POST", body: { code: giftcode.trim() } });
      const parts = [];
      if (r.coins) parts.push(`+${r.coins} 🪙 Coin`);
      if (r.boosts) parts.push(`+${r.boosts} ⚡ Boost`);
      showToast(`🎁 Nhập mã ${r.code} thành công: ${parts.join(" & ")}!`, { type: "success" });
      setGiftcode("");
      load();
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy("");
    }
  };

  const filteredHist = useMemo(() => {
    if (histFilter === "all") return hist;
    return hist.filter((h) => h.kind === histFilter);
  }, [hist, histFilter]);

  if (!info || !coins) return <div className="dash-pane"><p className="ui-muted">Đang tải bảng Boost &amp; Coin…</p></div>;
  const sv = info.server;
  const nextAt = sv.next ? sv.next.at : sv.count;
  const shopClosed = Boolean(info.shop?.closed);

  return (
    <div className="dash-pane bp-wrap">
      {checkout && <Checkout user={user} info={info} perks={info.perks} order={checkout.order} onClose={closeCheckout} onChanged={load} />}

      <div className="bp-cta">
        <div>
          <b>{sv.count} Boost · Cấp {sv.level}/{info.perks.length}</b>
          <small>{shopClosed ? info.shop.closedNote || "Cửa hàng đang tạm đóng" : `${vnd(info.price)} / 1 Boost · ${coins.balance} coin của bạn`}</small>
        </div>
        <button type="button" className="ai-btn" disabled={shopClosed} onClick={() => setCheckout({})}>🛒 Mua Boost</button>
      </div>
      {pending && (
        <button type="button" className="bp-pending" onClick={() => setCheckout({ order: pending })}>
          ⏳ Đơn {pending.orderCode || ""} đang chờ duyệt · Xem
        </button>
      )}
      <div className="bp-views" role="tablist">
        {VIEWS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "is-on" : ""} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>

      {view === "server" && (<>
      <section className="ai-card bp-hero">
        <div className="bp-hero-top">
          <span className="ai-card-icon" aria-hidden="true">⚡</span>
          <div>
            <h3 className="ai-card-title">Server Boost 6A7</h3>
            <p className="bp-sub">
              <b>{sv.count} Boost</b> · Cấp {sv.level}/{info.perks.length}
              {info.me ? ` · Bạn đã đóng góp ${info.me.boosts} ⚡` : ""}
              {info.coinMult > 1 ? ` · 🔥 Sự kiện X${info.coinMult} Coin đang diễn ra!` : ""}
            </p>
          </div>
        </div>
        <Progress value={sv.count} max={nextAt || 1} />
        <p className="bp-sub">
          {sv.next ? `Còn ${sv.next.at - sv.count} boost nữa để mở khóa “${sv.next.title}”` : "👑 Đã mở khóa toàn bộ đặc quyền Server 6A7!"}
        </p>
        <ul className="bp-perks">
          {info.perks.map((p) => (
            <li key={p.id} className={p.unlocked ? "is-on" : ""}>
              <span aria-hidden="true">{p.unlocked ? "✅" : "🔒"}</span>
              <div>
                <b>{p.icon} {p.title}</b> <small>({p.at} boost · {p.unlocked ? "Đã mở khóa" : "Chưa mở"})</small>
                <p>{p.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      </>)}

      {view === "coin" && (
      <section className="ai-card bp-coins">
        <div className="bp-coin-head">
          <div>
            <h3 className="ai-card-title">🪙 Kho Coin của bạn: {coins.balance} Coin</h3>
            <p className="bp-sub">Làm nhiệm vụ mỗi ngày để kiếm coin. <b>{coins.coinsPerBoost} Coin = 1 Boost Server</b>!</p>
          </div>
          {coins.mult > 1 && <span className="bp-mult-badge">🔥 X{coins.mult} COIN</span>}
        </div>
        <Progress value={Math.min(coins.balance, coins.coinsPerBoost)} max={coins.coinsPerBoost} />
        <p className="bp-sub">
          {coins.balance >= coins.coinsPerBoost
            ? `✨ Bạn đủ coin để đổi ngay ${Math.floor(coins.balance / coins.coinsPerBoost)} Boost Server!`
            : `Cần thêm ${coins.coinsPerBoost - coins.balance} coin nữa để đổi 1 Boost Server miễn phí.`}
        </p>

        <ul className="bp-missions">
          {coins.missions.map((m) => (
            <li key={m.id} className={m.claimed ? "is-claimed" : m.done ? "is-ready" : ""}>
              <div>
                <b>{m.title}</b> <small className="bp-reward">+{m.reward} 🪙</small>
                <p>{m.desc} ({m.progress}/{m.goal})</p>
              </div>
              <button type="button" className="ai-btn is-sm" disabled={!m.done || m.claimed || busy === m.id} onClick={() => claim(m)}>
                {m.claimed ? "✅ Đã nhận" : m.done ? "Nhận coin" : "Chưa xong"}
              </button>
            </li>
          ))}
        </ul>

        {coins.reload?.allDone && (
          <button type="button" className="ai-btn is-block bp-reload" disabled={!coins.reload.left || busy === "reload"} onClick={reload}>
            {coins.reload.left ? `🔁 Làm lại nhiệm vụ (còn ${coins.reload.left}/${coins.reload.max} lượt hôm nay)` : "✅ Đã hết lượt làm lại hôm nay"}
          </button>
        )}

        <div className="bp-redeem">
          <button type="button" className="ai-btn" disabled={coins.balance < coins.coinsPerBoost || busy === "redeem"} onClick={() => redeem(1)}>
            ⚡ Đổi 1 Boost ({coins.coinsPerBoost} Coin)
          </button>
          <button type="button" className="ai-btn is-ghost" disabled={coins.balance < coins.coinsPerBoost * 5 || busy === "redeem"} onClick={() => redeem(5)}>
            ⚡ Đổi 5 Boost ({coins.coinsPerBoost * 5} Coin)
          </button>
        </div>

        <form className="bp-gift" onSubmit={claimGift}>
          <input
            type="text"
            value={giftcode}
            onChange={(e) => setGiftcode(e.target.value.toUpperCase())}
            placeholder="🎁 Nhập mã Giftcode Coin / Boost..."
            maxLength={32}
            aria-label="Nhập mã giftcode"
          />
          <button type="submit" className="ai-btn is-sm" disabled={!giftcode.trim() || busy === "gift"}>
            {busy === "gift" ? "Đang kiểm tra…" : "Nhận quà"}
          </button>
        </form>
      </section>
      )}

      {view === "server" && info.boosters.length > 0 && (
        <section className="ai-card">
          <h3 className="ai-card-title">🏆 Bảng vinh danh Booster 6A7</h3>
          <ol className="bp-wall">
            {info.boosters.map((b, idx) => (
              <li key={b.id}>
                <span>{idx === 0 ? "🥇 " : idx === 1 ? "🥈 " : idx === 2 ? "🥉 " : `${idx + 1}. `}{b.name}</span>
                <b>⚡ {b.count} Boost</b>
              </li>
            ))}
          </ol>
        </section>
      )}

      {view === "orders" && (
      <section className="ai-card">
        <div className="bp-hist-head">
          <h3 className="ai-card-title">🧾 Lịch sử thanh toán</h3>
          <div className="bp-filters">
            {[
              ["all", "Tất cả"],
              ["zalopay", "ZaloPay"],
              ["cash", "Tiền mặt"],
              ["coin", "Đổi Coin"]
            ].map(([k, lbl]) => (
              <button key={k} type="button" className={`bp-qchip${histFilter === k ? " is-on" : ""}`} onClick={() => setHistFilter(k)}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
        {filteredHist.length === 0 ? (
          <p className="ui-muted">Chưa có giao dịch nào trong mục này.</p>
        ) : (
          <ul className="bp-hist">
            {filteredHist.map((h) => (
              <li key={h.id} className={`is-${h.status}`}>
                <span className="bp-st-ico" aria-hidden="true">{STATUS[h.status]?.[0]}</span>
                <div>
                  <b>+{h.boosts} Boost</b> · {KIND[h.kind] || h.kind}
                  {h.kind === "coin" ? ` (${h.coins} coin)` : h.amountVnd ? ` · ${vnd(h.amountVnd)}` : ""}
                  <small>
                    {when(h.createdAt)} · <b>{STATUS[h.status]?.[1]}</b>
                    {h.note ? ` · “${h.note}”` : ""}
                    {h.decidedNote ? ` · Admin: ${h.decidedNote}` : ""}
                  </small>
                </div>
                <button type="button" className="ai-btn is-sm is-ghost" onClick={() => setCheckout({ order: h })}>{h.status === "pending" ? "Chi tiết" : "Biên nhận"}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
