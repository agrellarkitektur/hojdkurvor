// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/* Enhetstest för js/hmk.js (0.17.6): höjdkurvornas bredder och siffror, valen, kartdeklarationen och vägnamnen. */
'use strict';
const assert = require('assert');
const H = require('../js/hmk.js');
let n = 0;
const prov = (namn, f) => { f(); n++; console.log('ok', namn); };

prov('bredder', () => {
  assert.strictEqual(H.kurvBredd('HOJDKURVA_1M', 113), 0.18);
  assert.strictEqual(H.kurvBredd('HOJDKURVA_1M', 115), 0.35);
  assert.strictEqual(H.kurvBredd('HOJDKURVA_5M', 110), 0.35);
  assert.strictEqual(H.kurvBredd('HOJDKURVA_0_5M', 115), 0.13);
});
prov('siffrorna mot högre höjd', () => {
  // marken stiger mot öster: en kurva längs y har texten med överdelen åt öster
  const hojd = (x, y) => x;
  const v1 = H.kurvVinkel([0, 0], [0, 10], hojd), upp1 = [-Math.sin(v1), Math.cos(v1)];
  assert.ok(upp1[0] > 0.99, 'upp mot öster');
  const v2 = H.kurvVinkel([0, 10], [0, 0], hojd), upp2 = [-Math.sin(v2), Math.cos(v2)];
  assert.ok(upp2[0] > 0.99, 'åt samma håll oavsett ritriktning');
  // marken stiger mot söder: en kurva längs x får texten upp och ned (överdelen söderut)
  const v3 = H.kurvVinkel([0, 0], [10, 0], (x, y) => -y), upp3 = [-Math.sin(v3), Math.cos(v3)];
  assert.ok(upp3[1] < -0.99);
  // utan höjder: läsbar
  assert.ok(Math.abs(H.kurvVinkel([0, 0], [-10, 0])) < 1e-9);
});
prov('valen', () => {
  const v = H.satVal({ transparens: true, svartvitt: true, tradfarg: '#102030' });
  assert.deepStrictEqual(v.tradfarg, [16, 32, 48]);
  assert.strictEqual(H.val().transparens, true);
  assert.strictEqual(H.hex(H.tradfarg()), '#102030');
  H.satVal({ transparens: false, svartvitt: false, tradfarg: [55, 170, 0] });
  assert.strictEqual(H.val().svartvitt, false);
});
prov('kartdeklarationen', () => {
  const d = H.deklaration({ laserDatum: '2021-05-04', fastighetDatum: '2026-10-15', fastigheter: true, byggnader: true });
  assert.ok(d[0].includes('2021-05-04') && d[0].includes('2026-10-15'));
  assert.ok(d.some(r => r.includes('avvika flera meter')) && d.some(r => r.includes('takkanten')));
  assert.strictEqual(d[d.length - 1], H.HANVISNING);
  assert.deepStrictEqual(H.deklaration({}), [H.HANVISNING]);
  assert.strictEqual(H.datum(Date.UTC(2026, 0, 5, 12)), '2026-01-05');
});
prov('vägnamnen', () => {
  const linjer = [{ namn: 'Storgatan', pts: [[0, 0], [100, 0], [200, 0]] }, { namn: 'Storgatan', pts: [[200, 0], [300, 0]] }, { namn: '', pts: [[0, 0], [0, 100]] },
    { namn: 'Lillgatan', pts: [[50, -100], [50, -95]] }];
  const t = H.vagnamn(linjer, { xmin: -10, xmax: 310, ymin: -200, ymax: 50 }, { minAvst: 120, minLangd: 15 });
  assert.deepStrictEqual(t.map(x => x.text), ['Storgatan', 'Storgatan']);
  assert.ok(Math.abs(t[0].vinkel) < 1e-9);
  assert.strictEqual(H.vagnamn(linjer, { xmin: 400, xmax: 500, ymin: 0, ymax: 10 }).length, 0);
});
console.log(n + ' prov gick igenom');
