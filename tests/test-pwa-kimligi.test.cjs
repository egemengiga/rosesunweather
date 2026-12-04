'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BUILD = 'abcdef1';
const rootHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const VERSION = (/<meta\s+name="gh-version"\s+content="(v\d+\.\d+\.\d+)"/.exec(rootHtml)
  || /<title>RoseSun Weather - (v\d+\.\d+\.\d+)<\/title>/.exec(rootHtml))[1];
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-test-pwa-'));
let checks = 0;

function check(name, condition, evidence = '') {
  checks += 1;
  assert.ok(condition, `${name}${evidence ? `: ${evidence}` : ''}`);
  console.log(`PASS  ${name}${evidence ? ` -> ${evidence}` : ''}`);
}

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function pngSize(file) {
  const data = fs.readFileSync(file);
  check(`${path.basename(file)} PNG imzası`, data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

// v10.9.01 logo v2: TEST ikonu ayni logonun MOR ZEMINLI cizimidir (scripts/rosesun-icon-uret.sh).
// Eski merkez piksel esitligi (ayni goruntu + cerceve) artik gecmez; zemin rengi ve gunes
// rengi oransal konumdan olculur.
function piksel(file, fx, fy) {
  const run = spawnSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-i', file,
    '-vf', `crop=1:1:floor(iw*${fx}):floor(ih*${fy})`,
    '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'
  ]);
  assert.equal(run.status, 0, `${file} piksel okunamadı: ${run.stderr}`);
  return [...run.stdout.subarray(0, 3)];
}
const morMu = ([r, g, b]) => r > g + 5 && b > g + 15;
const sariMi = ([r, g, b]) => r > 200 && g > 140 && b < 140;

try {
  const names = ['index.html', 'service-worker.js', 'manifest.webmanifest'];
  const sourceHashes = Object.fromEntries(names.map(name => [name, sha(path.join(ROOT, name))]));
  for (const name of names) fs.copyFileSync(path.join(ROOT, name), path.join(temp, name));

  const result = spawnSync('python3', [
    path.join(ROOT, 'scripts/test-paketi-damgala.py'),
    path.join(temp, 'index.html'),
    path.join(temp, 'service-worker.js'),
    path.join(temp, 'manifest.webmanifest'),
    BUILD
  ], { encoding: 'utf8' });
  check('TEST paketleyici başarılı', result.status === 0, `${result.stdout}${result.stderr}`.trim());
  for (const name of names) {
    check(`production kaynağı değişmedi: ${name}`, sha(path.join(ROOT, name)) === sourceHashes[name]);
  }

  const index = fs.readFileSync(path.join(temp, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(temp, 'service-worker.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(temp, 'manifest.webmanifest'), 'utf8'));
  const liveManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));

  check('TEST tarayıcı başlığı kesin', index.includes(`<title>RoseSun Weather TEST - ${VERSION}</title>`));
  check('dinamik başlık TEST adını koruyor', index.includes(`document.title = "RoseSun Weather TEST - ${VERSION}";`) || index.includes('RoseSun Weather TEST –'));
  check('application-name TEST', index.includes('<meta name="application-name" content="RoseSun Weather TEST">'));
  check('Apple PWA adı TEST', index.includes('<meta name="apple-mobile-web-app-title" content="RoseSun Weather TEST">'));
  // v10.8.94: TEST rozeti header'a eklenmez; CANLI ile ayni dikey hiza (kimlik calisma aninda).
  check('TEST header rozetsiz (hiza CANLI ile ayni)', !index.includes('vertical-align:middle">TEST</span>') && /> RoseSun Weather\s*<\/h1>/.test(index));
  check('production inline favicon TEST paketinden çıktı', !index.includes('href="data:image/png;base64,'));
  check('RoseSun TEST favicon build damgalı', index.includes(`href="favicon-32x32.png?build=${BUILD}"`));
  check('manifest build damgalı', index.includes(`href="manifest.webmanifest?build=${BUILD}"`));
  check('TEST sosyal ikonu TEST origininde', index.includes(`https://test.rosesunweather.com/icon-maskable-512.png?build=${BUILD}`));
  check('TEST build meta mevcut', index.includes(`<meta name="gh-build" content="${BUILD}">`));
  // v10.8.47: surum sabit yazilmaz; kaynak CACHE_NAME'den turetilir.
  const kaynakCache = (/const CACHE_NAME = "([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8')) || [])[1];
  check('TEST SW cache ayrı', !!kaynakCache && sw.includes(`${kaynakCache}-${BUILD}`), kaynakCache);

  check('TEST manifest name', manifest.name === 'RoseSun Weather TEST');
  check('TEST manifest short_name', manifest.short_name === 'RoseSun TEST');
  check('TEST PWA id bağımsız', manifest.id === '/rosesun-weather-test', manifest.id);
  check('TEST başlangıç adresi aynı originde', manifest.start_url === `./index.html?app=test&build=${BUILD}`, manifest.start_url);
  check('TEST scope aynı originde', manifest.scope === './');
  check('manifest ikonları build damgalı', manifest.icons.every(icon => icon.src.endsWith(`?build=${BUILD}`)));
  check('maskable ikonlar korunuyor', manifest.icons.filter(icon => icon.purpose === 'maskable').length === 2);

  check('CANLI manifest adı RoseSun', liveManifest.name === 'RoseSun Weather');
  check('CANLI kısa adı RoseSun', liveManifest.short_name === 'RoseSun');
  check('CANLI PWA id korunuyor', liveManifest.id === './');

  const KONUM = {
    'favicon-16x16.png': { zemin: [0.1, 0.85], gunes: [0.62, 0.22] },
    'favicon-32x32.png': { zemin: [0.1, 0.85], gunes: [0.62, 0.22] },
    'apple-touch-icon.png': { zemin: [0.06, 0.5], gunes: [0.58, 0.38] },
    'icon-192.png': { zemin: [0.06, 0.5], gunes: [0.58, 0.38] },
    'icon-512.png': { zemin: [0.06, 0.5], gunes: [0.58, 0.38] },
    'icon-maskable-192.png': { zemin: [0.06, 0.5], gunes: [0.58, 0.38] },
    'icon-maskable-512.png': { zemin: [0.06, 0.5], gunes: [0.58, 0.38] }
  };
  for (const [name, k] of Object.entries(KONUM)) {
    const live = path.join(ROOT, name);
    const test = path.join(ROOT, 'assets/test-pwa', name);
    check(`${name} RoseSun TEST varyantı farklı`, sha(live) !== sha(test));
    check(`${name} ölçüsü aynı`, JSON.stringify(pngSize(live)) === JSON.stringify(pngSize(test)));
    const [zl, zt] = [piksel(live, ...k.zemin), piksel(test, ...k.zemin)];
    check(`${name} TEST zemini mor, production zemini mor değil`, morMu(zt) && !morMu(zl), `${zl} / ${zt}`);
    const [gl, gt] = [piksel(live, ...k.gunes), piksel(test, ...k.gunes)];
    check(`${name} güneş iki varyantta da aynı yerde sarı`, sariMi(gl) && sariMi(gt), `${gl} / ${gt}`);
  }
  const ico = fs.readFileSync(path.join(ROOT, 'assets/test-pwa/favicon.ico'));
  check('TEST favicon.ico dört boyut içeriyor (16/32/48/64)', ico.readUInt16LE(4) === 4);

  const deploy = fs.readFileSync(path.join(ROOT, 'deploy_all.sh'), 'utf8');
  check('RoseSun TEST varlıkları yalnız TEST dalında uygulanıyor', /if \[ "\$\{DEPLOY_TARGET\}" = "test" \]; then[\s\S]*TEST_PWA_ASSET_DIR="assets\/test-pwa"/.test(deploy));
  check('TEST paketleyici manifesti de damgalıyor', deploy.includes('"${PUBLISH_DIR}/manifest.webmanifest" "${BUILD_SHA}"'));

  console.log(`test-pwa-kimligi: PASS — ${checks} kontrol`);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
