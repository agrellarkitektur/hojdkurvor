// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Kör med: node test/archicad.test.js
// Platsen för Archicad (0.17.8, js/archicad.js): ramen, talen, ortofotots avbildning, TIN:en, vattenytorna,
// byggnadsmodellerna och paketet. Med --skriv MAPP skrivs ett provpaket (plats.json) som archicad_test.py läser.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
globalThis.proj4 = require('../vendor/proj4.js');
globalThis.Terrang = require('../js/karna.js');
globalThis.Analys = require('../js/analys.js');
globalThis.Dxf = require('../js/dxf.js');
globalThis.Platsanalys = require('../js/platsanalys.js');
globalThis.Trad3D = require('../js/trad3d.js');
const U = require('../js/utbyte.js');
const A = require('../js/archicad.js');

const nara = (a, b, tol = 1e-6, txt = '') => assert.ok(Math.abs(a - b) <= tol, `${txt} ${a} ≠ ${b}`);

// ------------------------------------------------------------------
// Ramen
// ------------------------------------------------------------------
const r = { xmin: 111400, xmax: 111600, ymin: 6394200, ymax: 6394350 };
{
  const R = A.ram({ r, X0: r.xmin, Y0: r.ymin, Z0: 100, vrid: 0 });
  assert.deepStrictEqual(R.A, [0, 0]);
  nara(R.bredd, 200); nara(R.hojd, 150);
  assert.deepStrictEqual(R.tillAc(r.xmax, r.ymax).map(v => Math.round(v * 1000) / 1000), [200, 150]);
  const t = A.tal({ ram: R, epsg: 3010, zonNamn: 'SWEREF 99 16 30', lat: 57.66, lon: 15.85, konvergens: -0.55 });
  nara(t.origo.E, r.xmin); nara(t.origo.N, r.ymin); nara(t.origo.Z, 100);
  nara(t.nord, Math.PI / 2, 1e-9, 'rutnätsnord utan vridning');
  assert.deepStrictEqual(t.xAxel, [1, 0]);
  assert.strictEqual(t.tidszonMinuter, 60); assert.strictEqual(t.sommartid, false);
}
{
  // vriden 20°: hörnen i Archicad ligger i första kvadranten, origo i den omslutande rutans hörn
  const R = A.ram({ r, X0: r.xmin, Y0: r.ymin, Z0: 0, vrid: 20 });
  assert.ok(R.A[1] < 0, 'med vridning ligger utsnittets hörn under den lokala x-axeln');
  for (const p of R.kontur) assert.ok(p[0] >= -1e-3 && p[1] >= -1e-3 && p[0] <= R.bredd + 1e-3 && p[1] <= R.hojd + 1e-3);
  // fram och tillbaka
  const [x, y] = R.tillAc(111523.4, 6394287.1), [E, N] = R.franAc(x, y);
  nara(E, 111523.4, 1e-6); nara(N, 6394287.1, 1e-6);
  // samma som de lokala DXF-filerna, förskjutet med A
  Terrang.lokal.vrid = 20;
  const [lx, ly] = Terrang.tillLokal(r.xmin, r.ymin)(111523.4, 6394287.1);
  Terrang.lokal.vrid = 0;
  nara(x, lx - R.A[0], 1e-6); nara(y, ly - R.A[1], 1e-6);
  // rutnätsnord i Archicad: zonens norr (0, 1) i Archicads axlar
  const t = A.tal({ ram: R, epsg: 3010, lat: 57.66, lon: 15.85, konvergens: 0 });
  const [nx0, ny0] = R.tillAc(r.xmin, r.ymin), [nx1, ny1] = R.tillAc(r.xmin, r.ymin + 1);
  nara(Math.atan2(ny1 - ny0, nx1 - nx0), t.nord, 1e-9, 'nord = zonens norr');
  nara(t.nord, (90 - 20) * Math.PI / 180, 1e-9);
  // survey point i Archicads origo
  const [E0, N0] = R.franAc(0, 0);
  nara(t.origo.E, E0, 1e-3); nara(t.origo.N, N0, 1e-3);
}

// ------------------------------------------------------------------
// Ortofotot i Archicads axlar
// ------------------------------------------------------------------
{
  const orto = { x0: r.xmin + 0.125, y1: r.ymax - 0.125, s: 0.25, W: 800, H: 600 };
  const avb = (R) => {
    const b = A.bildAvbildning(R, orto), [a, bb, c, d, e, f] = b.matris;
    return { b, till: (u, v) => [a * u + c * v + e, bb * u + d * v + f] };
  };
  // utan vridning: samma bild
  const R0 = A.ram({ r, X0: r.xmin, Y0: r.ymin, vrid: 0 });
  const o0 = avb(R0);
  assert.strictEqual(o0.b.W, 800); assert.strictEqual(o0.b.H, 600);
  assert.deepStrictEqual(o0.till(0, 0).map(v => Math.round(v * 1e6) / 1e6), [0, 0]);
  assert.deepStrictEqual(o0.till(800, 600).map(v => Math.round(v * 1e6) / 1e6), [800, 600]);
  // vriden: ortofotots hörn hamnar där zonens hörn ligger i Archicad
  const R = A.ram({ r, X0: r.xmin, Y0: r.ymin, vrid: 15 });
  const o = avb(R), sx = R.bredd / o.b.W, sy = R.hojd / o.b.H;
  for (const [u, v, x, y] of [[0, 0, r.xmin, r.ymax], [800, 0, r.xmax, r.ymax], [0, 600, r.xmin, r.ymin], [800, 600, r.xmax, r.ymin]]) {
    const [px, py] = o.till(u, v), [ax, ay] = R.tillAc(x, y);
    nara(px * sx, ax, 1e-6, 'x'); nara(R.hojd - py * sy, ay, 1e-6, 'y');
  }
  // stora utsnitt: högst 8 192 pixlar
  const stor = A.bildAvbildning(A.ram({ r: { xmin: 0, xmax: 3000, ymin: 0, ymax: 2000 }, X0: 0, Y0: 0 }), { x0: 0.08, y1: 1999.92, s: 0.16, W: 18750, H: 12500 });
  assert.ok(stor.W <= 8192 && stor.H <= 8192, 'högst 8 192 px');
}

// ------------------------------------------------------------------
// Marken som TIN
// ------------------------------------------------------------------
const W = 201, H = 151, g = { W, H, s: 1, x0: r.xmin, y1: r.ymax, z: new Float32Array(W * H) };
const mark = (x, y) => 100 + 3 * Math.sin(x / 30) + 2 * Math.cos(y / 25) + 0.02 * x + (Math.hypot(x - 100, y - 75) < 20 ? 0.4 * Math.sin(x) * Math.cos(y) : 0);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) g.z[j * W + i] = mark(i, H - 1 - j);
g.z[5 * W + 7] = NaN;   // en tom nod
{
  const R = A.ram({ r, X0: r.xmin, Y0: r.ymin, Z0: 100, vrid: 0 });
  const tomt = [[[r.xmin + 80, r.ymin + 55], [r.xmin + 120, r.ymin + 55], [r.xmin + 120, r.ymin + 95], [r.xmin + 80, r.ymin + 95]]];
  const t0 = Date.now();
  const t = A.tin(g, R, { tomt, tak: 40000 });
  const tid = Date.now() - t0;
  assert.ok(t.antal <= 40000 && t.antal === t.punkter.length + t.kontur.length);
  assert.strictEqual(t.skala, 1, 'ryms utan att höja felgränserna');
  // konturen har utsnittets fyra hörn, moturs
  const k = t.kontur.map(p => p.slice(0, 2).join(','));
  for (const h of ['0,0', '200,0', '200,150', '0,150']) assert.ok(k.includes(h), 'hörnet ' + h);
  let a = 0; for (let i = 0; i < t.kontur.length; i++) { const p = t.kontur[i], q = t.kontur[(i + 1) % t.kontur.length]; a += p[0] * q[1] - q[0] * p[1]; }
  assert.ok(a > 0, 'konturen moturs');
  // tätare på tomten än utanför
  const pa = (x0, y0, x1, y1) => t.punkter.filter(p => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1).length;
  assert.ok(pa(85, 60, 115, 90) > 2 * pa(10, 10, 40, 40), 'tätare på tomten');
  // höjderna relativt Z0
  const p = t.punkter[0];
  nara(p[2], mark(p[0], p[1]) - 100, 1e-3, 'höjden i en punkt');
  assert.ok(t.minZ < t.maxZ);
  // felet: punkter som inte är med ligger nära planet genom de närmaste (grovt prov med ett tak på 2 000 punkter)
  const liten = A.tin(g, R, { tomt, tak: 500 });
  assert.ok(liten.antal <= 500 && liten.skala > 1, 'felgränserna höjs när taket nås');
  console.log(`TIN: ${t.antal} punkter (${tid} ms), med taket 500: ${liten.antal} punkter, felgränserna × ${liten.skala}`);
}
{
  // ett större rutnät (1 001 × 801 noder) går fort nog
  const W2 = 1001, H2 = 801, g2 = { W: W2, H: H2, s: 1, x0: 0, y1: 800, z: new Float32Array(W2 * H2) };
  for (let j = 0; j < H2; j++) for (let i = 0; i < W2; i++) g2.z[j * W2 + i] = mark(i, j) + 0.3 * Math.sin(i / 3) * Math.sin(j / 4);
  const t0 = Date.now();
  const t = A.tin(g2, A.ram({ r: { xmin: 0, xmax: 1000, ymin: 0, ymax: 800 }, X0: 0, Y0: 0 }), { tak: 40000 });
  console.log(`TIN 1 001 × 801: ${t.antal} punkter, felgränserna × ${t.skala}, ${Date.now() - t0} ms`);
  assert.ok(t.antal <= 40000);
}

// ------------------------------------------------------------------
// Vattenytor
// ------------------------------------------------------------------
const vg = { W, H, s: 1, x0: r.xmin, y1: r.ymax, z: new Float32Array(W * H) };
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) vg.z[j * W + i] = 95 + i * 0.01 + j * 0.01;
const sjoX = [30, 90], sjoY = [20, 70];   // lokalt
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const y = H - 1 - j; if (i >= sjoX[0] && i <= sjoX[1] && y >= sjoY[0] && y <= sjoY[1]) vg.z[j * W + i] = 93.4; }
{
  const L = (x, y) => [r.xmin + x, r.ymin + y];
  const vatten = [
    { id: 'way/1', typ: 'sjö', namn: 'Lillsjön', yta: true, sluten: true, pts: [L(30, 20), L(90, 20), L(90, 70), L(30, 70)], kalla: 'osm' },
    { id: 'way/1', typ: 'sjö', namn: 'Lillsjön', yta: true, sluten: true, inre: true, pts: [L(50, 35), L(60, 35), L(60, 45), L(50, 45)], kalla: 'osm' },
    // samma sjö ur marktäcket (överlappar, blir en yta)
    { typ: 'sjö', namn: '', yta: true, sluten: true, pts: [L(31, 21), L(89, 21), L(89, 69), L(31, 69)], kalla: 'marktäcke' },
    // en stor sjö som går utanför utsnittet (hel ring)
    { id: 'way/2', typ: 'sjö', namn: 'Storsjön', yta: true, sluten: true, pts: [L(150, -50), L(400, -50), L(400, 400), L(150, 400)], kalla: 'osm' },
    // ett vattendrag som linje är ingen yta
    { id: 'way/3', typ: 'vattendrag', namn: 'Ån', yta: false, sluten: false, pts: [L(0, 100), L(140, 100)] },
  ];
  const ytor = A.vattenYtor(r, vatten, vg);
  assert.strictEqual(ytor.length, 2, 'två vattenytor');
  const lill = ytor.find(v => v.namn === 'Lillsjön'), stor = ytor.find(v => v.namn === 'Storsjön');
  assert.ok(lill && stor);
  assert.strictEqual(lill.ringar.length, 2, 'Lillsjön har en ö');
  nara(lill.yta, 60 * 50 - 100, 150, 'Lillsjöns yta');
  nara(lill.niva, 93.4, 0.01, 'nivån ur markmodellen');
  assert.ok(lill.kalla.includes('osm') && lill.kalla.includes('lm'));
  // Storsjön klipps mot utsnittet: x 150–200, hela höjden
  nara(stor.yta, 50 * 150, 200, 'Storsjön klippt mot utsnittet');
  for (const q of stor.ringar[0]) assert.ok(q[0] >= r.xmin + 149 && q[0] <= r.xmax + 1e-6 && q[1] >= r.ymin - 1e-6 && q[1] <= r.ymax + 1e-6);
  // den yttre ringen moturs
  let a = 0; const p = lill.ringar[0]; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  assert.ok(a > 0);
  assert.deepStrictEqual(A.vattenYtor(r, [], vg), []);
  // en strand som är klippt mot Overpass-rutan (inte sluten): vattnet på den plana sidan
  const vg2 = { W, H, s: 1, x0: r.xmin, y1: r.ymax, z: new Float32Array(W * H) };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) vg2.z[j * W + i] = i > 160 ? 92 : 95 + (160 - i) * 0.05 + j * 0.02;
  const kl = A.vattenYtor(r, [{ id: 'relation/9', typ: 'sjö', namn: 'Kustsjön', yta: true, sluten: false, pts: [L(160, -40), L(161, 75), L(160, 190)], kalla: 'osm' }], vg2);
  assert.strictEqual(kl.length, 1, 'den klippta sjön blir en yta');
  nara(kl[0].yta, 40 * 150, 300, 'öster om stranden');
  nara(kl[0].niva, 92, 0.01);
}

// ------------------------------------------------------------------
// Byggnadsmodeller och paketet
// ------------------------------------------------------------------
{
  const R = A.ram({ r, X0: r.xmin, Y0: r.ymin, Z0: 100, vrid: 0 });
  // en låda 10 × 8 × 5 m med två trianglar per sida, hörnen upprepade per triangel
  const lada = (x0, y0, z0) => {
    const h = [[0, 0, 0], [10, 0, 0], [10, 8, 0], [0, 8, 0], [0, 0, 5], [10, 0, 5], [10, 8, 5], [0, 8, 5]].map(([x, y, z]) => [x0 + x, y0 + y, z0 + z]);
    const sidor = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const pos = [], index = [];
    for (const [a, b, c, d] of sidor) for (const tri of [[a, b, c], [a, c, d]]) for (const n of tri) { index.push(pos.length / 3); pos.push(...h[n]); }
    return { pos, index };
  };
  const m = A.modell([lada(r.xmin + 50, r.ymin + 50, 102)], R);
  assert.strictEqual(m.punkter.length, 8, 'gemensamma hörn');
  assert.strictEqual(m.trianglar.length, 12);
  assert.strictEqual(m.ytor.length, 6, 'en yta per sida');
  assert.ok(m.ytor.every(y => y.yttre.length === 4 && !y.hal));
  // en yta med ett hål: en ram av åtta trianglar runt en kvadrat
  const ram8 = { pos: [], index: [] };
  const P8 = [[0, 0], [3, 0], [3, 3], [0, 3], [1, 1], [2, 1], [2, 2], [1, 2]].map(([x, y]) => [r.xmin + x, r.ymin + y, 100]);
  for (const [a, b, c] of [[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]]) for (const k of [a, b, c]) { ram8.index.push(ram8.pos.length / 3); ram8.pos.push(...P8[k]); }
  const m8 = A.modell([ram8], R);
  assert.strictEqual(m8.ytor.length, 1); assert.strictEqual(m8.ytor[0].yttre.length, 4); assert.strictEqual(m8.ytor[0].hal.length, 1);
  assert.deepStrictEqual(m.punkter[0], [50, 50, 2]);

  const bas = U.platspaket({ projekt: 'Prov 1', kommun: 'Vimmerby', epsg: 3010, systemNamn: 'SWEREF 99 16 30', utsnitt: r,
    nollpunkt: { x: r.xmin, y: r.ymin, z: 100 }, rutnat: g, vridning: 0, sannNord: -0.55,
    kurvor: [{ h: 101, lager: 'HOJDKURVA_1M', sluten: false, pts: [[r.xmin + 10, r.ymin + 10], [r.xmin + 60, r.ymin + 12]] }],
    trad: [
      { x: r.xmin + 20, y: r.ymin + 30, zMark: 101.2, hojd: 14, krona: 5, art: 'gran' },
      { x: r.xmin + 140, y: r.ymin + 110, zMark: 103.1, hojd: 9, krona: 6, art: 'lov' },
    ],
    byggnader: [{ id: 'hus1', typ: 'Bostad', fotavtryck: [[r.xmin + 50, r.ymin + 50], [r.xmin + 60, r.ymin + 50], [r.xmin + 60, r.ymin + 58], [r.xmin + 50, r.ymin + 58]], mark: 102, hojd: 5 },
      { id: 'hus2', typ: 'Komplement', fotavtryck: [[r.xmin + 150, r.ymin + 20], [r.xmin + 155, r.ymin + 20], [r.xmin + 155, r.ymin + 25]], mark: null, hojd: null }],
    fastigheter: { granser: [{ typ: 'Fastighetsgräns', osakerhet: 0.3, pts: [[r.xmin, r.ymin + 75], [r.xmax, r.ymin + 75]] }, { typ: 'Fastighetsgräns', osakerhet: 2.5, pts: [[r.xmin + 100, r.ymin], [r.xmin + 100, r.ymin + 75]] }],
      punkter: [{ x: r.xmin + 100, y: r.ymin + 75, typ: 'Gränspunkt', markering: 'Rör i mark', osakerhet: 0.3 }],
      ytor: [{ beteckning: 'Vimmerby Prov 1', etikett: 'Prov 1', typ: 'Fastighet', ringar: [[[r.xmin, r.ymin], [r.xmin + 100, r.ymin], [r.xmin + 100, r.ymin + 75], [r.xmin, r.ymin + 75]]], ankare: [r.xmin + 50, r.ymin + 37], yta: 7500 }] },
    stompunkter: [{ namn: 'SP1', x: r.xmin + 5, y: r.ymin + 5, z: 100.5 }],
    ortofoto: { bild: 'data:image/jpeg;base64,AAAA', x0: r.xmin + 0.125, y1: r.ymax - 0.125, s: 0.25, W: 800, H: 600, ar: 2024 },
  });
  const tal = A.tal({ ram: R, epsg: 3010, zonNamn: 'SWEREF 99 16 30', lat: 57.6663, lon: 15.855, konvergens: -0.55 });
  const tomt = [[[r.xmin + 80, r.ymin + 55], [r.xmin + 120, r.ymin + 55], [r.xmin + 120, r.ymin + 95], [r.xmin + 80, r.ymin + 95]]];
  const L = (x, y) => [r.xmin + x, r.ymin + y];
  const vatten = A.vattenYtor(r, [{ id: 'way/1', typ: 'sjö', namn: 'Lillsjön', yta: true, sluten: true, pts: [L(30, 90), L(70, 90), L(70, 130), L(30, 130)], kalla: 'osm' }], g);
  const p = A.paket(bas, {
    ram: R, tal, tin: A.tin(g, R, { tomt, tak: 5000 }), vatten,
    strandlinje: [{ pts: [L(30, 90), L(70, 90), L(70, 130), L(30, 130)], sluten: true, namn: 'Lillsjön', kalla: 'osm' }],
    byggnadsmodeller: [{ id: 'hus1', namn: 'Bostad', typ: 'Bostad', meshar: [lada(r.xmin + 50, r.ymin + 50, 102)] }],
    ortofoto: { fil: 'ortofoto_lokal.jpg', pixel: 0.25, ar: 2024 },
  });
  assert.ok(!p.terrang.rutnat, 'utan rutnätet');
  assert.ok(!p.ortofoto.bild && p.ortofoto.ar === 2024, 'utan data-URL:en');
  assert.ok(bas.terrang.rutnat && bas.ortofoto.bild, 'platspaketet är orört');
  assert.strictEqual(p.archicad.ortofoto.fil, 'ortofoto_lokal.jpg');
  nara(p.archicad.ortofoto.bredd, 200); nara(p.archicad.ortofoto.hojd, 150);
  assert.strictEqual(p.vatten.length, 1); nara(p.vatten[0].ringar[0][0][0], 30, 1.5);
  assert.strictEqual(p.byggnadsmodeller[0].ytor.length, 6);
  assert.ok(p.terrangTin.punkter.length > 100);
  const text = A.lasMig({ tal, ortofoto: true, version: '0.17.8' });
  assert.ok(/survey point/.test(text) && /rutnätsnord/.test(text) && !/OBS/.test(text));

  const i = process.argv.indexOf('--skriv');
  if (i > 0) {
    const mapp = process.argv[i + 1];
    fs.mkdirSync(mapp, { recursive: true });
    fs.writeFileSync(path.join(mapp, 'plats.json'), JSON.stringify(p));
    // en liten JPEG (8 × 6 px, grå) som ortofoto
    fs.writeFileSync(path.join(mapp, 'ortofoto_lokal.jpg'), Buffer.from(
      '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAGAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64'));
    // ramen med vridning och egen nollpunkt: skriptets Ram ska ge samma koordinater som Archicad.ram
    const Rv = A.ram({ r, X0: r.xmin + 37.5, Y0: r.ymin - 12.25, Z0: 98.5, vrid: 12.5 });
    const tv = A.tal({ ram: Rv, epsg: 3010, lat: 57.66, lon: 15.85 });
    const prov = [[r.xmin, r.ymin], [r.xmax, r.ymax], [r.xmin + 123.4, r.ymin + 56.7]];
    fs.writeFileSync(path.join(mapp, 'kontroll.json'), JSON.stringify({ nollpunkt: { x: Rv.X0, y: Rv.Y0, z: 98.5 }, vridning: 12.5, archicad: tv,
      prov: prov.map(q => ({ zon: q, ac: Rv.tillAc(q[0], q[1]) })) }));
    console.log('Provpaketet skrivet till ' + mapp);
  }
}
console.log('archicad: OK');
