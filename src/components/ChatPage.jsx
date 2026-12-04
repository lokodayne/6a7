import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest, formatBytes, initialsOf } from "../lib/api";
import Icon from "./Icons";
import { useCall, useSpeaking } from "./chat/useCall";
import ImageViewer, { openChatImage } from "./chat/ImageViewer";
import { LookAvatar, LookName } from "../ui/cosmetics";
import { useLook } from "../app/looks";
import { ThemeCanvas, themeTone } from "./DashTheme";
import "../styles/chat.css";

const QUICK_EMOJIS = ["😀", "😂", "🥹", "😍", "😎", "🥳", "👍", "👏", "🙌", "🔥", "❤️", "🎉", "📚", "✨", "💯", "🤔"];
const REACT_EMOJIS = ["👍", "❤️", "😂", "🎉", "🔥"];
const GROUP_GAP_MS = 5 * 60 * 1000;

const attUrl = (a) => (a ? a.url || a.dataUrl || "" : "");
/* Voice message player: shows the recorded length even when the file has no duration
   header (Chrome webm), with seek, speed and a little waveform. */
const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function VoiceNote({ src, duration = 0 }) {
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [len, setLen] = useState(duration || 0);
  const [rate, setRate] = useState(1);
  const [err, setErr] = useState(false);
  const bars = useMemo(() => {
    let h = 7;
    for (const c of String(src).slice(-24)) h = (h * 31 + c.charCodeAt(0)) % 9973;
    return Array.from({ length: 28 }, (_, i) => 25 + ((h * (i + 3) * 7919) % 70));
  }, [src]);
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) {
      document.querySelectorAll("audio.cx-vn-audio").forEach((o) => o !== a && o.pause());
      a.play().catch(() => setErr(true));
    } else a.pause();
  };
  const seek = (e) => {
    const a = ref.current;
    if (!a || !len) return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * len;
    try { a.currentTime = t; setCur(t); } catch {}
  };
  const pct = len ? Math.min(100, (cur / len) * 100) : 0;
  return (
    <div className={`cx-vn${playing ? " is-playing" : ""}${err ? " is-err" : ""}`}>
      <audio
        ref={ref}
        className="cx-vn-audio"
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCur(0); }}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setLen(d); }}
        onError={() => setErr(true)}
      />
      <button type="button" className="cx-vn-play" onClick={toggle} aria-label={playing ? "Tạm dừng" : "Phát tin nhắn thoại"}>
        {playing ? <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M8 5v14l11-7z" /></svg>}
      </button>
      <div className="cx-vn-wave" onClick={seek} role="slider" aria-label="Tua" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={Math.round(cur)} tabIndex={0}
        onKeyDown={(e) => { const a = ref.current; if (!a) return; if (e.key === "ArrowRight") a.currentTime = Math.min(len, a.currentTime + 3); if (e.key === "ArrowLeft") a.currentTime = Math.max(0, a.currentTime - 3); }}>
        {bars.map((h, i) => <i key={i} style={{ height: `${h}%` }} className={(i / bars.length) * 100 < pct ? "is-on" : ""} />)}
      </div>
      <span className="cx-vn-time">{err ? "Lỗi phát" : fmtSec(playing || cur ? cur : len)}</span>
      <button type="button" className="cx-vn-rate" onClick={() => { const n = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; setRate(n); if (ref.current) ref.current.playbackRate = n; }} aria-label="Tốc độ phát">{rate}x</button>
      {err && <a className="cx-vn-dl" href={src} download>Tải về</a>}
    </div>
  );
}

const timeOf = (iso) => {
  try {
    return new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
};
const dayKey = (iso) => String(iso || "").slice(0, 10);
const dayLabel = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Hôm nay";
  if (d.toDateString() === y.toDateString()) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });
};

function Avatar({ uid, name, color, size = 36, presence, deco = true }) {
  return <LookAvatar uid={uid} name={name} color={color} size={size} presence={presence} deco={deco} className="cx-look-av" />;
}

/* ---------------- Messages ---------------- */
const CallNotice = memo(function CallNotice({ m, live }) {
  const att = m.attachment || {};
  const start = att.event === "start";
  return (
    <div className={`cx-callnote${start ? " is-start" : " is-end"}${live ? " is-live" : ""}`}>
      <span className="cx-callnote-ico" aria-hidden="true"><Icon name={att.video ? "video" : "phone"} size={15} /></span>
      <span className="cx-callnote-text">{String(m.text || "").replace(/^📞\s*/, "")}</span>
      <time>{timeOf(m.createdAt)}</time>
      {start && live && (
        <button type="button" className="cx-btn is-sm" onClick={() => window.dispatchEvent(new CustomEvent("cx-join-call", { detail: { room: att.room, video: Boolean(att.video) } }))}>
          Tham gia
        </button>
      )}
    </div>
  );
});

/* ---------------- Message text: @mentions + links ---------------- */
const ALL_TAGS = new Set(["everyone", "all", "tatca", "moinguoi"]);
const TOKEN_RE = /(@[\p{L}\p{N}_.-]{2,32}|https?:\/\/[^\s<]+)/gu;
function RichText({ text, nameSet, myName }) {
  const parts = String(text || "").split(TOKEN_RE);
  return parts.map((p, i) => {
    if (i % 2 === 0) return p;
    if (p.startsWith("@")) {
      const n = p.slice(1).toLowerCase().replace(/[.\-]+$/, "");
      if (ALL_TAGS.has(n) || nameSet.has(n)) {
        return <span key={i} className={`cx-mention${ALL_TAGS.has(n) || n === myName ? " is-me" : ""}`}>{p}</span>;
      }
      return p;
    }
    const url = p.replace(/[),.!?]+$/, "");
    return (
      <React.Fragment key={i}>
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="cx-link">{url}</a>
        {p.slice(url.length)}
      </React.Fragment>
    );
  });
}

const jumpTo = (id) => {
  const el = document.getElementById(`msg-${id}`);
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("is-flash");
  void el.offsetWidth;
  el.classList.add("is-flash");
  return true;
};

const Message = memo(function Message({ m, grouped, myId, myName, nameSet, perms, onReact, onPin, onOpenAuthor, onReply, onEdit, onRecall, onToast }) {
  const mine = m.authorId === myId;
  const att = m.attachment;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const isMod = perms?.mods?.includes(m.authorId);
  const mentioned = !mine && (m.mentionAll || (m.mentions || []).includes(myId));

  if (m.recalled) {
    return (
      <div id={`msg-${m.id}`} className={`cx-msg is-recalled${grouped ? " is-grouped" : ""}${mine ? " is-mine" : ""}`}>
        <div className="cx-msg-gutter">
          {grouped ? <time className="cx-msg-hover-time">{timeOf(m.createdAt)}</time> : <Avatar uid={m.authorId} name={m.displayName} color={m.avatarColor} size={38} />}
        </div>
        <div className="cx-msg-body">
          {!grouped && (
            <div className="cx-msg-meta">
              <LookName uid={m.authorId} as="strong">{m.displayName || m.username}</LookName>
              <time>{timeOf(m.createdAt)}</time>
            </div>
          )}
          <p className="cx-recalled">
            {m.recalled === "mod"
              ? `🛡️ Tin nhắn đã bị quản trị viên${m.recalledBy ? ` ${m.recalledBy}` : ""} xóa`
              : mine ? "↩️ Bạn đã thu hồi một tin nhắn" : "↩️ Tin nhắn đã được thu hồi"}
          </p>
        </div>
      </div>
    );
  }

  const startEdit = () => {
    setDraft(m.text || "");
    setEditing(true);
  };
  const save = async () => {
    const t = draft.trim();
    if (t === (m.text || "").trim()) return setEditing(false);
    if (!t && !att) return onToast("Tin nhắn trống. Muốn xóa hãy bấm Thu hồi.");
    setSaving(true);
    const ok = await onEdit(m, t);
    setSaving(false);
    if (ok) setEditing(false);
  };

  return (
    <div id={`msg-${m.id}`} tabIndex={-1} className={`cx-msg${grouped && !m.replyTo ? " is-grouped" : ""}${mine ? " is-mine" : ""}${m.pending ? " is-pending" : ""}${mentioned ? " is-mention" : ""}`}>
      {m.replyTo && (
        <button type="button" className={`cx-reply-ref${m.replyTo.gone ? " is-gone" : ""}`} onClick={() => !jumpTo(m.replyTo.id) && onToast("Tin nhắn gốc đã cũ, không còn trong danh sách.")}>
          <span className="cx-reply-curve" aria-hidden="true" />
          <Avatar uid={m.replyTo.authorId} name={m.replyTo.name} size={16} deco={false} />
          <b>{m.replyTo.name}</b>
          <span>{m.replyTo.gone ? "Tin nhắn đã được thu hồi" : m.replyTo.text}</span>
        </button>
      )}
      <div className="cx-msg-row">
        <div className="cx-msg-gutter">
          {grouped && !m.replyTo ? <time className="cx-msg-hover-time">{timeOf(m.createdAt)}</time> : (
            <button type="button" className="cx-plain" onClick={() => onOpenAuthor(m.authorId)} aria-label={m.displayName}>
              <Avatar uid={m.authorId} name={m.displayName || m.username} color={m.avatarColor} size={38} />
            </button>
          )}
        </div>
        <div className="cx-msg-body">
          {(!grouped || m.replyTo) && (
            <div className="cx-msg-meta">
              <LookName uid={m.authorId} as="strong">{m.displayName || m.username}</LookName>
              {m.role === "teacher" && <span className="cx-tag">GV</span>}
              {isMod && m.role !== "teacher" && <span className="cx-tag is-mod" title="Quản trị viên chat">QTV</span>}
              <time>{timeOf(m.createdAt)}</time>
              {m.pinned && <span className="cx-pin-mark" title="Đã ghim">📌</span>}
            </div>
          )}
          {editing ? (
            <div className="cx-edit">
              <textarea
                autoFocus
                value={draft}
                maxLength={1500}
                rows={Math.min(6, Math.max(1, draft.split("\n").length))}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditing(false);
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); }
                }}
                onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
                aria-label="Sửa tin nhắn"
              />
              <small>Esc để <button type="button" onClick={() => setEditing(false)}>hủy</button> · Enter để <button type="button" onClick={save} disabled={saving}>{saving ? "đang lưu…" : "lưu"}</button></small>
            </div>
          ) : m.text ? (
            <p className="cx-msg-text">
              <RichText text={m.text} nameSet={nameSet} myName={myName} />
              {m.editedAt && <span className="cx-edited" title={`Đã sửa lúc ${timeOf(m.editedAt)}`}> (đã sửa)</span>}
            </p>
          ) : null}
          {att?.kind === "image" && (
            <button type="button" className="cx-att-img" onClick={() => openChatImage(attUrl(att), att.name)} aria-label="Xem ảnh">
              <img src={attUrl(att)} alt={att.name} loading="lazy" decoding="async" />
            </button>
          )}
          {att?.kind === "audio" && <VoiceNote src={attUrl(att)} duration={att.durationSec} />}
          {att?.kind === "file" && (
            <a href={attUrl(att)} download={att.name} className="cx-att-file">
              <Icon name="fileText" size={18} />
              <span>{att.name}</span>
              <small>{formatBytes(att.size)}</small>
            </a>
          )}
          {m.reactions && Object.keys(m.reactions).length > 0 && (
            <div className="cx-reacts">
              {Object.entries(m.reactions).map(([em, users]) => (
                <button key={em} type="button" className={`cx-react${users.includes(myId) ? " is-mine" : ""}`} onClick={() => onReact(m.id, em)}>
                  {em} <b>{users.length}</b>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {!m.pending && !editing && (
        <div className="cx-msg-tools" role="toolbar" aria-label="Thao tác tin nhắn">
          {REACT_EMOJIS.map((em) => (
            <button key={em} type="button" onClick={() => onReact(m.id, em)} title={`Thả ${em}`}>{em}</button>
          ))}
          <span className="cx-tools-sep" aria-hidden="true" />
          <button type="button" onClick={() => onReply(m)} title="Trả lời">↩️</button>
          {mine && <button type="button" onClick={startEdit} title="Sửa tin nhắn">✏️</button>}
          <button type="button" onClick={() => onPin(m.id)} title={m.pinned ? "Bỏ ghim" : "Ghim"}>📌</button>
          {m.text && <button type="button" onClick={() => navigator.clipboard?.writeText(m.text).then(() => onToast("Đã sao chép"))} title="Sao chép">📋</button>}
          {(mine || perms?.canModerate) && (
            <button type="button" className="is-danger" onClick={() => onRecall(m)} title={mine ? "Thu hồi" : "Xóa (quản trị viên)"}>🗑️</button>
          )}
        </div>
      )}
    </div>
  );
});

function MessageSkeleton() {
  return (
    <div className="cx-messages cx-msg-skel" aria-busy="true" aria-label="Đang tải tin nhắn">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="cx-skel-row">
          <span className="sk sk-av" />
          <div>
            <span className="sk sk-line" style={{ width: `${14 + ((i * 7) % 12)}%` }} />
            <span className="sk sk-line" style={{ width: `${35 + ((i * 29) % 50)}%` }} />
            {i % 3 === 1 && <span className="sk sk-line" style={{ width: "28%" }} />}
          </div>
        </div>
      ))}
    </div>
  );
}

const MessageList = memo(function MessageList({ messages, myId, channelKey, emptyText, callCounts = {}, loading = false, ...msgProps }) {
  const scroller = useRef(null);
  const nearBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);
  const prevCount = useRef(0);

  const toBottom = useCallback((smooth) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setUnseen(0);
  }, []);

  useLayoutEffect(() => {
    prevCount.current = 0;
    nearBottom.current = true;
    toBottom(false);
  }, [channelKey, toBottom]);

  useLayoutEffect(() => {
    const added = messages.length - prevCount.current;
    prevCount.current = messages.length;
    if (added <= 0) return;
    const last = messages[messages.length - 1];
    if (nearBottom.current || (last && last.authorId === myId)) toBottom(false);
    else setUnseen((n) => n + added);
  }, [messages, myId, toBottom]);

  const onScroll = () => {
    const el = scroller.current;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom.current && unseen) setUnseen(0);
  };

  const rows = [];
  let prev = null;
  for (const m of messages) {
    if (!prev || dayKey(prev.createdAt) !== dayKey(m.createdAt)) {
      rows.push(<div key={`d-${dayKey(m.createdAt)}`} className="cx-day"><span>{dayLabel(m.createdAt)}</span></div>);
      prev = null;
    }
    if (m.attachment?.kind === "call") {
      const isLatestStart = m.attachment.event === "start" && !messages.some((x) => x.attachment?.kind === "call" && x.attachment.room === m.attachment.room && Date.parse(x.createdAt) > Date.parse(m.createdAt));
      rows.push(<CallNotice key={m.id} m={m} live={isLatestStart && (callCounts[m.attachment.room] || 0) > 0} />);
      prev = null;
      continue;
    }
    const grouped = Boolean(prev && prev.authorId === m.authorId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < GROUP_GAP_MS);
    rows.push(<Message key={m.id} m={m} grouped={grouped} myId={myId} {...msgProps} />);
    prev = m;
  }

  return (
    <div className="cx-scroll-wrap">
      {loading && messages.length === 0 ? <MessageSkeleton /> : null}
      <div className="cx-messages" ref={scroller} onScroll={onScroll} aria-live="polite" hidden={loading && messages.length === 0}>
        {messages.length === 0 ? (
          <div className="cx-empty">
            <span aria-hidden="true">👋</span>
            <p>{emptyText}</p>
          </div>
        ) : rows}
      </div>
      {unseen > 0 && (
        <button type="button" className="cx-new-pill" onClick={() => toBottom(true)}>
          ↓ {unseen} tin nhắn mới
        </button>
      )}
    </div>
  );
});

/* ---------------- Composer (own state: typing never re-renders the list) ---------------- */
const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const SPECIAL_TAGS = [
  { id: "@everyone", username: "everyone", displayName: "Nhắc tất cả mọi người", special: true },
  { id: "@all", username: "all", displayName: "Nhắc tất cả (giống @everyone)", special: true }
];

const Composer = memo(function Composer({ placeholder, onSend, onToast, onTyping, replyTo, onCancelReply, mentionables = [], mutedUntil = 0, locked = false, slow = 0 }) {
  const [mq, setMq] = useState(null); /* { q, start } while typing "@..." */
  const [mIdx, setMIdx] = useState(0);
  const [text, setText] = useState("");
  const [att, setAtt] = useState(null);
  const [emoji, setEmoji] = useState(false);
  const [rec, setRec] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const fileRef = useRef(null);
  const taRef = useRef(null);
  const recRef = useRef({ recorder: null, chunks: [], cancel: false, start: 0, timer: 0 });
  const replyRef = useRef(replyTo);
  replyRef.current = replyTo;

  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = `${Math.min(160, ta.scrollHeight)}px`;
  }, [text]);

  const pickFile = (file) => {
    if (!file) return;
    if (file.size > 2.2 * 1024 * 1024) return onToast("Tệp tối đa 2.2 MB.");
    const r = new FileReader();
    r.onload = () => {
      const mime = file.type || "application/octet-stream";
      const kind = mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file";
      setAtt({ kind, name: file.name || "anh.png", mime, size: file.size, dataUrl: String(r.result || "") });
    };
    r.readAsDataURL(file);
  };

  /* Tell others "đang soạn tin": at most once every 2.5 s while typing, and stop when cleared */
  const typingRef = useRef(0);
  const detectMention = (v, caret) => {
    const before = v.slice(0, caret);
    const hit = /(^|\s)@([\p{L}\p{N}_.-]{0,32})$/u.exec(before);
    if (hit) {
      setMq({ q: hit[2], start: before.length - hit[2].length - 1 });
      setMIdx(0);
    } else setMq(null);
  };
  const suggestions = useMemo(() => {
    if (!mq) return [];
    const q = fold(mq.q);
    const people = mentionables.filter((u) => !q || fold(u.username).includes(q) || fold(u.displayName).includes(q)).slice(0, 7);
    const sp = SPECIAL_TAGS.filter((t) => !q || t.username.startsWith(q));
    return q ? [...people, ...sp] : [...sp, ...people];
  }, [mq, mentionables]);
  const pickMention = (u) => {
    const ta = taRef.current;
    const caret = ta ? ta.selectionStart : text.length;
    const next = `${text.slice(0, mq.start)}@${u.username} ${text.slice(caret)}`;
    setText(next);
    setMq(null);
    const pos = mq.start + u.username.length + 2;
    requestAnimationFrame(() => { ta?.focus(); ta?.setSelectionRange(pos, pos); });
  };

  useEffect(() => {
    if (replyTo) taRef.current?.focus();
  }, [replyTo]);

  const changeText = (v, caret) => {
    setText(v);
    detectMention(v, caret ?? v.length);
    if (!onTyping) return;
    if (!v.trim()) {
      if (typingRef.current) onTyping(false);
      typingRef.current = 0;
      return;
    }
    if (Date.now() - typingRef.current > 2500) {
      typingRef.current = Date.now();
      onTyping(true);
    }
  };

  const submit = (e) => {
    e?.preventDefault();
    if (!text.trim() && !att) return;
    typingRef.current = 0;
    onSend({ text: text.trim(), attachment: att, replyTo });
    onCancelReply?.();
    setMq(null);
    setText("");
    setAtt(null);
    setEmoji(false);
    if (fileRef.current) fileRef.current.value = "";
    taRef.current?.focus();
  };

  const startRec = async () => {
    if (!window.isSecureContext) return onToast("Ghi âm cần HTTPS.");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return onToast("Trình duyệt không hỗ trợ ghi âm. Hãy cập nhật trình duyệt nhé.");
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      const n = err && err.name;
      return onToast(
        n === "NotAllowedError" || n === "SecurityError" ? "Bạn đã chặn micro. Bấm biểu tượng 🔒 cạnh địa chỉ web để cho phép micro nhé."
          : n === "NotFoundError" ? "Không tìm thấy micro trên máy."
            : n === "NotReadableError" ? "Micro đang bị ứng dụng khác dùng."
              : "Không thể truy cập micro."
      );
    }
    try {
      const r = recRef.current;
      /* mp4/aac plays everywhere (incl. iPhone); fall back to webm/opus on browsers that can't record it */
      const type = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
      const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
      Object.assign(r, { recorder, chunks: [], cancel: false, start: Date.now() });
      recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) r.chunks.push(ev.data); };
      recorder.onerror = () => { onToast("Ghi âm bị lỗi, thử lại nhé."); r.cancel = true; };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(r.timer);
        setRec(false);
        if (r.cancel || !r.chunks.length) return;
        const dur = Math.max(1, Math.round((Date.now() - r.start) / 1000));
        if (dur < 1) return;
        const mime = String(recorder.mimeType || r.chunks[0].type || type || "audio/webm").split(";")[0] || "audio/webm";
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(r.chunks, { type: mime });
        if (blob.size > 2.2 * 1024 * 1024) return onToast("Ghi âm quá dài (tối đa ~2 MB).");
        const fr = new FileReader();
        fr.onload = () => {
          const raw = String(fr.result || "");
          const dataUrl = `data:${mime};base64,${raw.slice(raw.indexOf(",") + 1)}`;
          onSend({ text: "", attachment: { kind: "audio", name: `ghi-am-${dur}s.${ext}`, mime, size: blob.size, durationSec: dur, dataUrl }, replyTo: replyRef.current });
          onCancelReply?.();
        };
        fr.readAsDataURL(blob);
      };
      recorder.start(1000);
      setRec(true);
      setRecSec(0);
      r.timer = window.setInterval(() => {
        const sec = Math.floor((Date.now() - r.start) / 1000);
        setRecSec(sec);
        if (sec >= 300 && r.recorder?.state === "recording") r.recorder.stop();
      }, 500);
      navigator.vibrate?.(30);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      onToast("Trình duyệt không ghi âm được, thử Chrome hoặc Safari mới nhất nhé.");
    }
  };
  const stopRec = (cancel) => {
    const r = recRef.current;
    r.cancel = cancel;
    if (r.recorder && r.recorder.state !== "inactive") {
      try { r.recorder.requestData?.(); } catch {}
      r.recorder.stop();
    }
  };
  useEffect(() => () => stopRec(true), []);

  return (
    <div className="cx-composer-wrap">
      {replyTo && (
        <div className="cx-replying">
          <span>↩️ Đang trả lời <b>{replyTo.displayName || replyTo.username}</b></span>
          <em>{(replyTo.text || (replyTo.attachment ? "[tệp đính kèm]" : "")).slice(0, 90)}</em>
          <button type="button" className="cx-icon-btn" onClick={onCancelReply} aria-label="Hủy trả lời"><Icon name="x" size={14} /></button>
        </div>
      )}
      {mq && suggestions.length > 0 && (
        <div className="cx-mention-pop" role="listbox" aria-label="Nhắc tên">
          <p>Nhắc tên{mq.q ? ` · “${mq.q}”` : ""}</p>
          {suggestions.map((u, i) => (
            <button
              key={u.id}
              type="button"
              role="option"
              aria-selected={i === mIdx}
              className={i === mIdx ? "is-on" : ""}
              onMouseEnter={() => setMIdx(i)}
              onMouseDown={(e) => { e.preventDefault(); pickMention(u); }}
            >
              {u.special ? <span className="cx-mention-all" aria-hidden="true">📣</span> : <Avatar uid={u.id} name={u.displayName} color={u.avatarColor} size={24} deco={false} />}
              <b>{u.special ? `@${u.username}` : u.displayName}</b>
              <small>{u.special ? u.displayName : `@${u.username}`}</small>
            </button>
          ))}
        </div>
      )}
      {att && (
        <div className="cx-att-preview">
          {att.kind === "image" ? <img src={att.dataUrl} alt="" /> : <Icon name="fileText" size={18} />}
          <span>{att.name}</span>
          <small>{formatBytes(att.size)}</small>
          <button type="button" className="cx-icon-btn" onClick={() => setAtt(null)} aria-label="Bỏ tệp"><Icon name="x" size={14} /></button>
        </div>
      )}
      {emoji && (
        <div className="cx-emoji-pop" role="dialog" aria-label="Chọn emoji">
          {QUICK_EMOJIS.map((em) => (
            <button key={em} type="button" onClick={() => { changeText(text + em, (text + em).length); taRef.current?.focus(); }}>{em}</button>
          ))}
        </div>
      )}
      {slow > 0 && !locked && mutedUntil <= Date.now() && <p className="cx-slow-note">🐢 Kênh đang bật chế độ chậm: mỗi {slow >= 60 ? `${slow / 60} phút` : `${slow} giây`} được gửi 1 tin.</p>}
      {mutedUntil > Date.now() ? (
        <div className="cx-composer is-muted">
          🔇 Bạn đang bị quản trị viên cấm chat đến {new Date(mutedUntil).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}
        </div>
      ) : locked ? (
        <div className="cx-composer is-muted">🔒 Kênh này đang được quản trị viên khóa, tạm thời chỉ đọc.</div>
      ) : rec ? (
        <div className="cx-composer is-rec">
          <span className="cx-rec-dot" aria-hidden="true" />
          <span>Đang ghi âm</span>
          <b>{`${String(Math.floor(recSec / 60)).padStart(2, "0")}:${String(recSec % 60).padStart(2, "0")}`}</b>
          <span className="cx-grow" />
          <button type="button" className="cx-btn is-ghost" onClick={() => stopRec(true)}>Hủy</button>
          <button type="button" className="cx-btn" onClick={() => stopRec(false)}>Gửi</button>
        </div>
      ) : (
        <form className="cx-composer" onSubmit={submit} autoComplete="off">
          <input ref={fileRef} type="file" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
          <button type="button" className="cx-icon-btn" title="Đính kèm" onClick={() => fileRef.current?.click()}><Icon name="plus" size={18} /></button>
          <textarea
            ref={taRef}
            rows={1}
            value={text}
            maxLength={1500}
            placeholder={placeholder}
            onChange={(e) => changeText(e.target.value, e.target.selectionStart)}
            onClick={(e) => detectMention(text, e.currentTarget.selectionStart)}
            onBlur={() => setTimeout(() => setMq(null), 120)}
            onKeyDown={(e) => {
              if (mq && suggestions.length) {
                if (e.key === "ArrowDown") { e.preventDefault(); return setMIdx((i) => (i + 1) % suggestions.length); }
                if (e.key === "ArrowUp") { e.preventDefault(); return setMIdx((i) => (i - 1 + suggestions.length) % suggestions.length); }
                if ((e.key === "Enter" || e.key === "Tab") && !e.nativeEvent.isComposing) { e.preventDefault(); return pickMention(suggestions[mIdx]); }
                if (e.key === "Escape") { e.preventDefault(); return setMq(null); }
              }
              if (e.key === "Escape" && replyTo) { e.preventDefault(); return onCancelReply?.(); }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
            }}
            onPaste={(e) => {
              const f = [...(e.clipboardData?.files || [])][0];
              if (f) {
                e.preventDefault();
                pickFile(f);
              }
            }}
            aria-label="Nội dung tin nhắn"
          />
          <button type="button" className={`cx-icon-btn${emoji ? " is-on" : ""}`} title="Emoji" onClick={() => setEmoji((v) => !v)}>😊</button>
          <button type="button" className="cx-icon-btn" title="Ghi âm" onClick={startRec}>🎙️</button>
          <button type="submit" className="cx-send" disabled={!text.trim() && !att} aria-label="Gửi"><Icon name="arrowRight" size={18} /></button>
        </form>
      )}
      <p className="cx-hint">Enter để gửi · Shift + Enter xuống dòng · gõ @ để nhắc tên · dán ảnh trực tiếp</p>
    </div>
  );
});

/* ---------------- Bad-word list editor (admin / teachers) ---------------- */
function BadWordsModal({ onClose, onToast }) {
  const [words, setWords] = useState(null);
  const [defaults, setDefaults] = useState([]);
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    apiRequest("/api/chat/badwords").then((r) => { setWords(r.words); setDefaults(r.defaults || []); }).catch((e) => { onToast(e.message); onClose(); });
  }, [onClose, onToast]);
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const add = (e) => {
    e.preventDefault();
    const fresh = input.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2 && !words.includes(w));
    if (!fresh.length) return setInput("");
    setWords((w) => [...fresh, ...w]);
    setInput("");
    setDirty(true);
  };
  const remove = (w) => { setWords((l) => l.filter((x) => x !== w)); setDirty(true); };
  const save = async (reset) => {
    if (reset && !window.confirm("Khôi phục danh sách từ cấm mặc định? Các từ bạn tự thêm sẽ mất.")) return;
    setSaving(true);
    try {
      const r = await apiRequest("/api/chat/badwords", { method: "POST", body: reset ? { reset: true } : { words } });
      setWords(r.words);
      setDirty(false);
      onToast(reset ? "Đã khôi phục danh sách mặc định." : `Đã lưu ${r.words.length} từ cấm ✅`);
    } catch (err) { onToast(err.message); }
    setSaving(false);
  };
  const shown = (words || []).filter((w) => !q || w.includes(q.toLowerCase()));
  return (
    <div className="cx-modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cx-modal cx-bw" role="dialog" aria-label="Danh sách từ cấm">
        <header>
          <div>
            <h3>🚫 Danh sách từ cấm</h3>
            <p>Tin nhắn chứa các từ này sẽ tự động bị che thành <b>****</b>. Bắt được cả kiểu viết lách như “d.u.m.e”, “duuume”, “D U M E”.</p>
          </div>
          <button type="button" className="cx-icon-btn" onClick={onClose} aria-label="Đóng"><Icon name="x" size={16} /></button>
        </header>
        {!words ? <p className="cx-bw-empty">Đang tải…</p> : (
          <>
            <form className="cx-bw-add" onSubmit={add}>
              <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Thêm từ (nhiều từ cách nhau bằng dấu phẩy)" maxLength={400} autoFocus />
              <button type="submit" className="cx-btn is-sm" disabled={!input.trim()}>Thêm</button>
            </form>
            <div className="cx-bw-bar">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Tìm trong danh sách" />
              <small>{words.length} từ{dirty ? " · chưa lưu" : ""}</small>
            </div>
            <div className="cx-bw-list">
              {shown.map((w) => (
                <span key={w} className={`cx-bw-chip${defaults.includes(w) ? "" : " is-custom"}`}>
                  {w}
                  <button type="button" onClick={() => remove(w)} aria-label={`Bỏ ${w}`}>×</button>
                </span>
              ))}
              {!shown.length && <p className="cx-bw-empty">Không có từ nào.</p>}
            </div>
            <footer>
              <button type="button" className="cx-btn is-sm is-ghost" onClick={() => save(true)} disabled={saving}>Khôi phục mặc định</button>
              <span className="cx-grow" />
              <button type="button" className="cx-btn is-sm is-ghost" onClick={onClose}>Đóng</button>
              <button type="button" className="cx-btn is-sm" onClick={() => save(false)} disabled={saving || !dirty}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- "Ai đó đang soạn tin…" ---------------- */
function TypingIndicator({ names }) {
  if (!names.length) return <div className="cx-typing" aria-hidden="true" />;
  const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} và ${names[1]}` : `${names[0]} và ${names.length - 1} người khác`;
  return (
    <div className="cx-typing is-on" role="status" aria-live="polite">
      <span className="cx-typing-dots" aria-hidden="true"><i /><i /><i /></span>
      <span><strong>{who}</strong> đang soạn tin…</span>
    </div>
  );
}

/* ---------------- Call stage ---------------- */
const MediaTile = memo(function MediaTile({ stream, name, color, isLocal, showVideo, muted, state, big }) {
  const ref = useRef(null);
  const speaking = useSpeaking(isLocal ? null : stream);
  const localSpeaking = useSpeaking(isLocal && !muted ? stream : null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.srcObject !== stream) el.srcObject = stream || null;
    if (el && stream) el.play?.().catch(() => {});
  }, [stream]);
  const talking = isLocal ? localSpeaking : speaking;
  return (
    <div className={`cx-tile${talking ? " is-speaking" : ""}${big ? " is-big" : ""}`}>
      {/* One element, always mounted: switching video on/off never restarts the audio */}
      <video ref={ref} autoPlay playsInline muted={isLocal} className={showVideo ? "" : "is-hidden"} />
      {!showVideo && (
        <div className="cx-tile-face">
          <Avatar name={name} color={color} size={big ? 96 : 72} />
        </div>
      )}
      <div className="cx-tile-label">
        {muted && <span title="Tắt mic">🔇</span>}
        <span>{name}</span>
        {state && state !== "connected" && <em>{state === "failed" ? "mất kết nối" : "đang kết nối…"}</em>}
      </div>
    </div>
  );
});

function CallStage({ call, user, roomLabel, onMinimize }) {
  const others = call.participants.filter((p) => p.peerId !== call.myPeerId);
  const count = others.length + 1;
  return (
    <section className="cx-stage" aria-label="Cuộc gọi">
      <header className="cx-stage-head">
        <div>
          <span className={`cx-live-dot${call.phase === "live" ? " is-live" : ""}`} aria-hidden="true" />
          <strong>{roomLabel}</strong>
          <small>{call.phase === "live" ? `${count} người · đã kết nối` : "Đang kết nối…"}</small>
        </div>
        <button type="button" className="cx-btn is-ghost" onClick={onMinimize}>Thu gọn</button>
      </header>
      <div className={`cx-grid n-${Math.min(count, 6)}`}>
        <MediaTile
          stream={call.localStream}
          name={`${user.displayName} (Bạn)`}
          color={user.avatarColor}
          isLocal
          showVideo={call.videoOn}
          muted={call.muted}
          big={count === 1}
        />
        {others.map((p) => {
          const r = call.remote[p.peerId];
          return (
            <MediaTile
              key={p.peerId}
              stream={r?.stream || null}
              name={p.displayName || p.username}
              color={p.avatarColor}
              showVideo={Boolean(p.video && r?.stream?.getVideoTracks().length)}
              muted={p.muted}
              state={r?.state || "new"}
            />
          );
        })}
      </div>
      <div className="cx-stage-controls">
        <button type="button" className={`cx-round${call.muted ? " is-off" : ""}`} onClick={call.toggleMute} title={call.muted ? "Bật mic" : "Tắt mic"}>
          {call.muted ? "🔇" : "🎙️"}
        </button>
        <button type="button" className={`cx-round${call.videoOn ? "" : " is-off"}`} onClick={call.toggleVideo} title={call.videoOn ? "Tắt camera" : "Bật camera"}>
          <Icon name="video" size={20} />
        </button>
        <button type="button" className={`cx-round${call.sharing ? " is-on" : ""}`} onClick={call.toggleShare} title="Chia sẻ màn hình">
          <Icon name="maximize" size={20} />
        </button>
        <button type="button" className="cx-round is-danger" onClick={call.leave} title="Rời cuộc gọi">
          <Icon name="phone" size={20} />
        </button>
      </div>
    </section>
  );
}

/* ---------------- Page ---------------- */
export default function ChatPage({
  user,
  channels,
  activeChannel,
  onSelectChannel,
  messages,
  members,
  friendsData,
  groups,
  callCounts,
  typing = [],
  chatPerms = null,
  loading = false,
  pendingCall = "",
  onClearPendingCall,
  onRefresh,
  onNavigate,
  onOpenAuth,
  onOpenProfile,
  pwa = false
}) {
  const { showToast } = useToast();
  const toast = useCallback((m) => showToast(m), [showToast]);
  const call = useCall({ user, onError: toast });
  const myLook = useLook(user && user.id);
  const [themeOff, setThemeOff] = useState(() => localStorage.getItem("6a7_chat_theme_off") === "1");
  const chatTheme = !themeOff && myLook.theme ? myLook.theme : "";

  const [tab, setTab] = useState("server");
  const [drawer, setDrawer] = useState(false);
  const [showMembers, setShowMembers] = useState(() => window.innerWidth > 1180);
  const [stageOpen, setStageOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState([]);
  const [reactOver, setReactOver] = useState({}); /* messageId -> reactions shown before the server confirms */
  const [friendName, setFriendName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupMembers, setGroupMembers] = useState("");
  const [invite, setInvite] = useState("");
  const [ignoredCalls, setIgnoredCalls] = useState({});
  const [replyTo, setReplyTo] = useState(null);
  const [modMenu, setModMenu] = useState("");
  const [badWordsOpen, setBadWordsOpen] = useState(false);
  const closeBadWords = useCallback(() => setBadWordsOpen(false), []);
  const perms = chatPerms || { canModerate: false, canManageMods: false, isMod: false, mods: [], mutes: {}, myMuteUntil: 0 };

  useEffect(() => {
    document.body.classList.add("cx-body");
    return () => document.body.classList.remove("cx-body");
  }, []);
  useEffect(() => {
    setPending([]);
    setReplyTo(null);
  }, [activeChannel]);
  useEffect(() => {
    if (!call.inCall) setStageOpen(false);
  }, [call.inCall]);

  const friends = friendsData?.friends || [];
  const incoming = friendsData?.incoming || [];
  const outgoing = friendsData?.outgoing || [];
  const textChannels = channels.filter((c) => c.type === "text");
  const voiceChannels = channels.filter((c) => c.type !== "text");
  const activeGroup = activeChannel.startsWith("grp:") ? groups.find((g) => g.channelId === activeChannel) : null;
  const activeDm = activeChannel.startsWith("dm:") ? friends.find((f) => f.dmChannel === activeChannel) : null;
  const activeServerCh = textChannels.find((c) => c.id === activeChannel);

  let heading = activeServerCh ? activeServerCh.name : "sảnh-chung";
  let icon = "#";
  let subtitle = activeServerCh ? activeServerCh.topic : "";
  if (activeDm) {
    icon = "@";
    heading = activeDm.user.displayName;
    subtitle = `Tin nhắn riêng với @${activeDm.user.username}`;
  } else if (activeGroup) {
    icon = "👥";
    heading = activeGroup.name;
    subtitle = `Nhóm riêng · ${activeGroup.members.length} thành viên`;
  }
  const callTarget = activeChannel.startsWith("dm:") || activeChannel.startsWith("grp:") ? activeChannel : "phong-thoai";
  const roomLabel = (channels.find((c) => c.id === call.room) || {}).name || (call.room.startsWith("dm:") ? "Gọi riêng" : call.room.startsWith("grp:") ? "Gọi nhóm" : call.room);

  /* Optimistic messages: shown instantly, replaced when the server copy arrives */
  const visible = useMemo(() => {
    const ids = new Set(messages.map((m) => m.id));
    const extra = pending.filter((p) => !ids.has(p.serverId));
    let list = extra.length ? [...messages, ...extra] : messages;
    if (Object.keys(reactOver).length) list = list.map((m) => (reactOver[m.id] ? { ...m, reactions: reactOver[m.id] } : m));
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((m) => (m.text || "").toLowerCase().includes(q) || (m.username || "").toLowerCase().includes(q) || (m.displayName || "").toLowerCase().includes(q));
    }
    return list;
  }, [messages, pending, search, reactOver]);
  const pinned = useMemo(() => messages.filter((m) => m.pinned), [messages]);
  const sideMembers = activeGroup ? activeGroup.members : members;
  const online = sideMembers.filter((m) => m.presence === "online" || m.presence === "idle" || m.presence === "dnd");
  const offline = sideMembers.filter((m) => !online.includes(m));

  const channelRef = useRef(activeChannel);
  channelRef.current = activeChannel;

  const send = useCallback(
    async ({ text, attachment, replyTo: reply }) => {
      const tempId = `tmp-${Date.now()}`;
      const ch = channelRef.current;
      const temp = {
        id: tempId,
        pending: true,
        channel: ch,
        authorId: user.id,
        username: user.username,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
        role: user.role,
        text,
        attachment: attachment ? { ...attachment, url: attachment.dataUrl } : null,
        reactions: {},
        replyTo: reply ? { id: reply.id, authorId: reply.authorId, name: reply.displayName || reply.username, text: (reply.text || "[tệp đính kèm]").slice(0, 140) } : undefined,
        createdAt: new Date().toISOString()
      };
      setPending((p) => [...p, temp]);
      try {
        const res = await apiRequest("/api/messages", { method: "POST", body: { channel: ch, text, attachment, replyTo: reply ? reply.id : "" } });
        /* delivered: show it as sent right away; the list refresh replaces it */
        setPending((p) => p.map((x) => (x.id === tempId ? { ...x, ...res.message, id: tempId, pending: false, serverId: res.message.id } : x)));
        if (res.message.censored) toast("Tin nhắn có từ ngữ không phù hợp nên đã bị che ****");
        onRefresh();
      } catch (err) {
        setPending((p) => p.filter((x) => x.id !== tempId));
        toast(err.message);
      }
    },
    [user, onRefresh, toast]
  );
  /* drop optimistic copies once the server list contains them */
  useEffect(() => {
    if (!pending.length) return;
    const ids = new Set(messages.map((m) => m.id));
    if (pending.some((p) => p.serverId && ids.has(p.serverId))) setPending((p) => p.filter((x) => !(x.serverId && ids.has(x.serverId))));
  }, [messages, pending]);

  const reportTyping = useCallback((on) => {
    apiRequest("/api/chat/typing", { method: "POST", body: { channel: channelRef.current, stop: !on } }).catch(() => {});
  }, []);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  /* server copy arrived: drop the local reaction overrides */
  useEffect(() => setReactOver((o) => (Object.keys(o).length ? {} : o)), [messages]);
  const react = useCallback(
    async (messageId, emoji) => {
      const uid = user?.id;
      setReactOver((o) => {
        const base = o[messageId] || messagesRef.current.find((m) => m.id === messageId)?.reactions || {};
        const next = { ...base };
        const list = next[emoji] || [];
        next[emoji] = list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid];
        if (!next[emoji].length) delete next[emoji];
        return { ...o, [messageId]: next };
      });
      try {
        await apiRequest("/api/messages/react", { method: "POST", body: { messageId, emoji } });
        onRefresh();
      } catch {
        setReactOver((o) => {
          const n = { ...o };
          delete n[messageId];
          return n;
        });
      }
    },
    [onRefresh, user?.id]
  );
  const pin = useCallback(
    async (messageId) => {
      try {
        await apiRequest("/api/messages/pin", { method: "POST", body: { messageId } });
        onRefresh();
      } catch {}
    },
    [onRefresh]
  );
  const editMsg = useCallback(
    async (m, text) => {
      try {
        const r = await apiRequest("/api/messages/edit", { method: "POST", body: { channel: channelRef.current, messageId: m.id, text } });
        if (r.censored) toast("Tin nhắn có từ ngữ không phù hợp nên đã bị che ****");
        await onRefresh();
        return true;
      } catch (err) {
        toast(err.message);
        return false;
      }
    },
    [onRefresh, toast]
  );
  const recallMsg = useCallback(
    async (m) => {
      const mine = m.authorId === user?.id;
      const ok = window.confirm(mine ? "Thu hồi tin nhắn này? Mọi người sẽ không xem được nội dung nữa." : `Xóa tin nhắn của ${m.displayName || m.username}? (quyền quản trị viên)`);
      if (!ok) return;
      try {
        await apiRequest("/api/messages/recall", { method: "POST", body: { channel: channelRef.current, messageId: m.id } });
        toast(mine ? "Đã thu hồi tin nhắn." : "Đã xóa tin nhắn.");
        onRefresh();
      } catch (err) {
        toast(err.message);
      }
    },
    [user?.id, onRefresh, toast]
  );
  const setMod = async (m, on) => {
    setModMenu("");
    try {
      await apiRequest("/api/chat/mods", { method: "POST", body: { userId: m.id, on } });
      toast(on ? `${m.displayName} đã là quản trị viên chat 🛡️` : `Đã bỏ quyền quản trị của ${m.displayName}.`);
      onRefresh();
    } catch (err) { toast(err.message); }
  };
  const mute = async (m, minutes) => {
    setModMenu("");
    try {
      await apiRequest("/api/chat/mute", { method: "POST", body: { userId: m.id, minutes } });
      toast(minutes ? `Đã cấm chat ${m.displayName}.` : `Đã bỏ cấm chat ${m.displayName}.`);
      onRefresh();
    } catch (err) { toast(err.message); }
  };
  const nameSet = useMemo(() => new Set(members.map((u) => String(u.username || "").toLowerCase())), [members]);
  const mentionables = useMemo(() => {
    const base = activeGroup ? activeGroup.members : activeDm ? [activeDm.user] : members;
    return base.filter((u) => u.id !== user?.id);
  }, [activeGroup, activeDm, members, user?.id]);
  const myName = String(user?.username || "").toLowerCase();

  const cancelReply = useCallback(() => setReplyTo(null), []);
  const memberRow = (m, off) => {
    const modOf = perms.mods.includes(m.id);
    const mutedTill = perms.mutes?.[m.id]?.until || 0;
    const protectedUser = m.isAdmin || m.role === "teacher";
    const canAct = m.id !== user?.id && (perms.canManageMods || (perms.isMod && !protectedUser));
    return (
      <div key={m.id} className={`cx-member-wrap${modMenu === m.id ? " is-open" : ""}`}>
        <button type="button" className={`cx-member${off ? " is-off" : ""}`} onClick={() => onOpenProfile(m)}>
          <Avatar uid={m.id} name={m.displayName} color={m.avatarColor} size={32} presence={off ? "offline" : m.presence} />
          <span>
            <LookName uid={m.id} as="strong">{m.displayName}</LookName>
            <small>
              {m.isAdmin ? "👑 Admin · " : m.role === "teacher" ? "Giáo viên · " : modOf ? "🛡️ QTV · " : ""}
              {mutedTill > Date.now() ? "🔇 đang bị cấm chat" : off ? `@${m.username}` : m.customStatus || `@${m.username}`}
            </small>
          </span>
        </button>
        {canAct && (
          <button type="button" className="cx-member-more" aria-label={`Quản lý ${m.displayName}`} onClick={() => setModMenu((v) => (v === m.id ? "" : m.id))}>⋯</button>
        )}
        {modMenu === m.id && (
          <div className="cx-mod-menu" role="menu">
            {perms.canManageMods && !protectedUser && (
              <button type="button" role="menuitem" onClick={() => setMod(m, !modOf)}>{modOf ? "🛡️ Bỏ quyền quản trị chat" : "🛡️ Đặt làm quản trị viên chat"}</button>
            )}
            {!protectedUser && (mutedTill > Date.now() ? (
              <button type="button" role="menuitem" onClick={() => mute(m, 0)}>🔊 Bỏ cấm chat</button>
            ) : (
              <>
                <button type="button" role="menuitem" onClick={() => mute(m, 10)}>🔇 Cấm chat 10 phút</button>
                <button type="button" role="menuitem" onClick={() => mute(m, 60)}>🔇 Cấm chat 1 giờ</button>
                <button type="button" role="menuitem" onClick={() => mute(m, 1440)}>🔇 Cấm chat 1 ngày</button>
              </>
            ))}
            {protectedUser && <small>Không thể quản lý admin / giáo viên.</small>}
          </div>
        )}
      </div>
    );
  };
  const membersRef = useRef(members);
  membersRef.current = members;
  const openAuthor = useCallback((id) => {
    const found = membersRef.current.find((u) => u.id === id);
    if (found) onOpenProfile(found);
  }, [onOpenProfile]);

  const startCall = async (roomId, video) => {
    setDrawer(false);
    if (call.room === roomId) return setStageOpen(true);
    const ok = await call.join(roomId, video);
    if (ok) {
      setStageOpen(true);
      onRefresh();
    }
  };

  const startCallRef = useRef(startCall);
  startCallRef.current = startCall;
  useEffect(() => {
    const onJoin = (e) => e.detail?.room && startCallRef.current(e.detail.room, Boolean(e.detail.video));
    window.addEventListener("cx-join-call", onJoin);
    return () => window.removeEventListener("cx-join-call", onJoin);
  }, []);

  /* Incoming calls: a private/group call in progress that you're not in yet */
  const ringing = useMemo(() => {
    const mine = [...friends.map((f) => ({ room: f.dmChannel, label: f.user.displayName, kind: "dm" })), ...groups.map((g) => ({ room: g.channelId, label: g.name, kind: "grp" }))];
    const list = mine.filter((r) => (callCounts[r.room] || 0) > 0 && call.room !== r.room && !ignoredCalls[r.room]);
    if (pendingCall && call.room !== pendingCall && !list.some((r) => r.room === pendingCall) && !ignoredCalls[pendingCall]) {
      const label = (channels.find((c) => c.id === pendingCall) || {}).name || "Cuộc gọi";
      list.unshift({ room: pendingCall, label, kind: "room" });
    }
    return list;
  }, [friends, groups, callCounts, call.room, ignoredCalls, pendingCall, channels]);
  const ignoreCall = (room) => {
    setIgnoredCalls((x) => ({ ...x, [room]: true }));
    if (room === pendingCall) onClearPendingCall?.();
  };
  useEffect(() => {
    if (pendingCall && call.room === pendingCall) onClearPendingCall?.();
  }, [pendingCall, call.room, onClearPendingCall]);
  /* forget "ignored" once that call has ended, so the next one rings again */
  useEffect(() => {
    setIgnoredCalls((x) => {
      const next = Object.fromEntries(Object.entries(x).filter(([room]) => (callCounts[room] || 0) > 0));
      return Object.keys(next).length === Object.keys(x).length ? x : next;
    });
  }, [callCounts]);

  const act = async (fn, okMsg) => {
    try {
      const r = await fn();
      if (okMsg) toast(typeof okMsg === "function" ? okMsg(r) : okMsg);
      onRefresh();
      return r;
    } catch (err) {
      toast(err.message);
      return null;
    }
  };
  const addFriend = (e) => {
    e.preventDefault();
    const u = friendName.trim().replace(/^@/, "");
    if (!u) return;
    act(() => apiRequest("/api/friends/request", { method: "POST", body: { username: u } }), (r) => r.message || "Đã gửi lời mời!").then((r) => r && setFriendName(""));
  };
  const respond = (requestId, action) =>
    act(() => apiRequest("/api/friends/respond", { method: "POST", body: { requestId, action } }), action === "accept" ? "Đã chấp nhận kết bạn!" : "Đã từ chối.");
  const createGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const r = await act(() => apiRequest("/api/groups", { method: "POST", body: { name: groupName.trim(), memberUsernames: groupMembers } }), (x) => `Đã tạo nhóm "${x.group.name}"`);
    if (r) {
      setGroupName("");
      setGroupMembers("");
      onSelectChannel(r.group.channelId);
    }
  };
  const inviteMember = (e) => {
    e.preventDefault();
    if (!activeGroup || !invite.trim()) return;
    act(() => apiRequest("/api/groups/members", { method: "POST", body: { groupId: activeGroup.id, username: invite.trim() } }), `Đã thêm @${invite.trim()}`).then((r) => r && setInvite(""));
  };
  const leaveGroup = async () => {
    if (!activeGroup || !window.confirm(`Rời khỏi nhóm "${activeGroup.name}"?`)) return;
    const r = await act(() => apiRequest(`/api/groups?groupId=${encodeURIComponent(activeGroup.id)}`, { method: "DELETE" }), "Đã rời nhóm.");
    if (r) onSelectChannel("sanh-chung");
  };
  const pickChannel = (id) => {
    onSelectChannel(id);
    setDrawer(false);
    setSearch("");
  };

  if (!user) {
    return (
      <div className="cx-app cx-auth">
        <div className="cx-auth-card">
          <img src="/assets/header-avatar.jpg" alt="6A7" width="72" height="72" />
          <h1>Chat 6A7</h1>
          <p>Đăng nhập để trò chuyện cùng lớp, nhắn tin riêng, tạo nhóm và gọi thoại / video.</p>
          <div className="cx-auth-actions">
            <button type="button" className="cx-btn" onClick={() => onOpenAuth("login")}>Đăng nhập</button>
            <button type="button" className="cx-btn is-ghost" onClick={() => onOpenAuth("register")}>Đăng ký</button>
          </div>
          <button type="button" className="cx-link" onClick={() => onNavigate(pwa ? "/dashboard" : "/")}>{pwa ? "← Về Dashboard" : "← Về trang chủ"}</button>
        </div>
      </div>
    );
  }

  return (
    <div className={`cx-app${showMembers ? " has-members" : ""}${drawer ? " drawer-open" : ""}${chatTheme ? ` has-theme is-${themeTone(chatTheme)}` : ""}`}>
      {chatTheme && <ThemeCanvas key={chatTheme} theme={chatTheme} className="cx-theme-bg" />}
      {/* Rail */}
      <nav className="cx-rail" aria-label="Điều hướng chat">
        <button type="button" className={`cx-rail-btn is-logo${tab === "server" ? " is-active" : ""}`} onClick={() => { setTab("server"); setDrawer(true); }} title="Lớp 6A7">
          <img src="/assets/header-avatar.jpg" alt="Lớp 6A7" width="44" height="44" />
        </button>
        <button type="button" className={`cx-rail-btn${tab === "social" ? " is-active" : ""}`} onClick={() => { setTab("social"); setDrawer(true); }} title="Bạn bè & nhóm">
          <Icon name="users" size={20} />
          {incoming.length > 0 && <span className="cx-badge">{incoming.length}</span>}
        </button>
        <span className="cx-rail-sep" />
        <button type="button" className={`cx-rail-btn${call.room === "phong-thoai" ? " is-active" : ""}`} onClick={() => startCall("phong-thoai", false)} title="Phòng thoại">
          <Icon name="phone" size={19} />
        </button>
        <button type="button" className={`cx-rail-btn${call.room === "phong-video" ? " is-active" : ""}`} onClick={() => startCall("phong-video", true)} title="Phòng video">
          <Icon name="video" size={19} />
        </button>
        <span className="cx-grow" />
        <button type="button" className="cx-rail-btn" onClick={() => onNavigate("/dashboard")} title="Dashboard"><Icon name="grid" size={19} /></button>
        {!pwa && <button type="button" className="cx-rail-btn" onClick={() => onNavigate("/")} title="Trang chủ"><Icon name="home" size={19} /></button>}
      </nav>

      {/* Sidebar */}
      <aside className="cx-side" aria-label="Kênh">
        <header className="cx-side-head">
          <div>
            <strong>{tab === "social" ? "Bạn bè & Nhóm" : "Lớp 6A7 · Vân Đồn"}</strong>
            <small>{tab === "social" ? `${friends.length} bạn · ${groups.length} nhóm` : `${members.length} thành viên`}</small>
          </div>
          <button type="button" className="cx-icon-btn cx-only-mobile" onClick={() => setDrawer(false)} aria-label="Đóng"><Icon name="x" size={16} /></button>
        </header>
        <div className="cx-tabs" role="tablist" aria-label="Chế độ">
          <button type="button" role="tab" aria-selected={tab === "server"} className={tab === "server" ? "is-active" : ""} onClick={() => setTab("server")}>Kênh lớp</button>
          <button type="button" role="tab" aria-selected={tab === "social"} className={tab === "social" ? "is-active" : ""} onClick={() => setTab("social")}>
            Bạn bè{incoming.length > 0 ? ` (${incoming.length})` : ""}
          </button>
        </div>
        <div className="cx-side-scroll">
          {tab === "server" ? (
            <>
              <p className="cx-cat">Kênh chat</p>
              {textChannels.map((ch) => (
                <button key={ch.id} type="button" className={`cx-ch${activeChannel === ch.id ? " is-active" : ""}`} onClick={() => pickChannel(ch.id)}>
                  <span className="cx-ch-ico">#</span>
                  <span className="cx-ch-name">{ch.name}</span>
                </button>
              ))}
              <p className="cx-cat">Thoại & video</p>
              {voiceChannels.map((ch) => (
                <div key={ch.id}>
                  <button type="button" className={`cx-ch${call.room === ch.id ? " is-active" : ""}`} onClick={() => startCall(ch.id, ch.type === "video")}>
                    <span className="cx-ch-ico">{ch.type === "video" ? "📹" : "🔊"}</span>
                    <span className="cx-ch-name">{ch.name}</span>
                    {callCounts[ch.id] > 0 && <span className="cx-count">{callCounts[ch.id]}</span>}
                  </button>
                  {call.room === ch.id && call.participants.length > 0 && (
                    <ul className="cx-voice-list">
                      {call.participants.map((p) => (
                        <li key={p.peerId}>
                          <Avatar uid={p.userId || p.id} name={p.displayName || p.username} color={p.avatarColor} size={22} deco={false} />
                          <span>{p.displayName || p.username}</span>
                          {p.muted && <small>🔇</small>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </>
          ) : (
            <>
              <form className="cx-inline" onSubmit={addFriend}>
                <input value={friendName} onChange={(e) => setFriendName(e.target.value)} placeholder="Kết bạn bằng @username" aria-label="Username cần kết bạn" />
                <button type="submit" className="cx-btn is-sm">Thêm</button>
              </form>
              {incoming.length > 0 && (
                <>
                  <p className="cx-cat">Lời mời ({incoming.length})</p>
                  {incoming.map((r) => (
                    <div key={r.requestId} className="cx-req">
                      <Avatar uid={r.user.id} name={r.user.displayName} color={r.user.avatarColor} size={28} deco={false} />
                      <span>@{r.user.username}</span>
                      <button type="button" className="cx-icon-btn is-ok" onClick={() => respond(r.requestId, "accept")} aria-label="Chấp nhận"><Icon name="check" size={15} /></button>
                      <button type="button" className="cx-icon-btn is-no" onClick={() => respond(r.requestId, "decline")} aria-label="Từ chối"><Icon name="x" size={15} /></button>
                    </div>
                  ))}
                </>
              )}
              {outgoing.length > 0 && <p className="cx-muted">Đang chờ: {outgoing.map((o) => `@${o.user.username}`).join(", ")}</p>}
              <p className="cx-cat">Tin nhắn riêng</p>
              {friends.length === 0 && <p className="cx-muted">Chưa có bạn bè. Thêm bằng username ở trên.</p>}
              {friends.map((f) => (
                <button key={f.dmChannel} type="button" className={`cx-ch is-person${activeChannel === f.dmChannel ? " is-active" : ""}`} onClick={() => pickChannel(f.dmChannel)}>
                  <Avatar uid={f.user.id} name={f.user.displayName} color={f.user.avatarColor} size={28} presence={f.user.presence} deco={false} />
                  <LookName uid={f.user.id} className="cx-ch-name">{f.user.displayName}</LookName>
                </button>
              ))}
              <p className="cx-cat">Nhóm riêng</p>
              {groups.map((g) => (
                <button key={g.channelId} type="button" className={`cx-ch${activeChannel === g.channelId ? " is-active" : ""}`} onClick={() => pickChannel(g.channelId)}>
                  <span className="cx-ch-ico">👥</span>
                  <span className="cx-ch-name">{g.name}</span>
                </button>
              ))}
              <form className="cx-stack" onSubmit={createGroup}>
                <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Tên nhóm mới" maxLength={48} aria-label="Tên nhóm" />
                <div className="cx-inline">
                  <input value={groupMembers} onChange={(e) => setGroupMembers(e.target.value)} placeholder="user1, user2" aria-label="Thành viên" />
                  <button type="submit" className="cx-btn is-sm">Tạo</button>
                </div>
              </form>
            </>
          )}
        </div>
        {call.inCall && (
          <div className="cx-callbar">
            <button type="button" className="cx-plain cx-callbar-info" onClick={() => setStageOpen(true)}>
              <span className={`cx-live-dot${call.phase === "live" ? " is-live" : ""}`} />
              <span>
                <strong>{call.phase === "live" ? "Đã kết nối" : "Đang kết nối…"}</strong>
                <small>{roomLabel}</small>
              </span>
            </button>
            <button type="button" className={`cx-icon-btn${call.muted ? " is-no" : ""}`} onClick={call.toggleMute} aria-label="Mic">{call.muted ? "🔇" : "🎙️"}</button>
            <button type="button" className="cx-icon-btn is-no" onClick={call.leave} aria-label="Rời cuộc gọi"><Icon name="x" size={16} /></button>
          </div>
        )}
        <button type="button" className="cx-me" onClick={() => onOpenProfile(user)}>
          <Avatar uid={user.id} name={user.displayName || user.username} color={user.avatarColor} size={34} presence={user.presence || "online"} />
          <span>
            <LookName uid={user.id} as="strong">{user.displayName}</LookName>
            <small>@{user.username}</small>
          </span>
        </button>
      </aside>
      <button type="button" className="cx-scrim" aria-label="Đóng menu" onClick={() => setDrawer(false)} tabIndex={drawer ? 0 : -1} />

      {/* Main */}
      <main className="cx-main">
        <header className="cx-top">
          <button type="button" className="cx-icon-btn cx-only-mobile" onClick={() => setDrawer(true)} aria-label="Mở menu"><Icon name="menu" size={18} /></button>
          <span className="cx-top-ico">{icon}</span>
          <div className="cx-top-title">
            <strong>{heading}</strong>
            {subtitle && <small>{subtitle}</small>}
          </div>
          <span className="cx-grow" />
          <label className="cx-search">
            <Icon name="search" size={14} />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm tin nhắn" aria-label="Tìm tin nhắn" />
          </label>
          <button type="button" className="cx-icon-btn" title="Gọi thoại" onClick={() => startCall(callTarget, false)}><Icon name="phone" size={17} /></button>
          <button type="button" className="cx-icon-btn" title="Gọi video" onClick={() => startCall(callTarget, true)}><Icon name="video" size={17} /></button>
          {perms.canManageMods && (
            <button type="button" className="cx-icon-btn" title="Danh sách từ cấm" onClick={() => setBadWordsOpen(true)}>🚫</button>
          )}
          <button type="button" className={`cx-icon-btn${showMembers ? " is-on" : ""}`} title="Thành viên" onClick={() => setShowMembers((v) => !v)}><Icon name="users" size={17} /></button>
          {myLook.theme && (
            <button type="button" className={`cx-icon-btn${chatTheme ? " is-on" : ""}`} title={chatTheme ? "Tắt hình nền giao diện" : "Bật hình nền giao diện"}
              onClick={() => setThemeOff((v) => { localStorage.setItem("6a7_chat_theme_off", v ? "0" : "1"); return !v; })}>
              <span aria-hidden="true" style={{ fontSize: 16 }}>🌌</span>
            </button>
          )}
          <button type="button" className="cx-exit" title="Thoát chat về Dashboard" onClick={() => onNavigate("/dashboard")}>
            <Icon name="logout" size={16} /><span>Thoát</span>
          </button>
        </header>

        {activeGroup && (
          <div className="cx-strip">
            <form className="cx-inline" onSubmit={inviteMember}>
              <input value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Thêm thành viên bằng @username" aria-label="Thêm thành viên" />
              <button type="submit" className="cx-btn is-sm">Thêm</button>
            </form>
            <button type="button" className="cx-btn is-sm is-ghost" onClick={leaveGroup}>Rời nhóm</button>
          </div>
        )}
        {pinned.length > 0 && (
          <div className="cx-strip is-pin">
            📌 <strong>{pinned[pinned.length - 1].displayName}:</strong>
            <span>{(pinned[pinned.length - 1].text || "[tệp đính kèm]").slice(0, 120)}</span>
            {pinned.length > 1 && <small>+{pinned.length - 1}</small>}
          </div>
        )}

        {ringing.length > 0 && (
          <div className="cx-ring" role="alert">
            <span className="cx-ring-ico" aria-hidden="true"><Icon name="phone" size={18} /></span>
            <div className="cx-ring-text">
              <strong>{ringing[0].kind === "dm" ? `${ringing[0].label} đang gọi bạn` : `Đang có cuộc gọi: ${ringing[0].label}`}</strong>
              <small>{(callCounts[ringing[0].room] || 0) > 0 ? `${callCounts[ringing[0].room]} người trong cuộc gọi` : "Nhấn để tham gia"}{ringing.length > 1 ? ` · +${ringing.length - 1} cuộc gọi khác` : ""}</small>
            </div>
            <button type="button" className="cx-btn is-sm cx-ring-join" onClick={() => { const r = ringing[0]; if (r.kind !== "room") onSelectChannel(r.room); startCall(r.room, r.room === "phong-video"); }}>Tham gia</button>
            <button type="button" className="cx-btn is-sm is-ghost" onClick={() => ignoreCall(ringing[0].room)}>Bỏ qua</button>
          </div>
        )}

        {call.inCall && stageOpen && <CallStage call={call} user={user} roomLabel={roomLabel} onMinimize={() => setStageOpen(false)} />}

        <MessageList
          messages={visible}
          loading={loading && !search}
          myId={user.id}
          channelKey={activeChannel}
          onReact={react}
          onPin={pin}
          onOpenAuthor={openAuthor}
          onReply={setReplyTo}
          onEdit={editMsg}
          onRecall={recallMsg}
          onToast={toast}
          perms={perms}
          nameSet={nameSet}
          myName={myName}
          callCounts={callCounts}
          emptyText={search ? "Không có tin nhắn phù hợp." : `Đây là khởi đầu của ${icon}${heading}. Hãy gửi lời chào!`}
        />
        {badWordsOpen && <BadWordsModal onClose={closeBadWords} onToast={toast} />}
        <TypingIndicator names={typing.map((t) => t.name)} />
        <ImageViewer />
        <Composer
          placeholder={`Nhắn tới ${icon}${heading}`}
          onSend={send}
          onToast={toast}
          onTyping={reportTyping}
          replyTo={replyTo}
          onCancelReply={cancelReply}
          mentionables={mentionables}
          mutedUntil={activeChannel.startsWith("dm:") ? 0 : perms.myMuteUntil}
          locked={Boolean(perms.rule?.locked && !perms.isMod)}
          slow={perms.isMod ? 0 : Number(perms.rule?.slow) || 0}
        />
      </main>

      {/* Members */}
      {showMembers && (
        <aside className="cx-members" aria-label="Thành viên">
          <p className="cx-cat">Trực tuyến — {online.length}</p>
          {online.map((m) => memberRow(m, false))}
          {offline.length > 0 && <p className="cx-cat">Ngoại tuyến — {offline.length}</p>}
          {offline.map((m) => memberRow(m, true))}
        </aside>
      )}
    </div>
  );
}
