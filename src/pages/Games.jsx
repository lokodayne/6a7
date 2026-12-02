import React, { Suspense, lazy, useMemo, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { memorySrc, memoryThumb, useSite } from "../app/SiteDataContext";
import { BADGES, activity, challengeProgress, todaysChallenges, useActivity } from "../app/activity";
import { navigate } from "../app/router";
import { usePageMeta } from "../app/meta";
import { apiRequest } from "../lib/api";
import { Breadcrumbs, Button, EmptyState, Field, PageHero, SectionHead, Segmented, SkeletonGrid, formatDate } from "../ui/primitives";
import { memTitle } from "../ui/memory";
import { useLightbox } from "../ui/Lightbox";
import { nextBirthday } from "./shared";
import { sfx } from "../shell/audio";

const GamesHub = lazy(() => import("../components/GamesHub"));

const shuffle = (a) => {
  const x = a.slice();
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

/* Build quiz questions from real class data only */
function buildClassQuiz(students, L, lang) {
  const qs = [];
  const pick4 = (correct, pool, label) => shuffle([correct, ...shuffle(pool.filter((p) => p.id !== correct.id)).slice(0, 3)]).map((s) => ({ id: s.id, label: label(s) }));
  students.forEach((s) => {
    if (s.nickname) qs.push({ q: L(`Biệt danh “${s.nickname}” là của ai?`, `Whose nickname is “${s.nickname}”?`), options: pick4(s, students, (x) => x.name), answer: s.id });
    const bd = nextBirthday(s.birthday);
    if (bd) qs.push({ q: L(`Ai sinh ngày ${bd.day}/${bd.month}?`, `Whose birthday is on ${bd.month}/${bd.day}?`), options: pick4(s, students, (x) => x.name), answer: s.id });
    if (s.classRole) qs.push({ q: L(`Ai giữ vai trò “${s.classRole}”?`, `Who is the class's “${s.classRole}”?`), options: pick4(s, students.filter((x) => x.classRole !== s.classRole || x.id === s.id), (x) => x.name), answer: s.id });
    if ((s.interests || []).length) {
      const i = s.interests[0];
      const others = students.filter((x) => !(x.interests || []).includes(i));
      if (others.length >= 3) qs.push({ q: L(`Ai có sở thích “${i}”?`, `Who loves “${i}”?`), options: pick4(s, [s, ...others], (x) => x.name), answer: s.id });
    }
  });
  return shuffle(qs.filter((q) => q.options.length === 4)).slice(0, 8);
}

function buildMemoryQuiz(memories, L, lang) {
  const imgs = memories.filter((m) => m.kind === "image");
  const qs = [];
  imgs.forEach((m) => {
    const others = shuffle(imgs.filter((x) => x.id !== m.id && memTitle(x, lang) !== memTitle(m, lang))).slice(0, 3);
    if (others.length === 3) qs.push({ q: L("Bức ảnh này tên là gì?", "What is this photo called?"), img: memoryThumb(m) || memorySrc(m), options: shuffle([m, ...others]).map((x) => ({ id: x.id, label: memTitle(x, lang) })), answer: m.id });
    if (m.takenAt) {
      const dated = shuffle(imgs.filter((x) => x.takenAt && x.takenAt.slice(0, 7) !== m.takenAt.slice(0, 7))).slice(0, 3);
      if (dated.length === 3) {
        const fmt = (x) => formatDate(x.takenAt, lang, { month: "long", year: "numeric" });
        qs.push({ q: L("Khoảnh khắc này diễn ra khi nào?", "When did this moment happen?"), img: memoryThumb(m) || memorySrc(m), options: shuffle([m, ...dated]).map((x) => ({ id: x.id, label: fmt(x) })), answer: m.id });
      }
    }
  });
  return shuffle(qs).slice(0, 8);
}

function buildTriviaQuiz(site, L, lang) {
  const school = site.settings.schoolName || "THCS Vân Đồn";
  const count = Number(site.settings.memberCount) || 32;
  const countOpts = Array.from(new Set([count, count + 4, Math.max(20, count - 4), count + 8]))
    .slice(0, 4)
    .map((n) => ({ id: String(n), label: L(`${n} thành viên`, `${n} members`) }));
  const base = [
    {
      q: L("Tập thể lớp 6A7 thuộc ngôi trường nào?", "Which school does Class 6A7 belong to?"),
      options: shuffle([
        { id: "ok", label: school },
        { id: "d1", label: "THCS Khánh Hội" },
        { id: "d2", label: "THCS Quang Trung" },
        { id: "d3", label: "THCS Chi Lăng" }
      ]),
      answer: "ok"
    },
    {
      q: L("Trường THCS Vân Đồn nằm ở khu vực nào tại TP. Hồ Chí Minh?", "Where in Ho Chi Minh City is Van Don Secondary School located?"),
      options: shuffle([
        { id: "ok", label: L("Quận 4", "District 4") },
        { id: "d1", label: L("Quận 1", "District 1") },
        { id: "d2", label: L("Quận 3", "District 3") },
        { id: "d3", label: L("Quận 7", "District 7") }
      ]),
      answer: "ok"
    },
    {
      q: L("Câu khẩu hiệu kỷ niệm đặc trưng của lớp 6A7 là gì?", "What is Class 6A7's signature motto?"),
      options: shuffle([
        { id: "ok", label: "Memories never fade." },
        { id: "d1", label: "Study hard, play harder." },
        { id: "d2", label: "Together we fly." },
        { id: "d3", label: "Forever young 6A7." }
      ]),
      answer: "ok"
    },
    {
      q: L("Kênh YouTube chính thức của lớp 6A7 có tên người dùng là gì?", "What is Class 6A7's official YouTube handle?"),
      options: shuffle([
        { id: "ok", label: "@lop6a7.truongthcsvd" },
        { id: "d1", label: "@6a7vandon_official" },
        { id: "d2", label: "@lop6a7_hcm" },
        { id: "d3", label: "@thcsvandon6a7tv" }
      ]),
      answer: "ok"
    },
    {
      q: L("Kênh TikTok chính thức của lớp 6A7 là gì?", "What is Class 6A7's official TikTok handle?"),
      options: shuffle([
        { id: "ok", label: "@6a7thcsvandon" },
        { id: "d1", label: "@lop6a7_q4" },
        { id: "d2", label: "@6a7memories" },
        { id: "d3", label: "@vandon6a7" }
      ]),
      answer: "ok"
    },
    {
      q: L("Sĩ số tập thể lớp 6A7 được ghi nhận trên website hiện là bao nhiêu?", "How many members are recorded for Class 6A7 on the website?"),
      options: shuffle(countOpts),
      answer: String(count)
    }
  ];
  const classQs = buildClassQuiz(site.students, L, lang);
  const memQs = buildMemoryQuiz(site.published, L, lang);
  const combined = shuffle([...base, ...classQs.slice(0, 2), ...memQs.slice(0, 2)]);
  return combined.slice(0, 8);
}

function Quiz() {
  const { L, lang } = useI18n();
  const site = useSite();
  const act = useActivity();
  const [kind, setKind] = useState("trivia");
  const [qs, setQs] = useState(null);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState(null);
  const start = (k = kind) => {
    const list =
      k === "trivia"
        ? buildTriviaQuiz(site, L, lang)
        : k === "class"
          ? buildClassQuiz(site.students, L, lang)
          : buildMemoryQuiz(site.published, L, lang);
    setQs(list);
    setI(0);
    setScore(0);
    setPicked(null);
  };
  const choose = (opt) => {
    if (picked) return;
    setPicked(opt.id);
    const ok = opt.id === qs[i].answer;
    if (ok) setScore((s) => s + 1);
    sfx(ok ? "success" : "error");
    window.setTimeout(() => {
      if (i + 1 < qs.length) {
        setI(i + 1);
        setPicked(null);
      } else {
        setI(qs.length);
        const final = score + (ok ? 1 : 0);
        activity.bump("quizzes");
        activity.setQuizBest(kind, Math.round((final / qs.length) * 100));
      }
    }, 900);
  };
  const ready = qs && qs.length >= 3;
  const done = qs && i >= qs.length;
  const q = qs && qs[i];
  return (
    <div className="gm-quiz ui-card">
      <div className="ui-row" style={{ justifyContent: "space-between" }}>
        <Segmented
          value={kind}
          onChange={(k) => { setKind(k); setQs(null); }}
          label={L("Loại câu đố", "Quiz type")}
          options={[
            { value: "trivia", label: L("Đố vui 6A7", "6A7 Trivia") },
            { value: "class", label: L("Đố về lớp", "Class quiz") },
            { value: "memory", label: L("Đố kỷ niệm", "Memory quiz") }
          ]}
        />
        {act.quizBest[kind] !== undefined && <span className="ui-muted">🏆 {L("Kỷ lục", "Best")}: {act.quizBest[kind]}%</span>}
      </div>
      {!qs ? (
        <div className="gm-quiz-start">
          <p>
            {kind === "trivia"
              ? L("Thử thách trí nhớ với những sự thật thú vị về tập thể 6A7 – THCS Vân Đồn và dữ liệu thật trên website!", "Test what you know about Class 6A7 – Van Don Secondary School and live class data!")
              : kind === "class"
                ? L("Bạn hiểu các bạn cùng lớp đến đâu? Câu hỏi được tạo từ hồ sơ thật của lớp.", "How well do you know your classmates? Questions come from real class profiles.")
                : L("Nhớ được bao nhiêu kỷ niệm? Câu hỏi được tạo từ ảnh thật của lớp.", "How many memories do you remember? Questions come from real class photos.")}
          </p>
          <Button size="lg" icon="play" onClick={() => start()}>{L("Bắt đầu", "Start")}</Button>
        </div>
      ) : !ready ? (
        <EmptyState icon="🧩" title={L("Chưa đủ dữ liệu để tạo câu đố", "Not enough data for a quiz yet")} text={kind === "class" ? L("Cần ít nhất 4 hồ sơ thành viên có biệt danh, ngày sinh, vai trò hoặc sở thích.", "Needs at least 4 member profiles with nicknames, birthdays, roles or interests.") : L("Cần ít nhất 4 ảnh kỷ niệm (tốt nhất là có ngày chụp).", "Needs at least 4 memory photos (ideally with dates).")} />
      ) : done ? (
        <div className="gm-quiz-done">
          <span className="gm-score-ring" style={{ "--p": score / qs.length }}><strong>{score}/{qs.length}</strong></span>
          <h3>{score === qs.length ? L("Hoàn hảo! 🎉", "Perfect! 🎉") : score >= qs.length / 2 ? L("Rất tốt! 👏", "Great job! 👏") : L("Cố lên lần sau nhé! 💪", "Better luck next time! 💪")}</h3>
          <Button icon="undo" onClick={() => start()}>{L("Chơi lại", "Play again")}</Button>
        </div>
      ) : (
        <div className="gm-q" key={i}>
          <div className="gm-q-progress"><i style={{ width: `${(i / qs.length) * 100}%` }} /></div>
          <p className="ui-muted">{L("Câu", "Question")} {i + 1}/{qs.length} · {L("Điểm", "Score")} {score}</p>
          {q.img && <img src={q.img} alt="" className="gm-q-img" />}
          <h3 className="gm-q-text">{q.q}</h3>
          <div className="gm-opts">
            {q.options.map((o) => (
              <button key={o.id} type="button" className={`gm-opt${picked ? (o.id === q.answer ? " is-right" : o.id === picked ? " is-wrong" : " is-dim") : ""}`} onClick={() => choose(o)} disabled={Boolean(picked)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Polls({ user, onOpenAuth }) {
  const { L } = useI18n();
  const { showToast } = useToast();
  const site = useSite();
  const [title, setTitle] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const vote = async (p, idx) => {
    if (!user) return onOpenAuth("login");
    try {
      await apiRequest("/api/classroom", { method: "POST", body: { action: "vote", itemId: p.id, optionIndex: idx } });
      sfx("success");
      site.refreshLegacy();
    } catch (e) {
      showToast(e.message, { type: "error" });
    }
  };
  const create = async (e) => {
    e.preventDefault();
    const clean = opts.map((o) => o.trim()).filter(Boolean);
    if (!title.trim()) return setErr(L("Nhập câu hỏi.", "Enter a question."));
    if (clean.length < 2) return setErr(L("Cần ít nhất 2 lựa chọn.", "Add at least 2 options."));
    setBusy(true);
    try {
      await apiRequest("/api/classroom", { method: "POST", body: { kind: "poll", title, data: { options: clean, votes: {} } } });
      setTitle("");
      setOpts(["", ""]);
      setErr("");
      site.refreshLegacy();
      showToast(L("Đã tạo bình chọn.", "Poll created."), { type: "success" });
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="gm-polls">
      <div className="gm-poll-list">
        {site.polls.length ? (
          site.polls.map((p) => {
            const votes = p.data?.votes || {};
            const total = Object.keys(votes).length;
            const mine = user ? votes[user.id] : undefined;
            return (
              <div key={p.id} className="ui-card gm-poll" data-reveal="up">
                <strong>🗳️ {p.title}</strong>
                <small className="ui-muted">{p.authorDisplayName} · {L(`${total} lượt bình chọn`, `${total} votes`)}</small>
                <div className="gm-poll-opts">
                  {(p.data?.options || []).map((o, idx) => {
                    const n = Object.values(votes).filter((v) => v === idx).length;
                    const pct = total ? Math.round((n / total) * 100) : 0;
                    return (
                      <button key={idx} type="button" className={`gm-poll-opt${mine === idx ? " is-mine" : ""}`} onClick={() => vote(p, idx)} aria-pressed={mine === idx}>
                        <span className="gm-poll-bar" style={{ width: `${mine !== undefined ? pct : 0}%` }} />
                        <span className="gm-poll-label">{o}</span>
                        {mine !== undefined && <span className="gm-poll-pct">{pct}%</span>}
                      </button>
                    );
                  })}
                </div>
                {mine === undefined && <small className="ui-muted">{L("Bình chọn để xem kết quả.", "Vote to see results.")}</small>}
              </div>
            );
          })
        ) : (
          <EmptyState icon="🗳️" title={L("Chưa có cuộc bình chọn", "No polls yet")} text={L("Hãy tạo cuộc bình chọn đầu tiên cho lớp!", "Create the class's first poll!")} />
        )}
      </div>
      <form className="ui-card gm-poll-form" onSubmit={create}>
        <h3 className="ui-h3">{L("Tạo bình chọn mới", "New poll")}</h3>
        {!user ? (
          <Button onClick={() => onOpenAuth("login")}>{L("Đăng nhập để tạo", "Sign in to create")}</Button>
        ) : (
          <>
            <Field label={L("Câu hỏi", "Question")} id="pl-q" error={err}><input id="pl-q" className="ui-input" maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            {opts.map((o, i) => (
              <input key={i} className="ui-input" style={{ marginBottom: 8 }} value={o} maxLength={80} placeholder={L(`Lựa chọn ${i + 1}`, `Option ${i + 1}`)} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
            ))}
            <div className="ui-row">
              {opts.length < 6 && <Button variant="ghost" size="sm" icon="plus" onClick={() => setOpts([...opts, ""])}>{L("Thêm lựa chọn", "Add option")}</Button>}
              <Button type="submit" size="sm" icon="check" loading={busy}>{L("Tạo", "Create")}</Button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

function RandomMemoryPicker() {
  const { L, lang } = useI18n();
  const site = useSite();
  const lb = useLightbox();
  const [m, setM] = useState(null);
  const [spin, setSpin] = useState(false);
  const go = () => {
    const pool = site.published;
    if (!pool.length) return;
    setSpin(true);
    let n = 0;
    const id = window.setInterval(() => {
      setM(pool[Math.floor(Math.random() * pool.length)]);
      sfx("tap");
      if (++n > 10) {
        window.clearInterval(id);
        setSpin(false);
        activity.bump("randomDiscover");
        sfx("success");
      }
    }, 80);
  };
  return (
    <div className="ui-card gm-rand">
      <h3 className="ui-h3">🎲 {L("Bốc thăm kỷ niệm", "Memory lucky draw")}</h3>
      <button type="button" className={`gm-rand-face${spin ? " is-spinning" : ""}`} onClick={() => m && !spin && lb.open([m])} aria-label={m ? memTitle(m, lang) : L("Chưa bốc", "Not drawn yet")}>
        {m ? <img src={memoryThumb(m) || memorySrc(m)} alt="" /> : <span>?</span>}
      </button>
      {m && !spin && <p><strong>{memTitle(m, lang)}</strong></p>}
      <Button icon="sparkles" onClick={go} loading={spin} disabled={!site.published.length}>{L("Bốc thăm", "Draw")}</Button>
    </div>
  );
}

export default function Games({ user, onOpenAuth, projects, classroomItems, onRefreshLegacy, onOpenProject }) {
  const { L } = useI18n();
  const act = useActivity();
  usePageMeta(L("Trò chơi", "Games"), L("Đố vui, minigame, bình chọn và thử thách mỗi ngày của lớp 6A7.", "Quizzes, mini-games, polls and daily challenges for Class 6A7."));
  const challenges = useMemo(() => todaysChallenges(), []);
  const earned = BADGES.filter((b) => b.test(act));
  return (
    <>
      <PageHero kicker={L("Trò chơi", "Games")} title={L("Vừa chơi vừa nhớ", "Play and remember")} subtitle={L("Thử thách mỗi ngày, huy hiệu, đố vui về lớp, bình chọn và 10 minigame.", "Daily challenges, badges, class quizzes, polls and 10 mini-games.")}>
        <Button icon="star" href="#quiz">{L("Chơi đố vui", "Play a quiz")}</Button>
        <Button variant="secondary" icon="gamepad" href="#arcade">Minigame</Button>
      </PageHero>
      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Trò chơi", "Games") }]} />

        <section className="gm-top">
          <div className="ui-card is-neu gm-daily" data-reveal="up">
            <div className="ui-row" style={{ justifyContent: "space-between" }}>
              <h2 className="ui-h3">🎯 {L("Thử thách hôm nay", "Today's challenges")}</h2>
              <span className="gm-streak" title={L("Chuỗi ngày ghé thăm", "Visit streak")}>🔥 {act.streak?.count || 0}</span>
            </div>
            <ul>
              {challenges.map((ch) => {
                const p = challengeProgress(act, ch);
                const done = act.daily.done.includes(ch.id);
                return (
                  <li key={ch.id} className={done ? "is-done" : ""}>
                    <a href={ch.href}>
                      <span className="gm-check" aria-hidden="true">{done ? "✓" : ""}</span>
                      <span className="gm-ch-label">{L(ch.vi, ch.en)}</span>
                      <span className="gm-ch-bar"><i style={{ width: `${(p / ch.goal) * 100}%` }} /></span>
                      <small>{p}/{ch.goal}</small>
                    </a>
                  </li>
                );
              })}
            </ul>
            <p className="ui-muted" style={{ fontSize: "0.82rem", margin: 0 }}>{L("Tiến độ được lưu trên thiết bị này và làm mới mỗi ngày.", "Progress is saved on this device and resets daily.")}</p>
          </div>
          <div className="ui-card gm-badges" data-reveal="up" style={{ "--d": "80ms" }}>
            <h2 className="ui-h3">🏅 {L("Huy hiệu", "Badges")} <span className="ui-muted">({earned.length}/{BADGES.length})</span></h2>
            <ul>
              {BADGES.map((b) => {
                const on = b.test(act);
                return (
                  <li key={b.id} className={on ? "is-on" : ""} title={L(b.descVi, b.descEn)}>
                    <span className="gm-badge-ico" aria-hidden="true">{b.icon}</span>
                    <strong>{L(b.vi, b.en)}</strong>
                    <small>{L(b.descVi, b.descEn)}</small>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="pg-section is-tight" id="quiz">
          <SectionHead kicker={L("Đố vui", "Quizzes")} title={L("Bạn nhớ được bao nhiêu?", "How much do you remember?")} />
          <div className="gm-quiz-row">
            <Quiz />
            <div className="gm-side">
              <RandomMemoryPicker />
              <div className="ui-card gm-rand">
                <h3 className="ui-h3">🎯 {L("Chọn ngẫu nhiên một bạn", "Random classmate")}</h3>
                <p className="ui-muted">{L("Dùng khi cần chọn người trả lời, trực nhật hay may mắn hôm nay!", "Pick who answers next, who's on duty — or today's lucky one!")}</p>
                <Button variant="secondary" icon="users" onClick={() => navigate("/members?pick=1")}>{L("Mở vòng quay", "Open the picker")}</Button>
              </div>
            </div>
          </div>
        </section>

        <section className="pg-section is-tight" id="polls">
          <SectionHead kicker={L("Bình chọn", "Polls")} title={L("Cả lớp cùng quyết định", "Decide together")} />
          <Polls user={user} onOpenAuth={onOpenAuth} />
        </section>

        <section className="pg-section is-tight gm-arcade" id="arcade" onClickCapture={(e) => { if (e.target.closest(".eco-btn") && /Chơi ngay|Chơi/.test(e.target.textContent || "")) activity.bump("gamesPlayed"); }}>
          <SectionHead kicker="Arcade" title={L("10 minigame & Camera AR", "10 mini-games & camera AR")} subtitle={!user ? L("Đăng nhập để lưu điểm lên bảng xếp hạng lớp.", "Sign in to save your score to the class leaderboard.") : ""} />
          <Suspense fallback={<SkeletonGrid count={3} h={180} />}>
            <GamesHub projects={projects} classroomItems={classroomItems} onRefresh={onRefreshLegacy} onOpenProject={onOpenProject} />
          </Suspense>
        </section>
      </div>
    </>
  );
}
