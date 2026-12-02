import React, { useMemo, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { academicYearOf, memoryThumb, memorySrc, useSite } from "../app/SiteDataContext";
import { activity, useActivity } from "../app/activity";
import { navigate, setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { Breadcrumbs, Button, EmptyState, Field, Modal, PageHero, SectionHead, Segmented, TiltCard, useConfirm } from "../ui/primitives";
import { MasonryGrid } from "../ui/memory";
import { useLightbox } from "../ui/Lightbox";
import { v2 } from "../lib/media";

/* Build every album the site has: curated (DB), per-event, per-month, per-school-year */
export function useAllAlbums() {
  const { L, lang } = useI18n();
  const site = useSite();
  return useMemo(() => {
    const pub = site.published;
    const curated = site.albums.map((a) => ({
      id: a.id,
      kind: "curated",
      title: a.title,
      description: a.description,
      items: pub.filter((m) => (m.albumIds || []).includes(a.id) || (a.eventId && m.eventId === a.eventId)),
      cover: a.coverMemoryId,
      raw: a
    }));
    const events = site.events
      .map((e) => ({ id: `ev-${e.id}`, kind: "event", title: e.title, description: e.location, items: pub.filter((m) => m.eventId === e.id), eventId: e.id }))
      .filter((a) => a.items.length);
    const months = new Map();
    const years = new Map();
    pub.forEach((m) => {
      if (!m.takenAt) return;
      const mk = m.takenAt.slice(0, 7);
      if (!months.has(mk)) months.set(mk, []);
      months.get(mk).push(m);
      const y = academicYearOf(m.takenAt);
      if (!years.has(y)) years.set(y, []);
      years.get(y).push(m);
    });
    const monthAlbums = [...months.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([k, items]) => ({
        id: `m-${k}`,
        kind: "month",
        title: new Date(`${k}-01T00:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { month: "long", year: "numeric" }),
        description: L(`${items.length} kỷ niệm trong tháng`, `${items.length} memories this month`),
        items
      }));
    const yearAlbums = [...years.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([k, items]) => ({ id: `y-${k}`, kind: "year", title: L(`Năm học ${k}`, `School year ${k}`), description: L(`${items.length} kỷ niệm`, `${items.length} memories`), items }));
    return { curated, events, months: monthAlbums, years: yearAlbums, all: [...curated, ...events, ...monthAlbums, ...yearAlbums] };
  }, [site, L, lang]);
}

function AlbumCard({ a, index }) {
  const { L } = useI18n();
  const act = useActivity();
  const fav = act.favAlbums.includes(a.id);
  const cover = (a.cover && a.items.find((m) => m.id === a.cover)) || a.items[0];
  const stack = a.items.slice(0, 3);
  return (
    <TiltCard as="article" className="al-card" data-reveal="up" style={{ "--d": `${(index % 6) * 60}ms` }}>
      <a href={`/albums/${encodeURIComponent(a.id)}`} className="al-stack" aria-label={a.title}>
        {stack.length ? (
          stack.map((m, i) => <img key={m.id} src={memoryThumb(m) || memorySrc(m)} alt="" loading="lazy" style={{ "--i": i }} className={m === cover ? "is-cover" : ""} />)
        ) : (
          <span className="al-empty"><Icon name="folder" size={34} /></span>
        )}
      </a>
      <div className="al-meta">
        <div>
          <span className={`al-kind is-${a.kind}`}>{{ curated: L("Album", "Album"), event: L("Sự kiện", "Event"), month: L("Tháng", "Month"), year: L("Năm học", "Year") }[a.kind]}</span>
          <h3><a href={`/albums/${encodeURIComponent(a.id)}`}>{a.title}</a></h3>
          <p>{L(`${a.items.length} kỷ niệm`, `${a.items.length} memories`)}</p>
        </div>
        <button
          type="button"
          className={`ui-fav${fav ? " is-on" : ""}`}
          aria-pressed={fav}
          aria-label={fav ? L("Bỏ yêu thích album", "Unfavorite album") : L("Yêu thích album", "Favorite album")}
          onClick={() => activity.toggleFavAlbum(a.id)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 4.4 2.5.8-1.3 2.3-2.5 4.4-2.5 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z" /></svg>
        </button>
      </div>
    </TiltCard>
  );
}

/* Smart suggestions without AI: cluster undated-album memories taken within 3 days of each other */
function heuristicSuggestions(published, albums) {
  const inAlbum = new Set(published.filter((m) => (m.albumIds || []).length || m.eventId).map((m) => m.id));
  const loose = published.filter((m) => m.takenAt && !inAlbum.has(m.id) && !m.builtin).sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  const groups = [];
  let cur = [];
  for (const m of loose) {
    if (cur.length && (Date.parse(m.takenAt) - Date.parse(cur[cur.length - 1].takenAt)) / 86400000 > 3) {
      groups.push(cur);
      cur = [];
    }
    cur.push(m);
  }
  if (cur.length) groups.push(cur);
  return groups
    .filter((g) => g.length >= 3)
    .map((g) => {
      const tagCount = {};
      g.forEach((m) => (m.tags || []).forEach((t) => (tagCount[t] = (tagCount[t] || 0) + 1)));
      const top = Object.entries(tagCount).sort((a, b) => b[1] - a[1])[0];
      const d = new Date(`${g[0].takenAt}T00:00:00`);
      return {
        title: `${top ? top[0].charAt(0).toUpperCase() + top[0].slice(1) : "Kỷ niệm"} · ${d.toLocaleDateString("vi-VN", { day: "numeric", month: "numeric", year: "numeric" })}`,
        description: `${g.length} kỷ niệm chụp gần nhau`,
        memoryIds: g.map((m) => m.id)
      };
    })
    .filter((s) => !albums.some((a) => a.title === s.title));
}

export function AlbumAdmin({ open, onClose, initial }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [form, setForm] = useState({ title: "", description: "", eventId: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  React.useEffect(() => {
    if (open) setForm({ title: initial?.title || "", description: initial?.description || "", eventId: initial?.eventId || "" });
  }, [open, initial]);
  const save = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setErr(L("Vui lòng nhập tên album.", "Please name the album."));
    setBusy(true);
    try {
      const r = initial?.id
        ? await v2(`/c/albums?id=${encodeURIComponent(initial.id)}`, { method: "PATCH", body: form })
        : await v2("/c/albums", { method: "POST", body: form });
      site.patchLocal("albums", r.doc);
      showToast(L("Đã lưu album.", "Album saved."), { type: "success" });
      onClose(r.doc);
    } catch (er) {
      setErr(er.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={() => onClose()} title={initial?.id ? L("Sửa album", "Edit album") : L("Tạo album mới", "New album")} size="sm">
      <form onSubmit={save}>
        <Field label={L("Tên album", "Album name")} id="al-t" required error={err}><input id="al-t" className="ui-input" maxLength={100} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label={L("Mô tả", "Description")} id="al-d"><textarea id="al-d" className="ui-input" rows={3} maxLength={600} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        {site.events.length > 0 && (
          <Field label={L("Gắn với sự kiện (tự thêm ảnh của sự kiện)", "Link to event (auto-includes its photos)")} id="al-e">
            <select id="al-e" className="ui-input" value={form.eventId} onChange={(e) => setForm({ ...form, eventId: e.target.value })}>
              <option value="">—</option>
              {site.events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
          </Field>
        )}
        <div className="ui-modal-actions">
          <Button variant="ghost" onClick={() => onClose()}>{L("Hủy", "Cancel")}</Button>
          <Button type="submit" loading={busy} icon="check">{L("Lưu", "Save")}</Button>
        </div>
      </form>
    </Modal>
  );
}

function Suggestions() {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [ai, setAi] = useState(null);
  const [busy, setBusy] = useState(false);
  const local = useMemo(() => heuristicSuggestions(site.published, site.albums), [site.published, site.albums]);
  const list = ai || local;
  const create = async (s) => {
    try {
      const r = await v2("/c/albums", { method: "POST", body: { title: s.title, description: s.description } });
      site.patchLocal("albums", r.doc);
      for (const id of s.memoryIds) {
        const m = site.memoryById(id);
        if (!m) continue;
        const u = await v2(`/c/memories?id=${encodeURIComponent(id)}`, { method: "PATCH", body: { albumIds: [...(m.albumIds || []), r.doc.id] } });
        site.patchLocal("memories", u.doc);
      }
      showToast(L(`Đã tạo album “${s.title}”.`, `Created album “${s.title}”.`), { type: "success" });
      if (ai) setAi((x) => x.filter((y) => y !== s));
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  const askAi = async () => {
    setBusy(true);
    try {
      const r = await v2("/ai/albums", { method: "POST" });
      setAi(r.albums);
      if (!r.albums.length) showToast(L("AI chưa tìm được nhóm phù hợp.", "AI found no good groupings."));
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="pg-section is-tight">
      <SectionHead
        kicker={L("Gợi ý thông minh", "Smart suggestions")}
        title={L("Album gợi ý", "Suggested albums")}
        subtitle={ai ? L("Gợi ý bởi AI (Claude) dựa trên tiêu đề, chú thích, thẻ và ngày chụp.", "Suggested by AI (Claude) from titles, captions, tags and dates.") : L("Tự động nhóm các kỷ niệm chụp gần nhau chưa thuộc album nào.", "Automatically groups nearby-dated memories that aren't in an album yet.")}
        action={
          <Button variant="soft" icon="sparkles" loading={busy} onClick={askAi} disabled={!site.aiEnabled} title={site.aiEnabled ? "" : "ANTHROPIC_API_KEY"}>
            {L("Hỏi AI gợi ý", "Ask AI")}
          </Button>
        }
      />
      {list.length ? (
        <div className="ui-grid c3">
          {list.map((s, i) => (
            <div key={i} className="ui-card al-sugg" data-reveal="up">
              <div className="al-sugg-thumbs">
                {s.memoryIds.slice(0, 4).map((id) => {
                  const m = site.memoryById(id);
                  return m ? <img key={id} src={memoryThumb(m)} alt="" loading="lazy" /> : null;
                })}
              </div>
              <strong>{s.title}</strong>
              <p className="ui-card-sub">{s.description} · {s.memoryIds.length}</p>
              <Button size="sm" icon="plus" onClick={() => create(s)}>{L("Tạo album", "Create album")}</Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="ui-muted">{L("Hiện chưa có gợi ý — cần ít nhất 3 kỷ niệm có ngày chụp gần nhau và chưa thuộc album.", "No suggestions yet — needs 3+ close-dated memories not already in an album.")}</p>
      )}
    </section>
  );
}

function AlbumList({ route }) {
  const { L } = useI18n();
  const site = useSite();
  const act = useActivity();
  const albums = useAllAlbums();
  const tab = route.query.tab || "all";
  const [creating, setCreating] = useState(false);
  usePageMeta("Album", L("Album ảnh theo sự kiện, tháng và năm học của lớp 6A7.", "Class 6A7 albums by event, month and school year."));
  const favs = albums.all.filter((a) => act.favAlbums.includes(a.id));
  const lists = { all: [...albums.curated, ...albums.events], month: albums.months, year: albums.years, fav: favs };
  const list = lists[tab] || lists.all;
  return (
    <>
      <PageHero kicker="Album" title={L("Kỷ niệm, xếp gọn gàng", "Memories, neatly organised")} subtitle={L("Album theo sự kiện, tự động theo tháng và theo năm học.", "Albums by event, plus automatic monthly and school-year albums.")}>
        {site.viewer.isStaff && <Button icon="plus" onClick={() => setCreating(true)}>{L("Tạo album", "New album")}</Button>}
      </PageHero>
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: "Album" }]} />
        <Segmented
          value={tab}
          onChange={(v) => setQuery({ tab: v === "all" ? "" : v })}
          label={L("Loại album", "Album type")}
          options={[
            { value: "all", label: L(`Sự kiện & chủ đề (${lists.all.length})`, `Events & themes (${lists.all.length})`) },
            { value: "month", label: L(`Theo tháng (${albums.months.length})`, `By month (${albums.months.length})`) },
            { value: "year", label: L(`Năm học (${albums.years.length})`, `School years (${albums.years.length})`) },
            { value: "fav", label: L(`Yêu thích (${favs.length})`, `Favorites (${favs.length})`) }
          ]}
        />
        <section className="pg-section is-tight">
          {list.length ? (
            <div className="al-grid">{list.map((a, i) => <AlbumCard key={a.id} a={a} index={i} />)}</div>
          ) : (
            <EmptyState
              icon={tab === "fav" ? "💙" : "🗂️"}
              title={tab === "fav" ? L("Chưa có album yêu thích", "No favorite albums") : L("Chưa có album nào", "No albums yet")}
              text={
                tab === "month" || tab === "year"
                  ? L("Album theo tháng và năm học được tạo tự động khi kỷ niệm có ngày chụp.", "Monthly and school-year albums appear automatically once memories have a date.")
                  : tab === "fav"
                  ? L("Nhấn ♥ trên album để lưu vào đây.", "Tap ♥ on an album to keep it here.")
                  : L("Giáo viên hoặc quản trị viên có thể tạo album và gắn kỷ niệm vào.", "Teachers or admins can create albums and add memories to them.")
              }
            />
          )}
        </section>
        {site.viewer.isStaff && <Suggestions />}
      </div>
      <AlbumAdmin open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function AlbumDetail({ id }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const lb = useLightbox();
  const confirm = useConfirm();
  const albums = useAllAlbums();
  const [editing, setEditing] = useState(false);
  const a = albums.all.find((x) => x.id === id);
  usePageMeta(a ? a.title : "Album", a?.description);
  if (!a) {
    return <div className="ui-container pg-pad"><EmptyState icon="🗂️" title={L("Không tìm thấy album", "Album not found")} action={<Button href="/albums">{L("Tất cả album", "All albums")}</Button>} /></div>;
  }
  const cover = a.items[0];
  const del = async () => {
    if (!(await confirm({ title: L("Xóa album?", "Delete album?"), text: L("Ảnh trong album vẫn được giữ lại trong thư viện.", "Photos stay in the library."), danger: true, confirmLabel: L("Xóa", "Delete") }))) return;
    try {
      await v2(`/c/albums?id=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      site.removeLocal("albums", a.id);
      showToast(L("Đã xóa album.", "Album deleted."));
      navigate("/albums");
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  return (
    <div className="pg-album">
      <header className="al-hero">
        {cover && <img src={memorySrc(cover)} alt="" className="al-hero-bg" data-parallax="0.12" />}
        <div className="ui-container al-hero-inner">
          <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: "Album", href: "/albums" }, { label: a.title }]} />
          <h1 className="ui-h1">{a.title}</h1>
          {a.description && <p className="pg-hero-sub">{a.description}</p>}
          <div className="ui-row" style={{ marginTop: 18 }}>
            <Button icon="play" onClick={() => lb.open(a.items, 0, { autoplay: true })} disabled={!a.items.length}>{L("Trình chiếu", "Slideshow")}</Button>
            <Button variant="secondary" icon="maximize" onClick={() => lb.open(a.items, 0)} disabled={!a.items.length}>{L("Xem toàn màn hình", "Fullscreen")}</Button>
            {a.kind === "event" && <Button variant="ghost" href={`/events/${a.eventId}`}>{L("Trang sự kiện", "Event page")} →</Button>}
            {a.kind === "curated" && !a.raw?.builtin && site.viewer.isStaff && (
              <>
                <Button variant="ghost" icon="fileText" onClick={() => setEditing(true)}>{L("Sửa", "Edit")}</Button>
                <Button variant="ghost" icon="trash" onClick={del}>{L("Xóa", "Delete")}</Button>
              </>
            )}
          </div>
        </div>
      </header>
      <div className="ui-container pg-section is-tight">
        {a.items.length ? (
          <MasonryGrid items={a.items} />
        ) : (
          <EmptyState icon="📷" title={L("Album chưa có ảnh", "This album is empty")} text={L("Khi đăng hoặc sửa kỷ niệm, chọn album này trong mục “Thêm chi tiết”.", "When adding or editing a memory, pick this album under “More”.")} />
        )}
      </div>
      {a.kind === "curated" && <AlbumAdmin open={editing} onClose={() => setEditing(false)} initial={a.raw} />}
    </div>
  );
}

export default function Albums({ route }) {
  if (route.param) return <AlbumDetail id={route.param} />;
  return <AlbumList route={route} />;
}
