import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest, formatBytes, initialsOf } from "../lib/api";
import Icon from "./Icons";
import { useCall, useSpeaking } from "./chat/useCall";
import ImageViewer, { openChatImage } from "./chat/ImageViewer";
import { LookAvatar, LookName } from "../ui/cosmetics";
import "../styles/chat.css";

const QUICK_EMOJIS = ["😀", "😂", "🥹", "😍", "😎", "🥳", "👍", "👏", "🙌", "🔥", "❤️", "🎉", "📚", "✨", "💯", "🤔"];
const REACT_EMOJIS = ["👍", "❤️", "😂", "🎉", "🔥"];
const GROUP_GAP_MS = 5 * 60 * 1000;

const attUrl = (a) => (a ? a.url || a.dataUrl || "" : "");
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

const Message = memo(function Message({ m, grouped, myId, onReact, onPin, onOpenAuthor }) {
  const mine = m.authorId === myId;
  const att = m.attachment;
  return (
    <div className={`cx-msg${grouped ? " is-grouped" : ""}${mine ? " is-mine" : ""}${m.pending ? " is-pending" : ""}`}>
      <div className="cx-msg-gutter">
        {grouped ? <time className="cx-msg-hover-time">{timeOf(m.createdAt)}</time> : (
          <button type="button" className="cx-plain" onClick={() => onOpenAuthor(m.authorId)} aria-label={m.displayName}>
            <Avatar uid={m.authorId} name={m.displayName || m.username} color={m.avatarColor} size={38} />
          </button>
        )}
      </div>
      <div className="cx-msg-body">
        {!grouped && (
          <div className="cx-msg-meta">
            <LookName uid={m.authorId} as="strong">{m.displayName || m.username}</LookName>
            {m.role === "teacher" && <span className="cx-tag">GV</span>}
            <time>{timeOf(m.createdAt)}</time>
            {m.pinned && <span className="cx-pin-mark" title="Đã ghim">📌</span>}
          </div>
        )}
        {m.text && <p className="cx-msg-text">{m.text}</p>}
        {att?.kind === "image" && (
          <button type="button" className="cx-att-img" onClick={() => openChatImage(attUrl(att), att.name)} aria-label="Xem ảnh">
            <img src={attUrl(att)} alt={att.name} loading="lazy" decoding="async" />
          </button>
        )}
        {att?.kind === "audio" && <audio className="cx-att-audio" controls src={attUrl(att)} preload="none" />}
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
      {!m.pending && (
        <div className="cx-msg-tools" role="toolbar" aria-label="Thao tác tin nhắn">
          {REACT_EMOJIS.map((em) => (
            <button key={em} type="button" onClick={() => onReact(m.id, em)} title={`Thả ${em}`}>{em}</button>
          ))}
          <button type="button" onClick={() => onPin(m.id)} title={m.pinned ? "Bỏ ghim" : "Ghim"}>📌</button>
        </div>
      )}
    </div>
  );
});

const MessageList = memo(function MessageList({ messages, myId, channelKey, onReact, onPin, onOpenAuthor, emptyText, callCounts = {} }) {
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
    rows.push(<Message key={m.id} m={m} grouped={grouped} myId={myId} onReact={onReact} onPin={onPin} onOpenAuthor={onOpenAuthor} />);
    prev = m;
  }

  return (
    <div className="cx-scroll-wrap">
      <div className="cx-messages" ref={scroller} onScroll={onScroll} aria-live="polite">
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
const Composer = memo(function Composer({ placeholder, onSend, onToast, onTyping }) {
  const [text, setText] = useState("");
  const [att, setAtt] = useState(null);
  const [emoji, setEmoji] = useState(false);
  const [rec, setRec] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const fileRef = useRef(null);
  const taRef = useRef(null);
  const recRef = useRef({ recorder: null, chunks: [], cancel: false, start: 0, timer: 0 });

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
  const changeText = (v) => {
    setText(v);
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
    onSend({ text: text.trim(), attachment: att });
    setText("");
    setAtt(null);
    setEmoji(false);
    if (fileRef.current) fileRef.current.value = "";
    taRef.current?.focus();
  };

  const startRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return onToast("Trình duyệt không hỗ trợ ghi âm.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = recRef.current;
      const recorder = new MediaRecorder(stream);
      Object.assign(r, { recorder, chunks: [], cancel: false, start: Date.now() });
      recorder.ondataavailable = (ev) => ev.data?.size && r.chunks.push(ev.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(r.timer);
        setRec(false);
        if (r.cancel || !r.chunks.length) return;
        const dur = Math.max(1, Math.round((Date.now() - r.start) / 1000));
        const blob = new Blob(r.chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size > 2.2 * 1024 * 1024) return onToast("Ghi âm quá dài (tối đa ~2 MB).");
        const fr = new FileReader();
        fr.onload = () => onSend({ text: "", attachment: { kind: "audio", name: `ghi-am-${dur}s.webm`, mime: blob.type, size: blob.size, durationSec: dur, dataUrl: String(fr.result) } });
        fr.readAsDataURL(blob);
      };
      recorder.start();
      setRec(true);
      setRecSec(0);
      r.timer = window.setInterval(() => setRecSec(Math.floor((Date.now() - r.start) / 1000)), 500);
    } catch {
      onToast("Không thể truy cập micro.");
    }
  };
  const stopRec = (cancel) => {
    const r = recRef.current;
    r.cancel = cancel;
    if (r.recorder && r.recorder.state !== "inactive") r.recorder.stop();
  };
  useEffect(() => () => stopRec(true), []);

  return (
    <div className="cx-composer-wrap">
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
            <button key={em} type="button" onClick={() => { changeText(text + em); taRef.current?.focus(); }}>{em}</button>
          ))}
        </div>
      )}
      {rec ? (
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
            onChange={(e) => changeText(e.target.value)}
            onKeyDown={(e) => {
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
      <p className="cx-hint">Enter để gửi · Shift + Enter xuống dòng · dán ảnh trực tiếp</p>
    </div>
  );
});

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

  const [tab, setTab] = useState("server");
  const [drawer, setDrawer] = useState(false);
  const [showMembers, setShowMembers] = useState(() => window.innerWidth > 1180);
  const [stageOpen, setStageOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState([]);
  const [friendName, setFriendName] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupMembers, setGroupMembers] = useState("");
  const [invite, setInvite] = useState("");
  const [ignoredCalls, setIgnoredCalls] = useState({});

  useEffect(() => {
    document.body.classList.add("cx-body");
    return () => document.body.classList.remove("cx-body");
  }, []);
  useEffect(() => setPending([]), [activeChannel]);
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
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((m) => (m.text || "").toLowerCase().includes(q) || (m.username || "").toLowerCase().includes(q) || (m.displayName || "").toLowerCase().includes(q));
    }
    return list;
  }, [messages, pending, search]);
  const pinned = useMemo(() => messages.filter((m) => m.pinned), [messages]);
  const sideMembers = activeGroup ? activeGroup.members : members;
  const online = sideMembers.filter((m) => m.presence === "online" || m.presence === "idle" || m.presence === "dnd");
  const offline = sideMembers.filter((m) => !online.includes(m));

  const channelRef = useRef(activeChannel);
  channelRef.current = activeChannel;

  const send = useCallback(
    async ({ text, attachment }) => {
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
        createdAt: new Date().toISOString()
      };
      setPending((p) => [...p, temp]);
      try {
        const res = await apiRequest("/api/messages", { method: "POST", body: { channel: ch, text, attachment } });
        setPending((p) => p.map((x) => (x.id === tempId ? { ...x, serverId: res.message.id } : x)));
        await onRefresh();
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

  const react = useCallback(
    async (messageId, emoji) => {
      try {
        await apiRequest("/api/messages/react", { method: "POST", body: { messageId, emoji } });
        onRefresh();
      } catch {}
    },
    [onRefresh]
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
    <div className={`cx-app${showMembers ? " has-members" : ""}${drawer ? " drawer-open" : ""}`}>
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
          <button type="button" className={`cx-icon-btn${showMembers ? " is-on" : ""}`} title="Thành viên" onClick={() => setShowMembers((v) => !v)}><Icon name="users" size={17} /></button>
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
          myId={user.id}
          channelKey={activeChannel}
          onReact={react}
          onPin={pin}
          onOpenAuthor={openAuthor}
          callCounts={callCounts}
          emptyText={search ? "Không có tin nhắn phù hợp." : `Đây là khởi đầu của ${icon}${heading}. Hãy gửi lời chào!`}
        />
        <TypingIndicator names={typing.map((t) => t.name)} />
        <ImageViewer />
        <Composer placeholder={`Nhắn tới ${icon}${heading}`} onSend={send} onToast={toast} onTyping={reportTyping} />
      </main>

      {/* Members */}
      {showMembers && (
        <aside className="cx-members" aria-label="Thành viên">
          <p className="cx-cat">Trực tuyến — {online.length}</p>
          {online.map((m) => (
            <button key={m.id} type="button" className="cx-member" onClick={() => onOpenProfile(m)}>
              <Avatar uid={m.id} name={m.displayName} color={m.avatarColor} size={32} presence={m.presence} />
              <span>
                <LookName uid={m.id} as="strong">{m.displayName}</LookName>
                <small>{m.customStatus || (m.role === "teacher" ? "Giáo viên" : `@${m.username}`)}</small>
              </span>
            </button>
          ))}
          {offline.length > 0 && <p className="cx-cat">Ngoại tuyến — {offline.length}</p>}
          {offline.map((m) => (
            <button key={m.id} type="button" className="cx-member is-off" onClick={() => onOpenProfile(m)}>
              <Avatar uid={m.id} name={m.displayName} color={m.avatarColor} size={32} presence="offline" />
              <span>
                <LookName uid={m.id} as="strong">{m.displayName}</LookName>
                <small>@{m.username}</small>
              </span>
            </button>
          ))}
        </aside>
      )}
    </div>
  );
}
