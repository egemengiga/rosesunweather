# RoseSun Weather — Search Console, Bing & Yandex Webmaster Kurulum Kılavuzu

Canlı DNS ve webroot taramasında (`dig +short TXT rosesunweather.com`, `gecmis.rosesunweather.com`) şu an aktif bir arama motoru doğrulama kaydı bulunmamaktadır. İndeksleme takibi ve sitemap gönderimi için aşağıdaki adımları uygulayın:

## 1. Google Search Console (`rosesunweather.com` & `gecmis.rosesunweather.com`)

1. [Google Search Console](https://search.google.com/search-console) üzerinden **Domain Property** (`rosesunweather.com`) ekleyin — bu sayede hem `rosesunweather.com` hem `gecmis.rosesunweather.com` kapsanır (alternatif olarak URL-prefix ile `https://rosesunweather.com/` ve `https://gecmis.rosesunweather.com/` ayrı ayrı eklenebilir).
2. Domain sahipliği için **DNS TXT** doğrulamasını tercih edin (HTML/meta kalabalığı yaratmaz ve yeniden deploy'larda silinmez). HTML dosyasıyla doğrulama tercih edilirse dosyanın `deploy_all.sh` `WHITELIST` dizisine eklenmesi gerekir (`rsync --delete-delay` aksi halde siler!).
3. Doğrulama sonrası **Site Haritaları (Sitemaps)** bölümünden ikisini gönderin:
   - `https://rosesunweather.com/sitemap.xml`
   - `https://gecmis.rosesunweather.com/sitemap.xml`
4. **URL İnceleme (URL Inspection)** ile aşağıdaki öncelikli URL'ler için dizine ekleme isteyin:
   - `https://rosesunweather.com/`
   - `https://rosesunweather.com/en/`
   - `https://rosesunweather.com/de/`
   - `https://rosesunweather.com/ru/pogoda/`
   - `https://gecmis.rosesunweather.com/`
5. **TEST Ortamı Kontrolü:** `https://test.rosesunweather.com/` **eklenmemelidir**; `X-Robots-Tag: noindex, nofollow, noarchive` ve `robots.txt Disallow: /` sayesinde Google dizinine girmeyecektir.

## 2. Bing Webmaster Tools & IndexNow (Opsiyonel)

1. [Bing Webmaster Tools](https://www.bing.com/webmasters) hesabına Google Search Console'dan tek tıkla içe aktarım yapın veya DNS CNAME/TXT doğrulaması uygulayın.
2. `https://rosesunweather.com/sitemap.xml` ve `https://gecmis.rosesunweather.com/sitemap.xml` haritalarını gönderin.

## 3. Yandex Webmaster (`ru/pogoda/` ve Global Trafik İçin Önemli)

1. [Yandex Webmaster](https://webmaster.yandex.com/) üzerinden `https://rosesunweather.com/` mülkünü DNS TXT ile doğrulayın.
2. `https://rosesunweather.com/sitemap.xml` haritasını ekleyin; Rusça merkez sayfa olan `/ru/pogoda/` ve `/ru/` ayrımının Yandex tarafından doğru kanonikleştirildiğini **Indexing → Pages in search** ekranından kontrol edin.

## 4. Yayın Sonrası İlk 14 Gün Kontrol Listesi

- Search Console → **Sayfalar (Pages):** Soft 404 veya Yinelenen Kanonik (Duplicate without user-selected canonical) hatası 0 olmalı.
- Search Console → **Uluslararası Hedefleme / Zengin Sonuçlar:** `Organization`, `WebSite`, `WebApplication`, `FAQPage`, `BreadcrumbList` geçerli okunmalı.
- Geçmiş alt alan adında (`gecmis.rosesunweather.com`) eski `noindex` sonrası ilk dizinlenme görünümünü doğrulayın.
