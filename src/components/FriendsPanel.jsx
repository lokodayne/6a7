import React, { useMemo, useState } from "react";
import { LookAvatar, LookName } from "../ui/cosmetics";
import { daysUntilDelete, presenceLine } from "../lib/lastSeen";
import "../styles/island.css";

/* Chat sidebar → "Bạn bè" tab: add friends, answer requests, see who is online and for how long
   the others have been away, and make a group by ticking friends (no typing usernames).
   Buttons are styled after animal-island-ui (MIT, https://github.com/guokaigdg/animal-island-ui). */

function StreakBadge({ s }) {
  if (!s) return null;
  if (s.visible) return <span className={`fp-streak${s.atRisk ? " is-risk" : ""}`} title={s.atRisk ? "Hôm nay là ngày cuối để giữ chuỗi! Cả hai cùng nhắn nhé." : `Chuỗi ${s.count} ngày${s.doneToday ? " (hôm nay đã đủ)" : ""}`}>🔥{s.count}{s.atRisk ? "⚠️" : ""}</span>;
  if (s.warming || (s.count > 0 && s.count < 3)) return <span className="fp-streak is-warm" title={`Đang tạo chuỗi ${s.count}/3 ngày — nhắn đủ 3 ngày để mở chuỗi lửa 🔥!`}>✨{s.count}/3</span>;
  if (s.lost) return <span className="fp-streak is-lost" title="Chuỗi đã mất vì quá 2 ngày không trả lời">💔</span>;
  return null;
}

function PersonRow({ f, active, onPick, onUnfriend, streak }) {
  const u = f.user;
  const left = u.presence === "offline" ? daysUntilDelete(u.lastSeen) : null;
  return (
    <div className={`fp-row${active ? " is-active" : ""}`}>
      <button type="button" className="fp-row-main" onClick={() => onPick(f.dmChannel)}>
        <LookAvatar uid={u.id} name={u.displayName} color={u.avatarColor} size={32} presence={u.presence} deco={false} />
        <span className="fp-row-text">
          <LookName uid={u.id} className="fp-name">{u.displayName}</LookName><StreakBadge s={streak} />
          <small className={`fp-sub${left !== null ? " is-warn" : ""}`}>
            {left !== null ? `${presenceLine(u)} · còn ${left} ngày trước khi bị xóa` : presenceLine(u)}
          </small>
        </span>
      </button>
      <button type="button" className="fp-x" onClick={() => onUnfriend(f)} aria-label={`Hủy kết bạn với ${u.displayName}`} title="Hủy kết bạn">✕</button>
    </div>
  );
}

export default function FriendsPanel({ streaks = {}, friends, incoming, outgoing, groups, activeChannel, onPick, onAdd, onRespond, onUnfriend, onCreateGroup }) {
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState("");

  const { online, offline } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = friends.filter((f) => !needle || `${f.user.displayName} ${f.user.username}`.toLowerCase().includes(needle));
    return {
      online: list.filter((f) => f.user.presence !== "offline"),
      /* longest-absent last, so the people about to be deleted are at the bottom */
      offline: list.filter((f) => f.user.presence === "offline").sort((a, b) => (Number(b.user.lastSeen) || 0) - (Number(a.user.lastSeen) || 0))
    };
  }, [friends, q]);
  const onlineTotal = friends.filter((f) => f.user.presence !== "offline").length;

  const submitFriend = async (e) => {
    e.preventDefault();
    const u = name.trim().replace(/^@/, "");
    if (!u || busy) return;
    setBusy("add");
    if (await onAdd(u)) setName("");
    setBusy("");
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const submitGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim() || busy) return;
    setBusy("group");
    const usernames = friends.filter((f) => picked.includes(f.user.id)).map((f) => f.user.username);
    if (await onCreateGroup(groupName.trim(), usernames)) {
      setGroupName("");
      setPicked([]);
      setGroupOpen(false);
    }
    setBusy("");
  };

  return (
    <div className="fp">
      <form className="fp-add" onSubmit={submitFriend}>
        <label className="fp-label" htmlFor="fp-add-input">Thêm bạn bằng username</label>
        <div className="fp-add-row">
          <input id="fp-add-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="ví dụ: minhanh (không cần @)" autoComplete="off" autoCapitalize="none" maxLength={40} />
          <button type="submit" className="ai-btn" disabled={!name.trim() || busy === "add"}>{busy === "add" ? "Đang gửi…" : "Gửi lời mời"}</button>
        </div>
      </form>

      {incoming.length > 0 && (
        <section className="fp-sec" aria-label="Lời mời kết bạn">
          <p className="cx-cat">Lời mời kết bạn ({incoming.length})</p>
          {incoming.map((r) => (
            <div key={r.requestId} className="fp-req">
              <LookAvatar uid={r.user.id} name={r.user.displayName} color={r.user.avatarColor} size={30} deco={false} />
              <span className="fp-req-name"><strong>{r.user.displayName}</strong><small>@{r.user.username}</small></span>
              <button type="button" className="ai-btn is-sm" onClick={() => onRespond(r.requestId, "accept")}>Chấp nhận</button>
              <button type="button" className="ai-btn is-sm is-ghost" onClick={() => onRespond(r.requestId, "decline")}>Từ chối</button>
            </div>
          ))}
        </section>
      )}
      {outgoing.length > 0 && <p className="fp-pending">Đang chờ họ chấp nhận: {outgoing.map((o) => `@${o.user.username}`).join(", ")}</p>}

      <section className="fp-sec" aria-label="Bạn bè">
        <p className="cx-cat">Bạn bè · {onlineTotal}/{friends.length} đang online</p>
        {friends.length > 4 && (
          <input className="fp-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trong danh sách bạn" aria-label="Tìm bạn bè" />
        )}
        {friends.length === 0 && <p className="fp-empty">Chưa có bạn nào. Nhập username của bạn cùng lớp ở ô phía trên rồi bấm “Gửi lời mời”.</p>}
        {friends.length > 0 && online.length + offline.length === 0 && <p className="fp-empty">Không có bạn nào tên “{q}”.</p>}
        {online.length > 0 && <p className="fp-group-title">Đang online · {online.length}</p>}
        {online.map((f) => <PersonRow key={f.dmChannel} f={f} active={activeChannel === f.dmChannel} onPick={onPick} onUnfriend={onUnfriend} streak={streaks[f.user.id]} />)}
        {offline.length > 0 && <p className="fp-group-title">Ngoại tuyến · {offline.length}</p>}
        {offline.map((f) => <PersonRow key={f.dmChannel} f={f} active={activeChannel === f.dmChannel} onPick={onPick} onUnfriend={onUnfriend} streak={streaks[f.user.id]} />)}
        {friends.length > 0 && <p className="fp-note">Tài khoản không truy cập quá 90 ngày sẽ bị xóa tự động.</p>}
      </section>

      <section className="fp-sec" aria-label="Nhóm riêng">
        <p className="cx-cat">Nhóm riêng · {groups.length}</p>
        {groups.length === 0 && <p className="fp-empty">Chưa có nhóm nào. Bấm “Tạo nhóm”, đặt tên và tick những bạn muốn mời.</p>}
        {groups.map((g) => (
          <button key={g.channelId} type="button" className={`cx-ch${activeChannel === g.channelId ? " is-active" : ""}`} onClick={() => onPick(g.channelId)}>
            <span className="cx-ch-ico">👥</span>
            <span className="cx-ch-name">{g.name}</span>
            <small className="fp-count">{g.members.length}</small>
          </button>
        ))}
        {!groupOpen ? (
          <button type="button" className="ai-btn is-block is-ghost" onClick={() => setGroupOpen(true)} disabled={friends.length === 0} title={friends.length === 0 ? "Kết bạn trước để mời vào nhóm" : undefined}>
            + Tạo nhóm
          </button>
        ) : (
          <form className="fp-group-form" onSubmit={submitGroup}>
            <label className="fp-label" htmlFor="fp-group-name">Tên nhóm</label>
            <input id="fp-group-name" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="ví dụ: Nhóm làm bài tập" maxLength={48} autoFocus />
            <p className="fp-label">Mời bạn bè ({picked.length} đã chọn)</p>
            <div className="fp-pick" role="group" aria-label="Chọn thành viên">
              {friends.map((f) => (
                <label key={f.user.id} className={`fp-chip${picked.includes(f.user.id) ? " is-on" : ""}`}>
                  <input type="checkbox" checked={picked.includes(f.user.id)} onChange={() => toggle(f.user.id)} />
                  <span>{f.user.displayName}</span>
                </label>
              ))}
            </div>
            <div className="fp-actions">
              <button type="submit" className="ai-btn" disabled={!groupName.trim() || busy === "group"}>{busy === "group" ? "Đang tạo…" : "Tạo nhóm"}</button>
              <button type="button" className="ai-btn is-ghost" onClick={() => setGroupOpen(false)}>Hủy</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
