import React, { Suspense, lazy, useEffect, useState } from "react";
import { brandName, logoSrc } from "../lib/appLogo";
import { LangSwitch, useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { apiRequest, initialsOf } from "../lib/api";
import Icon from "./Icons";
import SubmissionsPane from "./SubmissionsPane";
import { useLook } from "../app/looks";
import { LookAvatar, LookName } from "../ui/cosmetics";
import { ThemeCanvas, themeTone } from "./DashTheme";

const GamesHub = lazy(() => import("./GamesHub"));
const ProjectsHub = lazy(() => import("./ProjectsHub"));
const EducationHub = lazy(() => import("./EducationHub"));
const Customize = lazy(() => import("./Customize"));
const AiGameMaker = lazy(() => import("./AiGameMaker"));

const NAV_ITEMS = [
  { id: "overview", icon: "grid", label: "Bảng điều khiển" },
  { id: "chat", icon: "chat", label: "Chat Fullscreen" },
  { id: "projects", icon: "folder", label: "Dự án & Vẽ tranh" },
  { id: "customize", icon: "palette", label: "Tùy chỉnh hồ sơ ✨" },
  { id: "ai", icon: "sparkles", label: "Xưởng Game AI" },
  { id: "games", icon: "gamepad", label: "10 Game & Camera" },
  { id: "education", icon: "gradCap", label: "Giáo viên & Học sinh" },
  { id: "submissions", icon: "code", label: "Xuất bản HTML" },
  { id: "profile", icon: "user", label: "Hồ sơ cá nhân" }
];

export default function MemberDashboard({
  user,
  activeTab,
  onSelectTab,
  members,
  submissions,
  projects,
  classroomItems,
  onRefresh,
  onNavigate,
  onOpenProfile,
  onOpenProject,
  onOpenAuth,
  onUserUpdated,
  onLogout,
  onToast,
  pwa = false,
  onOpenAdmin
}) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const look = useLook(user.id);
  const [previewTheme, setPreviewTheme] = useState(null);
  const theme = previewTheme !== null ? previewTheme : look.theme || "";
  const toast = onToast || showToast;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({
    displayName: user.displayName || "",
    pronouns: user.pronouns || "",
    customStatus: user.customStatus || "",
    bio: user.bio || "",
    presence: user.presenceSetting || user.presence || "online",
    role: user.role || "student"
  });
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setProfileForm({
      displayName: user.displayName || "",
      pronouns: user.pronouns || "",
      customStatus: user.customStatus || "",
      bio: user.bio || "",
      presence: user.presenceSetting || user.presence || "online",
      role: user.role || "student"
    });
  }, [user]);

  const handleNavClick = (id) => {
    setMobileMenuOpen(false);
    if (id === "chat") {
      onNavigate("/chat");
      return;
    }
    onSelectTab(id);
  };

  const mySubsCount = submissions.filter(
    (s) => String(s.authorUsername || "").toLowerCase() === String(user.username || "").toLowerCase()
  ).length;

  const currentTitle = NAV_ITEMS.find((x) => x.id === activeTab)?.label || "Bảng điều khiển";

  const saveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const data = await apiRequest("/api/profile", { method: "PATCH", body: profileForm });
      if (data.user) onUserUpdated(data.user);
      showToast("Đã cập nhật hồ sơ thành công!");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const copyId = async () => {
    try { await navigator.clipboard.writeText(user.id); } catch {}
    showToast(`Đã sao chép User ID: ${user.id}`);
  };

  return (
    <>
      {theme && <ThemeCanvas key={theme} theme={theme} className="dash-theme-bg" />}
      <section
        id="member-dashboard"
        className={`member-dashboard${collapsed ? " is-collapsed" : ""}${theme ? ` has-theme is-${themeTone(theme)}` : ""}${pwa ? " is-pwa" : ""}`}
        aria-label="Bảng điều khiển thành viên lớp 6A7"
      >
        <aside id="dash-sidebar" className={`dash-sidebar${mobileMenuOpen ? " is-open" : ""}`}>
          <div className="dash-brand">
            <span className="brand-avatar-wrap">
              <img src={logoSrc()} alt="6A7" className="brand-avatar" width="868" height="865" />
            </span>
            <div className="dash-brand-text">
              <strong>{brandName() === "6A7" ? "6A7 Portal" : brandName()}</strong>
              <small>{user.extraRole === "admin" ? "Admin" : user.extraRole === "dev" ? "Dev" : user.extraRole === "staff" ? "Staff" : user.role === "teacher" ? "Giáo viên" : "Học sinh"} • {user.stars || 0} sao</small>
            </div>
            <button
              type="button"
              id="dash-collapse-btn"
              className="dash-collapse-btn"
              title={t("dash_collapse")}
              onClick={() => setCollapsed((v) => !v)}
            >
              <Icon name="chevronLeft" size={15} />
            </button>
          </div>

          <nav className="dash-nav" id="dash-nav" aria-label="Điều hướng bảng điều khiển">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`dash-nav-item${activeTab === item.id ? " is-active" : ""}`}
                data-dash-tab={item.id}
                onClick={() => handleNavClick(item.id)}
              >
                <Icon name={item.icon} size={17} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="dash-sidebar-foot">
            {(user.isAdmin || user.canManage || user.role === "teacher") && onOpenAdmin && (
              <button type="button" className="dash-foot-btn is-admin" onClick={onOpenAdmin}>
                <span aria-hidden="true">🛡️</span>
                <span>Admin Dashboard</span>
              </button>
            )}
            {!pwa && (
              <button type="button" className="dash-foot-btn" onClick={() => onNavigate("/")}>
                <Icon name="arrowLeft" size={15} />
                <span>{t("btn_back_portfolio")}</span>
              </button>
            )}
            <button type="button" className="dash-foot-btn is-danger" onClick={onLogout}>
              <Icon name="logout" size={15} />
              <span>{t("prof_logout")}</span>
            </button>
          </div>
        </aside>

        <div className="dash-main">
          <header className="dash-topbar">
            <div className="dash-topbar-left">
              <button
                type="button"
                id="dash-mobile-open"
                className="dash-mobile-btn"
                aria-label="Mở menu bảng điều khiển"
                onClick={() => setMobileMenuOpen((v) => !v)}
              >
                <Icon name="menu" size={18} />
              </button>
              <h2 id="dash-current-title" className="dash-topbar-title">{currentTitle}</h2>
            </div>

            <div className="dash-topbar-right">
              <LangSwitch />
              {(user.isAdmin || user.canManage || user.role === "teacher") && onOpenAdmin && (
                <button type="button" className="auth-btn auth-btn-ghost dash-top-admin" onClick={onOpenAdmin} title="Admin Dashboard">
                  <span aria-hidden="true">🛡️</span>
                  <span>Admin</span>
                </button>
              )}
              {!pwa && (
                <button type="button" className="auth-btn auth-btn-ghost dash-top-back" onClick={() => onNavigate("/")}>
                  <Icon name="arrowLeft" size={14} />
                  <span>Trang chủ</span>
                </button>
              )}
              <button type="button" className="header-user-pill" onClick={() => onOpenProfile(user)}>
                <LookAvatar uid={user.id} name={user.displayName || user.username} color={user.avatarColor} size={26} deco={false} />
                <LookName uid={user.id}>{user.displayName || `@${user.username}`}</LookName>
              </button>
            </div>
          </header>

          <div className="dash-content">
            {activeTab === "overview" && (
              <div className="dash-pane" data-dash-pane="overview">
                <div className="glass-card dash-welcome-card">
                  <div className="dash-welcome-copy">
                    <p className="dash-welcome-kicker">6A7 • THCS VÂN ĐỒN • {user.extraRole === "admin" ? "ADMIN" : user.extraRole === "dev" ? "DEV" : user.extraRole === "staff" ? "STAFF" : user.role === "teacher" ? "GIÁO VIÊN" : "HỌC SINH"}</p>
                    <h3>
                      <span>{t("dash_welcome_prefix")}</span>{" "}
                      <LookName uid={user.id} className="dash-welcome-name">{user.displayName || user.username}</LookName>
                    </h3>
                    <p>{t("dash_welcome_sub")}</p>
                  </div>
                  <div className="dash-welcome-actions">
                    <button type="button" className="btn-3d" onClick={() => onSelectTab("projects")}>
                      <Icon name="palette" size={15} />
                      <span>Đăng Dự Án &amp; Vẽ Tranh</span>
                    </button>
                    <button type="button" className="btn-ghost" onClick={() => onNavigate("/chat")}>
                      <Icon name="chat" size={15} />
                      <span>Chat Fullscreen</span>
                    </button>
                  </div>
                </div>

                <div className="dash-stats-grid">
                  <article className="glass-card dash-stat-tile">
                    <span>{t("dash_stat_members")}</span>
                    <strong>{members.length}</strong>
                  </article>
                  <article className="glass-card dash-stat-tile">
                    <span>Dự án cộng đồng</span>
                    <strong>{projects.length}</strong>
                  </article>
                  <article className="glass-card dash-stat-tile">
                    <span>{t("dash_stat_my_subs")}</span>
                    <strong>{mySubsCount}</strong>
                  </article>
                  <article className="glass-card dash-stat-tile">
                    <span>Sao tuyên dương</span>
                    <strong>{user.stars || 0}</strong>
                  </article>
                </div>

                <h4 className="dash-subhead">Không gian ứng dụng 6A7</h4>
                <div className="dash-quick-grid">
                  <button type="button" className="glass-card dash-qa-card is-hot" onClick={() => onSelectTab("customize")}>
                    <Icon name="palette" size={20} />
                    <strong>Tùy chỉnh hồ sơ ✨</strong>
                    <p>Đổi avatar, trang trí avatar, khung hồ sơ, màu & phông tên, banner động và giao diện dashboard</p>
                  </button>
                  <button type="button" className="glass-card dash-qa-card is-hot" onClick={() => onSelectTab("ai")}>
                    <Icon name="sparkles" size={20} />
                    <strong>Xưởng Game AI 🤖</strong>
                    <p>Mô tả trò chơi bằng lời, AI lập trình game cho bạn chơi và đăng cho cả lớp</p>
                  </button>
                  <button type="button" className="glass-card dash-qa-card" onClick={() => onSelectTab("submissions")}>
                    <Icon name="code" size={20} />
                    <strong>Xuất bản Web HTML (/slug)</strong>
                    <p>Tải lên file .html để nhận đường dẫn riêng tự nhận diện không trùng root</p>
                  </button>
                  <button type="button" className="glass-card dash-qa-card" onClick={() => onNavigate("/chat")}>
                    <Icon name="chat" size={20} />
                    <strong>Chat Toàn Màn Hình (/chat)</strong>
                    <p>Kết bạn bằng username, nhắn tin riêng 1-1, tạo nhóm riêng và gọi video</p>
                  </button>
                  <button type="button" className="glass-card dash-qa-card" onClick={() => onSelectTab("games")}>
                    <Icon name="gamepad" size={20} />
                    <strong>10 Minigame &amp; Camera AR</strong>
                    <p>2 trò chơi tương tác Camera AR, 8 game kinh điển và đăng game HTML</p>
                  </button>
                  <button type="button" className="glass-card dash-qa-card" onClick={() => onSelectTab("projects")}>
                    <Icon name="palette" size={20} />
                    <strong>Dự án &amp; Bảng Vẽ Tranh</strong>
                    <p>Vẽ tranh điện tử, Code Playground và chia sẻ dự án cho cả lớp cùng xem</p>
                  </button>
                  <button type="button" className="glass-card dash-qa-card" onClick={() => onSelectTab("education")}>
                    <Icon name="gradCap" size={20} />
                    <strong>50+ Công cụ Giáo viên &amp; Học sinh</strong>
                    <p>Vòng quay gọi tên, điểm danh, đo ồn, Pomodoro, Flashcards, GPA, TKB</p>
                  </button>
                  <a href="/htmltest" target="_blank" rel="noopener noreferrer" className="glass-card dash-qa-card">
                    <Icon name="external" size={20} />
                    <strong>Trang mẫu /htmltest</strong>
                    <p>Xem ví dụ trang web HTML xuất bản trực tiếp tại đường dẫn /htmltest</p>
                  </a>
                </div>
              </div>
            )}

            <Suspense fallback={<div className="eco-card">Đang tải không gian làm việc...</div>}>
              {activeTab === "projects" && (
                <ProjectsHub user={user} projects={projects} onRefresh={onRefresh} onOpenProject={onOpenProject} />
              )}
              {activeTab === "games" && (
                <GamesHub projects={projects} classroomItems={classroomItems} onRefresh={onRefresh} onOpenProject={onOpenProject} />
              )}
              {activeTab === "education" && (
                <EducationHub user={user} members={members} classroomItems={classroomItems} onRefresh={onRefresh} />
              )}
              {activeTab === "customize" && <Customize user={user} onToast={toast} onPreviewTheme={setPreviewTheme} />}
              {activeTab === "ai" && (
                <div className="dash-pane">
                  <AiGameMaker onToast={toast} onPublished={onRefresh} />
                </div>
              )}
            </Suspense>

            {activeTab === "submissions" && (
              <SubmissionsPane submissions={submissions} onPublished={onRefresh} />
            )}

            {activeTab === "profile" && (
              <div className="dash-pane" data-dash-pane="profile">
                <div className="dash-pane-intro">
                  <h3>{t("prof_title")}</h3>
                  <p>{t("prof_desc")}</p>
                </div>
                <div className="glass-card dash-profile-box">
                  <form id="dash-profile-form" className="auth-form" onSubmit={saveProfile}>
                    <label className="field-group">
                      <span className="field-label">{t("prof_ph_display")}</span>
                      <input type="text" value={profileForm.displayName} onChange={(e) => setProfileForm((f) => ({ ...f, displayName: e.target.value }))} maxLength={32} />
                    </label>
                    <div className="field-group">
                      <span className="field-label">Vai trò trong lớp</span>
                      <p className="dash-role-readonly">{user.extraRole === "admin" ? "⭐ Admin" : user.extraRole === "dev" ? "💻 Dev" : user.extraRole === "staff" ? "🧑‍💼 Staff" : user.role === "teacher" ? "👩‍🏫 Giáo viên" : "🎒 Học sinh"} <small>(chỉ quản trị viên thay đổi được)</small></p>
                    </div>
                    <label className="field-group">
                      <span className="field-label">{t("prof_ph_pronouns")}</span>
                      <input type="text" value={profileForm.pronouns} onChange={(e) => setProfileForm((f) => ({ ...f, pronouns: e.target.value }))} maxLength={24} />
                    </label>
                    <label className="field-group">
                      <span className="field-label">{t("prof_ph_status")}</span>
                      <input type="text" value={profileForm.customStatus} onChange={(e) => setProfileForm((f) => ({ ...f, customStatus: e.target.value }))} maxLength={60} />
                    </label>
                    <label className="field-group">
                      <span className="field-label">{t("prof_ph_bio")}</span>
                      <input type="text" value={profileForm.bio} onChange={(e) => setProfileForm((f) => ({ ...f, bio: e.target.value }))} maxLength={160} />
                    </label>
                    <label className="field-group">
                      <span className="field-label">{t("prof_presence_label")}</span>
                      <select className="dash-select" value={profileForm.presence} onChange={(e) => setProfileForm((f) => ({ ...f, presence: e.target.value }))}>
                        <option value="online">Online</option>
                        <option value="idle">Idle</option>
                        <option value="dnd">Do Not Disturb</option>
                        <option value="invisible">Invisible</option>
                      </select>
                    </label>
                    <div className="sub-actions">
                      <button type="submit" className="btn-3d" disabled={savingProfile}>{savingProfile ? "..." : t("prof_save")}</button>
                      <button type="button" className="btn-ghost" onClick={copyId}>{t("prof_copy_id")}</button>
                      <button type="button" className="btn-ghost" onClick={() => onOpenAuth("login")}>{t("prof_switch")}</button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <nav className="mobile-bottom-nav" aria-label="Điều hướng nhanh di động">
        <button type="button" className={activeTab === "overview" ? "is-active" : ""} onClick={() => handleNavClick("overview")}>
          <Icon name="grid" size={18} /><span>Tổng quan</span>
        </button>
        <button type="button" onClick={() => onNavigate("/chat")}>
          <Icon name="chat" size={18} /><span>Chat</span>
        </button>
        <button type="button" className={activeTab === "projects" ? "is-active" : ""} onClick={() => handleNavClick("projects")}>
          <Icon name="folder" size={18} /><span>Dự án</span>
        </button>
        <button type="button" className={activeTab === "games" || activeTab === "ai" ? "is-active" : ""} onClick={() => handleNavClick("ai")}>
          <Icon name="sparkles" size={18} /><span>Game AI</span>
        </button>
        <button type="button" className={activeTab === "customize" ? "is-active" : ""} onClick={() => handleNavClick("customize")}>
          <Icon name="palette" size={18} /><span>Tùy chỉnh</span>
        </button>
      </nav>
    </>
  );
}
