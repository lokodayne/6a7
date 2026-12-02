import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { apiRequest, formatBytes, validateSlugClient } from "../lib/api";

export default function SubmissionsPane({ submissions, onPublished }) {
  const { t } = useI18n();
  const { showToast } = useToast();

  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [fileSize, setFileSize] = useState(0);
  const [slugStatus, setSlugStatus] = useState({ state: "idle", text: "" });
  const [slugValid, setSlugValid] = useState(false);
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const [submitting, setSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState("");

  const fileInputRef = useRef(null);
  const hostPrefix = `${window.location.host || "6a7.vercel.app"}/`;

  useEffect(() => {
    const trimmed = slug.trim();
    if (!trimmed) {
      setSlugValid(false);
      setSlugStatus({ state: "idle", text: t("sub_slug_hint") });
      return undefined;
    }

    const clientCheck = validateSlugClient(trimmed);
    if (!clientCheck.ok) {
      setSlugValid(false);
      setSlugStatus({ state: "error", text: clientCheck.reason });
      return undefined;
    }

    setSlugStatus({ state: "checking", text: clientCheck.reason });
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest(`/api/submissions/check?slug=${encodeURIComponent(clientCheck.normalized)}`);
        setSlugValid(Boolean(res.ok));
        setSlugStatus({ state: res.ok ? "ok" : "error", text: res.reason || "" });
      } catch (err) {
        setSlugValid(false);
        setSlugStatus({ state: "error", text: err.message });
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [slug, t]);

  const handleFile = (file) => {
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setFeedback({ text: "File HTML vượt quá 1.5 MB.", error: true });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "");
      setHtmlContent(content);
      setFileName(file.name);
      setFileSize(file.size);
      setFeedback({ text: "", error: false });
      if (!slug.trim()) {
        const suggested = file.name
          .replace(/\.html?$/i, "")
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 48);
        if (suggested) setSlug(suggested);
      }
      if (!title.trim()) {
        setTitle(file.name.replace(/\.html?$/i, "").slice(0, 100));
      }
    };
    reader.readAsText(file, "utf-8");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!slugValid) {
      setFeedback({ text: slugStatus.text || "Vui lòng nhập đường dẫn hợp lệ và không trùng root.", error: true });
      return;
    }
    if (!htmlContent.trim()) {
      setFeedback({ text: "Vui lòng chọn tệp .html để xuất bản.", error: true });
      return;
    }
    setSubmitting(true);
    setFeedback({ text: "", error: false });
    try {
      const data = await apiRequest("/api/submissions", {
        method: "POST",
        body: {
          slug: slug.trim().toLowerCase(),
          title: title.trim(),
          fileName: fileName || `${slug.trim().toLowerCase()}.html`,
          htmlContent
        }
      });
      const publishedPath = data.submission?.urlPath || `/${slug.trim().toLowerCase()}`;
      setFeedback({ text: `Xuất bản thành công tại ${publishedPath}`, error: false });
      showToast(`Đã xuất bản trang web tại ${publishedPath}`);
      setSlug("");
      setTitle("");
      setHtmlContent("");
      setFileName("");
      setFileSize(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
      onPublished();
    } catch (err) {
      setFeedback({ text: err.message, error: true });
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = async (itemSlug) => {
    const url = `${window.location.origin}/${itemSlug}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {}
    setCopiedSlug(itemSlug);
    showToast(`Đã sao chép: ${url}`);
    window.setTimeout(() => setCopiedSlug((cur) => (cur === itemSlug ? "" : cur)), 1700);
  };

  return (
    <div className="dash-pane" data-dash-pane="submissions">
      <div className="dash-pane-intro">
        <h3>{t("sub_title")}</h3>
        <p>{t("sub_desc")}</p>
      </div>

      <div className="sub-grid">
        <form id="sub-form" className="glass-card sub-form-card" onSubmit={handleSubmit}>
          <div className="sub-card-head">
            <h3>{t("sub_form_head")}</h3>
          </div>

          <label className="field-group">
            <span className="field-label">{t("sub_slug_label")}</span>
            <div className="slug-input-wrap">
              <span className="slug-prefix" id="slug-host-prefix">{hostPrefix}</span>
              <input
                type="text"
                id="sub-slug"
                name="slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder={t("sub_slug_ph")}
                required
                autoComplete="off"
                spellCheck="false"
              />
            </div>
            <span
              className={`slug-status${slugStatus.state === "ok" ? " is-ok" : slugStatus.state === "error" ? " is-err" : ""}`}
              id="sub-slug-status"
              aria-live="polite"
            >
              {slugStatus.text || t("sub_slug_hint")}
            </span>
          </label>

          <label className="field-group">
            <span className="field-label">{t("sub_title_label")}</span>
            <input
              type="text"
              id="sub-title"
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("sub_title_ph")}
              required
              maxLength={100}
            />
          </label>

          <div className="field-group">
            <span className="field-label">{t("sub_file_label")}</span>
            <label
              className={`html-dropzone${dragActive ? " is-drag" : ""}`}
              id="sub-dropzone"
              htmlFor="sub-file"
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer?.files?.[0];
                if (f) handleFile(f);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                id="sub-file"
                accept=".html,.htm,text/html"
                hidden
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <strong id="sub-file-label">{fileName || t("sub_drop_title")}</strong>
              <small id="sub-file-meta">
                {fileSize ? `${formatBytes(fileSize)} • Sẵn sàng xuất bản` : t("sub_drop_meta")}
              </small>
            </label>
          </div>

          <div className="sub-actions">
            <button type="submit" id="sub-submit-btn" className="btn-3d sub-submit-btn" disabled={submitting}>
              <span>{submitting ? "..." : t("sub_publish_btn")}</span>
            </button>
            <a href="/htmltest" target="_blank" rel="noopener noreferrer" className="btn-ghost">
              <span>{t("sub_demo_btn")}</span>
            </a>
          </div>
          {feedback.text && (
            <p className={`form-feedback${feedback.error ? " is-error" : " is-success"}`} id="sub-feedback" aria-live="polite">
              {feedback.text}
            </p>
          )}
        </form>

        <div className="glass-card sub-list-card">
          <div className="sub-card-head">
            <h3>{t("sub_list_head")}</h3>
            <span className="sub-count-pill" id="sub-count-pill">
              {submissions.length} {t("sub_pages_unit")}
            </span>
          </div>
          <div id="sub-list" className="sub-list">
            {submissions.length === 0 ? (
              <p className="dc-empty">{t("sub_empty")}</p>
            ) : (
              submissions.map((item) => (
                <article key={item.slug} className="sub-item">
                  <div className="sub-item-info">
                    <strong>{item.title}</strong>
                    <span className="sub-item-meta">
                      /{item.slug} • @{item.authorUsername}
                    </span>
                  </div>
                  <div className="sub-item-actions">
                    <a
                      href={`/${item.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="sub-link-btn is-open"
                    >
                      {t("sub_open_web")}
                    </a>
                    <button
                      type="button"
                      className={`sub-link-btn${copiedSlug === item.slug ? " is-copied" : ""}`}
                      onClick={() => copyLink(item.slug)}
                    >
                      {copiedSlug === item.slug ? t("sub_copied") : t("sub_copy_link")}
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
