import React, { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { Button, Modal } from "./primitives";
import { FloatField, PasswordMeter, passwordReady } from "./AuthForm";

/* Second sign-in step, forgot / reset password and the email-link handler.
   Shared by the auth modal, the installed-app login screen and Google sign-in. */

const METHOD_LABEL = { totp: "Ứng dụng xác thực", email: "Mã qua email", sms: "Mã qua SMS", backup: "Mã dự phòng" };
const sentCode = (m) => m === "email" || m === "sms";

/* challenge = { ticket, methods, emailHint } from /api/auth/login or Google sign-in */
export function TwoFactorStep({ challenge, onDone, onCancel }) {
  const first = challenge.methods.find((m) => m !== "backup") || "backup";
  const [method, setMethod] = useState(first);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState(false);
  const inputRef = useRef(null);

  const sendCode = async (m = method) => {
    setBusy(true);
    setErr(false);
    try {
      const r = await apiRequest("/api/auth/2fa/send", { method: "POST", body: { ticket: challenge.ticket, method: m }, token: "" });
      setSent((x) => ({ ...x, [m]: true }));
      const to = m === "sms" ? r.phoneHint || challenge.phoneHint : r.emailHint || challenge.emailHint;
      setMsg(`Đã gửi mã 6 số tới ${to}${m === "sms" ? " qua SMS" : ""}. Mã hết hạn sau 10 phút.`);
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
    if (sentCode(method) && !sent[method]) sendCode(method);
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

  const hint =
    method === "totp" ? "Mở ứng dụng xác thực (Google Authenticator, Microsoft Authenticator…) và nhập mã 6 số của 6A7."
      : method === "email" ? `Nhập mã 6 số vừa gửi tới ${challenge.emailHint || "email của bạn"}.`
        : method === "sms" ? `Nhập mã 6 số vừa gửi qua SMS tới ${challenge.phoneHint || "số điện thoại của bạn"}.`
        : "Nhập một mã dự phòng (dạng xxxx-xxxx). Mỗi mã chỉ dùng được một lần.";
  return (
    <form className="ux u403 tf-step" onSubmit={submit} noValidate>
      <h3 className="tf-title">🔐 Xác minh 2 bước</h3>
      <p className="tf-hint">{hint}</p>
      <FloatField
        label={method === "backup" ? "Mã dự phòng" : "Mã 6 số"}
        value={code}
        onChange={(v) => setCode(method === "backup" ? v.slice(0, 12) : v.replace(/\D/g, "").slice(0, 6))}
        inputMode={method === "backup" ? "text" : "numeric"}
        autoComplete="one-time-code"
        autoCapitalize="none"
        err={err}
        inputRef={inputRef}
      />
      <p className={`u403-msg${msg ? " is-on" : ""}${err ? "" : " is-info"}`} aria-live="polite">{msg}</p>
      <Button type="submit" loading={busy} disabled={!code.trim()}>Xác nhận</Button>
      <div className="tf-alt">
        {sentCode(method) && <button type="button" className="tf-link" onClick={() => sendCode()} disabled={busy}>Gửi lại mã</button>}
        {challenge.methods.filter((m) => m !== method).map((m) => (
          <button key={m} type="button" className="tf-link" onClick={() => setMethod(m)}>Dùng {METHOD_LABEL[m].toLowerCase()}</button>
        ))}
        {onCancel && <button type="button" className="tf-link" onClick={onCancel}>← Quay lại</button>}
      </div>
    </form>
  );
}

export function ForgotPassword({ onBack }) {
  const [via, setVia] = useState("email"); /* email | phone */
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState("ask"); /* ask | code | done */
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState(false);
  const show = (text, isErr) => {
    setMsg(text);
    setErr(Boolean(isErr));
  };
  const ask = async (e) => {
    e.preventDefault();
    if (via === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return show("Nhập email đã xác minh của tài khoản.", true);
    if (via === "phone" && !/^(\+?84|0)\d{9}$/.test(phone.replace(/[\s().-]/g, ""))) return show("Nhập số điện thoại đã xác minh, ví dụ 0912 345 678.", true);
    setBusy(true);
    try {
      const r = await apiRequest("/api/auth/forgot", { method: "POST", body: via === "email" ? { email: email.trim() } : { phone: phone.trim() }, token: "" });
      show(r.message, false);
      if (via === "phone") setStep("code");
    } catch (e2) {
      show(e2.message, true);
    } finally {
      setBusy(false);
    }
  };
  const reset = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return show("Nhập mã 6 số trong tin nhắn.", true);
    if (!passwordReady(pw)) return show("Mật khẩu mới chưa đủ các điều kiện bên dưới.", true);
    if (pw !== pw2) return show("Hai mật khẩu chưa khớp.", true);
    setBusy(true);
    try {
      await apiRequest("/api/auth/reset", { method: "POST", body: { phone: phone.trim(), code, password: pw }, token: "" });
      setStep("done");
      show("Đã đặt mật khẩu mới. Đăng nhập lại bằng mật khẩu mới nhé.", false);
    } catch (e2) {
      show(e2.message, true);
    } finally {
      setBusy(false);
    }
  };
  const msgEl = <p className={`u403-msg${msg ? " is-on" : ""}${err ? "" : " is-info"}`} aria-live="polite">{msg}</p>;

  if (step === "done") {
    return (
      <div className="ux u403 tf-step">
        <h3 className="tf-title">✅ Đã đặt lại mật khẩu</h3>
        {msgEl}
        <Button type="button" onClick={onBack}>Về đăng nhập</Button>
      </div>
    );
  }
  if (step === "code") {
    return (
      <form className="ux u403 u404 tf-step" onSubmit={reset} noValidate>
        <h3 className="tf-title">🔑 Đặt mật khẩu mới</h3>
        {msgEl}
        <FloatField label="Mã 6 số trong SMS" value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" />
        <FloatField label="Mật khẩu mới" value={pw} onChange={setPw} password kind="u404" autoComplete="new-password" maxLength={128} />
        <PasswordMeter value={pw} rulesId="forgot-rules" />
        <FloatField label="Nhập lại mật khẩu mới" value={pw2} onChange={setPw2} password autoComplete="new-password" maxLength={128} err={Boolean(pw2) && pw2 !== pw} />
        <Button type="submit" loading={busy}>Đặt mật khẩu</Button>
        <div className="tf-alt">
          <button type="button" className="tf-link" onClick={() => { setStep("ask"); setMsg(""); }}>← Gửi lại mã</button>
        </div>
        <p className="tf-small">Sau khi đặt lại, mọi thiết bị đang đăng nhập sẽ bị đăng xuất.</p>
      </form>
    );
  }
  return (
    <form className="ux u403 tf-step" onSubmit={ask} noValidate>
      <h3 className="tf-title">🔑 Quên mật khẩu</h3>
      <div className="tf-seg" role="radiogroup" aria-label="Nhận mã qua">
        {[["email", "Email"], ["phone", "Số điện thoại"]].map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={via === k} className={via === k ? "is-on" : ""} onClick={() => { setVia(k); setMsg(""); }}>{label}</button>
        ))}
      </div>
      <p className="tf-hint">
        {via === "email"
          ? "Nhập email đã xác minh của tài khoản. Chúng tôi sẽ gửi liên kết đặt lại mật khẩu (hết hạn sau 30 phút)."
          : "Nhập số điện thoại đã xác minh của tài khoản. Chúng tôi sẽ gửi mã 6 số qua SMS (hết hạn sau 10 phút)."}
      </p>
      {via === "email" ? (
        <FloatField label="Email" type="email" value={email} onChange={(v) => { setEmail(v); setMsg(""); }} autoComplete="email" autoCapitalize="none" err={err} maxLength={120} />
      ) : (
        <FloatField label="Số điện thoại" type="tel" value={phone} onChange={(v) => { setPhone(v.replace(/[^\d+\s().-]/g, "").slice(0, 18)); setMsg(""); }} autoComplete="tel" inputMode="tel" err={err} maxLength={18} />
      )}
      {msgEl}
      <Button type="submit" loading={busy}>{via === "email" ? "Gửi liên kết" : "Gửi mã SMS"}</Button>
      <div className="tf-alt">
        <button type="button" className="tf-link" onClick={onBack}>← Quay lại đăng nhập</button>
      </div>
      <p className="tf-small">Tài khoản chưa có email hay số điện thoại? Nhờ quản trị viên lớp đặt lại mật khẩu giúp bạn.</p>
    </form>
  );
}

/* right after signing up with a phone number: enter the SMS code (can also be done later in Settings) */
export function PhoneCodeStep({ token, phoneHint, onDone, onSkip }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(`Đã gửi mã 6 số qua SMS tới ${phoneHint || "số của bạn"}. Mã hết hạn sau 10 phút.`);
  const [err, setErr] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return;
    setBusy(true);
    try {
      await apiRequest("/api/account/phone/verify", { method: "POST", body: { code }, token });
      onDone();
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
      setCode("");
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/account/phone/resend", { method: "POST", body: {}, token });
      setErr(false);
      setMsg("Đã gửi lại mã mới.");
    } catch (e2) {
      setErr(true);
      setMsg(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ux u403 tf-step" onSubmit={submit} noValidate>
      <h3 className="tf-title">📱 Xác minh số điện thoại</h3>
      <FloatField label="Mã 6 số" value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" err={err} />
      <p className={`u403-msg is-on${err ? "" : " is-info"}`} aria-live="polite">{msg}</p>
      <Button type="submit" loading={busy} disabled={code.length !== 6}>Xác minh</Button>
      <div className="tf-alt">
        <button type="button" className="tf-link" onClick={resend} disabled={busy}>Gửi lại mã</button>
        <button type="button" className="tf-link" onClick={onSkip}>Để sau</button>
      </div>
      <p className="tf-small">Chưa xác minh thì tài khoản chỉ xem được, chưa chat hay đăng bài. Bạn có thể nhập mã sau trong Cài đặt → Bảo mật.</p>
    </form>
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
