'use strict';
// Real Chrome, fixture weather and speech. GH_HEDEF may point to the deployed TEST site.
const assert = require('node:assert/strict');
const {surucuBaslat, bekle} = require('./lib/canli-surucu.cjs');
const L = require('./lib/uzun-vade-ortak.cjs');
const lat = 40.3517, lon = 27.9743;
const {yanitlar} = L.senaryoKur({lat,lon,tz:'Europe/Istanbul',istekMs:Date.now()});

function setup() {
  const observer = new MutationObserver(() => {
    if (!document.getElementById('currentWeather')) return;
    observer.disconnect();
    window.earlyHeader = document.querySelectorAll('#ghHeaderShortcuts button').length;
  });
  observer.observe(document,{subtree:true,childList:true});
  const localFetch = window.fetch.bind(window);
  window.fetch = (input, options) => new URL(input?.url || input, location.href).origin === location.origin
    ? localFetch(input,options) : Promise.reject(new Error('offline fixture'));
  Object.assign(localStorage, {
    gh_yardim_gorulen:'2026-09-25-15-gun-v1', gh_pwa_kurulu:'1',
    gh_duyuru_acik_tema_v2:'1', rsw_yeniyil_2027_duyuru:'devam:1',
    'rosesun.header.mode':'collapsed', gh_duyuru_rusca_v1:'1'
  });
  Object.defineProperty(navigator,'share',{value:async data => { window.sent = data; }});
  Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[{name:'Local',lang:'tr-TR',localService:true,default:true}],
    speak(u){window.spoken = u.text; u.onstart?.({});}, cancel(){}, resume(){}, addEventListener(){}
  }});
}

async function matrix(width) {
  const q = sel => document.querySelector(sel);
  const rect = el => el.getBoundingClientRect();
  const ids = ['ghRefreshButton','shareSiteButton','ghSesliOkuDugmesi','ghHeaderToggleBtn'];
  const buttons = ids.map(id=>document.getElementById(id));
  const top = q('.gh-header-actions'), toolbar = q('.gh-baslik-dugmeler');
  const brand = q('.gh-brand-block'), row = q('.gh-header-top-row');
  const toggle = buttons[3];
  const check = (ok,msg) => {if (!ok) throw Error(width+' '+msg);};
  const counts = new Set();
  for (const lang of ['tr','en','de','ru']) {
    applyLanguage(lang,{persist:false,rerender:false});
    for (const scheme of ['light','dark','system']) {
      applyColorScheme(scheme);
      for (const theme of ['default','chocolate','newyear','auto','autumn','winter','spring','summer']) {
        applyTheme(theme,40);
        const area = rect(ghHeaderShortcuts).width;
        const n = area >= 126 ? 3 : area >= 82 ? 2 : 0;
        counts.add(n);
        const visible = [...top.querySelectorAll('button')].filter(b=>rect(b).width);
        check(visible.map(b=>b.id).join()===ids.slice(3-n).join(),'order '+area);
        check(rect(visible[0]).left>=rect(brand).right+7.9,'brand overlap');
        check(Math.abs(rect(toggle).right-rect(row).right)<1,'right edge');
        check(appHeader.scrollWidth<=appHeader.clientWidth+1,'overflow');
        check(rect(row).height<=Math.max(rect(brand).height,rect(toggle).height)+1,'extra row');
        check(rect(q('h1.gh-brand-title')).height<=33 && rect(ghVersionLine).height<20,'brand wrap');
        for (const [i,b] of visible.entries()) {
          const r = rect(b);
          check(!b.closest('[inert]') && b.getAttribute('aria-label') && r.width>=36,'accessibility '+b.id);
          check(Math.abs(r.y+r.height/2-rect(toggle).y-rect(toggle).height/2)<1,'misaligned');
          if (i) check(r.x-rect(visible[i-1]).x>=44,'touch overlap');
        }
        if (n) check(rect(q('#shareSiteButton svg')).width===16,'filtered icon');
      }
    }
  }
  const geometry = () => [getComputedStyle(q('h1.gh-brand-title')).fontSize, getComputedStyle(ghVersionLine).fontSize,rect(toggle).width,rect(toggle).height].join();
  const closed = geometry();
  toggle.click();
  check(closed===geometry(),'brand font or toggle changed');
  check(!ghHeaderCollapsible.inert && buttons.slice(0,3).every((b,i)=>toolbar.children[i]===b),'restore');
  check(rect(q('#shareSiteButton svg')).width===16 && rect(top).width===rect(toggle).width,'open');
  toggle.click();
  check(ghHeaderCollapsible.inert && toggle.getAttribute('aria-expanded')==='false','collapse');
  return [...counts];
}

async function main() {
  const oncedenEnjekte = L.SAYFA_YARDIMCI+';('+setup+')();sayfaSaglayici('+JSON.stringify({lat,lon,yanitlar})+');'+
    'localStorage.last_selected_location='+JSON.stringify(JSON.stringify({lat,lon,name:'Bandırma',selectionMode:'manual'}))+';';
  const s = await surucuBaslat({hedef:process.env.GH_HEDEF || 'yerel', oncedenEnjekte});
  const run = async expr => {
    const r = await s.ev(expr);
    assert.ok(!r?.__hata,r?.__hata);
    return r;
  };
  const resize = width => s.cdp('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<768});
  try {
    assert.equal(await run('window.earlyHeader'),3);
    assert.equal(await run('ghHeaderCollapsible.inert'),true);
    await run(`(async()=>{
      await ghRuSozluguYukle();
      const style=document.createElement('style');
      style.textContent='.bi-share{display:none!important} #appHeader,#appHeader *{transition:none!important}';
      document.head.append(style);
      document.body.style.fontFamily='Roboto,system-ui';
      await document.fonts.ready;
      if (!ghVersionLine.dataset.testEk){
        document.documentElement.classList.add('gh-test-ortami');
        ghVersionLine.dataset.testEk='TEST - ABC1234';
      }
    })()`);
    const widths = [320,359,360,375,384,389,390,400,412,422,480,640,768,1280,1920];
    for (const width of widths) {
      await resize(width);
      const counts=await run('('+matrix+')('+width+')');
      if (width===320) assert.deepEqual(counts,[0]);
      if (width===384) assert.ok(counts.every(n=>n>=2));
      if (width>=480) assert.deepEqual(counts,[3]);
      console.log(width,counts);
    }
    await resize(384);
    await run("applyLanguage('tr',{persist:false,rerender:false});applyTheme('newyear',40);window.scrollTo(0,0)");
    await bekle(400);
    assert.equal(await run(`(() => {
      for (const b of [shareSiteButton,ghSesliOkuDugmesi,ghHeaderToggleBtn]) {
        const r=b.getBoundingClientRect();
        for (const offset of [-21,0,21]) {
          if (!b.contains(document.elementFromPoint(r.x+r.width/2+offset,r.y+r.height/2))) return b.id;
        }
      }
      shareSiteButton.click();ghSesliOkuDugmesi.click();
      return window.sent?.title;
    })()`),'RoseSun Weather');
    await bekle(450);
    assert.equal(await run("ghHeaderToggleBtn.click();ghHeaderToggleBtn.click();!!window.spoken && ghSesliOkuDugmesi.dataset.durum"),'okuyor');
    assert.equal(await run("ghSesliOkuDugmesi.click();ghSesliOkuDugmesi.dataset.durum"),'bos');
    assert.deepEqual(s.sayfaHatalari,[]);
    console.log(s.surum, widths.length*4*3*8,'layouts, Share, voice start/stop, toggle PASS');
  } finally { await s.kapat(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
