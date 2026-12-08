# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///

# /// tapir
# category = "import"
# archicad-versions = [29, 30]
# min-tapir-version = "1.8.0"
# changes = "model"
# ///

# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB

'''
Höjdkurvor – läs in platsen

Läser platsen från Höjdkurvor (mappen archicad/ i nedladdningen, plats.json) och bygger den i det öppna
projektet: marken som mesh med ortofotot, befintliga byggnader, fastighetsgränser, träd, vatten,
strandlinje och stompunkter, på lager som börjar med HK. Ställer in survey point, georeferering,
nord (kartans nord) och platsen för solen. Kör skriptet igen med en ny plats.json: elementen från
förra gången byts ut, det du har ritat själv rörs inte.

Höjdkurvor 0.17.9, https://hojdkurvor.se/ – källkoden: https://github.com/agrellarkitektur/hojdkurvor
'''

import argparse
import json
import math
import os
import tempfile
import time
import traceback
import urllib.request
import zipfile

SKRIPTNAMN = 'Höjdkurvor – läs in platsen'
SKRIPTVERSION = '0.17.9'
PAKETVERSION = 1                      # archicad.version som skriptet klarar

# Lagren. HK Proxies och HK Träd proxy rörs inte av importen (proxybytet: Hojdkurvor_byt_till_proxies.py).
LAGER = {
    'mark': 'HK Mark',
    'kurvor': 'HK Höjdkurvor',
    'byggnader': 'HK Byggnader',
    'fotavtryck': 'HK Byggnader fotavtryck',
    'skiss': 'HK Skiss',
    'granser': 'HK Fastighetsgränser',
    'osakra': 'HK Fastighetsgränser osäkra',
    'gransinfo': 'HK Fastighetsbeteckningar',
    'trad': 'HK Träd',
    'vatten': 'HK Vatten',
    'strand': 'HK Strandlinje',
    'stompunkter': 'HK Stompunkter',
    'info': 'HK Info',
}
ORORDA = ['HK Proxies', 'HK Träd proxy']
TRADDEL = 'HK Trad'
NYCKEL = 'hojdkurvor.id'
PROJEKTDATA = 'hojdkurvor/plats'
OSAKER = 1.0                          # m: gränser med större osäkerhet läggs på lagret för osäkra
VATTEN_OVER = 0.02                    # m: vattenytan över nivån ur markmodellen
VATTEN_TJOCK = 0.10
MESH_MARGINAL = 1.0                   # m: referensplanet under den lägsta punkten, när marken går under nollplanet
KJOL = 0.0                            # m: ingen kjol under referensplanet (marken står på nollplanet)
KJOL_RESERV = 0.01                    # m: om Archicad inte tar en kjol på 0
NOLLPLAN = 'Nollplan'                 # våningen på Z 0 som skapas om projektet saknar en
VANING = 0                            # hemvåningen för allt som skapas (våningen på Z 0, sätts i vaning())
SATS = 1500                           # element per anrop

# ---------------------------------------------------------------------------------------------
# Anslutning till Archicad (som Tapirs aclib, utan beroenden)
# ---------------------------------------------------------------------------------------------

_p = argparse.ArgumentParser()
_p.add_argument('--host', default='http://127.0.0.1')
_p.add_argument('--port', type=int, default=19723)
_p.add_argument('--plats', default=None, help='plats.json eller zip-filen från Höjdkurvor')
_p.add_argument('--ingen-dialog', action='store_true', help='öppna inte fönstret för att välja fil')
ARGS, _ = _p.parse_known_args()


class Fel(Exception):
    pass


def _post(command, parameters):
    req = urllib.request.Request(f'{ARGS.host}:{ARGS.port}')
    req.add_header('Content-Type', 'application/json')
    data = json.dumps({'command': command, 'parameters': parameters}).encode('utf8')
    with urllib.request.urlopen(req, data, timeout=900) as svar:
        return json.loads(svar.read())


def tapir(command, parameters=None):
    svar = _post('API.ExecuteAddOnCommand', {
        'addOnCommandId': {'commandNamespace': 'TapirCommand', 'commandName': command},
        'addOnCommandParameters': parameters or {}})
    if not svar.get('succeeded'):
        raise Fel(f'{command}: {json.dumps(svar.get("error"), ensure_ascii=False)}')
    res = svar['result']['addOnCommandResponse']
    if isinstance(res, dict) and 'error' in res and len(res) == 1:
        raise Fel(f'{command}: {json.dumps(res["error"], ensure_ascii=False)}')
    return res


def fel_i(lista):
    '''Felen i en lista med executionResults eller elementId/fel.'''
    ut = []
    for i, x in enumerate(lista or []):
        if isinstance(x, dict) and ('error' in x or x.get('success') is False):
            ut.append(f'#{i}: {json.dumps(x.get("error", x), ensure_ascii=False)[:300]}')
    return ut


def eid(e):
    '''Elementets id som {'guid': ...}; Tapir 2.2 svarar ibland med id:t ett steg djupare (steg 0).'''
    x = e.get('elementId', e) if isinstance(e, dict) else e
    while isinstance(x, dict) and 'elementId' in x:
        x = x['elementId']
    return x


def ref(e):
    return {'elementId': eid(e)}


def satser(lista, n=SATS):
    for i in range(0, len(lista), n):
        yield lista[i:i + n]

# ---------------------------------------------------------------------------------------------
# Rapporten
# ---------------------------------------------------------------------------------------------

RAPPORT = []
RESULTAT = []
SKAPADE = {}          # kategori -> antal


def skriv(text=''):
    print(text, flush=True)
    RAPPORT.append(text)


def steg(namn):
    def dekor(f):
        def kor(*a, **k):
            skriv(f'\n== {namn} ==')
            t = time.time()
            try:
                r = f(*a, **k)
                RESULTAT.append((namn, 'OK', time.time() - t))
                return r
            except Exception as e:
                skriv(f'FEL: {e}')
                skriv(traceback.format_exc(limit=3))
                RESULTAT.append((namn, 'FEL', time.time() - t))
                return None
        return kor
    return dekor

# ---------------------------------------------------------------------------------------------
# Paketet
# ---------------------------------------------------------------------------------------------


def valj_fil():
    if ARGS.plats:
        return ARGS.plats
    if not ARGS.ingen_dialog:
        try:
            import tkinter
            from tkinter import filedialog
            rot = tkinter.Tk()
            rot.withdraw()
            rot.attributes('-topmost', True)
            fil = filedialog.askopenfilename(
                parent=rot, title='Välj plats.json (mappen archicad i zip-filen från Höjdkurvor) eller zip-filen',
                initialdir=os.path.join(os.path.expanduser('~'), 'Downloads'),
                filetypes=[('Platsen från Höjdkurvor', '*.json *.zip'), ('Alla filer', '*.*')])
            rot.destroy()
            if fil:
                return fil
            raise Fel('ingen fil vald.')
        except Fel:
            raise
        except Exception as e:
            skriv(f'Fönstret för att välja fil gick inte att öppna ({e}); letar i Hämtade filer.')
    # den senaste zip-filen i Hämtade filer som har archicad/plats.json
    mapp = os.path.join(os.path.expanduser('~'), 'Downloads')
    zipar = sorted((os.path.join(mapp, f) for f in os.listdir(mapp) if f.lower().endswith('.zip')) if os.path.isdir(mapp) else [],
                   key=os.path.getmtime, reverse=True)
    for z in zipar[:20]:
        try:
            with zipfile.ZipFile(z) as zf:
                if any(n.endswith('archicad/plats.json') for n in zf.namelist()):
                    return z
        except Exception:
            pass
    raise Fel('hittade ingen plats.json. Ange filen med --plats.')


def las_paket(fil):
    '''Ger (paketet, mappen med bilden, mappen för rapporten).'''
    if fil.lower().endswith('.zip'):
        ut = tempfile.mkdtemp(prefix='hojdkurvor_')
        with zipfile.ZipFile(fil) as zf:
            namn = [n for n in zf.namelist() if n.endswith('archicad/plats.json')]
            if not namn:
                raise Fel('zip-filen har ingen archicad/plats.json. Kryssa i Platsen för Archicad i Höjdkurvor och skapa underlaget igen.')
            bas = namn[0][:-len('plats.json')]
            for n in zf.namelist():
                if n.startswith(bas) and not n.endswith('/'):
                    with open(os.path.join(ut, os.path.basename(n)), 'wb') as f:
                        f.write(zf.read(n))
        return las_paket(os.path.join(ut, 'plats.json'))[0], ut, os.path.dirname(os.path.abspath(fil))
    with open(fil, encoding='utf-8') as f:
        p = json.load(f)
    if p.get('format') != 'hojdkurvor-plats':
        raise Fel('filen är inte en plats från Höjdkurvor.')
    a = p.get('archicad')
    if not a:
        raise Fel('platsen saknar fälten för Archicad. Använd plats.json i mappen archicad/ i zip-filen (Höjdkurvor 0.17.8 eller senare).')
    if a.get('version', 1) > PAKETVERSION:
        raise Fel(f'platsen har version {a.get("version")} för Archicad, skriptet klarar {PAKETVERSION}. Uppdatera skripten i Tapir (Reload scripts).')
    mapp = os.path.dirname(os.path.abspath(fil))
    return p, mapp, mapp


class Ram:
    '''Från zonen (platspaketets äldre fält) till Archicads koordinater, som Archicad.ram i Höjdkurvor.'''

    def __init__(self, p):
        a = p['archicad']
        np_ = p['nollpunkt']
        self.X0, self.Y0 = np_['x'], np_['y']
        self.Z0 = a['origo']['Z']
        v = math.radians(p.get('vridning') or 0)
        self.c, self.s = math.cos(v), math.sin(v)
        self.A = a['origo']['lokal']
        self.dz = 0.0       # hemvåningens nivå; alltid 0, eftersom allt läggs på våningen på Z 0

    def xy(self, x, y):
        a, b = x - self.X0, y - self.Y0
        return (a * self.c + b * self.s - self.A[0], -a * self.s + b * self.c - self.A[1])

    def z(self, rh2000):
        '''RH 2000 → höjd i projektet (Z 0 = origo.Z).'''
        return rh2000 - self.Z0 - self.dz

    def zl(self, lokal):
        '''Höjd relativt Z0 (paketets nya fält) → höjd i projektet.'''
        return lokal - self.dz


def c2(p):
    return {'x': round(p[0], 4), 'y': round(p[1], 4)}

# ---------------------------------------------------------------------------------------------
# Lager, element och Höjdkurvor-id
# ---------------------------------------------------------------------------------------------


def lagerindex():
    return {a['name']: a for a in tapir('GetAttributesByType', {'attributeType': 'Layer'})['attributes']}


def element_pa_lager(index):
    svar = tapir('GetDetailsOfElements', {'filter': {'layerIndices': [int(index)]}, 'fields': ['elementId', 'type']})
    return [d for d in svar.get('detailsOfElements', []) if 'elementId' in d]


def satt_id(element, nycklar, kategori):
    '''Höjdkurvor-id på de skapade elementen. element och nycklar i samma ordning.'''
    data = [{'elementId': eid(e), 'userData': [{'key': NYCKEL, 'value': f'{kategori}:{n}'}]}
            for e, n in zip(element, nycklar) if isinstance(e, dict) and 'elementId' in e]
    for s in satser(data):
        f = fel_i(tapir('SetElementUserData', {'elementUserData': s}).get('executionResults'))
        if f:
            skriv(f'  Höjdkurvor-id kunde inte sättas på {len(f)} element: {f[:2]}')
    SKAPADE[kategori] = SKAPADE.get(kategori, 0) + len(data)


def skapa(kommando, falt, data, nycklar, kategori):
    '''Skapar element i satser, sätter Höjdkurvor-id och skriver felen. Ger de skapade elementen.'''
    ok = []
    falt_vaning = 'floorInd' if kommando == 'CreatePolylines' else 'floorIndex'
    for d in data:
        d[falt_vaning] = VANING
    for i in range(0, len(data), SATS):
        el = tapir(kommando, {falt: data[i:i + SATS]})['elements']
        f = fel_i(el)
        if f:
            skriv(f'  {len(f)} av {len(el)} gick inte att skapa: {f[:3]}')
        satt_id(el, nycklar[i:i + SATS], kategori)
        ok += [e for e in el if isinstance(e, dict) and 'elementId' in e]
    return ok

# ---------------------------------------------------------------------------------------------
# Stegen
# ---------------------------------------------------------------------------------------------


@steg('Archicad och Tapir')
def info():
    v = tapir('GetAddOnVersion')
    skriv(f'Tapir {v.get("version")}')
    try:
        skriv(f'Archicad: {json.dumps(tapir("GetArchicadReleaseInfo"), ensure_ascii=False)[:200]}')
    except Exception as e:
        skriv(f'Archicad-versionen gick inte att läsa: {e}')


def pa_noll(st):
    return abs(float(st.get('level') or 0.0)) < 0.0005


@steg('Våningen på Z 0')
def vaning(R):
    '''Allt läggs på våningen på Z 0, med höjderna som de är. Finns ingen sådan våning skapas Nollplan under den
    lägsta, så att ingen annan våning flyttas. Ger False om importen inte kan fortsätta.'''
    global VANING
    R.dz = 0.0
    try:
        s = tapir('GetStories').get('stories', [])
    except Exception as e:
        skriv(f'Våningarna gick inte att läsa ({e}); lägger allt på våning 0.')
        VANING = 0
        return True
    noll = [st for st in s if pa_noll(st)]
    if noll:
        VANING = int(noll[0]['index'])
        skriv(f'Hemvåning: {noll[0].get("name") or "(utan namn)"} (nr {VANING}) på Z 0.')
        return True
    lagst = min(s, key=lambda st: float(st.get('level') or 0.0)) if s else None
    if not lagst or float(lagst['level']) <= 0:
        skriv('FEL: projektet har ingen våning på Z 0, och Z 0 ligger mellan två våningar (eller under alla). '
              'Skriptet lägger inte in en våning där, eftersom Archicad då flyttar upp våningarna ovanför. '
              f'Lägg in en våning på 0 i Våningsinställningar (gärna med namnet {NOLLPLAN}) och kör skriptet igen.')
        return False
    try:
        svar = tapir('InsertStory', {'storyIndex': int(lagst['index']), 'position': 'Below', 'name': NOLLPLAN,
                                     'height': float(lagst['level'])})
        ny = svar.get('story') or {}
        s2 = tapir('GetStories').get('stories', [])
        noll = [st for st in s2 if pa_noll(st)]
        flyttade = [st for st in s2 if any(st.get('floorId') == g.get('floorId') and abs(float(st.get('level') or 0) - float(g.get('level') or 0)) > 0.0005 for g in s)]
        if not noll or flyttade:
            skriv(f'FEL: våningen {NOLLPLAN} hamnade inte på Z 0 (nivån {ny.get("level")}), eller så flyttades andra våningar. '
                  'Ångra (Ctrl+Z), lägg in en våning på 0 själv och kör skriptet igen.')
            return False
        VANING = int(noll[0]['index'])
        skriv(f'Ny våning {NOLLPLAN} (nr {VANING}) på Z 0, under {lagst.get("name") or "den lägsta"}. Den blir hemvåning.')
        return True
    except Exception as e:
        skriv(f'FEL: våningen {NOLLPLAN} kunde inte skapas ({e}). Lägg in en våning på 0 i Våningsinställningar och kör skriptet igen.')
        return False


@steg('Lager, och elementen från förra inläsningen')
def lager():
    finns = lagerindex()
    nya = [{'name': n, 'isHidden': False, 'isLocked': False} for n in LAGER.values() if n not in finns]
    if 'HK Proxies' not in finns:
        nya.append({'name': 'HK Proxies', 'isHidden': True, 'isLocked': False})
    if nya:
        tapir('CreateLayers', {'layerDataArray': nya, 'overwriteExisting': False})
        skriv('Nya lager: ' + ', '.join(n['name'] for n in nya))
    idx = lagerindex()
    las = [n for n in LAGER.values() if idx.get(n, {}).get('isLocked')]
    if las:
        skriv(f'OBS: låsta lager: {", ".join(las)}. Lås upp dem om något inte skapas.')
    # elementen med ett Höjdkurvor-id byts ut; det som saknar id (ritat för hand) står kvar
    gamla = []
    for n in LAGER.values():
        if n in idx:
            gamla += element_pa_lager(idx[n]['index'])
    bort, kvar = [], 0
    for s in satser(gamla):
        ud = tapir('GetElementUserData', {'elements': [ref(e) for e in s], 'keys': [NYCKEL]}).get('elementUserData', [])
        for e, d in zip(s, ud):
            if isinstance(d, dict) and any(x.get('key') == NYCKEL for x in d.get('userData') or []):
                bort.append(e)
            else:
                kvar += 1
    if bort:
        for s in satser(bort):
            f = fel_i(tapir('DeleteElements', {'elements': [ref(e) for e in s]}).get('executionResults'))
            if f:
                skriv(f'  kunde inte ta bort {len(f)} element: {f[:2]}')
        skriv(f'Tog bort {len(bort)} element från förra inläsningen.')
    if kvar:
        skriv(f'{kvar} egna element på HK-lagren står kvar.')
    return {n: idx[n]['index'] for n in idx if n in LAGER.values() or n in ORORDA}


def zondelar(namn):
    '''"SWEREF 99 16 30" → ("16 30", "SWEREF 99 16 30").'''
    z = (namn or '').replace('SWEREF 99', '').strip()
    return z or 'TM'


@steg('Survey point, georeferering, nord och platsen för solen')
def placering(p):
    a = p['archicad']
    tapir('SetGeoLocation', {
        'projectLocation': {'latitude': a['lat'], 'longitude': a['lon'], 'altitude': a['origo']['Z'], 'north': a['nord']},
        'surveyPoint': {
            'positionInProject': {'x': 0.0, 'y': 0.0, 'z': 0.0},
            'position': {'eastings': a['origo']['E'], 'northings': a['origo']['N'], 'elevation': a['origo']['Z']},
            'geoReferencingParameters': {
                'crsName': a['crs'], 'description': a.get('zonNamn') or a['crs'],
                'geodeticDatum': 'SWEREF99', 'verticalDatum': a.get('vertikalDatum', 'RH2000 (EPSG:5613)'),
                'mapProjection': 'Transverse Mercator', 'mapZone': zondelar(a.get('zonNamn')),
                'xAxisAbscissa': a['xAxel'][0], 'xAxisOrdinate': a['xAxel'][1], 'scale': 1.0},
            'isVisible': True}})
    skriv(f'Survey point i projektets origo: E {a["origo"]["E"]:.3f}, N {a["origo"]["N"]:.3f}, höjd {a["origo"]["Z"]:.3f} ({a["crs"]}, RH 2000).')
    tapir('SetPlaceSettings', {'placeInfo': {
        'latitude': a['lat'], 'longitude': a['lon'], 'altitude': a['origo']['Z'], 'north': a['nord'],
        'sumTime': bool(a.get('sommartid', False)), 'timeZoneInMinutes': int(a.get('tidszonMinuter', 60))}})
    skriv(f'Nord: kartans nord, {math.degrees(a["nord"]):.4f}° moturs från x-axeln. Sann nord skiljer '
          f'{abs(math.degrees(a["sannNord"] - a["nord"])):.3f}°.')
    skriv(f'Solen: {a["lat"]:.5f}, {a["lon"]:.5f}, UTC+1 utan sommartid.')
    try:
        m = tapir('GetSurveyPointTransformation')['projectToSurvey']
        b = a['utsnitt']['bredd']
        x, y = m[0] * b + m[3], m[4] * b + m[7]
        skriv(f'Kontroll: projektets ({b:.0f}, 0) → ({x:.3f}, {y:.3f}) från survey point, väntat '
              f'({b * a["xAxel"][0]:.3f}, {b * a["xAxel"][1]:.3f}).')
    except Exception as e:
        skriv(f'Kontrollen gick inte att göra: {e}')


@steg('Ortofotot och ytmaterialen')
def ytor(p, mapp):
    a = p['archicad']
    ut = {}
    ytdata = [{'name': 'HK Vatten', 'materialType': 'Matte', 'ambientReflection': 60, 'diffuseReflection': 80,
               'specularReflection': 30, 'transparency': 20, 'surfaceColor': {'red': 0.35, 'green': 0.55, 'blue': 0.75}},
              {'name': 'HK Mark', 'materialType': 'Matte', 'ambientReflection': 100, 'diffuseReflection': 100,
               'specularReflection': 0, 'transparency': 0, 'surfaceColor': {'red': 0.62, 'green': 0.66, 'blue': 0.5}}]
    o = a.get('ortofoto')
    if o and os.path.isfile(os.path.join(mapp, o['fil'])):
        # eget namn per plats, så att en annan plats inte byter bilden i ett äldre projekt
        stam = 'hk_ortofoto_' + ''.join(ch for ch in str(p.get('projekt', {}).get('id', ''))[:8] if ch.isalnum())
        t = time.time()
        svar = tapir('AddFilesToEmbeddedLibrary', {
            'files': [{'inputPath': os.path.join(mapp, o['fil']), 'outputPath': f'Hojdkurvor/{stam}.jpg', 'type': 'Pict'}],
            'overwriteExisting': True})
        skriv(f'Ortofotot i det inbäddade biblioteket ({time.time() - t:.1f} s): {json.dumps(svar, ensure_ascii=False)[:160]}')
        ytdata.append({'name': 'HK Ortofoto', 'materialType': 'Matte', 'ambientReflection': 100, 'diffuseReflection': 100,
                       'specularReflection': 0, 'transparency': 0, 'surfaceColor': {'red': 1, 'green': 1, 'blue': 1},
                       'texture': {'name': stam, 'xSize': o['bredd'], 'ySize': o['hojd'], 'rotationAngle': 0.0,
                                   'mirrorX': False, 'mirrorY': False}})
        skriv(f'Texturen {o["bredd"]:.2f} × {o["hojd"]:.2f} m med början i projektets origo (flygår {o.get("ar") or "?"}).')
    elif o:
        skriv(f'OBS: {o["fil"]} saknas bredvid plats.json. Marken får en vanlig yta.')
    else:
        skriv('Inget ortofoto i platsen. Marken får en vanlig yta.')
    svar = tapir('CreateSurfaces', {'surfaceDataArray': ytdata, 'overwriteExisting': True})
    for d, r in zip(ytdata, svar.get('attributeIds', [])):
        if isinstance(r, dict) and r.get('attributeId'):
            ut[d['name']] = r['attributeId']
    return ut


def mesh_data(t, R, level, yta, lager_idx, kjol=KJOL):
    d = {'floorIndex': VANING, 'level': level, 'skirtType': 'SolidBodyWithSkirt', 'skirtLevel': kjol,
         'polygonCoordinates': [{'x': x, 'y': y, 'z': round(R.zl(z) - level, 4)} for (x, y, z) in t['kontur']],
         'sublines': [{'coordinates': [{'x': x, 'y': y, 'z': round(R.zl(z) - level, 4)}]} for (x, y, z) in t['punkter']],
         'layerIndex': lager_idx, 'ridges': 'AllSmooth'}
    if yta:
        d['topMaterial'] = {'overridden': True, 'attributeId': yta}
    return d


@steg('Marken som mesh')
def mark(p, R, idx, ytid):
    t = p.get('terrangTin')
    if not t:
        skriv('Platsen har ingen mark (terrangTin).')
        return
    yta = ytid.get('HK Ortofoto') or ytid.get('HK Mark')
    lagst = R.zl(t['minZ'])
    # Referensplanet på hemvåningen (Z 0) och ingen kjol, så att marken står på nollplanet. Går marken under Z 0
    # läggs referensplanet under den lägsta punkten i stället.
    level = 0.0 if lagst >= 0 else float(math.floor(lagst - MESH_MARGINAL))
    skriv(f'{len(t["kontur"])} punkter i konturen och {len(t["punkter"])} inne i marken; '
          f'felgräns {t["felTomt"]} m på tomten och {t["felUte"]} m utanför.')
    if level < 0:
        skriv(f'  OBS: marken går ner till {lagst:.2f} m, under Z 0. Meshens referensplan ligger därför på {level:.0f} m.')
    t0 = time.time()
    el = skapa('CreateMeshes', 'meshesData', [mesh_data(t, R, level, yta, idx)], ['mark'], 'mark')
    if not el and KJOL == 0:
        skriv(f'  Archicad tog inte en kjol på 0; provar {KJOL_RESERV * 100:.0f} cm.')
        el = skapa('CreateMeshes', 'meshesData', [mesh_data(t, R, level, yta, idx, KJOL_RESERV)], ['mark'], 'mark')
    skriv(f'Skapad på {time.time() - t0:.1f} s.')
    if not el:
        return
    # Kontroll: punkternas höjd räknas från referensplanet.
    try:
        b = tapir('Get3DBoundingBoxes', {'elements': [ref(el[0])]})['boundingBoxes3D'][0].get('boundingBox3D')
        maxz = R.zl(t['maxZ'])
        if b and abs(b['zMax'] - maxz) > 0.25:
            skriv(f'  OBS: högsta punkten blev {b["zMax"]:.2f} m, väntat {maxz:.2f} m.')
        if b:
            skriv(f'  Höjderna i 3D: {b["zMin"]:.2f}–{b["zMax"]:.2f} m (marken {lagst:.2f}–{maxz:.2f} m, underkanten på {level:.2f} m).')
    except Exception as e:
        skriv(f'  Kontrollen av höjden gick inte att göra: {e}')


@steg('Höjdkurvorna i plan')
def kurvor(p, R, idx):
    k = (p.get('terrang') or {}).get('kurvor') or []
    if not k:
        skriv('Inga kurvor.')
        return
    data, nycklar = [], []
    for i, ku in enumerate(k):
        pts = [R.xy(*q) for q in ku['pts']]
        if len(pts) < 2:
            continue
        if ku.get('sluten') and pts[0] != pts[-1]:
            pts.append(pts[0])
        data.append({'coordinates': [c2(q) for q in pts], 'layerIndex': idx})
        nycklar.append(f'{i}')
    skapa('CreatePolylines', 'polylinesData', data, nycklar, 'kurva')
    # en höjdtext på kurvorna med hel meter, mitt på kurvan
    texter, tn = [], []
    for i, ku in enumerate(k):
        z = ku.get('z')
        if z is None or abs(z - round(z)) > 1e-6 or len(ku['pts']) < 2:
            continue
        q = R.xy(*ku['pts'][len(ku['pts']) // 2])
        texter.append({'coordinate': c2(q), 'text': f'{z:.0f}', 'layerIndex': idx})
        tn.append(f'{i}')
    if texter:
        skapa('CreateTexts', 'textsData', texter, tn, 'kurvtext')
    skriv(f'{len(data)} kurvor och {len(texter)} höjdtexter.')


def morf(b, R, lager_idx):
    pts = b['punkter']
    kanter = {}
    for y in b['ytor']:
        for sl in [y['yttre']] + y.get('hal', []):
            for i in range(len(sl)):
                a, c = sl[i], sl[(i + 1) % len(sl)]
                kanter[(min(a, c), max(a, c))] = kanter.get((min(a, c), max(a, c)), 0) + 1
    sluten = all(n == 2 for n in kanter.values())
    poly = []
    for y in b['ytor']:
        d = {'vertexIds': y['yttre']}
        if y.get('hal'):
            d['holes'] = [{'vertexIds': h} for h in y['hal']]
        poly.append(d)
    return {'basePoint': {'x': 0.0, 'y': 0.0, 'z': 0.0}, 'layerIndex': lager_idx, 'floorIndex': VANING,
            'body': {'bodyType': 'Solid' if sluten else 'Surface', 'edgeDefault': 'HardVisible',
                     'vertices': [{'x': x, 'y': y, 'z': round(R.zl(z), 4)} for (x, y, z) in pts], 'polygons': poly}}


@steg('Byggnaderna')
def byggnader(p, R, idx):
    mod = p.get('byggnadsmodeller') or []
    data, nycklar, skiss, sn = [], [], [], []
    for b in mod:
        if b.get('roll') == 'skiss':
            skiss.append(morf(b, R, idx[LAGER['skiss']]))
            sn.append(b['id'])
        else:
            data.append(morf(b, R, idx[LAGER['byggnader']]))
            nycklar.append(b['id'])
    if data:
        skapa('CreateMorphs', 'morphsData', data, nycklar, 'byggnad')
    if skiss:
        skapa('CreateMorphs', 'morphsData', skiss, sn, 'skiss')
    # hus utan höjd i laserdatan: fotavtrycket
    fot, fn = [], []
    for i, b in enumerate(p.get('byggnader') or []):
        if b.get('hojd') is None and b.get('fotavtryck'):
            pts = [R.xy(*q) for q in b['fotavtryck']]
            fot.append({'coordinates': [c2(q) for q in pts + pts[:1]], 'layerIndex': idx[LAGER['fotavtryck']]})
            fn.append(str(b.get('id') or i))
    if fot:
        skapa('CreatePolylines', 'polylinesData', fot, fn, 'fotavtryck')
    skriv(f'{len(data)} byggnader som morfer, {len(skiss)} skissade kroppar, {len(fot)} hus utan höjd som fotavtryck.')


@steg('Fastighetsgränserna')
def fastigheter(p, R, idx):
    f = p.get('fastigheter')
    if not f:
        skriv('Inga fastighetsgränser i platsen.')
        return
    data, nycklar, osakra = [], [], 0
    for i, g in enumerate(f.get('granser') or []):
        pts = [R.xy(*q) for q in g['pts']]
        if len(pts) < 2:
            continue
        o = g.get('osakerhet')
        lag = LAGER['osakra'] if o is not None and o > OSAKER else LAGER['granser']
        osakra += lag == LAGER['osakra']
        data.append({'coordinates': [c2(q) for q in pts], 'layerIndex': idx[lag]})
        nycklar.append(f'g{i}')
    # gränspunkterna som ett litet kryss
    for i, q in enumerate(f.get('punkter') or []):
        x, y = R.xy(q['x'], q['y'])
        for j, (dx, dy) in enumerate([(0.25, 0.25), (0.25, -0.25)]):
            data.append({'coordinates': [c2((x - dx, y - dy)), c2((x + dx, y + dy))], 'layerIndex': idx[LAGER['granser']]})
            nycklar.append(f'p{i}.{j}')
    skapa('CreatePolylines', 'polylinesData', data, nycklar, 'grans')
    texter, tn = [], []
    for i, y in enumerate(f.get('ytor') or []):
        if y.get('ankare'):
            texter.append({'coordinate': c2(R.xy(*y['ankare'])), 'text': y.get('etikett') or y.get('beteckning') or '',
                           'layerIndex': idx[LAGER['gransinfo']]})
            tn.append(f'{i}')
    if texter:
        skapa('CreateTexts', 'textsData', texter, tn, 'beteckning')
    skriv(f'{len(f.get("granser") or [])} gränser ({osakra} osäkrare än {OSAKER:.0f} m på eget lager), '
          f'{len(f.get("punkter") or [])} gränspunkter, {len(texter)} beteckningar.')
    if f.get('varning'):
        skriv('OBS: ' + f['varning'])


TRAD_3D = '\n'.join([
    'DEFINE MATERIAL "HK Trad stam" 1, 0.36, 0.26, 0.18',
    'DEFINE MATERIAL "HK Trad barr" 1, 0.16, 0.32, 0.18',
    'DEFINE MATERIAL "HK Trad lov" 1, 0.33, 0.50, 0.22',
    'stam = MIN(0.25, krona * 0.06)',
    'IF art = "gran" OR art = "tall" THEN',
    '  hs = hojd * 0.25',
    'ELSE',
    '  hs = hojd * 0.35',
    'ENDIF',
    'MATERIAL "HK Trad stam"',
    'CYLIND hs, stam',
    'ADDZ hs',
    'IF art = "gran" OR art = "tall" THEN',
    '  MATERIAL "HK Trad barr"',
    'ELSE',
    '  MATERIAL "HK Trad lov"',
    'ENDIF',
    'IF art = "gran" THEN',
    '  CONE hojd - hs, krona / 2, 0, 90, 90',
    'ELSE',
    '  IF art = "tall" THEN',
    '    ADDZ (hojd - hs) * 0.35',
    '    CONE (hojd - hs) * 0.65, krona / 2, krona * 0.1, 90, 90',
    '    DEL 1',
    '  ELSE',
    '    ADDZ (hojd - hs) / 2',
    '    MULZ (hojd - hs) / krona',
    '    SPHERE krona / 2',
    '    DEL 2',
    '  ENDIF',
    'ENDIF',
    'DEL 1'])


def traddel():
    del_data = {
        'name': TRADDEL, 'path': f'Hojdkurvor/{TRADDEL}.gsm', 'a': 4.0, 'b': 4.0,
        'parameters': [
            {'name': 'hojd', 'type': 'Length', 'value': 12.0, 'description': 'Höjd'},
            {'name': 'krona', 'type': 'Length', 'value': 4.0, 'description': 'Kronans bredd'},
            {'name': 'art', 'type': 'String', 'value': 'lov', 'description': 'Art (gran, tall, lov, bjork)'}],
        'script2D': 'CIRCLE2 0, 0, krona / 2\nHOTSPOT2 0, 0\nLINE2 -0.3, 0, 0.3, 0\nLINE2 0, -0.3, 0, 0.3',
        'script3D': TRAD_3D}
    # steg 0: "Modellelement" i svenskt bibliotek, "Model Element" i engelskt
    for f in [{'parentName': n} for n in ['Modellelement', 'Model Element', 'Objekt', 'Object']]:
        svar = tapir('CreateLibraryParts', {'libraryParts': [dict(del_data, **f)], 'overwriteExisting': True})
        r = (svar.get('libraryParts') or [{}])[0]
        if 'error' not in r:
            return f
    raise Fel('biblioteksdelen HK Trad gick inte att skapa (ingen förälder fungerade).')


@steg('Träden')
def trad(p, R, idx):
    t = p.get('trad') or []
    if not t:
        skriv('Inga träd i platsen.')
        return
    f = traddel()
    skriv(f'Biblioteksdelen {TRADDEL} skapad ({list(f.values())[0]}).')
    data, nycklar = [], []
    for i, tr in enumerate(t):
        x, y = R.xy(tr['x'], tr['y'])
        art = tr.get('art') or 'lov'
        art = art if art in ('gran', 'tall', 'bjork') else 'lov'
        h, k = max(1.0, tr.get('hojd') or 8), max(0.5, tr.get('krona') or 3)
        data.append({'libraryPartName': TRADDEL, 'coordinates': {'x': round(x, 3), 'y': round(y, 3), 'z': round(R.z(tr['mark']), 3)},
                     'angle': math.radians(tr.get('vrid') or 0), 'layerIndex': idx, 'floorIndex': VANING,
                     'dimensions': {'x': k, 'y': k, 'z': h},
                     'parameters': [{'name': 'hojd', 'value': h}, {'name': 'krona', 'value': k}, {'name': 'art', 'value': art}]})
        nycklar.append(f'{i}')
    skapa('CreateObjects', 'objectsData', data, nycklar, 'trad')
    arter = {}
    for d in data:
        a = d['parameters'][2]['value']
        arter[a] = arter.get(a, 0) + 1
    skriv(f'{len(data)} träd: ' + ', '.join(f'{a} {n}' for a, n in sorted(arter.items())) + '. Byt dem mot proxies med Hojdkurvor_byt_till_proxies.')


@steg('Vattnet och strandlinjen')
def vatten(p, R, idx, ytid):
    v = p.get('vatten') or []
    data, nycklar = [], []
    for i, y in enumerate(v):
        if y.get('nivaLokal') is None or not y.get('ringar'):
            continue
        d = {'floorIndex': VANING, 'layerIndex': idx[LAGER['vatten']], 'level': round(R.zl(y['nivaLokal']) + VATTEN_OVER, 3),
             'thickness': VATTEN_TJOCK, 'referencePlaneLocation': 'Top',
             'polygonCoordinates': [c2(q) for q in y['ringar'][0]]}
        if len(y['ringar']) > 1:
            d['holes'] = [{'polygonOutline': [c2(q) for q in h]} for h in y['ringar'][1:]]
        if ytid.get('HK Vatten'):
            d['topMaterial'] = {'overridden': True, 'attributeId': ytid['HK Vatten']}
        data.append(d)
        nycklar.append(f'{i}')
    if data:
        skapa('CreateSlabs', 'slabsData', data, nycklar, 'vatten')
    s = p.get('strandlinje') or []
    linjer, ln = [], []
    for i, l in enumerate(s):
        pts = [tuple(q) for q in l['pts']]
        if len(pts) < 2:
            continue
        if l.get('sluten'):
            pts.append(pts[0])
        linjer.append({'coordinates': [c2(q) for q in pts], 'layerIndex': idx[LAGER['strand']]})
        ln.append(f'{i}')
    if linjer:
        skapa('CreatePolylines', 'polylinesData', linjer, ln, 'strand')
    namn = [y['namn'] for y in v if y.get('namn')]
    skriv(f'{len(data)} vattenytor{(" (" + ", ".join(namn[:5]) + ")") if namn else ""}, {len(linjer)} strandlinjer.')


@steg('Stompunkterna')
def stompunkter(p, R, idx):
    sp = p.get('stompunkter') or []
    if not sp:
        skriv('Inga stompunkter.')
        return
    data, nycklar, texter, tn = [], [], [], []
    for i, s in enumerate(sp):
        x, y = R.xy(s['x'], s['y'])
        for j, (dx, dy) in enumerate([(0.3, 0.0), (0.0, 0.3)]):
            data.append({'coordinates': [c2((x - dx, y - dy)), c2((x + dx, y + dy))], 'layerIndex': idx})
            nycklar.append(f'{i}.{j}')
        z = s.get('z')
        texter.append({'coordinate': c2((x + 0.4, y + 0.4)), 'text': f'{s.get("namn") or ""}' + (f' +{z:.3f}' if z is not None else ''), 'layerIndex': idx})
        tn.append(f'{i}')
    skapa('CreatePolylines', 'polylinesData', data, nycklar, 'stompunkt')
    skapa('CreateTexts', 'textsData', texter, tn, 'stompunkttext')
    skriv(f'{len(sp)} stompunkter.')


@steg('Källor och licens')
def kallor(p, idx):
    a = p['archicad']
    rader = [f'Platsen från Höjdkurvor ({p.get("kalla", "")}), {p.get("skapad", "")[:10]}.', p.get('licens', '')]
    f = p.get('fastigheter')
    if f and f.get('varning'):
        rader.append(f['varning'])
    skapa('CreateTexts', 'textsData', [{'coordinate': {'x': 0.0, 'y': -5.0}, 'text': '\n'.join(r for r in rader if r), 'layerIndex': idx}],
          ['licens'], 'info')
    tapir('SetProjectData', {'values': [{'name': PROJEKTDATA, 'content': json.dumps({
        'projekt': p.get('projekt'), 'kalla': p.get('kalla'), 'skapad': p.get('skapad'), 'inlast': time.strftime('%Y-%m-%d %H:%M'),
        'skript': SKRIPTVERSION, 'origo': a['origo'], 'epsg': a['epsg'], 'antal': SKAPADE}, ensure_ascii=False)}]})
    skriv('Licenstexten ligger på lagret HK Info, och platsen är noterad i projektdata (hojdkurvor/plats).')


def importera(p, R, mapp):
    idx = lager()
    if idx is None:
        return
    placering(p)
    ytid = ytor(p, mapp) or {}
    mark(p, R, idx.get(LAGER['mark']), ytid)
    kurvor(p, R, idx.get(LAGER['kurvor']))
    byggnader(p, R, idx)
    fastigheter(p, R, idx)
    trad(p, R, idx.get(LAGER['trad']))
    vatten(p, R, idx, ytid)
    stompunkter(p, R, idx.get(LAGER['stompunkter']))
    kallor(p, idx.get(LAGER['info']))


def main():
    skriv(f'{SKRIPTNAMN} {SKRIPTVERSION}  {time.strftime("%Y-%m-%d %H:%M")}')
    rapportmapp = None
    try:
        fil = valj_fil()
        skriv(f'Platsen: {fil}')
        p, mapp, rapportmapp = las_paket(fil)
        pr = p.get('projekt') or {}
        skriv(f'{pr.get("namn") or "(inget namn)"}{", " + pr["kommun"] if pr.get("kommun") else ""}; {p.get("kalla", "")}, {p.get("skapad", "")[:16]}')
    except Exception as e:
        skriv(f'FEL: {e}')
        return
    R = Ram(p)
    info()
    if vaning(R):
        importera(p, R, mapp)
    else:
        RESULTAT[-1] = (RESULTAT[-1][0], 'FEL', RESULTAT[-1][2])
        skriv('Inget lästes in.')

    skriv('\n== Sammanfattning ==')
    for namn, status, tid in RESULTAT:
        skriv(f'{status:3}  {tid:6.1f} s  {namn}')
    skriv('Element med Höjdkurvor-id: ' + ', '.join(f'{k} {n}' for k, n in SKAPADE.items()))
    a = p['archicad']
    if a['origo']['lokal'][0] or a['origo']['lokal'][1]:
        skriv(f'OBS: projektets origo är utsnittets nedre vänstra hörn. De lokala DXF-filerna från Höjdkurvor ligger '
              f'({-a["origo"]["lokal"][0]:.3f}, {-a["origo"]["lokal"][1]:.3f}) därifrån.')
    skriv('Titta i 3D: ortofotot på marken, husen på marken, träden och vattnet.')

    if rapportmapp:
        rapport = os.path.join(rapportmapp, 'hojdkurvor_archicad_rapport.txt')
        try:
            with open(rapport, 'w', encoding='utf-8') as f:
                f.write('\n'.join(RAPPORT))
            print(f'\nRapporten är sparad i {rapport}')
        except Exception as e:
            print(f'Rapporten kunde inte sparas: {e}')


if __name__ == '__main__':
    main()
