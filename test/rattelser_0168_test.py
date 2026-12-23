# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.16.8: Avbryt under Skapa, Uppdatera för samma utsnitt, inga synliga hänvisningar till
cad-apa, flera entréer med egen form (FE), trädens art och Ur laserdatan i planvyn (FA), koordinatkryssens
avstånd (FF) och en dockad tillbyggnad som följer med huset.

    python3 test/server.py test/data . &
    python3 test/rattelser_0168_test.py <utkatalog> [tema]
"""
import sys, re, os
UT = sys.argv[1] if len(sys.argv) > 1 else 'test/ut'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
os.makedirs(UT, exist_ok=True)
from playwright.sync_api import sync_playwright
ROT = 'http://127.0.0.1:8765'
INIT = f"""window.TERRANG_SITUATIONSPLAN=true; window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}'; window.TERRANG_TEST={{}};
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); }} catch (e) {{}}
delete window.showSaveFilePicker;"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    pg = ctx.new_page()
    fel = []
    pg.on('pageerror', lambda e: fel.append(str(e)))
    ctx.add_init_script(INIT)
    ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim|kumi|private\.coffee).*'), lambda r: r.abort())
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539740, xmax=539940, ymin=6427640, ymax=6427760).items():
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(500)
    pg.fill('#projekt', 'Staren 1:3'); pg.dispatch_event('#projekt', 'input')
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')
    for v in ('byggnader', 'fastigheter', 'laser', 'trad'):
        loc = pg.locator(f'input[name=tillval][value={v}]')
        if loc.is_enabled(): loc.check()
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.on('dialog', lambda d: d.accept())

    # inga synliga hänvisningar till cad-apa i panelen eller 3D-vyns paneler
    synligt = pg.evaluate("""(() => [...document.querySelectorAll('#panel *, .vy3d-panel *')].filter(e => e.children.length === 0 && /cad-apa/.test((e.textContent || '') + (e.title || '')) && !e.closest('[data-cadapa]') && !e.closest('[hidden]')).map(e => e.id || e.textContent.slice(0, 60)))()""")
    print('0) synliga cad-apa:', synligt)
    assert not [s for s in synligt if 'importera' not in s.lower() and 'sparad från cad-apa' not in s], synligt

    # 1. Avbryt: Skapa och avbryt direkt
    pg.click('#skapa')
    pg.wait_for_selector('#skapa-avbryt:not([hidden])', timeout=5000)
    pg.click('#skapa-avbryt')
    pg.wait_for_function("!document.getElementById('skapa').disabled", timeout=60000)
    st = pg.text_content('#status-text')
    print('1) avbrutet:', st, '| knappen dold:', pg.is_hidden('#skapa-avbryt'))
    assert 'Avbrutet' in st and pg.is_hidden('#skapa-avbryt')
    logg = pg.evaluate("TERRANG_TEST.skapaLogg ? TERRANG_TEST.skapaLogg() : null")

    # 2. Skapa hela vägen, sedan säger knappen Uppdatera
    pg.click('#skapa')
    pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000)
    knapp = pg.text_content('#skapa')
    print('2) efter Skapa:', knapp, '|', pg.text_content('#skapa-hjalp'))
    assert knapp.startswith('Uppdatera')
    pg.wait_for_timeout(3000)   # resultatet sparas i webbläsaren efter en stund
    pg.reload(); pg.wait_for_function("!document.getElementById('resultat').hidden", timeout=60000); pg.wait_for_timeout(300)
    knapp = pg.text_content('#skapa')
    print('   efter omladdning:', knapp, '|', pg.text_content('#skapa-hjalp'), pg.evaluate('JSON.stringify([TERRANG_TEST.senaste() && TERRANG_TEST.senaste().r, TERRANG_TEST.senaste() && TERRANG_TEST.senaste().epsg])'))
    assert knapp.startswith('Uppdatera') and 'laddats om' in pg.text_content('#skapa-hjalp')

    pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(600)
    kroppar = lambda: pg.evaluate("TERRANG_TEST.planvy.volymer()")
    S = lambda uttryck: pg.evaluate(f"(() => {{ const S = TERRANG_TEST.planvy._test.S; return {uttryck}; }})()")
    def skarm(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    def klick(x, y):
        sx, sy = skarm(x, y); pg.mouse.move(sx, sy); pg.wait_for_timeout(40); pg.mouse.click(sx, sy); pg.wait_for_timeout(150)
    def dra_skarm(sx, sy, tx, ty):
        pg.mouse.move(sx, sy); pg.mouse.down(); pg.mouse.move(tx, ty, steps=10); pg.mouse.up(); pg.wait_for_timeout(200)
    def rekt(e, n, b_, d):
        pg.click('[data-verktyg=rekt]')
        pg.fill('.planvy-kommando', f'{e};{n}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(80)
        sx, sy = skarm(e + b_, n + d); pg.mouse.move(sx, sy); pg.wait_for_timeout(80)
        pg.fill('.planvy-kommando', f'{b_}x{d}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(150)
    def visa(x, y, z=6):
        pg.evaluate(f"(() => {{ const t = TERRANG_TEST.planvy._test; t.S.vy.cx = {x}; t.S.vy.cy = {y}; t.S.vy.z = {z}; t.rita(); }})()"); pg.wait_for_timeout(100)
    def avmarkera():
        for _ in range(4):
            if pg.is_visible('.planvy-smart') or S('S.vald') is not None or S('S.verktyg') != 'valj': pg.keyboard.press('Escape'); pg.wait_for_timeout(80)
    pg.evaluate("TERRANG_TEST.planvy._test.S.riktning = 0")

    # 3. ett hus med en tillbyggnad mot norra fasaden; huset flyttas och tillbyggnaden följer med
    rekt(539790, 6427690, 20, 8)
    pg.select_option('#planvy [data-f=status]', 'befintlig'); pg.wait_for_timeout(100)
    rekt(539796, 6427698, 6, 4)
    pg.select_option('#planvy [data-f=status]', 'tillbyggnad'); pg.wait_for_timeout(100)
    avmarkera(); visa(539800, 6427700, 8)
    fore = {k['status']: k['fotavtryck'][0] for k in kroppar()}
    a = skarm(539795, 6427693); m = skarm(539799, 6427693)
    dra_skarm(a[0], a[1], m[0], m[1])
    efter = {k['status']: k['fotavtryck'][0] for k in kroppar()}
    dx_h = efter['befintlig'][0] - fore['befintlig'][0]; dx_t = efter['tillbyggnad'][0] - fore['tillbyggnad'][0]
    print('3) huset flyttat', round(dx_h, 2), 'tillbyggnaden', round(dx_t, 2))
    assert abs(dx_h) > 1 and abs(dx_h - dx_t) < 1e-6, 'tillbyggnaden följer med'
    avmarkera()

    # 4. två entréer på huset, den andra med egen form; namnet står parallellt med fasaden
    x0 = efter['befintlig'][0]
    klick(x0 + 3, 6427693)   # markera huset
    pg.click('[data-verktyg=entre]')
    klick(x0 + 5, 6427690)          # södra fasaden
    klick(x0 + 20, 6427694)         # östra fasaden
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100); avmarkera()
    hus = [k for k in kroppar() if k['status'] == 'befintlig'][0]
    print('4) entréer:', hus['entre'])
    assert isinstance(hus['entre'], list) and len(hus['entre']) == 2
    grepp = pg.evaluate("[...document.querySelectorAll('.pv-entregrepp')].map(g => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, +g.dataset.entrenr]; })")
    g1 = [g for g in grepp if g[2] == 1][0]
    pg.mouse.click(g1[0], g1[1]); pg.wait_for_timeout(200)
    assert pg.is_visible('.planvy-smart input[data-en=l]')
    pg.fill('.planvy-smart input[data-en=namn]', 'Varumottag'); pg.press('.planvy-smart input[data-en=namn]', 'Enter'); pg.wait_for_timeout(200)
    pg.mouse.click(g1[0], g1[1]); pg.wait_for_timeout(200)
    pg.fill('.planvy-smart input[data-en=l]', '6'); pg.dispatch_event('.planvy-smart input[data-en=l]', 'change'); pg.wait_for_timeout(150)
    pg.fill('.planvy-smart input[data-en=d]', '2'); pg.dispatch_event('.planvy-smart input[data-en=d]', 'change'); pg.wait_for_timeout(150)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    hus = [k for k in kroppar() if k['status'] == 'befintlig'][0]
    e1 = hus['entre'][1]
    rot = pg.evaluate("[...document.querySelectorAll('.pv-entrenamn')].map(t => [t.textContent, t.getAttribute('transform')])")
    print('   entré 2:', e1, '| namnen:', rot)
    assert e1.get('namn') == 'Varumottag' and e1.get('l') == 6 and e1.get('d') == 2
    vr = [r for t, r in rot if t == 'Varumottag'][0]
    assert re.search(r'rotate\((-?90\.00|90\.00)', vr), 'östra fasaden: texten står lodrätt, parallellt med fasaden'
    pg.screenshot(path=f'{UT}/0168_entreer_{TEMA}.png')

    # 5. koordinatkryssens avstånd
    pg.fill('#planvy [data-ksteg]', '25'); pg.dispatch_event('#planvy [data-ksteg]', 'change'); pg.wait_for_timeout(100)
    print('5) kryss var:', S('S.visa.kryssSteg'))
    assert S('S.visa.kryssSteg') == 25

    # 6. träden: arten i planen, och ett flyttat träd tillbaka till laserdatan
    if not pg.is_checked('[data-visa=trad]'): pg.check('[data-visa=trad]')
    t = pg.evaluate("(() => { const s = TERRANG_TEST.planvy._test.S; return s.trad.filter(t => !t.dolt && !t.ny).map(t => [t.x, t.y, t.krona, t.hojd])[0] || null; })()")
    if not t:
        # testlandskapets utsnitt har inga träd ur laserdatan: lägg ett i resultatet och öppna planvyn igen
        pg.evaluate("(() => { const s = TERRANG_TEST.senaste(); s.tradAlla = (s.tradAlla || []).concat([{ x: 539850, y: 6427740, hojd: 9, krona: 5, zMark: 100 }]); })()")
        pg.click('[data-pv=stang]'); pg.wait_for_timeout(300); pg.click('#skiss-plan'); pg.wait_for_timeout(600)
        if not pg.is_checked('[data-visa=trad]'): pg.check('[data-visa=trad]')
        t = pg.evaluate("(() => { const s = TERRANG_TEST.planvy._test.S; return s.trad.filter(t => !t.dolt && !t.ny).map(t => [t.x, t.y, t.krona, t.hojd])[0] || null; })()")
    print('6) laserträd:', t)
    assert t
    if t:
        visa(t[0], t[1], 6)
        a = skarm(t[0], t[1])
        pg.mouse.click(a[0], a[1]); pg.wait_for_timeout(200)
        assert pg.is_visible('.planvy-smart select[data-tf=art]')
        pg.select_option('.planvy-smart select[data-tf=art]', 'gran'); pg.wait_for_timeout(200)
        art = pg.evaluate(f"TERRANG_TEST.planvy._test.S.trad.filter(q => Math.hypot(q.x - {t[0]}, q.y - {t[1]}) < 0.05).map(q => q.art)")
        print('   arten:', art)
        assert art == ['gran']
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
        m = skarm(t[0] + 5, t[1] - 3)
        dra_skarm(a[0], a[1], m[0], m[1])
        nytt = pg.evaluate(f"TERRANG_TEST.planvy._test.S.trad.filter(q => q.ny && Math.hypot(q.x - {t[0] + 5}, q.y - {t[1] - 3}) < 0.6).map(q => [q.fran, q.art])")
        print('   flyttat:', nytt)
        assert len(nytt) == 1 and nytt[0][0] and nytt[0][1] == 'gran'
        pg.mouse.click(m[0], m[1]); pg.wait_for_timeout(200)
        knappar = pg.locator('.planvy-smart [data-sm]').all_text_contents()
        print('   menyn:', knappar)
        assert 'Ur laserdatan' in knappar
        pg.click('.planvy-smart [data-sm]:text("Ur laserdatan")'); pg.wait_for_timeout(200)
        kvar = pg.evaluate(f"TERRANG_TEST.planvy._test.S.trad.filter(q => q.ny).length")
        tillbaka = pg.evaluate(f"TERRANG_TEST.planvy._test.S.trad.filter(q => Math.hypot(q.x - {t[0]}, q.y - {t[1]}) < 0.05).map(q => [!!q.dolt, q.art || null, !!q.andrat])")
        print('   tillbaka:', kvar, tillbaka)
        assert kvar == 0 and tillbaka == [[False, None, False]]

    print('konsolfel:', fel)
    assert not fel
    b.close()
print('rattelser_0168_test: godkänt')
