/* v10.9.33 — UI-only announcement. No weather inputs, network decisions or tracking. */
(() => {
  "use strict";
  // Explicit packaging stamp. Missing/ambiguous stamps and TEST fail closed.
  const stamps = document.querySelectorAll('meta[name="gh-environment"]');
  if (stamps.length !== 1 || stamps[0].content !== "production"
      || document.querySelector('meta[name="gh-build"]')) return;
  // Stable announcement identity preserves the current day count across patch releases.
  const VERSION = "external-use-v10.9.30", LIMIT = 10;
  const DB = "rosesun-announcements", STORE = "shows";
  const HANDOFF = "rosesun.announcement.sw-handoff.v10.9.30";
  const ALT = "Duyuru görseli: RoseSun Weather dış kullanıma kapanıyor. Yeterli kullanıcı ilgisi görülmediği için yalnızca bireysel kullanım için sürdürüleceği ve destek verenlere teşekkür edildiği belirtiliyor.";
  let disabled = false, pending = false, shownHere = false, skipStartup = false;
  let dialog, image, images, body, title, feedback, ok, previousFocus, shownDay;
  const dayFormat = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const dayKey = () => {
    const parts = dayFormat.formatToParts(new Date());
    return ["year", "month", "day"].map(type => parts.find(p => p.type === type).value).join("-");
  };
  const tr = text => typeof translateUiText === "function" ? translateUiText(text) : text;
  // A transient receipt is ONLY for the app's own SW reload, never normal reloads.
  // If session storage is unavailable, suppress instead of risking repeated popups.
  try {
    const raw = sessionStorage.getItem(HANDOFF);
    sessionStorage.removeItem(HANDOFF);
    sessionStorage.setItem(HANDOFF + ".probe", "1");
    sessionStorage.removeItem(HANDOFF + ".probe");
    if (raw) {
      try { const receipt = JSON.parse(raw); skipStartup = receipt.version === VERSION && receipt.day === dayKey()
        && Number.isFinite(receipt.at) && Date.now() - receipt.at >= 0
        && Date.now() - receipt.at < 120000; } catch (_) { disabled = true; }
    }
  } catch (_) { disabled = true; }

  function build() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.id = "ghAnnouncement";
    dialog.setAttribute("aria-labelledby", "ghAnnouncementTitle");
    dialog.setAttribute("data-gh-ceviri-hazir", "true");
    title = document.createElement("h2"); title.id = "ghAnnouncementTitle";
    body = document.createElement("div"); body.className = "gh-announcement-body";
    images = ["./duyuru-kirmizi-v10.9.30.jpg", "./duyuru-v10.9.30.jpg"].map(src => {
      const img = document.createElement("img"); img.src = src; img.width = 1254; img.height = 1254;
      return img;
    });
    const actions = document.createElement("div"); actions.className = "gh-announcement-actions";
    feedback = document.createElement("a");
    ok = document.createElement("button"); ok.type = "button";
    ok.addEventListener("click", () => dialog.close());
    actions.append(feedback, ok); dialog.append(title, body, actions);
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      document.documentElement.classList.remove("gh-announcement-open");
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    });
  }

  async function loadImage() {
    build();
    // Decode both originals before claiming a slot, so concurrent tabs can
    // choose the correct parity INSIDE the single atomic counter transaction.
    await Promise.all(images.map(async img => {
      if (!img.complete) await new Promise((resolve, reject) => {
        const clean = () => { img.removeEventListener("load", loaded); img.removeEventListener("error", failed); clearTimeout(timer); };
        const loaded = () => { clean(); resolve(); };
        const failed = () => { clean(); reject(new Error("announcement image unavailable")); };
        const timer = setTimeout(failed, 10000);
        img.addEventListener("load", loaded, { once: true });
        img.addEventListener("error", failed, { once: true });
      });
      if (!img.naturalWidth) throw new Error("announcement image unavailable");
      if (img.decode) await img.decode();
    }));
  }

  function showAndCount() {
    return new Promise(resolve => {
      let finished = false, db;
      const finish = () => { if (finished) return; finished = true; clearTimeout(timeout); db?.close(); resolve(); };
      const timeout = setTimeout(() => { disabled = true; finish(); }, 4000);
      let request;
      try { request = indexedDB.open(DB, 1); } catch (_) { disabled = true; finish(); return; }
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onerror = () => { disabled = true; finish(); };
      request.onblocked = () => { disabled = true; finish(); };
      request.onsuccess = () => {
        db = request.result;
        if (finished) { db.close(); return; }
        db.onversionchange = () => db.close();
        let tx, opened = false;
        try {
          tx = db.transaction(STORE, "readwrite");
          const store = tx.objectStore(STORE);
          const read = store.get(VERSION);
          read.onsuccess = () => {
            if (disabled || window.__ghSurumYenilemesiBekliyor
                || document.visibilityState !== "visible" || dialog.open) return;
            const record = read.result, today = dayKey();
            // Migrate the unpublished lifetime-five schema without touching
            // location/preferences. Corruption/future dates fail closed.
            const legacy = record && record.version === VERSION && record.day === undefined
              && record.schema === undefined && Number.isInteger(record.count)
              && record.count >= 0 && record.count <= 5;
            const valid = record && record.schema === 2 && record.version === VERSION
              && /^\d{4}-\d{2}-\d{2}$/.test(record.day)
              && Number.isInteger(record.count) && record.count >= 0 && record.count <= LIMIT;
            const count = record === undefined || legacy ? 0
              : valid ? record.day < today ? 0 : record.day === today ? Math.min(record.count, LIMIT) : LIMIT : LIMIT;
            if (count >= LIMIT) return;
            try {
              const target = document.getElementById("feedbackEmailLink");
              if (!target || !target.getAttribute("href")?.startsWith("mailto:")) return;
              image = images[count % 2];
              body.replaceChildren(image); body.scrollTop = 0;
              dialog.dataset.artwork = count % 2 === 0 ? "red" : "blue";
              title.textContent = tr("RoseSun Weather duyurusu"); image.alt = tr(ALT);
              feedback.textContent = tr("Geri bildirim gönder"); feedback.href = target.href;
              feedback.setAttribute("aria-label", tr("E-posta ile geri bildirim gönder"));
              ok.textContent = tr("Tamam");
              previousFocus = document.activeElement;
              dialog.showModal(); opened = true;
              document.documentElement.classList.add("gh-announcement-open");
              if (!dialog.open || !dialog.getBoundingClientRect().width) throw new Error("not visible");
              store.put({ schema: 2, version: VERSION, day: today, count: count + 1 }, VERSION);
              shownHere = true; shownDay = today;
              ok.focus({ preventScroll: true });
            } catch (_) { tx.abort(); }
          };
          tx.oncomplete = finish;
          tx.onabort = tx.onerror = () => {
            disabled = true;
            if (opened && dialog.open) dialog.close();
            finish();
          };
        } catch (_) { disabled = true; finish(); }
      };
    });
  }

  async function refresh() {
    if (disabled || pending || dialog?.open || document.visibilityState !== "visible") return;
    pending = true;
    try {
      // Wait for registration.update + real worker state, not a fixed delay.
      await window.__ghSwBaslangicHazir;
      if (window.__ghSurumYenilemesiBekliyor) return;
      await loadImage();
      if (window.__ghSurumYenilemesiBekliyor) return;
      await showAndCount();
    } catch (_) { /* Failed image does not consume a showing. Retry on next refresh. */ }
    finally { pending = false; }
  }
  window.ghDuyuru = Object.freeze({ refresh, prepareSwReload() {
    if (!shownHere) return;
    try { sessionStorage.setItem(HANDOFF, JSON.stringify({ version: VERSION, day: shownDay, at: Date.now() })); } catch (_) {}
  } });
  const startup = () => {
    if (skipStartup || disabled) return;
    if (document.visibilityState === "visible") void refresh();
    else document.addEventListener("visibilitychange", function visible() {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", visible); void refresh();
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startup, { once: true });
  else startup();
})();
