/* OTOMATİK KOPYA — ELLE DÜZENLEMEYİN. Ana uygulama index.html v10.9.71 arama sıralaması
 * (searchLocation: dedupe → isAllowed → score → centroid). Özet 8bb2f104ec8b236e.
 * Yeniden üret: node gecmis/scripts/ana-arama-kopyala.cjs [gelecek.js yolu] */
/* eslint-disable */
const SEARCH_DUPLICATE_MERGE_KM = 25;

const turkiyeIlleri = [
  "Adana","Adıyaman","Afyonkarahisar","Ağrı","Amasya","Ankara","Antalya","Artvin","Aydın","Balıkesir",
  "Bilecik","Bingöl","Bitlis","Bolu","Burdur","Bursa","Çanakkale","Çankırı","Çorum","Denizli",
  "Diyarbakır","Edirne","Elazığ","Erzincan","Erzurum","Eskişehir","Gaziantep","Giresun","Gümüşhane","Hakkari",
  "Hatay","Isparta","Mersin","İstanbul","İzmir","Kars","Kastamonu","Kayseri","Kırklareli","Kırşehir",
  "Kocaeli","Konya","Kütahya","Malatya","Manisa","Kahramanmaraş","Mardin","Muğla","Muş","Nevşehir",
  "Niğde","Ordu","Rize","Sakarya","Samsun","Siirt","Sinop","Sivas","Tekirdağ","Tokat",
  "Trabzon","Tunceli","Şanlıurfa","Uşak","Van","Yozgat","Zonguldak","Aksaray","Bayburt","Karaman",
  "Kırıkkale","Batman","Şırnak","Bartın","Ardahan","Iğdır","Yalova","Karabük","Kilis","Osmaniye","Düzce"
];

function cleanLocationPart(value) {
  if (!value) return "";
  return String(value)
    .replace(/\s+(Mahallesi|Mah\.|Köyü|Koyu|Beldesi)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueLocationParts(parts) {
  const out = [];
  const seen = new Set();

  parts.map(cleanLocationPart).filter(Boolean).forEach(part => {
    const key = part.toLocaleLowerCase("tr-TR");
    if (!seen.has(key)) {
      seen.add(key);
      out.push(part);
    }
  });

  return out;
}

function buildLocationLabel(parts, fallback = "Mevcut Konum") {
  const cleaned = uniqueLocationParts(parts);
  if (!cleaned.length) return fallback;
  return cleaned.slice(0, 4).join(", ");
}

function normalizeSearchText(value) {
  return String(value || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9ğüşöçİi\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nominatimPlaceToResult(place) {
  const a = place.address || {};
  const rawType = String(place.type || "").toLowerCase();
  const settlementType = ["city", "town", "village", "municipality", "hamlet", "suburb", "neighbourhood", "quarter"]
    .some(type => rawType.includes(type));

  // v10.7.40: A weather search result should lead with the place the user
  // actually searched for. Nominatim may describe Malatya city through its
  // city_district first ("Battalgazi, Malatya"), which makes the separate
  // administrative/province centroid labelled simply "Malatya" look like the
  // obvious choice even though it can be tens of kilometres from the city.
  // For real settlement results, keep place.name first; administrative results
  // retain their normal hierarchy and are handled separately below.
  //
  // v10.8.69: Milli park, korunan alan, dag, ada, havalimani gibi yerlesim de
  // idari birim de olmayan adaylarda etiket yalniz adres zincirinden kuruluyordu
  // ve aranan ad dusuyordu. Agri Dagi Milli Parki aramasi listede ve kart
  // basliginda yalniz Igdir gorunuyordu; koordinat ise dogruydu. Bu adaylarda
  // ad basa konur, ardindan ilce ve il gelir. Idari sinir adaylari (il, ilce,
  // eyalet) eski hiyerarsiyi korur; boundary sinifinda yalniz park ve korunan
  // alan tipleri POI sayilir. Siralama ve dedupe v10.7.49 desenindeki gibi
  // eski adres etiketini matchLabel olarak kullanmaya devam eder; boylece bu
  // duzeltme liste sirasini degistirmez, yalniz gorunen basligi duzeltir.
  const category = String(place.category || place.class || "").toLowerCase();
  const administrativeType = [
    "administrative", "state", "province", "region", "county", "district", "country", "political"
  ].some(type => rawType.includes(type));
  const protectedAreaType = ["national_park", "protected_area", "nature_reserve"].includes(rawType);
  const poiType = !settlementType && !administrativeType && Boolean(String(place.name || "").trim()) &&
    (category !== "boundary" || protectedAreaType);
  const poiLabel = poiType ? buildLocationLabel([
    place.name,
    a.county || a.city_district || a.municipality || a.town || a.city,
    a.province || a.state || a.city
  ], place.name) : "";
  const addressLabel = buildLocationLabel(settlementType ? [
    place.name,
    a.neighbourhood,
    a.suburb,
    a.quarter,
    a.village,
    a.town,
    a.city_district,
    a.county,
    a.city,
    a.province,
    a.state
  ] : [
    a.neighbourhood,
    a.suburb,
    a.quarter,
    a.village,
    a.town,
    a.city_district,
    a.county,
    a.city,
    a.province,
    a.state
  ], place.name || place.display_name || "Konum");
  const label = poiLabel || addressLabel;

  const subtitle = buildLocationLabel([a.county, a.city, a.province, a.state, a.country], a.country || "");

  return {
    source: "nominatim",
    label,
    matchLabel: addressLabel,
    poi: poiType,
    subtitle,
    name: place.name || a.neighbourhood || a.suburb || a.village || a.town || a.city_district || a.county || a.city || "",
    admin1: a.province || a.state || "",
    admin2: a.county || a.city_district || "",
    country: a.country || "",
    countryCode: String(a.country_code || "").toUpperCase(),
    timezone: "",
    latitude: Number(place.lat),
    longitude: Number(place.lon),
    population: 0,
    importance: Number(place.importance || 0),
    type: place.type || "",
    category: place.category || place.class || "",
    score: 0
  };
}

function openMeteoPlaceToResult(place, query, provinceHint) {
  // v10.7.46: Open-Meteo GeoNames sonucunun feature_code alanini koru.
  // Once tum Open-Meteo kayitlari "yerlesim" sayiliyordu; ADM1 eyalet/il
  // merkezleri de gercek sehir gibi davrandigi icin Isparta aramasinda ilin
  // geometrik merkezi (37.9465, 30.9602) sehir merkezinin onune cikabiliyordu.
  const featureCode = String(place.feature_code || "").toUpperCase();
  const openMeteoAdministrative = featureCode.startsWith("ADM");
  const openMeteoSettlement = featureCode.startsWith("PPL");

  // v10.7.48: GeoNames PPLC/PPLA kayitlari zaten ulke/1. derece idari bolgenin
  // gercek merkez sehridir. Bu kayitlarda admin2/admin3/admin4 bazen koordinatla
  // ilgisiz alt bolge adlari tasiyabilir (Kastamonu merkez koordinati icin
  // admin2="Cide" gibi). Kullaniciya dogru koordinati yanlis ilce etiketiyle
  // sunmamak icin ulke ve 1. derece idari merkezlerde alt hiyerarsi etikete
  // katilmaz. PPLA2 ve normal PPL kayitlarinin mevcut ayrintisi korunur.
  const highLevelSeat = featureCode === "PPLC" || featureCode === "PPLA";

  // v10.7.49: PPLC/PPLA adinda admin1 bazen sehir adini idari unvanla tekrarlar:
  //   Bremen + "Free Hanseatic City of Bremen"
  //   Bremen + "Freie Hansestadt Bremen"
  // Turkce provider yanitinda ise admin1 yalniz "Bremen" olabilir. Uc durumda da
  // ayni yer baslikta farkli uzunlukta gorunuyordu. Bu bir ranking sorunu degil,
  // yalnizca gereksiz idari tekrar. Sadece yuksek-seviye merkez kayitlarinda,
  // admin1 normalize edildiginde merkez adinin TAM kelimelerini zaten iceriyorsa
  // admin1 basliktan dusurulur; ayrinti subtitle'da korunur. Paris/Île-de-France,
  // München/Bayern, Roma/Lazio, London/England gibi gercek bolge bilgileri kalir.
  const seatNameNorm = normalizeSearchText(place.name);
  const seatAdmin1Norm = normalizeSearchText(place.admin1);
  const seatNameWords = seatNameNorm.split(" ").filter(Boolean);
  const seatAdmin1Words = new Set(seatAdmin1Norm.split(" ").filter(Boolean));
  const redundantHighLevelAdmin1 = highLevelSeat && seatNameWords.length > 0 &&
    seatAdmin1Norm && seatNameWords.every(word => seatAdmin1Words.has(word));

  // Kullaniciya gosterilen label sade olabilir; fakat ranking/dedupe v10.7.48'deki
  // semantik etiketi kullanmaya devam etsin. Boylece bu hotfix liste siralamasini
  // veya hangi adaylarin birlestirildigini degistirmez, yalnizca gorunen basligi
  // normalize eder.
  const matchLabel = highLevelSeat
    ? buildLocationLabel([place.name, place.admin1], place.name || "Konum")
    : buildLocationLabel([place.name, place.admin4, place.admin3, place.admin2, place.admin1], place.name || "Konum");
  const label = highLevelSeat
    ? buildLocationLabel(
        redundantHighLevelAdmin1 ? [place.name] : [place.name, place.admin1],
        place.name || "Konum"
      )
    : matchLabel;
  const subtitle = highLevelSeat
    ? buildLocationLabel([place.admin1, place.country], place.country || place.country_code || "")
    : buildLocationLabel([place.admin2, place.admin1, place.country], place.country || place.country_code || "");
  return {
    source: "openmeteo",
    label,
    matchLabel,
    subtitle,
    name: place.name || "",
    admin1: place.admin1 || "",
    admin2: place.admin2 || "",
    country: place.country || "",
    countryCode: String(place.country_code || "").toUpperCase(),
    timezone: place.timezone || "",
    latitude: Number(place.latitude),
    longitude: Number(place.longitude),
    population: Number(place.population || 0),
    importance: 0,
    featureCode,
    type: openMeteoAdministrative ? "administrative" : (openMeteoSettlement ? "city" : "place"),
    category: openMeteoAdministrative ? "boundary" : "place",
    score: 0
  };
}

function isAdministrativeSearchResult(item) {
  const type = normalizeSearchText(item?.type || "");
  const category = normalizeSearchText(item?.category || "");
  const featureCode = String(item?.featureCode || "").toUpperCase();
  // v10.7.41: Nominatim does not always expose province/state polygons with
  // type=administrative. Some responses use state/province/region/district
  // while category/class may be place. Treat those as administrative-like
  // only for the narrow same-name + same-country + nearby suppression guard.
  // v10.7.46: Open-Meteo GeoNames ADM* feature codes are administrative too.
  const administrativeType = [
    "administrative", "state", "province", "region", "state district",
    "state_district", "county", "district"
  ].some(value => type === value || type.includes(value));
  return featureCode.startsWith("ADM") || administrativeType || category === "boundary";
}

function isSettlementSearchResult(item) {
  const featureCode = String(item?.featureCode || "").toUpperCase();
  if (item?.source === "openmeteo") {
    if (featureCode.startsWith("ADM")) return false;
    if (featureCode.startsWith("PPL")) return true;
  }
  const type = normalizeSearchText(item?.type || "");
  return ["city", "town", "village", "municipality", "hamlet", "suburb", "neighbourhood", "quarter"]
    .some(value => type.includes(value));
}

function searchResultDistanceKm(a, b) {
  const lat1 = Number(a?.latitude);
  const lon1 = Number(a?.longitude);
  const lat2 = Number(b?.latitude);
  const lon2 = Number(b?.longitude);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return Infinity;
  const toRad = value => value * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

function isAllowedSearchResult(item) {
  if (!Number.isFinite(item.latitude) || !Number.isFinite(item.longitude)) return false;
  const category = String(item.category || "").toLowerCase();
  const type = String(item.type || "").toLowerCase();
  const badCategories = ["shop", "amenity", "tourism", "building", "office", "leisure", "highway", "railway", "waterway"];
  // v10.8.69: Milli parklar OSMde hem boundary=national_park hem de
  // leisure=nature_reserve olarak etiketlenir ve Nominatim ayni park icin
  // istekten istege ikisinden birini dondurur. Leisure sinifinin tamamen
  // yasak olmasi Kackar Daglari ve Banff gibi parklari bazen hic sonuc
  // vermeyen aramaya ceviriyordu. Yalniz nature_reserve serbesttir; sehir
  // parki, spor sahasi gibi diger leisure tipleri yasak kalir.
  const protectedArea = category === "leisure" && type === "nature_reserve";
  if (badCategories.includes(category) && !protectedArea) return false;
  const badTypes = ["road", "house", "apartments", "commercial", "retail", "restaurant", "hotel", "school", "hospital"];
  if (badTypes.includes(type)) return false;
  return true;
}

function scoreSearchResult(item, query, provinceHint, primaryQuery) {
  const q = normalizeSearchText(query);
  const p = normalizeSearchText(provinceHint);
  const primary = normalizeSearchText(primaryQuery);
  const name = normalizeSearchText(item.name);
  const label = normalizeSearchText(item.matchLabel || item.label);
  const admin1 = normalizeSearchText(item.admin1);
  const admin2 = normalizeSearchText(item.admin2);
  const country = normalizeSearchText(item.country);
  const countryCode = normalizeSearchText(item.countryCode);
  const type = normalizeSearchText(item.type);

  let score = 0;
  // v10.8.69: Il adi ipucu sorgudan dusurulunce adinda il adi gecen yerler
  // (Agri Dagi, Agri Dagi Milli Parki) kendi tam adiyla eslesemiyordu ve
  // Agri Dagi aramasi Afyondaki Dagilgan koyune gidiyordu. Sonucun adi
  // kullanicinin yazdigi sorgunun TAMAMIYLA ayniysa bu da tam ad eslesmesidir.
  if (name === primary || (q && name === q)) score += 120;
  else if (label.startsWith(primary)) score += 80;
  else if (label.includes(primary)) score += 45;
  else {
    // v10.7.48: Kisa yerellestirme farklari ayni buyuk sehri kaybettirmemeli.
    // Roma/Rome, London/Londra, Tokyo/Tokio ve Munchen/Munich gibi adlar
    // provider diline gore son harf/hece farki tasiyabilir. Ilk uc normalize
    // karakter ayniysa ve uzunluklar yakin ise yalnizca hafif bir benzerlik
    // puani verilir; tam eslesmenin +120 puaninin yerini almaz.
    const minLen = Math.min(name.length, primary.length);
    const looseNameMatch = minLen >= 4 &&
      name.slice(0, 3) === primary.slice(0, 3) &&
      Math.abs(name.length - primary.length) <= 3;
    if (looseNameMatch) score += 55;
  }

  // v10.8.69: Il ipucu etikette alt dize olarak degil KELIME olarak aranir;
  // detectProvinceHint de ipucunu kelime sinirinda bulur. Alt dize eslesmesi
  // Van ipucunu Ivanjica ve Heggadadevanakote icinde buluyordu ve Van Golu
  // aramasi Hindistandaki Golur koyune gidiyordu. Ad da taranir: Open-Meteo
  // etiketinde ad zaten vardir, Nominatim POI adayinin matchLabel degeri ise
  // yalniz adres zinciridir; ikisi ayni kurala esit kosulda girer.
  if (p && (admin1 === p || ` ${name} ${label} `.includes(` ${p} `))) score += 160;
  if (p && admin2 === p) score += 40;

  if (["city", "town", "county", "city district", "district", "municipality", "suburb", "neighbourhood", "quarter", "village"].some(t => type.includes(t))) score += 25;
  if (item.source === "nominatim") score += Math.min(40, Math.round((item.importance || 0) * 60));
  // v10.7.47: Eski tavan (45) 100 binin ustundeki TUM yerlesimleri esitliyordu:
  // Londra (8,9 mn) ile Ontario'daki London (422 bin) ayni 45 puani aliyor,
  // yerellestirilmis ad yuzunden kaybedilen 120 puanlik ad esitligi telafi
  // edilemiyordu. Tavan yukseltilip egim artirildi; buyuk sehir ile kasaba
  // arasinda gercek fark olusur, kucuk yerlesimler ad esitliginden zaten
  // +120 aldigi icin cezalandirilmaz.
  if (item.population) score += Math.min(75, Math.log10(item.population + 1) * 11);

  // v10.7.48: Ciplak tek-yer adi sorgusunda ulke/birinci derece idari merkez
  // niteligini hafif tie-break olarak kullan. Bu Roma/Rome gibi yerellestirilmis
  // adlarda buyuk gercek merkezi ayni isimli kucuk yerlesime karsi korur.
  // Nitelikli sorgularda (orn. "Paris Texas") bonus uygulanmaz; kullanicinin
  // yazdigi bolge/ulke ipucu her zaman daha onemlidir.
  const primaryTokens = primary.split(" ").filter(t => t.length > 1);
  if (primaryTokens.length === 1) {
    const featureCode = String(item.featureCode || "").toUpperCase();
    if (featureCode === "PPLC") score += 50;
    else if (featureCode === "PPLA") score += 25;
  }

  // Kadıköy gibi çok tekrarlı isimlerde büyükşehir ilçeleri daha yukarı gelsin.
  if (!p && label.includes("istanbul") && (name === "kadikoy" || label.includes("kadikoy"))) score += 70;

  // Sorgudaki tüm kelimeleri içeren sonucu hafif yükselt.
  const tokens = q.split(" ").filter(t => t.length > 2);
  const matched = tokens.filter(t => label.includes(t)).length;
  score += matched * 8;
  if (country && tokens.some(t => country.includes(t))) score += 35;
  if (countryCode && tokens.includes(countryCode)) score += 45;

  item.score = score;
  return item;
}

function dedupeSearchResults(items, dedupeAramaSorgusu = "") {
  const seen = new Set();
  const out = [];
  items.forEach(item => {
    const key = `${Math.round(item.latitude * 1000)}:${Math.round(item.longitude * 1000)}:${normalizeSearchText(item.matchLabel || item.label)}`;
    if (seen.has(key)) return;

    // v10.7.47: Ayni etiketi tasiyan ve pratikte AYNI yeri gosteren mukerrer
    // adaylar listeyi kirletiyordu. "bremen almanya" aramasinda iki ayri
    // "Bremen" (0,5 km ve 10,3 km) yan yana cikiyor, ikisi de ayni yaziyor ve
    // kullanici hangisini sectigini ayirt edemiyordu.
    //
    // Yalniz AYNI ETIKET + YAKIN koordinat birlestirilir. Uzak ayni-isimliler
    // (Malatya, Turkiye vs Malatya, Kibris — 565 km) mesru ayri sonuclardir ve
    // korunur; aksi halde gercek bir yer listeden silinir.
    const etiket = normalizeSearchText(item.matchLabel || item.label);
    if (etiket) {
      const yakinAyniIsim = out.some(v =>
        normalizeSearchText(v.matchLabel || v.label) === etiket &&
        searchResultDistanceKm(v, item) <= SEARCH_DUPLICATE_MERGE_KM
      );
      if (yakinAyniIsim) return;
    }

    // v10.8.69: Nominatim POI adayi (milli park, dag, gol) ayni adla ve yakinda
    // listede zaten varsa ayni yerdir. Open-Meteo kaydi once geldigi icin o
    // korunur; Yellowstone, Zion, Uludag gibi parklarda secilen nokta ve baslik
    // onceki surumle ayni kalir, liste ayni parki iki kez gostermez. Karsilastirma
    // yalniz filtreden gececek adaylarla yapilir; yoksa iki kayit birden kaybolur.
    if (item.poi) {
      const poiAdi = normalizeSearchText(item.name);
      const ayniPoi = poiAdi && out.some(v =>
        normalizeSearchText(v.name) === poiAdi &&
        isAllowedSearchResult(v) &&
        searchResultDistanceKm(v, item) <= SEARCH_DUPLICATE_MERGE_KM
      );
      if (ayniPoi) return;
    }

    // v10.7.47: Cok dilli Open-Meteo sorgusu ayni yeri iki adla getirebilir
    // ("Londra, ..." ve "London, ..."). Ayni NOKTA (<=1 km) icin tek satir
    // birakilir; sorguya birebir uyan ad tercih edilir ki hem liste sadelesir
    // hem ad esitligi puani korunur.
    const ayniNoktaIdx = out.findIndex(v => searchResultDistanceKm(v, item) <= 1);
    if (ayniNoktaIdx >= 0) {
      const q = normalizeSearchText(dedupeAramaSorgusu);
      if (q) {
        const mevcutAd = normalizeSearchText(out[ayniNoktaIdx].name || out[ayniNoktaIdx].label);
        const yeniAd = normalizeSearchText(item.name || item.label);
        if (yeniAd === q && mevcutAd !== q) out[ayniNoktaIdx] = item;
      }
      return;
    }

    seen.add(key);
    out.push(item);
  });

  // v10.9.26: Ayni yerin iki kaynaktaki yazimi yalniz harf isaretleriyle ayrisabilir.
  // Open-Meteo / GeoNames Atasehir ilcesindeki Icerenkoy mahallesini yalniz ASCII ile
  // verir (kayit 11524791, language=tr dahil); Nominatim ayni etiketi Turkce harflerle
  // verir. Yukaridaki birlestirme etiketleri isaretsiz karsilastirdigi ve Open-Meteo
  // listede once geldigi icin dogru yazimli aday atiliyor, listede ve kart basliginda
  // ASCII ad kaliyordu (CANLI v10.9.25, maintainer 12.11.2026). Burada tutulan kaydin YALNIZ
  // gorunen etiketi, ayni etiketi ayni uzunlukta ve daha cok harf isaretiyle yazan yakin
  // bir Nominatim adayindan alinir. Kaynak yalniz Nominatim: arayuz dilinde istenir.
  // Open-Meteo baska dil kopyalari aday olamaz; yoksa EN arayuzde Istanbul bile tr
  // kopyasindan noktali I alirdi (olculdu). Kosul: farkli her konumda tutulan harf ASCII,
  // adayin harfi ASCII disi (isaret yalniz eklenir, asla silinmez); isaretsiz
  // karsilastirma esit; mesafe birlestirme yaricapi icinde. Hangi kaydin tutuldugu,
  // koordinat, saat dilimi, skor girdileri ve liste sirasi aynen kalir; yeni ag istegi yok.
  const yalnizIsaretEkler = (eski, yeni) => {
    let fark = 0;
    for (let i = 0; i < eski.length; i++) {
      if (eski[i] === yeni[i]) continue;
      if (eski[i] > "~" || yeni[i] <= "~") return false;
      fark++;
    }
    return fark > 0;
  };
  return out.map(tutulan => {
    let enIyi = String(tutulan.label || "");
    if (!enIyi) return tutulan;
    const tutulanAnahtar = normalizeSearchText(enIyi);
    items.forEach(aday => {
      if (aday?.source !== "nominatim") return;
      const adayEtiket = String(aday?.label || "");
      if (adayEtiket.length !== enIyi.length || !yalnizIsaretEkler(enIyi, adayEtiket)) return;
      if (normalizeSearchText(adayEtiket) !== tutulanAnahtar) return;
      if (searchResultDistanceKm(tutulan, aday) > SEARCH_DUPLICATE_MERGE_KM) return;
      enIyi = adayEtiket;
    });
    return enIyi === tutulan.label ? tutulan : { ...tutulan, label: enIyi };
  });
}

function suppressShadowedAdministrativeCentroids(items) {
  // v10.7.41: Single-point weather is misleading at an administrative polygon
  // centroid when a real same-name settlement is already present. Suppress only
  // the clearly shadowed administrative result: same normalized name/country
  // plus either matching admin1 or a nearby (<=80 km) settlement. This keeps
  // legitimate distant same-name regions (e.g. Washington state vs Washington,
  // DC) available instead of globally banning administrative searches.
  const settlements = items.filter(isSettlementSearchResult);
  return items.filter(item => {
    if (!isAdministrativeSearchResult(item)) return true;
    const adminName = normalizeSearchText(item.name || item.label);
    if (!adminName) return true;
    const adminCountry = normalizeSearchText(item.countryCode || item.country);

    const shadowed = settlements.some(place => {
      const placeName = normalizeSearchText(place.name || place.label);
      if (!placeName || placeName !== adminName) return false;
      const placeCountry = normalizeSearchText(place.countryCode || place.country);
      if (adminCountry && placeCountry && adminCountry !== placeCountry) return false;
      const placeAdmin1 = normalizeSearchText(place.admin1);
      const sameNamedAdmin = placeAdmin1 === adminName;
      const nearby = searchResultDistanceKm(item, place) <= 80;
      return sameNamedAdmin || nearby;
    });

    // v10.7.46: Turkiye il adi aramasinda bazen Open-Meteo ADM1 il merkezi
    // genis bolge koordinatiyla gelirken Nominatim daha alt Merkez idari
    // adayini sehir noktasinda verir. Ayni il icindeki yakin il-adi + Merkez
    // adayi varsa genis il geometrik merkezini gizle. Kural sadece TR icindir.
    const adminCountryCode = String(item.countryCode || "").toUpperCase();
    const centralDistrictShadow = !shadowed && adminCountryCode === "TR" && items.some(place => {
      if (place === item) return false;
      const placeCountryCode = String(place.countryCode || "").toUpperCase();
      if (placeCountryCode && placeCountryCode !== "TR") return false;
      const placeAdmin1 = normalizeSearchText(place.admin1);
      if (placeAdmin1 !== adminName) return false;
      const placeName = normalizeSearchText(place.name || place.label);
      const placeAdmin2 = normalizeSearchText(place.admin2);
      const expectedCentralName = adminName + " merkez";
      const isCentralDistrict = placeName === expectedCentralName || placeAdmin2 === expectedCentralName;
      return isCentralDistrict && searchResultDistanceKm(item, place) <= 80;
    });

    return !(shadowed || centralDistrictShadow);
  });
}

function detectProvinceHint(query) {
  const normalized = normalizeSearchText(query);
  const found = turkiyeIlleri.find(il => {
    const n = normalizeSearchText(il);
    return normalized === n || normalized.includes(` ${n} `) || normalized.startsWith(`${n} `) || normalized.endsWith(` ${n}`);
  });
  return found || "";
}

function removeProvinceFromQuery(query, province) {
  if (!province) return query.trim();
  const words = query.split(/[\s,]+/).filter(Boolean);
  const p = normalizeSearchText(province);
  const kept = words.filter(w => normalizeSearchText(w) !== p);
  const cleaned = kept.join(" ").trim();
  // v10.7.55: Il adi ayni zamanda aranan yerin kendisiyse, yanina eklenen
  // ulke niteleyicisi tek basina sorgu diye kullanilamaz. "Kastamonu Turkiye"
  // eski akista "Turkiye"ye indirgenip ulke centroidini one cikariyordu.
  // Ilce + il aramalarinda ("Kadikoy Istanbul") mevcut indirgeme korunur.
  const countryOnly = new Set([
    "turkiye", "turkey", "turkei", "tr",
    "turkiye cumhuriyeti", "republic of turkiye", "republic of turkey"
  ]).has(normalizeSearchText(cleaned));
  if (countryOnly) return query.trim();
  return cleaned.length >= 2 ? cleaned : query.trim();
}

export { detectProvinceHint, removeProvinceFromQuery, openMeteoPlaceToResult, nominatimPlaceToResult, dedupeSearchResults, isAllowedSearchResult, scoreSearchResult, suppressShadowedAdministrativeCentroids };
export const ANA_ARAMA_OZET = "8bb2f104ec8b236e";
