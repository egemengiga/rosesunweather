const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  ASTRONOMY_FIELDS,
  DETAIL_SECTIONS,
  LOCATIONS,
  PANEL_FIELDS,
  TOP_LEVEL_SECTIONS,
  startBrowser,
  validateSnapshot
} = require('./live-20-locations-comprehensive.cjs');

const VERSION = '10.7.66';
const rendered = () => ({ exists: true, rendered: true, width: 320, height: 120 });

function validFixture() {
  const sections = Object.fromEntries(TOP_LEVEL_SECTIONS.map(id => [id, rendered()]));
  const panels = Object.fromEntries(PANEL_FIELDS.map(id => [id, `${id} için tamamlanmış içerik`]));
  const astronomy = Object.fromEntries(ASTRONOMY_FIELDS.map(id => [id, `${id} değeri`]));
  const layoutSections = Object.fromEntries(
    [...TOP_LEVEL_SECTIONS, ...DETAIL_SECTIONS, 'dailyForecast', 'curiousContent'].map(id => [id, rendered()])
  );
  return {
    version: { meta: `v${VERSION}`, badge: `v${VERSION}` },
    core: {
      locationName: 'Bandırma',
      lastUpdate: '19.10.2026 - 15:00',
      temp: '24°C',
      feelsLike: '25°C',
      condition: 'Parçalı bulutlu',
      iconClass: 'bi bi-cloud-sun',
      wind: '12 km/sa',
      gust: '22 km/sa',
      pressure: '1015 hPa',
      pressureTrend: 'Sabit',
      precipLabel: 'Model yağışı',
      precip: '0.0 mm',
      precipProbLabel: 'Model yağış ihtimali',
      precipProb: '%10',
      precipNote: '',
      precipNoteRendered: false,
      humidity: '%55',
      uv: '3.2',
      aqi: '42 İyi',
      pollen: 'Düşük'
    },
    counts: { hourly: 24, daily: 7 },
    hourlyCards: Array.from({ length: 24 }, (_, index) => ({ text: `${index}:00 24°C Yağış 0 mm Nem %55`, iconClass: 'bi bi-sun' })),
    dailyRows: Array.from({ length: 7 }, (_, index) => ({ text: `${index + 1}. gün 18°C / 26°C 0 mm`, iconCount: 4 })),
    sections,
    panels,
    astronomy,
    layout: {
      language: 'tr',
      viewport: { width: 390, height: 844 },
      bodyWidth: 390,
      rootWidth: 390,
      sections: layoutSections,
      assets: {
        tailwindScript: true,
        bootstrapCss: true,
        leafletCss: true,
        bodyBackground: 'rgb(2, 6, 23)',
        expectedBodyBackground: 'rgb(2, 6, 23)',
        tailwindReady: true,
        bootstrapContent: '"\\f6f1"'
      }
    }
  };
}

function expectMutation(label, mutate, expectedCode, { requireLayout = true } = {}) {
  const fixture = structuredClone(validFixture());
  mutate(fixture);
  const findings = validateSnapshot(fixture, { expectedVersion: VERSION, requireLayout });
  assert.ok(
    findings.some(finding => finding.code === expectedCode),
    `${label}: ${expectedCode} kırmızısı üretilmedi; bulgular=${JSON.stringify(findings)}`
  );
}

async function main() {
  assert.equal(validateSnapshot(validFixture(), { expectedVersion: VERSION, requireLayout: true }).length, 0, 'sağlam fixture yeşil olmalı');

  expectMutation('meta sürümü', fixture => { fixture.version.meta = 'v0.0.0'; }, 'META_VERSION_MISMATCH');
  expectMutation('rozet sürümü', fixture => { fixture.version.badge = 'v0.0.0'; }, 'BADGE_VERSION_MISMATCH');

  for (const field of ['locationName', 'lastUpdate', 'temp', 'feelsLike', 'condition', 'wind', 'gust', 'pressure', 'pressureTrend', 'precipLabel', 'precip', 'precipProbLabel', 'precipProb', 'humidity', 'uv']) {
    expectMutation(`çekirdek ${field}`, fixture => { fixture.core[field] = field === 'uv' ? null : '--'; }, 'CORE_FIELD_INVALID');
  }
  expectMutation('anlık ikon', fixture => { fixture.core.iconClass = ''; }, 'CURRENT_ICON_INVALID');
  expectMutation('yağış gözlem notu', fixture => { fixture.core.precipNote = 'Radar gözlemi'; }, 'PRECIP_NOTE_VISIBILITY_INVALID');
  for (const field of ['aqi', 'pollen']) {
    expectMutation(`hava kalitesi ${field}`, fixture => { fixture.core[field] = null; }, 'AIR_QUALITY_FIELD_UNAVAILABLE');
  }

  expectMutation('24 saat', fixture => { fixture.counts.hourly = 23; fixture.hourlyCards.pop(); }, 'HOURLY_COUNT_NOT_24');
  expectMutation('7 gün', fixture => { fixture.counts.daily = 6; fixture.dailyRows.pop(); }, 'DAILY_COUNT_NOT_7');
  expectMutation('saatlik kart içeriği', fixture => { fixture.hourlyCards[3].text = 'NaN'; }, 'HOURLY_CARD_INVALID');
  expectMutation('günlük kart içeriği', fixture => { fixture.dailyRows[2].iconCount = 0; }, 'DAILY_ROW_INVALID');

  for (const id of TOP_LEVEL_SECTIONS) {
    expectMutation(`ana bölüm ${id}`, fixture => { fixture.sections[id].rendered = false; }, 'SECTION_NOT_VISIBLE');
  }
  for (const id of PANEL_FIELDS) {
    expectMutation(`panel ${id}`, fixture => { fixture.panels[id] = null; }, 'PANEL_INVALID');
  }
  for (const id of ASTRONOMY_FIELDS) {
    expectMutation(`astronomi ${id}`, fixture => { fixture.astronomy[id] = id === 'sunriseTime' ? null : '--'; }, 'ASTRONOMY_FIELD_INVALID');
  }

  expectMutation('yerleşim yok', fixture => { delete fixture.layout; }, 'LAYOUT_SNAPSHOT_MISSING');
  expectMutation('yerleşim dili', fixture => { fixture.layout.language = 'fr'; }, 'LAYOUT_LANGUAGE_INVALID');
  expectMutation('gerçek CSS', fixture => { fixture.layout.assets.bodyBackground = 'rgba(0, 0, 0, 0)'; }, 'CSS_RUNTIME_MISSING');
  expectMutation('Tailwind yüklenmedi', fixture => { fixture.layout.assets.tailwindReady = false; }, 'CSS_RUNTIME_MISSING');
  expectMutation('tema zemini bilinmiyor', fixture => { delete fixture.layout.assets.expectedBodyBackground; }, 'CSS_RUNTIME_MISSING');
  const seasonal = validFixture();
  seasonal.layout.assets.bodyBackground = 'rgb(27, 9, 9)';
  seasonal.layout.assets.expectedBodyBackground = 'rgb(27, 9, 9)';
  assert.equal(validateSnapshot(seasonal, { expectedVersion: VERSION, requireLayout: true }).length, 0, 'yüklenmiş mevsim teması CSS hatası sayılmamalı');
  expectMutation('yatay taşma', fixture => { fixture.layout.bodyWidth = 420; }, 'LAYOUT_HORIZONTAL_OVERFLOW');
  for (const id of [...TOP_LEVEL_SECTIONS, ...DETAIL_SECTIONS, 'dailyForecast', 'curiousContent']) {
    expectMutation(`yerleşim bölümü ${id}`, fixture => { fixture.layout.sections[id].rendered = false; }, 'LAYOUT_SECTION_NOT_VISIBLE');
  }

  const source = fs.readFileSync(path.join(__dirname, 'live-20-locations-comprehensive.cjs'), 'utf8');
  assert.ok(source.includes("'--remote-debugging-port=0'"), 'Chromium dinamik port sözleşmesi kayıp');
  assert.ok(!source.includes('19498'), 'eski sabit Chromium portu geri gelmiş');

  const profilesBefore = new Set(fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('gh-comp-20-')));
  const oldChromeBin = process.env.CHROME_BIN;
  process.env.CHROME_BIN = '/bin/false';
  await assert.rejects(startBrowser('about:blank'), /Chromium|DevTools|kapandı/);
  if (oldChromeBin === undefined) delete process.env.CHROME_BIN;
  else process.env.CHROME_BIN = oldChromeBin;
  const profilesAfter = new Set(fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('gh-comp-20-')));
  assert.deepEqual([...profilesAfter].sort(), [...profilesBefore].sort(), 'başlangıç hatasında Chromium profili sızdı');

  assert.equal(LOCATIONS.length, 20, 'lokasyon kapsamı 20 olmalı');
  console.log('live-20 hardened gate positive + per-control negative contracts + startup cleanup: PASS');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
