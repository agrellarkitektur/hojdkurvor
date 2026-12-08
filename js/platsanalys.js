// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Platsanalys ur höjddatan: höjdpunkter, lutning, skyfall (lågpunkter och flödesvägar)
 * och skissade volymer (från cad-apa eller DXF) som påverkar skuggor och vatten.
 *
 * Rutnät (g) har samma form som Terrang.rutnat: { W, H, s, x0, y1, z } med noder på
 * utsnittets kanter, rad 0 i norr. Koordinater i zonens system (meter).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Platsanalys = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RAD = Math.PI / 180;
  const T = () => (typeof Terrang !== 'undefined' ? Terrang : globalThis.Terrang);
  const A = () => (typeof Analys !== 'undefined' ? Analys : globalThis.Analys);
  const D = () => (typeof Dxf !== 'undefined' ? Dxf : globalThis.Dxf);

  // ------------------------------------------------------------------
  // Höjdpunkter
  // ------------------------------------------------------------------
  /** Markhöjd i ett rutnät med jämna koordinater (multiplar av steg) inom utsnittet. */
  function hojdpunkter(g, r, steg = 10) {
    const ut = [];
    const x0 = Math.ceil(r.xmin / steg) * steg, y0 = Math.ceil(r.ymin / steg) * steg;
    for (let y = y0; y <= r.ymax + 1e-6; y += steg) {
      for (let x = x0; x <= r.xmax + 1e-6; x += steg) {
        const z = A().nod(g, g.z, x, y);
        if (z === z) ut.push({ x, y, z });
      }
    }
    return ut;
  }
  const hojdText = (z, dz = 0) => {
    const v = z - dz;
    return (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2).replace('.', ',');
  };
  function dxfHojdpunkter(pts, r, dx, dy, dz) {
    const o = [];
    for (const p of pts) {
      o.push({ typ: 'punkt', lager: 'HOJDPUNKT', x: p.x, y: p.y, z: p.z });
      o.push({ typ: 'pl', lager: 'HOJDPUNKT', pts: [[p.x - 0.25, p.y], [p.x + 0.25, p.y]], z: p.z });
      o.push({ typ: 'pl', lager: 'HOJDPUNKT', pts: [[p.x, p.y - 0.25], [p.x, p.y + 0.25]], z: p.z });
      o.push({ typ: 'text', lager: 'HOJDPUNKT_TEXT', x: p.x + 0.4, y: p.y + 0.3, z: p.z, h: 0.8, text: hojdText(p.z, dz) });
    }
    o.push(ram(r));
    return D().skriv({ HOJDPUNKT: 1, HOJDPUNKT_TEXT: 1, UTSNITT: 3 }, o, { dx, dy, dz, ext: r });
  }
  const ram = r => ({ typ: 'pl', lager: 'UTSNITT', sluten: true, pts: [[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]] });

  // ------------------------------------------------------------------
  // Lutning
  // ------------------------------------------------------------------
  /** Klasser efter tillgänglighet: 1:50 (2 %), 1:20 (5 %), 1:12 (8,3 %). */
  const LUTNING = [
    { max: 1 / 50, namn: 'Flackare än 1:50', kort: 'under 1:50', lager: 'LUTNING_UNDER_1_50', rgb: [185, 215, 160], aci: 3 },
    { max: 1 / 20, namn: '1:50–1:20', kort: '1:50–1:20', lager: 'LUTNING_1_50_1_20', rgb: [241, 215, 122], aci: 2 },
    { max: 1 / 12, namn: '1:20–1:12', kort: '1:20–1:12', lager: 'LUTNING_1_20_1_12', rgb: [237, 162, 90], aci: 30 },
    { max: Infinity, namn: 'Brantare än 1:12', kort: 'brantare än 1:12', lager: 'LUTNING_OVER_1_12', rgb: [200, 85, 61], aci: 1 },
  ];
  /**
   * Lutning i varje nod (centraldifferens över radie meter, så att enstaka ojämnheter
   * i markmodellen inte slår igenom). Returnerar klass 0–3 per nod och andelar inom r.
   */
  function lutning(g, r = null, radie = 1) {
    const { W, H, s, z } = g;
    const k = Math.max(1, Math.round(radie / s));
    const klass = new Uint8Array(W * H).fill(255), varde = new Float32Array(W * H).fill(NaN);
    const antal = [0, 0, 0, 0];
    let summa = 0;
    for (let j = 0; j < H; j++) {
      const ja = Math.max(0, j - k), jb = Math.min(H - 1, j + k);
      for (let i = 0; i < W; i++) {
        const ia = Math.max(0, i - k), ib = Math.min(W - 1, i + k);
        const zx = (z[j * W + ib] - z[j * W + ia]) / ((ib - ia) * s);
        const zy = (z[ja * W + i] - z[jb * W + i]) / ((jb - ja) * s);
        const l = Math.hypot(zx, zy);
        if (!(l === l)) continue;
        varde[j * W + i] = l;
        let c = 0;
        while (l > LUTNING[c].max) c++;
        klass[j * W + i] = c;
        const x = g.x0 + i * s, y = g.y1 - j * s;
        if (!r || (x >= r.xmin && x <= r.xmax && y >= r.ymin && y <= r.ymax)) { antal[c]++; summa++; }
      }
    }
    return { W, H, s, x0: g.x0, y1: g.y1, klass, varde, andel: antal.map(a => (summa ? a / summa : 0)) };
  }
  /** Färgad bild av lutningsklasserna (en pixel per nod). */
  function lutningCanvas(lt, alfa = 190) {
    const c = document.createElement('canvas'); c.width = lt.W; c.height = lt.H;
    const cx = c.getContext('2d'), img = cx.createImageData(lt.W, lt.H);
    for (let q = 0; q < lt.W * lt.H; q++) {
      const k = lt.klass[q];
      if (k === 255) continue;
      img.data.set([...LUTNING[k].rgb, alfa], q * 4);
    }
    cx.putImageData(img, 0, 0);
    return c;
  }
  /** Slutna konturer per klass (klass 1–3; resten är flackt). */
  function lutningKonturer(lt) {
    const ut = [];
    for (let c = 1; c < LUTNING.length; c++) {
      const m = new Uint8Array(lt.W * lt.H);
      for (let q = 0; q < m.length; q++) m[q] = lt.klass[q] === c ? 1 : 0;
      A().maskKonturer(lt, m, 0.4).forEach(l => ut.push({ klass: c, pts: l.pts }));
    }
    return ut;
  }
  function dxfLutning(konturer, r, dx, dy) {
    const lager = { UTSNITT: 3 };
    LUTNING.slice(1).forEach(k => { lager[k.lager] = k.aci; });
    const o = konturer.map(k => ({ typ: 'pl', lager: LUTNING[k.klass].lager, sluten: true, pts: k.pts }));
    o.push(ram(r));
    return D().skriv(lager, o, { dx, dy, ext: r });
  }

  // ------------------------------------------------------------------
  // Skyfall: lågpunkter (instängda områden) och flödesvägar
  // ------------------------------------------------------------------
  /** Binär min-hög för index sorterade på värde. */
  function Hog(n) {
    const idx = new Int32Array(n), val = new Float64Array(n);
    let len = 0;
    return {
      get size() { return len; },
      push(i, v) {
        let k = len++;
        while (k > 0) {
          const p = (k - 1) >> 1;
          if (val[p] <= v) break;
          idx[k] = idx[p]; val[k] = val[p]; k = p;
        }
        idx[k] = i; val[k] = v;
      },
      pop() {
        const top = idx[0], v = idx[--len], vv = val[len];
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= len) break;
          if (c + 1 < len && val[c + 1] < val[c]) c++;
          if (val[c] >= vv) break;
          idx[k] = idx[c]; val[k] = val[c]; k = c;
        }
        idx[k] = v; val[k] = vv;
        return top;
      },
    };
  }
  const GRANNAR = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  /**
   * Fyller sänkor med priority-flood (Barnes m.fl. 2014). Med eps > 0 får fyllda ytor
   * en svag lutning mot utloppet så att varje nod får en flödesriktning.
   * Returnerar fylld yta och ordningen noderna togs ut i (stigande höjd).
   */
  function fyll(z, W, H, eps) {
    const n = W * H, f = new Float32Array(n), stang = new Uint8Array(n), ordning = new Int32Array(n);
    const hog = Hog(n);
    let no = 0;
    for (let q = 0; q < n; q++) {
      const i = q % W, j = (q / W) | 0;
      if (!(z[q] === z[q])) { stang[q] = 1; f[q] = NaN; continue; }
      if (i === 0 || j === 0 || i === W - 1 || j === H - 1) { stang[q] = 1; f[q] = z[q]; hog.push(q, z[q]); }
    }
    while (hog.size) {
      const q = hog.pop();
      ordning[no++] = q;
      const i = q % W, j = (q / W) | 0;
      for (const [di, dj] of GRANNAR) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const p = jj * W + ii;
        if (stang[p]) continue;
        stang[p] = 1;
        if (!(z[p] === z[p])) { f[p] = NaN; continue; }
        f[p] = Math.max(z[p], f[q] + eps);
        hog.push(p, f[p]);
      }
    }
    return { f, ordning: ordning.subarray(0, no) };
  }
  /**
   * Skyfallsanalys på ett rutnät. r = utsnittet (bara lågpunkter med sin djupaste
   * punkt inom r rapporteras). Volymer i spärr (byggnader) kan läggas in i z först.
   */
  function skyfall(g, r, { minDjup = 0.05, minYta = 4, troskel = null } = {}) {
    const { W, H, s } = g, n = W * H, z = g.z;
    const platt = fyll(z, W, H, 0);
    const djup = new Float32Array(n);
    for (let q = 0; q < n; q++) { const d = platt.f[q] - z[q]; djup[q] = d > 0 ? d : 0; }
    // lågpunkter: sammanhängande områden med vattendjup
    const etikett = new Int32Array(n).fill(-1), lagpunkter = [];
    const ko = new Int32Array(n);
    for (let q0 = 0; q0 < n; q0++) {
      if (etikett[q0] !== -1 || djup[q0] < minDjup) continue;
      const id = lagpunkter.length;
      let a = 0, b = 0, maxD = 0, maxQ = q0, vol = 0, celler = 0;
      ko[b++] = q0; etikett[q0] = id;
      while (a < b) {
        const q = ko[a++];
        celler++; vol += djup[q] * s * s;
        if (djup[q] > maxD) { maxD = djup[q]; maxQ = q; }
        const i = q % W, j = (q / W) | 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
          const p = jj * W + ii;
          if (etikett[p] === -1 && djup[p] >= minDjup) { etikett[p] = id; ko[b++] = p; }
        }
      }
      const x = g.x0 + (maxQ % W) * s, y = g.y1 - ((maxQ / W) | 0) * s;
      lagpunkter.push({ id, yta: celler * s * s, maxDjup: maxD, volym: vol, x, y, niva: platt.f[maxQ] });
    }
    const behall = lagpunkter.filter(l => l.yta >= minYta && (!r || (l.x >= r.xmin && l.x <= r.xmax && l.y >= r.ymin && l.y <= r.ymax)));
    const behallId = new Set(behall.map(l => l.id));
    const mask = new Uint8Array(n);
    for (let q = 0; q < n; q++) if (etikett[q] >= 0 && behallId.has(etikett[q])) mask[q] = 1;
    behall.forEach(l => { l.konturer = []; });
    const konturer = A().maskKonturer(g, mask, 0.3);
    // konturen hör till den lågpunkt vars djupaste punkt ligger inuti den
    konturer.forEach(k => {
      const l = behall.find(lp => inuti(k.pts, lp.x, lp.y)) || behall[0];
      if (l) l.konturer.push(k.pts);
    });
    // flödesvägar: D8 på den lutande fyllda ytan, ackumulerad yta
    const lut = fyll(z, W, H, 1e-4);
    const ner = new Int32Array(n).fill(-1);
    for (let q = 0; q < n; q++) {
      const fq = lut.f[q];
      if (!(fq === fq)) continue;
      const i = q % W, j = (q / W) | 0;
      let bast = 0, bq = -1;
      for (const [di, dj] of GRANNAR) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const p = jj * W + ii, fp = lut.f[p];
        if (!(fp === fp)) continue;
        const fall = (fq - fp) / ((di && dj) ? Math.SQRT2 : 1);
        if (fall > bast) { bast = fall; bq = p; }
      }
      ner[q] = bq;
    }
    const ack = new Float32Array(n).fill(s * s);
    for (let k = lut.ordning.length - 1; k >= 0; k--) {
      const q = lut.ordning[k];
      if (ner[q] >= 0) ack[ner[q]] += ack[q];
    }
    const T0 = troskel || Math.max(400, n * s * s * 0.004);
    const upp = new Uint8Array(n);
    for (let q = 0; q < n; q++) if (ack[q] >= T0 && ner[q] >= 0) upp[ner[q]] = 1;
    const sedd = new Uint8Array(n), floden = [];
    for (let q0 = 0; q0 < n; q0++) {
      if (ack[q0] < T0 || upp[q0]) continue;           // börja i källor
      const pts = [];
      let q = q0, maxAck = 0;
      while (q >= 0) {
        pts.push([g.x0 + (q % W) * s, g.y1 - ((q / W) | 0) * s]);
        maxAck = Math.max(maxAck, ack[q]);
        if (sedd[q]) break;
        sedd[q] = 1;
        q = ner[q];
      }
      if (pts.length >= 3) floden.push({ pts: T().forenkla(pts, s * 0.4), ack: maxAck });
    }
    return { W, H, s, x0: g.x0, y1: g.y1, djup, lagpunkter: behall, floden, troskel: T0 };
  }
  function inuti(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  /**
   * Rutnät för en bild av utsnittet r med s meter per pixel (högst maxPx per sida).
   * x0, y1 är mitten av övre vänstra pixeln, som i en världsfil.
   */
  function bildRutnat(r, s, maxPx = 8192) {
    while (Math.max((r.xmax - r.xmin) / s, (r.ymax - r.ymin) / s) > maxPx) s *= 2;
    const W = Math.max(1, Math.round((r.xmax - r.xmin) / s)), H = Math.max(1, Math.round((r.ymax - r.ymin) / s));
    return { W, H, s, x0: r.xmin + s / 2, y1: r.ymax - s / 2 };
  }
  /**
   * Lutningen som ogenomskinlig bild (vit bakgrund, för JPEG) över utsnittet r.
   * Klasserna ritas med full färg, en kvadrat per nod, s meter per pixel.
   */
  function lutningBild(lt, r, s = 0.25) {
    const b = bildRutnat(r, s);
    const c = document.createElement('canvas'); c.width = b.W; c.height = b.H;
    const cx = c.getContext('2d');
    cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, b.W, b.H);
    const k = lt.s / b.s;
    for (let j = 0; j < lt.H; j++) for (let i = 0; i < lt.W; i++) {
      const kl = lt.klass[j * lt.W + i];
      if (kl === 255) continue;
      cx.fillStyle = `rgb(${LUTNING[kl].rgb.join(',')})`;
      // noden ligger mitt i sin kvadrat
      const px = (lt.x0 + i * lt.s - lt.s / 2 - r.xmin) / b.s, py = (r.ymax - (lt.y1 - j * lt.s) - lt.s / 2) / b.s;
      cx.fillRect(Math.floor(px), Math.floor(py), Math.ceil(k) + 1, Math.ceil(k) + 1);
    }
    return Object.assign(b, { canvas: c });
  }
  /** Lågpunkter och flödesvägar som ogenomskinlig bild (vit bakgrund) över utsnittet r. */
  function skyfallBild(sk, r, s = 0.25) {
    const b = bildRutnat(r, s);
    const c = document.createElement('canvas'); c.width = b.W; c.height = b.H;
    const cx = c.getContext('2d');
    cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, b.W, b.H);
    const P = ([x, y]) => [(x - r.xmin) / b.s, (r.ymax - y) / b.s];
    const vag = (pts, stang) => {
      cx.beginPath();
      pts.forEach((p, i) => { const [x, y] = P(p); if (i) cx.lineTo(x, y); else cx.moveTo(x, y); });
      if (stang) cx.closePath();
    };
    cx.lineJoin = 'round'; cx.lineCap = 'round';
    cx.fillStyle = 'rgb(127,178,224)'; cx.strokeStyle = 'rgb(31,111,178)'; cx.lineWidth = Math.max(1, 0.15 / b.s);
    sk.lagpunkter.forEach(l => l.konturer.forEach(kt => { vag(kt, true); cx.fill('evenodd'); cx.stroke(); }));
    const T0 = sk.troskel || 400;
    sk.floden.forEach(f => { cx.lineWidth = Math.max(1.5, (f.ack > 4 * T0 ? 0.9 : 0.55) / b.s); vag(f.pts, false); cx.stroke(); });
    return Object.assign(b, { canvas: c });
  }
  function dxfSkyfall(sk, r, dx, dy) {
    const o = [];
    sk.lagpunkter.forEach((l, i) => {
      l.konturer.forEach(k => o.push({ typ: 'pl', lager: 'SKYFALL_LAGPUNKT', sluten: true, pts: k }));
      o.push({ typ: 'text', lager: 'SKYFALL_TEXT', x: l.x, y: l.y, h: 1, text: `L${i + 1} ${l.maxDjup.toFixed(2).replace('.', ',')} m` });
    });
    sk.floden.forEach(f => o.push({ typ: 'pl', lager: 'SKYFALL_FLODESVAG', pts: f.pts }));
    o.push(ram(r));
    return D().skriv({ SKYFALL_LAGPUNKT: 5, SKYFALL_FLODESVAG: 4, SKYFALL_TEXT: 5, UTSNITT: 3 }, o, { dx, dy, ext: r });
  }

  // ------------------------------------------------------------------
  // Skissade volymer
  // ------------------------------------------------------------------
  /**
   * Volym: { namn, fotavtryck: [[x,y],...] (zon), golv (RH 2000), takfot (m över golv),
   *          takform: 'platt'|'pulpet'|'sadel'|'valm', taklutning (grader), nockriktning (grader från x-axeln) }
   * Höjd på taket i en punkt inom fotavtrycket, i RH 2000.
   */
  function takhojd(v, x, y) {
    // kroppar som bara går att räkna ur meshen (0.17.0: brutet tak, valv, pyramid, gård, mur, sfär …)
    const V3 = typeof Volym3D !== 'undefined' ? Volym3D : (typeof require === 'function' ? require('./volym3d.js') : null);
    if (V3 && V3.nyForm && V3.nyForm(v)) return V3.hojdVid(v, x, y);
    const bas = v.golv + v.takfot;
    if (!v.takform || v.takform === 'platt' || !(v.taklutning > 0)) return bas;
    const t = Math.tan(v.taklutning * RAD);
    const vinkel = (v.nockriktning != null ? v.nockriktning : langsida(v.fotavtryck)) * RAD;
    const ux = Math.cos(vinkel), uy = Math.sin(vinkel);              // längs nocken
    const tvar = p => -(p[0]) * uy + p[1] * ux, langs = p => p[0] * ux + p[1] * uy;
    const tv = v.fotavtryck.map(tvar), lg = v.fotavtryck.map(langs);
    const tmin = Math.min(...tv), tmax = Math.max(...tv), lmin = Math.min(...lg), lmax = Math.max(...lg);
    const d = tvar([x, y]), l = langs([x, y]);
    if (v.takform === 'pulpet') return bas + (tmax - d) * t;
    const mitt = (tmin + tmax) / 2, halv = (tmax - tmin) / 2;
    let h = (halv - Math.abs(d - mitt)) * t;
    if (v.takform === 'valm') h = Math.min(h, (Math.min(l - lmin, lmax - l)) * t);
    return bas + Math.max(0, h);
  }
  /** Riktningen på fotavtryckets längsta sida, i grader. */
  function langsida(p) {
    let best = 0, ang = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > best) { best = l; ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; }
    }
    return ang;
  }
  const nockhojd = v => {
    let m = v.golv + v.takfot;
    const xs = v.fotavtryck.map(p => p[0]), ys = v.fotavtryck.map(p => p[1]);
    const r = { xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(...ys), ymax: Math.max(...ys) };
    for (let x = r.xmin; x <= r.xmax; x += 0.5) for (let y = r.ymin; y <= r.ymax; y += 0.5) if (inuti(v.fotavtryck, x, y)) m = Math.max(m, takhojd(v, x, y));
    return m;
  };
  /**
   * Bränner in volymerna i ett nodrutnät: z = max(z, tak) inom fotavtrycket.
   * Med spärr = true används takfotshöjden (för vatten räcker att huset står där).
   */
  function branInVolymer(g, z, volymer, { spar = false } = {}) {
    const ut = Float32Array.from(z);
    const V3 = typeof Volym3D !== 'undefined' ? Volym3D : (typeof require === 'function' ? require('./volym3d.js') : null);
    for (const v of volymer) {
      // en innergård (0.17.0) är inget hus: hålen i fotavtrycket hoppas över
      const gard = V3 && V3.nyForm && V3.nyForm(v) ? V3.harledd(v).ringar.flatMap(pol => pol.slice(1)) : null;
      const xs = v.fotavtryck.map(p => p[0]), ys = v.fotavtryck.map(p => p[1]);
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - g.x0) / g.s)), i1 = Math.min(g.W - 1, Math.ceil((Math.max(...xs) - g.x0) / g.s));
      const j0 = Math.max(0, Math.floor((g.y1 - Math.max(...ys)) / g.s)), j1 = Math.min(g.H - 1, Math.ceil((g.y1 - Math.min(...ys)) / g.s));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = g.x0 + i * g.s, y = g.y1 - j * g.s;
        if (!inuti(v.fotavtryck, x, y) || (gard && gard.some(r => inuti(r, x, y)))) continue;
        const h = spar ? v.golv + v.takfot : takhojd(v, x, y);
        const q = j * g.W + i;
        if (!(ut[q] >= h)) ut[q] = h;
      }
    }
    return ut;
  }
  /**
   * Skissens volymer som DXF: fotavtryck och takfot som polylinjer och, sedan 0.13.0, volymen som ytor
   * (3DFACE) på lagret SKISS_VOLYM: väggar från golvet till takfoten, taket som plana takfall och
   * gavlar (Volym3D.takytor) eller platt. Då syns skissen som volymer i ritprogrammets 3D-vy.
   */
  function dxfVolymer(volymer, r, dx, dy, dz) {
    const o = [], V3 = typeof Volym3D !== 'undefined' ? Volym3D : (typeof require === 'function' ? require('./volym3d.js') : null);
    volymer.forEach(v => {
      if (!(v.golv === v.golv) || v.golv == null || !v.fotavtryck || v.fotavtryck.length < 3) return;
      o.push({ typ: 'pl', lager: 'SKISS_FOTAVTRYCK', sluten: true, pts: v.fotavtryck, z: v.golv });
      o.push({ typ: 'pl', lager: 'SKISS_TAKFOT', sluten: true, pts: v.fotavtryck, z: v.golv + v.takfot });
      o.push(...volymYtor(v, V3));
      const c = tyngdpunkt(v.fotavtryck);
      o.push({ typ: 'text', lager: 'SKISS_TEXT', x: c[0], y: c[1], z: v.golv, h: 1, text: `${v.namn || 'Volym'} FG ${hojdText(v.golv, dz)}` });
    });
    o.push(ram(r));
    return D().skriv({ SKISS_VOLYM: 30, SKISS_FOTAVTRYCK: 6, SKISS_TAKFOT: 6, SKISS_TEXT: 6, UTSNITT: 3 }, o, { dx, dy, dz, ext: r });
  }
  /** Väggar och tak som 3DFACE. Utan Volym3D, eller för inbuktade fotavtryck med lutande tak, blir taket platt på takfotens höjd. */
  function volymYtor(v, V3) {
    const ut = [], fot = v.fotavtryck, z0 = v.golv, z1 = v.golv + v.takfot, L = 'SKISS_VOLYM';
    for (let i = 0; i < fot.length; i++) {
      const a = fot[i], b = fot[(i + 1) % fot.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
      ut.push({ typ: 'yta', lager: L, pts: [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]] });
    }
    const tak = V3 && V3.takytor ? V3.takytor(v) : null;
    if (tak) {
      const p = tak.pos, q = k => [p[3 * k], p[3 * k + 1], p[3 * k + 2]];
      for (let i = 0; i + 2 < tak.index.length; i += 3) ut.push({ typ: 'yta', lager: L, pts: [q(tak.index[i]), q(tak.index[i + 1]), q(tak.index[i + 2])] });
    } else {
      for (const t of trianglar(fot)) ut.push({ typ: 'yta', lager: L, pts: t.map(p => [p[0], p[1], z1]) });
    }
    return ut;
  }
  /** Triangulering av en enkel polygon (öronklippning), för platta tak och golv. */
  function trianglar(pts) {
    let p = pts.slice();
    if (p.length > 3 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-9) p.pop();
    const o = p[0], yta2 = p.reduce((s, q, i) => { const b = p[(i + 1) % p.length]; return s + (q[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (q[1] - o[1]); }, 0);
    if (yta2 < 0) p = p.reverse();
    const kors = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inne = (q, a, b, c) => kors(a, b, q) >= 0 && kors(b, c, q) >= 0 && kors(c, a, q) >= 0;
    const ut = [];
    let varv = 0;
    while (p.length > 3 && varv < 10000) {
      varv++;
      let klippt = false;
      for (let i = 0; i < p.length; i++) {
        const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
        if (kors(a, b, c) <= 1e-12) continue;
        if (p.some(q => q !== a && q !== b && q !== c && inne(q, a, b, c))) continue;
        ut.push([a, b, c]); p.splice(i, 1); klippt = true; break;
      }
      if (!klippt) break;
    }
    if (p.length === 3) ut.push(p);
    return ut;
  }
  function tyngdpunkt(p) {
    // relativt första hörnet: zonens stora koordinater ger annars avrundningsfel på metern (0.10.0)
    const [ox, oy] = p[0];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < p.length; i++) {
      const x0 = p[i][0] - ox, y0 = p[i][1] - oy, x1 = p[(i + 1) % p.length][0] - ox, y1 = p[(i + 1) % p.length][1] - oy, k = x0 * y1 - x1 * y0;
      a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
    }
    if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
    return [ox + cx / (3 * a), oy + cy / (3 * a)];
  }
  const area = p => Math.abs(p.reduce((s, q, i) => { const b = p[(i + 1) % p.length], o = p[0]; return s + (q[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (q[1] - o[1]); }, 0) / 2);

  /** Slutna polylinjer ur en DXF (LWPOLYLINE och POLYLINE) som fotavtryck. */
  function lasDxfFotavtryck(text) {
    const rader = text.split(/\r?\n/).map(x => x.trim());
    const ut = [];
    let ent = null, vtx = null;
    const klar = () => { if (ent && ent.sluten && ent.pts.length >= 3) ut.push(ent); ent = null; vtx = null; };
    for (let i = 0; i + 1 < rader.length; i += 2) {
      const k = rader[i], v = rader[i + 1];
      if (k === '0') {
        if (ent && ent.typ === 'LWPOLYLINE') klar();
        if (v === 'LWPOLYLINE' || v === 'POLYLINE') { klar(); ent = { typ: v, pts: [], sluten: false, lager: '' }; }
        else if (v === 'VERTEX' && ent && ent.typ === 'POLYLINE') vtx = [NaN, NaN];
        else if (v === 'SEQEND' && ent && ent.typ === 'POLYLINE') klar();
        else if (ent && ent.typ === 'POLYLINE' && v !== 'VERTEX') { /* annat inuti polylinjen ignoreras */ }
        continue;
      }
      if (!ent) continue;
      if (vtx) {
        if (k === '10') vtx[0] = Number(v);
        else if (k === '20') { vtx[1] = Number(v); ent.pts.push(vtx); vtx = [NaN, NaN]; }
        continue;
      }
      if (k === '8') ent.lager = v;
      else if (k === '70') ent.sluten = (Number(v) & 1) === 1;
      else if (k === '10' && ent.typ === 'LWPOLYLINE') ent.pts.push([Number(v), NaN]);
      else if (k === '20' && ent.typ === 'LWPOLYLINE' && ent.pts.length) ent.pts[ent.pts.length - 1][1] = Number(v);
    }
    klar();
    return ut.map(e => {
      let pts = e.pts.filter(q => isFinite(q[0]) && isFinite(q[1]));
      if (pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
      return { lager: e.lager, pts };
    }).filter(e => e.pts.length >= 3 && area(e.pts) >= 4);
  }

  // ------------------------------------------------------------------
  // Strandskydd: avstånd till vatten (indikation)
  // ------------------------------------------------------------------
  function avstandSegmentRuta(a, b, r) {
    const inne = p => p[0] >= r.xmin && p[0] <= r.xmax && p[1] >= r.ymin && p[1] <= r.ymax;
    if (inne(a) || inne(b)) return 0;
    const kanter = [[[r.xmin, r.ymin], [r.xmax, r.ymin]], [[r.xmax, r.ymin], [r.xmax, r.ymax]], [[r.xmax, r.ymax], [r.xmin, r.ymax]], [[r.xmin, r.ymax], [r.xmin, r.ymin]]];
    let m = Infinity;
    for (const [c, d] of kanter) {
      if (korsar(a, b, c, d)) return 0;
      m = Math.min(m, punktSegment(a, c, d), punktSegment(b, c, d), punktSegment(c, a, b), punktSegment(d, a, b));
    }
    return m;
  }
  function punktSegment(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function korsar(a, b, c, d) {
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
  }
  /** vatten: [{ typ, namn, pts, yta }] i zonen. Returnerar närmaste avstånd och objekt. */
  function narmasteVatten(r, vatten) {
    let bast = { avstand: Infinity, objekt: null };
    for (const v of vatten) {
      const p = v.pts;
      for (let i = 0; i + 1 < p.length; i++) {
        const d = avstandSegmentRuta(p[i], p[i + 1], r);
        if (d < bast.avstand) bast = { avstand: d, objekt: v };
      }
      if (v.yta && v.sluten !== false && p.length > 2) {
        const c = [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2];
        if (inuti(p, c[0], c[1])) bast = { avstand: 0, objekt: v };
      }
    }
    return bast;
  }

  // ------------------------------------------------------------------
  // Strandskydd enligt reglerna från 1 juli 2025 (0.13.5)
  // ------------------------------------------------------------------
  /** Insjöar mindre än så (m²) har inget generellt strandskydd sedan 1 juli 2025. */
  const SMA_SJO = 10000;
  /**
   * Om vattnet har generellt strandskydd. Ger { skydd, skal }. Bäckar (OSM waterway=stream) antas vara
   * högst 2 m breda, anlagt vatten antas anlagt efter juni 1975; båda med en förklaring.
   * Sjöns yta räknas bara när ringen är hel (en bit av en stor sjö i OSM är inte sluten).
   */
  function strandKlass(v) {
    if (v.inre) return { skydd: true, skal: '' };   // en ö i en sjö (0.16.6): stranden hör till sjön
    if (v.typ === 'bäck') return { skydd: false, skal: 'bäck, troligen högst 2 m bred' };
    if (v.typ === 'anlagt') return { skydd: false, skal: 'anlagt vatten, strandskydd bara om det fanns före juli 1975' };
    if (v.typ === 'sjö' && v.yta && v.sluten !== false && v.pts.length > 2) {
      const a = area(v.pts);
      if (a < SMA_SJO) return { skydd: false, skal: `sjö under 1 ha (${Math.round(a)} m²)` };
    }
    return { skydd: true, skal: '' };
  }
  /**
   * vatten: [{ typ, namn, pts, yta, sluten }] i zonen. Ger närmaste skyddade vatten
   * { avstand, objekt }, närmaste vatten utan skydd inom 100 m (ovrigt) och, med zoner: true,
   * linjerna 100 och 300 m från det skyddade vattnet ({ m100, m300 }, polylinjer i zonen).
   */
  function strandskydd(r, vatten, { zoner = false, dem = null } = {}) {
    const klassade = vatten.map(v => Object.assign({}, v, strandKlass(v), { kallObjekt: v }));
    let skyddade = klassade.filter(v => v.skydd);
    let n = narmasteVatten(r, skyddade);
    const o = narmasteVatten(r, klassade.filter(v => !v.skydd));
    const ut = { avstand: n.avstand, objekt: n.objekt, ovrigt: o.objekt && o.avstand <= 100 ? { avstand: o.avstand, objekt: o.objekt } : null };
    ut.iVatten = new Set();
    if (zoner && skyddade.length && n.avstand <= 300) {
      ut.zoner = strandZoner(r, skyddade, { dem });
      // mittlinjer i ett vatten som är fyllt räknas inte, inte heller till närmaste vatten (0.16.7, ES)
      if (ut.zoner.iVatten.length) {
        for (const v of ut.zoner.iVatten) ut.iVatten.add(v.kallObjekt);
        const kvar = skyddade.filter(v => !ut.iVatten.has(v.kallObjekt));
        if (kvar.length) { n = narmasteVatten(r, kvar); ut.avstand = n.avstand; ut.objekt = n.objekt; }
      }
      delete ut.zoner.iVatten;
    }
    if (ut.objekt) { ut.objekt = Object.assign({}, ut.objekt); delete ut.objekt.kallObjekt; }
    if (ut.ovrigt && ut.ovrigt.objekt) { ut.ovrigt.objekt = Object.assign({}, ut.ovrigt.objekt); delete ut.ovrigt.objekt.kallObjekt; }
    return ut;
  }
  /** Exakt euklidiskt avstånd i en dimension (Felzenszwalb & Huttenlocher), f = kvadrerat avstånd. */
  function edt1(f, n, d, v, z) {
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
  }
  /**
   * Vattnet bakom en klippt strand (0.16.5, DX). En stor sjö kommer från OpenStreetMap som strandbitar
   * utan ytan, så avståndsfältet räknade 100 m åt båda hållen, också ut i sjön. Bitarna förlängs ut
   * över rutnätets kant och blir väggar; ytorna mellan dem färgas omväxlande land och vatten, med
   * utsnittets mitt som land (där byggs det). Vattnet får avståndet 0. Går färgningen inte ihop (en bit
   * som inte delar rutnätet i två) fylls inget, och stranden räknas som en linje som förut.
   * Sedan 0.16.6 färgas ett vatten i taget (bitarna har samma id), med vattnets hela ringar (öar) som väggar.
   */
  function fyllKlipptVatten(f, g, bitar, mitt, ringar = [], dem = null) {
    const { W, H, s, x0, y1 } = g, N = W * H;
    bitar = fogaBitar(bitar, s);
    const vagg = new Uint8Array(N);
    const sattV = (x, y) => { const i = Math.round((x - x0) / s), j = Math.round((y1 - y) / s); if (i >= 0 && i < W && j >= 0 && j < H) vagg[j * W + i] = 1; };
    const langd = (W + H) * s * 2;
    const linje = (A, B) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.ceil(l / (s / 2))); for (let t = 0; t <= n; t++) sattV(A[0] + (B[0] - A[0]) * t / n, A[1] + (B[1] - A[1]) * t / n); };
    const forlang = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [b[0] + dx / l * langd, b[1] + dy / l * langd]; };
    for (const p of bitar) {
      if (p.length < 2) continue;
      for (let a = 0; a + 1 < p.length; a++) linje(p[a], p[a + 1]);
      linje(p[p.length - 1], forlang(p[p.length - 2], p[p.length - 1]));
      linje(p[0], forlang(p[1], p[0]));
    }
    // hela ringar i samma vatten (öar, 0.16.6) är också väggar
    for (const p of ringar) for (let a = 0; a < p.length; a++) linje(p[a], p[(a + 1) % p.length]);
    // ytorna mellan väggarna (4-grannar, så att en diagonal vägg håller tätt)
    const etikett = new Int32Array(N).fill(-1), ko = new Int32Array(N);
    let antal = 0;
    for (let start = 0; start < N; start++) {
      if (vagg[start] || etikett[start] >= 0) continue;
      let h = 0, t = 0; ko[t++] = start; etikett[start] = antal;
      while (h < t) {
        const k = ko[h++], i = k % W, j = (k - i) / W;
        const prova = q => { if (!vagg[q] && etikett[q] < 0) { etikett[q] = antal; ko[t++] = q; } };
        if (i > 0) prova(k - 1); if (i + 1 < W) prova(k + 1); if (j > 0) prova(k - W); if (j + 1 < H) prova(k + W);
      }
      antal++;
    }
    if (antal < 2) return false;
    // grannar över en vägg: väggrutor med exakt två ytor runt sig
    const grannar = Array.from({ length: antal }, () => new Set());
    for (let k = 0; k < N; k++) {
      if (!vagg[k]) continue;
      const i = k % W, j = (k - i) / W, runt = new Set();
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && ii < W && jj >= 0 && jj < H && etikett[jj * W + ii] >= 0) runt.add(etikett[jj * W + ii]);
      }
      if (runt.size === 2) { const [a, b] = runt; grannar[a].add(b); grannar[b].add(a); }
    }
    // utsnittets mitt är land; närmaste yta om mitten ligger på en vägg
    let mi = Math.max(0, Math.min(W - 1, Math.round((mitt[0] - x0) / s))), mj = Math.max(0, Math.min(H - 1, Math.round((y1 - mitt[1]) / s)));
    let land = etikett[mj * W + mi];
    for (let rad = 1; land < 0 && rad < Math.max(W, H); rad++) {
      for (let dj = -rad; dj <= rad && land < 0; dj++) for (let di = -rad; di <= rad && land < 0; di++) {
        const ii = mi + di, jj = mj + dj;
        if (ii >= 0 && ii < W && jj >= 0 && jj < H && etikett[jj * W + ii] >= 0) land = etikett[jj * W + ii];
      }
    }
    if (land < 0) return false;
    const farg = new Int8Array(antal).fill(-1);
    farg[land] = 0;
    const ko2 = [land];
    while (ko2.length) {
      const a = ko2.shift();
      for (const b of grannar[a]) {
        if (farg[b] < 0) { farg[b] = 1 - farg[a]; ko2.push(b); }
        else if (farg[b] === farg[a]) return false;
      }
    }
    // Höjdmodellen avgör vilken färg som är vatten när den säger något tydligt (0.16.7, ES): en sjö är plan i
    // Lantmäteriets markmodell, land är det inte. Annars gäller utsnittets mitt (den kan ligga i sjön).
    const vattenFarg = dem ? planastFarg(dem, g, etikett, farg) : -1;
    const vf = vattenFarg >= 0 ? vattenFarg : 1;
    for (let k = 0; k < N; k++) if (etikett[k] >= 0 && farg[etikett[k]] === vf) f[k] = 0;
    return true;
  }
  /** Bitar av samma vatten som möts i ändarna fogas (inom en ruta), så att ingen ände förlängs mitt i stranden. */
  function fogaBitar(bitar, s) {
    const kvar = bitar.filter(p => p && p.length >= 2).map(p => p.slice());
    const nara = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= s;
    const ut = [];
    while (kvar.length) {
      let l = kvar.shift(), vaxte = true;
      while (vaxte) {
        vaxte = false;
        for (let i = 0; i < kvar.length; i++) {
          const m = kvar[i], A = l[0], B = l[l.length - 1];
          if (nara(m[0], B)) l = l.concat(m.slice(1));
          else if (nara(m[m.length - 1], B)) l = l.concat(m.slice(0, -1).reverse());
          else if (nara(m[m.length - 1], A)) l = m.slice(0, -1).concat(l);
          else if (nara(m[0], A)) l = m.slice(1).reverse().concat(l);
          else continue;
          kvar.splice(i, 1); vaxte = true; break;
        }
      }
      ut.push(l);
    }
    return ut;
  }
  /**
   * Den färg (0 eller 1) vars rutor i höjdmodellen är plana: minst 60 % inom 0,15 m från färgens vanligaste
   * höjd, och minst 25 procentenheter mer än den andra färgen. Annars −1 (vet inte).
   */
  function planastFarg(dem, g, etikett, farg) {
    const hojder = [[], []];
    const { W, H, s, x0, y1 } = g;
    const steg = Math.max(1, Math.round(s / dem.s));
    for (let j = 0; j < dem.H; j += steg) for (let i = 0; i < dem.W; i += steg) {
      const z = dem.z[j * dem.W + i];
      if (!Number.isFinite(z) || z < -1000) continue;
      const x = dem.x0 + i * dem.s, y = dem.y1 - j * dem.s;
      const gi = Math.round((x - x0) / s), gj = Math.round((y1 - y) / s);
      if (gi < 0 || gi >= W || gj < 0 || gj >= H) continue;
      const e = etikett[gj * W + gi];
      if (e < 0 || farg[e] < 0) continue;
      hojder[farg[e]].push(z);
    }
    const andel = hs => {
      if (hs.length < 50) return null;
      const n = new Map();
      for (const z of hs) { const k = Math.round(z * 10); n.set(k, (n.get(k) || 0) + 1); }
      let bast = 0, bk = 0;
      for (const [k, c] of n) { const t = c + (n.get(k - 1) || 0) + (n.get(k + 1) || 0); if (t > bast) { bast = t; bk = k; } }
      return bast / hs.length;
    };
    const a0 = andel(hojder[0]), a1 = andel(hojder[1]);
    if (a0 == null || a1 == null) {
      if (a0 != null && a0 >= 0.8) return 0;   // bara den ena färgen ligger i höjdmodellen
      if (a1 != null && a1 >= 0.8) return 1;
      return -1;
    }
    if (a0 >= 0.6 && a0 - a1 >= 0.25) return 0;
    if (a1 >= 0.6 && a1 - a0 >= 0.25) return 1;
    return -1;
  }
  /** Vattendrag som är ritade som linje (OSM waterway): en mittlinje, inte en strand. */
  const arMittlinje = v => !v.yta && /^(vattendrag|kanal|bäck)$/.test(v.typ || '');
  /**
   * Linjerna 100 och 300 m från vattnet, ur ett avståndsfält över utsnittet + 300 m.
   * opt.dem: höjdmodellen över utsnittet ({ W, H, s, x0, y1, z }), som avgör vilken sida av en klippt
   * strand som är vatten. Ger också iVatten: de vatten (ur listan) som är en mittlinje i ett vatten som
   * redan är fyllt (en å med både strandlinjer och mittlinje i OpenStreetMap, 0.16.7, ES); de räknas inte.
   */
  function strandZoner(r, vatten, opt = {}) {
    const M = 300, ex = { xmin: r.xmin - M, ymin: r.ymin - M, xmax: r.xmax + M, ymax: r.ymax + M };
    const bx = ex.xmax - ex.xmin, by = ex.ymax - ex.ymin;
    const s = Math.max(2, Math.ceil(Math.sqrt(bx * by / 1e6)));
    const W = Math.ceil(bx / s) + 1, H = Math.ceil(by / s) + 1, x0 = ex.xmin, y1 = ex.ymax;
    const f = new Float64Array(W * H).fill(1e20);   // 1e20 = inget vatten (Infinity ger NaN i edt1)
    const yta = new Float64Array(W * H).fill(1e20); // vattnets ytor (fyllda), för att känna igen mittlinjer
    const satt = (x, y) => { const i = Math.round((x - x0) / s), j = Math.round((y1 - y) / s); if (i >= 0 && i < W && j >= 0 && j < H) f[j * W + i] = 0; };
    const klippta = new Map(), ytor = new Map();
    vatten.forEach((v, nr) => {
      const p = v.pts;
      // per vatten (0.16.6, BG): ett vatten i taget, så att två vatten som möts inte gör färgningen omöjlig
      const id = v.id != null ? String(v.id) : (v.yta && v.sluten === false ? '#' : '#' + nr);   // utan id: bitarna tillsammans, som förut
      if (v.yta && v.sluten === false) { if (!klippta.has(id)) klippta.set(id, []); klippta.get(id).push(p); }
      if (v.yta && v.sluten !== false && p.length > 2) { if (!ytor.has(id)) ytor.set(id, []); ytor.get(id).push(p); }
    });
    const mitt = [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2];
    let fel = 0;
    // ett klippt vatten färgas med sina hela ringar (öar) som väggar; går det inte fylls ringarna som förut
    for (const [id, bitar] of klippta) {
      if (fyllKlipptVatten(yta, { W, H, s, x0, y1 }, bitar, mitt, ytor.get(id) || [], opt.dem)) ytor.delete(id); else fel++;
    }
    // fyll ytorna rad för rad, jämnt–udda över vattnets alla ringar, så att öarna blir land (0.16.6)
    for (const ringar of ytor.values()) {
      for (let j = 0; j < H; j++) {
        const y = y1 - j * s, xs = [];
        for (const p of ringar) for (let a = 0; a < p.length; a++) {
          const A = p[a], B = p[(a + 1) % p.length];
          if ((A[1] > y) !== (B[1] > y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1]));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const i0 = Math.max(0, Math.ceil((xs[k] - x0) / s)), i1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / s));
          for (let i = i0; i <= i1; i++) yta[j * W + i] = 0;
        }
      }
    }
    // en mittlinje som till största delen ligger i ett fyllt vatten är ingen strand (ES)
    const iYta = (x, y) => { const i = Math.round((x - x0) / s), j = Math.round((y1 - y) / s); return i >= 0 && i < W && j >= 0 && j < H && yta[j * W + i] === 0; };
    const iVatten = [];
    vatten.forEach(v => {
      const p = v.pts;
      if (arMittlinje(v) && p.length >= 2) {
        let inne = 0, alla = 0;
        for (let a = 0; a + 1 < p.length; a++) {
          const A = p[a], B = p[a + 1], n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / s));
          for (let t = 0; t < n; t++) { const x = A[0] + (B[0] - A[0]) * t / n, y = A[1] + (B[1] - A[1]) * t / n; if (x < ex.xmin || x > ex.xmax || y < ex.ymin || y > ex.ymax) continue; alla++; if (iYta(x, y)) inne++; }
        }
        if (alla && inne / alla >= 0.6) { iVatten.push(v); return; }
      }
      // en del som inte är sluten (en strand som är klippt mot rutan, en bit av en relation) är en linje:
      // sträckan tillbaka till första punkten är ingen strand (0.16.3, B6)
      const kanter = v.yta && v.sluten !== false && p.length > 2 ? p.length : p.length - 1;
      for (let a = 0; a < kanter; a++) {
        const A = p[a], B = p[(a + 1) % p.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.ceil(l / (s / 2)));
        for (let t = 0; t <= n; t++) satt(A[0] + (B[0] - A[0]) * t / n, A[1] + (B[1] - A[1]) * t / n);
      }
    });
    for (let k = 0; k < W * H; k++) if (yta[k] === 0) f[k] = 0;

    // avståndsfältet: först kolumnerna, sedan raderna
    const n = Math.max(W, H), fi = new Float64Array(n), d = new Float64Array(n), vv = new Int32Array(n), zz = new Float64Array(n + 1);
    for (let i = 0; i < W; i++) {
      for (let j = 0; j < H; j++) fi[j] = f[j * W + i];
      edt1(fi, H, d, vv, zz);
      for (let j = 0; j < H; j++) f[j * W + i] = d[j];
    }
    const z = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) fi[i] = f[j * W + i];
      edt1(fi, W, d, vv, zz);
      for (let i = 0; i < W; i++) z[j * W + i] = Math.sqrt(d[i]) * s;
    }
    const g = { W, H, s, x0, y1, z };
    const linjer = niva => T().kurvorForNiva(g, niva).map(l => T().forenkla(l.pts, s / 2)).filter(p => p.length >= 2);
    // ytan inom 100 m som slutna ringar (0.17.6, HMK B.2.3): fältet med en ram av långa avstånd runt om, så att
    // kurvorna sluts längs rutans kant
    const W2 = W + 2, H2 = H + 2, z2 = new Float32Array(W2 * H2).fill(1e6);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) z2[(j + 1) * W2 + i + 1] = z[j * W + i];
    const g2 = { W: W2, H: H2, s, x0: x0 - s, y1: y1 + s, z: z2 };
    const yta100 = T().kurvorForNiva(g2, 100).map(l => T().forenkla(l.pts, s / 2)).filter(p => p.length >= 3);
    return { m100: linjer(100), m300: linjer(300), yta100, ofyllda: fel, iVatten };
  }
  // ------------------------------------------------------------------
  // Koordinatkryss (0.16.7, DR)
  // ------------------------------------------------------------------
  const KRYSS_STEG = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  /**
   * Kryss med jämna intervall inom rutan (zonens koordinater). Utan steg väljs det minsta steget som ger
   * högst maxAntal kryss längs den längsta sidan. Ger { steg, xs, ys }.
   */
  function koordinatkryss(r, { steg = null, maxAntal = 10 } = {}) {
    const L = Math.max(r.xmax - r.xmin, r.ymax - r.ymin);
    const st = steg || KRYSS_STEG.find(q => L / q <= maxAntal) || KRYSS_STEG[KRYSS_STEG.length - 1];
    const xs = [], ys = [];
    for (let x = Math.ceil(r.xmin / st - 1e-9) * st; x <= r.xmax + 1e-9; x += st) xs.push(x);
    for (let y = Math.ceil(r.ymin / st - 1e-9) * st; y <= r.ymax + 1e-9; y += st) ys.push(y);
    return { steg: st, xs, ys };
  }
  /**
   * DXF med koordinatkryssen över utsnittet (lagret KOORDINATKRYSS) och deras värden (KOORDINATKRYSS_TEXT):
   * östvärdet ovanför och nordvärdet till höger om varje kryss, i zonens koordinater.
   */
  function dxfKoordinatkryss(r, dx, dy, opt = {}) {
    const { steg, xs, ys } = koordinatkryss(r, opt);
    const a = steg / 20, h = steg / 40, o = [ram(r)];
    const tal = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    for (const x of xs) for (const y of ys) {
      o.push({ typ: 'pl', lager: 'KOORDINATKRYSS', pts: [[x - a, y], [x + a, y]] });
      o.push({ typ: 'pl', lager: 'KOORDINATKRYSS', pts: [[x, y - a], [x, y + a]] });
      o.push({ typ: 'text', lager: 'KOORDINATKRYSS_TEXT', x: x + h * 0.6, y: y + h * 0.6, h, text: 'E ' + tal(x) });
      o.push({ typ: 'text', lager: 'KOORDINATKRYSS_TEXT', x: x + h * 0.6, y: y - h * 1.6, h, text: 'N ' + tal(y) });
    }
    return D().skriv({ KOORDINATKRYSS: 7, KOORDINATKRYSS_TEXT: 7, UTSNITT: 3 }, o, { dx, dy, ext: r });
  }
  /** DXF med strandskyddets linjer och vattnet som räknas. */
  function dxfStrandskydd(s, vatten, r, dx, dy) {
    const o = [ram(r)];
    for (const v of vatten.filter(v => strandKlass(v).skydd)) o.push({ typ: 'pl', lager: 'STRANDSKYDD_VATTEN', pts: v.pts, sluten: !!(v.yta && v.sluten !== false) });
    if (s.zoner) {
      s.zoner.m100.forEach(p => o.push({ typ: 'pl', lager: 'STRANDSKYDD_100', pts: p }));
      s.zoner.m300.forEach(p => o.push({ typ: 'pl', lager: 'STRANDSKYDD_300', pts: p }));
    }
    return D().skriv({ STRANDSKYDD_VATTEN: 5, STRANDSKYDD_100: 4, STRANDSKYDD_300: 4, UTSNITT: 3 }, o, { dx, dy, ext: r });
  }

  return {
    hojdpunkter, dxfHojdpunkter, hojdText,
    LUTNING, lutning, lutningCanvas, lutningKonturer, dxfLutning,
    fyll, skyfall, dxfSkyfall, inuti, bildRutnat, lutningBild, skyfallBild,
    takhojd, nockhojd, branInVolymer, dxfVolymer, tyngdpunkt, area, langsida, lasDxfFotavtryck,
    narmasteVatten, strandKlass, strandskydd, dxfStrandskydd, SMA_SJO, koordinatkryss, dxfKoordinatkryss, fyllKlipptVatten,
  };
}));
