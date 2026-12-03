// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Biblioteket (0.17.7): kontrollsumman, överlappet, matchningen, kropparna till och från biblioteket,
 * källraden, valet i projektfilen och bibliotek.php (om PHP finns).
 *
 *   node test/bibliotek.test.js
 */
'use strict';
const assert = require('assert');
const B = require('../js/bibliotek.js');
globalThis.Kroppgeo = require('../js/kroppgeo.js');
const V = require('../js/volym3d.js');
globalThis.Volym3D = V;
const K = require('../js/kropp.js');
const P = require('../js/projekt.js');

let antal = 0;
const jobb = [];
const prov = (namn, fn) => jobb.push(async () => { await fn(); antal++; console.log('ok', namn); });

const ruta = (x, y, b, d) => [[x, y], [x + b, y], [x + b, y + d], [x, y + d]];

prov('kontrollsumman beror inte på startpunkt, riktning eller millimetrar', async () => {
  const a = ruta(674000, 6580000, 30, 20);
  const h1 = await B.kontrollsumma(a);
  const h2 = await B.kontrollsumma(a.slice(2).concat(a.slice(0, 2)).reverse());
  const h3 = await B.kontrollsumma(a.map(p => [p[0] + 0.004, p[1] - 0.003]).concat([a[0]]));
  assert.strictEqual(h1, h2, 'annan startpunkt och riktning');
  assert.strictEqual(h1, h3, 'avrundningen och stängande punkt');
  assert.match(h1, /^[0-9a-f]{32}$/);
  assert.notStrictEqual(h1, await B.kontrollsumma(ruta(674000, 6580000, 30, 21)), 'ett annat hus');
});

prov('överlappet', () => {
  const o = B.overlapp(ruta(0, 0, 10, 10), ruta(5, 0, 10, 10));
  assert(Math.abs(o.a - 0.5) < 0.04 && Math.abs(o.b - 0.5) < 0.04, JSON.stringify(o));
  assert.deepStrictEqual(B.overlapp(ruta(0, 0, 10, 10), ruta(20, 0, 5, 5)), { a: 0, b: 0 });
  const l = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];   // L-form
  const o2 = B.overlapp(l, ruta(12, 12, 6, 6));
  assert(o2.b < 0.02, 'inte i L:ets hål');
});

prov('matchningen: kontrollsumma, överlapp, flera hus och ingen träff', async () => {
  const hus1 = ruta(674000, 6580000, 30, 20), hus2 = ruta(674040, 6580000, 10, 10), hus3 = ruta(674050, 6580000, 10, 10);
  const h1 = await B.kontrollsumma(hus1);
  const modeller = [
    { id: 'a', namn: 'Med summa', hashar: [h1], fot: ruta(673990, 6579990, 5, 5) },             // summan går före fotavtrycket
    { id: 'b', namn: 'Kvarteret', hashar: ['0'.repeat(32)], fot: ruta(674039, 6579999, 22, 12) },   // två hus under modellen
    { id: 'c', namn: 'Ingenstans', hashar: [], fot: ruta(675000, 6581000, 10, 10) },
  ];
  const hus = [{ id: 'H1', fotTM: hus1, hash: h1 }, { id: 'H2', fotTM: hus2 }, { id: 'H3', fotTM: hus3 }];
  const t = B.matcha(modeller, hus);
  assert.deepStrictEqual(t.map(x => [x.modell.id, x.hus, x.metod]), [['a', ['H1'], 'summa'], ['b', ['H2', 'H3'], 'overlapp'], ['c', [], null]]);
});

prov('kropparna till biblioteket och tillbaka till en annan zon', () => {
  const v1 = V.nyKropp({ bas: 'block', b: 20, d: 12, hojd: 9 }, 150000, 6580000, 30, 'k1', 'Stadshuset');
  const v2 = V.nyKropp({ bas: 'cylinder', b: 6, hojd: 30 }, 150005, 6580003, 39, 'k2', 'Tornet');
  v2.primitiv.pa = 'k1'; v1.primitiv.lankar = ['k2']; v2.primitiv.lankar = ['k1'];
  v1.roll = v2.roll = 'omgivning'; v1.kalla = 'LM-1'; v1.entre = [{ sida: 0, t: 0.5 }];
  const id = q => q.slice();
  const { kroppar, fot } = B.forBibliotek([v1, v2], { flytta: P.flyttaVolym, tillTM: id, union: K.union });
  assert.strictEqual(kroppar.length, 2);
  assert(!('kalla' in kroppar[0]) && !('entre' in kroppar[0]), 'projektets egna fält följer inte med');
  assert(fot.length >= 4, 'fotavtrycket');
  let n = 0;
  const modell = { id: 'abc', version: 2, namn: 'Stadshuset', av: 'Prov', licens: 'CC BY 4.0', datum: '2026-12-03', kroppar };
  const flyttad = q => [q[0] + 100, q[1] + 50];
  const ut = B.iZon(modell, ['LM-1', 'LM-2'], { flytta: P.flyttaVolym, franTM: flyttad, nyttId: () => 'n' + (++n) });
  assert.deepStrictEqual(ut.map(v => v.id), ['n1', 'n2'], 'nya id');
  assert.strictEqual(ut[1].primitiv.pa, 'n1', 'staplingen följer med');
  assert.deepStrictEqual(ut[0].primitiv.lankar, ['n2']);
  assert.strictEqual(ut[0].kalla, 'LM-1,LM-2', 'husen den ersätter');
  assert.strictEqual(ut[0].bibl.id, 'abc'); assert.strictEqual(ut[1].roll, 'omgivning'); assert.strictEqual(ut[1].status, 'befintlig');
  assert(Math.abs(ut[0].primitiv.x - (v1.primitiv.x + 100)) < 1e-6, 'läget');
  // flera hus under en modell ersätts alla
  assert.deepStrictEqual([...K.ersatta(ut)].sort(), ['LM-1', 'LM-2']);
  assert.strictEqual(B.kallrad(ut), 'Omgivning ur Höjdkurvors bibliotek, CC BY 4.0: Stadshuset (Prov).');
  assert.strictEqual(B.kallrad([v1]), '');
});

prov('valet och modellen i projektfilen', () => {
  const d = P.nytt();
  const v = V.nyKropp({ bas: 'block', b: 10, d: 8, hojd: 6 }, 150000, 6580000, 30, 'k1', 'X');
  v.bibl = { id: 'abc', version: 3, namn: 'Globen', av: 'Någon', licens: 'CC BY 4.0', datum: '2026-12-03', skrap: '<x>' };
  d.inmatning.volymer = [v, Object.assign(JSON.parse(JSON.stringify(v)), { id: 'k2', bibl: { id: 'Ogiltigt id!' } })];
  d.inmatning.omgivning = { lage: 'anvandarskapad', val: { 'LM-1': 'bibl:abc', 'LM-2': 'standard', 'LM-3': 'javascript:x' } };
  const l = P.las(JSON.parse(JSON.stringify(d)));
  assert.deepStrictEqual(l.inmatning.volymer[0].bibl, { id: 'abc', version: 3, namn: 'Globen', av: 'Någon', licens: 'CC BY 4.0', datum: '2026-12-03' });
  assert(!('bibl' in l.inmatning.volymer[1]), 'ogiltigt bibl tas bort');
  assert.deepStrictEqual(l.inmatning.omgivning, { lage: 'anvandarskapad', val: { 'LM-1': 'bibl:abc', 'LM-2': 'standard' } });
});

prov('bibliotek.php (om PHP finns)', async () => {
  const { spawnSync, spawn } = require('child_process');
  if (spawnSync('php', ['-v']).status !== 0) { console.log('   (PHP saknas, hoppar över)'); return; }
  const fs = require('fs'), os = require('os'), path = require('path');
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'bibl-')), app = path.join(mapp, 'app');
  fs.mkdirSync(app);
  fs.copyFileSync(path.join(__dirname, '..', 'bibliotek.php'), path.join(app, 'bibliotek.php'));
  const port = 18000 + Math.floor(Math.random() * 1000), bas = `http://127.0.0.1:${port}/bibliotek.php`;
  const srv = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', app], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(bas); break; } catch (e) { await new Promise(r => setTimeout(r, 100)); } }
    // utan inställningar: tom lista, appen använder standardhusen
    let r = await (await fetch(bas + '?bbox=674000,6580000,674100,6580100')).json();
    assert.deepStrictEqual([r.ok, r.uppsatt, r.modeller], [true, false, []]);
    fs.writeFileSync(path.join(mapp, 'bibliotek-config.php'), `<?php return ['nyckel' => 'hemlig', 'mapp' => ${JSON.stringify(path.join(mapp, 'data'))}];`);
    const post = (kropp, nyckel, extra = '') => fetch(bas + extra, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bibliotek-Nyckel': nyckel, Origin: `http://127.0.0.1:${port}` }, body: JSON.stringify(kropp) });
    const modell = { namn: 'Stadshuset', av: 'Prov', hashar: ['a'.repeat(32), 'inte en summa'], fot: ruta(674010, 6580010, 30, 20), kroppar: [{ id: 'k1', fotavtryck: ruta(674010, 6580010, 30, 20) }] };
    assert.strictEqual((await post(modell, 'fel')).status, 403, 'fel nyckel');
    r = await (await post(modell, 'hemlig')).json();
    assert(r.ok && r.version === 1 && /^[0-9a-f]{16}$/.test(r.id), JSON.stringify(r));
    const r2 = await (await post(Object.assign({}, modell, { id: r.id, namn: 'Stadshuset, rättat' }), 'hemlig')).json();
    assert.strictEqual(r2.version, 2, 'ny version');
    assert.strictEqual((await post(Object.assign({}, modell, { fot: ruta(10, 10, 5, 5) }), 'hemlig')).status, 400, 'utanför Sverige');
    r = await (await fetch(bas + '?bbox=674000,6580000,674100,6580100')).json();
    assert.strictEqual(r.modeller.length, 1); assert.strictEqual(r.modeller[0].version, 2); assert.strictEqual(r.modeller[0].namn, 'Stadshuset, rättat');
    assert.deepStrictEqual(r.modeller[0].hashar, ['a'.repeat(32)], 'bara riktiga kontrollsummor');
    assert.strictEqual((await (await fetch(bas + '?bbox=600000,6500000,600100,6500100')).json()).modeller.length, 0, 'utanför rutan');
    assert.strictEqual((await (await fetch(bas + '?id=' + r.modeller[0].id)).json()).versioner.length, 2);
    // dölja
    assert((await (await post({ id: r.modeller[0].id, status: 'dold' }, 'hemlig', '?atgard=status')).json()).ok);
    assert.strictEqual((await (await fetch(bas + '?bbox=674000,6580000,674100,6580100')).json()).modeller.length, 0, 'dold');
    // från en annan webbplats
    const annan = await fetch(bas, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bibliotek-Nyckel': 'hemlig', Origin: 'https://annan.example' }, body: JSON.stringify(modell) });
    assert.strictEqual(annan.status, 403);
  } finally { srv.kill(); }
});

(async () => {
  for (const j of jobb) await j();
  console.log(`${antal} prov godkända`);
})().catch(e => { console.error(e); process.exit(1); });
