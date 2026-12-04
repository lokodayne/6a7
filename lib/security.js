"use strict";

/* One place for the site's security headers (local server reads this; vercel.json carries the
   same values for production, and scripts/check-headers.cjs keeps the two in sync). */
const CSP_APP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' data: blob:",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://open.spotify.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests"
].join("; ");

/* The sandbox runner hosts user/AI games: they need inline code, but may only be framed by 6A7 */
const CSP_SANDBOX = "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; img-src * data: blob:; media-src * data: blob:; frame-ancestors 'self'";

const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(self), display-capture=(self), fullscreen=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), magnetometer=(), gyroscope=(), accelerometer=(), browsing-topics=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains"
};

/* Sandboxed pages throw on localStorage; give them an in-memory copy so games still run */
const STORAGE_SHIM = "<script>(function(){function m(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{window[n].getItem('x')}catch(e){try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(_){}}})})();</script>";

function withStorageShim(html) {
  const s = String(html || "");
  const m = s.match(/<head[^>]*>/i);
  if (m) return s.replace(m[0], m[0] + STORAGE_SHIM);
  return STORAGE_SHIM + s;
}

module.exports = { CSP_APP, CSP_SANDBOX, BASE_HEADERS, STORAGE_SHIM, withStorageShim };
