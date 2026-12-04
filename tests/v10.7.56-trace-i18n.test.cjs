const fs = require('node:fs');
const crypto = require('node:crypto');

const index = fs.readFileSync('index.html', 'utf8');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const must = (condition, message) => { if (!condition) throw new Error(message); };

for (const [source, en, de] of [
  ['İz sinyal', 'Trace signal', 'Signal im Spurenbereich'],
  ['İz çiseleme', 'Trace drizzle', 'Nieselregen in Spuren']
]) {
  must(index.includes(`${JSON.stringify(source)}: ${JSON.stringify(en)}`), `EN trace translation missing: ${source}`);
  must(index.includes(`${JSON.stringify(source)}: ${JSON.stringify(de)}`), `DE trace translation missing: ${source}`);
}

// v10.8.65: etiket semsiye kararini da alir (ayni kartta "semsiye al" + "Zayif risk"
// celiskisi); sozlesme degismedi, cikti yine i18n calisma zamanindan gecer.
must(/const rainText = translateUiText\(segmentRainDisplay\(seg(, advice\.umbrellaNeed)?\)\);/.test(index),
  'clothing segment label must pass through the i18n runtime');
must(index.includes('return prob !== null && prob >= 50 ? "İz çiseleme" : "İz sinyal";'),
  'practical trace classification contract changed unexpectedly');

must(sha('suncalc.js') === '60a615ead215baf6869b7c8f43639751d9b0067866f7dfc7f5a84d48a48d3a6a',
  'suncalc.js changed in logic-neutral hotfix');
// Kapsam yalnız trace-label i18n'dir. Bulut motorunun bütün dosya SHA'sı burada
// kilitlenmez; ilgili semantik kendi cloud-mask regresyonlarında korunur.

console.log('v10.7.56 trace-label i18n regression contract: PASS');
