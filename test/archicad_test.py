# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
'''
Skriptet för Archicad (archicad/Hojdkurvor_las_in_platsen.py) mot ett låtsas-Archicad.

Kör med: python3 test/archicad_test.py

Provpaketet skrivs av test/archicad.test.js (--skriv). Låtsas-Archicad svarar på Tapirs kommandon,
håller reda på elementen, lagren och Höjdkurvor-id:na, och prövar varje anrop mot Tapir 2.2.0:s
schema (test/data/tapir-2.2.0-schema.json) om jsonschema finns (pip install jsonschema).
Skriptet körs två gånger: andra gången ska elementen från den första bytas ut, och ett element
utan Höjdkurvor-id (ritat för hand) ska stå kvar.
'''
import json
import os
import subprocess
import sys
import tempfile
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKRIPT = os.path.join(ROT, 'archicad', 'Hojdkurvor_las_in_platsen.py')
SCHEMA = json.load(open(os.path.join(ROT, 'test', 'data', 'tapir-2.2.0-schema.json'), encoding='utf-8'))

try:
    import jsonschema
except ImportError:
    jsonschema = None
    print('OBS: jsonschema saknas, anropen prövas inte mot Tapirs schema (pip install jsonschema).')


def validera(kommando, param):
    if not jsonschema:
        return []
    k = SCHEMA['kommandon'].get(kommando)
    if not k:
        return [f'{kommando}: finns inte i schemat']
    s = k['inputSchema']
    if s is None:
        return [] if not param else [f'{kommando}: tar inga parametrar']
    schema = dict(SCHEMA['definitioner'], **s)
    v = jsonschema.Draft7Validator(schema)
    return [f'{kommando}: {"/".join(str(x) for x in e.absolute_path)}: {e.message[:200]}' for e in v.iter_errors(param)][:5]


class Archicad:
    def __init__(self):
        self.lager = [{'name': 'Arkitektur', 'index': 1, 'isHidden': False, 'isLocked': False}]
        self.element = {}     # guid -> {typ, lager, userData, data}
        self.anrop = []
        self.fel = []
        self.ytor = {}
        self.geo = None
        self.plats = None
        self.projektdata = {}
        self.bibliotek = []
        self.hojdfaktor = {}      # biblioteksdel -> 3D-höjd / ZZYZX
        # som ägarens projekt 8 december: ingen våning på Z 0, våning 0 på 4 m
        self.vaningar = [{'index': -1, 'floorId': 1, 'level': 3.0, 'name': 'GRUNDPLAN'}, {'index': 0, 'floorId': 2, 'level': 4.0, 'name': 'PLAN 01'},
                         {'index': 1, 'floorId': 3, 'level': 7.0, 'name': 'PLAN 02'}, {'index': 2, 'floorId': 4, 'level': 10.0, 'name': 'TAKPLAN'}]

    def nytt(self, typ, d):
        g = str(uuid.uuid4()).upper()
        self.element[g] = {'typ': typ, 'lager': d.get('layerIndex', 1), 'userData': {}, 'data': d,
                           'vaning': d.get('floorIndex', d.get('floorInd'))}
        return {'elementId': {'guid': g}}

    def svar(self, kommando, p):
        self.anrop.append(kommando)
        self.fel += validera(kommando, p)
        if kommando == 'GetAddOnVersion':
            return {'version': '2.2.0'}
        if kommando == 'GetArchicadReleaseInfo':
            return {'version': 29, 'buildNumber': 3000, 'languageCode': 'SWE'}
        if kommando == 'GetStories':
            v = sorted(self.vaningar, key=lambda x: x['index'])
            return {'firstStory': v[0]['index'], 'lastStory': v[-1]['index'], 'actStory': 0, 'skipNullFloor': False, 'stories': [dict(x) for x in v]}
        if kommando == 'InsertStory':
            # under den lägsta: ingen annan våning flyttas (Tapirs InsertStory i 2.2.0)
            ref_ = next(x for x in self.vaningar if x['index'] == p['storyIndex'])
            assert p['position'] == 'Below' and ref_['index'] == min(x['index'] for x in self.vaningar), 'bara under den lägsta'
            ny = {'index': ref_['index'] - 1, 'floorId': max(x['floorId'] for x in self.vaningar) + 1,
                  'level': ref_['level'] - p.get('height', 3.0), 'name': p.get('name', '')}
            self.vaningar.append(ny)
            return {'story': dict(ny)}
        if kommando == 'GetAttributesByType':
            return {'attributes': [dict(l, attributeId={'guid': str(uuid.uuid5(uuid.NAMESPACE_DNS, l['name'])).upper()}) for l in self.lager]}
        if kommando == 'CreateLayers':
            ut = []
            for l in p['layerDataArray']:
                if any(x['name'] == l['name'] for x in self.lager):
                    ut.append({'error': {'code': 1, 'message': 'finns redan'}})
                    continue
                self.lager.append({'name': l['name'], 'index': len(self.lager) + 1, 'isHidden': l.get('isHidden', False), 'isLocked': l.get('isLocked', False)})
                ut.append({'attributeId': {'guid': str(uuid.uuid4())}})
            return {'attributeIds': ut}
        if kommando == 'GetDetailsOfElements':
            li = set(p['filter']['layerIndices'])
            falt = set(p.get('fields') or [])
            ut = []
            for g, e in self.element.items():
                if e['lager'] not in li:
                    continue
                d = {'elementId': {'elementId': {'guid': g}}, 'type': e['typ']}
                if 'floorIndex' in falt:
                    d['floorIndex'] = e['vaning'] if e['vaning'] is not None else 0
                if 'details' in falt and e['typ'] == 'Object':
                    o = e['data']
                    d['details'] = {'libPart': {'name': o['libraryPartName'], 'parentUnID': {}, 'ownUnID': {}},
                                    'origin': dict(o['coordinates']), 'dimensions': dict(o.get('dimensions') or {'x': 1, 'y': 1, 'z': 1}),
                                    'angle': o.get('angle', 0.0)}
                ut.append(d)
            return {'detailsOfElements': ut}
        if kommando == 'GetGDLParametersOfElements':
            ut = []
            for x in p['elements']:
                o = self.element[x['elementId']['guid']]['data']
                par = {q['name']: q['value'] for q in o.get('parameters') or []}
                par.update(o.get('gdl') or {})
                ut.append({'parameters': [{'name': n, 'value': par[n]} for n in p.get('parameterNames', par) if n in par]})
            return {'gdlParametersOfElements': ut}
        if kommando == 'GetProjectData':
            return {'values': [{'name': n, 'content': self.projektdata[n]} if n in self.projektdata
                               else {'error': {'code': 1, 'message': 'saknas'}} for n in p['names']]}
        if kommando == 'GetElementUserData':
            return {'elementUserData': [{'userData': [{'key': k, 'value': v} for k, v in self.element.get(x['elementId']['guid'], {}).get('userData', {}).items()]} for x in p['elements']]}
        if kommando == 'SetElementUserData':
            for x in p['elementUserData']:
                for u in x['userData']:
                    self.element[x['elementId']['guid']]['userData'][u['key']] = u['value']
            return {'executionResults': [{'success': True} for _ in p['elementUserData']]}
        if kommando == 'DeleteElements':
            for x in p['elements']:
                self.element.pop(x['elementId']['guid'], None)
            return {'executionResults': [{'success': True} for _ in p['elements']]}
        if kommando == 'SetGeoLocation':
            self.geo = p
            return {}
        if kommando == 'SetPlaceSettings':
            self.plats = p['placeInfo']
            return {'placeInfo': p['placeInfo']}
        if kommando == 'GetSurveyPointTransformation':
            import math
            n = self.geo['projectLocation']['north'] if self.geo else math.pi / 2
            v = math.pi / 2 - n
            return {'projectToSurvey': [math.cos(v), -math.sin(v), 0, 0, math.sin(v), math.cos(v), 0, 0, 0, 0, 1, 0]}
        if kommando == 'AddFilesToEmbeddedLibrary':
            for f in p['files']:
                assert os.path.isfile(f['inputPath']), f['inputPath']
                self.bibliotek.append(f['outputPath'])
            return {'executionResults': [{'success': True}]}
        if kommando == 'CreateSurfaces':
            ut = []
            for s in p['surfaceDataArray']:
                self.ytor[s['name']] = s
                ut.append({'attributeId': {'guid': str(uuid.uuid5(uuid.NAMESPACE_DNS, 'yta' + s['name'])).upper()}})
            return {'attributeIds': ut}
        if kommando == 'CreateLibraryParts':
            return {'libraryParts': [{'name': d['name'], 'path': d.get('path')} for d in p['libraryParts']]}
        typer = {'CreateMeshes': ('Mesh', 'meshesData'), 'CreatePolylines': ('Polyline', 'polylinesData'), 'CreateTexts': ('Text', 'textsData'),
                 'CreateMorphs': ('Morph', 'morphsData'), 'CreateObjects': ('Object', 'objectsData'), 'CreateSlabs': ('Slab', 'slabsData')}
        if kommando in typer:
            typ, falt = typer[kommando]
            return {'elements': [self.nytt(typ, d) for d in p[falt]]}
        if kommando == 'Get3DBoundingBoxes':
            ut = []
            for x in p['elements']:
                e = self.element[x['elementId']['guid']]
                if e['typ'] == 'Mesh':
                    d = e['data']
                    zs = [q['z'] for q in d['polygonCoordinates']] + [s['coordinates'][0]['z'] for s in d['sublines']]
                    ut.append({'boundingBox3D': {'xMin': 0, 'yMin': 0, 'zMin': d['level'] - d['skirtLevel'], 'xMax': 1, 'yMax': 1, 'zMax': d['level'] + max(zs)}})
                elif e['typ'] == 'Object':
                    # 3D-höjden = ZZYZX × delens egen faktor (en Enscape-proxy är inte alltid lika hög som ZZYZX)
                    o = e['data']
                    z0 = o['coordinates'].get('z', 0)
                    h = (o.get('dimensions') or {}).get('z', 1) * self.hojdfaktor.get(o['libraryPartName'], 1.0)
                    ut.append({'boundingBox3D': {'xMin': 0, 'yMin': 0, 'zMin': z0, 'xMax': 1, 'yMax': 1, 'zMax': z0 + h}})
                else:
                    ut.append({'boundingBox3D': {'xMin': 0, 'yMin': 0, 'zMin': 0, 'xMax': 1, 'yMax': 1, 'zMax': 1}})
            return {'boundingBoxes3D': ut}
        if kommando == 'SetProjectData':
            for v in p['values']:
                self.projektdata[v['name']] = v['content']
            return {}
        self.fel.append(f'{kommando}: okänt kommando i låtsas-Archicad')
        return {'error': {'code': 1, 'message': 'okänt'}}


AC = Archicad()


class Hanterare(BaseHTTPRequestHandler):
    def do_POST(self):
        d = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert d['command'] == 'API.ExecuteAddOnCommand'
        p = d['parameters']
        res = AC.svar(p['addOnCommandId']['commandName'], p['addOnCommandParameters'])
        data = json.dumps({'succeeded': True, 'result': {'addOnCommandResponse': res}}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


def main():
    mapp = tempfile.mkdtemp(prefix='hk_archicad_')
    subprocess.run(['node', os.path.join(ROT, 'test', 'archicad.test.js'), '--skriv', mapp], check=True, stdout=subprocess.DEVNULL)
    srv = ThreadingHTTPServer(('127.0.0.1', 0), Hanterare)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = srv.server_address[1]

    def kor():
        r = subprocess.run([sys.executable, SKRIPT, '--port', str(port), '--plats', os.path.join(mapp, 'plats.json'), '--ingen-dialog'],
                           capture_output=True, text=True, timeout=300)
        if r.returncode != 0 or 'FEL' in r.stdout:
            print(r.stdout[-4000:], r.stderr[-3000:])
        assert r.returncode == 0
        assert '\nFEL' not in r.stdout and 'FEL:' not in r.stdout, 'skriptet skrev ett fel'
        return r.stdout

    # skriptets ram mot Höjdkurvors (vridning och egen nollpunkt)
    import importlib.util
    spec = importlib.util.spec_from_file_location('hkskript', SKRIPT)
    sys_argv, sys.argv = sys.argv, ['x']
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    sys.argv = sys_argv
    k = json.load(open(os.path.join(mapp, 'kontroll.json'), encoding='utf-8'))
    R = mod.Ram(k)
    for q in k['prov']:
        x, y = R.xy(*q['zon'])
        assert abs(x - q['ac'][0]) < 1e-6 and abs(y - q['ac'][1]) < 1e-6, (x, y, q)

    ut1 = kor()
    assert not AC.fel, '\n'.join(AC.fel[:20])
    per = lambda: {t: sum(1 for e in AC.element.values() if e['typ'] == t) for t in {e['typ'] for e in AC.element.values()}}
    forsta = per()
    print('Första körningen:', forsta)
    assert forsta.get('Mesh') == 1 and forsta.get('Morph') == 1 and forsta.get('Object') == 2 and forsta.get('Slab') == 1, forsta
    assert all(NY in e['userData'] for e in AC.element.values() for NY in ['hojdkurvor.id']), 'alla element har ett Höjdkurvor-id'
    lagernamn = {l['index']: l['name'] for l in AC.lager}
    assert all(lagernamn[e['lager']].startswith('HK ') for e in AC.element.values())
    assert any(l['name'] == 'HK Proxies' and l['isHidden'] for l in AC.lager), 'HK Proxies är dolt'
    # georefereringen och nord
    g = AC.geo
    assert abs(g['projectLocation']['north'] - 1.5707963) < 1e-6
    assert g['surveyPoint']['geoReferencingParameters']['crsName'] == 'EPSG:3010'
    assert g['surveyPoint']['geoReferencingParameters']['mapZone'] == '16 30'
    assert AC.plats['timeZoneInMinutes'] == 60 and AC.plats['sumTime'] is False
    # ortofotot och texturen
    assert AC.bibliotek and AC.bibliotek[0].startswith('Hojdkurvor/hk_ortofoto_')
    t = AC.ytor['HK Ortofoto']['texture']
    assert abs(t['xSize'] - 200) < 1e-6 and abs(t['ySize'] - 150) < 1e-6
    # våningen Nollplan på Z 0 skapades under den lägsta, ingen annan våning flyttades, och allt ligger på den
    noll = [v for v in AC.vaningar if v['level'] == 0]
    assert len(noll) == 1 and noll[0]['name'] == 'Nollplan' and noll[0]['index'] == -2, AC.vaningar
    assert [v['level'] for v in sorted(AC.vaningar, key=lambda v: v['index'])] == [0.0, 3.0, 4.0, 7.0, 10.0]
    assert all(e['vaning'] == -2 for e in AC.element.values()), {e['typ']: e['vaning'] for e in AC.element.values()}
    assert 'Ny våning Nollplan' in ut1
    # marken: referensplanet på Z 0 utan kjol, höjderna relativt det
    mesh = next(e['data'] for e in AC.element.values() if e['typ'] == 'Mesh')
    # (provplatsen har Z0 = 100 och marken går under Z 0, så referensplanet hamnar under den lägsta punkten)
    lagst = min(q['z'] for q in mesh['polygonCoordinates'] + [sl['coordinates'][0] for sl in mesh['sublines']]) + mesh['level']
    assert mesh['skirtLevel'] == 0
    assert (mesh['level'] == 0) if lagst >= 0 else (mesh['level'] < lagst and 'under Z 0' in ut1), (mesh['level'], lagst)
    assert all(q['z'] >= 0 for q in mesh['polygonCoordinates'])
    assert mesh['topMaterial']['overridden']
    # vattnet med nivån
    slab = next(e['data'] for e in AC.element.values() if e['typ'] == 'Slab')
    assert slab['referencePlaneLocation'] == 'Top'
    # trädet: z relativt Z0 = 100
    tr = sorted((e['data'] for e in AC.element.values() if e['typ'] == 'Object'), key=lambda d: d['coordinates']['x'])
    assert abs(tr[0]['coordinates']['z'] - 1.2) < 1e-6 and abs(tr[0]['coordinates']['x'] - 20) < 1e-6
    assert tr[0]['parameters'][2]['value'] == 'gran' and tr[1]['parameters'][2]['value'] == 'lov', 'arterna'
    assert 'hojdkurvor/plats' in AC.projektdata
    rapport = os.path.join(mapp, 'hojdkurvor_archicad_rapport.txt')
    assert os.path.isfile(rapport), 'rapporten bredvid plats.json'

    # ett element ritat för hand på ett HK-lager, utan Höjdkurvor-id
    hk = next(l['index'] for l in AC.lager if l['name'] == 'HK Höjdkurvor')
    AC.nytt('Polyline', {'layerIndex': hk})
    ut2 = kor()
    andra = per()
    print('Andra körningen:', andra)
    assert andra.get('Polyline') == forsta.get('Polyline') + 1, 'det egna elementet står kvar och inget dubbleras'
    assert {k: v for k, v in andra.items() if k != 'Polyline'} == {k: v for k, v in forsta.items() if k != 'Polyline'}
    assert 'Tog bort' in ut2 and 'egna element' in ut2
    assert len(AC.vaningar) == 5 and 'Hemvåning: Nollplan' in ut2, 'ingen ny våning andra gången'
    assert all(e['vaning'] == -2 for e in AC.element.values() if e['vaning'] is not None), 'allt utom det egna elementet på Nollplan'

    # Z 0 mellan två våningar: skriptet lägger inte in en våning där och läser inte in något
    AC.vaningar = [{'index': -1, 'floorId': 1, 'level': -3.0, 'name': 'KÄLLARE'}, {'index': 0, 'floorId': 2, 'level': 0.5, 'name': 'PLAN 01'}]
    fore = len(AC.element)
    r = subprocess.run([sys.executable, SKRIPT, '--port', str(port), '--plats', os.path.join(mapp, 'plats.json'), '--ingen-dialog'],
                       capture_output=True, text=True, timeout=300)
    assert r.returncode == 0 and 'Inget lästes in' in r.stdout and 'Våningsinställningar' in r.stdout, r.stdout[-2000:]
    assert len(AC.element) == fore and len(AC.vaningar) == 2

    # en befintlig våning på Z 0 blir hemvåning, och mark över Z 0 får referensplanet på 0 utan kjol
    AC.vaningar = [{'index': -2, 'floorId': 7, 'level': 0.0, 'name': 'NOLLPLAN'}, {'index': -1, 'floorId': 1, 'level': 3.0, 'name': 'GRUNDPLAN'}]
    pl = json.load(open(os.path.join(mapp, 'plats.json'), encoding='utf-8'))
    t = pl['terrangTin']
    lyft = 1.0 - t['minZ']
    t['kontur'] = [[x, y, z + lyft] for x, y, z in t['kontur']]
    t['punkter'] = [[x, y, z + lyft] for x, y, z in t['punkter']]
    t['minZ'] += lyft
    t['maxZ'] += lyft
    hog = os.path.join(mapp, 'plats_hog.json')
    json.dump(pl, open(hog, 'w', encoding='utf-8'))
    r = subprocess.run([sys.executable, SKRIPT, '--port', str(port), '--plats', hog, '--ingen-dialog'], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0 and 'Hemvåning: NOLLPLAN' in r.stdout, r.stdout[-2000:]
    mesh = next(e for e in AC.element.values() if e['typ'] == 'Mesh')
    assert mesh['data']['level'] == 0 and mesh['data']['skirtLevel'] == 0 and mesh['vaning'] == -2, (mesh['data']['level'], mesh['vaning'])
    assert len(AC.vaningar) == 2
    assert not AC.fel, '\n'.join(AC.fel[:20])
    print(f'{len(AC.anrop)} anrop, {len(set(AC.anrop))} olika kommandon' + (', alla enligt Tapir 2.2.0:s schema' if jsonschema else ''))
    print('archicad_test: OK')
    srv.shutdown()
    import shutil
    shutil.rmtree(mapp, ignore_errors=True)


if __name__ == '__main__':
    main()
