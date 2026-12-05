import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { useSite } from "../app/SiteDataContext";
import { apiRequest } from "../lib/api";
import { v2 } from "../lib/media";
import { Avatar, Button, EmptyState, Field, Modal, Skeleton, timeAgo, useConfirm } from "../ui/primitives";

/* Account management: roles, chat mutes, account locks, password resets, renames, bulk actions */

const ROLE_META = {
  root: { vi: "Admin gốc", icon: "👑", cls: "is-admin" },
  admin: { vi: "Admin", icon: "⭐", cls: "is-admin" },
  dev: { vi: "Dev", icon: "💻", cls: "is-dev" },
  teacher: { vi: "Giáo viên", icon: "🎓", cls: "is-teacher" },
  staff: { vi: "Staff", icon: "🧑‍💼", cls: "is-staff" },
  mod: { vi: "QTV chat", icon: "🛡️", cls: "is-mod" },
  student: { vi: "Học sinh", icon: "📘", cls: "is-student" }
};
const LEVEL = { student: 0, mod: 1, staff: 2, teacher: 3, dev: 3, admin: 8, root: 9 };
const ROLE_ORDER = ["student", "mod", "staff", "teacher", "dev", "admin"];
const SORTS = [
  ["name", "Tên A→Z"],
  ["recent", "Hoạt động gần đây"],
  ["stars", "Nhiều ⭐ nhất"],
  ["messages", "Nhắn nhiều nhất"],
  ["new", "Mới tham gia"]
];
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();
const fmtUntil = (ms) => new Date(ms).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

function toCsv(rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

function BadWordsEditor({ open, onClose }) {
  const { showToast } = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setText("");
    apiRequest("/api/chat/badwords").then((r) => setText(r.words.join("\n"))).catch((e) => showToast(e.message, { type: "error" }));
  }, [open, showToast]);
  const save = async (reset) => {
    setBusy(true);
    try {
      const words = text.split(/[\n,]/).map((w) => w.trim()).filter(Boolean);
      const r = await apiRequest("/api/chat/badwords", { method: "POST", body: reset ? { reset: true } : { words } });
      setText(r.words.join("\n"));
      showToast(reset ? "Đã khôi phục danh sách mặc định." : `Đã lưu ${r.words.length} từ cấm.`, { type: "success" });
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title="🚫 Danh sách từ cấm trong chat" size="md">
      <p className="ui-muted" style={{ marginTop: 0 }}>Mỗi dòng một từ. Tin nhắn chứa các từ này tự động bị che thành ****, kể cả kiểu “d.u.m.e”, “duuume”.</p>
      <textarea className="ui-input acx-bw" rows={12} value={text} onChange={(e) => setText(e.target.value)} aria-label="Danh sách từ cấm" />
      <div className="ui-modal-actions">
        <Button variant="ghost" onClick={() => save(true)} loading={busy}>Khôi phục mặc định</Button>
        <Button onClick={() => save(false)} loading={busy}>Lưu</Button>
      </div>
    </Modal>
  );
}

/* one person's recent public messages (private DMs are never shown) */
function UserMessages({ user, onClose }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    if (!user) return;
    setList(null);
    apiRequest(`/api/adminx/user-messages?userId=${encodeURIComponent(user.id)}`).then((r) => setList(r.messages || [])).catch(() => setList([]));
  }, [user]);
  return (
    <Modal open={Boolean(user)} onClose={onClose} title={`📜 Tin nhắn gần đây · @${user?.username || ""}`}>
      <p className="ui-muted" style={{ marginTop: 0 }}>Chỉ gồm tin ở các kênh chung và nhóm. Tin nhắn riêng (DM) không bao giờ hiện ở đây.</p>
      {!list ? (
        <div className="acx-msgs">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} w="100%" h={44} r={10} />)}</div>
      ) : list.length ? (
        <ul className="acx-msgs">
          {list.map((m) => (
            <li key={m.id}>
              <small>{m.where} · {new Date(m.createdAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</small>
              <p>{m.text || (m.attachment ? `[${m.attachment === "image" ? "ảnh" : m.attachment === "audio" ? "ghi âm" : "tệp"}]` : "")}</p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="💬" title="Chưa có tin nhắn nào" />
      )}
    </Modal>
  );
}

function EditProfile({ user, onClose, onSaved }) {
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [badges, setBadges] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user) return;
    setName(user.displayName || "");
    setBadges((user.badges || []).join(", "));
  }, [user]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/adminx/profile", { method: "POST", body: { userId: user.id, displayName: name, badges: badges.split(",").map((b) => b.trim()).filter(Boolean) } });
      showToast("Đã cập nhật hồ sơ.", { type: "success" });
      onSaved();
      onClose();
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
    setBusy(false);
  };
  return (
    <Modal open={Boolean(user)} onClose={onClose} title={`✏️ Sửa hồ sơ @${user?.username || ""}`} size="sm">
      <form onSubmit={save} className="acx-form">
        <Field label="Tên hiển thị" id="acx-name"><input id="acx-name" className="ui-input" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Huy hiệu (cách nhau bằng dấu phẩy, tối đa 5)" id="acx-badges"><input id="acx-badges" className="ui-input" value={badges} onChange={(e) => setBadges(e.target.value)} /></Field>
        <div className="ui-modal-actions">
          <Button variant="ghost" type="button" onClick={onClose}>Hủy</Button>
          <Button type="submit" loading={busy}>Lưu</Button>
        </div>
      </form>
    </Modal>
  );
}

function LockDialog({ user, onClose, onDone }) {
  const { showToast } = useToast();
  const [hours, setHours] = useState(24);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setHours(24); setReason(""); }, [user]);
  const go = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/adminx/ban", { method: "POST", body: { userId: user.id, hours, reason } });
      showToast(`Đã khóa @${user.username}.`, { type: "success" });
      onDone();
      onClose();
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
    setBusy(false);
  };
  return (
    <Modal open={Boolean(user)} onClose={onClose} title={`🔒 Khóa tài khoản @${user?.username || ""}`} size="sm">
      <p className="ui-muted" style={{ marginTop: 0 }}>Người bị khóa không đăng nhập, nhắn tin hay đăng bài được cho tới khi hết hạn hoặc được mở khóa.</p>
      <div className="acx-pills" role="radiogroup" aria-label="Thời hạn khóa">
        {[[1, "1 giờ"], [24, "1 ngày"], [168, "7 ngày"], [720, "30 ngày"], [0, "Vĩnh viễn"]].map(([h, l]) => (
          <button key={h} type="button" role="radio" aria-checked={hours === h} className={hours === h ? "is-on" : ""} onClick={() => setHours(h)}>{l}</button>
        ))}
      </div>
      <Field label="Lý do (người bị khóa sẽ thấy)" id="acx-reason"><input id="acx-reason" className="ui-input" maxLength={140} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: chửi bậy trong chat" /></Field>
      <div className="ui-modal-actions">
        <Button variant="ghost" onClick={onClose}>Hủy</Button>
        <Button variant="danger" onClick={go} loading={busy}>Khóa tài khoản</Button>
      </div>
    </Modal>
  );
}

export default function AdminAccounts({ onOpenLegacyAdmin }) {
  const { lang } = useI18n();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const site = useSite();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("all");
  const [statusF, setStatusF] = useState("all");
  const [sort, setSort] = useState("name");
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState("");
  const [menu, setMenu] = useState("");
  const [editing, setEditing] = useState(null);
  const [locking, setLocking] = useState(null);
  const [newPw, setNewPw] = useState(null);
  const [bwOpen, setBwOpen] = useState(false);
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    try {
      const r = await apiRequest("/api/adminx/users");
      setData(r);
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => !e.target.closest?.(".acx-menu-wrap") && setMenu("");
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);

  const users = data?.users || [];
  const me = data?.me || {};
  const now = Date.now();
  const isOnline = (u) => u.presence === "online" || u.presence === "idle" || u.presence === "dnd";
  const stats = useMemo(() => ({
    all: users.length,
    teacher: users.filter((u) => u.roleKey === "teacher" || u.roleKey === "admin" || u.roleKey === "root").length,
    team: users.filter((u) => u.roleKey === "dev" || u.roleKey === "staff").length,
    mod: users.filter((u) => u.roleKey === "mod").length,
    student: users.filter((u) => u.roleKey === "student").length,
    online: users.filter(isOnline).length,
    muted: users.filter((u) => u.mutedUntil > now).length,
    banned: users.filter((u) => u.ban).length
  }), [users]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const f = fold(q.trim());
    let list = users.filter((u) => {
      if (f && !fold(`${u.displayName} ${u.username} ${(u.badges || []).join(" ")}`).includes(f)) return false;
      if (roleF !== "all" && !(roleF === "teacher" ? u.roleKey === "teacher" || u.roleKey === "admin" || u.roleKey === "root" : roleF === "team" ? u.roleKey === "dev" || u.roleKey === "staff" : u.roleKey === roleF)) return false;
      if (statusF === "online" && !isOnline(u)) return false;
      if (statusF === "muted" && !(u.mutedUntil > now)) return false;
      if (statusF === "banned" && !u.ban) return false;
      if (statusF === "quiet" && u.messages > 0) return false;
      return true;
    });
    const by = {
      name: (a, b) => String(a.displayName).localeCompare(String(b.displayName), "vi"),
      recent: (a, b) => (b.lastSeen || 0) - (a.lastSeen || 0),
      stars: (a, b) => (b.stars || 0) - (a.stars || 0),
      messages: (a, b) => (b.messages || 0) - (a.messages || 0),
      new: (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    }[sort];
    list = list.slice().sort(by);
    return list;
  }, [users, q, roleF, statusF, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  const myLevel = me.isRoot ? 9 : me.level ?? 3;
  const grantable = me.grantable || ROLE_ORDER.filter((r) => me.isRoot || LEVEL[r] < myLevel);
  const manageable = (u) => u.roleKey !== "root" && (me.isRoot || (LEVEL[u.roleKey] ?? 0) < myLevel);
  const run = async (id, fn, okMsg) => {
    setBusy(id);
    setMenu("");
    try {
      const r = await fn();
      if (okMsg) showToast(typeof okMsg === "function" ? okMsg(r) : okMsg, { type: "success" });
      await load();
      site.refreshLegacy?.();
      return r;
    } catch (e) {
      showToast(e.message, { type: "error" });
      return null;
    } finally {
      setBusy("");
    }
  };
  const setRole = (ids, role) =>
    run(ids.length === 1 ? ids[0] : "bulk", () => apiRequest("/api/adminx/role", { method: "POST", body: { userIds: ids, role } }), (r) =>
      `Đã đặt ${r.updated.length} tài khoản thành ${r.label}${r.skipped.length ? ` · bỏ qua ${r.skipped.length}` : ""}.`);
  const mute = (u, minutes) =>
    run(u.id, () => apiRequest("/api/chat/mute", { method: "POST", body: { userId: u.id, minutes } }), minutes ? `Đã cấm chat @${u.username}.` : `Đã bỏ cấm chat @${u.username}.`);
  const stars = (u, delta) => run(u.id, () => v2("/admin/user-role", { method: "PATCH", body: { userId: u.id, starDelta: delta } }), `${delta > 0 ? "+" : ""}${delta} ⭐ cho @${u.username}`);
  const unlock = (u) => run(u.id, () => apiRequest("/api/adminx/ban", { method: "POST", body: { userId: u.id, off: true } }), `Đã mở khóa @${u.username}.`);
  const purgeUser = async (u, minutes) => {
    if (!(await confirm({ title: `Xóa tin nhắn của @${u.username}?`, text: `Xóa ${minutes ? (minutes >= 1440 ? "các tin trong 24 giờ qua" : "các tin trong 1 giờ qua") : "toàn bộ tin gần đây"} ở kênh chung và nhóm. Không thể hoàn tác.`, danger: true, confirmLabel: "Xóa tin nhắn" }))) return;
    run(u.id, () => apiRequest("/api/adminx/purge-user", { method: "POST", body: { userId: u.id, minutes } }), (r) => `Đã xóa ${r.deleted} tin nhắn của @${u.username}.`);
  };
  const logoutAll = async (u) => {
    if (!(await confirm({ title: `Đăng xuất @${u.username} khỏi mọi thiết bị?`, text: "Người này sẽ phải đăng nhập lại (có hiệu lực trong vòng ~20 giây).", confirmLabel: "Đăng xuất" }))) return;
    run(u.id, () => apiRequest("/api/adminx/logout", { method: "POST", body: { userId: u.id } }), `Đã đăng xuất @${u.username} khỏi mọi thiết bị.`);
  };
  const verifyEmail = async (u) => {
    const what = u.security.pendingEmail || u.security.email ? "email" : "số điện thoại";
    const value = u.security.pendingEmail || u.security.email || u.security.pendingPhone;
    if (!(await confirm({ title: `Xác minh ${what} của @${u.username}?`, text: `Chỉ làm khi bạn chắc ${value} là ${what} thật của bạn ấy (ví dụ đã hỏi trực tiếp).`, confirmLabel: "Xác minh" }))) return;
    run(u.id, () => apiRequest("/api/adminx/verify-email", { method: "POST", body: { userId: u.id } }), `Đã xác minh ${what} của @${u.username}.`);
  };
  const reset2fa = async (u) => {
    if (!(await confirm({ title: `Tắt xác minh 2 bước của @${u.username}?`, text: "Dùng khi bạn ấy mất điện thoại và mã dự phòng. Mọi thiết bị của bạn ấy sẽ bị đăng xuất. Hãy chắc chắn đúng là chủ tài khoản yêu cầu.", danger: true, confirmLabel: "Tắt 2 bước" }))) return;
    run(u.id, () => apiRequest("/api/adminx/reset-2fa", { method: "POST", body: { userId: u.id } }), `Đã tắt xác minh 2 bước của @${u.username}.`);
  };
  /* bulk: run one action per selected account, report how many worked */
  const bulk = async (label, fn) => {
    const ids = [...sel];
    if (!(await confirm({ title: `${label} cho ${ids.length} tài khoản?`, confirmLabel: label }))) return;
    setBusy("bulk");
    let ok = 0;
    for (const id of ids) {
      try { await fn(id); ok += 1; } catch {}
    }
    setBusy("");
    setSel(new Set());
    showToast(`${label}: xong ${ok}/${ids.length} tài khoản.`, { type: ok ? "success" : "error" });
    load();
  };
  const resetPw = async (u) => {
    if (!(await confirm({ title: `Đặt lại mật khẩu @${u.username}?`, text: "Mật khẩu cũ sẽ không dùng được nữa. Mật khẩu mới chỉ hiện một lần.", confirmLabel: "Đặt lại" }))) return;
    const r = await run(u.id, () => apiRequest("/api/adminx/reset-password", { method: "POST", body: { userId: u.id } }));
    if (r?.password) setNewPw({ user: u, password: r.password });
  };
  const remove = async (u) => {
    if (!(await confirm({ title: `Xóa tài khoản @${u.username}?`, text: `${u.displayName} sẽ bị xóa vĩnh viễn cùng lời mời kết bạn. Không thể hoàn tác.`, danger: true, confirmLabel: "Xóa vĩnh viễn" }))) return;
    run(u.id, () => apiRequest(`/api/admin/users?id=${encodeURIComponent(u.id)}`, { method: "DELETE" }), `Đã xóa @${u.username}.`);
  };
  const exportCsv = () => {
    const rows = [["Tên", "Username", "Vai trò", "Sao", "Tin nhắn", "Hoạt động cuối", "Tham gia", "Cấm chat đến", "Khóa"]].concat(
      shown.map((u) => [u.displayName, u.username, ROLE_META[u.roleKey].vi, u.stars || 0, u.messages || 0, u.lastSeen ? new Date(u.lastSeen).toISOString() : "", u.createdAt || "", u.mutedUntil > now ? new Date(u.mutedUntil).toISOString() : "", u.ban ? (u.ban.until ? new Date(u.ban.until).toISOString() : "vĩnh viễn") : ""])
    );
    const blob = new Blob(["﻿" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tai-khoan-6a7-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selectable = shown.filter(manageable);
  const allSel = selectable.length > 0 && selectable.every((u) => sel.has(u.id));

  if (err) return <div className="ui-card"><EmptyState icon="⚠️" title="Không tải được danh sách tài khoản" text={err} action={<Button onClick={load}>Thử lại</Button>} /></div>;

  return (
    <div className="acx">
      <div className="acx-stats">
        {[
          ["all", "👥", "Tổng", stats.all],
          ["teacher", "🎓", "Giáo viên", stats.teacher],
          ["team", "💻", "Dev & Staff", stats.team],
          ["mod", "🛡️", "QTV chat", stats.mod],
          ["student", "📘", "Học sinh", stats.student],
          ["online", "🟢", "Đang online", stats.online],
          ["muted", "🔇", "Bị cấm chat", stats.muted],
          ["banned", "🔒", "Bị khóa", stats.banned]
        ].map(([k, ic, label, n]) => {
          const isRole = ["all", "teacher", "team", "mod", "student"].includes(k);
          const on = isRole ? roleF === k && statusF === "all" : statusF === k;
          return (
            <button key={k} type="button" className={`acx-stat${on ? " is-on" : ""}`} onClick={() => { if (isRole) { setRoleF(k); setStatusF("all"); } else { setStatusF(on ? "all" : k); } }}>
              <span aria-hidden="true">{ic}</span>
              <b>{data ? n : "–"}</b>
              <small>{label}</small>
            </button>
          );
        })}
      </div>

      <div className="ui-card acx-card">
        <div className="acx-tools">
          <input className="ui-input acx-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Tìm theo tên, username, huy hiệu…" aria-label="Tìm tài khoản" />
          <select className="ui-input acx-select" value={statusF} onChange={(e) => setStatusF(e.target.value)} aria-label="Lọc trạng thái">
            <option value="all">Mọi trạng thái</option>
            <option value="online">Đang online</option>
            <option value="muted">Bị cấm chat</option>
            <option value="banned">Bị khóa</option>
            <option value="quiet">Chưa nhắn tin</option>
          </select>
          <select className="ui-input acx-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <Button size="sm" variant="secondary" onClick={exportCsv} disabled={!shown.length}>⬇️ CSV</Button>
          <Button size="sm" variant="secondary" onClick={() => setBwOpen(true)}>🚫 Từ cấm</Button>
          <Button size="sm" variant="ghost" onClick={onOpenLegacyAdmin}>Công cụ cũ</Button>
        </div>

        {sel.size > 0 && (
          <div className="acx-bulk" role="toolbar" aria-label="Thao tác hàng loạt">
            <b>Đã chọn {sel.size}</b>
            <span>Đặt vai trò:</span>
            {grantable.map((r) => (
              <Button key={r} size="sm" variant="soft" loading={busy === "bulk"} onClick={() => setRole([...sel], r).then(() => setSel(new Set()))}>{ROLE_META[r].icon} {ROLE_META[r].vi}</Button>
            ))}
            <span>Thao tác:</span>
            <Button size="sm" variant="soft" loading={busy === "bulk"} onClick={() => bulk("Cấm chat 1 giờ", (id) => apiRequest("/api/chat/mute", { method: "POST", body: { userId: id, minutes: 60 } }))}>🔇 Cấm chat 1h</Button>
            <Button size="sm" variant="soft" loading={busy === "bulk"} onClick={() => bulk("Bỏ cấm chat", (id) => apiRequest("/api/chat/mute", { method: "POST", body: { userId: id, minutes: 0 } }))}>🔊 Bỏ cấm</Button>
            <Button size="sm" variant="soft" loading={busy === "bulk"} onClick={() => bulk("Khóa 1 ngày", (id) => apiRequest("/api/adminx/ban", { method: "POST", body: { userId: id, hours: 24, reason: "Khóa hàng loạt" } }))}>🔒 Khóa 1 ngày</Button>
            <Button size="sm" variant="soft" loading={busy === "bulk"} onClick={() => bulk("Mở khóa", (id) => apiRequest("/api/adminx/ban", { method: "POST", body: { userId: id, off: true } }))}>🔓 Mở khóa</Button>
            <Button size="sm" variant="soft" loading={busy === "bulk"} onClick={() => bulk("Tặng 5 ⭐", (id) => v2("/admin/user-role", { method: "PATCH", body: { userId: id, starDelta: 5 } }))}>⭐ +5</Button>
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Bỏ chọn</Button>
          </div>
        )}

        <div className="acx-head">
          <label className="acx-check">
            <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(selectable.map((u) => u.id)))} disabled={!selectable.length} />
            <span>Chọn tất cả ({shown.length} tài khoản)</span>
          </label>
          <small className="ui-muted">{me.isRoot ? "Bạn là admin: cấp được mọi vai trò." : `Bạn cấp được: ${grantable.map((r) => ROLE_META[r].vi).join(", ")}.`}</small>
        </div>

        {!data ? (
          <ul className="acx-list" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="acx-row is-skel">
                <Skeleton w={20} h={20} r={6} />
                <Skeleton w={40} h={40} r={40} />
                <div className="acx-main"><Skeleton w="48%" h={14} /><Skeleton w="32%" h={11} /></div>
                <Skeleton w={110} h={34} r={10} />
              </li>
            ))}
          </ul>
        ) : shown.length ? (
          <ul className="acx-list">
            {shown.map((u) => {
              const meta = ROLE_META[u.roleKey];
              const can = manageable(u);
              const muted = u.mutedUntil > now;
              return (
                <li key={u.id} className={`acx-row${sel.has(u.id) ? " is-sel" : ""}${u.ban ? " is-banned" : ""}`}>
                  <input type="checkbox" className="acx-cb" checked={sel.has(u.id)} disabled={!can} onChange={() => toggleSel(u.id)} aria-label={`Chọn ${u.displayName}`} />
                  <span className="acx-av">
                    <Avatar name={u.displayName || u.username} mediaId={site.accounts?.[u.id]} size={40} />
                    {isOnline(u) && <i className="acx-dot" title="Đang online" />}
                  </span>
                  <div className="acx-main">
                    <strong>{u.displayName}</strong>
                    <small>
                      @{u.username} · ⭐ {u.stars || 0} · 💬 {u.messages || 0}
                      {u.lastSeen ? ` · ${isOnline(u) ? "đang online" : `hoạt động ${timeAgo(new Date(u.lastSeen).toISOString(), lang)}`}` : ""}
                    </small>
                    <div className="acx-flags">
                      {muted && <span className="acx-flag is-warn">🔇 cấm chat đến {fmtUntil(u.mutedUntil)}</span>}
                      {u.ban && <span className="acx-flag is-danger">🔒 khóa {u.ban.until ? `đến ${fmtUntil(u.ban.until)}` : "vĩnh viễn"}{u.ban.reason ? ` · ${u.ban.reason}` : ""}</span>}
                      {u.security?.emailVerified ? (
                        <span className="acx-flag is-ok" title={u.security.email}>✅ email</span>
                      ) : u.security?.pendingEmail || u.security?.email ? (
                        <span className={`acx-flag${u.security.requireVerify ? " is-warn" : ""}`} title={u.security.pendingEmail || u.security.email}>✉️ chưa xác minh{u.security.requireVerify ? " · chỉ đọc" : ""}</span>
                      ) : u.security?.phoneVerified ? null : (
                        <span className="acx-flag">không email</span>
                      )}
                      {u.security?.phoneVerified ? (
                        <span className="acx-flag is-ok" title={u.security.phone}>📱 SĐT</span>
                      ) : u.security?.pendingPhone ? (
                        <span className={`acx-flag${u.security.requireVerify && !u.security.emailVerified ? " is-warn" : ""}`} title={u.security.pendingPhone}>📱 SĐT chưa xác minh</span>
                      ) : null}
                      {(u.security?.twofa?.totp || u.security?.twofa?.email || u.security?.twofa?.sms) && <span className="acx-flag is-ok">🛡️ 2 bước{u.security.twofa.totp ? " · app" : ""}{u.security.twofa.email ? " · email" : ""}{u.security.twofa.sms ? " · SMS" : ""}</span>}
                      {u.security?.lastLogin ? <span className="acx-flag">🔑 {timeAgo(new Date(u.security.lastLogin).toISOString(), lang)}</span> : null}
                      {(u.badges || []).filter((b) => b !== "6A7").slice(0, 3).map((b) => <span key={b} className="acx-flag">{b}</span>)}
                    </div>
                  </div>
                  {can ? (
                    <select
                      className={`acx-role ${meta.cls}`}
                      value={u.roleKey}
                      disabled={busy === u.id}
                      onChange={(e) => setRole([u.id], e.target.value)}
                      aria-label={`Vai trò của ${u.displayName}`}
                    >
                      {ROLE_ORDER.filter((r) => grantable.includes(r) || r === u.roleKey).map((r) => (
                        <option key={r} value={r}>{ROLE_META[r].icon} {ROLE_META[r].vi}</option>
                      ))}
                    </select>
                  ) : (
                    <span className={`acx-role is-static ${meta.cls}`}>{meta.icon} {meta.vi}</span>
                  )}
                  <div className="acx-menu-wrap">
                    <button type="button" className="acx-more" aria-label={`Thao tác với ${u.displayName}`} aria-expanded={menu === u.id} disabled={busy === u.id} onClick={() => setMenu((m) => (m === u.id ? "" : u.id))}>
                      {busy === u.id ? <span className="acx-spin" aria-hidden="true" /> : "⋯"}
                    </button>
                    {menu === u.id && (
                      <div className="acx-menu" role="menu">
                        <p>⭐ Sao</p>
                        <div className="acx-menu-row">
                          <button type="button" role="menuitem" onClick={() => stars(u, 1)}>+1</button>
                          <button type="button" role="menuitem" onClick={() => stars(u, 5)}>+5</button>
                          <button type="button" role="menuitem" onClick={() => stars(u, -1)}>−1</button>
                        </div>
                        {can && (
                          <>
                            <p>💬 Chat</p>
                            {muted ? (
                              <button type="button" role="menuitem" onClick={() => mute(u, 0)}>🔊 Bỏ cấm chat</button>
                            ) : (
                              <div className="acx-menu-row">
                                <button type="button" role="menuitem" onClick={() => mute(u, 10)}>🔇 10p</button>
                                <button type="button" role="menuitem" onClick={() => mute(u, 60)}>1 giờ</button>
                                <button type="button" role="menuitem" onClick={() => mute(u, 1440)}>1 ngày</button>
                              </div>
                            )}
                            <p>💬 Tin nhắn</p>
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setViewing(u); }}>📜 Xem tin nhắn gần đây</button>
                            <div className="acx-menu-row">
                              <button type="button" role="menuitem" onClick={() => purgeUser(u, 60)}>🧹 Xóa 1h</button>
                              <button type="button" role="menuitem" onClick={() => purgeUser(u, 1440)}>24h</button>
                              <button type="button" role="menuitem" onClick={() => purgeUser(u, 0)}>Tất cả</button>
                            </div>
                            <p>👤 Tài khoản</p>
                            <button type="button" role="menuitem" onClick={() => { setMenu(""); setEditing(u); }}>✏️ Sửa tên & huy hiệu</button>
                            <button type="button" role="menuitem" onClick={() => resetPw(u)}>🔑 Đặt lại mật khẩu</button>
                            <button type="button" role="menuitem" onClick={() => logoutAll(u)}>🚪 Đăng xuất mọi thiết bị</button>
                            {!u.security?.emailVerified && (u.security?.pendingEmail || u.security?.email) && (
                              <button type="button" role="menuitem" onClick={() => verifyEmail(u)}>✅ Xác minh email thủ công</button>
                            )}
                            {!u.security?.emailVerified && !u.security?.pendingEmail && !u.security?.email && u.security?.pendingPhone && (
                              <button type="button" role="menuitem" onClick={() => verifyEmail(u)}>✅ Xác minh SĐT thủ công</button>
                            )}
                            {(u.security?.twofa?.totp || u.security?.twofa?.email || u.security?.twofa?.sms) && (
                              <button type="button" role="menuitem" className="is-warn" onClick={() => reset2fa(u)}>🛡️ Tắt xác minh 2 bước (mất điện thoại)</button>
                            )}
                            {u.ban ? (
                              <button type="button" role="menuitem" onClick={() => unlock(u)}>🔓 Mở khóa tài khoản</button>
                            ) : (
                              <button type="button" role="menuitem" className="is-warn" onClick={() => { setMenu(""); setLocking(u); }}>🔒 Khóa tài khoản…</button>
                            )}
                            <button type="button" role="menuitem" className="is-danger" onClick={() => remove(u)}>🗑️ Xóa tài khoản</button>
                          </>
                        )}
                        {!can && <small>{u.roleKey === "root" ? "Tài khoản quản trị gốc."  : "Chỉ cấp cao hơn mới quản lý được tài khoản này."}</small>}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon="🔎" title="Không có tài khoản phù hợp" text="Thử bỏ bớt bộ lọc." action={<Button variant="ghost" onClick={() => { setQ(""); setRoleF("all"); setStatusF("all"); }}>Xóa bộ lọc</Button>} />
        )}
      </div>

      <EditProfile user={editing} onClose={() => setEditing(null)} onSaved={load} />
      <LockDialog user={locking} onClose={() => setLocking(null)} onDone={load} />
      <BadWordsEditor open={bwOpen} onClose={() => setBwOpen(false)} />
      <UserMessages user={viewing} onClose={() => setViewing(null)} />
      <Modal open={Boolean(newPw)} onClose={() => setNewPw(null)} title="🔑 Mật khẩu mới" size="sm">
        <p style={{ marginTop: 0 }}>Gửi mật khẩu này cho <b>@{newPw?.user.username}</b>. Nó chỉ hiện một lần.</p>
        <code className="acx-pw">{newPw?.password}</code>
        <div className="ui-modal-actions">
          <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(newPw.password).then(() => showToast("Đã sao chép mật khẩu.", { type: "success" }))}>📋 Sao chép</Button>
          <Button onClick={() => setNewPw(null)}>Xong</Button>
        </div>
      </Modal>
    </div>
  );
}
