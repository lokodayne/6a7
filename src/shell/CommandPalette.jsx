import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { usePrefs } from "../app/PrefsContext";
import { navigate } from "../app/router";
import { memoryThumb, useSite } from "../app/SiteDataContext";
import { activity } from "../app/activity";
import { NAV, MORE_NAV } from "./Shell";

/* Vietnamese-aware fuzzy-ish matching: strip diacritics, all terms must appear */
export function norm(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d");
}
export function matches(hay, q) {
  const h = norm(hay);
  return norm(q).split(/\s+/).filter(Boolean).every((t) => h.includes(t));
}

export default function CommandPalette({ open, onClose }) {
  const { L, lang } = useI18n();
  const site = useSite();
  const { isDark, setPref } = usePrefs();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const out = [];
    const pages = [...NAV, ...MORE_NAV].map((n) => ({ group: L("Trang", "Pages"), icon: n.icon, label: L(n.vi, n.en), hint: n.href, run: () => navigate(n.href), hay: `${n.vi} ${n.en}` }));
    const actions = [
      { group: L("Hành động", "Actions"), icon: isDark ? "sun" : "moon", label: isDark ? L("Chuyển sang chế độ sáng", "Switch to light mode") : L("Chuyển sang chế độ tối", "Switch to dark mode"), run: () => setPref("theme", isDark ? "light" : "dark"), hay: "theme dark light toi sang giao dien" },
      { group: L("Hành động", "Actions"), icon: "sparkles", label: L("Kỷ niệm ngẫu nhiên", "Random memory"), run: () => {
        const list = site.published;
        if (list.length) { activity.bump("randomDiscover"); navigate(`/memories/${list[Math.floor(Math.random() * list.length)].id}`); }
      }, hay: "random ngau nhien memory ky niem" },
      { group: L("Hành động", "Actions"), icon: "users", label: L("Chọn ngẫu nhiên một bạn", "Pick a random classmate"), run: () => navigate("/members?pick=1"), hay: "random student picker chon ban" }
    ];
    if (!q.trim()) return [...pages.slice(0, 7), ...actions];
    for (const p of [...pages, ...actions]) if (matches(p.hay + " " + p.label, q)) out.push(p);
    for (const m of site.published) {
      const title = lang === "en" && m.titleEn ? m.titleEn : m.title;
      if (matches(`${title} ${m.caption} ${(m.tags || []).join(" ")} ${m.place || ""}`, q)) {
        out.push({ group: L("Kỷ niệm", "Memories"), thumb: memoryThumb(m), label: title, hint: m.takenAt || "", run: () => navigate(`/memories/${m.id}`) });
      }
    }
    for (const s of site.students) {
      if (matches(`${s.name} ${s.nickname} ${s.classRole} ${(s.interests || []).join(" ")}`, q)) {
        out.push({ group: L("Thành viên", "Members"), icon: "user", label: s.name, hint: s.nickname || s.classRole, run: () => navigate(`/members/${s.id}`) });
      }
    }
    for (const e of site.events) {
      if (matches(`${e.title} ${e.location} ${e.description}`, q)) out.push({ group: L("Sự kiện", "Events"), icon: "star", label: e.title, hint: (e.startsAt || "").slice(0, 10), run: () => navigate(`/events/${e.id}`) });
    }
    for (const a of site.albums) {
      if (matches(`${a.title} ${a.description}`, q)) out.push({ group: "Album", icon: "folder", label: a.title, run: () => navigate(`/albums/${a.id}`) });
    }
    return out.slice(0, 40);
  }, [q, site, L, lang, isDark, setPref]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(".is-sel")?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  if (!open) return null;

  const run = (r) => {
    if (!r) return;
    if (q.trim()) activity.bump("searches");
    onClose();
    r.run();
  };

  const onKey = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(results.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(results[sel]);
    } else if (e.key === "Escape") onClose();
  };

  let lastGroup = "";
  return createPortal(
    <div className="cp-root" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cp-panel" role="dialog" aria-modal="true" aria-label={L("Tìm kiếm toàn trang", "Global search")}>
        <div className="cp-input-row">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder={L("Tìm kỷ niệm, bạn bè, sự kiện, trang...", "Search memories, classmates, events, pages...")}
            aria-controls="cp-list"
            aria-activedescendant={results[sel] ? `cp-opt-${sel}` : undefined}
            role="combobox"
            aria-expanded="true"
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="cp-list" id="cp-list" role="listbox" ref={listRef}>
          {results.length === 0 && <li className="cp-empty">{L("Không tìm thấy kết quả phù hợp.", "No matching results.")}</li>}
          {results.map((r, i) => {
            const head = r.group !== lastGroup ? r.group : "";
            lastGroup = r.group;
            return (
              <React.Fragment key={`${r.group}-${i}`}>
                {head && <li className="cp-group" role="presentation">{head}</li>}
                <li
                  id={`cp-opt-${i}`}
                  role="option"
                  aria-selected={i === sel}
                  className={`cp-item${i === sel ? " is-sel" : ""}`}
                  onMouseMove={() => setSel(i)}
                  onClick={() => run(r)}
                >
                  {r.thumb ? <img src={r.thumb} alt="" className="cp-thumb" loading="lazy" /> : <span className="cp-ico"><Icon name={r.icon || "sparkles"} size={16} /></span>}
                  <span className="cp-label">{r.label}</span>
                  {r.hint && <span className="cp-hint">{r.hint}</span>}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
        <div className="cp-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> {L("di chuyển", "navigate")}</span>
          <span><kbd>↵</kbd> {L("mở", "open")}</span>
          <span><kbd>/</kbd> {L("hoặc", "or")} <kbd>Ctrl K</kbd> {L("để mở", "to open")}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
