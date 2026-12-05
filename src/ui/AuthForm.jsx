// Lucian UX/UI Prompt #403 + #404 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#403
import React, { useEffect, useId, useRef, useState } from "react";
import { ForgotPassword, PhoneCodeStep, TwoFactorStep } from "./AccountAuth";

/* Sign-in / sign-up form shared by the auth modal and the installed-app login screen.
   #403: floating labels, blinking-eye password toggle, shake + red sweep on a wrong password,
         submit button shrinks to a spinner, then a round check on success.
   #404: password strength bar (4 segments) and three rules that tick off; the sign-up
         button stays asleep until all three pass. */

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const LV = ["", "Yếu", "Tạm được", "Mạnh", "Rất mạnh"];
const RULES = [
  ["Ít nhất 8 ký tự", (v) => v.length >= 8],
  ["Có chữ số", (v) => /\d/.test(v)],
  ["Có chữ cái", (v) => /[a-zA-Z]/.test(v)]
];
const score = (v) => (v ? Math.max(1, (v.length >= 8) + /\d/.test(v) + /[^A-Za-z0-9\s]/.test(v) + (v.length >= 12 || (/[a-z]/.test(v) && /[A-Z]/.test(v)))) : 0);
export const passwordReady = (v) => RULES.every(([, fn]) => fn(v));

function Eye({ shown, onToggle, cls }) {
  return (
    <button type="button" className={cls} aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={shown} onClick={onToggle}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <g className="lid"><path d="M2 10s3-5.2 8-5.2S18 10 18 10s-3 5.2-8 5.2S2 10 2 10z" /><circle cx="10" cy="10" r="2.4" /></g>
        <g className="lash"><path d="M3 10.4c2 2.4 4.4 3.4 7 3.4s5-1 7-3.4M6 13l-1 1.6M10 14v1.8M14 13l1 1.6" /></g>
      </svg>
    </button>
  );
}

/* #403 field: label floats up on focus or when filled */
export function FloatField({ label, value, onChange, type = "text", err, shakeKey, password, kind = "u403", describedBy, inputRef, ...rest }) {
  const id = useId();
  const [focus, setFocus] = useState(false);
  const [shown, setShown] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    if (!shakeKey || !boxRef.current) return;
    const el = boxRef.current;
    el.classList.remove("is-shake");
    void el.offsetWidth;
    el.classList.add("is-shake");
  }, [shakeKey]);
  const cls = `${kind}-f${password && kind === "u403" ? " u403-pw" : ""}${focus ? " is-f" : ""}${focus || value ? " is-up" : ""}${err ? " is-err" : ""}`;
  return (
    <div ref={boxRef} className={cls}>
      <input
        ref={inputRef}
        id={id}
        className={`${kind}-in`}
        type={password ? (shown ? "text" : "password") : type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        aria-invalid={err ? "true" : undefined}
        aria-describedby={describedBy}
        spellCheck={false}
        {...rest}
      />
      <label htmlFor={id}>{label}</label>
      {password && <Eye shown={shown} onToggle={() => setShown((s) => !s)} cls={`${kind}-eye`} />}
    </div>
  );
}

/* #404 strength meter + rules */
export function PasswordMeter({ value, rulesId }) {
  const lv = score(value);
  return (
    <>
      <div className="u404-st">
        <div className="u404-bars" role="meter" aria-label="Độ mạnh mật khẩu" aria-valuemin={0} aria-valuemax={4} aria-valuenow={lv} aria-valuetext={LV[lv] || ""}>
          {[0, 1, 2, 3].map((k) => <i key={k} className={k < lv ? "is-on" : ""} />)}
        </div>
        <em>{LV[lv]}</em>
      </div>
      <ul className="u404-rules" id={rulesId}>
        {RULES.map(([label, fn]) => (
          <li key={label} className={fn(value) ? "is-ok" : ""}>
            <svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" /><path d="M5.6 9.3l2.3 2.3 4.6-4.8" /></svg>
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/* Full form. onSubmit(payload) must return the API data or throw. onDone(data) runs after the check animation. */
export default function AuthForm({ mode, onSubmit, onDone, className = "" }) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [contact, setContact] = useState("email"); /* email | phone | none */
  const [phone, setPhone] = useState("");
  const [registered, setRegistered] = useState(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [view, setView] = useState("form"); /* form | forgot | 2fa | phone */
  const [challenge, setChallenge] = useState(null);
  const [invite, setInvite] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [state, setState] = useState("idle"); /* idle | busy | ok */
  const [errField, setErrField] = useState("");
  const [msg, setMsg] = useState("");
  const [shake, setShake] = useState(0);
  const [live, setLive] = useState("");
  const userRef = useRef(null);
  const passRef = useRef(null);
  const msgId = useId();
  const rulesId = useId();
  const register = mode === "register";
  const ready = !register || passwordReady(password);
  const prevReady = useRef(ready);

  useEffect(() => {
    setErrField("");
    setMsg("");
    setState("idle");
  }, [mode]);
  useEffect(() => {
    if (register && ready && !prevReady.current) setLive("Sẵn sàng tạo tài khoản");
    prevReady.current = ready;
  }, [ready, register]);

  const clearErr = (field) => {
    if (errField === field) {
      setErrField("");
      setMsg("");
    }
  };
  const fail = (field, text) => {
    setErrField(field);
    setMsg(text);
    setShake((n) => n + 1);
    if (field === "password") passRef.current?.focus({ preventScroll: true });
    else if (field === "username") userRef.current?.focus({ preventScroll: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (state !== "idle") return;
    const u = username.trim();
    if (register && !/^[a-zA-Z0-9_.-]{3,24}$/.test(u)) return fail("username", "Username dài 3–24 ký tự, chỉ gồm chữ không dấu, số, _ . -");
    if (!register && u.length < 3) return fail("username", "Nhập username, email hoặc số điện thoại.");
    if (register && contact === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return fail("email", "Nhập email thật để nhận thư xác minh tài khoản.");
    if (register && contact === "phone" && !/^(\+?84|0)\d{9}$/.test(phone.replace(/[\s().-]/g, ""))) return fail("phone", "Nhập số điện thoại Việt Nam, ví dụ 0912 345 678.");
    if (register && !ready) return fail("password", "Mật khẩu chưa đủ 3 điều kiện bên dưới.");
    if (!password) return fail("password", "Nhập mật khẩu nhé.");
    if (register && confirm !== password) return fail("confirm", "Hai mật khẩu chưa khớp.");
    setState("busy");
    setLive("Đang kiểm tra");
    try {
      const data = await onSubmit(register
        ? { username: u, contact, email: contact === "email" ? email.trim() : "", phone: contact === "phone" ? phone.trim() : "", password, confirmPassword: confirm, displayName: displayName.trim(), inviteCode: invite.trim() }
        : { username: u, password });
      if (data && data.need2fa) {
        setState("idle");
        setChallenge(data);
        setView("2fa");
        return;
      }
      if (register && data && data.contact === "phone" && data.phoneSent) {
        /* stay here for the SMS code; the account already exists and is signed in */
        setState("idle");
        setRegistered(data);
        setView("phone");
        return;
      }
      setState("ok");
      setLive(register ? "Đã tạo tài khoản" : "Đã đăng nhập");
      setTimeout(() => {
        setPassword("");
        onDone?.(data);
      }, reduced() ? 300 : 900);
    } catch (err) {
      setState("idle");
      const text = String(err?.message || "Có lỗi, thử lại nhé.");
      if (register && /mã mời/i.test(text)) {
        setNeedCode(true);
        setErrField("invite");
        setMsg(text);
        setShake((n) => n + 1);
        return;
      }
      const field = err?.data?.field || (/email/i.test(text) ? "email" : /điện thoại|SMS/i.test(text) ? "phone" : /username|tồn tại/i.test(text) && !/mật khẩu/i.test(text) ? "username" : "password");
      fail(field, text);
    }
  };

  const Btn = register ? "u404-go" : "u403-go";
  if (view === "2fa" && challenge) {
    return <TwoFactorStep challenge={challenge} onDone={(data) => onDone?.(data)} onCancel={() => { setView("form"); setChallenge(null); setPassword(""); }} />;
  }
  if (view === "forgot") return <ForgotPassword onBack={() => setView("form")} />;
  if (view === "phone" && registered) {
    const finish = (verified) => onDone?.({ ...registered, phoneVerified: verified });
    return <PhoneCodeStep token={registered.token} phoneHint={registered.phone} onDone={() => finish(true)} onSkip={() => finish(false)} />;
  }
  return (
    <form className={`ux u403 u404 ${className}`} data-lv={register ? score(password) : undefined} onSubmit={submit} noValidate autoComplete="on">
      {register && (
        <FloatField label="Tên hiển thị (tùy chọn)" value={displayName} onChange={setDisplayName} maxLength={32} autoComplete="nickname" />
      )}
      <FloatField
        label={register ? "Username" : "Username, email hoặc SĐT"}
        value={username}
        onChange={(v) => { setUsername(v); clearErr("username"); }}
        err={errField === "username"}
        shakeKey={errField === "username" ? shake : 0}
        autoComplete="username"
        autoCapitalize="none"
        maxLength={register ? 24 : 120}
        describedBy={errField === "username" ? msgId : undefined}
        inputRef={userRef}
      />
      {register && (
        <div className="tf-contact">
          <span id={`${rulesId}-c`}>Xác minh & lấy lại mật khẩu bằng</span>
          <div className="tf-seg" role="radiogroup" aria-labelledby={`${rulesId}-c`}>
            {[["email", "Email"], ["phone", "SĐT"], ["none", "Bỏ qua"]].map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={contact === k} className={contact === k ? "is-on" : ""} onClick={() => { setContact(k); setErrField(""); setMsg(""); }}>
                {label}
              </button>
            ))}
          </div>
          {contact === "none" && (
            <p className="tf-small tf-warn">Không có email hay số điện thoại thì bạn <b>không tự lấy lại được mật khẩu</b> khi quên — chỉ quản trị viên lớp đặt lại giúp được. Bạn có thể thêm sau trong Cài đặt → Bảo mật.</p>
          )}
        </div>
      )}
      {register && contact === "phone" && (
        <FloatField
          label="Số điện thoại (nhận mã SMS)"
          type="tel"
          value={phone}
          onChange={(v) => { setPhone(v.replace(/[^\d+\s().-]/g, "").slice(0, 18)); clearErr("phone"); }}
          err={errField === "phone"}
          shakeKey={errField === "phone" ? shake : 0}
          autoComplete="tel"
          inputMode="tel"
          maxLength={18}
          describedBy={errField === "phone" ? msgId : undefined}
        />
      )}
      {register && contact === "email" && (
        <FloatField
          label="Email (để xác minh & lấy lại mật khẩu)"
          type="email"
          value={email}
          onChange={(v) => { setEmail(v); clearErr("email"); }}
          err={errField === "email"}
          shakeKey={errField === "email" ? shake : 0}
          autoComplete="email"
          autoCapitalize="none"
          inputMode="email"
          maxLength={120}
          describedBy={errField === "email" ? msgId : undefined}
        />
      )}
      <FloatField
        label="Mật khẩu"
        value={password}
        onChange={(v) => { setPassword(v); clearErr("password"); }}
        password
        kind={register ? "u404" : "u403"}
        err={errField === "password"}
        shakeKey={errField === "password" ? shake : 0}
        autoComplete={register ? "new-password" : "current-password"}
        maxLength={128}
        describedBy={[errField === "password" ? msgId : "", register ? rulesId : ""].filter(Boolean).join(" ") || undefined}
        inputRef={passRef}
      />
      {register && <PasswordMeter value={password} rulesId={rulesId} />}
      {register && (
        <FloatField
          label="Nhập lại mật khẩu"
          value={confirm}
          onChange={(v) => { setConfirm(v); clearErr("confirm"); }}
          password
          err={errField === "confirm" || (Boolean(confirm) && confirm !== password && confirm.length >= password.length)}
          shakeKey={errField === "confirm" ? shake : 0}
          autoComplete="new-password"
          maxLength={128}
          describedBy={errField === "confirm" ? msgId : undefined}
        />
      )}
      {register && needCode && (
        <FloatField
          label="Mã mời (hỏi quản trị viên lớp)"
          value={invite}
          onChange={(v) => { setInvite(v); clearErr("invite"); }}
          err={errField === "invite"}
          shakeKey={errField === "invite" ? shake : 0}
          maxLength={40}
          autoCapitalize="none"
          describedBy={errField === "invite" ? msgId : undefined}
        />
      )}
      <p id={msgId} className={`u403-msg${msg ? " is-on" : ""}`} aria-live="polite">{msg}</p>
      <button
        type="submit"
        className={`${Btn}${state === "busy" ? " is-busy" : ""}${state === "ok" ? " is-ok" : ""}${register && ready ? " is-awake" : ""}`}
        aria-disabled={register && !ready ? "true" : undefined}
        aria-busy={state === "busy" ? "true" : undefined}
      >
        <span>{register ? "Tạo tài khoản" : "Đăng nhập"}</span>
        <i aria-hidden="true" />
        <svg viewBox="0 0 22 22" aria-hidden="true"><path d="M5.5 11.5l4 4L17 7.5" /></svg>
      </button>
      {!register && (
        <button type="button" className="tf-link tf-forgot" onClick={() => setView("forgot")}>Quên mật khẩu?</button>
      )}
      <p className="ux-live" role="status">{live}</p>
    </form>
  );
}
