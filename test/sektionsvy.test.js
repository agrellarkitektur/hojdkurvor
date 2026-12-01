// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Kör med: node test/sektionsvy.test.js
// Byggnader, skiss och träd i sektionerna (0.17.3, EC): snittet, synliga kanter bakom det, siktdjupet och träden.
const assert = require('assert');
globalThis.Trad3D = require('../js/trad3d.js');
globalThis.Tradsymbol = require('../js/tradsymbol.js');
const S = require('../js/sektionsvy.js');

/** En låda som mesh: fotavtrycket [x0, y0, x1, y1], från z0 till z1. */
function lada(x0, y0, x1, y1, z0, z1, utanTak = false) {
  const h = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], pos = [], index = [];
  const p = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  const b = h.map(q => p(q[0], q[1], z0)), t = h.map(q => p(q[0], q[1], z1));
  index.push(b[0], b[2], b[1], b[0], b[3], b[2]);
  if (!utanTak) index.push(t[0], t[1], t[2], t[0], t[2], t[3]);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; index.push(b[i], b[j], t[j], b[i], t[j], t[i]); }
  return { pos, index };
}
const mark = () => 100;
// sektionen längs x-axeln från (0, 0) till (100, 0): blicken mot +y (vänster om a→b)
const a = [0, 0], b = [100, 0];
const markSnitt = [[0, 100], [100, 100]];

// ett hus som skärs (y −5…5), ett bakom (y 10…20, högre) och ett helt bakom det första (y 30…40, lägre, samma x)
const hus = [
  { mesh: lada(10, -5, 20, 5, 100, 106), slag: 'befintlig' },
  { mesh: lada(40, 10, 60, 20, 100, 110), slag: 'skiss' },
  { mesh: lada(42, 30, 58, 40, 100, 105), slag: 'befintlig' },
  { mesh: lada(70, -40, 80, -30, 100, 120), slag: 'befintlig' },   // bakom betraktaren
];
const r = S.rita({ a, b, djup: 50, mark, kroppar: hus, markSnitt, trad: [], tradsymbol: 'art' });
assert.strictEqual(r.langd, 100);
assert.strictEqual(r.antal.snitt, 1, 'bara det första huset skärs');
assert.strictEqual(r.snitt.length, 1);
const s = r.snitt[0];
assert.ok(s.sluten, 'snittet är en sluten linje');
const ds = s.pts.map(p => p[0]), zs = s.pts.map(p => p[1]);
assert.ok(Math.abs(Math.min(...ds) - 10) < 1e-6 && Math.abs(Math.max(...ds) - 20) < 1e-6 && Math.abs(Math.max(...zs) - 106) < 1e-6, 'snittet 10–20 m, upp till +106');
// huset bakom syns, det lägre bakom det syns inte (helt skymt), det bakom betraktaren inte alls
const skiss = r.vy.filter(v => v.slag === 'skiss');
assert.ok(skiss.length, 'skissen bakom snittet syns');
const ytter = skiss.flatMap(v => v.pts);
assert.ok(Math.abs(Math.max(...ytter.map(p => p[1])) - 110) < 0.01 && Math.abs(Math.min(...ytter.map(p => p[0])) - 40) < 0.1, 'lådan 40–60 m upp till +110');
const bef = r.vy.filter(v => v.slag === 'befintlig').flatMap(v => v.pts);
assert.ok(!bef.some(p => p[0] > 41 && p[0] < 59), 'huset bakom skissen är skymt');
assert.ok(!bef.some(p => p[0] > 69 && p[0] < 81), 'inget bakom betraktaren');
assert.strictEqual(r.antal.kroppar, 2, 'det skurna och skissen');

// siktdjupet: med 15 m syns inte skissen (börjar på 10 m men är klippt) helt, med 5 m inte alls
const r5 = S.rita({ a, b, djup: 5, mark, kroppar: hus, markSnitt, trad: [] });
assert.ok(!r5.vy.some(v => v.slag === 'skiss'), 'skissen ligger bortom 5 m');
// vänd blick: samma linje från b till a ser mot −y, där det fjärde huset står
const rv = S.rita({ a: b, b: a, djup: 50, mark, kroppar: hus, markSnitt: [[0, 100], [100, 100]], trad: [] });
assert.ok(rv.vy.some(v => v.pts.some(p => p[0] > 19 && p[0] < 31)), 'det fjärde huset syns åt andra hållet (d = 100 − x)');

// träden: ett i snittet, ett bakom skissen (skymt), ett fritt
const trad = [{ x: 30, y: 0.5, zMark: 100, hojd: 10, krona: 6, art: 'lov' }, { x: 50, y: 25, zMark: 100, hojd: 8, krona: 4, art: 'lov' },
  { x: 90, y: 20, zMark: 100, hojd: 18, krona: 5 }];
const rt = S.rita({ a, b, djup: 50, mark, kroppar: hus, markSnitt, trad, tradsymbol: 'art' });
assert.strictEqual(rt.antal.trad, 2, 'trädet bakom skissen syns inte');
assert.ok(rt.trad.some(t => t.snitt), 'trädet i snittet är märkt');
const tpts = rt.trad.flatMap(t => t.pts);
assert.ok(Math.abs(Math.max(...tpts.filter(p => p[0] > 85).map(p => p[1])) - 118) < 0.2, 'granen når 18 m');

// terrängen bakom: en kulle bakom linjen syns som markVy, och skymmer det som står bakom den
const kulle = (x, y) => 100 + Math.max(0, 12 - Math.abs(y - 25)) * (x > 30 && x < 70 ? 1 : 0);
const rk = S.rita({ a, b, djup: 50, mark: kulle, kroppar: [{ mesh: lada(45, 35, 55, 45, 100, 108), slag: 'befintlig' }], markSnitt, trad: [] });
assert.ok(rk.markVy.length && rk.markVy[0].length > 5, 'kullen syns');
assert.ok(!rk.vy.length, 'huset bakom kullen är skymt (kullen +112, huset +108)');

// siktlinjen och djupet i plan
assert.deepStrictEqual(S.siktlinje([0, 0], [10, 0], 5, false), [[0, 5], [10, 5]]);
assert.deepStrictEqual(S.siktlinje([0, 0], [10, 0], 5, true), [[0, -5], [10, -5]]);
assert.strictEqual(S.djupFor([0, 0], [10, 0], false, [3, 7]), 7);
assert.strictEqual(S.rundaDjup(1000), S.MAX_DJUP);
console.log('sektionsvy.test.js: alla prov godkända');

// PDF:en och DXF:en med husen och träden (0.17.3)
{
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  globalThis.Utskrift = require('../js/utskrift.js');
  globalThis.Dxf = require('../js/dxf.js');
  globalThis.proj4 = require('../vendor/proj4.js');
  globalThis.Terrang = require('../js/karna.js');
  const Analys = require('../js/analys.js');
  const SB = require('../js/sektionsblad.js');
  // väggarna och taket i två mesh, som husen med tak ur laserdatan (takets fot lite innanför väggen)
  let grupp = 0;
  const sadel = (x0, y0, x1, y1, z0, tf, nock, slag) => {
    const g = 'hus' + grupp++, ym = (y0 + y1) / 2, e = 0.12, pos = [];
    pos.push(x0 + e, y0 + e, tf, x1 - e, y0 + e, tf, x1 - e, y1 - e, tf, x0 + e, y1 - e, tf, x0 + e, ym, nock, x1 - e, ym, nock);
    return [{ mesh: lada(x0, y0, x1, y1, z0, tf, true), slag, grupp: g },
      { mesh: { pos, index: [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 0, 4, 3, 1, 2, 5] }, slag, grupp: g }];
  };
  const kulle2 = (x, y) => 100 + 0.04 * x + Math.max(0, 6 - Math.abs(y - 45) * 0.5);
  const kroppar = [...sadel(10, -6, 24, 6, 100.4, 106, 110, 'befintlig'), { mesh: lada(34, 8, 52, 18, 101.4, 110.5), slag: 'skiss' },
    ...sadel(60, 20, 72, 30, 102.4, 107.5, 111, 'befintlig')];
  const tr = [{ x: 28, y: 1, zMark: 101.1, hojd: 11, krona: 7, art: 'lov' }, { x: 80, y: 12, zMark: 103.2, hojd: 22, krona: 5 },
    { x: 56, y: 35, zMark: 102.2, hojd: 16, krona: 4.5, art: 'tall' }, { x: 90, y: 6, zMark: 103.6, hojd: 9, krona: 6, art: 'bjork' }];
  const ms = []; for (let d = 0; d <= 100; d += 0.5) ms.push([d, kulle2(d, 0)]);
  const sek = [{ namn: 'A', a: [0, 0], b: [100, 0], vand: false, djup: 50, langd: 100, mark: ms, yta: ms, punkter: [] }];
  sek[0].vy = S.rita({ a: [0, 0], b: [100, 0], djup: 50, mark: kulle2, kroppar, trad: tr, tradsymbol: 'art', markSnitt: ms });
  assert.strictEqual(sek[0].vy.antal.snitt, 1);
  assert.strictEqual(sek[0].vy.snitt.length, 1, 'väggarna och taket fogas till en sluten linje');
  assert.ok(sek[0].vy.snitt[0].sluten && Math.max(...sek[0].vy.snitt[0].pts.map(p => p[1])) > 109.9, 'upp till nocken');
  assert.strictEqual(sek[0].vy.antal.kroppar, 3, 'huset i snitt, skissen och huset bakom');
  const pdf = SB.pdf({ sektioner: sek, titel: { projekt: 'Prov', kommun: 'Vimmerby kommun', datum: '2026-12-01' } });
  assert.ok(pdf.byteLength > 3000);
  assert.strictEqual(SB.skala(100, 20, 380, 220), 400, '100 m på 380 mm: 1:400 (1:250 ger 400 mm)');
  const dxf = Analys.dxfSektioner(sek, 0);
  for (const l of ['SEKTION_SNITT_BYGGNAD', 'SEKTION_VY_SKISS', 'SEKTION_TRAD', 'SEKTION_MARK_VY']) assert.ok(dxf.includes(l), l);
  // 0.17.4 (GW): träden som block i stammen, skalade efter kronan och höjden, och de synliga delarna på ett avslaget lager
  assert.ok(sek[0].vy.tradlage.length >= 1, 'trädens lägen');
  const rad = dxf.split(/\r?\n/);
  const efter = (a, b) => rad.some((x, k) => x === a && rad[k + 1] === b);
  assert.ok(['TRAD_VY_LOV', 'TRAD_VY_TALL', 'TRAD_VY_GRAN'].every(b => rad.some((x, k) => x === 'BLOCK' && rad.slice(k, k + 6).includes(b))), 'blocken finns');
  assert.ok(rad.some((x, k) => x === 'INSERT' && rad[k + 2] === 'SEKTION_TRAD' && rad.slice(k, k + 8).some(y => /^TRAD_VY_/.test(y))), 'träden är insatta block');
  assert.ok(efter('SEKTION_TRAD_SYNLIGT', '70') && rad[rad.indexOf('SEKTION_TRAD_SYNLIGT') + 4] === '-3', 'lagret med de synliga delarna är avslaget');
  const linjer = Analys.dxfSektionslinjer(sek, { xmin: 0, ymin: -10, xmax: 100, ymax: 60 }, 0, 0);
  assert.ok(linjer.includes('SEKTION_SIKTDJUP'));
  if (process.env.SEKTION_UT) {
    require('fs').writeFileSync(require('path').join(process.env.SEKTION_UT, 'sektioner.pdf'), Buffer.from(pdf));
    require('fs').writeFileSync(require('path').join(process.env.SEKTION_UT, 'sektioner.dxf'), dxf);
  }
  console.log('sektionsvy.test.js: PDF och DXF godkända');
}
