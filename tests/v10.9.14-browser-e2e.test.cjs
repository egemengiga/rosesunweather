// tests/v10.9.14-browser-e2e.test.cjs
// RoseSun Weather v10.9.14 — Headless Chrome CDP E2E Doğrulama Testi.
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert");
const { surucuBaslat } = require("/srv/rosesun-weather/tests/lib/canli-surucu.cjs");

async function runBrowserE2E() {
  console.log("=== ROSESUN WEATHER v10.9.14 BROWSER E2E TESTİ ===");
  const html = fs.readFileSync(path.resolve(__dirname, "../index.html"), "utf8");
  const server = http.createServer((req, res) => {
    const pn = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (pn.startsWith("/service-worker.js")) return res.writeHead(404).end("disabled");
    if (pn === "/" || pn === "/index.html") {
      return res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" }).end(html);
    }
    const localPath = path.resolve(__dirname, "..", pn.replace(/^\/+/, ""));
    if (fs.existsSync(localPath) && fs.statSync(localPath).isFile()) {
      const ext = path.extname(localPath);
      const mime = { ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
      res.writeHead(200, { "content-type": mime[ext] || "application/octet-stream" });
      return fs.createReadStream(localPath).pipe(res);
    }
    res.writeHead(404).end();
  });

  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/`;

  const s = await surucuBaslat({ hedef: url });
  let passed = 0;

  try {
    const viewports = [
      { name: "390px Mobil", width: 390, height: 844, expectedFont: "23px", minIconW: 22, maxIconW: 24, mobile: true },
      { name: "768px Tablet", width: 768, height: 1024, expectedFont: "25px", minIconW: 24, maxIconW: 26, mobile: false },
      { name: "1280px Masaüstü", width: 1280, height: 900, expectedFont: "26px", minIconW: 25, maxIconW: 27, mobile: false },
      { name: "1920px Geniş Masaüstü", width: 1920, height: 1080, expectedFont: "26px", minIconW: 25, maxIconW: 27, mobile: false }
    ];

    for (const vp of viewports) {
      await s.cdp("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.mobile
      });
      await s.konumOlc(41.0082, 28.9784, "Istanbul");
      await new Promise(r => setTimeout(r, 800));

      const metrics = await s.ev(`(() => {
        const cell = document.querySelector("#hourlyForecast .gh-sh-ikon");
        const icon = cell ? cell.querySelector("i") : null;
        const labelCell = document.querySelector("#hourlyLabels .gh-sh-ikon");
        const labelIcon = labelCell ? labelCell.querySelector("i") : null;

        const cellR = cell ? cell.getBoundingClientRect() : null;
        const iconR = icon ? icon.getBoundingClientRect() : null;
        const cs = icon ? window.getComputedStyle(icon) : null;
        const labelCs = labelIcon ? window.getComputedStyle(labelIcon) : null;

        return {
          cellH: cellR ? Math.round(cellR.height) : null,
          iconW: iconR ? Math.round(iconR.width * 100) / 100 : null,
          iconH: iconR ? Math.round(iconR.height * 100) / 100 : null,
          fontSize: cs ? cs.fontSize : null,
          topOffset: cellR && iconR ? Math.round((iconR.top - cellR.top) * 100) / 100 : null,
          bottomOffset: cellR && iconR ? Math.round((cellR.bottom - iconR.bottom) * 100) / 100 : null,
          labelFontSize: labelCs ? labelCs.fontSize : null
        };
      })()`);

      assert.strictEqual(metrics.fontSize, vp.expectedFont, `${vp.name}: Font boyutu ${vp.expectedFont} olmalı, alınan: ${metrics.fontSize}`);
      assert.ok(metrics.iconW >= vp.minIconW && metrics.iconW <= vp.maxIconW, `${vp.name}: İkon genişliği ${vp.minIconW}-${vp.maxIconW} arasında olmalı, alınan: ${metrics.iconW}`);
      assert.strictEqual(metrics.cellH, 34, `${vp.name}: Satır yüksekliği 34px sabit kalmalı, alınan: ${metrics.cellH}`);
      assert.ok(metrics.topOffset >= 3.0, `${vp.name}: Üstten boşluk en az 3px olmalı (çizgiye değmemeli), alınan: ${metrics.topOffset}`);
      assert.ok(metrics.bottomOffset >= 3.0, `${vp.name}: Alttan boşluk en az 3px olmalı (çizgiye değmemeli), alınan: ${metrics.bottomOffset}`);
      assert.strictEqual(metrics.labelFontSize, "15px", `${vp.name}: Sol etiket sütunundaki ikon 15px sabit kalmalı, alınan: ${metrics.labelFontSize}`);

      console.log(`  ✓ ${vp.name}: font=${metrics.fontSize}, icon=${metrics.iconW}x${metrics.iconH}px, offsets=${metrics.topOffset}/${metrics.bottomOffset}px, labelIcon=${metrics.labelFontSize}`);
      passed++;
    }
  } finally {
    await s.kapat();
    await new Promise(r => server.close(r));
  }

  console.log(`\nBAŞARILI: ${passed}/4 viewport testi eksiksiz geçti.\n`);
  process.exit(0);
}

runBrowserE2E().catch(err => {
  console.error(err);
  process.exit(1);
});
