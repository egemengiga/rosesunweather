# Gölge Mod Kalibrasyon Vakaları — H40B / ECCC

Bu dosya, v10.7.68 gölge döneminde **gerçek sahada** yakalanan anlaşmazlık
vakalarını tutar. Amaç: v10.7.69/70'te H40B ve ECCC'ye karar ağırlığı verilirken
tahmine değil ölçüme dayanmak.

**Kural:** buraya kayıt eklemek karar ağırlığını DEĞİŞTİRMEZ. Ağırlık kararı
ancak yeterli vaka biriktikten sonra, ayrı bir turda verilir.

---

## AMASRA — 28.08.2026, ~12:00 TSİ

```
ground_truth: unverified
```
**Yer istasyonu / METAR teyidi veya kullanıcının bizzat gözlemi YOKTUR.**
Aşağıdaki tablo çoklu kaynak anlaşmazlığıdır, kesin yer gerçeği değildir.
İleride METAR veya kullanıcı teyidi gelirse bu alan güncellenir.

**Vakanın değeri:** RainViewer'ın yağış ekosu gösterdiği konumda H40B `dry`
kaldı. Bu, H40B'nin radarın birebir yerine geçmediğine dair ilk somut işaret.

| Kaynak | Değer | Yorum |
|---|---|---|
| RainViewer (eski, v10.7.66) | ~28 dBZ, radar skoru 58 | "Konum üzerinde yağış ekosu" |
| **H40B (yeni)** | **`dry`, Quality 46/100** | **konumda yağış göstermiyor** |
| wttr.in | 2.0 mm, yağış bildiriyor | dış referans |
| ECMWF | 0.9 mm / %96 | yağış tarafında |
| GFS | 0.9 mm / %100 | yağış tarafında |
| ICON | 1.1 mm / %73 | yağış tarafında |

Core 3 **3/3 yağış tarafında**. Saatlik: 12:00 → 1.0 mm, 13:00 → 2.4 mm,
14:00 → 2.1 mm; model uyumu %90. Bu diziler eski ve yeni sürümde **aynı** —
yani RainViewer'ın sökülmesi Core 3 tahmin dizilerini bozmadı.

### Bu vakanın kanıtladığı üç şey

1. **H40B'yi `%0` gölge modda tutmak doğruydu.** Karar ağırlığı verilmiş olsaydı
   bu konumda yağışı bastırabilirdi.
2. **`quality < 50 → veriyi at` gibi kaba bir kural YANLIŞ olurdu.** Burada
   kalite 46 ve değer `dry` iken **RainViewer, wttr ve Core 3 yağışı birlikte
   destekliyordu**. Yani düşük kalite "yağış yok" demek değil, "bu ölçüm
   belirsiz" demektir. Kalite bir KAPI değil, güven azaltıcı bilgidir.
   (Bremen 28.08 vakası ters yönden aynı şeyi gösterdi: kalite 46 iken H40B
   4.7 mm/h ile yağış bildirmiş, wttr "Light rain shower" ile aynı yöne
   işaret etmişti.)
3. **H40B, RainViewer'ın mekânsal hassasiyetini karşılamıyor görünüyor.**
   Özellikle küçük ve lokal yağış hücrelerinde radarın çözünürlüğü daha ince.
   Uydu yağış tahmini daha kaba bir ölçektedir; bu bir kusur değil, ürünün
   doğası. **Bu çıkarım tek vakaya dayanır**; ağırlık kararı için daha fazla
   örnek gerekir.

**Kayıt disiplini:** bu dosyada "gerçekte yağış vardı" gibi yer-gerçeği
ifadeleri KULLANILMAZ. Elimizdeki şey kaynakların ne dediğidir. Yer istasyonu,
METAR veya kullanıcı teyidi olmadan hiçbir kaynak hakem ilan edilemez —
RainViewer dahil.

### Karar motoru bu vakayı yine de doğru kurtardı

Eski sürüm ana metni "Lokal Hafif Yağış / Mikro Geçiş … radar 28 dBZ" diyordu.
Yeni sürüm "Dış anlık teyit yağış bildiriyor" dedi ve modeller 3/3 yağış
gösterdiği için **karar yine yağış tarafında kaldı**. Yani gözlem kaynağı
değişse de kullanıcıya verilen tavsiye bozulmadı.

### Practical Blend farkı: %71 → %89

Ham formülle doğrulandı; **fark yalnız ağırlık normalizasyonundandır**, gizli
bir değişiklik yoktur.

```
ESKİ (v10.7.66, sabit 30/60/10):
  core=90, radar=58, wttr=90
  90×0.30 + 58×0.60 + 90×0.10 = 27 + 34.8 + 9 = 70.8 → 71   ✔ ekrandaki değer

YENİ (v10.7.68, gözlem yok → normalize):
  radar payı (0.60) TAMAMEN çıkarılır, kalanlar yeniden normalize edilir
  wCore = 0.30 / (0.30+0.10) = 0.75
  wWttr = 0.10 / (0.30+0.10) = 0.25
  90×0.75 + 90×0.25 = 90                                     ≈ ekrandaki 89

KONTROL — normalizasyon OLMASAYDI (v10.7.66'nın hatası):
  90×0.30 + 0×0.60 + 90×0.10 = 36
  Yani Core 3 %90 yağış derken sonuç %36'ya ezilirdi.
```

Bu son satır, normalizasyonun neden zorunlu olduğunun kanıtıdır.

### v10.7.69/70 için not

Bu vaka, H40B'ye **ECCC ile aynı ağırlığın verilemeyeceğini** gösteriyor.
ECCC gerçek radar mozaiğidir; H40B uydu tahminidir. İkisini aynı kefeye koymak
bu tür lokal hücrelerde yağışı kaçırmaya yol açar.

---

## ✅ KAPANDI — kalite artık kapı değil, güven çarpanı

**Karar (28.08.2026, kullanıcı):** düşük kaliteli H40B ölçümü **elenmez**;
korunur ve yalnız güveni düşürülür.

Önceki kod `Quality_index < 35` olan ölçümü `low_quality` sayıp tamamen eliyor,
model yedeğine düşüyordu. Posof'ta H40B gerçekten veri döndürüyordu
(`rain_rate=0`, `Q=33`) ama kaynak yok sayılıyordu.

**Ayrım netleşti:**

| Soru | Cevap | Neyi belirler |
|---|---|---|
| Kaynak veri verdi mi? | evet / hayır | **kaynak seçimini** |
| Bu veriye ne kadar güveniyoruz? | sürekli değer | **ağırlığı** |

`Q34` ile `Q35` arasında fizikte uçurum yoktur; yazılımda bir anda
"kaynak var" → "kaynak yok" olması kötü modellemedir.

**Yeni davranış:** `quality < 35 → korunur + düşük güven` (`guvenCarpani 0.3`).
`best_match` yedeği **yalnızca** kaynak gerçekten veri vermediğinde, endpoint
başarısız olduğunda veya değer bozuk/`NaN` olduğunda devreye girer.

**Arayüz:** kalite rozeti düşük güvende amber renkte ve `· düşük güven` etiketi
taşır. Artık "doğrudan gözlem yok" DENMEZ — gözlem vardır, yalnız belirsizdir.

**Deterministik kilitler** (`tests/reality-precip.test.cjs`, 76 kontrol):

```
Q=100  -> korunur, guvenCarpani 1
Q=46   -> korunur (Bremen/Amasra), kısmi güven
Q=33   -> korunur (Posof), düşük güven, FALLBACK YOK, kaynak h40b kalır
değer bozuk / features boş -> fallback serbest
düşük kalite -> ağırlık payı 0 < x < 0.6
```

Posof altın vakası artık `ATLANDI` değil; **tam kaynak sözleşmesine tabi.**

**Yan etki (beklenen):** kalite artık elemediği için iz seviyesi ve düşük
güvenli sinyaller de `wet` olarak gelir (ör. Kastamonu `0.1 mm/h`, `Q33`).
Gölge modun tanımı gereği bunlar hero'yu veya rozeti tetiklemez. Altın vaka
negatif kontrolü bunu bilerek ayırır: karar beklentisi yalnız **anlamlı miktar
(≥0.3 mm/h) ve yüksek güven (≥50)** varsa uygulanır, aksi halde nedeni
yazılarak atlanır. Karar beklentisinin tamamı, kaynak aktive edildiğinde
(v10.7.69/70) eklenecek.

---

## ✅ KAPANDI — zoom-out'ta kaplama kayboluyordu

**Belirti:** kullanıcı yakınlaştırmayı azaltınca yağış katmanı yok oluyordu.

**Kök neden ölçüldü:** Leaflet sarmalı (world copies) açıkken zoom-out'ta WMS
`BBOX`'ı ±180'i aşıyor ve sunucu hata döndürüyor.

```
BBOX 38,26,42,30       -> HTTP 200, PNG
BBOX 38,190,42,200     -> HTTP 404      ← zoom-out'ta oluşan durum
BBOX 38,-200,42,-190   -> HTTP 200
```

WMS'in kendisi her zoom seviyesinde sağlıklı: `zoom~10` ile `zoom~2` arasında
tüm istekler 200 ve geçerli PNG döndü. Sorun sunucuda değil, geçersiz BBOX'ta.

**Düzeltme:** zemin ve kaplama artık `noWrap: true` ve
`bounds: [[-85,-180],[85,180]]` kullanıyor. İkisinin aynı sarmal davranışını
paylaşması şart — yoksa görsel olarak da kayarlar. Teste bağlandı.

---

## POSOF — 28.08.2026, ~11:45 TSİ

**Vakanın değeri:** aynı ekranda üç sinyal bir aradaydı ve birbirine karışmadı.

| Sinyal | Değer |
|---|---|
| H40B | `dry`, Quality 49/100 |
| Open-Meteo current | `weather_code=2` (parçalı bulutlu), 0 mm |
| Saatlik | 16:00 → kod 80, 0.5 mm %83 · **17:00 → kod 95 (thunder), 0.9 mm %95** |
| wttr.in | `"Thundery outbreaks in nearby"` |

Hero "Şu An: Gök Gürültüsü / Şimşek İhtimali" gösterdi. Tetikleyici forensic
olarak izlendi (`index.html:8967-8972`):

```
modelThunderRisk   = FALSE   (current weather_code = 2)
wttrThunderSupport = TRUE    ("thundery" deseni eşleşti)
thunderstormDirect = modelThunderRisk || wttrThunderSupport → TRUE
```

**Gelecekteki saatlik thunder "Şu An"a taşınmıyor** — `anyHourlyThunder`
`summarizeSegment` içindedir, hero'da kullanılmaz. Bu yönden zincir temiz.

**Açık kalan incelik:** wttr `"in nearby"` diyor, yani *yakın çevrede*. Regex bu
konumsal niteliği görmezden geliyor ve sinyal "Şu An" başlığına taşınıyor.
Yanlış pozitif değil (model 17:00'de kod 95 veriyor, risk gerçek) ama konumsal
nitelik kayboluyor. Öneri: `nearby|vicinity|in the area` nitelemesini ayırıp
"yakın çevrede gök gürültüsü ihtimali" olarak sunmak. **Kullanıcı onayı
beklemektedir; v10.7.68'de değiştirilmedi.**

---

## Toplanmaya devam edecek vaka tipleri

- **`nearby_precipitation`:** New York (28.08.2026) — kart "konumda yağış yok"
  derken haritada deniz üzerinde yakın eko görünüyordu. "Konumda kuru ama yakın
  çevrede yağış" ayrı bir durum olarak karar motoruna kazandırılabilir.
  **v10.7.68'e sokulmadı**; önce veri biriktirilecek.
- H40B `wet` derken Core 3 kuru olan ters vakalar (henüz yakalanmadı).
- ECCC ile H40B'nin aynı anda kapsadığı bir sınır bölgesi karşılaştırması.
