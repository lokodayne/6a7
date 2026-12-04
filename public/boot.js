/* Runs before the app: apply saved light/dark, accent and text size so there is no flash.
   Kept as a file (not inline) so the Content-Security-Policy can forbid inline scripts. */
(function () {
  try {
    var p = JSON.parse(localStorage.getItem("class6a7_prefs_v2") || "{}");
    var d = document.documentElement;
    d.dataset.theme = p.theme === "dark" ? "dark" : "light";
    d.dataset.accent = p.accent || "sky";
    if (p.fontScale) d.style.fontSize = Math.round(16 * p.fontScale) + "px";
  } catch (e) {}
})();
