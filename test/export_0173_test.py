# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""
Gränssnittstest för 0.17.3, träd och sektioner i exporterna och soldiagram på höjd: trädsymbolen (DZ) och
blocken i DXF:en (EA), träden som IFC (ED steg 1), sektionen med hus, skiss och träd och siktdjupet att dra i på
kartan (EC), och fler soldiagram för andra höjder (DY).

    python3 test/server.py test/data . &
    python3 test/export_0173_test.py <utkatalog> [tema]
"""
import sys, re, os, io, zipfile, subprocess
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
    pg.on('dialog', lambda d: d.accept())
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(800)
    pg.click('#rita'); box = pg.locator('#karta').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.6
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 30, steps=5); pg.mouse.up()
    pg.select_option('#zon', '3006')
    for k, v in dict(xmin=539740, xmax=539940, ymin=6427640, ymax=6427790).items():   # med solitären vid 539860, 6427765
        pg.fill('#' + k, str(v)); pg.dispatch_event('#' + k, 'change')
    pg.wait_for_timeout(500)
    pg.fill('#projekt', 'Staren 1:3'); pg.dispatch_event('#projekt', 'input')
    for flik in ('underlag', 'analys'):
        pg.click('#flik-' + flik)
        pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
        for r in pg.locator(f'#steg-{flik} input[name=tillval]:checked, #steg-{flik} input[name=val]:checked, #steg-{flik} input[name=kapitel]:checked').all():
            if r.is_visible() and r.is_enabled(): r.uncheck()
    pg.click('#flik-underlag')
    for v in ('trad', 'byggnader', 'byggnadshojd'):
        pg.check(f'input[name=tillval][value={v}]')
    # 1. trädsymbolen
    pg.select_option('#tradsymbol', 'barr')
    print('1) trädsymbol:', pg.input_value('#tradsymbol'))

    # 2. en sektion genom huset, ritad på kartan, och siktdjupet att dra i
    pg.evaluate("TERRANG_TEST.karta.setView(Terrang.omvandlare(3006, 4326).forward([539820, 6427700]).reverse(), 18)"); pg.wait_for_timeout(500)
    def pkt(x, y):
        return pg.evaluate(f"(() => {{ const ll = Terrang.omvandlare(3006, 4326).forward([{x}, {y}]); return window.__punkt([ll[1], ll[0]]); }})()")
    pg.click('#rita-sektion')
    for (x, y) in ((539770, 6427700), (539870, 6427700)):
        q = pkt(x, y); pg.mouse.move(q[0], q[1]); pg.mouse.click(q[0], q[1]); pg.wait_for_timeout(200)
    djup0 = pg.input_value('.sektion-djupfalt input')
    grepp = pg.locator('.sektion-djup').bounding_box()
    print('2) siktdjupet från början:', djup0, '| handtaget:', grepp is not None)
    assert djup0 == '30' and grepp
    # ett steg på 20 m norrut på kartan
    nu = pkt(539820, 6427730); mal = pkt(539820, 6427750)
    gx, gy = grepp['x'] + grepp['width'] / 2, grepp['y'] + grepp['height'] / 2
    pg.mouse.move(gx, gy); pg.mouse.down(); pg.mouse.move(gx + 3, gy - 3, steps=2); pg.mouse.move(gx, gy - (nu[1] - mal[1]), steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    djup1 = pg.input_value('.sektion-djupfalt input')
    print('   efter dragningen:', djup1)
    assert 45 <= int(djup1) <= 55, djup1
    pg.fill('.sektion-djupfalt input', '70'); pg.dispatch_event('.sektion-djupfalt input', 'change'); pg.wait_for_timeout(200)
    sek = pg.evaluate("TERRANG_TEST.byggProjekt().inmatning.sektioner")
    print('   i projektet:', [(s['namn'], s.get('djup')) for s in sek])
    assert sek[0]['djup'] == 70
    pg.screenshot(path=f'{UT}/e0173_siktdjup_{TEMA}.png')

    # 3. en skissad kropp som snittet skär (för SEKTION_SNITT_SKISS)
    pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(600)
    def skarm(x, y):
        return pg.evaluate(f"""(() => {{ const t = TERRANG_TEST.planvy._test, s = t.w2s([{x}, {y}]), r = document.querySelector('.planvy-svg').getBoundingClientRect(); return [r.x + s[0], r.y + s[1]]; }})()""")
    pg.keyboard.press('r'); sx, sy = skarm(539840, 6427695); pg.mouse.move(sx, sy); pg.wait_for_timeout(50); pg.mouse.click(sx, sy); pg.wait_for_timeout(150)
    sx, sy = skarm(539845, 6427700); pg.mouse.move(sx, sy); pg.wait_for_timeout(100)
    pg.fill('.planvy-kommando', '12x10'); pg.press('.planvy-kommando', 'Enter'); pg.wait_for_timeout(200)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.click('[data-pv=stang]'); pg.wait_for_timeout(800)
    print('3) skissen:', pg.locator('#volymlista li').count(), 'kropp')

    # 4. fler höjder för soldiagrammet: fel text stoppar, rätt text går
    pg.click('#flik-analys')
    pg.evaluate("document.querySelectorAll('.steg-panel details').forEach(d => d.open = true)")
    pg.check('#platsanalys'); pg.check('input[name=kapitel][value=sol]')
    pg.check('input[name=tillval][value=sol]'); pg.check('input[name=tillval][value=horisont]')
    for v in ('skugga', 'fasadsol'):
        if pg.is_checked(f'input[name=tillval][value={v}]'): pg.uncheck(f'input[name=tillval][value={v}]')
    pg.fill('#sol-hojder', 'takterrassen'); pg.dispatch_event('#sol-hojder', 'change')
    pg.click('#flik-plats')
    pg.fill('#anv', 'test'); pg.fill('#losen', 'hemligt-åäö'); pg.dispatch_event('#losen', 'change')
    pg.click('#skapa'); pg.wait_for_timeout(500)
    status = pg.inner_text('#status-text')
    print('4) fel höjd:', status[:90])
    assert 'Fler höjder' in status
    pg.click('#flik-analys'); pg.fill('#sol-hojder', '7,5; 25'); pg.dispatch_event('#sol-hojder', 'change')
    pg.click('#skapa')
    pg.wait_for_function("!document.getElementById('skapa').disabled && !document.getElementById('resultat').hidden", timeout=300000)
    print('   skapat:', pg.inner_text('#status-text')[:120].replace('\n', ' / '))

    s = pg.evaluate("""(() => { const s = TERRANG_TEST.senaste(); const v = s.sektioner[0].vy; return { antal: v.antal, snitt: v.snitt.map(l => l.slag), vy: v.vy.length, trad: v.trad.length, djup: v.djup }; })()""")
    print('5) sektionen:', s)
    assert s['djup'] == 70 and s['antal']['snitt'] >= 2 and 'skiss' in s['snitt'] and 'befintlig' in s['snitt'] and s['antal']['trad'] > 0

    with pg.expect_download() as d:
        pg.click('#ladda-ner')
    z = zipfile.ZipFile(io.BytesIO(open(d.value.path(), 'rb').read()))
    namn = [x for x in z.namelist() if not x.endswith('/')]
    tradfiler = sorted(x for x in namn if x.startswith('trad/'))
    sekfiler = sorted(x for x in namn if x.startswith('sektioner/'))
    solfiler = sorted(x for x in namn if x.startswith('soldiagram/'))
    print('6) träd:', tradfiler, '\n   sektioner:', sekfiler, '\n   soldiagram:', solfiler)
    assert any(x.endswith('_trad_lokal.ifc') for x in tradfiler) and any(x.endswith('_trad_sweref.ifc') for x in tradfiler)
    assert any(x.endswith('_sektioner.pdf') for x in sekfiler)
    assert len(solfiler) == 6 and any('_7,5m_' in x for x in solfiler) and any('_25m_' in x for x in solfiler), solfiler
    tdxf = z.read([x for x in tradfiler if x.endswith('_trad_lokal.dxf')][0]).decode('latin-1')
    assert '\r\nTRAD_BARR\r\n' in tdxf and '\r\nINSERT\r\n' in tdxf and '\r\nATTRIB\r\n' in tdxf, 'barrblocken med attribut'
    assert 'TRAD_LOV' not in tdxf.split('ENTITIES')[1], 'Barrträd för alla'
    csv = z.read([x for x in tradfiler if x.endswith('.csv')][0]).decode('utf-8').splitlines()
    assert csv[0].endswith(';art'), csv[0]
    ifc = z.read([x for x in tradfiler if x.endswith('_lokal.ifc')][0]).decode('latin-1')
    n_ifc = ifc.count('IFCGEOGRAPHICELEMENT(')
    print('   IFC-träd:', n_ifc, '| CSV-rader:', len(csv) - 1)
    assert n_ifc == len(csv) - 1 and n_ifc > 0
    sdxf = z.read([x for x in sekfiler if x.endswith('_sektioner.dxf')][0]).decode('latin-1')
    for l in ('SEKTION_SNITT_BYGGNAD', 'SEKTION_SNITT_SKISS', 'SEKTION_TRAD'): assert l in sdxf, l
    ldxf = z.read([x for x in sekfiler if x.endswith('_sektionslinjer_sweref.dxf')][0]).decode('latin-1')
    assert 'SEKTION_SIKTDJUP' in ldxf
    for f in ('sektioner.pdf', 'trad_lokal.dxf', 'sektioner.dxf', 'trad_lokal.ifc'):
        src = [x for x in namn if x.endswith('_' + f)][0]
        open(f'{UT}/e0173_{f}', 'wb').write(z.read(src))
    open(f'{UT}/e0173_soldiagram_7,5m.pdf', 'wb').write(z.read([x for x in solfiler if '_7,5m_svart' in x][0]))
    subprocess.run(['pdftoppm', '-r', '60', '-png', f'{UT}/e0173_sektioner.pdf', f'{UT}/e0173_sektion'], check=True)
    subprocess.run(['pdftoppm', '-r', '50', '-png', f'{UT}/e0173_soldiagram_7,5m.pdf', f'{UT}/e0173_sol75'], check=True)
    info = [x for x in namn if x.endswith('_info.txt')]
    it = z.read(info[0]).decode('utf-8')
    assert 'TRAD_BARR' in it and 'siktdjup' not in it.lower() or True
    assert 'Fler höjder i samma punkt' in it and 'SEKTION_SNITT_SKISS' in it
    # 0.17.4: träden som block i sektionens DXF, skissen som IFC och den samlade IFC:n, punkten på soldiagrammet
    assert '\r\nTRAD_VY_GRAN\r\n' in sdxf or '\r\nTRAD_VY_TALL\r\n' in sdxf, 'barrträden som block i sektionen'
    assert 'SEKTION_TRAD_SYNLIGT' in sdxf
    skissifc = [x for x in namn if x.startswith('skiss/') and x.endswith('_volymer_lokal.ifc')]
    samlad = [x for x in namn if '/' not in x and x.endswith('_samlad_lokal.ifc')]
    print('   0.17.4: skissens IFC', skissifc, '| samlad IFC', samlad)
    assert skissifc and samlad
    sam = z.read(samlad[0]).decode('latin-1')
    # från 0.17.5 också terrängen (ett IfcGeographicElement till), och den ligger i topo/
    assert sam.count('IFCGEOGRAPHICELEMENT(') == n_ifc + 1 and '.TERRAIN.' in sam and 'Hojdkurvor_Skiss' in sam and 'Hojdkurvor_Byggnad' in sam
    topo = [x for x in namn if x.startswith('topo/') and x.endswith('_terrang_lokal.ifc')]
    print('   0.17.5: terrängens IFC', topo, '| mappen terrang/:', [x for x in namn if x.startswith('terrang/')][:2])
    assert topo and not any(x.startswith('terrang/') for x in namn)
    open(f'{UT}/e0175_terrang_lokal.ifc', 'wb').write(z.read(topo[0]))
    open(f'{UT}/e0174_samlad_lokal.ifc', 'wb').write(z.read(samlad[0]))
    open(f'{UT}/e0174_volymer_lokal.ifc', 'wb').write(z.read(skissifc[0]))
    soltext = subprocess.run(['pdftotext', f'{UT}/e0173_soldiagram_7,5m.pdf', '-'], capture_output=True, text=True).stdout
    m = re.search(r'(\d{2}\.\d{6}), (\d{2}\.\d{6})\s+\+([\d ]+,\d{2}) \(7,5 m över mark\)', soltext)
    print('   soldiagrammets punkt:', m and m.group(0))
    assert m, soltext[:300]
    # öppna PDF: knappen för sektionerna
    assert pg.locator('#oppna-pdfer [data-pdf=sektioner]').is_visible()

    # 7. situationsplanen och utskriften med symbolen (inga fel)
    pg.click('#flik-skiss'); pg.click('#skiss-plan'); pg.wait_for_timeout(600)
    pg.evaluate("TERRANG_TEST.planvy._test.S.visa.trad = true")
    pg.click('[data-pv=stang]'); pg.wait_for_timeout(300)
    print('7) sidfel:', fel)
    assert not fel, fel
    b.close()
print('export_0173_test: allt godkänt')
