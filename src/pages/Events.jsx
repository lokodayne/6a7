import React, { useMemo, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { mediaUrl, memorySrc, useSite } from "../app/SiteDataContext";
import { navigate, setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { prepareImage, uploadDataUrl, v2 } from "../lib/media";
import { Breadcrumbs, Button, EmptyState, Field, IconButton, Modal, PageHero, SectionHead, Segmented, formatDate, useConfirm } from "../ui/primitives";
import { MasonryGrid } from "../ui/memory";
import { useLightbox } from "../ui/Lightbox";
import ClassTimetable from "../ui/Timetable";
import { Comments } from "./Memories";

const CATS = {
  class: ["🏫", "Lớp học", "Class"],
  trip: ["🚌", "Dã ngoại", "Trip"],
  sport: ["⚽", "Thể thao", "Sports"],
  festival: ["🎊", "Lễ hội", "Festival"],
  exam: ["📝", "Thi cử", "Exams"],
  birthday: ["🎂", "Sinh nhật", "Birthday"],
  other: ["✨", "Khác", "Other"]
};

export function EventEditor({ open, onClose, initial }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [f, setF] = useState({});
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  React.useEffect(() => {
    if (open)
      setF({
        title: initial?.title || "",
        description: initial?.description || "",
        startsAt: (initial?.startsAt || "").slice(0, 16),
        endsAt: (initial?.endsAt || "").slice(0, 16),
        location: initial?.location || "",
        category: initial?.category || "class",
        coverMediaId: initial?.coverMediaId || ""
      });
    setErr({});
  }, [open, initial]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const onCover = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const p = await prepareImage(file, { maxSide: 1600 });
      const m = await uploadDataUrl(p.full.dataUrl, { name: file.name, width: p.full.width, height: p.full.height });
      setF((x) => ({ ...x, coverMediaId: m.id }));
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    const er = {};
    if (!f.title.trim()) er.title = L("Nhập tên sự kiện.", "Enter a title.");
    if (!f.startsAt) er.startsAt = L("Chọn thời gian bắt đầu.", "Pick a start time.");
    if (f.endsAt && f.endsAt < f.startsAt) er.endsAt = L("Kết thúc phải sau khi bắt đầu.", "End must be after start.");
    setErr(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const body = { ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : "" };
      const r = initial?.id ? await v2(`/c/events?id=${encodeURIComponent(initial.id)}`, { method: "PATCH", body }) : await v2("/c/events", { method: "POST", body });
      site.patchLocal("events", r.doc);
      showToast(L("Đã lưu sự kiện.", "Event saved."), { type: "success" });
      onClose(r.doc);
    } catch (e2) {
      showToast(e2.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={() => onClose()} title={initial?.id ? L("Sửa sự kiện", "Edit event") : L("Thêm sự kiện", "New event")}>
      <form onSubmit={save} noValidate>
        <Field label={L("Tên sự kiện", "Title")} id="ev-t" required error={err.title}><input id="ev-t" className="ui-input" maxLength={120} value={f.title || ""} onChange={set("title")} /></Field>
        <div className="ui-row-2">
          <Field label={L("Bắt đầu", "Starts")} id="ev-s" required error={err.startsAt}><input id="ev-s" type="datetime-local" className="ui-input" value={f.startsAt || ""} onChange={set("startsAt")} /></Field>
          <Field label={L("Kết thúc", "Ends")} id="ev-e" error={err.endsAt}><input id="ev-e" type="datetime-local" className="ui-input" value={f.endsAt || ""} onChange={set("endsAt")} /></Field>
        </div>
        <div className="ui-row-2">
          <Field label={L("Địa điểm", "Location")} id="ev-l"><input id="ev-l" className="ui-input" maxLength={140} value={f.location || ""} onChange={set("location")} /></Field>
          <Field label={L("Loại", "Category")} id="ev-c">
            <select id="ev-c" className="ui-input" value={f.category || "class"} onChange={set("category")}>
              {Object.entries(CATS).map(([k, [e, vi, en]]) => <option key={k} value={k}>{e} {L(vi, en)}</option>)}
            </select>
          </Field>
        </div>
        <Field label={L("Mô tả", "Description")} id="ev-d"><textarea id="ev-d" className="ui-input" rows={4} maxLength={2000} value={f.description || ""} onChange={set("description")} /></Field>
        <div className="ui-row">
          {f.coverMediaId && <img src={mediaUrl(f.coverMediaId)} alt="" style={{ width: 96, height: 64, objectFit: "cover", borderRadius: 12 }} />}
          <label className="ui-btn is-secondary is-sm"><Icon name="image" size={14} /> {L("Ảnh bìa", "Cover image")}<input type="file" accept="image/*" className="sr-only" onChange={(e) => onCover(e.target.files?.[0])} /></label>
        </div>
        <div className="ui-modal-actions">
          <Button variant="ghost" onClick={() => onClose()}>{L("Hủy", "Cancel")}</Button>
          <Button type="submit" icon="check" loading={busy}>{L("Lưu", "Save")}</Button>
        </div>
      </form>
    </Modal>
  );
}

function Calendar({ events }) {
  const { L, lang } = useI18n();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [sel, setSel] = useState(null);
  const y = cursor.getFullYear();
  const mo = cursor.getMonth();
  const first = (new Date(y, mo, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(y, mo + 1, 0).getDate();
  const byDay = {};
  events.forEach((e) => {
    const d = new Date(e.startsAt);
    if (d.getFullYear() === y && d.getMonth() === mo) (byDay[d.getDate()] = byDay[d.getDate()] || []).push(e);
  });
  const today = new Date();
  const wk = lang === "en" ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const selList = sel ? byDay[sel] || [] : [];
  return (
    <div className="ev-cal ui-card">
      <div className="ev-cal-head">
        <IconButton icon="chevronLeft" label={L("Tháng trước", "Previous month")} onClick={() => { setCursor(new Date(y, mo - 1, 1)); setSel(null); }} />
        <h3 aria-live="polite">{cursor.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { month: "long", year: "numeric" })}</h3>
        <IconButton icon="arrowRight" label={L("Tháng sau", "Next month")} onClick={() => { setCursor(new Date(y, mo + 1, 1)); setSel(null); }} />
      </div>
      <div className="ev-cal-grid" role="grid">
        {wk.map((w) => <span key={w} className="ev-cal-wd" role="columnheader">{w}</span>)}
        {Array.from({ length: first }).map((_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }).map((_, i) => {
          const d = i + 1;
          const has = byDay[d];
          const isToday = today.getFullYear() === y && today.getMonth() === mo && today.getDate() === d;
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              className={`ev-day${has ? " has-ev" : ""}${isToday ? " is-today" : ""}${sel === d ? " is-sel" : ""}`}
              onClick={() => setSel(sel === d ? null : d)}
              aria-label={`${d}${has ? `, ${has.length} ${L("sự kiện", "events")}` : ""}`}
            >
              <span>{d}</span>
              {has && <i>{has.slice(0, 3).map((e) => <b key={e.id} />)}</i>}
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="ev-cal-sel">
          {selList.length ? selList.map((e) => <a key={e.id} href={`/events/${e.id}`}>{(CATS[e.category] || CATS.other)[0]} {e.title} · {new Date(e.startsAt).toLocaleTimeString(lang === "en" ? "en-GB" : "vi-VN", { hour: "2-digit", minute: "2-digit" })}</a>) : <p className="ui-muted">{L("Không có sự kiện ngày này.", "No events on this day.")}</p>}
        </div>
      )}
    </div>
  );
}

function EventRow({ e, i }) {
  const { L, lang } = useI18n();
  const d = new Date(e.startsAt);
  const cat = CATS[e.category] || CATS.other;
  return (
    <a href={`/events/${e.id}`} className="ev-row ui-card is-hover" data-reveal="up" style={{ "--d": `${Math.min(i, 8) * 50}ms` }}>
      <span className="ev-date">
        <strong>{d.getDate()}</strong>
        <small>{d.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { month: "short", year: "2-digit" })}</small>
      </span>
      {e.coverMediaId && <img className="ev-thumb" src={mediaUrl(e.coverMediaId)} alt="" loading="lazy" />}
      <span className="ev-body">
        <span className="ev-cat">{cat[0]} {L(cat[1], cat[2])}</span>
        <strong>{e.title}</strong>
        <small>{d.toLocaleTimeString(lang === "en" ? "en-GB" : "vi-VN", { hour: "2-digit", minute: "2-digit" })}{e.location ? ` · ${e.location}` : ""}</small>
      </span>
      <Icon name="arrowRight" size={18} />
    </a>
  );
}

function Stats() {
  const { L, lang } = useI18n();
  const site = useSite();
  const months = useMemo(() => {
    const out = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      out.push({
        key,
        label: d.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { month: "short" }),
        mem: site.published.filter((m) => (m.takenAt || "").startsWith(key)).length,
        ev: site.events.filter((e) => (e.startsAt || "").startsWith(key)).length
      });
    }
    return out;
  }, [site.published, site.events, lang]);
  const max = Math.max(1, ...months.map((m) => m.mem + m.ev));
  const cats = Object.entries(site.events.reduce((a, e) => ({ ...a, [e.category]: (a[e.category] || 0) + 1 }), {}));
  return (
    <div className="ev-stats">
      <div className="ui-card">
        <p className="ui-card-title">{L("Hoạt động 12 tháng qua", "Activity, last 12 months")}</p>
        <div className="ev-bars" role="img" aria-label={L("Biểu đồ kỷ niệm và sự kiện theo tháng", "Chart of memories and events per month")}>
          {months.map((m) => (
            <div key={m.key} className="ev-bar" title={`${m.label}: ${m.mem} ${L("kỷ niệm", "memories")}, ${m.ev} ${L("sự kiện", "events")}`}>
              <span className="ev-bar-stack" style={{ height: `${((m.mem + m.ev) / max) * 100}%` }}>
                <i className="is-ev" style={{ flex: m.ev }} />
                <i className="is-mem" style={{ flex: m.mem }} />
              </span>
              <small>{m.label}</small>
            </div>
          ))}
        </div>
        <p className="ev-legend"><span className="is-mem" /> {L("Kỷ niệm", "Memories")} <span className="is-ev" /> {L("Sự kiện", "Events")}</p>
      </div>
      <div className="ui-card">
        <p className="ui-card-title">{L("Sự kiện theo loại", "Events by type")}</p>
        {cats.length ? (
          <ul className="ev-cats">
            {cats.sort((a, b) => b[1] - a[1]).map(([k, n]) => {
              const c = CATS[k] || CATS.other;
              return (
                <li key={k}>
                  <span>{c[0]} {L(c[1], c[2])}</span>
                  <span className="ev-cat-bar"><i style={{ width: `${(n / site.events.length) * 100}%` }} /></span>
                  <strong>{n}</strong>
                </li>
              );
            })}
          </ul>
        ) : <p className="ui-muted">{L("Chưa có dữ liệu.", "No data yet.")}</p>}
      </div>
    </div>
  );
}

function EventsHome({ route }) {
  const { L, lang } = useI18n();
  const site = useSite();
  const [editing, setEditing] = useState(false);
  const tab = route.query.tab || "upcoming";
  usePageMeta(L("Sự kiện", "Events"), L("Lịch sự kiện và thời khóa biểu của lớp 6A7.", "Class 6A7 events and timetable."));
  const now = Date.now();
  const upcoming = site.events.filter((e) => Date.parse(e.endsAt || e.startsAt) >= now);
  const past = site.events.filter((e) => Date.parse(e.endsAt || e.startsAt) < now).reverse();
  return (
    <>
      <PageHero kicker={L("Sự kiện", "Events")} title={L("Lịch hoạt động của lớp", "The class calendar")} subtitle={L("Sự kiện sắp tới, kỷ niệm đã qua và thời khóa biểu — tất cả ở một nơi.", "Upcoming events, past moments and the class timetable — all in one place.")}>
        {site.viewer.isStaff && <Button icon="plus" onClick={() => setEditing(true)}>{L("Thêm sự kiện", "Add event")}</Button>}
      </PageHero>
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Sự kiện", "Events") }]} />
        <div className="ev-layout pg-section is-tight">
          <div>
            <Segmented
              value={tab}
              onChange={(v) => setQuery({ tab: v === "upcoming" ? "" : v })}
              label={L("Danh sách sự kiện", "Event lists")}
              options={[
                { value: "upcoming", label: L(`Sắp tới (${upcoming.length})`, `Upcoming (${upcoming.length})`) },
                { value: "past", label: L(`Đã qua (${past.length})`, `Past (${past.length})`) },
                { value: "timeline", label: L(`Dòng thời gian (${site.events.length})`, `Timeline (${site.events.length})`) }
              ]}
            />
            <div className="ev-list">
              {tab === "timeline" ? (
                site.events.length ? (
                  <ol className="ev-timeline">
                    {site.events.slice().reverse().map((e, i) => {
                      const d = new Date(e.startsAt);
                      const isUp = Date.parse(e.endsAt || e.startsAt) >= now;
                      const cat = CATS[e.category] || CATS.other;
                      return (
                        <li key={e.id} className={`ev-tl-item${isUp ? " is-upcoming" : ""}`} data-reveal="up" style={{ "--d": `${Math.min(i, 10) * 45}ms` }}>
                          <span className="ev-tl-dot" aria-hidden="true">{cat[0]}</span>
                          <a href={`/events/${e.id}`} className="ev-tl-card ui-card is-hover">
                            <div className="ev-tl-head">
                              <time dateTime={e.startsAt}>{formatDate(e.startsAt, lang, { day: "numeric", month: "long", year: "numeric" })}</time>
                              <span className={`ev-tl-pill${isUp ? " is-up" : ""}`}>{isUp ? L("Sắp tới", "Upcoming") : L("Đã qua", "Past")}</span>
                            </div>
                            <strong>{e.title}</strong>
                            <small>
                              {d.toLocaleTimeString(lang === "en" ? "en-GB" : "vi-VN", { hour: "2-digit", minute: "2-digit" })}
                              {e.location ? ` · 📍 ${e.location}` : ""}
                            </small>
                          </a>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <EmptyState icon="🗓️" title={L("Chưa có sự kiện nào trên dòng thời gian", "No events on the timeline yet")} text={site.viewer.isStaff ? L("Nhấn “Thêm sự kiện” để tạo.", "Use “Add event” to create one.") : ""} />
                )
              ) : (tab === "past" ? past : upcoming).length ? (
                (tab === "past" ? past : upcoming).map((e, i) => <EventRow key={e.id} e={e} i={i} />)
              ) : (
                <EmptyState icon="📅" title={tab === "past" ? L("Chưa có sự kiện đã qua", "No past events") : L("Chưa có sự kiện sắp tới", "No upcoming events")} text={site.viewer.isStaff ? L("Nhấn “Thêm sự kiện” để tạo.", "Use “Add event” to create one.") : ""} />
              )}
            </div>
          </div>
          <Calendar events={site.events} />
        </div>

        <section className="pg-section is-tight" id="schedule">
          <SectionHead kicker={L("Thời khóa biểu", "Timetable")} title={L("Lịch học trong tuần", "Weekly schedule")} />
          <ClassTimetable />
        </section>
        <section className="pg-section is-tight" id="stats">
          <SectionHead kicker={L("Thống kê", "Statistics")} title={L("Lớp mình hoạt động thế nào?", "How active is the class?")} />
          <Stats />
        </section>
      </div>
      <EventEditor open={editing} onClose={() => setEditing(false)} />
    </>
  );
}

function EventDetail({ id, user, onOpenAuth }) {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const lb = useLightbox();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const e = site.events.find((x) => x.id === id);
  usePageMeta(e ? e.title : L("Sự kiện", "Event"), e?.description);
  if (!e) return <div className="ui-container pg-pad"><EmptyState icon="📅" title={L("Không tìm thấy sự kiện", "Event not found")} action={<Button href="/events">{L("Tất cả sự kiện", "All events")}</Button>} /></div>;
  const photos = site.published.filter((m) => m.eventId === e.id);
  const start = Date.parse(e.startsAt);
  const isFuture = start > Date.now();
  const cat = CATS[e.category] || CATS.other;
  const del = async () => {
    if (!(await confirm({ title: L("Xóa sự kiện?", "Delete event?"), text: e.title, danger: true, confirmLabel: L("Xóa", "Delete") }))) return;
    try {
      await v2(`/c/events?id=${encodeURIComponent(e.id)}`, { method: "DELETE" });
      site.removeLocal("events", e.id);
      navigate("/events");
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  const ics = () => {
    const fmt = (iso) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//6A7//Events//VI", "BEGIN:VEVENT", `UID:${e.id}@6a7`, `DTSTAMP:${fmt(new Date().toISOString())}`, `DTSTART:${fmt(e.startsAt)}`, `DTEND:${fmt(e.endsAt || new Date(start + 3600000).toISOString())}`, `SUMMARY:${e.title.replace(/[,;]/g, " ")}`, `LOCATION:${(e.location || "").replace(/[,;]/g, " ")}`, `DESCRIPTION:${(e.description || "").replace(/\n/g, "\\n").replace(/[,;]/g, " ")}`, "END:VEVENT", "END:VCALENDAR"];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${e.title}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="pg-event">
      <header className="al-hero">
        {(e.coverMediaId || photos[0]) && <img src={e.coverMediaId ? mediaUrl(e.coverMediaId) : memorySrc(photos[0])} alt="" className="al-hero-bg" data-parallax="0.12" />}
        <div className="ui-container al-hero-inner">
          <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Sự kiện", "Events"), href: "/events" }, { label: e.title }]} />
          <p className="ui-kicker">{cat[0]} {L(cat[1], cat[2])}</p>
          <h1 className="ui-h1">{e.title}</h1>
          <p className="pg-hero-sub">📅 {formatDate(e.startsAt, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}{e.location ? ` · 📍 ${e.location}` : ""}</p>
          <div className="ui-row" style={{ marginTop: 18 }}>
            <Button variant="secondary" icon="download" onClick={ics}>{L("Thêm vào lịch", "Add to calendar")}</Button>
            {photos.length > 0 && <Button icon="play" onClick={() => lb.open(photos, 0, { autoplay: true })}>{L("Trình chiếu ảnh", "Photo slideshow")}</Button>}
            {site.viewer.isStaff && <><Button variant="ghost" icon="fileText" onClick={() => setEditing(true)}>{L("Sửa", "Edit")}</Button><Button variant="ghost" icon="trash" onClick={del}>{L("Xóa", "Delete")}</Button></>}
          </div>
        </div>
      </header>
      <div className="ui-container">
        {e.description && <div className="ev-desc ui-card" data-reveal="up"><p>{e.description}</p></div>}
        <section className="pg-section is-tight">
          <SectionHead kicker={L("Bộ sưu tập", "Collection")} title={L("Ảnh của sự kiện", "Event photos")} />
          {photos.length ? <MasonryGrid items={photos} /> : <EmptyState icon="📸" title={L("Chưa có ảnh cho sự kiện này", "No photos for this event yet")} text={L("Khi đăng kỷ niệm, chọn sự kiện này trong mục “Thêm chi tiết”.", "When adding a memory, choose this event under “More”.")} />}
        </section>
        <section className="pg-section is-tight">
          <Comments type="event" id={e.id} user={user} onOpenAuth={onOpenAuth} />
        </section>
      </div>
      <EventEditor open={editing} onClose={() => setEditing(false)} initial={e} />
    </div>
  );
}

export default function Events({ route, user, onOpenAuth }) {
  if (route.param) return <EventDetail id={route.param} user={user} onOpenAuth={onOpenAuth} />;
  return <EventsHome route={route} user={user} onOpenAuth={onOpenAuth} />;
}
