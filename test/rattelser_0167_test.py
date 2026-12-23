# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.16.7: Öppna PDF under 03 Analys, hela måttlinjen att dra med snäpp till en måttkedja
(EX, EY), träd att dra i planvyn och se i 3D-vyn (EZ), entrépilen att dra och namnge, och koordinatkryssen
på situationsplanen (DR).

    python3 test/server.py test/data . &
    python3 test/rattelser_0167_test.py <utkatalog> [tema]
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
    # platsanalysen med bara terrängen, så att det finns PDF:er att öppna
    pg.click('#flik-analys')
    pg.check('#platsanalys')
    for k in pg.locator('#kapitel input[name=kapitel]').all():
        if k.is_enabled():
            (k.check() if k.get_attribute('value') == 'terrang' else k.uncheck())
    assert pg.is_hidden('#oppna-pdfer'), 'inga PDF:er före Skapa'
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.on('dialog', lambda d: d.accept())
    pg.click('#skapa')
    pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=240000)

    # 1. Öppna PDF under 03 Analys
    pg.click('#flik-analys'); pg.wait_for_timeout(150)
    synliga = pg.evaluate("[...document.querySelectorAll('.oppna-pdf')].filter(b => !b.hidden).map(b => b.dataset.pdf)")
    print('1) Öppna PDF:', synliga)
    assert 'platsanalys' in synliga and 'lutning' in synliga and pg.is_visible('#oppna-pdfer')
    with ctx.expect_page() as ny:
        pg.click('.oppna-pdf[data-pdf=platsanalys]')
    flik = ny.value
    flik.wait_for_selector('iframe', timeout=20000)
    src = flik.evaluate("document.querySelector('iframe').src")
    print('   fliken:', flik.title(), src[:20])
    assert src.startswith('blob:') and flik.title().endswith('_platsanalys.pdf')
    flik.close()
    pg.screenshot(path=f'{UT}/0167_oppna_pdf_{TEMA}.png', clip={'x': 0, 'y': 0, 'width': 520, 'height': 950})
    # efter omladdning, ur resultatet i webbläsaren
    pg.reload(); pg.wait_for_function("!document.getElementById('resultat').hidden", timeout=60000)
    pg.click('#flik-analys'); pg.wait_for_timeout(200)
    assert pg.is_visible('.oppna-pdf[data-pdf=platsanalys]'), 'knappen efter omladdning'
    with ctx.expect_page() as ny:
        pg.click('.oppna-pdf[data-pdf=platsanalys]')
    ny.value.wait_for_selector('iframe', timeout=20000); ny.value.close()
    print('   efter omladdning: ok')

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

    # 2. ett hus med en tillbyggnad på norra sidan: måtten åt norr ligger i rader
    rekt(539790, 6427690, 20, 8)
    pg.select_option('#planvy [data-f=status]', 'befintlig'); pg.wait_for_timeout(100)
    rekt(539796, 6427698, 6, 4)
    pg.select_option('#planvy [data-f=status]', 'tillbyggnad'); pg.wait_for_timeout(100)
    avmarkera(); visa(539800, 6427700, 8)
    # dra husets hela längd (20,0) i måttlinjen, inte i siffran, mot tillbyggnadens rad: den snäpper dit
    linjer = pg.evaluate("""(() => [...document.querySelectorAll('.pv-matthit')].map(l => { const t = document.querySelector(`.pv-mattext[data-matt="${l.dataset.matt}"]`); const r = l.getBoundingClientRect(); return { i: +l.dataset.matt, text: t ? t.textContent : '', x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }))()""")
    hel = [l for l in linjer if l['text'] == '20,00' and l['w'] > l['h']]
    rad0 = [l for l in linjer if l['text'] in ('6,00', '8,00') and l['w'] > l['h'] and l['y'] < hel[0]['y'] + 40] if hel else []
    print('2) måttlinjer:', [(l['text'], round(l['y'])) for l in linjer if l['w'] > l['h']])
    assert hel and rad0
    mal = min(rad0, key=lambda l: l['y'])
    # dra till 3 px från den andra raden: snäpper
    dra_skarm(hel[0]['x'] + 30, hel[0]['y'], hel[0]['x'] + 30, mal['y'] + 3)
    off = pg.evaluate("""(() => { const v = TERRANG_TEST.planvy.volymer(); for (const k of v) for (const [n, a] of Object.entries(k.matt || {})) if (a.off != null) return a.off; return null; })()""")
    linjer2 = pg.evaluate("""(() => [...document.querySelectorAll('.pv-matthit')].map(l => { const t = document.querySelector(`.pv-mattext[data-matt="${l.dataset.matt}"]`); const r = l.getBoundingClientRect(); return [t ? t.textContent : '', r.y + r.height / 2, r.width > r.height]; }))()""")
    lagen = [(t, round(y, 1)) for t, y, vag in linjer2 if vag]
    print('   efter draget:', off, lagen)
    assert off is not None, 'måttet flyttades via linjen'
    y20 = [y for t, y in lagen if t == '20,00'][0]
    assert any(abs(y - y20) < 0.6 for t, y in lagen if t != '20,00'), 'samma liv som ett annat mått'

    # 3. entrépilen: lägg den på tillbyggnadens norra fasad, dra den längs fasaden, ge den ett namn
    avmarkera()
    klick(539799, 6427700)   # markera tillbyggnaden
    k = [x for x in kroppar() if x.get('status') == 'tillbyggnad'][0]
    pg.click('[data-verktyg=entre]'); klick(539797.5, 6427702); pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    avmarkera()
    e0 = [x for x in kroppar() if x.get('status') == 'tillbyggnad'][0]['entre'][0]   # en lista sedan 0.16.8
    print('3) entrén:', e0)
    assert e0
    pil = pg.evaluate("(() => { const r = document.querySelector('.pv-entregrepp').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    sx, sy = skarm(539800.5, 6427703)
    dra_skarm(pil[0], pil[1], sx, sy)
    e1 = [x for x in kroppar() if x.get('status') == 'tillbyggnad'][0]['entre'][0]
    print('   dragen:', e1, 'tillfälliga mått:', pg.locator('.pv-tillf .pv-mattext').all_text_contents())
    assert e1['sida'] == e0['sida'] and abs(e1['t'] - e0['t']) > 0.1, 'flyttad längs samma fasad'
    assert pg.locator('.pv-tillf .pv-mattext').count() == 2, 'mått till fasadens ändar'
    pg.screenshot(path=f'{UT}/0167_entre_{TEMA}.png')
    # ett klick ger smartmenyn med namnet
    pil = pg.evaluate("(() => { const r = document.querySelector('.pv-entregrepp').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    pg.mouse.click(pil[0], pil[1]); pg.wait_for_timeout(200)
    assert pg.is_visible('.planvy-smart input[data-en=namn]')
    pg.fill('.planvy-smart input[data-en=namn]', 'Huvudentré'); pg.press('.planvy-smart input[data-en=namn]', 'Enter'); pg.wait_for_timeout(200)
    e2 = [x for x in kroppar() if x.get('status') == 'tillbyggnad'][0]['entre'][0]
    print('   namn:', e2, pg.locator('.pv-entrenamn').all_text_contents())
    assert e2.get('namn') == 'Huvudentré' and 'Huvudentré' in pg.locator('.pv-entrenamn').all_text_contents()
    avmarkera()

    # 4. träd: dra ett träd till ett nytt läge
    if not pg.is_checked('[data-visa=trad]'): pg.check('[data-visa=trad]')
    t = pg.evaluate("(() => { const s = TERRANG_TEST.planvy._test.S; return s.trad.filter(t => !t.dolt).map(t => [t.x, t.y, t.krona, t.hojd, !!t.ny])[0] || null; })()")
    if not t:
        pg.click('[data-verktyg=trad]'); klick(539850, 6427740); pg.click('[data-verktyg=valj]'); pg.wait_for_timeout(100)
        t = pg.evaluate("(() => { const s = TERRANG_TEST.planvy._test.S; return s.trad.filter(t => !t.dolt).map(t => [t.x, t.y, t.krona, t.hojd, !!t.ny])[0] || null; })()")
    visa(t[0], t[1], 6)
    a = skarm(t[0], t[1]); m = skarm(t[0] + 6, t[1] - 4)
    dra_skarm(a[0], a[1], m[0], m[1])
    nya = pg.evaluate(f"TERRANG_TEST.planvy._test.S.trad.filter(q => Math.hypot(q.x - {t[0] + 6}, q.y - {t[1] - 4}) < 0.6).map(q => [q.x, q.y, q.hojd, !!q.ny, !!q.dolt])")
    gamla = pg.evaluate(f"TERRANG_TEST.planvy._test.S.trad.filter(q => Math.hypot(q.x - {t[0]}, q.y - {t[1]}) < 0.05).map(q => !!q.dolt)")
    print('4) trädet flyttat:', t, '→', nya, 'gamla:', gamla)
    assert len(nya) == 1 and abs(nya[0][2] - t[3]) < 0.11 and not nya[0][4]
    assert t[4] or gamla == [True], 'ett laserträd döljs där det stod'
    # 3D: trädet finns där (med markhöjd), också efter att 3D-vyn öppnats från planvyn
    pg.click('[data-pv="3d"]'); pg.wait_for_function("window.TERRANG_TEST.vy3d", timeout=60000); pg.wait_for_timeout(800)
    i3 = pg.evaluate(f"(() => {{ const v = TERRANG_TEST.vy3d; const p = v.tradPaSkarm ? v.tradPaSkarm() : []; return p.length; }})()")
    hit = pg.evaluate(f"""(() => {{ const s = TERRANG_TEST.senaste(); const l = Objektval.tillampaTrad(s.tradAlla || s.trad, JSON.parse(localStorage.getItem('terrang-tradval') || '{{}}'), {{ medDolda: true }}).trad; return l.findIndex(q => Math.hypot(q.x - {t[0] + 6}, q.y - {t[1] - 4}) < 0.6); }})()""")
    klickat = pg.evaluate(f"TERRANG_TEST.vy3d.klickaTrad({hit})") if hit >= 0 else None
    print('   3D: träd på skärmen', i3, 'index', hit, 'klick', klickat)
    assert hit >= 0 and klickat is not None, 'det flyttade trädet går att klicka på i 3D-vyn'

    # 5. situationsplanen: koordinatkryss i DXF:en
    d = pg.evaluate("""(() => Situationsplan.dxf({ volymer: TERRANG_TEST.senaste().volymer || [], granser: [], skala: 400, format: 'a3', liggande: true, centrum: [539800, 6427700] }))()""")
    assert 'SITPLAN_KOORDINATKRYSS' in d
    print('5) koordinatkryss i DXF: ok')

    print('konsolfel:', fel)
    assert not fel
    b.close()
print('rattelser_0167_test: godkänt')
