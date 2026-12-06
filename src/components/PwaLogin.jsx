import React, { useState } from "react";
import { logoSrc } from "../lib/appLogo";
import { announceNewAccount } from "./NoticeGate";
import { apiRequest, rememberAccount, setStoredToken } from "../lib/api";
import { ThemeCanvas } from "./DashTheme";
import { OAuthRow, OrDivider } from "./OAuthButtons";
import AuthForm from "../ui/AuthForm";

/* Full-screen sign-in used inside the installed app (no landing pages there). */
export default function PwaLogin({ onAuthSuccess, onToast }) {
  const [mode, setMode] = useState("login");
  return (
    <div className="pl-screen">
      <ThemeCanvas theme="aurora" className="pl-bg" />
      <div className="pl-card">
        <div className="pl-logo">
          <span className="pl-logo-ring" aria-hidden="true" />
          <img src={logoSrc()} alt="6A7" width="84" height="84" />
        </div>
        <h1 className="pl-title" aria-label="6A7 Space"><span>6</span><span>A</span><span>7</span><span className="pl-space"> Space</span></h1>
        <p className="pl-sub">{mode === "register" ? "Tạo tài khoản để vào lớp" : "Chào mừng trở lại lớp mình 👋"}</p>

        <OAuthRow onError={(m) => onToast(m)} />
        <OrDivider text="hoặc dùng tài khoản 6A7" />

        <AuthForm
          key={mode}
          mode={mode}
          className="pl-uxform"
          onSubmit={(body) => apiRequest(mode === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body, token: "" })}
          onDone={(data) => {
            setStoredToken(data.token);
            rememberAccount(data.user, data.token);
            onAuthSuccess(data.user);
            if (mode === "register") announceNewAccount({ contact: data.contact });
          }}
        />
        <button type="button" className="pl-switch" onClick={() => setMode((m) => (m === "login" ? "register" : "login"))}>
          {mode === "login" ? "Chưa có tài khoản? Đăng ký" : "Đã có tài khoản? Đăng nhập"}
        </button>
      </div>
    </div>
  );
}
