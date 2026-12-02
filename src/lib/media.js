import { apiRequest, getAdminToken } from "./api";

/* Client-side media pipeline: resize + re-encode images (WebP, JPEG fallback),
   grab a poster frame for videos, then upload as a data URL to /api/v2/media. */

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function loadBitmap(file) {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {}
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

async function encode(source, maxSide, quality) {
  const w0 = source.width || source.videoWidth;
  const h0 = source.height || source.videoHeight;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  let blob = await canvasToBlob(canvas, "image/webp", quality);
  if (!blob || blob.type !== "image/webp") blob = await canvasToBlob(canvas, "image/jpeg", quality);
  return { blob, width: w, height: h };
}

export async function prepareImage(file, { maxSide = 1920, thumbSide = 560 } = {}) {
  if (!/^image\//.test(file.type)) throw new Error("Tệp không phải là ảnh.");
  const bmp = await loadBitmap(file);
  let full = await encode(bmp, maxSide, 0.86);
  if (full.blob.size > MAX_UPLOAD_BYTES) full = await encode(bmp, 1440, 0.78);
  if (full.blob.size > MAX_UPLOAD_BYTES) throw new Error("Ảnh quá lớn kể cả sau khi nén.");
  const thumb = await encode(bmp, thumbSide, 0.8);
  return {
    full: { dataUrl: await blobToDataUrl(full.blob), width: full.width, height: full.height, size: full.blob.size },
    thumb: { dataUrl: await blobToDataUrl(thumb.blob), width: thumb.width, height: thumb.height, size: thumb.blob.size }
  };
}

export async function prepareVideo(file) {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) throw new Error("Chỉ hỗ trợ video MP4, WebM hoặc MOV.");
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`Video quá lớn (${(file.size / 1048576).toFixed(1)} MB). Tối đa 3 MB — với video dài, hãy tải lên YouTube rồi dán liên kết.`);
  }
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  await new Promise((resolve, reject) => {
    video.onloadeddata = resolve;
    video.onerror = () => reject(new Error("Không đọc được video."));
  });
  video.currentTime = Math.min(1, (video.duration || 2) / 3);
  await new Promise((r) => (video.onseeked = r));
  const thumb = await encode(video, 560, 0.8);
  const out = {
    full: { dataUrl: await blobToDataUrl(file), width: video.videoWidth, height: video.videoHeight, size: file.size },
    thumb: { dataUrl: await blobToDataUrl(thumb.blob), width: thumb.width, height: thumb.height, size: thumb.blob.size }
  };
  URL.revokeObjectURL(url);
  return out;
}

export async function prepareAudio(file) {
  if (!/^audio\//.test(file.type)) throw new Error("Tệp không phải là âm thanh.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Tệp nhạc tối đa 3 MB.");
  return { dataUrl: await blobToDataUrl(file), size: file.size };
}

export async function uploadDataUrl(dataUrl, { name = "", width = 0, height = 0 } = {}) {
  const adminTok = getAdminToken();
  const res = await apiRequest("/api/v2/media", {
    method: "POST",
    body: { dataUrl, name, width, height },
    headers: adminTok ? { "X-Admin-Token": adminTok } : {}
  });
  return res.media;
}

/* Upload a picked file, returning { mediaId, thumbId, kind, width, height } */
export async function uploadMemoryFile(file) {
  if (/^image\//.test(file.type)) {
    const p = await prepareImage(file);
    const full = await uploadDataUrl(p.full.dataUrl, { name: file.name, width: p.full.width, height: p.full.height });
    const thumb = await uploadDataUrl(p.thumb.dataUrl, { name: `thumb-${file.name}`, width: p.thumb.width, height: p.thumb.height });
    return { kind: "image", mediaId: full.id, thumbId: thumb.id, width: p.full.width, height: p.full.height };
  }
  if (/^video\//.test(file.type)) {
    const p = await prepareVideo(file);
    const full = await uploadDataUrl(p.full.dataUrl, { name: file.name, width: p.full.width, height: p.full.height });
    const thumb = await uploadDataUrl(p.thumb.dataUrl, { name: `poster-${file.name}`, width: p.thumb.width, height: p.thumb.height });
    return { kind: "video", mediaId: full.id, thumbId: thumb.id, width: p.full.width, height: p.full.height };
  }
  throw new Error("Chỉ hỗ trợ ảnh hoặc video.");
}

/* Fetch helper that adds the admin header when an admin session exists */
export function v2(path, options = {}) {
  const adminTok = getAdminToken();
  return apiRequest(`/api/v2${path}`, {
    ...options,
    headers: { ...(options.headers || {}), ...(adminTok ? { "X-Admin-Token": adminTok } : {}) }
  });
}
