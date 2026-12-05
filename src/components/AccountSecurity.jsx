import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, setStoredToken } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { Button, Modal, Skeleton } from "../ui/primitives";
import { FloatField, PasswordMeter, passwordReady } from "../ui/AuthForm";

/* Settings → Bảo mật tài khoản: email, password, 2FA, backup codes, sessions, activity, export / delete */

const EVENT = {
  login: "Đăng nhập",
  register: "Tạo tài khoản",
  "login-failed": "Nhập sai mật khẩu",
  locked: "Tạm khóa đăng nhập",
  "2fa-failed": "Nhập sai mã 2 bước",
  "backup-code-used": "Dùng mã dự phòng",
  "email-verified": "Xác minh email",
  "email-verified-by-admin": "Quản trị viên xác minh email",
  "email-change-requested": "Yêu cầu đổi email",
  "phone-change-requested": "Yêu cầu thêm / đổi số điện thoại",
  "reset-requested": "Yêu cầu đặt lại mật khẩu",
  "password-reset": "Đặt lại mật khẩu",
  "password-reset-by-admin": "Quản trị viên đặt lại mật khẩu",
  "security-change": "Thay đổi bảo mật",
  "session-revoked": "Đăng xuất một thiết bị",
  "2fa-reset-by-admin": "Quản trị viên tắt 2 bước",
  "data-export": "Tải dữ liệu"
};
const when = (ms) => (ms ? new Date(ms).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");

function PasswordAsk({ ask, onClose }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!ask) return null;
  const submit = async (e) => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setErr("");
    try {
      await ask.run(pw);
      onClose();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={ask.title} size="sm">
      <form className="ux u403 sec-ask" onSubmit={submit}>
        {ask.extra}
        <p className="tf-hint">Nhập mật khẩu hiện tại để xác nhận.</p>
        <FloatField label="Mật khẩu hiện tại" value={pw} onChange={setPw} password autoComplete="current-password" err={Boolean(err)} />
        <p className={`u403-msg${err ? " is-on" : ""}`} aria-live="polite">{err}</p>
        <Button type="submit" loading={busy} variant={ask.danger ? "danger" : "primary"}>{ask.cta || "Xác nhận"}</Button>
      </form>
    </Modal>
  );
}

function BackupCodes({ codes, onClose }) {
  const text = codes.join("\n");
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Mã dự phòng 6A7 (mỗi mã dùng 1 lần)\n\n${text}\n`], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "6a7-ma-du-phong.txt" });
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <Modal open onClose={onClose} title="Mã dự phòng của bạn" size="sm">
      <p className="tf-hint">Lưu các mã này ở nơi an toàn. Khi mất điện thoại hoặc không nhận được email, mỗi mã đăng nhập được <b>một lần</b>. Mã chỉ hiện một lần duy nhất.</p>
      <ol className="sec-codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
      <div className="sec-row">
        <Button variant="soft" onClick={() => navigator.clipboard?.writeText(text)}>Sao chép</Button>
        <Button variant="soft" onClick={download}>Tải tệp .txt</Button>
        <Button onClick={onClose}>Tôi đã lưu</Button>
      </div>
    </Modal>
  );
}

function TotpSetup({ setup, onDone, onClose }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      onDone(await apiRequest("/api/account/2fa/totp/enable", { method: "POST", body: { code } }));
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Bật ứng dụng xác thực" size="sm">
      <form className="ux u403 sec-ask" onSubmit={submit}>
        <ol className="sec-steps">
          <li>Cài <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> hoặc ứng dụng tương tự.</li>
          <li>
            Trên điện thoại: <a href={setup.otpauth}>bấm vào đây để thêm 6A7</a>. Hoặc chọn “Nhập khóa thiết lập” và gõ khóa:
            <code className="sec-key">{setup.secret}</code>
          </li>
          <li>Nhập mã 6 số mà ứng dụng hiển thị.</li>
        </ol>
        <FloatField label="Mã 6 số" value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" err={Boolean(err)} />
        <p className={`u403-msg${err ? " is-on" : ""}`} aria-live="polite">{err}</p>
        <Button type="submit" loading={busy} disabled={code.length !== 6}>Bật xác minh 2 bước</Button>
      </form>
    </Modal>
  );
}

function ChangePassword({ onChanged }) {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (!passwordReady(next)) return setMsg("Mật khẩu mới chưa đủ các điều kiện.");
    if (next !== again) return setMsg("Hai mật khẩu mới chưa khớp.");
    setBusy(true);
    setMsg("");
    try {
      const r = await apiRequest("/api/account/password", { method: "POST", body: { current: cur, next } });
      setCur("");
      setNext("");
      setAgain("");
      onChanged(r);
    } catch (e2) {
      setMsg(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ux u403 u404 sec-form" onSubmit={submit} noValidate>
      <FloatField label="Mật khẩu hiện tại" value={cur} onChange={setCur} password autoComplete="current-password" />
      <FloatField label="Mật khẩu mới" value={next} onChange={setNext} password kind="u404" autoComplete="new-password" maxLength={128} />
      {next && <PasswordMeter value={next} rulesId="chg-rules" />}
      <FloatField label="Nhập lại mật khẩu mới" value={again} onChange={setAgain} password autoComplete="new-password" err={Boolean(again) && again !== next} />
      <p className={`u403-msg${msg ? " is-on" : ""}`} aria-live="polite">{msg}</p>
      <Button type="submit" loading={busy} disabled={!cur || !next}>Đổi mật khẩu</Button>
    </form>
  );
}

export default function AccountSecurity({ user, onSignedOut }) {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState(null);
  const [codes, setCodes] = useState(null);
  const [totp, setTotp] = useState(null);
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await apiRequest("/api/account/security"));
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => {
    if (user) load();
  }, [user, load]);
  useEffect(() => {
    if (window.location.hash === "#security") document.getElementById("security")?.scrollIntoView({ block: "start" });
  }, [data]);

  if (!user) return null;
  const ok = (m) => showToast(m, { type: "success" });
  const fail = (e) => showToast(e.message, { type: "error" });
  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  };
  const confirmWith = (title, call, opts = {}) =>
    setAsk({
      title,
      ...opts,
      run: async (password) => {
        const r = await call(password);
        await load();
        return r;
      }
    });

  const changeEmail = (e) => {
    e.preventDefault();
    const email = newEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(new Error("Email không hợp lệ."));
    confirmWith("Đổi / thêm email", async (password) => {
      await apiRequest("/api/account/email", { method: "POST", body: { email, password } });
      setNewEmail("");
      ok(`📧 Đã gửi email xác minh tới ${email}. Mở thư để hoàn tất.`);
    });
  };
  const changePhone = (e) => {
    e.preventDefault();
    const phone = newPhone.trim();
    if (!/^(\+?84|0)\d{9}$/.test(phone.replace(/[\s().-]/g, ""))) return fail(new Error("Nhập số điện thoại Việt Nam, ví dụ 0912 345 678."));
    confirmWith(data.phone ? "Đổi số điện thoại" : "Thêm số điện thoại", async (password) => {
      const r = await apiRequest("/api/account/phone", { method: "POST", body: { phone, password } });
      setNewPhone("");
      ok(`📱 Đã gửi mã SMS tới ${r.phoneHint}. Nhập mã bên dưới.`);
    });
  };
  const verifyPhone = (e) => {
    e.preventDefault();
    run("phone-verify", async () => {
      await apiRequest("/api/account/phone/verify", { method: "POST", body: { code: phoneCode } });
      setPhoneCode("");
      ok("Đã xác minh số điện thoại.");
      await load();
    });
  };
  const exportData = () =>
    run("export", async () => {
      const r = await apiRequest("/api/account/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `6a7-du-lieu-${user.username}.json` });
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      ok("Đã tải dữ liệu của bạn.");
    });

  return (
    <section className="ui-card set-card sec" id="security" data-reveal="up">
      <h2 className="ui-h3">🔐 Bảo mật tài khoản</h2>
      {err && !data ? (
        <p className="ui-muted">{err} <button type="button" className="tf-link" onClick={load}>Thử lại</button></p>
      ) : !data ? (
        <div className="sec-skel"><Skeleton w="100%" h={56} r={12} /><Skeleton w="80%" h={56} r={12} /></div>
      ) : (
        <>
          {!data.mailReady && <p className="sec-warn">⚠️ Máy chủ chưa cấu hình gửi email nên chưa thể gửi thư xác minh / mã qua email. Báo quản trị viên lớp.</p>}
          {data.requireVerify && !data.emailVerified && !data.phoneVerified && <p className="sec-warn">Tài khoản mới cần xác minh email hoặc số điện thoại trước khi chat, đăng bài hoặc tải tệp lên.</p>}

          {/* email */}
          <div className="sec-block">
            <h3>📧 Email</h3>
            {data.email ? (
              <p>
                <b>{data.email}</b>{" "}
                {data.emailVerified ? <span className="sec-badge is-ok">Đã xác minh</span> : <span className="sec-badge is-warn">Chưa xác minh</span>}
              </p>
            ) : (
              <p className="ui-muted">Chưa có email. Thêm email để lấy lại mật khẩu khi quên và nhận cảnh báo đăng nhập lạ.</p>
            )}
            {data.pendingEmail && (
              <p className="sec-note">
                Đang chờ xác minh: <b>{data.pendingEmail}</b> ·{" "}
                <button type="button" className="tf-link" disabled={busy === "resend"} onClick={() => run("resend", async () => { await apiRequest("/api/account/email/resend", { method: "POST" }); ok("Đã gửi lại email xác minh."); })}>
                  Gửi lại email
                </button>
              </p>
            )}
            <form className="sec-inline" onSubmit={changeEmail}>
              <input className="ui-input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder={data.email ? "Email mới" : "ban@gmail.com"} aria-label="Email mới" autoComplete="email" maxLength={120} />
              <Button type="submit" variant="soft" disabled={!newEmail.trim()}>{data.email ? "Đổi email" : "Thêm email"}</Button>
            </form>
          </div>

          {/* phone */}
          <div className="sec-block">
            <h3>📱 Số điện thoại</h3>
            {data.phone ? (
              <p>
                <b>{data.phone}</b> <span className="sec-badge is-ok">Đã xác minh</span>{" "}
                <button type="button" className="tf-link" onClick={() => confirmWith("Gỡ số điện thoại", (password) => apiRequest("/api/account/phone/remove", { method: "POST", body: { password } }).then(() => ok("Đã gỡ số điện thoại.")), { danger: true, cta: "Gỡ", extra: data.twofa.sms ? <p className="sec-warn">Mã 2 bước qua SMS cũng sẽ tắt.</p> : null })}>Gỡ</button>
              </p>
            ) : (
              <p className="ui-muted">Chưa có số điện thoại. Thêm số để nhận mã qua SMS khi quên mật khẩu hoặc khi đăng nhập.</p>
            )}
            {data.pendingPhone && (
              <form className="sec-inline" onSubmit={verifyPhone}>
                <input className="ui-input" value={phoneCode} onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder={`Mã SMS gửi tới ${data.pendingPhone}`} aria-label="Mã SMS" inputMode="numeric" autoComplete="one-time-code" />
                <Button type="submit" variant="soft" loading={busy === "phone-verify"} disabled={phoneCode.length !== 6}>Xác minh</Button>
                <button type="button" className="tf-link" disabled={busy === "phone-resend"} onClick={() => run("phone-resend", async () => { await apiRequest("/api/account/phone/resend", { method: "POST" }); ok("Đã gửi lại mã SMS."); })}>Gửi lại mã</button>
              </form>
            )}
            {data.smsReady ? (
              <form className="sec-inline" onSubmit={changePhone}>
                <input className="ui-input" type="tel" value={newPhone} onChange={(e) => setNewPhone(e.target.value.replace(/[^\d+\s().-]/g, "").slice(0, 18))} placeholder={data.phone ? "Số điện thoại mới" : "0912 345 678"} aria-label="Số điện thoại" autoComplete="tel" inputMode="tel" />
                <Button type="submit" variant="soft" disabled={!newPhone.trim()}>{data.phone ? "Đổi số" : "Thêm số"}</Button>
              </form>
            ) : (
              <p className="sec-note">Máy chủ chưa cấu hình gửi SMS nên chưa thêm được số điện thoại.</p>
            )}
          </div>

          {/* password */}
          <div className="sec-block">
            <h3>🔑 Mật khẩu</h3>
            <ChangePassword
              onChanged={(r) => {
                if (r.token) setStoredToken(r.token);
                ok("Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.");
                load();
              }}
            />
          </div>

          {/* 2FA */}
          <div className="sec-block">
            <h3>🛡️ Xác minh 2 bước</h3>
            <p className="ui-muted">Khi đăng nhập, ngoài mật khẩu bạn cần nhập thêm một mã. Kẻ lấy được mật khẩu cũng không vào được tài khoản.</p>
            <ul className="sec-list">
              <li>
                <div><b>📱 Ứng dụng xác thực</b><small>Google / Microsoft Authenticator… Hoạt động cả khi không có mạng.</small></div>
                {data.twofa.totp ? (
                  <Button size="sm" variant="soft" onClick={() => confirmWith("Tắt ứng dụng xác thực", (password) => apiRequest("/api/account/2fa/disable", { method: "POST", body: { password, method: "totp" } }).then(() => ok("Đã tắt ứng dụng xác thực.")), { danger: true, cta: "Tắt" })}>Tắt</Button>
                ) : (
                  <Button size="sm" onClick={() => confirmWith("Bật ứng dụng xác thực", async (password) => setTotp(await apiRequest("/api/account/2fa/totp/setup", { method: "POST", body: { password } })), { cta: "Tiếp tục" })}>Bật</Button>
                )}
              </li>
              <li>
                <div><b>✉️ Mã qua email</b><small>{data.emailVerified ? `Gửi mã 6 số tới ${data.email}.` : "Cần xác minh email trước."}</small></div>
                {data.twofa.email ? (
                  <Button size="sm" variant="soft" onClick={() => confirmWith("Tắt mã qua email", (password) => apiRequest("/api/account/2fa/disable", { method: "POST", body: { password, method: "email" } }).then(() => ok("Đã tắt mã qua email.")), { danger: true, cta: "Tắt" })}>Tắt</Button>
                ) : (
                  <Button size="sm" disabled={!data.emailVerified || !data.mailReady} onClick={() => confirmWith("Bật mã qua email", async (password) => { const r = await apiRequest("/api/account/2fa/email/enable", { method: "POST", body: { password } }); ok("Đã bật mã qua email."); if (r.backupCodes) setCodes(r.backupCodes); })}>Bật</Button>
                )}
              </li>
              <li>
                <div><b>💬 Mã qua SMS</b><small>{data.phone ? `Gửi mã 6 số tới ${data.phone}.` : "Cần xác minh số điện thoại trước."}</small></div>
                {data.twofa.sms ? (
                  <Button size="sm" variant="soft" onClick={() => confirmWith("Tắt mã qua SMS", (password) => apiRequest("/api/account/2fa/disable", { method: "POST", body: { password, method: "sms" } }).then(() => ok("Đã tắt mã qua SMS.")), { danger: true, cta: "Tắt" })}>Tắt</Button>
                ) : (
                  <Button size="sm" disabled={!data.phoneVerified || !data.smsReady} onClick={() => confirmWith("Bật mã qua SMS", async (password) => { const r = await apiRequest("/api/account/2fa/sms/enable", { method: "POST", body: { password } }); ok("Đã bật mã qua SMS."); if (r.backupCodes) setCodes(r.backupCodes); })}>Bật</Button>
                )}
              </li>
              {(data.twofa.totp || data.twofa.email || data.twofa.sms) && (
                <li>
                  <div><b>🧾 Mã dự phòng</b><small>Còn {data.twofa.backupLeft} mã chưa dùng.</small></div>
                  <Button size="sm" variant="soft" onClick={() => confirmWith("Tạo mã dự phòng mới", async (password) => setCodes((await apiRequest("/api/account/2fa/backup", { method: "POST", body: { password } })).backupCodes), { cta: "Tạo mã mới", extra: <p className="sec-warn">Các mã cũ sẽ hết hiệu lực.</p> })}>Tạo mới</Button>
                </li>
              )}
            </ul>
          </div>

          {/* sessions */}
          <div className="sec-block">
            <h3>💻 Thiết bị đang đăng nhập</h3>
            {data.legacySession && <p className="sec-note">Thiết bị này đăng nhập từ trước khi nâng cấp bảo mật. Đăng xuất rồi đăng nhập lại để quản lý phiên đầy đủ.</p>}
            <ul className="sec-list">
              {data.sessions.map((s) => (
                <li key={s.sid}>
                  <div>
                    <b>{s.device}{s.current && <span className="sec-badge is-ok">Thiết bị này</span>}</b>
                    <small>IP {s.ip || "?"} · đăng nhập {when(s.at)} · hoạt động {when(s.seen)}</small>
                  </div>
                  {!s.current && (
                    <Button size="sm" variant="soft" loading={busy === s.sid} onClick={() => run(s.sid, async () => { await apiRequest("/api/account/sessions/revoke", { method: "POST", body: { sid: s.sid } }); ok("Đã đăng xuất thiết bị đó."); await load(); })}>Đăng xuất</Button>
                  )}
                </li>
              ))}
            </ul>
            <Button variant="soft" loading={busy === "others"} onClick={() => run("others", async () => { const r = await apiRequest("/api/account/sessions/revoke", { method: "POST", body: { others: true } }); if (r.token) setStoredToken(r.token); ok("Đã đăng xuất mọi thiết bị khác."); await load(); })}>
              Đăng xuất mọi thiết bị khác
            </Button>
          </div>

          {/* activity */}
          <details className="sec-block">
            <summary><h3>🕒 Hoạt động bảo mật gần đây</h3></summary>
            <ul className="sec-log">
              {data.log.length ? data.log.map((e, i) => (
                <li key={i} className={/fail|locked/.test(e.type) ? "is-bad" : ""}>
                  <b>{EVENT[e.type] || e.type}</b>
                  <small>{when(e.at)} · {e.device} · IP {e.ip || "?"}{e.detail ? ` · ${e.detail}` : ""}</small>
                </li>
              )) : <li className="ui-muted">Chưa có hoạt động.</li>}
            </ul>
          </details>

          {/* data */}
          <div className="sec-block">
            <h3>📦 Dữ liệu của bạn</h3>
            <div className="sec-row">
              <Button variant="soft" loading={busy === "export"} onClick={exportData}>⬇ Tải dữ liệu (JSON)</Button>
              <Button
                variant="danger"
                onClick={() =>
                  setAsk({
                    title: "Xóa vĩnh viễn tài khoản?",
                    danger: true,
                    cta: "Xóa tài khoản",
                    extra: <DeleteConfirm />,
                    run: async (password) => {
                      const confirm = document.getElementById("sec-del-confirm")?.value || "";
                      await apiRequest("/api/account/delete", { method: "POST", body: { password, confirm } });
                      setStoredToken("");
                      showToast("Tài khoản đã được xóa.", { type: "success" });
                      onSignedOut?.();
                    }
                  })
                }
              >
                Xóa tài khoản
              </Button>
            </div>
          </div>
        </>
      )}
      <PasswordAsk ask={ask} onClose={() => setAsk(null)} />
      {totp && (
        <TotpSetup
          setup={totp}
          onClose={() => setTotp(null)}
          onDone={(r) => {
            setTotp(null);
            ok("🛡️ Đã bật xác minh 2 bước.");
            if (r.backupCodes) setCodes(r.backupCodes);
            load();
          }}
        />
      )}
      {codes && <BackupCodes codes={codes} onClose={() => { setCodes(null); load(); }} />}
    </section>
  );
}

function DeleteConfirm() {
  return (
    <div className="sec-warn">
      <p>Xóa tài khoản, mọi tin nhắn bạn đã gửi, liên kết Google và dữ liệu bảo mật. <b>Không thể khôi phục.</b> Nên tải dữ liệu về trước.</p>
      <label htmlFor="sec-del-confirm">Gõ <b>XÓA</b> để xác nhận:</label>
      <input id="sec-del-confirm" className="ui-input" autoComplete="off" />
    </div>
  );
}
