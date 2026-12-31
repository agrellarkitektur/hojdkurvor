// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Kör med: node pu/test/pu.test.js   (efter  npm ci  i pu/)
// PU-proxyn mot ett låtsas-Lantmäteriet som serverar låtsasfilerna i test/data (Kinda, 0513, make_vektor.py)
// bakom Basic-inloggning. Prövar kraven JE–JT som går att pröva i kod: hämtning på begäran och cache (JE),
// gallring och tak (JG), spärrarna (JH), urvalet fastighet + 100 m (JM), inga attribut (JN, JQ), ingen
// lista över fastigheter (JO) och ytkontrollen (JR, JT).
'use strict';
const assert = require('assert');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const http = require('http');
const { skapaServer } = require('../server.js');
const { las } = require('../installningar.js');
const cache = require('../cache.js');
const jpeg = require('jpeg-js');
const GeoTIFF = globalThis.GeoTIFF;

const DATA = path.join(__dirname, '..', '..', 'test', 'data');
const ANV = 'systemkonto', LOSEN = 'hemligt-åäö-PU';
const URSPRUNG = 'https://hojdkurvor.se';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// ------------------------------------------------------------------ låtsas-Lantmäteriet
const lm = { get: {}, head: {}, rutor: {}, etag: { fastighet: '"f1"', byggnad: '"b1"', marktacke: '"m1"' } };
const FILER = {
  '/fastighet/fastighetsindelning_kn0513.zip': ['fastighet', 'fastighetsindelning_kn0513.zip'],
  '/byggnadsverk/byggnad_kn0513.zip': ['byggnad', 'byggnad_kn0513.zip'],
  '/mark/marktacke/marktacke_kn0513.zip': ['marktacke', 'marktacke_kn0513.zip'],
};
const lmServer = http.createServer((req, res) => {
  const auth = 'Basic ' + Buffer.from(`${ANV}:${LOSEN}`).toString('base64');
  if (req.headers.authorization !== auth) { res.statusCode = 401; res.end(); return; }
  const ruta = lm.rutor[req.url];
  if (ruta) {
    const m = String(req.headers.range || '').match(/^bytes=(\d+)-(\d+)$/);
    if (!m) { res.statusCode = 200; res.setHeader('Content-Length', ruta.length); res.end(ruta); return; }
    const a = +m[1], b = Math.min(+m[2], ruta.length - 1);
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${a}-${b}/${ruta.length}`);
    res.setHeader('Content-Length', b - a + 1);
    res.setHeader('Accept-Ranges', 'bytes');
    res.end(ruta.subarray(a, b + 1));
    return;
  }
  const f = FILER[req.url];
  if (!f) { res.statusCode = 404; res.end(); return; }
  const data = fs.readFileSync(path.join(DATA, f[1]));
  const tab = req.method === 'HEAD' ? lm.head : lm.get;
  tab[f[0]] = (tab[f[0]] || 0) + 1;
  res.setHeader('ETag', lm.etag[f[0]]);
  res.setHeader('Content-Length', data.length);
  res.end(req.method === 'HEAD' ? undefined : data);
});

/** En okomprimerad GeoTIFF med 32-bitars flyttal (geotiff.js skriver bara 8 bitar). Pixel 1 m, övre vänstra hörnet (x0, y1). */
function flyttalsTiff(z, W, H, x0, y1) {
  const taggar = [[256, 4, [W]], [257, 4, [H]], [258, 3, [32]], [259, 3, [1]], [262, 3, [1]], [273, 4, [0]], [277, 3, [1]], [278, 4, [H]],
    [279, 4, [W * H * 4]], [339, 3, [3]], [33550, 12, [1, 1, 0]], [33922, 12, [0, 0, 0, x0, y1, 0]],
    [34735, 3, [1, 1, 0, 2, 1024, 0, 1, 1, 3072, 0, 1, 3006]]];
  const stl = { 3: 2, 4: 4, 12: 8 };
  const ifd = 8, ifdLangd = 2 + taggar.length * 12 + 4;
  let extra = ifd + ifdLangd;
  const ext = [];
  for (const [, typ, v] of taggar) { const n = v.length * stl[typ]; if (n > 4) { ext.push(extra); extra += n; } else ext.push(null); }
  const data = extra;
  const buf = Buffer.alloc(data + W * H * 4);
  buf.write('II', 0); buf.writeUInt16LE(42, 2); buf.writeUInt32LE(ifd, 4);
  buf.writeUInt16LE(taggar.length, ifd);
  taggar.forEach(([tag, typ, v], k) => {
    if (tag === 273) v = [data];
    const o = ifd + 2 + k * 12;
    buf.writeUInt16LE(tag, o); buf.writeUInt16LE(typ, o + 2); buf.writeUInt32LE(v.length, o + 4);
    const skriv = (pos, x) => typ === 3 ? buf.writeUInt16LE(x, pos) : typ === 4 ? buf.writeUInt32LE(x, pos) : buf.writeDoubleLE(x, pos);
    if (ext[k] == null) v.forEach((x, i) => skriv(o + 8 + i * stl[typ], x));
    else { buf.writeUInt32LE(ext[k], o + 8); v.forEach((x, i) => skriv(ext[k] + i * stl[typ], x)); }
  });
  Buffer.from(z.buffer, z.byteOffset, z.byteLength).copy(buf, data);
  return buf;
}

const lyssna = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

(async () => {
  const lmPort = await lyssna(lmServer);
  const cacheDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'pu-cache-'));
  const inst = las({
    PU_CACHE: cacheDir, PU_DL_ROT: `http://127.0.0.1:${lmPort}`, LM_ANV: ANV, LM_LOSEN: LOSEN,
    PU_PROVNYCKEL: 'provnyckel-123', PU_BAKOM_NGINX: '1', PU_PER_MINUT: '1000', PU_PER_DYGN: '1000', PU_FASTIGHET_BUFFERT: '100',
    PU_SPARRLISTA: path.join(cacheDir, '..', path.basename(cacheDir) + '-sparrlista.txt'),
  });
  const loggar = [];
  const orto = { oppnade: [] };
  const deps = {
    logg: t => loggar.push(t),
    sok: async () => orto.items,
    oppna: async href => { orto.oppnade.push(href); return GeoTIFF.fromArrayBuffer(orto.tiff); },
  };
  const proxy = skapaServer(inst, deps);
  const port = await lyssna(proxy);
  const bas = `http://127.0.0.1:${port}`;
  let ipNr = 1;
  const fraga = (vag, q = {}, h = {}) => fetch(`${bas}${vag}?${new URLSearchParams(q)}`, {
    headers: Object.assign({ Origin: URSPRUNG, 'User-Agent': UA, 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'same-site',
      'X-PU-Prov': 'provnyckel-123', 'X-Real-IP': `10.0.0.${ipNr}` }, h),
  });
  const json = async (vag, q, h) => { const r = await fraga(vag, q, h); return { status: r.status, j: await r.json(), r }; };
  // fetch i Node sätter själv Sec-Fetch-huvudena; för dem används http.get
  const raa = (vag, q, h) => new Promise((ok, fel) => http.get(`${bas}${vag}?${new URLSearchParams(q)}`, {
    headers: Object.assign({ Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123' }, h) }, res => { res.resume(); ok(res.statusCode); }).on('error', fel));

  // Kinda, låtsasfilerna: Staren 1:2 är 539 760–539 840, 6 427 660–6 427 740
  const U = { epsg: 3006, xmin: 539600, ymin: 6427550, xmax: 540300, ymax: 6427850, kommuner: '0513' };
  const P12 = { x: 539800, y: 6427700 };

  // ---------------------------------------------------------------- status och spärrar (JH)
  let s = await json('/status');
  assert.strictEqual(s.status, 200);
  assert.strictEqual(s.j.oppen, false);
  assert.strictEqual(s.j.fastighetBuffert, 100);
  assert.strictEqual(s.j.maxYtaKm2, 4);
  assert.strictEqual(s.j.cache.filer, 0);

  assert.strictEqual((await json('/v1/byggnad', U, { Origin: 'https://example.com' })).status, 403, 'fel ursprung');
  assert.strictEqual((await fetch(`${bas}/v1/byggnad?${new URLSearchParams(U)}`, { headers: { 'X-PU-Prov': 'provnyckel-123', 'User-Agent': UA } })).status, 403, 'utan Origin');
  assert.strictEqual((await json('/v1/byggnad', U, { 'User-Agent': 'curl/8.5.0' })).status, 403, 'curl');
  assert.strictEqual((await json('/v1/byggnad', U, { 'User-Agent': 'python-requests/2.32' })).status, 403, 'python');
  assert.strictEqual((await json('/v1/byggnad', U, { 'User-Agent': UA.replace('Chrome', 'HeadlessChrome') })).status, 403, 'headless');
  assert.strictEqual(await raa('/v1/byggnad', U, { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none' }), 403, 'adressfältet');
  assert.strictEqual(await raa('/v1/byggnad', U, { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Site': 'none' }), 403, 'inte från en sida');
  assert.strictEqual(await raa('/v1/byggnad', U, { 'User-Agent': '' }), 403, 'utan User-Agent');
  // stängd: utan eller med fel provnyckel blir det 503, och inget hämtas från Lantmäteriet
  assert.strictEqual((await json('/v1/byggnad', U, { 'X-PU-Prov': '' })).status, 503);
  assert.strictEqual((await json('/v1/byggnad', U, { 'X-PU-Prov': 'provnyckel-124' })).status, 503);
  assert.deepStrictEqual(lm.get, {}, 'inget hämtat medan förfrågningarna avvisas');
  // CORS
  let r = await fraga('/v1/byggnad', U);
  assert.strictEqual(r.headers.get('access-control-allow-origin'), URSPRUNG);
  assert.strictEqual(r.headers.get('cache-control'), 'no-store');
  r = await fetch(`${bas}/v1/byggnad`, { method: 'OPTIONS', headers: { Origin: URSPRUNG, 'Access-Control-Request-Headers': 'x-pu-prov' } });
  assert.strictEqual(r.status, 204);
  assert.strictEqual(r.headers.get('access-control-allow-headers'), 'X-PU-Prov, Range');
  r = await fetch(`${bas}/v1/byggnad`, { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
  assert.strictEqual(r.status, 403);

  // ---------------------------------------------------------------- byggnader (JQ, JE)
  let b = await json('/v1/byggnad', U);
  assert.strictEqual(b.status, 200, JSON.stringify(b.j));
  assert.strictEqual(b.j.byggnader.length, 2, 'huset och komplementbyggnaden, inte ladan långt bort');
  for (const x of b.j.byggnader) assert.deepStrictEqual(Object.keys(x).sort(), ['fotavtryck', 'hal'], 'bara geometrin');
  let text = JSON.stringify(b.j);
  for (const ord of ['9a1e0c3e', 'Bostad', 'Småhus', 'husnummer', 'Komplement', 'Takkant', 'Ladan', 'objektidentitet'])
    assert.ok(!text.includes(ord), 'byggnaderna innehåller ' + ord);
  assert.strictEqual(lm.get.byggnad, 1, 'hämtad en gång, på begäran');
  b = await json('/v1/byggnad', U);
  assert.strictEqual(b.j.byggnader.length, 2);
  assert.strictEqual(lm.get.byggnad, 1, 'andra gången ur cachen');
  assert.ok(!(await fsp.readdir(path.join(cacheDir, 'byggnad', '0513'))).some(f => /\.zip$/.test(f)), 'zip-filen sparas inte');

  // ---------------------------------------------------------------- ytkontrollen (JR, JT)
  const stor = { epsg: 3006, xmin: 539000, ymin: 6427000, xmax: 541001, ymax: 6429000, kommuner: '0513' };
  let f = await json('/v1/byggnad', stor);
  assert.strictEqual(f.status, 413, 'drygt 4 km²');
  assert.ok(/4 km²/.test(f.j.fel), f.j.fel);
  assert.strictEqual((await json('/v1/ortofoto', stor)).status, 413);
  assert.strictEqual((await json('/v1/fastighet', Object.assign({}, stor, P12))).status, 413);
  assert.strictEqual((await json('/v1/byggnad', Object.assign({}, stor, { xmax: 540999 }))).status, 200, 'knappt 4 km² går');
  // i en lokal zon räknas ytan i TM: Kinda ligger i SWEREF 99 15 00 (EPSG:3008)
  assert.strictEqual((await json('/v1/byggnad', { epsg: 3008, xmin: 150000, ymin: 6430000, xmax: 152100, ymax: 6432000, kommuner: '0513' })).status, 413);
  assert.strictEqual((await json('/v1/byggnad', { epsg: 1234, xmin: 0, ymin: 0, xmax: 1, ymax: 1, kommuner: '0513' })).status, 400);
  assert.strictEqual((await json('/v1/byggnad', Object.assign({}, U, { kommuner: '0513,0509,0512,0560,0561' }))).status, 400, 'för många kommuner');
  assert.strictEqual((await json('/v1/byggnad', Object.assign({}, U, { kommuner: '../x' }))).status, 400);

  // ---------------------------------------------------------------- fastighetsindelning (JM, JN, JO)
  f = await json('/v1/fastighet', U);
  assert.strictEqual(f.status, 400, 'en fastighet måste väljas');
  f = await json('/v1/fastighet', Object.assign({}, U, P12));
  assert.strictEqual(f.status, 200, JSON.stringify(f.j));
  const fi = f.j;
  assert.deepStrictEqual(Object.keys(fi).sort(), ['granser', 'punkter', 'urval', 'ytor'], 'ingen lista över fastigheter (JO)');
  assert.deepStrictEqual(fi.urval, { buffert: 100, vald: 'Staren 1:2', kommun: 'Kinda' });
  const bet = [...new Set(fi.ytor.map(y => y.beteckning))].sort();
  assert.deepStrictEqual(bet, ['Kisa 1:7', 'Staren 1:2', 'Staren 1:3'], 'Kisa S:1 ligger 360 m bort');
  for (const y of fi.ytor) assert.deepStrictEqual(Object.keys(y).sort(), ['ankare', 'beteckning', 'etikett', 'kommun', 'ringar', 'vald', 'yta']);
  for (const g of fi.granser) assert.deepStrictEqual(Object.keys(g).sort(), ['osakerhet', 'pts', 'typ'], 'gränstyp och lägesosäkerhet följer med');
  assert.deepStrictEqual([...new Set(fi.granser.map(g => g.typ))], ['fastighetsgräns']);
  assert.deepStrictEqual([...new Set(fi.granser.map(g => g.osakerhet))].sort(), [0.03, 0.45, 4.5]);
  for (const p of fi.punkter) assert.deepStrictEqual(Object.keys(p).sort(), ['x', 'y']);
  assert.ok(fi.ytor.find(y => y.beteckning === 'Staren 1:2').vald);
  assert.ok(!fi.ytor.find(y => y.beteckning === 'Staren 1:3').vald);
  text = JSON.stringify(fi);
  for (const ord of ['objektidentitet', 'registerenhetsreferens', '"r0"', 'f0000000', 'Geodetisk', 'rör i mark', 'traktgräns', 'Totalstation',
    'samfällighet', 'osakertlage', 'lagesosakerhet', 'matmetod', 'KINDA', 'rm"'])
    assert.ok(!text.includes(ord), 'fastigheterna innehåller ' + ord);
  // allt ligger inom 100 m från Staren 1:2 och inom utsnittet
  const avst = ([x, y]) => Math.hypot(Math.max(539760 - x, 0, x - 539840), Math.max(6427660 - y, 0, y - 6427740));
  const inom = p => avst(p) <= 100.01 && p[0] >= U.xmin - 1e-6 && p[0] <= U.xmax + 1e-6 && p[1] >= U.ymin - 1e-6 && p[1] <= U.ymax + 1e-6;
  for (const g of fi.granser) for (const p of g.pts) assert.ok(inom(p), 'gränspunkt utanför urvalet ' + p);
  for (const y of fi.ytor) for (const ring of y.ringar) for (const p of ring) assert.ok(inom(p), 'ytans hörn utanför urvalet ' + p);
  for (const p of fi.punkter) assert.ok(inom([p.x, p.y]));
  assert.strictEqual(fi.punkter.length, 4);
  // traktgränsen (160–260 m bort) är borta; gränserna runt Staren är kvar
  const langd = fi.granser.reduce((s0, g) => s0 + g.pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - g.pts[i][0], p[1] - g.pts[i][1]), 0), 0);
  assert.ok(Math.abs(langd - (160 + 240 + 80 + 80)) < 0.01, 'gränslängd ' + langd);
  // Kisa 1:7 är klippt till bufferten: ytan är mindre än den hela ytan inom utsnittet
  const kisa = fi.ytor.filter(y => y.beteckning === 'Kisa 1:7').reduce((s0, y) => s0 + y.yta, 0);
  assert.ok(kisa > 40000 && kisa < 80000, 'Kisa 1:7 inom bufferten: ' + kisa);
  // samma urval i den lokala zonen (SWEREF 99 15 00): beteckningarna och avståndet gäller i zonen
  {
    const T = globalThis.Terrang, till = T.omvandlare(3006, 3008).forward;
    const [x0, y0] = till([U.xmin, U.ymin]), [x1, y1] = till([U.xmax, U.ymax]), [px, py] = till([P12.x, P12.y]);
    const z = await json('/v1/fastighet', { epsg: 3008, xmin: x0, ymin: y0, xmax: x1, ymax: y1, kommuner: '0513', x: px, y: py });
    assert.strictEqual(z.status, 200, JSON.stringify(z.j));
    assert.deepStrictEqual([...new Set(z.j.ytor.map(y => y.beteckning))].sort(), ['Kisa 1:7', 'Staren 1:2', 'Staren 1:3']);
    const tillbaka = T.omvandlare(3008, 3006).forward;
    for (const g of z.j.granser) for (const p of g.pts) assert.ok(avst(tillbaka(p)) <= 100.05, 'zonen: ' + avst(tillbaka(p)));
  }
  // punkten utanför fastigheter
  assert.strictEqual((await json('/v1/fastighet', Object.assign({}, U, { x: 539100, y: 6427100 }))).status, 404);
  // vid punkten: bara beteckning och kommun
  f = await json('/v1/fastighet/vid', { epsg: 3006, x: 539870, y: 6427700, kommun: '0513' });
  assert.deepStrictEqual(f.j, { fastigheter: [{ beteckning: 'Staren 1:3', kommun: 'Kinda' }] });
  assert.strictEqual(lm.get.fastighet, 1);

  // hela utsnittet när bufferten är 0 (standard sedan beslutet LM2026/195389)
  {
    const inst0 = Object.assign({}, inst, { fastighetBuffert: 0 });
    const p0 = skapaServer(inst0, deps), port0 = await lyssna(p0);
    const r0 = await fetch(`http://127.0.0.1:${port0}/v1/fastighet?${new URLSearchParams(U)}`, { headers: { Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123' } });
    const j0 = await r0.json();
    assert.strictEqual(r0.status, 200, JSON.stringify(j0));
    assert.strictEqual(j0.urval.vald, null);
    assert.ok(j0.granser.some(g => g.pts.some(p => p[0] === 540200 && p[1] === U.ymin)), 'traktgränsen klippt mot utsnittets kant');
    // utan punkt går det också, men inte över 4 km²
    const stor = await fetch(`http://127.0.0.1:${port0}/v1/fastighet?${new URLSearchParams(Object.assign({}, U, { xmax: U.xmin + 2100, ymax: U.ymin + 2000 }))}`, { headers: { Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123' } });
    assert.strictEqual(stor.status, 413);
    assert.strictEqual(require('../installningar.js').las({}).fastighetBuffert, 0, 'hela utsnittet är standard');
    p0.close();
  }

  // ---------------------------------------------------------------- ortofoto (JT)
  {
    const W = 400, H = 200, v = new Uint8Array(W * H * 3);
    for (let i = 0; i < W * H; i++) { v[i * 3] = 200; v[i * 3 + 1] = 120; v[i * 3 + 2] = 40; }
    orto.tiff = GeoTIFF.writeArrayBuffer(v, { width: W, height: H, SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2,
      ModelPixelScale: [2, 2, 0], ModelTiepoint: [0, 0, 0, 539500, 6427900, 0], GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 3006 });
    const it = { id: 'o1', ar: 2025, spektral: 'rgbi', upplosning: 0.16, epsg: 3006, bbox: [539500, 6427500, 540300, 6427900], datum: '2025-05-01' };
    orto.items = [Object.assign({ href: 'https://evil.example/o1.tif' }, it)];
    let o = await fraga('/v1/ortofoto', U);
    assert.strictEqual(o.status, 404, 'systemkontot skickas bara till Lantmäteriet');
    assert.deepStrictEqual(orto.oppnade, []);
    orto.items = [Object.assign({ href: 'https://dl1.lantmateriet.se/orto/o1.tif' }, it)];
    o = await fraga('/v1/ortofoto', Object.assign({}, U, { s: 2 }));
    assert.strictEqual(o.status, 200);
    assert.strictEqual(o.headers.get('content-type'), 'image/jpeg');
    const info = JSON.parse(decodeURIComponent(o.headers.get('x-pu-bild')));
    assert.deepStrictEqual([info.W, info.H, info.s, info.x0, info.y1, info.ar], [350, 150, 2, U.xmin, U.ymax, 2025]);
    assert.ok(info.tackt > 0.99);
    assert.ok(/Ortofoto Nedladdning/.test(info.kalla));
    const bild = jpeg.decode(Buffer.from(await o.arrayBuffer()), { useTArray: true });
    assert.deepStrictEqual([bild.width, bild.height], [350, 150]);
    const mitt = (75 * 350 + 175) * 4;
    assert.ok(Math.abs(bild.data[mitt] - 200) < 8 && Math.abs(bild.data[mitt + 1] - 120) < 8, 'färgen ' + bild.data.slice(mitt, mitt + 3));
    assert.ok(o.headers.get('access-control-expose-headers').includes('X-PU-Bild'));
  }

  // ---------------------------------------------------------------- spärrlistan (0.17.12)
  {
    const sl = require('../sparrlista.js'), { kolla } = require('../kolla-sparr.js');
    const lista = t => fsp.writeFile(inst.sparrlista, t);
    const i0 = Object.assign({}, inst, { fastighetBuffert: 0 }), p0 = skapaServer(i0, deps), port0 = await lyssna(p0);
    const f0 = (vag, q) => fetch(`http://127.0.0.1:${port0}${vag}?${new URLSearchParams(q)}`, { headers: { Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123' } });
    const j0 = async (vag, q) => { const x = await f0(vag, q); return { status: x.status, j: await x.json() }; };
    // utan lista är allt som förut och inget undantag nämns
    const fore = (await j0('/v1/fastighet', U)).j, husFore = (await j0('/v1/byggnad', U)).j;
    assert.ok(!('undantag' in fore) && !('undantag' in husFore));

    await lista('# kommentar\n0513;kinda  staren 1:2;2027-01-10\n');
    const efter = (await j0('/v1/fastighet', U)).j;
    assert.strictEqual(efter.undantag, true);
    assert.ok(!JSON.stringify(efter).includes('1:2'), 'beteckningen är borta');
    assert.strictEqual(efter.ytor.length, fore.ytor.length - 1);
    assert.deepStrictEqual(efter.granser, fore.granser, 'gränslinjerna är grannarnas och är kvar');
    assert.deepStrictEqual(efter.punkter, fore.punkter);
    assert.deepStrictEqual((await j0('/v1/fastighet/vid', { epsg: 3006, ...P12, kommun: '0513' })).j, { fastigheter: [] });
    assert.strictEqual((await j0('/v1/fastighet/vid', { epsg: 3006, x: 539870, y: 6427700, kommun: '0513' })).j.fastigheter.length, 1, 'grannen syns');
    // husen på fastigheten är borta, i vilken zon som helst
    const mitt = p => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
    const pa12 = h => { const [x, y] = mitt(h.fotavtryck); return x > 539760 && x < 539840 && y > 6427660 && y < 6427740; };
    assert.ok(husFore.byggnader.some(pa12), 'testdatan har hus på Staren 1:2');
    const husEfter = (await j0('/v1/byggnad', U)).j;
    assert.strictEqual(husEfter.undantag, true);
    assert.deepStrictEqual(husEfter.byggnader, husFore.byggnader.filter(h => !pa12(h)));
    {
      const till = globalThis.Terrang.omvandlare(3006, 3008).forward, [a, b1] = till([U.xmin, U.ymin]), [c, d] = till([U.xmax, U.ymax]);
      const z = (await j0('/v1/byggnad', { epsg: 3008, xmin: a, ymin: b1, xmax: c, ymax: d, kommuner: '0513' })).j;
      assert.strictEqual(z.byggnader.length, husEfter.byggnader.length);
    }
    // ortofotot: vitt på fastigheten, orört utanför; frågan har inga kommuner att lura servern med
    const o = await f0('/v1/ortofoto', Object.assign({}, U, { s: 2 }));
    assert.strictEqual(o.status, 200);
    assert.strictEqual(JSON.parse(decodeURIComponent(o.headers.get('x-pu-bild'))).undantag, true);
    const bild = jpeg.decode(Buffer.from(await o.arrayBuffer()), { useTArray: true });
    const px = (x, y) => [...bild.data.slice((Math.floor((U.ymax - y) / 2) * bild.width + Math.floor((x - U.xmin) / 2)) * 4).slice(0, 3)];
    for (const q of [[539761, 6427661], [539800, 6427700], [539839, 6427739]]) assert.ok(px(...q).every(v => v > 235), 'vitt vid ' + q + ': ' + px(...q));
    for (const q of [[539740, 6427700], [539860, 6427700], [539800, 6427760]]) assert.ok(px(...q)[2] < 80, 'orört vid ' + q + ': ' + px(...q));
    // utanför fastigheten nämns inget undantag
    assert.ok(!('undantag' in (await j0('/v1/byggnad', Object.assign({}, U, { xmin: 539900 }))).j));
    // en spärrad fastighet med hål (Kisa 1:7 omger Staren): hålet syns
    await lista('0513;Kisa 1:7');
    assert.ok((await j0('/v1/byggnad', U)).j.byggnader.some(pa12));
    // en trasig lista stänger de tre produkterna i stället för att visa allt; statusen säger det utan antal
    for (const t of ['0513 Staren 1:2', '0513;Staren 1:2;i går']) {
      await lista(t);
      for (const v of ['/v1/fastighet', '/v1/byggnad', '/v1/ortofoto']) assert.strictEqual((await j0(v, U)).status, 503, v);
      assert.strictEqual((await j0('/status')).j.sparrlista, 'fel');
    }
    await lista('0880;Kvarnholmen 1:1');
    const lt = Object.assign({}, lm.get);
    assert.strictEqual((await j0('/status')).j.sparrlista, 'ok');
    assert.strictEqual((await j0('/v1/byggnad', U)).status, 200, 'en kommun långt bort hämtas inte');
    assert.deepStrictEqual(lm.get, lt);
    // hjälparna
    assert.ok(sl.samma('Vimmerby Eken 9', 'Eken *:9', 'Vimmerby') && sl.samma('KISA s:1', 'Kisa S:1', 'Kinda') && !sl.samma('Kisa 1:1', 'Kisa 1:11', 'Kinda'));
    assert.deepStrictEqual([kolla(i0, '0513', 'Staren 1:2'), kolla(i0, '0513', 'Staren 1:99'), kolla(i0, '0884', 'Eken 9')], [0, 1, 2]);
    await fsp.rm(inst.sparrlista);
    p0.close();
  }

  // ---------------------------------------------------------------- Markhöjdmodell genom proxyn (läget utan konto)
  {
    // en liten låtsasruta, 1 m, 400 × 300 pixlar från 539 600, 6 427 850: höjden = 100 + (x − 539 600) / 10
    const W = 400, H = 300, z = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) z[j * W + i] = 100 + (i + 0.5) / 10;
    lm.rutor['/hojd/data/grid/mhm/64_5/m642_53.tif'] = flyttalsTiff(z, W, H, 539600, 6427850);
    const T = globalThis.Terrang;
    // appens egen läsning (karna.js) med proxyns huvuden i stället för inloggningen
    const huvud = { Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123', 'X-Real-IP': '10.2.2.2' };
    const mos = await T.lasHojder({ xmin: 539700, ymin: 6427600, xmax: 539800, ymax: 6427700 }, huvud, { urlFor: r => `${bas}/v1/hojd/${r.id}.tif` });
    assert.deepStrictEqual(mos.rutor, ['642_53']);
    const v = T.sampla(mos, 539750.5, 6427650.5);
    assert.ok(Math.abs(v - (100 + 150.5 / 10)) < 0.01, 'höjden ' + v);
    // utan Range, med för stor Range, en ruta utanför Sverige, utan provnyckel
    const hr = (h, vag = '/v1/hojd/642_53.tif') => fetch(bas + vag, { headers: Object.assign({}, huvud, h) });
    assert.strictEqual((await hr({})).status, 416);
    assert.strictEqual((await hr({ Range: 'bytes=0-40000000' })).status, 416);
    assert.strictEqual((await hr({ Range: 'bytes=0-15' }, '/v1/hojd/999_99.tif')).status, 404);
    assert.strictEqual((await hr({ Range: 'bytes=0-15' }, '/v1/hojd/642_5.tif')).status, 404);
    assert.strictEqual((await hr({ Range: 'bytes=0-15', 'X-PU-Prov': 'fel' })).status, 503);
    const ok = await hr({ Range: 'bytes=0-15' });
    assert.strictEqual(ok.status, 206);
    assert.ok(/^bytes 0-15\//.test(ok.headers.get('content-range')));
    assert.ok(ok.headers.get('access-control-expose-headers').includes('Content-Range'));
    // felet från proxyn syns som text i appen
    await assert.rejects(T.lasHojder({ xmin: 539700, ymin: 6427600, xmax: 539800, ymax: 6427700 }, Object.assign({}, huvud, { 'X-PU-Prov': 'fel' }),
      { urlFor: r => `${bas}/v1/hojd/${r.id}.tif` }), /inte öppet än/);
    // gränsen per minut
    const inst5 = Object.assign({}, inst, { hojdPerMinut: 2 });
    const p5 = skapaServer(inst5, deps), port5 = await lyssna(p5);
    const h5 = () => fetch(`http://127.0.0.1:${port5}/v1/hojd/642_53.tif`, { headers: Object.assign({}, huvud, { Range: 'bytes=0-15' }) });
    assert.strictEqual((await h5()).status, 206);
    assert.strictEqual((await h5()).status, 206);
    assert.strictEqual((await h5()).status, 429);
    p5.close();
  }

  // ---------------------------------------------------------------- Laserdata skog genom proxyn (öppna data, besked 11)
  {
    const lvag = '/v1/laser/pointcloud/sls/21c007/y21c007-64275_5375_25.copc.laz';
    lm.rutor['/hojd/data/pointcloud/sls/21c007/y21c007-64275_5375_25.copc.laz'] = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
    const lr = (h, vag = lvag, p = port) => fetch(`http://127.0.0.1:${p}${vag}`, { headers: Object.assign({ Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123', 'X-Real-IP': '10.3.3.3' }, h) });
    const ok = await lr({ Range: 'bytes=300-309' });
    assert.strictEqual(ok.status, 206);
    assert.deepStrictEqual([...new Uint8Array(await ok.arrayBuffer())], Array.from({ length: 10 }, (_, i) => (300 + i) % 251));
    assert.strictEqual((await lr({})).status, 416, 'aldrig hela rutan');
    assert.strictEqual((await lr({ Range: 'bytes=0-40000000' })).status, 416);
    assert.strictEqual((await lr({ Range: 'bytes=0-9', 'X-PU-Prov': 'fel' })).status, 503);
    assert.strictEqual((await lr({ Range: 'bytes=0-9' }, '/v1/laser/pointcloud/sls/21c007/finns-inte.copc.laz')).status, 404);
    // bara laserrutor under /hojd/data/: ingen väg till andra produkter
    const bas404 = ['/v1/laser/x.copc.laz', '/v1/laser/pointcloud/sls/a.zip', '/v1/laser/a/%2e%2e/%2e%2e/fastighet/x.copc.laz', '/v1/laser/a/..%2f..%2ffastighet/x.copc.laz', '/v1/laser/a//b.copc.laz'];
    for (const v of bas404) assert.strictEqual((await lr({ Range: 'bytes=0-9' }, v)).status, 404, v);
    // gränserna är egna: höjddatans räknare påverkas inte
    const p6 = skapaServer(Object.assign({}, inst, { laserPerMinut: 2 }), deps), port6 = await lyssna(p6);
    assert.strictEqual((await lr({ Range: 'bytes=0-9' }, lvag, port6)).status, 206);
    assert.strictEqual((await lr({ Range: 'bytes=0-9' }, lvag, port6)).status, 206);
    assert.strictEqual((await lr({ Range: 'bytes=0-9' }, lvag, port6)).status, 429);
    assert.strictEqual((await lr({ Range: 'bytes=0-9' }, '/v1/hojd/642_53.tif', port6)).status, 206);
    p6.close();
    const p7 = skapaServer(Object.assign({}, inst, { laserBytePerDygn: 15 }), deps), port7 = await lyssna(p7);
    assert.strictEqual((await lr({ Range: 'bytes=0-9' }, lvag, port7)).status, 206);
    const slut = await lr({ Range: 'bytes=0-9' }, lvag, port7);
    assert.strictEqual(slut.status, 429); assert.ok(/laserdata i dag/.test((await slut.json()).fel));
    p7.close();
  }

  // ---------------------------------------------------------------- marktäcket (öppna data, besked 11)
  {
    const m = await json('/v1/marktacke', U);
    assert.strictEqual(m.status, 200, JSON.stringify(m.j));
    assert.deepStrictEqual(Object.keys(m.j).sort(), ['klasser', 'linjer', 'vatten', 'ytor']);
    assert.ok(m.j.ytor.length > 0 && m.j.ytor.every(y => typeof y.klass === 'string' && y.klass));
    for (const y of m.j.ytor) for (const ring of y.ringar) for (const p of ring) assert.ok(p[0] >= U.xmin && p[0] <= U.xmax && p[1] >= U.ymin && p[1] <= U.ymax, 'klippt');
    assert.deepStrictEqual(m.j.vatten, [], 'vattnet bara när strandskyddet behöver det');
    assert.strictEqual(lm.get.marktacke, 1);
    assert.ok((await json('/v1/marktacke', Object.assign({}, U, { vatten: 500 }))).status === 200);
    assert.strictEqual(lm.get.marktacke, 1, 'andra gången ur cachen');
    assert.strictEqual((await json('/v1/marktacke', stor)).status, 413);
    assert.strictEqual((await json('/v1/marktacke', Object.assign({}, U, { kommuner: 'x' }))).status, 400);
    assert.deepStrictEqual((await fsp.readdir(path.join(cacheDir, 'marktacke', '0513'))).filter(x => !/\.gpkg$|^meta\.json$/.test(x)), [], 'bara GeoPackagen');
    await fsp.rm(path.join(cacheDir, 'marktacke'), { recursive: true });   // testen av cachen nedan räknar filerna
  }

  // ---------------------------------------------------------------- gränser per IP (JH)
  {
    const inst2 = Object.assign({}, inst, { perMinut: 3, ytaPerDygn: 1e9 });
    const p2 = skapaServer(inst2, deps), port2 = await lyssna(p2);
    const q = (h = {}) => fetch(`http://127.0.0.1:${port2}/v1/byggnad?${new URLSearchParams(U)}`, { headers: Object.assign({ Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123', 'X-Real-IP': '10.1.1.1' }, h) });
    for (let i = 0; i < 3; i++) assert.strictEqual((await q()).status, 200);
    assert.strictEqual((await q()).status, 429, 'fjärde inom minuten');
    assert.strictEqual((await q({ 'X-Real-IP': '10.1.1.2' })).status, 200, 'en annan adress');
    p2.close();
    const inst3 = Object.assign({}, inst, { ytaPerDygn: 0.5e6 });
    const p3 = skapaServer(inst3, deps), port3 = await lyssna(p3);
    const q3 = () => fetch(`http://127.0.0.1:${port3}/v1/byggnad?${new URLSearchParams(U)}`, { headers: { Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123', 'X-Real-IP': '10.1.1.3' } });
    assert.strictEqual((await q3()).status, 200, '0,21 km²');
    assert.strictEqual((await q3()).status, 200, '0,42 km²');
    assert.strictEqual((await q3()).status, 429, 'ytan per dygn');
    p3.close();
  }

  // ---------------------------------------------------------------- cachen: ändrad fil, gallring och tak (JE, JG)
  {
    // Lantmäteriet ändrar filen; inom en timme frågas inte, sedan hämtas den igen
    lm.etag.fastighet = '"f2"';
    await json('/v1/fastighet', Object.assign({}, U, P12));
    assert.strictEqual(lm.get.fastighet, 1);
    const metaFil = path.join(cacheDir, 'fastighet', '0513', 'meta.json');
    const meta = JSON.parse(await fsp.readFile(metaFil, 'utf8'));
    meta.kollad -= 2 * 36e5;
    await fsp.writeFile(metaFil, JSON.stringify(meta));
    await json('/v1/fastighet', Object.assign({}, U, P12));
    assert.strictEqual(lm.get.fastighet, 2, 'hämtad igen när Lantmäteriets fil har ändrats');
    assert.strictEqual(JSON.parse(await fsp.readFile(metaFil, 'utf8')).etag, '"f2"');

    // gallringen: byggnadsfilen hämtades för 31 dagar sedan
    const bMeta = path.join(cacheDir, 'byggnad', '0513', 'meta.json');
    const m = JSON.parse(await fsp.readFile(bMeta, 'utf8'));
    m.hamtad -= 31 * 864e5;
    await fsp.writeFile(bMeta, JSON.stringify(m));
    await fsp.mkdir(path.join(cacheDir, 'byggnad', '.0999.dead'), { recursive: true });
    const gammal = new Date(Date.now() - 2 * 36e5);
    await fsp.utimes(path.join(cacheDir, 'byggnad', '.0999.dead'), gammal, gammal);
    const g = await cache.gallra(inst);
    assert.deepStrictEqual(g.raderade.map(x => `${x.produkt} ${x.kod}: ${x.orsak}`).sort(),
      ['byggnad .0999.dead: ofullständig', 'byggnad 0513: äldre än 30 dagar']);
    assert.ok(!fs.existsSync(path.join(cacheDir, 'byggnad', '0513')));
    assert.ok(fs.existsSync(path.join(cacheDir, 'fastighet', '0513')));
    assert.ok(/gallring: 2 raderade/.test(await fsp.readFile(path.join(cacheDir, '_gallring.log'), 'utf8')));
    s = await json('/status');
    assert.strictEqual(s.j.cache.gallring.raderade, 2);
    assert.strictEqual(s.j.cache.filer, 1);
    assert.strictEqual(s.j.cache.maxAlderDagar, 30);
    // nästa begäran hämtar filen igen
    await json('/v1/byggnad', U);
    assert.strictEqual(lm.get.byggnad, 2);
    // taket: den som användes längst tillbaka raderas först (fastighetsfilen)
    const fm = JSON.parse(await fsp.readFile(metaFil, 'utf8'));
    fm.anvand -= 1000;
    await fsp.writeFile(metaFil, JSON.stringify(fm));
    const g2 = await cache.gallra(Object.assign({}, inst, { cacheTak: 10000 }));
    assert.deepStrictEqual(g2.raderade.map(x => `${x.produkt} ${x.kod}: ${x.orsak}`), ['fastighet 0513: taket för cachen']);
    assert.ok(fs.existsSync(path.join(cacheDir, 'byggnad', '0513')));
  }

  // ---------------------------------------------------------------- nya kommunfiler per dygn (JH)
  {
    const inst4 = Object.assign({}, inst, { nyaKommunerPerDygn: 0 });
    const p4 = skapaServer(inst4, deps), port4 = await lyssna(p4);
    const r4 = await fetch(`http://127.0.0.1:${port4}/v1/fastighet?${new URLSearchParams(Object.assign({}, U, P12))}`, { headers: { Origin: URSPRUNG, 'User-Agent': UA, 'X-PU-Prov': 'provnyckel-123' } });
    assert.strictEqual(r4.status, 429, 'fastighetsfilen raderades av taket och får inte hämtas igen');
    p4.close();
  }

  // ---------------------------------------------------------------- inloggningen och loggen
  const allt = loggar.join('\n');
  assert.ok(!allt.includes(LOSEN) && !allt.includes(ANV), 'systemkontot i loggen');
  assert.ok(!/6427|5396|642_53|10\.[0-3]\.[0-3]\./.test(allt), 'koordinater eller IP-adresser i loggen');
  assert.ok(/GET \/v1\/fastighet 200/.test(allt));
  for (const fil of await fsp.readdir(cacheDir, { recursive: true })) assert.ok(!/\.zip$/.test(fil), 'zip kvar: ' + fil);

  proxy.close(); lmServer.close();
  await fsp.rm(cacheDir, { recursive: true, force: true });
  console.log('pu: alla test godkända');
})().catch(e => { console.error(e); process.exit(1); });
