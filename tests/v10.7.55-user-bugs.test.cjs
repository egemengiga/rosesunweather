const fs = require('node:fs');
const crypto = require('node:crypto');

const index = fs.readFileSync('index.html', 'utf8');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const must = (condition, message) => { if (!condition) throw new Error(message); };

must(index.includes('const countryOnly = new Set(['), 'country-only query guard missing');
must(index.includes('if (countryOnly) return query.trim();'), 'country-only query must preserve original query');
must(index.includes('"turkiye", "turkey", "turkei", "tr"'), 'Turkey aliases missing');

must(!index.includes(': (thunderSeg.precipSum >= 0.3'), 'weekly summary still dereferences an absent thunder segment');
must(index.includes(': thunderSeg\n            ? (Number(thunderSeg.precipSum || 0)'), 'weekly thunder segment guard missing');
must(index.includes(': (rainSum >= 0.3 || rainProb >= 35);'), 'weekly thunder day-level fallback missing');

must(!index.includes('translateUiText("gün temiz kalabilir;")}: ${formatAdviceTime'), 'window-cleaning semicolon/colon typo remains');
must(index.includes('translateUiText("gün temiz kalabilir;")} ${formatAdviceTime'), 'window-cleaning clean-duration sentence missing');

// v10.8.28: ham WTTR açıklaması kavramı koddan tamamen çıktı; "her dinamik
// cümlede çeviri" güvencesi artık wttr'sız i18n-leak testlerinde tutulur.
// (Eski kilit: translateUiText(description, language) >= 8 — premise yok.)
must(index.includes('["Radar hareketliliği izlenebilir.", "Radar activity can be monitored."]'),
  'composite radar action EN phrase missing');
must(index.includes('["Radar hareketliliği izlenebilir.", "Die Radaraktivität kann beobachtet werden."]'),
  'composite radar action DE phrase missing');

for (const source of [
  'Önümüzdeki günlerin ayrıntılı tahminleri hazır.',
  'Kalın mont + kazak + termal içlik',
  'Bot / kapalı ayakkabı',
  'Kazak + mont',
  'Bot'
]) {
  const count = index.split(JSON.stringify(source)).length - 1;
  must(count >= 2, `TR/EN/DE exact translation lock missing for: ${source}`);
}
must(!index.includes('wttr.in sağlık kapısı tarafından'), 'purged wttr translation sentence must not remain');

must(sha('suncalc.js') === '60a615ead215baf6869b7c8f43639751d9b0067866f7dfc7f5a84d48a48d3a6a',
  'suncalc.js changed in logic-neutral bugfix release');
// Bu test Tokyo/search/i18n/window-cleaning sözleşmesine aittir. Geçmişte
// reality-cloud.js'in TÜM dosya SHA'sını da kilitliyordu; sonraki meşru bulut
// düzeltmeleri bu ilgisiz testi kırıp ana runner'ı ilk adımda durdurdu. Bulut
// motoru kendi sürümlü davranış testlerinde denetlenir, burada dosya hash'i yoktur.

console.log('v10.7.55 Tokyo/search/i18n/window-cleaning regression contract: PASS');
