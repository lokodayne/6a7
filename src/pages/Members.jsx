import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { useSite } from "../app/SiteDataContext";
import { navigate, setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { usePrefs } from "../app/PrefsContext";
import { Avatar, Breadcrumbs, Button, Chip, EmptyState, Field, Modal, PageHero, SectionHead, Segmented, TiltCard } from "../ui/primitives";
import { MasonryGrid } from "../ui/memory";
import { useLightbox } from "../ui/Lightbox";
import { useDragRotate } from "../ui/motion";
import { apiRequest } from "../lib/api";
import { prepareImage, uploadDataUrl, v2 } from "../lib/media";
import { StudentCard, nextBirthday } from "./shared";
import { matches } from "../shell/CommandPalette";
import { sfx } from "../shell/audio";

/* ---------- 3D avatar globe (DOM points on a Fibonacci sphere) ---------- */
function Globe({ students }) {
  const { L } = useI18n();
  const { fxOn } = usePrefs();
  const [ref, angle] = useDragRotate({ autoSpin: fxOn ? 0.12 : 0, sensitivity: 0.4 });
  const pts = useMemo(() => {
    const n = students.length;
    return students.map((s, i) => {
      const y = 1 - (i / Math.max(1, n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = i * Math.PI * (3 - Math.sqrt(5));
      return { s, x: Math.cos(th) * r, y, z: Math.sin(th) * r };
    });
  }, [students]);
  const rad = (angle * Math.PI) / 180;
  return (
    <div className="mb-globe" ref={ref} tabIndex={0} aria-label={L("Quả cầu thành viên — kéo hoặc dùng phím mũi tên để xoay", "Member globe — drag or use arrow keys to rotate")}>
      <span className="mb-globe-core" aria-hidden="true" />
      {pts.map(({ s, x, y, z }) => {
        const rx = x * Math.cos(rad) - z * Math.sin(rad);
        const rz = x * Math.sin(rad) + z * Math.cos(rad);
        const scale = 0.62 + (rz + 1) * 0.3;
        return (
          <a
            key={s.id}
            href={`/members/${s.id}`}
            className="mb-globe-pt"
            style={{
              transform: `translate(-50%, -50%) translate3d(${(rx * 42).toFixed(2)}cqmin, ${(y * 42).toFixed(2)}cqmin, 0) scale(${scale.toFixed(3)})`,
              zIndex: Math.round((rz + 1) * 100),
              opacity: (0.35 + (rz + 1) * 0.33).toFixed(2)
            }}
            tabIndex={rz > 0 ? 0 : -1}
            title={s.name}
          >
            <Avatar name={s.name} mediaId={s.avatarId} size={46} />
          </a>
        );
      })}
    </div>
  );
}

/* ---------- Random student picker: slot-machine style ---------- */
function Picker({ open, onClose, students }) {
  const { L } = useI18n();
  const [cur, setCur] = useState(null);
  const [spinning, setSpinning] = useState(false);
  const [exclude, setExclude] = useState([]);
  const pool = students.filter((s) => !exclude.includes(s.id));
  const spin = () => {
    if (!pool.length) return;
    setSpinning(true);
    let i = 0;
    const total = 18 + Math.floor(Math.random() * 8);
    const tick = () => {
      setCur(pool[Math.floor(Math.random() * pool.length)]);
      sfx("tap");
      i++;
      if (i < total) window.setTimeout(tick, 40 + i * i * 0.6);
      else {
        setSpinning(false);
        sfx("success");
      }
    };
    tick();
  };
  useEffect(() => {
    if (open && !cur && pool.length) spin();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onClose={onClose} title={L("Chọn ngẫu nhiên một bạn", "Random classmate picker")} size="sm">
      {pool.length === 0 && students.length === 0 ? (
        <p className="ui-muted">{L("Chưa có thành viên nào trong danh sách lớp.", "No students in the roster yet.")}</p>
      ) : (
        <div className="mb-picker">
          <div className={`mb-picker-face${spinning ? " is-spinning" : " is-done"}`} aria-live="polite">
            {cur && (
              <>
                <Avatar name={cur.name} mediaId={cur.avatarId} size={96} ring />
                <strong>{cur.name}</strong>
                {cur.nickname && <span>“{cur.nickname}”</span>}
              </>
            )}
          </div>
          <div className="ui-row" style={{ justifyContent: "center" }}>
            <Button icon="sparkles" onClick={spin} loading={spinning} disabled={!pool.length}>
              {L("Quay lại", "Spin again")}
            </Button>
            {cur && !spinning && (
              <Button variant="secondary" onClick={() => { setExclude((x) => [...x, cur.id]); setCur(null); }}>
                {L("Loại bạn này", "Exclude")}
              </Button>
            )}
          </div>
          {exclude.length > 0 && (
            <p className="ui-muted" style={{ textAlign: "center", fontSize: "0.85rem" }}>
              {L(`Đã loại ${exclude.length} bạn.`, `${exclude.length} excluded.`)}{" "}
              <button type="button" className="ui-linkbtn" onClick={() => setExclude([])}>{L("Đặt lại", "Reset")}</button>
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

function Directory({ route }) {
  const { L } = useI18n();
  const site = useSite();
  const q = route.query.q || "";
  const role = route.query.role || "";
  const interest = route.query.interest || "";
  const view = route.query.view || "cards";
  const [pickerOpen, setPickerOpen] = useState(route.query.pick === "1");
  const [search, setSearch] = useState(q);
  usePageMeta(L("Thành viên", "Members"), L("Danh sách thành viên lớp 6A7 – THCS Vân Đồn.", "Class 6A7 member directory."));

  useEffect(() => {
    const t = window.setTimeout(() => search !== q && setQuery({ q: search }), 220);
    return () => window.clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const roles = useMemo(() => Array.from(new Set(site.students.map((s) => s.classRole).filter(Boolean))), [site.students]);
  const interests = useMemo(() => {
    const m = new Map();
    site.students.forEach((s) => (s.interests || []).forEach((i) => m.set(i, (m.get(i) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  }, [site.students]);
  const list = site.students.filter(
    (s) =>
      (!q || matches(`${s.name} ${s.nickname} ${s.classRole} ${(s.interests || []).join(" ")}`, q)) &&
      (!role || s.classRole === role) &&
      (!interest || (s.interests || []).includes(interest))
  );

  return (
    <>
      <PageHero
        kicker={L("Thành viên", "Members")}
        title={L("Những gương mặt 6A7", "The faces of 6A7")}
        subtitle={L("Mỗi người một màu sắc — cùng nhau làm nên một tập thể.", "Every person a different colour — together, one class.")}
      >
        <Button icon="sparkles" magnetic onClick={() => setPickerOpen(true)} disabled={!site.students.length}>
          {L("Chọn ngẫu nhiên", "Random pick")}
        </Button>
      </PageHero>
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Thành viên", "Members") }]} />
        <div className="mb-toolbar ui-card is-glass">
          <label className="mb-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={L("Tìm theo tên, biệt danh, sở thích...", "Search name, nickname, interest...")} aria-label={L("Tìm thành viên", "Search members")} />
          </label>
          <Segmented
            value={view}
            onChange={(v) => setQuery({ view: v === "cards" ? "" : v })}
            label={L("Kiểu hiển thị", "View")}
            options={[
              { value: "cards", label: L("Thẻ", "Cards"), icon: "grid" },
              { value: "roster", label: L("Danh sách", "Roster"), icon: "listBullet" },
              { value: "globe", label: L("Quả cầu", "Globe"), icon: "sparkles" }
            ]}
          />
        </div>
        {(roles.length > 0 || interests.length > 0) && (
          <div className="ui-chips is-scroll mb-filters" role="group" aria-label={L("Bộ lọc", "Filters")}>
            <Chip active={!role && !interest} onClick={() => setQuery({ role: "", interest: "" })}>{L("Tất cả", "All")}</Chip>
            {roles.map((r) => <Chip key={r} active={role === r} onClick={() => setQuery({ role: role === r ? "" : r })} icon="⭐">{r}</Chip>)}
            {interests.map(([i, n]) => <Chip key={i} active={interest === i} count={n} onClick={() => setQuery({ interest: interest === i ? "" : i })}>{i}</Chip>)}
          </div>
        )}

        <section className="pg-section is-tight" aria-live="polite">
          {site.students.length === 0 ? (
            <EmptyState
              icon="🧑‍🎓"
              title={L("Danh sách lớp chưa có ai", "The roster is empty")}
              text={L("Quản trị viên có thể thêm hồ sơ thành viên (tên, biệt danh, sở thích, ngày sinh...) trong trang Quản trị.", "The admin can add member profiles (name, nickname, interests, birthday...) from the Admin page.")}
              action={site.viewer.isStaff && <Button href="/admin?tab=students" icon="plus">{L("Thêm thành viên", "Add members")}</Button>}
            />
          ) : list.length === 0 ? (
            <EmptyState icon="🔎" title={L("Không tìm thấy ai phù hợp", "Nobody matches")} action={<Button variant="secondary" onClick={() => { setSearch(""); setQuery({ q: "", role: "", interest: "" }); }}>{L("Xóa bộ lọc", "Clear filters")}</Button>} />
          ) : view === "globe" ? (
            <Globe students={list} />
          ) : view === "roster" ? (
            <ol className="mb-roster">
              {list.map((s, i) => {
                const bd = nextBirthday(s.birthday);
                return (
                  <li key={s.id} data-reveal="up" style={{ "--d": `${Math.min(i, 12) * 25}ms` }}>
                    <a href={`/members/${s.id}`}>
                      <span className="mb-roster-n">{i + 1}</span>
                      <Avatar name={s.name} mediaId={s.avatarId} size={40} />
                      <span className="mb-roster-name"><strong>{s.name}</strong>{s.nickname && <small>“{s.nickname}”</small>}</span>
                      <span className="mb-roster-role">{s.classRole}</span>
                      <span className="mb-roster-bd">{bd ? `🎂 ${bd.day}/${bd.month}` : ""}</span>
                      <Icon name="arrowRight" size={16} />
                    </a>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="st-grid">
              {list.map((s, i) => <StudentCard key={s.id} s={s} index={i} />)}
            </div>
          )}
        </section>

        {site.members.length > 0 && (
          <section className="pg-section is-tight">
            <SectionHead kicker={L("Tài khoản", "Accounts")} title={L("Thành viên đã đăng ký trên web", "Registered website members")} subtitle={L("Những tài khoản đang dùng Chat 6A7 và các tính năng tương tác.", "Accounts using Chat 6A7 and interactive features.")} />
            <div className="mb-accounts">
              {site.members.map((m) => (
                <div key={m.id} className="mb-account" data-reveal="up">
                  <Avatar name={m.displayName} mediaId={site.accounts[m.id]} size={40} />
                  <span><strong>{m.displayName}</strong><small>@{m.username}{m.role === "teacher" ? ` · ${L("Giáo viên", "Teacher")}` : ""}</small></span>
                  <span className={`mb-presence is-${m.presence}`} title={m.presence} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      <Picker open={pickerOpen} onClose={() => { setPickerOpen(false); if (route.query.pick) setQuery({ pick: "" }); }} students={site.students} />
    </>
  );
}

/* ---------- Profile self-edit for the linked account ---------- */
function EditOwnProfile({ open, onClose, student }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [form, setForm] = useState({ nickname: "", intro: "", quote: "", interests: "" });
  const [busy, setBusy] = useState(false);
  const [avatarId, setAvatarId] = useState("");
  useEffect(() => {
    if (open) {
      setForm({ nickname: student.nickname || "", intro: student.intro || "", quote: student.quote || "", interests: (student.interests || []).join(", ") });
      setAvatarId(student.avatarId || "");
    }
  }, [open, student]);
  const onAvatar = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const p = await prepareImage(file, { maxSide: 640, thumbSide: 160 });
      const m = await uploadDataUrl(p.full.dataUrl, { name: "avatar", width: p.full.width, height: p.full.height });
      setAvatarId(m.id);
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await v2(`/c/students?id=${encodeURIComponent(student.id)}`, { method: "PATCH", body: { ...form, interests: form.interests.split(","), avatarId } });
      site.patchLocal("students", res.doc);
      showToast(L("Đã cập nhật hồ sơ.", "Profile updated."), { type: "success" });
      onClose();
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <Modal open={open} onClose={onClose} title={L("Chỉnh sửa hồ sơ của tôi", "Edit my profile")}>
      <form onSubmit={save}>
        <div className="ui-row" style={{ marginBottom: 14 }}>
          <Avatar name={student.name} mediaId={avatarId} size={72} ring />
          <label className="ui-btn is-secondary is-sm">
            <Icon name="upload" size={14} /> {L("Đổi ảnh đại diện", "Change avatar")}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => onAvatar(e.target.files?.[0])} />
          </label>
        </div>
        <Field label={L("Biệt danh", "Nickname")} id="eo-nick"><input id="eo-nick" className="ui-input" maxLength={40} value={form.nickname} onChange={set("nickname")} /></Field>
        <Field label={L("Giới thiệu bản thân", "About me")} id="eo-intro" counter={`${form.intro.length}/800`}><textarea id="eo-intro" className="ui-input" maxLength={800} rows={4} value={form.intro} onChange={set("intro")} /></Field>
        <Field label={L("Câu nói yêu thích (in trong kỷ yếu)", "Favourite quote (printed in the yearbook)")} id="eo-quote"><input id="eo-quote" className="ui-input" maxLength={200} value={form.quote} onChange={set("quote")} /></Field>
        <Field label={L("Sở thích (phân cách dấu phẩy)", "Interests (comma separated)")} id="eo-int"><input id="eo-int" className="ui-input" value={form.interests} onChange={set("interests")} /></Field>
        <div className="ui-modal-actions">
          <Button variant="ghost" onClick={onClose}>{L("Hủy", "Cancel")}</Button>
          <Button type="submit" loading={busy} icon="check">{L("Lưu", "Save")}</Button>
        </div>
      </form>
    </Modal>
  );
}

const foldName = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").trim().toLowerCase();

function StudentFriendAction({ student, user, onOpenAuth }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const linkedAccount = useMemo(() => {
    const members = site.members || [];
    if (student.username) {
      const byU = members.find((m) => String(m.username || "").toLowerCase() === String(student.username).toLowerCase());
      if (byU) return byU;
    }
    const targetName = foldName(student.name);
    if (!targetName) return null;
    return members.find((m) => foldName(m.displayName) === targetName || foldName(m.username) === targetName) || null;
  }, [site.members, student.username, student.name]);

  const targetUsername = linkedAccount?.username || student.username || "";
  const targetId = linkedAccount?.id || "";
  const [rel, setRel] = useState(null);
  const [streak, setStreak] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!user || (!targetId && !targetUsername)) return;
    try {
      const [r, sr] = await Promise.all([
        apiRequest("/api/friends"),
        apiRequest("/api/streaks").catch(() => ({ items: [] }))
      ]);
      const f = r.friends || {};
      const match = (x) =>
        x.user &&
        ((targetId && x.user.id === targetId) ||
          (targetUsername && String(x.user.username || "").toLowerCase() === String(targetUsername).toLowerCase()));
      const fr = (f.friends || []).find(match);
      const inc = (f.incoming || []).find(match);
      const out = (f.outgoing || []).find(match);
      if (fr) {
        setRel({ state: "friend", dmChannel: fr.dmChannel });
        setStreak((sr.items || []).find((x) => x.friendId === fr.user.id) || null);
      } else if (inc) {
        setRel({ state: "incoming", requestId: inc.requestId });
      } else if (out) {
        setRel({ state: "outgoing" });
      } else {
        setRel({ state: "none" });
      }
    } catch {
      setRel(null);
    }
  }, [user, targetId, targetUsername]);

  useEffect(() => {
    setRel(null);
    setStreak(null);
    if (user && (targetId || targetUsername) && user.id !== targetId) refresh();
  }, [user, targetId, targetUsername, refresh]);

  if (!targetUsername) return null;
  if (user && (user.id === targetId || String(user.username || "").toLowerCase() === String(targetUsername).toLowerCase())) return null;

  if (!user) {
    return (
      <Button
        variant="primary"
        icon="users"
        onClick={() => {
          onOpenAuth?.("login");
          showToast(L("Đăng nhập để kết bạn nhé!", "Sign in to add friends!"));
        }}
      >
        ➕ {L("Kết bạn", "Add friend")}
      </Button>
    );
  }

  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      showToast(ok, { type: "success" });
      await refresh();
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (rel?.state === "friend") {
    return (
      <>
        <Button variant="primary" icon="chat" onClick={() => navigate(`/chat?channel=${encodeURIComponent(rel.dmChannel)}`)}>
          🤝 {L("Bạn bè · Nhắn tin", "Friends · Message")}{streak?.visible ? ` 🔥${streak.count}` : ""}
        </Button>
      </>
    );
  }
  if (rel?.state === "outgoing") {
    return <Button variant="soft" disabled>⏳ {L("Đã gửi lời mời", "Request sent")}</Button>;
  }
  if (rel?.state === "incoming") {
    return (
      <Button
        variant="primary"
        loading={busy}
        onClick={() => run(() => apiRequest("/api/friends/respond", { method: "POST", body: { requestId: rel.requestId, action: "accept" } }), L("Đã kết bạn!", "Friend added!"))}
      >
        ✅ {L("Chấp nhận kết bạn", "Accept request")}
      </Button>
    );
  }
  return (
    <Button
      variant="primary"
      loading={busy}
      onClick={() => run(() => apiRequest("/api/friends/request", { method: "POST", body: { username: targetUsername } }), L("Đã gửi lời mời kết bạn!", "Friend request sent!"))}
    >
      ➕ {L("Kết bạn", "Add friend")}
    </Button>
  );
}

function Profile({ id, user, onOpenProject, onOpenAuth }) {
  const { L, lang } = useI18n();
  const site = useSite();
  const lb = useLightbox();
  const s = site.studentById(id);
  const [editing, setEditing] = useState(false);
  usePageMeta(s ? s.name : L("Thành viên", "Member"), s?.intro);
  if (!s) {
    return (
      <div className="ui-container pg-pad">
        <EmptyState icon="🙈" title={L("Không tìm thấy thành viên này", "Member not found")} action={<Button href="/members">{L("Về danh sách lớp", "Back to members")}</Button>} />
      </div>
    );
  }
  const bd = nextBirthday(s.birthday);
  const photos = site.published.filter((m) => (m.people || []).includes(s.id));
  const greetings = site.guestbook.filter((g) => g.toStudentId === s.id && g.status !== "hidden");
  const linkedProjects = (site.projects || []).filter((p) => s.username && p.authorUsername && p.authorUsername.toLowerCase() === s.username.toLowerCase());
  const isMe = user && s.username && user.username.toLowerCase() === s.username.toLowerCase();
  const idx = site.students.findIndex((x) => x.id === s.id);
  const prev = site.students[idx - 1];
  const next = site.students[idx + 1];
  return (
    <div className="pg-profile">
      <div className="ui-container pg-pad">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Thành viên", "Members"), href: "/members" }, { label: s.name }]} />
        <header className="pf-hero">
          <TiltCard className="pf-avatar-stage" max={14}>
            <span className="pf-avatar-glow" aria-hidden="true" />
            <Avatar name={s.name} mediaId={s.avatarId} size={180} className="pf-avatar" />
            <span className="pf-orbit" aria-hidden="true"><i /><i /><i /></span>
          </TiltCard>
          <div className="pf-info">
            {s.classRole && <p className="ui-kicker">{s.classRole}</p>}
            <h1 className="ui-h1">{s.name}</h1>
            {s.nickname && <p className="pf-nick ui-serif">“{s.nickname}”</p>}
            {s.intro && <p className="pf-intro">{s.intro}</p>}
            {(s.interests || []).length > 0 && (
              <div className="ui-chips" style={{ marginTop: 14 }}>
                {s.interests.map((i) => <a key={i} className="ui-chip" href={`/members?interest=${encodeURIComponent(i)}`}>#{i}</a>)}
              </div>
            )}
            <div className="ui-row" style={{ marginTop: 18 }}>
              {isMe && <Button icon="user" onClick={() => setEditing(true)}>{L("Sửa hồ sơ của tôi", "Edit my profile")}</Button>}
              {!isMe && <StudentFriendAction student={s} user={user} onOpenAuth={onOpenAuth} />}
              {photos.length > 0 && <Button variant="soft" icon="play" onClick={() => lb.open(photos, 0, { autoplay: true })}>{L("Trình chiếu kỷ niệm", "Play slideshow")}</Button>}
              <Button variant="secondary" icon="chat" href={`/guestbook?to=${s.id}`}>{L("Gửi lời chúc", "Send a greeting")}</Button>
            </div>
          </div>
          {bd && (
            <div className="pf-bday ui-card is-neu">
              <p className="ui-kicker">🎂 {L("Sinh nhật", "Birthday")}</p>
              <strong>{bd.date.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { day: "numeric", month: "long" })}</strong>
              {bd.days === 0 && <p className="pf-bday-today">{L("Hôm nay! Chúc mừng sinh nhật 🎉", "Today! Happy birthday 🎉")}</p>}
            </div>
          )}
        </header>

        <div className="pf-stats" data-reveal="up">
          <div className="pf-stat ui-card"><strong>{photos.length}</strong><span>{L("Kỷ niệm", "Memories")}</span></div>
          <div className="pf-stat ui-card"><strong>{greetings.length}</strong><span>{L("Lời chúc", "Greetings")}</span></div>
          <div className="pf-stat ui-card"><strong>{linkedProjects.length}</strong><span>{L("Dự án", "Projects")}</span></div>
        </div>

        {s.quote && (
          <blockquote className="pf-quote ui-serif" data-reveal="blur">“{s.quote}”</blockquote>
        )}

        <section className="pg-section is-tight">
          <SectionHead
            kicker={L("Kỷ niệm cá nhân", "Personal memories")}
            title={L(`Những khoảnh khắc có ${s.nickname || s.name}`, `Moments with ${s.nickname || s.name}`)}
            action={photos.length > 0 && <Button variant="soft" size="sm" icon="play" onClick={() => lb.open(photos, 0, { autoplay: true })}>{L("Trình chiếu", "Slideshow")}</Button>}
          />
          {photos.length ? (
            <MasonryGrid items={photos} />
          ) : (
            <EmptyState icon="📷" title={L("Chưa có ảnh nào gắn với bạn ấy", "No tagged photos yet")} text={L("Khi đăng kỷ niệm, hãy chọn “Có mặt trong ảnh” để ảnh xuất hiện tại đây.", "When adding a memory, tag the people in it so it shows up here.")} />
          )}
        </section>

        {linkedProjects.length > 0 && (
          <section className="pg-section is-tight">
            <SectionHead kicker={L("Sáng tạo cá nhân", "Personal creations")} title={L("Dự án đã xuất bản", "Published projects")} />
            <div className="ui-grid c3">
              {linkedProjects.map((p, i) => (
                <TiltCard key={p.id} className="hm-proj ui-card" data-reveal="up" style={{ "--d": `${i * 60}ms` }}>
                  <div className="hm-proj-thumb">
                    {p.thumbnailData ? <img src={p.thumbnailData} alt={p.title} loading="lazy" /> : <Icon name={p.category === "game" ? "gamepad" : p.category === "art" ? "palette" : "code"} size={30} />}
                  </div>
                  <span className="hm-proj-cat">{String(p.category || "project").toUpperCase()}</span>
                  <h3 className="ui-card-title">{p.title}</h3>
                  {p.description && <p className="ui-card-sub">{p.description}</p>}
                  <div className="ui-row" style={{ marginTop: 10 }}>
                    {onOpenProject && <Button size="sm" onClick={() => onOpenProject(p.id)}>{L("Xem dự án", "Open")}</Button>}
                    {p.slug && (
                      <a href={`/${p.slug}`} target="_blank" rel="noopener noreferrer" className="ui-btn is-ghost is-sm">
                        /{p.slug} <Icon name="external" size={13} />
                      </a>
                    )}
                  </div>
                </TiltCard>
              ))}
            </div>
          </section>
        )}

        {greetings.length > 0 && (
          <section className="pg-section is-tight">
            <SectionHead kicker={L("Lời chúc", "Greetings")} title={L("Bạn bè gửi lời chúc", "Notes from friends")} />
            <div className="gb-wall">
              {greetings.map((g) => (
                <article key={g.id} className={`gb-note is-${g.color}`} data-reveal="up">
                  <p>{g.message}</p>
                  <small>— {g.name}</small>
                </article>
              ))}
            </div>
          </section>
        )}

        <nav className="pf-pager" aria-label={L("Thành viên khác", "Other members")}>
          {prev ? <a href={`/members/${prev.id}`} className="ui-card is-hover"><small>← {L("Trước", "Previous")}</small><strong>{prev.name}</strong></a> : <span />}
          {next ? <a href={`/members/${next.id}`} className="ui-card is-hover is-next"><small>{L("Tiếp", "Next")} →</small><strong>{next.name}</strong></a> : <span />}
        </nav>
      </div>
      {isMe && <EditOwnProfile open={editing} onClose={() => setEditing(false)} student={s} />}
    </div>
  );
}

export default function Members({ route, user, onOpenProject, onOpenAuth }) {
  if (route.param) return <Profile id={route.param} user={user} onOpenProject={onOpenProject} onOpenAuth={onOpenAuth} />;
  return <Directory route={route} />;
}
