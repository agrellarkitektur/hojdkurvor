// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Urvalet och borttagningen av attribut, på servern innan något skickas till webbläsaren.
 *
 * Fastighetsindelning (JM, JN, JO): hela utsnittet (beslut LM2026/195389), eller, när inställningen
 * PU_FASTIGHET_BUFFERT är över 0, den valda fastigheten med så många meter runt om. Gränserna, gränspunkterna och
 * ytorna klipps mot området (fastigheten förstorad med bufferten, snittat med utsnittet). Det enda
 * som följer med av attributen är fastighetsbeteckningen (med kommunens namn, som hör till den) och, för
 * gränserna, gränstypen och lägesosäkerheten (ägarens besked 21 december).
 * Ingen lista över fastigheter och inga ytor per fastighet (JO).
 *
 * Byggnad (JQ): bara fotavtryckets geometri (yttre ring och hål). Inga attribut, ingen objektidentitet.
 *
 * Marktäcke är öppna data: ytorna klipps mot utsnittet som i appen, och klassen följer med.
 *
 * Ytkontrollen (JR, JT, och samma tak för fastighetsgränserna): utsnittet räknas om till SWEREF 99 TM
 * och får vara högst `maxYta` m².
 */
'use strict';
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const ClipperLib = require('clipper-lib');
const { Terrang, Kommunfil, Marktacke } = require('./moduler.js');
const Fastighet = require(path.join(__dirname, '..', 'js/fastighet.js'));
const Byggnad = require(path.join(__dirname, '..', 'js/byggnad.js'));

const ARYTA = t => /^registerenhetsomradesyta$|^registerenhet_yta$/i.test(t);
const ARGRANS = t => /^registerenhetsomradesgrans$|^fastighetsgrans$/i.test(t);
const ARPUNKT = t => /^granspunkt$/i.test(t);
/** Fälten som läses för att bilda beteckningen och välja fastigheten. Inget av dem skickas vidare. */
const FAST_FALT = ['registerenhetsreferens', 'kommunnamn', 'trakt', 'block', 'blockenhet', 'enhet', 'etikett'];
/**
 * Gränsernas typ och lägesosäkerhet följer med (ägarens besked 21 december: att redovisa gränser
 * innefattar vilken sorts gräns det är och om den är osäker). Inget annat om gränserna.
 */
const GRANS_FALT = ['objekttyp', 'detaljtyp', 'lagesosakerhetplan', 'xyfel'];

class Fel extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

const titel = s => String(s || '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// ------------------------------------------------------------------
// Utsnittet
// ------------------------------------------------------------------
/** Kontrollerar zonen och utsnittet. Returnerar { r, epsg, tmYta }. */
function utsnitt(q, maxYta) {
  const epsg = Number(q.epsg);
  if (!Terrang.ZONER.some(z => z.epsg === epsg)) throw new Fel(400, 'Okänt koordinatsystem.');
  const r = { xmin: Number(q.xmin), ymin: Number(q.ymin), xmax: Number(q.xmax), ymax: Number(q.ymax) };
  if (![r.xmin, r.ymin, r.xmax, r.ymax].every(Number.isFinite) || r.xmax <= r.xmin || r.ymax <= r.ymin)
    throw new Fel(400, 'Ogiltigt utsnitt.');
  const tm = Terrang.kantlinje(r, 16).map(epsg === 3006 ? (p => p) : Terrang.omvandlare(epsg, 3006).forward);
  let a = 0;
  for (let i = 0; i < tm.length; i++) { const p = tm[i], n = tm[(i + 1) % tm.length]; a += p[0] * n[1] - n[0] * p[1]; }
  const tmYta = Math.abs(a / 2);
  if (!(tmYta <= maxYta)) throw new Fel(413, `Utsnittet är ${(tmYta / 1e6).toFixed(2).replace('.', ',')} km². Högst ${(maxYta / 1e6).toLocaleString('sv-SE')} km² per hämtning.`);
  // ett utsnitt i Sverige: en grov kontroll av läget i TM
  if (!tm.every(([e, n]) => e > 150000 && e < 1050000 && n > 6100000 && n < 7700000)) throw new Fel(400, 'Utsnittet ligger utanför Sverige.');
  return { r, epsg, tmYta };
}

function kommuner(q, max) {
  const k = String(q.kommuner || q.kommun || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!k.length || k.length > max || !k.every(x => /^\d{4}$/.test(x))) throw new Fel(400, 'Ogiltiga kommuner.');
  return [...new Set(k)];
}

// ------------------------------------------------------------------
// Läsning ur GeoPackage på disken (node:sqlite, utan att läsa in hela filen)
// ------------------------------------------------------------------
/** Läser objekten kring utsnittet ur filerna och räknar om dem till zonen. Som Kommunfil.lasUtsnitt. */
function lasObjekt(filer, r, epsg, opt) {
  const tillZon = epsg === 3006 ? (pt => pt) : Terrang.omvandlare(3006, epsg).forward;
  const tmBox = Kommunfil.tmRuta(r, epsg, opt.marginal == null ? 1 : opt.marginal);
  const objekt = []; let tabeller = [];
  for (const fil of filer) {
    const d = new DatabaseSync(fil, { readOnly: true });
    try {
      const fraga = (sql, p) => d.prepare(sql).all(...(p || []));
      const res = Kommunfil.lasDatabas(fraga, tmBox, { tabell: opt.tabell, falt: opt.falt });
      tabeller = tabeller.concat(res.tabeller);
      for (const o of res.objekt) objekt.push(Object.assign(o, { ringar: o.ringar.map(ring => ring.map(pt => tillZon(pt))) }));
    } finally { d.close(); }
  }
  return { objekt, tabeller };
}

// ------------------------------------------------------------------
// Polygonklippning (Clipper) i lokala millimeter kring en nollpunkt
// ------------------------------------------------------------------
const SKALA = 1000;
function lokal(o) {
  const till = p => ({ X: Math.round((p[0] - o[0]) * SKALA), Y: Math.round((p[1] - o[1]) * SKALA) });
  const fran = p => [p.X / SKALA + o[0], p.Y / SKALA + o[1]];
  return { till: ring => ring.map(till), fran: ring => ring.map(fran) };
}
function rektangel(r) { return [[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]]; }

/** Området där fastighetsdata får lämnas ut: (fastighetens ytor + buffert) ∩ utsnittet, som Clipper-ytor. */
function omrade(valdaRingar, r, buffert, L) {
  const C = ClipperLib;
  const rekt = [L.till(rektangel(r))];
  if (!(buffert > 0)) return rekt;
  // fastighetens områden som en sammanslagen yta (yttre ringar och hål med regeln jämn/udda per objekt)
  const forenad = new C.Paths();
  const c0 = new C.Clipper();
  for (const ringar of valdaRingar) c0.AddPaths(ringar.map(L.till), C.PolyType.ptSubject, true);
  c0.Execute(C.ClipType.ctUnion, forenad, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd);
  // runda hörn; bågarna ritas med hörn på den riktiga bågen, så att området aldrig blir större än bufferten
  const co = new C.ClipperOffset(2, 0.02 * SKALA);
  co.AddPaths(forenad, C.JoinType.jtRound, C.EndType.etClosedPolygon);
  const stor = new C.Paths();
  co.Execute(stor, buffert * SKALA);
  const ut = new C.Paths();
  const c1 = new C.Clipper();
  c1.AddPaths(stor, C.PolyType.ptSubject, true);
  c1.AddPaths(rekt, C.PolyType.ptClip, true);
  c1.Execute(C.ClipType.ctIntersection, ut, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return ut;
}

function klippYta(ringar, omr, L) {
  const C = ClipperLib, c = new C.Clipper(), tree = new C.PolyTree();
  c.AddPaths(ringar.map(L.till), C.PolyType.ptSubject, true);
  c.AddPaths(omr, C.PolyType.ptClip, true);
  c.Execute(C.ClipType.ctIntersection, tree, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftNonZero);
  // en yta per yttre ring, med sina hål
  const ut = [];
  const besok = nod => {
    for (const barn of nod.Childs()) {
      if (barn.IsHole()) continue;
      ut.push([L.fran(barn.Contour()), ...barn.Childs().filter(h => h.IsHole()).map(h => L.fran(h.Contour()))]);
      for (const h of barn.Childs()) besok(h);
    }
  };
  besok(tree);
  return ut;
}

function klippLinje(pts, omr, L) {
  const C = ClipperLib, c = new C.Clipper(), tree = new C.PolyTree();
  c.AddPath(L.till(pts), C.PolyType.ptSubject, false);
  c.AddPaths(omr, C.PolyType.ptClip, true);
  c.Execute(C.ClipType.ctIntersection, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return C.Clipper.OpenPathsFromPolyTree(tree).filter(p => p.length >= 2).map(L.fran);
}

function inneI(omr, p, L) {
  const q = L.till([p])[0];
  let n = 0;
  for (const ring of omr) if (ClipperLib.Clipper.PointInPolygon(q, ring) !== 0) n++;
  return n % 2 === 1;
}

function area(ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) { const q = ring[(i + 1) % ring.length]; a += ring[i][0] * q[1] - q[0] * ring[i][1]; }
  return Math.abs(a / 2);
}
const avrunda = p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

// ------------------------------------------------------------------
// Fastighetsindelning
// ------------------------------------------------------------------
function fastighetsObjekt(filer, r, epsg, marginal) {
  const tabell = t => ARYTA(t) || ARGRANS(t) || ARPUNKT(t);
  // ytorna med de fält som bildar beteckningen, gränserna med typ och lägesosäkerhet, punkterna bara läget
  const res = lasObjekt(filer, r, epsg, { tabell, falt: FAST_FALT.concat(GRANS_FALT), marginal });
  if (!res.tabeller.some(t => ARYTA(t.namn) || ARGRANS(t.namn))) throw new Fel(502, 'Hittade inga fastighetsgränser i Lantmäteriets fil.');
  return res.objekt;
}

/** Ytorna med beteckning och nyckel (nyckeln lämnar aldrig servern). */
function ytorMedBeteckning(objekt) {
  return objekt.filter(o => o.typ === 'yta' && ARYTA(o.tabell)).map(o => {
    const a = o.attr || {};
    const bet = Fastighet.beteckning(a);
    return { ringar: o.ringar, beteckning: bet, kommun: titel(a.kommunnamn), nyckel: String(a.registerenhetsreferens || `${a.kommunnamn}|${bet}`) };
  });
}

/** Fastigheterna vid punkten (största först): bara beteckning och kommun. */
function fastighetVid(objekt, x, y) {
  const ytor = ytorMedBeteckning(objekt).filter(y0 => Fastighet.iYta(y0.ringar, x, y)).sort((a, b) => area(b.ringar[0]) - area(a.ringar[0]));
  const sedda = new Set(), ut = [];
  for (const y0 of ytor) if (!sedda.has(y0.nyckel)) { sedda.add(y0.nyckel); ut.push({ beteckning: y0.beteckning, kommun: y0.kommun }); }
  return ut;
}

/**
 * Fastighetsindelningen inom urvalet. punkt = [x, y] i zonen, i den valda fastigheten (krävs när buffert > 0).
 * Returnerar { ytor: [{beteckning, etikett, kommun, ringar, ankare, yta, vald}], granser: [{pts}], punkter: [{x, y}], urval }.
 */
function fastighetUrval(objekt, r, punkt, buffert) {
  const ytor = ytorMedBeteckning(objekt);
  let vald = null, valda = [];
  if (buffert > 0) {
    if (!punkt) throw new Fel(400, 'Välj en fastighet.');
    const traff = ytor.filter(y0 => Fastighet.iYta(y0.ringar, punkt[0], punkt[1])).sort((a, b) => area(b.ringar[0]) - area(a.ringar[0]));
    if (!traff.length) throw new Fel(404, 'Ingen fastighet vid den valda punkten.');
    vald = traff[0];
    valda = ytor.filter(y0 => y0.nyckel === vald.nyckel).map(y0 => y0.ringar);
  }
  const o = punkt || [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2];
  const L = lokal([Math.round(o[0]), Math.round(o[1])]);
  const omr = omrade(valda, r, buffert, L);
  const ut = { ytor: [], granser: [], punkter: [], urval: { buffert, vald: vald ? vald.beteckning : null, kommun: vald ? vald.kommun : null } };
  if (!omr.length) return ut;
  for (const y0 of ytor) {
    for (const ringar of klippYta(y0.ringar, omr, L)) {
      const a = area(ringar[0]) - ringar.slice(1).reduce((s, h) => s + area(h), 0);
      if (a < 0.5) continue;
      const rr = ringar.map(ring => ring.map(avrunda));
      ut.ytor.push({ beteckning: y0.beteckning, etikett: y0.beteckning.split(' ').pop(), kommun: y0.kommun, ringar: rr,
        ankare: Fastighet.ankare(rr), yta: Math.round(a), vald: !!vald && y0.nyckel === vald.nyckel });
    }
  }
  for (const g of objekt.filter(o2 => o2.typ === 'linje' && ARGRANS(o2.tabell))) {
    const a = g.attr || {};
    const fel = Number(a.lagesosakerhetplan != null ? a.lagesosakerhetplan : a.xyfel);
    const typ = String(a.objekttyp || a.detaljtyp || 'fastighetsgräns');
    for (const pts of klippLinje(g.ringar[0], omr, L))
      ut.granser.push({ typ, osakerhet: isFinite(fel) && fel > 0 ? fel : null, pts: pts.map(avrunda) });
  }
  for (const p of objekt.filter(o2 => o2.typ === 'punkt' && ARPUNKT(o2.tabell))) {
    const q = p.ringar[0][0];
    if (inneI(omr, q, L)) ut.punkter.push({ x: avrunda(q)[0], y: avrunda(q)[1] });
  }
  return ut;
}

// ------------------------------------------------------------------
// Byggnad
// ------------------------------------------------------------------
/** Fotavtrycken som berör utsnittet, utan attribut (JQ). */
function byggnadUrval(filer, r, epsg) {
  const arYta = t => /byggnad/i.test(t) && !/punkt|linje|anlaggning|anläggning/i.test(t);
  // objektidentiteten läses bara för att ta bort dubbletter mellan två kommunfiler och skickas inte vidare
  const res = lasObjekt(filer, r, epsg, { tabell: arYta, falt: ['objektidentitet'], marginal: 2 });
  if (!res.objekt.length && !res.tabeller.some(t => arYta(t.namn))) throw new Fel(502, 'Hittade inget byggnadsskikt i Lantmäteriets fil.');
  return Byggnad.franObjekt(res.objekt, r).map(b => ({ fotavtryck: b.fotavtryck.map(avrunda), hal: b.hal.map(h => h.map(avrunda)) }));
}

// ------------------------------------------------------------------
// Marktäcke (öppna data)
// ------------------------------------------------------------------
/** Som Marktacke.hamtaUtsnitt i appen: { ytor, linjer, klasser, vatten }, med koordinaterna i millimeter. */
function marktackeUrval(filer, r, epsg, vattenMarginal) {
  const { objekt } = lasObjekt(filer, r, epsg, { marginal: vattenMarginal || 1 });
  const m = Marktacke.franObjekt(objekt, r, vattenMarginal);
  return {
    ytor: m.ytor.map(y => ({ klass: y.klass, ringar: y.ringar.map(ring => ring.map(avrunda)) })),
    linjer: m.linjer.map(l => ({ klass: l.klass, pts: l.pts.map(avrunda) })),
    klasser: m.klasser,
    vatten: m.vatten.map(v => Object.assign({}, v, { pts: v.pts.map(avrunda) })),
  };
}

module.exports = { utsnitt, kommuner, lasObjekt, fastighetsObjekt, fastighetVid, fastighetUrval, byggnadUrval, marktackeUrval, Fel, FAST_FALT };
