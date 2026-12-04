/* v10.7.99 — AÇIK-GÖKYÜZÜ UV KAÇIŞI BULUTA DA BAKMALI
 * v10.8.43 — KAÇIŞ TAMAMEN KALDIRILDI; ANA UV KAYNAĞI CAMS, GFS YEDEK.
 *
 * TARIHCE:
 *   v10.5.69  bulut etkili UV dusukse ana UV acik-gok degerine yukseltiliyordu
 *             (gunduz + yagis <= 0,1 + acik-gok UV >= 4).
 *   v10.7.99  kapiya bulut eklendi (bulut < 51); yalniz ensemble yolunda.
 *   v10.8.43  model yolunun KAPISIZ kaldigi bulundu; ardindan kacisin kendisi
 *             gercek olcumle sinandi ve kaldirildi.
 *
 * OLCULDU (ARPANSA gercek UV sensoru, 10 Avustralya sehri, 10-23.09.2026):
 *   kacisin tetiklendigi saatlerde sapma +0,65 -> +1,27 (tahmini olcumden
 *   UZAKLASTIRIYOR). Turkiye/dunya gunduz saatlerinin yalniz %2-3'unde
 *   tetikleniyor ve 14 gunde 5 TR saatinde UV'yi 3 esiginin ustune tasidi.
 *   Bulutsuz UV artik yalniz AYRI bilgi olarak gosterilir (Su An notu).
 *
 * KILITLENEN SOZLESME:
 *   A) Ana UV hicbir yolda bulutsuz degere yukseltilmez (Math.max yok)
 *   B) Ensemble: kaynak secimi tek fonksiyonda (uvKaynagiSec)
 *   C) Model yolu: model UV degeri aynen (effectiveUv = uv)
 *   D) Kacis fonksiyonu geri gelmedi
 *   E) Bulutsuz UV ayri tasinir (hourly.uv_index_clear_sky, Su An uvClearSky)
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

function functionBlock(name) {
  const bas = html.indexOf(`function ${name}(`);
  assert.ok(bas >= 0, `${name} bulunamadi`);
  const govde = html.indexOf(') {', bas) + 2;
  let d = 0;
  for (let i = govde; i < html.length; i += 1) {
    if (html[i] === '{') d += 1;
    if (html[i] === '}') { d -= 1; if (d === 0) return html.slice(bas, i + 1); }
  }
  assert.fail(`${name} govdesi kapanmadi`);
}

// A) Hicbir yerde bulutsuz UV ile Math.max yok
ok(!/Math\.max\([^)]*(clearUvVal|uvClearSky|uv_index_clear_sky|gfsUvAcik|acikUv)/.test(html),
  'ana UV hicbir yolda bulutsuz degere Math.max ile yukseltilmemeli');

// B) Ensemble kaynak secimi merkezde
const ens = functionBlock('buildWeightedEnsemble');
ok(/const uvSecim = uvKaynagiSec\(camsUvAt\(uvKaynagi, t\), gfsUv, gfsUvAcik\);/.test(ens),
  'ensemble UV kaynagini uvKaynagiSec ile secmeli');
ok(/let finalUv = uvSecim\.uv;/.test(ens) && /const clearUvVal = uvSecim\.acik;/.test(ens),
  'ana ve bulutsuz UV ayni secimden gelmeli');
ok(!/getSummerEveningUvBase/.test(ens),
  'ensemble ana UV yolunda yaz tabani (null degeri 0 yapan Math.max) olmamali');
ok(/if \(isDaytime === false\) finalUv = 0;/.test(ens), 'gece UV sifir kurali korunmali');

// C) Model yolu
const model = functionBlock('modelSnapshotForActiveLocation');
ok(/let effectiveUv = uv;/.test(model), 'model yolu UV degerini aynen kullanmali');

// D) Kacis fonksiyonu geri gelmedi
ok(!/function uvAcikGokyuzuKacisi\(/.test(html), 'acik-gok kacis fonksiyonu kaldirilmis olmali');

// E) Bulutsuz UV ayri tasinir
ok(/hourly\.uv_index_clear_sky\.push\(clearUvVal\);/.test(ens), 'bulutsuz UV saatlik dizide ayri');
ok(/uvClearSky: hourly\.uv_index_clear_sky\[i\],/.test(html), 'Su An verisi bulutsuz UV tasimali');

console.log(`v10.7.99/v10.8.43 UV acik-gok kacisi: PASS (${n} assertion, kacis kaldirildi)`);
