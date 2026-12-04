/*
 * WCAG KONTRAST DENETÇİSİ (tarayıcı içinde çalışan ifade üretir)
 *
 * v10.8.45 (açık tema): "renkleri otomatik kontrast testinden geçir".
 * Görünür her metin öğesi ve her ikon (i.bi) için ön plan rengini, gerçek
 * zemine karşı WCAG 2.x göreli parlaklık oranıyla ölçer.
 *
 * Zemin nasıl bulunur: öğeden köke kadar her atanın background-color'ı ve
 * background-image içindeki gradyan renkleri toplanır; yarı saydam katmanlar
 * sayfa zemininden başlayarak alfa ile üst üste bindirilir. Gradyan zeminde
 * EN KÖTÜ durak kullanılır (metin gradyanın en açık yerine denk gelebilir).
 * Metin rengi yarı saydamsa ve atalarda opacity varsa, bunlar da zeminle
 * karıştırılır. `-webkit-background-clip: text` (gradyan yazı) için yazının
 * kendi gradyan durakları ayrı ayrı sınanır.
 *
 * Eşik: normal metin 4,5:1; büyük metin (>= 24px veya >= 18,66px ve kalın)
 * 3:1; ikon (metin dışı bileşen) 3:1.
 *
 * Bilinçli sınırlar: görünmez (display/visibility/opacity 0), 1px'lik
 * sr-only, boş ve yalnız emoji/sembol içeren öğeler atlanır. Arka plan
 * resmi olarak URL (harita karosu, görüntü) varsa öğe "ölçülemez" sayılır ve
 * ayrı listelenir — sessizce geçti sayılmaz.
 */
'use strict';

const DENETIM_IFADESI = String.raw`(() => {
  const ayr = (s) => {
    const m = String(s || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const renkler = (s) => (String(s || '').match(/rgba?\([^)]+\)/g) || []).map(ayr).filter(Boolean);
  const karistir = (ust, alt) => {
    const a = ust.a;
    return { r: ust.r * a + alt.r * (1 - a), g: ust.g * a + alt.g * (1 - a), b: ust.b * a + alt.b * (1 - a), a: 1 };
  };
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const L = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const oran = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const gorunur = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const sayfaZemini = () => {
    const b = ayr(getComputedStyle(document.body).backgroundColor);
    const h = ayr(getComputedStyle(document.documentElement).backgroundColor);
    if (b && b.a > 0) return b.a < 1 ? karistir(b, h && h.a ? h : { r: 255, g: 255, b: 255, a: 1 }) : b;
    return h && h.a > 0 ? h : { r: 255, g: 255, b: 255, a: 1 };
  };
  // Zemin adaylari: en kotu gradyan duragi ayri ayri denenir.
  const zeminAdaylari = (el) => {
    const katman = [];
    let olculemez = false;
    let opaklik = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      opaklik *= Number(cs.opacity) || 1;
      const bi = cs.backgroundImage;
      const clipText = (cs.webkitBackgroundClip || cs.backgroundClip) === 'text';
      if (bi && bi !== 'none' && !clipText) {
        if (/url\(/.test(bi)) olculemez = true;
        const g = renkler(bi);
        if (g.length) katman.push({ gradyan: g });
      }
      const bg = ayr(cs.backgroundColor);
      if (bg && bg.a > 0) katman.push({ renk: bg });
      if (bg && bg.a >= 1 && !(bi && bi !== 'none' && !clipText)) break;
    }
    const taban = sayfaZemini();
    // Kokten yaprağa bindir; gradyan katmaninda her durak ayri aday uretir.
    let adaylar = [taban];
    for (let i = katman.length - 1; i >= 0; i--) {
      const k = katman[i];
      if (k.renk) adaylar = adaylar.map((a) => (k.renk.a >= 1 ? k.renk : karistir(k.renk, a)));
      else {
        const yeni = [];
        for (const a of adaylar) for (const d of k.gradyan) yeni.push(d.a >= 1 ? d : karistir(d, a));
        adaylar = yeni.slice(0, 24);
      }
    }
    return { adaylar, olculemez, opaklik };
  };
  const yol = (el) => {
    const p = [];
    for (let e = el; e && e.nodeType === 1 && p.length < 4; e = e.parentElement) {
      p.unshift(e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : ''));
      if (e.id) break;
    }
    return p.join(' > ');
  };
  const sonuc = { olculen: 0, ihlal: [], olculemez: [], devredisiMuaf: 0 };
  const olc = (el, metin, ikon) => {
    // WCAG 1.4.3 excludes inactive controls, not active low-contrast controls.
    // Native :disabled also handles descendants of disabled fieldsets.
    if (el.closest('button:disabled,input:disabled,select:disabled,textarea:disabled')) {
      sonuc.devredisiMuaf++; return;
    }
    const cs = getComputedStyle(el);
    const { adaylar, olculemez, opaklik } = zeminAdaylari(el);
    if (olculemez) { sonuc.olculemez.push({ yol: yol(el), metin }); return; }
    let onRenkler;
    const clipText = (cs.webkitBackgroundClip || cs.backgroundClip) === 'text' && cs.backgroundImage !== 'none'
      && /transparent|rgba\(0, 0, 0, 0\)/.test(cs.webkitTextFillColor || '');
    if (clipText) onRenkler = renkler(cs.backgroundImage);
    else onRenkler = [ayr(cs.webkitTextFillColor && !/rgba\(0, 0, 0, 0\)/.test(cs.webkitTextFillColor) ? cs.webkitTextFillColor : cs.color)];
    const px = parseFloat(cs.fontSize) || 16;
    const kalin = Number(cs.fontWeight) >= 700;
    const buyuk = px >= 24 || (px >= 18.66 && kalin);
    const esik = ikon ? 3 : (buyuk ? 3 : 4.5);
    let enKotu = Infinity, detay = null;
    for (const z of adaylar) for (const on0 of onRenkler) {
      if (!on0) continue;
      const on = karistir({ ...on0, a: (on0.a ?? 1) * opaklik }, z);
      const o = oran(on, z);
      if (o < enKotu) { enKotu = o; detay = { on: on0, zemin: z }; }
    }
    sonuc.olculen++;
    if (enKotu < esik) {
      const r = (c) => c ? 'rgb(' + [c.r, c.g, c.b].map(Math.round).join(',') + ')' : '?';
      sonuc.ihlal.push({ oran: Math.round(enKotu * 100) / 100, esik, yol: yol(el), metin: metin.slice(0, 60),
        on: r(detay && detay.on), zemin: r(detay && detay.zemin), px, ikon: !!ikon });
    }
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('script,style,noscript,svg,.leaflet-container')) continue;
    if (el.tagName === 'I' && /(^|\s)bi(\s|$|-)/.test(el.className)) {
      if (gorunur(el)) olc(el, '[ikon ' + (String(el.className).match(/bi-[\w-]+/) || [''])[0] + ']', true);
      continue;
    }
    let metin = '';
    for (const n of el.childNodes) if (n.nodeType === 3) metin += n.nodeValue;
    metin = metin.replace(/\s+/g, ' ').trim();
    if (el.tagName === 'INPUT' && el.value) metin = el.value;
    if (el.tagName === 'SELECT') metin = el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : '';
    if (!metin || !/[A-Za-z0-9ÇĞİÖŞÜçğıöşüÄäß%°]/.test(metin)) continue;
    if (!gorunur(el)) continue;
    olc(el, metin, false);
  }
  return sonuc;
})()`;

module.exports = { DENETIM_IFADESI };
