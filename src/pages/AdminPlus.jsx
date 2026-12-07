import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Button, Field, Skeleton, useConfirm } from "../ui/primitives";
import "../styles/adminplus.css";

/* Siêu công cụ (v2): thống kê · hồ sơ 360° · gửi & tặng · cửa hàng · kiểm duyệt · hiệu ứng web */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const num = (n) => Number(n || 0).toLocaleString("vi-VN");
const when = (v) => (v ? new Date(v).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "—");
const SECTIONS = [["stats", "📊 Thống kê"], ["user", "🔎 Hồ sơ 360°"], ["send", "🎁 Gửi & tặng"], ["shop", "🏪 Cửa hàng"], ["mod", "🧹 Kiểm duyệt"], ["fx", "✨ Hiệu ứng web"]];
const AUDIENCE = [["all", "Tất cả"], ["students", "Chỉ học sinh"], ["active7", "Hoạt động 7 ngày qua"], ["inactive7", "Vắng hơn 7 ngày"], ["boosters", "Đã từng boost"]];
const CHANNELS = [["", "Mọi kênh công khai"], ["sanh-chung", "#sảnh-chung"], ["hoc-tap", "#học-tập"], ["ky-niem-6a7", "#kỷ-niệm-6a7"]];
const EFFECT = { none: "Không", snow: "❄️ Tuyết rơi", sakura: "🌸 Hoa anh đào", leaves: "🍂 Lá rơi", confetti: "🎊 Pháo giấy", stars: "⭐ Sao rơi" };
const ORDER_ST = { pending: "⏳ Chờ", approved: "✅ Duyệt", rejected: "❌ Từ chối", cancelled: "↩️ Hủy", refunded: "↩️ Hoàn tác" };

function download(name, content, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* one place for "call the API, show the result" */
function useAct() {
  const { showToast } = useToast();
  const [busy, setBusy] = useState("");
  const act = useCallback(async (key, path, body, done) => {
    setBusy(key);
    try {
      const r = await apiRequest(`/api/adminx/plus/${path}`, body === undefined ? {} : { method: "POST", body });
      if (done) showToast(typeof done === "function" ? done(r) : done, { type: "success" });
      return r;
    } catch (e) {
      showToast(e.message, { type: "error" });
      return null;
    } finally {
      setBusy("");
    }
  }, [showToast]);
  return { act, busy, showToast };
}

function Bars({ title, data, format = num }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  const sum = data.reduce((s, d) => s + d.n, 0);
  return (
    <div className="ap-card">
      <h3>{title} <small>{format(sum)}</small></h3>
      <div className="ap-bars">
        {data.map((d, i) => <i key={d.day || i} style={{ height: `${Math.max(2, (d.n / max) * 100)}%` }} title={`${d.day || `${i} giờ`}: ${format(d.n)}`} />)}
      </div>
      {data[0]?.day && <p className="ap-axis"><span>{data[0].day.slice(5)}</span><span>{data[data.length - 1].day.slice(5)}</span></p>}
    </div>
  );
}
function Top({ title, rows, format = num }) {
  return (
    <div className="ap-card">
      <h3>{title}</h3>
      {rows.length ? <ol className="ap-top">{rows.map((r) => <li key={r.id}><span>{r.name}</span><b>{format(r.value)}</b></li>)}</ol> : <p className="ui-muted">Chưa có dữ liệu.</p>}
    </div>
  );
}

function Stats() {
  const { act, busy } = useAct();
  const [d, setD] = useState(null);
  const load = useCallback(async () => setD(await act("stats", "insights")), [act]);
  useEffect(() => { load(); }, [load]);
  const exportUsers = async () => {
    const r = await act("csv", "export-users", undefined, (x) => `Đã xuất ${x.count} tài khoản.`);
    if (r) download(r.filename, r.csv);
  };
  if (!d) return <Skeleton h={320} r={20} />;
  const t = d.totals;
  const tiles = [
    ["Doanh thu", vnd(t.revenueVnd)], ["Đơn chờ duyệt", num(t.pending)], ["Tổng đơn", num(t.orders)], ["Đơn bị từ chối", num(t.rejected)],
    ["Boost server", num(t.boosts)], ["Người đã boost", num(t.boosters)], ["Tài khoản", num(t.users)], ["Hoạt động 24 giờ", num(t.active24h)],
    ["Hoạt động 7 ngày", num(t.active7d)], ["Chuỗi 🔥 đang sống", num(t.streaks)], ["Coin đang giữ", num(t.coinsHeld)], ["Coin đã phát", num(t.coinsEarned)],
    ["Coin đã tiêu", num(t.coinsSpent)], ["ZaloPay", vnd(d.byMethod.zalopay)], ["Tiền mặt", vnd(d.byMethod.cash)], ["Dung lượng dữ liệu", `${(t.dbBytes / 1048576).toFixed(1)} MB`]
  ];
  return (
    <>
      <div className="ap-actions">
        <Button size="sm" variant="ghost" loading={busy === "stats"} onClick={load}>Làm mới</Button>
        <Button size="sm" variant="ghost" icon="download" loading={busy === "csv"} onClick={exportUsers}>Xuất danh sách tài khoản (CSV)</Button>
        <Button size="sm" variant="ghost" icon="download" onClick={() => download(`6a7-thong-ke-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 2), "application/json")}>Tải báo cáo (JSON)</Button>
      </div>
      <div className="ap-tiles">{tiles.map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
      <div className="ap-grid">
        <Bars title="💰 Doanh thu 30 ngày" data={d.revenue} format={vnd} />
        <Bars title="🆕 Đăng ký mới 30 ngày" data={d.signups} />
        <Bars title="💬 Tin nhắn 30 ngày" data={d.messages} />
        <Bars title="🕐 Giờ hay nhắn tin (0–23h)" data={d.hours.map((n) => ({ n }))} />
        <Top title="🏆 Ủng hộ nhiều nhất" rows={d.topPayers} format={vnd} />
        <Top title="⚡ Boost nhiều nhất" rows={d.topBoosters} />
        <Top title="🪙 Nhiều coin nhất" rows={d.topCoins} />
      </div>
    </>
  );
}

function UserCard() {
  const { act, busy } = useAct();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [u, setU] = useState(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [coins, setCoins] = useState("");
  const [stars, setStars] = useState(1);

  const find = useCallback(async (name) => {
    if (!name.trim()) return;
    const r = await act("find", `user?q=${encodeURIComponent(name.trim())}`);
    if (r) { setU(r.user); setNote(r.user.note); setCoins(String(r.user.coins.balance)); }
  }, [act]);
  const doIt = async (action, extra, done, ask) => {
    if (ask && !(await confirm({ title: ask, text: `@${u.username}`, confirmLabel: "Đồng ý" }))) return;
    const r = await act(action, "user-action", { userId: u.id, action, ...extra }, done);
    if (r) { find(u.username); if (action === "warn" || action === "message") setMsg(""); }
  };
  const order = async (o, action) => {
    if (!(await confirm({ title: action === "refund" ? "Hoàn tác đơn đã duyệt?" : "Xóa đơn khỏi lịch sử?", text: `${o.orderCode || o.id} · ${o.boosts} boost`, confirmLabel: "Đồng ý", danger: true }))) return;
    if (await act(o.id, "order", { id: o.id, action }, action === "refund" ? "Đã hoàn tác đơn." : "Đã xóa đơn.")) find(u.username);
  };

  return (
    <>
      <form className="ap-search" onSubmit={(e) => { e.preventDefault(); find(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Username hoặc tên hiển thị" aria-label="Tìm tài khoản" />
        <Button type="submit" loading={busy === "find"}>Tìm</Button>
      </form>
      {!u ? <p className="ui-muted">Tìm một tài khoản để xem coin, đơn hàng, cảnh cáo, ghi chú và thao tác nhanh.</p> : (
        <div className="ap-grid">
          <div className="ap-card">
            <h3>{u.name} <small>@{u.username}</small></h3>
            <dl className="ap-dl">
              {[["Vai trò", u.role], ["Tạo ngày", when(u.createdAt)], ["Hoạt động cuối", when(u.lastSeen)], ["Đăng nhập cuối", when(u.lastLogin)],
                ["Email xác minh", u.emailVerified ? "Có" : "Chưa"], ["Bảo mật 2 bước", u.twofa ? "Bật" : "Tắt"], ["Bạn bè", u.friends], ["Chuỗi", u.streaks],
                ["Boost", u.boosts], ["Sao", u.stars], ["Coin đã kiếm / tiêu", `${u.coins.earned} / ${u.coins.spent}`]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
          <div className="ap-card">
            <h3>⚙️ Thao tác nhanh</h3>
            <Field label="Số dư coin"><div className="ap-row"><input type="number" value={coins} onChange={(e) => setCoins(e.target.value)} /><Button size="sm" onClick={() => doIt("coins-set", { value: Number(coins) }, "Đã đặt số coin.")}>Đặt</Button></div></Field>
            <Field label="Thưởng / trừ sao"><div className="ap-row"><input type="number" value={stars} onChange={(e) => setStars(e.target.value)} /><Button size="sm" onClick={() => doIt("stars", { value: Number(stars) }, "Đã cập nhật sao.")}>Áp dụng</Button></div></Field>
            <Field label="Lời nhắn hiện thành thông báo cho người này"><textarea rows={2} maxLength={400} value={msg} onChange={(e) => setMsg(e.target.value)} /></Field>
            <div className="ap-actions">
              <Button size="sm" disabled={!msg.trim()} onClick={() => doIt("message", { text: msg }, "Đã gửi lời nhắn.")}>💌 Nhắn riêng</Button>
              <Button size="sm" variant="ghost" disabled={!msg.trim()} onClick={() => doIt("warn", { text: msg }, "Đã cảnh cáo.", "Gửi cảnh cáo?")}>⚠️ Cảnh cáo</Button>
              <Button size="sm" variant="ghost" onClick={() => doIt("reset-missions", {}, "Đã làm mới nhiệm vụ hôm nay.")}>🔁 Làm mới nhiệm vụ</Button>
              <Button size="sm" variant="ghost" onClick={() => doIt("logout", {}, "Đã đăng xuất mọi thiết bị.", "Đăng xuất mọi thiết bị?")}>🚪 Đăng xuất</Button>
            </div>
            <p className="ui-muted">Khóa tài khoản, đổi mật khẩu, đổi vai trò: mục “Tài khoản &amp; quyền”.</p>
          </div>
          <div className="ap-card">
            <h3>📝 Ghi chú nội bộ <small>chỉ quản trị viên thấy</small></h3>
            <textarea rows={4} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Ghi chú nội bộ" />
            <Button size="sm" onClick={() => doIt("note", { text: note }, "Đã lưu ghi chú.")}>Lưu ghi chú</Button>
            <h3>⚠️ Cảnh cáo <small>{u.warnings.length}</small></h3>
            <ul className="ap-list">{u.warnings.map((w) => <li key={w.at}><span>{w.text}<small>{when(w.at)} · {w.by}</small></span></li>)}</ul>
            {u.warnings.length > 0 && <Button size="sm" variant="ghost" onClick={() => doIt("clear-warnings", {}, "Đã xóa cảnh cáo.", "Xóa hết cảnh cáo?")}>Xóa cảnh cáo</Button>}
          </div>
          <div className="ap-card is-wide">
            <h3>🧾 Đơn hàng gần đây</h3>
            {u.orders.length === 0 && <p className="ui-muted">Chưa có đơn nào.</p>}
            <ul className="ap-list">
              {u.orders.map((o) => (
                <li key={o.id}>
                  <span>{ORDER_ST[o.status] || o.status} · ⚡{o.boosts} · {o.kind}{o.amountVnd ? ` · ${vnd(o.amountVnd)}` : ""}<small>{o.orderCode || o.id} · {when(o.createdAt)}</small></span>
                  {o.status === "approved" && <Button size="sm" variant="ghost" onClick={() => order(o, "refund")}>Hoàn tác</Button>}
                  {["rejected", "cancelled", "refunded"].includes(o.status) && <Button size="sm" variant="ghost" onClick={() => order(o, "delete")}>Xóa</Button>}
                </li>
              ))}
            </ul>
          </div>
          <div className="ap-card is-wide">
            <h3>🪙 Biến động coin</h3>
            <ul className="ap-list">{u.coins.log.map((l, i) => <li key={`${l.at}-${i}`}><span>{l.why}<small>{when(l.at)}</small></span><b>{l.delta > 0 ? "+" : ""}{l.delta}</b></li>)}</ul>
          </div>
        </div>
      )}
    </>
  );
}

function Send() {
  const { act, busy } = useAct();
  const confirm = useConfirm();
  const [b, setB] = useState({ audience: "all", title: "", text: "", push: false });
  const [r, setR] = useState({ audience: "active7", winners: 3, coins: 50 });
  const [g, setG] = useState({ count: 10, coins: 20, boosts: 0 });
  const [winners, setWinners] = useState(null);
  const [codes, setCodes] = useState([]);
  const set = (fn) => (k) => (e) => fn((v) => ({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const onB = set(setB);
  const onR = set(setR);
  const onG = set(setG);
  const audienceSelect = (value, onChange) => <select value={value} onChange={onChange}>{AUDIENCE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;

  const broadcast = async () => {
    if (!(await confirm({ title: "Gửi thông báo này?", text: b.title, confirmLabel: "Gửi" }))) return;
    if (await act("bc", "broadcast", b, (x) => `Đã gửi tới ${x.people} người.`)) setB({ ...b, title: "", text: "" });
  };
  const raffle = async () => {
    if (!(await confirm({ title: `Quay thưởng ${r.winners} người, mỗi người ${r.coins} coin?`, confirmLabel: "Quay" }))) return;
    const x = await act("raffle", "raffle", { ...r, winners: Number(r.winners), coins: Number(r.coins) }, "Đã quay thưởng!");
    if (x) setWinners(x);
  };
  const makeCodes = async () => {
    const x = await act("codes", "giftcodes-bulk", { count: Number(g.count), coins: Number(g.coins), boosts: Number(g.boosts) }, (y) => `Đã tạo ${y.codes.length} mã.`);
    if (x) setCodes(x.codes);
  };

  return (
    <div className="ap-grid">
      <div className="ap-card">
        <h3>📬 Thông báo bật lên theo nhóm</h3>
        <Field label="Người nhận">{audienceSelect(b.audience, onB("audience"))}</Field>
        <Field label="Tiêu đề"><input maxLength={80} value={b.title} onChange={onB("title")} /></Field>
        <Field label="Nội dung"><textarea rows={3} maxLength={400} value={b.text} onChange={onB("text")} /></Field>
        <label className="ap-check"><input type="checkbox" checked={b.push} onChange={onB("push")} /> Gửi kèm thông báo đẩy tới thiết bị</label>
        <Button loading={busy === "bc"} disabled={!b.title.trim() || !b.text.trim()} onClick={broadcast}>Gửi</Button>
      </div>
      <div className="ap-card">
        <h3>🎰 Quay thưởng coin</h3>
        <Field label="Quay trong nhóm">{audienceSelect(r.audience, onR("audience"))}</Field>
        <Field label="Số người trúng (1–20)"><input type="number" min={1} max={20} value={r.winners} onChange={onR("winners")} /></Field>
        <Field label="Coin mỗi người"><input type="number" min={1} max={5000} value={r.coins} onChange={onR("coins")} /></Field>
        <Button loading={busy === "raffle"} onClick={raffle}>Quay ngay</Button>
        {winners && <p className="ap-win">🎉 {winners.winners.map((w) => `${w.name} (@${w.username})`).join(", ")} · +{winners.coins} coin</p>}
      </div>
      <div className="ap-card">
        <h3>🎟️ Tạo giftcode hàng loạt</h3>
        <Field label="Số mã (1–50, mỗi mã dùng 1 lần)"><input type="number" min={1} max={50} value={g.count} onChange={onG("count")} /></Field>
        <Field label="Coin mỗi mã"><input type="number" min={0} max={5000} value={g.coins} onChange={onG("coins")} /></Field>
        <Field label="Boost mỗi mã"><input type="number" min={0} max={20} value={g.boosts} onChange={onG("boosts")} /></Field>
        <Button loading={busy === "codes"} onClick={makeCodes}>Tạo mã</Button>
        {codes.length > 0 && (
          <>
            <textarea rows={5} readOnly value={codes.join("\n")} aria-label="Danh sách mã vừa tạo" />
            <Button size="sm" variant="ghost" icon="download" onClick={() => download("6a7-giftcode.txt", codes.join("\r\n"), "text/plain")}>Tải danh sách</Button>
          </>
        )}
      </div>
    </div>
  );
}

function Shop() {
  const { act, busy } = useAct();
  const confirm = useConfirm();
  const [d, setD] = useState(null);
  const [count, setCount] = useState("");
  useEffect(() => { act("shop", "shop").then((r) => r && setD(r)); }, [act]);
  if (!d) return <Skeleton h={260} r={20} />;
  const s = d.shop;
  const setShop = (k, v) => setD({ ...d, shop: { ...s, [k]: v } });
  const setMission = (id, patch) => setD({ ...d, missions: d.missions.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const setServer = async () => {
    if (!(await confirm({ title: `Đặt số boost server thành ${count}?`, text: "Dùng khi cần sửa sai số.", confirmLabel: "Đặt", danger: true }))) return;
    if (await act("server", "server-boost", { count: Number(count) }, "Đã đặt số boost server.")) setCount("");
  };
  return (
    <div className="ap-grid">
      <div className="ap-card">
        <h3>💵 Giá & phương thức</h3>
        <Field label="Giá 1 boost (VNĐ)"><input type="number" step={500} value={s.price} onChange={(e) => setShop("price", e.target.value)} /></Field>
        <Field label="Số coin đổi 1 boost"><input type="number" value={s.coinsPerBoost} onChange={(e) => setShop("coinsPerBoost", e.target.value)} /></Field>
        <Field label="Lượt làm lại nhiệm vụ mỗi ngày (0–20)"><input type="number" min={0} max={20} value={s.reloads} onChange={(e) => setShop("reloads", e.target.value)} /></Field>
        <label className="ap-check"><input type="checkbox" checked={s.qrOn} onChange={(e) => setShop("qrOn", e.target.checked)} /> Nhận ZaloPay QR</label>
        <label className="ap-check"><input type="checkbox" checked={s.cashOn} onChange={(e) => setShop("cashOn", e.target.checked)} /> Nhận tiền mặt</label>
        <label className="ap-check"><input type="checkbox" checked={s.closed} onChange={(e) => setShop("closed", e.target.checked)} /> Tạm đóng cửa hàng</label>
        <Field label="Lời nhắn khi đóng"><input maxLength={160} value={s.closedNote} onChange={(e) => setShop("closedNote", e.target.value)} /></Field>
        <Button loading={busy === "save-shop"} onClick={() => act("save-shop", "shop", { ...s, price: Number(s.price), coinsPerBoost: Number(s.coinsPerBoost), reloads: Number(s.reloads) }, "Đã lưu cửa hàng.")}>Lưu cửa hàng</Button>
      </div>
      <div className="ap-card">
        <h3>🎯 Nhiệm vụ & phần thưởng</h3>
        <ul className="ap-list">
          {d.missions.map((m) => (
            <li key={m.id}>
              <label className="ap-check"><input type="checkbox" checked={m.on} onChange={(e) => setMission(m.id, { on: e.target.checked })} /> {m.title}</label>
              <input className="ap-mini" type="number" min={1} max={1000} value={m.reward} onChange={(e) => setMission(m.id, { reward: e.target.value })} aria-label={`Coin thưởng: ${m.title}`} />
            </li>
          ))}
        </ul>
        <Button loading={busy === "save-m"} onClick={() => act("save-m", "missions", { missions: d.missions.map((m) => ({ ...m, reward: Number(m.reward) })) }, "Đã lưu nhiệm vụ.")}>Lưu nhiệm vụ</Button>
      </div>
      <div className="ap-card">
        <h3>🔧 Sửa số boost server <small>chỉ admin gốc</small></h3>
        <Field label="Số boost mới"><div className="ap-row"><input type="number" min={0} value={count} onChange={(e) => setCount(e.target.value)} /><Button size="sm" disabled={count === ""} onClick={setServer}>Đặt</Button></div></Field>
        <p className="ui-muted">Duyệt đơn, QR và lịch sử thanh toán nằm ở mục “Boost &amp; Thanh toán”.</p>
      </div>
    </div>
  );
}

function Moderate() {
  const { act, busy } = useAct();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [channel, setChannel] = useState("");
  const [items, setItems] = useState([]);
  const [picked, setPicked] = useState([]);
  const [projects, setProjects] = useState([]);
  const search = useCallback(async () => {
    const r = await act("search", `messages?q=${encodeURIComponent(q)}&channel=${channel}`);
    if (r) { setItems(r.items); setPicked([]); }
  }, [act, q, channel]);
  const loadProjects = useCallback(() => act("projects", "projects").then((r) => r && setProjects(r.items)), [act]);
  useEffect(() => { search(); loadProjects(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async () => {
    if (!(await confirm({ title: `Xóa vĩnh viễn ${picked.length} tin nhắn?`, text: "Không khôi phục được.", confirmLabel: "Xóa", danger: true }))) return;
    if (await act("del", "message-delete", { ids: picked }, (r) => `Đã xóa ${r.removed} tin.`)) search();
  };
  const removeProject = async (p) => {
    if (!(await confirm({ title: "Xóa vĩnh viễn dự án này?", text: p.title, confirmLabel: "Xóa", danger: true }))) return;
    if (await act(p.id, "project-delete", { id: p.id }, "Đã xóa dự án.")) loadProjects();
  };
  const logoutAll = async () => {
    if (!(await confirm({ title: "Đăng xuất TẤT CẢ mọi người?", text: "Mọi tài khoản (trừ bạn) phải đăng nhập lại.", confirmLabel: "Đăng xuất tất cả", danger: true }))) return;
    act("logout-all", "logout-all", {}, (r) => `Đã đăng xuất ${r.people} tài khoản.`);
  };

  return (
    <div className="ap-grid">
      <div className="ap-card is-wide">
        <h3>🔍 Tìm tin nhắn kênh công khai <small>tin nhắn riêng không hiển thị</small></h3>
        <form className="ap-search" onSubmit={(e) => { e.preventDefault(); search(); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Từ khóa, username hoặc tên tệp" aria-label="Từ khóa" />
          <select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Kênh">{CHANNELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <Button type="submit" loading={busy === "search"}>Tìm</Button>
        </form>
        <div className="ap-actions">
          <Button size="sm" variant="ghost" onClick={() => setPicked(picked.length ? [] : items.slice(0, 50).map((m) => m.id))}>{picked.length ? "Bỏ chọn" : "Chọn tối đa 50 tin"}</Button>
          <Button size="sm" disabled={!picked.length} loading={busy === "del"} onClick={remove}>Xóa {picked.length || ""} tin đã chọn</Button>
        </div>
        <ul className="ap-list ap-scroll">
          {items.map((m) => (
            <li key={m.id}>
              <label className="ap-check">
                <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.id].slice(0, 50) : picked.filter((x) => x !== m.id))} />
                <span><b>{m.name}</b> {m.text || (m.file ? `📎 ${m.file}` : "")}<small>#{m.channel} · {when(m.createdAt)}</small></span>
              </label>
            </li>
          ))}
          {!items.length && <li><span className="ui-muted">Không có tin nhắn phù hợp.</span></li>}
        </ul>
      </div>
      <div className="ap-card">
        <h3>🗂️ Dự án đã đăng <small>{projects.length}</small></h3>
        <ul className="ap-list ap-scroll">{projects.map((p) => <li key={p.id}><span>{p.title}<small>{when(p.createdAt)}</small></span><Button size="sm" variant="ghost" onClick={() => removeProject(p)}>Xóa</Button></li>)}</ul>
      </div>
      <div className="ap-card">
        <h3>🚨 Khẩn cấp <small>chỉ admin gốc</small></h3>
        <p className="ui-muted">Dùng khi nghi có người lạ chiếm tài khoản.</p>
        <Button variant="ghost" loading={busy === "logout-all"} onClick={logoutAll}>Đăng xuất tất cả mọi người</Button>
      </div>
    </div>
  );
}

const localInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
function Effects() {
  const { act, busy } = useAct();
  const [d, setD] = useState(null);
  useEffect(() => {
    act("fx", "shop").then((r) => r && setD({ effects: r.effects, effect: r.fx.effect, title: r.fx.countdown?.title || "", at: localInput(r.fx.countdown?.at) }));
  }, [act]);
  if (!d) return <Skeleton h={220} r={20} />;
  const save = () => act("save", "fx", { effect: d.effect, countdown: d.title && d.at ? { title: d.title, at: new Date(d.at).toISOString() } : null }, "Đã lưu. Mọi người thấy khi tải lại trang.");
  return (
    <div className="ap-grid">
      <div className="ap-card">
        <h3>✨ Hiệu ứng toàn web</h3>
        <div className="ap-effects">{d.effects.map((e) => <button key={e} type="button" className={d.effect === e ? "is-on" : ""} aria-pressed={d.effect === e} onClick={() => setD({ ...d, effect: e })}>{EFFECT[e] || e}</button>)}</div>
      </div>
      <div className="ap-card">
        <h3>⏰ Đếm ngược sự kiện</h3>
        <Field label="Tên sự kiện"><input maxLength={80} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="Ví dụ: Thi học kỳ 1" /></Field>
        <Field label="Thời điểm"><input type="datetime-local" value={d.at} onChange={(e) => setD({ ...d, at: e.target.value })} /></Field>
        <p className="ui-muted">Để trống tên để tắt đếm ngược.</p>
      </div>
      <div className="ap-card is-wide"><Button loading={busy === "save"} onClick={save}>Lưu hiệu ứng & đếm ngược</Button></div>
    </div>
  );
}

const PANES = { stats: Stats, user: UserCard, send: Send, shop: Shop, mod: Moderate, fx: Effects };

export default function AdminPlus() {
  const [section, setSection] = useState("stats");
  const Pane = PANES[section];
  return (
    <div className="ap">
      <div className="ap-nav" role="tablist">
        {SECTIONS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={section === k} className={section === k ? "is-on" : ""} onClick={() => setSection(k)}>{l}</button>)}
      </div>
      <Pane />
    </div>
  );
}
