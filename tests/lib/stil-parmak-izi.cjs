/*
 * STİL PARMAK İZİ (tarayıcı içi ifade) — v10.8.45
 *
 * Amaç: "yeni CSS koyu temayı yanlışlıkla değiştirmesin" iddiasını ÖLÇMEK.
 * Aynı veriyle açılan iki sürümün (eski / yeni) her görünür öğesi için
 * hesaplanmış renk, zemin, kenar, gölge ve opaklık değerleri toplanır;
 * karşılaştırma testte yapılır.
 *
 * Anahtar: öğenin ata zinciri (etiket#id.sınıf1.sınıf2, en fazla 6 kat) +
 * aynı anahtarlı kardeşler arasındaki sırası. İndeks yerine sınıf zinciri
 * kullanılır ki yeni eklenen öğeler (görünüm seçicisi, yenilik kartı) eski
 * öğelerin anahtarını kaydırmasın. `haric` seçicilerinin içi atlanır.
 * Değerin sonunda öğenin metni de taşınır (##METIN##): iki koşu arasında
 * VERİ değiştiyse (saat sınırında senaryo sıcaklığı, metrik tonu) fark
 * stil gerilemesi sayılmaz; karşılaştıran taraf metni farklı öğeyi atlar.
 */
'use strict';

function stilFarklari(eski, yeni) {
  const ortak = Object.keys(eski).filter(k => k in yeni);
  const ayir = v => { const i = v.indexOf(' ##METIN## '); return i < 0 ? [v, ''] : [v.slice(0, i), v.slice(i + 11)]; };
  const farkli = [], veriFarki = [];
  for (const k of ortak) {
    const [se, me] = ayir(eski[k]); const [sy, my] = ayir(yeni[k]);
    if (se === sy) continue;
    (me === my ? farkli : veriFarki).push(k);
  }
  return { ortak, farkli, veriFarki };
}

function parmakIziIfadesi(haric = []) {
  return `(() => {
    const HARIC = ${JSON.stringify(haric)};
    const ad = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') +
      (e.classList.length ? '.' + [...e.classList].filter(c => !/^gh-(gorunur|acik|yenileniyor|yenilendi)$|^is-active$/.test(c)).sort().join('.') : '');
    const sayac = new Map();
    const iz = {};
    for (const el of document.body.querySelectorAll('*')) {
      if (HARIC.some(h => el.closest(h))) continue;
      if (el.closest('script,style,noscript,.leaflet-container')) continue;
      const zincir = [];
      for (let e = el; e && e !== document.body && zincir.length < 6; e = e.parentElement) zincir.unshift(ad(e));
      const anahtar = zincir.join('>');
      const n = (sayac.get(anahtar) || 0) + 1;
      sayac.set(anahtar, n);
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      iz[anahtar + '#' + n] = [cs.color, cs.backgroundColor, cs.backgroundImage.slice(0, 160), cs.borderTopColor,
        cs.borderBottomColor, cs.boxShadow.slice(0, 120), cs.opacity, cs.webkitTextFillColor, cs.textShadow.slice(0, 80)].join(' | ') +
        ' ##METIN## ' + (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    return iz;
  })()`;
}

module.exports = { parmakIziIfadesi, stilFarklari };
