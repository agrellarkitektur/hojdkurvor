# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Agrell Arkitektur AB
"""Testserver för Höjdkurvor. Efterliknar Lantmäteriet (Basic auth test:hemligt-åäö, Range, CORS, HEAD,
STAC-sök för laserdata och ortofoto) och Overpass, Naturvårdsverket, Riksantikvarieämbetet och MCF på port 8765.
Användning: python3 test/server.py DATAKATALOG APPKATALOG"""
import base64, os, sys, json, hashlib
from urllib.parse import unquote
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pyproj import Transformer

DATA, APP = sys.argv[1], sys.argv[2]
AUTH = 'Basic ' + base64.b64encode('test:hemligt-åäö'.encode()).decode()
TYPER = {'html': 'text/html; charset=utf-8', 'js': 'text/javascript', 'css': 'text/css', 'json': 'application/json',
         'png': 'image/png', 'svg': 'image/svg+xml', 'woff2': 'font/woff2', 'wasm': 'application/wasm',
         'ttf': 'font/ttf', 'md': 'text/plain', 'php': 'text/plain'}
STAC_ITEMS = {'type': 'FeatureCollection', 'links': [], 'features': [
    {'id': '21c007-test', 'properties': {'datetime': '2021-04-14T12:00:00Z', 'skanningsomrade': '21C007',
     'proj:bbox': [539000.0, 6427000.0, 541000.0, 6429000.0], 'punkttathet': 1.2},
     'assets': {'data': {'href': 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/21c007/y21c007-64275_5375_25.copc.laz'}}},
    {'id': '15a001-gammal', 'properties': {'datetime': '2015-05-01T12:00:00Z', 'skanningsomrade': '15A001',
     'proj:bbox': [539000.0, 6427000.0, 541000.0, 6429000.0], 'punkttathet': 0.5},
     'assets': {'data': {'href': 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/15a001/gammal.copc.laz'}}},
]}
# Ortofoton (test/data/make_orto.py): 2025 i två rutor, 2019 i den ena, och två som inte ska väljas (cir, historisk)
def _orto(id, ar, typ, x0, x1, epsg=3006, s=0.5):
    return {'id': id, 'collection': f'orto-test-{ar}', 'properties': {'datetime': f'{ar}-06-13T12:00:00Z', 'flygar': ar,
            'spektraltyp': typ, 'upplosning': s, 'proj:code': f'EPSG:{epsg}', 'proj:bbox': [x0, 6427000.0, x1, 6429000.0]},
            'assets': {'data': {'href': f'https://dl1.lantmateriet.se/bild/data/orto/test/{id}.tif'}}}
STAC_BILD = {'type': 'FeatureCollection', 'links': [], 'features': [
    _orto('o64275_5390_t_mr25', 2025, 'rgbi', 539000.0, 539800.0), _orto('o64275_5398_t_mr25', 2025, 'rgbi', 539800.0, 540600.0),
    _orto('o64275_5390_t_im25', 2025, 'cir', 539000.0, 540600.0), _orto('o64275_5390_t_fm19', 2019, 'rgb', 539000.0, 539800.0),
    _orto('o06h0a_c75', 1975, 'pan', 1539000.0, 1540600.0, 3021, 1.0),
]}
# Låtsad Overpass: några vägar i testområdet (SWEREF 99 TM → WGS 84)
_tm = Transformer.from_crs(3006, 4326, always_xy=True)
def _vag(i, typ, namn, pts):
    return {'type': 'way', 'id': 1000 + i, 'tags': {'highway': typ, **({'name': namn} if namn else {})},
            'geometry': [{'lat': round(_tm.transform(x, y)[1], 7), 'lon': round(_tm.transform(x, y)[0], 7)} for x, y in pts]}
OVERPASS = {'version': 0.6, 'elements': [
    _vag(1, 'secondary', 'Bygatan', [(539400, 6427640), (539600, 6427660), (539800, 6427650), (540100, 6427700)]),
    _vag(2, 'residential', 'Skolvägen', [(539700, 6427500), (539705, 6427650), (539720, 6427900)]),
    _vag(3, 'footway', None, [(539620, 6427760), (539700, 6427790), (539820, 6427760)]),
    _vag(4, 'track', None, [(539850, 6427550), (539880, 6427700), (539900, 6427850)]),
    _vag(5, 'construction', None, [(539600, 6427600), (539650, 6427610)]),
]}
# Låtsad nvdb.php (0.17.12): Bygatan som i ortofotot (1 m norr om OSM-linjen) med bredd, Skolvägen utan, en cykelbana
def _nvdb(*pts):
    return 'LINESTRING Z (' + ', '.join(f'{x} {y} 0' for x, y in pts) + ')'
NVDB = {'ok': True, 'format': 1, 'hamtad': '2026-12-31', 'falt': {}, 'saknas': {}, 'tabeller': {
    'natet': [['1:1', 0, 1, 'bilnät', _nvdb((539400, 6427641), (539600, 6427661), (539800, 6427651), (540100, 6427701))],
              ['1:2', 0, 1, 'bilnät', _nvdb((539700, 6427500), (539704.7, 6427655.8))], ['1:3', 0, 1, 'cykelnät', _nvdb((539720, 6427700), (539900, 6427700))]],
    'bredd': [['1:1', 0, 1, 7.5]], 'namn': [['1:1', 0, 1, 'Bygatan'], ['1:2', 0, 1, 'Skolvägen']], 'ovrigt': [],
    'gcm': [['1:3', 0, 1, 'Gång- och cykelbana']], 'slag': [['1:1', 0, 1, 'Huvudgata', 'Nej', 'Nej', 'Nej'], ['1:2', 0, 1, 'Lokalgata liten', 'Nej', 'Nej', 'Nej']], 'klass': []}}
# Låtsade geodatatjänster för platsanalysen (SWEREF 99 TM)
NATUR = {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'id': 'SkyddadeOmraden.1',
    'properties': {'NAMN': 'Starens naturreservat', 'SKYDDSTYP': 'Naturreservat', 'NVRID': '2001234'},
    'geometry': {'type': 'Polygon', 'coordinates': [[[539560, 6427560], [539660, 6427560], [539660, 6427640], [539560, 6427640], [539560, 6427560]]]}}]}
# Natura 2000 med tjänstens egna fältnamn. Ligger 400 m söder om testtomten, så att den bara kommer med i större utsnitt.
N2000 = {'type': 'Feature', 'id': 'N2000.7', 'properties': {'OMRADESNAMN': 'Starens ängar', 'OMRADESKOD': 'SE0230999', 'OMRADESTYP': 'SCI'},
    'geometry': {'type': 'MultiPolygon', 'coordinates': [[[[539500, 6427100], [539700, 6427100], [539700, 6427200], [539500, 6427200], [539500, 6427100]]]]}}
BIBLIOTEK = []   # modellerna i testbiblioteket (0.17.7)
BIBLIOTEK_NYCKEL = 'bibl-test'
OVERPASS_FRAGOR = {}


def ruta_berors(f, b):
    """Berör objektet rutan b = [ymin, xmin, ymax, xmax] (nordvärdet först)?"""
    g = f['geometry']
    pts = [p for ring in (g['coordinates'] if g['type'] == 'Polygon' else [r for poly in g['coordinates'] for r in poly]) for p in ring]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs) <= b[3] and max(xs) >= b[1] and min(ys) <= b[2] and max(ys) >= b[0]


LAMNINGAR = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'id': 'fornlamning.123', 'properties': {'lamningsnummer': 'L1972:4512', 'lamningstyp': 'Gravfält'}, 'geometry': {'type': 'Point', 'coordinates': [539780, 6427720]}},
    {'type': 'Feature', 'id': 'ovrkulthistlamning.9', 'properties': {'lamningsnummer': 'L2001:77', 'lamningstyp': 'Fossil åker'}, 'geometry': {'type': 'Point', 'coordinates': [539640, 6427660]}}]}
VATTEN = {'version': 0.6, 'elements': [{'type': 'way', 'id': 77, 'tags': {'natural': 'water', 'name': 'Lillsjön'},
    'geometry': [{'lat': round(_tm.transform(x, y)[1], 7), 'lon': round(_tm.transform(x, y)[0], 7)} for x, y in [(539960, 6427650), (540060, 6427650), (540060, 6427760), (539960, 6427760), (539960, 6427650)]]}]}
def png_halv(w, h, fylld):
    from PIL import Image
    import io
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    if fylld:
        for x in range(w // 3):
            for y in range(h):
                im.putpixel((x, y), (60, 120, 220, 160))
    b = io.BytesIO(); im.save(b, 'PNG'); return b.getvalue()


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def cors(self, alla=False):
        o = self.headers.get('Origin')
        if alla:
            self.send_header('Access-Control-Allow-Origin', '*')
        elif o:
            self.send_header('Access-Control-Allow-Origin', o); self.send_header('Access-Control-Allow-Credentials', 'true')
        self.send_header('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range, ETag, Last-Modified')

    def do_OPTIONS(self):
        self.send_response(204); self.cors()
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Range, Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS, POST'); self.end_headers()

    def do_HEAD(self):
        self.do_GET(head=True)

    def svara_json(self, obj, status=200, alla=False):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status); self.cors(alla)
        self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', len(b)); self.end_headers()
        self.wfile.write(b)

    def svara_xml(self, text, status=200):
        b = text.encode()
        self.send_response(status); self.cors(True)
        self.send_header('Content-Type', 'text/xml'); self.send_header('Content-Length', len(b)); self.end_headers()
        self.wfile.write(b)

    def do_POST(self):
        path, _, q = self.path.partition('?')
        params = dict(kv.split('=', 1) for kv in q.split('&') if '=' in kv)
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n)
        if path == '/api/interpreter':
            assert raw.startswith(b'data='), raw[:20]
            # Som den riktiga tjänsten när den är överbelastad: första frågan av varje slag får 502,
            # nästa går igenom. Appen ska försöka igen av sig själv (0.13.4).
            slag = 'vatten' if b'natural' in raw else 'vagar'
            OVERPASS_FRAGOR[slag] = OVERPASS_FRAGOR.get(slag, 0) + 1
            if OVERPASS_FRAGOR[slag] % 2 == 1:
                return self.svara_json({'fel': 'Bad Gateway'}, 502, alla=True)
            return self.svara_json(VATTEN if slag == 'vatten' else OVERPASS, alla=True)
        if path == '/bibliotek.php':
            return self.bibliotek_post(raw, params)
        return self.svara_json({'code': 404, 'reason': 'Not Found'}, 404)

    # Biblioteket (0.17.7): som bibliotek.php, med modellerna i minnet och nyckeln BIBLIOTEK_NYCKEL
    def bibliotek_post(self, raw, params):
        if self.headers.get('X-Bibliotek-Nyckel') != BIBLIOTEK_NYCKEL:
            return self.svara_json({'ok': False, 'fel': 'Fel nyckel.'}, 403)
        d = json.loads(raw or b'null')
        if params.get('atgard') == 'tom':   # bara i testservern: töm biblioteket före ett test
            BIBLIOTEK.clear()
            return self.svara_json({'ok': True})
        if params.get('atgard') == 'status':
            n = 0
            for m in BIBLIOTEK:
                if m['id'] == d.get('id'): m['_status'] = d.get('status'); n += 1
            return self.svara_json({'ok': bool(n), 'andrade': n})
        if not d.get('namn') or not d.get('kroppar') or len(d.get('fot') or []) < 3:
            return self.svara_json({'ok': False, 'fel': 'Modellen saknar namn, kroppar eller fotavtryck.'}, 400)
        mid = d.get('id') or ('m%04d' % (len(BIBLIOTEK) + 1))
        version = 1 + max([m['version'] for m in BIBLIOTEK if m['id'] == mid] or [0])
        e = [p[0] for p in d['fot']]; n = [p[1] for p in d['fot']]
        m = {'id': mid, 'version': version, 'namn': d['namn'], 'av': d.get('av', ''), 'licens': 'CC BY 4.0', 'datum': '2026-12-03',
             'hashar': d.get('hashar') or [], 'fot': d['fot'], 'ruta': [min(e), min(n), max(e), max(n)], 'kroppar': d['kroppar'], '_status': 'publicerad'}
        BIBLIOTEK.append(m)
        return self.svara_json({'ok': True, 'id': mid, 'version': version})

    def bibliotek_get(self, q):
        if 'bbox' not in q:
            return self.svara_json({'ok': True, 'uppsatt': True, 'antal': len({m['id'] for m in BIBLIOTEK})})
        b = [float(v) for v in unquote(q['bbox']).split(',')]
        senast = {}
        for m in BIBLIOTEK:
            if m['ruta'][2] >= b[0] and m['ruta'][0] <= b[2] and m['ruta'][3] >= b[1] and m['ruta'][1] <= b[3]:
                if m['id'] not in senast or m['version'] > senast[m['id']]['version']: senast[m['id']] = m
        ut = [{k: v for k, v in m.items() if not k.startswith('_')} for m in senast.values() if m['_status'] == 'publicerad']
        return self.svara_json({'ok': True, 'uppsatt': True, 'licens': 'CC BY 4.0', 'modeller': ut})

    def statisk(self, sokvag, head):
        p = os.path.join(APP, sokvag.lstrip('/').split('?')[0] or 'index.html')
        if not os.path.isfile(p):
            self.send_response(404); self.end_headers(); return
        b = open(p, 'rb').read()
        self.send_response(200)
        self.send_header('Content-Type', TYPER.get(p.rsplit('.', 1)[-1], 'application/octet-stream'))
        self.send_header('Content-Length', len(b)); self.end_headers()
        if not head:
            self.wfile.write(b)

    def do_GET(self, head=False):
        path = self.path.split('?')[0]
        q = dict(kv.split('=', 1) for kv in self.path.partition('?')[2].split('&') if '=' in kv)
        if path in ('/nv/wfs', '/n2k/wfs'):
            # Som Naturvårdsverkets tjänster (kontrollerat 19 november 2026): bara outputFormat=GEOJSON
            # går, annat ger ett XML-fel med status 200. Rutan ska ha nordvärdet först; med östvärdet
            # först blir svaret tomt utan fel.
            fmt = unquote(q.get('outputFormat', ''))
            if fmt != 'GEOJSON':
                return self.svara_xml('<ExceptionReport version="2.0.0" xmlns="http://www.opengis.net/ows/1.1"><Exception exceptionCode="InvalidParameterValue" locator="outputFormat">'
                                      f"<ExceptionText><![CDATA[OutputFormat '{fmt}' not supported.]]></ExceptionText></Exception></ExceptionReport>")
            b = [float(v) for v in unquote(q.get('bbox', '')).split(',')[:4]]
            nord_forst = len(b) == 4 and b[0] > 5e6 and b[1] < 5e6
            if path == '/n2k/wfs':
                return self.svara_json({'type': 'FeatureCollection', 'features': [N2000] if nord_forst and ruta_berors(N2000, b) else []}, alla=True)
            return self.svara_json({'type': 'FeatureCollection', 'features': NATUR['features'] if nord_forst and ruta_berors(NATUR['features'][0], b) else []}, alla=True)
        if path == '/bibliotek.php':
            return self.bibliotek_get(q)
        if path == '/nvdb.php':
            return self.svara_json(NVDB if 'bbox' in q else {'ok': True, 'uppsatt': True, 'format': 1})
        if path == '/raa/wms':
            return self.svara_json(LAMNINGAR, alla=True)
        if path == '/mcf/wms':
            b = png_halv(int(q.get('width', 256)), int(q.get('height', 256)), q.get('layers') == '13')
            self.send_response(200); self.cors(alla=True)
            self.send_header('Content-Type', 'image/png'); self.send_header('Content-Length', len(b)); self.end_headers()
            if not head: self.wfile.write(b)
            return
        if path.startswith(('/stac-hojd/', '/stac-bild/')):
            b = json.dumps(STAC_BILD if path.startswith('/stac-bild/') else STAC_ITEMS).encode()
            self.send_response(200); self.cors(alla=True)
            self.send_header('Content-Type', 'application/geo+json'); self.send_header('Content-Length', len(b)); self.end_headers()
            if not head:
                self.wfile.write(b)
            return
        ext = path.rsplit('.', 1)[-1] if '.' in path.rsplit('/', 1)[-1] else ''
        if path == '/' or (ext in TYPER and not path.startswith(('/hojd/', '/mark/'))):
            return self.statisk(path, head)
        if self.headers.get('Authorization') != AUTH:
            self.send_response(401); self.cors(); self.send_header('WWW-Authenticate', 'Basic realm="x"'); self.end_headers(); return
        p = os.path.join(DATA, os.path.basename(path))
        if not os.path.exists(p):
            # En höjdruta som inte finns svarar 404 utan CORS-huvuden, som vi tror att
            # Lantmäteriet gör (0.12.1). Webbläsaren ser då ett nätverksfel, inte 404.
            self.send_response(404)
            if not path.endswith('.tif'): self.cors()
            self.end_headers(); return
        size = os.path.getsize(p)
        etag = '"' + hashlib.md5(f'{p}{os.path.getmtime(p)}'.encode()).hexdigest() + '"'
        rng = self.headers.get('Range')
        if rng:
            a, b = rng.split('=')[1].split(',')[0].split('-'); a = int(a); b = min(int(b) if b else size - 1, size - 1)
            self.send_response(206); self.send_header('Content-Range', f'bytes {a}-{b}/{size}')
        else:
            a, b = 0, size - 1; self.send_response(200)
        self.cors(); self.send_header('Accept-Ranges', 'bytes'); self.send_header('ETag', etag)
        self.send_header('Last-Modified', 'Thu, 15 Oct 2026 10:00:00 GMT')
        self.send_header('Content-Length', b - a + 1); self.end_headers()
        if not head:
            with open(p, 'rb') as f:
                f.seek(a); self.wfile.write(f.read(b - a + 1))


ThreadingHTTPServer(('127.0.0.1', 8765), H).serve_forever()
