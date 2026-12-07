import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../lib/api";
import "../../styles/serverboost.css";

/* Server info + Boost button shown at the top of the class server in chat */
export default function ServerBoostCard({ members, online, onBoost, onInfo }) {
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => {
    apiRequest("/api/boost/info").then((r) => { setInfo(r); onInfo?.(r); }).catch(() => {});
  }, [onInfo]);
  useEffect(() => { load(); }, [load]);

  if (!info) return null;
  const sv = info.server;
  const target = sv.next ? sv.next.at : sv.count || 1;
  const pct = Math.max(3, Math.min(100, Math.round((sv.count / target) * 100)));
  return (
    <section className="sbc" aria-label="Thông tin server">
      <div className="sbc-head">
        <b>⚡ {sv.count} Boost</b>
        <span>Cấp {sv.level}/{info.perks.length}</span>
      </div>
      <div className="sbc-bar" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={sv.count}><i style={{ width: `${pct}%` }} /></div>
      <small>{sv.next ? `Còn ${sv.next.at - sv.count} boost để mở “${sv.next.title}”` : "Đã mở hết đặc quyền 👑"}</small>
      <div className="sbc-acts">
        <button type="button" className="is-main" onClick={onBoost}>🚀 Boost server</button>
        <button type="button" aria-expanded={open} onClick={() => { setOpen((v) => !v); if (!open) load(); }}>ℹ️ Thông tin</button>
      </div>
      {open && (
        <div className="sbc-more">
          <p>👥 {members} thành viên · 🟢 {online} đang online</p>
          <p>💬 Tin nhắn tối đa {Number(info.textLimit || 1500).toLocaleString("vi-VN")} ký tự{info.me ? ` · Bạn đã boost ${info.me.boosts} lần` : ""}</p>
          <p>🎨 Boost 1 lần để mở toàn bộ tùy chỉnh hồ sơ.</p>
          <h5>Đặc quyền</h5>
          <ul>{info.perks.map((p) => <li key={p.id} className={p.unlocked ? "is-on" : ""}><span>{p.unlocked ? "✅" : "🔒"} {p.title}</span><b>{p.at}</b></li>)}</ul>
          {info.boosters.length > 0 && (
            <>
              <h5>Booster</h5>
              <ul>{info.boosters.slice(0, 5).map((x) => <li key={x.id}><span>{x.name}</span><b>⚡{x.count}</b></li>)}</ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
