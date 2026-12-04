const path = require('node:path');
const {
  LOCATIONS,
  REPRESENTATIVE_LAYOUTS,
  readExpectedVersion,
  startBrowser,
  startServer,
  validateLocation
} = require('./live-20-locations-comprehensive.cjs');

const root = path.resolve(__dirname, '..');
const target = process.env.GH_HEDEF || 'yerel';
const expectedVersion = String(process.env.GH_EXPECTED_VERSION || readExpectedVersion(root)).replace(/^v/, '');
const selected = LOCATIONS.filter(location => Object.hasOwn(REPRESENTATIVE_LAYOUTS, location.name));

function closeServer(server) {
  if (!server) return Promise.resolve();
  server.closeAllConnections?.();
  return new Promise(resolve => server.close(resolve));
}

async function main() {
  let server = null;
  let browser = null;
  const failures = [];
  const rows = [];

  try {
    let url = target;
    if (target === 'yerel') {
      server = await startServer(root);
      url = `http://127.0.0.1:${server.address().port}/`;
    }
    browser = await startBrowser(url);

    console.log('=== v10.8.38 YAĞIŞ SUNUMU — 5 KONUM CANLI MANTIK ===');
    console.log(`hedef: ${url}`);

    for (const location of selected) {
      process.stdout.write(`${location.name} ... `);
      await validateLocation(browser.evalp, browser.ensureReady, location);
      const result = await browser.evalp(`(() => {
        applyLanguage('tr', { persist: false, rerender: true });
        const numberFrom = text => {
          const match = String(text || '').match(/(-?\\d+(?:[.,]\\d+)?)\\s*mm/);
          return match ? Number(match[1].replace(',', '.')) : null;
        };
        const riskFrom = text => {
          const match = String(text || '').match(/Yağış riski:\\s*(\\d+)\\/100/);
          return match ? Number(match[1]) : null;
        };
        const candidates = [...document.querySelectorAll('#dailyForecast > div')].map(row => {
          const header = row.querySelector(':scope > .grid .col-span-4.text-right');
          const segments = [...row.querySelectorAll('.weather-segment-card')];
          const headerText = header?.textContent?.trim() || '';
          const segmentTexts = segments.map(segment => segment.textContent?.trim() || '');
          return {
            headerText,
            headerAmount: numberFrom(headerText),
            headerRisk: riskFrom(headerText),
            amounts: segmentTexts.map(numberFrom),
            risks: segmentTexts.map(riskFrom)
          };
        });
        const complete = candidates.find(row =>
          row.amounts.length === 4 && row.amounts.every(Number.isFinite) &&
          row.risks.length === 4 && row.risks.every(Number.isFinite) &&
          Number.isFinite(row.headerAmount) && Number.isFinite(row.headerRisk)
        ) || null;
        const hourlyTexts = [...document.querySelectorAll('#hourlyForecast > div')]
          .map(card => card.textContent?.trim() || '');
        return {
          title: document.title,
          complete,
          hourlyCount: hourlyTexts.length,
          hourlyLabelsOk: hourlyTexts.length === 24 && hourlyTexts.every(text =>
            /Yağış riski:\\s*\\d+\\/100/.test(text) && !/İht:\\s*%/.test(text)
          ),
          rawLabel: document.getElementById('precipProbLabel')?.textContent?.trim() || '',
          rawValue: document.getElementById('precipProb')?.textContent?.trim() || ''
        };
      })()`);

      const locationFailures = [];
      if (!result.title.endsWith(`v${expectedVersion}`)) locationFailures.push(`sürüm=${result.title}`);
      if (!result.hourlyLabelsOk) locationFailures.push(`saatlik etiket (${result.hourlyCount} kart)`);
      if (result.rawLabel !== 'Model Yağış İhtimali' || !/^%\d+$/.test(result.rawValue)) {
        locationFailures.push(`ham model kartı=${result.rawLabel}/${result.rawValue}`);
      }
      if (!result.complete) {
        locationFailures.push('dört eksiksiz dilimli gün bulunamadı');
      } else {
        const sum = result.complete.amounts.reduce((total, value) => total + value, 0);
        const maxRisk = Math.max(...result.complete.risks);
        if (Math.abs(sum - result.complete.headerAmount) > 0.25) {
          locationFailures.push(`toplam=${sum.toFixed(1)} başlık=${result.complete.headerAmount}`);
        }
        if (maxRisk !== result.complete.headerRisk) {
          locationFailures.push(`maks risk=${maxRisk} başlık=${result.complete.headerRisk}`);
        }
      }

      if (locationFailures.length) {
        failures.push({ location: location.name, failures: locationFailures });
        console.log(`BULGU — ${locationFailures.join('; ')}`);
      } else {
        const sum = result.complete.amounts.reduce((total, value) => total + value, 0);
        rows.push({ location: location.name, amount: result.complete.headerAmount, risk: result.complete.headerRisk });
        console.log(`TAMAM — ${sum.toFixed(1)} mm = başlık ${result.complete.headerAmount.toFixed(1)} mm, risk ${result.complete.headerRisk}/100`);
      }
    }
  } finally {
    await browser?.close().catch(() => undefined);
    await closeServer(server).catch(() => undefined);
  }

  console.log(`\nSONUÇ: ${rows.length}/5 konum geçti · ${failures.length} bulgu`);
  if (failures.length) {
    console.error(JSON.stringify(failures, null, 2));
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error.stack || error);
  process.exit(1);
});
