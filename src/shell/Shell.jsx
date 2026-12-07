import DayNightSwitch from "../ui/DayNightSwitch";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "../components/Icons";
import { LangSwitch, useI18n } from "../context/I18nContext";
import { usePrefs } from "../app/PrefsContext";
import { navigate, useRoute } from "../app/router";
import { useSite } from "../app/SiteDataContext";
import { Avatar, IconButton } from "../ui/primitives";
import { useMagnetic } from "../ui/motion";
import { sfx } from "./audio";
import { useLook } from "../app/looks";
import { LookAvatar, LookName } from "../ui/cosmetics";
import { nativeApp } from "../components/PwaGate";
import { brandName, logoSrc } from "../lib/appLogo";
import { DynamicStatusIsland } from "../ui/IslandBenchKit";

/* Uses the member's own photo + decoration when they set one in the dashboard */
function UserAvatar({ user, mediaId, size, ring }) {
  const look = useLook(user.id);
  if (look.avatar || look.deco) return <LookAvatar uid={user.id} name={user.displayName || user.username} color={user.avatarColor} size={size} deco={size >= 40} />;
  return <Avatar name={user.displayName || user.username} mediaId={mediaId} size={size} ring={ring} />;
}

export const NAV = [
  { href: "/", section: "home", icon: "home", vi: "Trang chủ", en: "Home" },
  { href: "/memories", section: "memories", icon: "image", vi: "Kỷ niệm", en: "Memories" },
  { href: "/members", section: "members", icon: "users", vi: "Thành viên", en: "Members" },
  { href: "/events", section: "events", icon: "star", vi: "Sự kiện", en: "Events" },
  { href: "/guestbook", section: "guestbook", icon: "chat", vi: "Lưu bút", en: "Guestbook" }
];
export const MORE_NAV = [
  { href: "/about", section: "about", icon: "gradCap", vi: "Về lớp", en: "About", descVi: "Câu chuyện & sơ đồ lớp", descEn: "Story & seating chart" },
  { href: "/albums", section: "albums", icon: "folder", vi: "Album", en: "Albums", descVi: "Theo sự kiện, tháng, năm học", descEn: "By event, month, school year" },
  { href: "/games", section: "games", icon: "gamepad", vi: "Trò chơi", en: "Games", descVi: "Đố vui, minigame, bình chọn", descEn: "Quizzes, mini-games, polls" },
  { href: "/yearbook", section: "yearbook", icon: "fileText", vi: "Kỷ yếu", en: "Yearbook", descVi: "Kỷ yếu thành viên lớp 6A7", descEn: "Class 6A7 member yearbook" },
  { href: "/download", section: "download", icon: "download", vi: "Tải ứng dụng", en: "Get the app", descVi: "Windows, macOS, Linux, Android", descEn: "Windows, macOS, Linux, Android" },
  { href: "/settings", section: "settings", icon: "sparkles", vi: "Cài đặt", en: "Settings", descVi: "Giao diện, hiệu ứng, trợ năng", descEn: "Theme, motion, accessibility" }
];

function NavLinks({ section, L }) {
  const listRef = useRef(null);
  const [pill, setPill] = useState({ x: 0, w: 0, o: 0 });
  const place = (el) => {
    if (!el || !listRef.current) return setPill((p) => ({ ...p, o: 0 }));
    setPill({ x: el.offsetLeft, w: el.offsetWidth, o: 1 });
  };
  const toActive = () => place(listRef.current?.querySelector(".is-active"));
  useLayoutEffect(toActive, [section, L]);
  useEffect(() => {
    const raf = requestAnimationFrame(toActive);
    const onResize = () => toActive();
    window.addEventListener("resize", onResize);
    if (document.fonts?.ready) document.fonts.ready.then(toActive).catch(() => {});
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [section, L]);
  return (
    <ul className="sh-nav" ref={listRef} onMouseLeave={toActive}>
      <span className="sh-nav-pill" style={{ transform: `translateX(${pill.x}px)`, width: pill.w, opacity: pill.o }} aria-hidden="true" />
      {NAV.map((n) => (
        <li key={n.href}>
          <a
            href={n.href}
            className={`sh-nav-link${section === n.section ? " is-active" : ""}`}
            aria-current={section === n.section ? "page" : undefined}
            onMouseEnter={(e) => place(e.currentTarget)}
            onFocus={(e) => place(e.currentTarget)}
          >
            {L(n.vi, n.en)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function MoreMenu({ section, L }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  useEffect(() => setOpen(false), [section]);
  const active = MORE_NAV.some((n) => n.section === section);
  return (
    <div className="sh-more" ref={ref}>
      <button type="button" className={`sh-nav-link sh-more-btn${active ? " is-active-soft" : ""}`} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((v) => !v)}>
        {L("Khám phá", "Explore")}
        <Icon name="chevronDown" size={14} />
      </button>
      <div className={`sh-more-panel${open ? " is-open" : ""}`} role="menu">
        {MORE_NAV.map((n, i) => (
          <a key={n.href} href={n.href} role="menuitem" className={`sh-more-item${section === n.section ? " is-active" : ""}`} style={{ "--i": i }}>
            <span className="sh-more-ico">
              <Icon name={n.icon} size={18} />
            </span>
            <span>
              <strong>{L(n.vi, n.en)}</strong>
              <small>{L(n.descVi, n.descEn)}</small>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

function AccountMenu({ user, onOpenAuth, onOpenProfile, onLogout, L }) {
  const site = useSite();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  if (!user) {
    return (
      <button type="button" className="ui-btn is-primary is-sm sh-login" onClick={() => onOpenAuth("login")}>
        <Icon name="user" size={14} />
        <span className="ui-btn-label">{L("Đăng nhập", "Sign in")}</span>
      </button>
    );
  }
  const go = (href) => {
    setOpen(false);
    navigate(href);
  };
  return (
    <div className="sh-account" ref={ref}>
      <button type="button" className="sh-account-btn" aria-expanded={open} aria-label={L("Tài khoản", "Account")} onClick={() => setOpen((v) => !v)}>
        <UserAvatar user={user} mediaId={site.accounts[user.id]} size={34} ring />
      </button>
      <div className={`sh-more-panel sh-account-panel${open ? " is-open" : ""}`} role="menu">
        <div className="sh-account-head">
          <UserAvatar user={user} mediaId={site.accounts[user.id]} size={44} />
          <div>
            <LookName uid={user.id} as="strong">{user.displayName}</LookName>
            <small>@{user.username}</small>
          </div>
        </div>
        <button type="button" className="sh-more-item" role="menuitem" onClick={() => { setOpen(false); onOpenProfile(user); }}>
          <span className="sh-more-ico"><Icon name="user" size={16} /></span>
          <span><strong>{L("Hồ sơ của tôi", "My profile")}</strong></span>
        </button>
        <button type="button" className="sh-more-item" role="menuitem" onClick={() => go("/dashboard")}>
          <span className="sh-more-ico"><Icon name="grid" size={16} /></span>
          <span><strong>Dashboard</strong></span>
        </button>
        <button type="button" className="sh-more-item" role="menuitem" onClick={() => go("/chat")}>
          <span className="sh-more-ico"><Icon name="chat" size={16} /></span>
          <span><strong>Chat 6A7</strong></span>
        </button>
        <button type="button" className="sh-more-item" role="menuitem" onClick={() => go("/settings")}>
          <span className="sh-more-ico"><Icon name="sparkles" size={16} /></span>
          <span><strong>{L("Cài đặt", "Settings")}</strong></span>
        </button>
        <button type="button" className="sh-more-item is-danger" role="menuitem" onClick={() => { setOpen(false); onLogout(); }}>
          <span className="sh-more-ico"><Icon name="logout" size={16} /></span>
          <span><strong>{L("Đăng xuất", "Sign out")}</strong></span>
        </button>
      </div>
    </div>
  );
}

export function Header({ user, onOpenAuth, onOpenProfile, onLogout, onOpenSearch }) {
  const { L } = useI18n();
  const { isDark, setPref } = usePrefs();
  const route = useRoute();
  const inApp = Boolean(nativeApp());
  const [mobileOpen, setMobileOpen] = useState(false);
  const brandRef = useMagnetic(0.18);
  useEffect(() => setMobileOpen(false), [route.key]);
  useEffect(() => {
    document.body.classList.toggle("is-sheet-open", mobileOpen);
    if (!mobileOpen) return undefined;
    const esc = (e) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [mobileOpen]);

  return (
    <>
      <header className="sh-header">
        <div className="sh-bar">
          <a href="/" className="sh-brand" ref={brandRef} aria-label="6A7 – Trang chủ">
            <span className="sh-brand-mark">
              <img src={logoSrc()} alt="" width="36" height="36" />
            </span>
            <span className="sh-brand-text">
              <strong>{brandName()}</strong>
              <small>THCS Vân Đồn · Q.4</small>
            </span>
          </a>
          <nav className="sh-nav-wrap" aria-label={L("Điều hướng chính", "Main navigation")}>
            <NavLinks section={route.section} L={L} />
            <MoreMenu section={route.section} L={L} />
          </nav>
          <div className="sh-actions">
            {!inApp && (
              <a href="/download" className={`sh-dl-btn${route.section === "download" ? " is-active" : ""}`} aria-label={L("Tải ứng dụng", "Get the app")} title={L("Tải ứng dụng 6A7", "Get the 6A7 app")}>
                <Icon name="download" size={16} />
                <span className="sh-dl-label">{L("Tải app", "Get app")}</span>
              </a>
            )}
            <button type="button" className="sh-search-btn" onClick={onOpenSearch} aria-label={L("Tìm kiếm (Ctrl K)", "Search (Ctrl K)")}>
              <Icon name="search" size={16} />
              <span className="sh-search-label">{L("Tìm kiếm", "Search")}</span>
              <kbd>⌘K</kbd>
            </button>
            <DayNightSwitch
              className="sh-theme-switch"
              scale={0.36}
              checked={isDark}
              label={L("Chế độ tối", "Dark mode")}
              onChange={(v) => {
                sfx("whoosh");
                setPref("theme", v ? "dark" : "light");
              }}
            />
            <span className="sh-lang"><LangSwitch /></span>
            <AccountMenu user={user} onOpenAuth={onOpenAuth} onOpenProfile={onOpenProfile} onLogout={onLogout} L={L} />
            <button type="button" className={`sh-burger${mobileOpen ? " is-open" : ""}`} aria-label={L("Mở menu", "Open menu")} aria-expanded={mobileOpen} onClick={() => setMobileOpen((v) => !v)}>
              <span /><span /><span />
            </button>
          </div>
        </div>
        <div className="sh-progress" aria-hidden="true" />
      </header>
      <DynamicStatusIsland user={user} onOpenAuth={onOpenAuth} />

      <div className={`sh-sheet${mobileOpen ? " is-open" : ""}`} aria-hidden={!mobileOpen}>
        <div className="sh-sheet-inner">
          <div className="sh-sheet-grid">
            {[
              ...NAV,
              ...MORE_NAV,
              { href: "/chat", section: "chat", icon: "chat", vi: "Chat 6A7", en: "6A7 Chat" },
              { href: "/dashboard", section: "dashboard", icon: "grid", vi: "Dashboard", en: "Dashboard" }
            ].map((n, i) => (
              <a key={n.href} href={n.href} className={`sh-sheet-item${route.section === n.section ? " is-active" : ""}`} style={{ "--i": i }} tabIndex={mobileOpen ? 0 : -1}>
                <Icon name={n.icon} size={20} />
                <span>{L(n.vi, n.en)}</span>
              </a>
            ))}
          </div>
          <div className="sh-sheet-foot">
            <LangSwitch />
            <button type="button" className="ui-btn is-secondary is-sm" onClick={() => setPref("theme", isDark ? "light" : "dark")} tabIndex={mobileOpen ? 0 : -1}>
              <Icon name={isDark ? "sun" : "moon"} size={14} />
              <span className="ui-btn-label">{isDark ? L("Sáng", "Light") : L("Tối", "Dark")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile bottom tab bar */}
      <nav className="sh-tabbar" aria-label={L("Điều hướng nhanh", "Quick navigation")}>
        {NAV.slice(0, 4).map((n) => (
          <a key={n.href} href={n.href} className={route.section === n.section ? "is-active" : ""} aria-current={route.section === n.section ? "page" : undefined}>
            <Icon name={n.icon} size={20} />
            <span>{L(n.vi, n.en)}</span>
          </a>
        ))}
        <button type="button" onClick={onOpenSearch}>
          <Icon name="search" size={20} />
          <span>{L("Tìm", "Search")}</span>
        </button>
      </nav>
    </>
  );
}

export function Footer({ onOpenAdmin }) {
  const { L } = useI18n();
  const site = useSite();
  return (
    <footer className="sh-footer">
      <div className="ui-container sh-footer-grid">
        <div className="sh-footer-brand">
          <p className="sh-footer-title">6A7 – THCS VÂN ĐỒN</p>
          <p className="sh-footer-quote">“Memories never fade.”</p>
          <p className="sh-footer-meta">{site.settings.motto || L("Quận 4, TP. Hồ Chí Minh", "District 4, Ho Chi Minh City")}</p>
          <a className="sh-source" href="https://github.com/lokodayne/6a7" target="_blank" rel="noopener noreferrer" data-native>
            <Icon name="github" size={18} />
            <span>{L("Bấm vào để xem mã nguồn mở", "Click to view the open source code")}</span>
          </a>
          <div>
            <button type="button" className="sh-footer-boost" onClick={() => window.dispatchEvent(new Event("6a7-open-boost"))}>
              ⚡ {L("Boost Server 6A7 (5k / 100 Coin)", "Boost 6A7 Server (5k / 100 Coin)")}
            </button>
          </div>
        </div>
        <div>
          <p className="sh-footer-h">{L("Khám phá", "Explore")}</p>
          <ul>
            {NAV.slice(1).map((n) => (
              <li key={n.href}><a href={n.href}>{L(n.vi, n.en)}</a></li>
            ))}
          </ul>
        </div>
        <div>
          <p className="sh-footer-h">{L("Thêm", "More")}</p>
          <ul>
            {MORE_NAV.map((n) => (
              <li key={n.href}><a href={n.href}>{L(n.vi, n.en)}</a></li>
            ))}
            <li><a href="/chat">Chat 6A7</a></li>
          </ul>
        </div>
        <div>
          <p className="sh-footer-h">{L("Kết nối", "Connect")}</p>
          <ul className="sh-social">
            <li><a href="https://www.youtube.com/@lop6a7.truongthcsvd" target="_blank" rel="noopener noreferrer"><Icon name="youtube" size={15} /> YouTube</a></li>
            <li><a href="https://www.youtube.com/@6A7thcsVD" target="_blank" rel="noopener noreferrer"><Icon name="youtube" size={15} /> {L("YouTube Phụ", "YouTube 2nd")}</a></li>
            <li><a href="https://www.tiktok.com/@6a7thcsvandon" target="_blank" rel="noopener noreferrer"><Icon name="tiktok" size={14} /> TikTok</a></li>
          </ul>
        </div>
      </div>
      <div className="ui-container sh-footer-bottom">
        <span>© {new Date().getFullYear()} 6A7 · {L("Lưu giữ bằng cả trái tim", "Kept with all our hearts")}</span>
        <button type="button" className="sh-admin-btn" onClick={onOpenAdmin}>
          <Icon name="lock" size={12} /> Admin
        </button>
      </div>
    </footer>
  );
}

export function BackToTop() {
  const { L } = useI18n();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 900);
    window.addEventListener("scroll", on, { passive: true });
    on();
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button
      type="button"
      className={`sh-top${show ? " is-show" : ""}`}
      aria-label={L("Lên đầu trang", "Back to top")}
      tabIndex={show ? 0 : -1}
      onClick={() => window.scrollTo({ top: 0, behavior: document.documentElement.classList.contains("reduce-motion") ? "auto" : "smooth" })}
    >
      <svg viewBox="0 0 36 36" className="sh-top-ring" aria-hidden="true">
        <circle cx="18" cy="18" r="16" pathLength="100" />
      </svg>
      <Icon name="chevronUp" size={18} />
    </button>
  );
}
