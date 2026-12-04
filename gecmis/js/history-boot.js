/* RoseSun Weather · Geçmiş — ilk çizimden önce tema/görünüm/dil (anti-FOUC).
 * Ana uygulamanın <head> içindeki başlatıcısıyla aynı kurallar; CSP satır içi
 * betiğe izin vermediği için ayrı dosyadadır. YALNIZ beyaz listedeki değerleri
 * uygular; asıl doğrulama ve kayıt history-app.js / history-state.js'tedir.
 * Ana uygulamadan ilk gelişte tercihler henüz depoda değil, fragment'tadır;
 * o yüzden fragment'taki tema/görünüm/dil de burada okunur (kaydedilmez). */
(function () {
  "use strict";
  var THEMES = ["auto", "autumn", "winter", "spring", "summer", "default"];
  var SCHEMES = ["light", "dark", "system"];
  var LANGS = ["tr", "en", "de", "ru"];
  function get(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  var hash = {};
  try {
    var raw = String(location.hash || "").replace(/^#/, "");
    if (raw && raw.length <= 2048) {
      var params = new URLSearchParams(raw);
      if (params.get("v") === "1") {
        ["theme", "scheme", "lang", "lat"].forEach(function (k) {
          if (params.getAll(k).length === 1) hash[k] = params.get(k);
        });
      }
    }
  } catch (e) {}
  var root = document.documentElement;
  try {
    var pref = THEMES.indexOf(hash.theme) >= 0 ? hash.theme : get("gh_theme_preference");
    if (THEMES.indexOf(pref) < 0) pref = "auto";
    var theme = pref;
    if (pref === "auto") {
      var lat = 40;
      var latText = /^-?\d{1,2}(\.\d{1,6})?$/.test(hash.lat || "") ? hash.lat : null;
      if (latText === null) {
        try {
          var saved = JSON.parse(get("gecmis_last_location") || "null");
          if (saved && typeof saved.lat === "number") latText = String(saved.lat);
        } catch (e) {}
      }
      if (latText !== null && isFinite(Number(latText))) lat = Number(latText);
      var m = new Date().getMonth();
      var north = lat >= 0;
      if (m >= 2 && m <= 4) theme = north ? "spring" : "autumn";
      else if (m >= 5 && m <= 7) theme = north ? "summer" : "winter";
      else if (m >= 8 && m <= 10) theme = north ? "autumn" : "spring";
      else theme = north ? "winter" : "summer";
    }
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-theme-mode", pref);
  } catch (e) {}
  try {
    var sp = SCHEMES.indexOf(hash.scheme) >= 0 ? hash.scheme : get("gh_color_scheme");
    if (SCHEMES.indexOf(sp) < 0) sp = "dark";
    var sc = sp;
    if (sp === "system") {
      sc = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    root.setAttribute("data-scheme", sc);
    root.setAttribute("data-scheme-mode", sp);
  } catch (e) {
    root.setAttribute("data-scheme", "dark");
  }
  try {
    var lang = LANGS.indexOf(hash.lang) >= 0 ? hash.lang : get("gercek_hava_language");
    if (LANGS.indexOf(lang) < 0) {
      var nav = String(navigator.language || "en").toLowerCase();
      lang = nav.indexOf("tr") === 0 ? "tr" : nav.indexOf("de") === 0 ? "de" : "en";
    }
    root.setAttribute("lang", lang);
  } catch (e) {}
})();
