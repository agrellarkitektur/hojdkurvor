# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.8, platsen för Archicad: kryssrutan och raden med antalet punkter, förvalet med
ritprogrammet Archicad, och mappen archicad/ i zip-filen (plats.json, ortofoto_lokal.jpg, LAS_MIG.txt) med en
egen vridning. Till sist läser skriptet i archicad/ in den riktiga plats.json i låtsas-Archicad (test/archicad_test.py).

    python3 test/server.py test/data . &
    python3 test/archicad_0178_test.py <utkatalog> [tema]
"""
import sys, re, os, io, json, zipfile, subprocess, threading, tempfile, math
UT = sys.argv[1] if len(sys.argv) > 1 else 'test/ut'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
os.makedirs(UT, exist_ok=True)
from playwright.sync_api import sync_playwright
ROT = 'http://127.0.0.1:8765'
INIT = f"""window.TERRANG_SITUATIONSPLAN=true; window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}'; window.TERRANG_TEST={{}};
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); }} catch (e) {{}}
delete window.showSaveFilePicker;"""
HAR = os.path.dirname(os.path.abspath(__file__))

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    pg = ctx.new_page()
    fel = []
    pg.on('pageerror', lambda e: fel.append(str(e)))
    ctx.add_init_script(INIT)
    ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim|kumi|private\.coffee).*'), lambda r: r.abort())
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539740, xmax=539940, ymin=6427640, ymax=6427790).items():
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(500)
    pg.fill('#projekt', 'Staren 1:3'); pg.dispatch_event('#projekt', 'input')
    # egen vridning, så att Archicads origo inte är nollpunkten
    pg.evaluate("document.getElementById('g-lokalt').open = true")
    pg.select_option('#vrid', 'egen'); pg.fill('#vrid-grader', '7'); pg.dispatch_event('#vrid-grader', 'change')
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked, #steg-{flik} input[name=kapitel]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')

    # 1. raden med antalet punkter syns bara när platsen för Archicad är vald; ritprogrammet Archicad väljer den
    kryss = 'input[name=format][value=archicad]'
    assert not pg.is_checked(kryss) and pg.locator('#archicad-rad').is_hidden(), 'inte förvald'
    pg.click('#ritprogram button[data-prog=revit]'); assert not pg.is_checked(kryss)
    pg.click('#ritprogram button[data-prog=archicad]')
    print('1) med Archicad:', pg.is_checked(kryss), '| raden syns:', pg.locator('#archicad-rad').is_visible())
    assert pg.is_checked(kryss) and pg.locator('#archicad-rad').is_visible()
    assert 'Archicad' in pg.inner_text('#sf-terrang')
    pg.select_option('#archicad-punkter', '10000')
    pg.locator('#g-terrang').screenshot(path=f'{UT}/a0178_panel_{TEMA}.png')
    for v in ('trad', 'byggnader', 'byggnadshojd', 'ortofoto', 'fastigheter'):
        pg.check(f'input[name=tillval][value={v}]')

    # 2. skapa och ladda ner
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.click('#skapa')
    pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=400000)
    status = pg.inner_text('#status-text')
    print('2) skapat:', status[:160].replace('\n', ' / '))
    with pg.expect_download() as d:
        pg.click('#ladda-ner')
    zipfil = os.path.join(UT, 'a0178_underlag.zip')
    open(zipfil, 'wb').write(open(d.value.path(), 'rb').read())
    z = zipfile.ZipFile(zipfil)
    ac = sorted(x for x in z.namelist() if x.startswith('archicad/'))
    print('3) archicad/:', ac)
    assert {'archicad/plats.json', 'archicad/ortofoto_lokal.jpg', 'archicad/LAS_MIG.txt'} <= set(ac)
    pl = json.loads(z.read('archicad/plats.json'))
    a = pl['archicad']
    print('   origo:', a['origo'], '| nord:', round(math.degrees(a['nord']), 4), '| vridning:', a['vridning'])
    assert abs(a['vridning'] - 7) < 1e-9 and abs(math.degrees(a['nord']) - 83) < 1e-6
    assert a['origo']['lokal'][1] < 0, 'med vridning ligger origo under den lokala x-axeln'
    assert 'rutnat' not in pl['terrang'] and not (pl.get('ortofoto') or {}).get('bild')
    t = pl['terrangTin']
    print('   marken:', t['antal'], 'punkter, felgränser', t['felTomt'], t['felUte'], 'skala', t['skala'])
    assert t['antal'] <= 10000 and t['tak'] == 10000
    assert all(-1e-3 <= q[0] <= a['utsnitt']['bredd'] + 1e-3 and -1e-3 <= q[1] <= a['utsnitt']['hojd'] + 1e-3 for q in t['punkter'] + t['kontur'])
    bm = pl.get('byggnadsmodeller') or []
    print('   byggnader:', len(bm), 'modeller,', sum(len(x['ytor']) for x in bm), 'ytor | träd:', len(pl.get('trad') or []), '| gränser:', len((pl.get('fastigheter') or {}).get('granser') or []))
    assert bm and pl.get('trad') and pl.get('fastigheter')
    o = a['ortofoto']
    from PIL import Image
    im = Image.open(io.BytesIO(z.read('archicad/ortofoto_lokal.jpg')))
    print('   ortofotot:', im.size, o)
    assert abs(im.size[0] * o['pixel'] - o['bredd']) < o['pixel'] * 1.5 and abs(im.size[1] * o['pixel'] - o['hojd']) < o['pixel'] * 1.5
    # ortofotots hörn utanför utsnittet (vridningen) är vita
    assert min(im.getpixel((0, 0))) > 240 or min(im.getpixel((im.size[0] - 1, im.size[1] - 1))) > 240
    im.save(f'{UT}/a0178_ortofoto_lokal.png')
    las = z.read('archicad/LAS_MIG.txt').decode('utf-8')
    assert 'OBS' in las and 'Tapir' in las
    info = [x for x in z.namelist() if x.endswith('_info.txt')]
    assert 'PLATSEN FÖR ARCHICAD' in z.read(info[0]).decode('utf-8', 'replace')
    assert not fel, fel
    b.close()

# 4. skriptet läser den riktiga platsen i låtsas-Archicad
sys.path.insert(0, HAR)
import archicad_test as at
from http.server import ThreadingHTTPServer
mapp = tempfile.mkdtemp(prefix='hk_a0178_')
with zipfile.ZipFile(zipfil) as zf:
    for n in zf.namelist():
        if n.startswith('archicad/') and not n.endswith('/'):
            open(os.path.join(mapp, os.path.basename(n)), 'wb').write(zf.read(n))
srv = ThreadingHTTPServer(('127.0.0.1', 0), at.Hanterare)
threading.Thread(target=srv.serve_forever, daemon=True).start()
r = subprocess.run([sys.executable, at.SKRIPT, '--port', str(srv.server_address[1]), '--plats', zipfil, '--ingen-dialog'], capture_output=True, text=True, timeout=300)
print(r.stdout[-1500:])
assert r.returncode == 0 and 'FEL' not in r.stdout, r.stderr[-2000:]
assert not at.AC.fel, at.AC.fel[:10]
typer = {}
for e in at.AC.element.values():
    typer[e['typ']] = typer.get(e['typ'], 0) + 1
print('4) i låtsas-Archicad:', typer)
assert typer.get('Mesh') == 1 and typer.get('Morph', 0) >= 1 and typer.get('Object', 0) >= 1
srv.shutdown()
print('archicad_0178_test: OK')
