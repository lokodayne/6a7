import React, { useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { memoryThumb, useSite } from "../app/SiteDataContext";
import { usePageMeta } from "../app/meta";
import { v2 } from "../lib/media";
import { Avatar, Breadcrumbs, Button, EmptyState, Field, IconButton, PageHero, formatDate, useConfirm } from "../ui/primitives";
import { memTitle } from "../ui/memory";
import { useLightbox } from "../ui/Lightbox";
import { useDragRotate } from "../ui/motion";

/* ---------- Virtual memory room: four walls of photos, drag to look around ---------- */
export function MemoryRoom() {
  const { L, lang } = useI18n();
  const site = useSite();
  const lb = useLightbox();
  const [ref, angle, rotateBy] = useDragRotate({ sensitivity: 0.3 });
  const photos = site.published.filter((m) => m.kind === "image").slice(0, 16);
  if (!photos.length) return <EmptyState icon="🖼️" title={L("Phòng trưng bày đang trống", "The gallery room is empty")} />;
  const walls = [0, 1, 2, 3].map((w) => photos.filter((_, i) => i % 4 === w));
  return (
    <div className="yb-room-wrap">
      <div className="yb-room" ref={ref} tabIndex={0} aria-label={L("Phòng kỷ niệm 3D — kéo để nhìn xung quanh", "3D memory room — drag to look around")}>
        <div className="yb-room-cube" style={{ transform: `translateZ(var(--room-z)) rotateY(${-angle}deg)` }}>
          {walls.map((list, w) => (
            <div key={w} className="yb-wall" style={{ transform: `rotateY(${w * 90}deg) translateZ(calc(var(--room-z) * -1))` }}>
              {list.map((m) => (
                <button key={m.id} type="button" className="yb-frame" tabIndex={-1} onClick={() => lb.open(photos, photos.indexOf(m))} aria-label={memTitle(m, lang)}>
                  <img src={memoryThumb(m)} alt="" loading="lazy" draggable="false" />
                </button>
              ))}
            </div>
          ))}
          <div className="yb-floor" aria-hidden="true" />
        </div>
      </div>
      <div className="ui-row mm-wall-ctrl">
        <IconButton icon="chevronLeft" label={L("Quay trái", "Turn left")} onClick={() => rotateBy(-90)} />
        <span className="ui-muted">{L("Kéo hoặc dùng ← → để quay", "Drag or use ← → to turn")}</span>
        <IconButton icon="arrowRight" label={L("Quay phải", "Turn right")} onClick={() => rotateBy(90)} />
      </div>
    </div>
  );
}

/* ---------- Digital time capsule ---------- */
export function TimeCapsule({ user, onOpenAuth }) {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const minDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ title: "", message: "", openAt: "" });
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!user) return onOpenAuth("login");
    const er = {};
    if (f.message.trim().length < 5) er.message = L("Lá thư cần ít nhất 5 ký tự.", "The letter needs at least 5 characters.");
    if (!f.openAt) er.openAt = L("Chọn ngày mở hộp.", "Choose an opening date.");
    setErr(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await v2("/capsules", { method: "POST", body: { ...f, openAt: new Date(`${f.openAt}T08:00:00`).toISOString() } });
      site.patchLocal("capsules", { ...r.doc, isOpen: false });
      setF({ title: "", message: "", openAt: "" });
      showToast(L("Đã niêm phong lá thư vào hộp thời gian 🔒", "Your letter is sealed in the time capsule 🔒"), { type: "success" });
    } catch (e2) {
      showToast(e2.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const del = async (c) => {
    if (!(await confirm({ title: L("Xóa lá thư?", "Delete letter?"), text: c.title, danger: true }))) return;
    try {
      await v2(`/capsules?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      site.removeLocal("capsules", c.id);
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  const sealed = site.capsules.filter((c) => !c.isOpen).sort((a, b) => a.openAt.localeCompare(b.openAt));
  const opened = site.capsules.filter((c) => c.isOpen);
  return (
    <div className="tc">
      <form className="ui-card is-neu tc-form" onSubmit={submit} noValidate>
        <h3 className="ui-h3">✉️ {L("Viết thư gửi tương lai", "Write to the future")}</h3>
        <p className="ui-muted">{L("Lá thư được niêm phong trên máy chủ và chỉ mở khi đến ngày bạn chọn.", "Your letter is sealed on the server and only opens on the date you choose.")}</p>
        <Field label={L("Tiêu đề", "Title")} id="tc-t"><input id="tc-t" className="ui-input" maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={L("Gửi 6A7 năm lớp 9", "To 6A7 in grade 9")} /></Field>
        <Field label={L("Lá thư", "Letter")} id="tc-m" required error={err.message} counter={`${f.message.length}/2000`}><textarea id="tc-m" className="ui-input" rows={5} maxLength={2000} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        <Field label={L("Ngày mở hộp", "Opening date")} id="tc-d" required error={err.openAt}><input id="tc-d" type="date" min={minDate} className="ui-input" value={f.openAt} onChange={(e) => setF({ ...f, openAt: e.target.value })} /></Field>
        <Button type="submit" icon="lock" loading={busy}>{user ? L("Niêm phong", "Seal it") : L("Đăng nhập để viết", "Sign in to write")}</Button>
      </form>
      <div className="tc-list">
        {sealed.length === 0 && opened.length === 0 && <EmptyState icon="⏳" title={L("Hộp thời gian đang trống", "The capsule is empty")} text={L("Hãy là người đầu tiên gửi thư cho tương lai.", "Be the first to write to the future.")} />}
        {sealed.map((c) => (
          <div key={c.id} className="tc-item is-sealed ui-card" data-reveal="up">
            <span className="tc-lock" aria-hidden="true">🔒</span>
            <div>
              <strong>{c.title}</strong>
              <small>{c.authorName} · {L("Mở ngày", "Opens")} {formatDate(c.openAt, lang)}</small>
              {c.message && <p className="tc-own">{L("(Chỉ bạn thấy) ", "(Only you) ")}{c.message}</p>}
            </div>
            {(site.viewer.isAdmin || (user && user.id === c.authorId)) && <IconButton icon="trash" size={14} label={L("Xóa", "Delete")} onClick={() => del(c)} />}
          </div>
        ))}
        {opened.map((c) => (
          <div key={c.id} className="tc-item is-open ui-card" data-reveal="up">
            <span className="tc-lock" aria-hidden="true">💌</span>
            <div>
              <strong>{c.title}</strong>
              <small>{c.authorName} · {L("Viết ngày", "Written")} {formatDate(c.createdAt, lang)}</small>
              <p>{c.message}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function DigitalYearbook() {
  const { L } = useI18n();
  const site = useSite();
  if (!site.students.length) return <EmptyState icon="🎓" title={L("Kỷ yếu cần danh sách lớp", "The yearbook needs the class roster")} text={L("Thêm hồ sơ thành viên trong trang Quản trị.", "Add member profiles from the Admin page.")} />;
  return (
    <>
      <div className="ui-row no-print" style={{ marginBottom: 16 }}>
        <Button variant="secondary" icon="print" onClick={() => window.print()}>{L("In / lưu PDF", "Print / save PDF")}</Button>
      </div>
      <div className="yb-grid">
        {site.students.map((s, i) => (
          <a key={s.id} href={`/members/${s.id}`} className="yb-card" data-reveal="up" style={{ "--d": `${(i % 6) * 40}ms` }}>
            <Avatar name={s.name} mediaId={s.avatarId} size={96} />
            <strong>{s.name}</strong>
            {s.nickname && <span className="yb-nick">“{s.nickname}”</span>}
            {s.classRole && <small>{s.classRole}</small>}
            {s.quote && <p className="ui-serif">“{s.quote}”</p>}
          </a>
        ))}
      </div>
    </>
  );
}

export default function Yearbook() {
  const { L } = useI18n();
  usePageMeta(L("Kỷ yếu", "Yearbook"), L("Kỷ yếu số tập thể lớp 6A7 – THCS Vân Đồn.", "Digital class yearbook for Class 6A7."));
  return (
    <>
      <PageHero
        kicker={L("Kỷ yếu số", "Digital yearbook")}
        title={L("Gói trọn tuổi học trò", "Our school days, bound together")}
        subtitle={L("Danh sách kỷ yếu tập thể lớp 6A7 cùng thầy chủ nhiệm — hỗ trợ in hoặc lưu PDF.", "The complete Class 6A7 yearbook with our homeroom teacher — ready to print or save as PDF.")}
      />
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Kỷ yếu", "Yearbook") }]} />
        <section className="pg-section is-tight">
          <DigitalYearbook />
        </section>
      </div>
    </>
  );
}
