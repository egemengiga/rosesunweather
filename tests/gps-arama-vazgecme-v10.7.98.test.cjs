/* v10.7.98 — ARAMA YAZMA/VAZGEÇMEDE GPS KORUMASI
 *
 * Saha ve Mimari Kusuru:
 *   Arama kutusuna tek bir harf yazıldığında veya kutuya odaklanıldığında,
 *   `beginLocationIntent("manual", { phase: "editing", disableAutoGps: true })`
 *   çağrısı localStorage içindeki `auto_gps_enabled` anahtarını sessizce ve
 *   kalıcı olarak "false" yapıyordu. Kullanıcı aramadan vazgeçip Escape'e
 *   bastığında veya dışarı dokunduğunda (`abandonManualSearchIntent`), niyet
 *   idle'a dönüyor fakat `auto_gps_enabled` sonsuza kadar "false" kalıyordu.
 *   Kullanıcının yeşil renkli GPS butonu griye dönüyor, sekme odaklanmalarında
 *   ve periyodik zamanlayıcılarda arka plan GPS sorgusu bir daha asla
 *   çalışmıyordu.
 *
 * KÖK NEDEN VE ÇÖZÜM:
 *   1) Arama kutusuna yazmak (`editing`) ya da arama tetiklemek (`search`) bir
 *      konum SEÇİMİ değildir; geçici bir sorgulama fazıdır.
 *   2) Yazma ve arama sırasında pasif yenilemeler ve arka plan GPS zaten
 *      `manualLocationEditingActive()` kilidi ile güvence altındadır.
 *   3) `disableAutoGps: true` parametresi `editing` ve `search` fazlarından
 *      kaldırıldı; yalnızca ve yalnızca kullanıcı öneri listesinden bir sonuca
 *      tıkladığında (`phase: "selection"`) GPS kapatılır.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { surucuBaslat } = require('./lib/canli-surucu.cjs');

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
let n = 0;
const ok = (v, m) => { assert.ok(v, m); n += 1; };

const fonk = (ad) => {
  const m = html.match(new RegExp('(?:async )?function ' + ad + '\\([^]*?\\n\\}(?=\\n|$)'));
  assert.ok(m, `zorunlu fonksiyon bulunamadi: ${ad}`);
  return m[0];
};
const sabit = (ad) => {
  const m = html.match(new RegExp('const ' + ad + '\\s*=\\s*[^;]+;'));
  assert.ok(m, `zorunlu sabit bulunamadi: ${ad}`);
  return m[0];
};

function kurContext() {
  const c = {
    console: { info() {}, warn() {}, error() {} },
    Number, String, Object, Array, Math, Date, JSON, Set,
    locationIntentGeneration: 0,
    locationRelocalizeRequestId: 0,
    weatherIntentEpoch: 0,
    activeLocationIntent: { generation: 0, kind: 'passive', phase: 'idle' },
    invalidatePendingLocationWork: () => { c.__invalidate = (c.__invalidate || 0) + 1; },
    updateLocationBtnUI: () => { c.__uiUpdated = (c.__uiUpdated || 0) + 1; },
    localStorage: {
      _d: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); }
    }
  };
  vm.createContext(c);
  vm.runInContext([
    sabit('MANUAL_EDIT_LOCK_MAX_MS'),
    fonk('beginLocationIntent'),
    fonk('manualLocationEditingActive'),
    fonk('abandonManualSearchIntent'),
  ].join('\n'), c);
  return c;
}

async function calistir() {
  console.log('--- 1) VM Seviyesi Birim Kontrolleri ---');
  {
    const c = kurContext();
    c.localStorage.setItem('auto_gps_enabled', 'true');

    // A) editing fazına geçildiğinde auto_gps_enabled BOZULMAMALI
    c.beginLocationIntent('manual', { phase: 'editing' });
    ok(c.localStorage.getItem('auto_gps_enabled') === 'true',
      'editing fazı auto_gps_enabled anahtarını true bırakmalı');
    ok(c.manualLocationEditingActive() === true,
      'editing fazında manuel düzenleme kilidi aktif olmalı');

    // B) search fazına geçildiğinde auto_gps_enabled BOZULMAMALI
    c.beginLocationIntent('manual', { phase: 'search' });
    ok(c.localStorage.getItem('auto_gps_enabled') === 'true',
      'search fazı auto_gps_enabled anahtarını true bırakmalı');
    ok(c.manualLocationEditingActive() === true,
      'search fazında manuel düzenleme kilidi aktif olmalı');

    // C) Vazgeçildiğinde kilit düşmeli ve auto_gps_enabled hala true olmalı
    const vazgecti = c.abandonManualSearchIntent();
    ok(vazgecti === true, 'abandonManualSearchIntent true dönmeli');
    ok(c.manualLocationEditingActive() === false, 'kilit düşmeli');
    ok(c.localStorage.getItem('auto_gps_enabled') === 'true',
      'vazgeçme sonrası auto_gps_enabled hala true kalmalı');

    // D) Sonuç seçildiğinde (selection) disableAutoGps çalışmalı
    c.beginLocationIntent('manual', { phase: 'selection', disableAutoGps: true });
    ok(c.localStorage.getItem('auto_gps_enabled') === 'false',
      'selection fazında açık disableAutoGps ile auto_gps_enabled false olmalı');
  }

  console.log('--- 2) Kaynak Kod Sözleşmesi Denetimi ---');
  {
    // Arama kutusu input dinleyicisinde disableAutoGps olmamalı
    const inputHandlerMatch = html.match(/searchInputEl\.addEventListener\("input",\s*\(\)\s*=>\s*\{([^]*?)\}\);/);
    ok(inputHandlerMatch, 'searchInput input handler bulundu');
    ok(!inputHandlerMatch[1].includes('disableAutoGps: true'),
      'input handler içinde disableAutoGps: true OLMAMALI');

    // clearSelectedSearchInputForEditing içinde disableAutoGps olmamalı
    const clearFn = fonk('clearSelectedSearchInputForEditing');
    ok(!clearFn.includes('disableAutoGps: true'),
      'clearSelectedSearchInputForEditing içinde disableAutoGps: true OLMAMALI');

    // searchLocation içinde disableAutoGps olmamalı
    const searchFn = fonk('searchLocation');
    const searchIntentMatch = searchFn.match(/beginLocationIntent\("manual",\s*\{[^}]*\}\)/);
    ok(searchIntentMatch, 'searchLocation içinde beginLocationIntent bulundu');
    ok(!searchIntentMatch[0].includes('disableAutoGps: true'),
      'searchLocation çağrısında disableAutoGps: true OLMAMALI');

    // li.onclick seçiminde disableAutoGps KORUNMALI
    ok(searchFn.includes('disableAutoGps: true'),
      'li.onclick seçiminde disableAutoGps: true KORUNMALI');
  }

  console.log('--- 3) Gerçek Tarayıcı (CDP / Chromium) Entegrasyon Denetimi ---');
  const s = await surucuBaslat({ hedef: 'yerel', kok: path.resolve(__dirname, '..') });
  try {
    const tarayiciSonucu = await s.ev(`(() => {
      localStorage.setItem('auto_gps_enabled', 'true');
      updateLocationBtnUI();

      const btn1 = document.getElementById('locationBtn');
      const isEmeraldBefore = btn1.className.includes('emerald');

      // Harf yazma
      const input = document.getElementById('searchInput');
      input.focus();
      input.value = 'İ';
      input.dispatchEvent(new Event('input', { bubbles: true }));

      const gpsWhileTyping = localStorage.getItem('auto_gps_enabled');
      const lockWhileTyping = manualLocationEditingActive();
      const isEmeraldWhileTyping = btn1.className.includes('emerald');

      // ESC ile vazgeçme
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      const gpsAfterEscape = localStorage.getItem('auto_gps_enabled');
      const lockAfterEscape = manualLocationEditingActive();
      const isEmeraldAfterEscape = btn1.className.includes('emerald');

      return {
        isEmeraldBefore,
        gpsWhileTyping,
        lockWhileTyping,
        isEmeraldWhileTyping,
        gpsAfterEscape,
        lockAfterEscape,
        isEmeraldAfterEscape
      };
    })()`);

    ok(tarayiciSonucu.isEmeraldBefore === true, 'Başlangıçta buton yeşil olmalı');
    ok(tarayiciSonucu.gpsWhileTyping === 'true', 'Yazarken auto_gps_enabled true kalmalı');
    ok(tarayiciSonucu.lockWhileTyping === true, 'Yazarken manuel düzenleme kilidi aktif olmalı');
    ok(tarayiciSonucu.isEmeraldWhileTyping === true, 'Yazarken buton yeşil kalmalı');
    ok(tarayiciSonucu.gpsAfterEscape === 'true', 'ESC sonrası auto_gps_enabled true kalmalı');
    ok(tarayiciSonucu.lockAfterEscape === false, 'ESC sonrası kilit düşmeli');
    ok(tarayiciSonucu.isEmeraldAfterEscape === true, 'ESC sonrası buton yeşil kalmalı');
  } finally {
    await s.kapat();
  }

  console.log(`v10.7.98 GPS arama vazgeçme denetimi: PASS (${n} assertion)`);
}

calistir().catch(err => {
  console.error('v10.7.98 test BAŞARISIZ:', err);
  process.exit(1);
});
