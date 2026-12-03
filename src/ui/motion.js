import { useEffect, useRef, useState } from "react";

const fxOff = () => {
  const c = document.documentElement.classList;
  return c.contains("reduce-motion") || c.contains("fx-lite");
};
const canHover = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/* ---------- Global reveal engine ----------
   Any element with [data-reveal] (optionally data-reveal="up|scale|left|right|clip|blur")
   animates in once when it enters the viewport. A MutationObserver picks up
   elements rendered later (async data, route changes). One observer for the app. */
let revealInstalled = false;
export function installRevealEngine() {
  if (revealInstalled) return;
  revealInstalled = true;
  /* The revealed state lives in a data attribute: React never touches attributes it did not
     render, so a re-render that changes className can no longer hide a revealed element. */
  const show = (el) => {
    el.setAttribute("data-in", "");
    el.classList.add("is-in");
  };
  if (!("IntersectionObserver" in window)) {
    document.querySelectorAll("[data-reveal]").forEach(show);
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        show(e.target);
        io.unobserve(e.target);
      }
    },
    { threshold: 0.02, rootMargin: "0px 0px 40px 0px" }
  );
  const scan = (root) => {
    const nodes = root.querySelectorAll ? root.querySelectorAll("[data-reveal]:not([data-in]):not([data-rv-bound])") : [];
    nodes.forEach((el) => {
      el.setAttribute("data-rv-bound", "");
      if (document.documentElement.classList.contains("reduce-motion")) show(el);
      else io.observe(el);
    });
  };
  scan(document);
  /* Safety net: fast scrolling, anchor jumps or layout shifts can move an element past the
     viewport without an intersection event. Anything at or above the bottom of the screen
     is always revealed, so content you've scrolled past can never stay invisible. */
  let sweepQueued = false;
  const sweep = () => {
    sweepQueued = false;
    const limit = window.innerHeight + 40;
    document.querySelectorAll("[data-reveal][data-rv-bound]:not([data-in])").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < limit && (r.width > 0 || r.height > 0) && r.left < window.innerWidth + 40) {
        show(el);
        io.unobserve(el);
      }
    });
  };
  const queueSweep = () => {
    if (sweepQueued) return;
    sweepQueued = true;
    window.setTimeout(() => requestAnimationFrame(sweep), 120);
  };
  window.addEventListener("scroll", queueSweep, { passive: true });
  window.addEventListener("resize", queueSweep, { passive: true });
  window.addEventListener("load", queueSweep);

  /* Turning on reduced motion / lite mode reveals everything permanently, so switching
     back to full motion can never hide content that was already on screen. */
  new MutationObserver(() => {
    const c = document.documentElement.classList;
    if (c.contains("reduce-motion") || c.contains("fx-lite")) {
      document.querySelectorAll("[data-reveal]:not([data-in])").forEach((el) => {
        show(el);
        io.unobserve(el);
      });
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) {
      if (n.matches && n.matches("[data-reveal]") && !n.hasAttribute("data-rv-bound")) scan(n.parentNode || document);
      else scan(n);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

/* ---------- Global scroll engine: progress bar, parallax, header state ----------
   Single rAF-throttled scroll listener writes CSS vars; elements with
   data-parallax="0.2" translate by scrollY * speed relative to their center. */
let scrollInstalled = false;
export function installScrollEngine() {
  if (scrollInstalled) return;
  scrollInstalled = true;
  const root = document.documentElement;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    const max = Math.max(1, root.scrollHeight - window.innerHeight);
    root.style.setProperty("--scroll-p", (y / max).toFixed(4));
    root.classList.toggle("is-scrolled", y > 12);
    if (fxOff()) return;
    const vh = window.innerHeight;
    document.querySelectorAll("[data-parallax]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      const speed = Number(el.dataset.parallax) || 0.15;
      const center = r.top + r.height / 2 - vh / 2;
      el.style.setProperty("--py", `${(-center * speed).toFixed(1)}px`);
    });
    document.querySelectorAll("[data-perspective]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -120 || r.top > vh + 120) return;
      const norm = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh * 0.65)));
      el.style.setProperty("--persp-rx", `${(norm * 5.5).toFixed(2)}deg`);
      el.style.setProperty("--persp-s", `${(1 - Math.abs(norm) * 0.032).toFixed(4)}`);
    });
  };
  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  update();
}

/* ---------- 3D tilt (pointer-driven, spring-smoothed via CSS transition) ---------- */
export function useTilt(max = 8, { glare = true } = {}) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !canHover()) return undefined;
    let raf = 0;
    const onMove = (e) => {
      if (fxOff()) return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--rx", `${((0.5 - py) * max).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${((px - 0.5) * max).toFixed(2)}deg`);
        if (glare) {
          el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
          el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
        }
      });
      el.classList.add("is-tilting");
    };
    const onLeave = () => {
      cancelAnimationFrame(raf);
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--ry", "0deg");
      el.classList.remove("is-tilting");
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [max, glare]);
  return ref;
}

/* ---------- Magnetic pull towards the cursor ---------- */
export function useMagnetic(strength = 0.28) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !canHover()) return undefined;
    const onMove = (e) => {
      if (fxOff()) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      el.style.setProperty("--mx", `${(dx * strength).toFixed(1)}px`);
      el.style.setProperty("--my", `${(dy * strength).toFixed(1)}px`);
    };
    const onLeave = () => {
      el.style.setProperty("--mx", "0px");
      el.style.setProperty("--my", "0px");
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [strength]);
  return ref;
}

/* ---------- Count-up number when visible ---------- */
export function useCountUp(target, duration = 900) {
  const ref = useRef(null);
  const [val, setVal] = useState(0);
  useEffect(() => {
    const el = ref.current;
    const goal = Number(target) || 0;
    if (!el) return undefined;
    if (fxOff() || !("IntersectionObserver" in window)) {
      setVal(goal);
      return undefined;
    }
    let raf = 0;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - start) / duration);
        setVal(Math.round((1 - Math.pow(1 - p, 4)) * goal));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [target, duration]);
  return [ref, val];
}

/* ---------- Ticking clock (1s, paused when tab hidden) ---------- */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/* ---------- Drag-to-scroll + wheel-to-horizontal for rails ---------- */
export function useHorizontalScroll() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let down = false;
    let startX = 0;
    let startLeft = 0;
    let moved = false;
    const onDown = (e) => {
      if (e.pointerType !== "mouse") return;
      down = true;
      moved = false;
      startX = e.clientX;
      startLeft = el.scrollLeft;
    };
    const onMove = (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) {
        moved = true;
        el.classList.add("is-dragging");
      }
      el.scrollLeft = startLeft - dx;
    };
    const onUp = () => {
      down = false;
      el.classList.remove("is-dragging");
    };
    const onClick = (e) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    el.addEventListener("click", onClick, true);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);
  return ref;
}

/* ---------- Pointer-drag rotation for 3D stages (wall, room, globe, book) ---------- */
export function useDragRotate({ initial = 0, sensitivity = 0.35, autoSpin = 0 } = {}) {
  const ref = useRef(null);
  const [angle, setAngle] = useState(initial);
  const stateRef = useRef({ angle: initial, dragging: false, lastX: 0, vel: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const s = stateRef.current;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      if (!s.dragging) {
        if (Math.abs(s.vel) > 0.01) {
          s.angle += s.vel;
          s.vel *= 0.94;
          setAngle(s.angle);
        } else if (autoSpin && !fxOff()) {
          s.angle += autoSpin;
          setAngle(s.angle);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    const onDown = (e) => {
      s.dragging = true;
      s.lastX = e.clientX;
      s.vel = 0;
      el.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e) => {
      if (!s.dragging) return;
      const dx = e.clientX - s.lastX;
      s.lastX = e.clientX;
      s.vel = dx * sensitivity;
      s.angle += dx * sensitivity;
      setAngle(s.angle);
    };
    const onUp = () => {
      s.dragging = false;
    };
    const onKey = (e) => {
      if (e.key === "ArrowLeft") { s.angle -= 15; setAngle(s.angle); }
      if (e.key === "ArrowRight") { s.angle += 15; setAngle(s.angle); }
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("keydown", onKey);
    };
  }, [sensitivity, autoSpin]);
  const rotateBy = (deg) => {
    stateRef.current.angle += deg;
    setAngle(stateRef.current.angle);
  };
  return [ref, angle, rotateBy];
}
