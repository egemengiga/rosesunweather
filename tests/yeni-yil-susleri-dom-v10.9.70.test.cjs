'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {surucuBaslat, bekle} = require('./lib/canli-surucu.cjs');
const {yama} = require('./lib/meteo-senaryolar.cjs');

const root = path.resolve(__dirname, '..');
const evidence = process.env.GH_NEWYEAR_EVIDENCE;
const target = process.env.GH_HEDEF || 'yerel';
const inject = `
(() => {
  const NativeDate = Date;
  window.__newYearDate = new NativeDate(2026, 11, 2, 14).getTime();
  window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [window.__newYearDate])); }
    static now() { return window.__newYearDate; }
  };
  const fetchSameOrigin = window.fetch.bind(window);
  window.fetch = (input, options) => {
    const url = new URL(input?.url || input, location.href);
    if (url.origin === location.origin) return fetchSameOrigin(input, options);
    return Promise.reject(new Error('offline fixture'));
  };
  const defaults = {
    gh_theme_preference: 'newyear',
    gh_color_scheme: 'dark',
    'rosesun.current.details': 'open',
    gh_yardim_gorulen: '2026-09-25-15-gun-v1',
    gh_pwa_kurulu: '1',
    gh_future_used: '1',
    gh_history_used: '1',
    rsw_yeniyil_2027_duyuru: 'devam:1',
    gh_duyuru_rusca_v1: '1',
    gh_duyuru_acik_tema_v2: '1',
    'rsw_whatsnew_v10.9.06': '1',
    'rsw_whatsnew_v10.9.13_cikolata': '1',
    gh_duyuru_sosyal_takip_v1: '1',
    last_selected_location: JSON.stringify({lat:40.3517,lon:27.9743,name:'Bandırma, Balıkesir',source:'manual'})
  };
  for (const [k,v] of Object.entries(defaults)) if (!localStorage.getItem(k)) localStorage.setItem(k,v);
})();
${yama('dondurucuKar')}
`;

const sceneState = `(() => {
  const node = document.getElementById('ghNewYearScene');
  const box = el => {
    const {x,y,width,height} = el.getBoundingClientRect();
    return {x,y,width,height};
  };
  const grid = document.getElementById('currentMetrics');
  return {
    scene: node?.dataset.scene,
    bounds: node ? box(node) : null,
    grid: box(grid),
    columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
    hero: box(document.getElementById('currentWeather')),
    viewport: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    iconBounds: [...(node?.children || [])].filter(e => e.getClientRects().length).map(box),
    position: node ? getComputedStyle(node).gridArea : null,
    pointer: node ? getComputedStyle(node).pointerEvents : null,
    background: node ? getComputedStyle(node).backgroundImage : null,
    hiddenFromAX: node?.getAttribute('aria-hidden') === 'true' && node.inert,
    cards: [...grid.querySelectorAll('[data-metric-card]')].map(e => ({
      ...box(e), kind:e.dataset.metricCard,
      ink:getComputedStyle(e.querySelector('[data-tone-value]')).color,
      edge:getComputedStyle(e).borderColor,
      bg:getComputedStyle(e).backgroundColor
    })),
    warning: ['finalDecisionText','finalDecisionBadge'].map(id => {
      const e = document.getElementById(id);
      const cs = getComputedStyle(e);
      return [e.textContent, cs.color, cs.backgroundColor, cs.borderColor];
    }),
    loaded: node ? [...node.querySelectorAll('img')].filter(e => e.getClientRects().length && e.naturalWidth).map(e => e.src.split('/').pop()) : [],
    visible: node ? [...node.children].filter(e => e.getClientRects().length).map(e => e.classList.value) : []
  };
})()`;

async function until(browser, expression) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await browser.ev(expression) === true) return;
    await bekle(125);
  }
  throw Error('Timed out: ' + expression);
}
async function resize(browser, width, height, mobile = false) {
  await browser.cdp('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile});
  await browser.cdp('Emulation.setTouchEmulationEnabled', {enabled:mobile});
}
async function screenshot(browser, name) {
  if (!evidence) return;
  const shot = await browser.cdp('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(evidence,name + '.png'), Buffer.from(shot.data,'base64'));
}

async function main() {
  const browser = await surucuBaslat({kok:root, hedef:target, oncedenEnjekte:inject, agIzle:true});
  const ready = `document.readyState === 'complete' && document.getElementById('temp')?.textContent.includes('°') &&
    !document.getElementById('aqiCard')?.classList.contains('hidden') &&
    !document.getElementById('currentWeather')?.classList.contains('hidden') &&
    document.querySelectorAll('#ghNewYearScene[data-scene]').length === 1`;
  const result = {};
  try {
    await resize(browser,390,900,true);
    await browser.ev(`void getWeather(40.3517,27.9743,'Bandırma, Balıkesir',{selectionMode:'manual'})`);
    await until(browser, ready);
    const mobile = await browser.ev(sceneState);
    assert.equal(mobile.columns, 2);
    assert.equal(mobile.visible.length, 2);
    assert.equal(mobile.bounds.height, mobile.cards.at(-1).height);
    await screenshot(browser,'mobil-koyu');
    await browser.ev(`selectColorScheme('light')`);
    await bekle(400);
    await screenshot(browser,'mobil-acik');
    await browser.ev(`document.getElementById('currentMetrics').scrollIntoView({block:'start', behavior:'instant'})`);
    await screenshot(browser,'mobil-acik-aqi');
    await browser.ev(`selectColorScheme('dark')`);
    await bekle(400);
    await screenshot(browser,'mobil-koyu-aqi');
    await browser.ev(`window.scrollTo({top:0,behavior:'instant'})`);

    result.actualColdWeatherScene = (await browser.ev(sceneState)).scene;
    assert.ok(['snow', 'cold'].includes(result.actualColdWeatherScene));
    await browser.ev(`ghUpdateNewYearScene('bi-cloud-snow',-14,true)`);
    await resize(browser,1440,1100);
    await browser.ev(`selectColorScheme('dark')`);
    await until(browser, `${sceneState}.loaded.length === 2`);
    await bekle(600);
    const dark = await browser.ev(sceneState);
    const aqi = dark.cards.find(e => e.kind === 'airQuality');
    assert.ok(aqi.width > 0 && dark.bounds.width > aqi.width * 3);
    assert.equal(dark.bounds.y, aqi.y);
    assert.equal(dark.bounds.height, aqi.height);
    assert.ok(dark.bounds.x > aqi.x + aqi.width);
    assert.ok(Math.abs(dark.bounds.x + dark.bounds.width - dark.grid.x - dark.grid.width) < 1);
    assert.equal(dark.pointer, 'none');
    assert.equal(dark.hiddenFromAX, true);
    assert.ok(dark.visible.some(c => c.includes('gh-ny-fistik')));
    await screenshot(browser,'masaustu-koyu-kar');

    await browser.ev(`document.getElementById('ghNewYearScene').style.display = 'none'`);
    const without = await browser.ev(sceneState);
    assert.deepEqual(without.cards, dark.cards);
    assert.deepEqual(without.grid, dark.grid);
    assert.deepEqual(without.warning, dark.warning);
    await browser.ev(`document.getElementById('ghNewYearScene').style.removeProperty('display')`);

    await browser.ev(`selectColorScheme('light')`);
    await bekle(450);
    await screenshot(browser,'masaustu-acik-kar');
    result.light = await browser.ev(sceneState);
    assert.notEqual(result.light.background, dark.background);
    for (const scheme of ['light','dark']) {
      await browser.ev(`selectColorScheme('${scheme}')`);
      await bekle(400);
      const contrast = await browser.ev(`(() => {
        const luminance = value => {
          const rgb = value.startsWith('#') ? value.slice(1).match(/../g).map(v => parseInt(v,16))
            : value.match(/[\\d.]+/g).slice(0,3).map(Number);
          return rgb.map(v => v/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
            .reduce((sum,v,i) => sum + v*[.2126,.7152,.0722][i],0);
        };
        const ratio = (a,b) => {
          const levels = [luminance(a),luminance(b)].sort((x,y)=>y-x);
          return (levels[0]+.05)/(levels[1]+.05);
        };
        const prefs = getComputedStyle(document.documentElement);
        const greeting = getComputedStyle(document.getElementById('currentWeather'),'::after');
        const hero = prefs.getPropertyValue('--gh-theme-hero-from').trim();
        const card = prefs.getPropertyValue('--gh-theme-card-bg').trim();
        const ink = getComputedStyle(document.querySelector('h1.gh-brand-title')).color;
        return {
          brand: ratio(ink, card),
          greeting: ratio(greeting.color, '${scheme}' === 'light' ? greeting.backgroundColor : '#424F3E'),
          hero: ratio(getComputedStyle(document.querySelector('.gh-current-place')).color, hero)
        };
      })()`);
      for (const [label,ratio] of Object.entries(contrast)) assert.ok(ratio >= 4.5, scheme + ' ' + label + ': ' + ratio);
      result[scheme + 'Contrast'] = contrast;
    }
    await browser.ev(`selectColorScheme('light')`);
    await bekle(400);

    // Every weather branch and both sides of the calendar boundary.
    const cases = [
      ['rain','bi-cloud-rain',-2,false,['hot-coffee.svg']],
      ['cold','bi-cloud',-1,true,['hot-coffee.svg','chocolate.svg']],
      ['sun','bi-sun',9,true,[]],
      ['night','bi-cloud-moon',4,false,[]],
      ['winter','bi-cloud',4,true,['snowflake.svg','snowman.svg','hot-coffee.svg','chocolate.svg']],
      ['celebration','bi-snow',-5,false,['fireworks.svg','new-year-clock-2027.svg'],[2026,11,31]],
      ['celebration','bi-sun',10,true,['fireworks.svg','new-year-clock-2027.svg'],[2027,0,1]],
      ['sun','bi-sun',10,true,[],[2027,0,2]]
    ];
    for (const [scene, icon, feels, day, assets, date = [2026,11,30]] of cases) {
      await browser.ev(`window.__newYearDate = new Date(${date.join(',')},14).getTime();
        ghUpdateNewYearScene(${JSON.stringify(icon)},${feels},${day})`);
      await until(browser, `${sceneState}.loaded.length === ${assets.length}`);
      const state = await browser.ev(sceneState);
      assert.equal(state.scene, scene);
      assert.ok(state.bounds.width > 0 && state.visible.length);
      assert.deepEqual(state.loaded, assets);
      if (['rain','winter','celebration'].includes(scene)) await screenshot(browser,'masaustu-acik-'+scene);
    }
    await browser.ev(`selectColorScheme('dark'); ghUpdateNewYearScene('bi-cloud-rain',8,true)`);
    await until(browser, `${sceneState}.loaded.length === 1`);
    await bekle(400);
    await screenshot(browser,'masaustu-koyu-yagmur');

    // A hidden or displaced AQI card, a newly occupied cell, and a collapsed grid all hide the scene.
    for (const [add, reset] of [
      [`document.getElementById('aqiCard').classList.add('hidden')`,`document.getElementById('aqiCard').classList.remove('hidden')`],
      [`document.querySelector('[data-metric-card="temperature"]').hidden = true`,`document.querySelector('[data-metric-card="temperature"]').hidden = false`],
      [`document.getElementById('currentMetrics').appendChild(Object.assign(document.createElement('div'),{id:'extraCard'}))`,`document.getElementById('extraCard').remove()`],
      [`document.getElementById('ghCurrentDetailsToggle').click()`,`document.getElementById('ghCurrentDetailsToggle').click()`]
    ]) {
      await browser.ev(add);
      assert.equal((await browser.ev(sceneState)).bounds.width,0,add);
      await browser.ev(reset);
    }
    for (const theme of ['spring','default','chocolate','winter','summer','autumn','auto']) {
      await browser.ev(`selectTheme(${JSON.stringify(theme)})`);
      assert.equal((await browser.ev(sceneState)).bounds.width, 0, theme);
    }
    await browser.ev(`selectTheme('newyear'); selectColorScheme('system')`);
    for (const value of ['light','dark']) {
      await browser.cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value},{name:'prefers-reduced-motion',value:'reduce'}]});
      await until(browser,`document.documentElement.dataset.scheme === '${value}'`);
      assert.ok((await browser.ev(sceneState)).bounds.width > 0);
    }
    result.responsive = [];
    for (const scheme of ['light', 'dark']) {
      await browser.ev(`selectColorScheme('${scheme}'); ghUpdateNewYearScene('bi-cloud-rain',8,true)`);
      for (const width of [320,360,390,412,480,767,768,1024,1279,1280,1920]) {
        await resize(browser,width,1100,width < 768);
        const shown = await browser.ev(sceneState);
        const columns = width >= 1280 ? 4 : width >= 768 ? 3 : 2;
        const label = `${scheme} ${width}px`;
        const aqi = shown.cards.at(-1);
        assert.equal(shown.columns,columns,label);
        assert.equal(shown.visible.length,2,label);
        assert.equal(shown.viewport,width,label);
        assert.equal(shown.pointer,'none',label);
        assert.ok(shown.bounds.width > 0,label);
        if (columns === 3) {
          assert.equal(shown.position,'auto',label);
          assert.equal(shown.bounds.height,24,label);
          assert.ok(Math.abs(shown.hero.y + shown.hero.height - shown.bounds.y - shown.bounds.height - 30) <= 1,label);
          assert.ok(shown.iconBounds[1].x - shown.iconBounds[0].x > shown.bounds.width / 2,label);
        } else {
          assert.equal(shown.bounds.y,aqi.y,label);
          assert.equal(shown.bounds.height,aqi.height,label);
          assert.ok(shown.bounds.x > aqi.x + aqi.width,label);
          assert.ok(Math.abs(shown.bounds.width + shown.bounds.x - shown.grid.width - shown.grid.x) < 1,label);
          if (columns === 2) {
            assert.equal(shown.bounds.width,aqi.width,label);
            assert.ok(shown.iconBounds.every(item => item.width >= 40 && item.width <= 56),label);
          }
        }
        await browser.ev(`document.getElementById('ghNewYearScene').style.display = 'none'`);
        const hidden = await browser.ev(sceneState);
        assert.deepEqual(shown.cards.map(({ink,edge,bg,...rect}) => rect),hidden.cards.map(({ink,edge,bg,...rect}) => rect),label);
        assert.deepEqual(shown.grid,hidden.grid,label);
        assert.deepEqual(shown.hero,hidden.hero,label);
        assert.equal(shown.scrollWidth,hidden.scrollWidth,label);
        await browser.ev(`document.getElementById('ghNewYearScene').style.removeProperty('display')`);
        result.responsive.push({scheme,width,columns,scene:shown.bounds});
        if ([390, 1024].includes(width)) {
          await browser.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
          const collapsed = await browser.ev(sceneState);
          assert.ok(collapsed.cards.every(card => card.height === 0),label);
          assert.equal(collapsed.grid.height,0,label);
          assert.equal(collapsed.bounds.height,columns === 3 ? 24 : 0,label);
          await browser.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
        }
        if ([390,1024,1280,1920].includes(width)) {
          await browser.ev(`document.getElementById('currentMetrics').scrollIntoView({block:'end',behavior:'instant'})`);
          await screenshot(browser,`yerlesim-${scheme}-${width}`);
        }
      }
      // The application currently starts at two columns. Exercise its existing
      // one-column utility explicitly without changing the product grid.
      await resize(browser,320,900,true);
      await browser.ev(`document.getElementById('currentMetrics').classList.replace('grid-cols-2','grid-cols-1')`);
      const one = await browser.ev(sceneState);
      assert.equal(one.columns,1);
      assert.equal(one.visible.length,2);
      assert.equal(one.bounds.height,24);
      assert.ok(Math.abs(one.hero.y + one.hero.height - one.bounds.y - one.bounds.height - 26) <= 1);
      await browser.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
      const collapsed = await browser.ev(sceneState);
      assert.ok(collapsed.cards.every(card => card.height === 0));
      assert.equal(collapsed.bounds.height,24);
      await browser.ev(`document.getElementById('ghCurrentDetailsToggle').click()`);
      await browser.ev(`document.getElementById('currentMetrics').classList.replace('grid-cols-1','grid-cols-2')`);
    }
    for (const width of [390,1024]) {
      await resize(browser,width,1100,width === 390);
      for (const [icon,feels,day] of [['bi-cloud',8,true],['bi-cloud',0,true],['bi-cloud-snow',-4,true],['bi-sun',8,true],['bi-cloud-moon',8,false]]) {
        await browser.ev(`ghUpdateNewYearScene('${icon}',${feels},${day})`);
        const state = await browser.ev(sceneState);
        assert.equal(state.visible.length,2,`${width} ${state.scene}`);
        assert.ok(state.iconBounds.every(box => box.width > 0 && box.height > 0));
      }
    }
    await resize(browser,1280,900);
    result.sceneBenchmark = await browser.ev(`(() => {
      const scene = document.getElementById('ghNewYearScene');
      const grid = document.getElementById('currentMetrics');
      const revision = ['rain','snow','cold','night','sun','winter'];
      const timings = {hidden:[], drawn:[]};
      for (let trial = 0; trial < 18; trial++) {
        const hidden = trial % 2 === 0;
        scene.style.display = hidden ? 'none' : '';
        const start = performance.now();
        for (let frame = 0; frame < 60; frame++) {
          scene.dataset.scene = revision[frame % revision.length];
          grid.getBoundingClientRect();
        }
        timings[hidden ? 'hidden' : 'drawn'].push((performance.now() - start) / 60);
      }
      scene.style.removeProperty('display');
      const median = list => list.sort((a,b)=>a-b)[Math.floor(list.length/2)];
      return {hiddenMs:median(timings.hidden), drawnMs:median(timings.drawn), updates:1080};
    })()`);
    result.dark = dark;
    result.svgRequests = browser.agIstekleri.filter(url => url.includes('/assets/new-year-2027/'));
    result.pageErrors = browser.sayfaHatalari.filter(x => /TypeError|ReferenceError|SyntaxError/.test(x));
    assert.deepEqual(result.pageErrors,[]);
    if (target !== 'yerel') {
      await until(browser,`Boolean(navigator.serviceWorker.controller)`);
      await until(browser,`(async () => Boolean(await caches.match('./assets/new-year-2027/hot-coffee.svg')))()`);
      result.pwaOfflineSvg = await browser.ev(`(async () => {
        const response = await caches.match('./assets/new-year-2027/hot-coffee.svg');
        return response?.headers.get('content-type');
      })()`);
      assert.match(result.pwaOfflineSvg,/^image\/svg\+xml/);
    }
    if (evidence) fs.writeFileSync(path.join(evidence,'chromium.json'),JSON.stringify(result,null,2));
    console.log('Yeni yıl Chromium: yerleşim, sahneler, temalar, erişilebilirlik, mobil ağ ve uyarı renkleri PASS');
  } catch (error) {
    const failure = await browser.ev(sceneState);
    console.error({scene:failure?.scene, bounds:failure?.bounds, grid:failure?.grid,
      visible:failure?.visible, loaded:failure?.loaded,
      media:await browser.ev(`[innerWidth, matchMedia('(pointer:coarse)').matches, document.documentElement.dataset.theme]`),
      errors:browser.sayfaHatalari.slice(-8)});
    throw error;
  } finally {
    await browser.kapat();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
