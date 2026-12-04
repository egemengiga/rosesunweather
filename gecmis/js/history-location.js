/* RoseSun Weather · Geçmiş — konum arama ve cihaz konumu.
 *
 *  - v1.2.4 (11.11.2026, maintainer: "ana sayfadaki Ara düğmesine bastığım gibi çalışsın ama basmak
 *    gerekmesin … kopya çek, bozmadan"): sıralama ana uygulamanın Ara sıralamasının BİREBİR kopyasıdır
 *    (history-ana-arama.js, gecmis/scripts/ana-arama-kopyala.cjs ile index.html'den çıkarılır).
 *    Yazarken (400 ms bekleme, en az 2 harf): Open-Meteo (arayüz dili + en/de/tr, ana sayfa gibi) +
 *    Photon (Nominatim yerine; Nominatim kuralı otomatik tamamlamayı yasaklar). Enter'da (telefonda
 *    klavyenin "ara" tuşu; 10.10.2026'dan beri ayrı düğme yok) Nominatim de eklenir — ana sayfanın Ara'sı.
 *    Nominatim sonucu oturum boyunca saklanır (politika: "Results must be cached").
 *    Önceden yazarken yalnız Open-Meteo soruluyordu: "marmarakoy" yalnız Doğansaray'ı (Yozgat) buluyordu.
 *  - Her arama bir sıra numarası taşır; geç gelen eski yanıt yeni listeyi ezmez.
 *  - Cihaz konumu YALNIZ "Konumumu kullan" tıklamasıyla istenir, sayfa
 *    açılışında asla. Koordinat ağdan önce ~1 km'ye yuvarlanır.
 *  - Konum niyeti sayacı: GPS beklenirken kullanıcı listeden bir yer seçerse
 *    geç gelen GPS sonucu o seçimi ezmez.
 */

import { HistoryApiError, YEREL_IL_ADLARI, geocodingHam, nominatimHam, photonHam, photonNominatimBicimi, reverseGeocode, sadeAd } from "./history-api.js";
import * as ana from "./history-ana-arama.js";
import { isValidTimeZone } from "./history-time.js";
import { countryName, t } from "./history-i18n.js";
import { renderSearchResults } from "./history-render.js";
import { roundCoordinate, sanitizeName } from "./history-state.js";

const DEBOUNCE_MS = 400;
/* v1.2.7 (12.11.2026, maintainer: "içerenköy, örnekli, ankara yazınca bile çok uzun bekliyor, bazen sonuç dönmüyor"):
 * liste Open-Meteo + Photon birlikte gelince çizilir. Photon bugün 29–35 sn yanıt verdi (Open-Meteo 0,02 sn); her harfte
 * 8 sn zaman aşımı bekleniyordu. Photon en çok PHOTON_BEKLEME_MS beklenir; zaman aşımı/ağ hatasında PHOTON_ARA_MS
 * boyunca hiç sorulmaz, liste Open-Meteo ile hemen gelir. Yeni harfle iptal edilen istek (aborted) sayılmaz.
 * Enter'daki Nominatim ve sıralama aynı. */
export const PHOTON_BEKLEME_MS = 2500;
export const PHOTON_ARA_MS = 60000;
export function photonKorumali(cagir, { araMs = PHOTON_ARA_MS, simdi = () => Date.now() } = {}) {
  let kapaliBitis = 0;
  let son = 0;
  // v1.2.8 (Codex denetimi): durumu yalnız EN SON başlatılan istek değiştirir; eski isteğin geç gelen başarısı kapatmayı
  // silmez, geç gelen hatası yeni başarıdan sonra kapatma başlatmaz.
  return async (...args) => {
    if (simdi() < kapaliBitis) return null;
    const no = ++son;
    try {
      const sonuc = await cagir(...args);
      if (no === son) kapaliBitis = 0;
      return sonuc;
    } catch (e) {
      if (no === son && e instanceof HistoryApiError && (e.kind === "timeout" || e.kind === "network")) kapaliBitis = simdi() + araMs;
      throw e;
    }
  };
}

function uniqueParts(parts) {
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    if (!p) continue;
    const key = p.toLocaleLowerCase("tr");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/* Ana uygulama v10.8.70 kuralı: TR dışındaki konumlarda başlığa ülke adı
 * eklenir (arayüz dilinde, ISO kodundan); TR'de eklenmez; ad zaten ülkeyi
 * içeriyorsa tekrar eklenmez. */
export function displayNameFor(location, lang) {
  const base = location?.name || "";
  const code = location?.countryCode;
  if (!base || !code || code === "TR") return base;
  const country = countryName(code, lang);
  if (!country) return base;
  const parts = base.split(",").map(s => s.trim().toLocaleLowerCase("tr"));
  if (parts.includes(country.toLocaleLowerCase("tr"))) return base;
  return `${base}, ${country}`;
}

export function locationFromResult(result) {
  const name = uniqueParts([result.name, result.admin1]).join(", ");
  return {
    lat: roundCoordinate(result.lat, "manual"),
    lon: roundCoordinate(result.lon, "manual"),
    name: sanitizeName(name) || result.name,
    countryCode: result.countryCode || null,
    tz: result.tz || null,
    source: "manual"
  };
}

export function describeResult(result, lang) {
  const country = (result.countryCode && countryName(result.countryCode, lang)) || result.country;
  // "Bandırma — Bandırma İlçesi, …" tekrarını önle: adla başlayan idari ad atlanır.
  const nameKey = result.name.toLocaleLowerCase("tr");
  const detail = uniqueParts([result.admin2, result.admin1, country]
    .filter(p => p && !p.toLocaleLowerCase("tr").startsWith(nameKey)));
  return { title: result.name, detail: detail.join(", ") };
}

/* Ana sayfanın sonuç kaydını bu sitenin liste kaydına çevirir (ad/il/ilçe/ülke ayrı alanlar; dış veri temizlenir). */
function siteSonucu(item) {
  if (!item) return null;
  const lat = Number(item.latitude), lon = Number(item.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  // Ad ve ilçe ana sayfanın listede gösterdiği etiketten ("Marmarakoy, Bandırma, Balıkesir"): Nominatim
  // kaydının adı "Marmarakoy Mahallesi", ilçesi yalnız etikette; ana sayfa da etiketi gösterir.
  const etiket = String(item.label || "").split(",").map(x => x.trim()).filter(Boolean);
  const name = sanitizeName(etiket[0]) || sanitizeName(item.name);
  if (!name) return null;
  const admin1 = sanitizeName(item.admin1);
  let admin2 = sanitizeName(item.admin2);
  if (!admin2) admin2 = sanitizeName(etiket.slice(1).find(p => p !== admin1 && p !== item.country) || "");
  const cc = typeof item.countryCode === "string" && /^[A-Za-z]{2}$/.test(item.countryCode) ? item.countryCode.toUpperCase() : null;
  return { name, admin1, admin2, country: sanitizeName(item.country), countryCode: cc, lat, lon,
    tz: isValidTimeZone(item.timezone) ? item.timezone : null, source: item.source || null };
}

/* v1.2.7: Photon kapalı/yavaşken yazarken liste yalnız Open-Meteo yazımını gösterir (GeoNames 11524791 "Icerenkoy").
 * Kullanıcı adı Türkçe harflerle yazdıysa (ç ğ ö ş ü'den en az biri) ve sonuç adı yazılandan YALNIZ harf işaretiyle
 * ayrılıyorsa ad yazılan biçime getirilir: her farklı harfte sonuç ASCII, yazılan Türkçe harf; işaret yalnız eklenir.
 * I/İ tek başına yetmez ("İsparta" yazmak "Isparta"yı değiştirmez). Nokta, sıra, ilçe/il aynı. Gelecek ile aynı kural. */
const TR_ISARET = /[çğöşüÇĞÖŞÜ]/;
export function yazilanYazimiUygula(sonuc, sorgu) {
  const ad = sonuc && sonuc.name ? sonuc.name : "";
  const s = String(sorgu || "").trim();
  if (!ad || s.length < ad.length || !TR_ISARET.test(s)) return sonuc;
  if (s.length > ad.length && !/[\s,]/.test(s[ad.length])) return sonuc;
  let yeni = "", turkceEklendi = false;
  for (let i = 0; i < ad.length; i++) {
    const n = ad[i];
    const y = n !== n.toLocaleLowerCase("tr") ? s[i].toLocaleUpperCase("tr") : s[i].toLocaleLowerCase("tr");
    // v1.2.8 (Codex): büyük harfle yazılan düz "I" sonuçtaki "i" ile aynı harf sayılır; "ÖRNEKLI" -> "Örneklı" olmaz.
    if (y === n || (s[i] === "I" && n === "i")) { yeni += n; continue; }
    if (n > "~" || y.length !== 1 || y <= "~" || sadeAd(y) !== sadeAd(n)) return sonuc;
    if (TR_ISARET.test(y)) turkceEklendi = true;
    yeni += y;
  }
  return turkceEklendi ? { ...sonuc, name: yeni } : sonuc;
}

/* Ana sayfanın searchLocation sıralamasının aynısı: birleştir → tekilleştir → izinli → puanla → idari merkez
 * gölgelemesi → sırala → ilk 12. Tek ek: yerel il adı (Urfa → Şanlıurfa, v1.1.3) resmi sonucu başa konur;
 * ana sayfa bunu Ara'da Nominatim'den bulur, yazarken Nominatim olmadığı için bu sitenin kuralı korunur. */
export function anaAramaSirala(query, { omHam = [], nominatimHam = [], yerelResmi = null } = {}) {
  const provinceHint = ana.detectProvinceHint(query);
  const primaryQuery = ana.removeProvinceFromQuery(query, provinceHint);
  const combined = [
    ...omHam.map(p => ana.openMeteoPlaceToResult(p, query, provinceHint)),
    ...nominatimHam.map(ana.nominatimPlaceToResult)
  ];
  const ranked = ana.suppressShadowedAdministrativeCentroids(
    ana.dedupeSearchResults(combined, primaryQuery)
      .filter(ana.isAllowedSearchResult)
      .map(item => ana.scoreSearchResult(item, query, provinceHint, primaryQuery))
  )
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);
  let out = ranked.map(siteSonucu).filter(Boolean).map(r => yazilanYazimiUygula(r, query));
  const yerel = yerelResmi ? siteSonucu(ana.openMeteoPlaceToResult(yerelResmi, query, provinceHint)) : null;
  if (yerel) out = [yerel, ...out.filter(r => Math.abs(r.lat - yerel.lat) >= 0.01 || Math.abs(r.lon - yerel.lon) >= 0.01)].slice(0, 12);
  return out;
}

export function createLocationController({ input, list, status, gpsButton, getLang, onSelect, fetchImpl, chip = null, spacer = null }) {
  let seq = 0;
  let controller = null;
  let debounceTimer = null;
  let intent = 0;
  let lastResults = [];
  const klavye = klavyeHizalayici({ input, list, chip, spacer });
  /* Nominatim politikası sonuçların saklanmasını ister; aynı sorgu (dil + sade metin) oturum boyunca
   * yeniden sorulmaz. Yalnız başarılı yanıt saklanır; en çok 50 kayıt. */
  const photonSor = photonKorumali((query, signal) => photonHam(query, { signal, fetchImpl, timeoutMs: PHOTON_BEKLEME_MS }));
  const nominatimOnbellek = new Map();
  async function nominatimOnbellekli(query, lang, signal) {
    const anahtar = `${lang}|${sadeAd(query)}`;
    if (nominatimOnbellek.has(anahtar)) return nominatimOnbellek.get(anahtar);
    const sonuc = await nominatimHam(query, lang, { signal, fetchImpl });
    if (nominatimOnbellek.size >= 50) nominatimOnbellek.delete(nominatimOnbellek.keys().next().value);
    nominatimOnbellek.set(anahtar, sonuc);
    return sonuc;
  }

  function setStatus(text) {
    status.textContent = text || "";
  }

  function closeList() {
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    lastResults = [];
    klavye.planla();
  }

  function pick(result) {
    intent++;
    seq++;
    controller?.abort();
    closeList();
    setStatus("");
    input.value = "";
    klavye.secimSonrasi();
    onSelect(locationFromResult(result));
  }

  function show(results) {
    lastResults = results;
    const lang = getLang();
    renderSearchResults(list, results, r => describeResult(r, lang), pick);
    input.setAttribute("aria-expanded", results.length ? "true" : "false");
    klavye.planla();
  }

  async function run(query, { explicit }) {
    const lang = getLang();
    const mySeq = ++seq;
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    if (query.length < 2) {
      closeList();
      setStatus(explicit ? t(lang, "searchTooShort") : "");
      return;
    }
    setStatus(t(lang, "searching"));
    try {
      /* Ana sayfa gibi: Open-Meteo il ipucu çıkarılmış sorguyla, arayüz dili + en/de/tr. Photon (yazarken
       * Nominatim yerine) ve Enter'da Nominatim tam sorguyla. Bir kaynak düşse bile öbürleri gösterilir;
       * hiç sonuç yoksa ve bir kaynak düştüyse "bulunamadı" denmez, o kaynağın hatası (önce istek sınırı). */
      const omSorgu = ana.removeProvinceFromQuery(query, ana.detectProvinceHint(query)) || query;
      const diller = [...new Set([lang, "en", "de", "tr"])];
      const resmi = YEREL_IL_ADLARI[sadeAd(query)];
      const istekler = [
        ...diller.map(d => geocodingHam(omSorgu, d, { signal, fetchImpl })),
        photonSor(query, signal),
        ...(resmi ? [geocodingHam(resmi, lang, { signal, fetchImpl })] : []),
        ...(explicit ? [nominatimOnbellekli(query, lang, signal)] : [])
      ];
      const kaynaklar = await Promise.allSettled(istekler);
      if (mySeq !== seq) return;
      const iptal = kaynaklar.find(k => k.status === "rejected" && k.reason instanceof HistoryApiError && k.reason.kind === "aborted");
      if (iptal) throw iptal.reason;
      const deger = k => (k && k.status === "fulfilled" ? k.value : null);
      const omHam = kaynaklar.slice(0, diller.length).flatMap(k => deger(k) || []);
      const photon = photonNominatimBicimi(deger(kaynaklar[diller.length]), sadeAd(query).split(/\s+/)[0]);
      let sira = diller.length + 1;
      const yerelResmi = resmi ? ((deger(kaynaklar[sira++]) || [])[0] || null) : null;
      const nominatim = explicit ? (deger(kaynaklar[sira++]) || []) : [];
      const results = anaAramaSirala(query, { omHam, nominatimHam: [...nominatim, ...photon], yerelResmi });
      if (!results.length) {
        const hatalar = kaynaklar.filter(k => k.status === "rejected").map(k => k.reason);
        if (hatalar.length) throw hatalar.find(e => e instanceof HistoryApiError && e.kind === "rate-limit") || hatalar[0];
      }
      show(results);
      setStatus(results.length ? "" : (explicit ? t(lang, "searchNoResults") : ""));
    } catch (error) {
      if (mySeq !== seq || (error instanceof HistoryApiError && error.kind === "aborted")) return;
      closeList();
      setStatus(t(lang, error instanceof HistoryApiError && error.kind === "rate-limit" ? "err.rate-limit" : "searchError"));
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    const query = input.value.trim();
    debounceTimer = setTimeout(() => run(query, { explicit: false }), DEBOUNCE_MS);
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      clearTimeout(debounceTimer);
      run(input.value.trim(), { explicit: true });
    } else if (event.key === "ArrowDown" && !list.hidden) {
      event.preventDefault();
      list.querySelector(".result-option")?.focus();
    } else if (event.key === "Escape") {
      closeList();
    }
  });
  list.addEventListener("keydown", event => {
    const options = [...list.querySelectorAll(".result-option")];
    const index = options.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      options[Math.min(options.length - 1, index + 1)]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index <= 0) input.focus();
      else options[index - 1]?.focus();
    } else if (event.key === "Escape") {
      closeList();
      input.focus();
    }
  });
  document.addEventListener("click", event => {
    if (!list.hidden && !list.contains(event.target) && event.target !== input) closeList();
  });

  gpsButton.addEventListener("click", () => {
    const lang = getLang();
    if (!window.isSecureContext) {
      setStatus(t(lang, "gpsInsecure"));
      return;
    }
    if (!("geolocation" in navigator) || !navigator.geolocation) {
      setStatus(t(lang, "gpsUnsupported"));
      return;
    }
    const myIntent = ++intent;
    gpsButton.disabled = true;
    setStatus(t(lang, "gpsLocating"));
    navigator.geolocation.getCurrentPosition(async position => {
      if (myIntent !== intent) return;
      const lat = roundCoordinate(position.coords.latitude, "device");
      const lon = roundCoordinate(position.coords.longitude, "device");
      let name = t(getLang(), "myLocation");
      let countryCode = null;
      try {
        const place = await reverseGeocode(lat, lon, getLang(), { fetchImpl });
        if (place) {
          name = sanitizeName(uniqueParts([place.name, place.admin1]).join(", ")) || name;
          countryCode = place.countryCode;
        }
      } catch {
        // Ad bulunamazsa "Konumum" kalır; hava verisi için ad gerekmez.
      }
      gpsButton.disabled = false;
      if (myIntent !== intent) return;
      setStatus("");
      onSelect({ lat, lon, name, countryCode, tz: null, source: "device" });
    }, error => {
      gpsButton.disabled = false;
      if (myIntent !== intent) return;
      const key = error && error.code === 1 ? "gpsDenied" : error && error.code === 3 ? "gpsTimeout" : "gpsUnavailable";
      setStatus(t(getLang(), key));
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  });

  return {
    /* Dil değişince açık liste yeni dilde yeniden çizilir. */
    refresh() {
      if (lastResults.length) show(lastResults);
    },
    cancelPending() {
      intent++;
      gpsButton.disabled = false;
    }
  };
}

/* ---- Telefonda klavye açıkken konum araması (v1.1.2, 10.10.2026) -------------------
 * Sorun (maintainer, Samsung A55): arama kutusuna dokununca klavye açılıyor, sayfa yeterince
 * kaymadığı için öneriler klavyenin altında kalıyordu. gelecek.rosesunweather.com ile AYNI
 * mantık. Yalnız dokunmatik + dar ekran (< 720 px) + klavye GERÇEKTEN açıkken (masaüstü aynı):
 *  - kutu görünür alanın (visualViewport) tepesine 12 px boşlukla hizalanır; öneri listesi
 *    altında kalan bütün görünür yüksekliği kullanır (en az 120 px), fazlası içinde kayar;
 *  - klavye açılınca/boyu değişince ve öneriler gelince yeniden hizalanır; zaten hizalıysa
 *    (±4 px) sayfa oynamaz — her tuşta zıplamaz; kullanıcı sayfayı elle kaydırırsa bu odakta
 *    bir daha otomatik kaymaz;
 *  - kutunun tepeye çıkabilmesi için gereken kadar geçici alt boşluk (odak boyunca yalnız
 *    büyür, odak bitince kalkar);
 *  - öneriye dokunurken kutu odağı kaybetmez (mousedown varsayılanı engellenir); seçimle
 *    klavye kapanır, liste gizlenir, konum çipi görünür alana gelir;
 *  - odak boyunca tarayıcının kaydırma çapası kapalı (overflow-anchor): liste kapanınca Chrome
 *    sayfayı liste boyu kadar kendiliğinden kaydırıp kutuyu klavyenin arkasına itiyordu.
 * Klavye açık sayılır: görünür yükseklik, odak dışında ölçülen pencere yüksekliğinin 120 px'ten
 * fazla altına inince (Android "resizes-visual"/"resizes-content", iOS). */
function klavyeHizalayici({ input, list, chip, spacer }) {
  const mm = q => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const dokunmatik = mm("(pointer: coarse)");
  const genis = mm("(min-width: 720px)");
  const azHareket = mm("(prefers-reduced-motion: reduce)");
  const UST_PAY = 12, ALT_PAY = 10, LISTE_EN_AZ = 120;
  let odak = false, elle = false, kare = 0, bosluk = 0;
  let taban = window.innerHeight;
  const aktifMi = () => Boolean(spacer) && dokunmatik.matches && !genis.matches;
  const alan = () => {
    const vv = window.visualViewport;
    return vv ? { ust: vv.offsetTop, yukseklik: vv.height } : { ust: 0, yukseklik: window.innerHeight };
  };
  function hizala() {
    kare = 0;
    if (!odak || !aktifMi()) return;
    const a = alan();
    if (taban - a.yukseklik <= 120) return;
    const fark = input.getBoundingClientRect().top - (a.ust + UST_PAY);
    if (!elle && Math.abs(fark) > 4) {
      const hedefY = window.scrollY + fark;
      const enCokY = document.documentElement.scrollHeight - window.innerHeight;
      if (hedefY > enCokY) {
        bosluk += Math.ceil(hedefY - enCokY);
        spacer.style.height = bosluk + "px";
      }
      window.scrollBy(0, fark);
    }
    const kalan = Math.floor(a.ust + a.yukseklik - (input.getBoundingClientRect().bottom + 6) - ALT_PAY);
    list.style.maxHeight = Math.max(LISTE_EN_AZ, kalan) + "px";
  }
  const planla = () => { if (odak && !kare) kare = requestAnimationFrame(hizala); };
  function birak() {
    odak = false;
    elle = false;
    if (kare) cancelAnimationFrame(kare);
    kare = 0;
    bosluk = 0;
    if (spacer) spacer.style.height = "0px";
    list.style.removeProperty("max-height");
    document.documentElement.style.removeProperty("overflow-anchor");
  }
  if (spacer) {
    input.addEventListener("focus", () => {
      if (!aktifMi()) return;
      taban = Math.max(taban, window.innerHeight);
      odak = true;
      document.documentElement.style.overflowAnchor = "none";
      elle = false;
      planla();
      setTimeout(planla, 350); // resize göndermeyen tarayıcılar için
    });
    input.addEventListener("blur", birak);
    window.visualViewport?.addEventListener("resize", planla);
    window.addEventListener("resize", () => {
      const e = document.activeElement;
      if (!e || !/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)) taban = window.innerHeight;
      planla();
    }, { passive: true });
    window.addEventListener("touchmove", e => { if (odak && !list.contains(e.target)) elle = true; }, { passive: true });
    list.addEventListener("mousedown", e => { if (e.target.closest(".result-option")) e.preventDefault(); });
  }
  return {
    planla,
    /* Seçimden hemen önce: telefonda klavye kapanır, çip görünür alana gelir. */
    secimSonrasi() {
      if (!odak) return;
      input.blur();
      requestAnimationFrame(() => {
        if (chip && chip.getBoundingClientRect().top < 0) chip.scrollIntoView({ block: "start", behavior: azHareket.matches ? "auto" : "smooth" });
      });
    }
  };
}
