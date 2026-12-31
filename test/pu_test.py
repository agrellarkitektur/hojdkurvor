# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för läget utan konto (0.17.10) mot testservern (test/server.py) och den riktiga
PU-proxyn (pu/server.js, kräver  npm ci  i pu/) med Playwright och Chromium.

    python3 test/pu_test.py <utkatalog> [tema]

Proxyn startas här med testserverns låtsas-Lantmäteriet som nedladdning och dess inloggning
(test / hemligt-åäö) som systemkonto. Prövar:
- Utan provnyckel och utan puOppen syns inget nytt: Skapa kräver inloggningen som förut.
- Med provnyckeln går Skapa utan inloggning: höjddatan, fastighetsgränserna (hela utsnittet),
  byggnaderna (bara fotavtryck) och ortofotot kommer från proxyn, inget direkt från Lantmäteriet.
- Laserdata (träd, byggnadshöjder, skuggor, sol på fasaderna, horisont) och marktäcke kommer också från proxyn (besked 11).
- Märkningen läses i varje fil som har fastighetsgränser, byggnader eller ortofoto: DXF, IFC, JPG, PDF (kräver pdftotext).
- Märkningen läses också i Skriv ut i skala (PDF) och i 3D-bilderna (PNG, iTXt), och frågan visas före 3D-bilderna.
- Upplysningen visas före nedladdningen (JJ) och märkningen står i info-filen, DXF-filerna, ortofotot
  och PDF:en (JI). Ingen byggnadslista (CSV) och ingen lista över fastigheter (JO).
"""
import io, os, re, subprocess, sys, tempfile, time, zipfile, urllib.request
from playwright.sync_api import sync_playwright

UT = sys.argv[1] if len(sys.argv) > 1 else '.'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
ROT = 'http://127.0.0.1:8765'
PU = 'http://127.0.0.1:8417'
REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
os.makedirs(UT, exist_ok=True)


def init(prov):
    return f"""
window.TERRANG_SITUATIONSPLAN=true; window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}';
window.TERRANG_OVERPASS='{ROT}/interpreter'; window.TERRANG_PU='{PU}';
window.TERRANG_TEST = {{}};
delete window.showSaveFilePicker;
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); {"localStorage.setItem('hk-pu-prov', 'prov-ui');" if prov else "localStorage.removeItem('hk-pu-prov');"} }} catch (e) {{}}
"""


def fardig(pg):
    pg.wait_for_function("!document.getElementById('skapa').disabled", timeout=240000)


def forbered(pg, tillval):
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    # mitten 539 800, 6 427 700 ligger i Staren 1:2
    for k, v in dict(xmin=539700, xmax=539900, ymin=6427640, ymax=6427760).items():
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(500)
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')
    for v in tillval:
        pg.check(f'input[name=tillval][value={v}]')
    pg.click('#flik-plats')
    pg.fill('#anv', ''); pg.fill('#losen', ''); pg.dispatch_event('#losen', 'change')


cache = tempfile.mkdtemp(prefix='pu-ui-')
env = dict(os.environ, PU_PORT='8417', PU_VARD='127.0.0.1', PU_CACHE=cache, PU_SPARRLISTA=os.path.join(cache, 'sparrlista.txt'), PU_DL_ROT=ROT, PU_STAC_BAS=ROT,
           LM_ANV='test', LM_LOSEN='hemligt-åäö', PU_PROVNYCKEL='prov-ui', PU_URSPRUNG='http://localhost:8765', PU_BAKOM_NGINX='0')
proxy = subprocess.Popen(['node', '--disable-warning=ExperimentalWarning', os.path.join(REPO, 'pu', 'server.js')], env=env,
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
try:
    for _ in range(50):
        try:
            urllib.request.urlopen(PU + '/status', timeout=1).read(); break
        except Exception:
            time.sleep(0.2)

    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
        fel = []

        def sida(prov):
            ctx = b.new_context(viewport={'width': 1500, 'height': 950}, user_agent=UA, accept_downloads=True)
            ctx.add_init_script(init(prov))
            ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim).*'), lambda r: r.abort())
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: fel.append(str(e)))
            pg.on('dialog', lambda d: d.accept())
            return ctx, pg

        # --- utan provnyckel: som förut
        ctx, pg = sida(False)
        forbered(pg, ['fastigheter'])
        assert pg.locator('#pu-lage').is_hidden(), 'upplysningen om läget utan konto syns inte'
        pg.click('#skapa'); pg.wait_for_timeout(500)
        status = pg.text_content('#status-text')
        print('utan provnyckel:', status)
        assert 'Fyll i användarnamn och lösenord' in status, status
        ctx.close()

        # --- med provnyckeln, utan inloggning
        ctx, pg = sida(True)
        direkt = []
        pg.on('request', lambda r: direkt.append(r.url) if re.search(r'127\.0\.0\.1:8765/(hojd|fastighet|byggnadsverk|bild|mark)/', r.url) else None)
        forbered(pg, ['fastigheter', 'byggnader', 'ortofoto'])
        assert pg.locator('#pu-lage').is_visible()
        pg.click('#skapa'); fardig(pg)
        status = pg.text_content('#status-text')
        hela = pg.evaluate("document.querySelector('.panel-fot').innerText")
        print('utan konto:', status)
        assert pg.locator('#resultat').is_visible(), hela
        assert not direkt, 'direkt till Lantmäteriet: ' + ', '.join(direkt[:3])
        assert 'eget konto' not in status, status
        assert pg.locator('input[name=tillval][value=stompunkter]').count() == 0, 'stompunkterna är borta'
        s = pg.evaluate("""() => { const s = window.TERRANG_TEST.senaste(); return {
            urval: s.fastigheter && s.fastigheter.urval, ytor: s.fastigheter ? s.fastigheter.ytor.map(y => y.beteckning) : [],
            listan: s.fastigheter ? s.fastigheter.fastigheter.length : -1,
            hus: (s.byggnaderAlla || []).map(b => [String(b.id), b.typ, b.husnummer]), orto: !!s.ortofoto }; }""")
        print('  urval:', s['urval'], 'ytor:', sorted(set(s['ytor'])), 'hus:', s['hus'])
        assert s['urval'] == {'buffert': 0, 'vald': None, 'kommun': None}, s['urval']
        assert {'Staren 1:2', 'Staren 1:3'} <= set(s['ytor']), s['ytor']
        assert 'null' not in hela and '0 m' not in re.findall(r'Fastighetsgränser[^\n]*', hela), hela
        assert 'Kisa S:1' not in s['ytor']
        assert s['listan'] == 0
        assert s['hus'] and all(h[0].startswith('g:') and h[1] == 'Byggnad' and h[2] is None for h in s['hus']), s['hus']
        assert s['orto']
        upp = pg.locator('#pu-upplysning')
        assert upp.is_visible() and 'bara användas för det egna ritarbetet' in upp.text_content(), upp.text_content()
        pg.locator('.panel-fot').screenshot(path=os.path.join(UT, f'pu-resultat-{TEMA}.png'))

        with pg.expect_download() as dl:
            pg.click('#ladda-ner')
        z = zipfile.ZipFile(io.BytesIO(open(dl.value.path(), 'rb').read()))
        namn = z.namelist()
        info = next(n for n in namn if re.search(r'(INFO|info)[^/]*\.txt$', n) and '/' not in n)
        it = z.read(info).decode('utf-8', 'replace')
        assert it.startswith('FASTIGHETSGRÄNSER, BYGGNADER OCH ORTOFOTO UTAN EGET KONTO'), it[:200]
        assert 'bara användas för det egna ritarbetet' in it
        assert 'Urval:' not in it and 'null' not in it, 'inget begränsat urval i info-filen'
        assert 'Fastigheter som utsnittet berör' not in it, 'ingen lista över fastigheter (JO)'
        assert not any(n.endswith('_byggnader.csv') for n in namn), 'ingen byggnadslista utan konto'
        for n in namn:
            if re.search(r'(fastigheter|byggnader)/.*\.dxf$', n):
                d = z.read(n).decode('cp1252', 'replace')
                assert 'KALLA' in d and 'Lantm' in d and 'CC BY 4.0' in d, n
        jpg = next(n for n in namn if n.endswith('_ortofoto.jpg'))
        data = z.read(jpg)
        assert data[2:4] == b'\xff\xfe' and 'Ortofoto Nedladdning'.encode() in data[:400], 'märkningen i JPEG-filen'
        assert 'ortofoto/LAS_MIG_ortofoto.txt' in namn
        print('  zip:', len(namn), 'filer, märkta')

        # --- allt på: en skissad byggnad, laserdata, marktäcke, analyserna och bladen, fortfarande utan inloggning
        pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(500)
        sk = lambda x, y: pg.evaluate(f"(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()")
        pg.keyboard.press('r'); q = sk(539850, 6427660); pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(150)
        q = sk(539855, 6427665); pg.mouse.move(*q); pg.fill('.planvy-kommando', '20x10'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(200)
        pg.keyboard.press('Escape'); pg.click('[data-pv=stang]'); pg.wait_for_timeout(500)
        for flik in ('underlag', 'analys'):
            pg.click('#flik-' + flik)
            pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
            for r in pg.locator(f'#steg-{flik} input[type=checkbox][name=tillval], #steg-{flik} input[type=checkbox][name=format], #steg-{flik} input[type=checkbox][name=kapitel]').all():
                if r.is_visible() and r.is_enabled(): r.check()
        # en sektion genom huset
        pg.click('#flik-underlag'); pg.click('#rita-sektion')
        pk = lambda x, y: pg.evaluate(f"(() => {{ const ll = Terrang.omvandlare(3006, 4326).forward([{x}, {y}]), k = TERRANG_TEST.karta, p = k.latLngToContainerPoint([ll[1], ll[0]]), r = k.getContainer().getBoundingClientRect(); return [r.x + p.x, r.y + p.y]; }})()")
        for q in (pk(539770, 6427700), pk(539830, 6427701)): pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(200)
        assert pg.evaluate("TERRANG_TEST.byggProjekt().inmatning.sektioner.length") == 1
        pg.click('#skapa'); pg.wait_for_timeout(300); fardig(pg)
        hela = pg.evaluate("document.querySelector('.panel-fot').innerText")
        assert not direkt, 'direkt till Lantmäteriet: ' + ', '.join(direkt[:3])
        s = pg.evaluate("""() => { const s = window.TERRANG_TEST.senaste(); return { trad: (s.trad || []).length, laser: s.laserDatum || null,
            hojder: (s.byggnaderAlla || []).map(b => b.hojd), mark: s.marktacke ? Object.keys(s.marktacke.klasser) : null, skuggor: (s.skuggor || []).length, fasadsol: !!s.fasadsol }; }""")
        print('allt på:', s)
        assert s['trad'] > 0 and s['laser'] and s['skuggor'] and s['fasadsol'] and s['mark'], hela
        assert any(h for h in s['hojder']), 'byggnadshöjder ur laserdatan'
        for ord_ in ('Laserdata:', 'Marktäcke:', 'eget konto kom'):
            assert ord_ not in hela, hela
        with pg.expect_download() as dl:
            pg.click('#ladda-ner')
        z = zipfile.ZipFile(io.BytesIO(open(dl.value.path(), 'rb').read()))
        z.extractall(os.path.join(UT, 'pu-zip'))
        def innehall(n, data):
            if n.endswith('.pdf'):
                p = os.path.join(UT, 'pu-las.pdf'); open(p, 'wb').write(data)
                return re.sub(r'\s+', ' ', subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True).stdout.decode('utf-8', 'replace'))
            if n.endswith('.ifc'):
                return re.sub(r'\\X2\\([0-9A-F]+)\\X0\\', lambda m: bytes.fromhex(m.group(1)).decode('utf-16-be'), data.decode('latin1'))
            if n.endswith('.dxf'):
                return re.sub(r'\\U\+([0-9A-F]{4})', lambda m: chr(int(m.group(1), 16)), data.decode('cp1252', 'replace')).replace('\r\n', ' ')
            return (data if n.endswith('.json') else data[:3000]).decode('utf-8', 'replace')
        ska = [n for n in z.namelist() if re.search(r'(fastigheter|byggnader)/.*\.(dxf|ifc)$|_samlad_.*\.(dxf|ifc)$|_(platsanalys|skuggstudie|sol_pa_fasader|lutning|skyfall|sektioner)\.pdf$|^situationsplan/.+|_sektioner\.dxf$|ortofoto[^/]*\.jpg$|^archicad/.*\.(txt|json)$', n)]
        # texten kan vara bruten på rader i DXF-filerna och PDF:erna: sök på det korta stycket och på produkten
        for n in ska:
            t = innehall(n, z.read(n))
            ok = 'Lantm' in t and 'ritarbete' in t and re.search(r'Nedladdning', t)
            print('  ', 'ok ' if ok else 'SAKNAS', n)
            assert ok, n
        print('  övriga filer:', [n for n in z.namelist() if n not in ska])
        # situationsplanen som PDF och DXF
        import base64
        filer = [('situationsplan.pdf', base64.b64decode(pg.evaluate("TERRANG_TEST.situationsplan('pdf')"))), ('situationsplan.dxf', pg.evaluate("TERRANG_TEST.situationsplan('dxf')").encode('latin-1', 'replace'))]
        for fn, data in filer:
            open(os.path.join(UT, 'pu-' + fn), 'wb').write(data)
            t2 = innehall(fn, data)
            print('  ', 'ok ' if 'ritarbete' in t2 else 'SAKNAS', fn)
            assert 'ritarbete' in t2, fn
        # Skriv ut i skala: märkningen i källraden
        pg.click('#lp-skriv'); pg.wait_for_timeout(200)
        with ctx.expect_page(timeout=120000) as ny:
            pg.click('#pr-skapa')
        ny.value.wait_for_selector('a[download]', timeout=120000)
        with ny.value.expect_download() as dl:
            ny.value.click('a[download]')
        data = open(dl.value.path(), 'rb').read()
        open(os.path.join(UT, 'pu-utskrift.pdf'), 'wb').write(data)
        t2 = innehall('utskrift.pdf', data)
        for ord_ in ('Fastighetsindelning Nedladdning', 'Byggnad Nedladdning', 'Ortofoto Nedladdning', 'CC BY 4.0', 'ritarbete', 'husliv (svart)'):
            assert ord_ in t2, ('utskriften', ord_, t2[-900:])
        print('   ok  Skriv ut i skala')
        ny.value.close(); pg.click('#lp-skriv')
        # 3D-bilderna: upplysningen som fråga före, och märkningen i varje PNG
        from PIL import Image
        fragor = []
        pg.on('dialog', lambda d: fragor.append(d.message))
        pg.click('#visa-3d'); pg.wait_for_function('window.TERRANG_TEST.vy3d', timeout=60000); pg.wait_for_timeout(1500)
        pg.select_option('#vy3d-skala', index=0)
        def png_markt(fn, data):
            text = Image.open(io.BytesIO(data)).text.get('Copyright', '')
            assert 'Fastighetsindelning Nedladdning' in text and '© Lantmäteriet' in text and 'ritarbete' in text, (fn, text)
            print('   ok ', fn)
        with pg.expect_download(timeout=180000) as dl:
            pg.click('#vy3d-bild')
        png_markt('Spara bild', open(dl.value.path(), 'rb').read())
        assert len(fragor) == 1 and 'ritarbete' in fragor[0] and 'Spara bilden?' in fragor[0], fragor
        with pg.expect_download(timeout=180000) as dl:
            pg.click('#vy3d-ai')
        za = zipfile.ZipFile(io.BytesIO(open(dl.value.path(), 'rb').read()))
        bilder = [n for n in za.namelist() if n.endswith('.png')]
        assert len(bilder) == 4 and len(fragor) == 2, (bilder, fragor)
        for n in bilder: png_markt(n, za.read(n))
        las = za.read(next(n for n in za.namelist() if n.endswith('.txt'))).decode('utf-8')
        assert 'ritarbete' in las, 'märkningen i textfilen'
        ctx.close()

        # --- en spärrad fastighet (0.17.12): beteckningen, huset och ortofotot är borta, och upplysningen säger det
        open(os.path.join(cache, 'sparrlista.txt'), 'w').write('0513;Staren 1:2;2026-12-31\n')
        ctx, pg = sida(True)
        forbered(pg, ['fastigheter', 'byggnader', 'ortofoto'])
        pg.click('#skapa'); fardig(pg)
        s = pg.evaluate("""() => { const s = window.TERRANG_TEST.senaste(), o = s.ortofoto, c = o.canvas.getContext('2d');
            const vid = (x, y) => [...c.getImageData(Math.round((x - o.x0) / o.s), Math.round((o.y1 - y) / o.s), 1, 1).data].slice(0, 3);
            return { ytor: s.fastigheter.ytor.map(y => y.beteckning), granser: s.fastigheter.granser.length, hus: (s.byggnaderAlla || []).length, pa: vid(539800, 6427700), bredvid: vid(539880, 6427700) }; }""")
        print('spärrad fastighet:', s)
        assert 'Staren 1:2' not in s['ytor'] and 'Staren 1:3' in s['ytor'] and s['granser'] >= 4 and s['hus'] == 0, s
        assert min(s['pa']) > 235 and min(s['bredvid']) < 200, s
        assert 'visas inte: beteckning, byggnader och ortofoto' in pg.locator('#pu-upplysning').text_content()
        with pg.expect_download() as dl:
            pg.click('#ladda-ner')
        z = zipfile.ZipFile(io.BytesIO(open(dl.value.path(), 'rb').read()))
        for n in z.namelist():
            assert b'1:2' not in z.read(n) or not n.endswith(('.dxf', '.txt', '.csv')) or b'Staren 1:2' not in z.read(n), n
        assert any('visas inte: beteckning' in z.read(n).decode('utf-8', 'replace') for n in z.namelist() if n.endswith('.txt'))
        pg.screenshot(path=os.path.join(UT, f'pu-sparrad-{TEMA}.png'))
        ctx.close()
        os.remove(os.path.join(cache, 'sparrlista.txt'))

        # --- proxyn stängd för en fel provnyckel: begripligt fel
        ctx, pg = sida(True)
        pg.add_init_script("localStorage.setItem('hk-pu-prov', 'fel-nyckel');")
        forbered(pg, [])
        pg.click('#skapa'); fardig(pg)
        status = pg.text_content('#status-text')
        print('fel provnyckel:', status)
        assert 'inte öppet än' in status, status
        ctx.close()

        b.close()
        assert not fel, fel
    print('pu_test: ok')
finally:
    proxy.terminate()
    utdata = proxy.communicate(timeout=10)[0].decode('utf-8', 'replace')
    assert 'hemligt' not in utdata, 'systemkontot i proxyns logg'
