import { useEffect } from "react";

/* Per-page SEO metadata: title, description, Open Graph, canonical */
function setMeta(selector, attr, key, value) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", value);
}

export function usePageMeta(title, description, image) {
  useEffect(() => {
    const full = title ? `${title} · 6A7 Animation` : "6A7 Animation – THCS Vân Đồn";
    document.title = full;
    if (description) {
      setMeta('meta[name="description"]', "name", "description", description);
      setMeta('meta[property="og:description"]', "property", "og:description", description);
    }
    setMeta('meta[property="og:title"]', "property", "og:title", full);
    if (image) setMeta('meta[property="og:image"]', "property", "og:image", new URL(image, window.location.origin).href);
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = window.location.origin + window.location.pathname;
  }, [title, description, image]);
}
