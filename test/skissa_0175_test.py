# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.5, resten av Skissa i 3D: samma palett i 3D-vyn och planvyn (HG), smartmenyn i 3D-vyn
(HF: hörn, sida och kropp, flytta och vrida med inskrivna värden), mur, skiva, polygon och pelare, Vrid i tre klick,
punkterna i muren som handtag, och att mur och pelare inte räknas i BYA.

    python3 test/server.py test/data . &
    python3 test/skissa_0175_test.py <utkatalog> [tema]
"""
import sys, re, os, math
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
    vol = lambda: pg.evaluate(f'{v3}.volymer()')
    skarm = lambda x, y, z: pg.evaluate(f'{v3}.skarmpunkt({x}, {y}, {z})')
    pg.click('#vy3d-modellera'); pg.wait_for_timeout(300)
    pg.click('#vy3d-toppvy'); pg.wait_for_timeout(300)
    pg.evaluate(f"{v3}.tittaPa(539840, 6427700, 120)"); pg.wait_for_timeout(300)

    # 1. paletten: åtta basformer, nio tak och verktygen med Vrid, samma som i planvyn
    bas3 = pg.evaluate("[...document.querySelectorAll('#vy3d-modell [data-bas]')].map(b => b.dataset.bas)")
    verk3 = pg.evaluate("[...document.querySelectorAll('#vy3d-modell [data-verktyg]')].map(b => b.dataset.verktyg)")
    print('1) basformer:', bas3, '| verktyg:', verk3)
    assert bas3 == ['block', 'cylinder', 'manghorn', 'sfar', 'polygon', 'mur', 'pelare', 'yta']
    assert 'vrid' in verk3 and pg.evaluate("document.querySelectorAll('#vy3d-takpalett [data-tak]').length") == 9

    # 2. ett block mitt i, med smartmenyn på ett hörn: flytta @2;0
    X, Y = 539840, 6427700
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block' }}, {{ x: {X}, y: {Y} }})"); pg.wait_for_timeout(300)
    a = vald(); fot = a['fotavtryck']
    hand = pg.evaluate("[...document.querySelectorAll('.vy3d-handtag.horn')].map(h => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, !h.hidden]; })")
    hv = [h for h in hand if h[2]][0]
    pg.mouse.click(hv[0], hv[1]); pg.wait_for_timeout(250)
    meny = pg.locator('#vy3d-yta .planvy-smart')
    assert meny.is_visible(), 'smartmenyn för hörnet'
    titel = pg.inner_text('#vy3d-yta .planvy-smart .pv-sm-rubrik'); print('2) meny:', titel, '|', pg.inner_text('#vy3d-yta .planvy-smart .pv-sm-knappar'))
    assert titel.startswith('Hörn')
    pg.fill('#vy3d-yta .planvy-smart [data-m3=flytta]', '@2;0'); pg.press('#vy3d-yta .planvy-smart [data-m3=flytta]', 'Enter'); pg.wait_for_timeout(300)
    b2 = vald(); print('   flyttad:', a['primitiv']['x'], '→', b2['primitiv']['x'])
    assert abs(b2['primitiv']['x'] - a['primitiv']['x'] - 2) < 1e-6 and abs(b2['primitiv']['y'] - a['primitiv']['y']) < 1e-6
    assert not meny.is_visible()
    pg.screenshot(path=f'{UT}/0175_hornmeny_{TEMA}.png')

    # 3. smartmenyn på kroppen: vrid 30° moturs kring mitten
    m = skarm(b2['primitiv']['x'] + 1, b2['primitiv']['y'] + 1, b2['golv'] + b2['takfot'])
    pg.mouse.click(m['x'], m['y']); pg.wait_for_timeout(250)
    assert meny.is_visible() and 'Lås form' in pg.inner_text('#vy3d-yta .planvy-smart')
    pg.screenshot(path=f'{UT}/0175_kroppmeny_{TEMA}.png')
    pg.fill('#vy3d-yta .planvy-smart [data-m3=vrid]', '30'); pg.press('#vy3d-yta .planvy-smart [data-m3=vrid]', 'Enter'); pg.wait_for_timeout(300)
    b3 = vald(); print('3) vridning:', b3['primitiv']['vrid'])
    assert abs(b3['primitiv']['vrid'] - 30) < 1e-6

    # 4. Vrid i tre klick: R, vridpunkt i ett hörn, referens längs sidan, mål 45° bort (fäster)
    c0 = b3['fotavtryck'][0]; c1 = b3['fotavtryck'][1]
    ang = math.atan2(c1[1] - c0[1], c1[0] - c0[0]); tgt = ang + math.radians(44)
    pg.keyboard.press('r'); pg.wait_for_timeout(150)
    assert pg.evaluate(f'{v3}.pagar()') == 'vrider'
    for q in (c0, c1, [c0[0] + 8 * math.cos(tgt), c0[1] + 8 * math.sin(tgt)]):
        s = skarm(q[0], q[1], b3['golv']); pg.mouse.move(s['x'], s['y'], steps=3); pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(200)
    b4 = vald(); print('4) vridning i tre klick:', b3['primitiv']['vrid'], '→', b4['primitiv']['vrid'], '| hörnet', c0, b4['fotavtryck'][0])
    assert abs((b4['primitiv']['vrid'] - b3['primitiv']['vrid']) % 360 - 45) < 0.01, '45°-steget'
    assert math.hypot(b4['fotavtryck'][0][0] - c0[0], b4['fotavtryck'][0][1] - c0[1]) < 0.02, 'vridpunkten står still'
    assert pg.evaluate(f'{v3}.pagar()') is None

    # 5. muren: tre klick och Enter, med en inskriven längd
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.click('#vy3d-modell [data-bas=mur]'); pg.wait_for_timeout(200)
    assert pg.evaluate(f'{v3}.pagar()') == 'ritar'
    pts = [(X - 40, Y - 30), (X - 20, Y - 30)]
    for q in pts:
        s = skarm(q[0], q[1], 0); pg.mouse.move(s['x'], s['y'], steps=3); pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(200)
    s = skarm(X - 20, Y - 15, 0); pg.mouse.move(s['x'], s['y'], steps=3); pg.wait_for_timeout(100)
    pg.keyboard.type('12'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
    lapp = pg.evaluate("[...document.querySelectorAll('.vy3d-mattlapp')].filter(l => !l.hidden).map(l => l.textContent)")
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    mur = [v for v in vol() if v['primitiv'].get('typ') == 'mur']
    print('5) mur:', len(mur), mur and mur[0]['primitiv']['pts'], '|', lapp)
    assert len(mur) == 1 and len(mur[0]['primitiv']['pts']) == 3
    p3 = mur[0]['primitiv']; tredje = [p3['x'] + p3['pts'][2][0], p3['y'] + p3['pts'][2][1]]
    assert abs(math.hypot(tredje[0] - (X - 20), tredje[1] - (Y - 30)) - 12) < 0.02, 'inskriven längd 12 m'
    assert abs(tredje[0] - (X - 20)) < 0.02, 'vinkelrätt (45°-steget)'
    assert pg.is_visible('#vald-tjocklek') and pg.input_value('#vald-tjocklek') == '0,2'
    pg.fill('#vald-tjocklek', '0,3'); pg.dispatch_event('#vald-tjocklek', 'change'); pg.wait_for_timeout(200)
    assert abs(vald()['primitiv']['tjocklek'] - 0.3) < 1e-6
    # punkterna är handtag
    npt = pg.evaluate("[...document.querySelectorAll('.vy3d-handtag.horn')].filter(h => !h.hidden).length")
    print('   punkthandtag:', npt); assert npt == 3
    pg.screenshot(path=f'{UT}/0175_mur_{TEMA}.png')

    # 6. skiva, polygon och pelare; mur och pelare räknas inte i BYA
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'yta', pts: [[{X + 30}, {Y - 30}], [{X + 40}, {Y - 30}], [{X + 40}, {Y - 22}], [{X + 30}, {Y - 22}]] }})"); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'polygon', pts: [[{X - 40}, {Y + 20}], [{X - 28}, {Y + 20}], [{X - 28}, {Y + 30}], [{X - 34}, {Y + 34}], [{X - 40}, {Y + 30}]] }})"); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'pelare' }}, {{ x: {X + 30}, y: {Y + 25} }})"); pg.wait_for_timeout(300)
    pel = vald(); print('6) pelare:', pel['slag'], pel['primitiv']['typ'], pel['primitiv']['b'], '| panel:', pg.inner_text('#vald-typ'))
    assert pel['slag'] == 'pelare' and 'Pelare' in pg.inner_text('#vald-typ')
    typer = sorted((v['primitiv']['typ'], v.get('slag', '')) for v in vol()); print('   typer:', typer)
    bya = pg.evaluate("Kropp.bta(TERRANG_TEST.vy3d.volymer()).bya"); blk = pg.evaluate("Kropp.bta(TERRANG_TEST.vy3d.volymer().filter(v => v.primitiv.typ === 'block' || v.primitiv.typ === 'polygon')).bya")
    print('   BYA:', bya, 'block och polygon:', blk); assert abs(bya - blk) < 0.01
    pg.screenshot(path=f'{UT}/0175_former_{TEMA}.png')

    # 7. planvyn: samma palett, en sfär och en cylinder med ett klick, diametern i smartmenyn
    pg.click('#vy3d-plan'); pg.wait_for_timeout(800)
    assert pg.is_visible('#planvy')
    basP = pg.evaluate("[...document.querySelectorAll('#planvy .pv-palett [data-bas]')].map(b => b.dataset.bas)")
    print('7) planvyns palett:', basP); assert basP == bas3
    ikon = pg.evaluate("[document.querySelector('#planvy .pv-palett [data-bas=sfar] svg').innerHTML, document.querySelector('#vy3d-modell [data-bas=sfar] svg').innerHTML]")
    assert ikon[0] == ikon[1], 'samma ikon'
    def pv(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    kroppar = lambda: pg.evaluate("TERRANG_TEST.planvy.volymer()")
    n0 = len(kroppar())
    pg.click('#planvy .pv-palett [data-bas=sfar]'); pg.wait_for_timeout(100)
    q = pv(X + 50, Y + 40); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(250)
    pg.click('#planvy .pv-palett [data-bas=cylinder]'); pg.wait_for_timeout(100)
    pg.fill('.planvy-kommando', f'{X + 60};{Y + 40}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(250)
    nya = kroppar()[n0:]
    print('   nya i planvyn:', [(v['primitiv']['typ'], v['primitiv']['x'], v['primitiv']['y']) for v in nya])
    assert [v['primitiv']['typ'] for v in nya] == ['sfar', 'cylinder']
    assert abs(nya[1]['primitiv']['x'] - (X + 60)) < 1e-6
    # smartmenyn på cylindern: diametern
    q = pv(X + 60, Y + 40); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(250)
    assert pg.locator('#planvy .planvy-smart [data-kf=b]').count() == 1
    pg.fill('#planvy .planvy-smart [data-kf=b]', '5'); pg.press('#planvy .planvy-smart [data-kf=b]', 'Enter'); pg.wait_for_timeout(250)
    cyl = [v for v in kroppar() if v['id'] == nya[1]['id']][0]; print('   diameter:', cyl['primitiv']['b'])
    assert abs(cyl['primitiv']['b'] - 5) < 1e-6
    # en mur i planvyn: två punkter och Enter
    pg.click('#planvy .pv-palett [data-bas=mur]'); pg.wait_for_timeout(100)
    for e_, n_ in ((X + 45, Y + 50), (X + 65, Y + 50)):
        pg.fill('.planvy-kommando', f'{e_};{n_}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(80)
    pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(250)
    murP = [v for v in kroppar() if v['primitiv']['typ'] == 'mur']; print('   murar:', len(murP))
    assert len(murP) == 2
    pg.screenshot(path=f'{UT}/0175_planvy_{TEMA}.png')

    print('konsolfel:', fel)
    assert not fel
    print('skissa_0175_test: godkänt')
    b.close()
