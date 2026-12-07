import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../lib/api";
import { setMyLook, useLook } from "../app/looks";
import {
  BANNERS, DECORATIONS, FRAMES, NAME_COLORS, NAME_FONTS, PROFILE_SWATCHES,
  LookAvatar, LookBanner, LookName, cardStyle, frameClass, frameStyle, nameClass, nameStyle
} from "../ui/cosmetics";
import { SCENES, THEME_MOODS, ThemeCanvas, parseTheme } from "./DashTheme";
import { OAuthButton, ZALO_ON } from "./OAuthButtons";

/* ---------- image helpers ---------- */
function readFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}
function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
async function toAvatar(file) {
  const img = await loadImg(await readFile(file));
  const s = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 320;
  c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320);
  const webp = c.toDataURL("image/webp", 0.86);
  return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.88);
}
async function toBanner(file) {
  const raw = await readFile(file);
  /* animated GIFs are kept as-is so they still move */
  if (file.type === "image/gif" && raw.length < 2.3 * 1024 * 1024) return raw;
  const img = await loadImg(raw);
  const W = 1200;
  const H = 420;
  const scale = Math.max(W / img.width, H / img.height);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const dw = img.width * scale;
  const dh = img.height * scale;
  c.getContext("2d").drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  const webp = c.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.86);
}

/* ---------- the profile card (also used by the profile popup) ---------- */
export function ProfileCard({ user, look, children, compact = false }) {
  const frame = frameClass(look);
  const card = (
    <div className={`lk-card${look && look.c1 ? " has-colors" : ""}${compact ? " is-compact" : ""}`} style={cardStyle(look)}>
      <LookBanner look={look} fallback={user.avatarColor || "#1d63dc"} className="lk-card-banner" />
      <div className="lk-card-top">
        <LookAvatar uid={user.id} look={look} name={user.displayName || user.username} color={user.avatarColor} size={compact ? 72 : 88} presence={user.presence || "online"} className="lk-card-av" />
      </div>
      <div className="lk-card-body">
        <h3 className="lk-card-name">
          <span className={nameClass(look)} style={nameStyle(look)}>{user.displayName || user.username}</span>
        </h3>
        <p className="lk-card-user">@{user.username}{user.pronouns ? ` • ${user.pronouns}` : ""}</p>
        {children}
      </div>
    </div>
  );
  return frame ? <div className={frame} style={frameStyle(look)}>{card}</div> : card;
}

const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

/* Search + group filter + random pick for big catalogs */
function Picker({ items, value, onPick, render, cls = "", noneLabel = "Không" }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const groups = useMemo(() => [...new Set(items.map((i) => i.group || "Đặc biệt"))], [items]);
  const shown = useMemo(() => {
    const nq = norm(q);
    return items.filter((i) => (!group || (i.group || "Đặc biệt") === group) && (!nq || norm(i.label).includes(nq)));
  }, [items, q, group]);
  return (
    <div className="cz-picker">
      <div className="cz-pick-bar">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Tìm trong ${items.length} mẫu…`} aria-label="Tìm mẫu" />
        <button type="button" className="cz-btn" onClick={() => { const it = shown[Math.floor(Math.random() * shown.length)]; if (it) onPick(it.id); }}>🎲 Ngẫu nhiên</button>
      </div>
      <div className="cz-groups">
        <button type="button" className={`cz-group${!group ? " is-on" : ""}`} onClick={() => setGroup("")}>Tất cả <small>{items.length}</small></button>
        {groups.map((g) => (
          <button key={g} type="button" className={`cz-group${group === g ? " is-on" : ""}`} onClick={() => setGroup(group === g ? "" : g)}>{g}</button>
        ))}
      </div>
      <div className={`cz-grid ${cls}`}>
        {!q && !group && (
          <button type="button" className={`cz-item${!value || value === "none" ? " is-on" : ""}`} onClick={() => onPick("none")} title={noneLabel}>
            {render({ id: "none", label: noneLabel })}
            <span className="cz-item-label">{noneLabel}</span>
          </button>
        )}
        {shown.map((it) => (
          <button key={it.id} type="button" className={`cz-item${value === it.id ? " is-on" : ""}`} onClick={() => onPick(it.id)} title={it.label}>
            {render(it)}
            <span className="cz-item-label">{it.label}</span>
          </button>
        ))}
        {!shown.length && <p className="cz-hint">Không tìm thấy mẫu nào.</p>}
      </div>
    </div>
  );
}

/* what the save would newly put on (mirrors lib/lookshop.js on the server) */
function neededItems(saved, draft, hasAvatar, hasBanner) {
  const key = (field, v) => `${field}:${field === "theme" ? String(v).split("-")[0] : v}`;
  const need = [];
  for (const f of ["deco", "frame", "nameFont", "nameColor", "theme"]) {
    if (draft[f] && draft[f] !== "none" && key(f, draft[f]) !== (saved[f] ? key(f, saved[f]) : "")) need.push(key(f, draft[f]));
  }
  if (draft.banner && !["none", "image"].includes(draft.banner) && draft.banner !== saved.banner) need.push(key("banner", draft.banner));
  if (["c1", "c2"].some((k) => draft[k] && draft[k] !== saved[k])) need.push("colors");
  if (draft.nameColor === "custom" && draft.nameHex && draft.nameHex !== saved.nameHex) need.push("nameColor:custom");
  if (hasAvatar) need.push("avatar");
  if (hasBanner) need.push("bannerImage");
  return [...new Set(need)];
}

const TABS = [
  { id: "avatar", label: "Ảnh đại diện", icon: "🖼️" },
  { id: "deco", label: "Trang trí avatar", icon: "✨" },
  { id: "frame", label: "Khung hồ sơ", icon: "🪞" },
  { id: "name", label: "Tên", icon: "🔤" },
  { id: "banner", label: "Banner", icon: "🌅" },
  { id: "colors", label: "Màu hồ sơ", icon: "🎨" },
  { id: "theme", label: "Giao diện", icon: "🌌" },
  { id: "links", label: "Liên kết", icon: "🔗" }
];

export default function Customize({ user, onToast, onPreviewTheme, onBoost }) {
  const saved = useLook(user.id);
  const [draft, setDraft] = useState(saved);
  const [tab, setTab] = useState("avatar");
  const [pendingAvatar, setPendingAvatar] = useState(undefined);
  const [pendingBanner, setPendingBanner] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [meta, setMeta] = useState({ links: {}, providers: {} });
  const [shop, setShop] = useState(null);
  const avatarInput = useRef(null);
  const bannerInput = useRef(null);

  useEffect(() => {
    apiRequest("/api/looks/me").then((r) => {
      setMeta({ links: r.links || {}, providers: r.providers || {} });
      setShop(r.shop || null);
      if (r.look) {
        setMyLook(user.id, r.look);
        setDraft(r.look);
      }
    }).catch(() => {});
  }, [user.id]);

  useEffect(() => () => onPreviewTheme?.(null), [onPreviewTheme]);

  const set = (patch) => setDraft((d) => {
    const next = { ...d, ...patch };
    if (patch.theme !== undefined) onPreviewTheme?.(patch.theme);
    return next;
  });

  const preview = useMemo(() => {
    const p = { ...draft };
    if (pendingAvatar !== undefined) p.avatar = pendingAvatar || "";
    if (pendingBanner !== undefined) {
      if (pendingBanner) {
        p.bannerImg = pendingBanner;
        p.banner = "image";
      } else if (p.banner === "image") delete p.banner;
    }
    return p;
  }, [draft, pendingAvatar, pendingBanner]);

  const dirty = pendingAvatar !== undefined || pendingBanner !== undefined ||
    ["frame", "deco", "nameFont", "nameColor", "nameHex", "banner", "theme", "c1", "c2"].some((k) => (draft[k] || "") !== (saved[k] || ""));

  const pick = async (kind, file) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return onToast("Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF.");
    try {
      if (kind === "avatar") setPendingAvatar(await toAvatar(file));
      else {
        const data = await toBanner(file);
        if (data.length > 2.3 * 1024 * 1024) return onToast("Ảnh GIF quá nặng, chọn ảnh dưới 1.7 MB nhé.");
        setPendingBanner(data);
      }
    } catch {
      onToast("Không đọc được ảnh này.");
    }
  };

  const locked = !shop || shop.full ? [] : neededItems(saved, draft, Boolean(pendingAvatar), Boolean(pendingBanner)).filter((k) => !shop.owned.includes(k));
  const cost = locked.reduce((s, k) => s + (shop?.prices[k.split(":")[0]] || 0), 0);
  const short = locked.length > 0 && cost > shop.balance;

  const save = async () => {
    setSaving(true);
    try {
      if (locked.length) {
        const r = await apiRequest("/api/looks/buy", { method: "POST", body: { items: locked } });
        setShop((s) => ({ ...s, balance: r.balance, owned: [...s.owned, ...r.bought] }));
      }
      const body = {};
      for (const k of ["frame", "deco", "nameFont", "nameColor", "theme"]) body[k] = draft[k] || "none";
      for (const k of ["c1", "c2", "nameHex"]) body[k] = draft[k] || "";
      body.banner = pendingBanner ? "image" : draft.banner || "none";
      if (pendingAvatar !== undefined) body.avatarData = pendingAvatar || "";
      if (pendingBanner !== undefined) body.bannerData = pendingBanner || "";
      const r = await apiRequest("/api/looks/me", { method: "PUT", body });
      setMyLook(user.id, r.look);
      setDraft(r.look);
      setPendingAvatar(undefined);
      setPendingBanner(undefined);
      onPreviewTheme?.(null);
      onToast("✨ Đã lưu giao diện hồ sơ!");
    } catch (err) {
      onToast(err.message || "Lưu thất bại.");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setDraft(saved);
    setPendingAvatar(undefined);
    setPendingBanner(undefined);
    onPreviewTheme?.(null);
  };

  const unlink = async (provider) => {
    try {
      await apiRequest("/api/auth/oauth/unlink", { method: "POST", body: { provider } });
      setMeta((m) => ({ ...m, links: { ...m.links, [provider]: false } }));
      onToast("Đã gỡ liên kết.");
    } catch (err) {
      onToast(err.message);
    }
  };


  return (
    <div className="dash-pane cz" data-dash-pane="customize">
      <div className="cz-layout">
        <aside className="cz-preview">
          <p className="cz-kicker">Xem trước</p>
          <ProfileCard user={user} look={preview}>
            {user.customStatus && <p className="lk-card-status">{user.customStatus}</p>}
            {user.bio && <p className="lk-card-bio">{user.bio}</p>}
          </ProfileCard>
          <div className="cz-actions">
            <button type="button" className="cz-save" disabled={!dirty || saving || short} onClick={save}>
              {saving ? "Đang lưu…" : !dirty ? "Đã lưu ✓" : short ? `Thiếu coin (${shop.balance}/${cost})` : locked.length ? `🪙 Mua & lưu · ${cost} coin` : "Lưu thay đổi"}
            </button>
            {dirty && <button type="button" className="cz-reset" onClick={reset}>Hoàn tác</button>}
          </div>
        </aside>

        <section className="cz-panel">
          {shop && (shop.full ? (
            <p className="cz-lock is-open">🔓 {shop.full === "staff" ? "Vai trò của bạn được dùng toàn bộ tùy chỉnh." : "Bạn đã boost server: toàn bộ tùy chỉnh đã mở."}</p>
          ) : (
            <div className="cz-lock">
              <p>🔒 Tùy chỉnh không còn miễn phí. Bạn có <b>{shop.balance} coin</b>. Chọn mẫu để xem thử, bấm mua khi ưng ý.</p>
              <small>Ảnh đại diện {shop.prices.avatar} · Trang trí {shop.prices.deco} · Khung {shop.prices.frame} · Phông/màu tên {shop.prices.nameFont} · Banner {shop.prices.banner} · Ảnh banner {shop.prices.bannerImage} · Màu hồ sơ {shop.prices.colors} · Giao diện {shop.prices.theme} (coin). Gỡ món đang dùng thì miễn phí.</small>
              <button type="button" className="cz-btn is-primary" onClick={() => onBoost?.()}>⚡ Boost server 1 lần để mở tất cả</button>
            </div>
          ))}
          <div className="cz-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`cz-tab${tab === t.id ? " is-on" : ""}`} onClick={() => setTab(t.id)}>
                <span aria-hidden="true">{t.icon}</span> {t.label}
              </button>
            ))}
          </div>

          {tab === "avatar" && (
            <div className="cz-sec">
              <h4>Đổi ảnh đại diện</h4>
              <p className="cz-hint">Ảnh được cắt vuông và thu nhỏ tự động. Ảnh GIF sẽ đứng yên.</p>
              <div className="cz-avatar-row">
                <LookAvatar uid={user.id} look={preview} name={user.displayName} color={user.avatarColor} size={112} />
                <div className="cz-avatar-btns">
                  <button type="button" className="cz-btn is-primary" onClick={() => avatarInput.current?.click()}>📷 Chọn ảnh</button>
                  {(preview.avatar || pendingAvatar) && <button type="button" className="cz-btn" onClick={() => setPendingAvatar("")}>Xóa ảnh</button>}
                </div>
                <input ref={avatarInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { pick("avatar", e.target.files[0]); e.target.value = ""; }} />
              </div>
            </div>
          )}

          {tab === "deco" && (
            <div className="cz-sec">
              <h4>Trang trí avatar <small className="cz-count">{DECORATIONS.length} mẫu</small></h4>
              <Picker
                cls="is-decos"
                items={DECORATIONS}
                value={draft.deco}
                onPick={(id) => set({ deco: id === "none" ? "" : id })}
                render={(it) => (
                  <span className="cz-deco-prev">
                    <LookAvatar uid={user.id} look={{ ...preview, deco: it.id === "none" ? "" : it.id }} name={user.displayName} color={user.avatarColor} size={54} />
                  </span>
                )}
              />
            </div>
          )}

          {tab === "frame" && (
            <div className="cz-sec">
              <h4>Khung hồ sơ <small className="cz-count">{FRAMES.length} mẫu</small></h4>
              <Picker
                cls="is-frames"
                items={FRAMES}
                value={draft.frame}
                onPick={(id) => set({ frame: id === "none" ? "" : id })}
                render={(it) => {
                  const fc = frameClass({ frame: it.id });
                  const inner = <span className="cz-frame-card" style={cardStyle(preview)}><i /><b /><b /></span>;
                  return <span className="cz-frame-prev">{fc ? <span className={fc} style={frameStyle({ frame: it.id })}>{inner}</span> : inner}</span>;
                }}
              />
            </div>
          )}

          {tab === "name" && (
            <div className="cz-sec">
              <h4>Phông chữ tên <small className="cz-count">{NAME_FONTS.length} phông</small></h4>
              <Picker
                cls="is-chips"
                items={NAME_FONTS.filter((f) => f.id !== "none").map((f) => ({ ...f, group: f.gf && /script|vibes|brush|hand|dancing|pacifico|lobster|charm|ballet|whisper|madi|light|moon|splash|hurricane|comfort|festive|fuggles|gwendolyn|inspiration|birthstone|culpa|meow|lavishly|flowers|tapestry|nautigal|waterfall|smooch|sedgwick|shalimar|estonia|passions|updock|vujahday|square peg|explora|ingrid|babylonica|puppies|twinkle|kolker|grape|imperial|island/i.test(f.label + f.gf) ? "Viết tay" : /mono|code|pixel|tektur|chakra|saira|play$|bungee|unbounded|vina|anton|oswald|big shoulders|stencil/i.test(f.label + (f.gf || "")) ? "Cá tính" : /serif|slab|playfair|lora|merriweather|garamond|prata|yeseva|podkova|roman|taviraj|trirong|pridi|maitree|alegreya/i.test(f.label + (f.gf || "")) ? "Có chân" : "Hiện đại" }))}
                value={draft.nameFont}
                onPick={(id) => set({ nameFont: id === "none" ? "" : id })}
                noneLabel="Mặc định"
                render={(f) => <span className="cz-font-prev" style={f.id === "none" ? undefined : nameStyle({ nameFont: f.id })}>{user.displayName || "6A7"}</span>}
              />
              <h4>Màu tên <small className="cz-count">{NAME_COLORS.length} màu</small></h4>
              <Picker
                cls="is-chips"
                items={NAME_COLORS.filter((c) => c.id !== "none").map((c) => ({ ...c, group: c.id === "custom" ? "Tự chọn" : c.group || "Đặc biệt" }))}
                value={draft.nameColor}
                onPick={(id) => set({ nameColor: id === "none" ? "" : id })}
                noneLabel="Mặc định"
                render={(c) => <span className={`cz-font-prev ${nameClass({ nameColor: c.id })}`} style={nameStyle({ nameColor: c.id, nameHex: draft.nameHex || "#ff6fb1" })}>{c.id === "custom" ? "🎨 Tự chọn" : user.displayName || c.label}</span>}
              />
              {draft.nameColor === "custom" && (
                <label className="cz-color">
                  Chọn màu
                  <input type="color" value={draft.nameHex || "#ff6fb1"} onChange={(e) => set({ nameHex: e.target.value })} />
                </label>
              )}
              <div className="cz-name-demo">
                <LookName look={preview}>{user.displayName || user.username}</LookName>
              </div>
            </div>
          )}

          {tab === "banner" && (
            <div className="cz-sec">
              <h4>Banner hồ sơ <small className="cz-count">{BANNERS.length} mẫu</small></h4>
              <p className="cz-hint">Chọn banner động có sẵn, hoặc tải ảnh / GIF động của bạn (tối đa ~1.7 MB).</p>
              <div className="cz-avatar-btns">
                <button type="button" className="cz-btn is-primary" onClick={() => bannerInput.current?.click()}>🖼️ Tải ảnh / GIF</button>
                {preview.banner === "image" && <button type="button" className="cz-btn" onClick={() => { setPendingBanner(""); set({ banner: "" }); }}>Bỏ ảnh banner</button>}
                <input ref={bannerInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { pick("banner", e.target.files[0]); e.target.value = ""; }} />
              </div>
              <Picker
                cls="is-banners"
                noneLabel="Theo màu hồ sơ"
                items={BANNERS}
                value={pendingBanner ? "image" : draft.banner}
                onPick={(id) => { if (pendingBanner) setPendingBanner(undefined); set({ banner: id === "none" ? "" : id }); }}
                render={(it) => <LookBanner look={{ ...preview, banner: it.id === "none" ? "" : it.id }} className="cz-banner-prev" />}
              />
            </div>
          )}

          {tab === "colors" && (
            <div className="cz-sec">
              <h4>Màu hồ sơ <small className="cz-count">{PROFILE_SWATCHES.length + 1} mẫu</small></h4>
              <p className="cz-hint">Hai màu tạo nền chuyển sắc cho thẻ hồ sơ của bạn.</p>
              <div className="cz-swatches">
                <button type="button" className={`cz-swatch is-none${!draft.c1 ? " is-on" : ""}`} onClick={() => set({ c1: "", c2: "" })}>Mặc định</button>
                {PROFILE_SWATCHES.map(([a, b]) => (
                  <button key={a + b} type="button" className={`cz-swatch${draft.c1 === a && draft.c2 === b ? " is-on" : ""}`} style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} onClick={() => set({ c1: a, c2: b })} aria-label={`${a} ${b}`} />
                ))}
              </div>
              <div className="cz-color-row">
                <label className="cz-color">Màu chính<input type="color" value={draft.c1 || "#1d63dc"} onChange={(e) => set({ c1: e.target.value, c2: draft.c2 || e.target.value })} /></label>
                <label className="cz-color">Màu nhấn<input type="color" value={draft.c2 || draft.c1 || "#7b2ff7"} onChange={(e) => set({ c2: e.target.value, c1: draft.c1 || e.target.value })} /></label>
              </div>
            </div>
          )}

          {tab === "theme" && (
            <div className="cz-sec">
              <h4>Giao diện dashboard</h4>
              <p className="cz-hint">Hình nền pixel chuyển động cho dashboard và chat của bạn. Bấm để xem thử ngay.</p>
              {(() => {
                const cur = parseTheme(draft.theme);
                const pickScene = (sc) => set({ theme: sc === "none" ? "" : cur.mood && sc !== "none" ? `${sc}-${cur.mood}` : sc });
                return (
                  <>
                    <p className="cz-hint">{SCENES.length} cảnh × {THEME_MOODS.length} phối màu = <b>{SCENES.length * THEME_MOODS.length} giao diện</b>. Giao diện cũng áp dụng cho Chat.</p>
                    <div className="cz-grid is-themes">
                      {[{ id: "none", label: "Mặc định", tone: "light" }, ...SCENES].map((th) => (
                        <button key={th.id} type="button" className={`cz-theme${(cur.scene || "none") === th.id ? " is-on" : ""}`} onClick={() => pickScene(th.id)}>
                          <span className="cz-theme-art">
                            {th.id === "none" ? <span className="cz-theme-none" /> : <ThemeCanvas theme={cur.mood ? `${th.id}-${cur.mood}` : th.id} animate={cur.scene === th.id} scale={3} />}
                          </span>
                          <span className="cz-theme-meta"><b>{th.label}</b><small>{th.tone === "dark" ? "Tối" : "Sáng"}</small></span>
                        </button>
                      ))}
                    </div>
                    {cur.scene && cur.scene !== "none" && (
                      <>
                        <h4>Phối màu</h4>
                        <div className="cz-moods">
                          {THEME_MOODS.map((m) => (
                            <button key={m.id || "base"} type="button" className={`cz-mood${cur.mood === m.id ? " is-on" : ""}`} onClick={() => set({ theme: m.id ? `${cur.scene}-${m.id}` : cur.scene })}>
                              <span className="cz-mood-dot" style={{ filter: m.filter || undefined }} />{m.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {tab === "links" && (
            <div className="cz-sec">
              <h4>Tài khoản liên kết</h4>
              <p className="cz-hint">Liên kết để lần sau đăng nhập 6A7 chỉ bằng một chạm.</p>
              {["google", "zalo"].filter((p) => p !== "zalo" || ZALO_ON || meta.links.zalo).map((p) => (
                <div key={p} className="cz-link-row">
                  {meta.links[p] ? (
                    <>
                      <span className="cz-linked">✅ Đã liên kết {p === "google" ? "Google" : "Zalo"}</span>
                      <button type="button" className="cz-btn" onClick={() => unlink(p)}>Gỡ liên kết</button>
                    </>
                  ) : (
                    <OAuthButton provider={p} mode="link" label={`Liên kết ${p === "google" ? "Google" : "Zalo"}`} onError={onToast} />
                  )}
                  {!meta.providers[p] && !meta.links[p] && <small className="cz-hint">Chưa bật trên máy chủ.</small>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
