import React, { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest, formatBytes, formatTime, initialsOf } from "../lib/api";
import Icon from "./Icons";

const ICE_CONFIG = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
const QUICK_EMOJIS = ["😀", "😂", "❤️", "👍", "🔥", "🎉", "👏", "🙌", "📚", "✨", "😎", "🥳"];
const REACT_EMOJIS = ["👍", "❤️", "😂", "🎉", "🔥"];

function VideoTile({ stream, label, muted, isLocal }) {
  const ref = useRef(null);
  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled && t.readyState === "live"));
  useEffect(() => {
    if (ref.current && stream) ref.current.srcObject = stream;
  }, [stream, hasVideo]);

  return (
    <div className="dc-call-tile">
      {stream && hasVideo ? (
        <video ref={ref} autoPlay playsInline muted={isLocal || muted} />
      ) : (
        <>
          <audio ref={ref} autoPlay muted={isLocal} style={{ display: "none" }} />
          <div className="dc-call-avatar-fallback">{initialsOf(label)}</div>
        </>
      )}
      <span className="dc-call-tile-name">{label}{muted ? " (Tắt mic)" : ""}</span>
    </div>
  );
}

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
  onRefresh,
  onNavigate,
  onOpenAuth,
  onOpenProfile
}) {
  const { showToast } = useToast();

  const [railMode, setRailMode] = useState("server"); // "server" | "social"
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showMembers, setShowMembers] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [text, setText] = useState("");
  const [pendingAtt, setPendingAtt] = useState(null);
  const [sending, setSending] = useState(false);

  /* Friends & Group creation forms */
  const [friendUsername, setFriendUsername] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupMembers, setNewGroupMembers] = useState("");
  const [inviteUsername, setInviteUsername] = useState("");

  /* Voice recording */
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const recorderRef = useRef(null);
  const recChunksRef = useRef([]);
  const recTimerRef = useRef(null);
  const recCancelRef = useRef(false);
  const recStartRef = useRef(0);

  /* WebRTC Call state */
  const [inCall, setInCall] = useState(false);
  const [callRoom, setCallRoom] = useState("");
  const [callStageOpen, setCallStageOpen] = useState(false);
  const [callMuted, setCallMuted] = useState(false);
  const [callVideoOn, setCallVideoOn] = useState(false);
  const [callStatus, setCallStatus] = useState("");
  const [participants, setParticipants] = useState([]);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});

  const peerIdRef = useRef("");
  const peersRef = useRef({});
  const localStreamRef = useRef(null);
  const callRoomRef = useRef("");
  const callMutedRef = useRef(false);
  const callVideoRef = useRef(false);
  const callPollRef = useRef(null);
  const fileInputRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, activeChannel]);

  const leaveCall = useCallback(async () => {
    window.clearInterval(callPollRef.current);
    const prevRoom = callRoomRef.current;
    const prevPeer = peerIdRef.current;
    Object.values(peersRef.current).forEach((pc) => { try { pc.close(); } catch {} });
    peersRef.current = {};
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStreams({});
    setParticipants([]);
    setInCall(false);
    setCallRoom("");
    setCallStageOpen(false);
    callRoomRef.current = "";
    peerIdRef.current = "";
    if (prevRoom && prevPeer) {
      try { await apiRequest("/api/call/leave", { method: "POST", body: { channel: prevRoom, peerId: prevPeer } }); } catch {}
    }
    onRefresh();
  }, [onRefresh]);

  useEffect(() => () => {
    leaveCall();
    window.clearInterval(recTimerRef.current);
  }, [leaveCall]);

  const sendSignal = useCallback(async (roomId, toPeerId, type, data) => {
    try {
      await apiRequest("/api/call/signal", {
        method: "POST",
        body: { channel: roomId, fromPeerId: peerIdRef.current, toPeerId, type, data }
      });
    } catch {}
  }, []);

  const ensurePeer = useCallback(
    (roomId, remotePeerId, initiator) => {
      if (peersRef.current[remotePeerId]) return peersRef.current[remotePeerId];
      const pc = new RTCPeerConnection(ICE_CONFIG);
      peersRef.current[remotePeerId] = pc;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((tr) => pc.addTrack(tr, localStreamRef.current));
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) sendSignal(roomId, remotePeerId, "ice", ev.candidate);
      };
      pc.ontrack = (ev) => {
        const s = ev.streams?.[0] || new MediaStream([ev.track]);
        setRemoteStreams((prev) => ({ ...prev, [remotePeerId]: s }));
      };
      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => sendSignal(roomId, remotePeerId, "offer", offer)))
          .catch(() => {});
      }
      return pc;
    },
    [sendSignal]
  );

  const joinCall = useCallback(
    async (roomId, withVideo) => {
      if (!user) return;
      if (callRoomRef.current === roomId) {
        setCallStageOpen(true);
        return;
      }
      if (callRoomRef.current) await leaveCall();
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast("Trình duyệt cần HTTPS hoặc localhost để gọi thoại/video.");
        return;
      }
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: Boolean(withVideo) });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          withVideo = false;
        } catch {
          showToast("Không thể truy cập micro/camera.");
          return;
        }
      }

      const myPeerId = `p-${user.id}-${Math.random().toString(36).slice(2, 7)}`;
      peerIdRef.current = myPeerId;
      localStreamRef.current = stream;
      callRoomRef.current = roomId;
      callMutedRef.current = false;
      callVideoRef.current = Boolean(withVideo);
      setLocalStream(stream);
      setCallRoom(roomId);
      setCallMuted(false);
      setCallVideoOn(Boolean(withVideo));
      setInCall(true);
      setCallStageOpen(true);
      setCallStatus("Đang kết nối...");

      try {
        const res = await apiRequest("/api/call/join", {
          method: "POST",
          body: { channel: roomId, peerId: myPeerId, muted: false, video: Boolean(withVideo) }
        });
        const list = res.participants || [];
        setParticipants(list);
        setCallStatus(`${list.length} người trong cuộc gọi`);
        list.forEach((p) => { if (p.peerId !== myPeerId) ensurePeer(roomId, p.peerId, true); });
      } catch (err) {
        showToast(err.message);
        await leaveCall();
        return;
      }

      callPollRef.current = window.setInterval(async () => {
        if (!callRoomRef.current || !peerIdRef.current) return;
        try {
          const q = new URLSearchParams({
            channel: callRoomRef.current,
            peerId: peerIdRef.current,
            muted: callMutedRef.current ? "1" : "0",
            video: callVideoRef.current ? "1" : "0"
          });
          const data = await apiRequest(`/api/call/poll?${q.toString()}`);
          setParticipants(data.participants || []);
          setCallStatus(`${(data.participants || []).length} người trong cuộc gọi`);
          for (const sig of data.signals || []) {
            const pc = ensurePeer(callRoomRef.current, sig.fromPeerId, false);
            if (sig.type === "offer") {
              await pc.setRemoteDescription(new RTCSessionDescription(sig.data));
              const ans = await pc.createAnswer();
              await pc.setLocalDescription(ans);
              await sendSignal(callRoomRef.current, sig.fromPeerId, "answer", ans);
            } else if (sig.type === "answer") {
              await pc.setRemoteDescription(new RTCSessionDescription(sig.data));
            } else if (sig.type === "ice" && sig.data) {
              try { await pc.addIceCandidate(new RTCIceCandidate(sig.data)); } catch {}
            }
          }
        } catch {}
      }, 2400);
    },
    [ensurePeer, leaveCall, sendSignal, showToast, user]
  );

  if (!user) {
    return (
      <div className="chat-auth-screen">
        <div className="chat-auth-box">
          <img src="/assets/header-avatar.jpg" alt="6A7" />
          <h2 style={{ margin: "0 0 8px" }}>Chat 6A7 Fullscreen</h2>
          <p style={{ margin: "0 0 20px", color: "#475569" }}>
            Đăng nhập để trò chuyện cùng lớp 6A7, kết bạn bằng username, nhắn tin riêng, tạo nhóm riêng và gọi thoại/video.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn-3d" onClick={() => onOpenAuth("login")}>Đăng nhập</button>
            <button type="button" className="btn-ghost" onClick={() => onOpenAuth("register")}>Đăng ký</button>
            <button type="button" className="btn-ghost" onClick={() => onNavigate("/")}>← Trang chủ</button>
          </div>
        </div>
      </div>
    );
  }

  const friends = friendsData?.friends || [];
  const incoming = friendsData?.incoming || [];
  const outgoing = friendsData?.outgoing || [];
  const textChannels = channels.filter((c) => c.type === "text");
  const voiceChannels = channels.filter((c) => c.type !== "text");

  const activeGroup = activeChannel.startsWith("grp:") ? groups.find((g) => g.channelId === activeChannel) : null;
  const activeDmFriend = activeChannel.startsWith("dm:") ? friends.find((f) => f.dmChannel === activeChannel) : null;
  const activeServerCh = textChannels.find((c) => c.id === activeChannel);

  let channelHeading = activeServerCh ? activeServerCh.name : "sảnh-chung";
  let channelIcon = "#";
  let channelSubtitle = activeServerCh ? activeServerCh.topic : "";
  if (activeDmFriend) {
    channelIcon = "@";
    channelHeading = activeDmFriend.user.displayName;
    channelSubtitle = `Tin nhắn riêng tư với @${activeDmFriend.user.username}`;
  } else if (activeGroup) {
    channelIcon = "👥";
    channelHeading = activeGroup.name;
    channelSubtitle = `Nhóm riêng • ${activeGroup.members.length} thành viên`;
  }

  const targetCallRoom = activeChannel.startsWith("dm:") || activeChannel.startsWith("grp:") ? activeChannel : "phong-thoai";

  const addFriend = async (e) => {
    e.preventDefault();
    const u = friendUsername.trim().replace(/^@/, "");
    if (!u) return;
    try {
      const res = await apiRequest("/api/friends/request", { method: "POST", body: { username: u } });
      showToast(res.message || "Đã gửi lời mời kết bạn!");
      setFriendUsername("");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    }
  };

  const respondFriend = async (requestId, action) => {
    try {
      await apiRequest("/api/friends/respond", { method: "POST", body: { requestId, action } });
      showToast(action === "accept" ? "Đã chấp nhận kết bạn!" : "Đã từ chối lời mời.");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    }
  };

  const createGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      const res = await apiRequest("/api/groups", {
        method: "POST",
        body: { name: newGroupName.trim(), memberUsernames: newGroupMembers }
      });
      setNewGroupName("");
      setNewGroupMembers("");
      showToast(`Đã tạo nhóm riêng "${res.group.name}"!`);
      onSelectChannel(res.group.channelId);
      onRefresh();
    } catch (err) {
      showToast(err.message);
    }
  };

  const inviteToActiveGroup = async (e) => {
    e.preventDefault();
    if (!activeGroup || !inviteUsername.trim()) return;
    try {
      await apiRequest("/api/groups/members", {
        method: "POST",
        body: { groupId: activeGroup.id, username: inviteUsername.trim() }
      });
      showToast(`Đã thêm @${inviteUsername.trim()} vào nhóm!`);
      setInviteUsername("");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    }
  };

  const leaveActiveGroup = async () => {
    if (!activeGroup || !window.confirm(`Rời khỏi nhóm "${activeGroup.name}"?`)) return;
    try {
      await apiRequest(`/api/groups?groupId=${encodeURIComponent(activeGroup.id)}`, { method: "DELETE" });
      showToast("Đã rời nhóm.");
      onSelectChannel("sanh-chung");
      onRefresh();
    } catch (err) {
      showToast(err.message);
    }
  };

  const onPickFile = (file) => {
    if (!file) return;
    if (file.size > 2.2 * 1024 * 1024) return showToast("Tệp tối đa 2.2 MB.");
    const r = new FileReader();
    r.onload = () => {
      const mime = file.type || "application/octet-stream";
      const kind = mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file";
      setPendingAtt({ kind, name: file.name, mime, size: file.size, dataUrl: String(r.result || "") });
    };
    r.readAsDataURL(file);
  };

  const startRecording = async () => {
    if (recording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return showToast("Trình duyệt không hỗ trợ ghi âm.");
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      recCancelRef.current = false;
      recStartRef.current = Date.now();
      rec.ondataavailable = (ev) => { if (ev.data?.size) recChunksRef.current.push(ev.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        window.clearInterval(recTimerRef.current);
        setRecording(false);
        const dur = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
        if (recCancelRef.current || !recChunksRef.current.length) return;
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            await apiRequest("/api/messages", {
              method: "POST",
              body: {
                channel: activeChannel,
                text: "",
                attachment: { kind: "audio", name: `voice-${dur}s.webm`, mime: blob.type || "audio/webm", size: blob.size, durationSec: dur, dataUrl: String(reader.result || "") }
              }
            });
            onRefresh();
          } catch (err) {
            showToast(err.message);
          }
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setRecSec(0);
      recTimerRef.current = window.setInterval(() => setRecSec(Math.floor((Date.now() - recStartRef.current) / 1000)), 500);
    } catch {
      showToast("Không thể truy cập micro.");
    }
  };

  const stopRecording = (cancel) => {
    recCancelRef.current = Boolean(cancel);
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!text.trim() && !pendingAtt) return;
    setSending(true);
    try {
      await apiRequest("/api/messages", {
        method: "POST",
        body: { channel: activeChannel, text: text.trim(), attachment: pendingAtt }
      });
      setText("");
      setPendingAtt(null);
      setShowEmoji(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      onRefresh();
    } catch (err) {
      showToast(err.message);
    } finally {
      setSending(false);
    }
  };

  const reactMessage = async (messageId, emoji) => {
    try {
      await apiRequest("/api/messages/react", { method: "POST", body: { messageId, emoji } });
      onRefresh();
    } catch {}
  };

  const pinMessage = async (messageId) => {
    try {
      await apiRequest("/api/messages/pin", { method: "POST", body: { messageId } });
      onRefresh();
    } catch {}
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const next = !callMuted;
    localStreamRef.current.getAudioTracks().forEach((tr) => { tr.enabled = !next; });
    callMutedRef.current = next;
    setCallMuted(next);
  };

  const toggleCam = async () => {
    if (!localStreamRef.current) return;
    const v = localStreamRef.current.getVideoTracks();
    if (v.length) {
      const next = !callVideoOn;
      v.forEach((tr) => { tr.enabled = next; });
      callVideoRef.current = next;
      setCallVideoOn(next);
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      const vt = s.getVideoTracks()[0];
      localStreamRef.current.addTrack(vt);
      Object.values(peersRef.current).forEach((pc) => pc.addTrack(vt, localStreamRef.current));
      callVideoRef.current = true;
      setCallVideoOn(true);
      setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
    } catch { showToast("Không thể bật camera."); }
  };

  const filteredMessages = searchText.trim()
    ? messages.filter((m) => (m.text || "").toLowerCase().includes(searchText.toLowerCase()) || (m.username || "").toLowerCase().includes(searchText.toLowerCase()))
    : messages;
  const pinnedMessages = messages.filter((m) => m.pinned);
  const sidebarMembers = activeGroup ? activeGroup.members : members;

  return (
    <div id="dedicated-chat-page" className={`chat-page-shell${showMembers ? "" : " no-members"}`}>
      {/* Rail 1: Server / DM Switcher */}
      <aside className="dc-servers" aria-label="Điều hướng Chat 6A7">
        <button
          type="button"
          className={`chat-rail-nav-btn${railMode === "social" ? " is-active" : ""}`}
          title="Bạn bè, Chat riêng & Nhóm riêng"
          onClick={() => { setRailMode("social"); setSidebarOpen(true); }}
        >
          💬
        </button>
        <button
          type="button"
          className={`dc-server-btn${railMode === "server" ? " is-active" : ""}`}
          title="Máy chủ Lớp 6A7 – THCS Vân Đồn"
          onClick={() => { setRailMode("server"); setSidebarOpen(true); }}
        >
          <img src="/assets/header-avatar.jpg" alt="Máy chủ 6A7" width="48" height="48" />
        </button>
        <div className="dc-server-sep" aria-hidden="true" />
        <button type="button" className="chat-rail-nav-btn" title="Phòng Thoại 6A7" onClick={() => joinCall("phong-thoai", false)}>📞</button>
        <button type="button" className="chat-rail-nav-btn" title="Phòng Video 6A7" onClick={() => joinCall("phong-video", true)}>📹</button>

        <div className="chat-rail-bottom">
          <button type="button" className="chat-rail-nav-btn" title="Mở Dashboard 6A7" onClick={() => onNavigate("/dashboard")}>📊</button>
          <button type="button" className="chat-rail-nav-btn" title="Về Trang chủ 6A7" onClick={() => onNavigate("/")}>🏠</button>
        </div>
      </aside>

      {/* Rail 2: Channels OR Friends / DMs / Private Groups */}
      <aside className={`dc-sidebar${sidebarOpen ? " is-open" : ""}`}>
        <div className="dc-guild-header">
          <div>
            <p className="dc-guild-name">{railMode === "social" ? "Bạn bè & Nhóm riêng" : "Lớp 6A7 – Vân Đồn"}</p>
            <p className="dc-guild-sub">{railMode === "social" ? `${friends.length} bạn • ${groups.length} nhóm` : "6A7 • Fullscreen Chat"}</p>
          </div>
          <button type="button" className="dc-mobile-close" onClick={() => setSidebarOpen(false)}>✕</button>
        </div>

        <div className="dc-channels-scroll">
          {railMode === "server" ? (
            <>
              <p className="dc-category">KÊNH CHAT LỚP 6A7</p>
              <div className="dc-channel-list">
                {textChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className={`dc-channel-btn${activeChannel === ch.id ? " is-active" : ""}`}
                    onClick={() => { onSelectChannel(ch.id); setSidebarOpen(false); }}
                  >
                    <span className="dc-ch-icon">#</span>
                    <span>{ch.name}</span>
                  </button>
                ))}
              </div>

              <p className="dc-category">KÊNH THOẠI &amp; VIDEO</p>
              <div className="dc-channel-list">
                {voiceChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className={`dc-channel-btn${callRoom === ch.id ? " is-active" : ""}`}
                    onClick={() => { joinCall(ch.id, ch.type === "video"); setSidebarOpen(false); }}
                  >
                    <span className="dc-ch-icon">{ch.type === "video" ? "📹" : "🔊"}</span>
                    <span>{ch.name}</span>
                    {callCounts[ch.id] > 0 && <span className="dc-ch-count">{callCounts[ch.id]}</span>}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="chat-social-panel">
              {/* Add friend by username */}
              <p className="dc-category" style={{ margin: 0 }}>KẾT BẠN BẰNG USERNAME</p>
              <form className="chat-mini-form" onSubmit={addFriend}>
                <input
                  type="text"
                  value={friendUsername}
                  onChange={(e) => setFriendUsername(e.target.value)}
                  placeholder="Nhập @username..."
                />
                <button type="submit">Kết bạn</button>
              </form>

              {incoming.length > 0 && (
                <>
                  <p className="dc-category" style={{ margin: "4px 0 0" }}>LỜI MỜI ĐẾN ({incoming.length})</p>
                  {incoming.map((req) => (
                    <div key={req.requestId} className="chat-req-row">
                      <span>@{req.user.username}</span>
                      <div className="chat-req-btns">
                        <button type="button" onClick={() => respondFriend(req.requestId, "accept")}>✓</button>
                        <button type="button" className="is-no" onClick={() => respondFriend(req.requestId, "decline")}>✕</button>
                      </div>
                    </div>
                  ))}
                </>
              )}

              {outgoing.length > 0 && (
                <p style={{ margin: 0, fontSize: "0.75rem", color: "#949ba4" }}>
                  Đang chờ: {outgoing.map((o) => `@${o.user.username}`).join(", ")}
                </p>
              )}

              {/* Friends Direct Messages */}
              <p className="dc-category" style={{ margin: "6px 0 0" }}>TIN NHẮN RIÊNG (DM) — {friends.length}</p>
              <div className="dc-channel-list">
                {friends.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.78rem", color: "#949ba4" }}>Nhập username ở trên để thêm bạn bè và nhắn tin riêng.</p>
                ) : (
                  friends.map((f) => (
                    <button
                      key={f.dmChannel}
                      type="button"
                      className={`dc-channel-btn${activeChannel === f.dmChannel ? " is-active" : ""}`}
                      onClick={() => { onSelectChannel(f.dmChannel); setSidebarOpen(false); }}
                    >
                      <span className="dc-ch-icon">@</span>
                      <span>{f.user.displayName}</span>
                    </button>
                  ))
                )}
              </div>

              {/* Create Private Group */}
              <p className="dc-category" style={{ margin: "8px 0 0" }}>TẠO NHÓM RIÊNG</p>
              <form style={{ display: "flex", flexDirection: "column", gap: 6 }} onSubmit={createGroup}>
                <input
                  type="text"
                  className="chat-search-input"
                  style={{ width: "100%" }}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Tên nhóm riêng..."
                  maxLength={48}
                />
                <div className="chat-mini-form">
                  <input
                    type="text"
                    value={newGroupMembers}
                    onChange={(e) => setNewGroupMembers(e.target.value)}
                    placeholder="user1, user2..."
                  />
                  <button type="submit">+ Tạo</button>
                </div>
              </form>

              <p className="dc-category" style={{ margin: "6px 0 0" }}>NHÓM RIÊNG ({groups.length})</p>
              <div className="dc-channel-list">
                {groups.map((g) => (
                  <button
                    key={g.channelId}
                    type="button"
                    className={`dc-channel-btn${activeChannel === g.channelId ? " is-active" : ""}`}
                    onClick={() => { onSelectChannel(g.channelId); setSidebarOpen(false); }}
                  >
                    <span className="dc-ch-icon">👥</span>
                    <span>{g.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {inCall && (
          <div className="dc-call-mini">
            <div className="dc-call-mini-info" onClick={() => setCallStageOpen(true)} style={{ cursor: "pointer" }}>
              <span className="dc-call-signal-dot" />
              <div>
                <p className="dc-call-mini-title">Đang gọi</p>
                <p className="dc-call-mini-room">{callRoom}</p>
              </div>
            </div>
            <button type="button" className="dc-icon-btn dc-danger-btn" onClick={leaveCall}>✕</button>
          </div>
        )}

        <div className="dc-user-dock">
          <button type="button" className="dc-user-trigger" onClick={() => onOpenProfile(user)}>
            <span className="dc-avatar dc-avatar-sm" style={{ background: user.avatarColor || "#1D63DC" }}>
              {initialsOf(user.displayName || user.username)}
            </span>
            <span className={`dc-presence-dot is-${user.presence || "online"}`} />
            <span className="dc-user-meta">
              <strong>{user.displayName}</strong>
              <small>@{user.username}</small>
            </span>
          </button>
        </div>
      </aside>

      {/* Main Message Area */}
      <div className="dc-main">
        <div className="dc-topbar">
          <div className="dc-topbar-left">
            <button type="button" className="dc-icon-btn dc-mobile-menu" onClick={() => setSidebarOpen(true)}>☰</button>
            <span className="dc-hash">{channelIcon}</span>
            <strong>{channelHeading}</strong>
            <span className="dc-topic">{channelSubtitle}</span>
          </div>
          <div className="dc-topbar-actions">
            <input
              type="search"
              className="chat-search-input"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Tìm tin nhắn..."
            />
            <button type="button" className="dc-icon-btn" title="Gọi thoại" onClick={() => joinCall(targetCallRoom, false)}><Icon name="phone" size={16} /></button>
            <button type="button" className="dc-icon-btn" title="Gọi video" onClick={() => joinCall(targetCallRoom, true)}><Icon name="video" size={16} /></button>
            <button type="button" className="dc-icon-btn" title="Thành viên" onClick={() => setShowMembers((v) => !v)}><Icon name="users" size={16} /></button>
          </div>
        </div>

        {/* Invite into private group bar */}
        {activeGroup && (
          <div className="chat-pinned-strip" style={{ justifyContent: "space-between", color: "#dbdee1" }}>
            <form className="chat-mini-form" onSubmit={inviteToActiveGroup}>
              <input
                type="text"
                value={inviteUsername}
                onChange={(e) => setInviteUsername(e.target.value)}
                placeholder="Thêm thành viên vào nhóm bằng @username..."
              />
              <button type="submit">+ Thêm</button>
            </form>
            <button type="button" className="dc-rec-btn" onClick={leaveActiveGroup}>Rời nhóm</button>
          </div>
        )}

        {/* Pinned messages strip */}
        {pinnedMessages.length > 0 && (
          <div className="chat-pinned-strip">
            <span>📌 Ghim:</span>
            {pinnedMessages.slice(-2).map((pm) => (
              <span key={pm.id}><strong>@{pm.username}:</strong> {pm.text.slice(0, 60)}</span>
            ))}
          </div>
        )}

        {/* Call Stage */}
        {inCall && callStageOpen && (
          <div className="dc-call-stage">
            <div className="dc-call-header">
              <div>
                <span className="dc-call-pill">{callRoom}</span>
                <span className="dc-call-status">{callStatus}</span>
              </div>
              <button type="button" className="dc-call-ctrl" onClick={() => setCallStageOpen(false)}>Thu gọn</button>
            </div>
            <div className="dc-call-grid">
              <VideoTile stream={localStream} label={`${user.displayName} (Bạn)`} muted={callMuted} isLocal />
              {participants.filter((p) => p.peerId !== peerIdRef.current).map((p) => (
                <VideoTile key={p.peerId} stream={remoteStreams[p.peerId] || null} label={p.displayName || p.username} muted={p.muted} isLocal={false} />
              ))}
            </div>
            <div className="dc-call-controls">
              <button type="button" className="dc-call-ctrl" onClick={toggleMute}>{callMuted ? "Bật Mic" : "Tắt Mic"}</button>
              <button type="button" className="dc-call-ctrl" onClick={toggleCam}>{callVideoOn ? "Tắt Cam" : "Bật Cam"}</button>
              <button type="button" className="dc-call-ctrl is-danger" onClick={leaveCall}>Rời cuộc gọi</button>
            </div>
          </div>
        )}

        <div className="dc-messages" aria-live="polite">
          {filteredMessages.length === 0 ? (
            <p className="dc-empty">Chưa có tin nhắn nào tại đây. Hãy gửi lời chào đầu tiên!</p>
          ) : (
            filteredMessages.map((m) => (
              <div key={m.id} className="dc-msg">
                <button
                  type="button"
                  className="dc-avatar dc-avatar-md"
                  style={{ background: m.avatarColor || "#1D63DC" }}
                  onClick={() => {
                    const found = members.find((u) => u.id === m.authorId);
                    if (found) onOpenProfile(found);
                  }}
                >
                  {initialsOf(m.displayName || m.username)}
                </button>
                <div className="dc-msg-body">
                  <div className="dc-msg-meta">
                    <strong>{m.displayName || m.username}</strong>
                    {m.role === "teacher" && <span className="dc-badge" style={{ marginLeft: 4 }}>GV</span>}
                    <span className="dc-msg-user">@{m.username}</span>
                    <time>{formatTime(m.createdAt)}</time>
                    <span className="chat-msg-tools">
                      {REACT_EMOJIS.map((em) => (
                        <button key={em} type="button" onClick={() => reactMessage(m.id, em)} title={`Thả ${em}`}>{em}</button>
                      ))}
                      <button type="button" onClick={() => pinMessage(m.id)} title="Ghim tin nhắn">{m.pinned ? "📌" : "📍"}</button>
                    </span>
                  </div>
                  {m.text && <p className="dc-msg-text">{m.text}</p>}
                  {m.attachment?.kind === "image" && <img src={m.attachment.dataUrl} alt={m.attachment.name} className="dc-att-img" loading="lazy" />}
                  {m.attachment?.kind === "audio" && (
                    <div className="dc-att-audio"><audio controls src={m.attachment.dataUrl} preload="metadata" /></div>
                  )}
                  {m.attachment?.kind === "file" && (
                    <a href={m.attachment.dataUrl} download={m.attachment.name} className="dc-att-file">
                      <span>📎 {m.attachment.name}</span><small>{formatBytes(m.attachment.size)}</small>
                    </a>
                  )}
                  {m.reactions && Object.keys(m.reactions).length > 0 && (
                    <div className="chat-reactions-bar">
                      {Object.entries(m.reactions).map(([em, users]) => (
                        <button
                          key={em}
                          type="button"
                          className={`chat-react-chip${users.includes(user.id) ? " is-mine" : ""}`}
                          onClick={() => reactMessage(m.id, em)}
                        >
                          <span>{em}</span><span>{users.length}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        {pendingAtt && (
          <div className="dc-pending-file">
            <span>📎 {pendingAtt.name} ({formatBytes(pendingAtt.size)})</span>
            <button type="button" className="dc-icon-btn" onClick={() => setPendingAtt(null)}>✕</button>
          </div>
        )}

        {recording && (
          <div className="dc-record-bar">
            <span className="dc-rec-dot" />
            <span>Đang ghi âm</span>
            <strong>{`${String(Math.floor(recSec / 60)).padStart(2, "0")}:${String(recSec % 60).padStart(2, "0")}`}</strong>
            <div className="dc-rec-actions">
              <button type="button" className="dc-rec-btn" onClick={() => stopRecording(true)}>Hủy</button>
              <button type="button" className="dc-rec-btn is-send" onClick={() => stopRecording(false)}>Gửi ghi âm</button>
            </div>
          </div>
        )}

        {showEmoji && (
          <div className="chat-emoji-pop">
            {QUICK_EMOJIS.map((em) => (
              <button key={em} type="button" onClick={() => setText((v) => v + em)}>{em}</button>
            ))}
          </div>
        )}

        <form className="dc-composer" autoComplete="off" onSubmit={sendMessage}>
          <input ref={fileInputRef} type="file" hidden onChange={(e) => onPickFile(e.target.files?.[0])} />
          <button type="button" className="dc-composer-btn" title="Đính kèm file" onClick={() => fileInputRef.current?.click()}>＋</button>
          <input
            type="text"
            className="dc-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Nhắn tin tới ${channelIcon}${channelHeading}...`}
            maxLength={1500}
          />
          <button type="button" className="dc-composer-btn" title="Emoji" onClick={() => setShowEmoji((v) => !v)}>😊</button>
          <button type="button" className={`dc-composer-btn${recording ? " is-recording" : ""}`} title="Ghi âm" onClick={recording ? () => stopRecording(false) : startRecording}>🎙️</button>
          <button type="submit" className="dc-send-btn" disabled={sending} aria-label="Gửi tin nhắn">➤</button>
        </form>
      </div>

      {/* Right Members Rail */}
      {showMembers && (
        <aside className="dc-members">
          <p className="dc-category">THÀNH VIÊN — {sidebarMembers.length}</p>
          <div className="dc-members-list">
            {sidebarMembers.map((m) => (
              <button key={m.id} type="button" className="dc-member-btn" onClick={() => onOpenProfile(m)}>
                <span className="dc-avatar dc-avatar-sm" style={{ background: m.avatarColor || "#1D63DC" }}>
                  {initialsOf(m.displayName || m.username)}
                </span>
                <span className={`dc-presence-dot is-${m.presence || "online"}`} />
                <span className="dc-member-info">
                  <strong>{m.displayName}</strong>
                  <small>{m.role === "teacher" ? "👩‍🏫 Giáo viên" : `@${m.username}`}</small>
                </span>
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
