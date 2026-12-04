/* RoseSun Weather · Geçmiş — headless Chrome (CDP) test sürücüsü.
 *
 * Süreç hijyeni (AI_RUNTIME_RULES §1–§3):
 *  - her koşu benzersiz geçici --user-data-dir (önek gh-gecmis-),
 *  - Chrome kendi süreç grubunda (detached) başlar; kapanışta GRUBUN TAMAMI
 *    SIGKILL alır ve profil silinir,
 *  - kapat() finally / SIGINT / SIGTERM / exit yollarının hepsinden çağrılır,
 *  - geniş isimli kill (pkill chrome vb.) KULLANILMAZ; yalnız kendi PID grubu.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const GECMIS = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const REPO = resolve(GECMIS, "..");
const bekle = ms => new Promise(r => setTimeout(r, ms));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json"
};
// Yayın paketinde kökten kopyalanan marka dosyaları (deploy-gecmis.sh ile aynı liste).
const KOKTEN = new Set(["favicon.ico", "favicon-32x32.png", "apple-touch-icon.png", "icon-192.png",
  "rosesun-logo-header-transparent.svg", "icon-maskable-512.png"]);
const YAYIN = new Set(["index.html", "history.css", "history-icons.css", "robots.txt"]);

/* Yerel statik sunucu: YALNIZ yayın paketine girecek dosyaları sunar
 * (testler, package.json, scripts yayında yoktur — burada da 404). */
export function yerelSunucu() {
  const server = createServer((req, res) => {
    const pn = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "");
    const ad = pn === "" ? "index.html" : pn;
    let dosya = null;
    if (YAYIN.has(ad) || (/^js\/history-[a-z0-9]+\.js$/.test(ad))) dosya = resolve(GECMIS, ad);
    else if (KOKTEN.has(ad)) dosya = resolve(REPO, ad);
    if (!dosya || !(dosya.startsWith(GECMIS + sep) || dosya.startsWith(REPO + sep)) || !existsSync(dosya) || !statSync(dosya).isFile()) {
      res.writeHead(404, { "content-type": "text/plain" }).end("404");
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[extname(dosya)] || "application/octet-stream",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    });
    res.end(readFileSync(dosya));
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r(server)));
}

export async function tarayiciBaslat({ port = 19500 + Math.floor(Math.random() * 400), ekArgs = [] } = {}) {
  const profil = mkdtempSync(join(tmpdir(), "gh-gecmis-"));
  const bin = process.env.CHROME_BIN || (existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : "chromium");
  const chrome = spawn(bin, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    `--user-data-dir=${profil}`, `--remote-debugging-port=${port}`, ...ekArgs, "about:blank"
  ], { stdio: "ignore", detached: true });

  let kapandi = false;
  const kapat = () => {
    if (kapandi) return;
    kapandi = true;
    try { process.kill(-chrome.pid, "SIGKILL"); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    for (let i = 0; i < 5; i++) {
      try { rmSync(profil, { recursive: true, force: true }); break; } catch {}
    }
  };
  const sinyal = () => { kapat(); process.exit(130); };
  process.once("SIGINT", sinyal);
  process.once("SIGTERM", sinyal);
  process.once("exit", kapat);

  let hedefler = [];
  for (let i = 0; i < 150; i++) {
    try {
      hedefler = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      if (hedefler.some(t => t.type === "page")) break;
    } catch {}
    await bekle(100);
  }
  const sayfa = hedefler.find(t => t.type === "page");
  if (!sayfa) {
    kapat();
    throw new Error("CDP sayfa hedefi bulunamadi");
  }
  const ws = new WebSocket(sayfa.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  let id = 0;
  const bekleyen = new Map();
  const dinleyiciler = new Map();
  const hatalar = [];
  ws.addEventListener("message", e => {
    const m = JSON.parse(e.data);
    if (m.id && bekleyen.has(m.id)) {
      const h = bekleyen.get(m.id);
      bekleyen.delete(m.id);
      m.error ? h.reject(new Error(m.error.message)) : h.resolve(m.result);
      return;
    }
    if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      hatalar.push(String(d?.exception?.description || d?.text || "Uncaught").split("\n")[0]);
    }
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      hatalar.push("console.error: " + m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 200));
    }
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/ERR_NAME_NOT_RESOLVED|favicon/.test(m.params.entry.text)) {
      hatalar.push("log: " + m.params.entry.text.slice(0, 200));
    }
    for (const fn of dinleyiciler.get(m.method) || []) fn(m.params);
  });
  const gonder = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    bekleyen.set(n, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const on = (method, fn) => {
    if (!dinleyiciler.has(method)) dinleyiciler.set(method, []);
    dinleyiciler.get(method).push(fn);
  };
  const ev = async expr => {
    const r = await gonder("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error("ev: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  await gonder("Runtime.enable");
  await gonder("Page.enable");
  await gonder("Log.enable");

  return {
    gonder,
    on,
    ev,
    hatalar,
    pid: chrome.pid,
    profil,
    port,
    async git(url) {
      await gonder("Page.navigate", { url });
      for (let i = 0; i < 100; i++) {
        if (await ev("document.readyState").catch(() => "") === "complete") break;
        await bekle(100);
      }
    },
    async bekleKosul(expr, ms = 20000) {
      const son = Date.now() + ms;
      while (Date.now() < son) {
        try { if (await ev(expr)) return true; } catch {}
        await bekle(150);
      }
      return false;
    },
    async ekranGoruntusu(yol) {
      const r = await gonder("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
      const { writeFileSync } = await import("node:fs");
      writeFileSync(yol, Buffer.from(r.data, "base64"));
    },
    async gorunum(width, height, mobile = width < 700) {
      await gonder("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    },
    kapat
  };
}

/* Aynı tarayıcıdaki başka bir sekmeye (ör. target=_blank ile açılan) CDP ile bağlanır. */
export async function sekmeyeBaglan(port, targetId) {
  const liste = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const hedef = liste.find(t => t.id === targetId);
  if (!hedef) throw new Error("sekme bulunamadi: " + targetId);
  const ws = new WebSocket(hedef.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", rej, { once: true }); });
  let id = 0;
  const bekleyen = new Map();
  const dinleyiciler = new Map();
  const hatalar = [];
  ws.addEventListener("message", e => {
    const m = JSON.parse(e.data);
    if (m.id && bekleyen.has(m.id)) {
      const h = bekleyen.get(m.id); bekleyen.delete(m.id);
      m.error ? h.reject(new Error(m.error.message)) : h.resolve(m.result);
      return;
    }
    if (m.method === "Runtime.exceptionThrown") hatalar.push(String(m.params.exceptionDetails?.exception?.description || "Uncaught").split("\n")[0]);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") hatalar.push("console.error: " + m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 200));
    for (const fn of dinleyiciler.get(m.method) || []) fn(m.params);
  });
  const gonder = (method, params = {}) => new Promise((res, rej) => { const n = ++id; bekleyen.set(n, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => {
    const r = await gonder("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error("ev: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  return {
    gonder, ev, hatalar,
    on: (method, fn) => { if (!dinleyiciler.has(method)) dinleyiciler.set(method, []); dinleyiciler.get(method).push(fn); },
    async bekleKosul(expr, ms = 20000) { const son = Date.now() + ms; while (Date.now() < son) { try { if (await ev(expr)) return true; } catch {} await bekle(150); } return false; },
    kapat: () => { try { ws.close(); } catch {} }
  };
}

export { GECMIS, REPO };
