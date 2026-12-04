const path = require('node:path');
const {
  FAILURE,
  LOCATIONS,
  REPRESENTATIVE_LAYOUTS,
  collectLayoutSnapshot,
  readExpectedVersion,
  startBrowser,
  startServer,
  validateLocation,
  validateSnapshot
} = require('./live-20-locations-comprehensive.cjs');

const LANGUAGES = ['tr', 'en', 'de'];

function envMs(name, fallback) {
  const raw = process.env[name];
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return fallback;
  return Number(raw);
}

function issueKey(value) {
  return `${value.category}\u0000${value.code}\u0000${value.message}`;
}

async function closeServer(server) {
  if (!server) return;
  server.closeAllConnections?.();
  await new Promise(resolve => server.close(resolve));
}

async function main() {
  const targetDir = path.resolve(process.argv[2] || path.resolve(__dirname, '..'));
  const expectedVersion = readExpectedVersion(targetDir);
  const targetBudgetMs = envMs('GH_TIME_TARGET_MS', 600000);
  const hardBudgetMs = envMs('GH_TIME_BUDGET_MS', 720000);
  const startedAt = Date.now();
  let server = null;
  let browser = null;
  const findings = [];
  const results = [];

  console.log('=== 20 LOKASYON SERTLEŞTİRİLMİŞ CANLI KAPI ===');
  console.log(`Hedef: ${targetDir}`);
  console.log(`Beklenen sürüm: v${expectedVersion}`);
  console.log(`Kapsam: 20 veri turu + 5 temsili konum × TR/EN/DE gerçek CSS/geometri`);
  console.log(`Süre hedefi: ${Math.round(targetBudgetMs / 1000)} sn, sert bütçe: ${Math.round(hardBudgetMs / 1000)} sn`);

  try {
    server = await startServer(targetDir);
    browser = await startBrowser(`http://127.0.0.1:${server.address().port}/`);
    await browser.ensureReady();
    const servedVersion = await browser.evalp(
      "document.querySelector('meta[name=gh-version]')?.content"
    );
    if (servedVersion !== `v${expectedVersion}`) throw new Error(`Sürüm uyuşmuyor: ${servedVersion}`);
    console.log(`Chromium CDP: dinamik port ${browser.port}, DOM ${servedVersion}`);

    for (let index = 0; index < LOCATIONS.length; index++) {
      const location = LOCATIONS[index];
      const viewport = REPRESENTATIVE_LAYOUTS[location.name];
      process.stdout.write(`[${index + 1}/20] ${location.name} (${location.zone}) ... `);
      try {
        const snapshot = await validateLocation(browser.evalp, browser.ensureReady, location);
        const locationIssues = validateSnapshot(snapshot, { expectedVersion });

        if (viewport) {
          const baseKeys = new Set(locationIssues.map(issueKey));
          for (const language of LANGUAGES) {
            const layout = await collectLayoutSnapshot(browser, language, viewport);
            const combined = validateSnapshot({ ...snapshot, layout }, { expectedVersion, requireLayout: true });
            for (const finding of combined) {
              if (!baseKeys.has(issueKey(finding))) {
                locationIssues.push({
                  ...finding,
                  message: `${language.toUpperCase()} ${viewport.width}×${viewport.height}: ${finding.message}`
                });
              }
            }
          }
          await browser.evalp(`(() => {
            applyLanguage('tr', { persist: false, rerender: true });
            setWeeklyForecastState(false);
            updateWeeklyForecastToggleUI(false);
            document.getElementById('curiousContent')?.classList.add('hidden');
            updateCuriousToggleUI();
            return true;
          })()`);
        }

        findings.push(...locationIssues.map(finding => ({ ...finding, location: location.name })));
        results.push({ location: location.name, durationMs: snapshot.durationMs, issues: locationIssues.length });
        if (locationIssues.length === 0) {
          const layoutLabel = viewport ? ', 3 dil düzen' : '';
          console.log(`✅ ${snapshot.counts.hourly}h/${snapshot.counts.daily}g${layoutLabel}, ${(snapshot.durationMs / 1000).toFixed(1)} sn`);
        } else {
          const categories = [...new Set(locationIssues.map(value => value.category))].join(', ');
          console.log(`❌ ${locationIssues.length} bulgu [${categories}], ${(snapshot.durationMs / 1000).toFixed(1)} sn`);
          for (const finding of locationIssues) console.log(`    ${finding.category}/${finding.code}: ${finding.message}`);
        }
      } catch (error) {
        const finding = {
          category: FAILURE.HARNESS,
          code: 'LOCATION_RUN_FAILED',
          message: error.message,
          location: location.name
        };
        findings.push(finding);
        results.push({ location: location.name, issues: 1, error: error.message });
        console.log(`❌ ${finding.category}/${finding.code}: ${finding.message}`);
      }
    }

    for (const pageError of browser.pageErrors.filter(Boolean)) {
      findings.push({
        category: FAILURE.RENDER,
        code: 'UNCAUGHT_PAGE_EXCEPTION',
        message: pageError,
        location: 'PAGE'
      });
    }
  } catch (error) {
    findings.push({
      category: FAILURE.HARNESS,
      code: 'GATE_STARTUP_FAILED',
      message: error.message,
      location: 'HARNESS'
    });
  } finally {
    await browser?.close().catch(() => undefined);
    await closeServer(server).catch(() => undefined);
  }

  const durationMs = Date.now() - startedAt;
  if (durationMs > hardBudgetMs) {
    findings.push({
      category: FAILURE.HARNESS,
      code: 'HARD_TIME_BUDGET_EXCEEDED',
      message: `tur ${(durationMs / 1000).toFixed(1)} sn sürdü; sert bütçe ${(hardBudgetMs / 1000).toFixed(1)} sn`,
      location: 'HARNESS'
    });
  }

  console.log('\n=== SINIFLANDIRILMIŞ SONUÇ ===');
  for (const category of Object.values(FAILURE)) {
    const categoryFindings = findings.filter(value => value.category === category);
    console.log(`${category}: ${categoryFindings.length}`);
  }
  const slowest = [...results]
    .filter(value => Number.isFinite(value.durationMs))
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 5);
  if (slowest.length) {
    console.log(`En yavaş 5 veri turu: ${slowest.map(value => `${value.location} ${(value.durationMs / 1000).toFixed(1)}sn`).join(' · ')}`);
  }
  console.log(`Toplam süre: ${(durationMs / 1000).toFixed(1)} sn`);
  if (durationMs > targetBudgetMs && durationMs <= hardBudgetMs) {
    console.log(`⚠️ Süre hedefi aşıldı; sert bütçe aşılmadı.`);
  }

  if (findings.length > 0) {
    console.error(`❌ SERTLEŞTİRİLMİŞ KAPI KIRMIZI: ${findings.length} sınıflandırılmış bulgu.`);
    process.exitCode = 1;
  } else {
    console.log('✅ SERTLEŞTİRİLMİŞ KAPI YEŞİL: 20 veri turu ve 15 gerçek düzen turu eksiksiz.');
  }
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
