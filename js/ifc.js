// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * IFC4-skrivare för befintliga byggnader (0.8.0): varje byggnad med känd höjd blir en
 * IfcBuildingElementProxy med en extruderad volym från markhöjden upp till takhöjden
 * (platt tak, gårdar som hål), placerad direkt i IfcSite. Egenskaperna (husnummer,
 * ändamål, höjd …) ligger i egenskapsuppsättningen Hojdkurvor_Byggnad.
 *
 * Koordinaterna omvandlas som i DXF-filerna: dx, dy, dz dras av och de lokala filerna
 * vrids runt nollpunkten (Terrang.tillLokal). Samma byggnad får samma GlobalId varje gång
 * (räknat ur projektets id och byggnadens objektidentitet), så att en ny export kan
 * ersätta en gammal i ritprogrammet.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ifc = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TR = () => (typeof Terrang !== 'undefined' ? Terrang : globalThis.Terrang);

  // ------------------------------------------------------------------
  // STEP-format
  // ------------------------------------------------------------------
  /** Tal med decimalpunkt, som STEP kräver ("3." i stället för "3"). */
  function tal(v) {
    const r = Math.round(v * 1000) / 1000, s = String(Object.is(r, -0) ? 0 : r);
    return /[.eE]/.test(s) ? s : s + '.';
  }
  /** Text inom apostrofer; tecken utanför ASCII som \X2\HHHH\X0\. */
  function text(s) {
    if (s == null) return '$';
    let ut = '';
    for (const c of String(s)) {
      const k = c.codePointAt(0);
      if (c === "'") ut += "''";
      else if (c === '\\') ut += '\\\\';
      else if (k >= 0x20 && k <= 0x7e) ut += c;
      else if (k <= 0xffff) ut += '\\X2\\' + k.toString(16).toUpperCase().padStart(4, '0') + '\\X0\\';
      else ut += '\\X4\\' + k.toString(16).toUpperCase().padStart(8, '0') + '\\X0\\';
    }
    return "'" + ut + "'";
  }

  // ------------------------------------------------------------------
  // GlobalId: 128 bitar som 22 tecken (IFC:s egen base64)
  // ------------------------------------------------------------------
  const TECKEN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  /** 128-bitars hash (cyrb128) av en text, som fyra 32-bitarstal. */
  function hash128(s) {
    let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (let i = 0; i < s.length; i++) {
      const k = s.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
  }
  /** GlobalId ur en nyckeltext: samma nyckel ger alltid samma id. */
  function guid(nyckel) {
    const ord = hash128(String(nyckel));
    let bitar = '';
    for (const w of ord) bitar += w.toString(2).padStart(32, '0');
    let ut = TECKEN[parseInt(bitar.slice(0, 2), 2)];
    for (let i = 2; i < 128; i += 6) ut += TECKEN[parseInt(bitar.slice(i, i + 6), 2)];
    return ut;
  }

  // ------------------------------------------------------------------
  // Geometri
  // ------------------------------------------------------------------
  function ytaMedTecken(p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
    return a / 2;
  }
  /** Ring utan upprepade punkter (avrundat till mm), moturs om moturs annars medurs. */
  function stad(ring, moturs) {
    const ut = [];
    for (const p of ring) {
      const q = [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
      const s = ut[ut.length - 1];
      if (!s || s[0] !== q[0] || s[1] !== q[1]) ut.push(q);
    }
    while (ut.length > 1 && ut[0][0] === ut[ut.length - 1][0] && ut[0][1] === ut[ut.length - 1][1]) ut.pop();
    if (ut.length < 3 || Math.abs(ytaMedTecken(ut)) < 0.01) return null;
    if ((ytaMedTecken(ut) > 0) !== moturs) ut.reverse();
    return ut;
  }

  /** Grunden: koordinatsystem, enheter, sammanhang, projekt och plats. e skriver en rad och ger dess nummer. */
  function grund(e, opt, nyckel, beskrivning) {
    const { dz = 0 } = opt;
    const lista3 = v => '(' + v.join(',') + ')';
    const origo = e('IFCCARTESIANPOINT((0.,0.,0.))');
    const zAxel = e('IFCDIRECTION((0.,0.,1.))');
    const xAxel = e('IFCDIRECTION((1.,0.,0.))');
    const wcs = e(`IFCAXIS2PLACEMENT3D(${origo},${zAxel},${xAxel})`);
    const norr = e('IFCDIRECTION((0.,1.))');
    const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${wcs},${norr})`);
    const body = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
    const enheter = e(`IFCUNITASSIGNMENT(${lista3([
      e('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), e('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
      e('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), e('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'),
    ])})`);
    const projekt = e(`IFCPROJECT('${guid(nyckel + ':projekt')}',$,${text(opt.projekt || 'Plats')},${text(beskrivning)},$,$,$,(${ctx}),${enheter})`);
    const platsPl = e(`IFCLOCALPLACEMENT($,${wcs})`);
    const site = e(`IFCSITE('${guid(nyckel + ':site')}',$,${text(opt.projekt || 'Platsen')},${text(opt.lokal
      ? `Lokala koordinater: nollpunkt och Z0 = ${tal(dz)} (RH 2000) enligt info-filen`
      : `${opt.systemNamn || 'SWEREF 99'}, höjder i RH 2000`)},$,${platsPl},$,$,.ELEMENT.,$,$,${tal(opt.lokal ? dz : 0)},$,$)`);
    e(`IFCRELAGGREGATES('${guid(nyckel + ':agg')}',$,$,$,${projekt},(${site}))`);
    return { origo, zAxel, xAxel, wcs, body, site, platsPl };
  }
  function filhuvud(opt, standardNamn) {
    const nu = new Date().toISOString().replace(/\.\d+Z$/, '');
    return [
      'ISO-10303-21;',
      'HEADER;',
      "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
      `FILE_NAME(${text(opt.filnamn || standardNamn)},'${nu}',(''),(''),${text(opt.kalla || 'Höjdkurvor')},${text(opt.kalla || 'Höjdkurvor')},'');`,
      "FILE_SCHEMA(('IFC4'));",
      'ENDSEC;',
      'DATA;',
    ];
  }

  /**
   * Bygger IFC-filen. byggnader: som från Byggnad.hamta + Byggnad.hojder.
   * opt: { dx, dy, dz, projekt, projektId, filnamn, kalla, systemNamn, lokal }
   *   lokal: true för filen relativt nollpunkten (vriden som DXF-filerna), annars SWEREF.
   * Returnerar { text, antal, utanHojd } där utanHojd är antalet byggnader som inte kom med.
   */
  function byggnader(lista, opt = {}) {
    const { dx = 0, dy = 0, dz = 0 } = opt;
    const tr = TR();
    const t = tr && tr.tillLokal ? tr.tillLokal(dx, dy) : ((x, y) => [x - dx, y - dy]);
    const nyckel = (opt.projektId || opt.projekt || 'hojdkurvor') + (opt.lokal ? ':lokal' : ':sweref');
    const rader = [];
    let n = 0;
    const e = s => { n++; rader.push(`#${n}=${s};`); return '#' + n; };
    const lista3 = v => '(' + v.join(',') + ')';

    const { zAxel, wcs, body, site, platsPl } = grund(e, opt, nyckel, `Befintliga byggnader från ${opt.kalla || 'Höjdkurvor'}`);

    // ett gemensamt utseende: ljust grått
    const farg = e("IFCCOLOURRGB($,0.78,0.76,0.72)");
    const skuggning = e(`IFCSURFACESTYLESHADING(${farg},0.)`);
    const stil = e(`IFCSURFACESTYLE('Befintlig byggnad',.BOTH.,(${skuggning}))`);

    const delar = [];
    let utanHojd = 0;
    const sedda = new Map();
    for (const b of lista) {
      if (b.hojd == null || b.mark == null) { utanHojd++; continue; }
      const yttre = stad(b.fotavtryck.map(p => t(p[0], p[1])), true);
      if (!yttre) { utanHojd++; continue; }
      const inre = (b.hal || []).map(h => stad(h.map(p => t(p[0], p[1])), false)).filter(Boolean);
      const polylinje = ring => e(`IFCPOLYLINE(${lista3(ring.concat([ring[0]]).map(p => e(`IFCCARTESIANPOINT((${tal(p[0])},${tal(p[1])}))`)))})`);
      const profil = inre.length
        ? e(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${polylinje(yttre)},${lista3(inre.map(polylinje))})`)
        : e(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${polylinje(yttre)})`);
      const lage = e(`IFCAXIS2PLACEMENT3D(${e(`IFCCARTESIANPOINT((0.,0.,${tal(b.mark - dz)}))`)},$,$)`);
      const volym = e(`IFCEXTRUDEDAREASOLID(${profil},${lage},${zAxel},${tal(b.hojd)})`);
      e(`IFCSTYLEDITEM(${volym},(${stil}),$)`);
      const form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${volym}))`)}))`);
      const pl = e(`IFCLOCALPLACEMENT(${platsPl},${wcs})`);
      // samma objektidentitet två gånger (sällsynt) får löpnummer
      const id = b.id || `${tal(yttre[0][0])},${tal(yttre[0][1])}`;
      const k = (sedda.get(id) || 0) + 1; sedda.set(id, k);
      const gid = guid(`${nyckel}:byggnad:${id}${k > 1 ? ':' + k : ''}`);
      const andamal = (b.andamal || []).join(', ');
      const namn = [b.husnummer ? `Hus ${b.husnummer}` : null, b.namn, b.andamal && b.andamal[0] || b.typ].filter(Boolean).join(' ');
      const proxy = e(`IFCBUILDINGELEMENTPROXY('${gid}',$,${text(namn || 'Befintlig byggnad')},${text(andamal || null)},${text(b.typ || 'Befintlig byggnad')},${pl},${form},${text(b.husnummer || null)},.ELEMENT.)`);
      const eg = [
        ['Objektidentitet', b.id ? `IFCIDENTIFIER(${text(b.id)})` : null],
        ['Objekttyp', b.typ ? `IFCLABEL(${text(b.typ)})` : null],
        ['Andamal', andamal ? `IFCLABEL(${text(andamal)})` : null],
        ['Husnummer', b.husnummer ? `IFCLABEL(${text(b.husnummer)})` : null],
        ['Byggnadsnamn', b.namn ? `IFCLABEL(${text(b.namn)})` : null],
        ['Huvudbyggnad', `IFCBOOLEAN(${b.huvud ? '.T.' : '.F.'})`],
        ['Markhojd_RH2000', `IFCLENGTHMEASURE(${tal(b.mark)})`],
        ['Hojd_over_mark', `IFCPOSITIVELENGTHMEASURE(${tal(b.hojd)})`],
        ['Tak', `IFCLABEL(${text('Förenklat till platt')})`],
        ['Kalla', `IFCLABEL(${text('Byggnad Nedladdning, vektor © Lantmäteriet (CC BY 4.0); höjd ur laserdata')})`],
      ].filter(([, v]) => v).map(([namn2, v]) => e(`IFCPROPERTYSINGLEVALUE(${text(namn2)},$,${v},$)`));
      const pset = e(`IFCPROPERTYSET('${guid(gid + ':pset')}',$,'Hojdkurvor_Byggnad',$,${lista3(eg)})`);
      e(`IFCRELDEFINESBYPROPERTIES('${guid(gid + ':relpset')}',$,$,$,(${proxy}),${pset})`);
      delar.push(proxy);
    }
    if (delar.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(nyckel + ':innehall')}',$,$,$,${lista3(delar)},${site})`);

    const huvud = filhuvud(opt, 'byggnader.ifc');
    return { text: huvud.concat(rader, ['ENDSEC;', 'END-ISO-10303-21;']).join('\r\n') + '\r\n', antal: delar.length, utanHojd };
  }

  /** Arten i text för egenskaperna. */
  const ARTNAMN = { lov: 'Lövträd', bjork: 'Björk', gran: 'Gran', tall: 'Tall' };
  /**
   * Träd (0.17.3, ED steg 1): ett IfcGeographicElement per träd med ursprunget i stammen vid marken, en stam (cylinder)
   * och en krona (facetterad: rund för lövträd, platt för tall, kon för gran), och egenskaperna Hojdkurvor_Trad.
   * trad: [{ x, y, zMark, hojd, krona, art }]. opt som för byggnader, och laserDatum. Samma träd får samma id
   * (läget avrundat till decimeter).
   */
  function trad(lista, opt = {}) {
    const { dx = 0, dy = 0, dz = 0 } = opt;
    const tr = TR();
    const t = tr && tr.tillLokal ? tr.tillLokal(dx, dy) : ((x, y) => [x - dx, y - dy]);
    const nyckel = (opt.projektId || opt.projekt || 'hojdkurvor') + (opt.lokal ? ':lokal' : ':sweref') + ':trad';
    const rader = [];
    let n = 0;
    const e = s => { n++; rader.push(`#${n}=${s};`); return '#' + n; };
    const lista3 = v => '(' + v.join(',') + ')';
    const { zAxel, wcs, body, site, platsPl } = grund(e, opt, nyckel, `Träd från ${opt.kalla || 'Höjdkurvor'}`);
    const stil = (namn, r, g, b) => e(`IFCSURFACESTYLE(${text(namn)},.BOTH.,(${e(`IFCSURFACESTYLESHADING(${e(`IFCCOLOURRGB($,${r},${g},${b})`)},0.)`)}))`);
    const stamStil = stil('Stam', 0.42, 0.33, 0.25), kronStil = stil('Krona', 0.36, 0.52, 0.3);
    const T3 = typeof Trad3D !== 'undefined' ? Trad3D : (typeof globalThis !== 'undefined' ? globalThis.Trad3D : null);
    const artFor = q => (T3 && T3.art ? T3.art(q) : (q.art === 'gran' || q.art === 'tall' ? q.art : 'lov'));
    const pkt = (x, y, z) => e(`IFCCARTESIANPOINT((${tal(x)},${tal(y)},${tal(z)}))`);
    /** Facetterad yta ur ringar av punkter (nedifrån och upp) och en topp och en botten (eller null). */
    function brep(ringar, botten, topp) {
      const P = ringar.map(r => r.map(([x, y, z]) => pkt(x, y, z)));
      const B = botten && pkt(...botten), T = topp && pkt(...topp);
      const ytor = [], m = ringar[0].length;
      const yta = idx => ytor.push(e(`IFCFACE((${e(`IFCFACEOUTERBOUND(${e(`IFCPOLYLOOP(${lista3(idx)})`)},.T.)`)}))`));
      for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < m; i++) { const k = (i + 1) % m; yta([P[j][i], P[j][k], P[j + 1][k], P[j + 1][i]]); }
      for (let i = 0; i < m; i++) { const k = (i + 1) % m; if (B) yta([B, P[0][k], P[0][i]]); if (T) yta([P[P.length - 1][i], P[P.length - 1][k], T]); }
      return e(`IFCFACETEDBREP(${e(`IFCCLOSEDSHELL(${lista3(ytor)})`)})`);
    }
    const M = 10;
    const ring = (rx, z) => Array.from({ length: M }, (_, i) => { const a = i / M * 2 * Math.PI; return [rx * Math.cos(a), rx * Math.sin(a), z]; });
    /** Kronan i trädets egna koordinater (stammen vid marken i origo): [ringar, botten, topp] och stammens höjd. */
    function krona(q) {
      const h = Math.max(1, q.hojd), r = Math.max(0.3, q.krona / 2), a = artFor(q);
      if (a === 'gran') { const b = h * 0.1; return { stam: b, form: [[ring(r, b)], [0, 0, b], [0, 0, h]] }; }
      const [mitt, ry] = a === 'tall' ? [h * 0.81, h * 0.19] : [h * 0.64, h * 0.36];
      const ringar = [-0.75, -0.35, 0, 0.35, 0.75].map(s => ring(r * Math.sqrt(1 - s * s), mitt + ry * s));
      return { stam: mitt - ry, form: [ringar, [0, 0, mitt - ry], [0, 0, mitt + ry]] };
    }
    const delar = [];
    const sedda = new Map();
    const T3art = q => ARTNAMN[q.art] || ARTNAMN[artFor(q)] + ' (gissad)';
    for (const q of lista) {
      if (!(q.zMark === q.zMark) || q.zMark == null || !(q.hojd > 0)) continue;
      const [lx, ly] = t(q.x, q.y);
      const k = krona(q);
      const stamR = Math.min(0.4, Math.max(0.08, q.krona * 0.025));
      const stam = e(`IFCEXTRUDEDAREASOLID(${e(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${tal(stamR)})`)},${wcs},${zAxel},${tal(Math.max(0.2, k.stam))})`);
      e(`IFCSTYLEDITEM(${stam},(${stamStil}),$)`);
      const kr = brep(...k.form);
      e(`IFCSTYLEDITEM(${kr},(${kronStil}),$)`);
      const form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SolidModel',(${stam},${kr}))`)}))`);
      const lage = e(`IFCAXIS2PLACEMENT3D(${pkt(lx, ly, q.zMark - dz)},$,$)`);
      const pl = e(`IFCLOCALPLACEMENT(${platsPl},${lage})`);
      const id = `${Math.round(q.x * 10)},${Math.round(q.y * 10)}`;
      const nr = (sedda.get(id) || 0) + 1; sedda.set(id, nr);
      const gid = guid(`${nyckel}:${id}${nr > 1 ? ':' + nr : ''}`);
      const art = T3art(q);
      const objekt = e(`IFCGEOGRAPHICELEMENT('${gid}',$,${text(`Träd ${Math.round(q.hojd)} m`)},${text(art)},${text('Träd')},${pl},${form},$,.USERDEFINED.)`);
      const eg = [
        ['Art', `IFCLABEL(${text(art)})`],
        ['Hojd', `IFCPOSITIVELENGTHMEASURE(${tal(q.hojd)})`],
        ['Kronbredd', `IFCPOSITIVELENGTHMEASURE(${tal(Math.max(0.01, q.krona))})`],
        ['Markhojd_RH2000', `IFCLENGTHMEASURE(${tal(q.zMark)})`],
        ['Topphojd_RH2000', `IFCLENGTHMEASURE(${tal(q.zMark + q.hojd)})`],
        ['Egen', `IFCBOOLEAN(${q.ny || q.andrat ? '.T.' : '.F.'})`],
        ['Kalla', `IFCLABEL(${text(q.ny ? 'Eget träd, ritat i Höjdkurvor' : `Laserdata skog${opt.laserDatum ? ' ' + opt.laserDatum : ''} © Lantmäteriet (CC BY 4.0)`)})`],
      ].map(([namn2, v]) => e(`IFCPROPERTYSINGLEVALUE(${text(namn2)},$,${v},$)`));
      const pset = e(`IFCPROPERTYSET('${guid(gid + ':pset')}',$,'Hojdkurvor_Trad',$,${lista3(eg)})`);
      e(`IFCRELDEFINESBYPROPERTIES('${guid(gid + ':relpset')}',$,$,$,(${objekt}),${pset})`);
      delar.push(objekt);
    }
    if (delar.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(nyckel + ':innehall')}',$,$,$,${lista3(delar)},${site})`);
    const huvud = filhuvud(opt, 'trad.ifc');
    return { text: huvud.concat(rader, ['ENDSEC;', 'END-ISO-10303-21;']).join('\r\n') + '\r\n', antal: delar.length };
  }

  return { byggnader, trad, guid, text, tal };
}));
