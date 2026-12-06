import React, { useEffect, useState } from "react";
import { logoSrc } from "../lib/appLogo";

export default function Loader() {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      document.body.classList.add("is-loaded");
      setDone(true);
    }, 160);
    return () => window.clearTimeout(t);
  }, []);

  if (done) return null;

  return (
    <div id="loader" className="loader" role="status" aria-live="polite" aria-label="Đang tải trang lớp 6A7">
      <div className="loader-card">
        <div className="loader-badge" style={{ margin: "0 auto 12px" }}>
          <img src={logoSrc()} alt="Logo lớp 6A7" className="loader-logo-img" width="84" height="84" />
        </div>
        <p className="loader-subtitle">6A7 • THCS VÂN ĐỒN</p>
      </div>
    </div>
  );
}
