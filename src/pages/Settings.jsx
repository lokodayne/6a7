import DayNightSwitch from "../ui/DayNightSwitch";
import React, { useEffect, useState } from "react";
import Icon from "../components/Icons";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { ACCENTS, usePrefs } from "../app/PrefsContext";
import { activity, useActivity } from "../app/activity";
import { useSite } from "../app/SiteDataContext";
import { usePageMeta } from "../app/meta";
import { apiRequest } from "../lib/api";
import { prepareImage, uploadDataUrl } from "../lib/media";
import { Avatar, Breadcrumbs, Button, PageHero, Segmented, useConfirm } from "../ui/primitives";
import AccountSecurity from "../components/AccountSecurity";
import { PWA_SKIP_KEY, mobilePlatform, pwaSkipped } from "../components/PwaGate";

function Row({ title, desc, children }) {
  return (
    <div className="set-row">
      <div>
        <p className="set-row-title">{title}</p>
        {desc && <p className="set-row-desc">{desc}</p>}
      </div>
      <div className="set-row-ctl">{children}</div>
    </div>
  );
}

function Switch({ checked, onChange, label }) {
  return (
    <span className="ui-switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span />
    </span>
  );
}

export default function Settings({ user, onOpenAuth, onOpenProfile }) {
  const { L, lang, setLang } = useI18n();
  const { showToast } = useToast();
  const confirm = useConfirm();
  const site = useSite();
  const act = useActivity();
  const { prefs, setPref, resetPrefs, lowEnd, lite, reducedMotion } = usePrefs();
  const [installEvt, setInstallEvt] = useState(null);
  const [pwaOff, setPwaOff] = useState(() => pwaSkipped());
  const [busy, setBusy] = useState(false);
  usePageMeta(L("Cài đặt", "Settings"));

  useEffect(() => {
    const on = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    window.addEventListener("beforeinstallprompt", on);
    return () => window.removeEventListener("beforeinstallprompt", on);
  }, []);
  const standalone = window.matchMedia("(display-mode: standalone)").matches;

  const onAvatar = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const p = await prepareImage(file, { maxSide: 512, thumbSide: 128 });
      const m = await uploadDataUrl(p.full.dataUrl, { name: "account-avatar", width: p.full.width, height: p.full.height });
      await apiRequest("/api/v2/me/avatar", { method: "PUT", body: { avatarId: m.id } });
      await site.reload();
      showToast(L("Đã cập nhật ảnh đại diện.", "Avatar updated."), { type: "success" });
    } catch (e) {
      showToast(e.message, { type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const exportMyData = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), prefs, activity: activity.get() }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "6a7-my-data.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHero kicker={L("Cài đặt", "Settings")} title={L("Theo cách của bạn", "Make it yours")} subtitle={L("Mọi tùy chỉnh được lưu trên thiết bị — và đồng bộ khi bạn đăng nhập.", "Settings are saved on this device — and synced when you're signed in.")} />
      <div className="ui-container set-wrap">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Cài đặt", "Settings") }]} />

        <section className="ui-card set-card" data-reveal="up">
          <h2 className="ui-h3">👤 {L("Hồ sơ cá nhân", "Personal profile")}</h2>
          {user ? (
            <Row title={user.displayName} desc={`@${user.username}`}>
              <Avatar name={user.displayName} mediaId={site.accounts[user.id]} size={56} ring />
              <label className={`ui-btn is-secondary is-sm${busy ? " is-loading" : ""}`}>
                <Icon name="upload" size={14} /> {L("Ảnh đại diện", "Avatar")}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => onAvatar(e.target.files?.[0])} />
              </label>
              <Button size="sm" variant="soft" onClick={() => onOpenProfile(user)}>{L("Sửa hồ sơ", "Edit profile")}</Button>
            </Row>
          ) : (
            <Row title={L("Bạn chưa đăng nhập", "You're not signed in")} desc={L("Đăng nhập để đồng bộ tùy chỉnh, bình luận và đăng kỷ niệm.", "Sign in to sync settings, comment and post memories.")}>
              <Button size="sm" onClick={() => onOpenAuth("login")}>{L("Đăng nhập", "Sign in")}</Button>
            </Row>
          )}
        </section>

        <section className="ui-card set-card" data-reveal="up">
          <h2 className="ui-h3">🎨 {L("Giao diện", "Appearance")}</h2>
          <Row title={L("Chủ đề", "Theme")}>
            <div className="st-theme-row">
              <DayNightSwitch scale={0.55} checked={prefs.theme === "dark"} onChange={(v) => setPref("theme", v ? "dark" : "light")} label={L("Chế độ tối", "Dark mode")} />
              <span>{prefs.theme === "dark" ? L("Đang dùng giao diện tối", "Dark theme on") : L("Đang dùng giao diện sáng", "Light theme on")}</span>
            </div>
          </Row>
          <Row title={L("Màu nhấn", "Accent colour")}>
            <div className="set-accents" role="radiogroup" aria-label={L("Màu nhấn", "Accent colour")}>
              {Object.entries(ACCENTS).map(([k, a]) => (
                <button key={k} type="button" role="radio" aria-checked={prefs.accent === k} className={`set-accent${prefs.accent === k ? " is-on" : ""}`} style={{ "--c": a.color }} onClick={() => setPref("accent", k)} title={L(a.label[0], a.label[1])}>
                  <span className="sr-only">{L(a.label[0], a.label[1])}</span>
                </button>
              ))}
            </div>
          </Row>
          <Row title={L("Cỡ chữ", "Font size")} desc={L("Áp dụng cho toàn bộ trang.", "Applies to the whole site.")}>
            <Segmented value={String(prefs.fontScale)} onChange={(v) => setPref("fontScale", Number(v))} label={L("Cỡ chữ", "Font size")} options={[{ value: "0.9", label: "A−" }, { value: "1", label: "A" }, { value: "1.1", label: "A+" }, { value: "1.2", label: "A++" }]} />
          </Row>
          <Row title={L("Ngôn ngữ", "Language")}>
            <Segmented value={lang} onChange={setLang} label={L("Ngôn ngữ", "Language")} options={[{ value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }]} />
          </Row>
        </section>

        <section className="ui-card set-card" data-reveal="up">
          <h2 className="ui-h3">✨ {L("Chuyển động & hiệu ứng", "Motion & effects")}</h2>
          <Row title={L("Giảm chuyển động", "Reduced motion")} desc={L("Theo hệ thống, luôn giảm hoặc luôn bật đầy đủ.", "Follow the system, always reduce, or always full.")}>
            <Segmented value={prefs.motion} onChange={(v) => setPref("motion", v)} label={L("Chuyển động", "Motion")} options={[{ value: "system", label: L("Hệ thống", "System") }, { value: "reduce", label: L("Giảm", "Reduce") }, { value: "full", label: L("Đầy đủ", "Full") }]} />
          </Row>
          <Row
            title={L("Mức hiệu ứng", "Effects level")}
            desc={
              lowEnd && prefs.effects === "auto"
                ? L("Thiết bị được nhận diện là cấu hình nhẹ — hiệu ứng nặng đã tự tắt để tiết kiệm pin.", "This device looks low-powered — heavy effects are off to save battery.")
                : L("Tự động giảm hiệu ứng nặng trên thiết bị yếu.", "Automatically reduces heavy effects on weak devices.")
            }
          >
            <Segmented value={prefs.effects} onChange={(v) => setPref("effects", v)} label={L("Hiệu ứng", "Effects")} options={[{ value: "auto", label: L("Tự động", "Auto") }, { value: "full", label: L("Đầy đủ", "Full") }, { value: "lite", label: L("Nhẹ", "Lite") }]} />
          </Row>
          <Row title={L("Hạt bay lơ lửng", "Floating particles")}>
            <Switch checked={prefs.particles} onChange={(v) => setPref("particles", v)} label={L("Hạt bay", "Particles")} />
          </Row>
          {(lite || reducedMotion) && <p className="ui-note">{L("Đang ở chế độ nhẹ: hiệu ứng 3D và hạt được tắt.", "Lite mode is active: 3D and particle effects are off.")}</p>}
        </section>

        <section className="ui-card set-card" data-reveal="up">
          <h2 className="ui-h3">♿ {L("Trợ năng", "Accessibility")}</h2>
          <Row title={L("Tương phản cao", "High contrast")}>
            <Switch checked={prefs.contrast} onChange={(v) => setPref("contrast", v)} label={L("Tương phản cao", "High contrast")} />
          </Row>
          <Row title={L("Gạch chân liên kết", "Underline links")}>
            <Switch checked={prefs.underlineLinks} onChange={(v) => setPref("underlineLinks", v)} label={L("Gạch chân", "Underline")} />
          </Row>
          <Row title={L("Phím tắt", "Keyboard shortcuts")}>
            <ul className="set-keys">
              <li><kbd>Ctrl</kbd>+<kbd>K</kbd> / <kbd>/</kbd> {L("Tìm kiếm", "Search")}</li>
              <li><kbd>←</kbd><kbd>→</kbd> {L("Chuyển ảnh", "Switch photo")} · <kbd>Space</kbd> {L("Trình chiếu", "Slideshow")} · <kbd>F</kbd> {L("Toàn màn hình", "Fullscreen")}</li>
            </ul>
          </Row>
        </section>

        <AccountSecurity user={user} onSignedOut={() => window.location.assign("/")} />

        <section className="ui-card set-card" data-reveal="up">
          <h2 className="ui-h3">📦 {L("Ứng dụng & dữ liệu", "App & data")}</h2>
          <Row title={L("Cài đặt ứng dụng 6A7", "Install the 6A7 app")} desc={standalone ? L("Bạn đang dùng bản ứng dụng.", "You're using the installed app.") : L("Dùng như ứng dụng, mở nhanh và xem được khi mạng yếu.", "Use it like an app, opens fast and works on weak connections.")}>
            {!standalone && (
              <Button size="sm" icon="download" disabled={!installEvt} onClick={async () => { installEvt.prompt(); await installEvt.userChoice; setInstallEvt(null); }}>
                {installEvt ? L("Cài đặt", "Install") : L("Dùng menu trình duyệt → Thêm vào màn hình chính", "Use browser menu → Add to Home Screen")}
              </Button>
            )}
          </Row>
          {!standalone && mobilePlatform() && (
            <Row title={L("Nhắc cài ứng dụng trên điện thoại", "Ask to install the app on phones")} desc={pwaOff ? L("Đang tắt: bạn dùng 6A7 trên trình duyệt.", "Off: you use 6A7 in the browser.") : L("Đang bật: sau khi đăng nhập sẽ hiện hướng dẫn cài app.", "On: install steps show after sign-in.")}>
              <Button size="sm" variant="ghost" onClick={() => { try { if (pwaOff) localStorage.removeItem(PWA_SKIP_KEY); else localStorage.setItem(PWA_SKIP_KEY, "1"); } catch {} setPwaOff(!pwaOff); }}>
                {pwaOff ? L("Bật lại", "Turn on") : L("Tắt", "Turn off")}
              </Button>
            </Row>
          )}
          <Row title={L("Yêu thích & lịch sử", "Favorites & history")} desc={L(`${act.favorites.length} kỷ niệm yêu thích · ${act.recent.length} đã xem gần đây`, `${act.favorites.length} favorites · ${act.recent.length} recently viewed`)}>
            <Button size="sm" variant="ghost" onClick={() => activity.clearRecent()}>{L("Xóa lịch sử xem", "Clear history")}</Button>
          </Row>
          <Row title={L("Xuất dữ liệu của tôi", "Export my data")}>
            <Button size="sm" variant="secondary" icon="download" onClick={exportMyData}>JSON</Button>
          </Row>
          <Row title={L("Khôi phục mặc định", "Reset to defaults")} desc={L("Đặt lại giao diện, hiệu ứng, huy hiệu và tiến độ thử thách trên thiết bị này.", "Resets appearance, effects, badges and challenge progress on this device.")}>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                if (await confirm({ title: L("Khôi phục mặc định?", "Reset everything?"), text: L("Yêu thích, lịch sử và huy hiệu trên thiết bị này sẽ bị xóa.", "Favorites, history and badges on this device will be cleared."), danger: true })) {
                  resetPrefs();
                  activity.reset();
                  showToast(L("Đã khôi phục mặc định.", "Reset complete."));
                }
              }}
            >
              {L("Khôi phục", "Reset")}
            </Button>
          </Row>
        </section>
      </div>
    </>
  );
}
