const fs = require('fs');
const crypto = require('crypto');

const index = fs.readFileSync('index.html', 'utf8');
const sw = fs.readFileSync('service-worker.js', 'utf8');
const manifest = fs.readFileSync('manifest.webmanifest', 'utf8');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const expectedVersion = process.env.GH_EXPECTED_VERSION || '10.7.54';
const expectedReloadVersion = expectedVersion.replaceAll('.', '_');
const expectedCacheVersion = expectedVersion.replaceAll('.', '-');

must(index.includes(`<title>Gerçek Hava Durumu - v${expectedVersion}</title>`), 'title version');
must(index.includes(`v${expectedVersion}</div>`), 'visible version badge');
must(index.includes(`suncalc.js?v=${expectedVersion}`) && index.includes(`reality-cloud.js?v=${expectedVersion}`), 'asset cache bust');
must(index.includes(`service-worker.js?v=${expectedVersion}`) && index.includes(`gh_sw_reloaded_v${expectedReloadVersion}`), 'SW warm upgrade');
must(sw.includes(`v${expectedVersion}`) && sw.includes(`gercek-hava-v${expectedCacheVersion}`), 'SW version/cache');
must(manifest.includes(`v${expectedVersion}`), 'manifest version');

for (const id of ['weeklyForecastToggleText', 'curiousToggleText']) {
  must(new RegExp(`id="${id}"[^>]*neon-soft-text`).test(index), `${id} neon`);
}
must(/by RoseSun Weather<\/div>/.test(index) && /by RoseSun Weather<\/div>/.test(index), 'author exists');
must(/neon-soft-text[^>]*>by RoseSun Weather/.test(index), 'author neon');
must(new RegExp(`neon-soft-text[^>]*>v${expectedVersion.replaceAll('.', '\\.')}`).test(index), 'version neon');
must(/by RoseSun Weather<\/div>/.test(index) && index.includes('text-sm md:text-base'), 'author enlarged');
must(index.includes('@keyframes neon-soft-pulse') && !index.includes('@keyframes neon-soft-pulse {\n      0% { transform'), 'non-sliding neon');

const mission = index.match(/<div id="appMissionLine"[\s\S]*?<\/div>/)?.[0] || '';
must(mission.includes('rgb-gradient-text') && !mission.includes('neon-soft-text'), 'mission RGB remains unchanged');

must(index.includes('const CARD_HOLD_MS = 2000;'), '2 second card hold');
must(index.includes('const CARD_RESET_HOLD_MS = 3000;'), '3 second reset hold');
must(index.includes('const CARD_ORDER_STORAGE_KEY = "gh_card_order_v1";'), 'persistent order key');
must(index.includes('bi bi-arrows-move'), 'move-mode symbol');
must(index.includes('gh-card-drop-marker'), 'drop marker');
must(index.includes('Sıralamayı sıfırlamak için basılı tutun'), 'reset button copy');
must(index.includes('Press and hold to reset order'), 'reset EN');
must(index.includes('Zum Zurücksetzen der Reihenfolge gedrückt halten'), 'reset DE');
must(index.includes('background: rgba(34,197,94,.36)'), 'green reset progress');

// Safety UX: hazard alerts are system-pinned immediately below Current Weather, never user-sortable.
const orderBlock = index.match(/const CARD_ORDER_DEFAULT = \[[\s\S]*?\n\];/)?.[0] || '';
must(!orderBlock.includes('["hazards", "#hazardAlertsContainer"]'), 'hazards excluded from sortable order');
must(index.includes('const hazardCard = document.getElementById("hazardAlertsContainer");'), 'hazard card reference');
must(index.includes('const pinHazardCard = () => {'), 'hazard pin helper');
must(index.includes('currentCard.insertAdjacentElement("afterend", hazardCard)'), 'hazard pinned below current');
must(index.includes('delete hazardCard.dataset.ghSortId;'), 'stale hazard sort id removed');
must(index.includes('pinHazardCard();\n  };'), 'applyOrder repins hazard');
must(index.includes('if (marker.parentNode === root) root.insertBefore(card, marker);\n    pinHazardCard();'), 'drag finish repins hazard');
must(!/sortablejs|interact\.js|dragula/i.test(index), 'no third-party drag dependency');

// v10.7.54 regression guard: Güneş ve Ay yeniden bağımsız ana karttır.
const astroPos = index.indexOf('<section id="astronomyContainer"');
const curiousPos = index.indexOf('<section id="curiousContainer"');
const curiousContentPos = index.indexOf('<div id="curiousContent"');
must(astroPos > 0 && curiousPos > 0 && astroPos < curiousPos, 'astronomy is top-level before curious');
const astroOrder = orderBlock.includes('["astronomy", "#astronomyContainer"]');
must(astroOrder, 'astronomy included in sortable order');
must(index.includes('cards.has("astronomy") && !valid.includes("astronomy")'), 'legacy 9-card order migrates astronomy');
must(index.includes('valid.splice(curiousIndex, 0, "astronomy")'), 'legacy order inserts astronomy before curious');
const curiousOpen = index.indexOf('<div id="curiousContent"');
const curiousClose = index.indexOf('</section>', curiousOpen);
must(!(astroPos > curiousOpen && astroPos < curiousClose), 'astronomy is not hidden inside curious details');

// v10.7.54 stateful i18n regression guard.
must(index.includes('function setLocalizedText(element, sourceText) {'), 'localized text helper exists');
must(index.includes('originalTextByNode.set(node, source);'), 'localized helper preserves canonical source');
must(index.includes('translatedTextByNode.set(node, translated);'), 'localized helper preserves translated value');
must(index.includes('function updateCuriousToggleUI() {'), 'curious state sync helper exists');
must(index.includes('setLocalizedText(text, isOpen ? "Detayları gizle" : "Detayları göster");'), 'curious text uses i18n-safe setter');
must(index.includes('updateCuriousToggleUI();\n  updateWeeklyForecastToggleUI(getWeeklyForecastState());'), 'language change resyncs stateful toggles');
must(index.includes('if (toggleText) setLocalizedText(toggleText, "7 günlük ayrıntıları gizle");'), 'weekly open text uses i18n-safe setter');
must(index.includes('if (toggleText) setLocalizedText(toggleText, "7 günlük ayrıntıları göster");'), 'weekly closed text uses i18n-safe setter');
must(index.includes('setLocalizedText(resetStatus, "Kart sıralaması sıfırlandı.");'), 'reset status uses i18n-safe setter');
must(!index.includes('resetStatus.textContent = "Kart sıralaması sıfırlandı.";'), 'reset status no longer hardcoded direct assignment');

must(sha('suncalc.js') === '60a615ead215baf6869b7c8f43639751d9b0067866f7dfc7f5a84d48a48d3a6a', 'suncalc.js changed');
// v10.7.63 intentionally changes only the cloud decision module; keep the
// cosmetic suite as an integrity pin against any unreviewed follow-up drift.
must(sha('reality-cloud.js') === 'b497048f54c75425c9dc67a8d9e93e50496ba12e276017f878d9cf18bcd5b90e', 'reality-cloud.js changed');

console.log(`v10.7.54 cosmetic/card-order static contract: PASS (release v${expectedVersion})`);
