// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Enhetstest för situationsplanen (0.16.0, js/situationsplan.js): byggnaderna som yttre skal, den markerade
 * byggnaden uppdelad i kroppar, måtten på skalet och hur de ändras, dolda och flyttade mått, etiketterna,
 * skrafferingen, ramen, DXF:ens lager och PDF:en.
 *   node test/situationsplan.test.js
 */
'use strict';
const assert = require('assert');
globalThis.window = globalThis;
globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
globalThis.Kropp = require('../js/kropp.js');
globalThis.Utskrift = require('../js/utskrift.js');
globalThis.Dxf = require('../js/dxf.js');
const S = require('../js/situationsplan.js');
const K = globalThis.Kropp;
let antal = 0;
const prov = (namn, f) => { f(); antal++; console.log('ok', namn); };
const nara = (a, b, e = 1e-6, t = '') => assert(Math.abs(a - b) <= e, `${t} ${a} ≠ ${b}`);
const rekt = (id, x, y, b, d, extra = {}) => Object.assign(K.nyRektangel([x, y], [1, 0], [0, 1], b, d, { id, namn: id, golv: 32.8, takfot: 3, takform: 'sadel' }), extra);
const TOMT = [{ pts: [[0, 0], [40, 0], [40, 30], [0, 30], [0, 0]] }];
// huset 12 × 8 och en flygel 4 × 14 som går in i det: en L-formad byggnad
const L = () => [rekt('hus', 6, 8, 12, 8, { huvudbyggnad: true }), rekt('flygel', 14, 8, 4, 14)];

prov('enheterna: skalet, och kropparna var för sig när en av dem är markerad', () => {
  const v = L().concat([rekt('bef', 26, 4, 8, 6, { status: 'befintlig' })]);
  let e = S.enheter(v);
  assert.deepStrictEqual(e.map(x => x.id), ['flygel+hus', 'bef']);
  assert.strictEqual(e[0].agare, 'flygel', 'ägaren är den första i bokstavsordning');
  assert.strictEqual(e[0].yttre.length, 6); assert(!e[0].oppen);
  e = S.enheter(v, { oppen: 'hus' });
  assert.deepStrictEqual(e.map(x => [x.id, x.oppen]), [['hus', true], ['flygel', true], ['bef', false]]);
  assert.strictEqual(S.enhetFor(e, 'flygel').id, 'flygel');
});

prov('måtten på skalet: ett per yttersida, gränsmåtten flyttar hela byggnaden', () => {
  const v = L(), m = S.matt(v, TOMT);
  const sidor = m.filter(x => x.typ === 'sida');
  assert.deepStrictEqual(sidor.map(x => x.text).sort(), ['12,00', '14,00', '4,00', '6,00', '8,00', '8,00']);
  assert(!m.some(x => x.typ === 'relativ'), 'inga mått mellan kropparna i samma byggnad');
  const g = m.filter(x => x.typ === 'grans');
  assert.strictEqual(g.length, 3);
  assert.deepStrictEqual(g[0].andra.kroppar.sort(), ['flygel', 'hus']);
  // sidan 14 hör till flygeln och går att ändra; flygelns inre sida (6) går inte
  const s14 = sidor.find(x => x.text === '14,00'), s6 = sidor.find(x => x.text === '6,00');
  assert.strictEqual(s14.andra.kropp, 'flygel'); assert(s6.andra === null);
  // husets översida (8 av 12): ändringen läggs på kroppens sida
  const s8 = sidor.find(x => x.text === '8,00' && x.n[1] > 0.5);
  assert.strictEqual(s8.andra.kropp, 'hus'); nara(s8.andra.l, 12);
  // markerad: måtten på kropparna, med mått mellan dem om de ligger an
  const o = S.matt(v, TOMT, { oppen: 'hus' });
  assert(o.filter(x => x.typ === 'sida').length >= 4);
});

prov('dolda och flyttade mått: sparas på ägaren, nyckeln följer skalet', () => {
  const v = L(), m = S.matt(v, TOMT), s = m.find(x => x.typ === 'sida' && x.text === '12,00');
  S.satAnnot(v, s, { dold: true });
  const agare = v.find(x => x.id === 'flygel');
  assert.deepStrictEqual(Object.keys(agare.matt), [`flygel+hus|${s.nyckel}`]);
  assert(S.matt(v, TOMT).find(x => x.nyckel === s.nyckel).dold);
  const y = m.find(x => x.typ === 'sida' && x.text === '14,00');
  S.satAnnot(v, y, { off: 3.5 });
  nara(S.matt(v, TOMT).find(x => x.nyckel === y.nyckel).off, 3.5);
  // flytta byggnaden: nycklarna gäller fortfarande
  v.forEach(x => K.flytta([x], x.id, 1, 1));
  assert(S.matt(v, TOMT).find(x => x.nyckel === s.nyckel).dold);
  S.visaDolda(v);
  assert(!S.matt(v, TOMT).some(x => x.dold)); assert(agare.matt, 'flyttade mått står kvar');
  S.satAnnot(v, y, null);
  assert.strictEqual(agare.matt, undefined, 'tomt fält tas bort');
});

prov('etiketter: FG en gång för skalet, per kropp om golven skiljer', () => {
  const v = L();
  let e = S.enheter(v)[0], et = S.etiketter(e, v);
  assert.strictEqual(et.length, 1); assert.deepStrictEqual(et[0].rader.map(r => r.text), ['HUS', 'FG +32,800', '120,0 m²']);
  assert(et[0].rader[0].fet && !et[0].rader[1].fet, 'namnet i fetstil, FG mindre (0.16.4)');
  v[1].golv = 33.1;
  et = S.etiketter(S.enheter(v)[0], v);
  assert.strictEqual(et.length, 2);
  assert.deepStrictEqual(et.map(x => x.rader.map(r => r.text).join(' ')), ['HUS FG +32,800 120,0 m²', 'FG +33,100']);
  // flygelns etikett ligger i den del som inte täcks av huset
  assert(et[1].p[1] > 16, 'ovanför huset');
  const r = rekt('r', 30, 20, 5, 4, { status: 'rivs' });
  assert.deepStrictEqual(S.etiketter(S.enheter([r])[0], [r])[0].rader.map(x => x.text), ['RIVS']);
});

prov('skraffering och ram', () => {
  const sk = S.skraffering([[[0, 0], [4, 0], [4, 4], [0, 4]]], 0.5);
  assert(sk.length > 10);
  sk.forEach(([a, b]) => { [a, b].forEach(p => assert(p[0] > -1e-9 && p[0] < 4 + 1e-9 && p[1] > -1e-9 && p[1] < 4 + 1e-9)); nara(Math.abs((b[1] - a[1]) / (b[0] - a[0])), 1, 1e-9); });
  const r = S.ram({ format: 'a3', liggande: true, skala: 400, centrum: [100, 200] });
  // kartan till vänster om slipsen (0.17.7), som går hela vägen upp
  nara(r.zon.xmax - r.zon.xmin, (420 - 30 - r.slips.w) * 0.4, 1e-9, 'fältets bredd i meter');
  assert.strictEqual(r.slips.h, 297 - 20, 'slipsen hela vägen upp');
  assert.strictEqual(r.slips.x, r.falt.x + r.falt.w, 'slipsen till höger om kartan');
  nara(r.zon.ymax - r.zon.ymin, (297 - 20) * 0.4, 1e-9);
  nara((r.zon.xmin + r.zon.xmax) / 2, 100, 1e-9);
  assert.deepStrictEqual(S.mitt(L()), [12, 15]);
});

prov('DXF: lager per innehåll, texter med vinkel och mitt', () => {
  const v = L().concat([rekt('t', 18, 9, 3, 4, { status: 'tillbyggnad', entre: { sida: 0, t: 0.5 } })]);
  const d = S.dxf({ volymer: v, granser: TOMT, hus: [{ fotavtryck: [[-8, 2], [-2, 2], [-2, 8], [-8, 8]] }], skala: 400, visa: { koord: true } });
  const lager = new Set([...d.matchAll(/\r\n8\r\n(SITPLAN_[A-Z_]+)\r\n/g)].map(m => m[1]));
  for (const l of ['SITPLAN_NY', 'SITPLAN_TILLBYGGNAD', 'SITPLAN_SKRAFFERING', 'SITPLAN_FASTIGHETSGRANS', 'SITPLAN_BYGGNAD_LM', 'SITPLAN_HUVUDBYGGNAD', 'SITPLAN_ENTRE', 'SITPLAN_MATT', 'SITPLAN_MATTEXT', 'SITPLAN_TEXT', 'SITPLAN_KOORDINATER']) assert(lager.has(l), l);
  assert(/\r\n50\r\n90\.000\r\n/.test(d), 'lodräta texter har vinkeln 90');
  assert(/\r\n72\r\n4\r\n11\r\n/.test(d), 'texterna är centrerade');
  // skalet är en polylinje med sex hörn på lagret för nya byggnader
  const ny = d.split('POLYLINE').filter(x => /\r\n8\r\nSITPLAN_NY\r\n/.test(x.slice(0, 40)));
  assert.strictEqual(ny.length, 1); assert.strictEqual((ny[0].match(/VERTEX/g) || []).length, 6);
});

prov('PDF: A3 och A4 med ritningshuvud', () => {
  const v = L();
  for (const [format, liggande, skala] of [['a3', true, 400], ['a4', false, 500]]) {
    const b = Buffer.from(S.pdf({ format, liggande, skala, volymer: v, granser: TOMT, uppgifter: { fastighet: 'Staren 2', kommun: 'Vimmerby', datum: '2026-11-22' }, zonNamn: 'SWEREF 99 15 00' }));
    assert.strictEqual(b.slice(0, 4).toString(), '%PDF');
    const t = b.toString('latin1');
    const mb = t.match(/\/MediaBox \[0 0 ([0-9.]+) ([0-9.]+)/).slice(1).map(Number);
    assert.deepStrictEqual(mb.map(Math.round), format === 'a3' ? [1191, 842] : [595, 842], 'pappersformatet');
  }
});

prov('0.16.1: underlag, gränser ovanpå, mått av, koordinatlista, ledare, skraffering runt texten', () => {
  const v = [rekt('hus', 6, 8, 12, 8, { huvudbyggnad: true }), rekt('till', 18, 8, 6, 6, { status: 'tillbyggnad' })];
  const underlag = {
    kurvor: [{ h: 33, lager: 'HOJDKURVA_1M', pts: [[0, 2], [40, 2]] }, { h: 33.5, lager: 'HOJDKURVA_0_5M', pts: [[0, 3], [40, 3]] }],
    trad: [{ x: 35, y: 25, krona: 6, hojd: 10 }, { x: 2, y: 25, krona: 4, hojd: 8, dolt: true }],
    vagar: { linjer: [{ pts: [[0, -5], [40, -5]], slag: 'bil' }] },
    skydd: { strand: { zoner: { m100: [[[0, 28], [40, 28]]], m300: [] } }, natur: [], lamningar: [{ x: 30, y: 2, klass: 'Fornlämning' }] },
  };
  const ledare = [{ id: 'l1', pts: [[10, 12], [30, 20]], text: 'Ny infart' }];
  let R = S.ritning({ volymer: v, granser: TOMT, underlag, ledare, visa: { kurvor: true, trad: true, vagar: true, skydd: true, koordlista: true } });
  assert.strictEqual(R.linjer.filter(l => l.lager === 'KURVA').length, 2);
  const kt = R.texter.filter(t => t.lager === 'KURVTEXT').map(t => t.text);
  assert(kt.length >= 1 && kt.every(t => t === '33'), 'siffror bara på hela meter');
  // fler siffror längs långa kurvor (0.17.7, II): ungefär var 60:e mm på papperet
  const lang = S.ritning({ volymer: v, granser: TOMT, underlag: Object.assign({}, underlag, { kurvor: [{ h: 40, lager: 'HOJDKURVA_1M', pts: [[0, 0], [300, 0]] }] }), visa: { kurvor: true }, skala: 400 });
  assert(lang.texter.filter(t => t.lager === 'KURVTEXT').length >= 4, 'flera siffror på en lång kurva');
  assert.strictEqual(R.trad.length, 1, 'dolda träd ritas inte (0.17.3: som symbol)');
  assert.strictEqual(R.linjer.filter(l => l.lager === 'VAG').length, 1);
  assert.strictEqual(R.linjer.filter(l => l.lager === 'STRAND').length, 1);
  assert.strictEqual(R.cirklar.filter(c => c.lager === 'LAMNING').length, 1);
  // gränsen kommer efter byggnaderna
  const iGrans = R.linjer.findIndex(l => l.lager === 'GRANS'), iKryss = R.linjer.findIndex(l => l.lager === 'KRYSS');
  assert(iGrans > iKryss, 'gränsen ritas ovanpå');
  // krysset har indrag (1,5 mm på papperet = 0,6 m i 1:400)
  const kr = R.linjer.find(l => l.lager === 'KRYSS');
  nara(Math.hypot(kr.pts[0][0] - 6, kr.pts[0][1] - 8), 0.6, 1e-9);
  // koordinatlistan: numrerade hörn, medurs från nordväst, för nya och tillbyggnader
  assert.strictEqual(R.koordlista.length, 8);
  assert.deepStrictEqual([R.koordlista[0].x, R.koordlista[0].y], [6, 16]);
  assert.deepStrictEqual([R.koordlista[1].x, R.koordlista[1].y], [18, 16], 'medurs');
  assert.strictEqual(R.texter.filter(t => t.lager === 'KOORDNR').length, 8);
  assert.strictEqual(R.texter.filter(t => t.lager === 'KOORD').length, 0);
  // ledaren: linje med hylla, pil och text till höger
  assert.strictEqual(R.linjer.find(l => l.lager === 'LEDARE').pts.length, 3);
  assert(R.pilar.some(p => p.lager === 'LEDARE'));
  assert.strictEqual(R.texter.find(t => t.lager === 'LEDARTEXT').ha, 'left');
  // skrafferingen går inte genom tillbyggnadens texter
  const tx = R.texter.filter(t => t.lager === 'ETIKETT');
  const sk = R.linjer.filter(l => l.lager === 'SKRAFF');
  const mm = 0.4;
  for (const t of tx.filter(t => t.p[0] > 18)) {
    for (const l of sk) for (let k = 0; k <= 20; k++) {
      const q = [l.pts[0][0] + (l.pts[1][0] - l.pts[0][0]) * k / 20, l.pts[0][1] + (l.pts[1][1] - l.pts[0][1]) * k / 20];
      assert(!(Math.abs(q[0] - t.p[0]) < 0.4 * mm && Math.abs(q[1] - t.p[1]) < 0.4 * mm), 'skraffering genom texten');
    }
  }
  // måtten av
  R = S.ritning({ volymer: v, granser: TOMT, visa: { matt: false } });
  assert.strictEqual(R.linjer.filter(l => l.lager === 'MATT').length, 0);
  // PDF och DXF med allt
  const buf = S.pdf({ volymer: v, granser: TOMT, underlag, ledare, visa: { kurvor: true, trad: true, vagar: true, skydd: true, koordlista: true }, zonNamn: 'SWEREF 99 15 00' });
  if (process.env.SITPLAN_UT) require('fs').writeFileSync(process.env.SITPLAN_UT, Buffer.from(buf));
  assert(buf.byteLength > 5000);
  const dxf = S.dxf({ volymer: v, granser: TOMT, underlag, ledare, visa: { kurvor: true, trad: true, koordlista: true } });
  for (const l of ['SITPLAN_HOJDKURVA', 'SITPLAN_TRAD', 'SITPLAN_LEDARE', 'SITPLAN_KOORDINATLISTA']) assert(dxf.includes(l), l);
  assert(dxf.includes('CIRCLE'));
  // träden som block (0.17.3, EA) med den valda symbolen
  globalThis.Trad3D = require('../js/trad3d.js'); globalThis.Tradsymbol = require('../js/tradsymbol.js');
  const dxf2 = S.dxf({ volymer: v, granser: TOMT, underlag: Object.assign({}, underlag, { tradsymbol: 'barr' }), visa: { trad: true } });
  assert(/\r\nINSERT\r\n8\r\nSITPLAN_TRAD\r\n2\r\nTRAD_BARR\r\n/.test(dxf2), 'insättningar av barrblocket');
  assert(dxf2.includes('BLOCKS'));
  assert(S.pdf({ volymer: v, granser: TOMT, underlag: Object.assign({}, underlag, { tradsymbol: 'lov' }), visa: { trad: true }, zonNamn: 'SWEREF 99 15 00' }).byteLength > 5000);
  delete globalThis.Tradsymbol; delete globalThis.Trad3D;
});

prov('0.16.4: texter utanför små byggnader, gränsmått mot en annan gräns, befintliga utan mått, grupperad koordinatlista, rutorna, stor DXF', () => {
  // en liten tillbyggnad: texterna får inte plats och står utanför med en ledare
  const hus = rekt('hus', 6, 8, 12, 8, { status: 'befintlig', huvudbyggnad: true, namn: 'Hus' });
  const till = rekt('till', 18, 10, 2, 3, { status: 'tillbyggnad', namn: 'Byggnad 2' });
  const v = [hus, till];
  const R = S.ritning({ volymer: v, granser: TOMT, visa: { koordlista: true } });
  assert(R.linjer.some(l => l.lager === 'ETIKETTLEDARE'), 'ledare till den lilla tillbyggnaden');
  const tt = R.texter.filter(t => t.lager === 'ETIKETT' && t.text === 'BYGGNAD 2')[0];
  assert(tt && !K.inuti(till.fotavtryck, tt.p[0], tt.p[1]), 'namnet utanför');
  assert(R.texter.some(t => t.lager === 'ETIKETT' && t.text === '6,0 m²'), 'arean');
  // det befintliga får bara yttermått på sidan mot tillbyggnaden, och inga gränsmått
  const m = S.matt(v, TOMT);
  const befMatt = m.filter(x => x.enhet === 'hus');
  assert.deepStrictEqual(befMatt.map(x => [x.typ, x.text]), [['sida', '8,00']]);
  assert(befMatt[0].bas >= 2 - 1e-9, 'utanför tillbyggnaden');
  // vinkelrätsymbol: en linje med tre punkter i varje gränsmåtts ände
  assert(R.linjer.filter(l => l.lager === 'MATT' && l.pts.length === 3).length >= 1);
  // rivs: kryss mot norr
  const r = rekt('r', 30, 20, 5, 4, { status: 'rivs' });
  assert(S.ritning({ volymer: [r] }).linjer.filter(l => l.lager === 'RIVSKRYSS').length >= 2, 'krysset, delat runt texten RIVS');
  // koordinatlistan grupperad: nya, tillbyggnader, befintliga
  assert.deepStrictEqual([...new Set(R.koordlista.map(p => p.grupp))], ['Tillbyggnad huvudbyggnad (Byggnad 2)', 'Befintlig huvudbyggnad (Hus)']);
  // gränsmåttet draget till en annan gräns: { mot: [gräns, sträcka] }
  const ny = [rekt('n', 10, 10, 8, 6)];
  const g0 = S.matt(ny, TOMT).filter(x => x.typ === 'grans')[0];
  const sista = TOMT[0].pts.length - 2;
  let andra = 0;
  for (let si = 0; si <= sista; si++) {
    S.satAnnot(ny, g0, { mot: [0, si] });
    const g = S.matt(ny, TOMT).find(x => x.nyckel === g0.nyckel);
    if (g.mot) { assert.deepStrictEqual(g.mot, [0, si]); if (Math.abs(g.d - g0.d) > 1e-6) andra++; }
  }
  assert(andra >= 1, 'måttet går till en annan gräns');
  // rutorna som ritningshuvudet m.m. täcker på kartan: inga sedan 0.17.7, allt ligger i slipsen
  const ru = S.rutor({ volymer: ny, granser: TOMT, format: 'a3', liggande: true, skala: 400, uppgifter: { fastighet: 'X 1' } });
  assert.strictEqual(ru.rutor.length, 0, 'slipsen döljer inget av kartan');
  // DXF med många kurvpunkter (DF: Math.min(...) sprängde stacken och filen blev 0 kB)
  const kurvor = [];
  for (let k = 0; k < 200; k++) { const pts = []; for (let i = 0; i < 1000; i++) pts.push([i * 0.05, k * 0.2]); kurvor.push({ lager: 'HOJDKURVA_1M', h: 100 + k, pts }); }
  const d = S.dxf({ volymer: ny, granser: TOMT, underlag: { kurvor }, visa: { kurvor: true } });
  assert(d.length > 1e6 && d.endsWith('EOF\r\n'));
});

prov('0.16.6: måtten i rader, egna gränsmått och yttermått, texter och nummer som dragits', () => {
  // ett befintligt hus 20 × 8 och en tillbyggnad 6 × 4 på dess norra sida, 6 m från västra gaveln
  const hus = rekt('hus', 0, 0, 20, 8, { status: 'befintlig', huvudbyggnad: true, namn: 'Lägenheter' });
  const till = rekt('till', 6, 8, 6, 4, { status: 'tillbyggnad', namn: 'Tillbyggnad' });
  const v = [hus, till], TOMT2 = [{ pts: [[-10, -10], [40, -10], [40, 30], [-10, 30], [-10, -10]] }];
  const m = S.matt(v, TOMT2);
  // åt norr: måtten mellan byggnaderna (6 och 8) och tillbyggnadens yttermått (6) på en rad utanför tillbyggnaden,
  // husets 20 m på raden utanför
  const norr = m.filter(x => x.typ !== 'grans' && x.n && x.n[1] > 0.99);
  const niva = x => x.fran[1] + x.bas;
  const rad0 = norr.filter(x => x.rad === 0), rad1 = norr.filter(x => x.rad === 1);
  assert.deepStrictEqual(rad0.map(x => x.text).sort(), ['6,00', '6,00', '8,00'], 'kedjan: ' + norr.map(x => x.text + '/' + x.rad).join(' '));
  rad0.forEach(x => nara(niva(x), 12, 1e-6, 'kedjan utanför tillbyggnaden'));
  assert.deepStrictEqual(rad1.map(x => x.text), ['20,00']);
  nara(niva(rad1[0]), 12, 1e-6);
  // på papperet: raden utanför ligger 5 mm längre ut
  nara(S.mattAvst(rad1[0], 0.4) - S.mattAvst(rad0[0], 0.4) + (rad1[0].fran[1] - rad0[0].fran[1]), 2, 1e-6);
  // ett eget gränsmått från ett hörn (gh|<hörn>), vinkelrätt mot närmaste gräns
  const e = S.enheter(v).find(x => x.id === 'till');
  const hi = e.yttre.findIndex(q => Math.abs(q[0] - 12) < 1e-6 && Math.abs(q[1] - 12) < 1e-6);
  S.satAnnot(v, { agare: 'till', enhet: 'till', nyckel: `gh|${hi}` }, { horn: hi });
  const g = S.matt(v, TOMT2).find(x => x.nyckel === `gh|${hi}`);
  assert(g && g.egen && g.typ === 'grans');
  nara(g.d, 18, 1e-6, 'till norra gränsen (y = 30)');
  // ett andra från samma hörn (0.17.4): åt ett annat håll än det första, till närmaste av de andra (väst eller syd, 22 m)
  S.satAnnot(v, { agare: 'till', enhet: 'till', nyckel: `gh|${hi}|2` }, { horn: hi });
  const g2 = S.matt(v, TOMT2).find(x => x.nyckel === `gh|${hi}|2`);
  assert(g2 && g2.egen, 'det andra måttet');
  nara(g2.d, 22, 1e-6, 'till en annan gräns: ' + (g2 && g2.d));
  assert(Math.abs(g2.till[1] - 30) > 1, 'inte samma gräns som det första');
  S.satAnnot(v, { agare: 'till', enhet: 'till', nyckel: `gh|${hi}|2` }, null);
  // ett eget yttermått (ys|<sida>) på en sida som inte har något
  const sd = K.sidor(e.yttre), auto = new Set(S.matt(v, TOMT2).filter(x => x.enhet === 'till' && x.typ === 'sida').map(x => x.nyckel));
  const fri = sd.find(s => !S.matt(v, TOMT2).some(x => x.enhet === 'till' && x.typ === 'sida' && Math.abs(x.fran[0] - s.a[0]) < 1e-6 && Math.abs(x.fran[1] - s.a[1]) < 1e-6));
  S.satAnnot(v, { agare: 'till', enhet: 'till', nyckel: `ys|${fri.i}` }, { sida: fri.i });
  const ys = S.matt(v, TOMT2).filter(x => x.enhet === 'till' && x.typ === 'sida');
  assert.strictEqual(ys.length, auto.size + 1);
  assert(ys.some(x => x.egen));
  // texten dragen ut ur byggnaden: ledare från mitten, och pilen kan pekas om
  const R0 = S.ritning({ volymer: v, granser: TOMT2 });
  const namn0 = R0.texter.find(t => t.text === 'LÄGENHETER');
  assert(K.inuti(hus.fotavtryck, namn0.p[0], namn0.p[1]));
  S.satAnnot(v, { agare: 'hus', enhet: 'hus', nyckel: 'et|0' }, { t: [0, -12] });
  let R = S.ritning({ volymer: v, granser: TOMT2 });
  const namn = R.texter.find(t => t.text === 'LÄGENHETER');
  assert(!K.inuti(hus.fotavtryck, namn.p[0], namn.p[1]), 'utanför');
  const led = R.linjer.filter(l => l.lager === 'ETIKETTLEDARE');
  assert(led.some(l => Math.abs(l.pts[0][0] - 10) < 1e-6 && Math.abs(l.pts[0][1] - 4) < 1e-6), 'ledaren pekar på mitten');
  S.satAnnot(v, { agare: 'hus', enhet: 'hus', nyckel: 'et|0' }, { t: [0, -12], pil: [-8, -3] });
  R = S.ritning({ volymer: v, granser: TOMT2 });
  assert(R.linjer.some(l => l.lager === 'ETIKETTLEDARE' && Math.abs(l.pts[0][0] - 2) < 1e-6 && Math.abs(l.pts[0][1] - 1) < 1e-6), 'ledaren pekar dit den valdes');
  // dragen inne i byggnaden: ingen ledare, i byggnadens riktning
  S.satAnnot(v, { agare: 'hus', enhet: 'hus', nyckel: 'et|0' }, { t: [5, 0] });
  R = S.ritning({ volymer: v, granser: TOMT2 });
  const inne = R.texter.find(t => t.text === 'LÄGENHETER');
  nara(inne.p[0], 15, 1e-6); assert.strictEqual(inne.vinkel, 0);
  // hörnets nummer flyttat: där det släpptes, med en linje till hörnet
  const h0 = S.numreradeHorn(v)[0];
  S.satAnnot(v, h0, { d: [3, 3] });
  const h1 = S.numreradeHorn(v)[0];
  assert.deepStrictEqual(h1.d, [3, 3]);
  R = S.ritning({ volymer: v, granser: TOMT2, visa: { koordlista: true } });
  const nr = R.texter.find(t => t.lager === 'KOORDNR' && t.text === '1');
  const q = S.nrPunkt(h1, 0.4);
  nara(nr.p[0], q[0]); nara(nr.p[1], q[1]);
  assert(R.linjer.some(l => l.lager === 'KOORDNR'), 'linjen till hörnet');
  // dold med { dold, mot }: Visa dolda behåller mot
  const gm = S.matt([rekt('n', 10, 10, 8, 6)], TOMT);
  const nn = [rekt('n', 10, 10, 8, 6)];
  S.satAnnot(nn, gm[0], { dold: true, mot: [0, 1] });
  S.visaDolda(nn);
  assert.deepStrictEqual(Object.values(nn[0].matt)[0], { mot: [0, 1] });
});

prov('0.16.7: entréns namn vid pilen, i PDF-ritningen och DXF:en', () => {
  const v = [rekt('hus', 6, 8, 12, 8, { huvudbyggnad: true, entre: { sida: 0, t: 0.5, namn: 'Huvudentré' } })];
  const R = S.ritning({ volymer: v, granser: TOMT });
  const t = R.texter.find(x => x.lager === 'ENTRETEXT');
  assert(t && t.text === 'Huvudentré', 'texten finns');
  assert(t.p[1] < 8, 'utanför fasaden mot söder');
  const d = S.dxf({ volymer: v, granser: TOMT, skala: 400 });
  assert(/Huvudentré/.test(d) || /Huvudentr/.test(d), 'texten i DXF:en');
  // namnet följer med när kroppen normaliseras och när hörnen får ny ordning
  const k = K.normalisera(JSON.parse(JSON.stringify(v[0])));
  assert.strictEqual(k.entre[0].namn, 'Huvudentré');
});

prov('0.16.7 (DR): koordinatkryss med jämna intervall i DXF:en, och steget efter skalan', () => {
  // 0.16.8 (FF): 50 m som standard, eller eget avstånd
  assert.strictEqual(S.kryssSteg(1000 / 400), 50, '1:400: var 50:e meter');
  assert.strictEqual(S.kryssSteg(1000 / 400, 25), 25, 'eget avstånd');
  assert.strictEqual(S.kryssSteg(1000 / 400, 0), 50, 'orimligt: standard');
  const d = S.dxf({ volymer: L(), granser: TOMT, skala: 400, format: 'a3', liggande: true, centrum: [20, 15] });
  assert(/\r\n8\r\nSITPLAN_KOORDINATKRYSS\r\n/.test(d), 'lagret finns');
  const utan = S.dxf({ volymer: L(), granser: TOMT, skala: 400, format: 'a3', liggande: true, centrum: [20, 15], visa: { kryss: false } });
  assert(!/SITPLAN_KOORDINATKRYSS/.test(utan), 'går att stänga av');
});

prov('0.16.7: skyddad natur avskuren rakt, ytan fylld men inte sluten i DXF:en', () => {
  const ring = [[-20, 10], [25, 10], [25, 50], [-20, 50]];   // går ut över rutan i väster och norr
  const natur = [{ typ: 'Naturreservat', ringar: [ring], kanter: [[[-20, 50], [-20, 10], [25, 10], [25, 50]]] }];
  const underlag = { skydd: { natur } };
  const R = S.ritning({ volymer: L(), granser: TOMT, underlag, visa: { skydd: true } });
  const nl = R.linjer.filter(l => l.lager === 'NATUR');
  assert.strictEqual(nl.length, 1); assert(!nl[0].sluten, 'gränsen är inte sluten');
  assert(R.ytor.some(y => y.fyll === 'natur'), 'ytan fylls');
  const d = S.dxf({ volymer: L(), granser: TOMT, underlag, visa: { skydd: true }, skala: 400 });
  const np = d.split('POLYLINE').filter(x => /\r\n8\r\nSITPLAN_SKYDDAD_NATUR\r\n/.test(x.slice(0, 60)));
  assert.strictEqual(np.length, 1, 'bara gränslinjen i DXF:en');
  // äldre resultat utan kanter: ringen sluts som förut
  const R2 = S.ritning({ volymer: L(), granser: TOMT, underlag: { skydd: { natur: [{ typ: 'x', ringar: [ring] }] } }, visa: { skydd: true } });
  assert.strictEqual(R2.linjer.find(l => l.lager === 'NATUR').pts.length, 5);
  const b = Buffer.from(S.pdf({ format: 'a3', liggande: true, skala: 400, volymer: L(), granser: TOMT, underlag, visa: { skydd: true }, uppgifter: {} }));
  require('fs').writeFileSync(require('os').tmpdir() + '/sitplan_natur.pdf', b);
});

prov('0.16.8 (FE): flera entréer med egen form, namnet parallellt med fasaden och toppen mot fasaden', () => {
  const v = [rekt('hus', 6, 8, 12, 8, { huvudbyggnad: true, entre: [{ sida: 0, t: 0.3, namn: 'Huvudentré' }, { sida: 2, t: 0.5, namn: 'Varumottag', l: 6, b: 5, d: 2 }] })];
  K.normalisera(v[0]);
  assert.strictEqual(v[0].entre.length, 2);
  assert.deepStrictEqual(K.entrePil(v[0].entre[1]), { l: 6, b: 5, d: 2 });
  const R = S.ritning({ volymer: v, granser: TOMT });
  const pilar = R.pilar.filter(p => p.lager === 'ENTRE'), texter = R.texter.filter(t => t.lager === 'ENTRETEXT');
  assert.strictEqual(pilar.length, 2); assert.strictEqual(texter.length, 2);
  // söderfasaden (sida 0): texten rättvänd; norrfasaden (sida 2): vänd så att den går att läsa (0.17.0, FH)
  const syd = texter.find(t => t.text === 'Huvudentré'), nord = texter.find(t => t.text === 'Varumottag');
  assert(Math.abs(syd.vinkel) < 1e-6, 'söder: vinkel 0');
  assert(Math.abs(nord.vinkel) < 1e-6, 'norr: läsbar, vinkel 0');
  // nordost och nordväst vänds också; öster och väster står lodrätt
  for (const [n, ok] of [[[0.7071, 0.7071], v => Math.cos(v) > 0], [[-0.7071, 0.7071], v => Math.cos(v) > 0], [[1, 0], v => Math.abs(Math.abs(v) - Math.PI / 2) < 1e-6]]) {
    const g = S.entreGeo({ p: [0, 0], n, e: {} }, 0.4);
    assert(ok(g.text.vinkel), 'läsbar mot ' + n);
  }
  // pilen med egen form: 6 mm lång, 2 mm från fasaden (1:400 → 0,4 m per mm)
  const p2 = pilar[1].pts, mm = 0.4;
  const spets = p2[0], bas = [(p2[1][0] + p2[2][0]) / 2, (p2[1][1] + p2[2][1]) / 2];
  assert(Math.abs(Math.hypot(bas[0] - spets[0], bas[1] - spets[1]) - 6 * mm) < 1e-6, 'längden');
  assert(Math.abs(Math.hypot(p2[1][0] - p2[2][0], p2[1][1] - p2[2][1]) - 5 * mm) < 1e-6, 'bredden');
  // ett äldre objekt läses som en lista med en entré
  const g = K.normalisera({ fotavtryck: [[0, 0], [4, 0], [4, 4], [0, 4]], entre: { sida: 1, t: 0.5 } });
  assert(Array.isArray(g.entre) && g.entre.length === 1);
  // entréerna följer med när kroppen får ny ordning på hörnen
  const k = K.normalisera(JSON.parse(JSON.stringify(v[0])));
  K.satFotavtryck(k, k.fotavtryck.slice(1).concat([k.fotavtryck[0]]));
  assert.strictEqual(k.entre.length, 2); assert(k.entre.some(e => e.namn === 'Varumottag' && e.l === 6));
});

prov('0.16.8: en dockad tillbyggnad följer med när huset flyttas, men inte tvärtom', () => {
  const hus = rekt('hus', 6, 8, 12, 8, { status: 'befintlig' }), till = rekt('till', 18, 9, 4, 4, { status: 'tillbyggnad' });
  const vol = [hus, till];
  assert(K.medDockade(vol, new Set(['hus'])).has('till'));
  K.flytta(vol, 'hus', 1, 2);
  assert.deepStrictEqual(till.fotavtryck[0], [19, 11]);
  K.flytta(vol, 'till', 1, 0);
  assert.deepStrictEqual(hus.fotavtryck[0], [7, 10], 'huset står kvar');
});

prov('0.17.0 (CS): omgivningen ritas som Lantmäteriets hus, utan mått och etikett', () => {
  const V = require('../js/volym3d.js');
  const o = V.nyKropp({ bas: 'block', b: 10, d: 8, hojd: 6, roll: 'omgivning' }, 30, 30, 0, 'o', 'Grannen');
  const v = [rekt('hus', 6, 8, 12, 8, { huvudbyggnad: true }), o];
  const R = S.ritning({ volymer: v, granser: TOMT });
  assert(R.ytor.some(y => y.lager === 'LMHUS' && y.ringar[0] === o.fotavtryck), 'omgivningen som befintligt hus');
  assert(!R.ytor.some(y => y.lager !== 'LMHUS' && y.ringar.some(r => r === o.fotavtryck)));
  assert(!S.matt(v, TOMT).some(m => m.enhet && String(m.enhet).includes('o')) || S.matt(v, TOMT).length === S.matt([v[0]], TOMT).length, 'inga mått på omgivningen');
  assert(!R.texter.some(t => t.text === 'Grannen'), 'ingen etikett');
});

prov('0.17.1: radien på en rund byggnad, gränsen mellan golvnivåer och måtten med fasta decimaler', () => {
  globalThis.Kroppgeo = require('../js/kroppgeo.js');
  const V = require('../js/volym3d.js');
  const c = V.nyKropp({ bas: 'cylinder' }, 20, 15, 32.8, 'c', 'Tornet');
  c.primitiv.b = 12; V.uppdatera(c);
  const m = S.matt([c], TOMT, { visa: { grans: false } });
  const r = m.filter(x => x.typ === 'radie');
  assert.strictEqual(r.length, 1, 'ett radiemått'); assert.strictEqual(r[0].text, 'R 6,00');
  assert(!m.some(x => x.typ === 'sida'), 'inga yttermått på polygonens sidor');
  const R = S.ritning({ volymer: [c], granser: TOMT, visa: {} });
  assert(R.texter.some(t => t.text === 'R 6,00'));
  // olika golv i samma byggnad: en streckad gräns där kropparna möts
  const v = L(); v[1].golv = 33.1;
  const e = S.enheter(v)[0], g = S.nivagranser(e);
  assert(g.length >= 1, 'gränsen');
  nara(g.reduce((t, [a, b]) => t + Math.hypot(b[0] - a[0], b[1] - a[1]), 0), 4, 0.3, 'flygelns bredd');
  const R2 = S.ritning({ volymer: v, granser: TOMT, visa: {} });
  assert(R2.linjer.some(l => l.lager === 'NIVAGRANS' && l.streck === 'niva'));
  assert.strictEqual(S.nivagranser(S.enheter(L())[0]).length, 0, 'samma golv: ingen gräns');
  assert.strictEqual(S.mattText(12), '12,00');
});

prov('0.17.2 (GE, GF, GG): mitten i stället för hörnen, gränsmått från mitten, hel kropp vid nivågränsen, gemensam text', () => {
  globalThis.Kroppgeo = require('../js/kroppgeo.js');
  const V = require('../js/volym3d.js');
  const sf = V.nyKropp({ bas: 'sfar' }, 12, 10, 32.8, 's', 'Kupan');
  sf.primitiv.b = 8; V.uppdatera(sf);
  const nr = S.numreradeHorn([sf]);
  assert.strictEqual(nr.length, 1, 'bara mitten'); assert(nr[0].mitt); nara(nr[0].p[0], 12, 1e-9);
  // två gränsmått från mitten: mot söder (y = 0, 10 m) och mot väster (x = 0, 12 m)
  const g = S.matt([sf], TOMT, {}).filter(m => m.typ === 'grans').sort((a, b) => a.d - b.d);
  assert.strictEqual(g.length, 2, 'två gränser');
  nara(g[0].d, 10, 1e-6); nara(g[1].d, 12, 1e-6); nara(g[0].fran[0], 12, 1e-9, 'från mitten');
  // omgivningen: inga nummer, inga mått och inte ihop med byggnaden den rör vid
  const omg = rekt('omg', 18, 8, 6, 6); omg.roll = 'omgivning';
  const v = L().concat([omg]);
  assert(!S.numreradeHorn(v).some(h => h.agare === 'omg'));
  assert(!S.matt(v, TOMT, { enheter: S.enheter(v) }).some(m => m.kroppar.includes('omg')));
  assert(S.enheter(v).some(e => e.kroppar.length === 1 && e.kroppar[0] === 'omg'), 'egen enhet');
  // nivaHel: den valda kroppens sidor inne i den andra är gränsen
  const w = L(); w[1].golv = 33.1;
  const lang = gr => gr.reduce((t, [a, b]) => t + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  const fore = lang(S.nivagranser(S.enheter(w)[0]));
  w[1].nivaHel = true;
  const hel = lang(S.nivagranser(S.enheter(w)[0]));
  assert(hel > 0 && Math.abs(hel - fore) > 0.5, `en annan gräns: ${fore} mot ${hel}`);
  // samma golv: texten efter hela byggnaden och i den, och en kvadrat ger vågrät text
  const et = S.etiketter(S.enheter(L())[0], L());
  assert.strictEqual(et.length, 1);
  const Kr = require('../js/kropp.js');
  assert(Kr.inuti(S.enheter(L())[0].yttre, et[0].p[0], et[0].p[1]), 'texten i byggnaden');
  const kv = [rekt('k', 6, 6, 10, 10)];
  nara(S.etiketter(S.enheter(kv)[0], kv)[0].vinkel, 0, 1e-9, 'vågrätt i en kvadrat');
});

console.log(`${antal} prov gick igenom`);
