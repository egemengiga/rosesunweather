/* v10.9.03 kilit testinin karsilastirma tabani: v10.9.02 (f1ae2c1) renderHourly, DEGISTIRILMEDEN.
 * Yeni saatlik matris ayni veriden ayni degerleri (saat/tarih, ikon, sicaklik, his, yagis, risk, nem,
 * UV, ruzgar+yon, ani, firtina, sis, AQI/polen) ayni saat sutununda vermeli.
 * Kaynak: git show f1ae2c1:index.html; yalniz bu fonksiyon cikarildi. */
function renderHourly(data, aqData = null, sharedContext = {}) {
  const hourlyDiv = document.getElementById("hourlyForecast");
  hourlyDiv.innerHTML = "";

  const times = hourlyArray(data, "time");
  const temps = hourlyArray(data, "temperature_2m");
  const feelsArr = hourlyArray(data, "apparent_temperature");
  const codes = hourlyArray(data, "weather_code");
  const rains = hourlyArray(data, "precipitation");
  const probs = hourlyArray(data, "precipitation_probability");
  const humidities = hourlyArray(data, "relative_humidity_2m");
  const uvs = hourlyArray(data, "uv_index");
  const clouds = hourlyArray(data, "cloud_cover");
  const cloudLows = hourlyArray(data, "cloud_cover_low");
  const cloudMids = hourlyArray(data, "cloud_cover_mid");
  const cloudHighs = hourlyArray(data, "cloud_cover_high");
  const winds = hourlyArray(data, "wind_speed_10m");
  const windDirs = hourlyArray(data, "wind_direction_10m");
  const gusts = hourlyArray(data, "wind_gusts_10m");
  /* v10.8.23: sis ve konvektif risk rozetleri icin. visibility ve dew_point_2m
   * zaten cekiliyordu ama saatlik kartta hic kullanilmiyordu; cape bu surumde
   * ayni istege eklendi (ek HTTP yok). */
  const visibilities = hourlyArray(data, "visibility");
  const dews = hourlyArray(data, "dew_point_2m");
  const capes = hourlyArray(data, "cape");
  /* v10.8.72/73: Core 3 sis uzlasisi saat sinifi (yalniz sunum). Eski onbellekte
   * dizi yoksa null doner ve kart v10.8.71 davranisinda kalir. */
  const sisSaatSinifiAt = sisUzlasiOkuyucu(data);

  const now = new Date();
  let startIndex = nextHourlyIndex(times, now);
  if (startIndex < 0) startIndex = 0;

  const endIndex = Math.min(startIndex + 24, times.length);
  const aqTimes = aqData?.hourly?.time || [];
  const displayTimeLabels = buildForecastTimeLabels(times);
  const rainRiskLabel = translateUiText("Yağış riski:");

  const hourlyHtml = [];
  for (let i = startIndex; i < endIndex; i++) {
    const time = displayTimeLabels[i] || safeTimeLabel(times[i]);
    const dayMonth = forecastDayMonthLabel(times[i]);

    const rain = data.hourly?.precipitation_known?.[i] === false ? null : rains[i];
    const prob = probs[i];
    const humidity = humidities[i];
    const uv = uvs[i];
    const cloud = clouds[i];
    const cloudLow = cloudLows[i];
    const cloudMid = cloudMids[i];
    const cloudHigh = cloudHighs[i];

    const rvScore = isValidNumber(sharedContext?.externalSignal?.radarScore)
      ? Number(sharedContext.externalSignal.radarScore)
      : (lastWeatherPos?.rvState?.status === "ok" ? calculateRadarRealityScore(lastWeatherPos.rvState) : 0);
    const hourMs = safeTimeMs(times[i]);
    const horizonHours = hourMs === null ? null : (hourMs - Date.now()) / 3600000;
    const meta = {
      rainVotePct: data.hourly.ensemble_rain_vote_pct?.[i] ?? 0,
      horizonHours,
      isShortTerm: horizonHours !== null && horizonHours >= -0.25 && horizonHours <= 2,
      radarScore: rvScore,
      rvCenter: lastWeatherPos?.rvState?.analysis?.centerEcho ?? false,
      rvNear: lastWeatherPos?.rvState?.analysis?.nearEcho ?? false,
      allowRadarIconAssist: true,
      blockZeroAmountWmoRain: true,
      requireThunderSupport: true,
      directThunder: isThunderWmoCode(codes[i]),
      timeStr: times[i],
      weatherData: data
    };

    const condition = safeSegmentCondition(codes[i], prob, rain, cloud, uv, isDaytimeFor(data, times[i]), cloudLow, cloudMid, cloudHigh, meta);
    const temp = temps[i];
    const feels = feelsArr[i];
    const wind = winds[i];
    const windDir = windDirs[i];
    const gust = gusts[i];

    // AQI & Pollen for this hour
    let aqInfoText = "";
    if (aqData && !aqData.error) {
       // v10.7.24: DST geçiş haftasında model saatleri açık UTC ofseti taşır,
       // hava kalitesi dizisi ise offset'siz yerel saat olarak kalabilir.
       // Metin eşitliği yerine gerçek zaman yakınlığıyla eşleştir.
       const targetAqDate = safeDate(times[i]);
       const nearestAqIdx = targetAqDate ? nearestHourlyIndex(aqTimes, targetAqDate) : -1;
       const nearestAqMs = nearestAqIdx >= 0 ? safeTimeMs(aqTimes[nearestAqIdx]) : null;
       const aqIdx = nearestAqMs !== null && Math.abs(nearestAqMs - targetAqDate.getTime()) <= 90 * 60 * 1000
         ? nearestAqIdx
         : -1;
       if (aqIdx !== -1) {
          const hAqi = aqData.hourly.european_aqi?.[aqIdx];
          const aqiClass = classifyAirQuality(hAqi);
          const hPollen = classifyPollen({
             alder_pollen: aqData.hourly.alder_pollen?.[aqIdx],
             birch_pollen: aqData.hourly.birch_pollen?.[aqIdx],
             grass_pollen: aqData.hourly.grass_pollen?.[aqIdx],
             mugwort_pollen: aqData.hourly.mugwort_pollen?.[aqIdx],
             olive_pollen: aqData.hourly.olive_pollen?.[aqIdx],
             ragweed_pollen: aqData.hourly.ragweed_pollen?.[aqIdx]
          });

          const aqiLabel = localizeEnvironmentalLabel(isValidNumber(hAqi) ? aqiClass.label : "Veri yok");
          const pollenLabel = localizeEnvironmentalLabel(hPollen.label || "Veri yok");

          aqInfoText = `<p class="text-[9px] mt-1 opacity-70 border-t border-slate-700/50 pt-1 font-bold tracking-tight">AQI: ${aqiLabel} · ${translateUiText("Polen")}: ${pollenLabel}</p>`;
       }
    }

    /* ── v10.8.23 saatlik rozetler ──────────────────────────────────────
     * SİS: WMO görüş sınıfları, reality-fog.js. Yağış/kar varken sis iddiası
     * düşürülür (görüşü yağış da kapatır, sebebi sormak zorundayız).
     * KONVEKSİYON: reality-lightning.js riskiCoz(). Rozet KASITLI OLARAK
     * muhafazakârdır. 18.09.2026da yalnız 4 fırtınalı + 2 sakin nokta
     * ölçebildim (CAPE 1210-1430 bulut >=99 / 370 bulut 61 / 160 bulut 100);
     * bu n ile CAPE yüksek + bulut çok için bir ALARM eşiği seçmek, bu
     * projenin kendi kuralına (eşik ölçümle seçilir) aykırı olurdu ve sıcak
     * iklimde her yaz öğleden sonrası yanlış alarm üretirdi.
     * Bu yüzden: ALARM yalnız model fırtına kodunda veya CAPE>=2500de;
     * ORTA seviyede yalnız ÇIPLAK SAYI gösterilir. Sayı yanlış alarm değildir.
     * Gerçek zamanlı fırtına görünürlüğü uydu GÖZLEM kanalının işidir
     * (hero satırı), tahmin kartının değil. */
    const fogApi = window.RealityFog;
    const sisCozum = fogApi?.sisiCoz ? fogApi.sisiCoz({
      gorus: visibilities[i],
      gorusBirim: "m",
      dayanak: "model",
      sicaklik: temps[i],
      ciyNoktasi: dews[i],
      bagilNem: humidity,
      ruzgarKmh: wind,
      yagisMm: rain,
      havaKodu: codes[i]
    }) : null;
    let sisRozet = "";
    if (sisCozum?.gecerli === true && (sisCozum.sis === true || sisCozum.sinif === "PUS")) {
      const sisEtiket = sisCozum.sinif === "COK_YOGUN_SIS" ? "Çok yoğun sis"
        : sisCozum.sinif === "YOGUN_SIS" ? "Yoğun sis"
        : sisCozum.sinif === "SIS" ? "Sis" : "Pus";
      /* v10.8.73: rozet rengi uzlasi rozetiyle ayni olcekten (bkz. sisRozetStili). */
      const sisStil = sisRozetStili(sisCozum.sinif === "PUS" ? null : sisCozum.sinif);
      sisRozet = `<p class="text-[10px] mt-1.5 font-bold px-1.5 py-0.5 rounded border ${sisStil} inline-block">🌫️ ${translateUiText(sisEtiket)}</p>`;
    }
    /* v10.8.72: Core 3 sis uzlasisi SUNUM katmani. condition DEGISMEZ; yalniz
     * kartta cizilen ikon ve rozet secilir (bkz. sisUzlasisiSunumu). */
    const sisSunum = sisUzlasisiSunumu(sisSaatSinifiAt(i), condition, rain, sisCozum);
    if (sisSunum.rozetEtiket) {
      sisRozet = `<p class="text-[10px] mt-1.5 font-bold px-1.5 py-0.5 rounded border ${sisRozetStili(sisSunum.rozetSinif)} inline-block">🌫️ ${translateUiText(sisSunum.rozetEtiket)}</p>`;
    }
    const kartIkonu = sisSunum.ikon || condition.icon;

    const lightningApi = window.RealityLightning;
    const capeRisk = lightningApi?.riskiCoz ? lightningApi.riskiCoz({
      cape: capes[i],
      bulut: cloud,
      yagisOlasilik: prob,
      yagisMm: rain,
      modelThunder: isThunderWmoCode(codes[i])
    }) : null;
    let firtinaRozet = "";
    if (capeRisk && capeRisk.seviye !== "BILINMIYOR" && capeRisk.seviye !== "YOK") {
      const alarm = capeRisk.seviye === "YUKSEK" || isThunderWmoCode(codes[i]);
      firtinaRozet = alarm
        ? `<p class="text-[10px] mt-1.5 font-bold text-amber-200 bg-amber-950/80 border border-amber-500/50 px-1.5 py-0.5 rounded inline-block">⚡ ${translateUiText("Fırtına riski")}</p>`
        : `<p class="text-[10px] mt-1 font-bold text-amber-300/80">⚡ CAPE ${Math.round(Number(capeRisk.cape))}</p>`;
    }

    hourlyHtml.push(`
      <div class="flex-shrink-0 bg-slate-800 border border-slate-700 p-3 rounded-2xl text-center min-w-[118px] overflow-hidden">
        <p class="text-sm text-slate-400 mb-2 whitespace-nowrap"><span class="font-bold">${time}</span>${dayMonth ? ` - ${dayMonth}` : ""}</p>
        <i class="bi ${kartIkonu} text-3xl text-sky-300"></i>
        <p class="font-black text-xl mt-2">${fmtNum(temp)}°C</p>
        <p class="text-xs text-orange-300">His: ${fmtNum(feels)}°C</p>
        <p class="text-xs text-sky-300 mt-2">Yağış: ${fmtNum(rain)} mm</p>
        <p class="text-xs text-indigo-300">${rainRiskLabel} ${prob ?? "--"}/100</p>
        <p class="text-xs text-cyan-300">Nem: %${isValidNumber(humidity) ? fmtNum(humidity, 0) : "--"}</p>
        <p class="text-xs text-yellow-300">UV: ${isValidNumber(uv) ? fmtNum(uv, 1) : "--"}</p>
        <p class="text-xs text-teal-300 mt-1">Rüzgâr: ${windText(wind, windDir)}</p>
        <p class="text-xs text-red-300">Ani: ${windText(gust, windDir)}</p>
        ${firtinaRozet}
        ${sisRozet}
        ${aqInfoText}
      </div>
    `);
  }
  hourlyDiv.innerHTML = hourlyHtml.join("");
  setupHourlyScrollCue(hourlyDiv);
}
