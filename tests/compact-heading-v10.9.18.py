"""Layout-only Chrome fixture; application scripts and remote traffic disabled.

uv run --with playwright python tests/compact-heading-v10.9.18.py \
  --baseline /path/to/v17 --output /tmp/hero-evidence
No provider calls, geolocation, service worker, or meteorological assertions.
"""
import argparse
import functools
import hashlib
import json
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
VIEWPORTS = [(320, 700), (360, 800), (393, 852), (412, 915), (667, 375),
             (852, 393), (915, 412), (768, 1024), (1024, 768), (1280, 720),
             (1440, 900), (1920, 1080)]
LABELS = ["Örnekli, Bandırma, Balıkesir", "Paris", 
          "Sankt Georgen im Schwarzwald, Schwarzwald-Baar-Kreis, Baden-Württemberg, Deutschland",
          "ÇokUzunBitişikKonumAdı" * 8]
LANGUAGES = {
    "tr": ["Şu An: Açık", "Bugün hissedilen: 9° / 15°", "Cihaz konumu", "Gün içinde yağış beklenmiyor."],
    "en": ["Now: Clear", "Today feels like: 9° / 15°", "Device location", "No precipitation expected during the day."],
    "de": ["Jetzt: Überwiegend bewölkt", "Heute gefühlt: 9° / 15°", "Gerätestandort", "Im Tagesverlauf ist kein Niederschlag zu erwarten."],
    "ru": ["Сейчас: Переменная облачность", "Сегодня ощущается: 9° / 15°", "Местоположение устройства", "В течение дня осадков не ожидается."],
}
PREPARE = """({label, lang, words, alerts}) => {
  document.documentElement.lang = lang;
  const show = (id, text) => {const e=document.getElementById(id);
    e.classList.remove('hidden'); if(text!==undefined)e.textContent=text;};
  show('currentWeather'); show('locationName',label);
  show('currentIcon'); document.getElementById('currentIcon').innerHTML='<i class="bi bi-sun"></i>';
  show('conditionText',words[0]); show('dailyFeelsRange',words[1]);
  show('ghLastUpdate');document.querySelector('[data-gh-last-update-text]').textContent='10.11.2026 17:15:28';
  show('locationSourceNote');document.querySelector('[data-gh-location-source-text]').textContent=words[2];
  show('aiWeatherSummary',words[3]);show('temp','14°C');show('feelsLike','12.6°C');
  for(const id of ['lightningNotice','fogNotice','heroObservationNote','conditionSemanticNote']){
    const e=document.getElementById(id);e.classList.toggle('hidden',!alerts);
    e.textContent=alerts ? (id+': '+words[0]+' — '+words[3]) : '';
  }
  document.getElementById('currentWeather').scrollIntoView();
}"""
MEASURE = """() => {
 const r=e=>{const b=e.getBoundingClientRect(); return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}};
 const section=document.getElementById('currentWeather');
 const ids=['locationName','currentIcon','conditionText','dailyFeelsRange','ghLastUpdate','locationSourceNote','aiWeatherSummary','currentMetrics'];
 const rects=Object.fromEntries(ids.map(id=>[id,r(document.getElementById(id))]));
 const overview=document.getElementById('locationName').closest('.gh-current-overview')||document.getElementById('locationName').parentElement;
 const overflow=[...overview.querySelectorAll('*')].filter(e=>{
   const c=getComputedStyle(e);return !e.classList.contains('sr-only') && c.display!=='none' && e.clientWidth>0 && e.scrollWidth>e.clientWidth+2;
 }).map(e=>e.id||e.className);
 const colors=Object.fromEntries([section,...ids.map(id=>document.getElementById(id))].map(e=>{
  const s=getComputedStyle(e);return[e.id,[s.color,s.backgroundColor,s.backgroundImage,s.borderColor]];
 }));
 return {section:r(section),rects,overflow,colors,font:getComputedStyle(document.getElementById('locationName')).fontSize,
  text:document.getElementById('locationName').textContent,summary:document.getElementById('aiWeatherSummary').textContent};
}"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    os.environ['PW_TEST_SCREENSHOT_NO_FONTS_READY'] = '1'
    parser = argparse.ArgumentParser()
    parser.add_argument('--baseline', type=Path, required=True)
    parser.add_argument('--candidate', type=Path, default=ROOT)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    servers = []
    rows = []
    failures = []
    try:
        for root in [args.baseline, args.candidate]:
            server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(root)))
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            servers.append((server, thread))
        with sync_playwright() as p:
            browser = p.chromium.launch(channel='chrome', headless=True)
            try:
                context = browser.new_context(java_script_enabled=False, service_workers='block')
                blocked = []
                def route_request(route):
                    if route.request.url.startswith(('http://127.0.0.1:', 'data:')):
                        route.continue_()
                    else:
                        blocked.append(route.request.url)
                        route.abort()
                context.route('**/*', route_request)
                pages = [context.new_page(), context.new_page()]
                for page, (server, _) in zip(pages, servers):
                    page.goto(f'http://127.0.0.1:{server.server_port}/', wait_until='domcontentloaded', timeout=15000)
                    page.evaluate("() => {const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.append(s)}")
                print('Fixture pages ready',flush=True)
                # Two source pages, identical deterministic values; no app code runs.
                cases = [(w,h,label,'tr',False) for w,h in VIEWPORTS for label in LABELS]
                cases += [(w,h,LABELS[2],lang,True) for w,h in [(320,700),(393,852),(667,375),(1024,768),(1440,900)] for lang in LANGUAGES]
                for case_index,(w,h,label,lang,alerts) in enumerate(cases):
                    if case_index%12==0: print(f'Layout {case_index}/{len(cases)}',flush=True)
                    pair=[]
                    for page in pages:
                        page.set_viewport_size({'width':w,'height':h})
                        page.evaluate(PREPARE,dict(label=label,lang=lang,words=LANGUAGES[lang],alerts=alerts))
                        pair.append(page.evaluate(MEASURE))
                    old,new=pair
                    row=dict(viewport=[w,h],label=label,lang=lang,alerts=alerts,before=old,after=new,
                             saved=round((old['rects']['currentMetrics']['y']-old['section']['y'])-(new['rects']['currentMetrics']['y']-new['section']['y']),2))
                    rows.append(row)
                    def check(ok,msg):
                        if not ok: failures.append(dict(viewport=[w,h],label=label,lang=lang,alerts=alerts,error=msg))
                    check(new['text']==label,'location text changed')
                    check(not new['overflow'],'content overflow: '+str(new['overflow']))
                    check(old['colors']==new['colors'],'theme colors changed')
                    for key in ['locationName','currentIcon','conditionText','dailyFeelsRange','ghLastUpdate','locationSourceNote','aiWeatherSummary']:
                        rect=new['rects'][key]
                        check(rect['h']>0 and rect['x']>=new['section']['x'] and rect['right']<=new['section']['right']+1,'clipped '+key)
                    check(new['rects']['aiWeatherSummary']['bottom']<new['rects']['currentMetrics']['y'],'summary overlaps metrics')
                    a,b=new['rects']['locationName'],new['rects']['conditionText']
                    check(a['right']<=b['x'] or a['bottom']<=b['y'],'location/status overlap')
                    if w>=667: check(b['x']>a['x']+a['w'],'wide layout is not side by side')
                    if label==LABELS[0] and not alerts:
                        check(row['saved']>=12,'normal heading did not compact')
                        if w in [393,852,1280,1440]:
                            for idx,page in enumerate(pages):
                                page.locator('#currentWeather').screenshot(path=str(args.output/f'{w}-{idx}-normal.png'), timeout=5000)
                themes=[]
                for theme in ['default','autumn','winter','spring','summer','chocolate','bitter','white_chocolate']:
                    for scheme in ['dark','light']:
                        measures=[]
                        for page in pages:
                            page.set_viewport_size({'width':1440,'height':900})
                            page.evaluate(PREPARE,dict(label=LABELS[0],lang='tr',words=LANGUAGES['tr'],alerts=True))
                            page.evaluate('([t,s])=>{document.documentElement.dataset.theme=t;document.documentElement.dataset.scheme=s}',[theme,scheme])
                            measures.append(page.evaluate(MEASURE))
                        ok=measures[0]['colors']==measures[1]['colors']
                        themes.append(dict(theme=theme,scheme=scheme,colorsUnchanged=ok))
                        if not ok: failures.append(dict(theme=theme,scheme=scheme,error='theme colors changed'))
                context.close()
            finally:
                browser.close()
        result=dict(fixture=True,applicationScripts=False,providerRequests=0,blockedExternal=sorted(set(blocked)),
                    cases=rows,themes=themes,failures=failures,
                    candidateSha256=hashlib.sha256((args.candidate/'index.html').read_bytes()).hexdigest())
        (args.output/'layout.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
        print(json.dumps(dict(cases=len(rows),themes=len(themes),failures=failures,
                             savings=[dict(viewport=r['viewport'],pixels=r['saved']) for r in rows if r['label']==LABELS[0] and not r['alerts']]),ensure_ascii=False))
        assert not failures, 'layout verification failed; see layout.json'
    finally:
        for server, thread in servers:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)


if __name__ == '__main__':
    main()
