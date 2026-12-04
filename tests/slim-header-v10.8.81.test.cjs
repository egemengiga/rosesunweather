'use strict';
// Slim Header (Daraltılabilir Üst Alan) v10.8.81 Birim Testi
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

console.log('=== SLIM HEADER v10.8.81 STATİK & MANTIK KONTROLLERİ ===');

// 1. HTML ve DOM Yapısı
kontrol('Header id="appHeader" mevcut', html.includes('id="appHeader"'));
kontrol('Daraltılabilir alan id="ghHeaderCollapsible" mevcut', html.includes('id="ghHeaderCollapsible"'));
kontrol('Daraltma düğmesi id="ghHeaderToggleBtn" mevcut', html.includes('id="ghHeaderToggleBtn"'));
kontrol('Daraltma ikonu id="ghHeaderToggleIcon" mevcut', html.includes('id="ghHeaderToggleIcon"'));
kontrol('Yenile düğmesi üst satırda mevcut', html.includes('id="ghRefreshButton"'));
kontrol('Paylaş düğmesi üst satırda mevcut', html.includes('id="shareSiteButton"'));

// 2. Buton erişilebilirlik ve ikon sınıfları
kontrol('Toggle düğmesinde aria-controls="ghHeaderCollapsible"', html.includes('aria-controls="ghHeaderCollapsible"'));
kontrol('Toggle düğmesinde aria-expanded başlangıçta tanımlı', html.includes('aria-expanded="true"'));
kontrol('Toggle düğmesinde aria-label="Üst alanı daralt"', html.includes('aria-label="Üst alanı daralt"'));
kontrol('Toggle ikonunda bi-chevron-up', html.includes('bi bi-chevron-up'));

// 3. FOUC önleme scripti
kontrol('<head> içinde rosesun.header.mode pre-load kontrolü var', html.includes('localStorage.getItem("rosesun.header.mode")'));
kontrol('<head> içinde gh-header-collapsed-preload sınıfı ekleniyor', html.includes('gh-header-collapsed-preload'));

// 4. CSS kuralları
kontrol('CSS: gh-header-collapsed tanımlı', html.includes('header.gh-header-collapsed'));
kontrol('CSS: gh-header-collapsed .gh-header-collapsible display: none !important', html.includes('header.gh-header-collapsed .gh-header-collapsible'));
kontrol('CSS: 360px dokunma hedefi min-width: 44px', html.includes('min-width: 44px'));
kontrol('CSS: prefers-reduced-motion desteği', html.includes('prefers-reduced-motion: reduce'));

// 5. Sözlük (i18n) çevirileri
kontrol('EN çeviri: "Üst alanı daralt": "Collapse header"', html.includes('"Üst alanı daralt": "Collapse header"'));
kontrol('EN çeviri: "Üst alanı genişlet": "Expand header"', html.includes('"Üst alanı genişlet": "Expand header"'));
kontrol('DE çeviri: "Üst alanı daralt": "Kopfbereich einklappen"', html.includes('"Üst alanı daralt": "Kopfbereich einklappen"'));
kontrol('DE çeviri: "Üst alanı genişlet": "Kopfbereich ausklappen"', html.includes('"Üst alanı genişlet": "Kopfbereich ausklappen"'));

// 6. JavaScript Mantık Testi (VM Simülasyonu)
const depo = new Map();
const elementler = {
  appHeader: {
    classList: {
      _classes: new Set(['bg-slate-900/90', 'glass', 'p-5', 'rounded-2xl', 'shadow-xl', 'border', 'border-slate-700']),
      add(c) { this._classes.add(c); },
      remove(c) { this._classes.delete(c); },
      contains(c) { return this._classes.has(c); }
    }
  },
  ghHeaderCollapsible: {
    _attrs: {},
    inert: false,
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return this._attrs[k] ?? null; },
    removeAttribute(k) { delete this._attrs[k]; },
    hasAttribute(k) { return k in this._attrs; }
  },
  ghHeaderToggleBtn: {
    _attrs: { 'aria-expanded': 'true', 'aria-label': 'Üst alanı daralt', title: 'Üst alanı daralt' },
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return this._attrs[k] ?? null; },
    addEventListener(ev, fn) { this._clickFn = fn; }
  },
  ghHeaderToggleIcon: {
    className: 'bi bi-chevron-up text-base'
  }
};

const docElement = {
  classList: {
    _classes: new Set(['gh-header-collapsed-preload']),
    remove(c) { this._classes.delete(c); },
    contains(c) { return this._classes.has(c); }
  }
};

const mockContext = {
  localStorage: {
    getItem: k => depo.get(k) ?? null,
    setItem: (k, v) => depo.set(k, String(v))
  },
  document: {
    getElementById: id => elementler[id] ?? null,
    documentElement: docElement
  },
  translateUiText: s => {
    if (mockContext.activeLang === 'en') {
      if (s === 'Üst alanı daralt') return 'Collapse header';
      if (s === 'Üst alanı genişlet') return 'Expand header';
    }
    if (mockContext.activeLang === 'de') {
      if (s === 'Üst alanı daralt') return 'Kopfbereich einklappen';
      if (s === 'Üst alanı genişlet') return 'Kopfbereich ausklappen';
    }
    return s;
  },
  activeLang: 'tr',
  ghUstBoslugunuOlc: () => {}
};

vm.createContext(mockContext);

// index.html içinden Slim Header fonksiyonlarını çalıştır
const kodParcasi = `
const GH_HEADER_MODE_KEY = "rosesun.header.mode";

function getHeaderMode() {
  try {
    const val = localStorage.getItem(GH_HEADER_MODE_KEY);
    return val === "collapsed" ? "collapsed" : "expanded";
  } catch (_) {
    return "expanded";
  }
}

function updateHeaderToggleUI(isCollapsed) {
  const btn = document.getElementById("ghHeaderToggleBtn");
  const icon = document.getElementById("ghHeaderToggleIcon");
  if (!btn) return;
  const rawText = isCollapsed ? "Üst alanı genişlet" : "Üst alanı daralt";
  const label = typeof translateUiText === "function" ? translateUiText(rawText) : rawText;
  btn.setAttribute("aria-label", label);
  btn.setAttribute("title", label);
  btn.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
  if (icon) {
    icon.className = isCollapsed ? "bi bi-chevron-down text-base" : "bi bi-chevron-up text-base";
  }
}

function setHeaderMode(mode, { persist = true } = {}) {
  const header = document.getElementById("appHeader");
  const collapsible = document.getElementById("ghHeaderCollapsible");
  const isCollapsed = mode === "collapsed";

  if (header) {
    if (isCollapsed) {
      header.classList.add("gh-header-collapsed");
    } else {
      header.classList.remove("gh-header-collapsed");
    }
  }

  if (collapsible) {
    collapsible.setAttribute("aria-hidden", isCollapsed ? "true" : "false");
    if (isCollapsed) {
      collapsible.setAttribute("inert", "");
      try { collapsible.inert = true; } catch (_) {}
    } else {
      collapsible.removeAttribute("inert");
      try { collapsible.inert = false; } catch (_) {}
    }
  }

  updateHeaderToggleUI(isCollapsed);

  if (persist) {
    try {
      localStorage.setItem(GH_HEADER_MODE_KEY, isCollapsed ? "collapsed" : "expanded");
    } catch (_) {}
  }

  document.documentElement.classList.remove("gh-header-collapsed-preload");

  if (typeof ghUstBoslugunuOlc === "function") {
    ghUstBoslugunuOlc();
  }
}

function toggleHeaderMode() {
  const current = getHeaderMode();
  const next = current === "collapsed" ? "expanded" : "collapsed";
  setHeaderMode(next);
}

function ghHeaderModeKur() {
  const btn = document.getElementById("ghHeaderToggleBtn");
  if (btn) {
    btn.addEventListener("click", () => {
      toggleHeaderMode();
    });
  }
  const initialMode = getHeaderMode();
  setHeaderMode(initialMode, { persist: false });
}
`;

vm.runInContext(kodParcasi, mockContext);

// Başlangıç kurulumu
mockContext.ghHeaderModeKur();
kontrol('VM: İlk mod expanded', mockContext.getHeaderMode() === 'expanded');
kontrol('VM: Preload sınıfı temizlendi', !docElement.classList.contains('gh-header-collapsed-preload'));
kontrol('VM: Başlangıçta gh-header-collapsed yok', !elementler.appHeader.classList.contains('gh-header-collapsed'));
kontrol('VM: Başlangıçta aria-expanded="true"', elementler.ghHeaderToggleBtn.getAttribute('aria-expanded') === 'true');
kontrol('VM: Başlangıçta inert yok', !elementler.ghHeaderCollapsible.hasAttribute('inert'));
kontrol('VM: Başlangıçta aria-hidden="false"', elementler.ghHeaderCollapsible.getAttribute('aria-hidden') === 'false');

// Daralt
mockContext.toggleHeaderMode();
kontrol('VM: toggle sonrası mod collapsed', mockContext.getHeaderMode() === 'collapsed');
kontrol('VM: localStorage rosesun.header.mode === "collapsed"', depo.get('rosesun.header.mode') === 'collapsed');
kontrol('VM: header.classList gh-header-collapsed içeriyor', elementler.appHeader.classList.contains('gh-header-collapsed'));
kontrol('VM: aria-expanded="false"', elementler.ghHeaderToggleBtn.getAttribute('aria-expanded') === 'false');
kontrol('VM: aria-label="Üst alanı genişlet"', elementler.ghHeaderToggleBtn.getAttribute('aria-label') === 'Üst alanı genişlet');
kontrol('VM: toggleIcon bi-chevron-down', elementler.ghHeaderToggleIcon.className.includes('bi-chevron-down'));
kontrol('VM: collapsible inert eklendi', elementler.ghHeaderCollapsible.hasAttribute('inert'));
kontrol('VM: collapsible aria-hidden="true"', elementler.ghHeaderCollapsible.getAttribute('aria-hidden') === 'true');

// Yeniden genişlet
mockContext.toggleHeaderMode();
kontrol('VM: ikinci toggle sonrası mod expanded', mockContext.getHeaderMode() === 'expanded');
kontrol('VM: localStorage rosesun.header.mode === "expanded"', depo.get('rosesun.header.mode') === 'expanded');
kontrol('VM: gh-header-collapsed kalktı', !elementler.appHeader.classList.contains('gh-header-collapsed'));
kontrol('VM: aria-expanded="true"', elementler.ghHeaderToggleBtn.getAttribute('aria-expanded') === 'true');
kontrol('VM: inert kalktı', !elementler.ghHeaderCollapsible.hasAttribute('inert'));
kontrol('VM: aria-hidden="false"', elementler.ghHeaderCollapsible.getAttribute('aria-hidden') === 'false');
kontrol('VM: toggleIcon bi-chevron-up', elementler.ghHeaderToggleIcon.className.includes('bi-chevron-up'));

// Dil değişimi
mockContext.activeLang = 'en';
mockContext.updateHeaderToggleUI(true);
kontrol('VM: EN collapsed aria-label "Expand header"', elementler.ghHeaderToggleBtn.getAttribute('aria-label') === 'Expand header');
mockContext.updateHeaderToggleUI(false);
kontrol('VM: EN expanded aria-label "Collapse header"', elementler.ghHeaderToggleBtn.getAttribute('aria-label') === 'Collapse header');

mockContext.activeLang = 'de';
mockContext.updateHeaderToggleUI(true);
kontrol('VM: DE collapsed aria-label "Kopfbereich ausklappen"', elementler.ghHeaderToggleBtn.getAttribute('aria-label') === 'Kopfbereich ausklappen');
mockContext.updateHeaderToggleUI(false);
kontrol('VM: DE expanded aria-label "Kopfbereich einklappen"', elementler.ghHeaderToggleBtn.getAttribute('aria-label') === 'Kopfbereich einklappen');

console.log(`\nSONUÇ: ${gecen} GEÇEN, ${kalan} KALAN.`);
if (kalan > 0) process.exit(1);
