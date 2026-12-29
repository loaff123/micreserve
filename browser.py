"""Run the same interaction tests on a staged project subpath and the published site."""
import argparse
import subprocess
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
from threading import Thread
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from release import WEB, ROOT, get


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def check(browser,url,w,h,out):
    errors=[]
    seen=set()

    def open_page():
        page=browser.new_page(viewport=dict(width=w,height=h),has_touch=w<=390)
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        page.on('requestfailed',lambda r:errors.append(r.url) if r.failure!='net::ERR_ABORTED' else None)
        page.on('response',lambda r:seen.add(r.url) if r.ok or r.status==304 else errors.append(str(r.status)))
        return page,page.locator

    page,L=open_page()

    def click(id):
        L('#'+id).click()

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors

    def ready():
        expect(L('#total')).to_have_text('12')
        expect(L('#count')).to_have_text('7')
        expect(L('#min')).to_have_text("1")
        expect(L('#csv')).to_be_enabled()
        expect(L('#cell-1-1')).to_have_attribute('aria-pressed','true')
        layout()

    def download(id):
        with page.expect_download() as d:
            L('#'+id).press('Enter') if id=="job" else click(id)
        return d.value.path().read_bytes()

    def verify(target):
        with tempfile.TemporaryDirectory() as tmp:
            j=Path(tmp)/'input.json'
            f=Path(tmp)/'report.json'
            j.write_bytes(download('job'))
            f.write_bytes(download('report'))
            data=json.loads(f.read_bytes())
            assert data['job']==json.loads(j.read_bytes()) and data['target']==target
            def cli(*args):
                return subprocess.check_output(['node','cli.mjs',*args],cwd=ROOT)
            assert cli('verify',j,f)==b'Verified\n'
            raw=download('csv')
            assert raw==cli('csv',j,str(target))
            plan=data['plan']
            assert len(raw.splitlines())==len(plan['active'])*len(data['idle'])+1
            from reference import matrix
            ref=matrix(data['job'],plan['active'])
            assert [[bool(c) for c in row] for row in data['cells']]==[[bool(c) for c in row] for row in ref]
            for id,value in zip(['count','min','total'],[len(plan['active']),plan['min'],plan['total']]):
                assert int(L('#'+id).inner_text())==value

    page.goto(url,wait_until='networkidle')
    ready()
    for lang in ('en','zh'):
        if w<=390:
            L('h1').tap()
        page.mouse.move(1,1)
        page.wait_for_timeout(250)
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=out/f'{lang}-{w}.png',full_page=True)
        if lang=='en':
            if w<=390:
                L('#lang').tap()
            else:
                L('#lang').press('Enter')
            expect(L('h1')).to_have_text('无线话筒频率规划')
            layout()
    click('help')
    expect(L('#guide')).to_be_visible()
    page.keyboard.press('Escape')
    click('lang')
    verify(1)
    L('#cell-1-1').press('ArrowRight')
    expect(L('#detail')).to_contain_text('third-order')
    expect(L('#detail code')).to_contain_text('100 kHz')
    for _ in range(6):
        page.keyboard.press('ArrowRight')
    expect(L('#cell-1-8')).to_be_focused()
    expect(L('#detail')).to_contain_text('too close')
    assert L('#cell-1-8').bounding_box()['x']<w-25
    for _ in range(8):
        page.keyboard.press('ArrowLeft')
    assert L('#cell-1-0').bounding_box()['x'] >= L('#head th').first.bounding_box()['x']+90
    click('next')
    expect(L('#detail')).to_contain_text('Available')
    click('compare')
    expect(L('#min')).to_have_text('0')
    expect(L('#goal')).to_be_disabled()
    verify('primary')
    click('compare')
    L('#goal').select_option('2')
    expect(L('#min')).to_have_text('5')
    verify(2)
    click('edit')
    L('#data').fill('520.000, 520')
    click('apply')
    expect(L('#invalid')).to_contain_text('Duplicate')
    L('#data').fill('521.500,520')
    L('#guard').fill('351')
    click('apply')
    expect(L('#invalid')).to_contain_text('guard')
    L('#guard').fill('100')
    click('apply')
    verify(1)
    L('#goal').select_option('0')
    expect(L('#csv')).to_be_disabled()
    expect(L('#detail')).to_contain_text('All frequencies')
    click('edit')
    L('#data').fill(' '.join(str(580+i) for i in range(22)))
    click('apply')
    expect(L('#n')).to_have_text('22')
    verify(1)
    L('#goal').select_option('21')
    expect(L('#min')).to_have_text('21')
    layout()
    click('reset')
    ready()
    page.reload(wait_until='networkidle')
    ready()
    assert all(url+f in seen for f in WEB if f not in ('.nojekyll','LICENSE','index.html'))
    assert all(u.startswith(url) for u in seen),seen
    assert not errors,errors
    page.close()
    print("PASS",w,h,"EN ZH, scenario change, keyboard, CSV, report, invalid, maximum size, reload, console",flush=True)


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('output',type=Path)
    ap.add_argument('--live',action='store_true')
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
        if args.live:
            url='https://loaff123.github.io/micreserve/'
        else:
            stage=Path(temp)/'micreserve'
            stage.mkdir()
            for f in WEB:
                (stage/f).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(ROOT/f,stage/f)
            srv=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Quiet(*a,directory=temp))
            Thread(target=srv.serve_forever,daemon=True).start()
            url=f'http://127.0.0.1:{srv.server_port}/micreserve/'
        for f in WEB:
            if f!='.nojekyll':
                with urlopen(url+('' if f=='index.html' else f),timeout=25) as r:
                    assert r.read()==get(f),f
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        if not args.live:
            p=browser.new_page()
            p.route('**/examples/stage.json',lambda route:route.fulfill(status=200,body='broken'))
            p.goto(url)
            expect(p.locator("#error")).to_contain_text("Example unavailable")
            expect(p.locator('#reset')).to_be_disabled()

            p.unroute('**/examples/stage.json')
            p.reload()
            expect(p.locator('#total')).to_contain_text("12")
            p.close()
        print(url,browser.version,flush=True)
        for w,h in [(1366,900),(390,844),(320,720),(768,1024)]:
            check(browser,url,w,h,args.output)
        browser.close()
        if not args.live:
            srv.shutdown()
            srv.server_close()


if __name__=='__main__':
    main()
