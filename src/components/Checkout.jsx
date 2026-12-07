import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { apiRequest } from "../lib/api";
import { useToast } from "../context/ToastContext";
import "../styles/checkout.css";

/* Full-screen checkout, like a shop: 1 choose a pack → 2 choose how to pay →
   3 pay (QR / cash) and confirm → 4 order status and receipt. */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "—");
const METHOD = { zalopay: "ZaloPay QR", cash: "Tiền mặt", coin: "Đổi Coin", manual: "Admin cộng", giftcode: "Giftcode" };
const STATE = {
  pending: ["⏳", "Đang chờ xác nhận", "Đơn đã gửi cho Admin. Màn hình tự cập nhật khi Admin bấm đồng ý hoặc từ chối."],
  approved: ["✅", "Thanh toán thành công", "Boost đã được cộng cho server. Cảm ơn bạn đã ủng hộ lớp!"],
  rejected: ["❌", "Đơn bị từ chối", "Chưa có boost nào được cộng. Kiểm tra lại giao dịch hoặc nhắn Admin."],
  cancelled: ["↩️", "Đơn đã hủy", "Bạn đã hủy đơn này."],
  refunded: ["↩️", "Đơn đã hoàn tác", "Boost của đơn này đã được thu lại. Liên hệ Admin về việc hoàn tiền."]
};
const PACKS = [
  { n: 1, name: "Khởi động", tag: "" },
  { n: 3, name: "Đồng hành", tag: "" },
  { n: 5, name: "Nhiệt tình", tag: "Hay chọn" },
  { n: 10, name: "Siêu cổ vũ", tag: "" },
  { n: 20, name: "Hoàng gia", tag: "" },
  { n: 50, name: "Đại gia", tag: "" },
  { n: 100, name: "Trăm boost", tag: "" },
  { n: 1000, name: "Huyền thoại 1000", tag: "Tối đa" }
];
const STEPS = ["Chọn gói", "Phương thức", "Thanh toán", "Hoàn tất"];

const makeCode = () => {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `6A7${[...bytes].map((b) => abc[b % abc.length]).join("")}`;
};

function CopyRow({ label, value, copy, onCopy, strong }) {
  return (
    <div className={`co-copy${strong ? " is-strong" : ""}`}>
      <div><small>{label}</small><b>{value}</b></div>
      <button type="button" onClick={() => onCopy(label, copy ?? value)}>Sao chép</button>
    </div>
  );
}

export default function Checkout({ user, info, order, perks, onClose, onChanged }) {
  const { showToast } = useToast();
  const pay = info.pay || {};
  const shop = info.shop || {};
  const [step, setStep] = useState(order ? 3 : 0);
  const [qty, setQty] = useState(1);
  const [method, setMethod] = useState(shop.qrOn === false ? "cash" : "zalopay");
  const [note, setNote] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(order || null);
  const code = useRef(makeCode());
  const body = useRef(null);

  const total = info.price * qty;
  const transfer = `${code.current} ${user.username}`;
  const count = info.server.count;
  const unlocks = useMemo(() => (perks || []).filter((p) => !p.unlocked && p.at <= count + qty), [perks, count, qty]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [step]);

  /* follow the order while it waits */
  useEffect(() => {
    if (!current || current.status !== "pending") return undefined;
    const id = window.setInterval(async () => {
      try {
        const r = await apiRequest("/api/boost/history");
        const now = (r.items || []).find((x) => x.id === current.id);
        if (now && now.status !== current.status) {
          setCurrent(now);
          onChanged();
          apiRequest("/api/boost/ack", { method: "POST" }).catch(() => {});
        }
      } catch {}
    }, 4000);
    return () => window.clearInterval(id);
  }, [current, onChanged]);

  const copy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(String(value));
      showToast(`Đã sao chép ${label.toLowerCase()}.`, { type: "success" });
    } catch {
      showToast("Máy không cho sao chép tự động, hãy giữ để chọn chữ.", { type: "error" });
    }
  };
  const submit = async () => {
    setBusy(true);
    try {
      const r = await apiRequest("/api/boost/request", { method: "POST", body: { method, boosts: qty, note, orderCode: code.current } });
      setCurrent(r.request);
      setStep(3);
      onChanged();
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    try {
      await apiRequest(`/api/boost/request?id=${encodeURIComponent(current.id)}`, { method: "DELETE" });
      setCurrent({ ...current, status: "cancelled" });
      onChanged();
    } catch (e) { showToast(e.message, { type: "error" }); }
  };

  const primary =
    step === 0 ? { label: "Tiếp tục", run: () => setStep(1) }
    : step === 1 ? { label: "Tiếp tục", run: () => setStep(2), off: method === "cash" ? shop.cashOn === false : shop.qrOn === false }
    : step === 2 ? { label: busy ? "Đang gửi đơn…" : method === "cash" ? "Gửi đơn tiền mặt" : "Tôi đã chuyển khoản", run: submit, off: busy || !agree }
    : null;

  return createPortal(
    <div className="co" role="dialog" aria-modal="true" aria-label="Thanh toán Server Boost">
      <header className="co-head">
        <button type="button" className="co-icon" onClick={() => (step > 0 && step < 3 ? setStep(step - 1) : onClose())} aria-label={step > 0 && step < 3 ? "Quay lại" : "Đóng"}>
          {step > 0 && step < 3 ? "←" : "✕"}
        </button>
        <div className="co-title"><b>Thanh toán an toàn</b><small>6A7 Space · Server Boost</small></div>
        <button type="button" className="co-icon" onClick={onClose} aria-label="Đóng">✕</button>
      </header>
      <ol className="co-steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? "is-done" : i === step ? "is-now" : ""} aria-current={i === step ? "step" : undefined}>
            <i>{i < step ? "✓" : i + 1}</i><span>{s}</span>
          </li>
        ))}
      </ol>

      <div className="co-body" ref={body}>
        <div className={`co-grid${step === 3 ? " is-single" : ""}`}>
          <main className="co-main">
            {shop.closed && step < 3 && <p className="co-alert">🔒 {shop.closedNote || "Cửa hàng Boost đang tạm đóng."}</p>}

            {step === 0 && (
              <>
                <h3>Chọn gói Boost</h3>
                <div className="co-packs">
                  {PACKS.map((p) => (
                    <button key={p.n} type="button" className={qty === p.n ? "is-on" : ""} aria-pressed={qty === p.n} onClick={() => setQty(p.n)}>
                      {p.tag && <em>{p.tag}</em>}
                      <strong>⚡ {p.n}</strong>
                      <span>{p.name}</span>
                      <b>{vnd(p.n * info.price)}</b>
                    </button>
                  ))}
                </div>
                <div className="co-custom">
                  <span>Số lượng khác</span>
                  <div>
                    <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Giảm">−</button>
                    <input type="number" min={1} max={1000} value={qty} aria-label="Số boost" onChange={(e) => setQty(Math.min(1000, Math.max(1, Math.floor(Number(e.target.value)) || 1)))} />
                    <button type="button" onClick={() => setQty((q) => Math.min(1000, q + 1))} aria-label="Tăng">＋</button>
                  </div>
                </div>
                {unlocks.length > 0 && (
                  <p className="co-good">🎉 Đơn này giúp server mở khóa: {unlocks.map((u) => `${u.icon} ${u.title}`).join(", ")}</p>
                )}
              </>
            )}

            {step === 1 && (
              <>
                <h3>Chọn phương thức thanh toán</h3>
                <div className="co-methods" role="radiogroup">
                  {[
                    ["zalopay", "📱", "ZaloPay QR", "Quét mã bằng ZaloPay hoặc app ngân hàng hỗ trợ VietQR.", shop.qrOn !== false],
                    ["cash", "💵", "Tiền mặt", `Đưa trực tiếp cho ${pay.payee || "Admin"} ở lớp.`, shop.cashOn !== false]
                  ].map(([id, icon, name, desc, on]) => (
                    <button key={id} type="button" role="radio" aria-checked={method === id} disabled={!on} className={method === id ? "is-on" : ""} onClick={() => setMethod(id)}>
                      <span className="co-m-icon" aria-hidden="true">{icon}</span>
                      <span><b>{name}</b><small>{on ? desc : "Đang tạm tắt"}</small></span>
                      <i aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <label className="co-note">
                  <span>Ghi chú cho Admin (không bắt buộc)</span>
                  <input type="text" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: đưa tiền vào giờ ra chơi" />
                </label>
              </>
            )}

            {step === 2 && (
              <>
                <h3>{method === "cash" ? "Đưa tiền mặt" : "Quét mã để chuyển khoản"}</h3>
                {method === "zalopay" ? (
                  <div className="co-qrwrap">
                    <figure className="co-qr">
                      <img src={pay.qr || "/assets/donate-qr.png"} alt="Mã QR ZaloPay để thanh toán" />
                      <figcaption><a href={pay.qr || "/assets/donate-qr.png"} download="6a7-qr.png">Lưu ảnh QR</a></figcaption>
                    </figure>
                    <div className="co-copies">
                      <CopyRow label="Số tiền" value={vnd(total)} copy={total} onCopy={copy} strong />
                      <CopyRow label="Nội dung chuyển khoản" value={transfer} onCopy={copy} strong />
                      <CopyRow label="Số tài khoản" value={pay.account || ""} onCopy={copy} />
                      <CopyRow label="Chủ tài khoản" value={pay.payee || ""} onCopy={copy} />
                    </div>
                  </div>
                ) : (
                  <div className="co-cash">
                    <span aria-hidden="true">💵</span>
                    <p>Đưa <b>{vnd(total)}</b> cho <b>{pay.payee}</b> và đọc mã đơn <b>{code.current}</b>. Admin nhận đủ tiền sẽ bấm đồng ý và boost được cộng.</p>
                  </div>
                )}
                {pay.note && <p className="co-hint">{pay.note}</p>}
                <label className="co-agree">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  <span>{method === "cash" ? "Tôi sẽ đưa đủ số tiền cho Admin." : "Tôi đã chuyển đúng số tiền và đúng nội dung."} Học sinh nhớ hỏi bố mẹ trước khi thanh toán.</span>
                </label>
              </>
            )}

            {step === 3 && current && (
              <div className={`co-result is-${current.status}`}>
                <div className="co-badge" aria-hidden="true">{STATE[current.status]?.[0]}</div>
                <h3>{STATE[current.status]?.[1]}</h3>
                <p>{STATE[current.status]?.[2]}</p>
                {current.status === "pending" && <div className="co-spin" aria-hidden="true" />}
                <dl className="co-receipt">
                  <div><dt>Mã đơn</dt><dd>{current.orderCode || current.id}</dd></div>
                  <div><dt>Thời gian</dt><dd>{when(current.createdAt)}</dd></div>
                  <div><dt>Người mua</dt><dd>@{current.username}</dd></div>
                  <div><dt>Gói</dt><dd>⚡ {current.boosts} Boost</dd></div>
                  <div><dt>Phương thức</dt><dd>{METHOD[current.kind] || current.kind}</dd></div>
                  {current.decidedAt && current.status !== "pending" ? <div><dt>Xử lý lúc</dt><dd>{when(current.decidedAt)}</dd></div> : null}
                  {current.decidedNote ? <div><dt>Lời nhắn Admin</dt><dd>{current.decidedNote}</dd></div> : null}
                  <div className="is-total"><dt>Tổng tiền</dt><dd>{current.kind === "coin" ? `${current.coins} coin` : vnd(current.amountVnd)}</dd></div>
                </dl>
                <div className="co-acts">
                  <button type="button" className="co-btn" onClick={onClose}>{current.status === "pending" ? "Đóng, mình chờ sau" : "Xong"}</button>
                  <button type="button" className="co-btn is-ghost" onClick={() => window.print()}>In biên nhận</button>
                  {current.status === "pending" && <button type="button" className="co-btn is-ghost" onClick={cancel}>Hủy đơn</button>}
                </div>
              </div>
            )}
          </main>

          {step < 3 && (
            <aside className="co-sum">
              <h4>Đơn hàng</h4>
              <dl>
                <div><dt>⚡ Server Boost × {qty}</dt><dd>{vnd(total)}</dd></div>
                <div><dt>Đơn giá</dt><dd>{vnd(info.price)}</dd></div>
                <div><dt>Phí giao dịch</dt><dd>0đ</dd></div>
                {step > 0 && <div><dt>Phương thức</dt><dd>{METHOD[method]}</dd></div>}
                <div><dt>Mã đơn</dt><dd>{code.current}</dd></div>
              </dl>
              <p className="co-total"><span>Tổng cộng</span><b>{vnd(total)}</b></p>
              <p className="co-safe">🛡️ Boost chỉ được cộng sau khi Admin xác nhận đã nhận tiền.</p>
            </aside>
          )}
        </div>
      </div>

      {primary && (
        <footer className="co-foot">
          <div><small>Tổng cộng</small><b>{vnd(total)}</b></div>
          <button type="button" className="co-btn" disabled={Boolean(primary.off) || shop.closed} onClick={primary.run}>{primary.label}</button>
        </footer>
      )}
    </div>,
    document.body
  );
}
