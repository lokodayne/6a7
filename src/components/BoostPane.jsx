import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { useToast } from "../context/ToastContext";
import "../styles/island.css";
import "../styles/boost.css";

/* Server boost · ZaloPay QR (/assets/donate-qr.png) & Cash · Coin quests (100 coin = 1 boost) · Giftcodes · Payment history */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const KIND = { zalopay: "ZaloPay QR", cash: "Tiền mặt", coin: "Đổi Coin", manual: "Admin cộng", giftcode: "Giftcode" };
const STATUS = { pending: ["⏳", "Chờ Admin duyệt"], approved: ["✅", "Hoàn tất"], rejected: ["❌", "Từ chối"], cancelled: ["↩️", "Đã hủy"] };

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
  const [note, setNote] = useState("");
  const [giftcode, setGiftcode] = useState("");
  const [histFilter, setHistFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [done, setDone] = useState(null);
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

  /* Auto-poll every 4 s while a payment request awaits Admin approval */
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
    }
  }, [hist, done]);

  const copyField = async (label, value) => {
    try { await navigator.clipboard.writeText(String(value)); } catch {}
    showToast(`📋 Đã sao chép ${label}: ${value}`, { type: "success" });
  };

  const send = async () => {
    setBusy("req");
    try {
      const r = await apiRequest("/api/boost/request", { method: "POST", body: { method, boosts: qty, note } });
      lastStatus.current = "pending";
      setDone(r.request);
      setNote("");
      showToast("📨 Đã gửi thông báo thanh toán cho Admin!", { type: "success" });
      load();
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy("");
    }
  };
  const cancel = async (id) => {
    try {
      await apiRequest(`/api/boost/request?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setDone(null);
      showToast("Đã hủy yêu cầu chờ duyệt.");
      load();
    } catch (e) { showToast(e.message, { type: "error" }); }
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
      showToast(`⚡ Hoàn tất! Đã đổi ${n * (coins?.coinsPerBoost || 100)} coin thành +${n} Server Boost!`, { type: "success" });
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
  const total = info.price * qty;
  const qrSrc = info.pay?.qr || "/assets/donate-qr.png";
  const payee = info.pay?.payee || "CAO ANH DUY";
  const account = info.pay?.account || "99ZP26321M81554467";
  const transferNote = `BOOST 6A7 ${user.username}`;

  /* ---- live waiting / approved / rejected state screen ---- */
  if (done) {
    const st = done.status;
    return (
      <div className="dash-pane bp-wrap">
        <div className={`ai-card bp-state is-${st}`}>
          {st === "pending" && (<>
            <div className="bp-big" aria-hidden="true">⏳</div>
            <h3>Đã gửi thông báo về Admin!</h3>
            <p>
              Yêu cầu <b>+{done.boosts} Boost</b> ({vnd(done.amountVnd)}) qua <b>{KIND[done.kind]}</b> đang chờ Admin xác nhận.
              Màn hình sẽ tự chuyển sang <b>Hoàn tất</b> ngay khi Admin bấm Đồng ý!
            </p>
            <div className="bp-spin" aria-hidden="true" />
            <div className="bp-state-acts">
              <button type="button" className="ai-btn is-sm" onClick={load}>🔄 Kiểm tra ngay</button>
              <button type="button" className="ai-btn is-sm is-ghost" onClick={() => setDone(null)}>Xem lịch sử</button>
              <button type="button" className="ai-btn is-sm is-ghost" onClick={() => cancel(done.id)}>Hủy yêu cầu</button>
            </div>
          </>)}
          {st === "approved" && (<>
            <div className="bp-big bp-pop" aria-hidden="true">🎉</div>
            <h3>Giao diện hoàn tất! +{done.boosts} Boost Server ⚡</h3>
            <p>
              Admin đã đồng ý thanh toán <b>{vnd(done.amountVnd)}</b> ({KIND[done.kind]}).
              Server 6A7 hiện có <b>{sv.count} Boost</b> (Cấp {sv.level}/{info.perks.length}). Cảm ơn bạn đã ủng hộ lớp!
            </p>
            <button type="button" className="ai-btn is-big" onClick={() => { setDone(null); load(); }}>✨ Tuyệt vời!</button>
          </>)}
          {st === "rejected" && (<>
            <div className="bp-big" aria-hidden="true">❌</div>
            <h3>Chưa được duyệt — chưa cộng Boost</h3>
            <p>
              Admin đã chọn <b>Từ chối</b> yêu cầu này{done.decidedNote ? ` (Lý do: ${done.decidedNote})` : ""}.
              Chưa có boost nào được cộng. Bạn hãy kiểm tra lại giao dịch hoặc nhắn trực tiếp cho Admin nhé.
            </p>
            <button type="button" className="ai-btn is-big" onClick={() => { setDone(null); load(); }}>Đã hiểu · Thử lại</button>
          </>)}
          {st === "cancelled" && (<>
            <div className="bp-big" aria-hidden="true">↩️</div>
            <h3>Đã hủy yêu cầu</h3>
            <button type="button" className="ai-btn" onClick={() => setDone(null)}>Quay lại</button>
          </>)}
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

      <section className="ai-card bp-buy">
        <h3 className="ai-card-title">💳 Boost Server · {vnd(info.price)} / 1 Boost</h3>
        <div className="bp-qty">
          <button type="button" className="ai-btn is-sm" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Giảm">−</button>
          <strong>{qty}</strong>
          <button type="button" className="ai-btn is-sm" onClick={() => setQty((q) => Math.min(40, q + 1))} aria-label="Tăng">＋</button>
          <div className="bp-quick-qty">
            {[1, 2, 5, 10].map((n) => (
              <button key={n} type="button" className={`bp-qchip${qty === n ? " is-on" : ""}`} onClick={() => setQty(n)}>×{n}</button>
            ))}
          </div>
          <span className="bp-total">{vnd(total)}</span>
        </div>

        <div className="bp-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={method === "zalopay"} className={method === "zalopay" ? "is-on" : ""} onClick={() => setMethod("zalopay")}>
            📱 ZaloPay QR
          </button>
          <button type="button" role="tab" aria-selected={method === "cash"} className={method === "cash" ? "is-on" : ""} onClick={() => setMethod("cash")}>
            💵 Tiền mặt (Đưa trực tiếp)
          </button>
        </div>

        {method === "zalopay" ? (
          <div className="bp-pay">
            <img className="bp-qr" src={qrSrc} alt="Mã QR ZaloPay Boost Server 6A7" />
            <div className="bp-copy-grid">
              <div className="bp-copy-row">
                <div><small>Số tài khoản ZaloPay</small><strong>{account}</strong></div>
                <button type="button" className="ai-btn is-sm is-ghost" onClick={() => copyField("STK", account)}>📋 Copy</button>
              </div>
              <div className="bp-copy-row">
                <div><small>Chủ tài khoản</small><strong>{payee}</strong></div>
                <button type="button" className="ai-btn is-sm is-ghost" onClick={() => copyField("Chủ TK", payee)}>📋 Copy</button>
              </div>
              <div className="bp-copy-row">
                <div><small>Số tiền ({qty} boost)</small><strong>{vnd(total)}</strong></div>
                <button type="button" className="ai-btn is-sm is-ghost" onClick={() => copyField("Số tiền", total)}>📋 Copy</button>
              </div>
              <div className="bp-copy-row">
                <div><small>Nội dung chuyển khoản</small><strong>{transferNote}</strong></div>
                <button type="button" className="ai-btn is-sm is-ghost" onClick={() => copyField("Nội dung", transferNote)}>📋 Copy</button>
              </div>
            </div>
            {info.pay?.note && <p className="ui-muted">{info.pay.note}</p>}
            <p className="bp-hint">Quét mã QR ZaloPay ở trên, chuyển đúng <b>{vnd(total)}</b> rồi nhấn nút đồng ý bên dưới. Thông báo sẽ gửi ngay về Admin để duyệt và cộng +{qty} boost!</p>
          </div>
        ) : (
          <div className="bp-pay">
            <div className="bp-cash-box">
              <span aria-hidden="true">💵</span>
              <div>
                <strong>Thanh toán bằng tiền mặt trực tiếp</strong>
                <p>Đưa <b>{vnd(total)}</b> tiền mặt trực tiếp cho Admin (<b>{payee}</b>) trên lớp, sau đó bấm nút đồng ý bên dưới để gửi yêu cầu về Admin xác nhận +<b>{qty} Boost</b>.</p>
              </div>
            </div>
          </div>
        )}

        <input
          type="text"
          className="bp-note-in"
          maxLength={120}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú gửi Admin (tùy chọn, VD: Đã đưa 5k ở giờ ra chơi)..."
          aria-label="Ghi chú thanh toán"
        />

        <button type="button" className="ai-btn is-big is-block" disabled={busy === "req" || Boolean(pending)} onClick={send}>
          {pending
            ? "⏳ Bạn đang có yêu cầu chờ Admin duyệt"
            : method === "cash"
              ? `✅ Đồng ý thanh toán Tiền mặt (${vnd(total)})`
              : `✅ Đồng ý thanh toán ZaloPay QR (${vnd(total)})`}
        </button>
        {pending && (
          <button type="button" className="ai-btn is-ghost is-block" onClick={() => setDone(pending)}>
            👀 Xem yêu cầu đang chờ duyệt
          </button>
        )}
      </section>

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

      {info.boosters.length > 0 && (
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
                {h.status === "pending" && (
                  <button type="button" className="ai-btn is-sm is-ghost" onClick={() => setDone(h)}>Chi tiết</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
