# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för vägarna ur NVDB (0.17.12) mot testservern, som svarar som nvdb.php.

    python3 test/server.py test/data . &
    python3 test/nvdb_01712_test.py <utkatalog> [tema]

- Från början är NVDB av: ingen fråga till nvdb.php, och källan är OpenStreetMap.
- ?nvdb=prov slår på det i webbläsaren: vägarna ur NVDB med OSM som komplement, bredden ur NVDB, källorna i info-filen
  och i Skriv ut i skala. ?nvdb=bort stänger av det.
- Svarar inte OpenStreetMap kommer vägarna ändå, med en varning.
"""
import io, os, re, subprocess, sys, zipfile
from playwright.sync_api import sync_playwright
UT = sys.argv[1] if len(sys.argv) > 1 else 'test/ut'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
os.makedirs(UT, exist_ok=True)
ROT = 'http://127.0.0.1:8765'
INIT = f"""window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}'; window.TERRANG_TEST={{}};
window.TERRANG_OVERPASS = sessionStorage.getItem('utan-osm') ? '{ROT}/finns-inte.json' : '{ROT}/api/interpreter';
window.TERRANG_PAUSER = [50, 50];
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); }} catch (e) {{}}
delete window.showSaveFilePicker;"""


def skapa(pg, adress, orto=True):
    pg.goto('http://localhost:8765/index.html' + adress); pg.wait_for_timeout(800)
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539600, xmax=540000, ymin=6427560, ymax=6427800).items():
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(400)
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')
    for v in (['ortofoto'] if orto else []) + ['vagar', 'vagytor']: pg.check(f'input[name=tillval][value={v}]')
    kalla = pg.text_content('#vag-kalla')
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.click('#skapa'); pg.wait_for_function("!document.getElementById('skapa').disabled", timeout=240000)
    with pg.expect_download() as dl:
        pg.click('#ladda-ner')
    z = zipfile.ZipFile(open(dl.value.path(), 'rb'))
    info = ' '.join(z.read(n).decode('utf-8', 'replace') for n in z.namelist() if n.endswith('_info.txt') or n.endswith('info.txt'))
    v = pg.evaluate("(() => { const v = TERRANG_TEST.senaste().vagar; return { kallor: v.kallor || null, linjer: v.linjer.map(l => [l.kalla || null, l.typ, l.namn]), bredder: v.ytor.profiler.map(p => [p.namn, p.median, p.kalla]), ytor: v.ytor.bil.length }; })()")
    return kalla, v, info, pg.evaluate("document.querySelector('.panel-fot').innerText"), pg.evaluate("JSON.stringify(TERRANG_TEST.platspaket().licens)")


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = b.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    ctx.add_init_script(INIT)
    ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim).*'), lambda r: r.abort())
    pg = ctx.new_page(); fel = []; fragor = []
    pg.on('pageerror', lambda e: fel.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.on('request', lambda r: fragor.append(r.url) if 'nvdb.php' in r.url else None)

    kalla, v, info, status, licens = skapa(pg, '')
    assert not fragor and kalla == 'OpenStreetMap' and v['kallor'] is None, (fragor, kalla, v)
    assert 'Källa: © OpenStreetMap' in info and 'NVDB' not in info and 'NVDB' not in status and 'NVDB' not in licens
    print('av:', v['bredder'])

    kalla, v, info, status, licens = skapa(pg, '?nvdb=prov')
    print('på:', v)
    assert 'nvdb=' not in pg.url and len(fragor) == 1 and kalla == 'NVDB och OpenStreetMap'
    assert v['kallor'] == {'nvdb': True, 'osm': True}
    n = [l for l in v['linjer'] if l[0] == 'nvdb']; o = [l for l in v['linjer'] if l[0] == 'osm']
    assert {l[2] for l in n} == {'Bygatan', 'Skolvägen', ''}, n
    # OSM fyller på med stigen, traktorvägen och Skolvägens fortsättning norr om Bygatan; Bygatan finns bara en gång
    assert sorted(l[1] for l in o) == ['footway', 'residential', 'track'], o
    assert ['Bygatan', 7.5, 'nvdb'] in v['bredder'] and not any(x[0] == 'Bygatan' and x[2] != 'nvdb' for x in v['bredder']), v['bredder']
    assert v['ytor'] == 1, 'gatorna och traktorvägen möts i en sammanhängande yta'
    assert 'Källa: Trafikverket, NVDB' in info and 'Vägar som saknas i NVDB (3 linjer): © OpenStreetMap' in info, info[-3000:]
    assert '(NVDB och OSM)' in status or 'Vägar' not in status, status
    assert 'NVDB (CC0), och © OpenStreetMap' in licens, licens
    pg.click('#lp-skriv'); pg.wait_for_timeout(200)
    with ctx.expect_page(timeout=120000) as ny:
        pg.click('#pr-skapa')
    ny.value.wait_for_selector('a[download]', timeout=120000)
    with ny.value.expect_download() as dl:
        ny.value.click('a[download]')
    pdf = os.path.join(UT, 'nvdb-utskrift.pdf'); open(pdf, 'wb').write(open(dl.value.path(), 'rb').read())
    t = re.sub(r'\s+', ' ', subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True).stdout.decode())
    assert 'Väg, mittlinje (NVDB och OSM)' in t and 'Trafikverket, NVDB (CC0)' in t, t[-900:]
    ny.value.close(); pg.click('#lp-skriv'); pg.screenshot(path=os.path.join(UT, f'nvdb-karta-{TEMA}.png'))

    pg.evaluate("sessionStorage.setItem('utan-osm', '1')")
    kalla, v, info, status, licens = skapa(pg, '', orto=False)
    assert v['kallor'] == {'nvdb': True, 'osm': False} and 'stigar och uppfarter kan saknas' in status, (v, status)
    assert 'OpenStreetMap-bidragsgivare' not in licens
    pg.evaluate("sessionStorage.removeItem('utan-osm')"); fragor.clear()
    kalla, v, info, status, licens = skapa(pg, '?nvdb=bort', orto=False)
    assert not fragor and v['kallor'] is None
    assert not fel, fel
    b.close()
print('nvdb_01712_test: ok')
