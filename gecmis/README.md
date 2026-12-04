# RoseSun Weather · Geçmiş Hava Durumu (`gecmis.rosesunweather.com`)

> **“Doğduğun gün hava nasıldı?”** — 1 Ocak 1940'tan düne kadar, dünyanın her
> yerinde, seçilen günün havası: özet, gün dilimleri ve saat saat ayrıntı.

Durum (12.11.2026): **v1.2.8** (konum araması ana sayfanın Ara sıralamasının birebir kopyası; yazarken Open-Meteo + Photon, Enter'da + Nominatim) — https://gecmis.rosesunweather.com/ (ayrı vhost +
ayrı Let's Encrypt sertifikası). Ana uygulama CANLI v10.8.71 ve TEST bu siteye bağlanır.
`data-env="prod"`; HTML `index, follow`, `robots.txt` `Allow: /`. Nginx'teki
`X-Robots-Tag: noindex` başlığı bu turda bilinçli bırakıldı (maintainer 05.10.2026; root ister) —
kaldırılana kadar arama motorları indekslemez.

## Mimari

Ana uygulamanın 1,3 MB'lık tahmin motoru taşınmadı. Bağımsız, bağımlılıksız
vanilla JS (ES modülleri), dış CDN/font/analitik yok.

| Dosya | Görev |
|---|---|
| `index.html` | İskelet. CSP `default-src 'none'`, satır içi betik/stil yok, `index, follow`, `data-env="prod"`. |
| `history.css` | Ana uygulamanın tema değişkenleri (koyu/açık × 4 mevsim + klasik) birebir. |
| `history-icons.css` | bootstrap-icons 1.11.3 alt kümesi (39 ikon, 4,5 KB, gömülü woff2). `scripts/ikon-derle.cjs` üretir. |
| `js/history-boot.js` | İlk çizimden önce tema/görünüm/dil (anti-FOUC); CSP yüzünden ayrı dosya. |
| `js/history-time.js` | Tarih doğrulama, UTC ↔ tarihsel yerel saat, 23/24/25 saatlik gün, gün dilimleri. |
| `js/history-summary.js` | Yanıt doğrulama (yokluk-duyarlı sayı), günlük/dilim toplamları, temsilî WMO kodu. |
| `js/history-api.js` | Open-Meteo arşiv/geocoding + Nominatim; zaman aşımı, iptal, 429/4xx/5xx/aralık ayrımı. |
| `js/history-state.js` | URL fragment state (beyaz liste), localStorage, paylaşım bağlantısı. |
| `js/history-i18n.js` | TR/EN/DE metinler, WMO etiketleri (ana uygulama terimleri), birim biçimleme. |
| `js/history-location.js` | Yer arama (debounce, yarış koruması), cihaz konumu (yalnız tıklamayla). |
| `js/history-render.js` | DOM — yalnız `textContent` / `createElement`, `innerHTML` YOK. |
| `js/history-app.js` | Denetleyici: başlatma sırası, istek sırası/iptal, tema/dil/birim, paylaşım. |

## Veri ve zaman — bu sayfanın en kritik kararı

**Open-Meteo `timezone=auto` geçmiş tarihlere BUGÜNKÜ UTC ofsetini uygular**
(05.10.2026'da ölçüldü):

| İstek | API'nin uyguladığı | Gerçek o gün |
|---|---|---|
| Bandırma 06.02.1986 | `utc_offset_seconds=10800` (+3), gün doğumu 08:12 | Türkiye UTC+2, gün doğumu **07:12** |
| New York 10.01.2024 | GMT-4 | EST, UTC−5 |
| New York 10.03.2024 (DST başlangıcı) | 24 saat | **23 saat** |

Bu yüzden:

1. Veri her zaman `timezone=GMT` (UTC) ile, seçilen günü kapsayan **D−1 … D+1**
   penceresinde istenir (UTC−12 … UTC+14'ün hepsini kapsar; arşiv sınırlarına kırpılır).
2. Her saat, tarayıcının IANA saat dilimi veritabanıyla (tarihsel kurallar dahil)
   yerel saate çevrilir; yerel tarihi seçilen güne eşit olanlar seçilir.
3. Günlük değerler API'nin `daily` toplamlarından DEĞİL, seçilen yerel günün
   gerçek saatlerinden hesaplanır. Gün doğumu/batımı UTC olaylarından seçilir.
4. "Mutlaka 24 kayıt vardır" varsayımı yoktur: DST ileri alma 23, geri alma 25
   saat (iki 01:00 ofsetle ayrışır), 1940-01-01 UTC+ ofsetlerinde arşiv
   başlangıcı yüzünden eksik saat ("ilk 9 saat yok") açıkça yazılır.
5. Saat dilimi adı: geocoding sonucundan / ana uygulamadan gelir; yoksa (GPS,
   Nominatim) tek küçük `timezone=auto` isteğiyle YALNIZ AD öğrenilir, ofseti kullanılmaz.

Diğer ölçülmüş API davranışları:

- Aralık `1940-01-01 … bugün (UTC)`; dışı → HTTP 400 `out of allowed range from A to B`.
- `start_date=1941-02-29` **hata vermeden** 01.03.1941 verisi döner → tarih istemcide,
  istekten önce, takvim geri okunarak doğrulanır.
- Bugünün henüz yaşanmamış saatleri de dolu döner (tahmin) → en geç **dün** seçilebilir;
  ayrıca `nowMs` sonrası saatler savunma amaçlı atılır.
- 1940-01-01'in ilk 7 UTC saatinde hamle/hava kodu/güneşlenme `null` → alan bazında "Veri yok".
- Kutup günü/gecesinde `sunrise/sunset` gün başı damgasıdır (`daylight_duration` 86400/0) →
  olay sayılmaz, "Kutup gündüzü/gecesi" yazılır.
- Model: `best_match` (ECMWF IFS 2017+, ERA5 1940+, ERA5-Land 1950+). Kullanıcıya model seçtirilmez.

## Özet kuralları (deterministik)

- **Temsilî WMO kodu** (gün ve her dilim): yağış kodlu saatler geçerli saatlerin
  ≥ %25'i VE ≥ 2 saat ise en sık yağış kodu; değilse en sık yağışsız kod; eşitlikte
  büyük kod. (API'nin günlük kodu "en şiddetli saat"tir: Bandırma 06.02.1986'da 23:00'teki
  tek 0,3 mm çiseleme bütün günü "çiseleme" yapıyordu.) Yağış ayrıca not edilir.
- **Sıcaklık sınıfı** günlük ortalamadan (kartta gösterilen aynı değer):
  <0 dondurucu · <8 soğuk · <15 serin · <22 ılık · <28 sıcak · ≥28 çok sıcak.
- **Gün dilimleri** yerel duvar saatiyle: Gece 00–05:59 · Sabah 06–11:59 · Öğle 12–17:59 · Akşam 18–23:59.
- **Baskın rüzgâr yönü**: hıza ağırlıklı vektör ortalaması; bileşke < %15 → "değişken".
- **Birimler** ana uygulamayla aynı: °C↔°F, km/sa↔mph; mm, cm, hPa dönüştürülmez.
  Model değerleri hep metrik, dönüşüm yalnız biçimleyicide (çift dönüşüm imkânsız).

## Ana uygulamadan state aktarımı

İki site ayrı origin'dir. Ana uygulama (v10.8.71 `ghGecmisBaglantisi`) düğmeye
basıldığı anda fragment üretir:

```
https://gecmis.rosesunweather.com/#v=1&lat=40.3522&lon=27.9767&name=Bandırma&tz=Europe/Istanbul&src=manual&lang=tr&theme=auto&scheme=dark&tu=c&du=km&from=test
```

- Fragment sunucuya gitmez. Cihaz konumu 2 ondalığa (~1 km) yuvarlanır.
- Bu sayfa: beyaz liste, tip/biçim/aralık (lat ±90, lon ±180, `1e2`/`0x` yok),
  tekrarlanan anahtar reddi, ad için kontrol/bidi karakteri temizliği, 120 karakter,
  IANA tz doğrulaması; bozuk alan yalnız kendini düşürür. Sonra kendi deposuna yazar ve
  `history.replaceState` ile fragment'ı siler. `from` yalnız `prod|test` (geri bağlantı).
- Konum önceliği: fragment → bu sitenin kayıtlı konumu → elle arama → açık izinle GPS.
- Paylaşım bağlantısı yalnız konum + tarih taşır (tercihler paylaşılmaz).

### Geri dönüş: "← Canlı Hava İçin"

Marka alanındaki küçük hap bağlantı ana uygulamaya döner. href tıklama / odak /
orta tık / sağ tık anında o anki konum ve tercihlerle tazelenir (`buildAppReturnHash`):

```
https://test.rosesunweather.com/#v=1&lat=40.3522&lon=27.9767&name=Bandırma, Balıkesir&tz=Europe/Istanbul&src=manual&lang=tr&theme=auto&scheme=dark&tu=c&du=km&from=gecmis
```

- Hedef: fragment'la gelen `from` (`prod` → rosesunweather.com, `test` → TEST); yoksa
  bu sitenin ortamı (`<html data-env="prod">` → rosesunweather.com; TEST dönemi `test` idi).
- Konum yalnız elle seçilmişse (`src=manual`) gider; cihaz konumu gönderilmez (ana
  uygulama kendi GPS'ini/kaydını kullanır). Tarih gitmez.
- Ana uygulama (`ghGecmistenDonusuAl`, `<head>` içinde, tema başlatıcısından ÖNCE)
  yalnız `v=1&from=gecmis` olan fragment'ı kabul eder; aynı beyaz liste/aralık/bidi/tz
  denetimi, `last_selected_location` + `auto_gps_enabled=false` yazar, fragment'ı siler.
- Canlandırma yalnız `box-shadow`/`transform` (yerleşim kayması 0, ölçüldü);
  `prefers-reduced-motion`'da durur.

### Paylaş ipucu

İlk başarılı sonuçta BİR KEZ, Paylaş düğmesinin altında akışta (`role="note"`, ×
ile kapanır; Paylaş'a basmak da kapatır). Anahtar `gecmis_share_hint_seen` (zaman
damgası); depo yazılamıyorsa ipucu hiç gösterilmez (her sonuçta çıkmasın diye).

### Codex denetimi düzeltmeleri (v1.2.8, 12.11.2026)

- Photon kapatma durumunu yalnız en son başlatılan istek değiştirir (eski isteğin geç gelen başarısı/hatası yarışı).
- Büyük harfle yazılan düz "I" sonuçtaki "i" ile aynı harf sayılır ("ÖRNEKLI" artık "Örneklı" üretmez). AGY ONAY, Codex ŞARTLI ONAY
  (bu iki bulgu + Gelecek gövde zaman aşımı) → düzeltildi.

### Photon yavaşken liste beklemez (v1.2.7, 12.11.2026)

- maintainer: "içerenköy, örnekli, ankara yazınca bile çok uzun bekliyor, bazen sonuç dönmüyor". Ölçüm: Photon 29–35 sn,
  Open-Meteo 0,02 sn; liste ikisini birlikte beklediği için her harfte 8 sn zaman aşımı doluyordu (v1.2.6 değişikliği ağ
  koduna dokunmamıştı; dış servis yavaşlığı). Artık Photon en çok 2,5 sn beklenir; zaman aşımı/ağ hatasında 60 sn hiç
  sorulmaz (`photonKorumali`), liste Open-Meteo ile hemen gelir. Yeni harfle iptal sayılmaz. Enter'daki Nominatim aynı.
  Photon yokken yazarken liste Open-Meteo'nun yazımını gösterirdi ("Icerenkoy"): kullanıcı adı Türkçe harfle yazdıysa
  (ç ğ ö ş ü'den en az biri) ve sonuç adı yazılandan yalnız harf işaretiyle ayrılıyorsa ad yazılan biçime getirilir
  (`yazilanYazimiUygula`; işaret yalnız eklenir, tek başına I/İ yetmez, yarım ad değişmez). ASCII yazımda Enter'daki
  Nominatim düzeltir. Ölçüm (gerçek ağ): ilk arama 2,56 sn, Photon kapalıyken sonrakiler 0,02–0,03 sn (önce 8 sn).

### Türkçe harfli yazım korunur (v1.2.6, 12.11.2026)

- Ana sayfa v10.9.26 ile aynı düzeltme (kopya `ana-arama-kopyala.cjs` ile yeniden üretildi, özet `ba69de3165dc1cd3`):
  GeoNames 11524791 "Icerenkoy" (language=tr dahil) ASCII; birleştirme işaretsiz kıyasladığı için Photon/Nominatim'in
  "İçerenköy" yazımı atılıyordu. Artık yalnız görünen etiket, aynı etiketi yalnız harf işareti EKLEYEREK yazan yakın
  Nominatim/Photon adayından alınır; nokta, sıra ve skor aynı. Kilit: birim testi "v1.2.6 İçerenköy".

### Liste satırı ana sayfanın etiketiyle (v1.2.5, 11.11.2026)

- v1.2.4 canlı denemesinde Enter'a basınca ilk satır "Marmarakoy Mahallesi — Balıkesir, Türkiye" oldu (Nominatim adı; ilçe
  yalnız ana sayfa etiketinde). Ad ve boş ilçe artık ana sayfanın gösterdiği etiketten ("Marmarakoy, Bandırma, Balıkesir").

### Konum araması = ana sayfanın Ara'sı, basmadan (v1.2.4, 11.11.2026)

- maintainer: "ana sayfadaki Ara düğmesine bastığım gibi çalışsın ama basmak gerekmesin … kopya çek işte bozmadan".
- `js/history-ana-arama.js` ana uygulamanın `index.html` arama sıralamasının (15 fonksiyon + `SEARCH_DUPLICATE_MERGE_KM`
  + `turkiyeIlleri`) METİN OLARAK çıkarılmış kopyasıdır; elle düzenlenmez: `node gecmis/scripts/ana-arama-kopyala.cjs`
  (Gelecek bloğu için `… /srv/rosesun/rosesun-gelecek/site/gelecek.js`). Birim testi kopyanın güncel olduğunu ve aynı
  girdiyle ana sayfanın KENDİ koduyla birebir aynı listeyi verdiğini denetler (9 gerçek vaka).
- Akış ana sayfanın `searchLocation`'ı: Open-Meteo il ipucu çıkarılmış sorguyla arayüz dili + en/de/tr (50) →
  birleştir → `dedupeSearchResults` → `isAllowedSearchResult` → `scoreSearchResult` → idari merkez gölgelemesi → ilk 12.
  Ana sayfada Nominatim'in olduğu yerde YAZARKEN Photon vardır (Nominatim biçimine çevrilir; yalnız yerleşim, yalnız
  yazılan ilk kelimeyle başlayan — Rusçada "бандырма"ya Балдырка/Бандурка gelmesin; önem yer türünden). Enter'da
  gerçek Nominatim de eklenir (oturum önbellekli). Photon dili her zaman `default` (EN Chrome'da "Marmarakoy Neighborhood",
  DE'de Bandırma → "Tauchen" geliyordu — ölçüldü). Tek ek kural: Urfa/Antep/Maraş/Afyon → resmi il önde (v1.1.3).
- v1.2.2'nin kendi sıralaması ve v1.2.3 bu sürümle değişti (v1.2.3 yayımlanmadı).

### Photon dili her zaman açık (v1.2.3, 11.11.2026)

- maintainer'in ekranı: Türkçe arayüzde "Marmarakoy Neighborhood". Photon'a `lang` gönderilmezse tarayıcının Accept-Language
  başlığına göre ad verir (İngilizce Chrome → OSM `name:en`). Ölçüldü: dil yok + EN → "Marmarakoy Neighborhood", dil yok + TR →
  "Marmarakoy", `lang=default` + EN → "Marmarakoy". Artık TR/RU'da `lang=default` (yerel ad), EN/DE'de `lang=en|de`.
  v1.2.2 birim testi TR için "lang gönderilmez" diye bu hatayı kilitlemişti; test düzeltildi.

### Yazarken Photon da sorulur (v1.2.2, 11.11.2026)

- maintainer: v1.2.1'den sonra da "marmarakoy" YAZARKEN (Enter'sız) yalnız Doğansaray çıkıyordu; "marmarakoy bandırma"da liste
  kapanıyordu (canlıda tekrar edildi). Yazarken yalnız Open-Meteo soruluyordu ve o Bandırma'daki Marmarakoy'ı bilmiyor.
- Yazarken artık Open-Meteo + **Photon** (`photon.komoot.io`, OpenStreetMap; otomatik tamamlama için yapılmış, adil kullanım)
  birlikte; Enter'da bunlara Nominatim eklenir. Photon'dan yalnız yerleşim yerleri alınır (sokak, meydan, dükkân, durak
  elenir). Photon dili: EN/DE arayüzde en/de, TR/RU'da yerel ad. maintainer'in seçimi (AskUserQuestion): "Photon ekle".
- Birleşim `mergeSearchResults`: "Marmarakoy" / "Marmarakoy Mahallesi" gibi aynı yer (biri öbürünün başı, ~3 km) bir kez;
  yerel il adından gelen resmi sonuç (Urfa → Şanlıurfa, `oncelikli`) ve yazılan kelimeyle başlayanlar öne. v1.2.1'in
  ad sıralaması Enter'da "urfa"yı Urfat'a çeviriyordu; öncelik işaretiyle düzeldi.
- CSP `connect-src`'ye `https://photon.komoot.io` eklendi: `index.html` meta + `kurulum/nginx-gecmis...conf`. Canlı
  vhost depodakinden farklı (HSTS var, X-Robots-Tag yok — başkası değiştirmiş); bu yüzden canlıya dosya KOPYALANMAZ,
  yalnız CSP satırına adres eklenir (root betiği, nginx -t + otomatik geri alma).

### Enter'da iki kaynak birlikte (v1.2.1, 11.11.2026)

- maintainer: "marmarakoy" yazınca yalnız Doğansaray (Sarıkaya, Yozgat) çıkıyordu; Bandırma'daki Marmarakoy ancak "marmarakoy bandırma"
  yazılınca bulunuyordu. Neden: Open-Meteo (GeoNames) Bandırma'daki Marmarakoy'ı bilmiyor, "marmarakoy"ı Doğansaray'ın eski adı
  sayıyor; Nominatim yalnız Open-Meteo BOŞ dönerse soruluyordu.
- Artık Enter'da (klavyenin "ara" tuşu) Open-Meteo ve Nominatim BİRLİKTE sorulur, `mergeExplicitResults` ile birleşir: aynı
  yer (aynı sade ad, ~3 km) bir kez; adı yazılan ilk kelimeyle başlayanlar öne, kendi aralarında kaynak sırası (önce
  Open-Meteo); en çok 10. Bir kaynak düşerse öbürünün sonucu gösterilir; hiç sonuç yoksa düşen kaynağın hatası (önce 429).
- Yazarken DEĞİŞMEDİ: yalnız Open-Meteo (Nominatim politikası otomatik tamamlamayı yasaklar). Nominatim sonucu oturum
  boyunca saklanır (politika: "Results must be cached"), en çok 50 kayıt. gelecek.rosesunweather.com ile aynı mantık.

### Yerel il adları: Urfa / Antep / Maraş / Afyon (v1.1.3, 10.10.2026)

- Open-Meteo Geocoding "Urfa" için Şanlıurfa'yı HİÇ döndürmüyor (count=8/20: Urfat, Urfar, Urfahr…); "Antep" Endonezya/Rusya,
  "Maraş" Peru döndürüyor, "Afyon"da havalimanı şehrin önünde (10.10.2026 ölçümü). `history-api.js` `YEREL_IL_ADLARI`: yazılan ad
  tam olarak bu kısa adlardan biriyse resmi ad (Şanlıurfa, Gaziantep, Kahramanmaraş, Afyonkarahisar) da aynı anda sorulur ve en iyi
  sonucu başa konur; resmi sorgu başarısızsa asıl sonuçlar aynen kalır. Yazarken de çalışır; eşleme dışı aramada tek istek (birim testi).
  gelecek.rosesunweather.com ile aynı tablo.

### Telefonda klavye açıkken konum araması (v1.1.2, 10.10.2026)

- maintainer (Samsung A55): arama kutusuna dokununca öneriler klavyenin altında kalıyordu. Yalnız
  dokunmatik + < 720 px + klavye gerçekten açıkken: kutu `visualViewport` tepesine (12 px), liste kalan
  görünür yüksekliği kullanır (en az 120 px, fazlası içinde kayar); hizalıysa sayfa oynamaz; elle
  kaydırmaya saygı; öneriye dokunurken odak korunur; seçimde klavye kapanır, çip görünür. Geçici alt
  boşluk (`#klavyeBoslugu`) yalnız odakta; kaydırma çapası (`overflow-anchor`) odak boyunca kapalı
  (liste kapanınca Chrome sayfayı liste boyu kadar kaydırıyordu). gelecek.rosesunweather.com ile aynı.
  Kilit `tests/gecmis-klavye-arama.e2e.mjs` (5 genişlik × 3 dil, Android iki klavye kipi, masaüstü: 170/0).

### Konum aramasında "Ara" düğmesi yok (v1.1.1, 10.10.2026)

- maintainer: yazarken öneriler zaten geliyor; ayrı "Ara" düğmesi kaldırıldı (gelecek.rosesunweather.com
  ile aynı). Arama kutusu satırı tek başına tam genişlik. **Açık arama sürer:** Enter / telefonda
  klavyenin "ara" tuşu (`enterkeyhint="search"`) — Open-Meteo boş dönerse Nominatim yedeği yalnız
  bu yolda sorulur (otomatik tamamlamada asla). `bi-search` ikonu kullanılmadığı için ikon alt
  kümesi yeniden derlendi (38 ikon; `ikon-derle.cjs --kontrol` önce "Fazla: bi-search" ile kırmızıydı).

### Telefonda sonuca kaydırma ve "En üste dön" (v1.1.0, 06.10.2026)

- **Göster sonrası kaydırma (yalnız < 720 px; CSS'teki geniş ekran kırılımı):** Göster (dokunma
  ya da klavyenin Git/Enter'ı) ve hata kutusundaki Tekrar dene ile başlayan yükleme bitip sonuç
  veya hata DOM'a yazıldıktan SONRA `scrollIntoView` ile yumuşakça kaydırılır (`revealOnMobile`).
  Sabit zamanlayıcı yok; sıra numarası tutmayan geç yanıt kaydırmaz. Kart üstü
  `scroll-margin-top: max(12px, safe-area)` ile ekran kenarından 12 px aşağıda; hata kutusu
  `block: "nearest"` ile yalnız gerekirse görünür alana alınır. `prefers-reduced-motion`'da anında.
- **Kaydırmayan yollar:** açılıştaki otomatik yükleme (paylaşım/geri dönüş bağlantısı), aramadan
  konum seçimi ve takvimden seçim — takvimden sonra yılı elle düzeltmek olağan akış
  (05.10.2026 dolu kutu kilidi), form ekrandan kaçmamalı. Masaüstü ve yatay telefon (≥ 720 px)
  davranışı değişmedi.
- **En üste dön (`#ghScrollTop`):** ana uygulamanın v10.7.85 düğmesiyle birebir — 42 px yuvarlak,
  sağ alt 14 px + `safe-area-inset-bottom`, `scrollY > 320`'de .72 opaklıkla belirir, passive +
  rAF kısıtlı tek dinleyici, dokununca yumuşakça tepeye (reduced-motion'da anında), TR/EN/DE
  etiket. Tek fark z-index (25: üst çubuk 10 < düğme < bildirim 30). Ana uygulama kuralı
  değişirse `gecmis-mobil-kaydirma.e2e.mjs` G bölümü farkı yakalar.

## Güvenlik ve gizlilik

CSP (meta + Nginx başlığı) `default-src 'none'; script-src 'self'; style-src 'self'; connect-src`
yalnız üç servis; `frame-ancestors 'none'`. `innerHTML` yok (test kapısı denetler).
Analitik/izleme yok. Nominatim yalnız açık aramada ve Open-Meteo sonuç vermezse
(kullanım politikası: otomatik tamamlama yasak). GPS yalnız düğmeyle istenir.

## Önbellek

Service worker YOK (ilk sürüm bilinçli olarak önbelleksiz). Ağ istekleri
`cache: "no-store"`; aynı oturumda tekrar için 24 kayıtlık bellek içi önbellek.
Nginx tüm dosyalara `Cache-Control: no-cache` (ETag ile yeniden doğrulama).
Ana uygulamanın SW kapsamı `./` (kendi origin'i); bu alt alan adını kapsayamaz.

## Testler

```bash
node --test gecmis/tests/gecmis-birim.test.mjs gecmis/tests/gecmis-guvenlik.test.mjs   # ağsız
node gecmis/tests/gecmis-e2e.test.mjs [kanit]          # Chrome + gerçek API + CDP hata simülasyonu
node gecmis/tests/ana-uygulama-dugme.e2e.mjs [kanit]   # ana uygulamadaki düğme (yerel kopya)
node gecmis/tests/gecmis-yayilim.e2e.mjs [yerel|url] [kanit]   # Canlı Hava İçin + paylaş ipucu
node gecmis/tests/ana-uygulama-yayilim.e2e.mjs [kanit] # geri dönüş içe alma + duyuru + vurgu
node gecmis/tests/gecmis-ui-regresyon.e2e.mjs [yerel|url]      # tema menüsü katmanı + tarih kutuları
node gecmis/tests/gecmis-mobil-saatlik.e2e.mjs [yerel|url]     # saatlik kart çakışma kilidi
node gecmis/tests/gecmis-mobil-kaydirma.e2e.mjs [yerel|url] [kanit]  # Göster → kaydırma + En üste dön (fixture, ağsız)
node gecmis/tests/global-matris.mjs <kanit>            # 8 kıta 01.01.1940 + sınırlar + DST (gerçek API)
node tests/gecmis-dugmesi-v10.8.71.test.cjs            # ana uygulama kilidi (kontrat takımında)
```

## Yayın

1. Hosting DNS: `gecmis` A kaydı → `203.0.113.10`.
2. `sudo bash gecmis/kurulum/gecmis-root-setup.sh` (webroot + vhost + ayrı sertifika;
   canlı/TEST vhost, sertifika ve içerik SHA'sı öncesi-sonrası doğrulanır).
3. `bash gecmis/deploy-gecmis.sh` (whitelist paket, testler fail-closed, yalnız
   `/var/www/rosesunweather-history`; `GH_GECMIS_DRY_RUN=1` ile yalnız paket).

Geri alma: `/etc/nginx/sites-enabled/rosesunweather-history` linkini kaldırıp
`nginx -t && systemctl reload nginx`; ana uygulamada TEST'i önceki commit'ten
`GH_DEPLOY_TARGET=test GH_DEPLOY_REF=<sha> ./deploy_all.sh` ile yeniden yayımlamak.

## Lisans ve atıf

Hava verisi: [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0) — sonuç kartında
ve bilgi panelinde "Weather data by Open-Meteo.com" bağlantısı. ERA5/ERA5-Land:
Copernicus Climate Change Service (C3S). Yer arama: GeoNames (Open-Meteo Geocoding),
© OpenStreetMap katkıcıları (Nominatim, ODbL). İkonlar: Bootstrap Icons (MIT).
**Not:** Open-Meteo'nun ücretsiz API'si ticari olmayan kullanım içindir; RoseSun
reklam/abonelik/ticari tanıtım tarafına geçerse Historical API için ücretli lisans
ayrıca değerlendirilmelidir.
