import React, { useEffect, useRef, useState } from "react";
import { useToast } from "../context/ToastContext";
import { apiRequest } from "../lib/api";

const ELEMENTS = [
  { z: 1, sym: "H", name: "Hydrogen", mass: "1.008" },
  { z: 2, sym: "He", name: "Helium", mass: "4.003" },
  { z: 6, sym: "C", name: "Carbon", mass: "12.01" },
  { z: 7, sym: "N", name: "Nitrogen", mass: "14.01" },
  { z: 8, sym: "O", name: "Oxygen", mass: "16.00" },
  { z: 11, sym: "Na", name: "Natri", mass: "22.99" },
  { z: 12, sym: "Mg", name: "Magie", mass: "24.31" },
  { z: 13, sym: "Al", name: "Nhôm", mass: "26.98" },
  { z: 16, sym: "S", name: "Lưu huỳnh", mass: "32.06" },
  { z: 17, sym: "Cl", name: "Clo", mass: "35.45" },
  { z: 19, sym: "K", name: "Kali", mass: "39.10" },
  { z: 20, sym: "Ca", name: "Canxi", mass: "40.08" },
  { z: 26, sym: "Fe", name: "Sắt", mass: "55.85" },
  { z: 29, sym: "Cu", name: "Đồng", mass: "63.55" },
  { z: 30, sym: "Zn", name: "Kẽm", mass: "65.38" },
  { z: 47, sym: "Ag", name: "Bạc", mass: "107.9" },
  { z: 79, sym: "Au", name: "Vàng", mass: "197.0" }
];

const VOCAB_BANK = [
  { en: "Classmate", vi: "Bạn cùng lớp", ex: "My classmates in 6A7 are friendly." },
  { en: "Homework", vi: "Bài tập về nhà", ex: "Remember to finish your homework." },
  { en: "Creativity", vi: "Sự sáng tạo", ex: "Art projects inspire creativity." },
  { en: "Teamwork", vi: "Làm việc nhóm", ex: "Good teamwork helps everyone win." },
  { en: "Secondary school", vi: "Trường THCS", ex: "Van Don Secondary School, District 4." },
  { en: "Experiment", vi: "Thí nghiệm", ex: "We did a science experiment today." },
  { en: "Presentation", vi: "Bài thuyết trình", ex: "Prepare your PowerPoint presentation." },
  { en: "Achievement", vi: "Thành tựu", ex: "We celebrate every achievement." }
];

function playBellBeep(freq = 660, ms = 350) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.14;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    window.setTimeout(() => { osc.stop(); ctx.close(); }, ms);
  } catch {}
}

export default function EducationHub({ user, members, classroomItems, onRefresh }) {
  const { showToast } = useToast();
  const [tab, setTab] = useState(user?.role === "teacher" ? "teacher" : "student");

  /* ===== TEACHER TOOLS STATE ===== */
  const [wheelInput, setWheelInput] = useState(
    Array.from({ length: 32 }, (_, i) => `Số ${i + 1}`).join("\n")
  );
  const [pickedStudent, setPickedStudent] = useState("");
  const [groupCount, setGroupCount] = useState(4);
  const [groupsOut, setGroupsOut] = useState([]);

  /* Noise Meter */
  const [noiseOn, setNoiseOn] = useState(false);
  const [noiseDb, setNoiseDb] = useState(0);
  const noiseRef = useRef(null);

  /* Attendance (32 slots) */
  const [attendance, setAttendance] = useState(() => Array.from({ length: 32 }, (_, i) => ({ no: i + 1, status: "present" })));

  /* Seating Chart (4 groups x 4 desks = 16 desks / 32 seats) */
  const [seats, setSeats] = useState(() => Array.from({ length: 16 }, (_, i) => `Bàn ${i + 1} (HS ${i * 2 + 1} & ${i * 2 + 2})`));
  const [swapIdx, setSwapIdx] = useState(-1);

  /* Classroom Bell Countdown */
  const [bellSec, setBellSec] = useState(180);
  const [bellRunning, setBellRunning] = useState(false);

  /* Star Award */
  const [starUser, setStarUser] = useState("");

  /* Classroom Feed Forms (Announcement / Homework / Poll) */
  const [postKind, setPostKind] = useState("announcement");
  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [pollOpts, setPollOpts] = useState("Đồng ý, Cần thảo luận thêm, Có ý kiến khác");

  /* Teaching Whiteboard */
  const wbRef = useRef(null);
  const wbDraw = useRef(false);

  /* ===== STUDENT TOOLS STATE ===== */
  /* Pomodoro */
  const [pomoSec, setPomoSec] = useState(25 * 60);
  const [pomoRun, setPomoRun] = useState(false);
  const [pomoDone, setPomoDone] = useState(() => Number(localStorage.getItem("6a7_pomo_done") || "0"));

  /* Flashcards */
  const [cards, setCards] = useState(() => {
    try { return JSON.parse(localStorage.getItem("6a7_flashcards") || "null") || [{ q: "H2O là công thức của?", a: "Nước" }, { q: "Công thức diện tích hình tròn?", a: "S = π × r²" }]; }
    catch { return [{ q: "H2O là công thức của?", a: "Nước" }]; }
  });
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [newCardQ, setNewCardQ] = useState("");
  const [newCardA, setNewCardA] = useState("");

  /* GPA Calculator (THCS: TX x1, GK x2, CK x3) */
  const [gpaTx, setGpaTx] = useState("9, 8.5, 9");
  const [gpaGk, setGpaGk] = useState("8.5");
  const [gpaCk, setGpaCk] = useState("9");

  /* Scientific Calculator */
  const [calcExpr, setCalcExpr] = useState("");
  const [calcOut, setCalcOut] = useState("0");

  /* Unit Converter */
  const [unitType, setUnitType] = useState("temp");
  const [unitVal, setUnitVal] = useState("100");

  /* Todo + Cornell Notes + Exam Countdown + Timetable */
  const [todos, setTodos] = useState(() => {
    try { return JSON.parse(localStorage.getItem("6a7_todos") || "[]"); } catch { return []; }
  });
  const [todoText, setTodoText] = useState("");
  const [cornell, setCornell] = useState(() => localStorage.getItem("6a7_cornell") || "");
  const [examDate, setExamDate] = useState(() => localStorage.getItem("6a7_exam_date") || "");
  const [timetable, setTimetable] = useState(() => {
    try { return JSON.parse(localStorage.getItem("6a7_tkb") || "{}"); } catch { return {}; }
  });
  const [vocabQuery, setVocabQuery] = useState("");
  const [elemQuery, setElemQuery] = useState("");

  /* Study Soundscape (WebAudio White/Pink noise) */
  const [soundMode, setSoundMode] = useState("off");
  const soundNodeRef = useRef(null);

  /* QR & Certificate Maker */
  const [qrInput, setQrInput] = useState(() => window.location.origin);
  const [certName, setCertName] = useState(user?.displayName || "Học sinh lớp 6A7");
  const [certReason, setCertReason] = useState("Hoàn thành xuất sắc dự án lớp 6A7 – THCS Vân Đồn");
  const certCanvasRef = useRef(null);

  /* Timers */
  useEffect(() => {
    if (!bellRunning) return undefined;
    const t = window.setInterval(() => {
      setBellSec((s) => {
        if (s <= 1) {
          setBellRunning(false);
          playBellBeep(880, 700);
          showToast("🔔 Đã hết thời gian thảo luận!");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [bellRunning, showToast]);

  useEffect(() => {
    if (!pomoRun) return undefined;
    const t = window.setInterval(() => {
      setPomoSec((s) => {
        if (s <= 1) {
          setPomoRun(false);
          playBellBeep(520, 600);
          const nextDone = pomoDone + 1;
          setPomoDone(nextDone);
          localStorage.setItem("6a7_pomo_done", String(nextDone));
          showToast("🎉 Hoàn thành 1 phiên Pomodoro!");
          return 25 * 60;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [pomoRun, pomoDone, showToast]);

  /* Noise Meter Effect */
  useEffect(() => {
    if (!noiseOn) return undefined;
    let stream = null;
    let ctx = null;
    let timer = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        ctx = new AudioCtx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const arr = new Uint8Array(analyser.frequencyBinCount);
        timer = window.setInterval(() => {
          analyser.getByteFrequencyData(arr);
          const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
          setNoiseDb(Math.min(100, Math.round(avg * 1.1)));
        }, 160);
        noiseRef.current = { stream, ctx, timer };
      } catch {
        setNoiseOn(false);
        showToast("Không bật được micro để đo độ ồn.");
      }
    })();
    return () => {
      window.clearInterval(timer);
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      if (ctx) ctx.close().catch(() => {});
    };
  }, [noiseOn, showToast]);

  /* Study Soundscape Effect */
  useEffect(() => {
    if (soundNodeRef.current) {
      try { soundNodeRef.current.ctx.close(); } catch {}
      soundNodeRef.current = null;
    }
    if (soundMode === "off") return undefined;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = soundMode === "rain" ? (lastOut + 0.04 * white) / 1.04 : white * 0.25;
        lastOut = data[i];
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.08;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      soundNodeRef.current = { ctx };
    } catch {}
    return () => {
      if (soundNodeRef.current) {
        try { soundNodeRef.current.ctx.close(); } catch {}
        soundNodeRef.current = null;
      }
    };
  }, [soundMode]);

  /* Helpers */
  const pickRandomStudent = () => {
    const list = wheelInput.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!list.length) return;
    playBellBeep(740, 180);
    setPickedStudent(list[Math.floor(Math.random() * list.length)]);
  };

  const generateGroups = () => {
    const list = wheelInput.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).sort(() => Math.random() - 0.5);
    const k = Math.max(2, Math.min(12, Number(groupCount) || 4));
    const buckets = Array.from({ length: k }, () => []);
    list.forEach((name, idx) => buckets[idx % k].push(name));
    setGroupsOut(buckets);
  };

  const exportAttendanceCsv = () => {
    const csv = "STT,Trạng thái\n" + attendance.map((a) => `${a.no},${a.status}`).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "diem-danh-6a7.csv";
    a.click();
  };

  const postClassroom = async (e) => {
    e.preventDefault();
    if (!postTitle.trim()) return;
    const data =
      postKind === "poll"
        ? { options: pollOpts.split(",").map((s) => s.trim()).filter(Boolean), votes: {} }
        : { body: postBody.trim() };
    try {
      await apiRequest("/api/classroom", { method: "POST", body: { kind: postKind, title: postTitle.trim(), data } });
      showToast("Đã đăng lên Bảng lớp học 6A7!");
      setPostTitle("");
      setPostBody("");
      onRefresh();
    } catch (err) { showToast(err.message); }
  };

  const votePoll = async (itemId, optionIndex) => {
    try {
      await apiRequest("/api/classroom", { method: "POST", body: { action: "vote", itemId, optionIndex } });
      showToast("Đã ghi nhận phiếu bình chọn!");
      onRefresh();
    } catch (err) { showToast(err.message); }
  };

  const awardStar = async (e) => {
    e.preventDefault();
    if (!starUser.trim()) return;
    try {
      const res = await apiRequest("/api/classroom", { method: "POST", body: { action: "award_star", username: starUser.trim(), delta: 1 } });
      showToast(`⭐ Đã tặng 1 sao cho @${res.user.username} (Tổng: ${res.user.stars} sao)!`);
      setStarUser("");
      onRefresh();
    } catch (err) { showToast(err.message); }
  };

  const computeGpa = () => {
    const tx = gpaTx.split(/[,\s]+/).map(Number).filter(Number.isFinite);
    const gk = Number(gpaGk);
    const ck = Number(gpaCk);
    const sum = tx.reduce((a, b) => a + b, 0) + (Number.isFinite(gk) ? gk * 2 : 0) + (Number.isFinite(ck) ? ck * 3 : 0);
    const denom = tx.length + (Number.isFinite(gk) ? 2 : 0) + (Number.isFinite(ck) ? 3 : 0);
    return denom ? (sum / denom).toFixed(2) : "0.00";
  };

  const runSciCalc = () => {
    try {
      const safe = calcExpr
        .replace(/sqrt\(/g, "Math.sqrt(")
        .replace(/sin\(/g, "Math.sin(")
        .replace(/cos\(/g, "Math.cos(")
        .replace(/pi/gi, "Math.PI")
        .replace(/\^/g, "**");
      if (!/^[0-9+\-*/().,\sMathsqrtincoPI]+$/.test(safe)) { setCalcOut("Lỗi"); return; }
      const val = Function(`"use strict"; return (${safe});`)();
      setCalcOut(Number.isFinite(val) ? String(Number(val.toFixed(6))) : "Lỗi");
    } catch { setCalcOut("Lỗi"); }
  };

  const convertUnit = () => {
    const n = Number(unitVal) || 0;
    if (unitType === "temp") return `${n}°C = ${(n * 9 / 5 + 32).toFixed(1)}°F = ${(n + 273.15).toFixed(2)} K`;
    if (unitType === "len") return `${n} m = ${(n * 100).toFixed(1)} cm = ${(n / 1000).toFixed(4)} km`;
    if (unitType === "mass") return `${n} kg = ${(n * 1000).toFixed(0)} g = ${(n * 2.20462).toFixed(2)} lb`;
    return `${n} km/h = ${(n / 3.6).toFixed(2)} m/s`;
  };

  const generateCertificate = () => {
    const c = certCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 640, 400);
    grad.addColorStop(0, "#eff6ff");
    grad.addColorStop(1, "#dbeafe");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 400);
    ctx.strokeStyle = "#0f2547";
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, 608, 368);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, 584, 344);
    ctx.fillStyle = "#0f2547";
    ctx.textAlign = "center";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("GIẤY KHEN TẬP THỂ 6A7 – THCS VÂN ĐỒN", 320, 96);
    ctx.font = "18px sans-serif";
    ctx.fillStyle = "#1d63dc";
    ctx.fillText("Trân trọng tuyên dương", 320, 145);
    ctx.font = "bold 34px sans-serif";
    ctx.fillStyle = "#0f172a";
    ctx.fillText(certName || "Học sinh 6A7", 320, 205);
    ctx.font = "17px sans-serif";
    ctx.fillStyle = "#334155";
    ctx.fillText(certReason.slice(0, 58), 320, 255);
    ctx.font = "italic 14px sans-serif";
    ctx.fillText(`Quận 4, TP. Hồ Chí Minh • ${new Date().toLocaleDateString("vi-VN")}`, 320, 325);
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `giay-khen-6a7.png`;
    a.click();
    showToast("🏅 Đã tạo và tải Giấy khen 6A7!");
  };

  const daysUntilExam = examDate ? Math.ceil((new Date(examDate).getTime() - Date.now()) / 86400000) : null;
  const feedItems = (classroomItems || []).filter((i) => i.kind !== "arcade_score");

  return (
    <div className="dash-pane">
      <div className="dash-pane-intro">
        <h3>🎓 Trung Tâm Giáo Viên &amp; Học Sinh 6A7 (50+ Tính Năng Lớp Học Thông Minh)</h3>
        <p>Đầy đủ công cụ giảng dạy trực quan cho Giáo viên và góc tự học khoa học cho Học sinh lớp 6A7 – THCS Vân Đồn.</p>
      </div>

      <div className="eco-tabs">
        <button type="button" className={`eco-tab${tab === "teacher" ? " is-active" : ""}`} onClick={() => setTab("teacher")}>👩‍🏫 Công cụ Giáo viên</button>
        <button type="button" className={`eco-tab${tab === "student" ? " is-active" : ""}`} onClick={() => setTab("student")}>🎒 Góc Học tập Học sinh</button>
        <button type="button" className={`eco-tab${tab === "feed" ? " is-active" : ""}`} onClick={() => setTab("feed")}>📢 Bảng Lớp &amp; Bình Chọn ({feedItems.length})</button>
      </div>

      {/* ================= TAB 1: TEACHER TOOLS ================= */}
      {tab === "teacher" && (
        <div className="eco-grid-2">
          <div className="eco-card">
            <span className="eco-badge is-teacher">GIÁO VIÊN</span>
            <h4>🎡 Vòng Quay Gọi Tên &amp; Chia Tổ Tự Động</h4>
            <textarea className="eco-textarea" rows={4} value={wheelInput} onChange={(e) => setWheelInput(e.target.value)} />
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <button type="button" className="eco-btn is-primary" onClick={pickRandomStudent}>🎲 Gọi ngẫu nhiên</button>
              <input type="number" min="2" max="10" className="eco-input" style={{ width: 70 }} value={groupCount} onChange={(e) => setGroupCount(e.target.value)} />
              <button type="button" className="eco-btn" onClick={generateGroups}>👥 Chia {groupCount} nhóm</button>
            </div>
            {pickedStudent && <p style={{ marginTop: 10, fontSize: "1.1rem", fontWeight: 800, color: "#1d63dc" }}>🎯 Mời bạn: {pickedStudent}</p>}
            {groupsOut.length > 0 && (
              <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
                {groupsOut.map((g, i) => <div key={i} style={{ fontSize: "0.82rem", background: "#f1f5f9", padding: 6, borderRadius: 8 }}><strong>Nhóm {i + 1}:</strong> {g.join(", ")}</div>)}
              </div>
            )}
          </div>

          <div className="eco-card">
            <span className="eco-badge is-teacher">GIÁO VIÊN</span>
            <h4>🎙️ Đo Độ Ồn Lớp Học &amp; 🔔 Chuông Thảo Luận</h4>
            <div style={{ marginBottom: 12 }}>
              <div style={{ height: 18, borderRadius: 99, background: "#e2e8f0", overflow: "hidden", marginBottom: 8 }}>
                <div style={{ width: `${noiseDb}%`, height: "100%", background: noiseDb > 70 ? "#ef4444" : noiseDb > 45 ? "#f59e0b" : "#22c55e" }} />
              </div>
              <button type="button" className="eco-btn" onClick={() => setNoiseOn((v) => !v)}>
                {noiseOn ? `Đang đo: ${noiseDb} dB (Tắt)` : "🎙️ Bật đo độ ồn Micro"}
              </button>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "1.2rem" }}>{`${String(Math.floor(bellSec / 60)).padStart(2, "0")}:${String(bellSec % 60).padStart(2, "0")}`}</strong>
              <button type="button" className="eco-btn is-primary" onClick={() => setBellRunning((v) => !v)}>{bellRunning ? "Tạm dừng" : "▶ Đếm ngược"}</button>
              <button type="button" className="eco-btn" onClick={() => { setBellRunning(false); setBellSec(180); }}>3 phút</button>
              <button type="button" className="eco-btn" onClick={() => playBellBeep(880, 450)}>🔔 Rung chuông</button>
            </div>
          </div>

          <div className="eco-card">
            <span className="eco-badge is-teacher">GIÁO VIÊN</span>
            <h4>📋 Điểm Danh 32 Học Sinh (Xuất CSV)</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 4, marginBottom: 10 }}>
              {attendance.map((a, idx) => (
                <button
                  key={a.no}
                  type="button"
                  style={{
                    padding: "6px 0", borderRadius: 8, border: 0, fontWeight: 700, cursor: "pointer",
                    background: a.status === "present" ? "#dcfce7" : a.status === "late" ? "#fef3c7" : "#fee2e2",
                    color: "#0f172a"
                  }}
                  onClick={() => setAttendance((arr) => arr.map((x, i) => (i === idx ? { ...x, status: x.status === "present" ? "late" : x.status === "late" ? "absent" : "present" } : x)))}
                  title="Nhấn để đổi: Có mặt / Đi trễ / Vắng"
                >
                  {a.no}
                </button>
              ))}
            </div>
            <p style={{ fontSize: "0.8rem" }}>
              🟢 Có mặt: {attendance.filter((a) => a.status === "present").length} • 🟡 Trễ: {attendance.filter((a) => a.status === "late").length} • 🔴 Vắng: {attendance.filter((a) => a.status === "absent").length}
            </p>
            <button type="button" className="eco-btn is-primary" onClick={exportAttendanceCsv}>⬇ Xuất CSV điểm danh</button>
          </div>

          <div className="eco-card">
            <span className="eco-badge is-teacher">GIÁO VIÊN</span>
            <h4>⭐ Tặng Sao Tuyên Dương &amp; Sơ Đồ Chỗ Ngồi</h4>
            <form style={{ display: "flex", gap: 8, marginBottom: 12 }} onSubmit={awardStar}>
              <input type="text" className="eco-input" value={starUser} onChange={(e) => setStarUser(e.target.value)} placeholder="Nhập @username học sinh nhận sao..." />
              <button type="submit" className="eco-btn is-primary">⭐ Tặng sao</button>
            </form>
            <p style={{ fontSize: "0.8rem" }}>Nhấn 2 bàn bất kỳ để hoán đổi sơ đồ chỗ ngồi lớp 6A7:</p>
            <div className="mini-grid-4">
              {seats.map((label, i) => (
                <button
                  key={i}
                  type="button"
                  className={`seat-card${swapIdx === i ? " is-picked" : ""}`}
                  onClick={() => {
                    if (swapIdx === -1) setSwapIdx(i);
                    else {
                      const next = seats.slice();
                      [next[swapIdx], next[i]] = [next[i], next[swapIdx]];
                      setSeats(next);
                      setSwapIdx(-1);
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="eco-card" style={{ gridColumn: "1 / -1" }}>
            <span className="eco-badge is-teacher">GIÁO VIÊN</span>
            <h4>🧑‍🏫 Bảng Trắng Giảng Dạy Trực Tuyến</h4>
            <canvas
              ref={wbRef}
              width={720}
              height={220}
              className="paint-canvas"
              style={{ height: 220, background: "#ffffff" }}
              onMouseDown={(e) => {
                wbDraw.current = true;
                const r = wbRef.current.getBoundingClientRect();
                const ctx = wbRef.current.getContext("2d");
                ctx.beginPath();
                ctx.moveTo(((e.clientX - r.left) / r.width) * 720, ((e.clientY - r.top) / r.height) * 220);
              }}
              onMouseMove={(e) => {
                if (!wbDraw.current) return;
                const r = wbRef.current.getBoundingClientRect();
                const ctx = wbRef.current.getContext("2d");
                ctx.strokeStyle = "#0f2547";
                ctx.lineWidth = 3;
                ctx.lineTo(((e.clientX - r.left) / r.width) * 720, ((e.clientY - r.top) / r.height) * 220);
                ctx.stroke();
              }}
              onMouseUp={() => { wbDraw.current = false; }}
            />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" className="eco-btn" onClick={() => wbRef.current?.getContext("2d").clearRect(0, 0, 720, 220)}>🗑 Xóa bảng</button>
              <button type="button" className="eco-btn is-primary" onClick={() => {
                const a = document.createElement("a");
                a.href = wbRef.current.toDataURL("image/png");
                a.download = "bang-trang-6a7.png";
                a.click();
              }}>⬇ Tải ảnh bảng</button>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: STUDENT STUDY TOOLS ================= */}
      {tab === "student" && (
        <div className="eco-grid-2">
          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>⏱️ Pomodoro Tập Trung &amp; 🎧 Âm Thanh Học Bài</h4>
            <div style={{ fontSize: "2rem", fontWeight: 800, color: "#1d63dc", marginBottom: 8 }}>
              {`${String(Math.floor(pomoSec / 60)).padStart(2, "0")}:${String(pomoSec % 60).padStart(2, "0")}`}
            </div>
            <p>Đã hoàn thành: <strong>{pomoDone}</strong> phiên học</p>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
              <button type="button" className="eco-btn is-primary" onClick={() => setPomoRun((v) => !v)}>{pomoRun ? "Tạm dừng" : "▶ Bắt đầu 25p"}</button>
              <button type="button" className="eco-btn" onClick={() => { setPomoRun(false); setPomoSec(5 * 60); }}>Nghỉ 5p</button>
              <button type="button" className="eco-btn" onClick={() => setSoundMode(soundMode === "rain" ? "off" : "rain")}>
                {soundMode === "rain" ? "🔇 Tắt tiếng mưa" : "🌧️ Tiếng mưa nhẹ"}
              </button>
              <button type="button" className="eco-btn" onClick={() => setSoundMode(soundMode === "white" ? "off" : "white")}>
                {soundMode === "white" ? "🔇 Tắt White Noise" : "🎧 White Noise"}
              </button>
            </div>
          </div>

          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>🃏 Thẻ Ghi Nhớ Flashcards ({cards.length} thẻ)</h4>
            <button
              type="button"
              onClick={() => setCardFlipped((f) => !f)}
              style={{ width: "100%", padding: 18, borderRadius: 14, border: "2px solid #bfdbfe", background: cardFlipped ? "#dbeafe" : "#f8fafc", cursor: "pointer", fontWeight: 700, fontSize: "1rem", marginBottom: 8 }}
            >
              {cards[cardIdx] ? (cardFlipped ? `💡 ${cards[cardIdx].a}` : `❓ ${cards[cardIdx].q}`) : "Thêm thẻ mới"}
            </button>
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              <button type="button" className="eco-btn" onClick={() => { setCardFlipped(false); setCardIdx((i) => (i + 1) % Math.max(1, cards.length)); }}>Thẻ tiếp →</button>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input className="eco-input" value={newCardQ} onChange={(e) => setNewCardQ(e.target.value)} placeholder="Câu hỏi..." />
              <input className="eco-input" value={newCardA} onChange={(e) => setNewCardA(e.target.value)} placeholder="Đáp án..." />
              <button type="button" className="eco-btn is-primary" onClick={() => {
                if (!newCardQ.trim() || !newCardA.trim()) return;
                const next = [...cards, { q: newCardQ.trim(), a: newCardA.trim() }];
                setCards(next);
                localStorage.setItem("6a7_flashcards", JSON.stringify(next));
                setNewCardQ(""); setNewCardA("");
              }}>+</button>
            </div>
          </div>

          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>📊 Tính Điểm TB THCS (ĐĐGtx, GK×2, CK×3)</h4>
            <div style={{ display: "grid", gap: 8 }}>
              <input className="eco-input" value={gpaTx} onChange={(e) => setGpaTx(e.target.value)} placeholder="Điểm TX cách nhau dấu phẩy (vd: 9, 8.5, 9)" />
              <div style={{ display: "flex", gap: 8 }}>
                <input className="eco-input" value={gpaGk} onChange={(e) => setGpaGk(e.target.value)} placeholder="Điểm Giữa kỳ" />
                <input className="eco-input" value={gpaCk} onChange={(e) => setGpaCk(e.target.value)} placeholder="Điểm Cuối kỳ" />
              </div>
              <strong style={{ fontSize: "1.15rem", color: "#1d63dc" }}>Điểm TB Môn: {computeGpa()}</strong>
            </div>
          </div>

          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>🧮 Máy Tính Khoa Học &amp; 📏 Đổi Đơn Vị</h4>
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              <input className="eco-input" value={calcExpr} onChange={(e) => setCalcExpr(e.target.value)} placeholder="vd: sqrt(144) + 2^5" />
              <button type="button" className="eco-btn is-primary" onClick={runSciCalc}>=</button>
            </div>
            <p>Kết quả: <strong>{calcOut}</strong></p>
            <div style={{ display: "flex", gap: 6 }}>
              <select className="eco-select" value={unitType} onChange={(e) => setUnitType(e.target.value)}>
                <option value="temp">Nhiệt độ (°C)</option>
                <option value="len">Độ dài (m)</option>
                <option value="mass">Khối lượng (kg)</option>
                <option value="speed">Vận tốc (km/h)</option>
              </select>
              <input className="eco-input" type="number" value={unitVal} onChange={(e) => setUnitVal(e.target.value)} />
            </div>
            <p style={{ marginTop: 6, fontWeight: 700 }}>{convertUnit()}</p>
          </div>

          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>✅ Todo Việc Cần Làm &amp; 📅 Đếm Ngược Ngày Thi</h4>
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              <input className="eco-input" value={todoText} onChange={(e) => setTodoText(e.target.value)} placeholder="Thêm bài tập cần làm..." />
              <button type="button" className="eco-btn is-primary" onClick={() => {
                if (!todoText.trim()) return;
                const next = [{ id: Date.now(), text: todoText.trim(), done: false }, ...todos];
                setTodos(next);
                localStorage.setItem("6a7_todos", JSON.stringify(next));
                setTodoText("");
              }}>+</button>
            </div>
            {todos.slice(0, 6).map((td) => (
              <label key={td.id} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4, fontSize: "0.86rem" }}>
                <input type="checkbox" checked={td.done} onChange={() => {
                  const next = todos.map((x) => (x.id === td.id ? { ...x, done: !x.done } : x));
                  setTodos(next);
                  localStorage.setItem("6a7_todos", JSON.stringify(next));
                }} />
                <span style={{ textDecoration: td.done ? "line-through" : "none" }}>{td.text}</span>
              </label>
            ))}
            <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center" }}>
              <input type="date" className="eco-input" value={examDate} onChange={(e) => { setExamDate(e.target.value); localStorage.setItem("6a7_exam_date", e.target.value); }} />
              {daysUntilExam !== null && <strong>{daysUntilExam >= 0 ? `Còn ${daysUntilExam} ngày` : "Đã qua"}</strong>}
            </div>
          </div>

          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>🧪 Bảng Tuần Hoàn Mini &amp; 📖 Sổ Tay Anh – Việt</h4>
            <input className="eco-input" value={elemQuery} onChange={(e) => setElemQuery(e.target.value)} placeholder="Tìm nguyên tố (O, Fe, Na, Vàng)..." style={{ marginBottom: 8 }} />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {ELEMENTS.filter((el) => !elemQuery || el.sym.toLowerCase().includes(elemQuery.toLowerCase()) || el.name.toLowerCase().includes(elemQuery.toLowerCase())).slice(0, 8).map((el) => (
                <span key={el.z} className="eco-badge" style={{ margin: 0 }}>{el.z} • {el.sym} ({el.name}: {el.mass})</span>
              ))}
            </div>
            <input className="eco-input" value={vocabQuery} onChange={(e) => setVocabQuery(e.target.value)} placeholder="Tra từ vựng Anh–Việt..." style={{ marginBottom: 6 }} />
            {VOCAB_BANK.filter((v) => !vocabQuery || v.en.toLowerCase().includes(vocabQuery.toLowerCase()) || v.vi.toLowerCase().includes(vocabQuery.toLowerCase())).slice(0, 3).map((v) => (
              <p key={v.en} style={{ margin: "2px 0", fontSize: "0.84rem" }}><strong>{v.en}</strong> — {v.vi}</p>
            ))}
          </div>

          <div className="eco-card">
            <span className="eco-badge">HỌC SINH</span>
            <h4>📅 Thời Khóa Biểu Cá Nhân &amp; 📝 Ghi Chú Cornell</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginBottom: 8 }}>
              {["T2", "T3", "T4", "T5", "T6", "T7"].map((day) => (
                <input
                  key={day}
                  className="eco-input"
                  value={timetable[day] || ""}
                  onChange={(e) => {
                    const next = { ...timetable, [day]: e.target.value };
                    setTimetable(next);
                    localStorage.setItem("6a7_tkb", JSON.stringify(next));
                  }}
                  placeholder={`${day}: Toán, Văn...`}
                />
              ))}
            </div>
            <textarea
              className="eco-textarea"
              rows={3}
              value={cornell}
              onChange={(e) => { setCornell(e.target.value); localStorage.setItem("6a7_cornell", e.target.value); }}
              placeholder="Ghi chú bài học theo phương pháp Cornell (Ý chính • Chi tiết • Tóm tắt)..."
            />
          </div>

          <div className="eco-card">
            <span className="eco-badge">SÁNG TẠO</span>
            <h4>🏅 Tạo Giấy Khen 6A7 (Tải PNG) &amp; 🔗 Tạo Link QR</h4>
            <input className="eco-input" style={{ marginBottom: 6 }} value={certName} onChange={(e) => setCertName(e.target.value)} placeholder="Tên người nhận giấy khen..." />
            <input className="eco-input" style={{ marginBottom: 8 }} value={certReason} onChange={(e) => setCertReason(e.target.value)} placeholder="Nội dung tuyên dương..." />
            <canvas ref={certCanvasRef} width={640} height={400} style={{ display: "none" }} />
            <button type="button" className="eco-btn is-primary" onClick={generateCertificate} style={{ marginBottom: 10 }}>🏅 Tạo &amp; Tải Giấy Khen PNG</button>
            <input className="eco-input" value={qrInput} onChange={(e) => setQrInput(e.target.value)} placeholder="Nhập link bài làm để tạo QR..." />
            <p style={{ fontSize: "0.8rem", marginTop: 4 }}>
              Link chia sẻ nhanh: <a href={qrInput} target="_blank" rel="noopener noreferrer">{qrInput}</a>
            </p>
          </div>
        </div>
      )}

      {/* ================= TAB 3: CLASSROOM BOARD (ANNOUNCEMENTS, HOMEWORK, POLLS) ================= */}
      {tab === "feed" && (
        <div className="eco-grid-2">
          <form className="eco-card" style={{ display: "grid", gap: 10 }} onSubmit={postClassroom}>
            <h4>📢 Đăng Thông Báo / Giao Bài Tập / Tạo Bình Chọn</h4>
            <select className="eco-select" value={postKind} onChange={(e) => setPostKind(e.target.value)}>
              <option value="announcement">📢 Thông báo lớp 6A7</option>
              <option value="homework">📚 Giao Bài Tập &amp; Hạn Nộp</option>
              <option value="poll">📊 Tạo Bình Chọn / Trắc Nghiệm Nhanh</option>
            </select>
            <input className="eco-input" value={postTitle} onChange={(e) => setPostTitle(e.target.value)} placeholder="Tiêu đề..." required />
            {postKind === "poll" ? (
              <input className="eco-input" value={pollOpts} onChange={(e) => setPollOpts(e.target.value)} placeholder="Các lựa chọn cách nhau dấu phẩy..." />
            ) : (
              <textarea className="eco-textarea" rows={3} value={postBody} onChange={(e) => setPostBody(e.target.value)} placeholder="Nội dung chi tiết / Hạn nộp..." />
            )}
            <button type="submit" className="eco-btn is-primary">Đăng lên bảng lớp</button>
          </form>

          <div style={{ display: "grid", gap: 12 }}>
            {feedItems.length === 0 ? (
              <div className="eco-card"><p>Chưa có thông báo hay bình chọn nào trên bảng lớp.</p></div>
            ) : (
              feedItems.map((item) => (
                <div key={item.id} className="eco-card">
                  <span className="eco-badge">{item.kind === "homework" ? "📚 BÀI TẬP" : item.kind === "poll" ? "📊 BÌNH CHỌN" : "📢 THÔNG BÁO"}</span>
                  <h4>{item.title}</h4>
                  <p style={{ fontSize: "0.8rem" }}>Đăng bởi {item.authorDisplayName} (@{item.authorUsername})</p>
                  {item.data?.body && <p>{item.data.body}</p>}
                  {item.kind === "poll" && Array.isArray(item.data?.options) && (
                    <div style={{ display: "grid", gap: 6 }}>
                      {item.data.options.map((opt, idx) => {
                        const votes = Object.values(item.data.votes || {}).filter((v) => v === idx).length;
                        return (
                          <button key={idx} type="button" className="eco-btn" style={{ justifyContent: "space-between" }} onClick={() => votePoll(item.id, idx)}>
                            <span>{opt}</span>
                            <strong>{votes} phiếu</strong>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
