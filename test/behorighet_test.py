# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för konton utan behörighet (0.17.9.1) mot testservern (test/server.py) med
Playwright och Chromium.

    python3 test/behorighet_test.py <utkatalog> [tema]

Lantmäteriet svarar 403 utan CORS-huvuden när kontot saknar behörighet till en produkt. Webbläsaren
ser då ett nätverksfel. Prövar:
- Höjddatan nekas: statusraden säger att Markhöjdmodell Nedladdning ska beställas, inte att nätverket
  är fel, och inget underlag skapas.
- Byggnader och fastighetsgränser nekas: resten av underlaget blir klart, med en varning per produkt.
- Nätverket nere (förfrågan avbruten): statusraden säger fortfarande Kontrollera nätverket.
"""
import re, sys, os
from playwright.sync_api import sync_playwright

UT = sys.argv[1] if len(sys.argv) > 1 else '.'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
ROT = 'http://127.0.0.1:8765'
os.makedirs(UT, exist_ok=True)
INIT = f"""
window.TERRANG_SITUATIONSPLAN=true; window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}';
window.TERRANG_OVERPASS='{ROT}/interpreter';
window.TERRANG_TEST = {{}};
delete window.showSaveFilePicker;
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); }} catch (e) {{}}
"""


def nekad(route):
    # som Lantmäteriet: 403 utan Access-Control-Allow-Origin
    route.fulfill(status=403, headers={'Content-Type': 'text/html'}, body='<h1>403 Forbidden</h1>')


def fardig(pg):
    pg.wait_for_function("!document.getElementById('skapa').disabled", timeout=180000)


def forbered(pg, tillval):
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539740, xmax=539940, ymin=6427640, ymax=6427760).items():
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
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')


with sync_playwright() as p:
    b = p.chromium.launch()
    fel = []

    def sida(rutter):
        ctx = b.new_context(viewport={'width': 1500, 'height': 950})
        ctx.add_init_script(INIT)
        ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim).*'), lambda r: r.abort())
        for monster, gor in rutter:
            ctx.route(re.compile(monster), gor)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: fel.append(str(e)))
        pg.on('dialog', lambda d: d.accept())
        return ctx, pg

    # --- Höjddatan nekas
    ctx, pg = sida([(r'.*/hojd/.*\.tif.*', nekad)])
    forbered(pg, [])
    pg.click('#skapa'); fardig(pg)
    status = pg.text_content('#status-text')
    print('höjddatan nekad:', status)
    assert 'Markhöjdmodell Nedladdning är beställd' in status, status
    assert 'nätverket' not in status.lower(), status
    assert pg.locator('#resultat').is_hidden(), 'inget underlag'
    pg.locator('.panel-fot').screenshot(path=os.path.join(UT, f'behorighet-hojd-{TEMA}.png'))
    ctx.close()

    # --- Byggnader och fastighetsgränser nekas: resten blir klart
    ctx, pg = sida([(r'.*/(byggnadsverk|fastighet)/.*\.zip.*', nekad)])
    forbered(pg, ['byggnader', 'fastigheter'])
    pg.click('#skapa'); fardig(pg)
    status = pg.text_content('#status-text')
    print('byggnader och fastigheter nekade:', status)
    assert pg.locator('#resultat').is_visible(), 'underlaget blev klart'
    hela = pg.evaluate("document.querySelector('.panel-fot').innerText")
    assert 'Byggnad Nedladdning' in hela or 'byggnaderna' in hela.lower(), hela
    assert 'Fastighetsindelning' in hela, hela
    pg.locator('.panel-fot').screenshot(path=os.path.join(UT, f'behorighet-produkter-{TEMA}.png'))
    ctx.close()

    # --- Nätverket nere
    ctx, pg = sida([(r'.*/hojd/.*\.tif.*', lambda r: r.abort())])
    forbered(pg, [])
    pg.click('#skapa'); fardig(pg)
    status = pg.text_content('#status-text')
    print('nätverket nere:', status)
    assert 'Kontrollera nätverket' in status, status
    ctx.close()

    b.close()
    assert not fel, fel
    print('behorighet_test: ok')
