'use strict';
function templateAtla(kaynak, i) {
  for (; i < kaynak.length; i++) {
    if (kaynak[i] === '\\') { i++; continue; }
    if (kaynak[i] === '`') return i;
    if (kaynak[i] === '$' && kaynak[i + 1] === '{') {
      let d = 1;
      i += 2;
      for (; i < kaynak.length && d > 0; i++) {
        const c = kaynak[i];
        if (c === '`') { i = templateAtla(kaynak, i + 1); continue; }
        if (c === '"' || c === "'") {
          for (i++; i < kaynak.length && kaynak[i] !== c; i++) if (kaynak[i] === '\\') i++;
          continue;
        }
        if (c === '{') d++;
        if (c === '}') d--;
      }
      i--;
    }
  }
  return i;
}

function fonksiyonCikar(kaynak, ad) {
  const re = new RegExp('(^|\\n)(async\\s+)?function\\s+' + ad + '\\s*\\(');
  const m = re.exec(kaynak);
  if (!m) throw new Error('fonksiyon bulunamadi: ' + ad);
  const bas = m.index + m[1].length;
  let paren = kaynak.indexOf('(', bas);
  let parenD = 0;
  let govdeBas = -1;
  for (let i = paren; i < kaynak.length; i++) {
    if (kaynak[i] === '(') parenD++;
    else if (kaynak[i] === ')') {
      parenD--;
      if (parenD === 0) { govdeBas = kaynak.indexOf('{', i); break; }
    }
  }
  let d = 0;
  for (let i = govdeBas; i < kaynak.length; i++) {
    const c = kaynak[i], n = kaynak[i + 1];
    if (c === '/' && n === '/') { i = kaynak.indexOf('\n', i); continue; }
    if (c === '/' && n === '*') { i = kaynak.indexOf('*/', i + 2) + 1; continue; }
    if (c === '"' || c === "'") {
      for (i++; i < kaynak.length && kaynak[i] !== c; i++) if (kaynak[i] === '\\') i++;
      continue;
    }
    if (c === '`') { i = templateAtla(kaynak, i + 1); continue; }
    if (c === '{') d++;
    if (c === '}') { d--; if (d === 0) return kaynak.slice(bas, i + 1); }
  }
  throw new Error('fonksiyon kapanmadi: ' + ad);
}


module.exports = { extractFunction: fonksiyonCikar };
