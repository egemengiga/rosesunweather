// tests/v10.9.13-browser-e2e.test.cjs
// RoseSun Weather v10.9.13 — Chromium içi Çikolata teması, duyurular ve kaydırma doğrulaması.
"use strict";

const assert = require("assert");
const { surucuBaslat, bekle } = require("./lib/canli-surucu.cjs");

async function main() {
  console.log("=== ROSESUN WEATHER v10.9.13 CHROMIUM E2E TESTİ ===");
  let surucu = null;
  let exitCode = 0;

  try {
    console.log("Sürücü başlatılıyor (yerel sunucu + headless Chrome)...");
    surucu = await surucuBaslat({ hedef: "yerel" });

    console.log("Test 1: Temiz açılışta Otomatik etiketinin Sonbahar göstermesi...");
    await bekle(1500);
    // İlk ziyaret rehberini kapat (kullanıcı 'Anladım' tıklar)
    await surucu.ev(`ghYardimKapat()`);
    await bekle(300);

    const autoText = await surucu.ev(`document.getElementById("ghThemeAutoLabel")?.textContent`);
    console.log("  Otomatik etiket metni:", autoText);
    assert.ok(autoText && autoText.includes("Otomatik (Sonbahar)"), `Otomatik etiketi Sonbahar içermeli, alınan: ${autoText}`);

    const chocLabel = await surucu.ev(`document.getElementById("ghThemeChocolateLabel")?.textContent`);
    console.log("  Çikolata etiket metni (koyu):", chocLabel);
    assert.strictEqual(chocLabel, "Çikolata (Bitter)", "Koyu modda Çikolata (Bitter) olmalı");

    console.log("Test 2: Çikolata temasını seçme ve açık şemaya geçişte dinamik ad/ikon değişimi...");
    await surucu.ev(`selectTheme("chocolate")`);
    await bekle(300);

    let docTheme = await surucu.ev(`document.documentElement.getAttribute("data-theme")`);
    assert.strictEqual(docTheme, "chocolate", "data-theme chocolate olmalı");

    // Açık şemaya geç
    await surucu.ev(`selectColorScheme("light")`);
    await bekle(300);

    const chocLabelLight = await surucu.ev(`document.getElementById("ghThemeChocolateLabel")?.textContent`);
    const chocIconLight = await surucu.ev(`document.getElementById("ghThemeChocolateIcon")?.textContent`);
    console.log("  Çikolata etiket metni (açık):", chocLabelLight, chocIconLight);
    assert.strictEqual(chocLabelLight, "Çikolata (Beyaz)", "Açık modda Çikolata (Beyaz) olmalı");
    assert.strictEqual(chocIconLight, "🤍", "Açık modda ikon 🤍 olmalı");

    console.log("Test 3: Çikolata duyuru kartı (#ghCikolataDuyuruKarti) ve Tema Ayarlarına Git...");
    // LocalStorage'ı ayarla: sonraki ziyaret simülasyonu
    await surucu.ev(`
      ghSurumYenilikGizle();
      localStorage.setItem("gh_help_seen_v107", "1");
      localStorage.setItem("rsw_whatsnew_v10.9.06", "1");
      localStorage.removeItem("rsw_whatsnew_v10.9.13_cikolata");
      window.__ghSurumYenilikBuAcilista = false;
      ghCikolataDuyurusuKur();
      ghCikolataDuyuruTetikle(100);
    `);
    await bekle(800);

    const cikolataAcik = await surucu.ev(`document.getElementById("ghCikolataDuyuruKarti")?.classList.contains("gh-gorunur")`);
    console.log("  Çikolata duyurusu görünür mü:", cikolataAcik);
    assert.ok(cikolataAcik, "Çikolata duyuru kartı görünür olmalı");

    // Düğmeye tıkla
    await surucu.ev(`document.getElementById("ghCikolataDuyuruTemaAyarlari")?.click()`);
    await bekle(500);

    const menuAcik = await surucu.ev(`!document.getElementById("ghThemeDropdown")?.classList.contains("hidden")`);
    const scrollY = await surucu.ev(`window.scrollY`);
    const cikolataKapandi = await surucu.ev(`!document.getElementById("ghCikolataDuyuruKarti")?.classList.contains("gh-gorunur")`);
    const cikolataGörüldü = await surucu.ev(`!!localStorage.getItem("rsw_whatsnew_v10.9.13_cikolata")`);

    console.log("  Tema menüsü açık mı:", menuAcik, "| scrollY:", scrollY, "| duyuru kapandı mı:", cikolataKapandi, "| görüldü mü:", cikolataGörüldü);
    assert.ok(menuAcik, "Tema menüsü açılmış olmalı");
    assert.strictEqual(scrollY, 0, "Sayfa tepesine kaydırılmış olmalı");
    assert.ok(cikolataKapandi, "Duyuru kartı kapanmış olmalı");
    assert.ok(cikolataGörüldü, "LocalStorage'a görüldü damgası yazılmış olmalı");

    console.log("Test 4: Ses Ayarlarına Git kaydırması...");
    await surucu.ev(`ghSurumYenilikSesAyarlarinaGit()`);
    await bekle(1500); // kaydırma için bekle

    const kutuAcik = await surucu.ev(`document.getElementById("ghSesAyarlariKutu")?.open`);
    const rect = await surucu.ev(`(() => {
      const r = document.getElementById("ghSesAyarlari")?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) } : null;
    })()`);
    console.log("  Ses ayarları kutusu açık mı:", kutuAcik, "| rect:", rect);
    assert.ok(kutuAcik, "Ses ayarları kutusu açılmış olmalı");
    assert.ok(rect && rect.top >= 0 && rect.top < 844, `Ses ayarları ekranda görünür olmalı (rect.top: ${rect?.top})`);

    console.log("\nBAŞARILI: CHROMIUM E2E TESTLERİNİN TÜMÜ GEÇTİ!");
  } catch (err) {
    console.error("Browser test hatası:", err);
    exitCode = 1;
  } finally {
    if (surucu) {
      console.log("Tarayıcı kapatılıyor...");
      await surucu.kapat();
    }
  }

  process.exit(exitCode);
}

main();
