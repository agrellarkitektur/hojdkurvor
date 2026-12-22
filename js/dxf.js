// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Enkel DXF R12-skrivare: polylinjer, punkter och text på namngivna lager.
 * Texter med tecken utanför ASCII skrivs som \U+XXXX, som AutoCAD och Archicad läser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Dxf = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Lagernamn med bara A–Z, 0–9 och _ (å/ä → A, ö → O). */
  function lagernamn(s) {
    return String(s).toUpperCase()
      .replace(/[ÅÄ]/g, 'A').replace(/Ö/g, 'O').replace(/É/g, 'E').replace(/Ü/g, 'U')
      .replace(/[^A-Z0-9_-]+/g, '_').replace(/[-_]*_[-_]*/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'LAGER';
  }
  /**
   * DXF R12 tillåter högst 31 tecken i lagernamn. Längre namn kortas; krockar
   * får ett löpnummer på slutet. Samma lista namn ger alltid samma resultat.
   */
  const MAX_NAMN = 31;
  function kortaNamn(namnLista) {
    const ut = {}, upptagna = new Set(namnLista.filter(n => n.length <= MAX_NAMN));
    for (const n of namnLista) {
      if (n.length <= MAX_NAMN) { ut[n] = n; continue; }
      let k = n.slice(0, MAX_NAMN).replace(/_+$/, '');
      for (let i = 2; upptagna.has(k); i++) k = n.slice(0, MAX_NAMN - 1 - String(i).length).replace(/_+$/, '') + '_' + i;
      upptagna.add(k); ut[n] = k;
    }
    return ut;
  }
  const textKod = s => String(s).replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));

  /**
   * lager: { NAMN: farg (ACI 1–255) }
   * objekt: [{ typ: 'pl', lager, pts: [[x,y],...], sluten, z }
   *          { typ: 'punkt', lager, x, y, z }
   *          { typ: 'cirkel', lager, x, y, z, r }
   *          { typ: 'text', lager, x, y, z, h, text, vinkel (grader moturs), centrerad (mitten i x, y) }
   *          { typ: 'yta', lager, pts: [[x,y,z] × 3 eller 4] } (3DFACE)
   *          { typ: 'insert', lager, block, x, y, z, s, sy, sz, vinkel, attribut: { TAGG: värde } } (0.17.3; sy 0.17.4)]
   * dx, dy, dz dras av från koordinaterna.
   * block (0.17.3): { NAMN: { objekt: [...] i blockets egna koordinater (pl, cirkel, punkt), attribut: [{ tagg, text,
   *   x, y, h, synlig }] } }. Blockens objekt ligger på lager 0 och tar insättningens lager.
   */
  function skriv(lager, objekt, { dx = 0, dy = 0, dz = 0, ext = null, block = null, markning = null, markningVid = null } = {}) {
    const TR = (typeof Terrang !== 'undefined' ? Terrang : globalThis.Terrang);
    // märkningen (0.17.10, JI): som text på lagret KALLA under utsnittet (eller från punkten
    // markningVid i ritningar utan utsnitt), i rader om högst 90 tecken
    const vid = markningVid || (ext ? [ext.xmin, ext.ymin - 4] : null);
    if (markning && vid) {
      const rader = String(markning).match(/.{1,90}(\s|$)/g).map(t => t.trim()).filter(Boolean);
      lager = Object.assign({}, lager, { KALLA: 7 });
      objekt = objekt.concat(rader.map((t, i) => ({ typ: 'text', lager: 'KALLA', x: vid[0], y: vid[1] - i * 2.5, h: 1.5, text: t })));
    }
    const t = TR && TR.tillLokal ? TR.tillLokal(dx, dy) : ((x, y) => [x - dx, y - dy]);
    const X = (x, y) => t(x, y)[0], Y = (x, y) => t(x, y)[1];
    if (ext && TR && TR.lokalRuta) ext = Object.assign({}, TR.lokalRuta(ext, t), { lokal: true });
    const o = [];
    const g = (k, v) => { o.push(String(k), String(v)); };
    const f = v => (Math.round(v * 1000) / 1000).toFixed(3);
    g(0, 'SECTION'); g(2, 'HEADER');
    g(9, '$ACADVER'); g(1, 'AC1009');
    g(9, '$DWGCODEPAGE'); g(3, 'ANSI_1252');
    g(9, '$INSUNITS'); g(70, 6);
    if (ext) {
      const ex = ext.lokal ? ext : { xmin: ext.xmin - dx, ymin: ext.ymin - dy, xmax: ext.xmax - dx, ymax: ext.ymax - dy };
      g(9, '$EXTMIN'); g(10, f(ex.xmin)); g(20, f(ex.ymin)); g(30, 0);
      g(9, '$EXTMAX'); g(10, f(ex.xmax)); g(20, f(ex.ymax)); g(30, 0);
    }
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1);
    g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
    g(0, 'ENDTAB');
    const harBlock = block && Object.keys(block).length;
    const namn = Object.keys(lager).concat(harBlock && !('0' in lager) ? ['0'] : []);
    const kort = kortaNamn(namn);
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, namn.length);
    for (const n of namn) { g(0, 'LAYER'); g(2, kort[n]); g(70, 0); g(62, lager[n] || 7); g(6, 'CONTINUOUS'); }
    g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'STYLE'); g(70, 1);
    g(0, 'STYLE'); g(2, 'STANDARD'); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 2.5); g(3, 'txt'); g(4, '');
    g(0, 'ENDTAB');
    g(0, 'ENDSEC');
    const L = n => kort[n] || n;
    // block (0.17.3): geometrin på lager 0, attributen som ATTDEF
    if (harBlock) {
      g(0, 'SECTION'); g(2, 'BLOCKS');
      for (const [bn, b] of Object.entries(block)) {
        const attr = b.attribut || [];
        g(0, 'BLOCK'); g(8, '0'); g(2, bn); g(70, attr.length ? 2 : 0); g(10, f(0)); g(20, f(0)); g(30, f(0)); g(3, bn);
        for (const e of b.objekt || []) {
          if (e.typ === 'pl') {
            g(0, 'POLYLINE'); g(8, '0'); g(66, 1); g(10, 0); g(20, 0); g(30, f(e.z || 0)); g(70, e.sluten ? 1 : 0);
            for (const [x, y] of e.pts) { g(0, 'VERTEX'); g(8, '0'); g(10, f(x)); g(20, f(y)); g(30, f(e.z || 0)); }
            g(0, 'SEQEND'); g(8, '0');
          } else if (e.typ === 'cirkel') {
            g(0, 'CIRCLE'); g(8, '0'); g(10, f(e.x)); g(20, f(e.y)); g(30, f(e.z || 0)); g(40, f(e.r));
          } else if (e.typ === 'punkt') {
            g(0, 'POINT'); g(8, '0'); g(10, f(e.x)); g(20, f(e.y)); g(30, f(e.z || 0));
          }
        }
        for (const a of attr) {
          g(0, 'ATTDEF'); g(8, '0'); g(10, f(a.x || 0)); g(20, f(a.y || 0)); g(30, f(0)); g(40, a.h || 0.5);
          g(1, ''); g(3, textKod(a.text || a.tagg)); g(2, a.tagg); g(70, a.synlig ? 0 : 1);
        }
        g(0, 'ENDBLK'); g(8, '0');
      }
      g(0, 'ENDSEC');
    }
    const vrid = (TR && TR.lokal && (dx || dy) ? TR.lokal.vrid || 0 : 0);
    g(0, 'SECTION'); g(2, 'ENTITIES');
    for (const e of objekt) {
      if (e.typ === 'pl') {
        const z = (e.z || 0) - (e.z ? dz : 0);
        g(0, 'POLYLINE'); g(8, L(e.lager)); g(66, 1); g(10, 0); g(20, 0); g(30, f(z)); g(70, e.sluten ? 1 : 0);
        for (const [x, y] of e.pts) { g(0, 'VERTEX'); g(8, L(e.lager)); g(10, f(X(x, y))); g(20, f(Y(x, y))); g(30, f(z)); }
        g(0, 'SEQEND'); g(8, L(e.lager));
      } else if (e.typ === 'cirkel') {
        g(0, 'CIRCLE'); g(8, L(e.lager)); g(10, f(X(e.x, e.y))); g(20, f(Y(e.x, e.y))); g(30, f((e.z || 0) - (e.z != null ? dz : 0))); g(40, f(e.r));
      } else if (e.typ === 'punkt') {
        g(0, 'POINT'); g(8, L(e.lager)); g(10, f(X(e.x, e.y))); g(20, f(Y(e.x, e.y))); g(30, f((e.z || 0) - (e.z != null ? dz : 0)));
      } else if (e.typ === 'yta') {
        // 3DFACE (0.13.0): tre eller fyra hörn [x, y, z]; med tre upprepas det sista
        const p = e.pts.length === 3 ? e.pts.concat([e.pts[2]]) : e.pts;
        g(0, '3DFACE'); g(8, L(e.lager));
        p.forEach(([x, y, z], i) => { g(10 + i, f(X(x, y))); g(20 + i, f(Y(x, y))); g(30 + i, f(z - dz)); });
      } else if (e.typ === 'insert') {
        // insättningen (0.17.3): skalan s i plan, sz i höjd; vinkeln följer de lokala filernas vridning
        const attr = Object.entries(e.attribut || {}), ix = f(X(e.x, e.y)), iy = f(Y(e.x, e.y)), iz = f((e.z || 0) - (e.z != null ? dz : 0));
        const def = (block && block[e.block] && block[e.block].attribut) || [];
        g(0, 'INSERT'); g(8, L(e.lager)); if (attr.length) g(66, 1); g(2, e.block); g(10, ix); g(20, iy); g(30, iz);
        g(41, f(e.s || 1)); g(42, f(e.sy || e.s || 1)); g(43, f(e.sz || e.s || 1));
        const v = (e.vinkel || 0) - vrid;
        if (v) g(50, f(v));
        if (attr.length) {
          for (const [tagg, varde] of attr) {
            const d = def.find(a => a.tagg === tagg) || {};
            g(0, 'ATTRIB'); g(8, L(e.lager)); g(10, ix); g(20, iy); g(30, iz); g(40, d.h || 0.5); g(1, textKod(varde)); g(2, tagg); g(70, d.synlig ? 0 : 1);
          }
          g(0, 'SEQEND'); g(8, L(e.lager));
        }
      } else if (e.typ === 'text') {
        g(0, 'TEXT'); g(8, L(e.lager)); g(10, f(X(e.x, e.y))); g(20, f(Y(e.x, e.y))); g(30, f((e.z || 0) - (e.z != null ? dz : 0)));
        g(40, e.h || 1); g(1, textKod(e.text));
        // vinkel (grader moturs, 0.16.0) och mitten som insättningspunkt (72 = 4, Middle)
        if (e.vinkel) g(50, f(e.vinkel - (TR && TR.lokal && (dx || dy) ? TR.lokal.vrid || 0 : 0)));
        if (e.centrerad) { g(72, 4); g(11, f(X(e.x, e.y))); g(21, f(Y(e.x, e.y))); g(31, f((e.z || 0) - (e.z != null ? dz : 0))); }
        else if (e.just === 'right') { g(72, 2); g(11, f(X(e.x, e.y))); g(21, f(Y(e.x, e.y))); g(31, f((e.z || 0) - (e.z != null ? dz : 0))); }
      }
    }
    g(0, 'ENDSEC'); g(0, 'EOF');
    return o.join('\r\n') + '\r\n';
  }

  /**
   * Slår ihop flera DXF R12-texter från skriv() till en: alla lager och alla objekt.
   * Lager med samma namn blir ett (färgen från den första filen). Utbredningen blir
   * den sammanlagda.
   */
  function sammanfoga(texter) {
    const lager = new Map(), delar = [], block = new Map();   // block (0.17.3): namn → par, den första vinner
    let ext = null;
    for (const t of texter) {
      const r = t.split(/\r?\n/);
      const par = [];
      for (let i = 0; i + 1 < r.length; i += 2) par.push([r[i].trim(), r[i + 1]]);
      let sektion = null, i = 0;
      const exHamta = (namn) => {
        const k = par.findIndex(p => p[0] === '9' && p[1] === namn);
        return k < 0 ? null : [Number(par[k + 1][1]), Number(par[k + 2][1])];
      };
      const a = exHamta('$EXTMIN'), b = exHamta('$EXTMAX');
      if (a && b) ext = ext ? { xmin: Math.min(ext.xmin, a[0]), ymin: Math.min(ext.ymin, a[1]), xmax: Math.max(ext.xmax, b[0]), ymax: Math.max(ext.ymax, b[1]) } : { xmin: a[0], ymin: a[1], xmax: b[0], ymax: b[1] };
      for (; i < par.length; i++) {
        const [k, v] = par[i];
        if (k === '2' && i > 0 && par[i - 1][1] === 'SECTION') { sektion = v; continue; }
        if (sektion === 'TABLES' && k === '0' && v === 'LAYER') {
          let namn = null, farg = 7;
          for (let j = i + 1; j < par.length && par[j][0] !== '0'; j++) {
            if (par[j][0] === '2') namn = par[j][1];
            if (par[j][0] === '62') farg = Number(par[j][1]);
          }
          if (namn && !lager.has(namn)) lager.set(namn, farg);
        }
        if (sektion === 'BLOCKS') {
          if (k === '2' && v === 'BLOCKS' && par[i - 1][1] === 'SECTION') continue;
          if (k === '0' && v === 'ENDSEC') { sektion = null; continue; }
          if (k === '0' && v === 'BLOCK') {
            let j = i + 1, bn = null;
            for (; j < par.length && !(par[j][0] === '0' && par[j][1] === 'ENDBLK'); j++) if (bn == null && par[j][0] === '2') bn = par[j][1];
            for (j++; j < par.length && par[j][0] !== '0'; j++);
            if (bn && !block.has(bn)) block.set(bn, par.slice(i, j));
            i = j - 1;
          }
          continue;
        }
        if (sektion === 'ENTITIES' && k === '2' && v === 'ENTITIES') continue;
        if (sektion === 'ENTITIES') {
          if (k === '0' && v === 'ENDSEC') { sektion = null; continue; }
          delar.push(par[i][0], par[i][1]);
        }
      }
    }
    const o = [];
    const g = (k, v) => { o.push(String(k), String(v)); };
    const f = v => (Math.round(v * 1000) / 1000).toFixed(3);
    g(0, 'SECTION'); g(2, 'HEADER');
    g(9, '$ACADVER'); g(1, 'AC1009');
    g(9, '$DWGCODEPAGE'); g(3, 'ANSI_1252');
    g(9, '$INSUNITS'); g(70, 6);
    if (ext) {
      g(9, '$EXTMIN'); g(10, f(ext.xmin)); g(20, f(ext.ymin)); g(30, 0);
      g(9, '$EXTMAX'); g(10, f(ext.xmax)); g(20, f(ext.ymax)); g(30, 0);
    }
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1);
    g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0);
    g(0, 'ENDTAB');
    if (block.size && !lager.has('0')) lager.set('0', 7);
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, lager.size);
    for (const [n, c] of lager) { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, 'CONTINUOUS'); }
    g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'STYLE'); g(70, 1);
    g(0, 'STYLE'); g(2, 'STANDARD'); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 2.5); g(3, 'txt'); g(4, '');
    g(0, 'ENDTAB');
    g(0, 'ENDSEC');
    if (block.size) {
      g(0, 'SECTION'); g(2, 'BLOCKS');
      for (const p of block.values()) for (const [k, v] of p) g(k.trim(), v);
      g(0, 'ENDSEC');
    }
    g(0, 'SECTION'); g(2, 'ENTITIES');
    return o.join('\r\n') + '\r\n' + (delar.length ? delar.join('\r\n') + '\r\n' : '') + '0\r\nENDSEC\r\n0\r\nEOF\r\n';
  }

  return { skriv, sammanfoga, lagernamn, kortaNamn, MAX_NAMN };
}));
