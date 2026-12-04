import React, { useState } from "react";
import { apiRequest, rememberAccount, setStoredToken } from "../lib/api";
import { ThemeCanvas } from "./DashTheme";
import { OAuthRow, OrDivider } from "./OAuthButtons";

/* Full-screen sign-in used inside the installed app (no landing pages there). */
export default function PwaLogin({ onAuthSuccess, onToast }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", password: "", displayName: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const body = mode === "register"
        ? { username: form.username.trim(), password: form.password, displayName: form.displayName.trim() }
        : { username: form.username.trim(), password: form.password };
      const data = await apiRequest(mode === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body, token: "" });
      setStoredToken(data.token);
      rememberAccount(data.user, data.token);
      onAuthSuccess(data.user);
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pl-screen">
      <ThemeCanvas theme="aurora" className="pl-bg" />
      <div className="pl-card">
        <div className="pl-logo">
          <span className="pl-logo-ring" aria-hidden="true" />
          <img src="/assets/header-avatar.jpg" alt="6A7" width="84" height="84" />
        </div>
        <h1 className="pl-title"><span>6</span><span>A</span><span>7</span></h1>
        <p className="pl-sub">{mode === "register" ? "Tạo tài khoản để vào lớp" : "Chào mừng trở lại lớp mình 👋"}</p>

        <OAuthRow onError={(m) => onToast(m)} />
        <OrDivider text="hoặc dùng tài khoản 6A7" />

        <form className="pl-form" onSubmit={submit}>
          {mode === "register" && (
            <input placeholder="Tên hiển thị" maxLength={32} value={form.displayName} onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))} />
          )}
          <input placeholder="Username" autoComplete="username" required minLength={3} maxLength={24} value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} />
          <input type="password" placeholder="Mật khẩu" autoComplete={mode === "register" ? "new-password" : "current-password"} required minLength={4} maxLength={128} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
          {err && <p className="pl-err">{err}</p>}
          <button type="submit" className="pl-submit" disabled={busy}>{busy ? "…" : mode === "register" ? "Tạo tài khoản" : "Đăng nhập"}</button>
        </form>
        <button type="button" className="pl-switch" onClick={() => { setMode((m) => (m === "login" ? "register" : "login")); setErr(""); }}>
          {mode === "login" ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}
        </button>
      </div>
    </div>
  );
}
