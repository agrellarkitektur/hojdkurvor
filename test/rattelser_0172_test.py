# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.2, rättelserna efter testet av 0.17.1: sfärens silhuett i 3D (GC), ingen blå ram när
3D-vyn öppnas igen, planvyn med en rund kropp (bara mitten numrerad, inga hörngrepp, GF), omgivningen som befintliga
hus (GE), och två kroppar med olika golv: valet Hel vid gränsen och en gemensam text som står kvar (GG).

    python3 test/server.py test/data . &
    python3 test/rattelser_0172_test.py <utkatalog> [tema]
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
    b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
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
    for v in ('byggnader', 'byggnadshojd', 'fastigheter', 'laser', 'hom'):
        loc = pg.locator(f'input[name=tillval][value={v}]')
        if loc.is_enabled(): loc.check()
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.on('dialog', lambda d: d.accept())
    pg.click('#skapa')
    pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000)


    pg.click('#visa-3d'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    v3 = 'TERRANG_TEST.vy3d'
    vald = lambda: pg.evaluate(f'{v3}.vald()')

    # 1. en sfär i Skissa: silhuetten mot luften finns och följer kameran
    pg.click('#vy3d-modellera'); pg.wait_for_timeout(300)
    pg.evaluate(f"{v3}.tittaPa(539840, 6427700, 60)"); pg.wait_for_timeout(300)
    yta = pg.locator('#vy3d-yta canvas').bounding_box(); mx, my = yta['x'] + yta['width'] / 2, yta['y'] + yta['height'] / 2
    pg.click('#vy3d-modell [data-bas=sfar]'); pg.wait_for_timeout(100)
    pg.mouse.move(mx - 5, my); pg.mouse.move(mx, my, steps=3); pg.mouse.click(mx, my); pg.wait_for_timeout(400)
    a = vald(); assert a and a['primitiv']['typ'] == 'sfar', a
    s1 = pg.evaluate(f'{v3}.silhuett()')
    pg.evaluate(f"{v3}.tittaPa(539840, 6427700, 200)"); pg.wait_for_timeout(400)
    s2 = pg.evaluate(f'{v3}.silhuett()')
    print('1) silhuetten:', s1, s2)
    assert s1 and s1['streck'] > 16 and s1['synlig'] and s2 and s2['streck'] > 16
    pg.screenshot(path=f'{UT}/r0172_sfar_{TEMA}.png')

    # 2. stäng i Skissa och öppna igen: Visa, utan den blå ramen
    pg.click('#vy3d-stang'); pg.wait_for_timeout(500)
    pg.click('#visa-3d'); pg.wait_for_function(f"{v3} && {v3}.modellera() === false", timeout=60000); pg.wait_for_timeout(600)
    ram = pg.evaluate("document.getElementById('vy3d-yta').classList.contains('skissar')")
    print('2) ramen efter omöppning:', ram)
    assert not ram
    pg.click('#vy3d-stang'); pg.wait_for_timeout(400)

    # 3. planvyn: sfären har bara mitten numrerad och inga hörngrepp
    pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(600)
    S = lambda uttryck: pg.evaluate(f"(() => {{ const t = TERRANG_TEST.planvy._test, S = t.S; return {uttryck}; }})()")
    pg.evaluate("TERRANG_TEST.planvy._test.S.riktning = 0")
    sid = S("S.volymer.find(v => v.primitiv && v.primitiv.typ === 'sfar').id")
    S(f"(S.visa.koordlista = true, S.vald = '{sid}', t.rita(), 1)")
    nr = pg.evaluate("Situationsplan.numreradeHorn(TERRANG_TEST.planvy._test.S.volymer).filter(h => h.mitt).length")
    alla = pg.evaluate("Situationsplan.numreradeHorn(TERRANG_TEST.planvy._test.S.volymer).length")
    grepp = pg.locator('.pv-grepp').count()
    print('3) sfären: mitten', nr, 'av', alla, 'nummer, grepp', grepp)
    assert nr == 1 and alla == 1 and grepp == 0

    # 4. två kroppar i vinkel med olika golv: valet Hel och en gemensam text också när en är markerad
    def skarm(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    def rekt(e, n, b_, d):
        pg.click('[data-verktyg=rekt]')
        pg.fill('.planvy-kommando', f'{e};{n}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(80)
        sx, sy = skarm(e + b_, n + d); pg.mouse.move(sx, sy); pg.wait_for_timeout(80)
        pg.fill('.planvy-kommando', f'{b_}x{d}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(150)
    S("(S.vald = null, S.visa.koordlista = false, t.rita(), 1)")
    rekt(539790, 6427660, 10, 10)
    pg.fill('#planvy [data-f=golv]', '103,9'); pg.dispatch_event('#planvy [data-f=golv]', 'change'); pg.wait_for_timeout(100)
    rekt(539795, 6427665, 10, 10)
    pg.fill('#planvy [data-f=golv]', '105'); pg.dispatch_event('#planvy [data-f=golv]', 'change'); pg.wait_for_timeout(200)
    harHel = pg.locator('#planvy [data-f=nivaHel]').count()
    feta = pg.locator('.pv-etikett.pv-fet').count()
    print('4) Hel-valet:', harHel, '| feta texter med en markerad:', feta)
    assert harHel == 1
    pg.check('#planvy [data-f=nivaHel]'); pg.wait_for_timeout(200)
    hel = S("S.volymer.filter(v => v.nivaHel).length")
    S("(S.vy.cx = 539798, S.vy.cy = 6427668, S.vy.z = 14, t.rita(), 1)"); pg.wait_for_timeout(100)
    pg.screenshot(path=f'{UT}/r0172_plan_vald_{TEMA}.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    S("(S.vald = null, t.rita(), 1)")
    feta2 = pg.locator('.pv-etikett.pv-fet').count()
    print('   hela:', hel, '| feta texter utan markering:', feta2)
    assert hel == 1 and feta == feta2
    pg.screenshot(path=f'{UT}/r0172_plan_{TEMA}.png')

    # 5. en kropp i omgivningen ritas som ett befintligt hus
    S("(S.volymer[S.volymer.length - 1].roll = 'omgivning', t.rita(), 1)")
    omg = pg.locator('.pv-omghus').count()
    print('5) omgivningen som hus:', omg)
    assert omg == 1
    print('konsolfel:', fel)
    assert not fel
    print('rattelser_0172_test: godkänt')
    b.close()
