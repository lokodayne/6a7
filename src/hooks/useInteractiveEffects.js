import { useEffect } from "react";

/* GPU-only, zero-lag scroll choreography: once-only IntersectionObserver + smooth count-up */
export function useInteractiveEffects(routeKey) {
  useEffect(() => {
    document.body.classList.add("perf-lite");

    const progressBar = document.querySelector(".scroll-progress-bar");
    const onScroll = () => {
      if (!progressBar) return;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      progressBar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const revealEls = Array.from(document.querySelectorAll("[data-reveal]"));
    let observer = null;

    if (prefersReduced || !("IntersectionObserver" in window)) {
      revealEls.forEach((el) => el.classList.add("is-visible"));
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-visible");
            const counter = entry.target.querySelector("[data-count]");
            if (counter && !counter.dataset.counted) {
              counter.dataset.counted = "1";
              const target = parseInt(counter.getAttribute("data-count") || "32", 10);
              const start = performance.now();
              const dur = 820;
              const step = (now) => {
                const p = Math.min(1, (now - start) / dur);
                const eased = 1 - Math.pow(1 - p, 4);
                counter.textContent = String(Math.round(eased * target));
                if (p < 1) requestAnimationFrame(step);
              };
              requestAnimationFrame(step);
            }
            observer.unobserve(entry.target);
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
      );
      revealEls.forEach((el) => observer.observe(el));
    }

    return () => {
      window.removeEventListener("scroll", onScroll);
      if (observer) observer.disconnect();
    };
  }, [routeKey]);
}
