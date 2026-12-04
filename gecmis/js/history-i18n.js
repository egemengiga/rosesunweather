/* RoseSun Weather · Geçmiş — TR / EN / DE / RU metinleri, WMO etiketleri ve
 * birim biçimlendirme. Terimler ana uygulamanın sözlüğüyle aynıdır
 * (index.html `weatherMap` ve UI_EXACT en/de).
 *
 * BİRİM KURALI (ana uygulamayla aynı, index.html convertUnitsInText):
 *   °C ↔ °F ve km/sa ↔ mph dönüştürülür; yağış (mm), kar (cm) ve basınç (hPa)
 *   bilinçli olarak dönüştürülmez. Dönüşüm YALNIZ bu dosyadaki biçimleyicilerde
 *   yapılır; model değerleri her zaman metrik kalır.
 */

export const SUPPORTED_LANGUAGES = ["tr", "en", "de", "ru"];
export const LOCALES = { tr: "tr-TR", en: "en-GB", de: "de-DE", ru: "ru-RU" };

const S = {
  tr: {
    pageTitle: "Geçmiş Hava Durumu · RoseSun Weather",
    appTitle: "Geçmiş Hava Durumu",
    heroTitle: "Doğduğun gün hava nasıldı?",
    heroSub: "1940’tan bugüne, geçmişin gökyüzüne dön.",
    backToApp: "RoseSun Weather’a dön",
    liveCta: "Canlı Hava İçin",
    liveCtaLabel: "Canlı hava durumu için RoseSun Weather’a geç",
    shareHint: "Beğendiyseniz sağ üstteki Paylaş ile gönderebilirsiniz.",
    shareHintClose: "İpucunu kapat",
    language: "Dil",
    themeButton: "Görünüm ve Mevsim Teması",
    scrollTop: "En üste dön",
    schemeTitle: "Görünüm",
    schemeLight: "Açık",
    schemeDark: "Koyu",
    schemeSystem: "Sistem",
    seasonTitle: "Mevsim Teması",
    themeAuto: "Otomatik",
    themeAutumn: "Sonbahar",
    themeWinter: "Kış",
    themeSpring: "İlkbahar",
    themeSummer: "Yaz",
    themeDefault: "Klasik",
    temperatureUnit: "Sıcaklık birimi",
    distanceUnit: "Hız birimi",
    locationLabel: "Konum",
    searchPlaceholder: "Şehir, ilçe veya yer ara…",
    searchLabel: "Yer ara",
    useMyLocation: "Konumumu kullan",
    noLocation: "Henüz konum seçilmedi. Bir yer arayın veya konumunuzu kullanın.",
    searching: "Aranıyor…",
    searchNoResults: "Sonuç bulunamadı. Farklı bir yazım deneyin.",
    searchError: "Arama şu an yapılamadı. Lütfen tekrar deneyin.",
    searchTooShort: "En az 2 harf yazın.",
    gpsLocating: "Konum alınıyor…",
    gpsDenied: "Konum izni verilmedi. Bir yer arayarak devam edebilirsiniz.",
    gpsUnavailable: "Konum alınamadı. Bir yer arayarak devam edebilirsiniz.",
    gpsTimeout: "Konum zamanında alınamadı. Lütfen tekrar deneyin.",
    gpsUnsupported: "Bu tarayıcı konum özelliğini desteklemiyor.",
    gpsInsecure: "Konum yalnız güvenli (https) bağlantıda kullanılabilir.",
    myLocation: "Konumum",
    dateLabel: "Tarih",
    dayLabel: "Gün",
    monthLabel: "Ay",
    yearLabel: "Yıl",
    dayPlaceholder: "GG",
    monthPlaceholder: "AA",
    yearPlaceholder: "YYYY",
    openCalendar: "Takvimden seç",
    dateHint: "1 Ocak 1940’tan düne kadar herhangi bir gün.",
    showButton: "Göster",
    "date.incomplete": "Gün, ay ve yılı eksiksiz girin.",
    "date.format": "Tarihi GG / AA / YYYY biçiminde yazın.",
    "date.month-range": "Ay 1 ile 12 arasında olmalı.",
    "date.day-range": "Gün en az 1 olmalı.",
    "date.not-leap": "{year} artık yıl değil; o yıl Şubat 28 gün çeker.",
    "date.day-overflow": "{monthName} en fazla {max} gün çeker.",
    "date.before-archive": "Geçmiş hava arşivi 1 Ocak 1940’ta başlar; daha önceki günler için veri yok.",
    "date.today": "Bugün henüz bitmedi — bugünün havası için RoseSun Weather’a göz atın.",
    "date.future": "Bu tarih henüz gelmedi.",
    needLocation: "Önce bir konum seçin.",
    loading: "Geçmiş veriler getiriliyor…",
    "err.timeout": "Sunucu zamanında yanıt vermedi. Lütfen tekrar deneyin.",
    "err.network": "Bağlantı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.",
    "err.rate-limit": "Veri sağlayıcısının istek sınırına ulaşıldı (HTTP 429). Lütfen bir dakika sonra tekrar deneyin.",
    "err.server": "Veri sağlayıcısında geçici bir sorun var (HTTP {status}). Lütfen biraz sonra tekrar deneyin.",
    "err.client": "İstek kabul edilmedi (HTTP {status}).",
    "err.range": "Bu tarih veri arşivinin aralığı dışında ({min} – {max}).",
    "err.parse": "Sunucudan beklenmeyen bir yanıt geldi. Lütfen tekrar deneyin.",
    "err.shape": "Sunucudan beklenmeyen bir yanıt geldi. Lütfen tekrar deneyin.",
    "err.nodata": "Bu konum ve tarih için yeterli geçmiş veri bulunamadı.",
    "err.timezone": "Bu konumun saat dilimi belirlenemedi. Lütfen tekrar deneyin.",
    retry: "Tekrar dene",
    coordinates: "{lat} · {lon}",
    hemiN: "K",
    hemiS: "G",
    hemiE: "D",
    hemiW: "B",
    localTimeNote: "Saatler o günün yerel saatidir ({tz}, {offset}).",
    dstNote: "Bu gün saat değişikliği var ({from} → {to}); gün {n} saat sürüyor.",
    missingArchiveStart: "Arşiv 1 Ocak 1940 00:00 UTC’de başladığı için bu günün ilk {n} saati yok.",
    missingGap: "Bu gün için {n} saatlik veri eksik.",
    recentNote: "Son günlerin verisi ön veridir; ERA5 yeniden analizi yayımlandıkça (yaklaşık 5 gün gecikmeyle) küçük farklarla güncellenebilir.",
    cardMin: "En düşük",
    cardMax: "En yüksek",
    cardMean: "Ortalama",
    cardFeels: "Hissedilen",
    cardPrecip: "Toplam yağış",
    cardSnow: "Kar",
    cardHumidity: "Nem",
    cardWind: "En güçlü rüzgâr",
    cardPressure: "Basınç",
    cardSunshine: "Güneşlenme",
    cardSunrise: "Gün doğumu",
    cardSunset: "Gün batımı",
    cardCloud: "Bulutluluk",
    subDayAverage: "gün ortalaması",
    subFeelsRange: "en düşük – en yüksek",
    subPrecipHours: "{n} saat yağışlı",
    subNoPrecipHours: "yağışsız",
    subGust: "hamle {value}",
    subDirection: "yön {dir}",
    subSeaLevel: "deniz seviyesi",
    subDaylight: "gün ışığı {value}",
    polarDay: "Kutup gündüzü — güneş batmadı",
    polarNight: "Kutup gecesi — güneş doğmadı",
    variable: "değişken",
    noData: "Veri yok",
    partsTitle: "Günün bölümleri",
    "part.night": "Gece",
    "part.morning": "Sabah",
    "part.afternoon": "Öğle",
    "part.evening": "Akşam",
    partHours: "{n} saat",
    labelFeels: "Hissedilen",
    labelPrecip: "Yağış",
    labelHumidity: "Nem",
    labelWind: "Rüzgâr",
    labelGust: "Hamle",
    labelCloud: "Bulut",
    labelPressure: "Basınç",
    labelDew: "Çiy noktası",
    hoursTitle: "Saat saat",
    hoursShow: "{n} saatlik ayrıntıyı göster",
    hoursHide: "Saatlik ayrıntıyı gizle",
    share: "Paylaş",
    shareCopied: "Bağlantı panoya kopyalandı.",
    shareFailed: "Bağlantı kopyalanamadı.",
    shareText: "{place} · {date} — geçmiş hava durumu",
    infoTitle: "Bu veriler nereden geliyor?",
    infoReanalysis: "Geçmiş hava verileri yeniden analiz (reanalysis) verileridir. Meteoroloji istasyonları, uydu, atmosfer gözlemleri ve hava modelleri birleştirilerek geçmiş hava koşulları yeniden oluşturulur. Bu nedenle değerler belirli bir yerel istasyonun birebir ölçümü olmayabilir.",
    infoGrid: "Değerler, konumu çevreleyen yaklaşık 9–25 km’lik model hücresini temsil eder; bu yüzden dağ, kıyı ve vadi gibi yerel farklar yumuşamış olabilir.",
    infoSource: "Veri kaynağı: Open-Meteo Historical Weather API — ECMWF IFS (2017’den), ERA5 (1940’tan) ve ERA5-Land (1950’den) verilerinin en uygun birleşimi (best match).",
    infoCopernicus: "ERA5 ve ERA5-Land, Copernicus İklim Değişikliği Servisi (C3S) bilgileri kullanılarak üretilmiştir.",
    infoCodes: "Hava durumu ikonları WMO hava kodlarına göre seçilir; gün ve dilim özetlerinde en sık görülen durum esas alınır, yağış ayrıca belirtilir.",
    infoLicense: "Lisans",
    infoGeocoding: "Yer arama: Open-Meteo Geocoding (GeoNames) ve OpenStreetMap Nominatim · © OpenStreetMap katkıcıları",
    infoPrivacy: "Takip ve reklam yok. Konumunuz yalnız hava verisi ve yer adı için ilgili servislere gönderilir; cihaz konumu yaklaşık 1 km’ye yuvarlanır.",
    footerTagline: "Ücretsiz, Reklamsız, Takipsiz, Kar Amacı Olmayan, Deneysel, Açık Kaynak Hava Uygulaması",
    testBadge: "TEST",
    thunderNote: "Gün içinde gök gürültülü sağanak koşulları da var.",
    unitKmh: "km/sa",
    hoursShort: "sa",
    minutesShort: "dk"
  },
  en: {
    pageTitle: "Historical Weather · RoseSun Weather",
    appTitle: "Historical Weather",
    heroTitle: "What was the weather like on the day you were born?",
    heroSub: "Travel back to the skies of the past — any day since 1940.",
    backToApp: "Back to RoseSun Weather",
    liveCta: "Live weather",
    liveCtaLabel: "Go to RoseSun Weather for the live weather",
    shareHint: "Like it? Send it with Share at the top right.",
    shareHintClose: "Close tip",
    language: "Language",
    themeButton: "Appearance and season theme",
    scrollTop: "Back to top",
    schemeTitle: "Appearance",
    schemeLight: "Light",
    schemeDark: "Dark",
    schemeSystem: "System",
    seasonTitle: "Season Theme",
    themeAuto: "Automatic",
    themeAutumn: "Autumn",
    themeWinter: "Winter",
    themeSpring: "Spring",
    themeSummer: "Summer",
    themeDefault: "Classic",
    temperatureUnit: "Temperature unit",
    distanceUnit: "Speed unit",
    locationLabel: "Location",
    searchPlaceholder: "Search city, district or place…",
    searchLabel: "Search for a place",
    useMyLocation: "Use my location",
    noLocation: "No location selected yet. Search for a place or use your location.",
    searching: "Searching…",
    searchNoResults: "No results. Try a different spelling.",
    searchError: "Search is not available right now. Please try again.",
    searchTooShort: "Type at least 2 letters.",
    gpsLocating: "Getting your location…",
    gpsDenied: "Location permission was not granted. You can continue by searching for a place.",
    gpsUnavailable: "Your location could not be determined. You can continue by searching for a place.",
    gpsTimeout: "Getting your location took too long. Please try again.",
    gpsUnsupported: "This browser does not support location.",
    gpsInsecure: "Location is only available over a secure (https) connection.",
    myLocation: "My location",
    dateLabel: "Date",
    dayLabel: "Day",
    monthLabel: "Month",
    yearLabel: "Year",
    dayPlaceholder: "DD",
    monthPlaceholder: "MM",
    yearPlaceholder: "YYYY",
    openCalendar: "Pick from calendar",
    dateHint: "Any day from 1 January 1940 to yesterday.",
    showButton: "Show",
    "date.incomplete": "Please enter day, month and year.",
    "date.format": "Enter the date as DD / MM / YYYY.",
    "date.month-range": "Month must be between 1 and 12.",
    "date.day-range": "Day must be at least 1.",
    "date.not-leap": "{year} is not a leap year; February had 28 days that year.",
    "date.day-overflow": "{monthName} has at most {max} days.",
    "date.before-archive": "The weather archive starts on 1 January 1940; there is no data for earlier days.",
    "date.today": "Today isn’t over yet — check RoseSun Weather for today’s weather.",
    "date.future": "This date is in the future.",
    needLocation: "Please choose a location first.",
    loading: "Fetching historical data…",
    "err.timeout": "The server did not respond in time. Please try again.",
    "err.network": "Could not connect. Check your internet connection and try again.",
    "err.rate-limit": "The data provider’s request limit was reached (HTTP 429). Please try again in a minute.",
    "err.server": "The data provider has a temporary problem (HTTP {status}). Please try again shortly.",
    "err.client": "The request was rejected (HTTP {status}).",
    "err.range": "This date is outside the archive range ({min} – {max}).",
    "err.parse": "Unexpected response from the server. Please try again.",
    "err.shape": "Unexpected response from the server. Please try again.",
    "err.nodata": "Not enough historical data was found for this location and date.",
    "err.timezone": "The time zone of this location could not be determined. Please try again.",
    retry: "Try again",
    coordinates: "{lat} · {lon}",
    hemiN: "N",
    hemiS: "S",
    hemiE: "E",
    hemiW: "W",
    localTimeNote: "Times are the local time of that day ({tz}, {offset}).",
    dstNote: "Clocks changed on this day ({from} → {to}); the day lasted {n} hours.",
    missingArchiveStart: "The archive starts at 00:00 UTC on 1 January 1940, so the first {n} hours of this day are missing.",
    missingGap: "{n} hours of data are missing for this day.",
    recentNote: "Data for the last few days is preliminary and may change slightly once the ERA5 reanalysis is published (about 5 days later).",
    cardMin: "Low",
    cardMax: "High",
    cardMean: "Average",
    cardFeels: "Feels like",
    cardPrecip: "Total precipitation",
    cardSnow: "Snowfall",
    cardHumidity: "Humidity",
    cardWind: "Strongest wind",
    cardPressure: "Pressure",
    cardSunshine: "Sunshine",
    cardSunrise: "Sunrise",
    cardSunset: "Sunset",
    cardCloud: "Cloud cover",
    subDayAverage: "daily average",
    subFeelsRange: "low – high",
    subPrecipHours: "{n} h with precipitation",
    subNoPrecipHours: "dry",
    subGust: "gusts {value}",
    subDirection: "from {dir}",
    subSeaLevel: "sea level",
    subDaylight: "daylight {value}",
    polarDay: "Polar day — the sun did not set",
    polarNight: "Polar night — the sun did not rise",
    variable: "variable",
    noData: "No data",
    partsTitle: "Parts of the day",
    "part.night": "Night",
    "part.morning": "Morning",
    "part.afternoon": "Afternoon",
    "part.evening": "Evening",
    partHours: "{n} h",
    labelFeels: "Feels like",
    labelPrecip: "Precipitation",
    labelHumidity: "Humidity",
    labelWind: "Wind",
    labelGust: "Gusts",
    labelCloud: "Cloud",
    labelPressure: "Pressure",
    labelDew: "Dew point",
    hoursTitle: "Hour by hour",
    hoursShow: "Show {n}-hour detail",
    hoursHide: "Hide hourly detail",
    share: "Share",
    shareCopied: "Link copied to clipboard.",
    shareFailed: "The link could not be copied.",
    shareText: "{place} · {date} — historical weather",
    infoTitle: "Where does this data come from?",
    infoReanalysis: "Historical weather data is reanalysis data. Weather stations, satellites, atmospheric observations and weather models are combined to reconstruct past weather conditions. The values may therefore not match the exact measurement of a particular local station.",
    infoGrid: "Values represent the model grid cell of roughly 9–25 km around the location, so local differences such as mountains, coasts and valleys may be smoothed out.",
    infoSource: "Data source: Open-Meteo Historical Weather API — the best match of ECMWF IFS (since 2017), ERA5 (since 1940) and ERA5-Land (since 1950).",
    infoCopernicus: "ERA5 and ERA5-Land are generated using Copernicus Climate Change Service (C3S) information.",
    infoCodes: "Weather icons follow WMO weather codes; day and part-of-day summaries use the most frequent condition, and precipitation is noted separately.",
    infoLicense: "Licence",
    infoGeocoding: "Place search: Open-Meteo Geocoding (GeoNames) and OpenStreetMap Nominatim · © OpenStreetMap contributors",
    infoPrivacy: "No tracking, no ads. Your location is only sent to the services that provide weather data and place names; device location is rounded to about 1 km.",
    footerTagline: "Free, ad-free, tracking-free, non-profit, experimental, open-source weather application",
    testBadge: "TEST",
    thunderNote: "Thunderstorm conditions also appear during the day.",
    unitKmh: "km/h",
    hoursShort: "h",
    minutesShort: "min"
  },
  de: {
    pageTitle: "Wetterhistorie · RoseSun Weather",
    appTitle: "Wetterhistorie",
    heroTitle: "Wie war das Wetter am Tag deiner Geburt?",
    heroSub: "Reise zurück zum Himmel der Vergangenheit – jeder Tag seit 1940.",
    backToApp: "Zurück zu RoseSun Weather",
    liveCta: "Aktuelles Wetter",
    liveCtaLabel: "Zu RoseSun Weather für das aktuelle Wetter",
    shareHint: "Gefällt es dir? Oben rechts kannst du es mit Teilen verschicken.",
    shareHintClose: "Hinweis schließen",
    language: "Sprache",
    themeButton: "Darstellung und Jahreszeit-Design",
    scrollTop: "Nach oben",
    schemeTitle: "Darstellung",
    schemeLight: "Hell",
    schemeDark: "Dunkel",
    schemeSystem: "System",
    seasonTitle: "Jahreszeit-Design",
    themeAuto: "Automatisch",
    themeAutumn: "Herbst",
    themeWinter: "Winter",
    themeSpring: "Frühling",
    themeSummer: "Sommer",
    themeDefault: "Klassisch",
    temperatureUnit: "Temperatureinheit",
    distanceUnit: "Geschwindigkeitseinheit",
    locationLabel: "Ort",
    searchPlaceholder: "Stadt, Ort oder Platz suchen…",
    searchLabel: "Ort suchen",
    useMyLocation: "Meinen Standort verwenden",
    noLocation: "Noch kein Ort ausgewählt. Suche einen Ort oder verwende deinen Standort.",
    searching: "Suche läuft…",
    searchNoResults: "Keine Ergebnisse. Versuche eine andere Schreibweise.",
    searchError: "Die Suche ist gerade nicht möglich. Bitte erneut versuchen.",
    searchTooShort: "Bitte mindestens 2 Buchstaben eingeben.",
    gpsLocating: "Standort wird ermittelt…",
    gpsDenied: "Die Standortfreigabe wurde nicht erteilt. Du kannst mit der Ortssuche fortfahren.",
    gpsUnavailable: "Der Standort konnte nicht ermittelt werden. Du kannst mit der Ortssuche fortfahren.",
    gpsTimeout: "Die Standortermittlung hat zu lange gedauert. Bitte erneut versuchen.",
    gpsUnsupported: "Dieser Browser unterstützt keine Standortermittlung.",
    gpsInsecure: "Der Standort ist nur über eine sichere (https) Verbindung verfügbar.",
    myLocation: "Mein Standort",
    dateLabel: "Datum",
    dayLabel: "Tag",
    monthLabel: "Monat",
    yearLabel: "Jahr",
    dayPlaceholder: "TT",
    monthPlaceholder: "MM",
    yearPlaceholder: "JJJJ",
    openCalendar: "Im Kalender wählen",
    dateHint: "Jeder Tag vom 1. Januar 1940 bis gestern.",
    showButton: "Anzeigen",
    "date.incomplete": "Bitte Tag, Monat und Jahr vollständig eingeben.",
    "date.format": "Bitte das Datum als TT / MM / JJJJ eingeben.",
    "date.month-range": "Der Monat muss zwischen 1 und 12 liegen.",
    "date.day-range": "Der Tag muss mindestens 1 sein.",
    "date.not-leap": "{year} ist kein Schaltjahr; der Februar hatte in diesem Jahr 28 Tage.",
    "date.day-overflow": "Der {monthName} hat höchstens {max} Tage.",
    "date.before-archive": "Das Wetterarchiv beginnt am 1. Januar 1940; für frühere Tage gibt es keine Daten.",
    "date.today": "Heute ist noch nicht vorbei – das heutige Wetter findest du in RoseSun Weather.",
    "date.future": "Dieses Datum liegt in der Zukunft.",
    needLocation: "Bitte zuerst einen Ort wählen.",
    loading: "Historische Daten werden geladen…",
    "err.timeout": "Der Server hat nicht rechtzeitig geantwortet. Bitte erneut versuchen.",
    "err.network": "Keine Verbindung. Bitte Internetverbindung prüfen und erneut versuchen.",
    "err.rate-limit": "Das Anfragelimit des Datenanbieters wurde erreicht (HTTP 429). Bitte in einer Minute erneut versuchen.",
    "err.server": "Beim Datenanbieter gibt es ein vorübergehendes Problem (HTTP {status}). Bitte später erneut versuchen.",
    "err.client": "Die Anfrage wurde abgelehnt (HTTP {status}).",
    "err.range": "Dieses Datum liegt außerhalb des Archivzeitraums ({min} – {max}).",
    "err.parse": "Unerwartete Antwort vom Server. Bitte erneut versuchen.",
    "err.shape": "Unerwartete Antwort vom Server. Bitte erneut versuchen.",
    "err.nodata": "Für diesen Ort und dieses Datum wurden nicht genügend historische Daten gefunden.",
    "err.timezone": "Die Zeitzone dieses Ortes konnte nicht ermittelt werden. Bitte erneut versuchen.",
    retry: "Erneut versuchen",
    coordinates: "{lat} · {lon}",
    hemiN: "N",
    hemiS: "S",
    hemiE: "O",
    hemiW: "W",
    localTimeNote: "Zeiten in der Ortszeit dieses Tages ({tz}, {offset}).",
    dstNote: "An diesem Tag wurde die Uhr umgestellt ({from} → {to}); der Tag dauerte {n} Stunden.",
    missingArchiveStart: "Das Archiv beginnt am 1. Januar 1940 um 00:00 UTC; die ersten {n} Stunden dieses Tages fehlen.",
    missingGap: "Für diesen Tag fehlen Daten für {n} Stunden.",
    recentNote: "Die Daten der letzten Tage sind vorläufig und können sich leicht ändern, sobald die ERA5-Reanalyse veröffentlicht wird (etwa 5 Tage später).",
    cardMin: "Tiefstwert",
    cardMax: "Höchstwert",
    cardMean: "Mittelwert",
    cardFeels: "Gefühlt",
    cardPrecip: "Niederschlag gesamt",
    cardSnow: "Schneefall",
    cardHumidity: "Luftfeuchte",
    cardWind: "Stärkster Wind",
    cardPressure: "Luftdruck",
    cardSunshine: "Sonnenschein",
    cardSunrise: "Sonnenaufgang",
    cardSunset: "Sonnenuntergang",
    cardCloud: "Bewölkung",
    subDayAverage: "Tagesmittel",
    subFeelsRange: "tief – hoch",
    subPrecipHours: "{n} Std. mit Niederschlag",
    subNoPrecipHours: "trocken",
    subGust: "Böen {value}",
    subDirection: "aus {dir}",
    subSeaLevel: "Meereshöhe",
    subDaylight: "Tageslicht {value}",
    polarDay: "Polartag – die Sonne ging nicht unter",
    polarNight: "Polarnacht – die Sonne ging nicht auf",
    variable: "wechselnd",
    noData: "Keine Daten",
    partsTitle: "Tagesabschnitte",
    "part.night": "Nacht",
    "part.morning": "Morgen",
    "part.afternoon": "Nachmittag",
    "part.evening": "Abend",
    partHours: "{n} Std.",
    labelFeels: "Gefühlt",
    labelPrecip: "Niederschlag",
    labelHumidity: "Luftfeuchte",
    labelWind: "Wind",
    labelGust: "Böen",
    labelCloud: "Wolken",
    labelPressure: "Luftdruck",
    labelDew: "Taupunkt",
    hoursTitle: "Stunde für Stunde",
    hoursShow: "{n}-Stunden-Details anzeigen",
    hoursHide: "Stündliche Details ausblenden",
    share: "Teilen",
    shareCopied: "Link in die Zwischenablage kopiert.",
    shareFailed: "Der Link konnte nicht kopiert werden.",
    shareText: "{place} · {date} – historisches Wetter",
    infoTitle: "Woher stammen diese Daten?",
    infoReanalysis: "Historische Wetterdaten sind Reanalysedaten. Wetterstationen, Satelliten, atmosphärische Beobachtungen und Wettermodelle werden kombiniert, um vergangene Wetterbedingungen zu rekonstruieren. Die Werte entsprechen daher nicht unbedingt exakt der Messung einer bestimmten örtlichen Station.",
    infoGrid: "Die Werte stehen für die Modellgitterzelle von etwa 9–25 km um den Ort; lokale Unterschiede wie Berge, Küsten und Täler können daher geglättet sein.",
    infoSource: "Datenquelle: Open-Meteo Historical Weather API – die beste Kombination aus ECMWF IFS (seit 2017), ERA5 (seit 1940) und ERA5-Land (seit 1950).",
    infoCopernicus: "ERA5 und ERA5-Land wurden unter Verwendung von Informationen des Copernicus-Dienstes zur Überwachung des Klimawandels (C3S) erstellt.",
    infoCodes: "Die Wettersymbole folgen den WMO-Wettercodes; Tages- und Abschnittsübersichten nutzen den häufigsten Zustand, Niederschlag wird gesondert genannt.",
    infoLicense: "Lizenz",
    infoGeocoding: "Ortssuche: Open-Meteo Geocoding (GeoNames) und OpenStreetMap Nominatim · © OpenStreetMap-Mitwirkende",
    infoPrivacy: "Kein Tracking, keine Werbung. Dein Standort wird nur an die Dienste für Wetterdaten und Ortsnamen gesendet; der Gerätestandort wird auf etwa 1 km gerundet.",
    footerTagline: "Kostenlose, werbefreie, trackingfreie, gemeinnützige, experimentelle Open-Source-Wetteranwendung",
    testBadge: "TEST",
    thunderNote: "Im Tagesverlauf gab es auch Gewitterbedingungen.",
    unitKmh: "km/h",
    hoursShort: "Std.",
    minutesShort: "Min."
  },
  ru: {
    pageTitle: "Погода в прошлом · RoseSun Weather",
    appTitle: "Погода в прошлом",
    heroTitle: "Какая погода была в день вашего рождения?",
    heroSub: "Вернитесь в небо прошлого — любой день с 1940 года.",
    backToApp: "Вернуться в RoseSun Weather",
    liveCta: "К текущей погоде",
    liveCtaLabel: "Перейти в RoseSun Weather к текущей погоде",
    shareHint: "Понравилось? Отправьте кнопкой «Поделиться» справа вверху.",
    shareHintClose: "Закрыть подсказку",
    language: "Язык",
    themeButton: "Оформление и сезонная тема",
    scrollTop: "Наверх",
    schemeTitle: "Оформление",
    schemeLight: "Светлая",
    schemeDark: "Тёмная",
    schemeSystem: "Системная",
    seasonTitle: "Сезонная тема",
    themeAuto: "Автоматически",
    themeAutumn: "Осень",
    themeWinter: "Зима",
    themeSpring: "Весна",
    themeSummer: "Лето",
    themeDefault: "Классическая",
    temperatureUnit: "Единица температуры",
    distanceUnit: "Единица скорости",
    locationLabel: "Место",
    searchPlaceholder: "Город, район или место…",
    searchLabel: "Поиск места",
    useMyLocation: "Где я",
    noLocation: "Место ещё не выбрано. Найдите место или определите своё местоположение.",
    searching: "Ищем…",
    searchNoResults: "Ничего не найдено. Попробуйте другое написание.",
    searchError: "Поиск сейчас недоступен. Попробуйте ещё раз.",
    searchTooShort: "Введите не менее 2 букв.",
    gpsLocating: "Определяем местоположение…",
    gpsDenied: "Разрешение на геолокацию не дано. Можно продолжить, найдя место через поиск.",
    gpsUnavailable: "Не удалось определить местоположение. Можно продолжить, найдя место через поиск.",
    gpsTimeout: "Определение местоположения заняло слишком много времени. Попробуйте ещё раз.",
    gpsUnsupported: "Этот браузер не поддерживает геолокацию.",
    gpsInsecure: "Геолокация доступна только по защищённому соединению (https).",
    myLocation: "Моё местоположение",
    dateLabel: "Дата",
    dayLabel: "День",
    monthLabel: "Месяц",
    yearLabel: "Год",
    dayPlaceholder: "ДД",
    monthPlaceholder: "ММ",
    yearPlaceholder: "ГГГГ",
    openCalendar: "Выбрать в календаре",
    dateHint: "Любой день с 1 января 1940 года до вчерашнего.",
    showButton: "Показать",
    "date.incomplete": "Введите день, месяц и год.",
    "date.format": "Введите дату в формате ДД / ММ / ГГГГ.",
    "date.month-range": "Месяц должен быть от 1 до 12.",
    "date.day-range": "День должен быть не меньше 1.",
    "date.not-leap": "{year} — не високосный год; в феврале того года было 28 дней.",
    "date.day-overflow": "В месяце «{monthName}» не больше {max} дней.",
    "date.before-archive": "Архив погоды начинается 1 января 1940 года; для более ранних дней данных нет.",
    "date.today": "Сегодняшний день ещё не закончился — погоду на сегодня смотрите в RoseSun Weather.",
    "date.future": "Эта дата в будущем.",
    needLocation: "Сначала выберите место.",
    loading: "Загружаем исторические данные…",
    "err.timeout": "Сервер не ответил вовремя. Попробуйте ещё раз.",
    "err.network": "Не удалось подключиться. Проверьте интернет и попробуйте ещё раз.",
    "err.rate-limit": "Достигнут лимит запросов поставщика данных (HTTP 429). Попробуйте через минуту.",
    "err.server": "У поставщика данных временная проблема (HTTP {status}). Попробуйте чуть позже.",
    "err.client": "Запрос отклонён (HTTP {status}).",
    "err.range": "Эта дата вне диапазона архива ({min} – {max}).",
    "err.parse": "Неожиданный ответ сервера. Попробуйте ещё раз.",
    "err.shape": "Неожиданный ответ сервера. Попробуйте ещё раз.",
    "err.nodata": "Для этого места и даты недостаточно исторических данных.",
    "err.timezone": "Не удалось определить часовой пояс этого места. Попробуйте ещё раз.",
    retry: "Повторить",
    coordinates: "{lat} · {lon}",
    hemiN: "с. ш.",
    hemiS: "ю. ш.",
    hemiE: "в. д.",
    hemiW: "з. д.",
    localTimeNote: "Время указано местное для того дня ({tz}, {offset}).",
    dstNote: "В этот день переводили часы ({from} → {to}); день длился {n} ч.",
    missingArchiveStart: "Архив начинается 1 января 1940 года в 00:00 UTC, поэтому первых {n} ч этого дня нет.",
    missingGap: "Для этого дня нет данных за {n} ч.",
    recentNote: "Данные за последние несколько дней предварительные и могут немного измениться после публикации реанализа ERA5 (примерно через 5 дней).",
    cardMin: "Минимум",
    cardMax: "Максимум",
    cardMean: "Среднее",
    cardFeels: "Ощущается как",
    cardPrecip: "Сумма осадков",
    cardSnow: "Снегопад",
    cardHumidity: "Влажность",
    cardWind: "Самый сильный ветер",
    cardPressure: "Давление",
    cardSunshine: "Солнечное сияние",
    cardSunrise: "Восход",
    cardSunset: "Закат",
    cardCloud: "Облачность",
    subDayAverage: "среднее за день",
    subFeelsRange: "мин. – макс.",
    subPrecipHours: "{n} ч с осадками",
    subNoPrecipHours: "сухо",
    subGust: "порывы {value}",
    subDirection: "направление {dir}",
    subSeaLevel: "на уровне моря",
    subDaylight: "световой день {value}",
    polarDay: "Полярный день — солнце не заходило",
    polarNight: "Полярная ночь — солнце не всходило",
    variable: "переменный",
    noData: "Нет данных",
    partsTitle: "Части дня",
    "part.night": "Ночь",
    "part.morning": "Утро",
    "part.afternoon": "День",
    "part.evening": "Вечер",
    partHours: "{n} ч",
    labelFeels: "Ощущается",
    labelPrecip: "Осадки",
    labelHumidity: "Влажность",
    labelWind: "Ветер",
    labelGust: "Порывы",
    labelCloud: "Облачность",
    labelPressure: "Давление",
    labelDew: "Точка росы",
    hoursTitle: "По часам",
    hoursShow: "Показать подробности за {n} ч",
    hoursHide: "Скрыть почасовые подробности",
    share: "Поделиться",
    shareCopied: "Ссылка скопирована в буфер обмена.",
    shareFailed: "Не удалось скопировать ссылку.",
    shareText: "{place} · {date} — погода в прошлом",
    infoTitle: "Откуда эти данные?",
    infoReanalysis: "Исторические данные о погоде — это данные реанализа. Метеостанции, спутники, атмосферные наблюдения и погодные модели объединяются, чтобы восстановить прошлые условия. Поэтому значения могут не совпадать с точным измерением конкретной местной станции.",
    infoGrid: "Значения относятся к ячейке модельной сетки размером примерно 9–25 км вокруг места, поэтому местные различия (горы, побережья, долины) могут сглаживаться.",
    infoSource: "Источник данных: Open-Meteo Historical Weather API — наилучшее сочетание ECMWF IFS (с 2017 года), ERA5 (с 1940 года) и ERA5-Land (с 1950 года).",
    infoCopernicus: "ERA5 и ERA5-Land созданы с использованием информации Copernicus Climate Change Service (C3S).",
    infoCodes: "Значки погоды соответствуют кодам погоды WMO; сводки за день и части дня показывают самое частое состояние, осадки отмечаются отдельно.",
    infoLicense: "Лицензия",
    infoGeocoding: "Поиск мест: Open-Meteo Geocoding (GeoNames) и OpenStreetMap Nominatim · © участники OpenStreetMap",
    infoPrivacy: "Без слежки и без рекламы. Ваше местоположение отправляется только сервисам, предоставляющим данные о погоде и названия мест; местоположение устройства округляется примерно до 1 км.",
    footerTagline: "Бесплатное, без рекламы, без слежки, некоммерческое, экспериментальное приложение погоды с открытым исходным кодом",
    testBadge: "TEST",
    thunderNote: "Днём также бывают грозовые условия.",
    unitKmh: "км/ч",
    hoursShort: "ч",
    minutesShort: "мин"
  }
};

/* WMO hava kodları — Open-Meteo resmi tablosu; TR terimleri ana uygulamanın
 * `weatherMap`'iyle, EN/DE karşılıkları UI_EXACT sözlüğüyle aynıdır. */
const WMO = {
  0: { icon: "bi-sun", night: "bi-moon-stars", tr: "Açık", en: "Clear", de: "Klar", ru: "Ясно" },
  1: { icon: "bi-cloud-sun", night: "bi-cloud-moon", tr: "Az Bulutlu", en: "Mostly clear", de: "Überwiegend klar", ru: "Преимущественно ясно" },
  2: { icon: "bi-cloud", night: "bi-cloud-moon", tr: "Parçalı Bulutlu", en: "Partly cloudy", de: "Teilweise bewölkt", ru: "Переменная облачность" },
  3: { icon: "bi-clouds", tr: "Kapalı", en: "Overcast", de: "Bedeckt", ru: "Пасмурно" },
  45: { icon: "bi-cloud-fog", tr: "Sisli", en: "Foggy", de: "Neblig", ru: "Туман" },
  48: { icon: "bi-cloud-fog2", tr: "Kırağılı Sis", en: "Freezing fog", de: "Gefrierender Nebel", ru: "Ледяной туман" },
  51: { icon: "bi-cloud-drizzle", tr: "Hafif Çiseleme", en: "Light drizzle", de: "Leichter Nieselregen", ru: "Слабая морось" },
  53: { icon: "bi-cloud-drizzle", tr: "Çiseleme", en: "Drizzle", de: "Nieselregen", ru: "Морось" },
  55: { icon: "bi-cloud-drizzle", tr: "Yoğun Çiseleme", en: "Heavy drizzle", de: "Starker Nieselregen", ru: "Сильная морось" },
  56: { icon: "bi-cloud-sleet", tr: "Donan Çiseleme", en: "Freezing drizzle", de: "Gefrierender Nieselregen", ru: "Ледяная морось" },
  57: { icon: "bi-cloud-sleet", tr: "Yoğun Donan Çiseleme", en: "Heavy freezing drizzle", de: "Starker gefrierender Nieselregen", ru: "Сильная ледяная морось" },
  61: { icon: "bi-cloud-rain", tr: "Hafif Yağmur", en: "Light rain", de: "Leichter Regen", ru: "Небольшой дождь" },
  63: { icon: "bi-cloud-rain", tr: "Yağmur", en: "Rain", de: "Regen", ru: "Дождь" },
  65: { icon: "bi-cloud-rain-heavy", tr: "Kuvvetli Yağmur", en: "Heavy rain", de: "Starker Regen", ru: "Сильный дождь" },
  66: { icon: "bi-cloud-sleet", tr: "Donan Yağmur", en: "Freezing rain", de: "Gefrierender Regen", ru: "Ледяной дождь" },
  67: { icon: "bi-cloud-sleet", tr: "Kuvvetli Donan Yağmur", en: "Heavy freezing rain", de: "Starker gefrierender Regen", ru: "Сильный ледяной дождь" },
  71: { icon: "bi-cloud-snow", tr: "Hafif Kar", en: "Light snow", de: "Leichter Schneefall", ru: "Небольшой снег" },
  73: { icon: "bi-cloud-snow", tr: "Kar", en: "Snow", de: "Schnee", ru: "Снег" },
  75: { icon: "bi-cloud-snow", tr: "Yoğun Kar", en: "Heavy snow", de: "Starker Schneefall", ru: "Сильный снег" },
  77: { icon: "bi-snow", tr: "Kar Taneleri", en: "Snow grains", de: "Schneegriesel", ru: "Снежная крупа" },
  80: { icon: "bi-cloud-rain", tr: "Hafif Sağanak", en: "Light showers", de: "Leichte Schauer", ru: "Небольшие ливни" },
  81: { icon: "bi-cloud-rain", tr: "Sağanak", en: "Showers", de: "Schauer", ru: "Ливни" },
  82: { icon: "bi-cloud-rain-heavy", tr: "Kuvvetli Sağanak", en: "Heavy showers", de: "Starke Schauer", ru: "Сильные ливни" },
  85: { icon: "bi-cloud-snow", tr: "Hafif Kar Sağanağı", en: "Light snow showers", de: "Leichte Schneeschauer", ru: "Небольшой снегопад" },
  86: { icon: "bi-cloud-snow", tr: "Yoğun Kar Sağanağı", en: "Heavy snow showers", de: "Starke Schneeschauer", ru: "Сильный снегопад" },
  95: { icon: "bi-cloud-lightning-rain", tr: "Gök Gürültülü", en: "Thunderstorm", de: "Gewitter", ru: "Гроза" },
  96: { icon: "bi-cloud-lightning-rain", tr: "Gök Gürültülü / Dolu", en: "Thunderstorm / hail", de: "Gewitter / Hagel", ru: "Гроза / град" },
  99: { icon: "bi-cloud-lightning-rain", tr: "Şiddetli Gök Gürültülü / Dolu", en: "Severe thunderstorm / hail", de: "Schweres Gewitter / Hagel", ru: "Сильная гроза / град" }
};

export const WMO_CODES = Object.keys(WMO).map(Number);

export function wmoLabel(code, lang) {
  const entry = WMO[code];
  return entry ? entry[lang] || entry.tr : S[lang]?.noData || S.tr.noData;
}

export function wmoIcon(code, isNight = false) {
  const entry = WMO[code];
  if (!entry) return "bi-question-circle";
  return isNight && entry.night ? entry.night : entry.icon;
}

export function t(lang, key, params = null) {
  const table = S[lang] || S.tr;
  let text = table[key];
  if (text === undefined) text = S.tr[key];
  if (text === undefined) return key;
  if (params) {
    text = text.replace(/\{(\w+)\}/g, (all, name) => (params[name] !== undefined && params[name] !== null ? String(params[name]) : all));
  }
  return text;
}

export function stringKeys(lang) {
  return Object.keys(S[lang] || {});
}

export function normalizeLanguage(value) {
  return SUPPORTED_LANGUAGES.includes(value) ? value : null;
}

export function detectLanguage(saved, navigatorLanguage) {
  const fromSaved = normalizeLanguage(saved);
  if (fromSaved) return fromSaved;
  const nav = String(navigatorLanguage || "en").toLowerCase();
  if (nav.startsWith("tr")) return "tr";
  if (nav.startsWith("de")) return "de";
  if (nav.startsWith("ru")) return "ru";
  return "en";
}

/* ---- Sayı ve birim biçimleyicileri ------------------------------------- */

const numberCache = new Map();
function nf(lang, digits) {
  const key = `${lang}|${digits}`;
  let f = numberCache.get(key);
  if (!f) {
    // Binlik ayraç kapalı: TR/DE'de "1.013 hPa" ondalık sayı gibi okunuyordu.
    f = new Intl.NumberFormat(LOCALES[lang] || LOCALES.tr, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
    numberCache.set(key, f);
  }
  return f;
}

export function formatNumber(value, lang, digits = 0) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  // -0,0 görünmesin.
  const rounded = Number(value.toFixed(digits));
  return nf(lang, digits).format(Object.is(rounded, -0) ? 0 : rounded);
}

export function convertTemperature(celsius, unit) {
  if (celsius === null) return null;
  return unit === "f" ? (celsius * 9) / 5 + 32 : celsius;
}

export function convertSpeed(kmh, unit) {
  if (kmh === null) return null;
  return unit === "mi" ? kmh * 0.621371 : kmh;
}

export function formatTemperature(celsius, lang, unit) {
  const v = formatNumber(convertTemperature(celsius, unit), lang, 1);
  return v === null ? null : `${v} °${unit === "f" ? "F" : "C"}`;
}

export function formatSpeed(kmh, lang, unit) {
  const v = formatNumber(convertSpeed(kmh, unit), lang, 0);
  return v === null ? null : `${v} ${unit === "mi" ? "mph" : t(lang, "unitKmh")}`;
}

export function formatPrecip(mm, lang) {
  const v = formatNumber(mm, lang, 1);
  return v === null ? null : `${v} ${lang === "ru" ? "мм" : "mm"}`;
}

export function formatSnow(cm, lang) {
  const v = formatNumber(cm, lang, 1);
  return v === null ? null : `${v} ${lang === "ru" ? "см" : "cm"}`;
}

export function formatPressure(hpa, lang) {
  const v = formatNumber(hpa, lang, 0);
  return v === null ? null : `${v} ${lang === "ru" ? "гПа" : "hPa"}`;
}

export function formatPercent(value, lang) {
  if (value === null || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(LOCALES[lang] || LOCALES.tr, { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
}

export function formatDuration(seconds, lang) {
  if (seconds === null || !Number.isFinite(seconds)) return null;
  const totalMinutes = Math.round(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h} ${t(lang, "hoursShort")} ${String(m).padStart(2, "0")} ${t(lang, "minutesShort")}`;
}

const COMPASS = {
  tr: ["K", "KKD", "KD", "DKD", "D", "DGD", "GD", "GGD", "G", "GGB", "GB", "BGB", "B", "BKB", "KB", "KKB"],
  en: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"],
  de: ["N", "NNO", "NO", "ONO", "O", "OSO", "SO", "SSO", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"],
  ru: ["С", "ССВ", "СВ", "ВСВ", "В", "ВЮВ", "ЮВ", "ЮЮВ", "Ю", "ЮЮЗ", "ЮЗ", "ЗЮЗ", "З", "ЗСЗ", "СЗ", "ССЗ"]
};

export function compassLabel(degrees, lang) {
  if (degrees === null || !Number.isFinite(degrees)) return null;
  const idx = Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16;
  return (COMPASS[lang] || COMPASS.tr)[idx];
}

export function formatCoordinates(lat, lon, lang) {
  const la = `${formatNumber(Math.abs(lat), lang, 2)}° ${t(lang, lat >= 0 ? "hemiN" : "hemiS")}`;
  const lo = `${formatNumber(Math.abs(lon), lang, 2)}° ${t(lang, lon >= 0 ? "hemiE" : "hemiW")}`;
  return t(lang, "coordinates", { lat: la, lon: lo });
}

export function formatLongDate(dateIso, lang) {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.tr, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function formatShortDate(dateIso, lang) {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.tr, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function monthName(month, lang) {
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.tr, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2001, month - 1, 1, 12)));
}

export function formatClock(ms, timeZone, lang) {
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES.tr, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(ms));
}

export function countryName(code, lang) {
  if (typeof code !== "string" || !/^[A-Za-z]{2}$/.test(code)) return null;
  try {
    const name = new Intl.DisplayNames([LOCALES[lang] || LOCALES.tr], { type: "region" }).of(code.toUpperCase());
    return name && name.toUpperCase() !== code.toUpperCase() ? name : null;
  } catch {
    return null;
  }
}

export function dateErrorMessage(result, lang) {
  const params = { ...(result.params || {}) };
  if (result.code === "day-overflow" && params.month) params.monthName = monthName(params.month, lang);
  return t(lang, `date.${result.code}`, params);
}

/* ---- Özet cümlesi -------------------------------------------------------- */

const TEMP_WORDS = {
  tr: { freezing: "Dondurucu soğuk", cold: "Soğuk", cool: "Serin", mild: "Ilık", warm: "Sıcak", hot: "Çok sıcak" },
  en: { freezing: "freezing", cold: "cold", cool: "cool", mild: "mild", warm: "warm", hot: "hot" },
  de: { freezing: "eisiger", cold: "kalter", cool: "kühler", mild: "milder", warm: "warmer", hot: "heißer" }
};

/* Gökyüzü: `adj` sıfat olarak ("açık bir gün"), `with` "… ile" kalıbında
 * ("a day with rain"). TR'de hepsi sıfat olarak doğal okunur. */
const SKY_WORDS = {
  tr: {
    clear: "açık", mostlyClear: "çoğunlukla açık", partlyCloudy: "parçalı bulutlu", overcast: "kapalı", fog: "sisli",
    drizzle: "çiseli", freezingDrizzle: "donan çiseli", rain: "yağmurlu", freezingRain: "donan yağmurlu", snow: "karlı",
    showers: "sağanak yağışlı", snowShowers: "kar sağanaklı", thunder: "gök gürültülü sağanaklı"
  },
  en: {
    clear: { adj: "clear" }, mostlyClear: { adj: "mostly clear" }, partlyCloudy: { adj: "partly cloudy" },
    overcast: { adj: "overcast" }, fog: { adj: "foggy" },
    drizzle: { with: "drizzle" }, freezingDrizzle: { with: "freezing drizzle" }, rain: { with: "rain" },
    freezingRain: { with: "freezing rain" }, snow: { with: "snow" }, showers: { with: "showers" },
    snowShowers: { with: "snow showers" }, thunder: { with: "thunderstorms" }
  },
  de: {
    clear: { adj: "klarer" }, mostlyClear: { adj: "überwiegend klarer" }, partlyCloudy: { adj: "teilweise bewölkter" },
    overcast: { adj: "bedeckter" }, fog: { adj: "nebliger" },
    drizzle: { with: "Nieselregen" }, freezingDrizzle: { with: "gefrierendem Nieselregen" }, rain: { with: "Regen" },
    freezingRain: { with: "gefrierendem Regen" }, snow: { with: "Schneefall" }, showers: { with: "Regenschauern" },
    snowShowers: { with: "Schneeschauern" }, thunder: { with: "Gewittern" }
  }
};

function capitalize(text, lang) {
  return text ? text.charAt(0).toLocaleUpperCase(LOCALES[lang]) + text.slice(1) : text;
}

function lowerFirst(text, lang) {
  return text ? text.charAt(0).toLocaleLowerCase(LOCALES[lang]) + text.slice(1) : text;
}

function article(nextWord) {
  return /^[aeiou]/i.test(nextWord) ? "an" : "a";
}

export function summarySentence(parts, lang) {
  const { tempClass, sky } = parts;
  if (lang === "tr") {
    const temp = tempClass ? TEMP_WORDS.tr[tempClass] : null;
    const skyWord = sky ? SKY_WORDS.tr[sky] : null;
    if (temp && skyWord) return `${temp} ve ${skyWord} bir gündü.`;
    if (temp) return `${temp} bir gündü.`;
    if (skyWord) return `${capitalize(skyWord, "tr")} bir gündü.`;
    return null;
  }
  if (lang === "de") {
    const temp = tempClass ? TEMP_WORDS.de[tempClass] : null;
    const skyEntry = sky ? SKY_WORDS.de[sky] : null;
    if (temp && skyEntry?.adj) return `Es war ein ${temp}, ${skyEntry.adj} Tag.`;
    if (temp && skyEntry?.with) return `Es war ein ${temp} Tag mit ${skyEntry.with}.`;
    if (temp) return `Es war ein ${temp} Tag.`;
    if (skyEntry?.adj) return `Es war ein ${skyEntry.adj} Tag.`;
    if (skyEntry?.with) return `Es war ein Tag mit ${skyEntry.with}.`;
    return null;
  }
  const temp = tempClass ? TEMP_WORDS.en[tempClass] : null;
  const skyEntry = sky ? SKY_WORDS.en[sky] : null;
  if (temp && skyEntry?.adj) return `It was ${article(temp)} ${temp}, ${skyEntry.adj} day.`;
  if (temp && skyEntry?.with) return `It was ${article(temp)} ${temp} day with ${skyEntry.with}.`;
  if (temp) return `It was ${article(temp)} ${temp} day.`;
  if (skyEntry?.adj) return `It was ${article(skyEntry.adj)} ${skyEntry.adj} day.`;
  if (skyEntry?.with) return `It was a day with ${skyEntry.with}.`;
  return null;
}

const PART_PHRASES = {
  tr: { night: "gece", morning: "sabah", afternoon: "öğle", evening: "akşam" },
  en: { night: "at night", morning: "in the morning", afternoon: "in the afternoon", evening: "in the evening" },
  de: { night: "in der Nacht", morning: "am Morgen", afternoon: "am Nachmittag", evening: "am Abend" }
};

const KIND_WORDS = {
  tr: { rain: "yağış", snow: "kar yağışı", mixed: "karla karışık yağış" },
  en: { rain: "precipitation", snow: "snowfall", mixed: "rain and snow" },
  de: { rain: "Niederschlag", snow: "Schneefall", mixed: "Schneeregen" }
};

function joinList(items, lang) {
  const and = lang === "tr" ? "ve" : lang === "de" ? "und" : "and";
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;
}

export function precipNoteSentence(note, lang) {
  if (!note) return null;
  const amount = formatPrecip(note.amountMm, lang);
  const phrases = note.parts.map(p => PART_PHRASES[lang]?.[p] || PART_PHRASES.tr[p]);
  const when = joinList(phrases, lang);
  const kind = (KIND_WORDS[lang] || KIND_WORDS.tr)[note.kind];
  if (lang === "tr") {
    return `${capitalize(when, "tr")} saatlerinde ${note.brief ? "kısa süreli " : ""}${note.light ? "hafif " : ""}${kind} vardı (${amount}).`;
  }
  if (lang === "de") {
    return `${capitalize(when, "de")} ${note.brief ? "kurzer " : ""}${note.light ? "leichter " : ""}${kind} (${amount}).`;
  }
  const lead = `${note.brief ? "brief " : ""}${note.light ? "light " : ""}${kind}`;
  return `${capitalize(lead, "en")} ${when} (${amount}).`;
}

export { lowerFirst };
