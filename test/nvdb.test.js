// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Kör med: node test/nvdb.test.js
// Vägar ur NVDB (0.17.12): tolkningen av tabellerna, sammanslagningen med OpenStreetMap, reserverna när en källa
// inte svarar, och nvdb.php mot ett låtsas-Trafikverket (om PHP finns).
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn, spawnSync } = require('child_process');
globalThis.proj4 = require('../vendor/proj4.js');
globalThis.Terrang = require('../js/karna.js');
globalThis.Dxf = require('../js/dxf.js');
const V = globalThis.Vagar = require('../js/vagar.js');
const N = globalThis.Nvdb = require('../js/nvdb.js');
Terrang.registreraZoner();
const nara = (a, b, tol, txt) => assert.ok(Math.abs(a - b) <= tol, `${txt}: ${a} borde vara ${b} ± ${tol}`);
const id = p => p.slice();
const wkt = pts => `LINESTRING Z (${pts.map(p => `${p[0]} ${p[1]} 12.5`).join(', ')})`;

// ---------------------------------------------------------------- vägtyperna
assert.deepStrictEqual(N.vagtyp('bilnät', null, ['Lokalgata liten'], '7'), { typ: 'residential', vagslag: 'Lokalgata liten' });
assert.strictEqual(N.vagtyp('bilnät', null, ['Motorväg', 'Nej', 'Nej', 'Ja'], '1').typ, 'motorway_link');
assert.strictEqual(N.vagtyp('bilnät', null, ['Lokalgata liten', 'Ja'], '7').typ, 'pedestrian');
assert.strictEqual(N.vagtyp('bilnät', null, null, '9').typ, 'track', 'utan vägslag: vägklassen');
assert.strictEqual(N.vagtyp('bilnät', null, null, null).typ, 'road');
assert.strictEqual(N.vagtyp('cykelnät', 'Gång- och cykelbana', null, null).typ, 'cycleway');
assert.strictEqual(N.vagtyp('cykelnät', 'Cykelfält', null, null), null);
assert.strictEqual(N.vagtyp('gångnät', 'Trappa', null, null).typ, 'steps');
assert.strictEqual(N.vagtyp('cykelnät', 'Cykelpassage och övergångsställe', null, null).typ, 'crossing');
for (const s of ['Landsväg', 'Huvudgata', 'Kvartersväg', 'Småväg enkel standard']) assert.strictEqual(V.slag(V.klass(N.vagtyp('bilnät', null, [s], '7').typ)), 'bil');
assert.deepStrictEqual(N.lasWkt('LINESTRING Z (1.5 2 3, 4 5 6.25)'), [[1.5, 2], [4, 5]].map((p, i) => i ? p : p));

// ---------------------------------------------------------------- tabellerna blir linjer
const d = { tabeller: {
  natet: [['1:1', 0, 0.5, 'bilnät', '(0 100, 100 100)'], ['1:1', 0.5, 1, 'bilnät', '(100 100, 200 100)'], ['2:2', 0, 1, 'bilnät', '(100 0, 100 99.8)'], ['3:3', 0, 1, 'cykelnät', '(0 110, 200 110)']],
  bredd: [['1:1', 0, 0.25, 6.5], ['1:1', 0.25, 1, 8], ['2:2', 0, 1, 5]],
  namn: [['1:1', 0, 1, 'Storgatan']], ovrigt: [['2:2', 0, 1, 'Sågvägen'], ['1:1', 0, 1, 'fel namn']],
  gcm: [['3:3', 0, 1, 'Gång- och cykelbana']], slag: [['1:1', 0, 1, 'Huvudgata', 'Nej', 'Nej', 'Nej'], ['2:2', 0, 1, 'Lokalgata liten', 'Nej', 'Nej', 'Nej']], klass: [],
} };
const lin = N.linjer(d, id);
assert.deepStrictEqual(lin.map(l => [l.element, l.typ, l.namn, l.bredd, l.pts[0][0], l.pts[l.pts.length - 1][0]]), [
  ['1:1', 'tertiary', 'Storgatan', 6.5, 0, 50], ['1:1', 'tertiary', 'Storgatan', 8, 50, 100], ['1:1', 'tertiary', 'Storgatan', 8, 100, 200],
  ['2:2', 'residential', 'Sågvägen', 5, 100, 100], ['3:3', 'cycleway', '', undefined, 0, 200]]);
assert.deepStrictEqual(V.schablon(lin[0]), { bredd: 6.5, kalla: 'nvdb' });
assert.strictEqual(V.schablon(lin[4]).kalla, 'schablon');
// Sågvägen slutar 20 cm från Storgatan: ansluts, så att korsningen blir en punkt
const ans = V.anslut(lin);
assert.deepStrictEqual(ans[3].pts[1], [100, 100]);
assert.ok(V.stracker(ans).noder.bil.some(p => p[0] === 100 && p[1] === 100));
// en anslutning mitt på en linje ger linjen en punkt där
const mitt = V.anslut([{ lager: 'VAG_LOKALGATA', pts: [[0, 0], [100, 0]] }, { lager: 'VAG_LOKALGATA', pts: [[30, 0.2], [30, 50]] }, { lager: 'VAG_GANG_CYKEL', pts: [[60, 0.2], [60, 50]] }]);
assert.deepStrictEqual(mitt[0].pts, [[0, 0], [30, 0], [100, 0]], 'gångvägen räknas inte');

// ---------------------------------------------------------------- NVDB och OSM tillsammans
const osmVag = (typ, pts, namn = '') => ({ lager: V.klass(typ), slag: V.slag(V.klass(typ)), typ, namn, pts });
const nv = V.anslut(lin);
{
  const ut = V.slaIhop(nv, [
    osmVag('tertiary', [[0, 103], [100, 103], [150, 102.5], [200, 102]], 'Storgatan'),    // samma väg, 3 m fel
    osmVag('service', [[150, 102.5], [150, 160]]),                         // uppfart från den borttagna vägen
    osmVag('residential', [[100, 103], [100, 0], [100, -200]]),            // samma som Sågvägen, och 200 m till
    osmVag('footway', [[20, 60], [80, 60]]),                               // en stig som bara finns i OSM
    osmVag('cycleway', [[0, 111], [200, 111]]),                            // finns i NVDB
    osmVag('footway', [[0, 97], [200, 97]]),                               // trottoar längs gatan: annat slag, behålls
  ]);
  const o = ut.filter(l => l.kalla === 'osm');
  assert.deepStrictEqual(o.map(l => l.typ).sort(), ['footway', 'footway', 'residential', 'service']);
  assert.strictEqual(ut.length - o.length, nv.length, 'NVDB:s linjer är alla kvar');
  const uppfart = o.find(l => l.typ === 'service');
  assert.deepStrictEqual(uppfart.pts[0], [150, 100], 'uppfarten når fram till NVDB:s linje');
  assert.ok(ut.some(l => l.element === '1:1' && l.pts.some(p => p[0] === 150 && p[1] === 100)), 'och linjen har en punkt där');
  const forl = o.find(l => l.typ === 'residential');
  nara(forl.pts[0][1], 0, 6, 'förlängningen börjar där NVDB slutar'); assert.strictEqual(forl.pts[forl.pts.length - 1][1], -200);
  assert.deepStrictEqual(o.find(l => l.typ === 'footway' && l.pts[0][1] === 60).pts, [[20, 60], [80, 60]], 'stigen är orörd');
}
// en korsande OSM-väg är inte samma väg
assert.strictEqual(V.slaIhop(nv, [osmVag('track', [[40, 60], [40, 140]])]).filter(l => l.kalla === 'osm').length, 1);
// utan OSM är NVDB orört
assert.deepStrictEqual(V.slaIhop(nv, []), V.anslut(nv, { bara: () => false }));

// ---------------------------------------------------------------- källraden
assert.strictEqual(V.kallrad({ linjer: [] }), 'Vägar © OpenStreetMap-bidragsgivare (ODbL)', 'äldre resultat');
assert.strictEqual(V.kallrad({ kallor: { nvdb: true, osm: true } }), 'Vägar: Trafikverket, NVDB (CC0), och © OpenStreetMap-bidragsgivare (ODbL)');
assert.strictEqual(V.kallrad({ kallor: { nvdb: true, osm: false } }), 'Vägar: Trafikverket, NVDB (CC0)');
assert.strictEqual(V.kallnamn({ kallor: { nvdb: true, osm: true } }), 'NVDB och OSM');

// ---------------------------------------------------------------- av tills ägaren har jämfört
{
  const lagrat = {};
  globalThis.localStorage = { getItem: k => lagrat[k] || null, setItem: (k, v) => { lagrat[k] = v; }, removeItem: k => { delete lagrat[k]; } };
  globalThis.window = {}; require('../config.js');
  globalThis.TERRANG_KONFIG = window.TERRANG_KONFIG; delete globalThis.window;
  assert.strictEqual(TERRANG_KONFIG.nvdbPa, false);
  assert.strictEqual(N.adress(), '');
  let nyAdress = '';
  assert.ok(N.lasProv({ href: 'https://hojdkurvor.se/?nvdb=prov&x=1#a' }, { replaceState: (s, t, u) => { nyAdress = u; } }));
  assert.strictEqual(nyAdress, '/?x=1#a'); assert.strictEqual(N.adress(), 'nvdb.php');
  N.lasProv({ href: 'https://hojdkurvor.se/?nvdb=bort' }, null); assert.strictEqual(N.adress(), '');
}

// ---------------------------------------------------------------- hämtningen och reserverna
const U = { xmin: 600000, ymin: 6400000, xmax: 600200, ymax: 6400200 };
const flytta = t => t.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)(?=[,)])/g, (_, x, y) => `${600000 + +x} ${6400000 + +y}`);
const svarN = { ok: true, hamtad: '2026-12-31', tabeller: Object.assign({}, d.tabeller, { natet: d.tabeller.natet.map(r => [...r.slice(0, 4), flytta(r[4])]) }), saknas: {} };
const tillLL = Terrang.omvandlare(3006, 4326).forward;
const osmJson = JSON.stringify({ elements: [['footway', [[20, 60], [80, 60]]], ['tertiary', [[0, 102], [200, 102]]]].map(([h, p]) => ({ type: 'way', tags: { highway: h },
  geometry: p.map(q => tillLL([600000 + q[0], 6400000 + q[1]])).map(([lon, lat]) => ({ lon, lat })) })) });
(async () => {
  globalThis.self = globalThis; self.TERRANG_PAUSER = [1]; self.TERRANG_OSM_VANTA = 60;
  const svar = (t, status = 200) => ({ ok: status === 200, status, text: async () => t, json: async () => JSON.parse(t) });
  let nvdb, osm, adresser = [];
  globalThis.fetch = (url, o) => { adresser.push(url); return url.startsWith('nvdb.php') ? nvdb() : osm(url, o); };
  const h = () => V.hamta({ utsnitt: U, epsg: 3006, nvdb: 'nvdb.php' });
  nvdb = async () => svar(JSON.stringify(svarN)); osm = async () => svar(osmJson);
  let v = await h();
  assert.deepStrictEqual([v.kallor, v.varning], [{ nvdb: true, osm: true }, undefined]);
  assert.deepStrictEqual(v.linjer.filter(l => l.kalla === 'osm').map(l => l.typ), ['footway']);
  const m = adresser.find(a => a.startsWith('nvdb.php')).match(/bbox=(\d+),(\d+),(\d+),(\d+)$/).slice(1).map(Number);
  assert.deepStrictEqual(m, [599980, 6399980, 600220, 6400220]);
  // ytorna: bredden ur NVDB, en sammanhängande gata
  const u = V.utkast(v, U, null, { cell: 0.25 });
  assert.ok(u.profiler.filter(p => p.namn === 'Storgatan').every(p => p.kalla === 'nvdb'));
  assert.strictEqual(u.bil.length, 1);
  nara(u.bil[0].yta, 50 * 6.5 + 150 * 8 + 96 * 5, 40, 'gatornas yta');
  assert.ok(V.dxf(Object.assign(v, { ytor: u }), U, 0, 0, { slag: 'bil' }).includes('VAG_HUVUDVAG'));
  // OSM svarar inte, eller dröjer: NVDB räcker, med en varning
  for (const f of [async () => svar('', 400), () => new Promise(() => {})]) {
    osm = f; v = await h();
    assert.deepStrictEqual(v.kallor, { nvdb: true, osm: false }); assert.ok(/stigar och uppfarter kan saknas/.test(v.varning));
    assert.ok(v.linjer.length >= 4);
  }
  // NVDB svarar inte: bara OSM, med en varning
  osm = async () => svar(osmJson);
  for (const f of [async () => svar('{"ok":false,"fel":"Trafikverket svarade inte."}', 502), async () => { throw new TypeError('x'); }, async () => svar('{"ok":true}'), async () => svar('<html>')]) {
    nvdb = f; v = await h();
    assert.strictEqual(v.linjer.length, 2); assert.ok(/^NVDB svarade inte \(.+[^.]\)\. Alla vägar kommer från OpenStreetMap\.$/.test(v.varning), v.varning);
    assert.strictEqual(V.kallnamn(v), 'OSM');
  }
  osm = async () => svar('', 400);
  await assert.rejects(h(), /OpenStreetMap svarade 400\. NVDB svarade inte heller/);
  // avstängt: ingen fråga till nvdb.php
  adresser = []; osm = async () => svar(osmJson);
  v = await V.hamta({ utsnitt: U, epsg: 3006 });
  assert.ok(!('kallor' in v) && adresser.every(a => !a.includes('nvdb')));
  // i en lokal zon
  nvdb = async () => svar(JSON.stringify(svarN));
  const tz = Terrang.omvandlare(3006, 3008).forward, a = tz([U.xmin, U.ymin]), b = tz([U.xmax, U.ymax]);
  v = await V.hamta({ utsnitt: { xmin: a[0], ymin: a[1], xmax: b[0], ymax: b[1] }, epsg: 3008, nvdb: 'nvdb.php' });
  const s0 = v.alla.find(l => l.namn === 'Storgatan').pts, vantat = tz([600050, 6400100]);
  assert.ok(v.alla.some(l => l.pts.some(p => Math.hypot(p[0] - vantat[0], p[1] - vantat[1]) < 0.05)), JSON.stringify(s0));

  await provaPhp();
  console.log('nvdb: ok');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });

// ---------------------------------------------------------------- nvdb.php
async function provaPhp() {
  if (spawnSync('php', ['-v']).status !== 0) { console.log('nvdb.php: PHP saknas, hoppar över'); return; }
  const fetchN = (...x) => new Promise((ok, fel) => { const [u, o = {}] = x; http.get(u, { headers: o.headers }, r => { let t = ''; r.on('data', c => { t += c; }); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, text: t, json: () => JSON.parse(t) })); }).on('error', fel); });
  const fragor = []; let lage = 'ok';
  const post = (extra, pts) => Object.assign({ Element_Id: '1:1', Start_Measure: 0, End_Measure: 1, Geometry: { 'WKT-SWEREF99TM-3D': wkt(pts || [[600000.123, 6400100], [600200, 6400100]]), 'WKT-WGS84-3D': 'LINESTRING Z (15 57 1)' } }, extra);
  const DATA = { 'Vägtrafiknät': [post({ 'Nättyp': 'bilnät' }), post({ Element_Id: '9:9', Deleted: true })], 'Vägbredd': [post({ Bredd: 6.5 })], Gatunamn: [post({ Namn: 'Åsgatan "X"' })],
    'Vägslag': [post({ Typ: 'Huvudgata', 'Gågata': 'Nej', 'Avfartsväg_Påfartsväg': 'Nej' })] };
  const trv = http.createServer((req, res) => {
    let t = ''; req.on('data', c => { t += c; }); req.on('end', () => {
      const objekt = t.match(/objecttype="([^"]+)"/)[1]; fragor.push(t);
      res.setHeader('Content-Type', 'application/json');
      const ut = r => res.end(JSON.stringify({ RESPONSE: { RESULT: [r] } }));
      if (lage === 'nere') { res.statusCode = 500; res.end('fel'); return; }
      if (!t.includes('authenticationkey="hemlig&amp;nyckel"')) { res.statusCode = 401; ut({ ERROR: { SOURCE: 'Security', MESSAGE: 'Invalid authentication' } }); return; }
      if (lage === 'utan slag' && objekt === 'Vägslag') { ut({ ERROR: { MESSAGE: 'Unknown objecttype' } }); return; }
      ut({ [objekt]: DATA[objekt] || [] });
    });
  });
  const trvPort = await new Promise(ok => trv.listen(0, '127.0.0.1', () => ok(trv.address().port)));
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'nvdb-')), app = path.join(mapp, 'app'); fs.mkdirSync(app);
  fs.copyFileSync(path.join(__dirname, '..', 'nvdb.php'), path.join(app, 'nvdb.php'));
  const port = 20000 + Math.floor(Math.random() * 20000), php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', app], { stdio: 'ignore' });
  const bas = `http://127.0.0.1:${port}/nvdb.php`, sida = { headers: { 'Sec-Fetch-Site': 'same-origin' } }, bbox = '?bbox=600010,6400010,600190,6400190';
  try {
    for (let i = 0; i < 50; i++) { try { await fetchN(bas); break; } catch (e) { await new Promise(k => setTimeout(k, 100)); } }
    assert.deepStrictEqual((await fetchN(bas)).json(), { ok: true, uppsatt: false, format: N.FORMAT });
    assert.strictEqual((await fetchN(bas + bbox, sida)).status, 503);
    const konfig = nyckel => fs.writeFileSync(path.join(mapp, 'nvdb-config.php'), `<?php return ['nyckel' => '${nyckel}', 'mapp' => '${mapp}/cache', 'adress' => 'http://127.0.0.1:${trvPort}/'];`);
    konfig('fel');
    let r = await fetchN(bas + bbox, sida);
    assert.strictEqual(r.status, 502); assert.ok(/Invalid authentication/.test(r.json().fel)); assert.ok(!r.text.includes('hemlig'));
    konfig('hemlig&nyckel');
    assert.strictEqual((await fetchN(bas)).json().uppsatt, true);
    // bara från Höjdkurvor
    assert.strictEqual((await fetchN(bas + bbox)).status, 403);
    assert.strictEqual((await fetchN(bas + bbox, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.strictEqual((await fetchN(bas + bbox, { headers: { Referer: 'https://example.com/' } })).status, 403);
    // rutan
    for (const [q, kod] of [['1,2,3', 400], ['600000,6400000,600000,6400000', 400], ['600000,6400000,606000,6406000', 413], ["600000,6400000,600100,6400100'/>", 400], ['100000,6400000,100100,6400100', 400]])
      assert.strictEqual((await fetchN(`${bas}?bbox=${encodeURIComponent(q)}`, sida)).status, kod, q);
    fragor.length = 0;
    r = await fetchN(bas + bbox, { headers: { Referer: `http://127.0.0.1:${port}/` } });
    assert.strictEqual(r.status, 200, r.text);
    const j = r.json();
    assert.deepStrictEqual(j.ruta, [600000, 6400000, 600250, 6400250]);
    assert.deepStrictEqual(j.tabeller.natet, [['1:1', 0, 1, 'bilnät', 'LINESTRING Z (600000.12 6400100, 600200 6400100)']]);
    assert.deepStrictEqual([j.tabeller.bredd, j.tabeller.namn, j.tabeller.slag, j.tabeller.gcm], [[['1:1', 0, 1, 6.5]], [['1:1', 0, 1, 'Åsgatan "X"']], [['1:1', 0, 1, 'Huvudgata', 'Nej', null, 'Nej']], []]);
    assert.ok(fragor.length === 7 && fragor.every(t => t.includes('value="600000 6400000, 600250 6400250"')));
    const l = N.linjer(j, id); assert.deepStrictEqual([l.length, l[0].typ, l[0].bredd, l[0].namn], [1, 'tertiary', 6.5, 'Åsgatan "X"']);
    // sparat: ingen ny fråga, också för en närliggande ruta
    await fetchN(`${bas}?bbox=600050,6400050,600200,6400200`, sida); assert.strictEqual(fragor.length, 7);
    // efter 31 dagar frågas Trafikverket igen; svarar det inte används det gamla
    const fil = path.join(mapp, 'cache', fs.readdirSync(path.join(mapp, 'cache'))[0]), gammal = dgr => { const t = Date.now() / 1000 - dgr * 86400; fs.utimesSync(fil, t, t); };
    gammal(31); lage = 'nere';
    assert.strictEqual((await fetchN(bas + bbox, sida)).status, 200); assert.ok(fragor.length > 7);
    lage = 'ok'; gammal(31); await fetchN(bas + bbox, sida); assert.ok(Date.now() - fs.statSync(fil).mtimeMs < 1e5, 'förnyat');
    // en valfri tabell som saknas: vägarna kommer ändå, men svaret sparas inte
    lage = 'utan slag';
    r = await fetchN(`${bas}?bbox=610010,6400010,610190,6400190`, sida);
    assert.deepStrictEqual(Object.keys(r.json().saknas), ['slag']); assert.strictEqual(r.headers['cache-control'], 'no-store'); assert.strictEqual(r.status, 203, 'sparas inte i webbläsaren heller');
    assert.strictEqual(fs.readdirSync(path.join(mapp, 'cache')).length, 1);
    lage = 'nere';
    assert.strictEqual((await fetchN(`${bas}?bbox=620010,6400010,620190,6400190`, sida)).status, 502);
  } finally { php.kill(); trv.close(); fs.rmSync(mapp, { recursive: true, force: true }); }
}
