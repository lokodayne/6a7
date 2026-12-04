import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

/* Runs a user / AI made HTML page in a sandboxed iframe. The page is loaded from
   /sandbox.html (its own relaxed CSP, opaque origin) and receives the HTML by postMessage,
   so the app itself can keep a strict Content-Security-Policy. */
const SandboxFrame = forwardRef(function SandboxFrame(
  { html, title = "Trò chơi", sandbox = "allow-scripts allow-pointer-lock allow-modals allow-forms", className = "", style, autoFocus = true },
  ref
) {
  const frame = useRef(null);
  const [nonce, setNonce] = useState(0);

  useImperativeHandle(ref, () => ({
    reload: () => setNonce((n) => n + 1),
    fullscreen: () => frame.current?.requestFullscreen?.(),
    focus: () => frame.current?.focus(),
    el: frame.current
  }));

  useEffect(() => {
    const onMsg = (e) => {
      const f = frame.current;
      if (!f || e.source !== f.contentWindow || !e.data || e.data.type !== "6a7-sandbox-ready") return;
      f.contentWindow.postMessage({ type: "6a7-run", html: String(html || "") }, "*");
      if (autoFocus) window.setTimeout(() => f.focus(), 60);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [html, nonce, autoFocus]);

  return (
    <iframe
      key={`${nonce}-${html ? html.length : 0}`}
      ref={frame}
      title={title}
      src="/sandbox.html"
      sandbox={sandbox}
      allow="fullscreen; autoplay"
      allowFullScreen
      className={className}
      style={style}
      onMouseEnter={() => frame.current?.focus()}
    />
  );
});

export default SandboxFrame;
