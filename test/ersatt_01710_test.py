# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.10, besked 2 (JL): Ersätt efter ögonmått och omgivningen utan snäpp mot Lantmäteriets hus
och gränser.

    python3 test/server.py test/data . &
    python3 test/ersatt_01710_test.py <utkatalog> [tema]

- Ersätt i planvyn och i 3D-vyn på ett inmätt, lite snett L-hus: två block som sitter ihop, med ett skal på sex räta hörn i
  halva meter och inget av husets hörn. Utan markering syns de som en byggnad.
- En kropp i projektet fäster mot huset och fastighetsgränsen när den dras, samma kropp som omgivning gör det inte. I
  båda vyerna.
- Vrid mot linje riktar inte omgivningen mot ett hus.
- Dela med andra stoppar en kropp som ligger på husets hörn, men släpper igenom den från Ersätt.
"""
import sys, re, os
UT = sys.argv[1] if len(sys.argv) > 1 else 'test/ut'
TEMA = sys.argv[2] if len(sys.argv) > 2 else 'ritning'
os.makedirs(UT, exist_ok=True)
from playwright.sync_api import sync_playwright
ROT = 'http://127.0.0.1:8765'
INIT = f"""window.TERRANG_DL_ROT='{ROT}'; window.TERRANG_STAC_BAS='{ROT}'; window.TERRANG_API_BAS='{ROT}'; window.TERRANG_TEST={{}};
try {{ localStorage.setItem('terrang-tema', '{TEMA}'); }} catch (e) {{}}
delete window.showSaveFilePicker;"""
# ett L-hus som i verkligheten: hörnen på centimetern och inte riktigt vinkelräta (huset i testdatan byts mot det)
L_HUS = [[539790.23, 6427694.18], [539809.91, 6427694.36], [539809.87, 6427700.71], [539798.12, 6427700.64], [539798.04, 6427707.93], [539790.16, 6427707.87]]

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    ctx = browser.new_context(viewport={'width': 1500, 'height': 950}, accept_downloads=True)
    pg = ctx.new_page(); fel = []
    pg.on('pageerror', lambda e: fel.append(str(e))); pg.on('dialog', lambda d: d.accept())
    ctx.add_init_script(INIT)
    ctx.route(re.compile(r'https://.*(openstreetmap|opentopomap|arcgis|nominatim|kumi|private\.coffee).*'), lambda r: r.abort())
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.evaluate("fetch('bibliotek.php?atgard=tom', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bibliotek-Nyckel': 'bibl-test' }, body: '{}' })")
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
    for v in ('byggnader', 'byggnadshojd', 'fastigheter'):
        loc = pg.locator(f'input[name=tillval][value={v}]')
        if loc.is_enabled(): loc.check()
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.click('#skapa'); pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000)
    hid = pg.evaluate(f"""() => {{ const s = TERRANG_TEST.senaste(), b = s.byggnaderAlla.find(x => x.hojd != null);
        for (const l of [s.byggnaderAlla, s.byggnader]) for (const x of l) if (x.id === b.id) x.fotavtryck = {L_HUS}; return String(b.id); }}""")

    # ett tak som i laserdatan: sadeltak på båda armarna (takfot +115, 35°), på ytmodellens rutnät
    pg.evaluate("""() => { const s = TERRANG_TEST.senaste(), b = s.byggnaderAlla.find(x => x.hojd != null), W = 45, H = 45, st = 0.5, x0 = 539789, y1 = 6427709, z = new Float32Array(W * H).fill(NaN), k = Math.tan(35 * Math.PI / 180);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = x0 + i * st, y = y1 - j * st;
          if (x >= 539790.2 && x <= 539809.9 && y >= 6427694.2 && y <= 6427700.7) z[j * W + i] = 115 + k * (3.25 - Math.abs(y - 6427697.45));
          if (x >= 539790.2 && x <= 539798.1 && y >= 6427694.2 && y <= 6427707.9) z[j * W + i] = Math.max(z[j * W + i] || 0, y < 6427697.45 ? 0 : 115 + k * (3.95 - Math.abs(x - 539794.15))); }
        for (const l of [s.byggnaderAlla, s.byggnader]) for (const x of l) if (x.id === b.id) { x.tak = { W, H, s: st, x0, y1, z }; window.TAKPROV = { mark: x.mark }; } }""")

    volymer = lambda: pg.evaluate("TERRANG_TEST.byggProjekt().inmatning.volymer")
    ingen = lambda f: all(min(abs(q[0] - p[0]) + abs(q[1] - p[1]) for q in L_HUS) > 0.02 for p in f)

    # 1. planvyn: Ersätt i omgivningen
    pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(500)
    T = 'TERRANG_TEST.planvy._test'
    sk = lambda x, y: pg.evaluate(f"(() => {{ const s = {T}.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()")
    pg.evaluate(f"{T}.zooma(539800, 6427700, 14)"); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{UT}/01710_ersatt_fore_{TEMA}.png')
    q = sk(539794, 6427698); pg.mouse.click(*q); pg.wait_for_timeout(300)
    pg.click('#planvy .planvy-smart button:has-text("Ersätt i omgivningen")'); pg.wait_for_timeout(300)
    tva = pg.evaluate(f"{T}.S.volymer.filter(v => v.kalla === '{hid}')")
    skal = pg.evaluate(f"Kropp.skal({T}.S.volymer).map(s => s.ringar)")
    f = skal[0][0]
    print('1) ersatt i planvyn:', [(v['primitiv']['typ'], v['primitiv']['b'], v['primitiv']['d'], v['primitiv']['tak'], v['takfot'], v['primitiv']['th']) for v in tva], 'skalet', len(f), 'hörn')
    assert len(tva) == 2 and all(v['roll'] == 'omgivning' and v['ogon'] is True and v['primitiv']['typ'] == 'block' and ingen(v['fotavtryck']) for v in tva)
    assert tva[0]['primitiv']['lankar'] == [tva[1]['id']] and tva[1]['primitiv']['lankar'] == [tva[0]['id']], 'de sitter ihop'
    assert len(skal) == 1 and len(skal[0]) == 1 and len(f) == 6 and ingen(f)
    for i in range(6):
        a, b = f[i], f[(i + 1) % 6]; l = ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5
        assert abs(l * 2 - round(l * 2)) < 0.01, ('halva meter', l)
    pg.screenshot(path=f'{UT}/01710_ersatt_efter_{TEMA}.png')
    pg.evaluate(f"{T}.valj(null)"); pg.wait_for_timeout(150)
    assert pg.locator('#planvy .pv-omghus').count() == 1, 'en kontur när ingen del är markerad'
    pg.screenshot(path=f'{UT}/01710_ersatt_skal_{TEMA}.png')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(200)
    assert not pg.evaluate(f"{T}.S.volymer.length")

    # 2. planvyn: dra ett hörn av en kropp till husets hörn; som projekt fäster den, som omgivning inte
    pg.keyboard.press('r'); q = sk(539815, 6427680); pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(150)
    q = sk(539817, 6427682); pg.mouse.move(*q); pg.fill('.planvy-kommando', '6x5'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(200)
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape')
    def flytta(till, avvik=(0.25, 0.2)):
        """Kroppens hörn nr 0 flyttas (M) till nära punkten; ger avståndet från hörnet till punkten."""
        pg.evaluate(f"(() => {{ const S = {T}.S; S.vald = S.volymer[0].id; }})()")
        f0 = pg.evaluate(f"{T}.S.volymer[0].fotavtryck[0]")
        pg.keyboard.press('m'); pg.wait_for_timeout(100)
        q = sk(*f0); pg.mouse.move(*q); pg.mouse.click(*q); pg.wait_for_timeout(100)
        q = sk(till[0] + avvik[0], till[1] + avvik[1]); pg.mouse.move(*q, steps=3); pg.mouse.click(*q); pg.wait_for_timeout(200)
        f1 = pg.evaluate(f"{T}.S.volymer[0].fotavtryck[0]")
        pg.keyboard.press('Escape')
        return ((f1[0] - till[0]) ** 2 + (f1[1] - till[1]) ** 2) ** 0.5
    pg.evaluate(f"{T}.zooma(539815, 6427705, 9)"); pg.wait_for_timeout(200)
    # fastigheten Staren 1:2 är 539 760–539 840, 6 427 660–6 427 740
    d = {}
    for roll in ('projekt', 'omgivning'):
        pg.evaluate(f"{T}.S.volymer[0].roll = '{roll}'")
        d[roll] = (flytta(L_HUS[1]), flytta([539840, 6427740], (-0.25, -0.2)))
        flytta([539820, 6427680])
    print('2) planvyn, avstånd till husets hörn och till gränsens hörn:', {k: [round(x, 2) for x in v] for k, v in d.items()})
    assert d['projekt'][0] < 0.002 and d['omgivning'][0] > 0.1, 'omgivningen fäster inte mot huset'
    assert d['projekt'][1] < 0.002 and d['omgivning'][1] > 0.1, 'bara projektet fäster mot gränsen'
    pg.evaluate(f"{T}.S.volymer.length = 0"); pg.click('[data-pv=stang]'); pg.wait_for_timeout(300)
    pg.evaluate("TERRANG_TEST.planvy = null")

    # 3. 3D-vyn: samma sak när kroppen dras
    pg.click('#visa-3d'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    v3 = 'TERRANG_TEST.vy3d'
    for x in pg.evaluate(f"{v3}.volymer().map(v => v.id)"):
        pg.evaluate(f"{v3}.vald('{x}')"); pg.evaluate(f"{v3}.taBortVald()")
    if pg.get_attribute('#vy3d-modellera', 'aria-pressed') != 'true': pg.click('#vy3d-modellera'); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block', b: 6, d: 5 }}, {{ x: 539825, y: 6427697 }})"); pg.wait_for_timeout(200)
    k = pg.evaluate(f"{v3}.vald()")
    res = {}
    for roll in ('projekt', 'omgivning'):
        pg.evaluate(f"{v3}.andraVald({{ roll: '{roll}' }})")
        for mal, dx in (('hus', 539809.9 + 3 + 0.3 - 539825), ('grans', 539840 - 3 - 0.3 - 539825)):
            pg.evaluate(f"{v3}.dra('{k['id']}', {dx}, 0)")
            sn = pg.evaluate(f"(() => {{ const v = {v3}.volymer().find(x => x.id === '{k['id']}'); return v.primitiv.x; }})()")
            res[roll, mal] = sn
            pg.evaluate(f"{v3}.angra()")
    print('3) 3D-vyn, mitten efter draget:', {'/'.join(a): round(b, 2) for a, b in res.items()})
    assert abs(res['projekt', 'hus'] - 539813.2) > 0.1 and abs(res['omgivning', 'hus'] - 539813.2) < 0.01, 'bara projektet fäster mot huset'
    assert abs(res['projekt', 'grans'] - 539837) < 0.01 and abs(res['omgivning', 'grans'] - 539836.7) < 0.01, 'bara projektet fäster mot gränsen'

    # 4. Dela: en kropp på husets hörn stoppas, den från Ersätt går igenom
    pg.evaluate(f"{v3}.taBortVald()")
    pg.evaluate(f"{v3}.laggTill(Object.assign(Kropp.nyPolygon({L_HUS}, {{ id: 'kopia', namn: 'Kopian', golv: 111 }}), {{ roll: 'omgivning', status: 'befintlig' }}))"); pg.wait_for_timeout(300)
    def dela(namn):
        pg.click('#vald-dela'); pg.wait_for_timeout(200)
        pg.fill('#bibl-namn', namn); pg.fill('#bibl-nyckel', 'bibl-test'); pg.click('#bibl-skicka'); pg.wait_for_timeout(800)
        return pg.inner_text('#bibl-status')
    st = dela('Kopian'); print('4) kopian:', st)
    assert 'samma hörn som Lantmäteriets' in st
    pg.screenshot(path=f'{UT}/01710_dela_stopp_{TEMA}.png')
    pg.click('[data-bibl-avbryt]'); pg.evaluate(f"{v3}.taBortVald()"); pg.wait_for_timeout(200)
    i3 = [i for i in pg.evaluate("TERRANG_TEST.husIds3d()") if i.startswith('befintlig-')][0]
    pg.evaluate(f"TERRANG_TEST.visaHus3d('{i3}')"); pg.wait_for_timeout(200); pg.click('#hus-ersatt'); pg.wait_for_timeout(500)
    e = pg.evaluate(f"{v3}.vald()"); print('   ersatt i 3D:', e['primitiv']['typ'], len(e['fotavtryck']), 'hörn, vägghöjd', e['takfot'], '|', pg.inner_text('#vy3d-hjalp')[:70])
    tva = [v for v in pg.evaluate(f"{v3}.volymer()") if v['id'] == e['id'] or v['id'] in e['primitiv']['lankar']]
    print('   taken:', [(v['primitiv']['tak'], v['golv'], v['takfot'], v['primitiv']['th'], v['primitiv']['b'], v['primitiv']['d']) for v in tva])
    assert all(v['primitiv']['tak'] == 'sadel' for v in tva), 'taket ur laserdatan på varje del'
    assert abs(tva[0]['takfot'] - tva[1]['takfot']) < 1e-6 and abs(tva[0]['golv'] + tva[0]['takfot'] - 115) < 0.3, 'takfoten'
    assert all(abs(v['primitiv']['th'] - 0.7 * v['primitiv']['d'] / 2) < 0.4 for v in tva), 'takhöjden'
    assert len(tva) == 2 and all(v['ogon'] is True and v['roll'] == 'omgivning' and ingen(v['fotavtryck']) for v in tva)
    pg.evaluate(f"{v3}.tittaPa({L_HUS[0][0] + 9}, {L_HUS[0][1] + 6}, 60)"); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{UT}/01710_ersatt_3d_{TEMA}.png')
    # ingen del vald: ett skal
    pg.evaluate(f"{v3}.vald(null)"); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{UT}/01710_ersatt_3d_skal_{TEMA}.png')
    pg.evaluate(f"{v3}.vald('{e['id']}')"); pg.wait_for_timeout(200)
    st = dela('Vinkelhuset'); print('   ersättaren:', st)
    assert 'ligger i biblioteket' in st

    print('konsolfel:', fel); assert not fel
    print('ersatt_01710_test: godkänt')
    browser.close()
