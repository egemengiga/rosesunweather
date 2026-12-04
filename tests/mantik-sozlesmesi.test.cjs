/*
 * MANTIK SÖZLEŞMESİ — meteorolojik uç senaryolarda karar ve tavsiye denetimi
 *
 * NEDEN VAR (10.09.2026, maintainer'in talimatı): "tahminlerin kıyafet, cam silme,
 * araba yıkama gibi tavsiyeleri doğru etkileyip etkilemediğini, mantık hataları
 * var mı bilimsel ispatlı bul." Ayrıca: "5-6 sürüm sonra 'aa bu bozulmuş' deyip
 * eski sürümlere dönmeyelim."
 *
 * Bu dosya o isteğin MEKANİK KARŞILIĞIDIR. Canlı hava rastgeledir; dondurucu
 * soğuğu, kutup gecesini veya "0 mm ama %100 olasılık" çelişkisini beklemek
 * yerine ÜRETİRİZ ve uygulamanın ne dediğini ölçeriz.
 *
 * Sınanan sözleşmeler:
 *   FİZİK       — hamle ≥ rüzgâr · gece UV = 0 · nem 0–100 · min ≤ max
 *   VERİ YOKLUĞU— bilinmeyen ≠ kuru (B03); ham PoP korunur (B06)
 *   TAVSİYE     — yağışta araba/cam olumsuz, kuruda olumlu; kıyafet ısıyla uyumlu
 *   SIZINTI     — kullanıcıya undefined/NaN/[object Object] gösterilmez
 *
 * ÖNEMLİ: tavsiye metinleri anahtar kelimeyle DEĞİL, karar cümlesiyle okunur.
 * "kalın üst gereksiz" bir kışlık öneri değildir; "yarın sabah daha uygun" bir
 * olumlu öneri değildir. İlk denemede bu ikisi yanlış pozitif üretti.
 *
 * Varsayılan: çekirdek 6 senaryo. Tam set için GH_TAM_SET=1.
 */
const { surucuBaslat } = require('./lib/canli-surucu.cjs');
const { SENARYOLAR, CEKIRDEK, yama } = require('./lib/meteo-senaryolar.cjs');

const HEDEF = process.env.GH_HEDEF || 'yerel';
const SET = process.env.GH_TAM_SET === '1' ? Object.keys(SENARYOLAR) : CEKIRDEK;

const bulgular = [];
const bulgu = (senaryo, mesaj, kanit) => bulgular.push({ senaryo, mesaj, kanit });

const OKU = ad => `(async()=>{
  window.__ghSenaryoSec(${JSON.stringify(ad)});
  await getWeather(40.0,30.0,'Senaryo',{selectionMode:'manual'});
  for(let i=0;i<900 && hasActiveWeatherRequestForCoord('40.0000_30.0000');i++) await new Promise(r=>setTimeout(r,100));
  await new Promise(r=>setTimeout(r,1800));
  const k=document.getElementById('curiousContent'); if(k&&k.classList.contains('hidden')) toggleCurious();
  await new Promise(r=>setTimeout(r,1200));
  const t=id=>{const e=document.getElementById(id);return e?e.textContent.replace(/\\s+/g,' ').trim():null;};
  const c=lastWeatherRenderSnapshot?.cache||{}, cur=c.activeCurrent||{}, ad2=c.activeData||{};
  const h=ad2.hourly||{}, d=ad2.daily||{};
  const n=v=>(v===null||v===undefined||v==='')?null:Number(v);
  const bas=Number.isFinite(Number(cur.idx))?Number(cur.idx):0;
  const saatlik=[];
  for(let i=bas;i<bas+24 && Array.isArray(h.time)&&i<h.time.length;i++)
    saatlik.push({zaman:h.time[i],t:n(h.temperature_2m?.[i]),uv:n(h.uv_index?.[i]),
      ruzgar:n(h.wind_speed_10m?.[i]),hamle:n(h.wind_gusts_10m?.[i]),
      yagis:n(h.precipitation?.[i]),olasilik:n(h.precipitation_probability?.[i]),
      gunes:n(h.is_day?.[i]),nem:n(h.relative_humidity_2m?.[i]),cig:n(h.dew_point_2m?.[i])});
  const gunluk=[];
  for(let i=0;i<7 && Array.isArray(d.time)&&i<d.time.length;i++)
    gunluk.push({min:n(d.temperature_2m_min?.[i]),max:n(d.temperature_2m_max?.[i])});
  return {
    anlik:{t:n(cur.temp),his:n(cur.feels),nem:n(cur.humidity),uv:n(cur.uv),
      ruzgar:n(cur.wind),hamle:n(cur.gust),yagis:n(cur.precipitation),
      olasilik:n(cur.precipProb),hamPoP:n(cur.modelPrecipProb),
      biliniyor:(cur.precipitationKnown!==undefined?cur.precipitationKnown:'ALAN_YOK')},
    metin:{yagis:t('precip'),semsiye:t('rainDecision'),cam:t('windowCleaningContent'),
      araba:t('carWashingContent'),giyim:t('clothingContent'),
      saatlikSlot:document.querySelectorAll('#hourlyForecast > *').length,
      gunlukSlot:document.querySelectorAll('#dailyForecast > *').length},
    saatlik,gunluk,
    sizinti:(document.body.innerText.match(/\\bundefined\\b|\\bNaN\\b|\\[object Object\\]/g)||[]).slice(0,4)
  };
})()`;

function denetle(ad, S, r) {
  if (!r || r.__hata) { bulgu(ad, 'ölçüm alınamadı', String(r?.__hata || r)); return; }
  const a = r.anlik, m = r.metin, B = S.bekle || {};

  // ── FİZİK ────────────────────────────────────────────────────────────
  const ihlal = r.saatlik.filter(s => s.ruzgar !== null && s.hamle !== null && s.hamle < s.ruzgar - 0.05);
  if (ihlal.length) bulgu(ad, `hamle < rüzgâr (${ihlal.length}/24 saat)`,
    `${ihlal[0].hamle} < ${ihlal[0].ruzgar} @ ${ihlal[0].zaman}`);
  if (B.hamleDuzeltilmeli && a.hamle !== null && a.ruzgar !== null && a.hamle < a.ruzgar - 0.05)
    bulgu(ad, 'enjekte edilen fizik ihlali anlık değerde düzeltilmedi', `${a.hamle} < ${a.ruzgar}`);

  /* v10.8.08 / AGY B02 — ÇİĞ NOKTASI SICAKLIĞI AŞAMAZ.
   * Aşarsa bağıl nem %100'ü geçer ve `analyzeAtmosphereScore` içindeki
   * `minDewSpread = t - d` negatife düşer. Senaryo ihlali enjekte ediyorsa
   * uygulamanın tavana bastırması BEKLENİR. */
  const cigIhlal = r.saatlik.filter(s => s.cig !== null && s.t !== null && s.cig > s.t + 0.05);
  if (cigIhlal.length) bulgu(ad, `çiğ noktası sıcaklığı aşıyor (${cigIhlal.length}/24 saat)`,
    `${cigIhlal[0].cig} > ${cigIhlal[0].t} @ ${cigIhlal[0].zaman}`);
  if (a.nem !== null && a.nem > 100.01) bulgu(ad, 'bağıl nem %100 üstünde', `${a.nem}`);

  const geceUv = r.saatlik.filter(s => s.gunes === 0 && s.uv !== null && s.uv > 0.05);
  if (geceUv.length) bulgu(ad, `gece UV > 0 (${geceUv.length} saat)`,
    `${geceUv[0].zaman}: ${geceUv[0].uv}`);

  if (a.nem !== null && (a.nem < 0 || a.nem > 100)) bulgu(ad, 'nem aralık dışı', `${a.nem}`);
  if (a.olasilik !== null && (a.olasilik < 0 || a.olasilik > 100)) bulgu(ad, 'olasılık aralık dışı', `${a.olasilik}`);
  const mm = r.gunluk.filter(g => g.min !== null && g.max !== null && g.min > g.max);
  if (mm.length) bulgu(ad, `günlük min > max (${mm.length} gün)`, '');
  let sicrama = 0;
  for (let i = 1; i < r.saatlik.length; i++) {
    const x = r.saatlik[i - 1].t, y = r.saatlik[i].t;
    if (x !== null && y !== null && Math.abs(y - x) >= 15) sicrama++;
  }
  if (sicrama) bulgu(ad, `ardışık saatte ${sicrama} kez ≥15 °C sıçrama`, '');

  // ── KAPSAMA ──────────────────────────────────────────────────────────
  if (r.saatlik.length < 24) bulgu(ad, `saatlik dizi ${r.saatlik.length}/24`, '');
  if (r.gunluk.length < 7) bulgu(ad, `günlük dizi ${r.gunluk.length}/7`, '');
  if (m.saatlikSlot < 24) bulgu(ad, `ekranda saatlik slot ${m.saatlikSlot}/24`, '');
  if (m.gunlukSlot < 7) bulgu(ad, `ekranda günlük slot ${m.gunlukSlot}/7`, '');

  // ── VERİ YOKLUĞU (B03) ───────────────────────────────────────────────
  if (B.kuruGuvenceYasak) {
    if (a.biliniyor !== false)
      bulgu(ad, 'yağış null iken precipitationKnown false değil', `=${a.biliniyor}`);
    if (m.yagis && !/--/.test(m.yagis))
      bulgu(ad, 'yağış bilinmezken ekranda sayı gösteriliyor', `precip="${m.yagis}"`);
    const kuru = /3 gün boyunca yağış|toz taşınımı riski görünmüyor|kirletici yağış görünmüyor/i;
    for (const [k, v] of [['araba', m.araba], ['cam', m.cam]])
      if (v && kuru.test(v)) bulgu(ad, `yağış bilinmezken "${k}" kuru güvence veriyor`, v.slice(0, 110));
  }
  // ── HAM MODEL OLASILIĞI KORUNUR (B06) ────────────────────────────────
  if (B.hamPoPKorunmali != null && a.hamPoP !== B.hamPoPKorunmali)
    bulgu(ad, 'ham model olasılığı korunmadı', `beklenen=${B.hamPoPKorunmali} bulunan=${a.hamPoP}`);

  // ── TAVSİYE MANTIĞI (karar cümlesiyle, anahtar kelimeyle değil) ──────
  if (B.araba === 'olumsuz' && m.araba) {
    const karar = m.araba.split(/[.·]/)[0];
    if (/uygun/i.test(karar) && !/uygun değil/i.test(karar))
      bulgu(ad, 'yağışlı senaryoda araba yıkama OLUMLU', `${S.mm}mm/%${S.olasilik} → "${karar}"`);
  }
  if (B.araba === 'olumlu' && m.araba) {
    const karar = m.araba.split(/[.·]/)[0];
    if (/uygun değil/i.test(karar))
      bulgu(ad, 'tamamen kuru senaryoda araba yıkama OLUMSUZ', `${S.mm}mm/%${S.olasilik} → "${karar}"`);
  }
  if (B.cam === 'bugün-değil' && m.cam &&
      /(bugün|şu an|hemen)[^.]{0,40}(uygun|iyi bir zaman)/i.test(m.cam) && !/uygun değil/i.test(m.cam))
    bulgu(ad, 'yağışlı senaryoda cam silme BUGÜN öneriliyor', m.cam.slice(0, 110));
  if (B.semsiye === 'gerekli' && m.semsiye &&
      /gerekmez|gerek yok|yağış bildirmiyor/i.test(m.semsiye) &&
      !/yağış sinyali|yağış bekleniyor|yağış bildiriyor/i.test(m.semsiye))
    bulgu(ad, 'yağışlı senaryoda şemsiye "gerekmez"', m.semsiye.slice(0, 110));
  if (B.semsiye === 'gereksiz' && m.semsiye && /şemsiye (önerilir|gerekli|al)\b/i.test(m.semsiye))
    bulgu(ad, 'tamamen kuru senaryoda şemsiye öneriliyor', m.semsiye.slice(0, 110));

  if (m.giyim) {
    const ustler = [...m.giyim.matchAll(/Üst:\s*(.{0,55}?)(?=\s+Alt:)/g)].map(x => x[1].trim());
    const hisler = [...m.giyim.matchAll(/His:\s*(-?[\d.]+)/g)].map(x => Number(x[1]));
    for (let i = 0; i < Math.min(ustler.length, hisler.length); i++) {
      const u = ustler[i].toLowerCase(), his = hisler[i];
      if (his >= 28 && /(kalın mont|termal|kaban|kazak)/.test(u))
        bulgu(ad, `hissedilen ${his} °C iken kışlık üst`, `"${ustler[i]}"`);
      if (his <= 2 && /^(tişört|atlet|askılı)/.test(u))
        bulgu(ad, `hissedilen ${his} °C iken yazlık üst`, `"${ustler[i]}"`);
    }
    if (B.giyim === 'kışlık' && !/(mont|termal|kaban|kazak)/i.test(m.giyim))
      bulgu(ad, 'dondurucu senaryoda kışlık öneri yok', m.giyim.slice(0, 110));
    if (B.giyim === 'yazlık' && /(kalın mont|termal|kaban)/i.test(m.giyim))
      bulgu(ad, 'aşırı sıcak senaryoda kışlık öneri var', m.giyim.slice(0, 110));
  }

  // ── SIZINTI ──────────────────────────────────────────────────────────
  if (r.sizinti.length) bulgu(ad, `ekranda ham değer: ${[...new Set(r.sizinti)].join(',')}`, '');
  if (a.biliniyor === 'ALAN_YOK') bulgu(ad, 'precipitationKnown alanı yok (B03 gerilemesi)', '');
}

(async () => {
  let a;
  const t0 = Date.now();
  try {
    console.log('=== MANTIK SÖZLEŞMESİ — meteorolojik uç senaryolar ===');
    console.log(`hedef: ${HEDEF} · senaryo: ${SET.length}${process.env.GH_TAM_SET === '1' ? ' (tam set)' : ' (çekirdek)'}\n`);
    a = await surucuBaslat({ hedef: HEDEF, oncedenEnjekte: yama(SET[0]) });
    for (const ad of SET) {
      const S = SENARYOLAR[ad];
      const r = await a.ev(OKU(ad));
      const once = bulgular.length;
      denetle(ad, S, r);
      const yeni = bulgular.length - once;
      console.log(`  ${yeni ? '❌' : '✅'} ${S.baslik}`);
      if (yeni) for (const b of bulgular.slice(once))
        console.log(`       ${b.mesaj}${b.kanit ? ' → ' + b.kanit : ''}`);
    }
    const sure = ((Date.now() - t0) / 1000).toFixed(0);
    console.log(`\n${'='.repeat(66)}`);
    if (bulgular.length) {
      console.log(`MANTIK SÖZLEŞMESİ: ${bulgular.length} BULGU (${sure} sn)`);
      process.exitCode = 1;
    } else {
      console.log(`MANTIK SÖZLEŞMESİ: PASS — ${SET.length} senaryo, 0 bulgu (${sure} sn)`);
    }
    if ((a.sayfaHatalari || []).length) {
      console.log(`sayfa hatası: ${a.sayfaHatalari.length}`);
      console.log(a.sayfaHatalari.slice(0, 4).join('\n'));
      process.exitCode = 1;
    }
  } catch (e) {
    console.error('HATA:', e.message);
    process.exitCode = 1;
  } finally { if (a) { try { await a.kapat(); } catch (e) {} } }
})();
