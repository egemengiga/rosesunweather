/* v10.7.84 — KİLİT/UYANIŞ TAKILMASI: arka plan konum yoklaması havayı öldürmemeli
 *
 * SAHA HATASI: telefon kilitlenip ~10 dk sonra açıldığında ekran
 * "Core 3 modellerden ... çekiliyor" mesajında SONSUZA DEK takılı kalıyordu.
 *
 * KÖK NEDEN (ölçülerek bulundu, tahmin değil):
 *   `beginLocationIntent()` sayacı HER çağrıda artırıyordu —
 *   `invalidateWeather: false` verilse bile. Arka plan GPS yoklaması
 *   (`useMyLocationBackground`, phase "background") "konum değişmedi" deyip
 *   `if (!shouldUpdate) return;` ile çıksa DAHİ sayaç artmış oluyordu. Uçuştaki
 *   `getWeather` bitince:
 *     · `isWeatherRequestCurrent()` uyuşmazlık görüp sessizce `return` ediyor
 *     · `settlementIsCurrent()` de aynı sayaca baktığı için yerleşim
 *       finalize olmuyor -> `hideStatus()` HİÇ çalışmıyor
 *   Yani bayrağın adı "havayı geçersiz kılma" idi ama fiilen kılıyordu.
 *
 * SÖZLEŞME: hava işini YALNIZ `weatherIntentEpoch` geçersiz kılar ve o da
 * yalnız `invalidateWeather === true` iken artar. `locationIntentGeneration`
 * aynen kalır — ters-coğrafi kodlama / arama yarış korumaları ona bağlıdır.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

/* Fonksiyon gövdesini çıkarır.
 *
 * DİKKAT: gövdeyi bulmak için "ilk `{`" ARANMAZ. `beginLocationIntent(kind,
 * { phase = "active", ... } = {})` gibi imzalarda ilk `{` parametre
 * YIKIMIDIR; ona göre eşleştirmek fonksiyonu ortasından keser ve
 * `SyntaxError` verir (bu dosya yazılırken tam olarak bu yaşandı).
 * Önce parametre listesi parantez derinliğiyle kapatılır, gövde ondan
 * SONRAKİ `{` ile başlar. */
function blok(ad) {
  const bas = html.indexOf(`function ${ad}(`);
  assert.ok(bas >= 0, `${ad} bulunamadı`);
  let i = html.indexOf('(', bas);
  let par = 0;
  for (; i < html.length; i += 1) {
    if (html[i] === '(') par += 1;
    else if (html[i] === ')') { par -= 1; if (par === 0) { i += 1; break; } }
  }
  const s = html.indexOf('{', i);
  let d = 0;
  for (let j = s; j < html.length; j += 1) {
    if (html[j] === '{') d += 1;
    else if (html[j] === '}') { d -= 1; if (d === 0) return html.slice(bas, j + 1); }
  }
  assert.fail(`${ad} sonu bulunamadı`);
}

/* Üretim fonksiyonlarını izole bir bağlamda koştur. */
const ctx = {
  locationIntentGeneration: 0,
  weatherIntentEpoch: 0,
  latestWeatherRequestId: 5,
  selectedWeatherCoordKey: 'A',
  settlementSession: null,
  activeLocationIntent: { generation: 0, kind: 'passive', phase: 'idle' },
  locationRelocalizeRequestId: 0,
  invalidatePendingLocationWork() { ctx.invalidateCagrildi = (ctx.invalidateCagrildi || 0) + 1; },
  updateLocationBtnUI() {},
  localStorage: { getItem: () => null, setItem: () => {} }
};
vm.createContext(ctx);
vm.runInContext(
  `${blok('beginLocationIntent')}\n${blok('isLocationIntentCurrent')}\n${blok('isWeatherRequestCurrent')}\n${blok('settlementIsCurrent')}`,
  ctx
);

// --- 1) ARKA PLAN YOKLAMASI HAVAYI ÖLDÜRMEMELİ (asıl saha hatası) ---------
{
  ctx.locationIntentGeneration = 0; ctx.weatherIntentEpoch = 0;
  const baslangicEpoch = ctx.weatherIntentEpoch;

  // Arka plan GPS yoklaması: kuşak artar ama hava epoch'u artmamalı.
  ctx.beginLocationIntent('geolocation', { phase: 'background', invalidateWeather: false });

  ok(ctx.locationIntentGeneration === 1, 'arka plan yoklaması kuşağı artırmalı (mevcut davranış korunur)');
  assert.equal(ctx.weatherIntentEpoch, baslangicEpoch,
    'ARKA PLAN yoklaması hava epoch\'unu ARTIRMAMALI — saha hatasının kökü buydu');
  n += 1;
  ok(ctx.isWeatherRequestCurrent(5, baslangicEpoch),
    'uçuştaki hava isteği arka plan yoklamasından SONRA da geçerli kalmalı');
}

// --- 2) GERÇEK KONUM DEĞİŞİMİ HAVAYI HÂLÂ GEÇERSİZ KILMALI ----------------
// Koruma gevşetilmedi: kullanıcı konumu değiştirirse eski istek ölmeli.
{
  ctx.locationIntentGeneration = 0; ctx.weatherIntentEpoch = 0;
  ctx.invalidateCagrildi = 0;
  const baslangicEpoch = ctx.weatherIntentEpoch;

  ctx.beginLocationIntent('manual', { phase: 'active', invalidateWeather: true });

  ok(ctx.weatherIntentEpoch === baslangicEpoch + 1,
    'gerçek konum değişimi hava epoch\'unu ARTIRMALI');
  ok(!ctx.isWeatherRequestCurrent(5, baslangicEpoch),
    'eski hava isteği gerçek konum değişiminde GEÇERSİZ olmalı');
  ok(ctx.invalidateCagrildi === 1, 'gerçek değişimde bekleyen iş iptal edilmeli');
}

// --- 3) YERLEŞİM OTURUMU DA AYNI AYRIMA UYMALI ----------------------------
// hideStatus() yerleşimin finalize olmasına bağlı; oturum arka plan
// yoklamasında geçersizleşirse ekran takılı kalır.
{
  ctx.locationIntentGeneration = 0; ctx.weatherIntentEpoch = 0;
  const oturum = {
    locationIntentGeneration: 0, weatherEpoch: 0,
    latestWeatherRequestId: 5, coordKey: 'A'
  };
  ctx.settlementSession = oturum;
  ok(ctx.settlementIsCurrent(oturum), 'oturum başlangıçta geçerli olmalı');

  ctx.beginLocationIntent('geolocation', { phase: 'background', invalidateWeather: false });
  ok(ctx.settlementIsCurrent(oturum),
    'ARKA PLAN yoklaması yerleşim oturumunu GEÇERSİZ KILMAMALI — takılı ekranın ikinci yarısı');

  ctx.beginLocationIntent('manual', { phase: 'active', invalidateWeather: true });
  ok(!ctx.settlementIsCurrent(oturum),
    'gerçek konum değişimi yerleşim oturumunu geçersiz kılmalı');
}

// --- 4) İSTEK KİMLİĞİ KORUMASI BOZULMADI ----------------------------------
{
  ctx.weatherIntentEpoch = 0;
  ok(!ctx.isWeatherRequestCurrent(4, 0), 'daha eski requestId geçersiz kalmalı');
  ok(ctx.isWeatherRequestCurrent(5, 0), 'güncel requestId geçerli olmalı');
  ok(ctx.isWeatherRequestCurrent(5, null), 'epoch verilmezse yalnız requestId denetlenir');
}

// --- 5) SÖZLEŞME: kaynak kodda kilitler -----------------------------------
{
  ok(/let weatherIntentEpoch = 0;/.test(html), 'ayrı hava epoch sayacı tanımlı olmalı');
  // Epoch SADECE invalidateWeather dalında artmalı.
  const bl = blok('beginLocationIntent');
  const artislar = (bl.match(/weatherIntentEpoch\+\+/g) || []).length;
  assert.equal(artislar, 1, 'epoch beginLocationIntent içinde TAM BİR kez artmalı');
  n += 1;
  ok(/if \(invalidateWeather\) \{[\s\S]*weatherIntentEpoch\+\+/.test(bl),
    'epoch artışı invalidateWeather dalının İÇİNDE olmalı');
  // Eski kuşak karşılaştırması geri gelmemeli.
  assert.doesNotMatch(html,
    /session\.locationIntentGeneration\) !== Number\(locationIntentGeneration\)/,
    'yerleşim yeniden KUŞAĞA bağlanamaz — saha hatası böyle doğmuştu');
  n += 1;
  // İhtiyat kemeri durmalı.
  ok(/currentRequestId === latestWeatherRequestId && typeof hideStatus/.test(html),
    'geçersiz istek çıkışında ihtiyat kemeri (hideStatus) durmalı');
}

console.log(`Kilit/uyanış takılması — arka plan yoklaması havayı öldürmez (v10.7.84): PASS (${n} assertion)`);
