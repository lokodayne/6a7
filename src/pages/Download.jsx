import React, { useEffect, useMemo, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { usePageMeta } from "../app/meta";
import { apiRequest } from "../lib/api";
import { Breadcrumbs, Button, PageHero, Skeleton } from "../ui/primitives";
import { mobilePlatform } from "../components/PwaGate";

/* /download — the 6A7 apps. Files come from the latest GitHub release (built by .github/workflows/apps.yml). */

const OS = {
  windows: { icon: "🪟", name: "Windows", need: "Windows 10 / 11 (64-bit)" },
  mac: { icon: "🍎", name: "macOS", need: "macOS 10.15 trở lên · Intel & Apple Silicon" },
  linux: { icon: "🐧", name: "Linux", need: "Ubuntu, Debian, Fedora…" },
  android: { icon: "🤖", name: "Android", need: "Android 7 trở lên" }
};
const HELP = {
  windows: "Nếu Windows hiện “Windows đã bảo vệ máy tính của bạn”, bấm “Thông tin thêm” → “Vẫn chạy”. App chưa mua chứng chỉ ký số nên Windows chưa nhận ra.",
  mac: "Lần đầu mở: chuột phải vào app 6A7 → “Mở” → “Mở”. Nếu báo app “bị hỏng”, mở Terminal và chạy: xattr -cr /Applications/6A7.app",
  linux: "AppImage: chuột phải → Properties → cho phép chạy như chương trình. Hoặc cài .deb (Ubuntu/Debian) / .rpm (Fedora).",
  android: "Mở tệp .apk vừa tải → cho phép “Cài ứng dụng không rõ nguồn gốc” cho trình duyệt → Cài đặt."
};
/* best file first for each platform */
const ORDER = { EXE: 0, MSI: 1, DMG: 0, AppImage: 0, DEB: 1, RPM: 2, APK: 0 };

function detectOs() {
  const m = mobilePlatform();
  if (m === "android") return "android";
  if (m === "iphone" || m === "ipad") return "ios";
  const ua = navigator.userAgent || "";
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "mac";
  if (/Linux|X11|CrOS/i.test(ua)) return "linux";
  return "windows";
}
const mb = (b) => `${(b / 1048576).toFixed(b > 10485760 ? 0 : 1)} MB`;

export default function Download() {
  const { L } = useI18n();
  usePageMeta(L("Tải ứng dụng", "Get the app"), L("Tải ứng dụng 6A7 cho Windows, macOS, Linux và Android.", "Get the 6A7 app for Windows, macOS, Linux and Android."));
  const [rel, setRel] = useState(null);
  const [err, setErr] = useState(false);
  const mine = useMemo(detectOs, []);

  useEffect(() => {
    apiRequest("/api/app/releases").then(setRel).catch(() => setErr(true));
  }, []);

  const byOs = useMemo(() => {
    const out = { windows: [], mac: [], linux: [], android: [] };
    for (const a of rel?.assets || []) out[a.os]?.push(a);
    for (const k of Object.keys(out)) out[k].sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9));
    return out;
  }, [rel]);
  const primary = mine !== "ios" ? byOs[mine]?.[0] : null;
  const ready = rel && rel.ok;

  return (
    <div className="dl-page">
      <PageHero
        kicker={L("Ứng dụng", "Apps")}
        title={L("Mang 6A7 lên mọi thiết bị", "6A7 on every device")}
        subtitle={L("Chat, gọi video, kỷ niệm và bảng điều khiển trong một ứng dụng riêng — không cần mở trình duyệt.", "Chat, video calls, memories and your dashboard in one app — no browser needed.")}
      >
        {!rel && !err ? (
          <Skeleton w={260} h={48} r={999} />
        ) : mine === "ios" ? (
          <p className="dl-ios-note">📱 {L("iPhone / iPad: mở web trong Safari → nút Chia sẻ → “Thêm vào MH chính”.", "iPhone / iPad: open the site in Safari → Share → “Add to Home Screen”.")}</p>
        ) : primary ? (
          <div className="dl-hero-cta">
            <Button size="lg" href={primary.url} icon="download" data-native="">
              {L(`Tải cho ${OS[mine].name}`, `Download for ${OS[mine].name}`)}
            </Button>
            <small>{primary.kind} · {mb(primary.size)} · {L("phiên bản", "version")} {primary.version || rel.version}</small>
          </div>
        ) : (
          <p className="dl-ios-note">⏳ {L("Bản đầu tiên đang được chuẩn bị. Quay lại sau ít phút nhé!", "The first build is being prepared. Check back in a few minutes!")}</p>
        )}
      </PageHero>

      <div className="ui-container">
        <Breadcrumbs items={[{ label: L("Trang chủ", "Home"), href: "/" }, { label: L("Tải ứng dụng", "Get the app") }]} />

        <div className="dl-grid pg-section is-tight">
          {Object.entries(OS).map(([key, os]) => {
            const files = byOs[key];
            return (
              <section key={key} className={`ui-card dl-card${key === mine ? " is-mine" : ""}`}>
                <div className="dl-card-head">
                  <span className="dl-ico" aria-hidden="true">{os.icon}</span>
                  <div>
                    <h2>{os.name}{key === mine && <em>{L("Máy của bạn", "Your device")}</em>}</h2>
                    <small>{os.need}</small>
                  </div>
                </div>
                {!rel && !err ? (
                  <div className="dl-files"><Skeleton w="100%" h={42} r={12} /><Skeleton w="70%" h={42} r={12} /></div>
                ) : files.length ? (
                  <div className="dl-files">
                    {files.map((f, i) => (
                      <a key={f.name} className={`dl-file${i === 0 ? " is-main" : ""}`} href={f.url} data-native="" rel="noopener">
                        <b>⬇ {f.kind}</b>
                        <span>{mb(f.size)}</span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="ui-muted dl-soon">{L("Sắp có", "Coming soon")}</p>
                )}
                <details className="dl-help">
                  <summary>{L("Cách cài đặt", "How to install")}</summary>
                  <p>{HELP[key]}</p>
                </details>
              </section>
            );
          })}
          <section className={`ui-card dl-card${mine === "ios" ? " is-mine" : ""}`}>
            <div className="dl-card-head">
              <span className="dl-ico" aria-hidden="true">📱</span>
              <div>
                <h2>iPhone / iPad</h2>
                <small>{L("Dùng bản web cài lên màn hình chính", "Use the web app on your Home Screen")}</small>
              </div>
            </div>
            <p className="dl-soon">{L("Mở tapthe6a7.space trong Safari → nút Chia sẻ (□↑) → “Thêm vào MH chính”. Ứng dụng sẽ có biểu tượng riêng và mở toàn màn hình.", "Open tapthe6a7.space in Safari → Share (□↑) → “Add to Home Screen”. It gets its own icon and opens full screen.")}</p>
          </section>
        </div>

        {ready && (
          <p className="dl-meta ui-muted">
            {L("Phiên bản", "Version")} {rel.version}
            {rel.publishedAt ? ` · ${new Date(rel.publishedAt).toLocaleDateString("vi-VN")}` : ""}
            {` · ${rel.downloads.toLocaleString("vi-VN")} ${L("lượt tải", "downloads")}`}
            {" · "}
            <a href={rel.page} target="_blank" rel="noopener noreferrer">{L("Mọi tệp trên GitHub", "All files on GitHub")}</a>
          </p>
        )}
        <p className="dl-meta ui-muted">
          {L("Ứng dụng luôn mở bản web mới nhất, nên không cần cài lại khi web cập nhật.", "The app always opens the latest site, so you never need to reinstall for new features.")}
        </p>
      </div>
    </div>
  );
}
