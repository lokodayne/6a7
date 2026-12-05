import React, { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { Button, Modal } from "./primitives";
import { FloatField, PasswordMeter, passwordReady } from "./AuthForm";
import CodeBoxes from "./CodeBoxes";

/* Second sign-in step, forgot / reset password and the email-link handler.
   Shared by the auth modal, the installed-app login screen and Google sign-in. */

const METHOD_LABEL = { totp: "Ứng dụng xác thực", email: "Mã qua email", backup: "Mã dự phòng" };

/* challenge = { ticket, methods, emailHint } from /api/auth/login or Google sign-in */
export function TwoFactorStep({ challenge, onDone, onCancel }) {
  const first = challenge.methods.find((m) => m !== "backup") || "backup";
  const [method, setMethod] = useState(first);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState(false);
  const inputRef = useRef(null);
  const [round, setRound] = useState(0);
  const boxes = method !== "backup";

  const sendEmail = async () => {
    setBusy(true);
    setErr(false);
    try {
      const r = await apiRequest("/api/auth/2fa/send", { method: "POST", body: { ticket: challenge.ticket }, token: "" });
      setSent(true);
      setMsg(`Đã gửi mã 6 số tới ${r.emailHint || challenge.emailHint}. Mã hết hạn sau 10 phút.`);
      setRound((n) => n + 1);
    } catch (e) {
      setErr(true);
      setMsg(e.message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };
  useEffect(() => {
    setCode("");
    setMsg("");
    setErr(false);
    if (method === "email" && !sent) sendEmail();
    else inputRef.current?.focus();
  }, [method]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    const c = code.trim();
    if (!c) return;
    setBusy(true);
    setErr(false);
    try {
      const data = await apiRequest("/api/auth/2fa/verify", { method: "POST", body: { ticket: challenge.ticket, method, code: c }, token: "" });
      onDone(data);
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
      setCode("");
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  /* six boxes: throw on a wrong code so the boxes shake and clear */
  const tryCode = async (c) => {
    setErr(false);
    try {
      const r = await apiRequest("/api/auth/2fa/verify", { method: "POST", body: { ticket: challenge.ticket, method, code: c }, token: "" });
      setMsg("Mã đúng, đang đăng nhập…");
      return r;
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
      throw e2;
    }
  };

  const hint =
    method === "totp" ? "Mở ứng dụng xác thực (Google Authenticator, Microsoft Authenticator…) và nhập mã 6 số của 6A7."
      : method === "email" ? `Nhập mã 6 số vừa gửi tới ${challenge.emailHint || "email của bạn"}.`
        : "Nhập một mã dự phòng (dạng xxxx-xxxx). Mỗi mã chỉ dùng được một lần.";
  return (
    <form className="ux u403 tf-step" onSubmit={submit} noValidate>
      <h3 className="tf-title">🔐 Xác minh 2 bước</h3>
      <p className="tf-hint">{hint}</p>
      {boxes ? (
        <CodeBoxes key={method} resetKey={round} onSubmit={tryCode} onVerified={onDone} />
      ) : (
        <FloatField
          label="Mã dự phòng"
          value={code}
          onChange={(v) => setCode(v.slice(0, 12))}
          inputMode="text"
          autoComplete="one-time-code"
          autoCapitalize="none"
          err={err}
          inputRef={inputRef}
        />
      )}
      <p className={`u403-msg${msg ? " is-on" : ""}${err ? "" : " is-info"}`} aria-live="polite">{msg}</p>
      {!boxes && <Button type="submit" loading={busy} disabled={!code.trim()}>Xác nhận</Button>}
      <div className="tf-alt">
        {method === "email" && <button type="button" className="tf-link" onClick={sendEmail} disabled={busy}>Gửi lại mã</button>}
        {challenge.methods.filter((m) => m !== method).map((m) => (
          <button key={m} type="button" className="tf-link" onClick={() => setMethod(m)}>Dùng {METHOD_LABEL[m].toLowerCase()}</button>
        ))}
        {onCancel && <button type="button" className="tf-link" onClick={onCancel}>← Quay lại</button>}
      </div>
    </form>
  );
}

export function ForgotPassword({ onBack }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErr(true);
      setMsg("Nhập email đã xác minh của tài khoản.");
      return;
    }
    setBusy(true);
    try {
      const r = await apiRequest("/api/auth/forgot", { method: "POST", body: { email: email.trim() }, token: "" });
      setErr(false);
      setMsg(r.message);
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ux u403 tf-step" onSubmit={submit} noValidate>
      <h3 className="tf-title">🔑 Quên mật khẩu</h3>
      <p className="tf-hint">Nhập email đã xác minh của tài khoản. Chúng tôi sẽ gửi liên kết đặt lại mật khẩu (hết hạn sau 30 phút).</p>
      <FloatField label="Email" type="email" value={email} onChange={(v) => { setEmail(v); setMsg(""); }} autoComplete="email" autoCapitalize="none" err={err} maxLength={120} />
      <p className={`u403-msg${msg ? " is-on" : ""}${err ? "" : " is-info"}`} aria-live="polite">{msg}</p>
      <Button type="submit" loading={busy}>Gửi liên kết</Button>
      <div className="tf-alt">
        <button type="button" className="tf-link" onClick={onBack}>← Quay lại đăng nhập</button>
      </div>
      <p className="tf-small">Tài khoản chưa có email? Nhờ quản trị viên lớp đặt lại mật khẩu giúp bạn.</p>
    </form>
  );
}

/* right after signing up: type the 6-digit code from the verification email */
export function EmailCodeStep({ token, emailHint, onDone, onSkip }) {
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const [msg, setMsg] = useState(`Đã gửi mã 6 số tới ${emailHint || "email của bạn"}. Mã hết hạn sau 30 phút.`);
  const [err, setErr] = useState(false);
  const tryCode = async (code) => {
    setErr(false);
    try {
      const r = await apiRequest("/api/account/email/verify-code", { method: "POST", body: { code }, token });
      setMsg("Đã xác minh email.");
      return r;
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
      throw e2;
    }
  };
  const resend = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/account/email/resend", { method: "POST", body: {}, token });
      setErr(false);
      setMsg("Đã gửi lại mã mới. Mã cũ không dùng được nữa.");
      setRound((n) => n + 1);
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ux u403 tf-step">
      <h3 className="tf-title">📧 Nhập mã xác minh</h3>
      <CodeBoxes label="Mã 6 số trong email" resetKey={round} onSubmit={tryCode} onVerified={() => onDone()} />
      <p className={`u403-msg is-on${err ? "" : " is-info"}`} aria-live="polite">{msg}</p>
      <p className="tf-small tf-warn">Không thấy email? Hãy kiểm tra thư mục <b>Thư rác / Spam</b> (hoặc tab Quảng cáo trong Gmail).</p>
      <div className="tf-alt">
        <button type="button" className="tf-link" onClick={resend} disabled={busy}>Gửi lại mã</button>
        <button type="button" className="tf-link" onClick={onSkip}>Để sau</button>
      </div>
      <p className="tf-small">Chưa xác minh thì tài khoản chỉ xem được, chưa chat hay đăng bài. Có thể nhập mã sau trong Cài đặt → Bảo mật.</p>
    </div>
  );
}

export function ResetPasswordDialog({ token, onClose, onDone }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (!passwordReady(pw)) return setMsg("Mật khẩu chưa đủ các điều kiện bên dưới.");
    if (pw !== pw2) return setMsg("Hai mật khẩu chưa khớp.");
    setBusy(true);
    try {
      await apiRequest("/api/auth/reset", { method: "POST", body: { token, password: pw }, token: "" });
      onDone();
    } catch (e2) {
      setMsg(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Đặt mật khẩu mới" size="sm">
      <form className="ux u403 u404 tf-step" onSubmit={submit} noValidate>
        <FloatField label="Mật khẩu mới" value={pw} onChange={(v) => { setPw(v); setMsg(""); }} password kind="u404" autoComplete="new-password" maxLength={128} />
        <PasswordMeter value={pw} rulesId="reset-rules" />
        <FloatField label="Nhập lại mật khẩu mới" value={pw2} onChange={(v) => { setPw2(v); setMsg(""); }} password autoComplete="new-password" maxLength={128} err={Boolean(pw2) && pw2 !== pw} />
        <p className={`u403-msg${msg ? " is-on" : ""}`} aria-live="polite">{msg}</p>
        <Button type="submit" loading={busy}>Đặt mật khẩu</Button>
        <p className="tf-small">Sau khi đặt lại, mọi thiết bị đang đăng nhập sẽ bị đăng xuất.</p>
      </form>
    </Modal>
  );
}

/* ?auth=verify&token=… and ?auth=reset&token=… links from emails */
export function useAuthLinks(showToast, onVerified) {
  const [resetToken, setResetToken] = useState("");
  useEffect(() => {
    const url = new URL(window.location.href);
    const kind = url.searchParams.get("auth");
    const token = url.searchParams.get("token") || "";
    if (!kind) return;
    url.searchParams.delete("auth");
    url.searchParams.delete("token");
    window.history.replaceState(null, "", url.pathname + (url.search || "") + url.hash);
    if (kind === "verify" && token) {
      apiRequest("/api/auth/email/verify", { method: "POST", body: { token }, token: "" })
        .then((r) => {
          showToast(`✅ Đã xác minh email ${r.email}. Chào mừng bạn!`, { type: "success" });
          onVerified?.();
        })
        .catch((e) => showToast(e.message, { type: "error" }));
    }
    if (kind === "reset" && token) setResetToken(token);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [resetToken, setResetToken];
}
