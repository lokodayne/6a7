import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { navigate } from "../app/router";
import { useToast } from "../context/ToastContext";
import { useI18n } from "../context/I18nContext";
import { Modal } from "./primitives";

/* ==========================================================================
   Animal Island UI × ScreenBench Native-Physics Kit
   - <IslandRibbon>: Swallow-tail folded ribbon header badge (Animal Island UI)
   - <PublicBoostModal>: Instant Server Boost preview + ZaloPay QR + Cash CTA
   - <DynamicStatusIsland>: ScreenBench 60fps morphing top status pill
     showing live Server Boost tier, Coins, Friend Streaks, Admin pending
     payment alerts, Global Banner, and Live Class Poll.
   ========================================================================== */

const vnd = (n) => `${Number(n || 0).toLocaleString("vi-VN")}đ`;

export function IslandRibbon({ children, tone = "sky", className = "" }) {
  return (
    <span className={`isl-ribbon is-${tone}${className ? ` ${className}` : ""}`}>
      <span className="isl-ribbon-inner">{children}</span>
    </span>
  );
}

export function PublicBoostModal({ open, onClose, info, user, onOpenAuth }) {
  const { showToast } = useToast();
  const sv = info?.server || { count: 0, level: 0, next: null };
  const perks = info?.perks || [];
  const pay = info?.pay || { qr: "/assets/donate-qr.png", payee: "CAO ANH DUY", account: "99ZP26321M81554467" };

  const copy = async (label, val) => {
    try { await navigator.clipboard.writeText(val); } catch {}
    showToast(`📋 Đã copy ${label}: ${val}`, { type: "success" });
  };

  const goBoost = () => {
    onClose();
    if (user) {
      navigate("/dashboard?tab=boost");
    } else {
      onOpenAuth?.("login");
      showToast("Đăng nhập để gửi yêu cầu Boost hoặc làm nhiệm vụ kiếm Coin nhé!");
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="⚡ Server Boost 6A7 · Mở Khóa Tính Năng" size="md">
      <div className="sb-boost-modal">
        <div className="sb-bm-hero">
          <div className="sb-bm-top">
            <span className="sb-bm-orb" aria-hidden="true">{sv.count >= 20 ? "👑" : "⚡"}</span>
            <div>
              <strong>{sv.count} Boost · Cấp {sv.level}/{perks.length || 10}</strong>
              <small>1 Boost = {vnd(info?.price || 5000)} (ZaloPay QR / Tiền mặt) · hoặc {info?.coinsPerBoost || 100} 🪙 Coin miễn phí</small>
            </div>
          </div>
          <div className="sb-bm-bar">
            <i style={{ width: `${Math.max(6, Math.min(100, Math.round((sv.count / Math.max(1, sv.next ? sv.next.at : Math.max(sv.count, 20))) * 100)))}%` }} />
          </div>
          <p className="sb-bm-sub">
            {sv.next ? `Còn ${sv.next.at - sv.count} boost nữa để mở khóa: “${sv.next.title}”` : "👑 Đã mở khóa toàn bộ đặc quyền Server 6A7!"}
          </p>
        </div>

        <ul className="sb-bm-perks">
          {perks.map((p) => (
            <li key={p.id} className={p.unlocked ? "is-on" : ""}>
              <span aria-hidden="true">{p.unlocked ? "✅" : "🔒"}</span>
              <div>
                <b>{p.icon} {p.title}</b> <small>({p.at} boost)</small>
                <p>{p.desc}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="sb-bm-pay">
          <img src={pay.qr || "/assets/donate-qr.png"} alt="Mã QR ZaloPay Boost Server 6A7" />
          <div>
            <p className="sb-bm-pay-h">📱 Quét QR ZaloPay hoặc đưa tiền mặt cho Admin</p>
            <p><small>STK:</small> <b>{pay.account || "99ZP26321M81554467"}</b> <button type="button" className="sb-mini-copy" onClick={() => copy("STK", pay.account || "99ZP26321M81554467")}>Copy</button></p>
            <p><small>Chủ TK:</small> <b>{pay.payee || "CAO ANH DUY"}</b></p>
            <p><small>Mức giá:</small> <b>5.000đ / 1 Boost</b> · hoặc làm nhiệm vụ đổi <b>100 Coin = 1 Boost</b></p>
            <button type="button" className="ui-btn is-primary is-sm" style={{ marginTop: 8 }} onClick={goBoost}>
              {user ? "⚡ Mở trang Boost, Nhiệm vụ Coin & Lịch sử" : "🔐 Đăng nhập để Boost & Kiếm Coin"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function DynamicStatusIsland({ user, onOpenAuth }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const [info, setInfo] = useState(null);
  const [pendingAdmin, setPendingAdmin] = useState(0);
  const [open, setOpen] = useState(false);
  const [boostModalOpen, setBoostModalOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [voting, setVoting] = useState(false);
  const wrapRef = useRef(null);

  const isManagerOrAdmin = Boolean(user && (user.isAdmin || user.canManage || user.role === "teacher"));

  const load = useCallback(async () => {
    try {
      const r = await apiRequest("/api/boost/info");
      setInfo(r);
      const lvl = Number(r?.server?.level) || 0;
      document.documentElement.dataset.boostLevel = String(lvl);
      if (isManagerOrAdmin) {
        apiRequest("/api/adminx/boost/count").then((c) => setPendingAdmin(Number(c?.pending) || 0)).catch(() => {});
      } else {
        setPendingAdmin(0);
      }
    } catch {}
  }, [isManagerOrAdmin]);

  useEffect(() => {
    load();
    const id = window.setInterval(() => !document.hidden && load(), 35000);
    const onOpenBoost = () => setBoostModalOpen(true);
    window.addEventListener("6a7-open-boost", onOpenBoost);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("6a7-open-boost", onOpenBoost);
    };
  }, [load, user?.id]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !wrapRef.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const votePoll = async (idx) => {
    if (!user) {
      setOpen(false);
      onOpenAuth?.("login");
      showToast("Đăng nhập để bình chọn nhé!");
      return;
    }
    setVoting(true);
    try {
      await apiRequest("/api/boost/poll-vote", { method: "POST", body: { option: idx } });
      showToast("🗳️ Đã ghi nhận bình chọn của bạn!", { type: "success" });
      await load();
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setVoting(false);
    }
  };

  if (!info) return null;
  const sv = info.server || { count: 0, level: 0, next: null };
  const banner = info.banner;
  const poll = info.poll;
  const me = info.me;

  return (
    <>
      {banner && !bannerDismissed && (
        <div className={`sb-banner is-${banner.style || "info"}`} role="status">
          <div className="sb-banner-in">
            <span aria-hidden="true">{banner.icon || "📢"}</span>
            <span>{banner.text}</span>
            {banner.linkText && banner.linkHref && (
              <a
                href={banner.linkHref}
                className="sb-banner-cta"
                onClick={(e) => {
                  if (banner.linkHref.startsWith("/")) {
                    e.preventDefault();
                    navigate(banner.linkHref);
                  }
                }}
              >
                {banner.linkText} →
              </a>
            )}
          </div>
          <button type="button" className="sb-banner-x" aria-label="Đóng thông báo" onClick={() => setBannerDismissed(true)}>✕</button>
        </div>
      )}

      <div className={`sb-island${open ? " is-open" : ""}`} ref={wrapRef}>
        <button
          type="button"
          className={`sb-island-pill${pendingAdmin > 0 ? " has-alert" : ""}${sv.count >= 20 ? " is-gold" : ""}`}
          aria-expanded={open}
          aria-label={L("Mở bảng trạng thái Server Boost & Coin", "Open Server Boost & Coin Island")}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="sb-dot" aria-hidden="true" />
          <span className="sb-seg">
            {sv.count >= 20 ? "👑" : "⚡"} <b>{sv.count}</b> <small>Boost · Lv.{sv.level}</small>
          </span>
          {me && (
            <span className="sb-seg is-coin">
              🪙 <b>{me.coins}</b>
            </span>
          )}
          {me && me.maxStreak >= 3 && (
            <span className="sb-seg is-streak">
              🔥 <b>{me.maxStreak}</b>
            </span>
          )}
          {info.coinMult > 1 && <span className="sb-seg is-x2">X2 COIN</span>}
          {pendingAdmin > 0 && <span className="sb-seg is-alert">💰 {pendingAdmin} chờ duyệt</span>}
          {poll && <span className="sb-seg is-poll">🗳️ Poll</span>}
        </button>

        {open && (
          <div className="sb-island-panel" role="dialog" aria-label="Dynamic Island 6A7">
            <div className="sb-ip-head">
              <div>
                <strong>{sv.count >= 20 ? "👑" : "⚡"} Server Boost 6A7 · Cấp {sv.level}/10</strong>
                <small>{sv.next ? `Còn ${sv.next.at - sv.count} boost mở “${sv.next.title}”` : "Đã mở khóa tất cả đặc quyền!"}</small>
              </div>
              <button type="button" className="sb-ip-x" onClick={() => setOpen(false)} aria-label="Đóng">✕</button>
            </div>

            <div className="sb-bm-bar">
              <i style={{ width: `${Math.max(6, Math.min(100, Math.round((sv.count / Math.max(1, sv.next ? sv.next.at : Math.max(sv.count, 20))) * 100)))}%` }} />
            </div>

            <div className="sb-ip-grid">
              <button
                type="button"
                className="sb-ip-tile is-boost"
                onClick={() => {
                  setOpen(false);
                  if (user) navigate("/dashboard?tab=boost");
                  else setBoostModalOpen(true);
                }}
              >
                <span>⚡</span>
                <strong>Boost Server</strong>
                <small>5.000đ · ZaloPay / Tiền mặt</small>
              </button>
              <button
                type="button"
                className="sb-ip-tile is-coin"
                onClick={() => {
                  setOpen(false);
                  if (user) navigate("/dashboard?tab=boost");
                  else {
                    onOpenAuth?.("login");
                    showToast("Đăng nhập để làm nhiệm vụ kiếm Coin (100 Coin = 1 Boost)!");
                  }
                }}
              >
                <span>🪙</span>
                <strong>{me ? `${me.coins} Coin` : "Kiếm Coin"}</strong>
                <small>100 Coin = 1 Boost</small>
              </button>
              <button
                type="button"
                className="sb-ip-tile is-streak"
                onClick={() => {
                  setOpen(false);
                  navigate("/chat");
                }}
              >
                <span>🔥</span>
                <strong>{me?.activeStreaks ? `${me.activeStreaks} Chuỗi` : "Chuỗi bạn bè"}</strong>
                <small>Chat 3 ngày có 🔥</small>
              </button>
              {isManagerOrAdmin && (
                <button
                  type="button"
                  className="sb-ip-tile is-admin"
                  onClick={() => {
                    setOpen(false);
                    navigate("/admin?tab=boost");
                  }}
                >
                  <span>🛡️</span>
                  <strong>Duyệt Boost{pendingAdmin > 0 ? ` (${pendingAdmin})` : ""}</strong>
                  <small>Admin Command Center</small>
                </button>
              )}
            </div>

            {poll && (
              <div className="sb-ip-poll">
                <p className="sb-ip-poll-q">🗳️ {poll.question}</p>
                <div className="sb-ip-poll-opts">
                  {poll.options.map((opt, idx) => {
                    const cnt = poll.counts[idx] || 0;
                    const pct = poll.totalVotes ? Math.round((cnt / poll.totalVotes) * 100) : 0;
                    const picked = poll.myVote === idx;
                    return (
                      <button key={idx} type="button" className={`sb-poll-opt${picked ? " is-picked" : ""}`} disabled={voting} onClick={() => votePoll(idx)}>
                        <span className="sb-poll-fill" style={{ width: `${pct}%` }} aria-hidden="true" />
                        <span className="sb-poll-txt">{picked ? "✅ " : ""}{opt}</span>
                        <small>{pct}% ({cnt})</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <PublicBoostModal open={boostModalOpen} onClose={() => setBoostModalOpen(false)} info={info} user={user} onOpenAuth={onOpenAuth} />
    </>
  );
}
