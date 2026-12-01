// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Byggnader, skiss och träd i sektionerna (0.17.3, EC): det som skärs av snittet och det som syns bakom det,
 * ut till siktdjupet.
 *
 * Sektionen går från a till b (zonens koordinater) och ritas så som den syns i blickriktningen: d är avståndet
 * längs linjen (åt höger), t djupet bort från snittet (vänster om a→b) och z höjden i RH 2000.
 *
 *   snitt  – där snittplanet skär kropparna och husen: slutna linjer (fylls i PDF:en)
 *   vy     – kropparnas och husens synliga kanter bakom snittet (veck, kanter och silhuetter för krökta ytor)
 *   markVy – terrängens överkant bakom snittet, där den syns ovanför marken i snittet
 *   trad   – träden i vy (stam och krona, Tradsymbol.vy) som står i snittet eller bakom det
 *
 * Skymt eller inte avgörs med en djupbuffert i (d, z): ytorna i kropparna och husen, terrängen inom siktdjupet
 * och snittytorna (på djupet 0, så att det som skurits är massivt). Träden skymmer inget, men skyms av hus och
 * terräng. Allt är ren geometri utan DOM, så att det kan testas i Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tradsymbol.js'));
  else root.Sektionsvy = factory(root.Tradsymbol);
}(typeof self !== 'undefined' ? self : this, function (TradsymbolMod) {
  'use strict';
  const TS = () => (typeof Tradsymbol !== 'undefined' ? Tradsymbol : TradsymbolMod);

  /** Kanterna i en mesh: veck (vinkel grader), kanter utan granne. mjuka trianglar (mesh.mjuk) ger bara silhuetten mot mot. */
  function kanter(mesh, { vinkel = 5, mjukVinkel = 35, mot = null } = {}) {
    const { pos, index } = mesh, mjuk = mesh.mjuk || [], nt = index.length / 3, N = [];
    const nyckel = k => `${Math.round(pos[k * 3] * 1000)},${Math.round(pos[k * 3 + 1] * 1000)},${Math.round(pos[k * 3 + 2] * 1000)}`;
    const kant = new Map();
    for (let t = 0; t < nt; t++) {
      const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2];
      const u = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]];
      const w = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
      N.push(l ? [n[0] / l, n[1] / l, n[2] / l] : null);
      if (!l) continue;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const kp = nyckel(p), kq = nyckel(q);
        if (kp === kq) continue;
        const k = kp < kq ? kp + '|' + kq : kq + '|' + kp;
        let e = kant.get(k);
        if (!e) kant.set(k, e = { p, q, t: [] });
        e.t.push(t);
      }
    }
    const cosV = Math.cos(vinkel * Math.PI / 180), cosM = Math.cos(mjukVinkel * Math.PI / 180), ut = [];
    const pt = k => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    for (const e of kant.values()) {
      let med = e.t.length !== 2;
      if (!med) {
        const [t1, t2] = e.t, n1 = N[t1], n2 = N[t2], d = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2];
        if (mjuk[t1] && mjuk[t2]) {
          med = d < cosM;
          if (!med && mot) { const s1 = n1[0] * mot[0] + n1[1] * mot[1] + n1[2] * mot[2], s2 = n2[0] * mot[0] + n2[1] * mot[1] + n2[2] * mot[2]; med = (s1 > 0) !== (s2 > 0); }
        } else med = d < cosV;
      }
      if (med) ut.push([pt(e.p), pt(e.q)]);
    }
    return ut;
  }

  /** Polygonen [[d, t, z], …] klippt mot t ≥ t0 (Sutherland–Hodgman). */
  function klippT(poly, t0, sida = 1) {
    const ut = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const ip = (p[1] - t0) * sida >= 0, iq = (q[1] - t0) * sida >= 0;
      if (ip) ut.push(p);
      if (ip !== iq) { const f = (t0 - p[1]) / (q[1] - p[1]); ut.push([p[0] + (q[0] - p[0]) * f, t0, p[2] + (q[2] - p[2]) * f]); }
    }
    return ut;
  }

  /**
   * Slår ihop sträckor [[d, z], [d, z]] till linjer där ändarna möts (mm). Slutna får sluten: true. Med tol > 0 fogas
   * också ändar som ligger närmare än tol (m), som väggarnas överkant och takets fot i ett hus med tak ur laserdatan.
   */
  function kedja(strackor, tol = 0) {
    const nyck = p => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
    const vid = new Map(), anv = new Uint8Array(strackor.length);
    strackor.forEach((s, i) => { for (const p of s) { const k = nyck(p); if (!vid.has(k)) vid.set(k, []); vid.get(k).push(i); } });
    /** Närmaste oanvända sträcka med en ände inom tol från p: [index, den andra änden]. */
    function nara(p) {
      const k = (vid.get(nyck(p)) || []).find(j => !anv[j]);
      if (k != null) { const s = strackor[k]; return [k, nyck(s[0]) === nyck(p) ? s[1] : s[0]]; }
      if (!(tol > 0)) return null;
      let bast = null, bd = tol;
      for (let j = 0; j < strackor.length; j++) {
        if (anv[j]) continue;
        for (let e = 0; e < 2; e++) { const q = strackor[j][e], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d <= bd) { bd = d; bast = [j, strackor[j][1 - e]]; } }
      }
      return bast;
    }
    const ut = [];
    for (let i = 0; i < strackor.length; i++) {
      if (anv[i]) continue;
      anv[i] = 1;
      const pts = [strackor[i][0], strackor[i][1]];
      for (const slut of [1, 0]) {
        for (;;) {
          const p = slut ? pts[pts.length - 1] : pts[0];
          if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= Math.max(tol, 1e-3)) break;
          const n = nara(p);
          if (!n) break;
          anv[n[0]] = 1;
          if (slut) pts.push(n[1]); else pts.unshift(n[1]);
        }
      }
      const sluten = pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= Math.max(tol, 1e-3);
      if (sluten) pts.pop();
      ut.push({ pts, sluten });
    }
    return ut;
  }

  /**
   * Sektionen med byggnader och träd.
   * opt: { a, b (zonen), djup (m), mark(x, y) → z (RH 2000, NaN utanför), kroppar: [{ mesh: { pos, index, mjuk }, slag, grupp }],
   *   trad: [{ x, y, zMark, hojd, krona, art }], tradsymbol, markSnitt: [[d, z]] (marken i snittet) }.
   * slag är 'skiss' (projektets kroppar) eller 'befintlig' (husen och omgivningen). Kroppar med samma grupp skärs som en
   * (ändarna fogas inom 0,35 m), till exempel ett hus med väggarna och taket ur laserdatan i olika mesh.
   * Ger { langd, djup, snitt: [{ slag, pts, sluten }], vy: [{ slag, pts }], markVy: [[[d, z], …]], trad: [{ pts, sluten, snitt }],
   *   tradlage: [{ d, z, krona, hojd, form, snitt, djup }] (0.17.4, GW: varje träd som syns, för blocken i DXF:en),
   *   antal: { kroppar, snitt, trad }, upplosning }.
   */
  function rita(opt) {
    const { a, b } = opt, djup = Math.max(0, +opt.djup || 0);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux;
    const DT = (x, y, z) => { const dx = x - a[0], dy = y - a[1]; return [dx * ux + dy * uy, dx * nx + dy * ny, z]; };
    const ut = { langd: L, djup, snitt: [], vy: [], markVy: [], trad: [], tradlage: [], antal: { kroppar: 0, snitt: 0, trad: 0 } };
    if (!(L > 0)) return ut;
    const MARG = 0.5;
    const inom = (d0, d1, t0, t1) => d1 >= -MARG && d0 <= L + MARG && t1 >= 0 && t0 <= djup;

    // kropparna i sektionens koordinater, de som når snittet eller området bakom det
    const kroppar = [];
    for (const k of opt.kroppar || []) {
      const { pos, index } = k.mesh || {};
      if (!pos || !index || !index.length) continue;
      const P = new Float64Array(pos.length);
      let d0 = Infinity, d1 = -Infinity, t0 = Infinity, t1 = -Infinity;
      for (let i = 0; i < pos.length; i += 3) {
        const q = DT(pos[i], pos[i + 1], pos[i + 2]);
        P[i] = q[0]; P[i + 1] = q[1]; P[i + 2] = q[2];
        if (q[0] < d0) d0 = q[0]; if (q[0] > d1) d1 = q[0]; if (q[1] < t0) t0 = q[1]; if (q[1] > t1) t1 = q[1];
      }
      if (!inom(d0, d1, t0, t1)) continue;
      kroppar.push({ k, P, index, t0, t1 });
    }
    // höjdområdet
    let zmin = Infinity, zmax = -Infinity;
    for (const q of opt.markSnitt || []) { if (q[1] < zmin) zmin = q[1]; if (q[1] > zmax) zmax = q[1]; }
    for (const { P } of kroppar) for (let i = 2; i < P.length; i += 3) { if (P[i] < zmin) zmin = P[i]; if (P[i] > zmax) zmax = P[i]; }
    const tradIn = (opt.trad || []).map(t => Object.assign({ q: DT(t.x, t.y, t.zMark) }, { t }))
      .filter(({ q, t }) => t.zMark === t.zMark && t.hojd > 0 && q[0] >= -t.krona / 2 && q[0] <= L + t.krona / 2 && q[1] >= -t.krona / 2 && q[1] <= djup);
    for (const { t } of tradIn) { if (t.zMark < zmin) zmin = t.zMark; if (t.zMark + t.hojd > zmax) zmax = t.zMark + t.hojd; }
    // terrängen inom siktdjupet, i ett rutnät längs och tvärs linjen
    const mark = opt.mark;
    const gs = Math.max(1, Math.min(4, Math.max(L, djup) / 400));
    const nd = Math.max(1, Math.ceil(L / gs)), nt = djup > 0 ? Math.max(1, Math.ceil(djup / gs)) : 0;
    const terr = nt && mark ? new Float64Array((nd + 1) * (nt + 1)).fill(NaN) : null;
    if (terr) {
      for (let j = 0; j <= nt; j++) for (let i = 0; i <= nd; i++) {
        const d = Math.min(L, i * gs), t = Math.min(djup, j * gs), z = mark(a[0] + ux * d + nx * t, a[1] + uy * d + ny * t);
        terr[j * (nd + 1) + i] = z;
        if (z === z) { if (z < zmin) zmin = z; if (z > zmax) zmax = z; }
      }
    }
    if (!(zmin < zmax)) return ut;
    zmin -= 1; zmax += 1;

    // djupbufferten
    const res = Math.min(0.5, Math.max(0.04, Math.max(L, zmax - zmin) / 3000));
    const W = Math.ceil((L + 2 * MARG) / res) + 1, H = Math.ceil((zmax - zmin) / res) + 1;
    const buf = new Float32Array(W * H).fill(Infinity);
    ut.upplosning = res;
    const px = d => (d + MARG) / res, py = z => (zmax - z) / res;
    /** Triangeln [[d, t, z] × 3] in i bufferten (minsta djupet per pixel). */
    function triangel(A, B, C) {
      const ax = px(A[0]), ay = py(A[2]), bx = px(B[0]), by = py(B[2]), cx = px(C[0]), cy = py(C[2]);
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-9) return;
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const l1 = ((by - cy) * (i - cx) + (cx - bx) * (j - cy)) / den, l2 = ((cy - ay) * (i - cx) + (ax - cx) * (j - cy)) / den, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const t = l1 * A[1] + l2 * B[1] + l3 * C[1], n = j * W + i;
        if (t < buf[n]) buf[n] = t;
      }
    }
    /** Synlig: djupet t är högst det minsta i bufferten runt punkten (3 × 3 pixlar), med en liten marginal. */
    function synlig(d, z, t) {
      const i = Math.round(px(d)), j = Math.round(py(z));
      let m = -Infinity;
      for (let jj = j - 1; jj <= j + 1; jj++) for (let ii = i - 1; ii <= i + 1; ii++) {
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) { m = Infinity; continue; }
        const v = buf[jj * W + ii]; if (v > m) m = v;
      }
      return t <= m + 0.05 + 0.002 * Math.abs(t);
    }

    // snittet: där planet t = 0 skär trianglarna, per grupp (ett hus med väggar och tak i olika mesh är en grupp)
    const grupper = new Map();
    kroppar.forEach((K, i) => { const g = K.k.grupp != null ? K.k.grupp : 'k' + i; if (!grupper.has(g)) grupper.set(g, []); grupper.get(g).push(K); });
    for (const lista of grupper.values()) {
      const strackor = [];
      for (const K of lista) {
        const { P, index, t0, t1 } = K;
        if (!(t0 < 0 && t1 > 0)) continue;
        for (let n = 0; n < index.length; n += 3) {
          const q = [0, 1, 2].map(j => [P[index[n + j] * 3], P[index[n + j] * 3 + 1], P[index[n + j] * 3 + 2]]);
          const pkt = [];
          for (let j = 0; j < 3; j++) {
            const p = q[j], r = q[(j + 1) % 3];
            if ((p[1] < 0) !== (r[1] < 0)) { const f = -p[1] / (r[1] - p[1]); pkt.push([p[0] + (r[0] - p[0]) * f, p[2] + (r[2] - p[2]) * f]); }
          }
          if (pkt.length !== 2) continue;
          // bara inom linjens längd
          let [p, r] = pkt;
          if ((p[0] < 0 && r[0] < 0) || (p[0] > L && r[0] > L)) continue;
          const kl = (u, v, d) => [d, u[1] + (v[1] - u[1]) * (d - u[0]) / (v[0] - u[0])];
          if (p[0] < 0) p = kl(p, r, 0); else if (r[0] < 0) r = kl(r, p, 0);
          if (p[0] > L) p = kl(p, r, L); else if (r[0] > L) r = kl(r, p, L);
          if (Math.hypot(p[0] - r[0], p[1] - r[1]) > 1e-6) strackor.push([p, r]);
        }
      }
      if (!strackor.length) continue;
      const linjer = kedja(strackor, lista.length > 1 ? 0.35 : 0);
      lista[0].snitt = linjer;
      ut.antal.snitt++;
      for (const l of linjer) ut.snitt.push({ slag: lista[0].k.slag, pts: l.pts, sluten: l.sluten });
    }

    // bufferten: kropparnas ytor bakom snittet, terrängen och snittytorna
    for (const { P, index } of kroppar) {
      for (let n = 0; n < index.length; n += 3) {
        let poly = [0, 1, 2].map(j => [P[index[n + j] * 3], P[index[n + j] * 3 + 1], P[index[n + j] * 3 + 2]]);
        if (poly.every(p => p[1] < 0) || poly.every(p => p[1] > djup)) continue;
        poly = klippT(poly, 0);
        for (let k = 1; k + 1 < poly.length; k++) triangel(poly[0], poly[k], poly[k + 1]);
      }
    }
    if (terr) {
      const T = (i, j) => [Math.min(L, i * gs), Math.min(djup, j * gs), terr[j * (nd + 1) + i]];
      for (let j = 0; j < nt; j++) for (let i = 0; i < nd; i++) {
        const p00 = T(i, j), p10 = T(i + 1, j), p01 = T(i, j + 1), p11 = T(i + 1, j + 1);
        if (p00[2] === p00[2] && p10[2] === p10[2] && p11[2] === p11[2]) triangel(p00, p10, p11);
        if (p00[2] === p00[2] && p11[2] === p11[2] && p01[2] === p01[2]) triangel(p00, p11, p01);
      }
    }
    // marken i snittet: allt under den är skymt (djupet 0)
    const ms = opt.markSnitt || [];
    if (ms.length > 1) {
      for (let k = 0; k + 1 < ms.length; k++) {
        const [d0, z0] = ms[k], [d1, z1] = ms[k + 1];
        triangel([d0, 0, z0], [d1, 0, z1], [d1, 0, zmin]);
        triangel([d0, 0, z0], [d1, 0, zmin], [d0, 0, zmin]);
      }
    }
    // snittytorna (jämn–udda inom kroppens linjer) på djupet 0
    for (const K of kroppar) if (K.snitt) {
      const ringar = K.snitt.filter(l => l.sluten);
      if (!ringar.length) continue;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const r of ringar) for (const p of r.pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      const i0 = Math.max(0, Math.floor(px(x0))), i1 = Math.min(W - 1, Math.ceil(px(x1))), j0 = Math.max(0, Math.floor(py(y1))), j1 = Math.min(H - 1, Math.ceil(py(y0)));
      for (let j = j0; j <= j1; j++) {
        const z = zmax - j * res;
        const xs = [];
        for (const r of ringar) for (let k = 0; k < r.pts.length; k++) {
          const p = r.pts[k], q = r.pts[(k + 1) % r.pts.length];
          if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + (z - p[1]) / (q[1] - p[1]) * (q[0] - p[0]));
        }
        xs.sort((u, v) => u - v);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          for (let i = Math.max(i0, Math.ceil(px(xs[k]))); i <= Math.min(i1, Math.floor(px(xs[k + 1]))); i++) buf[j * W + i] = Math.min(buf[j * W + i], 0);
        }
      }
    }

    /** Sträckan [d, t, z] → [d, t, z] i synliga bitar [[d, z], [d, z]]. */
    function synligaBitar(p, q, steg = res) {
      const lang = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.ceil(lang / steg)), bitar = [];
      let start = null;
      const vid = f => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
      for (let k = 0; k <= n; k++) {
        const f = k / n, r = vid(f);
        const s = r[0] >= -1e-6 && r[0] <= L + 1e-6 && synlig(r[0], r[2], Math.max(0, r[1]));
        if (s && !start) start = r;
        if ((!s || k === n) && start) {
          const slut = s ? r : vid(Math.max(0, (k - 0.5) / n));
          if (Math.hypot(slut[0] - start[0], slut[2] - start[2]) > res * 0.5) bitar.push([[start[0], start[2]], [slut[0], slut[2]]]);
          start = null;
        }
      }
      return bitar;
    }
    /** Klipper sträckan till 0 ≤ t ≤ djup och 0 ≤ d ≤ L. */
    function klippStracka(p, q) {
      let f0 = 0, f1 = 1;
      for (const [k, lo, hi] of [[1, 0, djup], [0, 0, L]]) {
        const dp = q[k] - p[k];
        if (Math.abs(dp) < 1e-12) { if (p[k] < lo || p[k] > hi) return null; continue; }
        let a0 = (lo - p[k]) / dp, a1 = (hi - p[k]) / dp;
        if (a0 > a1) [a0, a1] = [a1, a0];
        f0 = Math.max(f0, a0); f1 = Math.min(f1, a1);
        if (f0 >= f1) return null;
      }
      const v = f => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
      return [v(f0), v(f1)];
    }

    // kropparnas och husens synliga kanter bakom snittet
    const mot = [-nx, -ny, 0], sedda = new Set();
    kroppar.forEach((K, i) => { if (K.snitt) sedda.add(K.k.grupp != null ? K.k.grupp : 'k' + i); });
    for (const [i, K] of kroppar.entries()) {
      if (K.t1 < 0) continue;
      let med = false;
      for (const [p0, q0] of kanter(K.k.mesh, { mot })) {
        const s = klippStracka(DT(...p0), DT(...q0));
        if (!s) continue;
        for (const bit of synligaBitar(s[0], s[1])) { ut.vy.push({ slag: K.k.slag, pts: bit }); med = true; }
      }
      if (med) sedda.add(K.k.grupp != null ? K.k.grupp : 'k' + i);
    }
    ut.antal.kroppar = sedda.size;
    // kedja vy-linjerna per slag
    const perSlag = {};
    for (const v of ut.vy) (perSlag[v.slag] = perSlag[v.slag] || []).push(v.pts);
    ut.vy = [].concat(...Object.entries(perSlag).map(([slag, l]) => kedja(l).map(k => ({ slag, pts: k.sluten ? k.pts.concat([k.pts[0]]) : k.pts }))));

    // terrängens överkant bakom snittet, där den syns ovanför marken i snittet
    if (terr) {
      const kant = [];
      for (let i = 0; i <= nd; i++) {
        let best = null;
        for (let j = 1; j <= nt; j++) { const z = terr[j * (nd + 1) + i]; if (z === z && (!best || z > best[2])) best = [Math.min(L, i * gs), Math.min(djup, j * gs), z]; }
        kant.push(best);
      }
      let linje = [];
      const avsluta = () => { if (linje.length > 1) ut.markVy.push(linje); linje = []; };
      for (let i = 0; i < kant.length; i++) {
        const p = kant[i];
        if (!p) { avsluta(); continue; }
        const zs = markVid(ms, p[0]);
        if (!(p[2] > zs + 0.3) || !synlig(p[0], p[2], p[1])) { avsluta(); continue; }
        linje.push([p[0], p[2]]);
      }
      avsluta();
    }

    // träden: stam och krona i vy, skalade med kronan och höjden
    const ts = TS();
    for (const { q, t } of tradIn) {
      const form = ts.vy(ts.vyForm(t, opt.tradsymbol)), djupT = Math.max(0, q[1]);
      const snitt = Math.abs(q[1]) <= t.krona / 2;
      let med = false;
      for (const del of form) {
        const pts = del.pts.map(([x, y]) => [q[0] + x * Math.max(0.5, t.krona), djupT, t.zMark + y * t.hojd]);
        const sl = del.sluten ? pts.concat([pts[0]]) : pts;
        const bitar = [];
        for (let k = 0; k + 1 < sl.length; k++) bitar.push(...synligaBitar(sl[k], sl[k + 1], res * 2));
        for (const l of kedja(bitar)) { ut.trad.push({ pts: l.sluten ? l.pts.concat([l.pts[0]]) : l.pts, snitt }); med = true; }
      }
      if (med) { ut.antal.trad++; ut.tradlage.push({ d: q[0], z: t.zMark, krona: Math.max(0.5, t.krona), hojd: t.hojd, form: ts.vyForm(t, opt.tradsymbol), snitt, djup: djupT }); }
    }
    return ut;
  }

  /** Höjden på linjen [[d, z], …] vid d (rak interpolation). */
  function markVid(linje, d) {
    if (!linje || !linje.length) return -Infinity;
    if (d <= linje[0][0]) return linje[0][1];
    for (let i = 1; i < linje.length; i++) if (linje[i][0] >= d) { const p = linje[i - 1], q = linje[i], f = (d - p[0]) / ((q[0] - p[0]) || 1); return p[1] + (q[1] - p[1]) * f; }
    return linje[linje.length - 1][1];
  }

  /**
   * Siktdjupets linje i plan: linjen a–b förskjuten djup meter i blickriktningen (vänster om a→b, höger om vand).
   */
  function siktlinje(a, b, djup, vand) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = vand ? -1 : 1;
    const nx = -(b[1] - a[1]) / L * s, ny = (b[0] - a[0]) / L * s;
    return [[a[0] + nx * djup, a[1] + ny * djup], [b[0] + nx * djup, b[1] + ny * djup]];
  }
  /** Djupet för en punkt p: avståndet från linjen a–b i blickriktningen (negativt bakom betraktaren). */
  function djupFor(a, b, vand, p) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = vand ? -1 : 1;
    const nx = -(b[1] - a[1]) / L * s, ny = (b[0] - a[0]) / L * s;
    return (p[0] - a[0]) * nx + (p[1] - a[1]) * ny;
  }

  /** Förvalt siktdjup, och gränserna. */
  const DJUP = 30, MAX_DJUP = 300;
  const rundaDjup = v => Math.max(0, Math.min(MAX_DJUP, Math.round(+v || 0)));

  return { rita, kanter, kedja, klippT, markVid, siktlinje, djupFor, DJUP, MAX_DJUP, rundaDjup };
}));
