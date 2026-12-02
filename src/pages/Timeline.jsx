import React, { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { memorySrc, memoryThumb, useSite } from "../app/SiteDataContext";
import { setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { Breadcrumbs, Button, Chip, EmptyState, PageHero, Segmented, formatDate } from "../ui/primitives";
import { useHorizontalScroll } from "../ui/motion";
import { useLightbox } from "../ui/Lightbox";
import { memTitle } from "../ui/memory";

export default function Timeline({ route }) {
  const { L, lang } = useI18n();
  const site = useSite();
  const lb = useLightbox();
  const kind = route.query.kind || "";
  const mode = route.query.mode || "vertical";
  const lineRef = useRef(null);
  const railRef = useHorizontalScroll();
  usePageMeta(L("Dòng thời gian", "Timeline"), L("Hành trình của lớp 6A7 theo thời gian.", "Class 6A7's journey through time."));

  const items = useMemo(() => {
    const out = [];
    site.published.forEach((m) => m.takenAt && out.push({ type: "memory", date: m.takenAt, id: m.id, m }));
    site.events.forEach((e) => e.startsAt && out.push({ type: "event", date: e.startsAt.slice(0, 10), id: e.id, e }));
    return out.filter((x) => !kind || x.type === kind).sort((a, b) => b.date.localeCompare(a.date));
  }, [site.published, site.events, kind]);

  const groups = useMemo(() => {
    const g = new Map();
    items.forEach((it) => {
      const y = it.date.slice(0, 4);
      if (!g.has(y)) g.set(y, new Map());
      const mk = it.date.slice(0, 7);
      if (!g.get(y).has(mk)) g.get(y).set(mk, []);
      g.get(y).get(mk).push(it);
    });
    return [...g.entries()];
  }, [items]);

  /* progress line grows as you scroll through the timeline */
  useEffect(() => {
    const el = lineRef.current;
    if (!el || mode !== "vertical") return undefined;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.parentElement.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (window.innerHeight * 0.6 - r.top) / r.height));
        el.style.transform = `scaleY(${p.toFixed(4)})`;
      });
    };
    window.addEventListener("scroll", on, { passive: true });
    on();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", on);
    };
  }, [mode, items.length]);

  const memList = items.filter((x) => x.type === "memory").map((x) => x.m);

  const Node = ({ it, side }) => {
    if (it.type === "memory") {
      const m = it.m;
      return (
        <article className={`tl-node is-memory is-${side}`} data-reveal={side === "l" ? "left" : "right"}>
          <span className="tl-dot" aria-hidden="true">📸</span>
          <button type="button" className="tl-card ui-card" onClick={() => lb.open(memList, memList.indexOf(m))}>
            <img src={memoryThumb(m) || memorySrc(m)} alt="" loading="lazy" />
            <span className="tl-card-body">
              <time>{formatDate(m.takenAt, lang)}</time>
              <strong>{memTitle(m, lang)}</strong>
              {m.caption && <small>{m.caption.slice(0, 110)}</small>}
            </span>
          </button>
        </article>
      );
    }
    if (it.type === "event") {
      const e = it.e;
      return (
        <article className={`tl-node is-event is-${side}`} data-reveal={side === "l" ? "left" : "right"}>
          <span className="tl-dot" aria-hidden="true">🎉</span>
          <a href={`/events/${e.id}`} className="tl-card ui-card is-text">
            <span className="tl-card-body">
              <time>{formatDate(e.startsAt, lang)}</time>
              <strong>{e.title}</strong>
              {e.location && <small>📍 {e.location}</small>}
            </span>
          </a>
        </article>
      );
    }
    const a = it.a;
    return (
      <article className={`tl-node is-award is-${side}`} data-reveal={side === "l" ? "left" : "right"}>
        <span className="tl-dot" aria-hidden="true">{a.icon || "🏆"}</span>
        <div className="tl-card ui-card is-text">
          <span className="tl-card-body">
            <time>{formatDate(a.date, lang)}</time>
            <strong>{a.title}</strong>
            {a.description && <small>{a.description}</small>}
          </span>
        </div>
      </article>
    );
  };

  let n = 0;
  return (
    <>
      <PageHero kicker={L("Dòng thời gian", "Timeline")} title={L("Hành trình của chúng mình", "Our journey")} subtitle={L("Kỷ niệm và sự kiện — sắp xếp theo thời gian.", "Memories and events — in order of time.")} />
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Dòng thời gian", "Timeline") }]} />
        <div className="tl-toolbar">
          <div className="ui-chips">
            <Chip active={!kind} onClick={() => setQuery({ kind: "" })}>{L("Tất cả", "All")}</Chip>
            <Chip active={kind === "memory"} icon="📸" onClick={() => setQuery({ kind: "memory" })}>{L("Kỷ niệm", "Memories")}</Chip>
            <Chip active={kind === "event"} icon="🎉" onClick={() => setQuery({ kind: "event" })}>{L("Sự kiện", "Events")}</Chip>
          </div>
          <Segmented value={mode} onChange={(v) => setQuery({ mode: v === "vertical" ? "" : v })} label={L("Bố cục", "Layout")} options={[{ value: "vertical", label: L("Dọc", "Vertical") }, { value: "horizontal", label: L("Ngang", "Horizontal") }]} />
        </div>
        {groups.length > 1 && (
          <nav className="tl-years" aria-label={L("Chuyển đến năm", "Jump to year")}>
            {groups.map(([y]) => <a key={y} href={`#y-${y}`}>{y}</a>)}
          </nav>
        )}
      </div>

      {items.length === 0 ? (
        <div className="ui-container pg-section is-tight">
          <EmptyState
            icon="🕰️"
            title={L("Dòng thời gian đang trống", "The timeline is empty")}
            text={L("Kỷ niệm có ngày chụp và sự kiện sẽ tự động xuất hiện ở đây.", "Dated memories and events appear here automatically.")}
            action={<Button href="/memories" icon="plus">{L("Thêm kỷ niệm", "Add memories")}</Button>}
          />
        </div>
      ) : mode === "horizontal" ? (
        <div className="tl-h" ref={railRef} tabIndex={0} aria-label={L("Dòng thời gian ngang — kéo hoặc cuộn", "Horizontal timeline — drag or scroll")}>
          {items.slice().reverse().map((it) => (
            <div key={`${it.type}-${it.id}`} className="tl-h-item">
              <span className="tl-h-date">{formatDate(it.date, lang, { month: "short", year: "numeric" })}</span>
              <span className="tl-h-dot" aria-hidden="true" />
              <Node it={it} side="r" />
            </div>
          ))}
        </div>
      ) : (
        <div className="ui-container pg-section is-tight">
          <div className="tl-v">
            <span className="tl-line" aria-hidden="true"><i ref={lineRef} /></span>
            {groups.map(([year, months]) => (
              <section key={year} id={`y-${year}`} className="tl-year">
                <h2 className="tl-year-label" data-reveal="scale"><span>{year}</span></h2>
                {[...months.entries()].map(([mk, list]) => (
                  <div key={mk} className="tl-month">
                    <h3 className="tl-month-label" data-reveal="">{new Date(`${mk}-01T00:00:00`).toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { month: "long" })}</h3>
                    {list.map((it) => <Node key={`${it.type}-${it.id}`} it={it} side={n++ % 2 ? "r" : "l"} />)}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
