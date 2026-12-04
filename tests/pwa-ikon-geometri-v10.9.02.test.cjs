// v10.9.02 Android ana ekran ikonu geometrisi (cevrimdisi, ffmpeg ile piksel okur).
// maintainer 31.10.2026: CANLI (lacivert) ikon TEST (mor) ikondan buyuk gorunuyordu; gunes ust,
// bulut sag kenara yapisikti. Neden: v10.9.01 any ikonu yuvarlak kutulu ve on plani kenara
// dayaliydi (%7-%93); kisayol/WebAPK yolu any secince Samsung One UI maskesi icinde ikinci bir
// maske ve kesik bulut olusuyordu. Kural: any = maskable (bayt bayt), tam dolu zemin, on plan
// guvenli alanda (merkezden <= 0,40), CANLI ve TEST ayni geometri; yalniz zemin rengi farkli.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const KOK = path.join(__dirname, '..');
let kontrol = 0;
const check = (kosul, mesaj) => { if (!kosul) throw new Error(mesaj); kontrol += 1; };
const sha = yol => crypto.createHash('sha256').update(fs.readFileSync(path.join(KOK, yol))).digest('hex');

function olc(yol) {
  const veri = fs.readFileSync(path.join(KOK, yol));
  const w = veri.readUInt32BE(16), h = veri.readUInt32BE(20), tip = veri[25];
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path.join(KOK, yol),
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`${yol} cozulemedi: ${r.stderr}`);
  const px = r.stdout;
  let x0 = w, x1 = -1, y0 = h, y1 = -1, rMax = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = 3 * (y * w + x);
      // On plan: gunes/bulut/gul/yaprak. Lacivert ve mor zeminde R <= 200 ve G <= 100.
      if (px[p] > 200 || px[p + 1] > 100) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        rMax = Math.max(rMax, Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5));
      }
    }
  }
  const kose = [...px.subarray(0, 3)];
  return { w, h, tip, kutu: [x0 / w, (x1 + 1) / w, y0 / h, (y1 + 1) / h], rMax, kose };
}

for (const boyut of [192, 512]) {
  for (const kok of ['', 'assets/test-pwa/']) {
    const any = `${kok}icon-${boyut}.png`, maskable = `${kok}icon-maskable-${boyut}.png`;
    check(sha(any) === sha(maskable), `${any} ile ${maskable} bayt bayt ayni olmali (Android hangisini secerse secsin ayni goruntu)`);
    const o = olc(any);
    check(o.w === boyut && o.h === boyut, `${any} ${boyut}x${boyut} olmali`);
    check(o.tip === 2, `${any} tam dolu (RGB, saydam kose yok) olmali: maske icinde ikinci maske olusmasin`);
    check(o.kose[1] < 100 && o.kose[0] < 200, `${any} kosesi zemin rengi olmali (${o.kose})`);
    check(o.rMax <= 0.40, `${any} on plani guvenli alanda olmali (merkezden ${o.rMax.toFixed(3)} > 0,40)`);
    check(o.kutu[0] >= 0.15 && o.kutu[1] <= 0.85 && o.kutu[2] >= 0.15 && o.kutu[3] <= 0.85,
      `${any} on plani kenara dayanmamali (${o.kutu.map(v => v.toFixed(3))})`);
  }
  const canli = olc(`icon-${boyut}.png`), test = olc(`assets/test-pwa/icon-${boyut}.png`);
  check(canli.kutu.every((v, i) => Math.abs(v - test.kutu[i]) <= 1 / boyut + 1e-9),
    `${boyut}: CANLI ve TEST on plan kutusu ayni olmali (${canli.kutu} / ${test.kutu})`);
  check(Math.abs(canli.rMax - test.rMax) <= 1.5 / boyut, `${boyut}: CANLI ve TEST guvenli alan uzakligi ayni olmali`);
  check(test.kose[2] > test.kose[1] + 15 && test.kose[0] > test.kose[1] + 5, `${boyut}: TEST zemini mor olmali (${test.kose})`);
  check(!(canli.kose[2] > canli.kose[1] + 15 && canli.kose[0] > canli.kose[1] + 5), `${boyut}: CANLI zemini mor olmamali (${canli.kose})`);
}
// Manifest any ve maskable ayri girdiler olarak kalir (ayni bayt, iki amac).
const manifest = JSON.parse(fs.readFileSync(path.join(KOK, 'manifest.webmanifest'), 'utf8'));
check(manifest.icons.filter(i => i.purpose === 'any').length === 2 && manifest.icons.filter(i => i.purpose === 'maskable').length === 2,
  'manifest 2 any + 2 maskable girdi icermeli');
// Uretici: dort PWA ikonu ayni maskable SVG den cizilir.
const uretici = fs.readFileSync(path.join(KOK, 'scripts/rosesun-icon-uret.sh'), 'utf8');
check(uretici.includes('ciz "${V2}/rosesun-icon-maskable.svg" "${boyut}" "icon-maskable-${boyut}.png" rgb24') &&
  uretici.includes('cp "icon-maskable-${boyut}.png" "icon-${boyut}.png"'), 'uretici any ikonunu maskable ile ayni uretmeli');

console.log(`v10.9.02 PWA ikon geometrisi: PASS (${kontrol} kontrol)`);
