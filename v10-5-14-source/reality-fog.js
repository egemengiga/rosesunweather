/*
 * reality-fog.js — Sis ve Görüş Gerçeklik Katmanı (v10.8.23)
 *
 * NEDEN VAR
 *
 * `visibility` alanı 4 modelin saatlik isteğinde ZATEN çekiliyordu ve ekranda
 * yalnız "Meraklısına" panelinde çıplak bir sayı olarak (`${visibility} km`)
 * gösteriliyordu. Yani veri elimizdeydi ama hiçbir karara, hiçbir uyarıya
 * bağlanmamıştı. Sis, kullanıcının gerçekten YAŞADIĞI bir olaydır: yola
 * çıkacaksa bilmesi gerekir. Bu modül o boşluğu kapatır.
 *
 * TASARIM İLKELERİ
 *
 * 1) GÖRÜŞ DÜŞÜKLÜĞÜNÜN SEBEBİ SORULUR.
 *    Görüşü düşüren tek şey sis değildir: sağanak, kar, toz ve duman da düşürür.
 *    Yağış varken düşük görüşü "sis" diye sunmak yanlış bilgidir. Modül bu yüzden
 *    `sinif` ile birlikte `sebep` döndürür ve yağış/kar varken sis iddiasını
 *    düşürür.
 *
 * 2) ÖLÇÜM YOKSA TÜRETİLEN DEĞER "TAHMİN" DİYE ETİKETLENİR.
 *    Open-Meteo `visibility` alanı bir MODEL TEŞHİSİDİR, yer ölçümü değildir;
 *    üstelik ECMWF'te tamamen `null` döner (18.09.2026 ölçümü: ecmwf_ifs025
 *    0/24 dolu, best_match·gfs·icon 24/24 dolu). Görüş yokken modül çiy noktası
 *    açıklığı + bağıl nem + rüzgârdan TÜRETİR, ama sonucu `dayanak: "turetilmis"`
 *    diye işaretler. Çağıran taraf bunu ölçüm gibi sunamaz.
 *    Bu, v10.8.18'de geri alınan "modelden fiziksel kanıt imal etme" hatasının
 *    tekrarlanmaması içindir: türetilen değer gösterilebilir, ama ne olduğu
 *    saklanmaz.
 *
 * 3) "VERİ YOK" İLE "SİS YOK" AYRI ALANLARDIR.
 *    reality-precip.js ve reality-lightning.js ile aynı sözleşme:
 *    `gecerli: false` kaynak konuşamadı demektir; `gecerli: true, sinif: "YOK"`
 *    baktık ve temiz demektir.
 *
 * EŞİKLER — WMO görüş sınıfları (uydurulmadı, standart)
 *    < 50 m    : çok yoğun sis (ulaşım durur)
 *    < 200 m   : yoğun sis
 *    < 1000 m  : sis (WMO tanımı: görüş 1 km altı)
 *    1-5 km    : pus (nem >= %80) / is-duman (nem < %80)
 *    >= 5 km   : açık
 *
 * TÜRETME EŞİKLERİ — radyasyon sisi klasik koşulu
 *    Çiy noktası açıklığı (T - Td) sıfıra yaklaşırken hava doyar; rüzgâr zayıfken
 *    karışım olmadığı için yoğuşma yerde kalır. Literatürdeki pratik eşikler:
 *      açıklık <= 0,4 °C + nem >= %97 + rüzgâr <= 8 km/sa  -> sis olası (güçlü)
 *      açıklık <= 1,0 °C + nem >= %93 + rüzgâr <= 12 km/sa -> sis riski (orta)
 *    Rüzgâr 20 km/sa üstündeyse radyasyon sisi dağılır; modül bu durumda
 *    türetilmiş sis iddiasını üretmez.
 */

(function (global) {
  "use strict";

  var GORUS_ESIK = {
    cokYogun: 50,
    yogun: 200,
    sis: 1000,
    pus: 5000
  };

  var NEM_PUS_ESIGI = 80;

  var TURETME = {
    guclu: { aciklik: 0.4, nem: 97, ruzgar: 8 },
    orta: { aciklik: 1.0, nem: 93, ruzgar: 12 },
    ruzgarTavani: 20
  };

  /* Yağış görüşü düşürür ama sis değildir. Bu eşik "çiseleme üstü" demektir. */
  var YAGIS_SIS_BASTIRMA_MM = 0.3;

  /*
   * İSTASYON KODU ile MODEL KODU AYRI KÜMELERDİR (19.09.2026, Claude Opus 5).
   * İstasyon hava kodu üreticisi 143/248/260 kodlarını verir, Open-Meteo WMO kodu
   * verir (45/48). Önceki sürüm istasyon kodu yoksa MODEL kodunu istasyon kodu
   * yerine koyuyor ve sonuca `dayanak: "olcum"` yazıyordu — çağıran açıkça
   * "model" dese bile. Ekranda "Meteoroloji istasyonu sis gözlemi bildirdi"
   * cümlesi, arkasında hiçbir istasyon verisi yokken kuruluyordu (v10.8.18
   * dersinin aynısı: modelden gözlem imal edilmez).
   * 143 (Mist) PUS'tur: WMO tanımında pus görüşü 1 km ve üstüdür, sis değildir.
   */
  var ISTASYON_SIS_KODLARI = [248, 260];
  var ISTASYON_PUS_KODLARI = [143];
  var MODEL_SIS_KODLARI = [45, 48];

  function kumedeMi(kume, kod) {
    return kod !== null && kume.indexOf(kod) >= 0;
  }

  function sayi(deger) {
    if (deger === null || deger === undefined || deger === "") return null;
    if (typeof deger === "boolean") return null;
    if (Array.isArray(deger)) return null;
    var n = Number(deger);
    return Number.isFinite(n) ? n : null;
  }

  /*
   * BİRİM TAHMİN EDİLMEZ — 18.09.2026'da bu modülün ilk taslağında "500'ün
   * altı km'dir" diye bir büyüklük sezgisi vardı ve kendi vaka tablomda
   * yakalandı: `gorus: 150` (metre, YOĞUN SİS) 150 km'ye çevrilip sonuç "YOK"
   * çıkıyordu. Yani sezgi tam da en kritik vakada cevabı TERSİNE çeviriyordu.
   * Varsayılan metredir (Open-Meteo'nun birimi); kilometre veren çağıran
   * `gorusBirim: "km"` demek ZORUNDADIR.
   */
  function gorusuMetreyeCevir(deger, birim) {
    var n = sayi(deger);
    if (n === null || n < 0) return null;
    if (birim === "km") return n * 1000;
    return n;
  }

  function sinifla(gorusMetre) {
    if (gorusMetre === null) return null;
    if (gorusMetre < GORUS_ESIK.cokYogun) return "COK_YOGUN_SIS";
    if (gorusMetre < GORUS_ESIK.yogun) return "YOGUN_SIS";
    if (gorusMetre < GORUS_ESIK.sis) return "SIS";
    if (gorusMetre < GORUS_ESIK.pus) return "PUS";
    return "YOK";
  }

  function sisMi(sinif) {
    return sinif === "SIS" || sinif === "YOGUN_SIS" || sinif === "COK_YOGUN_SIS";
  }

  /*
   * Çiy noktası açıklığından sis türetir. Görüş ölçüsü YOKKEN devreye girer.
   * Dönüş: null (türetilemedi) veya { sinif, guven, aciklik }.
   */
  function turetilmisSis(baglam) {
    var b = baglam || {};
    var sicaklik = sayi(b.sicaklik);
    var ciy = sayi(b.ciyNoktasi);
    var nem = sayi(b.bagilNem);
    var ruzgar = sayi(b.ruzgarKmh);
    if (sicaklik === null || ciy === null) return null;
    var aciklik = Math.round((sicaklik - ciy) * 100) / 100;
    if (aciklik < 0) aciklik = 0;
    if (ruzgar !== null && ruzgar > TURETME.ruzgarTavani) return null;

    if (aciklik <= TURETME.guclu.aciklik &&
        (nem === null || nem >= TURETME.guclu.nem) &&
        (ruzgar === null || ruzgar <= TURETME.guclu.ruzgar)) {
      return { sinif: "SIS", guven: "orta", aciklik: aciklik };
    }
    if (aciklik <= TURETME.orta.aciklik &&
        (nem === null || nem >= TURETME.orta.nem) &&
        (ruzgar === null || ruzgar <= TURETME.orta.ruzgar)) {
      return { sinif: "PUS", guven: "dusuk", aciklik: aciklik };
    }
    return null;
  }

  /*
   * Ana çözüm. Girdiler:
   *   gorus / gorusBirim : sayı ve birim ("m" | "km"; yoksa metre)
   *   gorusCozunurlukMetre : kaynağın çözünürlüğü (tam sayı km -> 1000)
   *   dayanak            : "olcum" | "model"  (görüşün nereden geldiğini ÇAĞIRAN söyler)
   *   istasyonHavaKodu / istasyonHavaMetni : yalnız istasyon kodu/metni
   *   sicaklik, ciyNoktasi, bagilNem, ruzgarKmh
   *   yagisMm, kar, havaKodu (MODEL kodu)
   *
   * ÇÖZÜNÜRLÜK ALTI DEĞER 0 DEĞİLDİR (19.09.2026, Bolu vakası). Tam sayı km veren
   * bir görüş kaynağında; 18.09.2026 22:18'de Bolu için `248 Fog` + görüş "0" geldi ve
   * ekran "Çok yoğun sis · görüş 0 m" dedi. "0 km" 1 km'nin altı demektir, sıfır
   * metre değil; < 50 m sınıfı bu girdiyle hiç kurulamaz. Çözünürlüğün altındaki
   * değer için en hafif tutarlı sınıf seçilir (1 km altı -> SIS), sayı yerine
   * `gorusUstSinirMetre` taşınır. Alt sınıf (yoğun/çok yoğun) uydurulmaz.
   */
  function sisiCoz(baglam) {
    var b = baglam || {};
    var sonuc = {
      gecerli: false,
      sinif: "BILINMIYOR",
      sis: false,
      gorusMetre: null,
      gorusUstSinirMetre: null,
      dayanak: null,
      guven: null,
      sebep: null,
      aciklikC: null,
      neden: null
    };

    var gorus = gorusuMetreyeCevir(b.gorus, b.gorusBirim);
    var yagis = sayi(b.yagisMm);
    var kod = sayi(b.havaKodu);
    var karVar = b.kar === true || (kod !== null && ((kod >= 71 && kod <= 77) || kod === 85 || kod === 86));
    var yagisVar = (yagis !== null && yagis >= YAGIS_SIS_BASTIRMA_MM) || karVar;

    if (gorus !== null) {
      sonuc.gecerli = true;
      sonuc.dayanak = b.dayanak === "olcum" ? "olcum" : "model";
      sonuc.guven = sonuc.dayanak === "olcum" ? "yuksek" : "orta";
      var cozunurluk = sayi(b.gorusCozunurlukMetre);
      var sinif;
      if (cozunurluk !== null && cozunurluk > 0 && gorus < cozunurluk) {
        sonuc.gorusUstSinirMetre = Math.round(cozunurluk);
        sinif = sinifla(cozunurluk - 1);
      } else {
        sonuc.gorusMetre = Math.round(gorus);
        sinif = sinifla(gorus);
      }
      /* Yağış/kar varken düşük görüşün sebebi yağıştır; sis diye sunulamaz. */
      if (yagisVar && sisMi(sinif)) {
        sonuc.sinif = "DUSUK_GORUS";
        sonuc.sebep = karVar ? "kar" : "yagis";
      } else if (yagisVar && sinif === "PUS") {
        sonuc.sinif = "DUSUK_GORUS";
        sonuc.sebep = karVar ? "kar" : "yagis";
      } else {
        sonuc.sinif = sinif;
        sonuc.sebep = sisMi(sinif) || sinif === "PUS" ? "yogusma" : null;
      }
      sonuc.sis = sisMi(sonuc.sinif);
      var s1 = sayi(b.sicaklik), c1 = sayi(b.ciyNoktasi);
      if (s1 !== null && c1 !== null) sonuc.aciklikC = Math.max(0, Math.round((s1 - c1) * 100) / 100);
      return sonuc;
    }

    /* Görüş ölçüsü yok -> istasyon hava kodu/metni veya türetim, ama açıkça etiketle. */
    if (yagisVar) {
      sonuc.gecerli = false;
      sonuc.neden = "gorus verisi yok, yagis var — sis turetilemez";
      return sonuc;
    }

    /* Yalnız GERÇEK istasyon kodu/metni olcum dayanağı üretebilir; model kodu
     * bu dala asla karışmaz (bkz. ISTASYON_* / MODEL_* kümeleri). */
    var istKod = sayi(b.istasyonHavaKodu);
    var istMetin = String(b.istasyonHavaMetni || "").toLowerCase();
    var istasyonSisli = kumedeMi(ISTASYON_SIS_KODLARI, istKod) ||
      /\b(fog|freezing fog|dense fog|sis|nebel)\b/i.test(istMetin);
    var istasyonPuslu = !istasyonSisli &&
      (kumedeMi(ISTASYON_PUS_KODLARI, istKod) || /\b(mist|pus|dunst)\b/i.test(istMetin));
    var modelSisli = kumedeMi(MODEL_SIS_KODLARI, kod);

    if (istasyonSisli || istasyonPuslu || modelSisli) {
      sonuc.gecerli = true;
      if (istasyonSisli) {
        sonuc.sinif = /\b(dense|yoğun|dichter)\b/i.test(istMetin) ? "YOGUN_SIS" : "SIS";
      } else if (istasyonPuslu) {
        sonuc.sinif = "PUS";
      } else {
        sonuc.sinif = "SIS";
      }
      sonuc.sis = sisMi(sonuc.sinif);
      var istasyonKonustu = istasyonSisli || istasyonPuslu;
      sonuc.dayanak = istasyonKonustu ? "olcum" : "model";
      sonuc.guven = istasyonKonustu ? "yuksek" : "orta";
      sonuc.sebep = "yogusma";
      var sIst = sayi(b.sicaklik), cIst = sayi(b.ciyNoktasi);
      if (sIst !== null && cIst !== null) sonuc.aciklikC = Math.round((sIst - cIst) * 100) / 100;
      return sonuc;
    }

    var turetilen = turetilmisSis(b);
    if (!turetilen) {
      var s2 = sayi(b.sicaklik), c2 = sayi(b.ciyNoktasi);
      if (s2 === null || c2 === null) {
        sonuc.neden = "gorus ve ciy noktasi yok";
        return sonuc;
      }
      sonuc.gecerli = true;
      sonuc.sinif = "YOK";
      sonuc.dayanak = "turetilmis";
      sonuc.guven = "dusuk";
      sonuc.aciklikC = Math.round((s2 - c2) * 100) / 100;
      return sonuc;
    }
    sonuc.gecerli = true;
    sonuc.sinif = turetilen.sinif;
    sonuc.sis = sisMi(turetilen.sinif);
    sonuc.dayanak = "turetilmis";
    sonuc.guven = turetilen.guven;
    sonuc.sebep = "yogusma";
    sonuc.aciklikC = turetilen.aciklik;
    return sonuc;
  }

  /*
   * Saatlik dizide yaklaşan sis penceresi bulur. Haftalık kartlar da bunu
   * kullanır: bir günün saatlerinden en kötü sınıf o günün rozetidir.
   * `saatlik` alanları dizi olarak beklenir; eksik olan alan atlanır.
   */
  function sisPencereleriniBul(saatlik, secenekler) {
    var s = secenekler || {};
    var h = saatlik || {};
    var zamanlar = Array.isArray(h.zaman) ? h.zaman : [];
    var enFazla = sayi(s.enFazla) === null ? 3 : Number(s.enFazla);
    var ufukSaat = sayi(s.ufukSaat) === null ? 48 : Number(s.ufukSaat);
    var pencereler = [];
    var acik = null;

    for (var i = 0; i < zamanlar.length && i < ufukSaat; i++) {
      var cozum = sisiCoz({
        gorus: Array.isArray(h.gorus) ? h.gorus[i] : null,
        gorusBirim: s.gorusBirim,
        dayanak: s.dayanak || "model",
        sicaklik: Array.isArray(h.sicaklik) ? h.sicaklik[i] : null,
        ciyNoktasi: Array.isArray(h.ciyNoktasi) ? h.ciyNoktasi[i] : null,
        bagilNem: Array.isArray(h.bagilNem) ? h.bagilNem[i] : null,
        ruzgarKmh: Array.isArray(h.ruzgarKmh) ? h.ruzgarKmh[i] : null,
        yagisMm: Array.isArray(h.yagis) ? h.yagis[i] : null,
        havaKodu: Array.isArray(h.kod) ? h.kod[i] : null
      });
      var sisli = cozum.gecerli === true && cozum.sis === true;
      if (sisli) {
        if (!acik) {
          acik = {
            baslangic: zamanlar[i],
            bitis: zamanlar[i],
            enKotuSinif: cozum.sinif,
            enDusukGorusMetre: cozum.gorusMetre,
            dayanak: cozum.dayanak,
            guven: cozum.guven
          };
        } else {
          acik.bitis = zamanlar[i];
          if (siddet(cozum.sinif) > siddet(acik.enKotuSinif)) acik.enKotuSinif = cozum.sinif;
          if (cozum.gorusMetre !== null &&
              (acik.enDusukGorusMetre === null || cozum.gorusMetre < acik.enDusukGorusMetre)) {
            acik.enDusukGorusMetre = cozum.gorusMetre;
          }
          if (cozum.dayanak === "olcum") acik.dayanak = "olcum";
        }
      } else if (acik) {
        pencereler.push(acik);
        acik = null;
      }
    }
    if (acik) pencereler.push(acik);
    return pencereler.slice(0, enFazla);
  }

  function siddet(sinif) {
    if (sinif === "COK_YOGUN_SIS") return 4;
    if (sinif === "YOGUN_SIS") return 3;
    if (sinif === "SIS") return 2;
    if (sinif === "PUS") return 1;
    return 0;
  }

  /* Bir günün saatlik sınıflarından o günün rozetini üretir. */
  function gunOzeti(sinifDizisi) {
    var dizi = Array.isArray(sinifDizisi) ? sinifDizisi : [];
    var enKotu = "YOK";
    for (var i = 0; i < dizi.length; i++) {
      if (siddet(dizi[i]) > siddet(enKotu)) enKotu = dizi[i];
    }
    return enKotu;
  }

  /*
   * v10.8.72 — GELECEK SAATLER İÇİN SİS UZLAŞISI (yalnız tahmin sunumu)
   *
   * NEDEN: Ensemble görüşü Core 3 modellerinin AĞIRLIKLI ORTALAMASIDIR. Sis bir
   * uç-değer olayıdır; ortalama onu yıkar. 08.10.2026 Marmarakoy (Bandırma)
   * vakasında ICON 07:00-08:00 için 40 m görüş + WMO 45 verdi, GFS sabit
   * 24140 m verdi, ECMWF görüş alanını hiç doldurmadı (null). Ortalama 9680 m
   * çıktı ve sisiCoz() "YOK" dedi; görüş sayısal olduğu için T-Td/nem/rüzgâr
   * türetmesine de hiç inilmedi. ICON 45 kodu da ağırlıklı çoğunluk kodunda
   * ECMWF/GFS 3 koduna yenildi.
   *
   * İLKE: ÖNCE MODEL BAZINDA SİNYAL, SONRA UZLAŞI. Görüş ortalanmaz.
   * sisiCoz() ve Şu An (hero) sis yolu DEĞİŞMEDİ; bu iki fonksiyon yalnız
   * gelecek saatlerin sunum katmanını besler. Eşikler mevcut kanonik
   * değerlerdir (GORUS_ESIK.sis, TURETME, YAGIS_SIS_BASTIRMA_MM); hiçbiri
   * gevşetilmedi.
   *
   * Model sinyali:
   *   doğrudan  : model WMO kodu 45/48 (modelin kendi görüşü açık değilse)  VEYA
   *               model görüşü < 1000 m + nem >= %80 (NEM_PUS_ESIGI; kuru havada
   *               düşük görüş toz/duman/kumdur, sis değildir)
   *   termo     : GUCLU (T-Td <= 0,4 + nem >= 97 + rüzgâr <= 8)
   *               ORTA  (T-Td <= 1,0 + nem >= 93 + rüzgâr <= 12)
   *               Dört girdinin hepsi okunmuş olmalı; eksik girdi destek SAYILMAZ
   *               (sisiCoz türetmesinden daha katı: tek başına yüksek nem veya
   *               tek başına zayıf rüzgâr sis üretemez). Modelin KENDİ görüşü
   *               açıksa (>= 5 km) termo destek sayılmaz: doğrudan kanıt
   *               türetmeden güçlüdür.
   *   bastırma  : yağış >= 0,3 mm veya kar -> o model sis kanıtı veremez.
   *
   * COĞRAFYA/SAAT BAĞIMSIZ: koordinat, ülke, enlem, yerel saat veya mevsim
   * kuralı YOKTUR; girdiler yalnız modelin o saatteki meteorolojik alanlarıdır.
   *
   * Uzlaşı (yalnız Core 3; Best Match/JMA çağıran tarafından dışarıda tutulur):
   *   SIS      : en az 2 model doğrudan  VEYA
   *              1 model doğrudan + BAŞKA bir modelde GUCLU termo
   *   IHTIMAL  : 1 model doğrudan + BAŞKA bir modelde ORTA termo  VEYA
   *              doğrudan kanıt yokken en az 2 modelde GUCLU termo
   *   YOK      : diğer her durum (tek model sis, yalnız nem, yalnız orta termo)
   *   BILINMIYOR: konuşabilen model sayısı 2 den az
   */
  function modelSisSinyali(baglam) {
    var b = baglam || {};
    var sicaklik = sayi(b.sicaklik);
    var ciy = sayi(b.ciyNoktasi);
    var nem = sayi(b.bagilNem);
    var ruzgar = sayi(b.ruzgarKmh);
    var gorus = gorusuMetreyeCevir(b.gorus, b.gorusBirim);
    var yagis = sayi(b.yagisMm);
    var kod = sayi(b.havaKodu);
    var karVar = b.kar === true || (kod !== null && ((kod >= 71 && kod <= 77) || kod === 85 || kod === 86));
    var yagisVar = (yagis !== null && yagis >= YAGIS_SIS_BASTIRMA_MM) || karVar;
    var aciklik = (sicaklik !== null && ciy !== null)
      ? Math.max(0, Math.round((sicaklik - ciy) * 100) / 100)
      : null;

    var sonuc = {
      model: b.model || null,
      gecerli: gorus !== null || kod !== null || aciklik !== null,
      dogrudan: false,
      dogrudanSebep: null,
      termo: null,
      bastirma: null,
      gorusAcik: false,
      gorusMetre: gorus === null ? null : Math.round(gorus),
      aciklikC: aciklik,
      bagilNem: nem,
      ruzgarKmh: ruzgar,
      havaKodu: kod
    };
    if (!sonuc.gecerli) return sonuc;
    if (yagisVar) {
      sonuc.bastirma = karVar ? "kar" : "yagis";
      return sonuc;
    }

    /* Modelin KENDI nicel gorusu acik (>= 5 km) ise o model sis kaniti veremez:
     * ne 45/48 kodu (WMO sis tanimi gorus < 1 km; 08.10.2026 ICON 03:00 kod 45 +
     * gorus 14460 m celiskisi) ne de T-Td/nem/ruzgar doygunlugu. Gorus bilinmiyorsa
     * (ECMWF her yerde, ICON Avrupa disinda null) veya 1-5 km pus araligindaysa
     * kod gecerli kalir. */
    sonuc.gorusAcik = gorus !== null && gorus >= GORUS_ESIK.pus;
    var kodSis = kumedeMi(MODEL_SIS_KODLARI, kod) && !sonuc.gorusAcik;
    /* Gorus kaynakli dogrudan sinyal nemli havada sayilir (NEM_PUS_ESIGI, modulun
     * mevcut pus / is-duman ayrimi): kuru havada dusuk gorus toz, duman veya
     * kumdur, sis degildir. WMO 45/48 kodu sis tanimi oldugu icin bu sarti aramaz. */
    var gorusSis = gorus !== null && gorus < GORUS_ESIK.sis && nem !== null && nem >= NEM_PUS_ESIGI;
    if (kodSis || gorusSis) {
      sonuc.dogrudan = true;
      sonuc.dogrudanSebep = gorusSis && kodSis ? "gorus+kod" : (gorusSis ? "gorus" : "kod");
    }
    if (!sonuc.gorusAcik && aciklik !== null && nem !== null && ruzgar !== null && ruzgar <= TURETME.ruzgarTavani) {
      if (aciklik <= TURETME.guclu.aciklik && nem >= TURETME.guclu.nem && ruzgar <= TURETME.guclu.ruzgar) {
        sonuc.termo = "GUCLU";
      } else if (aciklik <= TURETME.orta.aciklik && nem >= TURETME.orta.nem && ruzgar <= TURETME.orta.ruzgar) {
        sonuc.termo = "ORTA";
      }
    }
    return sonuc;
  }

  function sisTahminUzlasisi(sinyaller) {
    var liste = (Array.isArray(sinyaller) ? sinyaller : []).filter(function (s) {
      return s && s.gecerli === true;
    });
    var sonuc = {
      seviye: "BILINMIYOR",
      sinif: null,
      gorusTahminMetre: null,
      modelSayisi: liste.length,
      dogrudan: [],
      guclu: [],
      orta: [],
      bastirilan: []
    };
    if (liste.length < 2) return sonuc;

    liste.forEach(function (s, i) {
      var ad = s.model || ("model" + i);
      if (s.bastirma) sonuc.bastirilan.push(ad);
      if (s.dogrudan) sonuc.dogrudan.push(ad);
      if (s.termo === "GUCLU") sonuc.guclu.push(ad);
      else if (s.termo === "ORTA") sonuc.orta.push(ad);
    });

    var tekDogrudan = sonuc.dogrudan.length === 1 ? sonuc.dogrudan[0] : null;
    var baskaModelde = function (kume) {
      return kume.some(function (ad) { return ad !== tekDogrudan; });
    };

    /* Yogunluk tahmini yalniz DOGRUDAN nicel gorusten gelir; gorus ortalanmaz.
     * Birden cok model gorus veriyorsa EN ACIK olani alinir (yogunlugu abartmamak
     * icin). SIS saatinde sinif bundan kurulur (nicel gorus yoksa "SIS" kalir);
     * IHTIMAL saatinde sinif BOS kalir, deger yalniz kesinlesmis bir sis
     * DONEMININ yogunlugunu tahmin etmek icin tasinir (bkz. index.html
     * sisDonemParcalari). Sis var/yok karari bu degerden etkilenmez. */
    var gorusler = liste.filter(function (s) {
      return s.dogrudan && s.gorusMetre !== null && s.gorusMetre < GORUS_ESIK.sis;
    }).map(function (s) { return s.gorusMetre; });
    var dogrudanGorus = gorusler.length ? Math.max.apply(null, gorusler) : null;
    if (sonuc.dogrudan.length >= 2 || (tekDogrudan !== null && baskaModelde(sonuc.guclu))) {
      sonuc.seviye = "SIS";
      sonuc.gorusTahminMetre = dogrudanGorus;
      sonuc.sinif = dogrudanGorus === null ? "SIS" : sinifla(dogrudanGorus);
    } else if ((tekDogrudan !== null && baskaModelde(sonuc.orta)) ||
               (sonuc.dogrudan.length === 0 && sonuc.guclu.length >= 2)) {
      sonuc.seviye = "IHTIMAL";
      sonuc.gorusTahminMetre = dogrudanGorus;
    } else {
      sonuc.seviye = "YOK";
    }
    return sonuc;
  }

  var API = {
    sisiCoz: sisiCoz,
    modelSisSinyali: modelSisSinyali,
    sisTahminUzlasisi: sisTahminUzlasisi,
    sinifla: sinifla,
    sisMi: sisMi,
    siddet: siddet,
    gunOzeti: gunOzeti,
    turetilmisSis: turetilmisSis,
    gorusuMetreyeCevir: gorusuMetreyeCevir,
    sisPencereleriniBul: sisPencereleriniBul,
    GORUS_ESIK: GORUS_ESIK,
    TURETME: TURETME,
    NEM_PUS_ESIGI: NEM_PUS_ESIGI,
    YAGIS_SIS_BASTIRMA_MM: YAGIS_SIS_BASTIRMA_MM,
    ISTASYON_SIS_KODLARI: ISTASYON_SIS_KODLARI,
    ISTASYON_PUS_KODLARI: ISTASYON_PUS_KODLARI,
    MODEL_SIS_KODLARI: MODEL_SIS_KODLARI
  };

  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else global.RealityFog = API;

})(typeof globalThis !== "undefined" ? globalThis : this);
