import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import {
  apiRequest,
  initialsOf,
  loadSavedAccounts,
  rememberAccount,
  setStoredToken,
  triggerShake
} from "../lib/api";
import { useLook } from "../app/looks";
import { LookAvatar, LookBanner, LookName, cardStyle, frameClass, frameStyle } from "../ui/cosmetics";
import { OAuthRow, OrDivider } from "./OAuthButtons";

/* ========================================================================
   1. Fullscreen Lightbox Modal
   ======================================================================== */
export function LightboxModal({ item, onClose }) {
  const { t } = useI18n();
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [item?.src]);

  useEffect(() => {
    if (!item) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  const open = Boolean(item);
  return (
    <div
      id="lightbox"
      className={`lightbox${open ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label="Ảnh tập thể lớp 6A7 toàn màn hình"
    >
      <div className="lightbox-backdrop" onClick={onClose} />
      <div className="lightbox-panel">
        <div className="lightbox-toolbar">
          <p className="lightbox-title">{item?.title || "Tập thể lớp 6A7 – Trường THCS Vân Đồn"}</p>
          <div className="lightbox-controls">
            <button
              type="button"
              id="lightbox-zoom"
              className="lightbox-btn"
              aria-pressed={zoomed}
              aria-label="Phóng to hoặc thu nhỏ ảnh"
              onClick={() => setZoomed((z) => !z)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
                <line x1="11" y1="8" x2="11" y2="14" />
                <line x1="8" y1="11" x2="14" y2="11" />
              </svg>
              <span>{zoomed ? t("lb_zoom_out") : t("lb_zoom_in")}</span>
            </button>
            <button
              type="button"
              id="lightbox-close"
              className="lightbox-btn lightbox-btn-close"
              aria-label="Đóng xem ảnh toàn màn hình"
              onClick={onClose}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>
        <div className="lightbox-stage">
          {item && (
            <img
              id="lightbox-image"
              className={zoomed ? "is-zoomed" : ""}
              src={item.src}
              alt={item.alt || item.title}
              width="1024"
              height="768"
              onClick={() => setZoomed((z) => !z)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================
   2. Direct Username + Password Auth Modal (Zero fake examples)
   ======================================================================== */
export function AuthModal({ open, initialMode, onClose, onAuthSuccess }) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [mode, setMode] = useState(initialMode || "login");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState([]);
  const cardRef = useRef(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode === "register" ? "register" : "login");
      setFeedback("");
      setPassword("");
      setSavedAccounts(loadSavedAccounts());
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback("");
    setSubmitting(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { username: username.trim(), password, displayName: displayName.trim() }
          : { username: username.trim(), password };
      const data = await apiRequest(endpoint, { method: "POST", body: payload, token: "" });
      setStoredToken(data.token);
      rememberAccount(data.user, data.token);
      showToast(
        mode === "register"
          ? `Chào mừng ${data.user.displayName} gia nhập lớp 6A7!`
          : `Xin chào ${data.user.displayName}!`
      );
      setUsername("");
      setPassword("");
      setDisplayName("");
      onAuthSuccess(data.user, data.token);
      onClose();
    } catch (err) {
      setFeedback(err.message);
      triggerShake(cardRef.current);
    } finally {
      setSubmitting(false);
    }
  };

  const quickSwitch = async (acc) => {
    setFeedback("");
    try {
      const data = await apiRequest("/api/auth/me", { token: acc.token });
      setStoredToken(acc.token);
      showToast(`Đã chuyển sang @${data.user.username}`);
      onAuthSuccess(data.user, acc.token);
      onClose();
    } catch {
      setFeedback(`Phiên của @${acc.username} đã hết hạn. Vui lòng đăng nhập lại.`);
      setMode("login");
      setUsername(acc.username);
    }
  };

  return (
    <div
      id="auth-modal"
      className={`hub-modal${open ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label="Đăng nhập hoặc đăng ký tài khoản lớp 6A7"
    >
      <div className="hub-modal-backdrop" onClick={onClose} />
      <div className="hub-modal-card" id="auth-modal-card" ref={cardRef}>
        <div className="hub-modal-head">
          <div className="hub-modal-brand">
            <img src="/assets/header-avatar.jpg" alt="" width="36" height="36" />
            <div>
              <h3 id="auth-modal-title">
                {mode === "register" ? t("auth_register_title") : t("auth_login_title")}
              </h3>
              <p>{t("auth_sub")}</p>
            </div>
          </div>
          <button type="button" className="hub-close-btn" aria-label="Đóng" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="auth-tabs" data-mode={mode} role="tablist">
          <span className="auth-tab-glider" aria-hidden="true" />
          <button
            type="button"
            className={`auth-tab${mode === "login" ? " is-active" : ""}`}
            role="tab"
            aria-selected={mode === "login"}
            onClick={() => { setMode("login"); setFeedback(""); }}
          >
            {t("auth_tab_login")}
          </button>
          <button
            type="button"
            className={`auth-tab${mode === "register" ? " is-active" : ""}`}
            role="tab"
            aria-selected={mode === "register"}
            onClick={() => { setMode("register"); setFeedback(""); }}
          >
            {t("auth_tab_register")}
          </button>
        </div>

        <OAuthRow onError={(m) => setFeedback(m)} />
        <OrDivider text={mode === "register" ? "hoặc tạo tài khoản 6A7" : "hoặc dùng tài khoản 6A7"} />

        <form id="auth-form" className="auth-form" autoComplete="on" onSubmit={handleSubmit}>
          {mode === "register" && (
            <>
              <label className="field-group">
                <span className="field-label">{t("auth_display_label")}</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t("auth_display_ph")}
                  maxLength={32}
                />
              </label>
            </>
          )}
          <label className="field-group">
            <span className="field-label">{t("auth_user_label")}</span>
            <input
              type="text"
              id="auth-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t("auth_user_ph")}
              required
              minLength={3}
              maxLength={24}
              autoComplete="username"
            />
          </label>
          <label className="field-group">
            <span className="field-label">{t("auth_pass_label")}</span>
            <input
              type="password"
              id="auth-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("auth_pass_ph")}
              required
              minLength={4}
              maxLength={128}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
            />
          </label>
          {feedback && (
            <p className="form-feedback is-error" id="auth-feedback" aria-live="polite">
              {feedback}
            </p>
          )}
          <button type="submit" id="auth-submit-btn" className="btn-3d auth-submit-btn" disabled={submitting}>
            {submitting
              ? "..."
              : mode === "register"
                ? t("auth_submit_register")
                : t("auth_submit_login")}
          </button>
        </form>

        {savedAccounts.length > 0 && (
          <div className="saved-accounts-wrap">
            <p className="saved-accounts-title">{t("auth_saved_title")}</p>
            <div className="saved-accounts-list">
              {savedAccounts.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  className="saved-acc-chip"
                  onClick={() => quickSwitch(acc)}
                >
                  <strong>{acc.displayName || acc.username}</strong>
                  <span>@{acc.username}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================
   3. Discord-Style Member Profile Card Popover
   ======================================================================== */
export function DiscordProfileModal({
  target,
  currentUser,
  onClose,
  onUserUpdated,
  onSwitchAccount,
  onLogout
}) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    displayName: "",
    pronouns: "",
    customStatus: "",
    bio: "",
    presence: "online"
  });

  const isSelf = Boolean(target && currentUser && target.id === currentUser.id);
  const look = useLook(target && target.id);
  const frame = frameClass(look);

  useEffect(() => {
    if (target) {
      setEditing(false);
      setForm({
        displayName: target.displayName || "",
        pronouns: target.pronouns || "",
        customStatus: target.customStatus || "",
        bio: target.bio || "",
        presence: target.presenceSetting || target.presence || "online"
      });
    }
  }, [target]);

  useEffect(() => {
    if (!target) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, onClose]);

  const saveFields = async (patch) => {
    try {
      const data = await apiRequest("/api/profile", { method: "PATCH", body: patch });
      if (data.user) onUserUpdated(data.user);
      showToast("Đã lưu hồ sơ!");
      setEditing(false);
    } catch (err) {
      showToast(err.message);
    }
  };

  const open = Boolean(target);
  return (
    <div
      id="dc-profile-modal"
      className={`hub-modal${open ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label="Hồ sơ thành viên Discord 6A7"
    >
      <div className="hub-modal-backdrop" onClick={onClose} />
      {target && (
        <div className={`dc-profile-frame ${frame}`} style={frameStyle(look)}>
        <div className={`dc-profile-card${look.c1 ? " has-look-colors" : ""}`} style={cardStyle(look)}>
          <LookBanner look={look} fallback={target.avatarColor || "#1D63DC"} className="dc-profile-banner">
            <button type="button" className="dc-prof-close" aria-label="Đóng hồ sơ" onClick={onClose}>
              ✕
            </button>
          </LookBanner>
          <div className="dc-profile-top">
            <div className="dc-profile-avatar-wrap">
              <LookAvatar uid={target.id} name={target.displayName || target.username} color={target.avatarColor} size={84} presence={target.presence || "online"} className="dc-look-av" />
            </div>
            {target.customStatus && (
              <div className="dc-status-bubble">
                <span>{target.customStatus}</span>
              </div>
            )}
          </div>
          <div className="dc-profile-body">
            <h3 className="dc-prof-name"><LookName uid={target.id}>{target.displayName}</LookName></h3>
            <div className="dc-prof-sub">
              <span>@{target.username}</span>
              {target.pronouns && <span>• {target.pronouns}</span>}
              <span className="dc-prof-badges">
                {(target.badges || ["6A7"]).map((b) => (
                  <span key={b} className="dc-badge">{b}</span>
                ))}
              </span>
            </div>
            {target.bio && <p className="dc-prof-bio">{target.bio}</p>}

            {isSelf && (
              <div className="dc-prof-menu">
                <div className="dc-prof-group">
                  <button type="button" className="dc-prof-row" onClick={() => setEditing((v) => !v)}>
                    <span>Edit Profile</span>
                    <span>›</span>
                  </button>
                  <div className="dc-prof-row dc-presence-row">
                    <span>{t("prof_presence_label")}</span>
                    <select
                      aria-label="Chọn trạng thái hoạt động"
                      value={form.presence}
                      onChange={(e) => {
                        const presence = e.target.value;
                        setForm((f) => ({ ...f, presence }));
                        saveFields({ presence });
                      }}
                    >
                      <option value="online">🟢 Online</option>
                      <option value="idle">🟡 Idle</option>
                      <option value="dnd">🔴 Do Not Disturb</option>
                      <option value="invisible">⚫ Invisible</option>
                    </select>
                  </div>
                </div>

                {editing && (
                  <form
                    className="dc-edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveFields(form);
                    }}
                  >
                    <input
                      type="text"
                      value={form.displayName}
                      onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                      placeholder={t("prof_ph_display")}
                      maxLength={32}
                    />
                    <input
                      type="text"
                      value={form.pronouns}
                      onChange={(e) => setForm((f) => ({ ...f, pronouns: e.target.value }))}
                      placeholder={t("prof_ph_pronouns")}
                      maxLength={24}
                    />
                    <input
                      type="text"
                      value={form.customStatus}
                      onChange={(e) => setForm((f) => ({ ...f, customStatus: e.target.value }))}
                      placeholder={t("prof_ph_status")}
                      maxLength={60}
                    />
                    <textarea
                      rows={2}
                      value={form.bio}
                      onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
                      placeholder={t("prof_ph_bio")}
                      maxLength={160}
                    />
                    <button type="submit" className="dc-save-profile-btn">
                      {t("prof_save")}
                    </button>
                  </form>
                )}

                <div className="dc-prof-group">
                  <button
                    type="button"
                    className="dc-prof-row"
                    onClick={() => {
                      onClose();
                      onSwitchAccount();
                    }}
                  >
                    <span>{t("prof_switch")}</span>
                    <span>›</span>
                  </button>
                  <button
                    type="button"
                    className="dc-prof-row"
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(target.id); } catch {}
                      showToast(`Đã sao chép User ID: ${target.id}`);
                    }}
                  >
                    <span>{t("prof_copy_id")}</span>
                    <code>{target.id}</code>
                  </button>
                  <button
                    type="button"
                    className="dc-prof-row is-danger"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                  >
                    <span>{t("prof_logout")}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      )}
    </div>
  );
}
