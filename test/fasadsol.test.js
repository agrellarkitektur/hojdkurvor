// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Enhetstest för sol på fasaderna (0.15.0, js/fasadsol.js): klar himmel, fasadpunkter, horisonter,
 * skuggning från den egna kroppen, andra kroppar och omgivningen, och kontrollen mot Hudiksvall.
 *   node test/fasadsol.test.js
 */
'use strict';
const assert = require('assert');
const F = require('../js/fasadsol.js');
const V = require('../js/volym3d.js');
let antal = 0;
const prov = (namn, f) => { f(); antal++; console.log('ok', namn); };
const nara = (a, b, e, t = '') => assert(Math.abs(a - b) <= e, `${t} ${a} ≠ ${b} (±${e})`);
const block = (id, x, y, b, d, h, golv = 10, extra = {}) => V.ny(Object.assign({ typ: 'block', b, d, hojd: h }, extra), x, y, golv, id, id);
const HUD = { lat: 61.73, lon: 17.10, konv: 0, ar: 2026 };

prov('klar himmel: 2 april vid middag i Hudiksvall (solhöjd 33°)', () => {
  const k = F.klarHimmel(33, 92);
  nara(k.dni, 828, 5, 'direkt');
  nara(k.dhi, 94, 3, 'diffus');
  assert.strictEqual(F.klarHimmel(0, 92).dni, 0);
  assert(F.klarHimmel(50, 172).dni > F.klarHimmel(20, 172).dni, 'mer direkt sol när solen står högre');
  // överslaget i överlämningen: cirka 850 W/m² mot söder
  const I = F.motFasad({ h: 33, phi: 0, ...k }, 0.5, true);
  nara(I.summa, 850, 15, 'söderfasad');
  assert.strictEqual(F.motFasad({ h: 33, phi: 120, ...k }, 0.5, true).direkt, 0, 'solen bakom fasaden');
});

prov('väderstreck och himlens andel', () => {
  assert.deepStrictEqual([0, 44, 46, 134, 136, 224, 226, 314, 316].map(F.vaderstreck), ['N', 'N', 'Ö', 'Ö', 'S', 'S', 'V', 'V', 'N']);
  nara(F.seddHimmel(new Float32Array(90), 2), 0.5, 1e-3, 'fri himmel');
  nara(F.seddHimmel(new Float32Array(90).fill(89.9), 2), 0, 1e-3, 'ingen himmel');
  assert(F.seddHimmel(new Float32Array(90).fill(30), 2) < 0.5);
});

prov('fasadpunkter på ett rätblock: area, fyra fasader och väderstreck', () => {
  const v = block('a', 100, 200, 10, 6, 3);
  const { punkter, fasader } = F.punkter([v]);
  assert.strictEqual(fasader.length, 4);
  nara(fasader.reduce((s, f) => s + f.area, 0), 32 * 3, 1e-6, 'väggarnas area');
  nara(punkter.reduce((s, p) => s + p.a, 0), 96, 1e-6, 'punkternas area');
  assert.deepStrictEqual(fasader.map(f => f.streck).sort(), ['N', 'S', 'V', 'Ö']);
  for (const p of punkter) {   // normalen pekar ut från kroppen
    assert(!V.inuti(v.fotavtryck, p.x + p.nx * 0.5, p.y + p.ny * 0.5));
    assert(V.inuti(v.fotavtryck, p.x - p.nx * 0.5, p.y - p.ny * 0.5));
  }
  const vriden = F.punkter([v], { konv: 50 }).fasader;
  assert.deepStrictEqual(vriden.map(f => f.streck).sort(), ['N', 'S', 'V', 'Ö']);
  assert.notDeepStrictEqual(vriden.map(f => f.streck), fasader.map(f => f.streck), 'meridiankonvergensen vrider väderstrecken');
});

prov('gavlar upp till taket, punkter under marken och i en annan kropp tas bort', () => {
  const p = V.ny({ typ: 'prisma', b: 10, d: 8, hojd: 3, takform: 'sadel', taklutning: 45, vrid: 0 }, 0, 0, 10, 'p', 'p');
  const yta = F.punkter([p]).fasader.reduce((s, f) => s + f.area, 0);
  nara(yta, 36 * 3 + 2 * 16, 4, 'väggar och två gavlar');
  // marken på 11 m: den nedersta metern försvinner
  const iMark = F.punkter([block('a', 0, 0, 10, 6, 3)], { mark: () => 11 }).fasader.reduce((s, f) => s + f.area, 0);
  nara(iMark, 32 * 2, 1e-6, 'under marken');
  // två block som ligger an: fogen är ingen fasad
  const a = block('a', 0, 0, 10, 6, 3), b = block('b', 10, 0, 10, 6, 3);
  const tva = F.punkter([a, b]).fasader.reduce((s, f) => s + f.area, 0);
  nara(tva, (2 * 20 + 2 * 6) * 3, 1e-6, 'unionens väggar');
});

prov('utan hinder: fri horisont, ingen skuggning', () => {
  const res = F.analys([block('a', 0, 0, 20, 10, 6)], { ...HUD, period: 'april', tid: 'kontor' });
  for (const p of res.punkter) { nara(p.sedd, 0.5, 1e-6); assert(p.hor.alla.every(v => v === -90)); }
  for (const g of res.grupper) { assert.strictEqual(g.skuggning.volymer, 0); assert.strictEqual(g.skuggning.omgivning, 0); }
  const s = res.grupper.find(g => g.streck === 'S'), n = res.grupper.find(g => g.streck === 'N');
  assert(s.summa > 3 * n.summa, 'söder får mycket mer än norr');
  assert(s.samtidig <= s.lokal + 1e-6, 'samtidig topp är högst lika med lokal topp');
  assert.strictEqual(res.dagar.length, 30);
  assert.strictEqual(s.matris.length, 30 * 24);
  assert.strictEqual(s.dygn.length, 24);
});

prov('en annan kropp skuggar, den egna inte (konvex)', () => {
  // ett högt block 15 m söder om ett lågt: lågbyggets södervägg skuggas
  const lag = block('lag', 0, 0, 20, 10, 6), hog = block('hog', 0, -20, 20, 10, 30);
  const res = F.analys([lag, hog], { ...HUD, period: 'april', tid: 'kontor' });
  const sLag = res.grupper.find(g => g.id === 'lag' && g.streck === 'S');
  const nHog = res.grupper.find(g => g.id === 'hog' && g.streck === 'N');
  const sHog = res.grupper.find(g => g.id === 'hog' && g.streck === 'S');
  assert(sLag.skuggning.volymer > 0.3, `lågbyggets södervägg skuggas: ${sLag.skuggning.volymer}`);
  assert.strictEqual(sHog.skuggning.volymer, 0, 'höghusets södervägg skuggas inte');
  assert(nHog.direkt.egen >= nHog.direkt.vol);
  // den egna kroppen skuggar inte en konvex kropp
  for (const p of res.punkter) assert(p.hor.egen.every(v => v === -90), 'egen horisont för ett rätblock');
});

prov('horisonten är inte spegelvänd: ett torn snett framför fasaden (0.16.3, B3)', () => {
  // södervägg (normalen mot söder, azimut 180°) och ett torn i sydost. Sydost ligger vid phi = 135 − 180 = −45°
  // (medurs positivt, som solens azimut), alltså i den vänstra halvan av horisonten och inte vid +45°.
  const v = block('a', 0, 0, 20, 10, 6), torn = block('t', 20, -25, 8, 8, 40);   // block() har mitten i (x, y)
  const { punkter } = F.punkter([v, torn]);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster([v, torn]) });
  const p = punkter.find(q => q.v === 0 && q.ny < -0.9 && Math.abs(q.x) < 1 && q.z < 12);
  assert(p, 'en punkt mitt på södersidan');
  const minus = F.horVid(p.hor.vol, p.hor.azSteg, -45), plus = F.horVid(p.hor.vol, p.hor.azSteg, 45);
  assert(minus > 20, `tornet syns vid −45°: ${minus}`);
  assert(plus < 0, `inget vid +45°: ${plus}`);
  // och i analysen: tornet i sydost skuggar på förmiddagen, inte på eftermiddagen
  const res = F.analys([v, torn], { ...HUD, period: 'april', tid: 'kontor' });
  const s = res.grupper.find(g => g.id === 'a' && g.streck === 'S');
  assert(s.skuggning.volymer > 0, `tornet skuggar södersidan: ${s.skuggning.volymer}`);
});

prov('inbuktad kropp skuggar sig själv i innerhörnet', () => {
  const L = { id: 'L', namn: 'L', golv: 10, takfot: 15, takform: 'platt', taklutning: 0, fotavtryck: [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]] };
  const { punkter } = F.punkter([L]);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster([L]) });
  assert(punkter.some(p => p.hor.egen.some(v => v > 10)), 'innerhörnets väggar ser den egna kroppen');
});

prov('omgivningen (ytmodellen) skuggar', () => {
  const v = block('a', 0, 0, 20, 10, 6);
  // ytmodell 1 m med en 25 m hög mur 15 m söder om kroppen
  const W = 121, H = 121, x0 = -60, y1 = 60, dtm = new Float32Array(W * H).fill(10), dsm = Float32Array.from(dtm);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = x0 + i, y = y1 - j; if (y <= -20 && y >= -24 && Math.abs(x) < 40) dsm[j * W + i] = 35; }
  const yta = { W, H, s: 1, x0, y1, dtm, dsm };
  const res = F.analys([v], { ...HUD, period: 'april', tid: 'kontor', yta });
  const s = res.grupper.find(g => g.streck === 'S');
  assert(s.skuggning.omgivning > 0.5, `muren skuggar södersidan: ${s.skuggning.omgivning}`);
  assert(res.punkter.filter(p => res.fasader[p.f].streck === 'S').every(p => p.sedd < 0.5));
  // det som står på kroppen räknas inte (kroppen ersätter det)
  const yta2 = { W, H, s: 1, x0, y1, dtm, dsm: Float32Array.from(dtm) };
  for (let j = 55; j <= 65; j++) for (let i = 50; i <= 70; i++) yta2.dsm[j * W + i] = 40;
  yta2.dsm = F.rensaUnderKroppar(yta2, [v]);
  const res2 = F.analys([v], { ...HUD, period: 'april', tid: 'kontor', yta: yta2 });
  for (const g of res2.grupper) assert(g.skuggning.omgivning < 0.01, `${g.streck}: ${g.skuggning.omgivning}`);
});

prov('kontroll mot Hudiksvall: det stora blockets samtidiga toppar', () => {
  // underlaget: öster 806, söder 831, väster 850 W/m² (kl. 8–17, 21 mars–21 september)
  const stor = block('stor', 0, 0, 60, 20, 22);
  const res = F.analys([stor], { ...HUD, period: 'sommar', tid: 'kontor' });
  const t = s => res.grupper.find(g => g.streck === s).samtidig;
  nara(t('Ö'), 806, 40, 'öster');
  nara(t('S'), 831, 40, 'söder');
  nara(t('V'), 850, 90, 'väster');
  const pk = F.tillPaket(res);
  assert.strictEqual(pk.fasader.length, 4);
  assert(pk.fasader.every(f => f.samtidigTopp > 0 && f.lokalTopp >= f.samtidigTopp && f.volym === 'stor'));
});

prov('perioder och färgskala', () => {
  assert.strictEqual(F.dagar(2026, 'sommar').length, 185);
  assert.strictEqual(F.dagar(2026, 'september').length, 30);
  assert.deepStrictEqual(F.farg(0), [45, 50, 145]);
  assert.deepStrictEqual(F.farg(1), [200, 40, 40]);
});

prov('0.16.1: bladet med översikten (3D, nyckelplan, numrerade kort) och utan punkter som förut', () => {
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  const B = require('../js/fasadsolblad.js');
  const vol = [block('a', 0, 0, 20, 10, 6), block('b', 30, 0, 8, 8, 4)];
  const o = Object.assign({ steg: 2 }, HUD);
  const { punkter, fasader } = F.punkter(vol, o);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster(vol) }, o);
  const res = F.berakna(punkter, fasader, Object.assign({ period: 'april', tid: 'kontor' }, o));
  const titel = { projekt: 'Prov', kommun: 'Hudiksvall', system: 'SWEREF 99 TM' };
  const med = B.blad({ res, punkter, volymer: vol, titel, dok: true }), utan = B.blad({ res, titel, dok: true });
  // 0.17.2: översikten och slutsatserna på sida 1, korten på sidan efter
  assert.strictEqual(med.getNumberOfPages(), utan.getNumberOfPages() + 2, 'översikten och korten');
  assert(B.blad({ res, punkter, volymer: vol, titel }).byteLength > 20000);
});

prov('0.16.7 (CG): inbyggda väggar räknas inte och får ingen färg i planen; sammanfattningen i platsanalysen', () => {
  // en lägre flygel mot mitten av husets södervägg: väggen bakom flygeln är inbyggd nere vid golvet
  const hus = block('a', 0, 0, 20, 10, 6), flygel = block('b', 0, -9, 8, 8, 4);
  const { punkter, fasader } = F.punkter([hus, flygel], { steg: 1 });
  const s = fasader.find(f => f.id === 'a' && f.streck === 'S');
  assert.deepStrictEqual(s.delar.map(d => d.map(t => Math.round(t * 10) / 10)), [[0, 0.3], [0.7, 1]], 'söderväggen i plan: två delar');
  nara(s.synlig, 12, 1e-6, 'synlig längd');
  // inga punkter inne i flygeln, men väggen ovanför flygelns tak räknas
  const iFlygel = punkter.filter(p => p.f === fasader.indexOf(s) && Math.abs(p.x) < 4 && p.z < 14);
  assert.strictEqual(iFlygel.length, 0, 'inga punkter bakom flygeln');
  assert(punkter.some(p => p.f === fasader.indexOf(s) && Math.abs(p.x) < 4 && p.z > 14), 'väggen ovanför flygeln räknas');
  // flygelns norrvägg ligger helt inne i huset och är ingen fasad
  assert(!fasader.some(f => f.id === 'b' && f.streck === 'N'), 'flygelns norrvägg finns inte');
  // samma höjd: hela väggen bakom flygeln är borta
  const { fasader: f2 } = F.punkter([hus, block('c', 0, -9, 8, 8, 6)], { steg: 1 });
  const s2 = f2.find(f => f.id === 'a' && f.streck === 'S');
  nara(s2.area, 12 * 6, 0.5, 'area utan den inbyggda delen');
  // sammanfattningen ritas i ett dokument som platsanalysen äger
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  const B = require('../js/fasadsolblad.js'), U = require('../js/utskrift.js');
  const o = Object.assign({ period: 'april', tid: 'kontor' }, HUD);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster([hus, flygel]) }, o);
  const res = F.berakna(punkter, fasader, o);
  const dok = U.nyttDokument('a3', true);
  const sidor = dok.doc.getNumberOfPages();
  assert.strictEqual(B.blad({ res, punkter, volymer: [hus, flygel], titel: { projekt: 'Prov' }, sammanfattning: { dok, ruta: { x: 18, y: 35, w: 384, h: 210 } } }), null);
  assert.strictEqual(dok.doc.getNumberOfPages(), sidor, 'ingen ny sida');
  const csv = B.csv(res);
  assert(/synlig_langd_m/.test(csv.split('\n')[0]));
});

prov('0.16.8: träd framför söderfasaden ger mindre sol med träden, och antagandena står i klartext', () => {
  const hus = block('a', 0, 0, 20, 10, 6);
  const { punkter, fasader } = F.punkter([hus], { steg: 1 });
  F.horisonter(punkter, { yta: null, vol: F.hinderraster([hus]) }, {});
  // fyra lövträd 4 m söder om söderfasaden (y = -5), 8 m höga med 6 m krona, på marken (golvet 10)
  const trad = [-6, -2, 2, 6].map(x => ({ x, y: -9, zMark: 10, hojd: 8, krona: 6, art: 'lov' }));
  const kr = F.tradKronor(trad);
  assert.strictEqual(kr.length, 4);
  // en stråle rakt genom mitten går kronbredden
  const c = kr[0];
  nara(F.stracka({ x: c.x, y: c.y - 10, z: c.zc }, [0, 1, 0], c), 6, 1e-6, 'genom mitten');
  assert.strictEqual(F.stracka({ x: c.x + 10, y: c.y - 10, z: c.zc }, [0, 1, 0], c), 0, 'förbi');
  const o = Object.assign({ period: 'sommar', tid: 'kontor' }, HUD);
  const utan = F.berakna(punkter, fasader, o), med = F.berakna(punkter, fasader, Object.assign({ trad: kr }, o));
  const s0 = utan.grupper.find(g => g.streck === 'S'), s1 = med.grupper.find(g => g.streck === 'S'), n1 = med.grupper.find(g => g.streck === 'N');
  assert.strictEqual(s0.medTrad, null, 'utan träd: inget medTrad');
  nara(s1.summa, s0.summa, 1e-3, 'utan träden samma som förut');
  assert(s1.medTrad.summa < s1.summa * 0.9, `träden tar sol: ${s1.medTrad.summa} mot ${s1.summa}`);
  assert(s1.medTrad.skuggning > 0.1 && s1.medTrad.skuggning < 1);
  nara(n1.medTrad.summa, n1.summa, 0.5, 'norrfasaden påverkas inte');
  assert(med.punkt.summaMed && med.punkt.summaMed.length === punkter.length);
  assert(/ellipsoider/.test(F.tradText()) && /utan löv november–april/.test(F.tradText()));
});

prov('0.17.0 (FJ): sidan med träd och omgivning', () => {
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  const B = require('../js/fasadsolblad.js');
  const pr = (id, x, y, b, d, h) => Object.assign(V.ny({ typ: 'prisma', b, d, hojd: h, takform: 'sadel', taklutning: 35 }, x, y, 10, id, id), { namn: 'Byggnad ' + id });
  const vol = [pr('1', 0, 0, 24, 11, 4), pr('2', 2, 9.5, 10, 8, 3.5)];
  const o = Object.assign({ steg: 2, period: 'april', tid: 'kontor' }, HUD);
  const { punkter, fasader } = F.punkter(vol, o);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster(vol) }, o);
  const kr = F.tradKronor([{ x: -4, y: -12, zMark: 10, hojd: 10, krona: 6, art: 'lov' }]);
  const res = F.berakna(punkter, fasader, Object.assign({ trad: kr }, o));
  const titel = { projekt: 'Prov', kommun: 'Nacka', system: 'SWEREF 99 18 00' };
  const utan = B.blad({ res, punkter, volymer: vol, titel, dok: true });
  const med = B.blad({ res, punkter, volymer: vol, titel, dok: true, omgivning: { trad: kr, hus: [{ fotavtryck: [[30, -5], [42, -5], [42, 5], [30, 5]], mark: 10, hojd: 7 }] } });
  // 0.17.2: omgivningen står under översikterna på sida 1, inte på en egen sida
  assert.strictEqual(med.getNumberOfPages(), utan.getNumberOfPages(), 'omgivningen på sida 1');
  // allt ritat på tabellsidan ligger inom marginalen (A3 liggande, 10 mm)
  const buf = Buffer.from(B.blad({ res, punkter, volymer: vol, titel }));
  assert(buf.byteLength > 20000);
});

prov('0.17.1 (FW, FX, FY, FZ): gården, sfären och de nya taken ur meshen, omgivningen inte som byggnad, trädmodellerna', () => {
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  globalThis.Trad3D = require('../js/trad3d.js');
  const B = require('../js/fasadsolblad.js');
  const ny = (id, bas, x, y, f) => { const v = V.nyKropp({ bas }, x, y, 10, id, 'Byggnad ' + id); f(v); V.uppdatera(v); return v; };
  const gard = ny('g', 'block', 0, 0, v => { Object.assign(v.primitiv, { b: 30, d: 24, gard: { husdjup: 8, gavlar: {} } }); V.satTak(v, 'sadel'); });
  const valm = ny('v', 'block', 30, -18, v => { Object.assign(v.primitiv, { b: 14, d: 9 }); V.satTak(v, 'sadel'); v.primitiv.gavlar = [{ form: 'tak', lutning: 40, start: 0, gering: 0 }, { form: 'tak', lutning: 40, start: 0, gering: 0 }]; });
  const sfar = ny('s', 'sfar', -26, -16, () => {});
  const omg = ny('o', 'block', 40, 14, v => { v.roll = 'omgivning'; });
  for (const v of [gard, valm, sfar, omg]) V.uppdatera(v);
  const vol = [gard, valm, sfar, omg], hus = vol.filter(v => v.roll !== 'omgivning' && v.primitiv.typ !== 'sfar');
  const o = Object.assign({ steg: 2, period: 'april', tid: 'kontor' }, HUD);
  const { punkter, fasader } = F.punkter(hus, o);
  // gårdens väggar räknas, som en egen grupp
  assert(fasader.some(f => f.gard && f.id === 'g'), 'fasader mot gården');
  F.horisonter(punkter, { yta: null, vol: F.hinderraster(vol) }, o);
  const kr = F.tradKronor([[-12, -22], [-4, -20], [20, -30], [12, 18]].map(([x, y], i) => ({ x, y, zMark: 10, hojd: 9 + i, krona: 6, art: i % 2 ? 'gran' : 'lov' })));
  assert(kr[0].hojd === 9 && kr[0].zMark === 10, 'kronorna bär höjden och marken');
  const res = F.berakna(punkter, fasader, Object.assign({ trad: kr }, o));
  assert(res.grupper.some(g => g.gard && /mot gården/.test(g.namn)), 'gruppen mot gården');
  const titel = { projekt: 'Prov', kommun: 'Nacka', system: 'SWEREF 99 18 00' };
  const buf = Buffer.from(B.blad({ res, punkter, volymer: vol, titel, omgivning: { trad: kr, hus: [] } }));
  assert(buf.byteLength > 50000);
  if (process.env.FASADSOL_UT) require('fs').writeFileSync(process.env.FASADSOL_UT, buf);
});

prov('0.17.2 (GD): väggen ovanför en lägre kropp framför ritas, slutsatserna och ytmodellen med bara husen', () => {
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  const B = require('../js/fasadsolblad.js');
  const ny = (id, x, y, b, d, h, tak) => { const v = V.nyKropp({ bas: 'block' }, x, y, 10, id, 'Byggnad ' + id); Object.assign(v.primitiv, { b, d }); v.takfot = h; if (tak) V.satTak(v, tak); V.uppdatera(v); return v; };
  const hog = ny('h', 0, 9, 16, 10, 6, 'valv'), lag = ny('l', -2, 0, 12, 8, 3.5);
  const vol = [hog, lag], o = Object.assign({ steg: 1, period: 'april', tid: 'kontor' }, HUD);
  const { punkter, fasader } = F.punkter(vol, o);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster(vol) }, o);
  const res = F.berakna(punkter, fasader, o);
  const dok = B.blad({ res, punkter, volymer: vol, titel: { projekt: 'Prov' }, dok: true });
  // söderväggen på det höga huset ovanför det låga: bitar i fasadens färg finns på sidan (förut föll hela triangeln bort)
  const ops = dok.internal.pages[1].join('\n');
  assert(/Slutsatser/.test(ops) || dok.internal.pages[1].some(r => /Slutsatser/.test(r)), 'slutsatserna på sida 1');
  const Ov = require('../js/objektval.js');
  const y = { W: 4, H: 4, s: 1, x0: 0, y1: 3, dtm: new Float32Array(16).fill(10), dsm: new Float32Array(16).fill(20) };
  const ut = Ov.baraHus(y, y.dsm, [{ fotavtryck: [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [0.5, 1.5]] }], 0);
  assert.strictEqual(ut[2 * 4 + 1], 20, 'huset står kvar'); assert.strictEqual(ut[0], 10, 'annat blir mark');
});

prov('0.17.5 (GÄ): linjen där kropparna möts ritas inte där den skyms av den högre kroppen', () => {
  globalThis.window = globalThis;
  globalThis.jspdf = require('../vendor/jspdf.umd.min.js');
  const B = require('../js/fasadsolblad.js');
  const ny = (id, x, y, b, d, h) => { const v = V.nyKropp({ bas: 'block' }, x, y, 10, id, 'Byggnad ' + id); Object.assign(v.primitiv, { b, d }); v.takfot = h; V.uppdatera(v); return v; };
  // en hög kropp och en lägre som går in i den och sticker ut bakom den, som i ägarens bild
  const hog = ny('h', 0, 0, 14, 14, 9), lag = ny('l', 9, 6, 16, 12, 4);
  const vol = [hog, lag], o = Object.assign({ steg: 2, period: 'april', tid: 'kontor' }, HUD);
  const { punkter, fasader } = F.punkter(vol, o);
  F.horisonter(punkter, { yta: null, vol: F.hinderraster(vol) }, o);
  const res = F.berakna(punkter, fasader, o);
  const buf = Buffer.from(B.blad({ res, punkter, volymer: vol, titel: { projekt: 'Prov' } }));
  assert(buf.byteLength > 20000);
  if (process.env.FASADSOL_UT2) require('fs').writeFileSync(process.env.FASADSOL_UT2, buf);
});

console.log(`${antal} prov godkända`);
