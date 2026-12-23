# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.7: biblioteket med användarskapade omgivningsbyggnader (CÅ, CT–CV) och svaren på testet
av 0.17.6 (IC, ID, IE, IF, II, sockeln och den flyttbara smartmenyn).

    python3 test/server.py test/data . &
    python3 test/bibliotek_0177_test.py <utkatalog> [tema]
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
    browser = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = browser.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    pg = ctx.new_page()
    fel = []
    pg.on('pageerror', lambda e: fel.append(str(e)))
    ctx.add_init_script(INIT)
    ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim|kumi|private\.coffee).*'), lambda r: r.abort())
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    # testserverns bibliotek töms, så att testet börjar utan modeller
    pg.evaluate("fetch('bibliotek.php?atgard=tom', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bibliotek-Nyckel': 'bibl-test' }, body: '{}' })"); pg.wait_for_timeout(200)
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
    for v in ('byggnader', 'byggnadshojd', 'fastigheter', 'laser'):
        loc = pg.locator(f'input[name=tillval][value={v}]')
        if loc.is_enabled(): loc.check()
    print('0) omgivning:', pg.is_visible('#omgivning-lage'), pg.input_value('#omgivning-lage'))
    assert pg.is_visible('#omgivning-lage') and pg.input_value('#omgivning-lage') == 'standard'
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.on('dialog', lambda d: d.accept())
    skapa = lambda: (pg.click('#skapa'), pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000))
    skapa()
    st = pg.evaluate("TERRANG_TEST.bibliotek()")
    print('1) biblioteket efter Skapa:', st['status'], len(st['traffar']), '|', pg.inner_text('#bibliotek-status'))
    assert st['status'] == 'klar' and not st['traffar']

    pg.click('#visa-3d'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    v3 = 'TERRANG_TEST.vy3d'
    vald = lambda: pg.evaluate(f'{v3}.vald()')
    vol = lambda: pg.evaluate(f'{v3}.volymer()')
    skarm = lambda x, y, z: pg.evaluate(f'{v3}.skarmpunkt({x}, {y}, {z})')
    # 2. Ersätt testhuset och dela det med biblioteket (med nyckeln)
    ids = pg.evaluate("TERRANG_TEST.husIds3d()")
    hid = [i for i in ids if i.startswith('befintlig-')][0]
    pg.evaluate(f"TERRANG_TEST.visaHus3d('{hid}')"); pg.wait_for_timeout(200)
    print('2) husets panel utan modeller, raden Modell dold:', pg.is_hidden('#hus-modell-rad'))
    assert pg.is_hidden('#hus-modell-rad')
    pg.click('#hus-ersatt'); pg.wait_for_timeout(500)
    egen = vald(); lmid = egen['kalla']
    print('   ersatt:', egen['primitiv']['typ'], egen['roll'], lmid)
    assert egen['roll'] == 'omgivning' and lmid
    assert pg.is_visible('#vald-dela')
    pg.click('#vald-dela'); pg.wait_for_timeout(200)
    assert pg.is_visible('#bibl-dialog')
    pg.fill('#bibl-namn', 'Testhuset'); pg.fill('#bibl-av', 'Provaren'); pg.fill('#bibl-nyckel', 'fel-nyckel')
    pg.screenshot(path=f'{UT}/0177_bibliotek_dela_{TEMA}.png')
    pg.click('#bibl-skicka'); pg.wait_for_timeout(600)
    print('   fel nyckel:', pg.inner_text('#bibl-status')); assert 'nyckel' in pg.inner_text('#bibl-status').lower()
    pg.fill('#bibl-nyckel', 'bibl-test'); pg.click('#bibl-skicka')
    pg.wait_for_function("TERRANG_TEST.bibliotek().traffar.length > 0", timeout=20000)
    st = pg.evaluate("TERRANG_TEST.bibliotek()")
    t = st['traffar'][0]
    print('   i biblioteket:', t['modell']['namn'], t['modell']['version'], t['metod'], t['hus'])
    # sedan 0.17.10 utan kontrollsumma: matchningen på överlapp
    assert t['metod'] == 'overlapp' and t['hus'] == [lmid] and t['modell']['av'] == 'Provaren'
    pg.wait_for_timeout(1500)
    pg.wait_for_function("window.TERRANG_TEST.vy3d && !document.getElementById('bibl-dialog').open", timeout=30000); pg.wait_for_timeout(600)

    # 3. ta bort den egna kroppen: huset har nu ett alternativ, lappen syns och modellen går att välja per hus
    v = [x for x in vol() if x.get('kalla') == lmid][0]
    pg.click('#vy3d-modellera'); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.vald('{v['id']}')"); pg.evaluate(f"{v3}.taBortVald()"); pg.wait_for_timeout(600)
    pg.click('#vy3d-stang'); pg.wait_for_timeout(300)
    pg.click('#visa-3d'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    lappar = pg.locator('#vy3d-yta .vy3d-alternativ').count()
    print('3) lappar över hus med modeller:', lappar); assert lappar == 1
    pg.evaluate(f"TERRANG_TEST.visaHus3d('{hid}')"); pg.wait_for_timeout(200)
    alt = pg.evaluate("[...document.querySelectorAll('#hus-modell option')].map(o => o.textContent)")
    print('   modellerna för huset:', alt); assert len(alt) == 2 and 'Testhuset' in alt[1]
    pg.select_option('#hus-modell', index=1)
    pg.wait_for_function("TERRANG_TEST.vy3d && TERRANG_TEST.vy3d.volymer().some(v => v.bibl)", timeout=60000); pg.wait_for_timeout(500)
    b = [x for x in pg.evaluate(f'{v3}.volymer()') if x.get('bibl')]
    print('   modellen i skissen:', b[0]['bibl']['namn'], b[0]['kalla'], b[0]['roll'])
    assert b[0]['kalla'] == lmid and b[0]['roll'] == 'omgivning'
    pg.click('#vy3d-modellera'); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.vald('{b[0]['id']}')"); pg.wait_for_timeout(200)
    txt = pg.inner_text('#vald-bibltext'); print('   rutan:', txt)
    assert 'Testhuset' in txt and 'Provaren' in txt and 'CC BY 4.0' in txt
    pg.screenshot(path=f'{UT}/0177_bibliotek_vald_{TEMA}.png')
    # Standardhus i stället: modellen försvinner, valet sparas för huset
    pg.click('#vald-biblstandard'); pg.wait_for_timeout(1500)
    pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000)
    assert not any(x.get('bibl') for x in pg.evaluate(f'{v3}.volymer()'))
    om = pg.evaluate("TERRANG_TEST.omgivning()"); print('   valet:', om); assert om['val'][lmid] == 'standard'

    # 5. Vrid mot linje mot ett hus från Lantmäteriet (IF): A, en sida på kroppen, sedan husets vägg
    hus = pg.evaluate("TERRANG_TEST.senaste().byggnader.filter(b => b.hojd != null).map(b => ({ f: b.fotavtryck, mark: b.mark, h: b.hojd }))")[0]
    f = hus['f']; a0, a1 = f[0], f[1]
    husvinkel = math.degrees(math.atan2(a1[1] - a0[1], a1[0] - a0[0]))
    hc = [sum(q[0] for q in f) / len(f), sum(q[1] for q in f) / len(f)]
    if pg.get_attribute('#vy3d-modellera', 'aria-pressed') != 'true': pg.click('#vy3d-modellera'); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.tittaPa({hc[0]}, {hc[1]}, 90)"); pg.wait_for_timeout(300)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block', vrid: 23 }}, {{ x: {hc[0] + 25}, y: {hc[1] + 2} }})"); pg.wait_for_timeout(300)
    k = vald(); fk = k['fotavtryck']
    pg.keyboard.press('a'); pg.wait_for_timeout(150)
    m0 = [(fk[0][0] + fk[1][0]) / 2, (fk[0][1] + fk[1][1]) / 2]
    s0 = skarm(m0[0], m0[1], k['golv'] + k['takfot'])
    pg.mouse.move(s0['x'], s0['y'], steps=3); pg.mouse.click(s0['x'], s0['y']); pg.wait_for_timeout(200)
    # husets vägg mitt på sidan, halvvägs upp (förut ingen träff: kanten provades bara vid marken)
    mh = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2]
    s1 = skarm(mh[0], mh[1], hus['mark'] + hus['h'] * 0.6)
    pg.mouse.move(s1['x'], s1['y'], steps=3); pg.mouse.click(s1['x'], s1['y']); pg.wait_for_timeout(300)
    k2 = [x for x in vol() if x['id'] == k['id']][0]
    g = k2['primitiv']['vrid']
    rest = ((g - husvinkel) % 90 + 90) % 90
    print('5) vrid mot husets vägg:', 23, '→', round(g, 2), '| huset', round(husvinkel, 2), '| hjälp:', pg.inner_text('#vy3d-hjalp')[:80])
    assert min(rest, 90 - rest) < 0.05, 'parallell med huset'
    # sockeln (0.17.7): tom = ner till marken, 0,5 m manuellt
    pg.fill('#vald-sockel', '0,5'); pg.dispatch_event('#vald-sockel', 'change'); pg.wait_for_timeout(200)
    print('   sockel:', vald().get('sockel')); assert abs(vald().get('sockel') - 0.5) < 1e-9
    pg.fill('#vald-sockel', ''); pg.dispatch_event('#vald-sockel', 'change'); pg.wait_for_timeout(200)
    assert vald().get('sockel') is None
    # smartmenyn går att flytta i rubriken
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{k['id']}' }})"); pg.wait_for_timeout(200)
    r0 = pg.locator('#vy3d-yta .planvy-smart').bounding_box(); rb = pg.locator('#vy3d-yta .planvy-smart .pv-sm-rubrik').bounding_box()
    pg.mouse.move(rb['x'] + 30, rb['y'] + 5); pg.mouse.down(); pg.mouse.move(rb['x'] - 70, rb['y'] + 85, steps=5); pg.mouse.up()
    r1 = pg.locator('#vy3d-yta .planvy-smart').bounding_box()
    print('   smartmenyn flyttad:', round(r1['x'] - r0['x']), round(r1['y'] - r0['y'])); assert abs(r1['x'] - r0['x'] + 100) < 3 and abs(r1['y'] - r0['y'] - 80) < 3
    pg.keyboard.press('Escape')
    # muren: dubbelklick på sista punkten avslutar den öppen (IE), och Rak per sträcka
    pg.evaluate(f"{v3}.tittaPa({hc[0] + 40}, {hc[1] - 25}, 60)"); pg.wait_for_timeout(300)
    pg.click('#vy3d-modell [data-bas=mur]'); pg.wait_for_timeout(150)
    for i, (dx, dy) in enumerate([(30, -30), (40, -30), (45, -22)]):
        s2 = skarm(hc[0] + dx, hc[1] + dy, pg.evaluate(f"{v3}.markhojd({hc[0] + dx}, {hc[1] + dy})"))
        pg.mouse.move(s2['x'], s2['y'], steps=2)
        if i < 2: pg.mouse.click(s2['x'], s2['y'])
        else: pg.mouse.dblclick(s2['x'], s2['y'])
        pg.wait_for_timeout(150)
    mur = vald()
    print('   muren:', mur and mur['primitiv']['typ'], mur and len(mur['primitiv']['pts']), mur and mur['primitiv'].get('sluten'))
    assert mur and mur['primitiv']['typ'] == 'mur' and len(mur['primitiv']['pts']) == 3 and not mur['primitiv'].get('sluten')
    pg.select_option('#vald-topp', 'segment'); pg.wait_for_timeout(200)
    print('   överkant:', vald()['primitiv']['topp']); assert vald()['primitiv']['topp'] == 'segment'
    pg.screenshot(path=f'{UT}/0177_mur_vrid_{TEMA}.png')

    # 4. projektets val: användarskapade där de finns (valet för huset går före; tas bort så gäller projektet)
    pg.evaluate(f"(() => {{ const o = TERRANG_TEST.omgivning(); delete o.val['{lmid}']; }})()")
    pg.click('#vy3d-stang'); pg.wait_for_timeout(300)
    pg.click('#flik-underlag'); pg.select_option('#omgivning-lage', 'anvandarskapad'); pg.wait_for_timeout(800)
    print('4) användarskapade:', pg.inner_text('#bibliotek-status'))
    assert 'används' in pg.inner_text('#bibliotek-status')
    skapa()
    s = pg.evaluate("(() => { const s = TERRANG_TEST.senaste(); return { vol: s.volymer.filter(v => v.bibl).length, hus: s.byggnader.map(b => String(b.id)), ers: (s.byggnaderErsatta || []).map(b => String(b.id)) }; })()")
    print('   efter Skapa:', s); assert s['vol'] >= 1 and lmid not in s['hus'] and lmid in s['ers']

    # 6. planvyn: Kopiera härifrån fäster mot originalet (IC), drag med spöke och snäpp mot ursprunget (ID),
    #    Shift i orange, dubbelklick avslutar muren (IE)
    pg.click('#visa-3d'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(600)
    pg.click('#vy3d-plan'); pg.wait_for_timeout(800)
    def pv(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    kroppar = lambda: pg.evaluate("TERRANG_TEST.planvy.volymer()")
    blk = [v for v in kroppar() if v['primitiv'] and v['primitiv'].get('typ') == 'block' and not v.get('bibl') and not v.get('kalla')][0]
    F = blk['fotavtryck']; c0 = [sum(q[0] for q in F) / 4, sum(q[1] for q in F) / 4]
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({c0[0]}, {c0[1]}, 14)"); pg.evaluate(f"TERRANG_TEST.planvy._test.valj('{blk['id']}')"); pg.wait_for_timeout(200)
    bb = pg.locator('#planvy [data-grepp="0"]').bounding_box(); pg.mouse.click(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); pg.wait_for_timeout(300)
    n0 = len(kroppar())
    pg.click('#planvy .planvy-smart button:has-text("Kopiera härifrån")'); pg.wait_for_timeout(150)
    q = pv(F[1][0] + 0.15, F[1][1] + 0.1); pg.mouse.move(q[0], q[1], steps=3); pg.wait_for_timeout(100)
    traff = pg.evaluate("TERRANG_TEST.planvy._test.S.traff && TERRANG_TEST.planvy._test.S.traff.typ")
    pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(250)
    ny = [v for v in kroppar() if v['id'] not in [x['id'] for x in [blk]] and v['fotavtryck'] and abs(v['fotavtryck'][0][0] - F[1][0]) < 0.01 and abs(v['fotavtryck'][0][1] - F[1][1]) < 0.01]
    print('6) kopiera härifrån mot originalets hörn:', traff, len(kroppar()) - n0, bool(ny))
    assert traff == 'hörn' and len(kroppar()) == n0 + 1 and ny, 'kopian med hörnet exakt på originalets hörn'
    # drag: det ursprungliga läget streckat medan man drar, och Shift låser riktningen i orange
    pg.evaluate(f"TERRANG_TEST.planvy._test.valj('{blk['id']}')"); pg.wait_for_timeout(150)
    p0 = pv(c0[0], c0[1]); pg.mouse.move(p0[0], p0[1]); pg.mouse.down(); pg.mouse.move(p0[0] + 40, p0[1] + 25, steps=6)
    spoke = pg.locator('#planvy .pv-ursprung').count()
    pg.keyboard.down('Shift'); pg.mouse.move(p0[0] + 80, p0[1] + 30, steps=4)
    orange = pg.locator('#planvy .pv-axellas').count()
    pg.screenshot(path=f'{UT}/0177_planvy_drag_{TEMA}.png')
    pg.mouse.up(); pg.keyboard.up('Shift'); pg.wait_for_timeout(200)
    print('   spöke under drag:', spoke, '| orange axel med Shift:', orange, '| efter:', pg.locator('#planvy .pv-ursprung').count())
    assert spoke >= 1 and orange == 1 and pg.locator('#planvy .pv-ursprung').count() == 0
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(200)
    # muren: dubbelklick på sista punkten avslutar den öppen
    pg.click('#planvy .pv-palett [data-bas=mur]'); pg.wait_for_timeout(150)
    n1 = len(kroppar())
    pts = [(c0[0] - 20, c0[1] - 20), (c0[0] - 10, c0[1] - 20), (c0[0] - 10, c0[1] - 12)]
    for i, (x, y) in enumerate(pts):
        q = pv(x, y); pg.mouse.move(q[0], q[1], steps=2)
        if i < 2: pg.mouse.click(q[0], q[1])
        else: pg.mouse.dblclick(q[0], q[1])
        pg.wait_for_timeout(150)
    mur = [v for v in kroppar() if v['primitiv'] and v['primitiv'].get('typ') == 'mur'][-1:]
    print('   muren i planvyn:', len(kroppar()) - n1, mur and len(mur[0]['primitiv']['pts']), mur and mur[0]['primitiv'].get('sluten'))
    assert len(kroppar()) == n1 + 1 and len(mur[0]['primitiv']['pts']) == 3 and not mur[0]['primitiv'].get('sluten')
    # 7. situationsplanen: källraden och licenstexterna i slipsen, som går hela vägen upp
    for vv in ('kurvor', 'vagar'):
        loc = pg.locator(f'#planvy input[data-visa={vv}]')
        if loc.count() and not loc.is_checked(): loc.check(); pg.wait_for_timeout(300)
    pg.evaluate("TERRANG_TEST.planvy._test.valj(null)"); pg.wait_for_timeout(300)
    with ctx.expect_page(timeout=120000) as nyflik:
        pg.click('[data-a=sp-pdf]')
    flik = nyflik.value
    flik.wait_for_selector('a[download]', timeout=120000)
    with flik.expect_download() as dl:
        flik.click('a[download]')
    pdf = open(dl.value.path(), 'rb').read()
    open(f'{UT}/0177_situationsplan_{TEMA}.pdf', 'wb').write(pdf)
    flik.close()
    import subprocess
    txt = subprocess.run(['pdftotext', '-layout', f'{UT}/0177_situationsplan_{TEMA}.pdf', '-'], capture_output=True, text=True).stdout
    print('7) situationsplanen:', len(pdf), '| källraden:', 'Höjdkurvors bibliotek' in txt, '| HMK:', 'HMK' in txt)
    assert pdf[:4] == b'%PDF' and 'Höjdkurvors bibliotek' in txt.replace('\n', ' ') and 'Testhuset' in txt
    pg.click('#planvy [data-pv=stang]'); pg.wait_for_timeout(300)

    pg.click('#flik-skiss') if pg.locator('#flik-skiss').count() else None
    #SLUT
    print('konsolfel:', fel)
    assert not fel
    print('bibliotek_0177_test: godkänt')
    browser.close()
