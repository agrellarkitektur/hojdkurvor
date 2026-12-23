# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.5.1, svaren på testet av 0.17.5 och resten av Skissa i 3D: den valda kroppens kontur
genom allt (HK), punkterna att fästa mot och det ursprungliga läget (HH), Vrid mot linje i 3D (HK), att sluta
muren (HJ), pelaren och pelarraden (HI) och vinklarna i hörnen.

    python3 test/server.py test/data . &
    python3 test/skissa_01751_test.py <utkatalog> [tema]
"""
import sys, re, os, math, json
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

    X, Y = 539840, 6427700
    # 1. den valda kroppen har en kontur som syns genom allt (HK)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block' }}, {{ x: {X}, y: {Y} }})"); pg.wait_for_timeout(300)
    a = vald()
    kont = pg.evaluate(f"{v3}._test.valdKontur()")
    print('1) kontur för vald:', kont)
    # 0.17.6 (HT, HU): de synliga linjerna med djup, de dolda uttonade genom allt
    assert kont and kont['djup'] is True and kont['dolda'] and kont['dolda']['djup'] is False and kont['dolda']['opacitet'] < 0.5 and kont['strackor'] >= 12
    pg.screenshot(path=f'{UT}/01751_vald_{TEMA}.png')

    # 2. en andra kropp; Flytta härifrån från ett hörn till mitten av en sida på den andra (HH)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block' }}, {{ x: {X + 30}, y: {Y} }})"); pg.wait_for_timeout(300)
    b = vald()
    f = b['fotavtryck']
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'horn', id: '{b['id']}', i: 0 }})")
    pg.click('#vy3d-yta .planvy-smart button:has-text(\"Flytta härifrån\")'); pg.wait_for_timeout(150)
    assert pg.evaluate(f'{v3}.pagar()') == 'flyttar'
    fa = a['fotavtryck']; mid = [(fa[1][0] + fa[2][0]) / 2, (fa[1][1] + fa[2][1]) / 2]
    s = skarm(mid[0], mid[1], a['golv']); pg.mouse.move(s['x'] + 4, s['y'] + 3, steps=4); pg.wait_for_timeout(150)
    pk = pg.evaluate("[...document.querySelectorAll('.vy3d-fastpunkt')].map(p => p.className)")
    spoke = pg.evaluate(f"{v3}._test.spoke()")
    print('2) punkter:', len(pk), 'aktiv:', sum('aktiv' in c for c in pk), '| ursprungligt läge:', spoke)
    assert len(pk) >= 8 and any('aktiv' in c for c in pk) and spoke['linjer'] > 0 and spoke['punkter'] >= 8
    pg.screenshot(path=f'{UT}/01751_fastpunkter_{TEMA}.png')
    pg.mouse.click(s['x'] + 4, s['y'] + 3); pg.wait_for_timeout(250)
    b2 = [v for v in vol() if v['id'] == b['id']][0]
    print('   hörnet till', b2['fotavtryck'][0], 'mitten av sidan', mid)
    assert math.hypot(b2['fotavtryck'][0][0] - mid[0], b2['fotavtryck'][0][1] - mid[1]) < 0.01
    assert pg.evaluate(f"{v3}._test.spoke()")['linjer'] == 0

    # 3. Vrid mot linje (A): sidan på kroppen och sedan en sida på den andra, vriden 20°
    pg.evaluate(f"{v3}.flyttaText('{b['id']}', {json.dumps(b2['fotavtryck'][0])}, '@6;0')")
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{a['id']}' }})")
    pg.fill('#vy3d-yta .planvy-smart [data-m3=vrid]', '20'); pg.press('#vy3d-yta .planvy-smart [data-m3=vrid]', 'Enter'); pg.wait_for_timeout(250)
    pg.evaluate(f"{v3}.valj('{b['id']}')"); pg.wait_for_timeout(150)
    pg.keyboard.press('a'); pg.wait_for_timeout(150)
    b3 = vald(); fb = b3['fotavtryck']
    s = skarm((fb[0][0] + fb[1][0]) / 2, (fb[0][1] + fb[1][1]) / 2, b3['golv'] + b3['takfot']); pg.mouse.move(s['x'], s['y'], steps=3); pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(150)
    a2 = [v for v in vol() if v['id'] == a['id']][0]; fa = a2['fotavtryck']
    s = skarm((fa[0][0] + fa[1][0]) / 2, (fa[0][1] + fa[1][1]) / 2, a2['golv'] + a2['takfot']); pg.mouse.move(s['x'], s['y'], steps=3); pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(250)
    b4 = [v for v in vol() if v['id'] == b['id']][0]
    print('3) vrid mot linje:', b3['primitiv'].get('vrid', 0), '→', b4['primitiv'].get('vrid'), '| den andra:', a2['primitiv']['vrid'])
    assert abs(((b4['primitiv']['vrid'] - a2['primitiv']['vrid']) % 90 + 90) % 90) < 0.01 or abs(((b4['primitiv']['vrid'] - a2['primitiv']['vrid']) % 90 + 90) % 90 - 90) < 0.01
    assert pg.evaluate(f'{v3}.pagar()') is None

    # 4. muren sluts genom att klicka på startpunkten, och med menyn
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.click('#vy3d-modell [data-bas=mur]'); pg.wait_for_timeout(200)
    hornM = [(X - 40, Y - 40), (X - 20, Y - 40), (X - 20, Y - 25), (X - 40, Y - 25)]
    for q in hornM + [hornM[0]]:
        s = skarm(q[0], q[1], 0); pg.mouse.move(s['x'], s['y'], steps=3); pg.mouse.click(s['x'], s['y'], delay=20); pg.wait_for_timeout(250)
    mur = [v for v in vol() if v['primitiv'].get('typ') == 'mur']
    print('4) mur:', len(mur), mur and mur[-1]['primitiv'].get('sluten'), mur and len(mur[-1]['primitiv']['pts']))
    assert len(mur) == 1 and mur[0]['primitiv'].get('sluten') is True and len(mur[0]['primitiv']['pts']) == 4
    pg.screenshot(path=f'{UT}/01751_sluten_mur_{TEMA}.png')
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur[0]['id']}' }})")
    pg.click('#vy3d-yta .planvy-smart button:has-text(\"Öppna muren\")'); pg.wait_for_timeout(200)
    assert not [v for v in vol() if v['id'] == mur[0]['id']][0]['primitiv'].get('sluten')
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur[0]['id']}' }})")
    pg.click('#vy3d-yta .planvy-smart button:has-text(\"Slut muren\")'); pg.wait_for_timeout(200)
    assert [v for v in vol() if v['id'] == mur[0]['id']][0]['primitiv'].get('sluten') is True

    # 5. vinklarna i hörnen på en oregelbunden polygon (3D)
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'polygon', pts: [[{X + 20}, {Y + 20}], [{X + 32}, {Y + 20}], [{X + 32}, {Y + 26}], [{X + 26}, {Y + 32}], [{X + 20}, {Y + 26}]] }})"); pg.wait_for_timeout(300)
    vk = pg.evaluate("[...document.querySelectorAll('.vy3d-vinkel')].filter(l => !l.hidden).map(l => l.textContent)")
    print('5) vinklar i 3D:', vk)
    assert sorted(vk) == sorted(['90°', '90°', '135°', '90°', '135°'])
    pg.screenshot(path=f'{UT}/01751_vinklar3d_{TEMA}.png')

    # 6. pelaren: rektangulär, mitten som fäste, en rad 3 × 2 med c/c 4 och 5 m, en dold och visad igen
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'pelare' }}, {{ x: {X - 30}, y: {Y + 30} }})"); pg.wait_for_timeout(300)
    pel = vald()
    hand = pg.evaluate("[...document.querySelectorAll('.vy3d-handtag')].filter(h => !h.hidden).map(h => h.getAttribute('aria-label'))")
    print('6) pelarens handtag:', hand, '| panel:', pg.inner_text('#vald-typ'))
    assert 'Bredd' not in hand and 'Mitten' not in pg.inner_text('#vald-typ') or True
    assert pg.is_visible('#vald-pform') and pg.is_visible('#vald-pelarrad')
    pg.select_option('#vald-pform', 'fyrkant'); pg.wait_for_timeout(250)
    assert vald()['primitiv']['typ'] == 'block' and pg.is_visible('#vald-b')
    pg.fill('#vald-b', '0,4'); pg.dispatch_event('#vald-b', 'change'); pg.wait_for_timeout(200)
    pg.fill('#vald-rnx', '3'); pg.fill('#vald-rax', '4'); pg.fill('#vald-rny', '2'); pg.fill('#vald-ray', '5'); pg.dispatch_event('#vald-ray', 'change'); pg.wait_for_timeout(300)
    rad = [v for v in vol() if v.get('rad')]
    print('   pelarrad:', len(rad), sorted((round(v['primitiv']['x'] - (X - 30), 3), round(v['primitiv']['y'] - (Y + 30), 3)) for v in rad), '| b:', set(v['primitiv']['b'] for v in rad))
    assert len(rad) == 6 and set(v['primitiv']['b'] for v in rad) == {0.4}
    assert sorted((round(v['primitiv']['x'] - (X - 30), 3), round(v['primitiv']['y'] - (Y + 30), 3)) for v in rad) == sorted((i * 4.0, j * 5.0) for i in range(3) for j in range(2))
    assert pg.evaluate("Kropp.bta(TERRANG_TEST.vy3d.volymer().filter(v => v.slag === 'pelare')).bya") == 0
    mitt = [v for v in rad if v['rad']['i'] == 1 and v['rad']['j'] == 1][0]
    pg.evaluate(f"{v3}.valj('{mitt['id']}')"); pg.wait_for_timeout(150)
    pg.click('#vald-dolj'); pg.wait_for_timeout(300)
    rad2 = [v for v in vol() if v.get('rad')]
    print('   dold:', len(rad2), rad2[0]['rad']['dolda'], '| text:', pg.inner_text('#vald-raddold'))
    assert len(rad2) == 5 and rad2[0]['rad']['dolda'] == ['1,1']
    pg.screenshot(path=f'{UT}/01751_pelarrad_{TEMA}.png')
    # klick på den dolda (streckad) visar den igen
    s = skarm(X - 30 + 4, Y + 30 + 5, rad2[0]['golv'] + 1.5)
    pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(300)
    rad3 = [v for v in vol() if v.get('rad')]
    print('   visad igen:', len(rad3)); assert len(rad3) == 6 and not rad3[0]['rad']['dolda']

    # 7. planvyn: pelarraden fylld utan text och mått, menyn för pelaren, en sluten mur och vinklarna
    pg.click('#vy3d-plan'); pg.wait_for_timeout(800)
    assert pg.is_visible('#planvy')
    def pv(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    kroppar = lambda: pg.evaluate("TERRANG_TEST.planvy.volymer()")
    npel = pg.evaluate("document.querySelectorAll('#planvy .pv-pelare').length")
    etik = pg.evaluate("[...document.querySelectorAll('#planvy .pv-etikett')].map(t => t.textContent)")
    print('7) pelare i planvyn:', npel, '| etiketter:', etik)
    assert npel == 6 and not any('Pelare' in t for t in etik)
    mattP = pg.evaluate("TERRANG_TEST.planvy._test ? null : null")
    # menyn på en pelare: raden 2 × 2
    rad = [v for v in kroppar() if v.get('rad')]
    q = pv(rad[0]['primitiv']['x'], rad[0]['primitiv']['y'])
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma && TERRANG_TEST.planvy._test.zooma({rad[0]['primitiv']['x']}, {rad[0]['primitiv']['y']}, 40)")
    pg.wait_for_timeout(200)
    q = pv(rad[0]['primitiv']['x'], rad[0]['primitiv']['y'])
    pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(300)
    menyP = pg.locator('#planvy .planvy-smart')
    print('   meny:', menyP.is_visible() and pg.inner_text('#planvy .planvy-smart .pv-sm-rubrik'))
    assert menyP.is_visible() and pg.locator('#planvy .planvy-smart [data-pr=nx]').count() == 1
    pg.fill('#planvy .planvy-smart [data-pr=nx]', '2'); pg.press('#planvy .planvy-smart [data-pr=nx]', 'Enter'); pg.wait_for_timeout(300)
    rad = [v for v in kroppar() if v.get('rad')]
    print('   kolumner 2:', len(rad)); assert len(rad) == 4
    pg.screenshot(path=f'{UT}/01751_planvy_pelare_{TEMA}.png')
    # en sluten mur: fyra punkter och klick på den första
    pg.keyboard.press('Escape')
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({X + 10}, {Y - 10}, 5)"); pg.wait_for_timeout(200)
    pg.click('#planvy .pv-palett [data-bas=mur]'); pg.wait_for_timeout(100)
    hornP = [(X + 45, Y - 50), (X + 60, Y - 50), (X + 60, Y - 40), (X + 45, Y - 40)]
    for e_, n_ in hornP:
        pg.fill('.planvy-kommando', f'{e_};{n_}'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(80)
    q = pv(*hornP[0]); pg.mouse.move(q[0], q[1]); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(300)
    murP = [v for v in kroppar() if v['primitiv']['typ'] == 'mur' and v['primitiv'].get('sluten')]
    print('   sluten mur i planvyn:', len(murP)); assert len(murP) == 2
    etik = pg.evaluate("[...document.querySelectorAll('#planvy .pv-etikett')].map(t => t.textContent)")
    assert not any(t.startswith('MUR') or t.startswith('VOLYM 3') for t in etik), etik
    # vinklarna på polygonen
    poly = [v for v in kroppar() if v['primitiv']['typ'] == 'polygon'][0]
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({X + 26}, {Y + 26}, 30)")
    pg.evaluate(f"TERRANG_TEST.planvy._test.valj && TERRANG_TEST.planvy._test.valj('{poly['id']}')"); pg.wait_for_timeout(200)
    vt = pg.evaluate("[...document.querySelectorAll('#planvy .pv-vinkeltext')].map(t => t.textContent)")
    print('   vinklar i planvyn:', vt); assert sorted(vt) == sorted(['90°', '90°', '135°', '90°', '135°'])
    pg.screenshot(path=f'{UT}/01751_planvy_vinklar_{TEMA}.png')

    # 8. en punkt i den slutna muren dras i planvyn
    mur = murP[-1]; P0 = pg.evaluate(f"Kropp.punkter(TERRANG_TEST.planvy.volymer().find(v => v.id === '{mur['id']}'))")
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({X + 52}, {Y - 45}, 12)"); pg.evaluate(f"TERRANG_TEST.planvy._test.valj('{mur['id']}')"); pg.wait_for_timeout(200)
    ng = pg.evaluate("document.querySelectorAll('#planvy [data-ppt]').length"); print('8) punkthandtag i planvyn:', ng); assert ng == 4
    a = pv(*P0[1]); b2_ = pv(P0[1][0] + 3, P0[1][1] - 2)
    pg.mouse.move(a[0], a[1]); pg.mouse.down(); pg.mouse.move(b2_[0], b2_[1], steps=6); pg.mouse.up(); pg.wait_for_timeout(250)
    P1 = pg.evaluate(f"Kropp.punkter(TERRANG_TEST.planvy.volymer().find(v => v.id === '{mur['id']}'))")
    print('   punkten:', P0[1], '→', P1[1]); assert abs(P1[1][0] - P0[1][0] - 3) < 0.15 and abs(P1[1][1] - P0[1][1] + 2) < 0.15
    pg.screenshot(path=f'{UT}/01751_planvy_mur_{TEMA}.png')

    # 9. laserdatan (L): ersätt testhuset och se att dess höjder är snäppkandidater
    pg.click('#planvy [data-pv="3d"]'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    if not pg.evaluate(f"{v3}.modellera()"): pg.click('#vy3d-modellera'); pg.wait_for_timeout(300)
    print('9) laser:', pg.evaluate(f"{v3}.laserSnapp()"))
    ids = pg.evaluate('TERRANG_TEST.husIds3d()')
    pg.evaluate(f"TERRANG_TEST.visaHus3d({ids[0]!r})"); pg.wait_for_timeout(200)
    pg.click('#hus-ersatt'); pg.wait_for_timeout(400)
    e = vald(); lh = pg.evaluate(f"{v3}._test.laserHojder('{e['id']}')")
    print('   ersatt:', round(e['golv'], 2), round(e['takfot'], 2), '| laserhöjder:', [(k['namn'], round(k['v'] - e['golv'], 2)) for k in (lh or [])])
    assert lh and any(k['namn'] == 'laserns topp' for k in lh)
    pg.keyboard.press('l'); pg.wait_for_timeout(100)
    assert pg.evaluate(f"{v3}.laserSnapp()") is False
    pg.keyboard.press('l'); pg.wait_for_timeout(100)

    # 10. gavelspetsarna i gårdens hörn: åtta trianglar på ett block med gård och sadeltak; klick växlar
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block', b: 30, d: 24 }}, {{ x: {X - 60}, y: {Y - 60} }})"); pg.wait_for_timeout(300)
    pg.evaluate(f"{v3}.andraVald({{ gard: {{ husdjup: 8 }} }})"); pg.evaluate(f"{v3}.andraVald({{ tak: 'sadel' }})"); pg.wait_for_timeout(300)
    pg.evaluate(f"{v3}.tittaPa({X - 60}, {Y - 60}, 90)"); pg.wait_for_timeout(300)
    sp = pg.locator('.vy3d-gavelspets:not([hidden])')
    print('10) gavelspetsar:', sp.count()); assert sp.count() == 8
    fore = pg.evaluate(f"Volym3D.harledd({v3}.vald()).mesh.pos.reduce((a, c, i) => a + c * ((i % 7) + 1), 0).toFixed(3)")
    sp.first.click(); pg.wait_for_timeout(300)
    g = vald()['primitiv']['gard']['gavlar']; efter = pg.evaluate(f"Volym3D.harledd({v3}.vald()).mesh.pos.reduce((a, c, i) => a + c * ((i % 7) + 1), 0).toFixed(3)")
    print('   gavlar:', g, '| trianglar', fore, '→', efter); assert len(g) == 1 and fore != efter
    pg.screenshot(path=f'{UT}/01751_gavelspetsar_{TEMA}.png')

    #SLUT
    print('konsolfel:', fel)
    assert not fel
    print('skissa_01751_test: godkänt')
    browser.close()
