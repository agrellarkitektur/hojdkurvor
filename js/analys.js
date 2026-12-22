// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Analyser av höjddata och laserdata:
 *   ytmodell  – höjd över mark (träd och byggnader) och ytmodell på 1 m-rutnät
 *   hittaTrad – enskilda träd med höjd och kronbredd
 *   skuggor   – skuggade ytor vid valda tider
 *   sektion   – terrängsektion med vegetation och byggnader
 *   horisont  – horisontprofil från terräng, träd och byggnader
 *
 * Rutnät i zonen är nodbaserade som Terrang.rutnat: {W, H, s, x0, y1, z} med
 * nod (i, j) i (x0 + i·s, y1 − j·s).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Analys = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RAD = Math.PI / 180;
  const OBJEKT = k => k === 1 || k === 17 || (k >= 3 && k <= 6);   // ej mark, vatten eller brus

  // ------------------------------------------------------------------
  // Hjälpfunktioner för rutnät
  // ------------------------------------------------------------------
  /** Bilinjär interpolation i nodrutnät. NaN utanför. */
  function nod(g, z, x, y) {
    const fx = (x - g.x0) / g.s, fy = (g.y1 - y) / g.s;
    const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= g.W - 1 || j >= g.H - 1) {
      const ii = Math.round(fx), jj = Math.round(fy);
      if (ii < 0 || jj < 0 || ii >= g.W || jj >= g.H) return NaN;
      return z[jj * g.W + ii];
    }
    const tx = fx - i, ty = fy - j, W = g.W;
    const a = z[j * W + i], b = z[j * W + i + 1], c = z[(j + 1) * W + i], d = z[(j + 1) * W + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }

  /** Max- eller minfilter med kvadratiskt fönster (radie r celler), separabelt. */
  function filter(src, W, H, r, max) {
    const tmp = new Float32Array(W * H), ut = new Float32Array(W * H);
    const f = max ? Math.max : Math.min, start = max ? -Infinity : Infinity;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let v = start;
      for (let k = Math.max(0, i - r); k <= Math.min(W - 1, i + r); k++) v = f(v, src[j * W + k]);
      tmp[j * W + i] = v;
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let v = start;
      for (let k = Math.max(0, j - r); k <= Math.min(H - 1, j + r); k++) v = f(v, tmp[k * W + i]);
      ut[j * W + i] = v;
    }
    return ut;
  }

  // ------------------------------------------------------------------
  // Ytmodell
  // ------------------------------------------------------------------
  /**
   * Träffar per halv ruta: hur många markpunkter och hur många objektpunkter (träd, hus) som
   * föll i varje del av rutnätet g. Ersätter listan över alla punkter när träden ska skiljas
   * från tak (0.13.4): minnet följer ytan, inte antalet punkter. Räknarna stannar på 255.
   */
  function traffrutnat(g, del = 2) {
    const W = g.W * del, H = g.H * del, s = g.s / del;
    const xv = g.x0 - g.s / 2, yn = g.y1 + g.s / 2;      // rutnätets västra och norra kant
    const mark = new Uint8Array(W * H), objekt = new Uint8Array(W * H);
    const tr = {
      W, H, s, mark, objekt,
      lagg(p) {
        for (let n = 0; n < p.antal; n++) {
          const k = p.k[n], a = k === 2 ? mark : OBJEKT(k) ? objekt : null;
          if (!a) continue;
          const i = Math.floor((p.x[n] - xv) / s), j = Math.floor((yn - p.y[n]) / s);
          if (i < 0 || j < 0 || i >= W || j >= H) continue;
          const c = j * W + i;
          if (a[c] < 255) a[c]++;
        }
        return tr;
      },
      /** Antal träffar inom radien rr från (x, y): { mark, objekt }. */
      rakna(x, y, rr) {
        const i0 = Math.max(0, Math.floor((x - rr - xv) / s)), i1 = Math.min(W - 1, Math.floor((x + rr - xv) / s));
        const j0 = Math.max(0, Math.floor((yn - y - rr) / s)), j1 = Math.min(H - 1, Math.floor((yn - y + rr) / s));
        let m = 0, o = 0;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          if (Math.hypot(xv + (i + 0.5) * s - x, yn - (j + 0.5) * s - y) > rr) continue;
          m += mark[j * W + i]; o += objekt[j * W + i];
        }
        return { mark: m, objekt: o };
      },
    };
    return tr;
  }

  /**
   * Tar bort enstaka spikar i höjden över mark (0.17.5.1, HL): en cell som ligger mycket högre än den näst högsta av
   * sina åtta grannar (mer än 4 m och mer än 60 % av den) är brus, en fågel eller en ledning som korsar, och får
   * grannens höjd. Ett litet hus har bara några celler, och dess höjd (90:e percentilen) blev annars spikens; ett
   * träd fick spiken som topp. Två spikar bredvid varandra fångas också, eftersom den näst högsta grannen räknas.
   * Trädtoppar och takfötter ligger inom några meter från grannarna och påverkas inte. Ändrar ra; ger antalet.
   */
  function spikar(ra, W, H) {
    const ut = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const c = j * W + i, v = ra[c];
      if (!(v > 4)) continue;
      let m1 = 0, m2 = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const q = ra[jj * W + ii];
        if (q > m1) { m2 = m1; m1 = q; } else if (q > m2) m2 = q;
      }
      const grans = m2 + Math.max(4, 0.6 * m2);
      if (v > grans) ut.push([c, m1 <= grans ? m1 : m2]);
    }
    for (const [c, ny] of ut) ra[c] = ny;
    return ut.length;
  }

  /**
   * Ytmodell som byggs del för del (0.13.4): lagg(p) räknar in laserpunkter i zonen
   * {antal, x, y, z, k} och kan anropas hur många gånger som helst, klar() ger modellen.
   * dtm: nodrutnät i zonen (Terrang.rutnat). utesluts(x, y) → true för punkter som inte ska
   * räknas (t.ex. tomten vid horisontberäkning). Med traffar: true följer träffarna per halv
   * ruta med (y.traffar), som hittaTrad behöver.
   */
  function ytsamlare(dtm, { utesluts = null, traffar = false } = {}) {
    const { W, H, s, x0, y1 } = dtm;
    const ra = new Float32Array(W * H);
    const tr = traffar ? traffrutnat(dtm) : null;
    return {
      lagg(p) {
        for (let n = 0; n < p.antal; n++) {
          if (!OBJEKT(p.k[n])) continue;
          const x = p.x[n], y = p.y[n];
          if (utesluts && utesluts(x, y)) continue;
          const i = Math.round((x - x0) / s), j = Math.round((y1 - y) / s);
          if (i < 0 || j < 0 || i >= W || j >= H) continue;
          const c = j * W + i, g = dtm.z[c];
          if (!(g === g)) continue;
          const v = p.z[n] - g;
          if (v > ra[c]) ra[c] = v;
        }
        if (tr) tr.lagg(p);
      },
      /** Höjd över mark stängs (5×5) så att glesa trädkronor blir sammanhängande. */
      klar({ stangning = 2 } = {}) {
        // enstaka höga punkter (fåglar, brus som inte är klassat) tas bort först (0.17.5.1, HL)
        spikar(ra, W, H);
        const ndsm = stangning ? filter(filter(ra, W, H, stangning, true), W, H, stangning, false) : ra;
        const dsm = new Float32Array(W * H);
        for (let c = 0; c < W * H; c++) dsm[c] = dtm.z[c] + ndsm[c];
        const y = { W, H, s, x0, y1, dtm: dtm.z, ndsm, dsm, ra };
        if (tr) y.traffar = tr;
        return y;
      },
    };
  }

  /**
   * Ytmodell av en färdig punktmängd. Returnerar {W, H, s, x0, y1, dtm, ndsm, dsm, ra}.
   */
  function ytmodell(dtm, p, { utesluts = null, stangning = 2, traffar = false } = {}) {
    const sm = ytsamlare(dtm, { utesluts, traffar });
    sm.lagg(p);
    return sm.klar({ stangning });
  }

  // ------------------------------------------------------------------
  // Träd
  // ------------------------------------------------------------------
  /**
   * Hittar enskilda träd i höjd över mark. Toppar utan markträffar under kronan
   * räknas som tak och tas bort (laserpulser går igenom trädkronor men inte tak).
   */
  function hittaTrad(y, p, { minHojd = 3, maxKrona = 16, stangning = 1, fa = 0.5, fb = 0.05, markRadie = 0.5, markKvot = 0.05 } = {}) {
    const { W, H, s } = y;
    // träffarna per halv ruta: ur punkterna om de finns, annars de som ytmodellen samlade
    const traffar = p ? traffrutnat(y).lagg(p) : y.traffar;
    if (!traffar) throw new Error('hittaTrad behöver laserpunkterna eller en ytmodell med träffar.');
    // höjd över mark med lätt stängning (1 cell), sedan utjämnad (1-2-1)
    const bas = stangning ? filter(filter(y.ra, W, H, stangning, true), W, H, stangning, false) : y.ra;
    const chm = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let sum = 0, vikt = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const w = (a ? 1 : 2) * (b ? 1 : 2);
        sum += bas[jj * W + ii] * w; vikt += w;
      }
      chm[j * W + i] = sum / vikt;
    }
    const kandidater = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const c = j * W + i, h = chm[c];
      if (h < minHojd) continue;
      const r = Math.max(1, Math.round((fa + fb * h) / s));
      let topp = true;
      for (let b = -r; b <= r && topp; b++) for (let a = -r; a <= r; a++) {
        if (!a && !b) continue;
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const v = chm[jj * W + ii];
        if (v > h || (v === h && jj * W + ii < c)) { topp = false; break; }
      }
      if (topp) kandidater.push({ i, j, h });
    }
    const riktningar = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const trad = [];
    for (const k of kandidater) {
      // kronradie: medelavstånd till där höjden fallit till hälften, i 8 riktningar
      let summa = 0;
      for (const [dx, dy] of riktningar) {
        const steg = Math.hypot(dx, dy) * s;
        let d = 0, ii = k.i, jj = k.j, forra = k.h;
        while (d < maxKrona / 2) {
          ii += dx; jj += dy;
          if (ii < 0 || jj < 0 || ii >= W || jj >= H) break;
          const v = chm[jj * W + ii];
          if (v < 0.5 * k.h || v > forra + 0.3) break;
          forra = v; d += steg;
        }
        summa += d + steg / 2;
      }
      const r = Math.max(0.5, summa / 8);
      // markträffar under kronan
      const rr = Math.max(1, markRadie * r);
      const xc = y.x0 + k.i * s, yc = y.y1 - k.j * s;
      const { mark: markt, objekt: tot } = traffar.rakna(xc, yc, rr);
      if (tot + markt >= 5 && markt < Math.max(1, markKvot * (tot + markt))) continue;   // tak
      // höjd: högsta råvärde nära toppen
      let hojd = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = k.i + a, jj = k.j + b;
        if (ii >= 0 && jj >= 0 && ii < W && jj < H) hojd = Math.max(hojd, y.ra[jj * W + ii]);
      }
      trad.push({ x: xc, y: yc, zMark: y.dtm[k.j * W + k.i], hojd: hojd || k.h, krona: 2 * r });
    }
    // slå ihop toppar som ligger för nära varandra
    trad.sort((a, b) => b.hojd - a.hojd);
    const behall = [];
    for (const t of trad) {
      if (behall.some(o => Math.hypot(o.x - t.x, o.y - t.y) < Math.max(1.5, 0.3 * o.krona))) continue;
      behall.push(t);
    }
    // kronan kan inte vara bredare än avståndet till närmaste granne
    for (const t of behall) {
      let nn = Infinity;
      for (const o of behall) if (o !== t) nn = Math.min(nn, Math.hypot(o.x - t.x, o.y - t.y));
      if (nn < Infinity) t.krona = Math.max(1, Math.min(t.krona, nn * 1.1));
    }
    return behall;
  }

  // ------------------------------------------------------------------
  // Skuggor
  // ------------------------------------------------------------------
  /**
   * y: ytmodell som täcker utsnittet med marginal. r: utsnittet. tider: [{az, h}] med
   * sant azimut. konv: rutnätets nord i förhållande till geografisk nord (grader, öster +).
   * Returnerar {W, H, s, x0, y1 (cellcentrum), masker: [Uint8Array]}.
   */
  function skuggor(y, r, tider, { s = 1, steg = 0.5, maxAvst = 300, konv = 0, mottagare = 0.3 } = {}) {
    const W = Math.round((r.xmax - r.xmin) / s), H = Math.round((r.ymax - r.ymin) / s);
    const x0 = r.xmin + s / 2, y1 = r.ymax - s / 2;
    let zmax = -Infinity;
    for (const v of y.dsm) if (v > zmax) zmax = v;
    const masker = tider.map(t => {
      const m = new Uint8Array(W * H);
      if (t.h <= 0) { m.fill(1); return m; }
      const g = (t.az - konv) * RAD, dx = Math.sin(g), dy = Math.cos(g), tn = Math.tan(t.h * RAD);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const x = x0 + i * s, yy = y1 - j * s;
        const z0 = nod(y, y.dtm, x, yy) + mottagare;
        if (!(z0 === z0)) continue;
        const dmax = Math.min(maxAvst, (zmax - z0) / tn);
        for (let d = steg; d <= dmax; d += steg) {
          const zs = nod(y, y.dsm, x + dx * d, yy + dy * d);
          if (!(zs === zs)) break;
          if (zs > z0 + d * tn) { m[j * W + i] = 1; break; }
        }
      }
      return m;
    });
    return { W, H, s, x0, y1, masker };
  }

  /** Konturer (slutna polylinjer) runt skuggade celler. */
  function maskKonturer(sk, m, tol = 0.2) {
    const W = sk.W + 2, H = sk.H + 2, z = new Float32Array(W * H);
    for (let j = 0; j < sk.H; j++) for (let i = 0; i < sk.W; i++) z[(j + 1) * W + i + 1] = m[j * sk.W + i];
    const g = { W, H, s: sk.s, x0: sk.x0 - sk.s, y1: sk.y1 + sk.s, z };
    return Terrang.kurvorForNiva(g, 0.5)
      .map(l => ({ sluten: true, pts: Terrang.forenkla(l.sluten ? l.pts.slice(0, -1) : l.pts, tol) }))
      .filter(l => l.pts.length >= 3);
  }

  // ------------------------------------------------------------------
  // Sektioner
  // ------------------------------------------------------------------
  /** (x, y) → sann om punkten ligger inom band meter från någon av sektionslinjerna [{ a, b }]. */
  function vidSektion(sektioner, band = 2) {
    const l = sektioner.map(({ a, b }) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, L, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L }; });
    return (x, y) => l.some(q => {
      const dx = x - q.a[0], dy = y - q.a[1], t = dx * q.ux + dy * q.uy;
      return t >= 0 && t <= q.L && Math.abs(-dx * q.uy + dy * q.ux) <= band;
    });
  }

  /**
   * Sektion från a till b (zonkoordinater). dtm: nodrutnät. p: laserpunkter i zonen.
   * Returnerar {langd, mark: [[d, z]], punkter: [[d, z, k]], yta: [[d, z]]}.
   */
  function sektion(a, b, dtm, p, { band = 2, steg = 0.5 } = {}) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const mark = [];
    for (let d = 0; d <= L + 1e-6; d += steg) {
      const z = nod(dtm, dtm.z, a[0] + ux * d, a[1] + uy * d);
      if (z === z) mark.push([d, z]);
    }
    const punkter = [];
    if (p) for (let n = 0; n < p.antal; n++) {
      const dx = p.x[n] - a[0], dy = p.y[n] - a[1];
      const t = dx * ux + dy * uy, off = -dx * uy + dy * ux;
      if (t < 0 || t > L || Math.abs(off) > band) continue;
      if (p.k[n] === 7 || p.k[n] === 18) continue;
      punkter.push([t, p.z[n], p.k[n]]);
    }
    // övre kontur: högsta objektpunkt per meter, annars marken
    const nb = Math.ceil(L), hogst = new Float32Array(nb + 1).fill(NaN);
    for (const [t, z, k] of punkter) {
      if (!OBJEKT(k)) continue;
      const i = Math.round(t);
      if (!(hogst[i] >= z)) hogst[i] = z;
    }
    const yta = [];
    for (let i = 0; i <= nb; i++) {
      const d = Math.min(i, L), zm = nod(dtm, dtm.z, a[0] + ux * d, a[1] + uy * d);
      if (!(zm === zm)) continue;
      const z = hogst[i] > zm + 0.5 ? hogst[i] : zm;
      yta.push([d, z]);
    }
    return { langd: L, mark, punkter, yta };
  }

  // ------------------------------------------------------------------
  // Horisont
  // ------------------------------------------------------------------
  /** Interpolation i pixelrutnät {E0, N1, s, w, h, data} (pixelcentrum). */
  function pix(m, E, N) {
    const s = m.s || 1;
    const fx = (E - m.E0) / s - 0.5, fy = (m.N1 - N) / s - 0.5;
    const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= m.w - 1 || j >= m.h - 1) return NaN;
    const tx = fx - i, ty = fy - j, d = m.data, w = m.w;
    return (d[j * w + i] * (1 - tx) + d[j * w + i + 1] * tx) * (1 - ty) + (d[(j + 1) * w + i] * (1 - tx) + d[(j + 1) * w + i + 1] * tx) * ty;
  }

  /**
   * Ytmodell i SWEREF 99 TM (pixelrutnät) av höjdmosaiken plus laserpunkterna, byggd del för
   * del som ytsamlare. utesluts(E, N) → true för punkter som inte ska räknas.
   */
  function ytsamlareTM(m, { utesluts = null } = {}) {
    const { E0, N1, w, h } = m;
    const ra = new Float32Array(w * h);
    return {
      lagg(p) {
        for (let n = 0; n < p.antal; n++) {
          if (!OBJEKT(p.k[n])) continue;
          const E = p.x[n], N = p.y[n];
          if (utesluts && utesluts(E, N)) continue;
          const i = Math.floor(E - E0), j = Math.floor(N1 - N);
          if (i < 0 || j < 0 || i >= w || j >= h) continue;
          const c = j * w + i, g = m.data[c];
          if (!(g === g)) continue;
          const v = p.z[n] - g;
          if (v > ra[c]) ra[c] = v;
        }
      },
      klar({ stangning = 2 } = {}) {
        spikar(ra, w, h);
        const st = stangning ? filter(filter(ra, w, h, stangning, true), w, h, stangning, false) : ra;
        const data = new Float32Array(w * h);
        for (let c = 0; c < w * h; c++) data[c] = m.data[c] + st[c];
        return { E0, N1, w, h, s: 1, data };
      },
    };
  }
  function ytmodellTM(m, p, { utesluts = null, stangning = 2 } = {}) {
    const sm = ytsamlareTM(m, { utesluts });
    sm.lagg(p);
    return sm.klar({ stangning });
  }

  /**
   * Horisontprofil sedd från (E, N) i SWEREF 99 TM på höjden z0 (RH 2000).
   * nara: ytmodell 1 m (med träd och byggnader), fjarr: grov höjdmodell.
   * konvTM: TM-rutnätets nord i förhållande till geografisk nord (grader, öster +).
   * Returnerar Float32Array med 720 höjdvinklar (grader) för sant azimut 0, 0,5 … 359,5.
   * minAvst: varifrån det söks (sol på fasaderna, 0.15.0, tar bara det som ligger bortom ytmodellen).
   */
  function horisont(E, N, z0, nara, fjarr, konvTM, { naraRadie = 400, maxAvst = 5000, minAvst = 2 } = {}) {
    const ut = new Float32Array(720), R = 6371000, k = 0.13;
    for (let a = 0; a < 720; a++) {
      const g = (a * 0.5 - konvTM) * RAD, dx = Math.sin(g), dy = Math.cos(g);
      let bast = -90, d = minAvst;
      while (d <= maxAvst) {
        const z = d <= naraRadie && nara ? pix(nara, E + dx * d, N + dy * d) : (fjarr ? pix(fjarr, E + dx * d, N + dy * d) : NaN);
        if (z === z) {
          const v = Math.atan2(z - z0 - d * d / (2 * R) * (1 - k), d) / RAD;
          if (v > bast) bast = v;
        }
        d += d < 300 ? 1 : d < 1000 ? 3 : d < 3000 ? 8 : 15;
      }
      ut[a] = bast;
    }
    return ut;
  }

  /**
   * Tar bort det träd eller den byggnad som punkten (E, N) står i eller under, så att
   * horisonten inte räknas inifrån ett tak eller en krona. Fyller från punkten genom
   * sammanhängande celler med mer än `grans` m över mark, högst `radie` m bort,
   * och sätter dem till markhöjd. Ändrar yta.data. Returnerar antal borttagna m².
   */
  function rensaVidPunkt(yta, dtm, E, N, { radie = 20, grans = 1.5, sok = 1.5 } = {}) {
    const { E0, N1, w, h } = yta;
    const i0 = Math.floor(E - E0), j0 = Math.floor(N1 - N);
    const over = c => yta.data[c] - dtm.data[c] > grans;
    const ko = [];
    const sett = new Uint8Array(w * h);
    const s = Math.ceil(sok);
    for (let dj = -s; dj <= s; dj++) for (let di = -s; di <= s; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= w || j >= h || Math.hypot(di, dj) > sok) continue;
      const c = j * w + i;
      if (over(c)) { sett[c] = 1; ko.push(c); }
    }
    let antal = 0;
    while (ko.length) {
      const c = ko.pop(), i = c % w, j = (c - i) / w;
      yta.data[c] = dtm.data[c]; antal++;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= w || jj >= h || Math.hypot(ii - i0, jj - j0) > radie) continue;
        const cc = jj * w + ii;
        if (!sett[cc] && over(cc)) { sett[cc] = 1; ko.push(cc); }
      }
    }
    return antal;
  }

  /** Horisontens höjdvinkel vid sant azimut az (interpolerad). */
  function horisontVid(hor, az) {
    const f = ((az % 360) + 360) % 360 / 0.5, i = Math.floor(f) % 720, t = f - Math.floor(f);
    return hor[i] * (1 - t) + hor[(i + 1) % 720] * t;
  }

  // ------------------------------------------------------------------
  // Export
  // ------------------------------------------------------------------
  const kom = (v, d) => v.toFixed(d).replace('.', ',');
  const ram = r => ({ typ: 'pl', lager: 'UTSNITT', pts: [[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]], sluten: true });

  /** Trädets art i text, för attributen och CSV:n (0.17.3). */
  const ARTNAMN = { lov: 'lövträd', bjork: 'björk', gran: 'gran', tall: 'tall' };
  const TS = () => (typeof Tradsymbol !== 'undefined' ? Tradsymbol : globalThis.Tradsymbol);
  function artText(t) {
    if (t.art && ARTNAMN[t.art]) return ARTNAMN[t.art];
    const ts = TS();
    return (ts ? ARTNAMN[ts.art(t)] : 'lövträd') + ' (gissad)';
  }
  /** Blocken för trädsymbolerna (0.17.3, EA): radien 1, stammen i origo, attributen dolda. */
  function tradBlock() {
    const ts = TS(), ut = {};
    const attribut = [['HOJD', 'Trädets höjd, m'], ['KRONA', 'Kronans bredd, m'], ['ART', 'Art'], ['TOPP', 'Toppens höjd'], ['MARK', 'Markhöjd vid stammen']]
      .map(([tagg, text], i) => ({ tagg, text, x: 0, y: -1.2 - i * 0.6, h: 0.5 }));
    for (const sym of ts.SYMBOLER) ut[ts.BLOCK[sym]] = { objekt: ts.plan(sym), attribut };
    return ut;
  }
  /**
   * Träd (0.17.3, DZ, EA): ett block per trädsymbol (TRAD_RING, TRAD_LOV, TRAD_BARR) insatt i stammen på marken,
   * skalat efter kronan, med höjd, krona, art, topphöjd och markhöjd som attribut. Stammen som punkt och höjden
   * som text som förut. symbol: valet i panelen ('art', 'lov', 'barr', 'ring').
   */
  function dxfTrad(trad, r, dx, dy, dz, symbol = 'art') {
    const ts = TS(), objekt = [];
    for (const t of trad) {
      const sym = ts.symbolFor(t, symbol);
      objekt.push({ typ: 'insert', lager: 'TRAD_KRONA', block: ts.BLOCK[sym], x: t.x, y: t.y, z: t.zMark, s: Math.max(0.25, t.krona / 2), sz: 1,
        attribut: { HOJD: t.hojd.toFixed(1), KRONA: t.krona.toFixed(1), ART: artText(t), TOPP: (t.zMark + t.hojd - dz).toFixed(2), MARK: (t.zMark - dz).toFixed(2) } });
      objekt.push({ typ: 'punkt', lager: 'TRAD_STAM', x: t.x, y: t.y, z: t.zMark });
      objekt.push({ typ: 'text', lager: 'TRAD_TEXT', x: t.x + 0.3, y: t.y + 0.3, h: 0.7, text: `${Math.round(t.hojd)} m` });
    }
    objekt.push(ram(r));
    return Dxf.skriv({ TRAD_KRONA: 3, TRAD_STAM: 3, TRAD_TEXT: 7, UTSNITT: 3 }, objekt, { dx, dy, dz, ext: r, block: tradBlock() });
  }
  function csvTrad(trad, dx, dy, dz) {
    const rader = ['id;x;y;x_lokal;y_lokal;markhojd;tradhojd_m;topphojd;kronbredd_m;art'];
    const lok = Terrang.tillLokal(dx, dy);
    trad.forEach((t, i) => { const [lx, ly] = lok(t.x, t.y); rader.push([i + 1, t.x.toFixed(2), t.y.toFixed(2), lx.toFixed(2), ly.toFixed(2),
      (t.zMark - dz).toFixed(2), t.hojd.toFixed(1), (t.zMark + t.hojd - dz).toFixed(2), t.krona.toFixed(1), artText(t)].join(';')); });
    return rader.join('\r\n') + '\r\n';
  }

  /** Skuggor: ett lager per tid, t.ex. SKUGGA_0320_1200. */
  function dxfSkuggor(lista, r, dx, dy) {
    const lager = { UTSNITT: 3 }, objekt = [], farger = [8, 9, 252, 253, 251, 250];
    lista.forEach((s, i) => {
      lager[s.lager] = farger[i % farger.length];
      s.konturer.forEach(l => objekt.push({ typ: 'pl', lager: s.lager, pts: l.pts, sluten: true }));
    });
    objekt.push(ram(r));
    return Dxf.skriv(lager, objekt, { dx, dy, ext: r });
  }

  /**
   * Sektioner i en DXF, staplade under varandra. x = avstånd längs linjen, y = höjd (RH 2000 − dz).
   * Lager: SEKTION_MARK, SEKTION_YTA (övre kontur av träd och byggnader), SEKTION_PUNKTER, SEKTION_TEXT, SEKTION_REF.
   * Med s.vy (Sektionsvy.rita, 0.17.3, EC): SEKTION_SNITT_BYGGNAD och SEKTION_SNITT_SKISS (det som skärs),
   * SEKTION_VY_BYGGNAD och SEKTION_VY_SKISS (synligt bakom snittet), SEKTION_TRAD och SEKTION_MARK_VY.
   */
  function dxfSektioner(sektioner, dz, { markning = null } = {}) {
    const objekt = [];
    let yOff = 0;
    for (const s of sektioner) {
      const zs = s.mark.map(p => p[1]).concat(s.yta.map(p => p[1]));
      const v = s.vy;
      if (v) for (const l of [].concat(v.snitt, v.vy, v.trad)) for (const p of l.pts) zs.push(p[1]);
      const zmin = Math.min(...zs), zmax = Math.max(...zs);
      const ref = Math.floor((zmin - 2) / 5) * 5;            // referenslinje på jämn höjd under marken
      const ty = v => v - dz + yOff;
      objekt.push({ typ: 'pl', lager: 'SEKTION_MARK', pts: s.mark.map(p => [p[0], ty(p[1])]) });
      objekt.push({ typ: 'pl', lager: 'SEKTION_YTA', pts: s.yta.map(p => [p[0], ty(p[1])]) });
      if (v) {
        const SL = { skiss: 'SKISS', befintlig: 'BYGGNAD' };
        for (const l of v.snitt) objekt.push({ typ: 'pl', lager: 'SEKTION_SNITT_' + (SL[l.slag] || 'BYGGNAD'), pts: l.pts.map(p => [p[0], ty(p[1])]), sluten: l.sluten });
        for (const l of v.vy) objekt.push({ typ: 'pl', lager: 'SEKTION_VY_' + (SL[l.slag] || 'BYGGNAD'), pts: l.pts.map(p => [p[0], ty(p[1])]) });
        // träden som block (0.17.4, GW), insatta i stammen vid marken och skalade efter kronan och höjden, så att de
        // går att byta mot egna symboler; de synliga delarna (det som inte skyms) på ett eget lager som är avslaget
        for (const t of v.tradlage || []) objekt.push({ typ: 'insert', lager: 'SEKTION_TRAD', block: SEKTION_BLOCK[t.form] || SEKTION_BLOCK.lov, x: t.d, y: ty(t.z), s: t.krona, sy: t.hojd, sz: 1,
          attribut: { HOJD: t.hojd.toFixed(1), KRONA: t.krona.toFixed(1), DJUP: t.djup.toFixed(1) } });
        for (const l of v.trad) objekt.push({ typ: 'pl', lager: 'SEKTION_TRAD_SYNLIGT', pts: l.pts.map(p => [p[0], ty(p[1])]) });
        for (const l of v.markVy) objekt.push({ typ: 'pl', lager: 'SEKTION_MARK_VY', pts: l.map(p => [p[0], ty(p[1])]) });
      }
      for (const [d, z, k] of s.punkter) if (k !== 2 && k !== 9) objekt.push({ typ: 'punkt', lager: 'SEKTION_PUNKTER', x: d, y: ty(z) });
      objekt.push({ typ: 'pl', lager: 'SEKTION_REF', pts: [[0, ty(ref)], [s.langd, ty(ref)]] });
      objekt.push({ typ: 'text', lager: 'SEKTION_TEXT', x: 0, y: ty(ref) - 3, h: 2, text: `${s.namn}–${s.namn}   längd ${kom(s.langd, 1)} m` });
      objekt.push({ typ: 'text', lager: 'SEKTION_TEXT', x: -14, y: ty(ref) + 0.3, h: 1, text: `+${kom(ref, 1)}` });
      for (let d = 0; d <= s.langd + 1e-6; d += 10) {
        objekt.push({ typ: 'pl', lager: 'SEKTION_REF', pts: [[d, ty(ref)], [d, ty(ref) - 0.6]] });
        objekt.push({ typ: 'text', lager: 'SEKTION_TEXT', x: d - 0.6, y: ty(ref) - 1.8, h: 0.8, text: String(d) });
      }
      for (const [d, nm] of [[0, s.namn], [s.langd, s.namn + '´']]) {
        const zm = (s.mark.find(p => Math.abs(p[0] - d) < 0.3) || s.mark[d ? s.mark.length - 1 : 0])[1];
        objekt.push({ typ: 'text', lager: 'SEKTION_TEXT', x: d + 0.5, y: ty(zm) + 1, h: 1, text: `+${kom(zm, 2)}` });
      }
      yOff -= (zmax - ref) + 25;
    }
    const harTrad = sektioner.some(s => s.vy && (s.vy.tradlage || []).length);
    // SEKTION_TRAD_SYNLIGT är avslaget (negativ färg): slå på det och av SEKTION_TRAD för träd utan det som skyms
    return Dxf.skriv({ SEKTION_MARK: 30, SEKTION_YTA: 3, SEKTION_PUNKTER: 8, SEKTION_TEXT: 7, SEKTION_REF: 9,
      ...(sektioner.some(s => s.vy) ? { SEKTION_SNITT_BYGGNAD: 7, SEKTION_SNITT_SKISS: 1, SEKTION_VY_BYGGNAD: 8, SEKTION_VY_SKISS: 1, SEKTION_TRAD: 3, SEKTION_TRAD_SYNLIGT: -3, SEKTION_MARK_VY: 32 } : {}) },
      objekt, Object.assign({ markning, markningVid: [0, yOff] }, harTrad ? { block: sektionBlock() } : {}));
  }
  /** Blocken för träden i sektionerna (0.17.4, GW): 1 m brett och 1 m högt med stammens fot i origo (Tradsymbol.vy). */
  const SEKTION_BLOCK = { lov: 'TRAD_VY_LOV', tall: 'TRAD_VY_TALL', gran: 'TRAD_VY_GRAN' };
  function sektionBlock() {
    const ts = TS(), ut = {};
    const attribut = [['HOJD', 'Trädets höjd, m'], ['KRONA', 'Kronans bredd, m'], ['DJUP', 'Avstånd bakom snittet, m']]
      .map(([tagg, text], i) => ({ tagg, text, x: 0, y: -0.1 - i * 0.05, h: 0.5 }));
    for (const [form, namn] of Object.entries(SEKTION_BLOCK)) ut[namn] = { objekt: ts.vy(form).map(d => ({ typ: 'pl', pts: d.pts, sluten: !!d.sluten })), attribut };
    return ut;
  }

  /** Sektionslinjerna i plan. */
  function dxfSektionslinjer(sektioner, r, dx, dy) {
    const objekt = [];
    for (const s of sektioner) {
      // s.a, s.b är linjens ändar på kartan; blickriktningen är vänster om A→B, eller höger om s.vand
      const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1;
      const dxr = (s.b[0] - s.a[0]) / l, dyr = (s.b[1] - s.a[1]) / l;
      const nx = s.vand ? dyr : -dyr, ny = s.vand ? -dxr : dxr, P = Math.min(4, l / 6), h = P * 0.35;
      objekt.push({ typ: 'pl', lager: 'SEKTIONSLINJE', pts: [s.a, s.b] });
      // siktdjupet (0.17.3, EC): linjen parallell med snittet, och strecken ut till den från ändarna
      if (s.djup > 0) {
        const d = [[s.a[0] + nx * s.djup, s.a[1] + ny * s.djup], [s.b[0] + nx * s.djup, s.b[1] + ny * s.djup]];
        objekt.push({ typ: 'pl', lager: 'SEKTION_SIKTDJUP', pts: d });
        objekt.push({ typ: 'pl', lager: 'SEKTION_SIKTDJUP', pts: [s.a, d[0]] }, { typ: 'pl', lager: 'SEKTION_SIKTDJUP', pts: [s.b, d[1]] });
      }
      for (const [ex, ey, ut] of [[s.a[0], s.a[1], -1], [s.b[0], s.b[1], 1]]) {
        const tx = ex + nx * P, ty = ey + ny * P;
        objekt.push({ typ: 'pl', lager: 'SEKTIONSLINJE', pts: [[ex, ey], [tx, ty]] });
        objekt.push({ typ: 'pl', lager: 'SEKTIONSLINJE', pts: [[tx - nx * h + dxr * h * 0.7, ty - ny * h + dyr * h * 0.7], [tx, ty], [tx - nx * h - dxr * h * 0.7, ty - ny * h - dyr * h * 0.7]] });
        objekt.push({ typ: 'text', lager: 'SEKTIONSLINJE_TEXT', x: ex + dxr * ut * 1.5 - 0.6, y: ey + dyr * ut * 1.5 - 0.9, h: 2, text: s.namn });
      }
    }
    objekt.push(ram(r));
    return Dxf.skriv({ SEKTIONSLINJE: 6, SEKTIONSLINJE_TEXT: 6, ...(sektioner.some(s => s.djup > 0) ? { SEKTION_SIKTDJUP: 9 } : {}), UTSNITT: 3 }, objekt, { dx, dy, ext: r });
  }

  /** Världsfil för en bild (x0, y1 = mitten av övre vänstra pixeln). dx, dy ≠ 0 ger lokala koordinater med eventuell vridning. */
  function varldsfil(x0, y1, s, dx = 0, dy = 0) {
    const t = Terrang.tillLokal(dx, dy), [C, F] = t(x0, y1);
    const v = (dx || dy) ? Terrang.lokal.vrid * Math.PI / 180 : 0, c = Math.cos(v), sn = Math.sin(v);
    return [s * c, -s * sn, -s * sn, -s * c, C, F].map(q => q.toFixed(6)).join('\r\n') + '\r\n';
  }

  return { spikar, nod, ytmodell, ytsamlare, traffrutnat, hittaTrad, skuggor, maskKonturer, sektion, vidSektion, ytmodellTM, ytsamlareTM, rensaVidPunkt, horisont, horisontVid,
    dxfTrad, csvTrad, artText, tradBlock, dxfSkuggor, dxfSektioner, dxfSektionslinjer, varldsfil };
}));
