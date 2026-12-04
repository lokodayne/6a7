import React from "react";

/* A crash or a missing code chunk (old tab after a new deploy) used to leave a blank white page.
   Chunk errors reload once automatically; anything else shows a small recovery card. */
const KEY = "6a7_chunk_reload";
const isChunkError = (err) => /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|Loading chunk|reading 'default'/i.test(String(err?.message || err));

export function reloadOnceForChunk() {
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < 20000) return false;
  sessionStorage.setItem(KEY, String(Date.now()));
  window.location.reload();
  return true;
}

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    if (isChunkError(error)) reloadOnceForChunk();
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app-crash" role="alert">
        <img src="/assets/header-avatar.jpg" alt="" width="64" height="64" />
        <h1>Trang gặp chút trục trặc</h1>
        <p>Có thể web vừa được cập nhật. Tải lại là xong.</p>
        <button type="button" onClick={() => { sessionStorage.removeItem(KEY); window.location.reload(); }}>Tải lại trang</button>
      </div>
    );
  }
}
