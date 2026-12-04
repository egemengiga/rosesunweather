/*
 * v10.7.70 — MRMS/ECCC kaynak çözümleme ve UI/harita bütünlüğü.
 *
 * Kontrat kaynak adına sabitlenmez:
 *   coverage + geçerli yanıt + tazelik -> MRMS kullanılabilir
 *   MRMS sıfır/bayat/hatalı          -> ECCC fallback
 * Kart, tanı rozeti ve harita aynı resolved source'u kullanır.
 */
const fs = require('node:fs');
const path = require('node:path');

const MODUL = path.join(__dirname, '..', 'reality-precip.js');
const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const R = require(MODUL);

let pass = 0;
const fail = [];
function check(name, condition, detail = '') {
  if (condition) { pass += 1; return; }
  fail.push(`${name}${detail ? ` | ${detail}` : ''}`);
}

function feature(properties, timeStamp = new Date(Date.now() - 5 * 60 * 1000).toISOString()) {
  // v10.8.01 reads product validity from properties.time, not response time.
  return { type: 'FeatureCollection', features: [{ properties: { ...properties, time: timeStamp } }], timeStamp };
}

function mockFetch({ mrms, eccc }) {
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    let value;
    if (String(url).includes('nowcoast.noaa.gov')) value = mrms;
    else if (String(url).includes('geo.weather.gc.ca')) value = eccc;
    else throw new Error(`unexpected URL: ${url}`);
    if (value === 'NETWORK_ERROR') throw new Error('network down');
    return { ok: true, status: 200, json: async () => value };
  };
  return calls;
}

async function run() {
  const toronto = [43.70, -79.42];
  check('Toronto MRMS coğrafi kapsamına girer', R._onFiltreGecer('mrms', ...toronto));
  check('Toronto ECCC coğrafi kapsamına girer', R._onFiltreGecer('eccc', ...toronto));
  check('Toronto adayları dar kapsamlı MRMS ile başlar',
    JSON.stringify(R._siraAdlari(...toronto).slice(0, 2)) === JSON.stringify(['mrms', 'eccc']),
    JSON.stringify(R._siraAdlari(...toronto)));

  R._onbellegiTemizle();
  let calls = mockFetch({
    mrms: feature({ Band1: 23 }),
    eccc: feature({ value: 0, class: 'Undetected' })
  });
  let result = await R.yagisGercekligiGetir(...toronto, { onbellekYok: true });
  check('taze pozitif MRMS resolved source olur', result.kaynak === 'mrms' && result.durum === 'WET', JSON.stringify(result));
  check('geçerli MRMS varken ECCC çağrılmaz', !calls.some(u => u.includes('geo.weather.gc.ca')), calls.join('\n'));

  R._onbellegiTemizle();
  calls = mockFetch({
    mrms: feature({ Band1: 0 }),
    eccc: feature({ value: 0, class: 'Undetected' })
  });
  result = await R.yagisGercekligiGetir(...toronto, { onbellekYok: true });
  check('MRMS sıfır kuru kanıt olmaz; ECCC fallback çözülür', result.kaynak === 'eccc' && result.durum === 'DRY', JSON.stringify(result));
  check('denetim izi MRMS UNKNOWN -> ECCC DRY sırasını taşır',
    result.denenen?.[0]?.kaynak === 'mrms' && result.denenen?.[0]?.durum === 'UNKNOWN' &&
      result.denenen?.[1]?.kaynak === 'eccc' && result.denenen?.[1]?.durum === 'DRY',
    JSON.stringify(result.denenen));

  R._onbellegiTemizle();
  const stale = new Date(Date.now() - 90 * 60 * 1000).toISOString();
  mockFetch({
    mrms: feature({ Band1: 27 }, stale),
    eccc: feature({ value: 1.2, class: 'Light' })
  });
  result = await R.yagisGercekligiGetir(...toronto, { onbellekYok: true });
  check('bayat MRMS karara girmez; taze ECCC fallback olur', result.kaynak === 'eccc' && result.durum === 'WET', JSON.stringify(result));
  check('bayat MRMS denetim izinde STALE kalır', result.denenen?.[0]?.durum === 'STALE', JSON.stringify(result.denenen));

  R._onbellegiTemizle();
  mockFetch({
    mrms: 'NETWORK_ERROR',
    eccc: feature({ value: 2.1, class: 'Light' })
  });
  result = await R.yagisGercekligiGetir(...toronto, { onbellekYok: true });
  check('MRMS ağ hatasında ECCC fallback çalışır', result.kaynak === 'eccc' && result.durum === 'WET', JSON.stringify(result));

  // v10.7.71: kart etiketleri artık `if (value?.kaynak === ...)` zinciri değil,
  // `PRECIP_KAYNAK_ETIKETLERI` kaydıdır. Gerekçe: zincir elle bakılıyordu ve DWD
  // eklenirken atlandı; hero kaynağı gösterirken kart "Yağış kaynağı bulunamadı"
  // diyordu. Sözleşme AYNI (etiket tanımlı olmalı), yalnız yeri değişti ve artık
  // observation-ui-consistency-v10.7.71 ile motor↔sunum paritesi mekanik denetleniyor.
  check('MRMS kart etiketi tanımlı',
    /mrms:\s*"NOAA MRMS — CONUS ve güney Kanada radar mozaiği"/.test(index));
  check('AMeDAS kart etiketi tanımlı',
    /amedas:\s*"JMA AMeDAS — Japonya yer yağış istasyonu"/.test(index));
  check('MRMS harita katmanı aynı nowCOAST ürününü kullanır',
    index.includes('katman: "conus_base_reflectivity_mosaic"') &&
      index.includes('url: "https://nowcoast.noaa.gov/geoserver/weather_radar/wms"'));
  check('AMeDAS haritası raster uydurmaz, point observation söyler',
    index.includes('overlayType: "point"') &&
      index.includes('Yer istasyonu nokta gözlemidir; bu kaynak için raster kaplama yoktur.'));

  if (fail.length) {
    console.error(`MRMS source arbitration: FAIL (${pass} pass / ${fail.length} fail)`);
    for (const item of fail) console.error(` - ${item}`);
    process.exit(1);
  }
  console.log(`MRMS source arbitration: PASS (${pass} assertions)`);
}

run().catch(error => {
  console.error(error);
  process.exit(1);
});
