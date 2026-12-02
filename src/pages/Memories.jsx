import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { academicYearOf, mediaUrl, memorySrc, memoryThumb, useSite } from "../app/SiteDataContext";
import { activity, useActivity } from "../app/activity";
import { navigate, setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { usePrefs } from "../app/PrefsContext";
import { Avatar, Breadcrumbs, Button, Chip, EmptyState, IconButton, PageHero, ReactionBar, SectionHead, Segmented, TiltCard, formatDate, timeAgo, useConfirm } from "../ui/primitives";
import { FavButton, MEMORY_CATEGORIES, MasonryGrid, MemoryCard, MemoryEditor, memTitle } from "../ui/memory";
import { useLightbox } from "../ui/Lightbox";
import { useDragRotate } from "../ui/motion";
import { v2 } from "../lib/media";
import { matches } from "../shell/CommandPalette";
import { sfx } from "../shell/audio";

const PAGE = 24;

/* ---------- Floating cards memory wall (#119) ---------- */
function FloatingWall({ items }) {
  const { L, lang } = useI18n();
  const lb = useLightbox();
  const shown = items.slice(0, 24);
  if (!shown.length) return null;
  return (
    <div className="mm-float-wall" aria-label={L("Bức tường thẻ kỷ niệm bay", "Floating memory cards wall")}>
      {shown.map((m, i) => {
        const rot = (((i * 37) % 11) - 5) * 0.85;
        const delay = (i % 6) * -0.9;
        return (
          <TiltCard
            key={m.id}
            as="article"
            max={9}
            className="mm-float-card"
            data-reveal="scale"
            style={{ "--rot": `${rot.toFixed(2)}deg`, "--delay": `${delay}s`, "--d": `${(i % 8) * 45}ms` }}
          >
            <button type="button" className="mm-float-hit" onClick={() => lb.open(shown, i)} aria-label={`${L("Xem", "View")}: ${memTitle(m, lang)}`}>
              <span className="mm-float-img">
                <img src={memoryThumb(m) || memorySrc(m)} alt={memTitle(m, lang)} loading="lazy" decoding="async" />
                {(m.kind === "video" || m.kind === "youtube") && (
                  <span className="mem-play" aria-hidden="true"><Icon name="play" size={16} filled /></span>
                )}
              </span>
              <span className="mm-float-cap">
                <strong>{memTitle(m, lang)}</strong>
                <small>{m.takenAt ? formatDate(m.takenAt, lang, { month: "short", year: "numeric" }) : (m.tags || []).slice(0, 2).map((t) => `#${t}`).join(" ")}</small>
              </span>
            </button>
            <FavButton id={m.id} className="mem-fav" />
          </TiltCard>
        );
      })}
    </div>
  );
}

/* ---------- 3D cylindrical photo wall ---------- */
export function PhotoWall({ items }) {
  const { L, lang } = useI18n();
  const lb = useLightbox();
  const { fxOn } = usePrefs();
  const shown = items.slice(0, 18);
  const [ref, angle, rotateBy] = useDragRotate({ autoSpin: fxOn ? 0.08 : 0, sensitivity: 0.25 });
  if (!shown.length) return null;
  const step = 360 / shown.length;
  const radius = Math.max(320, (shown.length * 230) / (2 * Math.PI));
  return (
    <div className="mm-wall-wrap">
      <div className="mm-wall" ref={ref} tabIndex={0} aria-label={L("Bức tường ảnh 3D — kéo để xoay", "3D photo wall — drag to rotate")}>
        <div className="mm-wall-ring" style={{ transform: `translateZ(${-radius}px) rotateY(${-angle}deg)` }}>
          {shown.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className="mm-wall-card"
              style={{ transform: `rotateY(${i * step}deg) translateZ(${radius}px)` }}
              onClick={() => lb.open(shown, i)}
              aria-label={memTitle(m, lang)}
              tabIndex={-1}
            >
              <img src={memoryThumb(m) || memorySrc(m)} alt="" loading="lazy" draggable="false" />
              <span>{memTitle(m, lang)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ui-row mm-wall-ctrl">
        <IconButton icon="chevronLeft" label={L("Xoay trái", "Rotate left")} onClick={() => rotateBy(-step)} />
        <span className="ui-muted">{L("Kéo, vuốt hoặc dùng phím ← →", "Drag, swipe or use ← →")}</span>
        <IconButton icon="arrowRight" label={L("Xoay phải", "Rotate right")} onClick={() => rotateBy(step)} />
      </div>
    </div>
  );
}

/* ---------- Gallery ---------- */
function Gallery({ route, user, onOpenAuth }) {
  const { L, lang } = useI18n();
  const site = useSite();
  const act = useActivity();
  const lb = useLightbox();
  const [editorOpen, setEditorOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const q = route.query.q || "";
  const [search, setSearch] = useState(q);
  const rawView = route.query.view || "grid";
  const view = ["grid", "float", "wall"].includes(rawView) ? rawView : "grid";
  const type = route.query.type || "";
  const category = route.query.category || "";
  const orient = route.query.orient || "";
  const tag = route.query.tag || "";
  const year = route.query.year || "";
  const month = route.query.month || "";
  const person = route.query.person || "";
  const sort = route.query.sort || "new";
  const only = route.query.only || "";
  usePageMeta(L("Kỷ niệm", "Memories"), L("Thư viện ảnh và video kỷ niệm của lớp 6A7.", "Class 6A7's photo and video memory library."));

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (search !== q) {
        setQuery({ q: search });
        if (search) activity.bump("searches");
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setLimit(PAGE), [route.key]);

  const all = site.published;
  const mine = user ? site.memories.filter((m) => m.status === "pending" && m.authorId === user.id) : [];
  const years = useMemo(() => Array.from(new Set(all.map((m) => academicYearOf(m.takenAt)).filter(Boolean))).sort().reverse(), [all]);
  const tags = useMemo(() => {
    const c = new Map();
    all.forEach((m) => (m.tags || []).forEach((t) => c.set(t, (c.get(t) || 0) + 1)));
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
  }, [all]);

  const filtered = useMemo(() => {
    const react = (m) => Object.values(m.reactions || {}).reduce((s, l) => s + l.length, 0);
    const matchOrient = (m) => {
      if (!orient) return true;
      const w = Number(m.width) || 0;
      const h = Number(m.height) || 0;
      if (!w || !h) return false;
      if (orient === "landscape") return w > h * 1.08;
      if (orient === "portrait") return h > w * 1.08;
      return Math.abs(w - h) <= Math.max(w, h) * 0.08;
    };
    let list = all.filter(
      (m) =>
        (!q || matches(`${m.title} ${m.titleEn || ""} ${m.caption} ${(m.tags || []).join(" ")} ${m.place || ""} ${m.category || ""}`, q)) &&
        (!type || (type === "video" ? m.kind === "video" || m.kind === "youtube" : m.kind === "image")) &&
        (!category || (m.category || "other") === category) &&
        matchOrient(m) &&
        (!tag || (m.tags || []).includes(tag)) &&
        (!year || academicYearOf(m.takenAt) === year) &&
        (!month || (m.takenAt || "").slice(5, 7) === month) &&
        (!person || (m.people || []).includes(person)) &&
        (only !== "fav" || act.favorites.includes(m.id)) &&
        (only !== "recent" || act.recent.includes(m.id))
    );
    if (only === "recent") list.sort((a, b) => act.recent.indexOf(a.id) - act.recent.indexOf(b.id));
    else if (sort === "old") list.sort((a, b) => String(a.takenAt || "9").localeCompare(String(b.takenAt || "9")));
    else if (sort === "loved") list.sort((a, b) => react(b) - react(a));
    else if (sort === "viewed") list.sort((a, b) => (b.views || 0) - (a.views || 0));
    else list.sort((a, b) => String(b.takenAt || b.createdAt || "").localeCompare(String(a.takenAt || a.createdAt || "")));
    return list;
  }, [all, q, type, category, orient, tag, year, month, person, sort, only, act.favorites, act.recent]);

  const recent = act.recent.map((id) => site.memoryById(id)).filter(Boolean).slice(0, 10);
  const activeFilters = [type, category, orient, tag, year, month, person, only].filter(Boolean).length + (q ? 1 : 0);
  const clearAll = () => {
    setSearch("");
    setQuery({ q: "", type: "", category: "", orient: "", tag: "", year: "", month: "", person: "", only: "", sort: "" });
  };

  const addMemory = () => (user ? setEditorOpen(true) : onOpenAuth("login"));

  return (
    <>
      <PageHero
        kicker={L("Thư viện kỷ niệm", "Memory library")}
        title={L("Mỗi bức ảnh, một câu chuyện", "Every photo, a story")}
        subtitle={L(`${all.length} khoảnh khắc đã được lưu giữ. Tìm kiếm, lọc, yêu thích và trình chiếu.`, `${all.length} moments preserved. Search, filter, favourite and play a slideshow.`)}
      >
        <Button icon="plus" magnetic onClick={addMemory}>{L("Thêm kỷ niệm", "Add memory")}</Button>
        <Button variant="secondary" icon="play" onClick={() => lb.open(filtered, 0, { autoplay: true })} disabled={!filtered.length}>{L("Trình chiếu", "Slideshow")}</Button>
      </PageHero>
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Kỷ niệm", "Memories") }]} />

        <div className="mm-toolbar ui-card is-glass">
          <label className="mb-search">
            <Icon name="search" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={L("Tìm tiêu đề, chú thích, thẻ, địa điểm...", "Search titles, captions, tags, places...")} aria-label={L("Tìm kỷ niệm", "Search memories")} />
            {search && <button type="button" className="ui-linkbtn" onClick={() => setSearch("")} aria-label={L("Xóa", "Clear")}>×</button>}
          </label>
          <Segmented
            value={view}
            onChange={(v) => setQuery({ view: v === "grid" ? "" : v })}
            label={L("Chế độ xem", "View mode")}
            options={[
              { value: "grid", label: L("Lưới", "Grid"), icon: "grid" },
              { value: "float", label: L("Thẻ bay", "Floating"), icon: "image" },
              { value: "wall", label: L("Tường 3D", "3D wall"), icon: "sparkles" }
            ]}
          />
        </div>

        <details className="mm-filters" open={activeFilters > 0}>
          <summary>
            <Icon name="sort" size={15} /> {L("Bộ lọc nâng cao", "Advanced filters")} {activeFilters > 0 && <span className="ui-chip-count">({activeFilters})</span>}
          </summary>
          <div className="mm-filter-grid">
            <label>
              <span>{L("Loại", "Type")}</span>
              <select className="ui-input" value={type} onChange={(e) => setQuery({ type: e.target.value })}>
                <option value="">{L("Tất cả", "All")}</option>
                <option value="image">{L("Ảnh", "Photos")}</option>
                <option value="video">{L("Video", "Videos")}</option>
              </select>
            </label>
            <label>
              <span>{L("Phân loại", "Category")}</span>
              <select className="ui-input" value={category} onChange={(e) => setQuery({ category: e.target.value })}>
                <option value="">{L("Tất cả", "All")}</option>
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.icon} {L(c.vi, c.en)}</option>
                ))}
              </select>
            </label>
            <label>
              <span>{L("Khung hình", "Orientation")}</span>
              <select className="ui-input" value={orient} onChange={(e) => setQuery({ orient: e.target.value })}>
                <option value="">{L("Tất cả", "All")}</option>
                <option value="landscape">{L("Ảnh ngang", "Landscape")}</option>
                <option value="portrait">{L("Ảnh dọc", "Portrait")}</option>
                <option value="square">{L("Ảnh vuông", "Square")}</option>
              </select>
            </label>
            <label>
              <span>{L("Năm học", "School year")}</span>
              <select className="ui-input" value={year} onChange={(e) => setQuery({ year: e.target.value })}>
                <option value="">{L("Tất cả", "All")}</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <label>
              <span>{L("Tháng", "Month")}</span>
              <select className="ui-input" value={month} onChange={(e) => setQuery({ month: e.target.value })}>
                <option value="">{L("Tất cả", "All")}</option>
                {Array.from({ length: 12 }).map((_, i) => {
                  const v = String(i + 1).padStart(2, "0");
                  return <option key={v} value={v}>{new Date(2024, i, 1).toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { month: "long" })}</option>;
                })}
              </select>
            </label>
            {site.students.length > 0 && (
              <label>
                <span>{L("Có mặt", "Person")}</span>
                <select className="ui-input" value={person} onChange={(e) => setQuery({ person: e.target.value })}>
                  <option value="">{L("Tất cả", "Everyone")}</option>
                  {site.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            <label>
              <span>{L("Sắp xếp", "Sort")}</span>
              <select className="ui-input" value={sort} onChange={(e) => setQuery({ sort: e.target.value === "new" ? "" : e.target.value })}>
                <option value="new">{L("Mới nhất", "Newest")}</option>
                <option value="old">{L("Cũ nhất", "Oldest")}</option>
                <option value="loved">{L("Được yêu thích", "Most loved")}</option>
                <option value="viewed">{L("Xem nhiều", "Most viewed")}</option>
              </select>
            </label>
          </div>
          {activeFilters > 0 && <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>{L("Xóa tất cả bộ lọc", "Clear all filters")}</Button>}
        </details>

        <div className="ui-chips is-scroll" role="group" aria-label={L("Lọc nhanh", "Quick filters")}>
          <Chip active={only === "fav"} icon="💙" count={act.favorites.length} onClick={() => setQuery({ only: only === "fav" ? "" : "fav" })}>{L("Yêu thích", "Favorites")}</Chip>
          <Chip active={only === "recent"} icon="🕘" count={act.recent.length} onClick={() => setQuery({ only: only === "recent" ? "" : "recent" })}>{L("Đã xem gần đây", "Recently viewed")}</Chip>
          {tags.map(([t, n]) => <Chip key={t} active={tag === t} count={n} onClick={() => setQuery({ tag: tag === t ? "" : t })}>#{t}</Chip>)}
        </div>

        {mine.length > 0 && (
          <div className="ui-note" style={{ marginTop: 14 }}>
            ⏳ {L(`Bạn có ${mine.length} kỷ niệm đang chờ duyệt.`, `You have ${mine.length} memories awaiting approval.`)}
          </div>
        )}

        <section className="pg-section is-tight" aria-live="polite">
          {all.length === 0 ? (
            <EmptyState icon="📷" title={L("Chưa có kỷ niệm nào", "No memories yet")} action={<Button icon="plus" onClick={addMemory}>{L("Thêm kỷ niệm đầu tiên", "Add the first memory")}</Button>} />
          ) : view === "float" ? (
            filtered.length ? <FloatingWall items={filtered} /> : <NoMatch onClear={clearAll} />
          ) : view === "wall" ? (
            filtered.length ? <PhotoWall items={filtered} /> : <NoMatch onClear={clearAll} />
          ) : filtered.length === 0 ? (
            <NoMatch onClear={clearAll} />
          ) : (
            <>
              <p className="mm-count">{L(`${filtered.length} kỷ niệm`, `${filtered.length} memories`)}</p>
              <MasonryGrid items={filtered.slice(0, limit)} />
              {filtered.length > limit && (
                <div style={{ textAlign: "center", marginTop: 20 }}>
                  <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
                    {L(`Xem thêm (${filtered.length - limit})`, `Load more (${filtered.length - limit})`)}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>

        {recent.length > 0 && only !== "recent" && (
          <section className="pg-section is-tight">
            <SectionHead kicker={L("Lịch sử", "History")} title={L("Bạn đã xem gần đây", "Recently viewed")} action={<Button variant="ghost" size="sm" onClick={() => activity.clearRecent()}>{L("Xóa lịch sử", "Clear history")}</Button>} />
            <div className="mm-recent">
              {recent.map((m, i) => <MemoryCard key={m.id} m={m} list={recent} index={i} size="sm" />)}
            </div>
          </section>
        )}
      </div>
      <MemoryEditor open={editorOpen} onClose={() => setEditorOpen(false)} />
    </>
  );
}

function NoMatch({ onClear }) {
  const { L } = useI18n();
  return <EmptyState icon="🔎" title={L("Không có kỷ niệm phù hợp", "No matching memories")} text={L("Thử bỏ bớt bộ lọc hoặc đổi từ khóa.", "Try removing a filter or changing your search.")} action={<Button variant="secondary" onClick={onClear}>{L("Xóa bộ lọc", "Clear filters")}</Button>} />;
}

/* ---------- Comments ---------- */
export function Comments({ type, id, user, onOpenAuth }) {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const [list, setList] = useState(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () =>
    v2(`/comments?type=${type}&id=${encodeURIComponent(id)}`)
      .then((r) => setList(r.comments))
      .catch(() => setList([]));
  useEffect(() => {
    setList(null);
    load();
  }, [type, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e) => {
    e.preventDefault();
    if (!user) return onOpenAuth("login");
    if (!text.trim()) return setErr(L("Hãy viết gì đó nhé.", "Write something first."));
    setBusy(true);
    try {
      const r = await v2("/comments", { method: "POST", body: { targetType: type, targetId: id, text } });
      setList((l) => [...(l || []), r.doc]);
      setText("");
      setErr("");
      sfx("success");
    } catch (er) {
      setErr(er.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (c) => {
    if (!(await confirm({ title: L("Xóa bình luận?", "Delete comment?"), text: c.text, danger: true, confirmLabel: L("Xóa", "Delete") }))) return;
    try {
      await v2(`/comments?id=${encodeURIComponent(c.id)}`, { method: "DELETE" });
      setList((l) => l.filter((x) => x.id !== c.id));
    } catch (er) {
      showToast(er.message, { type: "error" });
    }
  };
  return (
    <section className="cm-box" aria-label={L("Bình luận", "Comments")}>
      <h2 className="ui-h3">💬 {L("Bình luận", "Comments")} {list && list.length > 0 && <span className="ui-muted">({list.length})</span>}</h2>
      {list === null ? (
        <p className="ui-muted">{L("Đang tải...", "Loading...")}</p>
      ) : list.length === 0 ? (
        <p className="ui-muted">{L("Chưa có bình luận. Hãy là người đầu tiên!", "No comments yet. Be the first!")}</p>
      ) : (
        <ul className="cm-list">
          {list.map((c) => (
            <li key={c.id} className={c.status === "hidden" ? "is-hidden" : ""}>
              <Avatar name={c.authorName} mediaId={site.accounts[c.authorId]} size={36} />
              <div>
                <p className="cm-head"><strong>{c.authorName}</strong> <small>{timeAgo(c.createdAt, lang)}</small></p>
                <p className="cm-text">{c.text}</p>
              </div>
              {(site.viewer.isStaff || (user && user.id === c.authorId)) && (
                <IconButton icon="trash" size={15} label={L("Xóa", "Delete")} onClick={() => remove(c)} />
              )}
            </li>
          ))}
        </ul>
      )}
      <form className="cm-form" onSubmit={submit}>
        <textarea
          className="ui-input"
          rows={2}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? L("Viết bình luận...", "Write a comment...") : L("Đăng nhập để bình luận", "Sign in to comment")}
          onFocus={() => !user && onOpenAuth("login")}
          aria-label={L("Nội dung bình luận", "Comment text")}
        />
        <Button type="submit" icon="arrowRight" loading={busy}>{L("Gửi", "Send")}</Button>
      </form>
      {err && <p className="ui-field-error" role="alert">{err}</p>}
    </section>
  );
}

function Detail({ id, user, onOpenAuth }) {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const lb = useLightbox();
  const [editing, setEditing] = useState(false);
  const m = site.memoryById(id);
  usePageMeta(m ? memTitle(m, lang) : L("Kỷ niệm", "Memory"), m?.caption, m ? memoryThumb(m) : undefined);
  useEffect(() => {
    if (m && m.status === "published") {
      activity.viewed(m.id);
      if (!m.builtin) v2("/view", { method: "POST", body: { id: m.id } }).catch(() => {});
    }
  }, [m?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (site.status === "loading") return <div className="ui-container pg-pad"><div className="ui-skel" style={{ height: 420, borderRadius: 28 }} /></div>;
  if (!m) {
    return <div className="ui-container pg-pad"><EmptyState icon="🙈" title={L("Không tìm thấy kỷ niệm", "Memory not found")} text={L("Có thể kỷ niệm đã bị xóa hoặc đang chờ duyệt.", "It may have been removed or is awaiting approval.")} action={<Button href="/memories">{L("Về thư viện", "Back to library")}</Button>} /></div>;
  }

  const list = site.published;
  const idx = list.findIndex((x) => x.id === m.id);
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
  const canEdit = site.viewer.isStaff || (user && m.authorId === user.id && m.status === "pending");
  const canDelete = site.viewer.isStaff || (user && m.authorId === user.id);
  const people = (m.people || []).map((pid) => site.studentById(pid)).filter(Boolean);
  const albums = (m.albumIds || []).map((aid) => site.albums.find((a) => a.id === aid)).filter(Boolean);
  const event = m.eventId ? site.events.find((e) => e.id === m.eventId) : null;
  const related = list.filter((x) => x.id !== m.id && ((x.tags || []).some((t) => (m.tags || []).includes(t)) || (m.eventId && x.eventId === m.eventId))).slice(0, 8);

  const react = async (emoji) => {
    if (!user) return onOpenAuth("login");
    try {
      const r = await v2("/react", { method: "POST", body: { id: m.id, emoji } });
      site.patchLocal("memories", { ...m, reactions: r.reactions });
      activity.bump("reactions");
      sfx("tap");
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: memTitle(m, lang), url });
      else {
        await navigator.clipboard.writeText(url);
        showToast(L("Đã sao chép liên kết.", "Link copied."), { type: "success" });
      }
    } catch {}
  };
  const del = async () => {
    if (!(await confirm({ title: L("Xóa kỷ niệm này?", "Delete this memory?"), text: L("Hành động này không thể hoàn tác.", "This cannot be undone."), danger: true, confirmLabel: L("Xóa", "Delete") }))) return;
    try {
      await v2(`/c/memories?id=${encodeURIComponent(m.id)}`, { method: "DELETE" });
      site.removeLocal("memories", m.id);
      showToast(L("Đã xóa kỷ niệm.", "Memory deleted."));
      navigate("/memories");
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  const approve = async (status) => {
    try {
      const r = await v2(`/c/memories?id=${encodeURIComponent(m.id)}`, { method: "PATCH", body: { status } });
      site.patchLocal("memories", r.doc);
      showToast(status === "published" ? L("Đã duyệt và công khai.", "Approved and published.") : L("Đã ẩn kỷ niệm.", "Memory hidden."), { type: "success" });
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };

  return (
    <div className="pg-memory ui-container pg-pad">
      <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Kỷ niệm", "Memories"), href: "/memories" }, { label: memTitle(m, lang) }]} />
      {m.status !== "published" && (
        <div className="ui-note md-pending">
          ⏳ {L("Kỷ niệm này đang chờ duyệt.", "This memory is awaiting approval.")}
          {site.viewer.isStaff && (
            <span className="ui-row" style={{ marginLeft: "auto" }}>
              <Button size="sm" icon="check" onClick={() => approve("published")}>{L("Duyệt", "Approve")}</Button>
            </span>
          )}
        </div>
      )}
      <div className="md-layout">
        <div className="md-media" data-reveal="clip">
          {m.kind === "video" ? (
            <video src={memorySrc(m)} poster={memoryThumb(m) || undefined} controls playsInline preload="metadata" />
          ) : m.kind === "youtube" ? (
            <iframe src={`https://www.youtube-nocookie.com/embed/${m.youtubeId}?rel=0`} title={memTitle(m, lang)} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" />
          ) : (
            <button type="button" onClick={() => lb.open([m])} aria-label={L("Phóng to", "Enlarge")}>
              <img src={memorySrc(m)} alt={memTitle(m, lang)} width={m.width || 1200} height={m.height || 900} />
              <span className="md-zoom"><Icon name="maximize" size={16} /></span>
            </button>
          )}
        </div>
        <aside className="md-side">
          <h1 className="ui-h2">{memTitle(m, lang)}</h1>
          {(m.caption || m.captionEn) && <p className="md-caption">{(lang === "en" && m.captionEn) || m.caption}</p>}
          <dl className="md-facts">
            {m.category && (() => {
              const cat = MEMORY_CATEGORIES.find((c) => c.value === m.category);
              return cat ? <><dt>{cat.icon}</dt><dd><a href={`/memories?category=${encodeURIComponent(cat.value)}`}>{L(cat.vi, cat.en)}</a></dd></> : null;
            })()}
            {m.takenAt && <><dt>📅</dt><dd>{formatDate(m.takenAt, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</dd></>}
            {m.place && <><dt>📍</dt><dd>{m.place}</dd></>}
            {event && <><dt>🎉</dt><dd><a href={`/events/${event.id}`}>{event.title}</a></dd></>}
            {albums.length > 0 && <><dt>📁</dt><dd>{albums.map((a, i) => <React.Fragment key={a.id}>{i > 0 && ", "}<a href={`/albums/${a.id}`}>{a.title}</a></React.Fragment>)}</dd></>}
            {m.authorName && <><dt>👤</dt><dd>{L("Đăng bởi", "Posted by")} {m.authorName}</dd></>}
            {!m.builtin && <><dt>👁️</dt><dd>{L(`${m.views || 0} lượt xem`, `${m.views || 0} views`)}</dd></>}
          </dl>
          {people.length > 0 && (
            <div className="md-people">
              {people.map((p) => (
                <a key={p.id} href={`/members/${p.id}`} className="md-person" title={p.name}>
                  <Avatar name={p.name} mediaId={p.avatarId} size={34} />
                  <span>{p.nickname || p.name}</span>
                </a>
              ))}
            </div>
          )}
          {(m.tags || []).length > 0 && (
            <div className="ui-chips">
              {m.tags.map((t) => <a key={t} className="ui-chip" href={`/memories?tag=${encodeURIComponent(t)}`}>#{t}</a>)}
            </div>
          )}
          {!m.builtin && <ReactionBar reactions={m.reactions} userId={user?.id} onReact={react} />}
          <div className="ui-row">
            <FavButton id={m.id} />
            <Button variant="secondary" size="sm" icon="external" onClick={share}>{L("Chia sẻ", "Share")}</Button>
            {m.kind === "image" && <a className="ui-btn is-ghost is-sm" href={memorySrc(m)} download={`${m.title || "6a7"}.webp`} data-native><Icon name="download" size={14} /> {L("Tải ảnh", "Download")}</a>}
            {canEdit && !m.builtin && <Button variant="ghost" size="sm" icon="fileText" onClick={() => setEditing(true)}>{L("Sửa", "Edit")}</Button>}
            {canDelete && !m.builtin && <Button variant="ghost" size="sm" icon="trash" onClick={del}>{L("Xóa", "Delete")}</Button>}
            {site.viewer.isStaff && m.status === "published" && !m.builtin && <Button variant="ghost" size="sm" onClick={() => approve("hidden")}>{L("Ẩn", "Hide")}</Button>}
          </div>
        </aside>
      </div>

      {!m.builtin && (
        <div className="pg-section is-tight">
          <Comments type="memory" id={m.id} user={user} onOpenAuth={onOpenAuth} />
        </div>
      )}

      {related.length > 0 && (
        <section className="pg-section is-tight">
          <SectionHead kicker={L("Liên quan", "Related")} title={L("Có thể bạn cũng thích", "You may also like")} />
          <MasonryGrid items={related} />
        </section>
      )}

      <nav className="pf-pager" aria-label={L("Kỷ niệm khác", "Other memories")}>
        {prev ? <a href={prev.builtin ? "/memories" : `/memories/${prev.id}`} className="ui-card is-hover"><small>← {L("Mới hơn", "Newer")}</small><strong>{memTitle(prev, lang)}</strong></a> : <span />}
        {next ? <a href={next.builtin ? "/memories" : `/memories/${next.id}`} className="ui-card is-hover is-next"><small>{L("Cũ hơn", "Older")} →</small><strong>{memTitle(next, lang)}</strong></a> : <span />}
      </nav>
      <MemoryEditor open={editing} onClose={() => setEditing(false)} initial={m} />
    </div>
  );
}

export default function Memories({ route, user, onOpenAuth }) {
  if (route.param) return <Detail id={route.param} user={user} onOpenAuth={onOpenAuth} />;
  return <Gallery route={route} user={user} onOpenAuth={onOpenAuth} />;
}
