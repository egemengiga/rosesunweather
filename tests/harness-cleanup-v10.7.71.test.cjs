/*
 * HARNESS TEMİZLİK KAPISI — v10.7.71
 *
 * Test altyapısı Chromium profili SIZDIRIYORDU. 25.08 ve 30.08'de `/tmp` iki
 * kez doldu (21 profil / 966 MB, sonra 30 profil / 3 GB) ve disk dolunca
 * ölçümler ENOSPC ile düştü — yani sızıntı yalnız disk değil, ÖLÇÜM GÜVENİLİRLİĞİ
 * sorunuydu.
 *
 * KÖK NEDEN (31.08.2026 ölçümü): `stopChild` önce SIGTERM gönderiyor ve
 * Chromium bunu "temiz kapanış" sayıp profil dizinini YENİDEN YAZIYOR. Sinyal
 * yolunda profil önce silinip sonra SIGTERM atıldığında silinen dizin kapanış
 * sırasında şu üç dosyayla yeniden oluştu (hepsi SIGINT'ten SONRAKİ damgayla):
 *   Default/TransportSecurity
 *   Default/Network Persistent State
 *   Default/Cache/Cache_Data/index-dir/the-real-index
 *
 * ÇÖZÜM: sinyal yolunda ÖNCE SIGKILL ile öldür, ölümü bekle, SONRA sil.
 * SIGKILL'de Chromium hiçbir şey yazamaz.
 *
 * Bu kapı ağ bağımlıdır (gerçek Chromium başlatır) ve deterministik çekirdek
 * zincire bağlanmaz; sağlayıcı kotası bu testi etkilememelidir.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const h = require("./live-20-locations-comprehensive.cjs");

const bekle = ms => new Promise(r => setTimeout(r, ms));
const profilSay = () => fs.readdirSync(os.tmpdir()).filter(x => x.startsWith("gh-comp-20-")).length;

let gecen = 0;
const bulgular = [];
function kontrol(ad, kosul, ayrinti) {
  if (kosul) { gecen++; console.log("  ✓ " + ad); return; }
  bulgular.push(`${ad}${ayrinti ? " -> " + ayrinti : ""}`);
  console.log("  ✗ " + ad + (ayrinti ? " -> " + ayrinti : ""));
}

/* Sinyal yolunu ayrı bir çocuk süreçte sınar: kendi sürecimize SIGINT
 * gönderemeyiz (test runner'ı öldürür). */
function sinyalTuru(sinyal) {
  return new Promise(resolve => {
    const kod = `
      const h = require(${JSON.stringify(path.join(__dirname, "live-20-locations-comprehensive.cjs"))});
      (async () => {
        const s = await h.startServer(${JSON.stringify(path.resolve(__dirname, ".."))});
        const b = await h.startBrowser("http://127.0.0.1:" + s.address().port + "/");
        console.log("PROFILE=" + b.profilePath);
        setTimeout(() => process.exit(9), 45000);
      })().catch(e => { console.error("HATA " + e.message); process.exit(1); });
    `;
    const c = spawn(process.execPath, ["-e", kod], { stdio: ["ignore", "pipe", "pipe"] });
    let profil = null, cikti = "";
    c.stdout.on("data", d => {
      cikti += d.toString();
      const m = cikti.match(/^PROFILE=(.+)$/m);
      if (m && !profil) {
        profil = m[1].trim();
        setTimeout(() => { try { c.kill(sinyal); } catch {} }, 400);
      }
    });
    c.on("exit", async () => {
      await bekle(900);   // exit handler'a ve dosya sistemine pay
      resolve({ profil, kaldi: profil ? fs.existsSync(profil) : null });
    });
    setTimeout(() => { try { c.kill("SIGKILL"); } catch {} }, 60000);
  });
}

(async () => {
  console.log("=== HARNESS TEMİZLİK KAPISI (v10.7.71) ===");
  const basSayi = profilSay();
  console.log(`başlangıç profil sayısı: ${basSayi}\n`);

  // 1) NORMAL KAPANIŞ
  console.log("1) normal close() yolu");
  const s = await h.startServer(path.resolve(__dirname, ".."));
  const b = await h.startBrowser("http://127.0.0.1:" + s.address().port + "/");
  const p = b.profilePath;
  kontrol("profil oluşturuldu", fs.existsSync(p), p);
  await b.close();
  await bekle(700);
  s.closeAllConnections?.();
  await new Promise(r => s.close(r));
  kontrol("close() sonrası profil DİSKTE KALMAMALI", !fs.existsSync(p), p);

  // 2) SIGINT
  console.log("\n2) SIGINT yolu");
  const si = await sinyalTuru("SIGINT");
  kontrol("SIGINT: profil yolu alındı", !!si.profil, String(si.profil));
  kontrol("SIGINT sonrası profil DİSKTE KALMAMALI", si.kaldi === false, `kaldi=${si.kaldi}`);

  // 3) SIGTERM
  console.log("\n3) SIGTERM yolu");
  const st = await sinyalTuru("SIGTERM");
  kontrol("SIGTERM: profil yolu alındı", !!st.profil, String(st.profil));
  kontrol("SIGTERM sonrası profil DİSKTE KALMAMALI", st.kaldi === false, `kaldi=${st.kaldi}`);

  /* 4) canli-surucu.cjs — DETERMİNİSTİK KAPIDAKİ İKİNCİ SÜRÜCÜ
   *
   * 31.08.2026 stabilizasyon turunda bulundu: bir önceki turda sızıntının
   * "kapandığı" bildirilmişti, fakat düzeltme YALNIZ
   * live-20-locations-comprehensive.cjs için yapılmıştı. `tests/lib/canli-surucu.cjs`
   * hâlâ `SIGTERM` + 300 ms bekleyip siliyordu — yani aynı hatalı desen.
   * Bu sürücü `shadow-enjeksiyon-v10.7.68` üzerinden ÇEKİRDEK KAPIDA koşuyor,
   * dolayısıyla sızıntı her deterministik turda birikiyordu. `/tmp` altında iki
   * gün yaşamış bir `gh-canli-*` yetimi bunun kanıtıydı.
   */
  console.log("\n4) tests/lib/canli-surucu.cjs kapanış yolu");
  const canliSay = () => fs.readdirSync(os.tmpdir()).filter(x => x.startsWith("gh-canli-")).length;
  const canliBas = canliSay();
  {
    const { surucuBaslat } = require("./lib/canli-surucu.cjs");
    const sur = await surucuBaslat({ kok: path.resolve(__dirname, "..") });
    await sur.kapat();
    await bekle(700);
    const canliSon = canliSay();
    kontrol("canli-surucu kapanışında profil ARTMAMALI", canliSon <= canliBas, `${canliBas} -> ${canliSon}`);
  }
  // Kaynakta hatalı desenin geri gelmemesi için sözleşme kontrolü.
  {
    const src = fs.readFileSync(path.join(__dirname, "lib", "canli-surucu.cjs"), "utf8");
    const kapatBlok = src.slice(src.indexOf("async function kapat"));
    kontrol("canli-surucu SIGKILL kullanıyor (SIGTERM DEĞİL)",
      /SIGKILL/.test(kapatBlok) && !/kill\(['"]SIGTERM/.test(kapatBlok));
    kontrol("canli-surucu silmeden ÖNCE ölümü bekliyor",
      kapatBlok.indexOf("SIGKILL") < kapatBlok.indexOf("rmSync"));
  }

  /* 4b) pwa-warm-upgrade — ÇEKİRDEK KAPIDAKİ ÜÇÜNCÜ SÜRÜCÜ ve EN BÜYÜK SIZINTI
   *
   * Bu test `run-v10.7.36-core.sh` üzerinden deterministik zincirde koşuyor ve
   * profilini HİÇ silmiyordu: her çekirdek turunda ~56 MB. Tek sayımda 25 yetim
   * `gercek-hava-pwa-upgrade-*` dizini bulundu. Üstelik SIGTERM kullanıyordu.
   */
  console.log("\n4b) tests/pwa-warm-upgrade-v10.7.27 kapanış sözleşmesi");
  {
    const src = fs.readFileSync(path.join(__dirname, "pwa-warm-upgrade-v10.7.27.test.cjs"), "utf8");
    const son = src.slice(src.indexOf("} finally {"));
    kontrol("pwa-warm-upgrade profil yolunu dışarı veriyor", /profile\s*}/.test(src) || /,\s*profile\s*\}/.test(src));
    kontrol("pwa-warm-upgrade SIGKILL kullanıyor (SIGTERM DEĞİL)",
      /SIGKILL/.test(son) && !/kill\(["']SIGTERM/.test(son));
    kontrol("pwa-warm-upgrade profili SİLİYOR", /rmSync\(browser\.profile/.test(son));
    kontrol("pwa-warm-upgrade silmeden ÖNCE ölümü bekliyor",
      son.indexOf("SIGKILL") < son.indexOf("rmSync"));
  }

  // 5) NET SIZINTI
  console.log("\n5) net sızıntı");
  await bekle(500);
  const sonSayi = profilSay();
  kontrol("tur sonunda profil sayısı ARTMAMALI", sonSayi <= basSayi, `${basSayi} -> ${sonSayi}`);

  console.log("\n=== SONUÇ ===");
  if (bulgular.length) {
    console.log(`${gecen} geçen / ${bulgular.length} BULGU`);
    process.exit(1);
  }
  console.log(`harness temizlik kapısı: PASS (${gecen} kontrol, 0 bulgu)`);
})().catch(e => { console.error("HARNESS TESTİ ÇÖKTÜ:", e.message); process.exit(1); });
