# GÜNDÜZ METAR VE SAHA DOĞRULAMA — PİLOT RAPOR
**Tarih:** 17.08.2026  
**Durum:** Keşif/pilot; bilimsel validasyon seti değildir.

## 1. METAR yorumlama uyarısı

METAR ile uydu rasterını kıyaslarken kodları doğrudan "% bulut" saymak hatalı sonuç üretebilir:

- **CAVOK:** yalnız "gökyüzü tamamen açık" demek değildir. Görüş, anlamlı hava olayı ve operasyonel seviyenin altındaki bulut/CB/TCU koşullarını birlikte ifade eden havacılık kısaltmasıdır; daha yüksek bulutların yokluğunu garanti etmez.
- **NCD:** otomatik gözlem sisteminin kendi algılama kabiliyeti içinde bulut saptamadığını bildirir; bütün gök kubbenin kesin %0 bulutlu olduğu anlamına gelmez. Sensör menzilini bütün istasyonlar için sabit bir `12.000 ft` değeri olarak varsaymamak gerekir.
- **AUTO:** raporun otomatik üretildiğini belirtir. Tek başına raporu değersiz yapmaz; fakat cihazın raporlayabildiği değişkenler ve kalite bayrakları dikkate alınmalıdır.
- `FEW/SCT/BKN/OVC` katmanları oktasal **kategori** bilgisidir. Bunları `%20/%45/%75/%100` gibi tek sayıya çevirmek sadece yaklaşık bir proxy'dir.

Bu nedenle sayısal kalibrasyonda en güvenli örnekler; açık bulut katmanı bildiren, gözlem türü bilinen ve uydu zamanına yakın METAR'lardır. "Sadece Türk / sadece insan gözlemi" gibi coğrafi bir kural bilimsel kriter değildir.

## 2. Mevcut altı örnek

Aşağıdaki yüzde karşılıkları METAR kategorilerinin yaklaşık orta noktaları olarak kullanılmıştır; "gerçek yüzde" değildir.

| İstasyon | METAR proxy | EUMETSAT yerel raster | Işınım-türevli | Core 3 | Not |
|---|---:|---:|---:|---:|---|
| LTFJ | 75 (`BKN030`) | 78 | 61 | 47 | Maske bu örnekte METAR kategorisine yakın |
| LTFM | 75 (`BKN025`) | 51 | 0 | 34 | Işınım güneş açıklığında ciddi düşük sapmış olabilir |
| LTAC | 45 (`SCT040 SCT100`) | 7 | 5 | 40 | Core 3 kategoriye daha yakın |
| LTBA | 20 (`FEW035`) | 69 | 15 | 46 | Raster ile gök-kubbe ölçüsü ciddi ayrışıyor |
| LTBR | 45 (`SCT040`) | 13 | 0 | 10 | Üç kaynak da farklı derecede düşük |
| LTAN | 75 (`SCT040 BKN100`) | 3 | 0 | 30 | Yüksek/çok katmanlı bulut raster yerel payında temsil edilmeyebilir |

## 3. Bu tablodan gerçekten ne çıkar?

Yaklaşık proxy yüzdeleriyle kaba MAE hesabı:

- Core 3: **30.0 puan**
- EUMETSAT yerel raster payı: **36.3 puan**
- Işınım-türevli bulut etkisi: **42.3 puan**

Bu hesap iki nedenle yalnız bir "sanity check"tir:

1. METAR katman oktası ile uydu raster alan payı aynı fiziksel değişken değildir.
2. Altı örnek, tek bir sabah/zaman dilimi ve sınırlı coğrafyadan gelir; ağırlık optimizasyonu için çok küçüktür.

Dolayısıyla eski "Cloud Mask çok daha üstün; %70–80 ağırlık verilmelidir" sonucu **geri çekilmiştir**. v10.7.34 adayında gündüz maskesi %50 Core 3 / %50 maske ile muhafazakâr pilot olarak açılır. Gece mevcut maske davranışı regresyon yaratmamak için korunur.

## 4. Örnekli/Bandırma çıkarımı

Örnekli örneği yine değerlidir: noktasal güneş ışınımı parçalı bulutta güneş diski açıklığa denk geldiğinde "çok açık" sinyal üretebilir. Bu nedenle gündüz Cloud Mask'i sisteme katmak mantıklıdır. Fakat çözüm, radyasyon yüzdesini bir başka tek ölçümle %100 değiştirmek değil; **Core 3 + uzamsal maskeyi birleştirip DNI'yı doğrudan güneş sinyali olarak kullanmaktır**.

## 5. Sonraki doğrulama

Daha güçlü bir ağırlık kararı için en az onlarca/tercihen yüzlerce eşzamanlı örnek toplanmalı ve örnekler şu gruplara ayrılmalıdır: gündüz/gece, kıyı/iç kesim, alçak/yüksek bulut, tek/çok katman, uydu görüş açısı, AUTO/manuel METAR, Cloud Mask valid-pixel oranı. Ağırlık ancak bu ayrımlarda tutarlı kazanç gösterirse yükseltilmelidir.
