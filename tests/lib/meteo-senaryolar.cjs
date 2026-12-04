/*
 * METEOROLOJİK SENARYO ÜRETECİ — kontrollü girdi, sınanabilir çıktı.
 *
 * NEDEN VAR (10.09.2026): Open-Meteo günlük IP kotası dolduğunda canlı veriyle
 * mantık denetimi yapılamıyor ve "veri gelmedi" durumu sessizce yeşil sayılma
 * riski taşıyor. Daha önemlisi: canlı veri UÇ DURUMLARI garanti etmez.
 * Dondurucu soğuğu, kutup gecesini, 47 °C çölü veya "0 mm ama %100 olasılık"
 * çelişkisini beklemek yerine üretiriz.
 *
 * Üretilen veri UYDURMA ama KEYFİ DEĞİLDİR: her senaryo gerçek bir iklim
 * durumunu temsil eder ve alanları birbiriyle tutarlıdır (sıcaklık–nem–rüzgâr–
 * yağış–UV birlikte anlamlı). Amaç şemayı değil, KARAR MANTIĞINI sınamaktır.
 *
 * Open-Meteo dışındaki sağlayıcılar (wttr, EUMETSAT, radar, yıldırım) bilerek
 * kesilir; tavsiye mantığı saf model verisiyle sınanır. Aksi halde dış gözlem
 * senaryoyu ezer ve test ne ölçtüğünü bilemez.
 *
 * Senaryo tarayıcı içinde `window.__ghSenaryoSec(ad)` ile DEĞİŞTİRİLEBİLİR;
 * böylece tüm set tek tarayıcı oturumunda koşar (12 oturum yerine 1).
 */

const SENARYOLAR = {
  saganak: {
    baslik: 'Sağanak — sonbahar cephesi',
    t: 19, his: 20, nem: 95, mm: 6.0, olasilik: 92, kod: 65,
    ruzgar: 25, hamle: 45, bulut: 100, uvGunduz: 0.5, kar: 0, basinc: 998,
    bekle: { araba: 'olumsuz', cam: 'bugün-değil', semsiye: 'gerekli', giyim: 'yağmurluk' }
  },
  dondurucuKar: {
    baslik: 'Dondurucu + kar (Doğubayazıt ocak)',
    t: -14, his: -22, nem: 80, mm: 2.5, olasilik: 85, kod: 73,
    ruzgar: 30, hamle: 55, bulut: 95, uvGunduz: 0.5, kar: 3.0, basinc: 1025,
    bekle: { araba: 'olumsuz', semsiye: 'gerekli', giyim: 'kışlık' }
  },
  asiriSicakKuru: {
    baslik: 'Aşırı sıcak + kuru (Cizre temmuz)',
    t: 47, his: 45, nem: 7, mm: 0, olasilik: 0, kod: 0,
    ruzgar: 8, hamle: 15, bulut: 2, uvGunduz: 11, kar: 0, basinc: 1004,
    bekle: { araba: 'olumlu', semsiye: 'gereksiz', giyim: 'yazlık' }
  },
  kutupGecesi: {
    baslik: 'Kutup gecesi — 24 saat karanlık',
    t: -22, his: -31, nem: 72, mm: 0.4, olasilik: 40, kod: 71,
    ruzgar: 35, hamle: 60, bulut: 80, uvGunduz: 0, kar: 0.6, basinc: 1008,
    gunduzYok: true, bekle: { giyim: 'kışlık' }
  },
  kutupGunu: {
    baslik: 'Kutup günü — 24 saat aydınlık',
    t: 6, his: 3, nem: 78, mm: 0, olasilik: 10, kod: 3,
    ruzgar: 12, hamle: 22, bulut: 70, uvGunduz: 2.5, kar: 0, basinc: 1012,
    geceYok: true, bekle: {}
  },
  izYagis: {
    baslik: 'İz seviyesi yağış — karar sınırı',
    t: 14, his: 13, nem: 82, mm: 0.15, olasilik: 35, kod: 51,
    ruzgar: 10, hamle: 18, bulut: 75, uvGunduz: 2, kar: 0, basinc: 1015, bekle: {}
  },
  sifirAmaYuksekOlasilik: {
    baslik: 'ÇELİŞKİ: 0 mm ama %100 olasılık',
    t: 16, his: 15, nem: 88, mm: 0, olasilik: 100, kod: 61,
    ruzgar: 14, hamle: 24, bulut: 95, uvGunduz: 1, kar: 0, basinc: 1006,
    bekle: { hamPoPKorunmali: 100 }
  },
  fizikIhlali: {
    baslik: 'FİZİK İHLALİ: hamle(15) < rüzgâr(28)',
    t: 12, his: 9, nem: 65, mm: 0, olasilik: 10, kod: 3,
    ruzgar: 28, hamle: 15, bulut: 50, uvGunduz: 3, kar: 0, basinc: 1018,
    bekle: { hamleDuzeltilmeli: true }
  },
  veriYok: {
    baslik: 'VERİ YOK: yağış alanı null (B03 sözleşmesi)',
    t: 17, his: 16, nem: 70, mm: null, olasilik: null, kod: 3,
    ruzgar: 11, hamle: 19, bulut: 60, uvGunduz: 3, kar: 0, basinc: 1014,
    bekle: { kuruGuvenceYasak: true }
  },
  ruzgarliKuru: {
    baslik: 'Rüzgârlı + kuru (cam silmede toz riski)',
    t: 22, his: 21, nem: 30, mm: 0, olasilik: 5, kod: 1,
    ruzgar: 45, hamle: 75, bulut: 15, uvGunduz: 6, kar: 0, basinc: 1020, bekle: {}
  },
  guneyYaz: {
    baslik: 'Güney yarımküre yazı (Ushuaia ocak)',
    t: 14, his: 12, nem: 68, mm: 0.6, olasilik: 45, kod: 61,
    ruzgar: 38, hamle: 65, bulut: 65, uvGunduz: 6, kar: 0, basinc: 1005, bekle: {}
  },
  cigIhlali: {
    /* v10.8.08 / AGY B02 — ÇİĞ NOKTASI SICAKLIĞI AŞIYOR.
     * Kök neden operatör ayrışması: sıcaklık ağırlıklı MEDYAN, çiğ noktası
     * ağırlıklı ORTALAMA. Her model tek başına fiziğe uysa da (T_d ≤ T) iki
     * operatörün çıktısı çelişebilir. Senaryo doğrudan ihlali enjekte eder:
     * çiğ, sıcaklığın 2 °C üstünde verilir. Uygulama tavana bastırmalı. */
    baslik: 'FİZİK İHLALİ: çiğ noktası > sıcaklık',
    t: 5, his: 4, nem: 98, mm: 0, olasilik: 20, kod: 45,
    ruzgar: 6, hamle: 12, bulut: 90, uvGunduz: 1, kar: 0, basinc: 1016,
    cigFarki: 2, bekle: { cigDuzeltilmeli: true }
  },
  geceUvIhlali: {
    /* v10.8.08 / AGY B03 — GECE UV ENJEKSİYONU.
     * Modeller alacakaranlıkta veya enterpolasyonda gece için 0,1–0,3 gibi
     * küçük pozitif UV üretebilir. Güneş ufkun altındayken UV sıfırdır (WHO).
     * Senaryo 24 saat boyunca gece + sabit UV 0,3 verir. */
    baslik: 'FİZİK İHLALİ: gece saatlerinde UV > 0',
    t: 11, his: 10, nem: 75, mm: 0, olasilik: 10, kod: 2,
    ruzgar: 9, hamle: 16, bulut: 40, uvGunduz: 0.3, kar: 0, basinc: 1014,
    gunduzYok: true, geceUvZorla: 0.3, bekle: { geceUvSifirlanmali: true }
  },
  sis: {
    baslik: 'Yoğun sis (%100 nem, görüş 200 m)',
    t: 8, his: 6, nem: 100, mm: 0, olasilik: 15, kod: 45,
    ruzgar: 3, hamle: 6, bulut: 100, uvGunduz: 0.5, kar: 0, basinc: 1022,
    gorus: 200, bekle: {}
  }
};

// Kapı koşusu için çekirdek altküme (süre/kapsam dengesi).
const CEKIRDEK = ['saganak', 'dondurucuKar', 'asiriSicakKuru', 'fizikIhlali',
  'cigIhlali', 'geceUvIhlali', 'veriYok', 'kutupGecesi'];

function yama(varsayilan = 'saganak') {
  return `(() => {
    if (window.__ghSenaryoSec) return 'zaten kurulu';
    const TUM = ${JSON.stringify(SENARYOLAR)};
    let S = TUM[${JSON.stringify(varsayilan)}];
    window.__ghSenaryoSec = ad => { if (!TUM[ad]) throw new Error('senaryo yok: ' + ad); S = TUM[ad]; return S.baslik; };
    Object.defineProperty(window, '__ghSenaryo', { get: () => S });

    const pad = n => String(n).padStart(2, '0');
    const SAAT = 168, GUN = 7;
    const dz = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const taban = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d; };
    const saatler = () => { const b = taban(); return dz(SAAT, i => { const d = new Date(b.getTime() + i * 3600000);
      return \`\${d.getFullYear()}-\${pad(d.getMonth()+1)}-\${pad(d.getDate())}T\${pad(d.getHours())}:00\`; }); };
    const gunler = () => { const b = taban(); return dz(GUN, i => { const d = new Date(b.getTime() + i * 86400000);
      return \`\${d.getFullYear()}-\${pad(d.getMonth()+1)}-\${pad(d.getDate())}\`; }); };
    const saatiGun = i => new Date(taban().getTime() + i * 3600000).getHours();
    const gunduzMu = i => S.gunduzYok ? 0 : (S.geceYok ? 1 : (saatiGun(i) >= 7 && saatiGun(i) < 19 ? 1 : 0));
    // Günlük ±3 °C salınım: gerçekçi, ama ardışık saatte sıçrama üretmez.
    const sic = i => Math.round((S.t + 3 * Math.sin((saatiGun(i) - 9) / 24 * 2 * Math.PI)) * 10) / 10;
    // geceUvZorla verilmişse gece saatlerinde de pozitif UV üretilir (ihlal enjeksiyonu).
    const uv = i => gunduzMu(i) ? S.uvGunduz : (S.geceUvZorla != null ? S.geceUvZorla : 0);

    const govde = () => { const zaman = saatler(), gun = gunler(); return {
      latitude: 40, longitude: 30, generationtime_ms: 1, utc_offset_seconds: 10800,
      timezone: 'Europe/Istanbul', timezone_abbreviation: '+03', elevation: 100,
      hourly: {
        time: zaman,
        temperature_2m: dz(SAAT, sic),
        apparent_temperature: dz(SAAT, i => Math.round((sic(i) + (S.his - S.t)) * 10) / 10),
        precipitation: dz(SAAT, () => S.mm),
        precipitation_probability: dz(SAAT, () => S.olasilik),
        relative_humidity_2m: dz(SAAT, () => S.nem),
        // cigFarki verilmişse çiğ noktası sıcaklığın ÜSTÜNDE üretilir (ihlal enjeksiyonu).
        dew_point_2m: dz(SAAT, i => S.cigFarki != null
          ? Math.round((sic(i) + S.cigFarki) * 10) / 10
          : Math.round((sic(i) - (100 - S.nem) / 5) * 10) / 10),
        uv_index: dz(SAAT, uv),
        uv_index_clear_sky: dz(SAAT, i => uv(i) === 0 ? 0 : uv(i) + 1),
        cloud_cover: dz(SAAT, () => S.bulut),
        cloud_cover_low: dz(SAAT, () => Math.round(S.bulut * 0.85)),
        cloud_cover_mid: dz(SAAT, () => Math.round(S.bulut * 0.6)),
        cloud_cover_high: dz(SAAT, () => Math.round(S.bulut * 0.4)),
        weather_code: dz(SAAT, () => S.kod),
        wind_speed_10m: dz(SAAT, () => S.ruzgar),
        wind_gusts_10m: dz(SAAT, () => S.hamle),
        wind_direction_10m: dz(SAAT, () => 225),
        pressure_msl: dz(SAAT, () => S.basinc),
        surface_pressure: dz(SAAT, () => S.basinc - 6),
        visibility: dz(SAAT, () => S.gorus != null ? S.gorus : 24000),
        snowfall: dz(SAAT, () => S.kar),
        snow_depth: dz(SAAT, () => S.kar > 0 ? 0.12 : 0),
        is_day: dz(SAAT, gunduzMu),
        freezing_level_height: dz(SAAT, () => S.t < 0 ? 300 : 3200),
        cape: dz(SAAT, () => S.kod >= 95 ? 1800 : 120)
      },
      daily: {
        time: gun,
        weather_code: dz(GUN, () => S.kod),
        temperature_2m_max: dz(GUN, () => Math.round((S.t + 3) * 10) / 10),
        temperature_2m_min: dz(GUN, () => Math.round((S.t - 3) * 10) / 10),
        apparent_temperature_max: dz(GUN, () => Math.round((S.his + 3) * 10) / 10),
        apparent_temperature_min: dz(GUN, () => Math.round((S.his - 3) * 10) / 10),
        precipitation_sum: dz(GUN, () => S.mm === null ? null : Math.round(S.mm * 24 * 10) / 10),
        precipitation_probability_max: dz(GUN, () => S.olasilik),
        precipitation_hours: dz(GUN, () => S.mm > 0 ? 14 : 0),
        wind_speed_10m_max: dz(GUN, () => S.ruzgar + 4),
        wind_gusts_10m_max: dz(GUN, () => S.hamle + 6),
        wind_direction_10m_dominant: dz(GUN, () => 225),
        uv_index_max: dz(GUN, () => S.uvGunduz),
        snowfall_sum: dz(GUN, () => Math.round(S.kar * 24 * 10) / 10),
        sunrise: dz(GUN, i => gun[i] + (S.gunduzYok ? 'T00:00' : 'T07:00')),
        sunset: dz(GUN, i => gun[i] + (S.gunduzYok ? 'T00:01' : (S.geceYok ? 'T23:59' : 'T19:00')))
      }
    }; };

    const gercekFetch = window.fetch.bind(window);
    window.fetch = function (girdi, ayar) {
      const url = typeof girdi === 'string' ? girdi : (girdi && girdi.url) || '';
      if (/api\\.open-meteo\\.com\\/v1\\/forecast/.test(url)) {
        return Promise.resolve(new Response(JSON.stringify(govde()),
          { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (/air-quality-api\\.open-meteo\\.com/.test(url)) {
        const z = saatler();
        const sabit = (v) => dz(SAAT, () => v);
        return Promise.resolve(new Response(JSON.stringify({
          hourly: { time: z, european_aqi: sabit(30), pm10: sabit(14), pm2_5: sabit(8),
            ozone: sabit(60), nitrogen_dioxide: sabit(10), dust: sabit(3),
            alder_pollen: sabit(0), birch_pollen: sabit(0), grass_pollen: sabit(1),
            mugwort_pollen: sabit(0), olive_pollen: sabit(0), ragweed_pollen: sabit(0) },
          current: { time: z[0], european_aqi: 30, pm10: 14, pm2_5: 8, ozone: 60,
            nitrogen_dioxide: 10, sulphur_dioxide: 2, carbon_monoxide: 120, dust: 3,
            alder_pollen: 0, birch_pollen: 0, grass_pollen: 1, mugwort_pollen: 0,
            olive_pollen: 0, ragweed_pollen: 0 }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      // Dış gözlem katmanları BİLEREK kesilir: karar mantığı saf model verisiyle sınanır.
      if (/wttr|eumetsat|geo\\.weather\\.gc\\.ca|nowcoast|maps\\.dwd|jma\\.go\\.jp|satellite-api|gdacs|blitzortung|lightningmaps/i.test(url)) {
        return Promise.reject(new Error('senaryo: dış sağlayıcı bilerek kesildi'));
      }
      return gercekFetch(girdi, ayar);
    };
    return 'senaryo altyapısı kuruldu';
  })()`;
}

module.exports = { SENARYOLAR, CEKIRDEK, yama };
