import React, { useEffect, useState } from "react";
import { useSite } from "../app/SiteDataContext";
import * as audio from "./audio";

/* Intro background music from Spotify (official embed player).
   Browsers never let a page start sound by itself, so the listener presses ▶ inside the player;
   the player stays mounted while you browse the intro pages.
   Admin picks the playlist in Admin → Cài đặt web. */
const DEFAULT_URI = "playlist/37i9dQZF1DX0F4i7Q9pshJ"; /* Hot Hits Vietnam (Spotify editorial) */
const KEY = "6a7_spotify_dock";

export default function SpotifyDock({ visible }) {
  const site = useSite();
  const uri = String(site.settings?.spotify || DEFAULT_URI);
  const [open, setOpen] = useState(false); /* card expanded */
  const [mounted, setMounted] = useState(false); /* iframe exists (keeps playing while collapsed) */
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(() => localStorage.getItem(KEY) === "hidden");

  useEffect(() => setReady(false), [uri]);
  useEffect(() => {
    if (open) audio.pause(); /* don't mix with the site's own music */
  }, [open]);

  if (!visible && !mounted) return null;
  if (hidden && !mounted) {
    return (
      <button type="button" className="spd-mini" onClick={() => { setHidden(false); localStorage.removeItem(KEY); }} aria-label="Hiện trình phát nhạc nền">🎵</button>
    );
  }

  const src = `https://open.spotify.com/embed/${uri}?utm_source=generator&theme=0`;
  return (
    <div className={`spd${open ? " is-open" : ""}${mounted ? " is-playing" : ""}${visible ? "" : " is-away"}`}>
      {mounted && (
        <div className="spd-card" role="region" aria-label="Nhạc nền Spotify" hidden={!open}>
          <div className="spd-head">
            <b>🎧 Nhạc nền lớp 6A7</b>
            <button type="button" className="spd-x" onClick={() => setOpen(false)} aria-label="Thu nhỏ trình phát">—</button>
          </div>
          <div className="spd-frame">
            {!ready && <div className="spd-skel" aria-hidden="true"><i /><span><i /><i /></span></div>}
            <iframe
              key={uri}
              title="Spotify"
              src={src}
              width="100%"
              height="152"
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              onLoad={() => setReady(true)}
              style={{ opacity: ready ? 1 : 0 }}
            />
          </div>
          <small className="spd-note">Bấm ▶ trong khung để nghe. Chưa đăng nhập Spotify thì mỗi bài chỉ nghe được 30 giây.</small>
        </div>
      )}
      <div className="spd-pill">
        <button type="button" className="spd-play" onClick={() => { setMounted(true); setOpen((o) => !o); }} aria-expanded={open} aria-label={open ? "Thu nhỏ trình phát nhạc nền" : "Mở trình phát nhạc nền"}>
          <span className="spd-eq" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>{open ? "Thu nhỏ" : mounted ? "Nhạc nền ♪" : "Nhạc nền"}</span>
        </button>
        {mounted ? (
          <button type="button" className="spd-hide" onClick={() => { setMounted(false); setOpen(false); }} aria-label="Tắt nhạc nền">×</button>
        ) : (
          <button type="button" className="spd-hide" onClick={() => { setHidden(true); localStorage.setItem(KEY, "hidden"); }} aria-label="Ẩn trình phát nhạc nền">×</button>
        )}
      </div>
    </div>
  );
}
