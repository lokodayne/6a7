import React, { useEffect, useMemo, useRef, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { memorySrc, memoryImage, memoryThumb, useSite } from "../app/SiteDataContext";
import { activity } from "../app/activity";
import { navigate } from "../app/router";
import { usePageMeta } from "../app/meta";
import { usePrefs } from "../app/PrefsContext";
import { Button, EmptyState, IconButton, SectionHead, Segmented, SplitText, TiltCard, formatDate } from "../ui/primitives";
import { useCountUp, useHorizontalScroll, useNow } from "../ui/motion";
import { useLightbox } from "../ui/Lightbox";
import { FavButton, memTitle } from "../ui/memory";
import ClassTimetable from "../ui/Timetable";
import { IslandRibbon } from "../ui/IslandBenchKit";
import { MemoryRoom, TimeCapsule } from "./Yearbook";
import { StudentCard, dailyPick, nextBirthday } from "./shared";

function Greeting({ user }) {
  const { L, lang } = useI18n();
  const now = useNow(1000);
  const d = new Date(now);
  const h = d.getHours();
  const part =
    h < 5 ? L("Khuya rồi", "Still up") : h < 11 ? L("Chào buổi sáng", "Good morning") : h < 13 ? L("Chào buổi trưa", "Good noon") : h < 18 ? L("Chào buổi chiều", "Good afternoon") : L("Chào buổi tối", "Good evening");
  const emoji = h < 5 ? "🌙" : h < 11 ? "🌤️" : h < 13 ? "☀️" : h < 18 ? "🌇" : "🌃";
  return (
    <div className="hm-greet" data-reveal="">
      <span className="hm-greet-emoji" aria-hidden="true">{emoji}</span>
      <span>
        <strong>
          {part}
          {user ? `, ${user.displayName || user.username}` : ""}!
        </strong>
        <span className="hm-clock" aria-label={L("Giờ hiện tại", "Current time")}>
          <time dateTime={d.toISOString()}>{d.toLocaleTimeString(lang === "en" ? "en-GB" : "vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
          <span> · {d.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", { weekday: "long", day: "numeric", month: "long" })}</span>
        </span>
      </span>
    </div>
  );
}

/* Floating 3D stack of real class photos; follows the pointer with depth layers */
function HeroStage({ items }) {
  const lb = useLightbox();
  const { L, lang } = useI18n();
  const { fxOn } = usePrefs();
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !fxOn || !window.matchMedia("(hover: hover)").matches) return undefined;
    let raf = 0;
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--hx", x.toFixed(3));
        el.style.setProperty("--hy", y.toFixed(3));
      });
    };
    const onLeave = () => {
      el.style.setProperty("--hx", 0);
      el.style.setProperty("--hy", 0);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [fxOn]);
  const shown = items.slice(0, 5);
  return (
    <div className="hm-stage" ref={ref} data-parallax="-0.06">
      <span className="hm-halo" aria-hidden="true" />
      <span className="hm-orbit" aria-hidden="true" />
      {shown.map((m, i) => (
        <button
          key={m.id}
          type="button"
          className={`hm-photo is-${i}`}
          style={{ "--i": i }}
          onClick={() => lb.open(shown, i)}
          aria-label={`${L("Xem", "View")}: ${memTitle(m, lang)}`}
        >
          <img src={i === 0 ? memorySrc(m) : memoryThumb(m)} alt={memTitle(m, lang)} width={m.width || 1024} height={m.height || 768} fetchpriority={i === 0 ? "high" : "auto"} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
          {i === 0 && (
            <span className="hm-photo-cap">
              <Icon name="maximize" size={14} /> {memTitle(m, lang)}
            </span>
          )}
        </button>
      ))}
      <span className="hm-chip is-a" aria-hidden="true">📸 {L("Kỷ niệm 6A7", "6A7 memories")}</span>
      <span className="hm-chip is-b" aria-hidden="true">📍 THCS Vân Đồn · Q.4</span>
    </div>
  );
}

function Stat({ value, label, icon }) {
  const [ref, v] = useCountUp(value);
  return (
    <div className="hm-stat" ref={ref} data-reveal="up">
      <span className="hm-stat-ico" aria-hidden="true">{icon}</span>
      <strong>{v}</strong>
      <span>{label}</span>
    </div>
  );
}

function MemoryOfTheDay() {
  const { L, lang } = useI18n();
  const site = useSite();
  const lb = useLightbox();
  const pool = useMemo(() => site.published.filter((m) => m.kind === "image"), [site.published]);
  const daily = useMemo(() => dailyPick(pool, "motd"), [pool]);
  const [current, setCurrent] = useState(null);
  const [spinning, setSpinning] = useState(false);
  const m = current || daily;
  if (!m) return null;
  const shuffle = () => {
    if (pool.length < 2) return;
    setSpinning(true);
    let n = 0;
    const id = window.setInterval(() => {
      setCurrent(pool[Math.floor(Math.random() * pool.length)]);
      if (++n > 7) {
        window.clearInterval(id);
        setSpinning(false);
        activity.bump("randomDiscover");
      }
    }, 90);
  };
  return (
    <div className="hm-motd ui-card is-neu" data-reveal="up" data-perspective="">
      <button type="button" className={`hm-motd-media${spinning ? " is-spinning" : ""}`} onClick={() => lb.open([m])} aria-label={memTitle(m, lang)}>
        <img src={memoryImage(m)} alt="" loading="lazy" />
      </button>
      <div className="hm-motd-body">
        <p className="ui-kicker">{current ? L("Kỷ niệm ngẫu nhiên", "Random memory") : L("Kỷ niệm của ngày", "Memory of the day")}</p>
        <h3 className="ui-h3">{memTitle(m, lang)}</h3>
        <p className="ui-muted">{(lang === "en" && m.captionEn) || m.caption || ""}</p>
        <div className="ui-row">
          <Button variant="soft" size="sm" icon="sparkles" onClick={shuffle} disabled={pool.length < 2 || spinning}>
            {L("Ngẫu nhiên", "Shuffle")}
          </Button>
          {!m.builtin && (
            <Button variant="ghost" size="sm" iconRight="arrowRight" href={`/memories/${m.id}`}>
              {L("Chi tiết", "Details")}
            </Button>
          )}
          <FavButton id={m.id} />
        </div>
      </div>
    </div>
  );
}

function ClassIntro() {
  const { L, t } = useI18n();
  const site = useSite();
  const [tab, setTab] = useState("who");
  const s = site.settings;
  const content = {
    who: {
      title: L("Chúng mình là 6A7", "We are 6A7"),
      body: s.story || t("about_quote"),
      facts: [
        ["🏫", t("fact_school_label"), s.schoolName || "THCS Vân Đồn"],
        ["📍", t("fact_area_label"), t("fact_area_val")],
        ["👥", t("fact_members_label"), `${site.students.length || s.memberCount || 32} ${t("fact_members_unit")}`]
      ]
    },
    spirit: {
      title: L("Tinh thần lớp", "Our spirit"),
      body: s.motto || t("hero_lead"),
      facts: [
        ["🤝", L("Đoàn kết", "Together"), L("Cùng học, cùng chơi", "Learn & play together")],
        ["🌱", L("Lớn lên", "Growing"), L("Mỗi ngày một trưởng thành", "A little wiser every day")],
        ["💙", L("Kỷ niệm", "Memories"), "Memories never fade."]
      ]
    },
    numbers: {
      title: L("6A7 qua những con số", "6A7 in numbers"),
      body: L("Mọi con số đều được tính trực tiếp từ dữ liệu thật của lớp.", "Every number is counted live from the class's real data."),
      facts: [
        ["📸", L("Kỷ niệm", "Memories"), String(site.published.length)],
        ["🗂️", "Album", String(site.albums.length)],
        ["✍️", L("Lời nhắn lưu bút", "Guestbook notes"), String(site.guestbook.length)]
      ]
    }
  };
  const c = content[tab];
  return (
    <div className="hm-intro">
      <Segmented
        value={tab}
        onChange={setTab}
        label={L("Giới thiệu lớp", "Class intro")}
        options={[
          { value: "who", label: L("Chúng mình", "Who we are") },
          { value: "spirit", label: L("Tinh thần", "Spirit") },
          { value: "numbers", label: L("Con số", "Numbers") }
        ]}
      />
      <div className="hm-intro-panel" key={tab}>
        <h3 className="ui-h2">{c.title}</h3>
        <p className="hm-intro-quote ui-serif">“{c.body}”</p>
        <div className="hm-intro-facts">
          {c.facts.map(([e, k, v], i) => (
            <div key={k} className="hm-fact" style={{ "--i": i }}>
              <span aria-hidden="true">{e}</span>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Home({ user, onOpenAuth }) {
  const { L, lang, t } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const lb = useLightbox();
  usePageMeta("", site.settings.seoDescription || t("hero_lead"));
  const railRef = useHorizontalScroll();

  const heroItems = useMemo(() => {
    const pickIds = ["builtin-class", "alb-amazing-1", "alb-2011-1", "alb-kvc-1", "builtin-profile-web"];
    const picked = pickIds.map((id) => site.memoryById(id)).filter(Boolean);
    if (picked.length >= 5) return picked;
    const extras = site.published.filter((m) => m.kind === "image" && !picked.some((p) => p.id === m.id));
    return [...picked, ...extras].slice(0, 5);
  }, [site]);

  const featured = useMemo(() => {
    const reactN = (m) => Object.values(m.reactions || {}).reduce((s, l) => s + l.length, 0);
    const list = site.published
      .filter((m) => m.kind === "image")
      .slice()
      .sort((a, b) => Number(b.featured || 0) - Number(a.featured || 0) || reactN(b) - reactN(a) || String(b.takenAt || b.createdAt || "").localeCompare(String(a.takenAt || a.createdAt || "")));
    return list.slice(0, 14);
  }, [site.published]);

  const featuredStudents = useMemo(() => {
    const withBd = site.students.map((s) => ({ s, bd: nextBirthday(s.birthday) }));
    const soon = withBd.filter((x) => x.bd && x.bd.days <= 30).sort((a, b) => a.bd.days - b.bd.days).map((x) => x.s);
    const rest = site.students.filter((s) => !soon.includes(s));
    const seeded = rest.slice().sort((a, b) => (dailyPick([a.id, b.id], a.id + b.id) === a.id ? -1 : 1));
    return [...soon, ...seeded].slice(0, 8);
  }, [site.students]);

  const copyText = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {}
    showToast(`${L("Đã sao chép", "Copied")} ${label}: ${value}`, { type: "success" });
  };

  const randomMemory = () => {
    if (!site.published.length) return;
    activity.bump("randomDiscover");
    const m = site.published[Math.floor(Math.random() * site.published.length)];
    if (m.builtin) lb.open([m]);
    else navigate(`/memories/${m.id}`);
  };

  return (
    <div className="pg-home">
      {/* ---------- HERO ---------- */}
      <section className="hm-hero">
        <div className="ui-container hm-hero-grid">
          <div className="hm-hero-copy">
            <Greeting user={user} />
            <h1 className="hm-title">
              <SplitText text="WE ARE" className="hm-title-top" />
              <span className="hm-title-accent" data-reveal="scale" style={{ "--d": "260ms" }}>
                6A7
              </span>
            </h1>
            <p className="hm-lead" data-reveal="" style={{ "--d": "320ms" }}>
              {t("hero_lead")}
            </p>
            <div className="hm-actions" data-reveal="" style={{ "--d": "420ms" }}>
              <Button size="lg" magnetic icon="image" href="/memories">
                {L("Khám phá kỷ niệm", "Explore memories")}
              </Button>
              <Button size="lg" variant="secondary" magnetic icon="sparkles" onClick={randomMemory}>
                {L("Kỷ niệm ngẫu nhiên", "Random memory")}
              </Button>
            </div>
            <p className="hm-eyebrow" data-reveal="" style={{ "--d": "520ms" }}>
              <span className="hm-dot" aria-hidden="true" /> {t("hero_eyebrow")}
            </p>
          </div>
          <div className="hm-hero-art" data-reveal="scale" style={{ "--d": "120ms" }}>
            <HeroStage items={heroItems} />
          </div>
        </div>
        <a href="#hm-stats" className="hm-scroll-cue" aria-label={L("Cuộn xuống", "Scroll down")}>
          <span />
        </a>
      </section>

      {/* ---------- STATS ---------- */}
      <section id="hm-stats" className="ui-container hm-stats">
        <Stat value={site.students.length || site.settings.memberCount || 32} label={L("Thành viên", "Members")} icon="👥" />
        <Stat value={site.published.length} label={L("Kỷ niệm", "Memories")} icon="📸" />
        <Stat value={site.albums.length} label="Album" icon="🗂️" />
        <Stat value={site.guestbook.length} label={L("Lời nhắn", "Notes")} icon="✍️" />
      </section>

      {/* ---------- MEMORY OF THE DAY ---------- */}
      <section className="pg-section is-tight">
        <div className="ui-container hm-today">
          <MemoryOfTheDay />
        </div>
      </section>

      {/* ---------- FEATURED MEMORIES RAIL ---------- */}
      <section className="pg-section">
        <div className="ui-container">
          <SectionHead
            kicker={L("Nổi bật", "Featured")}
            title={L("Những khoảnh khắc được yêu thích", "Most loved moments")}
            subtitle={L("Kéo ngang hoặc cuộn để xem thêm — nhấn vào ảnh để xem toàn màn hình.", "Drag or scroll sideways — tap a photo to open it fullscreen.")}
            action={
              <div className="ui-row">
                <IconButton icon="arrowLeft" label={L("Cuộn trái", "Scroll left")} onClick={() => railRef.current?.scrollBy({ left: -360, behavior: "smooth" })} />
                <IconButton icon="arrowRight" label={L("Cuộn phải", "Scroll right")} onClick={() => railRef.current?.scrollBy({ left: 360, behavior: "smooth" })} />
                <Button variant="secondary" iconRight="arrowRight" href="/memories">{L("Tất cả kỷ niệm", "All memories")}</Button>
              </div>
            }
          />
        </div>
        <div className="hm-rail" ref={railRef} tabIndex={0} aria-label={L("Kỷ niệm nổi bật", "Featured memories")}>
          {featured.map((m, i) => (
            <FeaturedTile key={m.id} m={m} list={featured} i={i} />
          ))}
        </div>
      </section>

      {/* ---------- 3D VIRTUAL MEMORY ROOM ---------- */}
      <section className="pg-section is-tight" id="memory-room-3d">
        <div className="ui-container">
          <SectionHead
            kicker={L("Trải nghiệm 3D", "3D experience")}
            title={L("Phòng kỷ niệm 3D", "Virtual 3D memory room")}
            subtitle={L("Kéo xoay 360° hoặc bấm mũi tên để dạo quanh 4 bức tường trưng bày ảnh thật của lớp 6A7.", "Drag 360° or use the arrows to look around all 4 walls of Class 6A7's gallery.")}
            action={<Button variant="secondary" iconRight="arrowRight" href="/albums">{L("Xem Album", "View albums")}</Button>}
          />
          <MemoryRoom />
        </div>
      </section>

      {/* ---------- OFFICIAL CLASS TIMETABLE ---------- */}
      <section className="pg-section is-tight" id="timetable-6a7">
        <div className="ui-container">
          <SectionHead
            kicker={L("Lịch học chính thức", "Official schedule")}
            title={L("Thời khóa biểu Lớp 6A7", "Class 6A7 Timetable")}
            subtitle={L("Lịch học 2 buổi sáng – chiều áp dụng từ ngày 16/11/2026 (tự động nổi bật thứ hôm nay).", "Morning & afternoon schedule effective 16/11/2026 (today's column highlights automatically).")}
          />
          <ClassTimetable />
        </div>
      </section>

      {/* ---------- CLASS INTRO ---------- */}
      <section className="pg-section hm-intro-sec">
        <div className="ui-container hm-intro-grid">
          <div>
            <SectionHead kicker={L("Giới thiệu", "Introduction")} title={L("Một tập thể, nhiều cá tính", "One class, many personalities")} />
            <Button variant="soft" iconRight="arrowRight" href="/about">
              {L("Câu chuyện của lớp", "Our story")}
            </Button>
          </div>
          <ClassIntro />
        </div>
      </section>

      {/* ---------- FEATURED STUDENTS ---------- */}
      <section className="pg-section">
        <div className="ui-container">
          <SectionHead
            kicker={L("Thành viên", "Members")}
            title={L("Gặp gỡ các bạn 6A7", "Meet the classmates")}
            action={<Button variant="secondary" iconRight="arrowRight" href="/members">{L(`Danh sách lớp (${site.students.length})`, `Class roster (${site.students.length})`)}</Button>}
          />
          {featuredStudents.length ? (
            <div className="st-grid is-6">
              {featuredStudents.map((s, i) => (
                <StudentCard key={s.id} s={s} index={i} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon="🧑‍🎓"
              title={L("Danh sách lớp đang được cập nhật", "The class roster is being prepared")}
              text={L("Quản trị viên có thể thêm hồ sơ thành viên trong trang Quản trị.", "The admin can add member profiles from the Admin page.")}
            />
          )}
        </div>
      </section>

      {/* ---------- DIGITAL TIME CAPSULE ---------- */}
      <section className="pg-section is-tight" id="time-capsule">
        <div className="ui-container">
          <SectionHead
            kicker={L("Gửi tương lai", "To the future")}
            title={L("Hộp thời gian 6A7", "6A7 Digital Time Capsule")}
            subtitle={L("Viết một lá thư gửi bản thân hoặc cả lớp — niêm phong trên máy chủ và chỉ mở đúng ngày bạn chọn.", "Write a letter to your future self or the class — sealed on the server until the day you choose.")}
          />
          <TimeCapsule user={user} onOpenAuth={onOpenAuth} />
        </div>
      </section>

      {/* ---------- SOCIAL (preserved) ---------- */}
      <section className="pg-section is-tight">
        <div className="ui-container">
          <SectionHead kicker={t("soc_kicker").replace(/^\d+\s*\/\s*/, "")} title={t("soc_title")} subtitle={t("soc_subtitle")} />
          <div className="ui-grid c3">
            {[
              ["https://www.youtube.com/@lop6a7.truongthcsvd", "youtube", "YouTube Channel", "YouTube – Lớp 6A7", "@lop6a7.truongthcsvd", t("soc_yt_cta"), "is-yt"],
              ["https://www.youtube.com/@6A7thcsVD", "youtube", t("soc_ytsub_tag"), t("soc_ytsub_name"), "@6A7thcsVD", t("soc_ytsub_cta"), "is-yt2"],
              ["https://www.tiktok.com/@6a7thcsvandon", "tiktok", "TikTok Official", "TikTok – 6A7 THCS Vân Đồn", "@6a7thcsvandon", t("soc_tt_cta"), "is-tt"]
            ].map(([href, icon, tag, name, handle, cta, cls], i) => (
              <TiltCard as="a" key={href} href={href} target="_blank" rel="noopener noreferrer" className={`hm-social ui-card ${cls}`} data-reveal="up" style={{ "--d": `${i * 70}ms` }}>
                <span className="hm-social-orb"><Icon name={icon} size={24} /></span>
                <small>{tag}</small>
                <strong>{name}</strong>
                <span className="ui-muted">{handle}</span>
                <span className="hm-social-cta">{cta} <Icon name="external" size={13} /></span>
              </TiltCard>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- DONATE (preserved) ---------- */}
      <section className="pg-section is-tight" id="donate-support">
        <div className="ui-container">
          <div className="hm-donate ui-card is-neu" data-reveal="scale" data-perspective="">
            <div style={{ textAlign: "center", marginBottom: 4 }}>
              <IslandRibbon tone="gold">⚡ Ủng hộ &amp; Server Boost 6A7</IslandRibbon>
            </div>
            <h2 className="ui-h2">{L("AI YÊU THÍCH DỰ ÁN NÀY THÌ ỦNG HỘ", "LOVE THIS PROJECT? SUPPORT IT")}</h2>
            <div className="hm-donate-arrow" aria-hidden="true">
              <Icon name="arrowDown" size={22} />
            </div>
            <div className="hm-donate-grid">
              <button
                type="button"
                className="hm-donate-qr"
                aria-label={L("Phóng to mã QR ủng hộ", "Enlarge the support QR code")}
                onClick={() => lb.open([{ id: "donate-qr", ephemeral: true, builtin: true, kind: "image", src: "/assets/donate-qr.png", title: "Ủng hộ dự án 6A7 – CAO ANH DUY" }])}
              >
                <img src="/assets/donate-qr.png" alt="Mã QR chuyển khoản ủng hộ dự án 6A7 - CAO ANH DUY" width="540" height="720" loading="lazy" />
              </button>
              <div className="hm-donate-rows">
                {[
                  [L("Số tài khoản", "Account number"), "99ZP26321M81554467"],
                  [L("Chủ tài khoản", "Account holder"), "CAO ANH DUY"],
                  [L("Nội dung chuyển khoản", "Transfer note"), "ung ho du an 6a"]
                ].map(([label, value]) => (
                  <div key={label} className="hm-donate-row">
                    <div>
                      <small>{label}</small>
                      <strong>{value}</strong>
                    </div>
                    <Button variant="soft" size="sm" icon="copy" onClick={() => copyText(label, value)}>
                      {L("Sao chép", "Copy")}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            <div className="hm-donate-boost-cta">
              <div>
                <strong>⚡ {L("Boost Server 6A7 — 1 Boost = 5.000đ hoặc 100 Coin miễn phí!", "Boost Server 6A7 — 1 Boost = 5,000 VND or 100 free Coins!")}</strong>
                <small>{L("Thanh toán qua mã QR ZaloPay ở trên hoặc đưa tiền mặt trực tiếp cho Admin để mở khóa thêm tính năng toàn web.", "Pay via the ZaloPay QR above or hand cash directly to Admin to unlock site-wide perks.")}</small>
              </div>
              <Button
                variant="primary"
                size="sm"
                icon="sparkles"
                onClick={() => (user ? navigate("/dashboard?tab=boost") : window.dispatchEvent(new Event("6a7-open-boost")))}
              >
                {L("⚡ Boost & Kiếm Coin ngay", "⚡ Boost & Earn Coins")}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function FeaturedTile({ m, list, i }) {
  const lb = useLightbox();
  const { lang } = useI18n();
  return (
    <TiltCard as="figure" className="hm-tile" data-reveal="right" style={{ "--d": `${Math.min(i, 6) * 60}ms` }}>
      <button type="button" onClick={() => lb.open(list, i)} aria-label={memTitle(m, lang)}>
        <img src={memoryImage(m)} alt="" loading="lazy" decoding="async" draggable="false" />
        {(m.kind === "video" || m.kind === "youtube") && <span className="mem-play"><Icon name="play" size={16} filled /></span>}
      </button>
      <figcaption>
        <strong>{memTitle(m, lang)}</strong>
        {m.takenAt && <small>{formatDate(m.takenAt, lang, { month: "short", year: "numeric" })}</small>}
      </figcaption>
      <FavButton id={m.id} className="mem-fav" />
    </TiltCard>
  );
}
