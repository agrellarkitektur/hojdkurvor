# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för en installation med visaSituationsplan: false i config.js (så var appen i 0.17.10). Sedan 0.17.11 är
det true; testet slår av det med testkroken.

    python3 test/server.py test/data . &
    python3 test/dold_situationsplan_test.py <utkatalog> [tema]

- Avstängt: Rita i plan har inga verktyg, val, mått eller menyer
  för situationsplanen (Entré, Ledare, Fastighet, avstånd till tomtgräns, koordinatlista, ram, PDF, DXF).
- Att rita, måttsätta byggnaden, flytta och fästa mot gränsen fungerar som förut.
- Entréer, ledare och val som redan finns ligger kvar i projektet och kommer tillbaka med flaggan på.
- I 3D-vyn står inget avstånd till fastighetsgränsen efter ett snäpp mot den.
- Under 04 Skiss finns inga val för situationsplanen, och ingen plan kommer med i underlaget.
"""
import sys, re, os
UT = sys.argv[1] if len(sys.argv) > 1 else 'test/ut'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
os.makedirs(UT, exist_ok=True)
from playwright.sync_api import sync_playwright
ROT = 'http://127.0.0.1:8765'
INIT = f"""window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}'; window.TERRANG_TEST={{}};
window.TERRANG_SITUATIONSPLAN = !!sessionStorage.getItem('prov-sitplan');
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); }} catch (e) {{}}
delete window.showSaveFilePicker;"""
T = 'TERRANG_TEST.planvy._test'

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = browser.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    pg = ctx.new_page(); fel = []
    pg.on('pageerror', lambda e: fel.append(str(e))); pg.on('dialog', lambda d: d.accept())
    ctx.add_init_script(INIT)
    ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim|kumi|private\.coffee).*'), lambda r: r.abort())
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    assert pg.evaluate('TERRANG_KONFIG.visaSituationsplan') is True and not pg.evaluate('window.TERRANG_SITUATIONSPLAN')
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539740, xmax=539940, ymin=6427640, ymax=6427760).items():
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(400)
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')
    for v in ('byggnader', 'byggnadshojd', 'fastigheter'): pg.check(f'input[name=tillval][value={v}]')
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.click('#skapa'); pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000)

    def oppna():
        pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(500)
    sk = lambda x, y: pg.evaluate(f"(() => {{ const s = {T}.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()")
    verktyg = lambda: [b.get_attribute('data-verktyg') for b in pg.locator('#planvy [data-verktyg]').all()]
    FORBJUDET = re.compile(r'situationsplan|tomtgräns|entré|ledare|koordinatlista|ritningens ram|ritningshuvud|ritningsnummer|på ritningen|bygglov', re.I)
    def text_ok(var):
        t = pg.evaluate("[document.getElementById('planvy').innerText, ...[...document.querySelectorAll('#planvy [title]')].map(e => e.title)].join('\\n')")
        m = FORBJUDET.search(t)
        assert not m, (var, m and t[max(0, m.start() - 60):m.end() + 40])

    # 1. planvyn utan markering
    oppna()
    print('1) verktyg:', verktyg())
    assert not {'entre', 'ledare', 'fast'} & set(verktyg()) and {'valj', 'rekt', 'flytta', 'rotera', 'trad'} <= set(verktyg())
    val = [e.get_attribute('data-visa') for e in pg.locator('#planvy [data-visa]').all()]
    print('   val under Visa:', val)
    assert 'matt' in val and not {'grans', 'koord', 'koordlista', 'kryss', 'entre', 'ram'} & set(val)
    text_ok('utan markering')
    # kortkommandona för de dolda verktygen gör ingenting
    for t in 'etf':
        pg.keyboard.press(t); pg.wait_for_timeout(50)
        assert pg.evaluate(f"{T}.S.verktyg") == 'valj', t

    # 2. rita, yttermått men inget mått till gränsen, menyerna, snäpp mot gränsens hörn (539 840, 6 427 740)
    pg.keyboard.press('r'); q = sk(539815, 6427680); pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(150)
    q = sk(539817, 6427682); pg.mouse.move(*q); pg.fill('.planvy-kommando', '12x8'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(200)
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape')
    text_ok('vald byggnad')
    pg.evaluate(f"{T}.zooma(539822, 6427690, 12)"); pg.wait_for_timeout(200)
    matt = pg.evaluate("new Set([...document.querySelectorAll('#planvy [data-matt]')].map(e => e.dataset.matt)).size"); print('2) mått på byggnaden:', matt)
    f = pg.evaluate(f"{T}.S.volymer[0].fotavtryck")
    assert matt == 2, 'två yttermått, inga mått till gränsen'
    pg.screenshot(path=f'{UT}/dold_vald_{TEMA}.png')
    q = sk(*f[0]); pg.mouse.click(*q); pg.wait_for_timeout(200); meny = pg.inner_text('#planvy .planvy-smart'); assert 'Flytta härifrån' in meny; text_ok('hörnets meny'); pg.keyboard.press('Escape')
    q = sk((f[0][0] + f[1][0]) / 2, (f[0][1] + f[1][1]) / 2); pg.mouse.click(*q); pg.wait_for_timeout(200); assert 'Vrid mot linje' in pg.inner_text('#planvy .planvy-smart'); text_ok('sidans meny'); pg.keyboard.press('Escape')
    pg.evaluate(f"{T}.valj({T}.S.volymer[0].id); {T}.zooma(539830, 6427710, 9)"); pg.wait_for_timeout(150)
    f0 = pg.evaluate(f"{T}.S.volymer[0].fotavtryck[2]")
    pg.keyboard.press('m'); q = sk(*f0); pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(100)
    q = sk(539839.75, 6427739.8); pg.mouse.move(*q, steps=3); pg.mouse.click(*q); pg.wait_for_timeout(200)
    f1 = pg.evaluate(f"{T}.S.volymer[0].fotavtryck[2]"); print('   hörnet mot gränsens hörn:', f1)
    assert abs(f1[0] - 539840) < 0.002 and abs(f1[1] - 6427740) < 0.002, 'den egna byggnaden fäster mot gränsen'
    pg.keyboard.press('Escape'); pg.evaluate(f"{T}.valj(null)"); pg.wait_for_timeout(150)
    pg.screenshot(path=f'{UT}/dold_plan_{TEMA}.png')
    pg.click('[data-pv=stang]'); pg.wait_for_timeout(300)

    # 3. 3D-vyn: inget avstånd till fastighetsgränsen, men till ett hus
    pg.click('#visa-3d'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    v3 = 'TERRANG_TEST.vy3d'
    if pg.get_attribute('#vy3d-modellera', 'aria-pressed') != 'true': pg.click('#vy3d-modellera'); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block', b: 6, d: 5 }}, {{ x: 539830, y: 6427700 }})"); pg.wait_for_timeout(200)
    k = pg.evaluate(f"{v3}.vald()")
    pg.evaluate(f"{v3}.dra('{k['id']}', {539837 - 0.3 - k['primitiv']['x']}, 0)"); pg.wait_for_timeout(200)
    x = pg.evaluate(f"{v3}.volymer().find(v => v.id === '{k['id']}').primitiv.x")
    print('3) 3D, mitten efter draget:', x, 'avståndsfältet synligt:', pg.is_visible('#vald-snapp'))
    assert abs(x - 539837) < 0.01 and not pg.is_visible('#vald-snapp')
    pg.evaluate(f"{v3}.taBortVald()"); pg.click('#vy3d-stang'); pg.wait_for_timeout(300)

    # 4. entréer, ledare och val i projektet ligger kvar: på med flaggan, av igen, på igen
    def ladda(pa):
        pg.wait_for_timeout(1500)
        pg.evaluate("sessionStorage.setItem('prov-sitplan', '1')" if pa else "sessionStorage.removeItem('prov-sitplan')")
        pg.reload(); pg.wait_for_timeout(2500); oppna()
    ladda(True)
    assert {'entre', 'ledare', 'fast'} <= set(verktyg())  and pg.locator('#planvy [data-visa=grans]').count() == 1, 'allt finns med flaggan på'
    pg.check('#planvy [data-visa=koordlista]')
    pg.evaluate(f"{T}.zooma(539832, 6427730, 12)"); pg.wait_for_timeout(150)
    f = pg.evaluate(f"{T}.S.volymer[0].fotavtryck")
    pg.keyboard.press('e'); q = sk((f[0][0] + f[1][0]) / 2, (f[0][1] + f[1][1]) / 2); pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(200)
    pg.keyboard.press('Escape'); pg.keyboard.press('t')
    for q in (sk(539825, 6427725), sk(539820, 6427720)): pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(150)
    pg.fill('.planvy-textin', 'Infart'); pg.press('.planvy-textin', 'Enter'); pg.wait_for_timeout(200)
    las = lambda: pg.evaluate(f"({{ entre: ({T}.S.volymer[0].entre || []).length, ledare: {T}.S.ledare.length, pil: document.querySelectorAll('#planvy .pv-entre').length, led: document.querySelectorAll('#planvy .pv-ledartext').length, nr: document.querySelectorAll('#planvy .pv-koordnr').length }})")
    a = las(); print('4) med flaggan:', a); assert a['entre'] == 1 and a['ledare'] == 1 and a['pil'] == 1 and a['led'] == 1 and a['nr'] == 4
    pg.click('[data-pv=stang]'); ladda(False)
    b = las(); print('   utan flaggan:', b); assert b['entre'] == 1 and b['ledare'] == 1 and not b['pil'] and not b['led'] and not b['nr']
    text_ok('projekt med entré och ledare')
    pg.click('[data-pv=matt]'); pg.click('[data-pv=matt]')   # sparar valen under Visa
    pg.click('[data-pv=stang]'); ladda(True)
    c = las(); print('   med flaggan igen:', c); assert c == a, 'inget gick förlorat'
    pg.evaluate("sessionStorage.removeItem('prov-sitplan')")

    # 5. inga val under 04 Skiss och ingen plan i filerna
    pg.click('[data-pv=stang]'); ladda(False); pg.click('[data-pv=stang]'); pg.click('#flik-skiss')
    assert not pg.is_visible('#g-situationsplan')
    pg.click('#skapa'); pg.wait_for_timeout(300)
    pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000)
    assert 'Situationsplan' not in pg.text_content('#sammanfattning'); print('5) ingen plan i underlaget')
    print('konsolfel:', fel); assert not fel
    print('dold_situationsplan_test: godkänt')
    browser.close()
