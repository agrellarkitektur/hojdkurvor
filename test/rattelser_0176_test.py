# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.6, svaren på testet av 0.17.5.1: Kopiera härifrån, en längd i riktningen och Shift som
låser riktningen (HR), pelarens kontrollpunkter och meny (HS), muren som öppnas där man klickar, en ny punkt, en båge
och att fortsätta rita (HT), nocken i 3D, Ortho av som förval, listan över kropparna och Ersätt i planvyn (HX).

    python3 test/server.py test/data . &
    python3 test/rattelser_0176_test.py <utkatalog> [tema]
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
    # 0. fältet Projekt eller fastighet har inget exempel; anteckningen finns
    print('0) platshållare:', repr(pg.get_attribute('#projekt', 'placeholder')), '| anteckning:', pg.locator('#anteckning').count())
    assert not pg.get_attribute('#projekt', 'placeholder') and pg.locator('#anteckning').count() == 1
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539740, xmax=539940, ymin=6427640, ymax=6427760).items():
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(500)
    pg.fill('#projekt', 'Staren 1:3'); pg.dispatch_event('#projekt', 'input')
    pg.fill('#anteckning', 'Prova HMK'); pg.dispatch_event('#anteckning', 'input')
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')
    for v in ('byggnader', 'byggnadshojd', 'fastigheter', 'laser'):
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
    per = lambda i: [v for v in vol() if v['id'] == i][0]
    skarm = lambda x, y, z: pg.evaluate(f'{v3}.skarmpunkt({x}, {y}, {z})')
    meny = lambda: pg.locator('#vy3d-yta .planvy-smart')
    knapp = lambda t: pg.click(f'#vy3d-yta .planvy-smart button:has-text("{t}")')
    pg.click('#vy3d-modellera'); pg.wait_for_timeout(300)
    pg.click('#vy3d-toppvy'); pg.wait_for_timeout(300)
    X, Y = 539840, 6427700
    pg.evaluate(f"{v3}.tittaPa({X}, {Y}, 120)"); pg.wait_for_timeout(300)

    # 1. Kopiera härifrån (HR): originalet står kvar, kopian hamnar med hörnet på målet
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block' }}, {{ x: {X}, y: {Y} }})"); pg.wait_for_timeout(300)
    a = vald()
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block' }}, {{ x: {X + 30}, y: {Y} }})"); pg.wait_for_timeout(300)
    b = vald(); n0 = len(vol())
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'horn', id: '{b['id']}', i: 0 }})")
    assert meny().locator('button:has-text("Kopiera härifrån")').count() == 1
    knapp('Kopiera härifrån'); pg.wait_for_timeout(150)
    mal = [X + 30, Y + 25]
    s = skarm(mal[0], mal[1], b['golv']); pg.mouse.move(s['x'], s['y'], steps=4); pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(250)
    alla = vol(); kop = [v for v in alla if v['id'] not in (a['id'], b['id'])]
    print('1) kopiera härifrån:', n0, '→', len(alla), '| originalet kvar:', per(b['id'])['fotavtryck'][0] == b['fotavtryck'][0], '| kopians hörn:', kop and kop[0]['fotavtryck'][0])
    assert len(alla) == n0 + 1 and per(b['id'])['fotavtryck'][0] == b['fotavtryck'][0]
    assert math.hypot(kop[0]['fotavtryck'][0][0] - mal[0], kop[0]['fotavtryck'][0][1] - mal[1]) < 0.6

    # 2. en längd i riktningen (HR): mot mitten av en sida på den andra kroppen, men bara 3 m
    fa = a['fotavtryck']; mid = [(fa[1][0] + fa[2][0]) / 2, (fa[1][1] + fa[2][1]) / 2]
    b1 = per(b['id']); h0 = b1['fotavtryck'][0]
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'horn', id: '{b['id']}', i: 0 }})"); knapp('Flytta härifrån'); pg.wait_for_timeout(150)
    s = skarm(mid[0], mid[1], a['golv']); pg.mouse.move(s['x'] + 3, s['y'] + 2, steps=5); pg.wait_for_timeout(150)
    for k in '3': pg.keyboard.press(k)
    pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    h1 = per(b['id'])['fotavtryck'][0]
    d = math.hypot(h1[0] - h0[0], h1[1] - h0[1]); r0 = math.atan2(mid[1] - h0[1], mid[0] - h0[0]); r1 = math.atan2(h1[1] - h0[1], h1[0] - h0[0])
    print('2) 3 m mot mittpunkten:', round(d, 3), 'm, riktning', round(math.degrees(r1), 2), 'mot', round(math.degrees(r0), 2))
    assert abs(d - 3) < 0.01 and abs(r1 - r0) < 0.01

    # 3. Shift låser riktningen (HR): först nästan österut (låses till 0°), sedan snett uppåt – bara östvärdet ändras
    h0 = h1
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'horn', id: '{b['id']}', i: 0 }})"); knapp('Flytta härifrån'); pg.wait_for_timeout(150)
    s = skarm(h0[0] + 8, h0[1] + 0.4, b['golv']); pg.mouse.move(s['x'], s['y'], steps=3); pg.wait_for_timeout(100)
    pg.keyboard.down('Shift'); pg.wait_for_timeout(50)
    s = skarm(h0[0] + 12, h0[1] + 9, b['golv']); pg.mouse.move(s['x'], s['y'], steps=3); pg.wait_for_timeout(100)
    pg.mouse.click(s['x'], s['y']); pg.keyboard.up('Shift'); pg.wait_for_timeout(250)
    h2 = per(b['id'])['fotavtryck'][0]
    print('3) låst riktning:', [round(h2[0] - h0[0], 2), round(h2[1] - h0[1], 2)])
    assert abs(h2[1] - h0[1]) < 0.02 and h2[0] - h0[0] > 10

    # 4. pelaren (HS): en ruta med nio kontrollpunkter, och Kopiera härifrån från ett hörn i rutan
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'pelare' }}, {{ x: {X - 20}, y: {Y + 20} }})"); pg.wait_for_timeout(300)
    pel = vald()
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'horn', id: '{pel['id']}', i: 101 }})"); pg.wait_for_timeout(100)
    rubrik = pg.inner_text('#vy3d-yta .planvy-smart .pv-sm-rubrik')
    print('4) pelarens hörn:', rubrik, '| knappar:', meny().locator('button').all_inner_texts())
    assert 'Hörn' in rubrik and meny().locator('button:has-text("Kopiera härifrån")').count() == 1
    pg.keyboard.press('Escape')

    # 5. muren (HT): sluten, öppnad där man klickar, en ny punkt, en båge och fortsätt från en ände
    pts = [[X - 40, Y - 40], [X - 20, Y - 40], [X - 20, Y - 25], [X - 40, Y - 25]]
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'mur', pts: {json.dumps(pts)} }})"); pg.wait_for_timeout(300)
    mur = vald()
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur['id']}' }})"); knapp('Slut muren'); pg.wait_for_timeout(200)
    assert per(mur['id'])['primitiv'].get('sluten') is True
    seg = [X - 20, Y - 32]   # mitt på sträckan mellan punkt 2 och 3
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur['id']}', varld: {json.dumps(seg)} }})")
    knappar = meny().locator('button').all_inner_texts()
    print('5) murens meny:', knappar)
    assert 'Öppna muren här' in knappar and 'Ny punkt här' in knappar and 'Båge' in knappar and not any('Entré' in k for k in knappar)
    knapp('Öppna muren här'); pg.wait_for_timeout(200)
    m1 = per(mur['id']); P = pg.evaluate(f"Kropp.punkter({json.dumps(m1)})")
    print('   öppnad:', m1['primitiv'].get('sluten'), [[round(q[0] - X), round(q[1] - Y)] for q in P])
    assert not m1['primitiv'].get('sluten') and [round(P[0][0] - X), round(P[0][1] - Y)] == [-20, -25] and [round(P[-1][0] - X), round(P[-1][1] - Y)] == [-20, -40]
    seg2 = [X - 30, Y - 25]   # mitt på första sträckan efter öppningen
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur['id']}', varld: {json.dumps(seg2)} }})"); knapp('Ny punkt här'); pg.wait_for_timeout(200)
    m2 = per(mur['id']); print('   ny punkt:', len(m2['primitiv']['pts'])); assert len(m2['primitiv']['pts']) == 5
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur['id']}', varld: {json.dumps(seg2)} }})"); knapp('Båge'); pg.wait_for_timeout(200)
    m3 = per(mur['id']); print('   båge:', m3['primitiv'].get('bagar'), '| fotavtryck', len(m2['fotavtryck']), '→', len(m3['fotavtryck']))
    assert m3['primitiv'].get('bagar') and len(m3['fotavtryck']) > len(m2['fotavtryck'])
    pg.screenshot(path=f'{UT}/0176_mur_bage_{TEMA}.png')
    n = len(m3['primitiv']['pts'])
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{mur['id']}', pt: {n - 1} }})"); knapp('Fortsätt rita muren'); pg.wait_for_timeout(200)
    s = skarm(X - 5, Y - 40, 0); pg.mouse.move(s['x'], s['y'], steps=3); pg.mouse.click(s['x'], s['y']); pg.wait_for_timeout(250)
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    m4 = per(mur['id']); P4 = pg.evaluate(f"Kropp.punkter({json.dumps(m4)})")
    print('   fortsatt:', len(m4['primitiv']['pts']), [round(P4[-1][0] - X, 1), round(P4[-1][1] - Y, 1)], '| bågar', m4['primitiv'].get('bagar'))
    assert len(m4['primitiv']['pts']) == n + 1 and abs(P4[-1][0] - (X - 5)) < 0.6 and m4['primitiv'].get('bagar') == m3['primitiv'].get('bagar')
    assert len([v for v in vol() if v['primitiv'].get('typ') == 'mur']) == 1

    # 6. nocken i 3D: Vrid nocken 90° byter bredd och djup, och fotavtrycket står kvar
    pg.evaluate(f"{v3}.nyVolym({{ bas: 'block', b: 14, d: 9 }}, {{ x: {X + 10}, y: {Y - 40} }})"); pg.wait_for_timeout(200)
    pg.evaluate(f"{v3}.andraVald({{ tak: 'sadel' }})"); pg.wait_for_timeout(200)
    k = vald()
    pg.evaluate(f"{v3}.smartmeny({{ typ: 'kropp', id: '{k['id']}' }})"); knapp('Vrid nocken 90°'); pg.wait_for_timeout(200)
    k2 = per(k['id'])
    print('6) nocken:', (k['primitiv']['b'], k['primitiv']['d'], k['primitiv'].get('vrid', 0)), '→', (k2['primitiv']['b'], k2['primitiv']['d'], k2['primitiv'].get('vrid')))
    assert k2['primitiv']['b'] == k['primitiv']['d'] and abs((k2['primitiv']['vrid'] - k['primitiv'].get('vrid', 0)) % 180 - 90) < 1e-6
    assert sorted(map(tuple, (map(lambda q: round(q, 2), p) for p in k['fotavtryck']))) == sorted(map(tuple, (map(lambda q: round(q, 2), p) for p in k2['fotavtryck'])))

    # 7. dubbelklick återställer inte vyn
    pg.evaluate(f"{v3}.tittaPa({X + 50}, {Y + 50}, 60)"); pg.wait_for_timeout(200)
    s0 = skarm(X, Y, 0); pg.mouse.dblclick(box['x'] + 60, box['y'] + 60); pg.wait_for_timeout(300)
    s1 = skarm(X, Y, 0)
    print('7) dubbelklick:', [round(s0['x']), round(s0['y'])], '→', [round(s1['x']), round(s1['y'])])
    assert abs(s0['x'] - s1['x']) < 1 and abs(s0['y'] - s1['y']) < 1

    # 8. planvyn: Ortho av, pelarens meny och kontrollpunkter, murens meny, Kopiera härifrån, listan, Ersätt
    pg.click('#vy3d-plan'); pg.wait_for_timeout(800)
    assert pg.is_visible('#planvy')
    def pv(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    kroppar = lambda: pg.evaluate("TERRANG_TEST.planvy.volymer()")
    ortho = pg.get_attribute('#planvy [data-pv=ortho]', 'aria-pressed')
    print('8) ortho:', ortho); assert ortho == 'false'
    pg.click('#planvy [data-pv=ortho]'); pg.wait_for_timeout(100)
    print('   ortho på väljer en linje:', pg.evaluate("TERRANG_TEST.planvy._test.S.verktyg"))
    assert pg.evaluate("TERRANG_TEST.planvy._test.S.verktyg") == 'riktn'
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    # pelaren: en klick på kanten ger pelarens meny, inte sidans
    pel = [v for v in kroppar() if v.get('slag') == 'pelare'][0]
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({pel['primitiv']['x']}, {pel['primitiv']['y']}, 60)"); pg.wait_for_timeout(200)
    q = pv(pel['primitiv']['x'] + pel['primitiv']['b'] / 2 - 0.01, pel['primitiv']['y']); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(300)
    rub = pg.inner_text('#planvy .planvy-smart .pv-sm-rubrik'); knp = pg.locator('#planvy .planvy-smart button').all_inner_texts()
    print('   pelarens kant:', rub, knp)
    assert 'pelare' in rub and not any('Entré' in t or 'Yttermått' in t for t in knp)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.evaluate(f"TERRANG_TEST.planvy._test.valj('{pel['id']}')"); pg.wait_for_timeout(200)
    nstyr = pg.locator('#planvy [data-styr]').count(); print('   kontrollpunkter:', nstyr); assert nstyr == 9
    bb = pg.locator('#planvy [data-styr="1"]').bounding_box(); pg.mouse.click(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); pg.wait_for_timeout(300)
    rub = pg.inner_text('#planvy .planvy-smart .pv-sm-rubrik'); print('   hörn i rutan:', rub)
    assert 'Hörn' in rub and pg.locator('#planvy .planvy-smart button:has-text("Kopiera härifrån")').count() == 1
    n0 = len(kroppar())
    pg.click('#planvy .planvy-smart button:has-text("Kopiera härifrån")'); pg.wait_for_timeout(150)
    q = pv(pel['primitiv']['x'] + 3, pel['primitiv']['y'] + 0.2); pg.mouse.move(q[0], q[1], steps=3); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(250)
    print('   kopierad i planvyn:', n0, '→', len(kroppar())); assert len(kroppar()) == n0 + 1
    pg.screenshot(path=f'{UT}/0176_planvy_pelare_{TEMA}.png')
    # muren: ingen entré, Öppna/Slut och Båge i menyn
    m = [v for v in kroppar() if v['primitiv'] and v['primitiv'].get('typ') == 'mur'][0]
    Pm = pg.evaluate(f"Kropp.punkter(TERRANG_TEST.planvy.volymer().find(v => v.id === '{m['id']}'))")
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({Pm[-2][0]}, {Pm[-2][1]}, 15)"); pg.wait_for_timeout(200)
    mi = [(Pm[-2][0] + Pm[-1][0]) / 2, (Pm[-2][1] + Pm[-1][1]) / 2]
    q = pv(mi[0], mi[1]); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(300)
    rub = pg.inner_text('#planvy .planvy-smart .pv-sm-rubrik'); knp = pg.locator('#planvy .planvy-smart button').all_inner_texts()
    print('   muren i planvyn:', rub, knp)
    assert 'mur' in rub and 'Slut muren' in knp and 'Ny punkt här' in knp and not any('Entré' in t for t in knp)
    pg.keyboard.press('Escape')
    # listan över kropparna: hopfälld, pelarna som en pelargrupp
    pg.evaluate("TERRANG_TEST.planvy._test.valj(null)"); pg.wait_for_timeout(200)
    lista = pg.evaluate("(() => { const d = document.querySelector('#planvy [data-listruta]'); return d ? { open: d.open, rader: [...d.querySelectorAll('[data-valj]')].map(b => b.textContent) } : null; })()")
    print('   listan:', lista); assert lista and lista['open'] is False
    # Ersätt i planvyn: samma förenklade kropp som i 3D-vyn (testhuset är ett rätblock med sadeltak)
    hus = pg.evaluate("TERRANG_TEST.planvy._test.hus.map(h => ({ id: h.id, f: h.fotavtryck }))")
    h = hus[0]; c = [sum(p[0] for p in h['f']) / len(h['f']), sum(p[1] for p in h['f']) / len(h['f'])]
    pg.evaluate(f"TERRANG_TEST.planvy._test.zooma({c[0]}, {c[1]}, 10)"); pg.wait_for_timeout(200)
    q = pv(c[0] + 0.3, c[1] + 0.3); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(300)
    knp = pg.locator('#planvy .planvy-smart button').all_inner_texts(); print('   husets meny:', knp)
    pg.click('#planvy .planvy-smart button:has-text("Ersätt i omgivningen")'); pg.wait_for_timeout(300)
    e = [v for v in kroppar() if v.get('kalla') == str(h['id'])]
    print('   ersatt i planvyn:', e and e[0]['primitiv']['typ'], e and e[0]['primitiv'].get('tak'), e and e[0].get('roll'))
    assert e and e[0]['primitiv']['typ'] == 'block' and e[0].get('roll') == 'omgivning'
    pg.screenshot(path=f'{UT}/0176_planvy_ersatt_{TEMA}.png')

    #SLUT
    print('konsolfel:', fel)
    assert not fel
    print('rattelser_0176_test: godkänt')
    browser.close()
