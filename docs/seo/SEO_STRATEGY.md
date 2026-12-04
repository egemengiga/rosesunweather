# RoseSun Weather — SEO Mimarisi ve Büyüme Stratejisi

## 1. Uygulanan Mimari (Faz 1 — v10.9.44)

1. **Tek Kanonik SPA + İndekslenebilir Statik Destek Sayfaları:**
   - Ana etkileşimli uygulama (`https://rosesunweather.com/`) temiz `<title>`, `<meta name="description">`, `canonical`, 5 yönlü `hreflang`, `<head>` içi OG/Twitter kartları (ilk ~1,5 KB), `Organization + WebSite + WebApplication` JSON-LD ve `<noscript>` + footer içi bağlantılarla arama motorlarına tam sinyal verir.
   - Uygulama sürüm numarası `<title>` dışına alındı ve `<meta name="gh-version">` + `GH_APP_VERSION` üzerinden takip edilmeye başlandı (`robots`, `manifest`, SW ve tüm dahili sürümler korundu).
2. **Çok Dilli SEO (`hreflang` Ağı):**
   - `/` (`tr`, `x-default`) ↔ `/en/` (`en`) ↔ `/de/` (`de`) ↔ `/ru/pogoda/` (`ru`).
   - `/ru/` (`ru/index.html`) sosyal önizleme ve `/?lang=ru` yönlendirme sözleşmesi (`noindex, follow`) bozulmadan korundu.
3. **Topikal Otorite & Özellik Sayfaları:**
   - 9 adet sade, hızlı (~2–3 KB sıkıştırılmış HTML + paylaşımlı 1,5 KB `seo-pages.css`), reklamsız/takipsiz statik özellik ve rehber sayfası yayımlandı ve `sitemap.xml` / `llms.txt` ile bağlandı.
4. **Nginx & HTTP Katmanı:**
   - Gerçek `404` durumu (`error_page 404 /404.html`, `try_files $uri $uri/ =404`), `/tr/` → `/` `301`, diskten `sitemap.xml` ve `robots.txt` + `llms.txt` sunumu, `gzip_types` kapsamlı sıkıştırma (`.js`, `.css`, `.svg`, `.json`, `.webmanifest`, `.xml`).
   - `test.rosesunweather.com` üzerindeki tüm sayfalar `X-Robots-Tag: noindex, nofollow, noarchive` + `robots.txt Disallow: /` + HTML `noindex` ile korunur; `sitemap.xml` TEST ortamında yayından çıkarılır.
5. **Geçmiş Alt Alan Adı (`gecmis.rosesunweather.com`):**
   - `canonical`, `og:locale`, `og:image:alt`, `twitter:title`, `twitter:description`, `WebPage + WebApplication` JSON-LD, `gecmis/sitemap.xml` ve ana uygulamaya çapraz bağlantılar eklendi (strict CSP `script-src 'self'` ve `style-src 'self'` korunarak `gecmis-guvenlik.test.mjs` güncellendi).

## 2. Şehir / Konum Sayfaları — Faz 2 Teknik Tasarımı (Canlıya Çıkarılmadı)

Kullanıcı kuralı §7 ve §2 uyarınca:
> *"Sağlıklı, önbellekli ve doğru veri sunumu mevcut mimariyle mümkün değilse şehir sayfalarını yayımlama. Bunun yerine teknik tasarımını ve eksiklerini raporla."*

### Mevcut Mimari Kısıtı
- RoseSun Weather sunucu tarafı veritabanı veya arka plan veri toplama servisi olmadan çalışan saf statik bir istemci uygulamasıdır (`index.html` + istemci JS modülleri).
- Canlı meteoroloji füzyonu (Core 3 Open-Meteo + EUMETSAT H-SAF / Cloud Mask + RainViewer + 15 günlük/saatlik grafikler) tarayıcıda gerçek zamanlı hesaplanır.
- Sabit bir statik HTML sayfasına anlık hava verisi gömülmesi: (a) tazelenmeyen arka plan servisi olmadan bayat/yanlış hava durumu riski yaratır; (b) bot taramaları sırasında Open-Meteo / harici API kota korumasına gereksiz yük bindirebilir.

### Önerilen Faz 2 Güvenli Tasarım
1. **Zamanlanmış Sunucu Önbellek Üreticisi (`systemd timer`, örn. 30–60 dk):** İstanbul, Ankara, İzmir, Bursa, Antalya, Bandırma, Bremen ve Berlin için tekil/paylaşımlı Open-Meteo + ECMWF/ICON çıktısını yerel JSON önbelleğine (`/var/cache/rosesun-city/`) yazar; kullanıcı veya arama botu doğrudan API'ye çağrı atmaz.
2. **İstatik/Önceden Render Edilmiş Sayfa Şablonu:** `/hava-durumu/<sehir-slug>/` statik HTML çıktısı üretirken son güncelleme zamanını (`dateModified`, `TTL`), yerel saat dilimini ve veri kaynağını açıkça gösterir; etkileşim için `/#<lat>,<lon>` bağlantısıyla tam SPA'ya aktarır.
3. **Eklenecek Doğrulamalar:** Bayat önbellek eşiği (`>3 saat` ise uyarı/kısıtlı görünüm), sıfır tarayıcı kotası sızıntısı ve mevcut `gecmis` / ana SPA ile tutarlı hava karar motoru uyumu.
