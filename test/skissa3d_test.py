# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.0, Skissa i 3D: lägena Visa och Skissa, paletten med basformer och tak, handtagen
(dra och skriv ett mått), ändarna och gården, Spegla, Lås, Mät, Ersätt ett hus med en kropp i omgivningen, BYA
och BTA, och att 3D-vyn öppnad från planvyn går tillbaka dit när den stängs.

    python3 test/server.py test/data . &
    python3 test/skissa3d_test.py <utkatalog> [tema]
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

    # 1. Visa och Skissa: blå ram och panelen bara i Skissa
    assert pg.get_attribute('#vy3d-visalage', 'aria-pressed') == 'true' and not pg.is_visible('#vy3d-modell')
    pg.click('#vy3d-modellera'); pg.wait_for_timeout(300)
    ram = pg.evaluate("document.getElementById('vy3d-yta').classList.contains('skissar')")
    print('1) Skissa:', pg.evaluate(f'{v3}.modellera()'), 'ram', ram, 'Visa', pg.get_attribute('#vy3d-visalage', 'aria-pressed'))
    assert pg.evaluate(f'{v3}.modellera()') is True and ram and pg.get_attribute('#vy3d-visalage', 'aria-pressed') == 'false' and pg.is_visible('#vy3d-modell')

    # 2. ett block ur paletten, placerat med ett klick mitt i vyn
    pg.evaluate(f"{v3}.tittaPa(539840, 6427700, 90)"); pg.wait_for_timeout(300)
    yta = pg.locator('#vy3d-yta canvas').bounding_box(); mx, my = yta['x'] + yta['width'] / 2, yta['y'] + yta['height'] / 2
    pg.click('#vy3d-modell [data-bas=block]'); pg.wait_for_timeout(100)
    pg.mouse.move(mx - 5, my); pg.mouse.move(mx, my, steps=3); pg.mouse.click(mx, my); pg.wait_for_timeout(400)
    a = vald()
    print('2) blocket:', a and a['primitiv'])
    assert a and a['primitiv']['typ'] == 'block' and a['primitiv']['tak'] == 'platt' and abs(a['primitiv']['b'] - 12) < 1e-6 and a['roll'] == 'projekt'

    # 3. taken ur paletten: sadel ger 27°, brutet tak räknas ur meshen; pyramid och valv; kon finns inte för block
    pg.click('#vy3d-takpalett [data-tak=sadel]'); pg.wait_for_timeout(200)
    a = vald(); print('3) sadel:', a['takform'], a['taklutning'], pg.input_value('#vald-klutning'))
    assert a['takform'] == 'sadel' and abs(a['taklutning'] - 27) < 0.1 and pg.is_visible('#vald-takrad')
    assert pg.is_disabled('#vy3d-takpalett [data-tak=kon]') and not pg.is_disabled('#vy3d-takpalett [data-tak=valv]')
    pg.fill('#vald-klutning', '35'); pg.dispatch_event('#vald-klutning', 'change'); pg.wait_for_timeout(150)
    print('   lutning 35:', vald()['taklutning'])
    assert abs(vald()['taklutning'] - 35) < 0.05
    pg.click('#vy3d-takpalett [data-tak=mansard]'); pg.wait_for_timeout(200)
    assert vald()['primitiv']['tak'] == 'mansard' and pg.is_visible('#vald-mansard')
    pg.screenshot(path=f'{UT}/0170_brutet_{TEMA}.png')
    pg.click('#vy3d-takpalett [data-tak=sadel]'); pg.wait_for_timeout(200)

    # 4. ändarna: valm i den ena, halvvalm i den andra
    pg.select_option('#vald-andar [data-ande="0"] [data-af=form]', 'tak'); pg.wait_for_timeout(150)
    pg.select_option('#vald-andar [data-ande="1"] [data-af=form]', 'egen'); pg.wait_for_timeout(150)
    pg.fill('#vald-andar [data-ande="1"] [data-af=start]', '50'); pg.dispatch_event('#vald-andar [data-ande="1"] [data-af=start]', 'change'); pg.wait_for_timeout(150)
    a = vald(); print('4) ändarna:', a['primitiv'].get('gavlar'))
    g = a['primitiv']['gavlar']
    assert g[0]['form'] == 'tak' and g[1]['form'] == 'egen' and abs(g[1]['start'] - 0.5) < 1e-6
    pg.screenshot(path=f'{UT}/0170_andar_{TEMA}.png')

    # 5. handtagen: dra bredden utåt, motsatta sidan står still; klicka på vägghöjden och skriv 7,5
    a = vald(); hand = pg.evaluate("[...document.querySelectorAll('.vy3d-handtag')].map(h => { const r = h.getBoundingClientRect(); return [h.getAttribute('aria-label'), r.x + r.width / 2, r.y + r.height / 2, r.width > 0]; })")
    print('5) handtag:', [h[0] for h in hand])
    assert sorted(set(h[0] for h in hand)) == ['Bredd', 'Djup', 'Hörn', 'Takhöjd', 'Vägghöjd']
    import math
    vr = math.radians(a['primitiv']['vrid'] or 0)
    def pa_skarm(u, v, z):
        x = a['primitiv']['x'] + u * math.cos(vr) - v * math.sin(vr); y = a['primitiv']['y'] + u * math.sin(vr) + v * math.cos(vr)
        return pg.evaluate(f"{v3}.skarmpunkt({x}, {y}, {z})")
    # bara sidorna som vetter mot kameran har handtag (0.17.1, FT); handtaget sitter mitt på väggen
    hb = [h for h in hand if h[0] == 'Bredd' and h[3]]
    assert len(hb) == 1, 'ett synligt breddhandtag'
    zh = a['golv'] + a['takfot'] * 0.5
    sgn = min((1, -1), key=lambda t: math.hypot(hb[0][1] - pa_skarm(6 * t, 0, zh)['x'], hb[0][2] - pa_skarm(6 * t, 0, zh)['y']))
    s_side = pa_skarm(6 * sgn, 0, zh); s_ut = pa_skarm(9 * sgn, 0, zh)
    h0 = hb[0]
    assert math.hypot(h0[1] - s_side['x'], h0[2] - s_side['y']) < 3, 'handtaget mitt på sidan'
    fot0 = a['fotavtryck']
    pg.mouse.move(h0[1], h0[2]); pg.mouse.down(); pg.mouse.move(s_ut['x'], s_ut['y'], steps=10)
    lapp = pg.inner_text('.vy3d-mattlapp:not(.matning)')
    pg.mouse.up(); pg.wait_for_timeout(300)
    a2 = vald(); print('   bredden:', a2['primitiv']['b'], '| lappen:', lapp)
    assert 13.5 < a2['primitiv']['b'] < 16.5 and abs(a2['primitiv']['b'] * 10 - round(a2['primitiv']['b'] * 10)) < 1e-6, 'bredden i hela decimeter'
    # motsatta sidan står still
    u0 = lambda v: (v['primitiv']['x'] - a['primitiv']['x']) * math.cos(vr) + (v['primitiv']['y'] - a['primitiv']['y']) * math.sin(vr) - sgn * v['primitiv']['b'] / 2
    assert abs(u0(a2) - (-6 * sgn)) < 0.01, 'den andra sidan står kvar'
    assert 'Bredd' in lapp
    hv = [h for h in pg.evaluate("[...document.querySelectorAll('.vy3d-handtag')].map(h => { const r = h.getBoundingClientRect(); return [h.getAttribute('aria-label'), r.x + r.width / 2, r.y + r.height / 2]; })") if h[0] == 'Vägghöjd'][0]
    pg.mouse.click(hv[1], hv[2]); pg.wait_for_timeout(150)
    pg.keyboard.type('7,5'); pg.wait_for_timeout(100)
    print('   skriver:', pg.inner_text('.vy3d-mattlapp:not(.matning)'))
    assert '7,5' in pg.inner_text('.vy3d-mattlapp:not(.matning)')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    print('   vägghöjd:', vald()['takfot'])
    assert abs(vald()['takfot'] - 7.5) < 1e-6
    pg.screenshot(path=f'{UT}/0170_handtag_{TEMA}.png')

    # 6. innergård och våningar: BYA och BTA under panelen
    pg.check('#vald-gard'); pg.wait_for_timeout(200)
    pg.fill('#vald-husdjup', '3'); pg.dispatch_event('#vald-husdjup', 'change'); pg.wait_for_timeout(200)
    a = vald(); print('6) gård:', a['primitiv'].get('gard'), a['primitiv']['tak'], '|', pg.inner_text('#vy3d-area'))
    assert a['primitiv']['gard']['husdjup'] == 3 and 'BTA' in pg.inner_text('#vy3d-area')
    pg.screenshot(path=f'{UT}/0170_gard_{TEMA}.png')
    pg.uncheck('#vald-gard'); pg.wait_for_timeout(200)

    # 7. Spegla, Lås och Ångra
    n0 = len(pg.evaluate(f'{v3}.volymer()'))
    pg.click('#vy3d-modell [data-verktyg=spegla]'); pg.wait_for_timeout(300)
    s1 = vald(); print('7) speglad:', s1['primitiv'].get('gavlar'))
    assert len(pg.evaluate(f'{v3}.volymer()')) == n0 + 1 and s1['primitiv']['gavlar'][1]['form'] == 'tak' and s1['primitiv']['gavlar'][0]['form'] == 'egen'
    pg.click('#vy3d-modell [data-verktyg=las]'); pg.wait_for_timeout(200)
    assert vald()['last'] is True and pg.locator('.vy3d-handtag').count() == 0 and pg.is_disabled('#vy3d-takpalett [data-tak=platt]'), 'låst: inga handtag'
    pg.click('#vy3d-modell [data-verktyg=las]'); pg.wait_for_timeout(200)
    pg.click('#vy3d-angra'); pg.wait_for_timeout(200); pg.click('#vy3d-angra'); pg.wait_for_timeout(200); pg.click('#vy3d-angra'); pg.wait_for_timeout(200)
    assert len(pg.evaluate(f'{v3}.volymer()')) == n0, 'Ångra tar bort spegelkopian'

    # 8. Mät: två klick ger en lapp med avståndet; Esc rensar
    pg.keyboard.press('m'); pg.wait_for_timeout(100)
    assert pg.evaluate(f'{v3}.mat()') is True
    pg.mouse.click(mx - 120, my + 60); pg.wait_for_timeout(100); pg.mouse.click(mx + 120, my + 60); pg.wait_for_timeout(200)
    lappar = pg.locator('.vy3d-mattlapp.matning').all_text_contents()
    print('8) mätt:', lappar)
    assert len(lappar) == 1 and re.search(r'\d+,\d\d m', lappar[0])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    assert pg.evaluate(f'{v3}.mat()') is False and pg.locator('.vy3d-mattlapp.matning').count() == 0

    # 9. Ersätt ett befintligt hus: en kropp i omgivningen, huset döljs, och BYA räknar den inte
    print('   byggnader:', pg.evaluate('(TERRANG_TEST.byggnader || []).map(b => [b.id, b.hojd, b.mark])'))
    ids = pg.evaluate('TERRANG_TEST.husIds3d()')
    print('9) hus i 3D:', len(ids))
    assert ids
    pg.evaluate(f"TERRANG_TEST.visaHus3d({ids[0]!r})"); pg.wait_for_timeout(200)
    assert pg.is_visible('#hus-ersatt')
    fore = pg.inner_text('#vy3d-area')
    pg.click('#hus-ersatt'); pg.wait_for_timeout(400)
    e = vald(); print('   ersatt:', e['roll'], e['primitiv']['typ'], e.get('kalla'), round(e['takfot'], 2), '| husdolt', pg.evaluate(f"{v3}.husDolt({ids[0]!r})"))
    assert e['roll'] == 'omgivning' and e.get('kalla') and pg.evaluate(f"{v3}.husDolt({ids[0]!r})")
    assert pg.inner_text('#vy3d-area') == fore, 'omgivningen räknas inte i BYA och BTA'
    pg.screenshot(path=f'{UT}/0170_ersatt_{TEMA}.png')

    # 10. tillbaka till Visa: inga handtag; Esc stänger valet, sedan Skissa
    pg.click('#vy3d-visalage'); pg.wait_for_timeout(200)
    assert pg.evaluate(f'{v3}.modellera()') is False and pg.locator('.vy3d-handtag').count() == 0 and not pg.evaluate("document.getElementById('vy3d-yta').classList.contains('skissar')")

    # 11. 3D-vyn från planvyn: Stäng går tillbaka till planvyn
    pg.click('#vy3d-stang'); pg.wait_for_timeout(300)
    vol = pg.evaluate("TERRANG_TEST.byggProjekt().inmatning.volymer")
    print('11) i projektet:', [(v['primitiv']['typ'], v.get('roll'), v['primitiv'].get('tak')) for v in vol])
    assert any(v.get('roll') == 'omgivning' for v in vol) and any(v['primitiv'].get('tak') == 'sadel' for v in vol)
    pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(600)
    pg.click('[data-pv="3d"]'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(600)
    pg.click('#vy3d-stang'); pg.wait_for_timeout(500)
    print('   efter Stäng:', pg.is_visible('#planvy'))
    assert pg.is_visible('#planvy'), 'tillbaka i planvyn'

    # 12. FH: en ny entré får samma form som den förra, och pulpettakets högsida väljs genom att klicka på sidan
    def skarm(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    def klick(x, y):
        sx, sy = skarm(x, y); pg.mouse.move(sx, sy); pg.wait_for_timeout(40); pg.mouse.click(sx, sy); pg.wait_for_timeout(150)
    pg.evaluate("TERRANG_TEST.planvy._test.S.riktning = 0")
    pg.click('[data-verktyg=rekt]')
    pg.fill('.planvy-kommando', '539760;6427650'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(80)
    sx, sy = skarm(539772, 6427658); pg.mouse.move(sx, sy); pg.wait_for_timeout(80)
    pg.fill('.planvy-kommando', '12x8'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(150)
    pg.evaluate("(() => { const t = TERRANG_TEST.planvy._test; t.S.vy.cx = 539766; t.S.vy.cy = 6427654; t.S.vy.z = 8; t.rita(); })()"); pg.wait_for_timeout(100)
    pg.click('[data-verktyg=entre]'); klick(539764, 6427650)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    hus = [k for k in pg.evaluate("TERRANG_TEST.planvy.volymer()") if abs(k['fotavtryck'][0][0] - 539760) < 0.01][0]
    g = pg.evaluate("[...document.querySelectorAll('.pv-entregrepp')].map(g => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, g.dataset.entre]; })")
    g = [q for q in g if q[2] == str(hus['id'])][0]
    pg.mouse.click(g[0], g[1]); pg.wait_for_timeout(200)
    pg.fill('.planvy-smart input[data-en=l]', '6'); pg.dispatch_event('.planvy-smart input[data-en=l]', 'change'); pg.wait_for_timeout(150)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.click('[data-verktyg=entre]'); klick(539766, 6427658)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    hus = [k for k in pg.evaluate("TERRANG_TEST.planvy.volymer()") if abs(k['fotavtryck'][0][0] - 539760) < 0.01][0]
    print('12) entréerna:', hus['entre'])
    assert len(hus['entre']) == 2 and hus['entre'][1].get('l') == 6, 'den nya entrén har samma form'
    pg.click('[data-pv=stang]'); pg.wait_for_timeout(200)

    print('konsolfel:', fel)
    assert not fel
    b.close()
print('skissa3d_test: godkänt')
