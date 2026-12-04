// v10.8.94: /ru/ paylasim onizleme gorseli (1200x630 JPEG): solda dalgalanan Rus bayragi,
// sagda RoseSun ikonu, altta Rusca slogan. WhatsApp/Telegram onizlemeyi JS calistirmadan
// ru/index.html icindeki og:image etiketinden okur.
// Kullanim: node scripts/rusca-paylasim-gorseli-uret.cjs   (cikti: ru/paylasim.jpg)
// Kompozisyon assets/share-ru/kompozisyon.html; ikon assets/branding/RoseSunWeather-icon.png.
// Tarayici tests/live-20-locations-comprehensive.cjs ile acilir ve kapanir (gecici profil silinir).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startServer, startBrowser } = require("../tests/live-20-locations-comprehensive.cjs");

(async () => {
  const kok = path.resolve(__dirname, "..");
  const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "gh-ru-og-"));
  // Yardimci sunucu yalniz index.html'i text/html olarak verir; kompozisyon o adla kopyalanir.
  // Hazirlik denetimi getWeather islevini bekler; kompozisyon onu bos olarak tanimlar.
  fs.copyFileSync(path.join(kok, "assets/share-ru/kompozisyon.html"), path.join(gecici, "index.html"));
  fs.copyFileSync(path.join(kok, "assets/branding/RoseSunWeather-icon.png"), path.join(gecici, "ikon.png"));
  const server = await startServer(gecici);
  let b = null;
  try {
    b = await startBrowser(`http://127.0.0.1:${server.address().port}/`);
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 60; i++) {
      if (await b.evalp("window.__hazir === true").catch(() => false)) break;
      await new Promise(r => setTimeout(r, 200));
    }
    const { data } = await b.send("Page.captureScreenshot", { format: "jpeg", quality: 90, clip: { x: 0, y: 0, width: 1200, height: 630, scale: 1 } });
    const hedef = path.join(kok, "ru/paylasim.jpg");
    fs.writeFileSync(hedef, Buffer.from(data, "base64"));
    console.log(`yazildi: ${path.relative(kok, hedef)} (${fs.statSync(hedef).size} bayt)`);
  } finally {
    if (b) await b.close();
    server.close();
    fs.rmSync(gecici, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
