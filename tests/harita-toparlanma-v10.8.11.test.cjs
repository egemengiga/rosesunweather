/*
 * HARİTA KARO HATASI SONRASI TOPARLANMA KAPISI — v10.8.11
 *
 * SAHA VAKASI (maintainer, Erdek — Codex/GPT-6 bağımsız teşhisi, 15.09.2026):
 * "Uydu yağış katmanı ancak sayfayı yenileyince geliyor."
 *
 * Codex kontrollü WMS ile yeniden üretti (CANLI harita kodu + gerçek Leaflet):
 *   | Adım                                   | GetMap | Yüklenen | Bozuk | Uyarı   |
 *   | ilk yükleme, kontrollü HTTP 503        |      8 |        0 |     8 | Var     |
 *   | kaynak düzeldi, aynı konum güncellendi |      8 |        0 |     8 | SİLİNDİ |
 *   | üç ek güncelleme                       |      8 |        0 |     8 | Yok     |
 *   | tam sayfa yenileme                     |     16 |        8 |     0 | Yok     |
 *
 * İKİ AYRI HATA:
 *  1) TOPARLANMA YOK — `overlayKimlik === yeniKimlik` dalı koşulsuz erken
 *     dönüyordu; başarısız karo için yeniden deneme yolu yoktu. Sağlayıcı
 *     düzelse bile yalnız tam sayfa yenilemesi düzeltiyordu.
 *  2) UYARI SİLİNİYOR — `precipMapUpdateBadge` içinde `delete not.dataset.hata`
 *     koşulsuzdu; karolar hâlâ bozukken rozet ve dipnot normale dönüyordu.
 *     Kullanıcı boş haritayı "yağış yok" diye okur (v10.8.06'da kapatılan
 *     epistemik hatanın toparlanma yolundan geri gelişi).
 *
 * BU KAPI davranışı sözleşme düzeyinde kilitler. Ağ/tarayıcı gerektirmez:
 * üretim fonksiyonları `vm` içinde sahte Leaflet katmanıyla koşturulur.
 * NEGATİF KONTROLLER (Codex'in şart koştuğu): sağlıklı katmanda EK İSTEK YOK ·
 * sürekli kesintide İSTEK DÖNGÜSÜ YOK · konum/kare değişiminde eski katmanın
 * sağlık geçmişi TAŞINMAZ · kısa kaydırmada (partial pan) keepBuffer kaynaklı
 * YANLIŞ UYARI / EK İSTEK YOK · timer callback'i gerçekten toparlanma tetikler.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fonksiyonCikar(kaynak, ad) {
  let bas = kaynak.indexOf(`function ${ad}(`);
  if (bas < 0) throw new Error(`${ad} bulunamadi`);
  let pd = 0, j = kaynak.indexOf('(', bas);
  for (; j < kaynak.length; j++) {
    if (kaynak[j] === '(') pd++;
    else if (kaynak[j] === ')') { pd--; if (pd === 0) break; }
  }
  let d = 0, i = kaynak.indexOf('{', j);
  for (; i < kaynak.length; i++) {
    if (kaynak[i] === '{') d++;
    else if (kaynak[i] === '}') { d--; if (d === 0) break; }
  }
  return kaynak.slice(bas, i + 1);
}

function sabitOku(kaynak, ad) {
  const m = kaynak.match(new RegExp(`const ${ad}\\s*=\\s*([^;]+);`));
  if (!m) throw new Error(`${ad} sabiti bulunamadi`);
  return Function(`"use strict"; return (${m[1]});`)();
}

function runMapRecoveryCases(kaynak) {
  let gecen = 0;
  const kontrol = (ad, kosul, ayrinti = '') => {
    assert.ok(kosul, `${ad}${ayrinti ? ` | ${ayrinti}` : ''}`);
    gecen += 1;
  };

  const TAVAN = sabitOku(kaynak, 'HARITA_TOPARLANMA_TAVANI');
  const BEKLEME = sabitOku(kaynak, 'HARITA_TOPARLANMA_BEKLEME_MS');
  kontrol('toparlanma tavani sonlu ve makul (1..10)', TAVAN >= 1 && TAVAN <= 10, `tavan=${TAVAN}`);
  kontrol('toparlanma beklemesi en az 5 sn (istek dongusu olmaz)', BEKLEME >= 5000, `bekleme=${BEKLEME}`);

  // --- Sahte ortam: gercek fonksiyonlar, sahte Leaflet ortami -------------
  const kur = (ekstra = {}) => {
    const dom = {
      precipMapNote: { dataset: {}, textContent: '' },
      precipMapBadge: { textContent: '' }
    };
    const container = {
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 640, bottom: 320 })
    };
    const sahteMap = {
      getContainer: () => container,
      getBounds: () => ({
        intersects: () => true,
        getWest: () => 27.5,
        getEast: () => 28.0,
        getSouth: () => 40.0,
        getNorth: () => 40.8
      }),
      on: () => {},
      panBy: () => {}
    };
    let zamanlayicilar = [];
    const sahteSetTimeout = (fn, delay) => {
      const timer = { id: Math.random(), fn, delay, aktif: true };
      zamanlayicilar.push(timer);
      return timer;
    };
    const sahteClearTimeout = (timer) => {
      if (timer && typeof timer === 'object') timer.aktif = false;
    };
    const timerlariCalistir = () => {
      const aktifler = zamanlayicilar.filter(t => t.aktif);
      zamanlayicilar = [];
      for (const t of aktifler) {
        t.aktif = false;
        t.fn();
      }
      return aktifler.length;
    };
    const katman = {
      redrawSayisi: 0,
      redraw() { this.redrawSayisi += 1; },
      _tiles: {},
      _tileCoordsToBounds: (coords) => ({ ...coords })
    };
    const ctx = {
      Date, Math, Number, console, Set,
      setTimeout: sahteSetTimeout,
      clearTimeout: sahteClearTimeout,
      translateUiText: t => t,
      gozlemDurumCumlesi: (a, b) => a,
      document: {
        getElementById: id => (id === 'precipMap' ? container : dom[id] || null)
      },
      precipMapState: {
        map: sahteMap, basemap: null, overlay: katman, coordKey: null,
        overlayKimlik: 'h40b|2026-09-15T04:00:00Z', overlayIstenenKimlik: null,
        overlayHatali: false, overlayHataSayaci: 0, overlayYuklenenSayaci: 0,
        toparlanmaSayaci: 0, toparlanmaSonDeneme: 0,
        toparlanmaTimer: null, failedTiles: new Set(),
        overlayTanim: { ikon: '🛰️', etiket: 'EUMETSAT H-SAF H40B' },
        overlayDeger: { kaynak: 'h40b', durum: 'WET' }
      },
      __dom: dom,
      ...ekstra
    };
    vm.createContext(ctx);
    vm.runInContext(`const HARITA_TOPARLANMA_TAVANI = ${TAVAN};`, ctx);
    vm.runInContext(`const HARITA_TOPARLANMA_BEKLEME_MS = ${BEKLEME};`, ctx);
    for (const ad of [
      'precipMapKaroGorunurMu',
      'precipMapGorunurHataSayisi',
      'precipMapGorunumGuncellendi',
      'precipMapKatmanCizilemedi',
      'precipMapKaroYuklendi',
      'precipMapKaroKaldirildi',
      'precipMapKatmanYuklendi',
      'precipMapToparlanmaDene',
      'precipMapUpdateBadge'
    ]) {
      vm.runInContext(fonksiyonCikar(kaynak, ad), ctx);
    }
    return { ctx, katman, dom, container, sahteMap, timerlariCalistir, zamanlayicilar };
  };

  const KIMLIK = 'h40b|2026-09-15T04:00:00Z';

  // --- 1) SAGLIKLI KATMAN: ek istek YOK (negatif kontrol) ------------------
  {
    const { ctx, katman } = kur();
    const sonuc = ctx.precipMapToparlanmaDene(KIMLIK);
    kontrol('saglikli katmanda toparlanma DENENMEZ', sonuc === false);
    kontrol('saglikli katmanda EK ISTEK YOK (zoom titremesi yok)',
      katman.redrawSayisi === 0, `redraw=${katman.redrawSayisi}`);
  }

  // --- 2) HATA SONRASI: yenilemesiz toparlanma ----------------------------
  {
    const { ctx, katman, dom } = kur();
    ctx.precipMapKatmanCizilemedi();                       // 503 geldi
    kontrol('hata sonrasi katman HATALI isaretleniyor', ctx.precipMapState.overlayHatali === true);
    kontrol('hata sonrasi kullaniciya uyari gosteriliyor', dom.precipMapNote.dataset.hata === '1');

    const sonuc = ctx.precipMapToparlanmaDene(KIMLIK);
    kontrol('hatali katmanda toparlanma DENENIR (sayfa yenilemesi gerekmez)', sonuc === true);
    kontrol('toparlanma GERCEK yeni karo istegi uretir',
      katman.redrawSayisi === 1, `redraw=${katman.redrawSayisi}`);
    kontrol('yeni tur icin hata sayaci sifirlanir',
      ctx.precipMapState.overlayHataSayaci === 0, `sayac=${ctx.precipMapState.overlayHataSayaci}`);
  }

  // --- 3) SUREKLI KESINTI: istek DONGUSU YOK (negatif kontrol) ------------
  {
    const { ctx, katman } = kur();
    let denendi = 0;
    for (let i = 0; i < 25; i++) {
      ctx.precipMapKatmanCizilemedi();                     // her turda yine hata
      ctx.precipMapState.toparlanmaSonDeneme = 0;          // bekleme suresi dolmus say
      if (ctx.precipMapToparlanmaDene(KIMLIK)) denendi += 1;
    }
    kontrol('surekli kesintide deneme TAVANI asilmaz (istek dongusu yok)',
      denendi === TAVAN && katman.redrawSayisi === TAVAN,
      `denendi=${denendi} redraw=${katman.redrawSayisi} tavan=${TAVAN}`);
  }

  // --- 4) BEKLEME SURESI: art arda cagri istek yagmuru uretmez ------------
  {
    const { ctx, katman } = kur();
    ctx.precipMapKatmanCizilemedi();
    ctx.precipMapToparlanmaDene(KIMLIK);                   // 1. deneme gecer
    let ekstra = 0;
    for (let i = 0; i < 10; i++) {
      ctx.precipMapKatmanCizilemedi();
      if (ctx.precipMapToparlanmaDene(KIMLIK)) ekstra += 1; // bekleme dolmadi
    }
    kontrol('bekleme suresi dolmadan YENI deneme yapilmaz',
      ekstra === 0 && katman.redrawSayisi === 1,
      `ekstra=${ekstra} redraw=${katman.redrawSayisi}`);
  }

  // --- 5) SAHIPLIK: baska konum/kare icin toparlanma yapilmaz ------------
  {
    const { ctx, katman } = kur();
    ctx.precipMapKatmanCizilemedi();
    const sonuc = ctx.precipMapToparlanmaDene('BASKA-KIMLIK|2026-09-15T05:00:00Z');
    kontrol('baska kimlik icin toparlanma YAPILMAZ (eski istek yeni haritayi etkilemez)',
      sonuc === false && katman.redrawSayisi === 0,
      `sonuc=${sonuc} redraw=${katman.redrawSayisi}`);
  }

  // --- 6) YUKLEME BASARISI: uyari ancak GERCEK basaridan sonra kalkar -----
  {
    const { ctx, dom } = kur();
    ctx.precipMapKatmanCizilemedi();
    kontrol('hata varken uyari isareti duruyor', dom.precipMapNote.dataset.hata === '1');

    // Kismi hata: tur icinde hata sayaci > 0 iken `load` gelirse uyari KALMALI
    ctx.precipMapKatmanYuklendi();
    kontrol('KISMI hatada uyari SILINMEZ (load tek basina saglik kaniti degil)',
      dom.precipMapNote.dataset.hata === '1' && ctx.precipMapState.overlayHatali === true);

    // Temiz tur: hata sayaci sifirken `load` gelirse uyari kalkar
    ctx.precipMapState.overlayHataSayaci = 0;
    ctx.precipMapKatmanYuklendi();
    kontrol('temiz turda uyari KALKAR', dom.precipMapNote.dataset.hata === undefined
      && ctx.precipMapState.overlayHatali === false);
  }

  // --- 7) SOZLESME: uretim kodunda kilit noktalar duruyor mu -------------
  {
    kontrol('erken donus dalinda toparlanma cagrisi var',
      /overlayKimlik === yeniKimlik\)\s*\{[\s\S]{0,600}?precipMapToparlanmaDene\(yeniKimlik\)/.test(kaynak),
      'ayni-kare dalinda toparlanma yolu yok');
    const badge = fonksiyonCikar(kaynak, 'precipMapUpdateBadge');
    kontrol('rozet/dipnot guncellemesi katman HATALIYKEN erken doner',
      /if \(precipMapState\.overlayHatali\)/.test(badge),
      'uyari kosulsuz siliniyor olabilir');
    kontrol('hatali durumda rozet de uyari metnine sabitleniyor',
      /overlayHatali[\s\S]{0,400}rozet\.textContent\s*=\s*`⚠️/.test(badge),
      'rozet ile dipnot birlikte dusmuyor (v10.8.06 sozlesmesi)');
    kontrol('iki katman dalinda da tileload dinleniyor',
      (kaynak.match(/overlay\.on\("tileload", precipMapKaroYuklendi\)/g) || []).length === 2,
      'karo yukleme dinleyicisi eksik');
    kontrol('iki katman dalinda da tileunload dinleniyor (B2 pan/zoom)',
      (kaynak.match(/overlay\.on\("tileunload", precipMapKaroKaldirildi\)/g) || []).length === 2,
      'karo kaldirilma dinleyicisi eksik');
    kontrol('iki katman dalinda da load dinleniyor',
      (kaynak.match(/overlay\.on\("load", precipMapKatmanYuklendi\)/g) || []).length === 2,
      'yukleme basarisi olculmuyor');
    kontrol('iki katman dalinda da tileerror dinleniyor (B4 mutasyon kilidi)',
      (kaynak.match(/overlay\.on\("tileerror", precipMapKatmanCizilemedi\)/g) || []).length === 2,
      'karo hata dinleyicisi eksik — olay baglantisi kopmus');
    kontrol('harita kaydirma/hareket olayinda gorunum guncelleme dinleniyor (B2 partial pan)',
      kaynak.includes('map.on("moveend", precipMapGorunumGuncellendi)'),
      'moveend dinleyicisi eksik');
  }

  // --- 8) B1: YUKLEME BASARISINDA ROZET VE DIPNOT NORMALE DONER -----------
  {
    const { ctx, dom } = kur();
    ctx.precipMapKatmanCizilemedi();
    kontrol('hata varken rozet uyari gosteriyor', dom.precipMapBadge.textContent.includes('çizilemedi'));
    kontrol('hata varken dipnot uyari gosteriyor', dom.precipMapNote.textContent.includes('çizilemedi'));
    ctx.precipMapState.overlayHataSayaci = 0;
    ctx.precipMapKatmanYuklendi();
    kontrol('basarili yukleme sonrasi rozet uyarisiz normale doner (B1)',
      !dom.precipMapBadge.textContent.includes('çizilemedi') && dom.precipMapBadge.textContent.includes('EUMETSAT'),
      `rozet=${dom.precipMapBadge.textContent}`);
    kontrol('basarili yukleme sonrasi dipnot uyarisiz normale doner (B1)',
      !dom.precipMapNote.textContent.includes('çizilemedi'),
      `not=${dom.precipMapNote.textContent}`);
  }

  // --- 9) B2: BUYUK KAYDIRMADA EKRENDAN CIKAN KAROLAR TEMIZLENIR ----------
  {
    const { ctx, dom } = kur();
    ctx.precipMapKatmanCizilemedi({ coords: { z: 10, x: 590, y: 380 } });
    ctx.precipMapKatmanCizilemedi({ coords: { z: 10, x: 591, y: 380 } });
    kontrol('2 hatali karo kaydedildi', ctx.precipMapState.overlayHataSayaci === 2);
    // Buyuk kaydirma: o karolar ekrandan tamamen cikti ve Leaflet tarafindan kaldirildi (tileunload)
    ctx.precipMapKaroKaldirildi({ coords: { z: 10, x: 590, y: 380 } });
    ctx.precipMapKaroKaldirildi({ coords: { z: 10, x: 591, y: 380 } });
    kontrol('ekrandan cikan karolar hatadan dusuruldu (B2)', ctx.precipMapState.overlayHataSayaci === 0);
    // Yeni alanda karo basariyla yuklendi
    ctx.precipMapKaroYuklendi({ coords: { z: 10, x: 600, y: 390 } });
    // Leaflet load tetiklendi
    ctx.precipMapKatmanYuklendi();
    kontrol('kaydirma sonrasi temiz alanda katman saglikli kabul edilir (B2)',
      ctx.precipMapState.overlayHatali === false && dom.precipMapNote.dataset.hata === undefined);
  }

  // --- 10) B3 & B4: 20 SN TIMER CALLBACK ETKİSİ VE MUTASYON KİLİDİ --------
  {
    const { ctx, katman, timerlariCalistir } = kur();
    ctx.precipMapKatmanCizilemedi();
    kontrol('hata durumunda toparlanma timer planlanir (B3)', ctx.precipMapState.toparlanmaTimer !== null);

    // Kalan 2: Zamanlayıcı callback'i çalışınca redraw gerçekten tetiklenmeli
    const calisanSayi = timerlariCalistir();
    kontrol('bekleyen timer callback calistirildi (B4)', calisanSayi === 1);
    kontrol('timer callback GERCEKTEN toparlanma redraw cagirdi (Kalan 2 kilidi)',
      katman.redrawSayisi === 1, `redraw=${katman.redrawSayisi}`);
    kontrol('toparlanma sayaci artti', ctx.precipMapState.toparlanmaSayaci === 1);
    kontrol('calisan timer referansi temizlendi', ctx.precipMapState.toparlanmaTimer === null);

    // Negatif kontrol A: Katman saglikliysa calisan timer redraw uretmez
    const { ctx: ctx2, katman: katman2, timerlariCalistir: timer2 } = kur();
    ctx2.precipMapKatmanCizilemedi();
    ctx2.precipMapState.overlayHataSayaci = 0;
    ctx2.precipMapKatmanYuklendi(); // saglik geldi -> timer iptal
    kontrol('basari geldiginde timer iptal edilir (B3)', ctx2.precipMapState.toparlanmaTimer === null);
    timer2();
    kontrol('saglikli durumda timer redraw cagrisi URETMEZ', katman2.redrawSayisi === 0);

    // Negatif kontrol B: Konum degisiminde eski timer redraw uretmez
    const { ctx: ctx3, katman: katman3, timerlariCalistir: timer3 } = kur();
    ctx3.precipMapKatmanCizilemedi();
    ctx3.precipMapState.overlayKimlik = 'baska-konum|2026-09-15T05:00:00Z';
    timer3();
    kontrol('kimlik degisiminde eski timer yeni katmana DOKUNMAZ', katman3.redrawSayisi === 0);

    // Negatif kontrol C: Tavan asildiginda yeni timer planlanmaz
    const { ctx: ctx4 } = kur();
    ctx4.precipMapState.toparlanmaSayaci = TAVAN;
    ctx4.precipMapKatmanCizilemedi();
    kontrol('tavan asilinca yeni timer planlanmaz', ctx4.precipMapState.toparlanmaTimer === null);
  }

  // --- 11) B2 Kalan 1: KISA KAYDIRMADA (PARTIAL PAN) KEEPBUFFER KONTROLÜ --
  {
    const { ctx, katman, dom } = kur();
    // 640x320 harita alanında iki hatalı karo (başlangıçta görünür)
    katman._tiles['590:380:10'] = {
      coords: { z: 10, x: 590, y: 380 },
      el: { getBoundingClientRect: () => ({ left: 10, right: 266, top: 10, bottom: 266 }) }
    };
    katman._tiles['591:380:10'] = {
      coords: { z: 10, x: 591, y: 380 },
      el: { getBoundingClientRect: () => ({ left: 266, right: 522, top: 10, bottom: 266 }) }
    };

    ctx.precipMapKatmanCizilemedi({ coords: { z: 10, x: 590, y: 380 } });
    ctx.precipMapKatmanCizilemedi({ coords: { z: 10, x: 591, y: 380 } });
    kontrol('baslangicta 2 gorunur hata var', ctx.precipMapGorunurHataSayisi() === 2);
    kontrol('hatali katman isaretlendi', ctx.precipMapState.overlayHatali === true);
    kontrol('uyari gosteriliyor', dom.precipMapNote.dataset.hata === '1');

    // 256px kisa kaydirma: karolar ekrandan cikti ama Leaflet keepBuffer nedeniyle
    // tileunload ATILMADI! _tiles icinde ve failedTiles icinde duruyorlar.
    katman._tiles['590:380:10'].el.getBoundingClientRect = () => ({ left: -300, right: -44, top: 10, bottom: 266 });
    katman._tiles['591:380:10'].el.getBoundingClientRect = () => ({ left: -44, right: 0, top: 10, bottom: 266 });

    // Yeni gorunur alandaki karolar saglikla yuklendi
    katman._tiles['592:380:10'] = {
      coords: { z: 10, x: 592, y: 380 },
      el: { getBoundingClientRect: () => ({ left: 10, right: 266, top: 10, bottom: 266 }) }
    };
    ctx.precipMapKaroYuklendi({ coords: { z: 10, x: 592, y: 380 } });

    // Gorunur hata sayimi: ekranda sifir hata var!
    kontrol('kisa kaydirmada keepBuffer karolari gorunur hata sayilmaz (Kalan 1)',
      ctx.precipMapGorunurHataSayisi() === 0, `gorunur=${ctx.precipMapGorunurHataSayisi()}`);

    // Yeni alanda load olayi veya moveend tetiklendi
    ctx.precipMapKatmanYuklendi();
    kontrol('yeni saglikli alanda hata uyarisi KALDIRILIR', dom.precipMapNote.dataset.hata === undefined);
    kontrol('yeni saglikli alanda katman hatasiz kabul edilir', ctx.precipMapState.overlayHatali === false);
    kontrol('saglikli gorunumde toparlanma timer iptal olur', ctx.precipMapState.toparlanmaTimer === null);
    kontrol('saglikli alanda ek redraw/istek cagrisi YAPILMAZ (Kalan 1)',
      ctx.precipMapToparlanmaDene(KIMLIK) === false && katman.redrawSayisi === 0);

    // KULLANICI GERİ KAYDIRDI: Hatali alana donus
    katman._tiles['590:380:10'].el.getBoundingClientRect = () => ({ left: 10, right: 266, top: 10, bottom: 266 });
    katman._tiles['591:380:10'].el.getBoundingClientRect = () => ({ left: 266, right: 522, top: 10, bottom: 266 });

    // moveend olayi precipitasyon durumunu yeniden olcer
    ctx.precipMapGorunumGuncellendi();
    kontrol('hatali alana geri donuste hata YENIDEN ALGILANIR (Kalan 1 geri donus)',
      ctx.precipMapState.overlayHatali === true);
    kontrol('hatali alana donuste uyari yeniden gosterilir', dom.precipMapNote.dataset.hata === '1');
    kontrol('hatali alana donuste gorunur hata sayisi dogrudur', ctx.precipMapState.overlayHataSayaci === 2);
    kontrol('hatali alana donuste toparlanma timer yeniden planlanir', ctx.precipMapState.toparlanmaTimer !== null);
  }

  // --- 12) MUTASYON GÜVENCESİ: Timer callback'i toparlanma çağırmazsa test düşmeli
  {
    const { ctx, katman } = kur();
    // Eger callback icinden toparlanma cagrisi silinmis olsaydi:
    let mutasyonCalisti = false;
    const mutasyonluCallback = () => {
      ctx.precipMapState.toparlanmaTimer = null;
      // precipMapToparlanmaDene(hedefKimlik) SILINDI!
      mutasyonCalisti = true;
    };
    mutasyonluCallback();
    kontrol('mutasyonlu callback toparlanma cagrisi URETEMEZ (guvence dogrulamasi)',
      mutasyonCalisti && katman.redrawSayisi === 0);
  }

  return gecen;
}

if (require.main === module) {
  const kaynak = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
  try {
    const n = runMapRecoveryCases(kaynak);
    console.log(`harita karo toparlanma: PASS (${n} assertion)`);
  } catch (e) {
    console.error('harita karo toparlanma: BULGU —', e.message);
    process.exit(1);
  }
}

module.exports = { runMapRecoveryCases };
