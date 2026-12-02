// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/**
 * Redovisning enligt Lantmäteriets HMK – Kartografi 2025 (0.17.6, FS). Färger, linjebredder (mm på papperet),
 * höjdkurvornas siffror och kartdeklarationen, gemensamt för situationsplanen, Skriv ut i skala och
 * platsanalysens kartor. Avsnitten i handboken står inom parentes. Valen (transparens, svartvitt strandskydd och
 * trädens färg) sätts av app.js med satVal och gäller alla ritningar.
 */
(function (rot, fabrik) {
  if (typeof module === 'object' && module.exports) module.exports = fabrik();
  else rot.Hmk = fabrik();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FARG = {
    kurva: [170, 90, 0],           // höjdkurva (B.1.1)
    kurvsiffra: [190, 110, 35],    // höjdkurvans värde (B.1.1)
    strandskydd: [165, 235, 255],  // gräns för strandskydd, linjen (B.2.3)
    strandyta: [228, 245, 255],    // strandskyddat område, ytan (B.2.3)
    strandlinje: [0, 180, 255],    // strandlinje (B.1.2)
    vatten: [200, 235, 255],       // vattenyta (B.1.2)
    vagbana: [200, 200, 200],      // vägbana (B.1.6)
    gangbana: [225, 225, 225],     // gång- och cykelbana (B.1.6)
    vagkant: [0, 0, 0],            // vägkant (B.1.6)
    trad: [55, 170, 0],            // träd (B.1.4)
    takkant: [130, 130, 130],      // byggnad karterad vid takkanten (B.1.3), Lantmäteriets fotavtryck
    huslinje: [0, 0, 0],           // byggnad karterad vid husliv (B.1.3), egna kroppar
    gra: [110, 110, 110],          // strandskyddet i svartvitt
  };
  const BREDD = {
    kurva: 0.18, kurva5: 0.35,     // höjdkurvor, var femte meter tjockare (B.1.1)
    kurvaTat: 0.13,                // 0,5 och 0,25 m: tunnare än minsta bredden, annars blir kartan svart
    matt: 0.18,                    // måttlinjer (3.2.2 a, minst cirka 0,2 mm)
    grans: 0.25,                   // fastighetsgräns (B.2.1)
    strandskydd: 0.5, strandlinje: 0.25, vagkant: 0.18, trad: 0.18,
  };
  const HANVISNING = 'Redovisning i huvudsak enligt HMK – Kartografi 2025.';

  // valen (sätts av app.js; förval enligt handboken)
  const val = { transparens: false, svartvitt: false, tradfarg: FARG.trad.slice() };
  /** { transparens, svartvitt, tradfarg ('#rrggbb' eller [r, g, b]) } */
  function satVal(o = {}) {
    if (o.transparens != null) val.transparens = !!o.transparens;
    if (o.svartvitt != null) val.svartvitt = !!o.svartvitt;
    if (o.tradfarg != null) { const f = rgb(o.tradfarg); if (f) val.tradfarg = f; }
    return Object.assign({}, val, { tradfarg: val.tradfarg.slice() });
  }
  const hamtaVal = () => Object.assign({}, val, { tradfarg: val.tradfarg.slice() });
  /** '#37aa00' eller [55, 170, 0] → [55, 170, 0], annars null. */
  function rgb(x) {
    if (Array.isArray(x) && x.length === 3 && x.every(v => Number.isFinite(+v))) return x.map(v => Math.max(0, Math.min(255, Math.round(+v))));
    const m = /^#?([0-9a-f]{6})$/i.exec(String(x || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const hex = f => '#' + f.map(v => v.toString(16).padStart(2, '0')).join('');
  const tradfarg = () => val.tradfarg.slice();

  /** Linjebredden för en höjdkurva: 0,35 mm var femte meter, annars 0,18 mm (0,13 för 0,5 och 0,25 m). */
  function kurvBredd(lager, h) {
    if (lager === 'HOJDKURVA_5M' || lager === 'HOJDKURVA_10M') return BREDD.kurva5;
    if (h != null && Number.isFinite(+h) && Math.abs(+h / 5 - Math.round(+h / 5)) < 1e-6 && lager !== 'HOJDKURVA_0_5M' && lager !== 'HOJDKURVA_0_25M') return BREDD.kurva5;
    if (lager === 'HOJDKURVA_0_5M' || lager === 'HOJDKURVA_0_25M') return BREDD.kurvaTat;
    return BREDD.kurva;
  }
  const lasbar = a => { while (a > Math.PI / 2 + 1e-9) a -= Math.PI; while (a <= -Math.PI / 2 + 1e-9) a += Math.PI; return a; };
  /**
   * Vinkeln (radianer moturs från öster, i zonen) för höjdkurvans siffra mellan a och b: överdelen mot högre höjd
   * (uppförslutet, 3.2.4 och B.1.1), det enda undantaget från regeln mot text upp och ned. hojdVid(x, y) ger
   * markhöjden; utan den (eller utan skillnad) blir texten läsbar som förut.
   */
  function kurvVinkel(a, b, hojdVid, steg = 2) {
    let v = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (typeof hojdVid !== 'function') return lasbar(v);
    v = lasbar(v);
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], upp = [-Math.sin(v), Math.cos(v)];
    const hu = +hojdVid(m[0] + upp[0] * steg, m[1] + upp[1] * steg), hn = +hojdVid(m[0] - upp[0] * steg, m[1] - upp[1] * steg);
    if (!Number.isFinite(hu) || !Number.isFinite(hn) || Math.abs(hu - hn) < 1e-4) return v;
    return hu >= hn ? v : (v > 0 ? v - Math.PI : v + Math.PI);
  }

  /**
   * Kartdeklarationen (3.4.3 a, c, d): datakällornas ålder och osäkerhet, och hänvisningen till handboken.
   * d: { laserDatum, fastighetDatum, fastigheter, byggnader } → [rader]
   */
  function deklaration(d = {}) {
    const ut = [];
    const delar = [];
    if (d.laserDatum) delar.push(`laserdata skannad ${d.laserDatum}`);
    if (d.fastighetDatum) delar.push(`fastighetsindelningen ${d.fastighetDatum}`);
    if (delar.length) ut.push(`Aktualitet: ${delar.join(', ')}.`);
    if (d.fastigheter) ut.push('Gränserna i registerkartan kan avvika flera meter från gränsernas verkliga läge.');
    if (d.byggnader) ut.push('Lantmäteriets byggnader är oftast inmätta vid takkanten (grå kontur); egna byggnader vid husliv (svart).');
    ut.push(HANVISNING);
    return ut;
  }
  /** Datumet ur en tidsstämpel (ms) eller en ISO-sträng som ÅÅÅÅ-MM-DD, eller ''. */
  function datum(x) {
    if (x == null || x === '') return '';
    const d = new Date(typeof x === 'number' ? x : String(x));
    if (isNaN(d)) return String(x).slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /**
   * Vägnamnen (0.17.6): en etikett per namn och sträcka, mitt på den längsta biten inom rutan. linjer: [{ namn, pts }]
   * i zonen; ruta { xmin, xmax, ymin, ymax }; minAvst i meter mellan två etiketter med samma namn.
   * Ger [{ text, p, vinkel (radianer, läsbar) }].
   */
  function vagnamn(linjer, ruta, { minAvst = 120, minLangd = 15 } = {}) {
    const inne = p => !ruta || (p[0] >= ruta.xmin && p[0] <= ruta.xmax && p[1] >= ruta.ymin && p[1] <= ruta.ymax);
    const per = new Map();
    for (const l of linjer || []) {
      const namn = String((l && l.namn) || '').trim();
      if (!namn || !Array.isArray(l.pts) || l.pts.length < 2) continue;
      // sammanhängande bitar inom rutan
      let bit = [];
      const bitar = [];
      for (const p of l.pts) { if (inne(p)) bit.push(p); else { if (bit.length >= 2) bitar.push(bit); bit = []; } }
      if (bit.length >= 2) bitar.push(bit);
      for (const b of bitar) {
        let L = 0;
        for (let i = 1; i < b.length; i++) L += Math.hypot(b[i][0] - b[i - 1][0], b[i][1] - b[i - 1][1]);
        if (L < minLangd) continue;
        if (!per.has(namn)) per.set(namn, []);
        per.get(namn).push({ pts: b, L });
      }
    }
    const ut = [];
    for (const [namn, bitar] of per) {
      bitar.sort((a, b) => b.L - a.L);
      const satta = [];
      for (const b of bitar) {
        // mitten av biten, på den sträcka där mitten ligger
        let acc = 0, p = null, v = 0;
        for (let i = 1; i < b.pts.length; i++) {
          const a0 = b.pts[i - 1], a1 = b.pts[i], l = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
          if (acc + l >= b.L / 2) { const t = l ? (b.L / 2 - acc) / l : 0; p = [a0[0] + (a1[0] - a0[0]) * t, a0[1] + (a1[1] - a0[1]) * t]; v = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]); break; }
          acc += l;
        }
        if (!p || satta.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < minAvst)) continue;
        satta.push(p);
        ut.push({ text: namn, p, vinkel: lasbar(v) });
      }
    }
    return ut;
  }

  return { FARG, BREDD, HANVISNING, satVal, val: hamtaVal, rgb, hex, tradfarg, kurvBredd, kurvVinkel, lasbar, deklaration, datum, vagnamn };
}));
