/* Bagimliliksiz PNG cozucu (yalniz analiz). Renk tipleri 0/2/3/4/6, 8 bit,
 * interlace yok. Ciktiyi tarayicinin getImageData'si gibi RGBA dizisi verir. */
'use strict';
const zlib = require('node:zlib');

function pngCoz(buf) {
  const sig = '89504e470d0a1a0a';
  if (buf.subarray(0, 8).toString('hex') !== sig) throw Error('PNG degil');
  let o = 8, w, h, derinlik, tip, interlace, plte = null, trns = null;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o); const ad = buf.toString('ascii', o + 4, o + 8);
    const d = buf.subarray(o + 8, o + 8 + len);
    if (ad === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); derinlik = d[8]; tip = d[9]; interlace = d[12]; }
    else if (ad === 'PLTE') plte = d;
    else if (ad === 'tRNS') trns = d;
    else if (ad === 'IDAT') idat.push(d);
    else if (ad === 'IEND') break;
    o += 12 + len;
  }
  if (derinlik !== 8 || interlace) throw Error(`desteklenmeyen PNG (derinlik ${derinlik}, interlace ${interlace})`);
  const kanal = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[tip];
  const ham = zlib.inflateSync(Buffer.concat(idat));
  const satir = w * kanal;
  const out = new Uint8Array(w * h * kanal);
  let onceki = new Uint8Array(satir);
  for (let y = 0; y < h; y++) {
    const f = ham[y * (satir + 1)];
    const s = ham.subarray(y * (satir + 1) + 1, (y + 1) * (satir + 1));
    const r = new Uint8Array(satir);
    for (let i = 0; i < satir; i++) {
      const a = i >= kanal ? r[i - kanal] : 0, b = onceki[i], c = i >= kanal ? onceki[i - kanal] : 0;
      let p;
      if (f === 0) p = 0; else if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); p = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c); }
      r[i] = (s[i] + p) & 255;
    }
    out.set(r, y * satir); onceki = r;
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let R, G, B, A = 255;
    if (tip === 3) { const k = out[i]; R = plte[k * 3]; G = plte[k * 3 + 1]; B = plte[k * 3 + 2]; if (trns && k < trns.length) A = trns[k]; }
    else if (tip === 0) { R = G = B = out[i]; }
    else if (tip === 4) { R = G = B = out[i * 2]; A = out[i * 2 + 1]; }
    else if (tip === 2) { R = out[i * 3]; G = out[i * 3 + 1]; B = out[i * 3 + 2]; }
    else { R = out[i * 4]; G = out[i * 4 + 1]; B = out[i * 4 + 2]; A = out[i * 4 + 3]; }
    rgba[i * 4] = R; rgba[i * 4 + 1] = G; rgba[i * 4 + 2] = B; rgba[i * 4 + 3] = A;
  }
  return { width: w, height: h, data: rgba };
}
module.exports = { pngCoz };
