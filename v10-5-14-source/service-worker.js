// RoseSun Weather - v10.9.71 PWA service worker
// Announcement policy revision: daily-ten (keep existing daily counts).
// PWA metadata refresh 2026-11-10: display=fullscreen, orientation=any; preserve existing voice caches.
// Open-tab refresh 2026-11-16: bytes changed on purpose so tabs open since before the support-poll page reload once; cache name unchanged.
// Amaç: Chrome/Edge masaüstünde yüklenebilir PWA kriterlerini tamamlamak.
// Not: Hava API isteklerini cache'lemeyiz; tahmin verisi her zaman canlı ağdan gelsin.
// v10.7.92: shell dosyalarında ÖNCE tam eşleşme aranır — `?v=` cache-bust'ın
// çalışması için şart. Gevşek (ignoreSearch) eşleşme yalnız çevrimdışı çaresidir.

const CACHE_NAME = "gercek-hava-v10-9-71";


const APP_SHELL = [
  "./",
  "./index.html",
  "./duyuru-v10.9.30.js",
  "./duyuru-v10.9.30.css",
  "./duyuru-v10.9.30.jpg",
  "./duyuru-kirmizi-v10.9.30.jpg",
  "./manifest.webmanifest",
  "./suncalc.js",
  "./reality-cloud.js",
  "./reality-precip.js",
  "./rainviewer.js",
  "./reality-lightning.js",
  "./reality-fog.js",
  "./favicon.ico",
  "./favicon-16x16.png",
  "./favicon-32x32.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-192.png",
  "./icon-maskable-512.png",
  "./rosesun-sweater.svg",
  "./rosesun-logo-header-transparent.svg",
  "./apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined)
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith("gercek-hava-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Open-Meteo, Nominatim, CDN vb. harici istekler canlı ağdan gitsin.
  // Böylece hava verisi bayat cache'e düşmez.
  if (url.origin !== self.location.origin) return;

  // Paths under /game/ are separate apps with their own HTTPS authentication
  // and caching policy; let the browser handle them directly.
  const separateAppPath = new URL(
    url.origin + url.pathname.replace(/%([0-9a-f]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    ).replace(/[?#\\]/g, (character) => encodeURIComponent(character)).replace(/\/{2,}/g, "/")
  ).pathname;
  if (separateAppPath === "/game" || separateAppPath.startsWith("/game/")) return;

  // Navigation (HTML) istekleri için Network-First stratejisi
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            return response;
          }
          /* v10.8.22 (AGY bulgusu): eskiden burada yalniz `caches.match(request)`
           * vardi. Onbellekte o URL yoksa Promise `undefined` ile cozulur ve
           * `respondWith(undefined)` tarayicida
           * "TypeError: Failed to convert value to Response" firlatir — yani
           * sunucu 503 dondugunde kullanici uygulamanin cevrimdisi kabugunu
           * degil, tarayicinin kirik sayfasini gorur. */
          return caches.match(request)
            .then((cached) => cached || caches.match("./index.html"))
            .then((fallback) => fallback || response);
        })
        /* v10.8.22 — AYNI KUSUR BU YOLDA DA VARDI, AGY yalniz ustteki dali
         * duzeltmisti. Ag tamamen koptugunda ve `./index.html` henuz
         * onbellege girmemisse bu satir da `undefined` cozup ayni TypeError i
         * firlatiyordu. Artik son care olarak acik bir Response uretilir:
         * cevrimdisi oldugunu SOYLEYEN bir yanit, hicbir yanit olmamasindan
         * ve tarayici hatasindan iyidir. */
        .catch(() => caches.match("./index.html").then((kabuk) => kabuk || new Response(
          "<!DOCTYPE html><meta charset=\"utf-8\"><title>Çevrimdışı</title>" +
          "<body style=\"font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:2rem\">" +
          "<h1>Çevrimdışısınız</h1><p>Bağlantı kurulamadı ve bu sayfanın çevrimdışı kopyası henüz kaydedilmemiş.</p>" +
          "<p>Bağlantı gelince sayfayı yenileyin.</p>",
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        )))
    );
    return;
  }

  // Diğer shell assetleri için Cache-First stratejisi
  event.respondWith(
    /* v10.7.92 — CACHE-BUST ARTIK GERÇEKTEN ÇALIŞIYOR.
     *
     * Eskiden ilk arama `{ ignoreSearch: true }` ile yapılıyordu. Amaç
     * çevrimdışıyken `reality-cloud.js?v=…` isteğini APP_SHELL'deki sorgusuz
     * kopyayla karşılamaktı — ama yan etkisi şuydu: sürüm numarası
     * artırıldığında bile cache'teki ESKİ dosya döndürülüyordu, çünkü sorgu
     * yok sayılıyordu. Yani CLAUDE.md'nin 8. kanonik noktası (`?v=` cache
     * busting) service worker tarafından tamamen etkisiz hale getiriliyordu:
     * yeni index.html + eski motor dosyaları birlikte çalışabiliyordu.
     * Tarayıcıda ölçüldü: aynı cache'e sorgusuz konan yanıt,
     * `?v=10.7.99` isteğine `ignoreSearch: true` ile dönüyordu.
     *
     * Doğru sıra: ÖNCE tam eşleşme (sorgu dahil) → yoksa AĞ → ağ da yoksa
     * çevrimdışı çaresi olarak gevşek eşleşme. Böylece yeni sürüm daima
     * ağdan iner, çevrimdışı davranış ise korunur. */
    caches.match(request).then((cached) => {
      if (cached) return cached;

      return fetch(request).then((response) => {
        if (!response || !response.ok) return response;

        const path = url.pathname;
        const isShellAsset =
          path.endsWith("/") ||
          path.endsWith("/index.html") ||
          path.endsWith("/manifest.webmanifest") ||
          path.endsWith("/suncalc.js") ||
          path.endsWith("/reality-cloud.js") ||
          path.endsWith("/reality-precip.js") ||
          path.endsWith("/rainviewer.js") ||
          path.endsWith("/reality-lightning.js") ||
          path.endsWith("/reality-fog.js") ||
          path.endsWith("/i18n-ru.js") ||   // v10.8.94: yalnız Rusça kullanıcıda iner, sonra önbellekten
          path.endsWith("/favicon.ico") ||
          path.endsWith(".png");

        const isNewYearSvg = path.startsWith("/assets/new-year-2027/") &&
          request.destination === "image" &&
          response.headers.get("content-type")?.startsWith("image/svg+xml");

        if (isShellAsset || isNewYearSvg) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }

        return response;
      /* Ağ yok: çevrimdışı çaresi. Sorgu yok sayılarak APP_SHELL'deki kanonik
       * kopya kullanılır. Sürüm eski olabilir ama çevrimdışıyken eski dosya,
       * hiç dosya olmamasından iyidir.
       *
       * v10.8.22: gevşek eşleşme de boş dönebilir. `respondWith(undefined)`
       * navigasyondaki ile AYNI TypeError'ı fırlatır; bu dalda da açık bir
       * yanıt üretilir. Alt kaynak için 504 doğru koddur: istek gerçekten
       * tamamlanamadı, ama hata tarayıcıya anlaşılır biçimde bildirilir.
       *
       * NOT: bu açıklama `.catch(...)` GÖVDESİNİN DIŞINDA durmalıdır —
       * `tests/onbellek-ve-son-guncelleme-v10.7.87.test.cjs` gövdeyi 400
       * karakterlik bir pencerede arar ve uzun bir yorum onu kaçırtır. */
      }).catch(() =>
        caches.match(request, { ignoreSearch: true })
          .then((gevsek) => gevsek || new Response("", { status: 504, statusText: "Offline and not cached" }))
      );
    })
  );
});
