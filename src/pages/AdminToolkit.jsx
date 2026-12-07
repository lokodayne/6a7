import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";
import { Button, Skeleton, useConfirm } from "../ui/primitives";
import "../styles/boost.css";

/* Kho 1001 Công cụ Quản trị 6A7:
   1. Banner Thông báo Toàn Trang (Global Top Banner)
   2. Quản lý & Khôi phục Chuỗi Bạn Bè TikTok (Streaks)
   3. Máy Tạo Giftcode Coin & Boost
   4. Kinh tế Lớp: Sự kiện X2 Coin & Airdrop Toàn Lớp
   5. Bình chọn Nhanh Toàn Lớp (Live Class Poll)
   6. Kiểm duyệt Hàng loạt, Dọn dẹp DB & Ping Tốc độ Supabase
   7. Liên kết & Mã QR Nhanh cho Lớp */

const SHORTCUTS = [
  ["/", "Trang chủ 6A7"],
  ["/memories", "Kho Kỷ niệm"],
  ["/members", "Danh sách Thành viên"],
  ["/chat", "Chat 6A7 Fullscreen"],
  ["/dashboard?tab=boost", "Boost Server & Kho Coin"],
  ["/guestbook", "Lưu bút 6A7"]
];

export default function AdminToolkit() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [pingRes, setPingRes] = useState(null);

  const [banner, setBanner] = useState({ on: false, style: "info", icon: "📢", text: "", linkText: "", linkHref: "" });
  const [poll, setPoll] = useState({ on: false, question: "", optionsText: "Đi ăn vặt cuối tuần\nChơi Boardgame trên lớp\nChụp ảnh kỷ niệm sân trường" });
  const [gift, setGift] = useState({ code: "6A7VANDON", coins: 50, boosts: 0, maxUses: 40 });
  const [airdrop, setAirdrop] = useState({ amount: 25, reason: "Quà tặng cả lớp 6A7 🎉" });
  const [streakForm, setStreakForm] = useState({ a: "", b: "", count: 3 });

  const load = useCallback(async () => {
    try {
      const r = await apiRequest("/api/adminx/toolkit");
      setData(r);
      setBanner((prev) => (prev._loaded ? prev : { ...r.banner, _loaded: true }));
      if (r.poll && r.poll.question) {
        setPoll((prev) =>
          prev._loaded
            ? prev
            : { on: Boolean(r.poll.on), question: r.poll.question || "", optionsText: (r.poll.options || []).join("\n"), _loaded: true }
        );
      }
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const run = async (key, fn, okMsg) => {
    setBusy(key);
    try {
      const r = await fn();
      if (okMsg) showToast(typeof okMsg === "function" ? okMsg(r) : okMsg, { type: "success" });
      await load();
      return r;
    } catch (e) {
      showToast(e.message, { type: "error" });
      return null;
    } finally {
      setBusy("");
    }
  };

  const match = (keywords) => !q.trim() || keywords.toLowerCase().includes(q.trim().toLowerCase());

  if (!data) {
    return (
      <div className="ctl-grid">
        <Skeleton h={180} r={20} />
        <Skeleton h={180} r={20} />
        <Skeleton h={180} r={20} />
      </div>
    );
  }

  return (
    <div className="ctl">
      <div className="acx-stats ctl-stats">
        {[
          ["⚡", "Server Boost", data.counts.boosts],
          ["🔥", "Chuỗi đang cháy", data.counts.activeStreaks],
          ["🎁", "Giftcode đang mở", data.counts.giftcodes],
          ["⏳", "Kỷ niệm chờ duyệt", data.counts.pendingMemories],
          ["✍️", "Lưu bút chờ duyệt", data.counts.pendingGuestbook],
          ["🚀", `DB (${data.engine})`, `${data.latencyMs}ms`]
        ].map(([ic, label, val]) => (
          <div key={label} className="acx-stat is-static">
            <span aria-hidden="true">{ic}</span>
            <b>{val}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>

      <div className="ui-card" style={{ marginBottom: 14 }}>
        <input
          type="search"
          className="ui-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="🔍 Tìm nhanh trong kho công cụ Admin (banner, chuỗi, streak, giftcode, airdrop, x2, poll, ping, duyệt hàng loạt, qr)..."
          aria-label="Tìm công cụ admin"
        />
      </div>

      <div className="ctl-grid">
        {/* 1. Global Top Banner */}
        {match("banner thong bao toan trang header thanh") && (
          <section className="ui-card ctl-card">
            <h3>📣 Banner Thông Báo Toàn Trang</h3>
            <p className="ui-muted ctl-note">Hiển thị thanh thông báo nổi bật trên Dynamic Island toàn website cho mọi thành viên.</p>
            <div className="ctl-form">
              <label className="ctl-check">
                <input type="checkbox" checked={Boolean(banner.on)} onChange={(e) => setBanner({ ...banner, on: e.target.checked })} />
                Bật banner toàn web
              </label>
              <div className="ctl-form is-row">
                <select className="ui-input" value={banner.style || "info"} onChange={(e) => setBanner({ ...banner, style: e.target.value })} aria-label="Màu banner">
                  <option value="info">💙 Xanh lớp 6A7</option>
                  <option value="celebrate">🎉 Lễ hội / Chúc mừng</option>
                  <option value="boost">⚡ Sự kiện Boost</option>
                  <option value="warn">⚠️ Nhắc nhở quan trọng</option>
                </select>
                <input className="ui-input" style={{ maxWidth: 90 }} value={banner.icon || ""} maxLength={6} onChange={(e) => setBanner({ ...banner, icon: e.target.value })} placeholder="📢" aria-label="Icon" />
              </div>
              <input className="ui-input" maxLength={200} value={banner.text || ""} onChange={(e) => setBanner({ ...banner, text: e.target.value })} placeholder="Nội dung banner (VD: Chúc mừng 6A7 đạt Cấp 2 Boost ⚡)" />
              <div className="ctl-form is-row">
                <input className="ui-input" maxLength={40} value={banner.linkText || ""} onChange={(e) => setBanner({ ...banner, linkText: e.target.value })} placeholder="Chữ nút (VD: Xem ngay)" />
                <input className="ui-input" maxLength={140} value={banner.linkHref || ""} onChange={(e) => setBanner({ ...banner, linkHref: e.target.value })} placeholder="Đường dẫn (VD: /dashboard?tab=boost)" />
              </div>
              <Button loading={busy === "banner"} onClick={() => run("banner", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "banner", ...banner } }), "Đã lưu Banner toàn trang!")}>
                💾 Lưu Banner
              </Button>
            </div>
          </section>
        )}

        {/* 2. TikTok Streak Manager */}
        {match("chuoi streak tiktok ban be khoi phuc lua") && (
          <section className="ui-card ctl-card">
            <h3>🔥 Quản Lý &amp; Khôi Phục Chuỗi (TikTok Streaks)</h3>
            <p className="ui-muted ctl-note">Xem mọi chuỗi bạn bè trên server, khôi phục chuỗi bị mất hoặc thưởng số ngày chuỗi cho cặp bạn thân.</p>
            <form
              className="ctl-form"
              onSubmit={(e) => {
                e.preventDefault();
                run("streak", () => apiRequest("/api/adminx/streaks/set", { method: "POST", body: streakForm }), () => `🔥 Đã đặt chuỗi ${streakForm.count} ngày!`);
              }}
            >
              <div className="ctl-form is-row">
                <input className="ui-input" placeholder="Username 1 (VD: 6a7)" value={streakForm.a} onChange={(e) => setStreakForm({ ...streakForm, a: e.target.value })} required />
                <input className="ui-input" placeholder="Username 2 (VD: 000)" value={streakForm.b} onChange={(e) => setStreakForm({ ...streakForm, b: e.target.value })} required />
              </div>
              <div className="ctl-form is-row">
                <input className="ui-input" type="number" min={0} max={9999} value={streakForm.count} onChange={(e) => setStreakForm({ ...streakForm, count: Number(e.target.value) })} aria-label="Số ngày chuỗi" />
                <Button type="submit" loading={busy === "streak"}>🔥 Đặt / Khôi phục chuỗi</Button>
              </div>
            </form>
            {data.streaks?.length > 0 ? (
              <ul className="ab-list" style={{ marginTop: 12 }}>
                {data.streaks.slice(0, 12).map((s) => (
                  <li key={s.id} className="ab-row">
                    <div>
                      <strong>{s.nameA}</strong> ↔ <strong>{s.nameB}</strong>
                      <br />
                      <small className="ui-muted">
                        {s.visible ? `🔥 ${s.count} ngày` : s.count > 0 ? `✨ ${s.count}/3 ngày` : "💔 Đã mất"} · Kỷ lục: {s.best} ngày{s.atRisk ? " · ⚠️ Sắp mất" : ""}
                      </small>
                    </div>
                    <Button
                      size="sm"
                      variant="soft"
                      loading={busy === `res:${s.id}`}
                      onClick={() => run(`res:${s.id}`, () => apiRequest("/api/adminx/streaks/set", { method: "POST", body: { a: s.a, b: s.b, count: Math.max(3, s.best || 3) } }), `Đã khôi phục chuỗi ${Math.max(3, s.best || 3)} ngày!`)}
                    >
                      🔄 Khôi phục ({Math.max(3, s.best || 3)}d)
                    </Button>
                  </li>
                ))}
              </ul>
            ) : <p className="ui-muted" style={{ marginTop: 10 }}>Chưa có cặp bạn bè nào tạo chuỗi.</p>}
          </section>
        )}

        {/* 3. Giftcode Factory */}
        {match("giftcode ma qua tang coin boost") && (
          <section className="ui-card ctl-card">
            <h3>🎁 Máy Tạo Giftcode Coin &amp; Boost</h3>
            <p className="ui-muted ctl-note">Tạo mã đổi quà để học sinh nhập trong tab <b>Boost &amp; Coin</b> (mỗi tài khoản nhập 1 lần).</p>
            <form
              className="ctl-form"
              onSubmit={(e) => {
                e.preventDefault();
                run("gift", () => apiRequest("/api/adminx/giftcodes", { method: "POST", body: gift }), (r) => `🎁 Đã tạo mã ${r.item.code}!`);
              }}
            >
              <input className="ui-input" placeholder="Mã (VD: 6A7VANDON)" value={gift.code} maxLength={32} onChange={(e) => setGift({ ...gift, code: e.target.value.toUpperCase() })} required />
              <div className="ctl-form is-row">
                <input className="ui-input" type="number" min={0} max={50000} value={gift.coins} onChange={(e) => setGift({ ...gift, coins: Number(e.target.value) })} placeholder="Số Coin" aria-label="Thưởng Coin" />
                <input className="ui-input" type="number" min={0} max={50} value={gift.boosts} onChange={(e) => setGift({ ...gift, boosts: Number(e.target.value) })} placeholder="Số Boost" aria-label="Thưởng Boost" />
                <input className="ui-input" type="number" min={0} max={1000} value={gift.maxUses} onChange={(e) => setGift({ ...gift, maxUses: Number(e.target.value) })} placeholder="Lượt tối đa" aria-label="Lượt tối đa" />
              </div>
              <Button type="submit" loading={busy === "gift"}>✨ Tạo Giftcode</Button>
            </form>
            {data.giftcodes?.length > 0 && (
              <ul className="ab-list" style={{ marginTop: 12 }}>
                {data.giftcodes.map((g) => (
                  <li key={g.code || g.id} className="ab-row">
                    <div>
                      <strong>{g.code || g.id}</strong> · {g.coins ? `+${g.coins} 🪙` : ""} {g.boosts ? `+${g.boosts} ⚡` : ""}
                      <br />
                      <small className="ui-muted">Đã dùng: {(g.usedBy || []).length}{g.maxUses ? `/${g.maxUses}` : " (không giới hạn)"}</small>
                    </div>
                    <div className="ab-btns">
                      <Button size="sm" variant="soft" onClick={() => navigator.clipboard?.writeText(g.code || g.id).then(() => showToast(`📋 Đã copy mã ${g.code || g.id}`))}>📋</Button>
                      <Button size="sm" variant="danger" loading={busy === `del:${g.code || g.id}`} onClick={() => run(`del:${g.code || g.id}`, () => apiRequest(`/api/adminx/giftcodes?code=${encodeURIComponent(g.code || g.id)}`, { method: "DELETE" }), "Đã xóa giftcode.")}>🗑️</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* 4. Economy: X2 Coin Event & Airdrop All */}
        {match("coin x2 airdrop tang toan lop kinh te") && (
          <section className="ui-card ctl-card">
            <h3>🪙 Kinh Tế Lớp: X2 Coin &amp; Airdrop Toàn Lớp</h3>
            <p className="ui-muted ctl-note">Nhân đôi phần thưởng Coin từ mọi nhiệm vụ hàng ngày hoặc phát quà Coin cho toàn bộ tài khoản 6A7.</p>
            <div className="ctl-form" style={{ marginBottom: 14 }}>
              <Button
                variant={data.coinMult?.mult === 2 ? "danger" : "primary"}
                loading={busy === "x2"}
                onClick={() => run("x2", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "coin-mult", mult: data.coinMult?.mult === 2 ? 1 : 2 } }), (r) => r.coinMult.mult === 2 ? "🔥 Đã BẬT sự kiện X2 Coin nhiệm vụ!" : "Đã tắt sự kiện X2 Coin.")}
              >
                {data.coinMult?.mult === 2 ? "⏹️ Tắt sự kiện X2 Coin (Đang BẬT)" : "🔥 Bật sự kiện X2 Coin nhiệm vụ"}
              </Button>
            </div>
            <form
              className="ctl-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!(await confirm({ title: `Airdrop +${airdrop.amount} Coin cho cả lớp?`, text: `Tất cả ${data.counts.users} tài khoản đều sẽ nhận thêm ${airdrop.amount} coin ngay lập tức.`, confirmLabel: "Phát quà ngay" }))) return;
                run("airdrop", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "airdrop-coins", ...airdrop } }), (r) => `🎉 Đã Airdrop +${r.amount} coin cho ${r.count} tài khoản!`);
              }}
            >
              <strong style={{ fontSize: "0.9rem" }}>🎉 Airdrop Coin cho toàn bộ tài khoản ({data.counts.users})</strong>
              <input className="ui-input" type="number" min={1} max={5000} value={airdrop.amount} onChange={(e) => setAirdrop({ ...airdrop, amount: Number(e.target.value) })} aria-label="Số coin airdrop" />
              <input className="ui-input" maxLength={80} value={airdrop.reason} onChange={(e) => setAirdrop({ ...airdrop, reason: e.target.value })} placeholder="Lý do tặng quà" />
              <Button type="submit" variant="soft" loading={busy === "airdrop"}>🎁 Airdrop toàn lớp</Button>
            </form>
          </section>
        )}

        {/* 5. Live Class Quick Poll */}
        {match("binh chon poll khao sat lop") && (
          <section className="ui-card ctl-card">
            <h3>🗳️ Bình Chọn Nhanh Toàn Lớp (Live Poll)</h3>
            <p className="ui-muted ctl-note">Mở bình chọn trực tiếp ngay trong Dynamic Status Island để cả lớp bỏ phiếu 1 chạm.</p>
            <div className="ctl-form">
              <label className="ctl-check">
                <input type="checkbox" checked={Boolean(poll.on)} onChange={(e) => setPoll({ ...poll, on: e.target.checked })} />
                Đang mở bình chọn
              </label>
              <input className="ui-input" maxLength={160} value={poll.question} onChange={(e) => setPoll({ ...poll, question: e.target.value })} placeholder="Câu hỏi bình chọn (VD: Cuối tuần đi đâu?)" />
              <textarea className="ui-input" rows={4} value={poll.optionsText} onChange={(e) => setPoll({ ...poll, optionsText: e.target.value })} placeholder="Mỗi dòng 1 lựa chọn (tối đa 6)" />
              <div className="ctl-form is-row">
                <Button
                  loading={busy === "poll"}
                  onClick={() => run("poll", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "live-poll", on: poll.on, question: poll.question, options: poll.optionsText.split("\n") } }), "🗳️ Đã cập nhật Bình chọn nhanh!")}
                >
                  💾 Lưu Bình chọn
                </Button>
                <Button
                  variant="soft"
                  loading={busy === "poll-rst"}
                  onClick={() => run("poll-rst", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "live-poll", on: poll.on, question: poll.question, options: poll.optionsText.split("\n"), resetVotes: true } }), "Đã đặt lại phiếu bầu về 0.")}
                >
                  🔄 Xóa phiếu cũ
                </Button>
              </div>
              {data.poll?.question && (
                <small className="ui-muted">Tổng phiếu hiện tại: <b>{Object.keys(data.poll.votes || {}).length}</b> lượt bầu.</small>
              )}
            </div>
          </section>
        )}

        {/* 6. 1-Click Bulk Ops & Supabase Latency Ping */}
        {match("duyet hang loat don dep db ping supabase toc do bao tri") && (
          <section className="ui-card ctl-card">
            <h3>🧹 Kiểm Duyệt Hàng Loạt &amp; Sức Khỏe Database</h3>
            <p className="ui-muted ctl-note">Thao tác nhanh 1 chạm: duyệt toàn bộ nội dung đang chờ, dọn bản ghi OTP/giới hạn cũ và đo tốc độ phản hồi thực tế của Supabase.</p>
            <div className="ctl-form">
              <Button
                loading={busy === "approve-all"}
                disabled={data.counts.pendingMemories + data.counts.pendingGuestbook === 0}
                onClick={async () => {
                  if (!(await confirm({ title: "Duyệt toàn bộ nội dung đang chờ?", text: `Sẽ công khai ${data.counts.pendingMemories} kỷ niệm và ${data.counts.pendingGuestbook} lưu bút ngay.`, confirmLabel: "Duyệt tất cả" }))) return;
                  run("approve-all", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "approve-all-pending" } }), (r) => `✅ Đã duyệt ${r.approved} mục!`);
                }}
              >
                ✅ Duyệt tất cả đang chờ ({data.counts.pendingMemories + data.counts.pendingGuestbook})
              </Button>
              <Button
                variant="soft"
                loading={busy === "cleanup"}
                onClick={() => run("cleanup", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "cleanup-expired" } }), (r) => `🧹 Đã dọn ${r.cleaned} bản ghi tạm hết hạn!`)}
              >
                🧹 Dọn sạch OTP / Rate-limit hết hạn
              </Button>
              <Button
                variant="secondary"
                loading={busy === "ping"}
                onClick={async () => {
                  const r = await run("ping", () => apiRequest("/api/adminx/toolkit", { method: "POST", body: { action: "ping-db" } }));
                  if (r) setPingRes(r);
                }}
              >
                🚀 Đo tốc độ Database ({data.engine})
              </Button>
              {pingRes && (
                <p className="ui-note" style={{ margin: 0 }}>
                  ✅ Engine: <b>{pingRes.engine}</b> · Phản hồi: <b>{pingRes.latencyMs}ms</b> · {pingRes.users} tài khoản hoạt động.
                </p>
              )}
            </div>
          </section>
        )}

        {/* 7. Quick Share Links */}
        {match("qr link chia se nhanh lop") && (
          <section className="ui-card ctl-card">
            <h3>🔗 Chia Sẻ Nhanh Đường Dẫn Lớp 6A7</h3>
            <p className="ui-muted ctl-note">Copy nhanh link gửi vào nhóm lớp Zalo/Messenger chỉ với 1 bấm.</p>
            <ul className="ab-list">
              {SHORTCUTS.map(([path, label]) => {
                const full = `${window.location.origin}${path}`;
                return (
                  <li key={path} className="ab-row">
                    <div>
                      <strong>{label}</strong>
                      <br />
                      <small className="ui-muted">{path}</small>
                    </div>
                    <Button size="sm" variant="soft" onClick={() => navigator.clipboard?.writeText(full).then(() => showToast(`📋 Đã copy: ${full}`))}>
                      📋 Copy
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
