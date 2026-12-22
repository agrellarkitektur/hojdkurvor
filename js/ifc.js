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
    const meter = e('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    // IfcMapConversion (0.17.6): filen bär sin placering i SWEREF 99 och RH 2000, också den lokala (nollpunkten
    // som östvärde, nordvärde och höjd, och vridningen som riktningen för filens x-axel)
    if (opt.epsg) {
      const axel = x => { const t = (Math.abs(x) < 1e-12 ? 0 : x).toFixed(9).replace(/0+$/, ''); return /\.$/.test(t) ? t : t.includes('.') ? t : t + '.'; };
      const crs = e(`IFCPROJECTEDCRS(${text('EPSG:' + opt.epsg)},${text(opt.systemNamn || 'SWEREF 99')},'SWEREF99',${text('RH2000 (EPSG:5613)')},$,$,${meter})`);
      const lok = !!opt.lokal && (opt.dx || opt.dy);
      const tr = TR(), v = lok && tr && tr.lokal ? (tr.lokal.vrid || 0) * Math.PI / 180 : 0;
      e(`IFCMAPCONVERSION(${ctx},${crs},${tal(lok ? opt.dx : 0)},${tal(lok ? opt.dy : 0)},${tal(opt.lokal ? dz : 0)},${axel(Math.cos(v))},${axel(Math.sin(v))},1.)`);
    }
    const enheter = e(`IFCUNITASSIGNMENT(${lista3([
      meter, e('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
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

  /** Ny fil: raderna, skrivaren e och grunden. nyckel ger GlobalId för projektet och platsen. */
  function nyFil(opt, nyckel, beskrivning) {
    const rader = [];
    let n = 0;
    const e = s => { n++; rader.push(`#${n}=${s};`); return '#' + n; };
    // opt.markning (0.17.10, JI): upplysningen om Lantmäteriets uppgifter i projektets beskrivning
    const g = grund(e, opt, nyckel, opt.markning ? `${beskrivning}. ${opt.markning}` : beskrivning);
    return { rader, e, g };
  }
  function slutfor(f, opt, standardNamn, delar, nyckel) {
    if (delar.length) f.e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(nyckel + ':innehall')}',$,$,$,(${delar.join(',')}),${f.g.site})`);
    return filhuvud(opt, standardNamn).concat(f.rader, ['ENDSEC;', 'END-ISO-10303-21;']).join('\r\n') + '\r\n';
  }
  const omvandling = opt => {
    const { dx = 0, dy = 0 } = opt, tr = TR();
    return tr && tr.tillLokal ? tr.tillLokal(dx, dy) : ((x, y) => [x - dx, y - dy]);
  };
  const basNyckel = opt => (opt.projektId || opt.projekt || 'hojdkurvor') + (opt.lokal ? ':lokal' : ':sweref');

  /**
   * Bygger IFC-filen. byggnader: som från Byggnad.hamta + Byggnad.hojder.
   * opt: { dx, dy, dz, projekt, projektId, filnamn, kalla, systemNamn, lokal, ersatta }
   *   ersatta: kroppar som ersätter hus (0.17.5), skrivs som i skissen men i den här filen.
   *   lokal: true för filen relativt nollpunkten (vriden som DXF-filerna), annars SWEREF.
   * Returnerar { text, antal, utanHojd } där utanHojd är antalet byggnader som inte kom med.
   */
  function byggnader(lista, opt = {}) {
    const nyckel = basNyckel(opt);
    const f = nyFil(opt, nyckel, `Befintliga byggnader från ${opt.kalla || 'Höjdkurvor'}`);
    const r = delByggnader(f, lista, opt);
    // ersatta hus (0.17.5, ägarens synpunkt): kropparna som ersätter Lantmäteriets hus hör till de befintliga
    // byggnaderna, med samma form och id som i skissens fil förut och i den samlade filen
    const ers = opt.ersatta && opt.ersatta.length ? delSkiss(f, opt.ersatta, opt) : [];
    return { text: slutfor(f, opt, 'byggnader.ifc', r.delar.concat(ers), nyckel), antal: r.delar.length + ers.length, ersatta: ers.length ? new Set(opt.ersatta.flatMap((v, i) => (v.kalla ? String(v.kalla).split(',') : ['utan ' + i]))).size : 0, utanHojd: r.utanHojd };
  }
  /** Byggnaderna i en fil f (nyFil). Ger { delar, utanHojd }. */
  function delByggnader(f, lista, opt) {
    const { dz = 0 } = opt, e = f.e, { zAxel, wcs, body, platsPl } = f.g;
    const t = omvandling(opt), nyckel = basNyckel(opt);
    const lista3 = v => '(' + v.join(',') + ')';

    // ett gemensamt utseende: ljust grått
    const farg = e("IFCCOLOURRGB($,0.78,0.76,0.72)");
    const skuggning = e(`IFCSURFACESTYLESHADING(${farg},0.)`);
    const stil = e(`IFCSURFACESTYLE('Befintlig byggnad',.BOTH.,(${skuggning}))`);

    const delar = [];
    let utanHojd = 0;
    const sedda = new Map();
    for (const b of lista || []) {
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
    return { delar, utanHojd };
  }

  /** Arten i text för egenskaperna. */
  const ARTNAMN = { lov: 'Lövträd', bjork: 'Björk', gran: 'Gran', tall: 'Tall' };
  /**
   * Träd (0.17.3, ED steg 1): ett IfcGeographicElement per träd med ursprunget i stammen vid marken och egenskaperna
   * Hojdkurvor_Trad. Formen är 3D-vyns detaljerade modell (0.17.4, GV); utan Trad3D (eller med opt.modeller = false)
   * en stam (cylinder) och en krona (facetterad: rund för lövträd, platt för tall, kon för gran).
   * trad: [{ x, y, zMark, hojd, krona, art }]. opt som för byggnader, och laserDatum. Samma träd får samma id
   * (läget avrundat till decimeter).
   */
  function trad(lista, opt = {}) {
    const nyckel = basNyckel(opt) + ':trad';
    const f = nyFil(opt, nyckel, `Träd från ${opt.kalla || 'Höjdkurvor'}`);
    const delar = delTrad(f, lista, opt);
    return { text: slutfor(f, opt, 'trad.ifc', delar, nyckel), antal: delar.length };
  }
  /** Träden i en fil f (nyFil). Ger delarna. */
  function delTrad(f, lista, opt) {
    const { dz = 0 } = opt, e = f.e, { zAxel, wcs, body, platsPl } = f.g;
    const t = omvandling(opt);
    const nyckel = basNyckel(opt) + ':trad';
    const lista3 = v => '(' + v.join(',') + ')';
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
    const vitStil = stil('Stam, björk', 0.86, 0.85, 0.8);
    /**
     * 3D-vyns detaljerade modell (0.17.4, GV): Trad3D.modell skalad till kronan och höjden och vriden som i 3D-vyn,
     * som trianglar (IfcTriangulatedFaceSet) i tre delar efter färgen: stam, björkstam och krona. null utan Trad3D.
     */
    function detaljerad(q) {
      if (!T3 || !T3.modell || !T3.typ || opt.modeller === false) return null;
      const tq = { x: q.x, y: q.y, hojd: q.hojd, krona: q.krona, art: q.art };
      const m = T3.modell(T3.typ(tq), 'detaljerad'), va = T3.variation(tq);
      if (!m || !m.pos || !m.pos.length) return null;
      const cv = Math.cos(va.vrid), sv = Math.sin(va.vrid), kr = Math.max(1, q.krona), hh = Math.max(1, q.hojd);
      const grupper = { stam: { p: [], k: new Map(), i: [] }, vit: { p: [], k: new Map(), i: [] }, krona: { p: [], k: new Map(), i: [] } };
      const slag = f => (f[1] > f[0] * 1.12 && f[1] > f[2] * 1.12 ? 'krona' : f[0] > 0.7 && f[1] > 0.7 ? 'vit' : 'stam');
      for (let i = 0; i < m.pos.length; i += 9) {
        const g = grupper[slag([m.farg[i], m.farg[i + 1], m.farg[i + 2]])], tri = [];
        for (let j = 0; j < 3; j++) {
          const x = m.pos[i + j * 3] * kr, y = m.pos[i + j * 3 + 1] * hh, z = m.pos[i + j * 3 + 2] * kr;
          // 3D-vyns y uppåt och z söderut blir IFC:s z uppåt och y norrut
          const p = [x * cv + z * sv, x * sv - z * cv, y].map(c => Math.round(c * 1000) / 1000);
          const nk = p.join(',');
          let ix = g.k.get(nk);
          if (ix == null) { g.p.push(p); ix = g.p.length; g.k.set(nk, ix); }
          tri.push(ix);
        }
        if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2]) g.i.push(tri);
      }
      const ut = [];
      for (const [namn, g] of Object.entries(grupper)) {
        if (!g.i.length) continue;
        const pl = e(`IFCCARTESIANPOINTLIST3D((${g.p.map(p => `(${tal(p[0])},${tal(p[1])},${tal(p[2])})`).join(',')}),$)`);
        const fs = e(`IFCTRIANGULATEDFACESET(${pl},$,$,(${g.i.map(t3 => `(${t3.join(',')})`).join(',')}),$)`);
        e(`IFCSTYLEDITEM(${fs},(${namn === 'krona' ? kronStil : namn === 'vit' ? vitStil : stamStil}),$)`);
        ut.push(fs);
      }
      return ut.length ? ut : null;
    }
    const delar = [];
    const sedda = new Map();
    const T3art = q => ARTNAMN[q.art] || ARTNAMN[artFor(q)] + ' (gissad)';
    for (const q of lista || []) {
      if (!(q.zMark === q.zMark) || q.zMark == null || !(q.hojd > 0)) continue;
      const [lx, ly] = t(q.x, q.y);
      let form;
      const det = detaljerad(q);
      if (det) form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${det.join(',')}))`)}))`);
      else {
        const k = krona(q);
        const stamR = Math.min(0.4, Math.max(0.08, q.krona * 0.025));
        const stam = e(`IFCEXTRUDEDAREASOLID(${e(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,${tal(stamR)})`)},${wcs},${zAxel},${tal(Math.max(0.2, k.stam))})`);
        e(`IFCSTYLEDITEM(${stam},(${stamStil}),$)`);
        const kr = brep(...k.form);
        e(`IFCSTYLEDITEM(${kr},(${kronStil}),$)`);
        form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','SolidModel',(${stam},${kr}))`)}))`);
      }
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
    return delar;
  }

  /** Status och slag i text för egenskaperna. */
  const STATUSNAMN = { ny: 'Ny', tillbyggnad: 'Tillbyggnad', befintlig: 'Befintlig', rivs: 'Rivs' };
  const V3 = () => (typeof Volym3D !== 'undefined' ? Volym3D : (typeof globalThis !== 'undefined' ? globalThis.Volym3D : null));
  /**
   * Skissens kroppar (0.17.4): ett IfcBuildingElementProxy per kropp med samma form som i 3D-vyn (Volym3D.harledd,
   * trianglar), placerad vid golvet, med status, roll, golv och höjd i egenskaperna Hojdkurvor_Skiss. Det som rivs är
   * inte med. volymer: projektets kroppar. opt som för byggnader.
   */
  function skiss(volymer, opt = {}) {
    const nyckel = basNyckel(opt) + ':skiss';
    const f = nyFil(opt, nyckel, `Skiss från ${opt.kalla || 'Höjdkurvor'}`);
    const delar = delSkiss(f, volymer, opt);
    return { text: slutfor(f, opt, 'skiss.ifc', delar, nyckel), antal: delar.length };
  }
  function delSkiss(f, volymer, opt) {
    const { dz = 0 } = opt, e = f.e, { body, platsPl } = f.g, V = V3();
    if (!V || !V.harledd) return [];
    const t = omvandling(opt), nyckel = basNyckel(opt) + ':skiss';
    const lista3 = v => '(' + v.join(',') + ')';
    const stil = (namn, r, g, b) => e(`IFCSURFACESTYLE(${text(namn)},.BOTH.,(${e(`IFCSURFACESTYLESHADING(${e(`IFCCOLOURRGB($,${r},${g},${b})`)},0.)`)}))`);
    const stilar = {};
    const stilFor = v => {
      const k = v.roll === 'omgivning' || v.status === 'befintlig' ? 'befintlig' : 'ny';
      return stilar[k] || (stilar[k] = k === 'ny' ? stil('Skiss, ny', 0.96, 0.93, 0.88) : stil('Skiss, befintlig', 0.78, 0.76, 0.72));
    };
    const delar = [];
    for (const v of volymer || []) {
      if (!v || v.status === 'rivs' || !v.fotavtryck || v.fotavtryck.length < 3 || !(v.golv === v.golv) || v.golv == null) continue;
      let h;
      try { h = V.harledd(V.utdragen ? V.utdragen(v) : v); } catch (err) { continue; }
      const m = h && h.mesh;
      if (!m || !m.index || m.index.length < 3) continue;
      // placeringen i fotavtryckets mitt vid golvet, hörnen relativt den
      const c = v.fotavtryck.reduce((a, q) => [a[0] + q[0] / v.fotavtryck.length, a[1] + q[1] / v.fotavtryck.length], [0, 0]);
      const [lx, ly] = t(c[0], c[1]);
      const pts = [], nyck = new Map(), tri = [];
      const idx = k => {
        const [px, py] = t(m.pos[k * 3], m.pos[k * 3 + 1]);
        const q = [px - lx, py - ly, m.pos[k * 3 + 2] - v.golv].map(x => Math.round(x * 1000) / 1000), nk = q.join(',');
        let i = nyck.get(nk);
        if (i == null) { pts.push(q); i = pts.length; nyck.set(nk, i); }
        return i;
      };
      for (let i = 0; i + 2 < m.index.length; i += 3) {
        const a = idx(m.index[i]), b = idx(m.index[i + 1]), cc = idx(m.index[i + 2]);
        if (a !== b && b !== cc && a !== cc) tri.push([a, b, cc]);
      }
      if (!tri.length) continue;
      const pl = e(`IFCCARTESIANPOINTLIST3D((${pts.map(q => `(${tal(q[0])},${tal(q[1])},${tal(q[2])})`).join(',')}),$)`);
      const fs = e(`IFCTRIANGULATEDFACESET(${pl},$,$,(${tri.map(q => `(${q.join(',')})`).join(',')}),$)`);
      e(`IFCSTYLEDITEM(${fs},(${stilFor(v)}),$)`);
      const form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${fs}))`)}))`);
      const lage = e(`IFCAXIS2PLACEMENT3D(${e(`IFCCARTESIANPOINT((${tal(lx)},${tal(ly)},${tal(v.golv - dz)}))`)},$,$)`);
      const plc = e(`IFCLOCALPLACEMENT(${platsPl},${lage})`);
      const gid = guid(`${nyckel}:${v.id}`);
      const status = v.roll === 'omgivning' ? 'Omgivning' : STATUSNAMN[v.status] || 'Ny';
      const topp = V.topp ? V.topp(v) : v.golv + (v.takfot || 0);
      const proxy = e(`IFCBUILDINGELEMENTPROXY('${gid}',$,${text(v.namn || 'Skissad byggnad')},${text(status)},${text(v.roll === 'omgivning' ? 'Omgivning, skissad' : 'Skissad byggnad')},${plc},${form},${text(v.id != null ? String(v.id) : null)},.ELEMENT.)`);
      const eg = [
        ['Status', `IFCLABEL(${text(status)})`],
        ['Golv_RH2000', `IFCLENGTHMEASURE(${tal(v.golv)})`],
        ['Hojd', `IFCPOSITIVELENGTHMEASURE(${tal(Math.max(0.01, topp - v.golv))})`],
        ['Topphojd_RH2000', `IFCLENGTHMEASURE(${tal(topp)})`],
        ['Takform', v.takform ? `IFCLABEL(${text(v.takform)})` : null],
        ['Vaningar', V.vaningar ? `IFCINTEGER(${Math.max(1, Math.round(V.vaningar(v)))})` : null],
        ['Ersatter_hus', v.kalla ? `IFCIDENTIFIER(${text(String(v.kalla))})` : null],
        ['Kalla', `IFCLABEL(${text('Skissad i Höjdkurvor')})`],
      ].filter(([, x]) => x).map(([namn2, x]) => e(`IFCPROPERTYSINGLEVALUE(${text(namn2)},$,${x},$)`));
      const pset = e(`IFCPROPERTYSET('${guid(gid + ':pset')}',$,'Hojdkurvor_Skiss',$,${lista3(eg)})`);
      e(`IFCRELDEFINESBYPROPERTIES('${guid(gid + ':relpset')}',$,$,$,(${proxy}),${pset})`);
      delar.push(proxy);
    }
    return delar;
  }

  /**
   * Terrängen (0.17.5, ägarens synpunkt): markmodellen som ett IfcGeographicElement (TERRAIN) med en triangelyta,
   * placerad i rutnätets mitt på lägsta höjden. g = rutnätet { W, H, s, x0, y1, z } (rad 0 norr). Glesas ut till högst
   * opt.maxNoder noder (150 000) så att filen går att läsa in; rutor utan höjd hoppas över. Ger { text, antal, steg }.
   */
  function terrang(g, opt = {}) {
    const nyckel = basNyckel(opt) + ':terrang';
    const f = nyFil(opt, nyckel, `Terräng från ${opt.kalla || 'Höjdkurvor'}`);
    const r = delTerrang(f, g, opt);
    return { text: slutfor(f, opt, 'terrang.ifc', r.delar, nyckel), antal: r.delar.length, steg: r.steg, trianglar: r.trianglar };
  }
  function delTerrang(f, g, opt) {
    const ut = { delar: [], steg: null, trianglar: 0 };
    if (!g || !g.z || !(g.W >= 2) || !(g.H >= 2)) return ut;
    const { dz = 0 } = opt, e = f.e, { body, platsPl } = f.g, t = omvandling(opt);
    const max = opt.maxNoder || 150000;
    let k = 1;
    while (Math.ceil(g.W / k) * Math.ceil(g.H / k) > max) k++;
    const W = Math.floor((g.W - 1) / k) + 1, H = Math.floor((g.H - 1) / k) + 1;
    const zv = (i, j) => { const z = g.z[j * k * g.W + i * k]; return Number.isFinite(z) && z > -1000 ? z : NaN; };
    let zmin = Infinity;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const z = zv(i, j); if (z < zmin) zmin = z; }
    if (!Number.isFinite(zmin)) return ut;
    const [cx, cy] = t(g.x0 + (W - 1) * k * g.s / 2, g.y1 - (H - 1) * k * g.s / 2);
    const nr = new Int32Array(W * H).fill(0), pts = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const z = zv(i, j);
      if (!Number.isFinite(z)) continue;
      const [x, y] = t(g.x0 + i * k * g.s, g.y1 - j * k * g.s);
      pts.push(`(${tal(x - cx)},${tal(y - cy)},${tal(z - zmin)})`);
      nr[j * W + i] = pts.length;
    }
    const tri = [];
    for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) {
      const a = nr[j * W + i], b = nr[j * W + i + 1], c = nr[(j + 1) * W + i], d = nr[(j + 1) * W + i + 1];
      // rad 0 är norr: a nordväst, b nordost, c sydväst, d sydost; moturs sett uppifrån
      if (a && c && d) tri.push(`(${a},${c},${d})`);
      if (a && d && b) tri.push(`(${a},${d},${b})`);
    }
    if (!tri.length) return ut;
    const pl = e(`IFCCARTESIANPOINTLIST3D((${pts.join(',')}),$)`);
    const fs = e(`IFCTRIANGULATEDFACESET(${pl},$,$,(${tri.join(',')}),$)`);
    const stil = e(`IFCSURFACESTYLE(${text('Terräng')},.BOTH.,(${e(`IFCSURFACESTYLESHADING(${e('IFCCOLOURRGB($,0.72,0.7,0.62)')},0.)`)}))`);
    e(`IFCSTYLEDITEM(${fs},(${stil}),$)`);
    const form = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(${e(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${fs}))`)}))`);
    const lage = e(`IFCAXIS2PLACEMENT3D(${e(`IFCCARTESIANPOINT((${tal(cx)},${tal(cy)},${tal(zmin - dz)}))`)},$,$)`);
    const plc = e(`IFCLOCALPLACEMENT(${platsPl},${lage})`);
    const gid = guid(basNyckel(opt) + ':terrang:mark');
    const objekt = e(`IFCGEOGRAPHICELEMENT('${gid}',$,${text('Terräng')},${text('Markmodell ur Lantmäteriets höjddata')},${text('Terräng')},${plc},${form},$,.TERRAIN.)`);
    const eg = [
      ['Rutstorlek', `IFCPOSITIVELENGTHMEASURE(${tal(k * g.s)})`],
      ['Lagsta_RH2000', `IFCLENGTHMEASURE(${tal(zmin)})`],
      ['Kalla', `IFCLABEL(${text('Lantmäteriets höjdmodell via Höjdkurvor')})`],
    ].map(([n, x]) => e(`IFCPROPERTYSINGLEVALUE(${text(n)},$,${x},$)`));
    const pset = e(`IFCPROPERTYSET('${guid(gid + ':pset')}',$,'Hojdkurvor_Terrang',$,(${eg.join(',')}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guid(gid + ':relpset')}',$,$,$,(${objekt}),${pset})`);
    ut.delar.push(objekt); ut.steg = k * g.s; ut.trianglar = tri.length;
    return ut;
  }

  /**
   * Allt i en fil (0.17.4): befintliga byggnader, skissen och träden, med samma id som i de separata filerna.
   * delar: { byggnader, volymer, trad }. Ger { text, antal: { byggnader, skiss, trad } }.
   */
  function modell(delar, opt = {}) {
    const nyckel = basNyckel(opt) + ':modell';
    const f = nyFil(opt, nyckel, `Byggnader, skiss och träd från ${opt.kalla || 'Höjdkurvor'}`);
    const b = delByggnader(f, delar.byggnader || [], opt), sk = delSkiss(f, delar.volymer || [], opt), tr = delTrad(f, delar.trad || [], opt);
    // terrängen (0.17.5) med samma id som i topo/
    const te = delar.terrang ? delTerrang(f, delar.terrang, Object.assign({}, opt, { projektId: opt.projektId })) : { delar: [] };
    return { text: slutfor(f, opt, 'modell.ifc', b.delar.concat(sk, tr, te.delar), nyckel), antal: { byggnader: b.delar.length, skiss: sk.length, trad: tr.length, terrang: te.delar.length } };
  }

  return { byggnader, trad, skiss, terrang, modell, guid, text, tal };
}));
