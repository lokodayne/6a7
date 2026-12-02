import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { memorySrc, memoryThumb, useSite } from "../app/SiteDataContext";
import { activity, useActivity } from "../app/activity";
import { uploadMemoryFile, v2 } from "../lib/media";
import { Button, Field, Modal, TiltCard, formatDate } from "./primitives";
import { useLightbox } from "./Lightbox";
import { sfx } from "../shell/audio";

export const MEMORY_CATEGORIES = [
  { value: "class-photo", icon: "🏫", vi: "Ảnh lớp", en: "Class photo" },
  { value: "event", icon: "🎊", vi: "Sự kiện", en: "Event" },
  { value: "study", icon: "📚", vi: "Học tập", en: "Study" },
  { value: "sport", icon: "⚽", vi: "Thể thao", en: "Sports" },
  { value: "trip", icon: "🚌", vi: "Dã ngoại", en: "Field trip" },
  { value: "celebration", icon: "🎂", vi: "Lễ kỷ niệm", en: "Celebration" },
  { value: "daily-life", icon: "☀️", vi: "Đời thường", en: "Daily life" },
  { value: "art", icon: "🎨", vi: "Văn nghệ & Mỹ thuật", en: "Arts & crafts" },
  { value: "other", icon: "✨", vi: "Khác", en: "Other" }
];

export function memTitle(m, lang) {
  return lang === "en" && m.titleEn ? m.titleEn : m.title;
}

export function FavButton({ id, className = "" }) {
  const { L } = useI18n();
  const act = useActivity();
  const on = act.favorites.includes(id);
  return (
    <button
      type="button"
      className={`ui-fav${on ? " is-on" : ""} ${className}`}
      aria-pressed={on}
      aria-label={on ? L("Bỏ yêu thích", "Remove favorite") : L("Yêu thích", "Add to favorites")}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        sfx(on ? "tap" : "success");
        activity.toggleFavorite(id);
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 4.4 2.5.8-1.3 2.3-2.5 4.4-2.5 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z" />
      </svg>
    </button>
  );
}

export function MemoryCard({ m, list, index, size = "md", showMeta = true }) {
  const { L, lang } = useI18n();
  const lb = useLightbox();
  const site = useSite();
  const thumb = memoryThumb(m);
  const imgRef = useRef(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
    else setLoaded(false);
  }, [thumb]);
  const ratio = m.width && m.height ? `${m.width} / ${m.height}` : "4 / 3";
  const reactCount = Object.values(m.reactions || {}).reduce((s, l) => s + (Array.isArray(l) ? l.length : 0), 0);
  const comments = site.commentCounts[`memory:${m.id}`] || 0;
  return (
    <TiltCard
      as="article"
      max={6}
      className={`mem-card is-${size}${m.status === "pending" ? " is-pending" : ""}`}
      data-reveal="up"
      style={{ "--d": `${(index % 8) * 45}ms` }}
    >
      <button type="button" className="mem-hit" onClick={() => lb.open(list || [m], list ? index : 0)} aria-label={`${L("Xem", "View")}: ${memTitle(m, lang)}`}>
        <span className="mem-media" style={{ aspectRatio: ratio }}>
          {thumb ? (
            <img
              ref={imgRef}
              src={thumb}
              alt={memTitle(m, lang)}
              className={loaded ? "is-loaded" : ""}
              onLoad={() => setLoaded(true)}
              onError={() => setLoaded(true)}
              loading="lazy"
              decoding="async"
              width={m.width || 800}
              height={m.height || 600}
            />
          ) : m.kind === "video" && memorySrc(m) ? (
            <video src={`${memorySrc(m)}#t=0.5`} muted playsInline preload="metadata" className="mem-vid-thumb" />
          ) : (
            <span className="mem-noimg"><Icon name="video" size={28} /></span>
          )}
          {(m.kind === "video" || m.kind === "youtube") && (
            <span className="mem-play" aria-hidden="true"><Icon name="play" size={18} filled /></span>
          )}
          {m.status === "pending" && <span className="mem-flag">{L("Chờ duyệt", "Pending")}</span>}
        </span>
      </button>
      <FavButton id={m.id} className="mem-fav" />
      {showMeta && (
        <a className="mem-meta" href={m.builtin ? undefined : `/memories/${m.id}`} onClick={(e) => { if (m.builtin) { e.preventDefault(); lb.open(list || [m], list ? index : 0); } }}>
          <span className="mem-title">{memTitle(m, lang)}</span>
          <span className="mem-sub">
            {m.takenAt ? formatDate(m.takenAt, lang, { day: "numeric", month: "short", year: "numeric" }) : (m.tags || [])[0] || ""}
            {reactCount > 0 && <span className="mem-stat">❤ {reactCount}</span>}
            {comments > 0 && <span className="mem-stat">💬 {comments}</span>}
          </span>
        </a>
      )}
    </TiltCard>
  );
}

export function MasonryGrid({ items, size }) {
  return (
    <div className="mem-masonry">
      {items.map((m, i) => (
        <MemoryCard key={m.id} m={m} list={items} index={i} size={size} />
      ))}
    </div>
  );
}

/* ---------- Upload / edit a memory ---------- */
const EMPTY = { title: "", caption: "", category: "", takenAt: "", tags: "", place: "", albumIds: [], eventId: "", people: [], featured: false, kind: "image", youtubeUrl: "" };

export function MemoryEditor({ open, onClose, initial, onSaved }) {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [form, setForm] = useState(EMPTY);
  const [media, setMedia] = useState(null); // { mediaId, thumbId, kind, width, height, preview }
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [dragOver, setDragOver] = useState(false);
  const isEdit = Boolean(initial?.id);
  const isStaff = site.viewer.isStaff;

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (initial) {
      setForm({
        ...EMPTY,
        ...initial,
        tags: (initial.tags || []).join(", "),
        youtubeUrl: initial.youtubeId ? `https://youtu.be/${initial.youtubeId}` : ""
      });
      setMedia(initial.mediaId ? { mediaId: initial.mediaId, thumbId: initial.thumbId, kind: initial.kind, width: initial.width, height: initial.height, preview: memoryThumb(initial) } : null);
    } else {
      setForm(EMPTY);
      setMedia(null);
    }
  }, [open, initial]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e && e.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));

  const onFile = async (file) => {
    if (!file) return;
    setUploading(true);
    setErrors((er) => ({ ...er, media: "" }));
    try {
      const out = await uploadMemoryFile(file);
      setMedia({ ...out, preview: URL.createObjectURL(file) });
      setForm((f) => ({ ...f, kind: out.kind, title: f.title || file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80) }));
      showToast(L("Đã tải tệp lên.", "File uploaded."), { type: "success" });
    } catch (err) {
      setErrors((er) => ({ ...er, media: err.message }));
    } finally {
      setUploading(false);
    }
  };

  const runAi = async () => {
    if (!media?.mediaId || media.kind !== "image") return;
    setAiBusy(true);
    try {
      const out = await v2("/ai/caption", { method: "POST", body: { mediaId: media.mediaId, lang, hint: form.caption } });
      setForm((f) => ({
        ...f,
        title: out.title || f.title,
        caption: out.caption || f.caption,
        category: out.category || f.category,
        tags: Array.from(new Set([...String(f.tags).split(",").map((t) => t.trim()).filter(Boolean), ...(out.tags || [])].filter(Boolean))).join(", ")
      }));
      showToast(L("AI đã gợi ý tiêu đề, chú thích và thẻ. Bạn có thể chỉnh lại.", "AI suggested a title, caption and tags. Feel free to edit."), { type: "success" });
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setAiBusy(false);
    }
  };

  const validate = () => {
    const er = {};
    if (!form.title.trim()) er.title = L("Vui lòng nhập tiêu đề.", "Please add a title.");
    if (form.kind === "youtube") {
      if (!/youtu\.?be/.test(form.youtubeUrl)) er.media = L("Dán liên kết YouTube hợp lệ.", "Paste a valid YouTube link.");
    } else if (!media?.mediaId) er.media = L("Vui lòng chọn ảnh hoặc video.", "Please choose a photo or video.");
    setErrors(er);
    return !Object.keys(er).length;
  };

  const save = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    const body = {
      ...form,
      tags: String(form.tags).split(",").map((t) => t.trim()).filter(Boolean),
      mediaId: form.kind === "youtube" ? "" : media.mediaId,
      thumbId: form.kind === "youtube" ? "" : media.thumbId,
      width: media?.width || 0,
      height: media?.height || 0,
      youtubeId: form.youtubeUrl
    };
    try {
      const res = isEdit
        ? await v2(`/c/memories?id=${encodeURIComponent(initial.id)}`, { method: "PATCH", body })
        : await v2("/c/memories", { method: "POST", body });
      site.patchLocal("memories", res.doc);
      showToast(
        res.doc.status === "pending"
          ? L("Đã gửi! Kỷ niệm sẽ hiển thị sau khi giáo viên/quản trị viên duyệt.", "Submitted! It will appear after a teacher/admin approves it.")
          : L("Đã lưu kỷ niệm.", "Memory saved."),
        { type: "success" }
      );
      onSaved?.(res.doc);
      onClose();
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const toggleIn = (k, id) => setForm((f) => ({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id] }));

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? L("Sửa kỷ niệm", "Edit memory") : L("Thêm kỷ niệm mới", "Add a memory")} size="lg">
      <form className="me-form" onSubmit={save} noValidate>
        <div className="me-left">
          <div className="ui-seg-mini" role="radiogroup" aria-label={L("Loại", "Type")}>
            {[
              ["image", L("Ảnh / Video", "Photo / Video")],
              ["youtube", "YouTube"]
            ].map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={form.kind === k || (k === "image" && form.kind === "video")} className={form.kind === k || (k === "image" && form.kind === "video") ? "is-active" : ""} onClick={() => setForm((f) => ({ ...f, kind: k === "image" ? media?.kind || "image" : "youtube" }))}>
                {label}
              </button>
            ))}
          </div>
          {form.kind === "youtube" ? (
            <Field label={L("Liên kết YouTube", "YouTube link")} id="me-yt" error={errors.media} required>
              <input id="me-yt" className="ui-input" value={form.youtubeUrl} onChange={set("youtubeUrl")} placeholder="https://youtu.be/..." />
            </Field>
          ) : (
            <label
              className={`me-drop${dragOver ? " is-over" : ""}${errors.media ? " has-error" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); onFile(e.dataTransfer.files?.[0]); }}
            >
              <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" onChange={(e) => onFile(e.target.files?.[0])} className="sr-only" />
              {media?.preview ? (
                media.kind === "video" && !media.thumbId ? <video src={media.preview} muted /> : <img src={media.preview} alt="" />
              ) : (
                <span className="me-drop-empty">
                  <Icon name="upload" size={26} />
                  <strong>{L("Chọn hoặc kéo thả ảnh / video", "Choose or drop a photo / video")}</strong>
                  <small>{L("Ảnh được tự động nén WebP. Video tối đa 3 MB.", "Photos are auto-compressed to WebP. Videos up to 3 MB.")}</small>
                </span>
              )}
              {uploading && <span className="me-drop-busy"><span className="ui-spinner" /> {L("Đang xử lý...", "Processing...")}</span>}
            </label>
          )}
          {errors.media && form.kind !== "youtube" && <p className="ui-field-error" role="alert">{errors.media}</p>}
          {media?.kind === "image" && form.kind !== "youtube" && (
            <div className="me-ai">
              <Button variant="secondary" size="sm" icon="sparkles" loading={aiBusy} onClick={runAi} disabled={!site.aiEnabled}>
                {L("AI viết chú thích & gắn thẻ", "AI caption & tags")}
              </Button>
              <small>
                {site.aiEnabled
                  ? L("Dùng AI thật để mô tả ảnh, phân loại & gắn thẻ. Hãy kiểm tra lại trước khi lưu.", "Uses a real AI model to describe, categorize and tag the photo. Review before saving.")
                  : L("AI chưa bật: quản trị viên cần đặt ANTHROPIC_API_KEY hoặc GEMINI_API_KEY trên máy chủ.", "AI is off: the admin must set ANTHROPIC_API_KEY or GEMINI_API_KEY on the server.")}
              </small>
            </div>
          )}
        </div>

        <div className="me-right">
          <Field label={L("Tiêu đề", "Title")} id="me-title" error={errors.title} required counter={`${form.title.length}/120`}>
            <input id="me-title" className="ui-input" maxLength={120} value={form.title} onChange={set("title")} aria-invalid={Boolean(errors.title)} />
          </Field>
          <Field label={L("Chú thích", "Caption")} id="me-cap" counter={`${form.caption.length}/1200`}>
            <textarea id="me-cap" className="ui-input" rows={3} maxLength={1200} value={form.caption} onChange={set("caption")} />
          </Field>
          <div className="ui-row-2">
            <Field label={L("Ngày chụp", "Date taken")} id="me-date">
              <input id="me-date" type="date" className="ui-input" value={form.takenAt} onChange={set("takenAt")} />
            </Field>
            <Field label={L("Địa điểm", "Place")} id="me-place">
              <input id="me-place" className="ui-input" value={form.place} onChange={set("place")} />
            </Field>
          </div>
          <div className="ui-row-2">
            <Field label={L("Phân loại thông minh", "Smart category")} id="me-cat">
              <select id="me-cat" className="ui-input" value={form.category || ""} onChange={set("category")}>
                <option value="">{L("Tự động nhận diện", "Auto-detect")}</option>
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.icon} {L(c.vi, c.en)}</option>
                ))}
              </select>
            </Field>
            <Field label={L("Thẻ (phân cách bằng dấu phẩy)", "Tags (comma separated)")} id="me-tags">
              <input id="me-tags" className="ui-input" value={form.tags} onChange={set("tags")} placeholder={L("ví dụ: thể thao, ngoại khóa", "e.g. sports, field trip")} />
            </Field>
          </div>
          <details className="me-more">
            <summary>{L("Thêm chi tiết: album, sự kiện, người trong ảnh...", "More: albums, event, people...")}</summary>
            {site.albums.filter((a) => !a.builtin).length > 0 && (
              <Field label="Album">
                <div className="me-chips">
                  {site.albums.filter((a) => !a.builtin).map((a) => (
                    <button key={a.id} type="button" className={`ui-chip${form.albumIds.includes(a.id) ? " is-active" : ""}`} onClick={() => toggleIn("albumIds", a.id)}>
                      {a.title}
                    </button>
                  ))}
                </div>
              </Field>
            )}
            {site.events.length > 0 && (
              <Field label={L("Sự kiện", "Event")} id="me-ev">
                <select id="me-ev" className="ui-input" value={form.eventId} onChange={set("eventId")}>
                  <option value="">—</option>
                  {site.events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                </select>
              </Field>
            )}
            {site.students.length > 0 && (
              <Field label={L("Có mặt trong ảnh", "People in this memory")}>
                <div className="me-chips">
                  {site.students.map((s) => (
                    <button key={s.id} type="button" className={`ui-chip${form.people.includes(s.id) ? " is-active" : ""}`} onClick={() => toggleIn("people", s.id)}>
                      {s.nickname || s.name}
                    </button>
                  ))}
                </div>
              </Field>
            )}
            {isStaff && (
              <label className="ui-check">
                <input type="checkbox" checked={Boolean(form.featured)} onChange={set("featured")} />
                <span>{L("Nổi bật trên trang chủ", "Feature on the home page")}</span>
              </label>
            )}
          </details>
          {!isStaff && !isEdit && (
            <p className="ui-note">{L("Kỷ niệm của thành viên sẽ được giáo viên hoặc quản trị viên duyệt trước khi hiển thị công khai.", "Member uploads are reviewed by a teacher or admin before going public.")}</p>
          )}
          <div className="ui-modal-actions">
            <Button variant="ghost" onClick={onClose}>{L("Hủy", "Cancel")}</Button>
            <Button type="submit" loading={saving} disabled={uploading} icon="check">
              {isEdit ? L("Lưu thay đổi", "Save changes") : L("Đăng kỷ niệm", "Publish")}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export { memorySrc, memoryThumb };
