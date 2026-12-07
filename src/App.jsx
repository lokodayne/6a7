import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "./context/I18nContext";
import { useToast } from "./context/ToastContext";
import { apiRequest, getAdminToken, getStoredToken, rememberAccount, setAdminToken, setStoredToken } from "./lib/api";
import SecurityShield from "./components/SecurityShield";
import { AuthModal, DiscordProfileModal } from "./components/Modals";
import { AdminDashboardModal, AdminGateModal } from "./components/AdminModals";
import { ProjectViewerModal } from "./components/ProjectsHub";
import PwaBanner from "./components/PwaBanner";
import NoticeGate from "./components/NoticeGate";
import SiteFx from "./components/SiteFx";
import "./styles/mobile2.css";
import PwaGate, { isStandalone } from "./components/PwaGate";
import { logoSrc } from "./lib/appLogo";
import { useOAuthReturn } from "./components/OAuthButtons";
import { ResetPasswordDialog, TwoFactorStep, useAuthLinks } from "./ui/AccountAuth";
import { Modal } from "./ui/primitives";
import { refreshLooks } from "./app/looks";
import "./styles/cosmetics.css";
import "./styles/extras.css";
import NotifyPrompt, { pushSupported } from "./components/NotifyPrompt";
import { installLinkInterceptor, navigate, useRoute } from "./app/router";
import { usePrefs } from "./app/PrefsContext";
import { SiteDataProvider, useSite } from "./app/SiteDataContext";
import { activity, challengeProgress, todaysChallenges, useActivity } from "./app/activity";
import { installRevealEngine, installScrollEngine } from "./ui/motion";
import { ConfirmProvider, ErrorState, SkeletonGrid } from "./ui/primitives";
import { LightboxProvider } from "./ui/Lightbox";
import { BackToTop, Footer, Header } from "./shell/Shell";
import CommandPalette from "./shell/CommandPalette";
import { BackgroundFX } from "./shell/Effects";
import * as audio from "./shell/audio";

const ChatPage = lazy(() => import("./components/ChatPage"));
const MemberDashboard = lazy(() => import("./components/MemberDashboard"));
const PwaLogin = lazy(() => import("./components/PwaLogin"));
const SpotifyDock = lazy(() => import("./shell/SpotifyDock"));
const PAGES = {
  home: lazy(() => import("./pages/Home")),
  about: lazy(() => import("./pages/About")),
  members: lazy(() => import("./pages/Members")),
  memories: lazy(() => import("./pages/Memories")),
  albums: lazy(() => import("./pages/Albums")),
  events: lazy(() => import("./pages/Events")),
  timeline: lazy(() => import("./pages/Events")), /* Dòng thời gian removed; old links land on Sự kiện */
  guestbook: lazy(() => import("./pages/Guestbook")),
  games: lazy(() => import("./pages/Games")),
  yearbook: lazy(() => import("./pages/Yearbook")),
  settings: lazy(() => import("./pages/Settings")),
  admin: lazy(() => import("./pages/Admin")),
  offline: lazy(() => import("./pages/NotFound")),
  download: lazy(() => import("./pages/Download")),
  notfound: lazy(() => import("./pages/NotFound"))
};

class PageBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prev) {
    if (prev.routeKey !== this.props.routeKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (this.state.error) {
      return (
        <div className="ui-container pg-pad">
          <ErrorState text={String(this.state.error.message || this.state.error)} onRetry={() => window.location.reload()} />
        </div>
      );
    }
    return this.props.children;
  }
}

/* Bảo trì: while an admin has maintenance mode on, everyone except staff sees this page */
function MaintenanceGate({ section, user, onLogin, onLogout, children }) {
  const site = useSite();
  const m = site.flags?.maintenance;
  if (!m?.on || site.viewer?.isStaff || user?.canManage || section === "admin") return children;
  return (
    <div className="mt-screen" role="alert">
      <img src="/assets/header-avatar.jpg" alt="" width="84" height="84" />
      <h1>🛠️ Web đang bảo trì</h1>
      <p>{m.message || "Quản trị viên đang nâng cấp web. Quay lại sau ít phút nhé!"}</p>
      {user ? (
        <button type="button" className="ui-btn is-secondary is-md" onClick={onLogout}>Đăng xuất</button>
      ) : (
        <button type="button" className="ui-btn is-secondary is-md" onClick={onLogin}>Quản trị viên đăng nhập</button>
      )}
    </div>
  );
}

/* Chat-shaped placeholder while the chat bundle downloads */
function ChatSkeleton() {
  return (
    <div className="cx-skel-screen" aria-busy="true" aria-label="Đang mở Chat 6A7">
      <aside><span className="sk sk-av" />{Array.from({ length: 6 }, (_, i) => <span key={i} className="sk sk-line" style={{ width: `${60 + ((i * 17) % 30)}%` }} />)}</aside>
      <main>
        <span className="sk sk-bar" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="sk-msg"><span className="sk sk-av" /><div><span className="sk sk-line" style={{ width: "22%" }} /><span className="sk sk-line" style={{ width: `${40 + ((i * 23) % 45)}%` }} /></div></div>
        ))}
        <span className="sk sk-input" />
      </main>
    </div>
  );
}

function IntroLoader() {
  const site = useSite();
  const [phase, setPhase] = useState(() => (sessionStorage.getItem("6a7_intro") ? "done" : "show"));
  const start = useRef(performance.now());
  useEffect(() => {
    if (phase !== "show") return undefined;
    const ready = site.status !== "loading";
    const elapsed = performance.now() - start.current;
    const wait = ready ? Math.max(0, 650 - elapsed) : 1600 - elapsed;
    const t = window.setTimeout(() => {
      sessionStorage.setItem("6a7_intro", "1");
      setPhase("leaving");
      window.setTimeout(() => setPhase("done"), 650);
    }, Math.max(0, wait));
    return () => window.clearTimeout(t);
  }, [site.status, phase]);
  if (phase === "done") return null;
  return (
    <div className={`intro${phase === "leaving" ? " is-leaving" : ""}`} role="status" aria-label="Đang tải 6A7">
      <div className="intro-core">
        <span className="intro-ring" />
        <img src={logoSrc()} alt="" width="88" height="88" />
      </div>
      <p className="intro-word"><span>6</span><span>A</span><span>7</span></p>
      <span className="intro-bar"><i /></span>
    </div>
  );
}

/* Watches today's challenges and celebrates completions */
function ChallengeWatcher() {
  const act = useActivity();
  const { L } = useI18n();
  const { showToast } = useToast();
  useEffect(() => {
    for (const ch of todaysChallenges()) {
      if (challengeProgress(act, ch) >= ch.goal && !act.daily.done.includes(ch.id)) {
        if (activity.completeChallenge(ch.id)) {
          audio.sfx("success");
          showToast(`🏅 ${L("Hoàn thành thử thách:", "Challenge complete:")} ${L(ch.vi, ch.en)}`, { type: "success" });
        }
      }
    }
  }, [act, L, showToast]);
  return null;
}

function SiteLayout({ route, user, onOpenAuth, onOpenProfile, onLogout, onOpenAdmin, legacyProps }) {
  const { L } = useI18n();
  const site = useSite();
  const { registerSync, replacePrefs } = usePrefs();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    document.body.classList.add("v2");
    document.documentElement.classList.remove("has-cursor", "cursor-out");
    return () => document.body.classList.remove("v2");
  }, []);
  useEffect(() => audio.setSfxEnabled(false), []);

  /* cross-device preference sync for signed-in members */
  useEffect(() => {
    if (!user) {
      registerSync(null);
      return undefined;
    }
    let timer = null;
    let loaded = false;
    apiRequest("/api/v2/me/prefs")
      .then((r) => {
        if (r.prefs) replacePrefs(r.prefs);
      })
      .catch(() => {})
      .finally(() => {
        loaded = true;
      });
    registerSync((p) => {
      if (!loaded) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => apiRequest("/api/v2/me/prefs", { method: "PUT", body: { prefs: p } }).catch(() => {}), 1500);
    });
    return () => {
      window.clearTimeout(timer);
      registerSync(null);
    };
  }, [user?.id, registerSync, replacePrefs]);

  /* keyboard shortcuts: Ctrl/⌘+K or "/" for search */
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* analytics + activity per route + daily coin explore mission ping */
  useEffect(() => {
    activity.visitPage(route.section);
    if (user && (route.section === "memories" || route.section === "guestbook")) {
      apiRequest("/api/coins/ping", { method: "POST", body: { kind: "mem" } }).catch(() => {});
    }
    if (navigator.doNotTrack !== "1") {
      apiRequest("/api/v2/track", { method: "POST", body: { path: `/${route.parts[0] || ""}` } }).catch(() => {});
    }
  }, [route.key, route.section, route.parts, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const Page = PAGES[route.section] || PAGES.notfound;

  return (
    <>
      <BackgroundFX section={route.section} />
      <Header
        user={user}
        onOpenAuth={onOpenAuth}
        onOpenProfile={onOpenProfile}
        onLogout={onLogout}
        onOpenSearch={() => setSearchOpen(true)}
      />
      <main id="main-content" className="pg-main" key={route.path} tabIndex={-1}>
        <PageBoundary routeKey={route.key}>
          <Suspense
            fallback={
              <div className="ui-container pg-pad" aria-busy="true">
                <SkeletonGrid count={6} />
              </div>
            }
          >
            {site.status === "error" ? (
              <div className="ui-container pg-pad">
                <ErrorState onRetry={site.reload} />
              </div>
            ) : (
              <Page route={route} user={user} onOpenAuth={onOpenAuth} onOpenProfile={onOpenProfile} onOpenAdmin={onOpenAdmin} {...legacyProps} />
            )}
          </Suspense>
        </PageBoundary>
      </main>
      <Footer onOpenAdmin={onOpenAdmin} />
      <Suspense fallback={null}><SpotifyDock visible={route.section === "home" || route.section === "about"} /></Suspense>
      <BackToTop />
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <ChallengeWatcher />
      <IntroLoader />
      <span className="sr-only" aria-live="polite">{L("Đã chuyển trang", "Page changed")}</span>
    </>
  );
}

export default function App() {
  const { L } = useI18n();
  const { showToast } = useToast();
  const route = useRoute();

  const [dashTab, setDashTab] = useState(() => {
    try {
      const t = new URLSearchParams(window.location.search).get("tab") || "overview";
      return t === "games" ? "overview" : t;
    } catch {
      return "overview";
    }
  });
  useEffect(() => {
    if (route.section === "dashboard") {
      const qTab = route.query?.tab;
      if (qTab && qTab !== "games") setDashTab(qTab);
      else if (qTab === "games") setDashTab("overview");
    }
  }, [route.section, route.query?.tab]);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [channels, setChannels] = useState([]);
  const [activeChannel, setActiveChannel] = useState("sanh-chung");
  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [friendsData, setFriendsData] = useState({ friends: [], incoming: [], outgoing: [] });
  const [groups, setGroups] = useState([]);
  const [projects, setProjects] = useState([]);
  const [classroomItems, setClassroomItems] = useState([]);
  const [callCounts, setCallCounts] = useState({});
  const [typing, setTyping] = useState([]);
  const [chatPerms, setChatPerms] = useState(null);
  const [messagesFor, setMessagesFor] = useState("");
  const [pendingCall, setPendingCall] = useState("");

  const [authModal, setAuthModal] = useState({ open: false, mode: "login" });
  const [profileTarget, setProfileTarget] = useState(null);
  const [viewerProjectId, setViewerProjectId] = useState("");
  const [adminGateOpen, setAdminGateOpen] = useState(false);
  const [adminDashOpen, setAdminDashOpen] = useState(false);
  const [adminTick, setAdminTick] = useState(0);
  /* Inside the installed app there are no landing pages: only sign-in, dashboard and chat */
  const [pwa, setPwa] = useState(() => isStandalone());
  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const on = () => setPwa(isStandalone());
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  useEffect(() => {
    installLinkInterceptor();
    installRevealEngine();
    installScrollEngine();
  }, []);

  /* Only call a state setter when the data really changed: polling no longer
     re-renders the whole chat (that re-render caused typing lag and scroll jumps). */
  const lastJson = useRef({});
  const setIfChanged = useCallback((key, value, setter) => {
    const json = JSON.stringify(value);
    if (lastJson.current[key] === json) return;
    lastJson.current[key] = json;
    setter(value);
  }, []);

  const fetchBootstrap = useCallback(async (channelId) => {
    try {
      const data = await apiRequest(`/api/bootstrap?channel=${encodeURIComponent(channelId)}`);
      setIfChanged("user", data.user || null, setUser);
      if (Array.isArray(data.channels)) setIfChanged("channels", data.channels, setChannels);
      setIfChanged("messages", Array.isArray(data.messages) ? data.messages : [], setMessages);
      setMessagesFor(data.activeChannel || channelId);
      if (data.chat) setIfChanged("chatPerms", data.chat, setChatPerms);
      setIfChanged("members", Array.isArray(data.members) ? data.members : [], setMembers);
      setIfChanged("submissions", Array.isArray(data.submissions) ? data.submissions : [], setSubmissions);
      setIfChanged("friends", data.friends || { friends: [], incoming: [], outgoing: [] }, setFriendsData);
      setIfChanged("groups", Array.isArray(data.groups) ? data.groups : [], setGroups);
      setIfChanged("projects", Array.isArray(data.projects) ? data.projects : [], setProjects);
      setIfChanged("classroom", Array.isArray(data.classroom) ? data.classroom : [], setClassroomItems);
      setIfChanged("callCounts", data.callCounts || {}, setCallCounts);
    } catch {
    } finally {
      setAuthReady(true);
    }
  }, [setIfChanged]);

  /* Small, frequent sync used by /chat (messages, members, friends, groups, call counts) */
  const syncInFlight = useRef(false);
  const syncAgain = useRef("");
  const syncChat = useCallback(async (channelId) => {
    /* a refresh asked for while one is running runs right after it, instead of being dropped */
    if (syncInFlight.current) {
      syncAgain.current = channelId;
      return;
    }
    syncInFlight.current = true;
    try {
      const data = await apiRequest(`/api/chat/sync?channel=${encodeURIComponent(channelId)}`);
      if (data.activeChannel !== channelId) return;
      setIfChanged("messages", data.messages || [], setMessages);
      setMessagesFor(channelId);
      setIfChanged("members", data.members || [], setMembers);
      setIfChanged("friends", data.friends || { friends: [], incoming: [], outgoing: [] }, setFriendsData);
      setIfChanged("groups", data.groups || [], setGroups);
      setIfChanged("callCounts", data.callCounts || {}, setCallCounts);
      setIfChanged("typing", data.typing || [], setTyping);
      if (data.chat) setIfChanged("chatPerms", data.chat, setChatPerms);
    } catch {
    } finally {
      syncInFlight.current = false;
      const next = syncAgain.current;
      syncAgain.current = "";
      if (next) syncChatRef.current(next);
    }
  }, [setIfChanged]);
  const syncChatRef = useRef(syncChat);
  syncChatRef.current = syncChat;

  const channelRef = useRef(activeChannel);
  channelRef.current = activeChannel;
  /* Stable identity: never changes between renders (an unstable callback was ending calls) */
  const refreshChat = useCallback(() => syncChat(channelRef.current), [syncChat]);
  const refreshAll = useCallback(() => fetchBootstrap(channelRef.current), [fetchBootstrap]);

  const booted = useRef(false);
  useEffect(() => {
    /* switching channels inside chat only needs the light sync */
    if (booted.current && user && route.section === "chat") {
      syncChat(activeChannel);
      return;
    }
    booted.current = true;
    fetchBootstrap(activeChannel);
  }, [activeChannel, fetchBootstrap]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Lightweight polling when in /chat or /dashboard */
  useEffect(() => {
    if ((route.section !== "chat" && route.section !== "dashboard") || !user) return undefined;
    const isChat = route.section === "chat";
    const tick = () => {
      if (document.hidden) return;
      if (isChat) syncChat(activeChannel);
      else fetchBootstrap(activeChannel);
    };
    const id = window.setInterval(tick, isChat ? 1500 : 6000);
    const onVisible = () => !document.hidden && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [route.section, user, activeChannel, fetchBootstrap, syncChat]);

  /* Real online status: heartbeat while the site is open and visible; offline on close */
  useEffect(() => {
    if (!user) return undefined;
    const beat = () => {
      if (document.hidden) return;
      apiRequest("/api/presence", { method: "POST" }).catch(() => {});
      if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    };
    beat();
    const id = window.setInterval(beat, 45000);
    const onVis = () => !document.hidden && beat();
    const onHide = () => {
      const token = getStoredToken();
      if (!token) return;
      fetch("/api/presence?off=1", { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onHide);
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Links from notifications: /chat?channel=…&call=… open that chat (and offer to join the call) */
  const openChatLink = useCallback((url) => {
    try {
      const u = new URL(url, window.location.origin);
      const ch = u.searchParams.get("channel");
      const call = u.searchParams.get("call");
      if (ch) setActiveChannel(ch);
      if (call) setPendingCall(call);
      if (u.pathname.startsWith("/chat")) {
        if (route.section !== "chat") navigate("/chat");
        else if (u.search) window.history.replaceState(null, "", "/chat");
      }
    } catch {}
  }, [route.section]);
  useEffect(() => {
    if (route.section === "chat" && window.location.search) openChatLink(window.location.href);
  }, [route.section]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Messages from the service worker: a tapped notification, or a push that arrived while 6A7 was open */
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;
    const onMsg = (e) => {
      const d = e.data || {};
      if (d.type === "open" && d.url) openChatLink(d.url);
      if (d.type === "push" && d.payload) {
        const p = d.payload;
        const viewing = route.section === "chat" && p.channel === channelRef.current && !document.hidden;
        if (p.type === "call") {
          if (p.room) setPendingCall(p.room);
          showToast(`${p.title}`, { type: "info" });
        } else if (!viewing) {
          showToast(`💬 ${p.title}: ${p.body}`, { type: "info" });
        }
      }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [openChatLink, route.section, showToast]);

  useEffect(() => {
    const staffOk = route.section === "admin" && (user?.isAdmin || user?.canManage || user?.role === "teacher" || getAdminToken());
    if (pwa && user && route.section !== "dashboard" && route.section !== "chat" && !staffOk) navigate("/dashboard", { replace: true });
  }, [pwa, user, route.section]);

  /* /dashboard requires an account */
  useEffect(() => {
    if (authReady && route.section === "dashboard" && !user && !pwa) {
      navigate("/", { replace: true });
      setAuthModal({ open: true, mode: "login" });
    }
  }, [authReady, route.section, user, pwa]);

  const handleAuthSuccess = useCallback(
    (authedUser) => {
      setUser(authedUser);
      showToast(`${L("Chào mừng", "Welcome")}, ${authedUser.displayName || authedUser.username}!`, { type: "success" });
      fetchBootstrap(activeChannel);
    },
    [activeChannel, fetchBootstrap, showToast, L]
  );

  /* Google / Zalo sign-in coming back (accounts with 2FA get the second step first) */
  const [oauth2fa, setOauth2fa] = useState(null);
  useOAuthReturn(
    (data) => {
      if (data.need2fa) {
        setAuthModal((s) => ({ ...s, open: false }));
        setOauth2fa(data);
        return;
      }
      setStoredToken(data.token);
      rememberAccount(data.user, data.token);
      refreshLooks();
      if (data.linked) {
        setUser(data.user);
        showToast(`🔗 Đã liên kết ${data.linked === "google" ? "Google" : "Zalo"}!`, { type: "success" });
        fetchBootstrap(channelRef.current);
      } else {
        handleAuthSuccess(data.user);
        setAuthModal((s) => ({ ...s, open: false }));
        navigate("/dashboard");
      }
    },
    (msg) => showToast(msg, { type: "error" })
  );
  /* links from emails: ?auth=verify&token=… / ?auth=reset&token=… */
  const [resetToken, setResetToken] = useAuthLinks(showToast, () => fetchBootstrap(channelRef.current));

  const handleLogout = useCallback(() => {
    /* this device should stop receiving the signed-out user's notifications */
    if (pushSupported()) {
      const token = getStoredToken();
      navigator.serviceWorker.getRegistration().then((reg) => reg && reg.pushManager.getSubscription()).then((sub) => {
        if (!sub) return;
        fetch("/api/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
        sub.unsubscribe().catch(() => {});
      }).catch(() => {});
    }
    /* end this session on the server too */
    const old = getStoredToken();
    if (old) fetch("/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${old}` } }).catch(() => {});
    setStoredToken("");
    setUser(null);
    if (route.section === "dashboard" || route.section === "chat") navigate("/");
    showToast(L("Đã đăng xuất.", "Signed out."));
    fetchBootstrap("sanh-chung");
  }, [route.section, fetchBootstrap, showToast, L]);

  const handleOpenAdmin = useCallback(() => {
    /* Teachers and the root admin account go straight in; others need account + PIN */
    if (getAdminToken() || user?.role === "teacher" || user?.canManage || user?.isAdmin) navigate("/admin");
    else setAdminGateOpen(true);
  }, [user]);

  const handleAdminUnlocked = useCallback(
    (_adminTok, adminUser) => {
      if (adminUser) setUser(adminUser);
      setAdminGateOpen(false);
      setAdminTick((n) => n + 1);
      navigate("/admin");
      fetchBootstrap(activeChannel);
    },
    [activeChannel, fetchBootstrap]
  );

  const handleLockAdmin = useCallback(() => {
    setAdminToken("");
    setAdminDashOpen(false);
    setAdminTick((n) => n + 1);
    showToast(L("Đã khóa phiên Admin.", "Admin session locked."));
  }, [showToast, L]);

  const legacy = { members, projects, classroomItems, refresh: () => fetchBootstrap(activeChannel) };
  const openAuth = useCallback((mode) => setAuthModal({ open: true, mode: mode || "login" }), []);

  let body;
  if (pwa && !user) {
    body = authReady ? (
      <Suspense fallback={null}>
        <PwaLogin onAuthSuccess={handleAuthSuccess} onToast={(m) => showToast(m)} />
      </Suspense>
    ) : (
      <div className="pl-screen is-loading" aria-busy="true" />
    );
  } else if (route.section === "chat") {
    body = (
      <Suspense fallback={<ChatSkeleton />}>
        <ChatPage
          user={user}
          channels={channels}
          activeChannel={activeChannel}
          onSelectChannel={setActiveChannel}
          messages={messages}
          members={members}
          friendsData={friendsData}
          groups={groups}
          callCounts={callCounts}
          typing={typing}
          chatPerms={chatPerms}
          loading={messagesFor !== activeChannel}
          pendingCall={pendingCall}
          onClearPendingCall={() => setPendingCall("")}
          onRefresh={refreshChat}
          onNavigate={navigate}
          onOpenAuth={openAuth}
          onOpenProfile={setProfileTarget}
          pwa={pwa}
        />
      </Suspense>
    );
  } else if (pwa && user && route.section === "admin") {
    /* Installed app: the admin dashboard gets its own compact shell (no public-site menus) */
    const AdminPage = PAGES.admin;
    body = (
      <div className="pwa-admin">
        <header className="pwa-admin-bar">
          <button type="button" className="pwa-admin-back" onClick={() => navigate("/dashboard")}>
            <span aria-hidden="true">←</span> Dashboard
          </button>
          <strong>🛡️ Admin</strong>
          <button type="button" className="pwa-admin-back" onClick={() => navigate("/chat")}>💬 Chat</button>
        </header>
        <main id="main-content" className="pg-main" tabIndex={-1}>
          <Suspense fallback={<div className="ui-container pg-pad"><SkeletonGrid count={4} /></div>}>
            <PageBoundary routeKey={route.key}>
              <AdminPage
                route={route}
                user={user}
                onOpenAdmin={handleOpenAdmin}
                onOpenLegacyAdmin={() => setAdminDashOpen(true)}
                onLockAdmin={handleLockAdmin}
                adminTick={adminTick}
              />
            </PageBoundary>
          </Suspense>
        </main>
      </div>
    );
  } else if (route.section === "dashboard" && user) {
    body = (
      <Suspense fallback={<div className="ui-container pg-pad"><SkeletonGrid count={4} /></div>}>
      <MemberDashboard
        user={user}
        activeTab={dashTab}
        onSelectTab={setDashTab}
        messages={messages}
        members={members}
        submissions={submissions}
        projects={projects}
        classroomItems={classroomItems}
        onRefresh={() => fetchBootstrap(activeChannel)}
        onNavigate={(p) => navigate(p)}
        onOpenProfile={setProfileTarget}
        onOpenProject={setViewerProjectId}
        onOpenAuth={openAuth}
        onUserUpdated={(u) => setUser(u)}
        onLogout={handleLogout}
        onToast={(m) => showToast(m)}
        onOpenAdmin={handleOpenAdmin}
        pwa={pwa}
      />
      </Suspense>
    );
  } else {
    body = (
      <SiteLayout
        route={route}
        user={user}
        onOpenAuth={openAuth}
        onOpenProfile={setProfileTarget}
        onLogout={handleLogout}
        onOpenAdmin={handleOpenAdmin}
        legacyProps={{
          projects,
          classroomItems,
          onOpenProject: setViewerProjectId,
          onRefreshLegacy: () => fetchBootstrap(activeChannel),
          onOpenLegacyAdmin: () => setAdminDashOpen(true),
          onLockAdmin: handleLockAdmin,
          adminTick
        }}
      />
    );
  }

  return (
    <SiteDataProvider user={user} legacy={legacy}>
      <ConfirmProvider>
        <LightboxProvider>
          <SecurityShield />
          <a className="skip-link" href="#main-content">{L("Chuyển đến nội dung chính", "Skip to main content")}</a>
          <MaintenanceGate section={route.section} user={user} onLogin={() => openAuth("login")} onLogout={handleLogout}>{body}</MaintenanceGate>

          <AuthModal
            open={authModal.open}
            initialMode={authModal.mode}
            onClose={() => setAuthModal((s) => ({ ...s, open: false }))}
            onAuthSuccess={handleAuthSuccess}
          />
          <DiscordProfileModal
            target={profileTarget}
            currentUser={user}
            onClose={() => setProfileTarget(null)}
            onUserUpdated={(u) => {
              setUser(u);
              setProfileTarget(u);
              fetchBootstrap(activeChannel);
            }}
            onSwitchAccount={() => setAuthModal({ open: true, mode: "login" })}
            onLogout={handleLogout}
            onOpenAuth={openAuth}
            onNavigate={navigate}
          />
          <ProjectViewerModal projectId={viewerProjectId} currentUser={user} onClose={() => setViewerProjectId("")} onChanged={() => fetchBootstrap(activeChannel)} />
          <AdminGateModal open={adminGateOpen} currentUser={user} onClose={() => setAdminGateOpen(false)} onUnlocked={handleAdminUnlocked} />
          <AdminDashboardModal open={adminDashOpen} onClose={() => setAdminDashOpen(false)} onLock={handleLockAdmin} onDataChanged={() => fetchBootstrap(activeChannel)} />
          {route.section !== "chat" && !user && !pwa && <PwaBanner />}
          <PwaGate user={user} onLogout={handleLogout} />
          {resetToken && (
            <ResetPasswordDialog
              token={resetToken}
              onClose={() => setResetToken("")}
              onDone={() => {
                setResetToken("");
                setStoredToken("");
                setUser(null);
                showToast("✅ Đã đặt mật khẩu mới. Đăng nhập lại nhé.", { type: "success" });
                openAuth("login");
              }}
            />
          )}
          {oauth2fa && (
            <Modal open onClose={() => setOauth2fa(null)} title="Đăng nhập" size="sm">
              <TwoFactorStep
                challenge={oauth2fa}
                onCancel={() => setOauth2fa(null)}
                onDone={(data) => {
                  setOauth2fa(null);
                  setStoredToken(data.token);
                  rememberAccount(data.user, data.token);
                  refreshLooks();
                  handleAuthSuccess(data.user);
                  navigate("/dashboard");
                }}
              />
            </Modal>
          )}
          {authReady && <NoticeGate user={user} />}
      {authReady && <SiteFx />}
          <NotifyPrompt user={user} onToast={(m) => showToast(m)} />
        </LightboxProvider>
      </ConfirmProvider>
    </SiteDataProvider>
  );
}
