import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, getStoredToken } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { INACTIVE_DELETE_DAYS } from "../lib/lastSeen";
import "../styles/island.css";

/* Popups that open when someone arrives:
   1. a short "lưu ý" card right after they create an account (window event "6a7:welcome"),
   2. the notices an admin posted: one at a time, OK dismisses it for good.
   Dismissed notice ids are kept in the browser, and on the server for signed-in people. */

const KEY = "6a7_notices_seen";
const NEWS_KEY = "6a7_whatsnew";
const VERSION = "2.0";
const seenVersion = () => { try { return localStorage.getItem(NEWS_KEY) === VERSION; } catch { return true; } };
const readSeen = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]").filter((x) => typeof x === "string").slice(-300); } catch { return []; } };
const writeSeen = (ids) => { try { localStorage.setItem(KEY, JSON.stringify(ids.slice(-300))); } catch {} };

export const announceNewAccount = (info = {}) => window.dispatchEvent(new CustomEvent("6a7:welcome", { detail: info }));

function Card({ icon, title, children, count, onOk, okLabel = "OK" }) {
  const ok = useRef(null);
  useEffect(() => { ok.current?.focus(); }, [title]);
  return (
    <div className="ai-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ai-card">
        <div className="ai-card-head"><span className="ai-card-icon" aria-hidden="true">{icon}</span><h2 className="ai-card-title">{title}</h2></div>
        <div className="ai-card-body">{children}</div>
        <div className="ai-card-foot"><span className="ai-card-count">{count}</span><button ref={ok} type="button" className="ai-btn is-big" onClick={onOk}>{okLabel}</button></div>
      </div>
    </div>
  );
}

export default function NoticeGate({ user }) {
  const [queue, setQueue] = useState([]);
  const [welcome, setWelcome] = useState(null);
  const [total, setTotal] = useState(0);
  const fetched = useRef("");
  const [news, setNews] = useState([]);
  const { showToast } = useToast();
  const [fresh, setFresh] = useState(() => !seenVersion());
  const isStaff = Boolean(user && (user.isAdmin || user.canManage || user.role === "teacher" || user.extraRole));

  /* results of the user's own boost payments (admin approved / rejected) */
  useEffect(() => {
    if (!user) { setNews([]); return; }
    apiRequest("/api/boost/info").then((r) => setNews((r.me && r.me.news) || [])).catch(() => {});
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* admins: a toast when someone sends a new boost payment */
  const lastPending = useRef(null);
  useEffect(() => {
    if (!isStaff) return undefined;
    const tick = () => {
      if (document.hidden) return;
      apiRequest("/api/adminx/boost/count").then((r) => {
        if (lastPending.current !== null && r.pending > lastPending.current) showToast(`💰 Có ${r.pending - lastPending.current} yêu cầu boost mới cần duyệt (Admin → Boost & Thanh toán).`, { type: "info", duration: 9000 });
        lastPending.current = r.pending;
      }).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 20000);
    return () => window.clearInterval(id);
  }, [isStaff, showToast]);

  useEffect(() => {
    const on = (e) => setWelcome(e.detail || {});
    window.addEventListener("6a7:welcome", on);
    return () => window.removeEventListener("6a7:welcome", on);
  }, []);

  /* load once per identity (guest, or each signed-in account) */
  const who = user ? user.id : "guest";
  useEffect(() => {
    if (fetched.current === who) return;
    fetched.current = who;
    const seen = readSeen();
    apiRequest(`/api/notices?seen=${encodeURIComponent(seen.join(","))}`)
      .then((r) => {
        const items = (r.items || []).filter((n) => !readSeen().includes(n.id));
        setQueue(items);
        setTotal(items.length);
      })
      .catch(() => {});
  }, [who]);

  const dismiss = useCallback((n) => {
    writeSeen([...readSeen(), n.id]);
    setQueue((q) => q.filter((x) => x.id !== n.id));
    if (getStoredToken()) apiRequest("/api/notices/seen", { method: "POST", body: { ids: [n.id] } }).catch(() => {});
  }, []);

  if (welcome) {
    return (
      <Card icon="🎉" title="Tạo tài khoản xong rồi! Lưu ý nhé" onOk={() => setWelcome(null)} okLabel="Đã hiểu">
        <ul>
          <li>Ghi nhớ <b>tên đăng nhập và mật khẩu</b>. Đừng chia sẻ mật khẩu cho ai.</li>
          {welcome.contact === "none"
            ? <li>Bạn chưa thêm email, nên <b>chưa thể lấy lại mật khẩu</b> nếu quên. Thêm email trong Cài đặt → Bảo mật.</li>
            : <li>Nhập mã 6 số trong email để mở chat và đăng bài. Không thấy thư thì kiểm tra <b>Thư rác (Spam)</b>.</li>}
          <li>Bật <b>xác minh 2 bước</b> trong Cài đặt → Bảo mật để tài khoản an toàn hơn.</li>
          <li>Tài khoản không truy cập quá <b>{INACTIVE_DELETE_DAYS} ngày</b> sẽ bị xóa tự động (có email báo trước). Cứ vào web là được tính lại từ đầu.</li>
        </ul>
      </Card>
    );
  }
  if (news.length) {
    const nw = news[0];
    return (
      <Card icon={nw.title ? (nw.ok ? "📬" : "⚠️") : nw.ok ? "🎉" : "🙁"} title={nw.title || (nw.ok ? "Boost đã được duyệt" : "Boost chưa được duyệt")} count={news.length > 1 ? `còn ${news.length - 1} thông báo nữa` : ""} onOk={() => {
        const rest = news.slice(1);
        setNews(rest);
        if (!rest.length) apiRequest("/api/boost/ack", { method: "POST" }).catch(() => {});
      }}>
        {nw.text}
      </Card>
    );
  }
  const n = queue[0];
  if (!n && fresh && user) {
    return (
      <Card icon="🚀" title="6A7 Space 2.0" okLabel="Khám phá thôi" onOk={() => { try { localStorage.setItem(NEWS_KEY, VERSION); } catch {} setFresh(false); }}>
        <ul>
          <li><b>Màn thanh toán mới</b>: chọn gói, quét QR hoặc tiền mặt, theo dõi đơn và xem biên nhận.</li>
          <li><b>Boost &amp; Coin gọn hơn</b>: chia 3 mục Server · Coin · Đơn hàng.</li>
          <li><b>Giao diện điện thoại</b> gọn gàng, không còn bị cắt.</li>
          <li><b>Hiệu ứng theo mùa</b> và đếm ngược sự kiện của lớp.</li>
          {isStaff && <li><b>Quản trị</b>: mục mới “Siêu công cụ” (thống kê, hồ sơ 360°, quay thưởng, giá cửa hàng, kiểm duyệt).</li>}
        </ul>
      </Card>
    );
  }
  if (!n) return null;
  return (
    <Card icon="📢" title={n.title || "Thông báo"} count={total > 1 ? `${total - queue.length + 1} / ${total}` : ""} onOk={() => dismiss(n)}>
      {n.body}
    </Card>
  );
}
