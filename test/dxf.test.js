// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Kör med: node test/dxf.test.js
// Samlad DXF (0.12.0): Dxf.sammanfoga slår ihop filer från Dxf.skriv och höjdkurvornas egen skrivare.
// Med DXF_UT=mapp sparas den samlade filen, så att den kan kontrolleras med ezdxf.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
globalThis.proj4 = require('../vendor/proj4.js');
globalThis.Terrang = require('../js/karna.js');
const Dxf = require('../js/dxf.js');
Terrang.registreraZoner();

const r = { xmin: 1000, ymin: 2000, xmax: 1100, ymax: 2080 };
const a = Dxf.skriv({ HUS: 7, UTSNITT: 3 }, [
  { typ: 'pl', lager: 'HUS', sluten: true, pts: [[1010, 2010], [1020, 2010], [1020, 2020]] },
  { typ: 'text', lager: 'HUS', x: 1015, y: 2015, h: 1, text: 'Förråd' },
], { ext: r });
const b = Dxf.skriv({ VAG: 1, UTSNITT: 3 }, [
  { typ: 'pl', lager: 'VAG', pts: [[1000, 2040], [1100, 2050]] },
  { typ: 'punkt', lager: 'VAG', x: 1050, y: 2045, z: 3 },
], { ext: { xmin: 900, ymin: 2000, xmax: 1100, ymax: 2100 } });
const k = Terrang.dxf([{ lager: 'HOJDKURVA_1M', h: 12, pts: [[1000, 2000], [1050, 2030]], sluten: false }], r, 0, 0, 0);

const s = Dxf.sammanfoga([a, b, k]);
const rader = s.split('\r\n');
const lager = [];
for (let i = 0; i < rader.length - 3; i++) if (rader[i] === '0' && rader[i + 1] === 'LAYER' && rader[i + 2] === '2') lager.push(rader[i + 3]);
assert.deepStrictEqual(lager.sort(), ['HOJDKURVA_1M', 'HUS', 'UTSNITT', 'VAG'], 'varje lager en gång');
const antal = typ => rader.filter((q, i) => q === typ && rader[i - 1] === '0').length;
assert.strictEqual(antal('POLYLINE'), 3 + 1, 'alla polylinjer, också kurvfilens utsnitt');
assert.strictEqual(antal('TEXT'), 1);
assert.strictEqual(antal('POINT'), 1);
assert.strictEqual(antal('SECTION'), 3);
assert.strictEqual(antal('EOF'), 1);
assert.ok(s.includes('F\\U+00F6rr\\U+00E5d'), 'texten följer med som den är');
const ext = rader.indexOf('$EXTMIN');
assert.strictEqual(Number(rader[ext + 2]), 900);
assert.strictEqual(Number(rader[rader.indexOf('$EXTMAX') + 4]), 2100);
if (process.env.DXF_UT) fs.writeFileSync(path.join(process.env.DXF_UT, 'samlad.dxf'), s);

// Block med attribut (0.17.3, EA): BLOCKS-sektionen, INSERT med ATTRIB, och att sammanfoga tar med blocken en gång
{
  globalThis.Trad3D = require('../js/trad3d.js');
  globalThis.Tradsymbol = require('../js/tradsymbol.js');
  globalThis.Dxf = Dxf;
  const Analys = require('../js/analys.js');
  const trad = [{ x: 1010, y: 2010, zMark: 100, hojd: 12, krona: 6, art: 'lov' }, { x: 1030, y: 2020, zMark: 101, hojd: 20, krona: 5 },
    { x: 1050, y: 2030, zMark: 102, hojd: 8, krona: 7, art: 'bjork' }];
  const t = Analys.dxfTrad(trad, r, 0, 0, 0, 'art');
  const tr = t.split('\r\n');
  const n = typ => tr.filter((q, i) => q === typ && tr[i - 1] === '0').length;
  assert.strictEqual(n('INSERT'), 3, 'ett block per träd');
  assert.strictEqual(n('ATTRIB'), 15, 'fem attribut per träd');
  assert.strictEqual(n('BLOCK'), 3, 'tre symboler');
  assert.ok(t.includes('TRAD_BARR') && t.includes('TRAD_LOV'), 'granen (gissad ur formen) får barrsymbolen');
  assert.ok(t.includes('bj\\U+00F6rk'), 'arten som attribut');
  const ring = Analys.dxfTrad(trad, r, 0, 0, 0, 'ring');
  assert.strictEqual(ring.split('\r\n').filter(q => q === 'TRAD_RING').length, 2 + 3, 'blocket (namnet två gånger) och tre insättningar');
  const s2 = Dxf.sammanfoga([a, t, ring]);
  const r2 = s2.split('\r\n');
  assert.strictEqual(r2.filter((q, i) => q === 'BLOCK' && r2[i - 1] === '0').length, 3, 'blocken en gång i den samlade');
  assert.strictEqual(r2.filter((q, i) => q === 'INSERT' && r2[i - 1] === '0').length, 6);
  assert.ok(Analys.csvTrad(trad, 0, 0, 0).split('\r\n')[2].endsWith(';gran (gissad)'), 'CSV:n har arten');
  if (process.env.DXF_UT) { fs.writeFileSync(path.join(process.env.DXF_UT, 'trad.dxf'), t); fs.writeFileSync(path.join(process.env.DXF_UT, 'samlad_block.dxf'), s2); }
}
console.log('dxf: ok');
