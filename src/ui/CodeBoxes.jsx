// Lucian UX/UI Prompt #406 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#406
import React, { useEffect, useRef, useState } from "react";

/* Six-box verification code input.
   Digits pop into their boxes and the cursor moves on; pasting fills them all at once.
   When all six are in, onSubmit(code) runs (a promise): a rejection shakes and clears the boxes,
   a success draws the boxes together into one check, then onVerified(result) is called. */

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const EMPTY = ["", "", "", "", "", ""];

export default function CodeBoxes({ onSubmit, onVerified, label = "Mã 6 số", autoFocus = true, resetKey }) {
  const [vals, setVals] = useState(EMPTY);
  const [pops, setPops] = useState([0, 0, 0, 0, 0, 0]);
  const [cur, setCur] = useState(-1);
  const [phase, setPhase] = useState(""); /* "" | busy | err | merge */
  const [shake, setShake] = useState(0);
  const [live, setLive] = useState("");
  const ins = useRef([]);
  const rowRef = useRef(null);
  const busy = phase === "busy" || phase === "merge";
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const focus = (j) => {
    setCur(j);
    if (j >= 0) ins.current[j]?.focus({ preventScroll: true });
  };
  useEffect(() => {
    setVals(EMPTY);
    setPhase("");
    if (autoFocus) focus(0);
  }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!shake || !rowRef.current) return;
    const el = rowRef.current;
    el.classList.remove("is-shake");
    void el.offsetWidth;
    el.classList.add("is-shake");
  }, [shake]);

  const check = async (code) => {
    const rm = reduced();
    setPhase("busy");
    setLive("Đang kiểm tra mã");
    try {
      const result = await onSubmit(code);
      if (!alive.current) return;
      setPhase("merge");
      setLive("Đã xác minh");
      setTimeout(() => alive.current && onVerified?.(result), rm ? 300 : 1100);
    } catch {
      if (!alive.current) return;
      setPhase("err");
      setLive("Mã chưa đúng");
      setShake((n) => n + 1);
      setTimeout(() => {
        if (!alive.current) return;
        setVals(EMPTY);
        setPhase("");
        focus(0);
      }, rm ? 300 : 700);
    }
  };

  const fill = (i, text) => {
    const ds = String(text).replace(/\D/g, "").split("");
    if (!ds.length) return;
    const start = ds.length >= 6 ? 0 : i;
    const next = [...vals];
    const changed = [];
    ds.forEach((c, j) => {
      if (start + j < 6) {
        next[start + j] = c;
        changed.push(start + j);
      }
    });
    setVals(next);
    setPops((p) => p.map((n, j) => (changed.includes(j) ? n + 1 : n)));
    if (phase === "err") setPhase("");
    const empty = next.indexOf("");
    if (empty < 0) {
      setCur(-1);
      ins.current[5]?.blur();
      check(next.join(""));
    } else focus(Math.max(empty, Math.min(5, start + ds.length)));
  };

  const onChange = (i, raw) => {
    if (busy) return;
    const v = raw.replace(/\D/g, "");
    const old = vals[i];
    if (!v) {
      setVals((s) => s.map((x, j) => (j === i ? "" : x)));
      return;
    }
    let add = v;
    if (old && v.length > 1) add = v.indexOf(old) === 0 ? v.slice(old.length) : v.slice(0, v.length - old.length) || v;
    fill(i, add);
  };
  const onKeyDown = (i, e) => {
    if (busy) return;
    if (e.key === "Backspace") {
      e.preventDefault();
      if (vals[i]) {
        setVals((s) => s.map((x, j) => (j === i ? "" : x)));
        focus(i);
      } else if (i > 0) {
        setVals((s) => s.map((x, j) => (j === i - 1 ? "" : x)));
        focus(i - 1);
      }
    } else if (e.key === "ArrowLeft" && i > 0) {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === "ArrowRight" && i < 5) {
      e.preventDefault();
      focus(i + 1);
    }
  };
  const onPaste = (i, e) => {
    const t = e.clipboardData?.getData("text");
    if (!t) return;
    e.preventDefault();
    if (!busy) fill(i, t);
  };

  const rowCls = `u406-row${phase === "busy" ? " is-busy" : ""}${phase === "err" ? " is-err" : ""}${phase === "merge" ? " is-merge" : ""}`;
  return (
    <div className="ux u406">
      <div className="u406-wrap">
        <div ref={rowRef} className={rowCls} role="group" aria-label={label}>
          {vals.map((v, k) => (
            <div
              key={k}
              className={`u406-b${v ? " is-fill" : ""}${cur === k ? " is-cur" : ""}`}
              style={{ "--i": k, "--mx": `${(2.5 - k) * 50}px`, "--d": Math.abs(2.5 - k) * 2 }}
            >
              <input
                ref={(el) => { ins.current[k] = el; }}
                className="u406-in"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={k ? "off" : "one-time-code"}
                aria-label={`Số thứ ${k + 1}`}
                value={v}
                disabled={busy}
                onChange={(e) => onChange(k, e.target.value)}
                onKeyDown={(e) => onKeyDown(k, e)}
                onPaste={(e) => onPaste(k, e)}
                onFocus={() => setCur(k)}
                onBlur={() => setCur((c) => (c === k ? -1 : c))}
              />
              {v && <span key={pops[k]} className="u406-g is-pop" aria-hidden="true">{v}</span>}
            </div>
          ))}
        </div>
        <svg className="u406-ck" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="30" /><path d="M18 30.5l8 8L42.5 22" /></svg>
      </div>
      <p className="u406-live" role="status">{live}</p>
    </div>
  );
}
