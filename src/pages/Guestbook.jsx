import React, { useMemo, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { useSite } from "../app/SiteDataContext";
import { activity } from "../app/activity";
import { setQuery } from "../app/router";
import { usePageMeta } from "../app/meta";
import { v2 } from "../lib/media";
import { Breadcrumbs, Button, Chip, EmptyState, Field, IconButton, PageHero, ReactionBar, TiltCard, timeAgo, useConfirm } from "../ui/primitives";
import { sfx } from "../shell/audio";

const COLORS = ["sky", "lavender", "mint", "peach", "lemon", "rose"];

export default function Guestbook({ route, user, onOpenAuth }) {
  const { L, lang } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const confirm = useConfirm();
  const to = route.query.to || "";
  const filter = route.query.f || "";
  const [form, setForm] = useState({ name: user?.displayName || "", message: "", color: "sky", toStudentId: to });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  usePageMeta(L("Lưu bút", "Guestbook"), L("Để lại lời nhắn, lời chúc cho lớp 6A7.", "Leave a note or a greeting for Class 6A7."));

  React.useEffect(() => {
    setForm((f) => ({ ...f, toStudentId: to || f.toStudentId, name: f.name || user?.displayName || "" }));
  }, [to, user]);

  const list = useMemo(() => {
    const l = site.guestbook.filter((g) => (filter === "greeting" ? g.kind === "greeting" : filter === "guestbook" ? g.kind !== "greeting" : true));
    return l.slice().sort((a, b) => Number(b.pinned || 0) - Number(a.pinned || 0) || String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [site.guestbook, filter]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }));
  const submit = async (e) => {
    e.preventDefault();
    const er = {};
    if (form.name.trim().length < 2) er.name = L("Tên cần ít nhất 2 ký tự.", "Name needs at least 2 characters.");
    if (form.message.trim().length < 3) er.message = L("Lời nhắn cần ít nhất 3 ký tự.", "Message needs at least 3 characters.");
    setErrors(er);
    if (Object.keys(er).length) {
      sfx("error");
      return;
    }
    setBusy(true);
    try {
      const r = await v2("/guestbook", { method: "POST", body: { ...form, kind: form.toStudentId ? "greeting" : "guestbook" } });
      site.patchLocal("guestbook", r.doc);
      activity.bump("guestbookSigned");
      sfx("success");
      showToast(r.pending ? L("Đã gửi! Lời nhắn sẽ hiện sau khi được duyệt.", "Sent! Your note will appear after review.") : L("Cảm ơn bạn đã để lại lời nhắn 💙", "Thanks for your note 💙"), { type: "success" });
      setForm((f) => ({ ...f, message: "" }));
    } catch (err) {
      showToast(err.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const react = async (g, emoji) => {
    if (!user) return onOpenAuth("login");
    try {
      const r = await v2("/react", { method: "POST", body: { coll: "guestbook", id: g.id, emoji } });
      site.patchLocal("guestbook", { ...g, reactions: r.reactions });
      activity.bump("reactions");
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  const moderate = async (g, patch) => {
    try {
      const r = await v2(`/guestbook?id=${encodeURIComponent(g.id)}`, { method: "PATCH", body: { status: g.status, pinned: g.pinned, ...patch } });
      site.patchLocal("guestbook", r.doc);
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };
  const remove = async (g) => {
    if (!(await confirm({ title: L("Xóa lời nhắn?", "Delete note?"), text: g.message.slice(0, 120), danger: true, confirmLabel: L("Xóa", "Delete") }))) return;
    try {
      await v2(`/guestbook?id=${encodeURIComponent(g.id)}`, { method: "DELETE" });
      site.removeLocal("guestbook", g.id);
    } catch (err) {
      showToast(err.message, { type: "error" });
    }
  };

  const target = form.toStudentId ? site.studentById(form.toStudentId) : null;

  return (
    <>
      <PageHero kicker={L("Lưu bút", "Guestbook")} title={L("Gửi lại đôi dòng thương nhớ", "Leave a few warm words")} subtitle={L("Viết cho cả lớp, hoặc gửi lời chúc riêng tới một người bạn.", "Write to the whole class, or send a greeting to a friend.")} />
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Lưu bút", "Guestbook") }]} />
        <div className="gb-layout">
          <form className={`gb-form ui-card is-${form.color}`} onSubmit={submit} noValidate data-reveal="left">
            <h2 className="ui-h3">✍️ {target ? L(`Gửi lời chúc tới ${target.name}`, `A greeting for ${target.name}`) : L("Viết lưu bút", "Sign the guestbook")}</h2>
            <Field label={L("Tên của bạn", "Your name")} id="gb-name" required error={errors.name}>
              <input id="gb-name" className="ui-input" maxLength={40} value={form.name} onChange={set("name")} aria-invalid={Boolean(errors.name)} autoComplete="nickname" />
            </Field>
            {site.students.length > 0 && (
              <Field label={L("Gửi tới (không bắt buộc)", "To (optional)")} id="gb-to">
                <select id="gb-to" className="ui-input" value={form.toStudentId} onChange={set("toStudentId")}>
                  <option value="">{L("Cả lớp 6A7", "The whole class")}</option>
                  {site.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
            )}
            <Field label={L("Lời nhắn", "Message")} id="gb-msg" required error={errors.message} counter={`${form.message.length}/600`}>
              <textarea id="gb-msg" className="ui-input" rows={5} maxLength={600} value={form.message} onChange={set("message")} aria-invalid={Boolean(errors.message)} />
            </Field>
            <div className="gb-colors" role="radiogroup" aria-label={L("Màu giấy", "Paper colour")}>
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={form.color === c} aria-label={c} className={`gb-swatch is-${c}${form.color === c ? " is-on" : ""}`} onClick={() => setForm((f) => ({ ...f, color: c }))} />
              ))}
            </div>
            <Button type="submit" size="lg" icon="arrowRight" loading={busy} magnetic>{L("Gửi lời nhắn", "Send note")}</Button>
          </form>

          <div>
            <div className="ui-chips" style={{ marginBottom: 16 }}>
              <Chip active={!filter} count={site.guestbook.length} onClick={() => setQuery({ f: "" })}>{L("Tất cả", "All")}</Chip>
              <Chip active={filter === "guestbook"} icon="📖" onClick={() => setQuery({ f: "guestbook" })}>{L("Lưu bút lớp", "Class notes")}</Chip>
              <Chip active={filter === "greeting"} icon="💌" onClick={() => setQuery({ f: "greeting" })}>{L("Lời chúc", "Greetings")}</Chip>
            </div>
            {list.length ? (
              <div className="gb-wall">
                {list.map((g, i) => {
                  const toS = g.toStudentId ? site.studentById(g.toStudentId) : null;
                  return (
                    <TiltCard as="article" key={g.id} className={`gb-note is-${g.color}${g.status === "hidden" ? " is-hidden" : ""}${g.pinned ? " is-pinned" : ""}`} data-reveal="up" style={{ "--d": `${(i % 6) * 50}ms`, "--rot": `${((i * 37) % 7) - 3}deg` }}>
                      {g.pinned && <span className="gb-pin" aria-label={L("Đã ghim", "Pinned")}>📌</span>}
                      {toS && <a className="gb-to" href={`/members/${toS.id}`}>💌 {L("Gửi", "To")} {toS.nickname || toS.name}</a>}
                      <p>{g.message}</p>
                      <footer>
                        <span>— <strong>{g.name}</strong> · {timeAgo(g.createdAt, lang)}</span>
                      </footer>
                      <ReactionBar reactions={g.reactions} userId={user?.id} onReact={(e) => react(g, e)} compact={!user} />
                      {site.viewer.isStaff && (
                        <div className="gb-mod">
                          <IconButton icon="star" size={14} label={g.pinned ? L("Bỏ ghim", "Unpin") : L("Ghim", "Pin")} onClick={() => moderate(g, { pinned: !g.pinned })} className={g.pinned ? "is-on" : ""} />
                          <IconButton icon={g.status === "hidden" ? "check" : "x"} size={14} label={g.status === "hidden" ? L("Hiện", "Show") : L("Ẩn", "Hide")} onClick={() => moderate(g, { status: g.status === "hidden" ? "visible" : "hidden" })} />
                          <IconButton icon="trash" size={14} label={L("Xóa", "Delete")} onClick={() => remove(g)} />
                        </div>
                      )}
                    </TiltCard>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon="💌" title={L("Chưa có lời nhắn nào", "No notes yet")} text={L("Hãy là người đầu tiên viết lưu bút cho lớp!", "Be the first to sign the guestbook!")} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
