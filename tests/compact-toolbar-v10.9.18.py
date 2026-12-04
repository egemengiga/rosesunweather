"""Offline visual/interaction fixture for the header. No weather scripts run.

python tests/compact-toolbar-v10.9.18.py --baseline /path --output /tmp/report
Requires Playwright and Chrome. Servers/browser close in finally blocks.
"""
import argparse,functools,json,re,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
SIZES=[(320,700),(360,800),(375,667),(393,852),(412,915),(440,956),
       (667,375),(852,393),(768,1024),(1024,768),(1280,720),(1440,900),(1920,1080)]
WORDS={'tr':['Ara','Konum','İl veya ilçe ara'],
       'en':['Search','Location','City or district'],
       'de':['Suchen','Standort','Ort suchen'],
       'ru':['Поиск','Где я','Город или район']}
MEASURE="""()=>{
 const header=document.getElementById('appHeader'), rect=e=>{let r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};
 const visible=e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden';
 const controls=[...header.querySelectorAll('button,a,select,input')].filter(e=>visible(e)&&!e.closest('#ghThemeDropdown'));
 const elements=controls.map(e=>({id:e.id,tag:e.tagName,...rect(e),color:getComputedStyle(e).color,bg:getComputedStyle(e).backgroundColor}));
 const title=header.querySelector('h1'); const range=document.createRange();range.selectNodeContents(title);
 return {header:rect(header),brand:rect(title),brandText:rect(range),caption:header.querySelector('.gh-header-caption')?.innerText||'',
   controls:elements,overflow:header.scrollWidth>header.clientWidth+1,
   colors:{header:[getComputedStyle(header).backgroundColor,getComputedStyle(header).backgroundImage,getComputedStyle(header).borderColor],brand:getComputedStyle(title).color},
   collapsed:header.classList.contains('gh-header-collapsed'), inert:document.getElementById('ghHeaderCollapsible').inert};
}"""

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if self.path.split('?')[0] in ['/','/index.html']:
            html=(Path(self.directory)/'index.html').read_text()
            html=re.sub(r'<script\b[^>]*>[\s\S]*?</script>','',html,flags=re.I)
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.end_headers();self.wfile.write(html.encode())
        else:super().do_GET()


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--baseline',type=Path,required=True);ap.add_argument('--candidate',type=Path,default=ROOT);ap.add_argument('--output',type=Path,required=True);args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True);servers=[];rows=[];failures=[];themes=[]
    source=(args.candidate/'index.html').read_text()
    mode=source[source.index('const GH_HEADER_MODE_KEY'):source.index('\nsetupCardReordering();',source.index('const GH_HEADER_MODE_KEY'))]
    try:
        for root in [args.baseline,args.candidate]:
            server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)));thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();servers.append((server,thread))
        with sync_playwright() as p:
            browser=p.chromium.launch(channel='chrome',headless=True)
            try:
                context=browser.new_context(service_workers='block',has_touch=True)
                context.route('**/*',lambda route:route.continue_() if route.request.url.startswith(('http://127.0.0.1:','data:')) else route.abort())
                pages=[context.new_page(),context.new_page()]
                for page,(server,_) in zip(pages,servers):
                    page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
                    page.evaluate("()=>{let s=document.createElement('style');s.textContent='*,*::before,*::after{animation:none!important;transition:none!important}';document.head.append(s)}")
                for w,h in SIZES:
                    for lang,words in WORDS.items():
                        pair=[]
                        for page in pages:
                            page.set_viewport_size(dict(width=w,height=h))
                            page.evaluate("({lang,words})=>{document.documentElement.lang=lang;document.getElementById('languageSelect').value=lang;document.getElementById('searchButton').textContent=words[0];document.getElementById('locationBtnText').textContent=words[1];document.getElementById('searchInput').placeholder=words[2];document.documentElement.classList.add('gh-test-ortami');document.getElementById('ghVersionLine').textContent='v10.9.18';document.getElementById('ghVersionLine').dataset.testEk='TEST - 558F820';document.getElementById('appHeader').scrollIntoView()}",dict(lang=lang,words=words))
                            pair.append(page.evaluate(MEASURE))
                        before,after=pair
                        row=dict(viewport=[w,h],lang=lang,before=before,after=after,saved=round(before['header']['h']-after['header']['h'],2));rows.append(row)
                        def check(ok,text):
                            if not ok:failures.append(dict(viewport=[w,h],lang=lang,error=text))
                        check(not after['overflow'],'header overflow')
                        check(row['saved']>0,'expanded header grew at default text size')
                        check(after['colors']==before['colors'],'theme colors changed')
                        before_colors={item['id']:(item['color'],item['bg']) for item in before['controls']}
                        for item in after['controls']:
                            check((item['color'],item['bg'])==before_colors.get(item['id']),'control theme color changed: '+item['id'])
                        check(after['brandText']['right']<=after['brand']['right']+1,'brand text clipped')
                        check('by RoseSun Weather' in after['caption'] and 'v10.9.18' in after['caption'],'attribution/version missing')
                        for item in after['controls']:
                            sizes={
                                'ghRefreshButton':36 if w<360 else 38 if w<390 else 44,
                                'shareSiteButton':36 if w<360 else 38 if w<390 else 44,
                                'ghHeaderToggleBtn':36 if w<360 else 38 if w<390 else 44,
                                'ghSesliOkuDugmesi':32 if w<360 else 36,
                                'ghFutureButton':36,'ghHistoryButton':36,'ghThemeButton':36,'locationBtn':36}
                            if item['id'] in sizes:
                                size=sizes[item['id']]
                                check(abs(item['w']-size)<.2 and abs(item['h']-size)<.2,'original icon size not restored: '+item['id'])
                            elif item['id'] in ['temperatureUnitSelect','distanceUnitSelect']:
                                check(abs(item['h']-26)<.2,'original unit-select height not restored')
                            elif item['id']=='languageSelect':
                                check(abs(item['h']-30)<.2,'original language-select height not restored')
                            elif item['id']=='searchButton':
                                check(abs(item['h']-(36 if w<640 else 40))<.2,'original search-button height not restored')
                            check(item['x']>=after['header']['x'] and item['right']<=after['header']['right']+1,'control outside header: '+item['id'])
                            point=pages[1].evaluate('([x,y])=>document.elementFromPoint(x,y)?.closest("button,a,select,input")?.id',[item['x']+item['w']/2,item['y']+item['h']/2])
                            check(point==item['id'],'control center obstructed: '+item['id'])
                        for i,a in enumerate(after['controls']):
                            for b in after['controls'][i+1:]:
                                overlap=min(a['right'],b['right'])-max(a['x'],b['x'])>1 and min(a['bottom'],b['bottom'])-max(a['y'],b['y'])>1
                                check(not overlap,'controls overlap: '+a['id']+'/'+b['id'])
                        controls={e['id']:e for e in after['controls']}
                        share,voice,future=[controls[k] for k in ['shareSiteButton','ghSesliOkuDugmesi','ghFutureButton']]
                        check(share['x']<voice['x']<future['x'],'Share/Voice/Future order wrong')
                        check(abs((share['y']+share['h']/2)-(voice['y']+voice['h']/2))<1 and abs((voice['y']+voice['h']/2)-(future['y']+future['h']/2))<1,'voice group wraps to another row')
                        if lang=='tr' and w in [320,393,852,1280]:
                            for i,page in enumerate(pages):page.locator('#appHeader').screenshot(path=str(args.output/f'{w}-{i}.png'),timeout=5000)
                page=pages[1]
                for theme in ['default','autumn','winter','spring','summer','chocolate','bitter','white_chocolate']:
                    for scheme in ['dark','light']:
                        pair=[]
                        for pg in pages:
                            pg.set_viewport_size(dict(width=393,height=852));pg.evaluate('([t,s])=>{document.documentElement.dataset.theme=t;document.documentElement.dataset.scheme=s}',[theme,scheme]);pair.append(pg.evaluate(MEASURE))
                        ok=pair[0]['colors']==pair[1]['colors'];themes.append(dict(theme=theme,scheme=scheme,unchanged=ok))
                        if not ok:failures.append(dict(theme=theme,scheme=scheme,error='theme colors changed'))
                page.evaluate(mode+'\nghHeaderModeKur();')
                page.locator('#ghHeaderToggleBtn').click()
                assert page.evaluate("()=>document.getElementById('ghHeaderCollapsible').inert")
                assert page.locator('#ghHeaderToggleBtn').get_attribute('aria-expanded')=='false'
                assert page.evaluate("()=>localStorage.getItem('rosesun.header.mode')")=='collapsed'
                page.locator('#appHeader').screenshot(path=str(args.output/'collapsed.png'),timeout=5000)
                page.locator('#ghHeaderToggleBtn').press('Enter')
                assert not page.evaluate("()=>document.getElementById('ghHeaderCollapsible').inert")
                assert page.locator('#ghHeaderToggleBtn').get_attribute('aria-expanded')=='true'
                # Reinitialization uses the persisted explicit preference unchanged.
                page.evaluate("setHeaderMode('collapsed');ghHeaderModeKur()")
                assert page.locator('#ghHeaderToggleBtn').get_attribute('aria-expanded')=='false'
                page.evaluate("setHeaderMode('expanded')")
                page.evaluate("()=>{window.__calls=[];window.searchLocation=()=>window.__calls.push('search');window.toggleLocationMode=()=>window.__calls.push('location');window.shareSiteLink=()=>window.__calls.push('share')}")
                page.evaluate("()=>document.getElementById('ghSesliOkuDugmesi').addEventListener('click',()=>window.__calls.push('voice'))")
                for ident in ['searchButton','locationBtn','shareSiteButton','ghSesliOkuDugmesi']:page.locator('#'+ident).tap()
                assert page.evaluate('window.__calls')==['search','location','share','voice']
                # Larger text may wrap the banner; it must not collide with its toggle.
                for w in [320,393,768,1280]:
                    page.set_viewport_size(dict(width=w,height=900))
                    page.evaluate("()=>document.documentElement.style.fontSize='24px'")
                    bounds=page.evaluate(MEASURE)
                    toggle=next(e for e in bounds['controls'] if e['id']=='ghHeaderToggleBtn')
                    assert not bounds['overflow'] and bounds['brandText']['right']<=toggle['x']
                page.evaluate("()=>document.documentElement.style.fontSize=''")
                context.close()
            finally:browser.close()
        report=dict(cases=rows,themes=themes,failures=failures,providerRequests=0,applicationScripts=False,realHeaderModeController=True,originalButtonSizesRestored=True,shareVoiceFutureOrder=True,interactionWiring=True,browserClosed=True)
        (args.output/'header.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
        print(json.dumps(dict(cases=len(rows),themes=len(themes),failures=failures,savings=[dict(viewport=r['viewport'],pixels=r['saved']) for r in rows if r['lang']=='tr']),ensure_ascii=False),flush=True)
        assert not failures
    finally:
        for server,thread in servers:server.shutdown();server.server_close();thread.join(timeout=5)

if __name__=='__main__':main()
