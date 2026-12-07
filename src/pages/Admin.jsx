import React, { useCallback, useEffect, useMemo, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { mediaUrl, memoryThumb, useSite } from "../app/SiteDataContext";
import { navigate, setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { apiRequest, formatBytes, getAdminToken, getStoredToken } from "../lib/api";
import { prepareImage, uploadDataUrl, v2 } from "../lib/media";
import { Avatar, Button, EmptyState, Field, IconButton, Modal, Skeleton, formatDate, timeAgo, useConfirm } from "../ui/primitives";
import { MemoryEditor } from "../ui/memory";
import { DEFAULT_TIMETABLE } from "../ui/Timetable";
import { EventEditor } from "./Events";
import { AlbumAdmin } from "./Albums";
import AdminAccounts from "./AdminAccounts";
import AdminControl from "./AdminControl";
import AdminBoost from "../components/AdminBoost";
import AdminToolkit from "./AdminToolkit";
import AdminPlus from "./AdminPlus";

const TABS = [
  ["overview", "grid", "Tổng quan", "Overview"],
  ["boost", "sparkles", "Boost & Thanh toán", "Boost & Payments"],
  ["plus", "sparkles", "Siêu công cụ (v2)", "Power tools (v2)"],
  ["toolkit", "star", "Kho 1001 Công cụ", "1001 Toolkit"],
  ["control", "lock", "Điều hành", "Control center"],
  ["memories", "image", "Kỷ niệm", "Memories"],
  ["albums", "folder", "Album", "Albums"],
  ["events", "star", "Sự kiện", "Events"],
  ["students", "users", "Thành viên", "Students"],
  ["moderation", "check", "Kiểm duyệt", "Moderation"],
  ["media", "upload", "Tệp Media", "Media files"],
  ["users", "user", "Tài khoản & quyền", "Accounts & roles"],
  ["logs", "fileText", "Nhật ký", "Activity log"],
  ["settings", "sparkles", "Cài đặt web & SEO", "Site & SEO"],
  ["backup", "download", "Sao lưu", "Backup"]
];

function downloadFile(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function toCsv(rows) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(Array.isArray(r[c]) ? r[c].join("; ") : r[c])).join(","))].join("\n");
}

/* ---------- Overview: analytics + health ---------- */
function Overview({ data, reload }) {
  const { L, lang } = useI18n();
  if (!data) return <div className="ad-grid"><Skeleton h={120} r={20} /><Skeleton h={120} r={20} /><Skeleton h={260} r={20} /></div>;
  const max = Math.max(1, ...data.analytics.days.map((d) => d.views));
  const total = data.analytics.days.reduce((s, d) => s + d.views, 0);
  const h = data.health;
  const c = data.counts;
  const kpis = [
    ["👁️", L("Lượt xem 30 ngày", "Views, 30 days"), total],
    ["📸", L("Kỷ niệm", "Memories"), c.memories || 0],
    ["🎉", L("Sự kiện", "Events"), c.events || 0],
    ["🧑‍🎓", L("Thành viên lớp", "Students"), c.students || 0],
    ["👤", L("Tài khoản", "Accounts"), c.users || 0],
    ["✍️", L("Lưu bút", "Guestbook"), c.guestbook || 0],
    ["💬", L("Bình luận", "Comments"), c.comments || 0],
    ["🗂️", L("Tệp media", "Media files"), c.mediaFiles || 0]
  ];
  return (
    <>
      <div className="ad-kpis">
        {kpis.map(([e, l, v]) => (
          <div key={l} className="ad-kpi ui-card"><span aria-hidden="true">{e}</span><strong>{v}</strong><small>{l}</small></div>
        ))}
      </div>
      {(data.pending.memories > 0 || data.pending.guestbook > 0) && (
        <div className="ui-note ad-pending">
          ⏳ {L(`${data.pending.memories} kỷ niệm và ${data.pending.guestbook} lưu bút đang chờ duyệt.`, `${data.pending.memories} memories and ${data.pending.guestbook} guestbook notes await review.`)}{" "}
          <a href="/admin?tab=moderation">{L("Duyệt ngay", "Review")} →</a>
        </div>
      )}
      <div className="ad-two">
        <div className="ui-card">
          <p className="ui-card-title">{L("Lượt truy cập 30 ngày (ẩn danh)", "Page views, 30 days (anonymous)")}</p>
          <div className="ad-chart" role="img" aria-label={L(`Tổng ${total} lượt xem`, `${total} views total`)}>
            {data.analytics.days.map((d) => (
              <span key={d.day} title={`${d.day}: ${d.views}`} style={{ height: `${(d.views / max) * 100}%` }} />
            ))}
          </div>
          <div className="ad-chart-axis"><small>{formatDate(data.analytics.days[0].day, lang, { day: "numeric", month: "short" })}</small><small>{L("Hôm nay", "Today")}</small></div>
        </div>
        <div className="ui-card">
          <p className="ui-card-title">{L("Trang được xem nhiều", "Top pages")}</p>
          {data.analytics.topPaths.length ? (
            <ol className="ad-toplist">{data.analytics.topPaths.map(([p, n]) => <li key={p}><code>{p}</code><strong>{n}</strong></li>)}</ol>
          ) : <p className="ui-muted">{L("Chưa có dữ liệu.", "No data yet.")}</p>}
        </div>
      </div>
      <div className="ui-card ad-health">
        <div className="ui-row" style={{ justifyContent: "space-between" }}>
          <p className="ui-card-title">🩺 {L("Tình trạng hệ thống", "System health")}</p>
          <Button size="sm" variant="ghost" icon="undo" onClick={reload}>{L("Làm mới", "Refresh")}</Button>
        </div>
        <dl>
          <dt>{L("Cơ sở dữ liệu", "Database")}</dt><dd>{h.engine} · {formatBytes(h.dbSizeBytes)} {h.persistent ? "✅" : `⚠️ ${L("bộ nhớ tạm (serverless) — dữ liệu có thể mất khi khởi động lại", "temporary (serverless) storage — data may reset")}`}</dd>
          <dt>Media</dt><dd>{formatBytes(h.mediaBytes)}</dd>
          <dt>Node.js</dt><dd>{h.nodeVersion}</dd>
          <dt>{L("Thời gian chạy", "Uptime")}</dt><dd>{Math.floor(h.uptimeSec / 3600)}h {Math.floor((h.uptimeSec % 3600) / 60)}m</dd>
          <dt>{L("Bộ nhớ", "Memory")}</dt><dd>RSS {h.memoryRssMb} MB · heap {h.heapUsedMb} MB</dd>
          <dt>AI</dt><dd>{h.aiEnabled ? `✅ ${h.aiModel}` : `⛔ ${L("Chưa cấu hình ANTHROPIC_API_KEY / GEMINI_API_KEY", "ANTHROPIC_API_KEY / GEMINI_API_KEY not set")}`}</dd>
        </dl>
      </div>
    </>
  );
}

/* ---------- Generic list row ---------- */
function ListRow({ thumb, title, sub, badge, actions }) {
  return (
    <li className="ad-row">
      {thumb !== undefined && (thumb ? <img src={thumb} alt="" loading="lazy" /> : <span className="ad-row-ph" />)}
      <div className="ad-row-main">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </div>
      {badge}
      <div className="ad-row-actions">{actions}</div>
    </li>
  );
}

function MemoriesAdmin() {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("all");
  const list = site.memories.filter((m) => !m.builtin && (filter === "all" || m.status === filter));
  const setStatus = async (m, status) => {
    try {
      const r = await v2(`/c/memories?id=${encodeURIComponent(m.id)}`, { method: "PATCH", body: { status } });
      site.patchLocal("memories", r.doc);
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  const del = async (m) => {
    if (!(await confirm({ title: L("Xóa kỷ niệm?", "Delete memory?"), text: m.title, danger: true, confirmLabel: L("Xóa", "Delete") }))) return;
    try {
      await v2(`/c/memories?id=${encodeURIComponent(m.id)}`, { method: "DELETE" });
      site.removeLocal("memories", m.id);
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  return (
    <>
      <div className="ad-head">
        <div className="ui-chips">
          {["all", "pending", "published", "hidden"].map((f) => (
            <button key={f} type="button" className={`ui-chip${filter === f ? " is-active" : ""}`} onClick={() => setFilter(f)}>
              {{ all: L("Tất cả", "All"), pending: L("Chờ duyệt", "Pending"), published: L("Công khai", "Published"), hidden: L("Đã ẩn", "Hidden") }[f]}
              <span className="ui-chip-count">{site.memories.filter((m) => !m.builtin && (f === "all" || m.status === f)).length}</span>
            </button>
          ))}
        </div>
        <Button icon="upload" onClick={() => setEditing({})}>{L("Tải ảnh / video", "Upload photo / video")}</Button>
      </div>
      {list.length ? (
        <ul className="ad-list">
          {list.map((m) => (
            <ListRow
              key={m.id}
              thumb={memoryThumb(m)}
              title={m.title}
              sub={`${m.kind} · ${m.takenAt ? formatDate(m.takenAt, lang) : L("chưa có ngày", "no date")} · ${m.authorName || ""} · 👁️ ${m.views || 0}`}
              badge={<span className={`ad-badge is-${m.status}`}>{m.status}</span>}
              actions={
                <>
                  {m.status !== "published" && <IconButton icon="check" label={L("Duyệt", "Approve")} onClick={() => setStatus(m, "published")} />}
                  {m.status === "published" && <IconButton icon="x" label={L("Ẩn", "Hide")} onClick={() => setStatus(m, "hidden")} />}
                  <IconButton icon="fileText" label={L("Sửa", "Edit")} onClick={() => setEditing(m)} />
                  <IconButton icon="trash" label={L("Xóa", "Delete")} onClick={() => del(m)} />
                </>
              }
            />
          ))}
        </ul>
      ) : <EmptyState icon="📷" title={L("Không có kỷ niệm", "No memories")} />}
      <MemoryEditor open={Boolean(editing)} onClose={() => setEditing(null)} initial={editing && editing.id ? editing : null} />
    </>
  );
}

function AlbumsAdmin() {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  const del = async (a) => {
    if (!(await confirm({ title: L("Xóa album?", "Delete album?"), text: a.title, danger: true }))) return;
    try {
      await v2(`/c/albums?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      site.removeLocal("albums", a.id);
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  return (
    <>
      <div className="ad-head"><p className="ui-muted">{L("Album tháng & năm học được tạo tự động.", "Monthly & school-year albums are automatic.")}</p><Button icon="plus" onClick={() => setEditing({})}>{L("Tạo album", "New album")}</Button></div>
      {site.albums.length ? (
        <ul className="ad-list">
          {site.albums.map((a) => {
            const n = site.published.filter((m) => (m.albumIds || []).includes(a.id) || (a.eventId && m.eventId === a.eventId)).length;
            return (
              <ListRow
                key={a.id}
                title={a.title}
                sub={`${n} ${L("kỷ niệm", "memories")}${a.builtin ? ` · ${L("Album tích hợp", "Built-in")}` : ""}`}
                actions={
                  <>
                    <IconButton icon="external" label={L("Xem", "View")} onClick={() => navigate(`/albums/${a.id}`)} />
                    {!a.builtin && <IconButton icon="fileText" label={L("Sửa", "Edit")} onClick={() => setEditing(a)} />}
                    {!a.builtin && <IconButton icon="trash" label={L("Xóa", "Delete")} onClick={() => del(a)} />}
                  </>
                }
              />
            );
          })}
        </ul>
      ) : <EmptyState icon="🗂️" title={L("Chưa có album", "No albums")} />}
      <AlbumAdmin open={Boolean(editing)} onClose={() => setEditing(null)} initial={editing && editing.id ? editing : null} />
    </>
  );
}

function EventsAdmin() {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  const del = async (e) => {
    if (!(await confirm({ title: L("Xóa sự kiện?", "Delete event?"), text: e.title, danger: true }))) return;
    try {
      await v2(`/c/events?id=${encodeURIComponent(e.id)}`, { method: "DELETE" });
      site.removeLocal("events", e.id);
    } catch (er) {
      showToast(er.message, { type: "error" });
    }
  };
  return (
    <>
      <div className="ad-head"><span /><Button icon="plus" onClick={() => setEditing({})}>{L("Thêm sự kiện", "New event")}</Button></div>
      {site.events.length ? (
        <ul className="ad-list">
          {site.events.slice().reverse().map((e) => (
            <ListRow key={e.id} thumb={e.coverMediaId ? mediaUrl(e.coverMediaId) : ""} title={e.title} sub={`${formatDate(e.startsAt, lang, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · ${e.location || ""}`} actions={<><IconButton icon="fileText" label={L("Sửa", "Edit")} onClick={() => setEditing(e)} /><IconButton icon="trash" label={L("Xóa", "Delete")} onClick={() => del(e)} /></>} />
          ))}
        </ul>
      ) : <EmptyState icon="📅" title={L("Chưa có sự kiện", "No events")} />}
      <EventEditor open={Boolean(editing)} onClose={() => setEditing(null)} initial={editing && editing.id ? editing : null} />
    </>
  );
}

const EMPTY_STUDENT = { name: "", nickname: "", username: "", birthday: "", gender: "", interests: "", classRole: "", intro: "", quote: "", avatarId: "", achievements: [], order: 0 };
function StudentEditor({ open, onClose, initial }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [f, setF] = useState(EMPTY_STUDENT);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(initial?.id ? { ...EMPTY_STUDENT, ...initial, interests: (initial.interests || []).join(", "), achievements: initial.achievements || [] } : { ...EMPTY_STUDENT, order: site.students.length + 1 });
    setErr("");
  }, [open, initial, site.students.length]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const onAvatar = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const p = await prepareImage(file, { maxSide: 640, thumbSide: 160 });
      const m = await uploadDataUrl(p.full.dataUrl, { name: "avatar", width: p.full.width, height: p.full.height });
      setF((x) => ({ ...x, avatarId: m.id }));
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setErr(L("Nhập họ tên.", "Enter a name."));
    if (f.birthday && !/^(\d{4}-)?\d{2}-\d{2}$/.test(f.birthday)) return setErr(L("Ngày sinh dạng MM-DD hoặc YYYY-MM-DD.", "Birthday must be MM-DD or YYYY-MM-DD."));
    setBusy(true);
    try {
      const body = { ...f, interests: f.interests.split(",") };
      const r = initial?.id ? await v2(`/c/students?id=${encodeURIComponent(initial.id)}`, { method: "PATCH", body }) : await v2("/c/students", { method: "POST", body });
      site.patchLocal("students", r.doc);
      showToast(L("Đã lưu hồ sơ.", "Profile saved."), { type: "success" });
      onClose();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={initial?.id ? L("Sửa hồ sơ thành viên", "Edit student") : L("Thêm thành viên", "Add student")} size="lg">
      <form onSubmit={save} noValidate className="ad-form">
        <div className="ui-row" style={{ marginBottom: 12 }}>
          <Avatar name={f.name || "?"} mediaId={f.avatarId} size={72} ring />
          <label className="ui-btn is-secondary is-sm"><Icon name="upload" size={14} /> {L("Ảnh đại diện", "Avatar")}<input type="file" accept="image/*" className="sr-only" onChange={(e) => onAvatar(e.target.files?.[0])} /></label>
          {f.avatarId && <Button size="sm" variant="ghost" onClick={() => setF((x) => ({ ...x, avatarId: "" }))}>{L("Bỏ ảnh", "Remove")}</Button>}
        </div>
        <div className="ui-row-2">
          <Field label={L("Họ tên", "Full name")} id="s-n" required error={err}><input id="s-n" className="ui-input" maxLength={60} value={f.name} onChange={set("name")} /></Field>
          <Field label={L("Biệt danh", "Nickname")} id="s-k"><input id="s-k" className="ui-input" maxLength={40} value={f.nickname} onChange={set("nickname")} /></Field>
        </div>
        <div className="ui-row-2">
          <Field label={L("Vai trò trong lớp", "Class role")} id="s-r"><input id="s-r" className="ui-input" maxLength={60} value={f.classRole} onChange={set("classRole")} placeholder={L("Lớp trưởng, Thủ quỹ...", "Monitor, Treasurer...")} /></Field>
          <Field label={L("Ngày sinh (MM-DD hoặc YYYY-MM-DD)", "Birthday (MM-DD or YYYY-MM-DD)")} id="s-b"><input id="s-b" className="ui-input" value={f.birthday} onChange={set("birthday")} placeholder="09-15" /></Field>
        </div>
        <div className="ui-row-2">
          <Field label={L("Tài khoản liên kết (username)", "Linked account (username)")} id="s-u" hint={L("Chọn tài khoản đã đăng ký hoặc gõ sẵn username.", "Pick an existing account or type a username ahead of registration.")}>
            <input id="s-u" list="ad-member-users" className="ui-input" maxLength={30} value={f.username} onChange={set("username")} placeholder="username" />
            <datalist id="ad-member-users">
              {site.members.map((m) => <option key={m.id} value={m.username}>{m.displayName}</option>)}
            </datalist>
          </Field>
          <Field label={L("Thứ tự", "Order")} id="s-o"><input id="s-o" type="number" className="ui-input" value={f.order} onChange={set("order")} /></Field>
        </div>
        <Field label={L("Sở thích (phân cách dấu phẩy)", "Interests (comma separated)")} id="s-i"><input id="s-i" className="ui-input" value={f.interests} onChange={set("interests")} /></Field>
        <Field label={L("Giới thiệu", "Introduction")} id="s-in"><textarea id="s-in" className="ui-input" rows={3} maxLength={800} value={f.intro} onChange={set("intro")} /></Field>
        <Field label={L("Câu nói kỷ yếu", "Yearbook quote")} id="s-q"><input id="s-q" className="ui-input" maxLength={200} value={f.quote} onChange={set("quote")} /></Field>
        <div className="ui-modal-actions">
          <Button variant="ghost" onClick={onClose}>{L("Hủy", "Cancel")}</Button>
          <Button type="submit" loading={busy} icon="check">{L("Lưu", "Save")}</Button>
        </div>
      </form>
    </Modal>
  );
}

function StudentsAdmin() {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  const del = async (s) => {
    if (!(await confirm({ title: L("Xóa hồ sơ?", "Delete profile?"), text: s.name, danger: true }))) return;
    try {
      await v2(`/c/students?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
      site.removeLocal("students", s.id);
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  const importBulk = async () => {
    const names = bulk.split("\n").map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    setBusy(true);
    let n = 0;
    try {
      for (const [i, name] of names.entries()) {
        const r = await v2("/c/students", { method: "POST", body: { name, order: site.students.length + i + 1 } });
        site.patchLocal("students", r.doc);
        n++;
      }
      setBulk("");
      showToast(L(`Đã thêm ${n} thành viên.`, `Added ${n} students.`), { type: "success" });
    } catch (e) {
      showToast(`${n} OK · ${e.message}`, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const linkedUsernames = new Set(site.students.map((s) => String(s.username || "").toLowerCase()).filter(Boolean));
  const unlinkedAccounts = site.members.filter(
    (m) => m.id !== "admin-6a7" && String(m.username || "").toLowerCase() !== "6a7" && !linkedUsernames.has(String(m.username || "").toLowerCase())
  );
  const syncFromAccounts = async () => {
    if (!unlinkedAccounts.length) return;
    setBusy(true);
    let n = 0;
    try {
      for (const [i, m] of unlinkedAccounts.entries()) {
        const r = await v2("/c/students", {
          method: "POST",
          body: {
            name: m.displayName || m.username,
            username: m.username,
            classRole: m.role === "teacher" ? L("Giáo viên", "Teacher") : "",
            order: site.students.length + i + 1
          }
        });
        site.patchLocal("students", r.doc);
        n++;
      }
      showToast(L(`Đã đồng bộ ${n} hồ sơ từ tài khoản đã đăng ký.`, `Synced ${n} profiles from registered accounts.`), { type: "success" });
    } catch (e) {
      showToast(`${n} OK · ${e.message}`, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="ad-head">
        <div className="ui-row">
          <Button variant="secondary" icon="download" onClick={() => downloadFile("6a7-students.csv", toCsv(site.students.map(({ id, name, nickname, username, birthday, classRole, interests, quote }) => ({ id, name, nickname, username, birthday, classRole, interests, quote }))), "text/csv")} disabled={!site.students.length}>CSV</Button>
          {unlinkedAccounts.length > 0 && (
            <Button variant="soft" icon="users" loading={busy} onClick={syncFromAccounts}>
              {L(`Đồng bộ từ tài khoản (${unlinkedAccounts.length})`, `Sync from accounts (${unlinkedAccounts.length})`)}
            </Button>
          )}
        </div>
        <Button icon="plus" onClick={() => setEditing({})}>{L("Thêm thành viên", "Add student")}</Button>
      </div>
      {site.students.length ? (
        <ul className="ad-list">
          {site.students.map((s) => (
            <li key={s.id} className="ad-row">
              <Avatar name={s.name} mediaId={s.avatarId} size={40} />
              <div className="ad-row-main"><strong>{s.name}</strong><small>{[s.nickname && `“${s.nickname}”`, s.classRole, s.birthday && `🎂 ${s.birthday}`, s.username && `@${s.username}`].filter(Boolean).join(" · ")}</small></div>
              <div className="ad-row-actions"><IconButton icon="fileText" label={L("Sửa", "Edit")} onClick={() => setEditing(s)} /><IconButton icon="trash" label={L("Xóa", "Delete")} onClick={() => del(s)} /></div>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon="🧑‍🎓" title={L("Danh sách lớp trống", "Roster is empty")} />}
      <div className="ui-card" style={{ marginTop: 18 }}>
        <p className="ui-card-title">{L("Nhập nhanh danh sách (mỗi dòng một họ tên)", "Quick import (one name per line)")}</p>
        <textarea className="ui-input" rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"Nguyễn Văn A\nTrần Thị B"} />
        <Button style={{ marginTop: 10 }} icon="upload" loading={busy} onClick={importBulk} disabled={!bulk.trim()}>{L("Nhập", "Import")}</Button>
      </div>
      <StudentEditor open={Boolean(editing)} onClose={() => setEditing(null)} initial={editing} />
    </>
  );
}

function Moderation() {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [comments, setComments] = useState(null);
  const load = useCallback(() => v2("/comments").then((r) => setComments(r.comments.reverse())).catch(() => setComments([])), []);
  useEffect(() => { load(); }, [load]);
  const pendingMem = site.memories.filter((m) => m.status === "pending");
  const gb = site.guestbook.slice().sort((a, b) => (a.status === "hidden" ? -1 : 1) - (b.status === "hidden" ? -1 : 1));
  const act = async (fn) => {
    try {
      await fn();
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  return (
    <div className="ad-mod">
      <section>
        <h3 className="ui-h3">📸 {L("Kỷ niệm chờ duyệt", "Pending memories")} ({pendingMem.length})</h3>
        {pendingMem.length ? (
          <ul className="ad-list">
            {pendingMem.map((m) => (
              <ListRow key={m.id} thumb={memoryThumb(m)} title={m.title} sub={`${m.authorName} · ${timeAgo(m.createdAt, lang)}`} actions={<>
                <Button size="sm" icon="check" onClick={() => act(async () => site.patchLocal("memories", (await v2(`/c/memories?id=${m.id}`, { method: "PATCH", body: { status: "published" } })).doc))}>{L("Duyệt", "Approve")}</Button>
                <IconButton icon="trash" label={L("Từ chối & xóa", "Reject & delete")} onClick={async () => { if (await confirm({ title: L("Từ chối kỷ niệm?", "Reject memory?"), text: m.title, danger: true })) act(async () => { await v2(`/c/memories?id=${m.id}`, { method: "DELETE" }); site.removeLocal("memories", m.id); }); }} />
              </>} />
            ))}
          </ul>
        ) : <p className="ui-muted">{L("Không có mục nào.", "Nothing pending.")}</p>}
      </section>
      <section>
        <h3 className="ui-h3">✍️ {L("Lưu bút", "Guestbook")} ({gb.length})</h3>
        <ul className="ad-list">
          {gb.map((g) => (
            <ListRow key={g.id} title={`${g.name}: ${g.message.slice(0, 90)}`} sub={timeAgo(g.createdAt, lang)} badge={<span className={`ad-badge is-${g.status === "hidden" ? "hidden" : "published"}`}>{g.status}</span>} actions={<>
              <IconButton icon={g.status === "hidden" ? "check" : "x"} label={g.status === "hidden" ? L("Hiện", "Show") : L("Ẩn", "Hide")} onClick={() => act(async () => site.patchLocal("guestbook", (await v2(`/guestbook?id=${g.id}`, { method: "PATCH", body: { status: g.status === "hidden" ? "visible" : "hidden" } })).doc))} />
              <IconButton icon="trash" label={L("Xóa", "Delete")} onClick={async () => { if (await confirm({ title: L("Xóa lời nhắn?", "Delete note?"), text: g.message.slice(0, 100), danger: true })) act(async () => { await v2(`/guestbook?id=${g.id}`, { method: "DELETE" }); site.removeLocal("guestbook", g.id); }); }} />
            </>} />
          ))}
        </ul>
      </section>
      <section>
        <h3 className="ui-h3">💬 {L("Bình luận", "Comments")} {comments && `(${comments.length})`}</h3>
        {comments === null ? <Skeleton h={80} /> : comments.length ? (
          <ul className="ad-list">
            {comments.map((c) => (
              <ListRow key={c.id} title={`${c.authorName}: ${c.text.slice(0, 100)}`} sub={`${c.targetType} · ${timeAgo(c.createdAt, lang)}`} badge={<span className={`ad-badge is-${c.status === "hidden" ? "hidden" : "published"}`}>{c.status}</span>} actions={<>
                <IconButton icon={c.status === "hidden" ? "check" : "x"} label={c.status === "hidden" ? L("Hiện", "Show") : L("Ẩn", "Hide")} onClick={() => act(async () => { await v2(`/comments?id=${c.id}`, { method: "PATCH", body: { status: c.status === "hidden" ? "visible" : "hidden" } }); load(); })} />
                <IconButton icon="trash" label={L("Xóa", "Delete")} onClick={async () => { if (await confirm({ title: L("Xóa bình luận?", "Delete comment?"), text: c.text, danger: true })) act(async () => { await v2(`/comments?id=${c.id}`, { method: "DELETE" }); load(); }); }} />
              </>} />
            ))}
          </ul>
        ) : <p className="ui-muted">{L("Chưa có bình luận.", "No comments yet.")}</p>}
      </section>
    </div>
  );
}

function MediaAdmin() {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [media, setMedia] = useState(null);
  const load = useCallback(() => v2("/admin/media").then((r) => setMedia(r.media)).catch((e) => showToast(e.message, { type: "error" })), [showToast]);
  useEffect(() => { load(); }, [load]);
  const unused = (media || []).filter((m) => !m.inUse);
  const cleanup = async () => {
    if (!(await confirm({ title: L("Dọn tệp không dùng?", "Remove unused files?"), text: L(`Xóa vĩnh viễn ${unused.length} tệp không được tham chiếu (${formatBytes(unused.reduce((s, m) => s + m.size, 0))}). Không thể hoàn tác.`, `Permanently delete ${unused.length} unreferenced files. This cannot be undone.`), danger: true, confirmLabel: L("Xóa vĩnh viễn", "Delete permanently") }))) return;
    for (const m of unused) await v2(`/admin/media?id=${m.id}`, { method: "DELETE" }).catch(() => {});
    load();
  };
  return (
    <>
      <div className="ad-head">
        <p className="ui-muted">{media ? L(`${media.length} tệp · ${formatBytes(media.reduce((s, m) => s + m.size, 0))} · ${unused.length} không dùng`, `${media.length} files · ${unused.length} unused`) : "…"}</p>
        <Button variant="danger" size="sm" icon="trash" onClick={cleanup} disabled={!unused.length}>{L("Dọn tệp không dùng", "Clean up unused")}</Button>
      </div>
      {media === null ? <Skeleton h={200} r={20} /> : (
        <div className="ad-media">
          {media.map((m) => (
            <figure key={m.id} className={m.inUse ? "" : "is-unused"}>
              {m.kind === "image" ? <img src={mediaUrl(m.id)} alt="" loading="lazy" /> : <span className="ad-media-ico">🎬</span>}
              <figcaption>{formatBytes(m.size)} · {m.inUse ? "✓" : L("không dùng", "unused")}<br /><small>{formatDate(m.createdAt, lang)}</small></figcaption>
            </figure>
          ))}
        </div>
      )}
    </>
  );
}

function Logs() {
  const { L, lang } = useI18n();
  const [logs, setLogs] = useState(null);
  useEffect(() => { v2("/admin/logs").then((r) => setLogs(r.logs)).catch(() => setLogs([])); }, []);
  if (logs === null) return <Skeleton h={200} r={20} />;
  if (!logs.length) return <EmptyState icon="📜" title={L("Chưa có hoạt động", "No activity yet")} />;
  return (
    <table className="ad-table">
      <thead><tr><th>{L("Thời gian", "Time")}</th><th>{L("Người thực hiện", "Actor")}</th><th>{L("Hành động", "Action")}</th><th>{L("Đối tượng", "Target")}</th></tr></thead>
      <tbody>{logs.map((l) => <tr key={l.id}><td>{new Date(l.createdAt).toLocaleString(lang === "en" ? "en-GB" : "vi-VN")}</td><td>{l.actor}</td><td><code>{l.action}</code></td><td>{l.target}</td></tr>)}</tbody>
    </table>
  );
}

function SiteSettings() {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const s = site.settings;
    const rawSc = s.schedule && Array.isArray(s.schedule.morning) && Array.isArray(s.schedule.afternoon) ? s.schedule : DEFAULT_TIMETABLE;
    setF({
      className: s.className || "6A7",
      schoolName: s.schoolName || "THCS Vân Đồn",
      memberCount: s.memberCount || 32,
      motto: s.motto || "",
      story: s.story || "",
      seoTitle: s.seoTitle || "",
      seoDescription: s.seoDescription || "",
      guestbookModeration: Boolean(s.guestbookModeration),
      spotify: s.spotify ? `https://open.spotify.com/${s.spotify}` : "",
      schedule: {
        ...DEFAULT_TIMETABLE,
        ...rawSc,
        morning: rawSc.morning.map((r) => r.slice()),
        afternoon: rawSc.afternoon.map((r) => r.slice())
      },
      seating: s.seating || { rows: 5, cols: 8, seats: {} }
    });
  }, [site.settings]);
  if (!f) return null;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const updateSessionCell = (sessionKey, rIdx, dIdx, val) => {
    setF((x) => ({
      ...x,
      schedule: {
        ...x.schedule,
        [sessionKey]: x.schedule[sessionKey].map((row, ri) => (ri === rIdx ? row.map((cell, ci) => (ci === dIdx ? val : cell)) : row))
      }
    }));
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await v2("/admin/settings", { method: "PUT", body: { settings: f } });
      await site.reload();
      showToast(L("Đã lưu cài đặt.", "Settings saved."), { type: "success" });
    } catch (er) {
      showToast(er.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const sc = f.schedule;
  const seat = f.seating;
  return (
    <form onSubmit={save} className="ad-settings">
      <div className="ui-card">
        <p className="ui-card-title">🏫 {L("Thông tin lớp", "Class info")}</p>
        <div className="ui-row-2">
          <Field label={L("Tên trường", "School")} id="st-s"><input id="st-s" className="ui-input" value={f.schoolName} onChange={set("schoolName")} /></Field>
          <Field label={L("Sĩ số", "Class size")} id="st-c"><input id="st-c" type="number" min="0" max="200" className="ui-input" value={f.memberCount} onChange={set("memberCount")} /></Field>
        </div>
        <Field label={L("Phương châm", "Motto")} id="st-m"><input id="st-m" className="ui-input" maxLength={200} value={f.motto} onChange={set("motto")} /></Field>
        <Field label={L("Câu chuyện của lớp (trang Về lớp)", "Class story (About page)")} id="st-st"><textarea id="st-st" className="ui-input" rows={4} maxLength={4000} value={f.story} onChange={set("story")} /></Field>
        <label className="ui-check"><input type="checkbox" checked={f.guestbookModeration} onChange={set("guestbookModeration")} /> {L("Duyệt lưu bút trước khi hiển thị", "Review guestbook notes before they appear")}</label>
        <Field label={L("🎵 Nhạc nền trang giới thiệu (link Spotify)", "🎵 Intro music (Spotify link)")} id="s-spotify" hint={L("Dán link playlist, album hoặc bài hát từ Spotify (Chia sẻ → Sao chép liên kết). Để trống để dùng nhạc mặc định.", "Paste a Spotify playlist, album or track link. Leave empty for the default.")}>
          <input id="s-spotify" className="ui-input" type="url" placeholder="https://open.spotify.com/playlist/…" value={f.spotify || ""} onChange={set("spotify")} />
        </Field>
      </div>
      <div className="ui-card">
        <p className="ui-card-title">🔎 SEO</p>
        <Field label={L("Tiêu đề trang (≤ 70 ký tự)", "Site title (≤ 70 chars)")} id="st-t" counter={`${f.seoTitle.length}/70`}><input id="st-t" className="ui-input" maxLength={70} value={f.seoTitle} onChange={set("seoTitle")} /></Field>
        <Field label={L("Mô tả (≤ 170 ký tự)", "Description (≤ 170 chars)")} id="st-d" counter={`${f.seoDescription.length}/170`}><textarea id="st-d" className="ui-input" rows={2} maxLength={170} value={f.seoDescription} onChange={set("seoDescription")} /></Field>
        <div className="ad-serp" aria-label={L("Xem trước kết quả tìm kiếm", "Search result preview")}>
          <span className="ad-serp-url">{window.location.host}</span>
          <span className="ad-serp-title">{f.seoTitle || "6A7 – THCS Vân Đồn · Lưu giữ kỷ niệm"}</span>
          <span className="ad-serp-desc">{f.seoDescription || L("Nền tảng lưu giữ kỷ niệm của tập thể lớp 6A7...", "Memory platform of Class 6A7...")}</span>
        </div>
      </div>
      <div className="ui-card">
        <p className="ui-card-title">🗓️ {L("Thời khóa biểu (Sáng & Chiều)", "Timetable (Morning & Afternoon)")}</p>
        <Field label={L("Áp dụng từ ngày", "Effective from")} id="st-tkb-eff">
          <input id="st-tkb-eff" className="ui-input" value={sc.effectiveFrom || ""} onChange={(e) => setF((x) => ({ ...x, schedule: { ...x.schedule, effectiveFrom: e.target.value } }))} />
        </Field>
        <div className="ev-sched-wrap">
          <table className="ev-sched is-edit">
            <thead>
              <tr>
                <th>{L("Buổi / Tiết", "Session")}</th>
                {sc.days.map((d, i) => <th key={i}>{d}</th>)}
              </tr>
            </thead>
            <tbody>
              {sc.morning.map((row, p) => (
                <tr key={`m-${p}`}>
                  <th>{L(`Sáng ${p + 1}`, `AM ${p + 1}`)}</th>
                  {sc.days.map((_, d) => (
                    <td key={d}><input className="ui-input" value={row[d] || ""} onChange={(e) => updateSessionCell("morning", p, d, e.target.value)} /></td>
                  ))}
                </tr>
              ))}
              {sc.afternoon.map((row, p) => (
                <tr key={`a-${p}`}>
                  <th>{L(`Chiều ${p + 1}`, `PM ${p + 1}`)}</th>
                  {sc.days.map((_, d) => (
                    <td key={d}><input className="ui-input" value={row[d] || ""} onChange={(e) => updateSessionCell("afternoon", p, d, e.target.value)} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="ui-card">
        <p className="ui-card-title">🪑 {L("Sơ đồ chỗ ngồi", "Seating chart")}</p>
        <div className="ui-row" style={{ marginBottom: 10 }}>
          <label>{L("Hàng", "Rows")} <input type="number" min="1" max="12" className="ui-input" style={{ width: 80, display: "inline-block" }} value={seat.rows} onChange={(e) => setF((x) => ({ ...x, seating: { ...seat, rows: Math.max(1, Math.min(12, Number(e.target.value) || 1)) } }))} /></label>
          <label>{L("Cột", "Columns")} <input type="number" min="1" max="12" className="ui-input" style={{ width: 80, display: "inline-block" }} value={seat.cols} onChange={(e) => setF((x) => ({ ...x, seating: { ...seat, cols: Math.max(1, Math.min(12, Number(e.target.value) || 1)) } }))} /></label>
        </div>
        {site.students.length ? (
          <div className="ab-seats is-edit" style={{ gridTemplateColumns: `repeat(${seat.cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: seat.rows * seat.cols }).map((_, i) => {
              const key = `${Math.floor(i / seat.cols)}-${i % seat.cols}`;
              return (
                <select key={key} className="ui-input" value={(seat.seats || {})[key] || ""} onChange={(e) => setF((x) => ({ ...x, seating: { ...seat, seats: { ...(seat.seats || {}), [key]: e.target.value } } }))} aria-label={`${L("Ghế", "Seat")} ${key}`}>
                  <option value="">—</option>
                  {site.students.map((s) => <option key={s.id} value={s.id}>{s.nickname || s.name}</option>)}
                </select>
              );
            })}
          </div>
        ) : <p className="ui-muted">{L("Thêm thành viên trước.", "Add students first.")}</p>}
      </div>
      <div className="ad-save"><Button type="submit" size="lg" icon="check" loading={busy}>{L("Lưu tất cả cài đặt", "Save all settings")}</Button></div>
    </form>
  );
}

function Backup() {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const tok = getStoredToken();
      const res = await fetch("/api/v2/admin/backup", { headers: { ...(getAdminToken() ? { "X-Admin-Token": getAdminToken() } : {}), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `6a7-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const restore = async (file) => {
    if (!file) return;
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch {
      return showToast(L("Tệp không phải JSON hợp lệ.", "Not a valid JSON file."), { type: "error" });
    }
    if (payload.format !== "6a7-backup") return showToast(L("Không phải tệp sao lưu 6A7.", "Not a 6A7 backup file."), { type: "error" });
    if (!(await confirm({ title: L("Khôi phục từ bản sao lưu?", "Restore from backup?"), text: L(`Sẽ ghi đè/gộp ${payload.docs.length} mục nội dung và ${(payload.media || []).length} tệp media. Các mục hiện có cùng mã sẽ bị thay thế.`, `This merges ${payload.docs.length} content items and ${(payload.media || []).length} media files. Items with the same id are replaced.`), confirmLabel: L("Khôi phục", "Restore") }))) return;
    setBusy(true);
    try {
      const r = await v2("/admin/restore", { method: "POST", body: payload });
      await site.reload();
      showToast(L(`Đã khôi phục ${r.docs} mục, ${r.media} tệp.`, `Restored ${r.docs} items, ${r.media} files.`), { type: "success" });
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const exp = (name, rows) => downloadFile(`6a7-${name}.csv`, toCsv(rows), "text/csv");
  return (
    <div className="ad-backup">
      <div className="ui-card">
        <p className="ui-card-title">💾 {L("Sao lưu toàn bộ nội dung", "Full content backup")}</p>
        <p className="ui-muted">{L("Tải về một tệp JSON chứa kỷ niệm, album, sự kiện, hồ sơ, lưu bút, bình luận, cài đặt và toàn bộ ảnh/video.", "Download one JSON file with memories, albums, events, profiles, guestbook, comments, settings and all media.")}</p>
        <Button icon="download" loading={busy} onClick={download}>{L("Tải bản sao lưu", "Download backup")}</Button>
      </div>
      <div className="ui-card">
        <p className="ui-card-title">♻️ {L("Khôi phục", "Restore")}</p>
        <p className="ui-muted">{L("Gộp nội dung từ tệp sao lưu vào cơ sở dữ liệu hiện tại (không xóa tài khoản hay tin nhắn chat).", "Merges content from a backup into the current database (accounts and chat are untouched).")}</p>
        <label className={`ui-btn is-secondary${busy ? " is-loading" : ""}`}><Icon name="upload" size={14} /> {L("Chọn tệp sao lưu", "Choose backup file")}<input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => restore(e.target.files?.[0])} /></label>
      </div>
      <div className="ui-card">
        <p className="ui-card-title">📤 {L("Xuất dữ liệu (CSV)", "Data export (CSV)")}</p>
        <div className="ui-row">
          <Button size="sm" variant="soft" onClick={() => exp("memories", site.memories.filter((m) => !m.builtin).map(({ id, title, caption, takenAt, place, tags, status, views, authorName }) => ({ id, title, caption, takenAt, place, tags, status, views, authorName })))}>{L("Kỷ niệm", "Memories")}</Button>
          <Button size="sm" variant="soft" onClick={() => exp("events", site.events.map(({ id, title, startsAt, endsAt, location, category }) => ({ id, title, startsAt, endsAt, location, category })))}>{L("Sự kiện", "Events")}</Button>
          <Button size="sm" variant="soft" onClick={() => exp("guestbook", site.guestbook.map(({ id, name, message, kind, status, createdAt }) => ({ id, name, message, kind, status, createdAt })))}>{L("Lưu bút", "Guestbook")}</Button>
          <Button size="sm" variant="soft" onClick={() => exp("accounts", site.members.map(({ id, username, displayName, role, createdAt }) => ({ id, username, displayName, role, createdAt })))}>{L("Tài khoản", "Accounts")}</Button>
        </div>
      </div>
      <div className="ui-note">🛡️ {L("Máy chủ Node (npm start) còn tự động sao lưu tệp data/6a7.sqlite mỗi ngày vào data/backups (giữ 7 bản gần nhất).", "The Node server (npm start) also auto-backs up data/6a7.sqlite daily into data/backups (keeps the latest 7).")}</div>
    </div>
  );
}

function UsersAdmin({ onOpenLegacyAdmin }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [busyId, setBusyId] = useState("");
  const updateAccount = async (m, patch) => {
    setBusyId(m.id);
    try {
      await v2("/admin/user-role", { method: "PATCH", body: { userId: m.id, ...patch } });
      await site.refreshLegacy();
      showToast(L("Đã cập nhật tài khoản.", "Account updated."), { type: "success" });
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusyId("");
    }
  };
  return (
    <div className="ad-backup">
      <div className="ui-card" style={{ justifyItems: "stretch" }}>
        <div className="ad-head">
          <p className="ui-card-title" style={{ margin: 0 }}>🛡️ {L(`Phân quyền tài khoản (${site.members.length})`, `Account roles (${site.members.length})`)}</p>
          <Button size="sm" variant="secondary" icon="user" onClick={onOpenLegacyAdmin}>{L("Công cụ nâng cao (Chat / HTML / Reset mật khẩu)", "Advanced tools (Chat / HTML / Password reset)")}</Button>
        </div>
        <p className="ui-muted">{L("Phân quyền: Quản trị viên và Giáo viên quản lý toàn bộ (chỉ quản trị viên đổi được vai trò) · Học sinh gửi kỷ niệm chờ duyệt, bình luận, lưu bút.", "Roles: Admin and Teachers manage everything (only the admin changes roles) · Students submit memories, comment and sign the guestbook.")}</p>
        {site.members.length ? (
          <ul className="ad-list">
            {site.members.map((m) => {
              const isRootAdmin = m.id === "admin-6a7" || String(m.username || "").toLowerCase() === "6a7";
              const nextRole = m.role === "teacher" ? "student" : "teacher";
              return (
                <li key={m.id} className="ad-row">
                  <Avatar name={m.displayName || m.username} mediaId={site.accounts[m.id]} size={40} />
                  <div className="ad-row-main">
                    <strong>{m.displayName}</strong>
                    <small>@{m.username} · ⭐ {m.stars || 0}{m.presence ? ` · ${m.presence}` : ""}</small>
                  </div>
                  <span className={`ad-badge ${m.role === "teacher" ? "is-published" : "is-pending"}`}>
                    {isRootAdmin ? "Admin" : m.role === "teacher" ? L("Giáo viên", "Teacher") : L("Học sinh", "Student")}
                  </span>
                  <div className="ad-row-actions">
                    <Button size="sm" variant="ghost" loading={busyId === m.id} onClick={() => updateAccount(m, { starDelta: 1 })}>+1 ⭐</Button>
                    {!isRootAdmin && site.viewer.isAdmin && (
                      <Button size="sm" variant="soft" loading={busyId === m.id} onClick={() => updateAccount(m, { role: nextRole })}>
                        {nextRole === "teacher" ? L("Đặt làm GV", "Make Teacher") : L("Đặt làm HS", "Make Student")}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon="👤" title={L("Chưa có tài khoản nào", "No accounts yet")} />
        )}
      </div>
    </div>
  );
}

export default function Admin({ route, onOpenAdmin, onOpenLegacyAdmin, onLockAdmin, adminTick }) {
  const { L } = useI18n();
  const site = useSite();
  const tab = route.query.tab || "overview";
  const [data, setData] = useState(null);
  const [pendingBoosts, setPendingBoosts] = useState(0);
  const [err, setErr] = useState("");
  /* Admin (PIN session) or a signed-in teacher / Manager / root admin account */
  const isStaffAccount = Boolean(site.viewer.isAdmin || site.viewer.isTeacher);
  const hasToken = Boolean(getAdminToken()) || isStaffAccount;
  usePageMeta(L("Quản trị", "Admin"));

  const loadOverview = useCallback(() => {
    if (!getAdminToken() && !isStaffAccount) return;
    v2("/admin/overview").then((r) => { setData(r); setErr(""); }).catch((e) => setErr(e.message));
    apiRequest("/api/adminx/boost/count").then((r) => setPendingBoosts(Number(r?.pending) || 0)).catch(() => {});
  }, [isStaffAccount]);
  useEffect(() => {
    site.reload();
    loadOverview();
  }, [adminTick, isStaffAccount]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hasToken || err.includes("hết hạn") || err.includes("expired")) {
    return (
      <div className="ui-container pg-pad">
        <h1 className="sr-only">{L("Quản trị", "Admin")}</h1>
        <EmptyState icon="🔐" title={L("Khu vực quản trị", "Admin area")} text={L("Xác thực bằng tài khoản quản trị và mã PIN để tiếp tục.", "Verify with the admin account and PIN to continue.")} action={<Button icon="lock" onClick={onOpenAdmin}>{L("Mở khóa quản trị", "Unlock admin")}</Button>} />
      </div>
    );
  }

  const panels = {
    overview: <Overview data={data} reload={loadOverview} />,
    boost: <AdminBoost />,
    plus: <AdminPlus />,
    toolkit: <AdminToolkit />,
    memories: <MemoriesAdmin />,
    albums: <AlbumsAdmin />,
    events: <EventsAdmin />,
    students: <StudentsAdmin />,
    moderation: <Moderation />,
    media: <MediaAdmin />,
    users: <AdminAccounts onOpenLegacyAdmin={onOpenLegacyAdmin} />,
    control: <AdminControl />,
    logs: <Logs />,
    settings: <SiteSettings />,
    backup: <Backup />
  };

  return (
    <div className="ui-container pg-pad ad">
      <header className="ad-top">
        <div>
          <p className="ui-kicker">Admin · 6A7 Command Center</p>
          <h1 className="ui-h2">{L("Bảng điều khiển quản trị", "Admin dashboard")}</h1>
        </div>
        {getAdminToken() && <Button variant="ghost" icon="lock" onClick={onLockAdmin}>{L("Khóa phiên", "Lock session")}</Button>}
      </header>
      {err && <div className="ui-note">⚠️ {err}</div>}
      <div className="ad-layout">
        <nav className="ad-nav" aria-label={L("Mục quản trị", "Admin sections")}>
          {TABS.map(([k, icon, vi, en]) => (
            <button key={k} type="button" className={tab === k ? "is-active" : ""} aria-current={tab === k ? "page" : undefined} onClick={() => setQuery({ tab: k === "overview" ? "" : k }, { replace: false })}>
              <Icon name={icon} size={16} /> <span>{L(vi, en)}</span>
              {k === "boost" && pendingBoosts > 0 && <b className="ad-nav-badge">{pendingBoosts}</b>}
            </button>
          ))}
        </nav>
        <section className="ad-panel" key={tab}>{panels[tab] || panels.overview}</section>
      </div>
    </div>
  );
}
