import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, getStoredToken } from "../../lib/api";

/* ==========================================================================
   Voice / video call engine (WebRTC mesh + HTTP-polling signaling).

   Fixes for "giật giật, ra vô":
   - Never torn down by parent re-renders (no unstable deps; cleanup only on unmount).
   - Perfect negotiation: both sides may offer; the "polite" peer yields on collision,
     so connections no longer get stuck after simultaneous offers.
   - ICE candidates that arrive before the offer are buffered, not dropped.
   - One stable MediaStream per remote peer -> media elements are never re-created.
   - A peer is removed only after it is missing from 3 polls in a row (no flicker).
   - Failed connections restart ICE automatically.
   - Polls every 900 ms while connecting, 2 s once everyone is connected,
     never overlapping; leaves cleanly on tab close.
   ========================================================================== */

function iceServers() {
  const list = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
  const env = import.meta.env || {};
  if (env.VITE_TURN_URL) {
    list.push({ urls: String(env.VITE_TURN_URL).split(","), username: env.VITE_TURN_USERNAME || "", credential: env.VITE_TURN_CREDENTIAL || "" });
  }
  return list;
}

export function useCall({ user, onError }) {
  const [room, setRoom] = useState("");
  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [localStream, setLocalStream] = useState(null);
  const [remote, setRemote] = useState({}); // peerId -> { stream, state }
  const [phase, setPhase] = useState("idle"); // idle | connecting | live

  const s = useRef({
    room: "",
    me: "",
    stream: null,
    camTrack: null,
    screenTrack: null,
    peers: {}, // peerId -> { pc, polite, makingOffer, ignoreOffer, pendingIce, stream }
    missing: {}, // peerId -> consecutive polls absent
    timer: 0,
    polling: false,
    muted: false,
    video: false,
    gen: 0
  }).current;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const send = useCallback(
    (to, type, data) =>
      apiRequest("/api/call/signal", { method: "POST", body: { channel: s.room, fromPeerId: s.me, toPeerId: to, type, data } }).catch(() => {}),
    [s]
  );

  const publishRemote = useCallback(() => {
    const out = {};
    for (const [id, p] of Object.entries(s.peers)) out[id] = { stream: p.stream, state: p.pc.connectionState };
    setRemote(out);
    const states = Object.values(s.peers).map((p) => p.pc.connectionState);
    setPhase(states.length && states.some((st) => st !== "connected") ? "connecting" : "live");
  }, [s]);

  const closePeer = useCallback(
    (id) => {
      const p = s.peers[id];
      if (!p) return;
      try {
        p.pc.close();
      } catch {}
      delete s.peers[id];
      delete s.missing[id];
      publishRemote();
    },
    [s, publishRemote]
  );

  const getPeer = useCallback(
    (id) => {
      if (s.peers[id]) return s.peers[id];
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      const peer = { pc, polite: s.me < id, makingOffer: false, ignoreOffer: false, pendingIce: [], stream: new MediaStream() };
      s.peers[id] = peer;

      if (s.stream) for (const t of s.stream.getTracks()) pc.addTrack(t, s.stream);
      if (s.screenTrack) pc.addTrack(s.screenTrack, s.stream);

      pc.onnegotiationneeded = async () => {
        try {
          peer.makingOffer = true;
          await pc.setLocalDescription();
          send(id, "offer", pc.localDescription);
        } catch {
        } finally {
          peer.makingOffer = false;
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate) send(id, "ice", ev.candidate);
      };
      pc.ontrack = (ev) => {
        if (!peer.stream.getTracks().includes(ev.track)) peer.stream.addTrack(ev.track);
        ev.track.onended = () => peer.stream.removeTrack(ev.track);
        publishRemote();
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") {
          try {
            pc.restartIce();
          } catch {}
        }
        publishRemote();
      };
      publishRemote();
      return peer;
    },
    [s, send, publishRemote]
  );

  const handleSignal = useCallback(
    async (sig) => {
      const peer = getPeer(sig.fromPeerId);
      const pc = peer.pc;
      try {
        if (sig.type === "offer" || sig.type === "answer") {
          const desc = sig.data;
          if (desc.type === "offer") {
            const collision = peer.makingOffer || pc.signalingState !== "stable";
            peer.ignoreOffer = !peer.polite && collision;
            if (peer.ignoreOffer) return;
            await pc.setRemoteDescription(desc);
            await pc.setLocalDescription();
            send(sig.fromPeerId, "answer", pc.localDescription);
          } else if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(desc);
          }
          const queued = peer.pendingIce.splice(0);
          for (const c of queued) await pc.addIceCandidate(c).catch(() => {});
        } else if (sig.type === "ice" && sig.data) {
          if (pc.remoteDescription) await pc.addIceCandidate(sig.data).catch(() => {});
          else peer.pendingIce.push(sig.data);
        }
      } catch {}
    },
    [getPeer, send]
  );

  const poll = useCallback(async () => {
    if (!s.room || s.polling) return;
    s.polling = true;
    const gen = s.gen;
    try {
      const q = new URLSearchParams({ channel: s.room, peerId: s.me, muted: s.muted ? "1" : "0", video: s.video ? "1" : "0" });
      const data = await apiRequest(`/api/call/poll?${q}`);
      if (gen !== s.gen) return;
      const list = data.participants || [];
      setParticipants((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      const present = new Set(list.map((p) => p.peerId));
      for (const p of list) {
        if (p.peerId === s.me) continue;
        s.missing[p.peerId] = 0;
        getPeer(p.peerId);
      }
      for (const id of Object.keys(s.peers)) {
        if (present.has(id)) continue;
        s.missing[id] = (s.missing[id] || 0) + 1;
        if (s.missing[id] >= 3) closePeer(id);
      }
      for (const sig of data.signals || []) await handleSignal(sig);
      /* nobody came: hang up by itself (1 min for a direct call, 3 min for a group room) */
      const others = list.filter((p) => p.peerId !== s.me).length;
      if (others > 0) s.aloneSince = 0;
      else if (!s.aloneSince) s.aloneSince = Date.now();
      else if (Date.now() - s.aloneSince > (String(s.room).startsWith("dm:") ? 60000 : 180000)) {
        s.aloneSince = 0;
        onErrorRef.current?.("Không ai tham gia nên cuộc gọi đã tự kết thúc.");
        leaveRef.current?.();
        return;
      }
    } catch {
    } finally {
      s.polling = false;
      if (gen === s.gen && s.room) {
        const settled = Object.values(s.peers).every((p) => p.pc.connectionState === "connected");
        s.timer = window.setTimeout(poll, settled ? 2000 : 900);
      }
    }
  }, [s, getPeer, closePeer, handleSignal]);

  const leaveRef = useRef(null);
  const leave = useCallback(async () => {
    const prevRoom = s.room;
    const prevMe = s.me;
    s.gen++;
    window.clearTimeout(s.timer);
    for (const id of Object.keys(s.peers)) closePeer(id);
    for (const t of s.stream ? s.stream.getTracks() : []) t.stop();
    if (s.screenTrack) s.screenTrack.stop();
    Object.assign(s, { room: "", me: "", stream: null, camTrack: null, screenTrack: null, peers: {}, missing: {}, muted: false, video: false });
    setRoom("");
    setParticipants([]);
    setRemote({});
    setLocalStream(null);
    setSharing(false);
    setVideoOn(false);
    setMuted(false);
    setPhase("idle");
    s.aloneSince = 0;
    if (prevRoom && prevMe) await apiRequest("/api/call/leave", { method: "POST", body: { channel: prevRoom, peerId: prevMe } }).catch(() => {});
  }, [s, closePeer]);
  leaveRef.current = leave;

  const join = useCallback(
    async (roomId, withVideo) => {
      if (!user) return false;
      if (s.room === roomId) return true;
      if (s.room) await leave();
      if (!navigator.mediaDevices?.getUserMedia) {
        onErrorRef.current?.("Trình duyệt cần HTTPS hoặc localhost để gọi thoại/video.");
        return false;
      }
      const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio, video: withVideo ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { max: 24 } } : false });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
          withVideo = false;
        } catch {
          onErrorRef.current?.("Không thể truy cập micro/camera. Hãy cho phép quyền micro trong trình duyệt.");
          return false;
        }
      }
      s.gen++;
      Object.assign(s, {
        room: roomId,
        me: `p-${user.id}-${Math.random().toString(36).slice(2, 8)}`,
        stream,
        camTrack: stream.getVideoTracks()[0] || null,
        muted: false,
        video: Boolean(withVideo)
      });
      setLocalStream(stream);
      setRoom(roomId);
      setVideoOn(Boolean(withVideo));
      setMuted(false);
      setPhase("connecting");
      try {
        const res = await apiRequest("/api/call/join", { method: "POST", body: { channel: roomId, peerId: s.me, muted: false, video: Boolean(withVideo) } });
        setParticipants(res.participants || []);
      } catch (err) {
        onErrorRef.current?.(err.message);
        await leave();
        return false;
      }
      poll();
      return true;
    },
    [user, s, leave, poll]
  );

  const toggleMute = useCallback(() => {
    if (!s.stream) return;
    s.muted = !s.muted;
    for (const t of s.stream.getAudioTracks()) t.enabled = !s.muted;
    setMuted(s.muted);
  }, [s]);

  const toggleVideo = useCallback(async () => {
    if (!s.stream) return;
    if (s.camTrack) {
      s.video = !s.video;
      s.camTrack.enabled = s.video;
      setVideoOn(s.video);
      return;
    }
    try {
      const cam = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { max: 24 } } });
      const track = cam.getVideoTracks()[0];
      s.camTrack = track;
      s.stream.addTrack(track);
      for (const p of Object.values(s.peers)) p.pc.addTrack(track, s.stream);
      s.video = true;
      setVideoOn(true);
      setLocalStream(new MediaStream(s.stream.getTracks()));
    } catch {
      onErrorRef.current?.("Không thể bật camera.");
    }
  }, [s]);

  const toggleShare = useCallback(async () => {
    if (!s.stream) return;
    if (s.screenTrack) {
      s.screenTrack.stop();
      for (const p of Object.values(s.peers)) {
        const sender = p.pc.getSenders().find((x) => x.track === s.screenTrack);
        if (sender) p.pc.removeTrack(sender);
      }
      s.screenTrack = null;
      setSharing(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onErrorRef.current?.("Thiết bị này không hỗ trợ chia sẻ màn hình.");
      return;
    }
    try {
      const disp = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 } }, audio: false });
      const track = disp.getVideoTracks()[0];
      s.screenTrack = track;
      for (const p of Object.values(s.peers)) p.pc.addTrack(track, s.stream);
      track.onended = () => {
        if (s.screenTrack === track) toggleShare();
      };
      setSharing(true);
    } catch {}
  }, [s]);

  /* Leave cleanly when the tab closes; cleanup only on unmount */
  useEffect(() => {
    const onHide = () => {
      if (!s.room || !s.me) return;
      const token = getStoredToken();
      fetch("/api/call/leave", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ channel: s.room, peerId: s.me })
      }).catch(() => {});
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      leave();
    };
  }, [s, leave]);

  return {
    room,
    inCall: Boolean(room),
    phase,
    muted,
    videoOn,
    sharing,
    participants,
    localStream,
    remote,
    myPeerId: s.me,
    join,
    leave,
    toggleMute,
    toggleVideo,
    toggleShare
  };
}

/* Shared speaking detector: one AudioContext, ~6 checks per second */
let audioCtx = null;
export function useSpeaking(stream) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!stream || !stream.getAudioTracks().length) return undefined;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return undefined;
    audioCtx = audioCtx || new AC();
    let src;
    let analyser;
    try {
      src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
    } catch {
      return undefined;
    }
    const data = new Uint8Array(analyser.frequencyBinCount);
    let last = false;
    const id = window.setInterval(() => {
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const now = sum / data.length > 18;
      if (now !== last) {
        last = now;
        setSpeaking(now);
      }
    }, 160);
    return () => {
      window.clearInterval(id);
      try {
        src.disconnect();
      } catch {}
    };
  }, [stream]);
  return speaking;
}
