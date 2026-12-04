'use strict';
const {extractFunction}=require('./source-functions.cjs');
// Historical UI releases froze whole modules. v92 changes only these time
// validation functions; bugavi-v10.8.92 exercises them in both directions.
// Everything else remains under the original byte comparison.
function withoutReviewedTimeGates(source,file) {
  // v10.8.94: reality-cloud.js içindeki iki fonksiyon YALNIZ metin üretir (gökyüzü sınıf
  // etiketi ve Meraklısına kalibrasyon açıklaması); Rusça dalları eklendi. Fizik/karar
  // algoritmaları bu fonksiyonların dışında olduğu için bayt karşılaştırması sürer.
  // v10.9.36: three point readers reject physically impossible negative rain
  // fill values; the common sampler labels all-nodata UNKNOWN. Positive/zero
  // transport cases and negative sentinels are executable in rainviewer-v36.
  // All remaining engine functions and constants stay byte-frozen.
  const gates={'reality-cloud.js':['buildCloudMaskObservation','cloudBandLabel','formatCloudCalibrationReason'], 'reality-precip.js':['tazelikUygula','noktaH40b','noktaEccc','noktaDwd','uzamsalTara'], 'reality-lightning.js':['parseZamanDamgasi','gozlemiCoz']};
  let text=String(source).replace(/^  /gm,'');
  // v61 AMeDAS only: the source-type normalization is tested on WET and DRY.
  if(file==='reality-precip.js'){
    const amedas=extractFunction(text,'okuAmedas');
    text=text.replace(amedas,amedas.replaceAll('tur: "ground"','tur: "yer"'));
  }
  for(const name of gates[file]||[])text=text.replace(extractFunction(text,name),'');
  // v10.9.20: applyObservationToCurrent içine eklenen TEK incelenmiş dal (ışınım açık iddiası
  // bulutlu modellere karşı sınırlı karar; kilidi tests/isinim-acik-sinirli-v10.9.20.test.cjs,
  // dal dışı her girdide v10.9.19 ile birebir). Fonksiyonun geri kalanı bayt bayt korunur.
  if(file==='reality-cloud.js'){
    const bas=text.indexOf('/* v10.9.20 — ISINIM YOLUNDA ACIK IDDIASI');
    if(bas>=0){
      const son=text.indexOf('if (conflict.severe && conflict.reason === "delayed-clear-mask-vs-cloudier-model-context") {\n',bas);
      if(son<0)throw new Error('v10.9.20 ışınım dalının bitiş çapası bulunamadı');
      text=text.slice(0,text.lastIndexOf('\n',bas)+1)+text.slice(text.lastIndexOf('\n',son)+1);
    }
  }
  return text;
}
module.exports={withoutReviewedTimeGates};
