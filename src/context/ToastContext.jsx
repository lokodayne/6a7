import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

const ToastContext = createContext({ showToast: () => {} });

/* Stacked, typed toasts. Backwards compatible: showToast("text") still works.
   showToast("text", { type: "success" | "error" | "info", duration, action: { label, onClick } }) */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 260);
  }, []);

  const showToast = useCallback(
    (msg, opts = {}) => {
      const text = String(msg || "");
      if (!text) return;
      const id = ++seq.current;
      const guessed = /lỗi|thất bại|không|sai|error|failed|invalid/i.test(text) ? "error" : "info";
      const toast = { id, text, type: opts.type || guessed, action: opts.action || null, leaving: false };
      setToasts((list) => [...list.slice(-3), toast]);
      window.setTimeout(() => dismiss(id), opts.duration || (toast.type === "error" ? 5200 : 3400));
    },
    [dismiss]
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ui-toasts" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`ui-toast is-${t.type}${t.leaving ? " is-leaving" : ""}`} role={t.type === "error" ? "alert" : "status"}>
            <span className="ui-toast-dot" aria-hidden="true" />
            <span className="ui-toast-text">{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="ui-toast-action"
                onClick={() => {
                  t.action.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="ui-toast-close" aria-label="Đóng thông báo" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
