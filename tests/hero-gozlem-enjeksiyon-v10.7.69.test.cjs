/*
 * HERO GÖZLEM YETKİSİ — ENJEKSİYON KAPISI (v10.7.69)
 *
 * ARTVIN UNDERCALL vakasinin kalici kilidi. 30.08.2026'da hero'nun ALTINA
 * gozlem rozeti eklenmisti ama hero CUMLESI gozlemden beslenmiyordu: H40B
 * 0.7 mm/sa + cevrede 8/9 islak varken hero "Kapali / Cok Bulutlu" diyordu.
 *
 * Bu kapi sahte gozlem enjekte ederek kanit hiyerarsisini uctan uca sinar:
 *   B seviyesi + destek         -> "Lokal Hafif Yagis / Mikro Gecis"
 *   B seviyesi + 25 mm/sa       -> YINE kuvvetli DIYEMEZ (uydu kestirimi)
 *   A seviyesi + moderate/heavy -> "Su an yagis var" (olcumdur, tahmin degil)
 *   NEARBY_WET                  -> hero'ya DOKUNMAZ
 *
 * Enjeksiyon YALNIZ tarayici bellegindedir; sunucuya hicbir sey yazilmaz.
 * AG BAGIMLIDIR: canli sayfa gerektirir, deterministik cekirdek zincire
 * BAGLANMAZ (saglayici kotasi bu kapiyi etkilememelidir).
 *
 * Sahada şu an ıslak vaka yok (Artvin/Posof kurudu), bu yüzden Artvin
 * undercall düzeltmesi gerçek yağışla doğrulanamıyor. Projenin kendi
 * shadow-enjeksiyon deseniyle sahte gözlem enjekte edilip hero'nun tepkisi
 * ölçülür. Enjeksiyon YALNIZ tarayıcı belleğindedir; sunucuya hiçbir şey
 * yazılmaz.
 */
const { startBrowser } = require("./live-20-locations-comprehensive.cjs");
const bekle = ms => new Promise(r => setTimeout(r, ms));

const VAKALAR = [
  { ad: "B seviyesi (H40B) ıslak + güçlü uzamsal destek (Artvin senaryosu)",
    obs: { kaynak: "h40b", durum: "WET", mmSaat: 0.7, kalite: 52, yasDakika: 0, kapsam: "in_coverage",
           uzamsal: { ornekSayisi: 9, islakNoktaSayisi: 8, cevreIslakOrani: 0.89, komsulukKm: 25 } },
    bekle: { heroYagisli: true, kuvvetli: false } },
  { ad: "B seviyesi ıslak, uzamsal destek YOK (tek piksel)",
    obs: { kaynak: "h40b", durum: "WET", mmSaat: 0.7, kalite: 52, yasDakika: 0, kapsam: "in_coverage",
           uzamsal: { ornekSayisi: 9, islakNoktaSayisi: 1, cevreIslakOrani: 0.11, komsulukKm: 25 } },
    bekle: { heroYagisli: null, kuvvetli: false } },   // wttr'a bağlı; kuvvetli OLAMAZ
  { ad: "B seviyesi ÇOK yüksek mm + destek — yine de KUVVETLİ diyemez",
    obs: { kaynak: "h40b", durum: "WET", mmSaat: 25, kalite: 90, yasDakika: 0, kapsam: "in_coverage",
           uzamsal: { ornekSayisi: 9, islakNoktaSayisi: 9, cevreIslakOrani: 1, komsulukKm: 25 } },
    bekle: { heroYagisli: true, kuvvetli: false } },
  { ad: "A seviyesi (yer radarı) kuvvetli ölçüm — hero yağış diyebilir",
    obs: { kaynak: "eccc", durum: "WET", mmSaat: 9, kalite: null, yasDakika: 3, kapsam: "in_coverage",
           uzamsal: { ornekSayisi: 9, islakNoktaSayisi: 7, cevreIslakOrani: 0.78, komsulukKm: 25 } },
    bekle: { heroYagisli: true, kuvvetli: true } },
  /* v10.7.71 GÜNCELLEMESİ — beklenti değişti, GEVŞETİLMEDİ.
   *
   * v10.7.69'da bu vaka "NEARBY_WET hero'ya HİÇ dokunmamalı" diyordu.
   * v10.7.71'de hero, hücre kenarını kullanıcıya dürüstçe bildiriyor:
   *   "Yakın çevrede yağış alanı var; konumda ölçülmedi"
   * Bu bir YAĞIŞ İDDİASI DEĞİLDİR — "ölçülmedi" ifadesini taşır ve kullanıcıya
   * şemsiye kararı için gerçek bilgi verir. Bu yüzden yeni ölçüt:
   *   hero "konumda yağış var" DİYEMEZ, ama "yakında var / ölçülmedi" diyebilir.
   * Kuvvetli iddia yasağı aynen sürüyor.
   */
  { ad: "NEARBY_WET — hero konumda yağış İDDİA EDEMEZ (yakında bildirebilir)",
    obs: { kaynak: "h40b", durum: "NEARBY_WET", mmSaat: 0, kalite: 45, yasDakika: 0, kapsam: "in_coverage",
           uzamsal: { ornekSayisi: 9, islakNoktaSayisi: 3, cevreIslakOrani: 0.33, komsulukKm: 25 } },
    bekle: { heroYagisli: null, kuvvetli: false, konumdaIddiaYok: true } }
];

/* Hero "konumda yağış var" mı diyor, yoksa "yakında/ölçülmedi" mi?
 * NEARBY_WET'te ikincisi meşru, birincisi ihlaldir. */
const YAKINLIK_DESENI = /nearby|yakın çevrede|not measured|ölçülmedi|nicht gemessen|in der nähe/i;

const YAGIS_DESENI = /rain|precipitation|drizzle|shower|yağmur|yağış|çisele|sağanak|regen|niederschlag|niesel|schauer/i;
const KUVVETLI_DESENI = /şu an yağış var|it is currently raining|es regnet gerade|heavy precipitation/i;

async function hazir(t) {
  await bekle(3000);
  for (let i = 0; i < 30; i++) {
    const h = await t.evalp("typeof getWeather==='function'&&typeof renderWeatherUI==='function'&&document.readyState==='complete'").catch(() => false);
    if (h === true) {
      await bekle(1500);
      return;
    }
    await bekle(1500);
  }
  throw new Error("hazır değil");
}

(async () => {
  console.log("=== HERO GÖZLEM YETKİSİ — ENJEKSİYON DOĞRULAMASI ===");
  console.log("hedef: " + (process.env.GH_HEDEF || "https://test.rosesunweather.com/") + " · " + new Date().toLocaleString("tr-TR") + "\n");
  const HEDEF = process.env.GH_HEDEF || "https://test.rosesunweather.com/";
  const t = await startBrowser(HEDEF);
  let gecen = 0; let atlanan = 0; const bulgular = [];
  try {
    await hazir(t);
    // Gerçek bir konum yükle (Artvin), sonra gözlemi enjekte edip yeniden
    // render et. Aynı çağrıyı dört kez tekrarlamak VPS'nin günlük sağlayıcı
    // kotasını daha da tüketiyordu; tek kontrollü tur yeterlidir.
    await t.evalp(`(async () => {
      await getWeather(41.1828, 41.8183, 'Artvin', { selectionMode: 'manual' });
      for (let i=0;i<400 && hasActiveWeatherRequestForCoord('41.1828_41.8183');i++) await new Promise(r=>setTimeout(r,100));
      await new Promise(r=>setTimeout(r,3000)); return 'ok';
    })()`);

    // Snapshot yokluğu otomatik ürün hatası değildir. Tek bir düşük maliyetli
    // istekle HTTP durumunu ayır; 429 ise sessiz PASS değil RATE_LIMITED (75)
    // dön. Proxy/rotasyon/agresif retry yapılmaz.
    const renderState = await t.evalp(`(async () => {
      if (lastWeatherRenderSnapshot) return { snapshot:true, status:null, retryAfter:null, reason:null };
      const url = 'https://api.open-meteo.com/v1/forecast?latitude=41.1828&longitude=41.8183&current=temperature_2m&models=best_match&timezone=auto';
      const response = await fetch(url, { cache:'no-store' });
      let reason = null;
      try { reason = (await response.json())?.reason || null; } catch (_) {}
      return { snapshot:false, status:response.status,
        retryAfter:response.headers.get('retry-after'), reason };
    })()`);
    if (!renderState.snapshot && renderState.status === 429) {
      const hata = new Error(`RATE_LIMITED: ${renderState.reason || 'Open-Meteo HTTP 429'}`);
      hata.rateLimited = true;
      hata.retryAfter = renderState.retryAfter;
      throw hata;
    }
    if (!renderState.snapshot) {
      throw new Error(`Render snapshot oluşmadı (Open-Meteo HTTP ${renderState.status || 'bilinmiyor'})`);
    }

    const temel = await t.evalp(`(document.getElementById('conditionText')||{}).textContent||''`);
    console.log(`enjeksiyon ÖNCESİ hero: ${temel.trim()}\n`);

    /* ÖN KOŞUL — 31.08.2026 yanlış-negatifinden sonra eklendi.
     *
     * Bu kapı, gözlemin hero'ya yetkisini ölçer. Fakat gök gürültüsü/şimşek
     * gibi DAHA YÜKSEK ÖNCELİKLİ gerçek bir hava olayı varsa `renderCurrent`
     * o dalda karar verir ve gözlem dalına hiç ulaşmaz — bu DOĞRU önceliktir.
     * Test daha önce baz konumun sakin olacağını varsayıyordu; Artvin'de gerçek
     * gök gürültüsü çıkınca ürün doğru davrandığı hâlde kapı kırmızı verdi.
     *
     * Artık koşul uygun değilse vaka `ATLANDI` raporlanır. Projenin kuralı
     * gereği bu SESSİZ PASS DEĞİLDİR: sayılır, yazdırılır ve raporda görünür.
     */
    const YUKSEK_ONCELIKLI_KOSUL = /thunder|gök gürültü|şimşek|lightning|gewitter|blitz|storm|fırtına/i;
    const bazKosulMusait = !YUKSEK_ONCELIKLI_KOSUL.test(temel);
    if (!bazKosulMusait) {
      console.log(`⚠ ÖN KOŞUL SAĞLANMADI: baz hero daha yüksek öncelikli bir hava olayı bildiriyor`);
      console.log(`  ("${temel.trim()}") — gözlem dalı bu koşulda bilinçli olarak devreye girmez.`);
      console.log(`  Hero yetkisi vakaları ATLANDI; rozet ve NEARBY_WET sözleşmesi yine denetlenir.\n`);
    }

    for (const v of VAKALAR) {
      const r = await t.evalp(`(async () => {
        const snap = lastWeatherRenderSnapshot;
        if (!snap) return { hata: 'snapshot yok' };
        const sahte = ${JSON.stringify(v.obs)};
        lastWeatherPos = Object.assign({}, lastWeatherPos, { precipObservation: sahte });
        snap.cache = Object.assign({}, snap.cache, { precipObservation: sahte });
        renderWeatherUI(snap.cache, snap.name, snap.locationMeta);
        await new Promise(r=>setTimeout(r,900));
        const el = document.getElementById('heroObservationNote');
        return {
          hero: (document.getElementById('conditionText')||{}).textContent||'',
          rozet: el && !el.classList.contains('hidden') ? el.textContent.trim() : null
        };
      })()`);
      if (r.hata) { bulgular.push(`${v.ad}: ${r.hata}`); continue; }
      const yagisli = YAGIS_DESENI.test(r.hero);
      const kuvvetli = KUVVETLI_DESENI.test(r.hero);
      console.log(`--- ${v.ad}`);
      console.log(`    hero : ${r.hero.trim()}`);
      console.log(`    rozet: ${r.rozet || "(yok)"}`);
      console.log(`    -> yağışlı=${yagisli} kuvvetli=${kuvvetli}`);

      /* Rozet sözleşmesi ön koşuldan BAĞIMSIZDIR: gök gürültüsü olsa bile
       * gözlem rozeti doğru kaynak tipiyle görünmeli, NEARBY_WET'te ise
       * "yakın çevrede" demelidir. Bu yüzden her koşulda denetlenir. */
      const rozetBekleniyor = v.obs.durum === "WET" || v.obs.durum === "NEARBY_WET";
      if (!!r.rozet === rozetBekleniyor) gecen++;
      else bulgular.push(`${v.ad}: rozet ${r.rozet ? "var" : "yok"}, beklenen ${rozetBekleniyor ? "var" : "yok"}`);

      if (!bazKosulMusait) {
        atlanan++;
        console.log(`    -> ATLANDI (baz hero'da daha yüksek öncelikli hava olayı var; sessiz PASS DEĞİL)`);
        console.log("");
        continue;
      }

      // NEARBY_WET: hero "konumda yağış var" diyemez; "yakında/ölçülmedi" diyebilir.
      if (v.bekle.konumdaIddiaYok) {
        const yakinlikBelirtiyor = YAKINLIK_DESENI.test(r.hero);
        const konumdaIddia = yagisli && !yakinlikBelirtiyor;
        if (!konumdaIddia) gecen++;
        else bulgular.push(`${v.ad}: hero KONUMDA yağış iddia ediyor ("${r.hero.trim()}")`);
      }

      if (v.bekle.heroYagisli !== null) {
        if (yagisli === v.bekle.heroYagisli) gecen++;
        else bulgular.push(`${v.ad}: hero yağışlı=${yagisli}, beklenen=${v.bekle.heroYagisli} ("${r.hero.trim()}")`);
      }
      if (kuvvetli === v.bekle.kuvvetli) gecen++;
      else bulgular.push(`${v.ad}: hero kuvvetli=${kuvvetli}, beklenen=${v.bekle.kuvvetli} ("${r.hero.trim()}")`);
      console.log("");
    }
  } finally { await t.close().catch(() => {}); }

  console.log("=== SONUÇ ===");
  if (atlanan) console.log(`ATLANDI: ${atlanan} hero yetkisi vakası (baz koşul uygun değildi — sessiz PASS sayılmadı)`);
  if (bulgular.length) { console.log(`${gecen} geçen / ${bulgular.length} BULGU`); bulgular.forEach(b => console.log("  ✗ " + b)); process.exit(1); }
  console.log(`PASS — ${gecen} kontrol, 0 bulgu${atlanan ? `, ${atlanan} ATLANDI` : ""}`);
})().catch(error => {
  if (error?.rateLimited) {
    console.log("=== SONUÇ ===");
    console.log(`RATE_LIMITED — ${error.message}${error.retryAfter ? ` · Retry-After=${error.retryAfter}` : " · Retry-After yok"}`);
    process.exitCode = 75;
    return;
  }
  console.error(error);
  process.exitCode = 1;
});
