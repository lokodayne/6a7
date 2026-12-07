import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";
import AdminNotices from "../components/AdminNotices";
import AdminBoost from "../components/AdminBoost";
import { Button, EmptyState, Skeleton, useConfirm } from "../ui/primitives";

/* Trung tâm điều hành: live stats, running calls, announcements, channel lock / slow mode, raid clean-up.
   Refreshes itself every 10 s while open. */

const SLOW = [
  [0, "Tắt"],
  [5, "5 giây"],
  [10, "10 giây"],
  [30, "30 giây"],
  [60, "1 phút"],
  [300, "5 phút"]
];
const PURGE = [
  [10, "10 phút qua"],
  [60, "1 giờ qua"],
  [360, "6 giờ qua"],
  [1440, "24 giờ qua"]
];
const SEC_LABEL = {
  login: "đăng nhập", register: "tạo tài khoản", "login-failed": "nhập sai mật khẩu", locked: "bị khóa đăng nhập 15 phút",
  "2fa-failed": "sai mã 2 bước", "backup-code-used": "dùng mã dự phòng", "email-verified": "xác minh email",
  "email-verified-by-admin": "QTV xác minh email", "password-reset": "đặt lại mật khẩu", "password-reset-by-admin": "QTV đặt lại mật khẩu",
  "reset-requested": "yêu cầu đặt lại mật khẩu", "security-change": "đổi bảo mật", "session-revoked": "đăng xuất 1 thiết bị",
  "2fa-reset-by-admin": "QTV tắt 2 bước", "logout-all-by-admin": "QTV đăng xuất mọi thiết bị", "account-deleted": "xóa tài khoản",
  "data-export": "tải dữ liệu", "email-change-requested": "yêu cầu đổi email"
};
const since = (ms) => {
  if (!ms) return "";
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 1 ? "vừa xong" : m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`;
};

export default function AdminControl() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [ann, setAnn] = useState({ channel: "sanh-chung", text: "", everyone: true, pin: true });
  const [purge, setPurge] = useState({ channel: "sanh-chung", minutes: 10 });
  const [maint, setMaint] = useState(null);
  const [signup, setSignup] = useState(null);
  const [pushMsg, setPushMsg] = useState({ title: "", body: "" });
  const [exportCh, setExportCh] = useState("sanh-chung");
  const [sec, setSec] = useState(null);
  const loadSec = useCallback(() => apiRequest("/api/adminx/security").then((r) => setSec(r.events)).catch(() => setSec([])), []);

  const load = useCallback(async () => {
    try {
      setData(await apiRequest("/api/adminx/control"));
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    const id = window.setInterval(() => !document.hidden && load(), 10000);
    return () => window.clearInterval(id);
  }, [load]);

  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) showToast(typeof ok === "function" ? ok(r) : ok, { type: "success" });
      await load();
      return r;
    } catch (e) {
      showToast(e.message, { type: "error" });
      return null;
    } finally {
      setBusy("");
    }
  };

  const endCall = async (c) => {
    if (!c.stuck && !(await confirm({ title: `Kết thúc ${c.label}?`, text: `${c.people.length} người đang trong cuộc gọi sẽ bị ngắt.`, danger: true, confirmLabel: "Kết thúc" }))) return;
    run(`call:${c.room}`, () => apiRequest("/api/adminx/call/end", { method: "POST", body: { room: c.room } }), c.stuck ? "Đã dọn cuộc gọi bị kẹt." : "Đã kết thúc cuộc gọi.");
  };
  const setRule = (ch, patch) =>
    run(`rule:${ch.id}`, () => apiRequest("/api/adminx/rules", { method: "POST", body: { channel: ch.id, ...ch.rule, ...patch } }), (r) =>
      `${ch.label}: ${r.rule.locked ? "đã khóa (chỉ đọc)" : "đang mở"}${r.rule.slow ? ` · chế độ chậm ${r.rule.slow}s` : ""}`);
  const announce = async (e) => {
    e.preventDefault();
    if (!ann.text.trim()) return showToast("Nhập nội dung thông báo trước nhé.", { type: "error" });
    const r = await run("announce", () => apiRequest("/api/adminx/announce", { method: "POST", body: ann }), "📢 Đã đăng thông báo.");
    if (r) setAnn((a) => ({ ...a, text: "" }));
  };
  const purgeChannel = async () => {
    const ch = data.channels.find((c) => c.id === purge.channel);
    const label = PURGE.find(([m]) => m === purge.minutes)?.[1];
    if (!(await confirm({ title: `Xóa mọi tin nhắn ${label} ở ${ch?.label}?`, text: "Dùng khi kênh bị spam. Không thể hoàn tác.", danger: true, confirmLabel: "Xóa tin nhắn" }))) return;
    run("purge", () => apiRequest("/api/adminx/purge-channel", { method: "POST", body: purge }), (r) => `Đã xóa ${r.deleted} tin nhắn.`);
  };

  /* fill the editable forms once from the server */
  useEffect(() => {
    if (!data?.flags) return;
    setMaint((m) => m || { ...data.flags.maintenance });
    setSignup((x) => x || { ...data.flags.signup });
  }, [data]);

  const saveFlags = (key, body, ok) => run(key, () => apiRequest("/api/adminx/flags", { method: "POST", body }), ok);
  const toggleMaint = async () => {
    const on = !data.flags.maintenance.on;
    if (on && !(await confirm({ title: "Bật chế độ bảo trì?", text: "Mọi người (trừ admin, giáo viên, dev, staff) sẽ chỉ thấy trang bảo trì cho tới khi bạn tắt.", danger: true, confirmLabel: "Bật bảo trì" }))) return;
    saveFlags("maint", { maintenance: { on, message: maint?.message || "" } }, on ? "🛠️ Đã bật bảo trì." : "✅ Web đã mở lại cho mọi người.");
  };
  const sendPush = async (e) => {
    e.preventDefault();
    if (!pushMsg.title.trim()) return showToast("Nhập tiêu đề trước nhé.", { type: "error" });
    if (!(await confirm({ title: "Gửi thông báo tới cả lớp?", text: `“${pushMsg.title}” sẽ hiện trên điện thoại / máy tính của mọi người đã bật thông báo.`, confirmLabel: "Gửi" }))) return;
    const r = await run("push", () => apiRequest("/api/adminx/push", { method: "POST", body: { ...pushMsg, url: "/dashboard" } }), "📣 Đã gửi thông báo đẩy.");
    if (r) setPushMsg({ title: "", body: "" });
  };
  const exportCsv = async () => {
    setBusy("export");
    try {
      const r = await apiRequest(`/api/adminx/export?channel=${encodeURIComponent(exportCh)}`);
      const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: r.filename });
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      showToast(`Đã xuất ${r.count} tin nhắn.`, { type: "success" });
    } catch (e2) {
      showToast(e2.message, { type: "error" });
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    if (data && (data.me.isRoot || data.me.level >= 3) && sec === null) loadSec();
  }, [data, sec, loadSec]);

  if (err && !data) return <EmptyState icon="⚠️" title="Không mở được trung tâm điều hành" text={err} action={<Button onClick={load}>Thử lại</Button>} />;
  const st = data?.stats;
  const maxDay = Math.max(1, ...(st?.perDay || []).map((d) => d.n));
  const strong = data && (data.me.isRoot || data.me.level >= 3);

  return (
    <div className="ctl">
      <div className="acx-stats ctl-stats">
        {[
          ["👥", "Tài khoản", st?.users],
          ["🆕", "Mới 7 ngày", st?.newUsers7d],
          ["🟢", "Đang online", st?.online],
          ["💬", "Tin nhắn 24h", st?.messages24h],
          ["🙋", "Người nhắn 24h", st?.active24h],
          ["📞", "Cuộc gọi đang mở", data?.calls.length]
        ].map(([ic, label, n]) => (
          <div key={label} className="acx-stat is-static">
            <span aria-hidden="true">{ic}</span>
            <b>{data ? n ?? 0 : "–"}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>

      <div className="ctl-grid">
        <section className="ui-card ctl-card">
          <h3>📈 Tin nhắn 14 ngày qua</h3>
          {!data ? (
            <Skeleton w="100%" h={120} r={12} />
          ) : (
            <div className="ctl-bars" role="img" aria-label={`Tin nhắn mỗi ngày, cao nhất ${maxDay}`}>
              {st.perDay.map((d) => (
                <div key={d.day} className="ctl-bar" title={`${d.day.slice(8)}/${d.day.slice(5, 7)}: ${d.n} tin`}>
                  <i style={{ height: `${Math.max(3, (d.n / maxDay) * 100)}%` }} />
                  <small>{d.day.slice(8)}</small>
                </div>
              ))}
            </div>
          )}
          <h4>🏆 Nhắn nhiều nhất 7 ngày</h4>
          {!data ? <Skeleton w="70%" h={14} /> : st.top.length ? (
            <ol className="ctl-top">{st.top.map((t) => <li key={t.id}><span>{t.name}</span><b>{t.n}</b></li>)}</ol>
          ) : <p className="ui-muted">Chưa có tin nhắn.</p>}
        </section>

        <section className="ui-card ctl-card">
          <h3>📞 Cuộc gọi đang mở</h3>
          {!data ? <Skeleton w="100%" h={60} r={12} /> : data.calls.length ? (
            <ul className="ctl-calls">
              {data.calls.map((c) => (
                <li key={c.room} className={c.stuck ? "is-stuck" : ""}>
                  <div>
                    <b>{c.label}</b>
                    <small>
                      {c.stuck ? "⚠️ Bị kẹt: không còn ai trong phòng" : `${c.people.length} người: ${c.people.map((p) => `${p.name}${p.video ? " 🎥" : ""}${p.muted ? " 🔇" : ""}`).join(", ")}`}
                      {c.startedAt ? ` · ${since(c.startedAt)}` : ""}{c.by ? ` · bắt đầu bởi ${c.by}` : ""}
                    </small>
                  </div>
                  <Button size="sm" variant={c.stuck ? "soft" : "danger"} loading={busy === `call:${c.room}`} onClick={() => endCall(c)}>{c.stuck ? "🧹 Dọn" : "⛔ Kết thúc"}</Button>
                </li>
              ))}
            </ul>
          ) : <p className="ui-muted">Không có cuộc gọi nào.</p>}
        </section>

        <AdminBoost />
        <AdminNotices />

        <section className="ui-card ctl-card">
          <h3>📢 Đăng thông báo</h3>
          <form onSubmit={announce} className="ctl-form">
            <select className="ui-input" value={ann.channel} onChange={(e) => setAnn({ ...ann, channel: e.target.value })} aria-label="Kênh">
              {(data?.channels || [{ id: "sanh-chung", label: "#sảnh-chung" }]).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <textarea className="ui-input" rows={3} maxLength={1500} value={ann.text} onChange={(e) => setAnn({ ...ann, text: e.target.value })} placeholder="VD: Thứ 2 nhớ mang áo đồng phục thể dục nhé cả lớp!" aria-label="Nội dung thông báo" />
            <label className="ctl-check"><input type="checkbox" checked={ann.everyone} onChange={(e) => setAnn({ ...ann, everyone: e.target.checked })} /> Gắn @everyone và gửi thông báo đẩy cho cả lớp</label>
            <label className="ctl-check"><input type="checkbox" checked={ann.pin} onChange={(e) => setAnn({ ...ann, pin: e.target.checked })} /> Ghim lên đầu kênh</label>
            <Button type="submit" loading={busy === "announce"}>📢 Đăng</Button>
          </form>
        </section>

        <section className="ui-card ctl-card">
          <h3>🔐 Quy tắc kênh chat</h3>
          <p className="ui-muted ctl-note">Khóa = chỉ đọc. Chế độ chậm = mỗi người phải chờ giữa 2 tin. Admin, giáo viên, dev, staff và QTV chat không bị giới hạn.</p>
          {!data ? <Skeleton w="100%" h={90} r={12} /> : (
            <ul className="ctl-rules">
              {data.channels.map((c) => (
                <li key={c.id}>
                  <b>{c.label}</b>
                  <label className="ctl-check">
                    <input type="checkbox" checked={c.rule.locked} disabled={busy === `rule:${c.id}`} onChange={(e) => setRule(c, { locked: e.target.checked })} /> 🔒 Khóa
                  </label>
                  <select className="ui-input" value={c.rule.slow || 0} disabled={busy === `rule:${c.id}`} onChange={(e) => setRule(c, { slow: Number(e.target.value) })} aria-label={`Chế độ chậm ${c.label}`}>
                    {SLOW.map(([v, l]) => <option key={v} value={v}>🐢 {l}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          )}
        </section>

        {strong && (
          <section className={`ui-card ctl-card${data?.flags?.maintenance.on ? " is-danger" : ""}`}>
            <h3>🛠️ Chế độ bảo trì</h3>
            <p className="ui-muted ctl-note">Khi bật, học sinh chỉ thấy trang bảo trì. Admin, giáo viên, dev, staff vẫn dùng web bình thường.</p>
            {!data || !maint ? <Skeleton w="100%" h={70} r={12} /> : (
              <div className="ctl-form">
                <input className="ui-input" maxLength={300} value={maint.message} onChange={(e) => setMaint({ ...maint, message: e.target.value })} placeholder="Lời nhắn, VD: Đang nâng cấp, 20h mở lại nhé!" aria-label="Lời nhắn bảo trì" />
                <div className="ctl-form is-row">
                  <Button variant={data.flags.maintenance.on ? "primary" : "danger"} loading={busy === "maint"} onClick={toggleMaint}>
                    {data.flags.maintenance.on ? "✅ Tắt bảo trì, mở web" : "🛠️ Bật bảo trì"}
                  </Button>
                  {data.flags.maintenance.on && (
                    <Button variant="soft" loading={busy === "maint-msg"} onClick={() => saveFlags("maint-msg", { maintenance: { on: true, message: maint.message } }, "Đã cập nhật lời nhắn.")}>Lưu lời nhắn</Button>
                  )}
                </div>
                <small className="ui-muted">Trạng thái: <b>{data.flags.maintenance.on ? "🔴 Đang bảo trì" : "🟢 Đang mở"}</b></small>
              </div>
            )}
          </section>
        )}

        {strong && (
          <section className="ui-card ctl-card">
            <h3>📝 Đăng ký tài khoản mới</h3>
            <p className="ui-muted ctl-note">Chặn người lạ tạo tài khoản. Chế độ “cần mã mời” chỉ cho đăng ký khi nhập đúng mã bạn đưa cho lớp.</p>
            {!data || !signup ? <Skeleton w="100%" h={70} r={12} /> : (
              <div className="ctl-form">
                <select className="ui-input" value={signup.mode} onChange={(e) => setSignup({ ...signup, mode: e.target.value })} aria-label="Chế độ đăng ký">
                  <option value="open">🟢 Mở cho mọi người</option>
                  <option value="code">🔑 Cần mã mời</option>
                  <option value="closed">⛔ Đóng đăng ký</option>
                </select>
                {signup.mode === "code" && (
                  <input className="ui-input" maxLength={40} value={signup.code} onChange={(e) => setSignup({ ...signup, code: e.target.value })} placeholder="Mã mời, VD: 6a7vandon" aria-label="Mã mời" />
                )}
                <Button loading={busy === "signup"} onClick={() => saveFlags("signup", { signup }, "Đã lưu chế độ đăng ký.")}>Lưu</Button>
                <small className="ui-muted">Đang áp dụng: <b>{{ open: "mở", code: `cần mã mời (${data.flags.signup.code})`, closed: "đóng" }[data.flags.signup.mode]}</b></small>
              </div>
            )}
          </section>
        )}

        {strong && (
          <section className="ui-card ctl-card">
            <h3>📣 Thông báo đẩy cho cả lớp</h3>
            <p className="ui-muted ctl-note">Hiện thẳng trên điện thoại / máy tính của những bạn đã bật thông báo, không đăng vào chat.</p>
            <form onSubmit={sendPush} className="ctl-form">
              <input className="ui-input" maxLength={80} value={pushMsg.title} onChange={(e) => setPushMsg({ ...pushMsg, title: e.target.value })} placeholder="Tiêu đề, VD: Mai nghỉ học!" aria-label="Tiêu đề" />
              <input className="ui-input" maxLength={200} value={pushMsg.body} onChange={(e) => setPushMsg({ ...pushMsg, body: e.target.value })} placeholder="Nội dung (tùy chọn)" aria-label="Nội dung" />
              <Button type="submit" loading={busy === "push"}>📣 Gửi</Button>
            </form>
          </section>
        )}

        <section className="ui-card ctl-card">
          <h3>📤 Xuất lịch sử chat</h3>
          <p className="ui-muted ctl-note">Tải tệp CSV (mở bằng Excel / Google Sheets) gồm thời gian, người gửi và nội dung.</p>
          <div className="ctl-form is-row">
            <select className="ui-input" value={exportCh} onChange={(e) => setExportCh(e.target.value)} aria-label="Kênh cần xuất">
              {(data?.channels || [{ id: "sanh-chung", label: "#sảnh-chung" }]).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <Button variant="soft" loading={busy === "export"} onClick={exportCsv}>⬇ Tải CSV</Button>
          </div>
        </section>

        <section className="ui-card ctl-card">
          <h3>💻 Ứng dụng 6A7</h3>
          {!data ? <Skeleton w="100%" h={60} r={12} /> : data.app?.ok ? (
            <>
              <p className="ctl-note">Phiên bản <b>{data.app.version}</b> · <b>{data.app.downloads}</b> lượt tải</p>
              <ul className="ctl-top">
                {["windows", "mac", "linux", "android"].map((os) => {
                  const n = data.app.assets.filter((a) => a.os === os).reduce((t, a) => t + a.downloads, 0);
                  return <li key={os}><span>{{ windows: "🪟 Windows", mac: "🍎 macOS", linux: "🐧 Linux", android: "🤖 Android" }[os]}</span><b>{n}</b></li>;
                })}
              </ul>
            </>
          ) : <p className="ui-muted ctl-note">Bản đầu tiên đang được build trên GitHub.</p>}
          <Button variant="soft" href="/download">Mở trang tải ứng dụng</Button>
        </section>

        {strong && (
          <section className="ui-card ctl-card ctl-wide">
            <h3>🛡️ Nhật ký bảo mật <button type="button" className="tf-link" onClick={loadSec}>Làm mới</button></h3>
            <p className="ui-muted ctl-note">Đăng nhập, nhập sai mật khẩu, khóa tạm, đổi mật khẩu, bật/tắt 2 bước… của mọi tài khoản (300 sự kiện gần nhất).</p>
            {sec === null ? <Skeleton w="100%" h={80} r={12} /> : sec.length ? (
              <ul className="sec-log ctl-sec">
                {sec.slice(0, 120).map((e, i) => (
                  <li key={i} className={/fail|locked|deleted/.test(e.type) ? "is-bad" : ""}>
                    <b>{e.username ? `@${e.username}` : "—"} · {SEC_LABEL[e.type] || e.type}</b>
                    <small>{new Date(e.at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })} · {e.device}{e.ip ? ` · IP ${e.ip}` : ""}{e.detail ? ` · ${e.detail}` : ""}</small>
                  </li>
                ))}
              </ul>
            ) : <p className="ui-muted">Chưa có sự kiện.</p>}
          </section>
        )}

        {strong && (
          <section className="ui-card ctl-card is-danger">
            <h3>🧹 Dọn kênh bị spam</h3>
            <p className="ui-muted ctl-note">Xóa mọi tin nhắn trong một khoảng thời gian gần đây của một kênh.</p>
            <div className="ctl-form is-row">
              <select className="ui-input" value={purge.channel} onChange={(e) => setPurge({ ...purge, channel: e.target.value })} aria-label="Kênh cần dọn">
                {(data?.channels || []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select className="ui-input" value={purge.minutes} onChange={(e) => setPurge({ ...purge, minutes: Number(e.target.value) })} aria-label="Khoảng thời gian">
                {PURGE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <Button variant="danger" loading={busy === "purge"} onClick={purgeChannel} disabled={!data}>Xóa tin nhắn</Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
