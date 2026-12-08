# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
'''
Proxybytet (archicad/Hojdkurvor_byt_till_proxies.py) mot låtsas-Archicad i test/archicad_test.py.

Kör med: python3 test/archicad_proxy_test.py

Platsen läses först in med det vanliga skriptet. Sedan läggs fler enkla träd, några proxies på HK Proxies (en
Enscape-proxy vars 3D-höjd inte är ZZYZX, en dubblett och en utan höjd i 3D) och ett eget objekt på HK Träd proxy.
Bytet körs med en given koppling, en gång till (samma resultat, inga dubbletter) och utan koppling (den sparade).
'''
import json
import math
import os
import subprocess
import sys
import tempfile
import threading
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import archicad_test as at  # noqa: E402

ROT = at.ROT
LAS = os.path.join(ROT, 'archicad', 'Hojdkurvor_las_in_platsen.py')
BYT = os.path.join(ROT, 'archicad', 'Hojdkurvor_byt_till_proxies.py')


def main():
    AC = at.AC = at.Archicad()
    AC.vaningar = [{'index': 0, 'floorId': 1, 'level': 0.0, 'name': 'Nollplan'}]
    mapp = tempfile.mkdtemp(prefix='hk_proxy_')
    subprocess.run(['node', os.path.join(ROT, 'test', 'archicad.test.js'), '--skriv', mapp], check=True, stdout=subprocess.DEVNULL)
    srv = ThreadingHTTPServer(('127.0.0.1', 0), at.Hanterare)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    port = str(srv.server_address[1])

    def kor(skript, *extra):
        r = subprocess.run([sys.executable, skript, '--port', port, '--ingen-dialog', '--rapport', mapp, *extra],
                           capture_output=True, text=True, timeout=300)
        assert r.returncode == 0, r.stderr[-3000:]
        assert 'FEL' not in r.stdout, r.stdout[-3000:]
        return r.stdout

    # inget att byta förrän platsen är inläst
    ut = kor(BYT)
    assert 'Läs in platsen' in ut and not AC.element, ut
    kor(LAS, '--plats', os.path.join(mapp, 'plats.json'))
    # inga proxies än (lagret HK Träd proxy skapas av proxybytet)
    ut = kor(BYT)
    assert 'Inga proxies på HK Proxies' in ut, ut
    lager = {l['name']: l['index'] for l in AC.lager}
    for n in ['HK Träd', 'HK Proxies', 'HK Träd proxy']:
        assert n in lager, n

    # fler enkla träd (som skriptet för inläsningen lägger dem)
    for i, (art, h) in enumerate([('gran', 18.0), ('gran', 9.0), ('tall', 14.0), ('bjork', 11.0), ('lov', 7.5), ('gran', 22.0)]):
        AC.nytt('Object', {'libraryPartName': 'HK Trad', 'layerIndex': lager['HK Träd'], 'floorIndex': 0,
                           'coordinates': {'x': 50.0 + i * 7.3, 'y': 40.0 + i * 3.1, 'z': 2.0 + i * 0.25},
                           'dimensions': {'x': 4.0, 'y': 4.0, 'z': h},
                           'parameters': [{'name': 'hojd', 'value': h}, {'name': 'krona', 'value': 4.0}, {'name': 'art', 'value': art}]})
    trad = [e['data'] for e in AC.element.values() if e['typ'] == 'Object' and e['lager'] == lager['HK Träd']]
    per_art = {}
    for t in trad:
        a = next(q['value'] for q in t['parameters'] if q['name'] == 'art')
        per_art[a] = per_art.get(a, 0) + 1
    print('Träd:', per_art)

    # proxyerna: två granar (den ena med 3D-höjd 1,2 × ZZYZX), en ek, en dubblett och en utan höjd
    def proxy(namn, z, faktor=1.0, gdl=None):
        AC.hojdfaktor[namn] = faktor
        AC.nytt('Object', {'libraryPartName': namn, 'layerIndex': lager['HK Proxies'], 'floorIndex': 0,
                           'coordinates': {'x': -50.0, 'y': -50.0, 'z': 0.0}, 'dimensions': {'x': 3.0, 'y': 3.5, 'z': z},
                           'gdl': gdl or {}})
    proxy('Enscape Gran 1', 10.0, 1.2, {'enscapeAssetId': 'a1b2'})
    proxy('Enscape Gran 2', 15.0)
    proxy('Enscape Ek', 12.0, 1.0, {'enscapeAssetId': 'c3d4'})
    proxy('Enscape Gran 2', 15.0)
    proxy('Platt symbol', 1.0, 0.0)
    eget = AC.nytt('Object', {'libraryPartName': 'Eget träd', 'layerIndex': lager['HK Träd proxy'], 'floorIndex': 0,
                              'coordinates': {'x': 1.0, 'y': 1.0, 'z': 0.0}})['elementId']['guid']

    koppling = {'gran': ['Enscape Gran 1', 'Enscape Gran 2'], 'lov': ['Enscape Ek']}
    ut1 = kor(BYT, '--koppling', json.dumps(koppling))
    assert 'Platt symbol: har ingen höjd' in ut1 and 'Enscape a1b2' in ut1, ut1
    assert 'Björk fick ingen proxy' in ut1 and 'Tall fick ingen proxy' in ut1, ut1
    assert not AC.fel, '\n'.join(AC.fel[:20])

    def proxies():
        return {g: e for g, e in AC.element.items() if e['lager'] == lager['HK Träd proxy'] and g != eget}
    p1 = proxies()
    assert len(p1) == per_art['gran'] + per_art['lov'], (len(p1), per_art)
    assert eget in AC.element, 'det egna objektet står kvar'
    # varje proxy står på ett träd av rätt sort, på trädets våning, och är lika hög som trädet i 3D
    pos = {(round(t['coordinates']['x'], 3), round(t['coordinates']['y'], 3)): t for t in trad}
    granar = set()
    for g, e in p1.items():
        d = e['data']
        t = pos[(round(d['coordinates']['x'], 3), round(d['coordinates']['y'], 3))]
        art = next(q['value'] for q in t['parameters'] if q['name'] == 'art')
        assert d['libraryPartName'] in koppling[art], (art, d['libraryPartName'])
        assert abs(d['coordinates']['z'] - t['coordinates']['z']) < 1e-9 and e['vaning'] == 0
        h3d = d['dimensions']['z'] * AC.hojdfaktor[d['libraryPartName']]
        assert abs(h3d - t['dimensions']['z']) < 1e-3, (h3d, t['dimensions']['z'])
        assert abs(d['dimensions']['x'] / d['dimensions']['y'] - 3.0 / 3.5) < 1e-3, 'A och B skalas lika'
        assert 0 <= d['angle'] < 2 * math.pi
        assert e['userData']['hojdkurvor.id'].startswith('proxy:')
        if art == 'gran':
            granar.add(d['libraryPartName'])
    assert granar == {'Enscape Gran 1', 'Enscape Gran 2'}, f'båda granarna används: {granar}'
    assert json.loads(AC.projektdata['hojdkurvor/proxykoppling']) == koppling

    # en gång till med den sparade kopplingen: samma proxies, inga dubbletter
    val1 = sorted((round(e['data']['coordinates']['x'], 3), e['data']['libraryPartName'], round(e['data']['angle'], 6)) for e in p1.values())
    ut2 = kor(BYT)
    p2 = proxies()
    val2 = sorted((round(e['data']['coordinates']['x'], 3), e['data']['libraryPartName'], round(e['data']['angle'], 6)) for e in p2.values())
    assert val1 == val2, 'samma träd får samma proxy och vridning'
    assert not set(p1) & set(p2), 'de gamla är borttagna'
    assert 'Tog bort %d proxies' % len(p1) in ut2 and '1 egna objekt' in ut2, ut2
    # ett val för en sort ersätter bara den sortens; sorter utanför platsen behåller sitt val
    AC.projektdata['hojdkurvor/proxykoppling'] = json.dumps(dict(koppling, buske=['Enscape Buske']))
    kor(BYT, '--koppling', json.dumps({'gran': ['Enscape Gran 2'], 'lov': [], 'tall': ['Enscape Ek']}))
    k = json.loads(AC.projektdata['hojdkurvor/proxykoppling'])
    assert k == {'gran': ['Enscape Gran 2'], 'lov': [], 'tall': ['Enscape Ek'], 'buske': ['Enscape Buske']}, k
    p3 = proxies()
    assert len(p3) == per_art['gran'] + per_art['tall'] and {e['data']['libraryPartName'] for e in p3.values()} == {'Enscape Gran 2', 'Enscape Ek'}
    assert os.path.isfile(os.path.join(mapp, 'hojdkurvor_proxies_rapport.txt'))
    assert not AC.fel, '\n'.join(AC.fel[:20])
    print(f'{len(AC.anrop)} anrop, {len(set(AC.anrop))} olika kommandon' + (', alla enligt Tapir 2.2.0:s schema' if at.jsonschema else ''))
    print('archicad_proxy_test: OK')
    srv.shutdown()
    import shutil
    shutil.rmtree(mapp, ignore_errors=True)


if __name__ == '__main__':
    main()
