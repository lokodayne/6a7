import React, { useEffect, useState } from "react";
import { LangSwitch, useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { initialsOf } from "../lib/api";
import Icon from "./Icons";

const CAT_META = {
  web: { icon: "code", label: "Web HTML" },
  game: { icon: "gamepad", label: "Game HTML" },
  art: { icon: "palette", label: "Tranh vẽ" }
};

export default function PortfolioView({
  user,
  projects,
  bgAnimated,
  onToggleBgAnimated,
  onOpenAuth,
  onNavigate,
  onOpenDashboard,
  onOpenProfile,
  onOpenLightbox,
  onOpenProject,
  onOpenAdmin
}) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [activeSection, setActiveSection] = useState("hero");

  useEffect(() => {
    const sections = ["hero", "about", "memories", "social", "projects-showcase", "donate-support"];
    const onScroll = () => {
      const y = window.scrollY + window.innerHeight * 0.32;
      let cur = "hero";
      for (const id of sections) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= y) cur = id;
      }
      setActiveSection(cur);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const copyText = async (label, value) => {
    try { await navigator.clipboard.writeText(value); } catch {}
    showToast(`Đã sao chép ${label}: ${value}`);
  };

  return (
    <div id="portfolio-view" className="portfolio-view">
      <header className="site-header">
        <div className="container header-inner">
          <a href="#hero" className="brand" aria-label="6A7 THCS Vân Đồn - Về đầu trang">
            <span className="brand-avatar-wrap">
              <img src="/assets/header-avatar.jpg" alt="Ảnh lớp 6A7" className="brand-avatar" width="868" height="865" />
            </span>
            <span className="brand-name">THCS Vân Đồn</span>
          </a>

          <nav className="site-nav" aria-label="Điều hướng chính">
            <a href="#hero" className={`nav-link${activeSection === "hero" ? " is-active" : ""}`}>{t("nav_home")}</a>
            <a href="#about" className={`nav-link${activeSection === "about" ? " is-active" : ""}`}>{t("nav_about")}</a>
            <a href="#memories" className={`nav-link${activeSection === "memories" ? " is-active" : ""}`}>{t("nav_memories")}</a>
            <a href="#projects-showcase" className={`nav-link${activeSection === "projects-showcase" ? " is-active" : ""}`}>Dự án</a>
            <a href="#donate-support" className={`nav-link${activeSection === "donate-support" ? " is-active" : ""}`}>Ủng hộ</a>
          </nav>

          <div className="header-right">
            <LangSwitch />
            <div className="header-auth" id="header-auth">
              <button type="button" className="auth-btn auth-btn-ghost" onClick={() => onNavigate("/chat")}>
                <Icon name="chat" size={15} />
                <span>Chat</span>
              </button>
              {user ? (
                <>
                  <button type="button" className="auth-btn auth-btn-primary" onClick={() => onOpenDashboard("overview")}>
                    {t("btn_dashboard")}
                  </button>
                  <button type="button" className="header-user-pill" onClick={() => onOpenProfile(user)}>
                    <span className="dc-avatar dc-avatar-xs" style={{ background: user.avatarColor || "#1557d0" }}>
                      {initialsOf(user.displayName || user.username)}
                    </span>
                    <span>@{user.username}</span>
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="auth-btn auth-btn-ghost" onClick={() => onOpenAuth("login")}>
                    {t("btn_login")}
                  </button>
                  <button type="button" className="auth-btn auth-btn-primary" onClick={() => onOpenAuth("register")}>
                    {t("btn_register")}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* Section 1: Hero */}
        <section id="hero" className="section hero-section" data-section="hero">
          <div className="container hero-grid">
            <div className="hero-copy">
              <p className="hero-eyebrow" data-reveal="">
                <span className="eyebrow-dot" aria-hidden="true" />
                <span>{t("hero_eyebrow")}</span>
              </p>
              <h1 className="hero-title">
                <span className="reveal-mask">
                  <span className="title-top" style={{ "--mask-delay": "0.06s" }}>WE ARE</span>
                </span>
                <span className="reveal-mask">
                  <span className="title-accent" data-text="6A7" style={{ "--mask-delay": "0.18s" }}>6A7</span>
                </span>
              </h1>
              <p className="hero-lead" data-reveal="" style={{ "--stagger": "120ms" }}>
                {t("hero_lead")}
              </p>
              <div className="hero-actions" data-reveal="" style={{ "--stagger": "200ms" }}>
                <button
                  type="button"
                  className="btn-3d"
                  onClick={() => {
                    if (user) onOpenDashboard("overview");
                    else {
                      showToast("Đăng nhập để mở Dashboard 6A7 (10 Game & Camera AR, Dự án, Vẽ tranh & 50+ Công cụ GV/HS).");
                      onOpenAuth("login");
                    }
                  }}
                >
                  <span className="btn-3d-text">{user ? "Vào Dashboard 6A7" : t("hero_cta_explore")}</span>
                  <Icon name="arrowRight" size={16} />
                </button>
                <button type="button" className="btn-ghost" onClick={() => onNavigate("/chat")}>
                  <Icon name="chat" size={16} />
                  <span>Chat Fullscreen</span>
                </button>
                <button type="button" className="btn-ghost" onClick={onToggleBgAnimated} title="Bật hoặc tắt chuyển động 3D">
                  <Icon name="sparkles" size={15} />
                  <span>{bgAnimated ? "3D Motion: On" : "3D Motion: Off"}</span>
                </button>
              </div>
            </div>

            <div className="hero-visual" data-reveal="" style={{ "--stagger": "160ms" }}>
              <div id="hero-stage" className="hero-stage">
                <div className="hero-halo" aria-hidden="true" />
                <button
                  type="button"
                  className="hero-frame"
                  aria-label="Mở ảnh tập thể lớp 6A7 toàn màn hình"
                  onClick={() =>
                    onOpenLightbox({
                      src: "/assets/class-6a7.jpg",
                      title: t("mem_cap_1"),
                      alt: "Ảnh tập thể lớp 6A7 Trường THCS Vân Đồn Quận 4"
                    })
                  }
                >
                  <span className="hero-photo-wrap">
                    <img
                      id="hero-photo"
                      src="/assets/class-6a7.jpg"
                      alt="Tập thể lớp 6A7 Trường THCS Vân Đồn Quận 4"
                      width="1024"
                      height="768"
                      fetchPriority="high"
                      decoding="async"
                    />
                  </span>
                  <span className="hero-zoom-hint" aria-hidden="true">
                    <Icon name="maximize" size={15} />
                  </span>
                </button>

                <div className="float-chip float-chip-top" aria-hidden="true">
                  <span className="chip-avatar-wrap">
                    <img src="/assets/header-avatar.jpg" alt="" className="chip-avatar" width="868" height="865" />
                  </span>
                  <span className="chip-sub">{t("hero_chip_members")}</span>
                </div>
                <div className="float-chip float-chip-bottom" aria-hidden="true">
                  <span className="chip-pin" />
                  <span>{t("hero_chip_school")}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="section-divider" aria-hidden="true" />

        {/* Section 2: Giới thiệu tập thể */}
        <section id="about" className="section about-section" data-section="about">
          <div className="container">
            <div className="section-head" data-reveal="">
              <p className="section-kicker">{t("about_kicker")}</p>
              <h2 className="section-title">{t("about_title")}</h2>
            </div>

            <div className="about-layout">
              <article className="glass-card about-statement" data-reveal="">
                <div className="statement-emblem" aria-hidden="true">
                  <span className="emblem-avatar-wrap">
                    <img src="/assets/header-avatar.jpg" alt="Logo lớp 6A7" className="emblem-avatar" width="868" height="865" />
                  </span>
                </div>
                <div className="statement-body">
                  <p className="statement-tag">{t("about_tag")}</p>
                  <blockquote className="statement-quote">{t("about_quote")}</blockquote>
                </div>
              </article>

              <div className="facts-grid">
                <article className="glass-card fact-card" data-reveal="" style={{ "--stagger": "40ms" }}>
                  <div className="fact-icon" aria-hidden="true"><Icon name="star" size={20} /></div>
                  <p className="fact-label">{t("fact_class_label")}</p>
                  <h3 className="fact-value">6A7</h3>
                </article>
                <article className="glass-card fact-card" data-reveal="" style={{ "--stagger": "100ms" }}>
                  <div className="fact-icon" aria-hidden="true"><Icon name="users" size={20} /></div>
                  <p className="fact-label">{t("fact_members_label")}</p>
                  <h3 className="fact-value"><span data-count="32">32</span> {t("fact_members_unit")}</h3>
                </article>
                <article className="glass-card fact-card" data-reveal="" style={{ "--stagger": "160ms" }}>
                  <div className="fact-icon" aria-hidden="true"><Icon name="gradCap" size={20} /></div>
                  <p className="fact-label">{t("fact_school_label")}</p>
                  <h3 className="fact-value">THCS Vân Đồn</h3>
                </article>
                <article className="glass-card fact-card" data-reveal="" style={{ "--stagger": "220ms" }}>
                  <div className="fact-icon" aria-hidden="true"><Icon name="mapPin" size={20} /></div>
                  <p className="fact-label">{t("fact_area_label")}</p>
                  <h3 className="fact-value">{t("fact_area_val")}</h3>
                </article>
              </div>
            </div>
          </div>
        </section>

        <div className="section-divider" aria-hidden="true" />

        {/* Section 3: Our Memories */}
        <section id="memories" className="section memories-section" data-section="memories">
          <div className="container">
            <div className="section-head" data-reveal="">
              <p className="section-kicker">{t("mem_kicker")}</p>
              <h2 className="section-title">{t("mem_title")}</h2>
              <p className="section-subtitle">{t("mem_subtitle")}</p>
            </div>

            <div className="memories-gallery">
              <button
                type="button"
                className="memory-card"
                data-reveal=""
                style={{ "--stagger": "60ms" }}
                aria-label="Xem toàn màn hình: Tập thể lớp 6A7 – THCS Vân Đồn"
                onClick={() =>
                  onOpenLightbox({
                    src: "/assets/class-6a7.jpg",
                    title: t("mem_cap_1"),
                    alt: "Ảnh tập thể lớp 6A7 trước cửa lớp Trường THCS Vân Đồn"
                  })
                }
              >
                <span className="memory-media">
                  <img src="/assets/class-6a7.jpg" alt="Ảnh tập thể lớp 6A7 trước cửa lớp Trường THCS Vân Đồn" width="1024" height="768" loading="lazy" decoding="async" />
                </span>
                <span className="memory-meta">
                  <span className="memory-copy">
                    <span className="memory-pill">{t("mem_pill_1")}</span>
                    <span className="memory-caption">{t("mem_cap_1")}</span>
                  </span>
                  <span className="memory-expand" aria-hidden="true"><Icon name="maximize" size={16} /></span>
                </span>
              </button>

              <button
                type="button"
                className="memory-card"
                data-reveal=""
                style={{ "--stagger": "140ms" }}
                aria-label="Xem toàn màn hình: Khoảnh khắc bên nhau"
                onClick={() =>
                  onOpenLightbox({
                    src: "/assets/memory-2.jpg",
                    title: t("mem_cap_2"),
                    alt: "Khoảnh khắc bên nhau của tập thể lớp 6A7"
                  })
                }
              >
                <span className="memory-media">
                  <img src="/assets/memory-2.jpg" alt="Khoảnh khắc bên nhau của tập thể lớp 6A7" width="1024" height="768" loading="lazy" decoding="async" />
                </span>
                <span className="memory-meta">
                  <span className="memory-copy">
                    <span className="memory-pill">{t("mem_pill_2")}</span>
                    <span className="memory-caption">{t("mem_cap_2")}</span>
                  </span>
                  <span className="memory-expand" aria-hidden="true"><Icon name="maximize" size={16} /></span>
                </span>
              </button>
            </div>
          </div>
        </section>

        <div className="section-divider" aria-hidden="true" />

        {/* Section 4: Social Media */}
        <section id="social" className="section social-section" data-section="social">
          <div className="container">
            <div className="section-head" data-reveal="">
              <p className="section-kicker">{t("soc_kicker")}</p>
              <h2 className="section-title">{t("soc_title")}</h2>
              <p className="section-subtitle">{t("soc_subtitle")}</p>
            </div>

            <div className="social-grid">
              <a href="https://www.youtube.com/@lop6a7.truongthcsvd" target="_blank" rel="noopener noreferrer" className="glass-card social-card social-youtube" data-reveal="" style={{ "--stagger": "40ms" }}>
                <div className="social-top">
                  <div className="social-orb" aria-hidden="true"><Icon name="youtube" size={26} /></div>
                  <span className="social-external" aria-hidden="true"><Icon name="external" size={16} /></span>
                </div>
                <div className="social-body">
                  <p className="social-platform">YouTube Channel</p>
                  <h3 className="social-name">YouTube – Lớp 6A7</h3>
                  <p className="social-handle">@lop6a7.truongthcsvd</p>
                </div>
                <div className="social-foot"><span className="social-cta">{t("soc_yt_cta")}</span></div>
              </a>

              <a href="https://www.youtube.com/@6A7thcsVD" target="_blank" rel="noopener noreferrer" className="glass-card social-card social-youtube-sub" data-reveal="" style={{ "--stagger": "110ms" }}>
                <div className="social-top">
                  <div className="social-orb" aria-hidden="true"><Icon name="youtube" size={26} /></div>
                  <span className="social-external" aria-hidden="true"><Icon name="external" size={16} /></span>
                </div>
                <div className="social-body">
                  <p className="social-platform">{t("soc_ytsub_tag")}</p>
                  <h3 className="social-name">{t("soc_ytsub_name")}</h3>
                  <p className="social-handle">@6A7thcsVD</p>
                </div>
                <div className="social-foot"><span className="social-cta">{t("soc_ytsub_cta")}</span></div>
              </a>

              <a href="https://www.tiktok.com/@6a7thcsvandon" target="_blank" rel="noopener noreferrer" className="glass-card social-card social-tiktok" data-reveal="" style={{ "--stagger": "180ms" }}>
                <div className="social-top">
                  <div className="social-orb" aria-hidden="true"><Icon name="tiktok" size={24} /></div>
                  <span className="social-external" aria-hidden="true"><Icon name="external" size={16} /></span>
                </div>
                <div className="social-body">
                  <p className="social-platform">TikTok Official</p>
                  <h3 className="social-name">TikTok – 6A7 THCS Vân Đồn</h3>
                  <p className="social-handle">@6a7thcsvandon</p>
                </div>
                <div className="social-foot"><span className="social-cta">{t("soc_tt_cta")}</span></div>
              </a>
            </div>
          </div>
        </section>

        <div className="section-divider" aria-hidden="true" />

        {/* Section 5: Public Community Projects Showcase */}
        <section id="projects-showcase" className="section" data-section="projects-showcase">
          <div className="container">
            <div className="section-head" data-reveal="">
              <p className="section-kicker">04 / DỰ ÁN CỘNG ĐỒNG 6A7</p>
              <h2 className="section-title">Dự án Web, Tranh vẽ &amp; Game HTML</h2>
              <p className="section-subtitle">
                Khám phá các sản phẩm do học sinh và giáo viên lớp 6A7 tạo ra — đăng nhập để xuất bản tác phẩm của riêng bạn.
              </p>
            </div>

            {projects && projects.length > 0 ? (
              <div className="eco-grid-3">
                {projects.slice(0, 6).map((p, idx) => {
                  const meta = CAT_META[p.category] || { icon: "sparkles", label: p.category };
                  return (
                    <article key={p.id} className="eco-card" data-reveal="" style={{ "--stagger": `${idx * 60}ms` }}>
                      <div className="proj-thumb">
                        {p.thumbnailData ? <img src={p.thumbnailData} alt={p.title} /> : <Icon name={meta.icon} size={34} />}
                      </div>
                      <span className="eco-badge">{meta.label}</span>
                      <h4>{p.title}</h4>
                      <p>{p.description || `Tác giả: ${p.authorDisplayName} (@${p.authorUsername})`}</p>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button type="button" className="eco-btn is-primary" onClick={() => onOpenProject(p.id)}>
                          Xem dự án
                        </button>
                        {p.slug && (
                          <a href={`/${p.slug}`} target="_blank" rel="noopener noreferrer" className="eco-btn">
                            /{p.slug} <Icon name="external" size={13} />
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="eco-card" data-reveal="" style={{ textAlign: "center", maxWidth: 620, margin: "0 auto" }}>
                <h4>Chưa có dự án nào được xuất bản</h4>
                <p>Đăng nhập vào Dashboard 6A7 để vẽ tranh, lập trình web hoặc xuất bản trò chơi HTML đầu tiên của lớp.</p>
                <button
                  type="button"
                  className="eco-btn is-primary"
                  onClick={() => (user ? onOpenDashboard("projects") : onOpenAuth("login"))}
                >
                  <Icon name="upload" size={15} />
                  <span>Đăng dự án đầu tiên</span>
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="section-divider" aria-hidden="true" />

        {/* Section 6: Support / Donate QR Section at End of Intro Screen */}
        <section id="donate-support" className="section donate-section" data-section="donate-support">
          <div className="container">
            <div className="glass-card donate-box" data-reveal="">
              <h2 className="donate-heading">AI YÊU THÍCH DỰ ÁN NÀY THÌ ỦNG HỘ</h2>
              <div className="donate-arrow" aria-hidden="true">
                <Icon name="arrowDown" size={20} />
              </div>

              <div className="donate-grid">
                <button
                  type="button"
                  className="donate-qr-btn"
                  aria-label="Phóng to mã QR ủng hộ dự án 6A7"
                  onClick={() =>
                    onOpenLightbox({
                      src: "/assets/donate-qr.png",
                      title: "Ủng hộ dự án 6A7 – CAO ANH DUY",
                      alt: "Mã QR chuyển khoản ủng hộ dự án 6A7 - CAO ANH DUY"
                    })
                  }
                >
                  <img
                    src="/assets/donate-qr.png"
                    alt="Mã QR chuyển khoản ủng hộ dự án 6A7 - CAO ANH DUY"
                    width="540"
                    height="720"
                    loading="lazy"
                    decoding="async"
                  />
                </button>

                <div className="donate-details">
                  <div className="donate-row">
                    <div>
                      <span>Số tài khoản</span>
                      <strong>99ZP26321M81554467</strong>
                    </div>
                    <button type="button" className="donate-copy-btn" onClick={() => copyText("Số TK", "99ZP26321M81554467")}>
                      <Icon name="copy" size={13} /> Sao chép
                    </button>
                  </div>

                  <div className="donate-row">
                    <div>
                      <span>Chủ tài khoản</span>
                      <strong>CAO ANH DUY</strong>
                    </div>
                    <button type="button" className="donate-copy-btn" onClick={() => copyText("Chủ TK", "CAO ANH DUY")}>
                      <Icon name="copy" size={13} /> Sao chép
                    </button>
                  </div>

                  <div className="donate-row">
                    <div>
                      <span>Nội dung chuyển khoản</span>
                      <strong>ung ho du an 6a</strong>
                    </div>
                    <button type="button" className="donate-copy-btn" onClick={() => copyText("Nội dung", "ung ho du an 6a")}>
                      <Icon name="copy" size={13} /> Sao chép
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <div className="footer-brand">
            <p className="footer-title">6A7 – THCS VÂN ĐỒN</p>
            <p className="footer-quote">"Memories never fade."</p>
          </div>
          <div className="footer-links" aria-label="Liên kết mạng xã hội">
            <a href="https://www.youtube.com/@lop6a7.truongthcsvd" target="_blank" rel="noopener noreferrer" className="footer-link">
              <Icon name="youtube" size={15} /><span>YouTube</span>
            </a>
            <a href="https://www.youtube.com/@6A7thcsVD" target="_blank" rel="noopener noreferrer" className="footer-link">
              <Icon name="youtube" size={15} /><span>{t("footer_ytsub")}</span>
            </a>
            <a href="https://www.tiktok.com/@6a7thcsvandon" target="_blank" rel="noopener noreferrer" className="footer-link">
              <Icon name="tiktok" size={14} /><span>TikTok</span>
            </a>
          </div>
        </div>
        <div className="container footer-admin-row">
          <button type="button" id="admin-open-btn" className="footer-admin-btn" aria-label="Mở Admin Dashboard" onClick={onOpenAdmin}>
            <Icon name="lock" size={12} />
            <span>Admin</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
