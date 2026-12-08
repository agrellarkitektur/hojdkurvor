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
Höjdkurvor – byt till proxies

Byter de enkla träden från Höjdkurvor (HK Trad på lagret HK Träd) mot proxies, till exempel Enscape-träd.
Lägg ett exemplar av varje proxy du vill använda på lagret HK Proxies. Skriptet visar en ruta där du kryssar
i vilka proxies varje trädsort ska få (flera per sort fördelas slumpvis). Proxyerna läggs på lagret
HK Träd proxy, på samma ställe som de enkla träden och skalade till trädets höjd. De enkla träden ligger kvar.

Kör skriptet igen när du vill: proxyerna från förra gången byts ut, och kopplingen du valde sparas i
projektet. Samma träd får samma proxy och vridning varje gång (valet utgår från trädets läge).

Höjdkurvor 0.17.9, https://hojdkurvor.se/ – källkoden: https://github.com/agrellarkitektur/hojdkurvor
'''

import argparse
import json
import math
import os
import random
import time
import traceback
import urllib.request

SKRIPTNAMN = 'Höjdkurvor – byt till proxies'
SKRIPTVERSION = '0.17.9'

LAGER_TRAD = 'HK Träd'
LAGER_PROXIES = 'HK Proxies'
LAGER_UT = 'HK Träd proxy'
TRADDEL = 'HK Trad'
NYCKEL = 'hojdkurvor.id'
PREFIX = 'proxy:'                     # Höjdkurvor-id på proxyerna som skriptet lägger ut
KOPPLING = 'hojdkurvor/proxykoppling'  # projektdata: {sort: [biblioteksdel, ...]}
SATS = 1500
SORTNAMN = {'gran': 'Gran', 'tall': 'Tall', 'lov': 'Lövträd', 'bjork': 'Björk'}

_p = argparse.ArgumentParser()
_p.add_argument('--host', default='http://127.0.0.1')
_p.add_argument('--port', type=int, default=19723)
_p.add_argument('--ingen-dialog', action='store_true', help='visa inte rutan; använd --koppling eller den sparade')
_p.add_argument('--koppling', default=None, help='JSON {sort: [biblioteksdel, ...]} (för testerna)')
_p.add_argument('--rapport', default=None, help='mappen för rapporten (förval: Dokument)')
ARGS, _ = _p.parse_known_args()

# ---------------------------------------------------------------------------------------------
# Anslutning till Archicad (som i Hojdkurvor_las_in_platsen.py)
# ---------------------------------------------------------------------------------------------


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
    ut = []
    for i, x in enumerate(lista or []):
        if isinstance(x, dict) and ('error' in x or x.get('success') is False):
            ut.append(f'#{i}: {json.dumps(x.get("error", x), ensure_ascii=False)[:300]}')
    return ut


def eid(e):
    '''Elementets id som {'guid': ...}; Tapir 2.2 svarar ibland med id:t ett steg djupare.'''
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


def skriv(text=''):
    print(text, flush=True)
    RAPPORT.append(text)


def spara_rapport():
    mapp = ARGS.rapport
    if not mapp:
        for m in (os.path.join(os.path.expanduser('~'), 'Documents'), os.path.join(os.path.expanduser('~'), 'Dokument'),
                  os.path.expanduser('~')):
            if os.path.isdir(m):
                mapp = m
                break
    try:
        fil = os.path.join(mapp, 'hojdkurvor_proxies_rapport.txt')
        with open(fil, 'w', encoding='utf-8') as f:
            f.write('\n'.join(RAPPORT))
        print(f'\nRapporten är sparad i {fil}')
    except Exception as e:
        print(f'Rapporten kunde inte sparas: {e}')

# ---------------------------------------------------------------------------------------------
# Läsa modellen
# ---------------------------------------------------------------------------------------------


def lagerindex():
    return {a['name']: a['index'] for a in tapir('GetAttributesByType', {'attributeType': 'Layer'})['attributes']}


def objekt_pa_lager(index):
    svar = tapir('GetDetailsOfElements', {'filter': {'layerIndices': [int(index)]},
                                          'fields': ['elementId', 'type', 'floorIndex', 'details']})
    return [d for d in svar.get('detailsOfElements', []) if 'elementId' in d and d.get('type') == 'Object']


def parametrar(element, namn):
    '''{parameternamn: värde} per element, bara de givna namnen.'''
    ut = []
    for s in satser(element):
        svar = tapir('GetGDLParametersOfElements', {'elements': [ref(e) for e in s], 'parameterNames': namn,
                                                    'includePossibleValues': False})
        for p in svar.get('gdlParametersOfElements', []):
            ut.append({q.get('name'): q.get('value') for q in (p.get('parameters') or [])} if isinstance(p, dict) else {})
    return ut + [{}] * (len(element) - len(ut))


def hojder(element):
    ut = []
    for s in satser(element):
        for b in tapir('Get3DBoundingBoxes', {'elements': [ref(e) for e in s]})['boundingBoxes3D']:
            b = b.get('boundingBox3D') if isinstance(b, dict) else None
            ut.append((b['zMax'] - b['zMin']) if b else None)
    return ut


def id_pa(element):
    '''Höjdkurvor-id per element (None om det saknas).'''
    ut = []
    for s in satser(element):
        ud = tapir('GetElementUserData', {'elements': [ref(e) for e in s], 'keys': [NYCKEL]}).get('elementUserData', [])
        for d in ud:
            v = None
            for x in (d.get('userData') or []) if isinstance(d, dict) else []:
                if x.get('key') == NYCKEL:
                    v = x.get('value')
            ut.append(v)
    return ut + [None] * (len(element) - len(ut))


def las_trad(idx):
    obj = [o for o in objekt_pa_lager(idx) if (o.get('details', {}).get('libPart') or {}).get('name') == TRADDEL]
    par = parametrar(obj, ['art', 'hojd'])
    trad = []
    for o, p in zip(obj, par):
        d = o['details']
        org, dim = d.get('origin') or {}, d.get('dimensions') or {}
        h = p.get('hojd') or dim.get('z')
        if not h or 'x' not in org:
            continue
        trad.append({'x': org['x'], 'y': org['y'], 'z': org.get('z', 0.0), 'hojd': float(h),
                     'art': str(p.get('art') or 'lov'), 'vaning': int(o.get('floorIndex') or 0)})
    return trad


def las_proxies(idx):
    '''Proxyerna på HK Proxies, en per biblioteksdel.'''
    obj = objekt_pa_lager(idx)
    if not obj:
        return []
    h = hojder(obj)
    par = parametrar(obj, ['enscapeAssetId'])
    ut, sedda = [], set()
    for o, hh, p in zip(obj, h, par):
        d = o.get('details', {})
        namn = (d.get('libPart') or {}).get('name')
        if not namn or namn in sedda:
            continue
        sedda.add(namn)
        if not hh or hh <= 0.01:
            skriv(f'  {namn}: har ingen höjd i 3D och hoppas över.')
            continue
        ut.append({'namn': namn, 'hojd': hh, 'dim': d.get('dimensions') or {}, 'enscape': p.get('enscapeAssetId')})
    return ut


def las_koppling():
    try:
        v = tapir('GetProjectData', {'names': [KOPPLING]}).get('values', [])
        if v and isinstance(v[0], dict) and 'content' in v[0]:
            k = json.loads(v[0]['content'])
            if isinstance(k, dict):
                return {a: [n for n in (l if isinstance(l, list) else [l]) if isinstance(n, str)] for a, l in k.items()}
    except Exception:
        pass
    return {}

# ---------------------------------------------------------------------------------------------
# Rutan där kopplingen väljs
# ---------------------------------------------------------------------------------------------


def sortnamn(a):
    return SORTNAMN.get(a, a)


def dialog(sorter, proxies, forval):
    '''Kryssrutor: en rad per proxy, en kolumn per trädsort. Ger {sort: [biblioteksdel, ...]} eller None.'''
    import tkinter as tk
    from tkinter import ttk

    rot = tk.Tk()
    rot.title('Höjdkurvor – byt till proxies')
    rot.attributes('-topmost', True)
    ram = ttk.Frame(rot, padding=12)
    ram.grid(sticky='nsew')
    ttk.Label(ram, text='Kryssa i vilka proxies varje trädsort ska få. Flera per sort fördelas slumpvis,\n'
                        'och samma träd får samma proxy nästa gång.').grid(row=0, column=0, columnspan=len(sorter) + 1,
                                                                            sticky='w', pady=(0, 10))
    ttk.Label(ram, text='Proxy på HK Proxies', font=('Segoe UI', 9, 'bold')).grid(row=1, column=0, sticky='w')
    for j, (a, n) in enumerate(sorter):
        ttk.Label(ram, text=f'{sortnamn(a)}\n{n} träd', justify='center',
                  font=('Segoe UI', 9, 'bold')).grid(row=1, column=j + 1, padx=8)
    var = {}
    for i, p in enumerate(proxies):
        txt = f'{p["namn"]}  ({p["hojd"]:.1f} m)'
        ttk.Label(ram, text=txt).grid(row=i + 2, column=0, sticky='w', pady=1)
        for j, (a, _) in enumerate(sorter):
            v = tk.BooleanVar(value=p['namn'] in forval.get(a, []))
            ttk.Checkbutton(ram, variable=v).grid(row=i + 2, column=j + 1)
            var[(a, p['namn'])] = v
    svar = {'ok': False}

    def ok():
        svar['ok'] = True
        rot.destroy()

    knappar = ttk.Frame(ram)
    knappar.grid(row=len(proxies) + 2, column=0, columnspan=len(sorter) + 1, sticky='e', pady=(12, 0))
    ttk.Button(knappar, text='Avbryt', command=rot.destroy).pack(side='right', padx=(6, 0))
    ttk.Button(knappar, text='Byt till proxies', command=ok).pack(side='right')
    rot.bind('<Return>', lambda e: ok())
    rot.bind('<Escape>', lambda e: rot.destroy())
    rot.mainloop()
    if not svar['ok']:
        return None
    return {a: [p['namn'] for p in proxies if var[(a, p['namn'])].get()] for a, _ in sorter}

# ---------------------------------------------------------------------------------------------
# Bytet
# ---------------------------------------------------------------------------------------------


def nyckel(t):
    '''Trädets läge på decimetern: samma träd får samma proxy efter en ny inläsning.'''
    return f'{t["x"]:.1f}:{t["y"]:.1f}'


def proxy_data(t, p, lager):
    '''Ett nytt objekt med proxyns biblioteksdel, skalat så att 3D-höjden blir trädets (sätt 1 i steg 0).'''
    f = t['hojd'] / p['hojd']
    s = random.Random(nyckel(t) + ':v')
    return {'libraryPartName': p['namn'], 'coordinates': {'x': t['x'], 'y': t['y'], 'z': t['z']},
            'angle': s.uniform(0, 2 * math.pi), 'layerIndex': lager, 'floorIndex': t['vaning'],
            'dimensions': {k: round((p['dim'].get(k) or 1.0) * f, 4) for k in ('x', 'y', 'z')}}


def ta_bort_gamla(idx):
    obj = objekt_pa_lager(idx)
    ids = id_pa(obj)
    bort = [o for o, i in zip(obj, ids) if i and str(i).startswith(PREFIX)]
    for s in satser(bort):
        f = fel_i(tapir('DeleteElements', {'elements': [ref(e) for e in s]}).get('executionResults'))
        if f:
            skriv(f'  kunde inte ta bort {len(f)} proxies: {f[:2]}')
    kvar = len(obj) - len(bort)
    skriv(f'Tog bort {len(bort)} proxies från förra bytet' + (f'; {kvar} egna objekt på {LAGER_UT} står kvar.' if kvar else '.'))


def byt(trad, proxies, koppling, lager):
    per_namn = {p['namn']: p for p in proxies}
    data, nycklar, utan = [], [], {}
    for t in trad:
        val = sorted(n for n in koppling.get(t['art'], []) if n in per_namn)
        if not val:
            utan[t['art']] = utan.get(t['art'], 0) + 1
            continue
        data.append(proxy_data(t, per_namn[random.Random(nyckel(t)).choice(val)], lager))
        nycklar.append(PREFIX + nyckel(t))
    skapade = 0
    for i in range(0, len(data), SATS):
        el = tapir('CreateObjects', {'objectsData': data[i:i + SATS]})['elements']
        f = fel_i(el)
        if f:
            skriv(f'  {len(f)} av {len(el)} gick inte att skapa: {f[:3]}')
        ud = [{'elementId': eid(e), 'userData': [{'key': NYCKEL, 'value': n}]}
              for e, n in zip(el, nycklar[i:i + SATS]) if isinstance(e, dict) and 'elementId' in e]
        if ud:
            f = fel_i(tapir('SetElementUserData', {'elementUserData': ud}).get('executionResults'))
            if f:
                skriv(f'  Höjdkurvor-id kunde inte sättas på {len(f)} proxies: {f[:2]}')
        skapade += len(ud)
    per = {}
    for d in data:
        per[d['libraryPartName']] = per.get(d['libraryPartName'], 0) + 1
    skriv(f'{skapade} proxies på {LAGER_UT}: ' + ', '.join(f'{n} {k}' for n, k in sorted(per.items())) + '.')
    for a, n in sorted(utan.items()):
        skriv(f'  {n} träd av sorten {sortnamn(a)} fick ingen proxy (ingen vald) och står kvar som enkla träd.')
    return skapade


def main():
    skriv(f'{SKRIPTNAMN} {SKRIPTVERSION}  {time.strftime("%Y-%m-%d %H:%M")}')
    try:
        skriv(f'Tapir {tapir("GetAddOnVersion").get("version")}')
        idx = lagerindex()
        if LAGER_TRAD not in idx:
            skriv(f'Lagret {LAGER_TRAD} finns inte. Läs in platsen med Hojdkurvor_las_in_platsen först.')
            return
        if LAGER_PROXIES not in idx:
            tapir('CreateLayers', {'layerDataArray': [{'name': LAGER_PROXIES, 'isHidden': False, 'isLocked': False}],
                                   'overwriteExisting': False})
            skriv(f'Lagret {LAGER_PROXIES} fanns inte och är skapat. Lägg ett exemplar av varje proxy du vill använda '
                  f'där (t.ex. Enscape-träd) och kör skriptet igen.')
            return
        if LAGER_UT not in idx:
            tapir('CreateLayers', {'layerDataArray': [{'name': LAGER_UT, 'isHidden': False, 'isLocked': False}],
                                   'overwriteExisting': False})
            idx = lagerindex()

        trad = las_trad(idx[LAGER_TRAD])
        if not trad:
            skriv(f'Inga träd ({TRADDEL}) på {LAGER_TRAD}. Läs in platsen med träd först.')
            return
        sorter = {}
        for t in trad:
            sorter[t['art']] = sorter.get(t['art'], 0) + 1
        ordning = [a for a in SORTNAMN if a in sorter] + sorted(a for a in sorter if a not in SORTNAMN)
        sorter = [(a, sorter[a]) for a in ordning]
        skriv(f'{len(trad)} träd: ' + ', '.join(f'{sortnamn(a)} {n}' for a, n in sorter) + '.')

        proxies = las_proxies(idx[LAGER_PROXIES])
        if not proxies:
            skriv(f'Inga proxies på {LAGER_PROXIES}. Visa lagret, lägg ett exemplar av varje proxy du vill använda där '
                  '(t.ex. Enscape-träd), och kör skriptet igen.')
            return
        for p in proxies:
            skriv(f'  Proxy: {p["namn"]}, {p["hojd"]:.2f} m hög' + (f', Enscape {p["enscape"]}' if p.get('enscape') else ''))

        sparad = las_koppling()
        if ARGS.koppling:
            koppling = json.loads(ARGS.koppling)
        elif ARGS.ingen_dialog:
            koppling = sparad
        else:
            try:
                koppling = dialog(sorter, proxies, sparad)
            except Exception as e:
                skriv(f'Rutan kunde inte visas ({e}); använder kopplingen som är sparad i projektet.')
                koppling = sparad
            if koppling is None:
                skriv('Avbrutet. Inget ändrades.')
                return
        if not any(koppling.get(a) for a, _ in sorter):
            skriv('Ingen proxy vald för någon trädsort. Inget ändrades.')
            return
        skriv('Kopplingen: ' + '; '.join(f'{sortnamn(a)}: {", ".join(koppling.get(a) or []) or "ingen"}' for a, _ in sorter))

        ta_bort_gamla(idx[LAGER_UT])
        byt(trad, proxies, koppling, idx[LAGER_UT])
        # Sorter som inte finns i den här platsen behåller sitt sparade val.
        tapir('SetProjectData', {'values': [{'name': KOPPLING, 'content': json.dumps(dict(sparad, **koppling), ensure_ascii=False)}]})
        skriv(f'Kopplingen är sparad i projektet ({KOPPLING}).')
        skriv(f'Dölj lagret {LAGER_TRAD} när du renderar, och {LAGER_UT} i situationsplanen.')
    except Exception as e:
        skriv(f'FEL: {e}')
        skriv(traceback.format_exc(limit=3))
    finally:
        spara_rapport()


if __name__ == '__main__':
    main()
