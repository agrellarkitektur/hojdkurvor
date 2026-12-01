// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Trädsymbolerna i exporterna (0.17.3, DZ, EA, EC): samma former i DXF-filerna (som block), i utskrifterna
 * och i sektionerna.
 *
 * Plan: symbolen har radien 1 och mitten (stammen) i origo, och skalas med halva kronbredden.
 *   ring – cirkel med ett litet kryss i stammen (som förut)
 *   lov  – krona med bågar (moln) och en prick i stammen
 *   barr – taggig krona (stjärna) och ett kryss i stammen
 * Valet 'art' ger lövträd eller barrträd efter trädets art (vald i planvyn eller 3D-vyn, annars gissad ur
 * formen som i 3D-vyn, Trad3D.art).
 *
 * Vy (sektionerna): formen är 1 m bred och 1 m hög med stammens fot i origo, och skalas med kronbredden och
 * höjden. lov – rund krona, tall – hög stam och platt krona, gran – spetsig krona nästan ner till marken.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./trad3d.js'));
  else root.Tradsymbol = factory(root.Trad3D);
}(typeof self !== 'undefined' ? self : this, function (Trad3DMod) {
  'use strict';
  const T3 = () => (typeof Trad3D !== 'undefined' ? Trad3D : Trad3DMod);

  /** Valen i panelen: [värde, text]. Förvalet är 'art'. */
  const VAL = [['art', 'Efter art (lövträd och barrträd)'], ['lov', 'Lövträd'], ['barr', 'Barrträd'], ['ring', 'Ring']];
  const SYMBOLER = ['ring', 'lov', 'barr'];
  /** Blocknamnen i DXF-filerna. */
  const BLOCK = { ring: 'TRAD_RING', lov: 'TRAD_LOV', barr: 'TRAD_BARR' };
  const giltigt = v => VAL.some(([k]) => k === v) ? v : 'art';

  /** Trädets art: 'gran', 'tall' eller 'lov' (björk räknas som lövträd). */
  function art(t) {
    const m = T3();
    if (m && m.art) return m.art(t);
    if (t.art === 'gran' || t.art === 'tall') return t.art;
    return 'lov';
  }

  /** Plansymbolen för trädet t med valet val: 'ring', 'lov' eller 'barr'. */
  function symbolFor(t, val) {
    val = giltigt(val);
    if (val !== 'art') return val;
    return art(t) === 'lov' ? 'lov' : 'barr';
  }

  const TVA_PI = 2 * Math.PI;
  /** Kronan med bågar: radien går mellan 0,86 och 1 med tio bågar runt om. */
  function moln(n = 10, steg = 120) {
    const pts = [];
    for (let i = 0; i < steg; i++) {
      const a = i / steg * TVA_PI, r = 0.86 + 0.14 * Math.abs(Math.sin(a * n / 2));
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return pts;
  }
  /** Taggig krona: 24 spetsar mellan radien 1 och 0,74. */
  function stjarna(n = 24) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TVA_PI + Math.PI / 2, r = i % 2 ? 0.74 : 1; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    return pts;
  }
  const kryss = s => [{ typ: 'pl', pts: [[-s, 0], [s, 0]] }, { typ: 'pl', pts: [[0, -s], [0, s]] }];

  /** Plansymbolen med radien 1: [{ typ: 'pl', pts, sluten } | { typ: 'cirkel', x, y, r }]. */
  function plan(symbol) {
    if (symbol === 'lov') return [{ typ: 'pl', pts: moln(), sluten: true }, { typ: 'cirkel', x: 0, y: 0, r: 0.06 }].concat(kryss(0.06));
    if (symbol === 'barr') return [{ typ: 'pl', pts: stjarna(), sluten: true }].concat(kryss(0.14));
    return [{ typ: 'cirkel', x: 0, y: 0, r: 1 }].concat(kryss(0.12));
  }

  /** Formen i sektionerna för trädet t: 'lov', 'tall' eller 'gran'. Valet lövträd eller barrträd för alla gäller också där. */
  function vyForm(t, val) {
    val = giltigt(val);
    const a = art(t);
    if (val === 'lov') return 'lov';
    if (val === 'barr') return a === 'tall' ? 'tall' : 'gran';
    return a;
  }

  /** Ellips med bågar: mitten (cx, cy), halvaxlarna rx, ry. */
  function ellipsMoln(cx, cy, rx, ry, n = 9, steg = 96) {
    const pts = [];
    for (let i = 0; i < steg; i++) {
      const a = i / steg * TVA_PI, r = 0.9 + 0.1 * Math.abs(Math.sin(a * n / 2));
      pts.push([cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)]);
    }
    return pts;
  }
  /**
   * Trädet i vy, 1 m brett och 1 m högt med stammens fot i origo: [{ pts, sluten, del: 'stam'|'krona' }].
   * Stammen slutar där kronan börjar.
   */
  function vy(form) {
    if (form === 'gran') {
      const bas = 0.1, pts = [[-0.5, bas]], tander = 6;
      // taggiga sidor: varje tand går ut och in en bit
      for (let i = 1; i <= tander; i++) {
        const f = i / tander, y = bas + (1 - bas) * f, x = -0.5 * (1 - f);
        pts.push([x + 0.09 * (1 - f) + 0.02, y - 0.04], [x, y]);
      }
      pts.pop(); pts.push([0, 1]);
      for (let i = tander - 1; i >= 0; i--) {
        const f = i / tander, y = bas + (1 - bas) * f, x = 0.5 * (1 - f);
        pts.push([x - 0.09 * (1 - f) - 0.02, y + 0.04 * (i ? 1 : 0)], [x, y]);
      }
      return [{ del: 'stam', pts: [[0, 0], [0, bas]] }, { del: 'krona', pts, sluten: true }];
    }
    if (form === 'tall') return [{ del: 'stam', pts: [[0, 0], [0, 0.62]] }, { del: 'krona', pts: ellipsMoln(0, 0.81, 0.5, 0.19, 7), sluten: true }];
    return [{ del: 'stam', pts: [[0, 0], [0, 0.3]] }, { del: 'krona', pts: ellipsMoln(0, 0.64, 0.5, 0.36), sluten: true }];
  }

  return { VAL, SYMBOLER, BLOCK, giltigt, art, symbolFor, plan, vyForm, vy };
}));
