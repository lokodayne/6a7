import React, { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { memorySrc, useSite } from "../app/SiteDataContext";
import { usePageMeta } from "../app/meta";
import { Avatar, Breadcrumbs, Button, EmptyState, PageHero, SectionHead, TiltCard } from "../ui/primitives";
import { useCountUp } from "../ui/motion";
import Icon from "../components/Icons";

function Counter({ value, label }) {
  const [ref, v] = useCountUp(value, 1100);
  return (
    <div className="ab-count" ref={ref}>
      <strong>{v}</strong>
      <span>{label}</span>
    </div>
  );
}

/* Sticky storytelling: the image column stays pinned while chapters scroll past */
function Story() {
  const { L, t } = useI18n();
  const site = useSite();
  const [active, setActive] = useState(0);
  const refs = useRef([]);
  const chapters = useMemo(() => {
    const base = [
      { emoji: "🏫", title: L("Nơi bắt đầu", "Where it began"), text: site.settings.story || t("about_quote"), img: "/assets/class-6a7.jpg" },
      { emoji: "🤝", title: L("Những người bạn", "The friends"), text: L("32 cá tính khác nhau cùng ngồi chung một lớp, cùng học, cùng chơi và cùng lớn lên tại THCS Vân Đồn.", "32 different personalities sharing one classroom — learning, playing and growing up together at Van Don."), img: "/assets/memory-2.jpg" },
      { emoji: "💙", title: L("Giữ mãi kỷ niệm", "Keeping the memories"), text: L("Trang web này là nơi cả lớp cùng lưu giữ ảnh, video, lời nhắn và những câu chuyện — để sau này mở ra vẫn thấy ấm áp.", "This site is where the whole class keeps photos, videos, notes and stories — so they still feel warm years from now."), img: "/assets/header-avatar.jpg" }
    ];
    const extra = site.published.filter((m) => !m.builtin && m.kind === "image").slice(0, 2);
    extra.forEach((m, i) => base.splice(1 + i * 2, 0, { emoji: "📸", title: m.title, text: m.caption || "", img: memorySrc(m) }));
    return base;
  }, [site.published, site.settings.story, L, t]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number(e.target.dataset.i))),
      { rootMargin: "-45% 0px -45% 0px" }
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [chapters.length]);

  return (
    <div className="ab-story">
      <div className="ab-story-pin" aria-hidden="true">
        {chapters.map((c, i) => (
          <img key={i} src={c.img} alt="" className={i === active ? "is-active" : ""} loading={i ? "lazy" : "eager"} />
        ))}
        <div className="ab-story-dots">
          {chapters.map((_, i) => <span key={i} className={i === active ? "is-active" : ""} />)}
        </div>
      </div>
      <div className="ab-story-text">
        {chapters.map((c, i) => (
          <article key={i} ref={(el) => (refs.current[i] = el)} data-i={i} className={`ab-chapter${i === active ? " is-active" : ""}`}>
            <span className="ab-chapter-n">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="ui-h2">
              <span aria-hidden="true">{c.emoji}</span> {c.title}
            </h3>
            <p>{c.text}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

/* Interactive seating chart ("class map"). Layout is configured by admins in Settings. */
function SeatingMap() {
  const { L } = useI18n();
  const site = useSite();
  const seating = site.settings.seating;
  const [hover, setHover] = useState(null);
  if (!seating || !seating.rows || !seating.cols) {
    return (
      <EmptyState
        icon="🪑"
        title={L("Sơ đồ chỗ ngồi chưa được thiết lập", "Seating chart not set up yet")}
        text={L("Quản trị viên có thể sắp xếp sơ đồ lớp trong mục Quản trị → Cài đặt.", "The admin can arrange the class map under Admin → Settings.")}
      />
    );
  }
  const seats = seating.seats || {};
  return (
    <div className="ab-seat-wrap">
      <div className="ab-board" aria-hidden="true">{L("Bảng", "Board")}</div>
      <div className="ab-seats" style={{ gridTemplateColumns: `repeat(${seating.cols}, minmax(0, 1fr))` }} role="grid" aria-label={L("Sơ đồ lớp", "Class map")}>
        {Array.from({ length: seating.rows * seating.cols }).map((_, idx) => {
          const r = Math.floor(idx / seating.cols);
          const c = idx % seating.cols;
          const s = site.studentById(seats[`${r}-${c}`]);
          return s ? (
            <a
              key={idx}
              href={`/members/${s.id}`}
              className={`ab-seat is-taken${hover === s.id ? " is-hover" : ""}`}
              role="gridcell"
              onMouseEnter={() => setHover(s.id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(s.id)}
              style={{ "--i": idx }}
              title={s.name}
            >
              <Avatar name={s.name} mediaId={s.avatarId} size={38} />
              <span>{s.nickname || s.name.split(" ").slice(-1)[0]}</span>
            </a>
          ) : (
            <span key={idx} className="ab-seat" role="gridcell" aria-label={L("Chỗ trống", "Empty seat")} style={{ "--i": idx }} />
          );
        })}
      </div>
    </div>
  );
}

export default function About() {
  const { L, t } = useI18n();
  const site = useSite();
  usePageMeta(L("Về lớp 6A7", "About 6A7"), L("Câu chuyện, tinh thần và sơ đồ lớp của tập thể 6A7 – THCS Vân Đồn.", "The story, spirit and seating map of Class 6A7."));
  const s = site.settings;

  return (
    <div className="pg-about">
      <PageHero
        kicker={t("about_kicker").replace(/^\d+\s*\/\s*/, "")}
        title={L("Câu chuyện của 6A7", "The story of 6A7")}
        subtitle={s.motto || t("about_quote")}
        art={
          <TiltCard className="ab-emblem" max={10}>
            <img src="/assets/header-avatar.jpg" alt={L("Biểu tượng lớp 6A7", "Class 6A7 emblem")} width="420" height="420" />
            <span className="ab-emblem-ring" aria-hidden="true" />
          </TiltCard>
        }
      >
        <Button href="/members" icon="users">{L("Gặp các thành viên", "Meet the members")}</Button>
        <Button href="/yearbook" variant="secondary" icon="fileText">{L("Mở kỷ yếu", "Open the yearbook")}</Button>
      </PageHero>
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Về lớp", "About") }]} />
      </div>

      <section className="ui-container ab-counts" data-reveal="up">
        <Counter value={site.students.length || s.memberCount || 32} label={t("fact_members_label")} />
        <Counter value={site.published.length} label={L("Kỷ niệm", "Memories")} />
        <Counter value={site.events.length} label={L("Sự kiện", "Events")} />
      </section>

      <section className="pg-section">
        <div className="ui-container">
          <SectionHead kicker={L("Hành trình", "Journey")} title={L("Từng chương một", "Chapter by chapter")} />
          <Story />
        </div>
      </section>

      <section className="pg-section">
        <div className="ui-container ab-two">
          <div>
            <SectionHead kicker={L("Sơ đồ lớp", "Class map")} title={L("Ai ngồi ở đâu?", "Who sits where?")} subtitle={L("Rê chuột hoặc chạm vào từng chỗ ngồi để xem bạn ấy.", "Hover or tap a seat to meet the classmate.")} />
            <SeatingMap />
          </div>
        </div>
      </section>

      <section className="ui-container ab-source">
        <a className="ab-source-link" href="https://github.com/lokodayne/6a7" target="_blank" rel="noopener noreferrer" data-native>
          <Icon name="github" size={22} />
          <span>{L("Bấm vào để xem mã nguồn mở", "Click to view the open source code")}</span>
          <Icon name="external" size={15} />
        </a>
      </section>
    </div>
  );
}
