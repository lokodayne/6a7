import React, { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import {
  apiRequest,
  formatBytes,
  formatTime,
  getAdminToken,
  rememberAccount,
  setAdminToken,
  setStoredToken,
  triggerShake
} from "../lib/api";

const PIN_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"];

export function AdminGateModal({ open, currentUser, onClose, onUnlocked }) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const cardRef = useRef(null);

  const isAlreadyAdmin = Boolean(currentUser && String(currentUser.username || "").toLowerCase() === "6a7");

  useEffect(() => {
    if (open) {
      setFeedback("");
      setPin("");
      if (!isAlreadyAdmin) {
        setUsername("");
        setPassword("");
      }
    }
  }, [open, isAlreadyAdmin]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const tapPinKey = (key) => {
    if (key === "clear") setPin("");
    else if (key === "back") setPin((p) => p.slice(0, -1));
    else setPin((p) => (p.length < 12 ? p + key : p));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback("");
    setSubmitting(true);
    try {
      const body = isAlreadyAdmin
        ? { pin: pin.trim() }
        : { username: username.trim(), password, pin: pin.trim() };
      const data = await apiRequest("/api/admin/login", { method: "POST", body });
      setAdminToken(data.adminToken);
      if (data.token && data.user) {
        setStoredToken(data.token);
        rememberAccount(data.user, data.token);
      }
      showToast("Đã mở khóa Admin Dashboard 6A7!");
      onUnlocked(data.adminToken, data.user, data.token);
      onClose();
    } catch (err) {
      setFeedback(err.message);
      triggerShake(cardRef.current);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      id="admin-gate-modal"
      className={`hub-modal${open ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label="Xác thực Admin Dashboard 6A7"
    >
      <div className="hub-modal-backdrop" onClick={onClose} />
      <div className="hub-modal-card admin-gate-card" id="admin-gate-card" ref={cardRef}>
        <div className="hub-modal-head">
          <div className="hub-modal-brand">
            <img src="/assets/header-avatar.jpg" alt="" width="36" height="36" />
            <div>
              <h3>{t("admin_gate_title")}</h3>
              <p id="admin-gate-sub">
                {isAlreadyAdmin ? "Bạn đang đăng nhập tài khoản quản trị — nhập mã PIN" : t("admin_gate_sub")}
              </p>
            </div>
          </div>
          <button type="button" className="hub-close-btn" aria-label="Đóng" onClick={onClose}>
            ✕
          </button>
        </div>

        <form id="admin-gate-form" className="auth-form" autoComplete="off" onSubmit={handleSubmit}>
          {!isAlreadyAdmin && (
            <div id="admin-cred-fields">
              <label className="field-group">
                <span className="field-label">Tài khoản quản trị</span>
                <input
                  type="text"
                  id="admin-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tài khoản quản trị"
                  required
                  autoComplete="off"
                />
              </label>
              <label className="field-group">
                <span className="field-label">Mật khẩu quản trị</span>
                <input
                  type="password"
                  id="admin-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu quản trị"
                  required
                  autoComplete="off"
                />
              </label>
            </div>
          )}

          <label className="field-group">
            <span className="field-label">Mã PIN bảo mật</span>
            <input
              type="password"
              id="admin-pin"
              inputMode="numeric"
              maxLength={12}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Nhập mã PIN"
              required
              autoComplete="off"
            />
          </label>

          <div className="pin-keypad" id="admin-pin-keypad" aria-label="Bàn phím số mã PIN">
            {PIN_KEYS.map((k) => (
              <button key={k} type="button" data-pin-key={k} onClick={() => tapPinKey(k)}>
                {k === "clear" ? "C" : k === "back" ? "⌫" : k}
              </button>
            ))}
          </div>

          {feedback && (
            <p className="form-feedback is-error" id="admin-gate-feedback" aria-live="polite">
              {feedback}
            </p>
          )}
          <button type="submit" className="btn-3d auth-submit-btn" disabled={submitting}>
            {submitting ? "..." : t("admin_open_submit")}
          </button>
        </form>
      </div>
    </div>
  );
}

export function AdminDashboardModal({ open, onClose, onLock, onDataChanged }) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [tab, setTab] = useState("overview");
  const [data, setData] = useState({
    stats: { userCount: 0, messageCount: 0, submissionCount: 0, activeCalls: 0, dbSizeBytes: 0, dbEngine: "sqlite-local" },
    users: [],
    messages: [],
    submissions: [],
    calls: []
  });

  const [newUser, setNewUser] = useState({ username: "", displayName: "", password: "" });
  const [userSearch, setUserSearch] = useState("");
  const [msgChannel, setMsgChannel] = useState("all");
  const [msgSearch, setMsgSearch] = useState("");
  const [subEditor, setSubEditor] = useState({ slug: "", title: "", htmlContent: "" });

  const adminFetch = useCallback((path, opts = {}) => {
    const token = getAdminToken();
    return apiRequest(path, {
      ...opts,
      headers: { "x-admin-token": token, ...(opts.headers || {}) }
    });
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/dashboard");
      setData(res);
    } catch (err) {
      if (err.status === 401) {
        onLock();
      } else {
        showToast(err.message);
      }
    }
  }, [adminFetch, onLock, showToast]);

  useEffect(() => {
    if (open) loadDashboard();
  }, [open, loadDashboard]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const createUser = async (e) => {
    e.preventDefault();
    try {
      await adminFetch("/api/admin/users", { method: "POST", body: newUser });
      setNewUser({ username: "", displayName: "", password: "" });
      showToast("Đã tạo tài khoản thành viên mới.");
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const resetUserPassword = async (u) => {
    const newPassword = window.prompt(`Nhập mật khẩu mới cho @${u.username} (tối thiểu 4 ký tự):`);
    if (!newPassword) return;
    try {
      await adminFetch("/api/admin/users", { method: "PATCH", body: { id: u.id, newPassword } });
      showToast(`Đã đổi mật khẩu cho @${u.username}`);
    } catch (err) {
      showToast(err.message);
    }
  };

  const deleteUser = async (u) => {
    if (!window.confirm(`Xóa tài khoản @${u.username} và toàn bộ dữ liệu liên quan?`)) return;
    try {
      await adminFetch(`/api/admin/users?id=${encodeURIComponent(u.id)}`, { method: "DELETE" });
      showToast(`Đã xóa @${u.username}`);
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const deleteMessage = async (id) => {
    try {
      await adminFetch(`/api/admin/messages?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const clearMessages = async (channel) => {
    if (!window.confirm(channel === "all" ? "Xóa TOÀN BỘ tin nhắn trên mọi kênh?" : `Xóa toàn bộ tin nhắn kênh #${channel}?`)) return;
    try {
      await adminFetch(`/api/admin/messages?channel=${encodeURIComponent(channel)}`, { method: "DELETE" });
      showToast("Đã dọn tin nhắn.");
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const editSubmission = async (slug) => {
    try {
      const src = await adminFetch(`/api/admin/submission-source?slug=${encodeURIComponent(slug)}`);
      setSubEditor({ slug: src.slug, title: src.title, htmlContent: src.htmlContent });
    } catch (err) {
      showToast(err.message);
    }
  };

  const saveSubmission = async (e) => {
    e.preventDefault();
    try {
      await adminFetch("/api/admin/submissions", { method: "POST", body: subEditor });
      showToast(`Đã lưu bài làm /${subEditor.slug}`);
      setSubEditor({ slug: "", title: "", htmlContent: "" });
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const deleteSubmission = async (slug) => {
    if (!window.confirm(`Xóa bài làm HTML /${slug}?`)) return;
    try {
      await adminFetch(`/api/admin/submissions?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
      showToast(`Đã xóa /${slug}`);
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const clearCalls = async (room = "all", peerId = "") => {
    try {
      const q = room === "all" ? "room=all" : `room=${encodeURIComponent(room)}&peerId=${encodeURIComponent(peerId)}`;
      await adminFetch(`/api/admin/calls?${q}`, { method: "DELETE" });
      showToast("Đã cập nhật phòng gọi.");
      await loadDashboard();
      onDataChanged();
    } catch (err) {
      showToast(err.message);
    }
  };

  const filteredUsers = data.users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    return !q || u.username.toLowerCase().includes(q) || (u.displayName || "").toLowerCase().includes(q);
  });

  const filteredMessages = data.messages.filter((m) => {
    if (msgChannel !== "all" && m.channel !== msgChannel) return false;
    const q = msgSearch.trim().toLowerCase();
    return !q || (m.text || "").toLowerCase().includes(q) || (m.username || "").toLowerCase().includes(q);
  });

  return (
    <div
      id="admin-dashboard-modal"
      className={`hub-modal${open ? " is-open" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!open}
      aria-label="Bảng điều khiển quản trị lớp 6A7"
    >
      <div className="hub-modal-backdrop" onClick={onClose} />
      <div className="admin-panel">
        <div className="admin-head">
          <div className="admin-head-brand">
            <img src="/assets/header-avatar.jpg" alt="" width="38" height="38" />
            <div>
              <h3>6A7 Admin Dashboard</h3>
              <p id="admin-db-meta">
                {data.stats.dbEngine === "sqlite-local" ? "SQLite Local • data/6a7.sqlite" : "Vercel Serverless Store • /tmp"}
              </p>
            </div>
          </div>
          <div className="admin-head-actions">
            <button type="button" className="admin-btn" onClick={loadDashboard}>Làm mới</button>
            <button type="button" className="admin-btn is-danger" onClick={onLock}>Khóa Admin</button>
            <button type="button" className="admin-close-btn" aria-label="Đóng bảng điều khiển" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="admin-tabs" role="tablist">
          {[
            ["overview", "admin_tab_overview"],
            ["users", "admin_tab_users"],
            ["messages", "admin_tab_messages"],
            ["submissions", "admin_tab_subs"],
            ["calls", "admin_tab_calls"]
          ].map(([id, key]) => (
            <button
              key={id}
              type="button"
              className={`admin-tab${tab === id ? " is-active" : ""}`}
              onClick={() => setTab(id)}
            >
              {t(key)}
            </button>
          ))}
        </div>

        <div className="admin-body">
          {tab === "overview" && (
            <div className="admin-pane">
              <div className="admin-stats-grid">
                <div className="admin-stat-card"><span>Tài khoản</span><strong>{data.stats.userCount}</strong></div>
                <div className="admin-stat-card"><span>Tin nhắn</span><strong>{data.stats.messageCount}</strong></div>
                <div className="admin-stat-card"><span>Bài làm HTML</span><strong>{data.stats.submissionCount}</strong></div>
                <div className="admin-stat-card"><span>Đang gọi</span><strong>{data.stats.activeCalls}</strong></div>
                <div className="admin-stat-card"><span>Dung lượng DB</span><strong>{formatBytes(data.stats.dbSizeBytes) || "0 B"}</strong></div>
              </div>
              <div className="admin-quick-box">
                <h4>Thao tác nhanh hệ thống</h4>
                <div className="admin-quick-actions">
                  <button type="button" className="admin-btn" onClick={() => clearCalls("all")}>
                    Dọn sạch phòng gọi treo
                  </button>
                  <button type="button" className="admin-btn is-danger" onClick={() => clearMessages("all")}>
                    Xóa toàn bộ tin nhắn chat
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "users" && (
            <div className="admin-pane">
              <form className="admin-inline-form" onSubmit={createUser}>
                <input
                  type="text"
                  value={newUser.username}
                  onChange={(e) => setNewUser((s) => ({ ...s, username: e.target.value }))}
                  placeholder="Username mới"
                  required
                  minLength={3}
                  maxLength={24}
                />
                <input
                  type="text"
                  value={newUser.displayName}
                  onChange={(e) => setNewUser((s) => ({ ...s, displayName: e.target.value }))}
                  placeholder="Tên hiển thị"
                  maxLength={32}
                />
                <input
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser((s) => ({ ...s, password: e.target.value }))}
                  placeholder="Mật khẩu"
                  required
                  minLength={4}
                  maxLength={128}
                />
                <button type="submit" className="admin-btn is-primary">+ Tạo tài khoản</button>
              </form>
              <input
                type="search"
                className="admin-search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Tìm theo username hoặc tên hiển thị..."
              />
              <div className="admin-list">
                {filteredUsers.map((u) => (
                  <div key={u.id} className="admin-row">
                    <div>
                      <strong>{u.displayName}</strong> <small>@{u.username} • ID: {u.id}</small>
                    </div>
                    <div className="admin-row-actions">
                      <button type="button" className="admin-btn" onClick={() => resetUserPassword(u)}>Đổi MK</button>
                      {String(u.username).toLowerCase() !== "6a7" && (
                        <button type="button" className="admin-btn is-danger" onClick={() => deleteUser(u)}>Xóa</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "messages" && (
            <div className="admin-pane">
              <div className="admin-toolbar">
                <select value={msgChannel} onChange={(e) => setMsgChannel(e.target.value)} aria-label="Lọc kênh tin nhắn">
                  <option value="all">Tất cả kênh chat</option>
                  <option value="sanh-chung"># sảnh-chung</option>
                  <option value="hoc-tap"># học-tập</option>
                  <option value="ky-niem-6a7"># kỷ-niệm-6a7</option>
                </select>
                <input
                  type="search"
                  className="admin-search"
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder="Tìm nội dung hoặc tác giả..."
                />
                <button type="button" className="admin-btn is-danger" onClick={() => clearMessages(msgChannel)}>
                  Xóa sạch kênh đang chọn
                </button>
              </div>
              <div className="admin-list">
                {filteredMessages.length === 0 ? (
                  <p className="admin-note">Chưa có tin nhắn phù hợp.</p>
                ) : (
                  filteredMessages.map((m) => (
                    <div key={m.id} className="admin-row">
                      <div>
                        <strong>#{m.channel}</strong> • @{m.username} <small>({formatTime(m.createdAt)})</small>
                        <p style={{ margin: "4px 0 0" }}>{m.text || `[Đính kèm: ${m.attachment?.name || "tệp"}]`}</p>
                      </div>
                      <button type="button" className="admin-btn is-danger" onClick={() => deleteMessage(m.id)}>Xóa</button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === "submissions" && (
            <div className="admin-pane">
              <form className="admin-sub-editor" onSubmit={saveSubmission}>
                <div className="admin-inline-form">
                  <input
                    type="text"
                    value={subEditor.slug}
                    onChange={(e) => setSubEditor((s) => ({ ...s, slug: e.target.value }))}
                    placeholder="Slug đường dẫn"
                    required
                  />
                  <input
                    type="text"
                    value={subEditor.title}
                    onChange={(e) => setSubEditor((s) => ({ ...s, title: e.target.value }))}
                    placeholder="Tiêu đề bài làm"
                    required
                    maxLength={100}
                  />
                  <button type="submit" className="admin-btn is-primary">Lưu / Xuất bản HTML</button>
                </div>
                <textarea
                  className="admin-code-area"
                  rows={6}
                  value={subEditor.htmlContent}
                  onChange={(e) => setSubEditor((s) => ({ ...s, htmlContent: e.target.value }))}
                  placeholder="Dán hoặc sửa mã nguồn HTML tại đây..."
                />
              </form>
              <div className="admin-list">
                {data.submissions.length === 0 ? (
                  <p className="admin-note">Chưa có bài làm HTML nào.</p>
                ) : (
                  data.submissions.map((s) => (
                    <div key={s.slug} className="admin-row">
                      <div>
                        <strong>{s.title}</strong> <small>/{s.slug} • @{s.authorUsername}</small>
                      </div>
                      <div className="admin-row-actions">
                        <a href={`/${s.slug}`} target="_blank" rel="noopener noreferrer" className="admin-btn">Mở ↗</a>
                        <button type="button" className="admin-btn" onClick={() => editSubmission(s.slug)}>Sửa</button>
                        <button type="button" className="admin-btn is-danger" onClick={() => deleteSubmission(s.slug)}>Xóa</button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === "calls" && (
            <div className="admin-pane">
              <div className="admin-toolbar">
                <p className="admin-note">Danh sách người đang kết nối trong Phòng Thoại 6A7 và Phòng Video 6A7.</p>
                <button type="button" className="admin-btn is-danger" onClick={() => clearCalls("all")}>
                  Ngắt toàn bộ phòng gọi
                </button>
              </div>
              <div className="admin-list">
                {data.calls.length === 0 ? (
                  <p className="admin-note">Hiện không có ai trong phòng gọi.</p>
                ) : (
                  data.calls.map((c) => (
                    <div key={`${c.roomId}-${c.peerId}`} className="admin-row">
                      <div>
                        <strong>{c.roomId}</strong> • {c.displayName} (@{c.username})
                      </div>
                      <button type="button" className="admin-btn is-danger" onClick={() => clearCalls(c.roomId, c.peerId)}>
                        Ngắt kết nối
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
