'use strict';
// 15 Günlük Grafik Mouse Drag + Gün Seçimi v10.8.82 Birim Testi
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

let gecen = 0;
let kalan = 0;
function kontrol(ad, kosul, ayrinti = '') {
  if (kosul) {
    gecen++;
    console.log('  ok  ', ad);
  } else {
    kalan++;
    console.error('  KALDI', ad, ayrinti);
  }
}

console.log('=== 15 GÜNLÜK GRAFİK MOUSE DRAG & GÜN SEÇİMİ v10.8.82 STATİK & MANTIK TESTLERİ ===');

// 1. Statik HTML ve CSS Varlığı
kontrol('CSS: .rs79-scroll user-select none mevcut', html.includes('.rs79-scroll{') && html.includes('user-select:none;-webkit-user-select:none'));
kontrol('CSS: .rs79-scroll.can-drag cursor: grab mevcut', html.includes('.rs79-scroll.can-drag{cursor:grab}'));
kontrol('CSS: .rs79-scroll.is-dragging cursor: grabbing !important mevcut', html.includes('.rs79-scroll.is-dragging') && html.includes('cursor:grabbing!important'));
kontrol('CSS: .chart-drag-active cursor: grabbing !important mevcut', html.includes('.chart-drag-active'));
kontrol('JS: enableChart79DragScroll fonksiyonu tanımlı', html.includes('function enableChart79DragScroll('));
kontrol('JS: renderWeatherChart79 içinde enableChart79DragScroll çağrılıyor', html.includes('enableChart79DragScroll(scrollEl)'));
kontrol('JS: initCardReorder isInteractive içinde .rs79-scroll mevcut', html.includes('.rs79-scroll') && html.includes('isInteractive = target =>'));

// 2. Fonksiyonel Mantık Testi (Simülasyon)
class FakeElement {
  constructor(name) {
    this.name = name;
    this.dataset = {};
    this.classList = {
      _classes: new Set(),
      add: c => this.classList._classes.add(c),
      remove: c => this.classList._classes.delete(c),
      toggle: (c, v) => v ? this.classList._classes.add(c) : this.classList._classes.delete(c),
      contains: c => this.classList._classes.has(c)
    };
    this._listeners = {};
    this.scrollLeft = 0;
    this.scrollWidth = 1020;
    this.clientWidth = 400;
  }
  addEventListener(type, fn, opts) {
    if (!this._listeners[type]) this._listeners[type] = [];
    this._listeners[type].push({ fn, capture: typeof opts === 'boolean' ? opts : !!opts?.capture });
  }
  dispatch(type, event) {
    const list = this._listeners[type] || [];
    // capture first
    for (const l of list.filter(x => x.capture)) {
      l.fn(event);
      if (event._stopped) return;
    }
    // bubble
    for (const l of list.filter(x => !x.capture)) {
      l.fn(event);
      if (event._stopped) return;
    }
  }
  setPointerCapture() {}
  releasePointerCapture() {}
}

class FakeEvent {
  constructor(props) {
    Object.assign(this, props);
    this.defaultPrevented = false;
    this._stopped = false;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stopped = true; }
  stopImmediatePropagation() { this._stopped = true; }
}

// Simülasyon ortamında test
const scrollEl = new FakeElement('scrollEl');

// index.html içindeki enableChart79DragScroll mantığını doğrula
const fnRegex = /function enableChart79DragScroll\([\s\S]*?\n\}/;
const match = html.match(fnRegex);
kontrol('enableChart79DragScroll regex ile ayıklandı', !!match);

const fnCode = match[0];
const fakeBody = {
  classList: {
    _classes: new Set(),
    add: c => fakeBody.classList._classes.add(c),
    remove: c => fakeBody.classList._classes.delete(c),
    contains: c => fakeBody.classList._classes.has(c)
  }
};
const fn = new Function('scrollEl', 'document', `
  const ResizeObserver = undefined;
  ${fnCode};
  enableChart79DragScroll(scrollEl);
`);
fn(scrollEl, { body: fakeBody });

kontrol('scrollEl.dataset.dragScrollReady === "1"', scrollEl.dataset.dragScrollReady === '1');
kontrol('scrollEl.classList.contains("can-drag")', scrollEl.classList.contains('can-drag'));

// Senaryo 1: Tek tıklama (CLICK) — hareket 0 px
let daySelected = false;
scrollEl.dispatch('pointerdown', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 100, clientY: 100, pointerId: 1 }));
scrollEl.dispatch('pointerup', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 100, clientY: 100, pointerId: 1 }));
const clickEvt1 = new FakeEvent({ pointerType: 'mouse' });
scrollEl.dispatch('click', clickEvt1);
kontrol('Senaryo 1: Click engellenmedi (defaultPrevented === false)', !clickEvt1.defaultPrevented);
kontrol('Senaryo 1: Click kabarcıklandı (_stopped === false)', !clickEvt1._stopped);

// Senaryo 2: Küçük fare titreşimi (Jitter Click) — hareket 2 px (< 6 px eşiği)
scrollEl.dispatch('pointerdown', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 100, clientY: 100, pointerId: 1 }));
scrollEl.dispatch('pointermove', new FakeEvent({ pointerType: 'mouse', clientX: 102, clientY: 101, pointerId: 1 }));
kontrol('Senaryo 2: is-dragging eklenmedi (hareket < 6px)', !scrollEl.classList.contains('is-dragging'));
kontrol('Senaryo 2: scrollLeft değişmedi (0)', scrollEl.scrollLeft === 0);
scrollEl.dispatch('pointerup', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 102, clientY: 101, pointerId: 1 }));
const clickEvt2 = new FakeEvent({ pointerType: 'mouse' });
scrollEl.dispatch('click', clickEvt2);
kontrol('Senaryo 2: Jitter click engellenmedi, gün seçilebilir', !clickEvt2.defaultPrevented && !clickEvt2._stopped);

// Senaryo 3: Sürükleme (DRAG) — hareket 50 px (>= 6 px eşiği)
scrollEl.scrollLeft = 0;
scrollEl.dispatch('pointerdown', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 200, clientY: 100, pointerId: 1 }));
scrollEl.dispatch('pointermove', new FakeEvent({ pointerType: 'mouse', clientX: 150, clientY: 100, pointerId: 1 }));
kontrol('Senaryo 3: is-dragging eklendi', scrollEl.classList.contains('is-dragging'));
kontrol('Senaryo 3: scrollLeft 50 px kaydırıldı', scrollEl.scrollLeft === 50);
scrollEl.dispatch('pointerup', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 150, clientY: 100, pointerId: 1 }));
kontrol('Senaryo 3: pointerup sonrası is-dragging temizlendi', !scrollEl.classList.contains('is-dragging'));

// Sürükleme bitişinde tarayıcının gönderdiği sentetik click
const clickEvt3 = new FakeEvent({ pointerType: 'mouse' });
scrollEl.dispatch('click', clickEvt3);
kontrol('Senaryo 3: Sürükleme sonrası click engellendi (defaultPrevented === true)', clickEvt3.defaultPrevented);
kontrol('Senaryo 3: Sürükleme sonrası click durduruldu (_stopped === true)', clickEvt3._stopped);

// Senaryo 4: Sürüklemeden hemen sonra başka bir güne tıklama
// Yeni tıklama taze hareket (0 px)
scrollEl.dispatch('pointerdown', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 300, clientY: 100, pointerId: 2 }));
scrollEl.dispatch('pointerup', new FakeEvent({ pointerType: 'mouse', button: 0, clientX: 300, clientY: 100, pointerId: 2 }));
const clickEvt4 = new FakeEvent({ pointerType: 'mouse' });
scrollEl.dispatch('click', clickEvt4);
kontrol('Senaryo 4: Sürükleme sonrası yeni gün tıklaması başarıyla çalışır', !clickEvt4.defaultPrevented && !clickEvt4._stopped);

// Senaryo 5: Dokunmatik (Touch) cihaz yalıtımı — pointerType === 'touch'
scrollEl.dispatch('pointerdown', new FakeEvent({ pointerType: 'touch', button: 0, clientX: 100, clientY: 100, pointerId: 3 }));
scrollEl.dispatch('pointermove', new FakeEvent({ pointerType: 'touch', clientX: 50, clientY: 100, pointerId: 3 }));
kontrol('Senaryo 5: Dokunmatikte is-dragging ASLA eklenmez (yerel touch korunur)', !scrollEl.classList.contains('is-dragging'));

// Senaryo 6: Sağ fare veya orta fare tuşu yalıtımı
scrollEl.dispatch('pointerdown', new FakeEvent({ pointerType: 'mouse', button: 1, clientX: 100, clientY: 100, pointerId: 4 })); // orta tuş
scrollEl.dispatch('pointermove', new FakeEvent({ pointerType: 'mouse', clientX: 50, clientY: 100, pointerId: 4 }));
kontrol('Senaryo 6: Orta tuşta sürükleme mantığı devreye girmez (doğal orta tuş scroll korunur)', !scrollEl.classList.contains('is-dragging'));

console.log(`\nSONUÇ: ${gecen} GEÇEN, ${kalan} KALAN.`);
if (kalan > 0) process.exit(1);
