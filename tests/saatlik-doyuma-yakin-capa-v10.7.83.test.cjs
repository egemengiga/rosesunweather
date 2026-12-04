/* v10.7.83 — SAATLİK DOYUMA YAKINLIK ÇIPASI + MONOTONLUK SÖZLEŞMESİ
 *
 * NEDEN BU DOSYA VAR — İKİ AÇIK KAPATIYOR
 *
 * 1) `doyumaYakinSaatlikCapa()` v10.7.83'te yazıldı ve TEST'e DAĞITILDI ama
 *    hiçbir testi yoktu. Saha şikâyeti tam buradaydı: "Şu An bulutlu diyor
 *    ama saatlik şeritte 24 saatin hepsi açık." Fonksiyon kırılırsa şikâyet
 *    sessizce geri döner; bu dosya onu kilitler.
 *
 * 2) MONOTONLUK. Kural matematiksel olarak bulutu YALNIZ ARTIRABİLİR
 *    (`Math.max(...)`). Bu, ölçüm turlarında iki kez yanlış anlaşıldı:
 *    v10.7.82 ve v10.7.83 kıyaslarında AZALAN konumlar "hedefli iyileşme"
 *    diye raporlandı — oysa azalan bir değişim bu koddan GELEMEZ, ölçüm
 *    penceresi içindeki hava/model kaymasıdır.
 *    Sözleşme burada makine tarafından kilitleniyor ki bir daha tartışılmasın.
 *
 * Eşikler `reality-cloud.js`'ten OKUNUR, burada yeniden yazılmaz; iki dosya
 * ayrışırsa test düşer.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KOK = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(KOK, 'index.html'), 'utf8');
const cloudSrc = fs.readFileSync(path.join(KOK, 'reality-cloud.js'), 'utf8');

let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

function fonksiyonBloku(ad) {
  const bas = html.indexOf(`function ${ad}(`);
  assert.ok(bas >= 0, `${ad} index.html içinde bulunamadı`);
  const suslu = html.indexOf('{', bas);
  let derinlik = 0;
  for (let i = suslu; i < html.length; i += 1) {
    if (html[i] === '{') derinlik += 1;
    else if (html[i] === '}') {
      derinlik -= 1;
      if (derinlik === 0) return html.slice(bas, i + 1);
    }
  }
  assert.fail(`${ad} sonu bulunamadı`);
}

/* Üretim fonksiyonu; bağımlılıkları test sahtesiyle beslenir. */
const ctx = {
  isValidNumber: v => typeof v === 'number' && Number.isFinite(v),
  hourlyValueForResult: (r, alan) => (r && r.veri && alan in r.veri ? r.veri[alan] : null)
};
vm.runInNewContext(`${fonksiyonBloku('doyumaYakinSaatlikCapa')}\nthis.capa = doyumaYakinSaatlikCapa;`, ctx);

/* alcak: [ecmwf, gfs, icon] · nem: [ecmwf, gfs, icon] */
const modeller = (alcak, nem) => ['ecmwf', 'gfs', 'icon'].map((k, i) => ({
  source: { key: k },
  veri: { cloud_cover_low: alcak[i], relative_humidity_2m: nem[i] }
}));
const calistir = (alcak, nem, ortalama) => ctx.capa(modeller(alcak, nem), 'T', ortalama);

// --- 1) SAHA VAKASI: ICON tek başına yüksek, ortalama seyreltiyor ----------
// Bandırma 05.09.2026: ICON %48, ECMWF %5, GFS %0 -> ağırlıklı ortalama ~%13.
{
  const r = calistir([5, 0, 48], [84, 75, 82], 13);
  assert.equal(r.cloud, 48, `saatlik çıpa ICON'un %48'ine yükselmeli (alınan ${r.cloud})`);
  assert.equal(r.low, 48, 'alçak bulut değeri de taşınmalı');
  n += 2;
}

// --- 2) MONOTONLUK: çıpa ASLA düşürmez ------------------------------------
// Bu sözleşme iki ölçüm turunda yanlış anlaşıldı; makineyle kilitleniyor.
{
  const vakalar = [
    [[5, 0, 48], [84, 75, 82], 13],   // teyitli, yükseltir
    [[5, 0, 48], [60, 58, 62], 90],   // teyitli ama ortalama zaten yüksek
    [[5, 0, 10], [50, 48, 52], 40],   // teyitsiz
    [[0, 0, 0], [90, 88, 92], 55],    // model kanıtı yok
    [[30, 35, 40], [50, 50, 50], 20]  // iki oy yolu
  ];
  for (const [alcak, nem, ort] of vakalar) {
    const r = calistir(alcak, nem, ort);
    ok(r.cloud >= ort,
      `MONOTONLUK: çıpa gelen değeri (${ort}) DÜŞÜREMEZ, alınan ${r.cloud}`);
  }
}

// --- 3) TEYİT YOLLARI ------------------------------------------------------
{
  // ICON tek başına eşik üstü
  assert.equal(calistir([5, 0, 35], [50, 50, 50], 10).cloud, 35, 'ICON %35 teyit üretmeli');
  assert.equal(calistir([5, 0, 34], [50, 50, 50], 10).cloud, 10, 'ICON %34 teyit üretmemeli');
  n += 2;
  // İki model oyu
  assert.equal(calistir([25, 0, 30], [50, 50, 50], 10).cloud, 30, 'iki oy teyit üretmeli');
  n += 1;
  // Medyan nem yolu (ICON eşiğin ALTINDA olmalı ki yol izole kalsın)
  assert.equal(calistir([5, 0, 30], [84, 80, 82], 10).cloud, 30, 'medyan nem %82 teyit üretmeli');
  assert.equal(calistir([5, 0, 30], [80, 79, 79], 10).cloud, 10, 'medyan nem %79 teyit üretmemeli');
  n += 2;
}

// --- 4) ECMWF/GFS TEK BAŞINA TEYİT ÜRETMEMELİ -----------------------------
// Kural modele özgüdür: ölçüm ECMWF tek %21, GFS tek %22, ICON tek %44.
{
  assert.equal(calistir([48, 0, 5], [50, 50, 50], 10).cloud, 10, 'ECMWF tek başına teyit üretmemeli');
  assert.equal(calistir([5, 48, 0], [50, 50, 50], 10).cloud, 10, 'GFS tek başına teyit üretmemeli');
  n += 2;
}

// --- 5) BOZUK/EKSİK GİRDİ GÜVENLİĞİ ---------------------------------------
{
  /* NOT: `deepEqual` KULLANILMAZ. Dönen nesne vm bağlamında (ayrı realm)
   * oluşuyor; prototipi bu realm'in `Object`'i değil ve strict deepEqual
   * prototip de karşılaştırdığı için aynı alanlara rağmen düşer. */
  const bos = ctx.capa([], 'T', 20);
  assert.equal(bos.cloud, 20, 'model yoksa gelen değer korunur');
  assert.equal(bos.low, null, 'model yoksa alçak bulut null kalır');
  const nul = ctx.capa(null, 'T', 20);
  assert.equal(nul.cloud, 20, 'null dizi çökmemeli');
  const eksik = ctx.capa(modeller([5, 0, 48], [84, 75, 82]), 'T', null);
  assert.equal(eksik.cloud, null, 'geçersiz ortalama aynen geri verilir');
  n += 3;
}

// --- 6) EŞİKLER İKİ DOSYADA AYNI OLMALI -----------------------------------
// Saatlik yol index.html'de, "Şu An" yolu reality-cloud.js'te. Ayrışırlarsa
// kullanıcı "Şu An bulutlu ama saatlik açık" tutarsızlığını yeniden görür.
{
  const iconEsik = /const HIGH_RES_SOLO_LOW_CLOUD_MIN = (\d+);/.exec(cloudSrc);
  const nemEsik = /const NEAR_SATURATION_HUMIDITY_MIN = (\d+);/.exec(cloudSrc);
  ok(iconEsik && nemEsik, 'reality-cloud.js eşikleri okunabilmeli');
  const saatlikBlok = fonksiyonBloku('doyumaYakinSaatlikCapa');
  ok(saatlikBlok.includes(`>= ${iconEsik[1]}`),
    `saatlik ICON eşiği reality-cloud ile aynı olmalı (${iconEsik[1]})`);
  ok(saatlikBlok.includes(`>= ${nemEsik[1]}`),
    `saatlik nem eşiği reality-cloud ile aynı olmalı (${nemEsik[1]})`);
}

// --- 7) SAATLİK SERİYE BAĞLI KALMALI --------------------------------------
// Fonksiyon yazılıp çağrılmazsa şikâyet sessizce geri döner (v10.7.30 sınıfı).
{
  ok(/hourly\.cloud_cover\.push\(cover\)/.test(html), 'saatlik bulut hâlâ push edilmeli');
  ok(/doyumaYakinSaatlikCapa\(decisionResults/.test(html),
    'çıpa saatlik seri kurulumunda GERÇEKTEN çağrılmalı');
}

console.log(`Saatlik doyuma yakınlık çıpası + monotonluk (v10.7.83): PASS (${n} assertion)`);
