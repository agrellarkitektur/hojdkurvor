// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Biblioteket (0.17.7): överlappet, matchningen, kropparna till och från biblioteket,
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

prov('överlappet', () => {
  const o = B.overlapp(ruta(0, 0, 10, 10), ruta(5, 0, 10, 10));
  assert(Math.abs(o.a - 0.5) < 0.04 && Math.abs(o.b - 0.5) < 0.04, JSON.stringify(o));
  assert.deepStrictEqual(B.overlapp(ruta(0, 0, 10, 10), ruta(20, 0, 5, 5)), { a: 0, b: 0 });
  const l = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];   // L-form
  const o2 = B.overlapp(l, ruta(12, 12, 6, 6));
  assert(o2.b < 0.02, 'inte i L:ets hål');
});

prov('matchningen: överlapp, flera hus och ingen träff, utan kontrollsumma (0.17.10)', async () => {
  const hus1 = ruta(674000, 6580000, 30, 20), hus2 = ruta(674040, 6580000, 10, 10), hus3 = ruta(674050, 6580000, 10, 10);
  assert.strictEqual(B.kontrollsumma, undefined, 'kontrollsumman är borta');
  const modeller = [
    { id: 'a', namn: 'Stadshuset', hashar: ['ff'.repeat(16)], fot: ruta(674002, 6580001, 28, 19) },   // gamla summor används inte
    { id: 'b', namn: 'Kvarteret', fot: ruta(674039, 6579999, 22, 12) },                                // två hus under modellen
    { id: 'c', namn: 'Ingenstans', fot: ruta(675000, 6581000, 10, 10) },
    { id: 'd', namn: 'Bara summa', hashar: ['ff'.repeat(16)], fot: ruta(673900, 6579900, 5, 5) },      // summan ensam räcker inte
  ];
  const hus = [{ id: 'H1', fotTM: hus1, hash: 'ff'.repeat(16) }, { id: 'H2', fotTM: hus2 }, { id: 'H3', fotTM: hus3 }];
  const t = B.matcha(modeller, hus);
  assert.deepStrictEqual(t.map(x => [x.modell.id, x.hus, x.metod]), [['a', ['H1'], 'overlapp'], ['b', ['H2', 'H3'], 'overlapp'], ['c', [], null], ['d', [], null]]);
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
    assert.strictEqual(r.modeller[0].hashar, undefined, 'inga kontrollsummor sparas (0.17.10)');
    // gamla kontrollsummor (från 0.17.7) rensas bort ur databasen nästa gång biblioteket öppnas
    {
      const { DatabaseSync } = require('node:sqlite');
      const dbFil = path.join(mapp, 'data', 'bibliotek.sqlite');
      let db = new DatabaseSync(dbFil);
      const rad = db.prepare('SELECT id, version, data FROM modell LIMIT 1').get();
      const gammal = Object.assign(JSON.parse(rad.data), { hashar: ['b'.repeat(32)] });
      db.prepare('UPDATE modell SET data = ? WHERE id = ? AND version = ?').run(JSON.stringify(gammal), rad.id, rad.version);
      db.close();
      await fetch(bas + '?bbox=674000,6580000,674100,6580100');
      db = new DatabaseSync(dbFil);
      assert.strictEqual(db.prepare("SELECT COUNT(*) AS n FROM modell WHERE data LIKE '%hashar%'").get().n, 0, 'kontrollsummorna rensade');
      db.close();
    }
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
