// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Volymer att modellera i 3D-vyn (0.10.0). Ren geometri utan three.js, så att den kan testas i Node.
 *
 * En volym är som förut { id, namn, fotavtryck, golv, takfot, takform, taklutning, nockriktning },
 * så att skuggor, horisont, skyfall, DXF och cad-apa läser den som vanligt. Det nya är primitiv:
 *   { typ: 'block'|'cylinder'|'prisma'|'polygon', x, y (mitten i zonen), vrid (grader moturs från öster),
 *     b, d (rätblock och prisma), diam (cylinder), pts (polygon, lokala koordinater kring mitten),
 *     nock0 (polygonens nockriktning vid vrid 0), lankar (id för volymer som sitter ihop med den),
 *     golvAuto (golvet följer marken eller volymen under), pa (id för volymen den står på) }
 * Fotavtrycket och nockriktningen räknas ur primitiven med uppdatera(v). Höjden är takfot (m över golvet),
 * taket takform och taklutning, precis som för andra volymer.
 *
 * Här finns också: taket som exakta plana ytor (takytor), snäpp mot andra volymer, hus och gränser
 * (snapp), vilka volymer som rör vid varandra (kontakter), grupper av länkade volymer (komponent) och
 * konturerna för volymer som går in i varandra (synligaKanter, skarningar): kanter inuti en annan volym
 * eller mitt på en plan yta tas bort, och linjer där två volymer möts läggs till. Det ger en union av
 * volymerna på skärmen; analyserna räknar redan överlapp som en union.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Volym3D = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RAD = Math.PI / 180;
  const TYPER = ['block', 'cylinder', 'prisma', 'polygon'];
  const CYLINDERSIDOR = 32;

  // ------------------------------------------------------------------
  // Plana hjälpfunktioner
  // ------------------------------------------------------------------
  // räknas relativt första hörnet: zonens stora koordinater ger annars stora avrundningsfel
  const yta = p => { if (!p.length) return 0; const [ox, oy] = p[0]; let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += (p[i][0] - ox) * (q[1] - oy) - (q[0] - ox) * (p[i][1] - oy); } return a / 2; };
  const moturs = p => (yta(p) < 0 ? p.slice().reverse() : p);
  function inuti(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function tyngdpunkt(p) {
    const [ox, oy] = p[0];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < p.length; i++) {
      const x0 = p[i][0] - ox, y0 = p[i][1] - oy, x1 = p[(i + 1) % p.length][0] - ox, y1 = p[(i + 1) % p.length][1] - oy, k = x0 * y1 - x1 * y0;
      a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
    }
    if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
    return [ox + cx / (3 * a), oy + cy / (3 * a)];
  }
  function konvex(p) {
    let tecken = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
      const k = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(k) < 1e-9) continue;
      if (!tecken) tecken = Math.sign(k); else if (Math.sign(k) !== tecken) return false;
    }
    return true;
  }
  /** Behåller den del av den konvexa polygonen där f(x, y) ≥ 0 (f linjär). */
  function klipp(poly, f) {
    const ut = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length], fa = f(a[0], a[1]), fc = f(c[0], c[1]);
      if (fa >= -1e-9) ut.push(a);
      if ((fa >= -1e-9) !== (fc >= -1e-9)) { const t = fa / (fa - fc); ut.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]); }
    }
    return ut;
  }
  /** Riktningen på fotavtryckets längsta sida, i grader (som Platsanalys.langsida). */
  function langsida(p) {
    let best = 0, ang = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > best) { best = l; ang = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; }
    }
    return ang;
  }
  /** Närmaste punkt på sträckan a–b. */
  function narmast(a, b, x, y) {
    const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey;
    const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / l2)) : 0;
    return [a[0] + ex * t, a[1] + ey * t, t];
  }
  function skar(a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], k = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(k) < 1e-12) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / k;
    return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null;
  }
  /** Avståndet från punkten till polygonens kant. */
  function tillKant(poly, x, y) {
    let m = Infinity;
    for (let i = 0; i < poly.length; i++) { const p = narmast(poly[i], poly[(i + 1) % poly.length], x, y); m = Math.min(m, Math.hypot(p[0] - x, p[1] - y)); }
    return m;
  }
  /** Om två polygoner överlappar (inte bara rör vid varandra). */
  function overlappar(a, b) {
    if (a.some(p => inuti(b, p[0], p[1]) && tillKant(b, p[0], p[1]) > 1e-3) || b.some(p => inuti(a, p[0], p[1]) && tillKant(a, p[0], p[1]) > 1e-3)) return true;
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (skar(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
    const c = tyngdpunkt(a);
    return inuti(b, c[0], c[1]) && tillKant(b, c[0], c[1]) > 1e-3;
  }
  const avrunda = (v, n = 3) => Math.round(v * 10 ** n) / 10 ** n;

  // ------------------------------------------------------------------
  // Primitiver
  // ------------------------------------------------------------------
  /** Lokala hörn (före vridning) för primitiven, moturs. */
  function lokalaHorn(p) {
    if (p.typ === 'cylinder') {
      const r = Math.max(0.05, p.diam / 2);
      return Array.from({ length: CYLINDERSIDOR }, (_, i) => { const a = (i + 0.5) / CYLINDERSIDOR * 2 * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; });
    }
    if (p.typ === 'polygon') return moturs(p.pts);
    const b = Math.max(0.05, p.b) / 2, d = Math.max(0.05, p.d) / 2;
    return [[-b, -d], [b, -d], [b, d], [-b, d]];
  }
  /** Fotavtrycket i zonen: de lokala hörnen vridna vrid grader och flyttade till (x, y). */
  function fotavtryck(p) {
    const c = Math.cos((p.vrid || 0) * RAD), s = Math.sin((p.vrid || 0) * RAD);
    return lokalaHorn(p).map(([u, v]) => [avrunda(p.x + u * c - v * s), avrunda(p.y + u * s + v * c)]);
  }
  /** Sätter fotavtrycket och nockriktningen ur primitiven. Rätblock och cylinder har platt tak. */
  function uppdatera(v) {
    const p = v.primitiv;
    if (!p) return v;
    if (nyStil(p) && !(p.typ === 'block' && !p.gard && standardAnde((p.gavlar || [])[0]) && standardAnde((p.gavlar || [])[1]))) return uppdateraNy(v);
    if (nyStil(p)) { v.fotavtryck = fotavtryck(p); const t = gammaltTak(v) || { takform: 'platt', taklutning: 0, nockriktning: null }; Object.assign(v, t); return v; }
    v.fotavtryck = fotavtryck(p);
    if (p.typ === 'block' || p.typ === 'cylinder') { v.takform = 'platt'; v.taklutning = 0; v.nockriktning = null; }
    else if (p.typ === 'prisma') {
      if (!['sadel', 'pulpet', 'valm'].includes(v.takform)) v.takform = 'sadel';
      v.nockriktning = avrunda(((p.vrid || 0) % 360 + 360) % 360, 2);
    } else v.nockriktning = p.nock0 == null ? null : avrunda(((p.nock0 + (p.vrid || 0)) % 360 + 360) % 360, 2);
    return v;
  }
  /** Ny volym ur en mall { typ, b, d, diam, hojd, takform, taklutning } med mitten i (x, y) och golvet golv. */
  function ny(mall, x, y, golv, id, namn) {
    const typ = TYPER.includes(mall.typ) && mall.typ !== 'polygon' ? mall.typ : 'block';
    const v = {
      id, namn, golv, takfot: Math.max(0.1, +mall.hojd || 3),
      takform: typ === 'prisma' ? (mall.takform || 'sadel') : 'platt', taklutning: typ === 'prisma' ? Math.min(75, Math.max(0, +mall.taklutning || 0)) : 0, nockriktning: null,
      primitiv: { typ, x, y, vrid: +mall.vrid || 0, lankar: [], golvAuto: true, pa: null },
    };
    if (typ === 'cylinder') v.primitiv.diam = Math.max(0.1, +mall.diam || 6);
    else { v.primitiv.b = Math.max(0.1, +mall.b || 10); v.primitiv.d = Math.max(0.1, +mall.d || 8); }
    return uppdatera(v);
  }
  /** Ger en volym utan primitiv (från cad-apa eller DXF) en polygon kring tyngdpunkten, så att den kan flyttas och vridas. */
  function franVolym(v) {
    // sfären, muren och ytan (0.17.0) är också kroppar; förut blev sfären en polygon när analyserna uppdaterades (0.17.1, FY)
    if (v.primitiv && (TYPER.includes(v.primitiv.typ) || ['yta', 'mur', 'sfar'].includes(v.primitiv.typ))) {
      v.primitiv.lankar = (v.primitiv.lankar || []).slice();
      return v;
    }
    const c = tyngdpunkt(v.fotavtryck);
    v.primitiv = { typ: 'polygon', x: avrunda(c[0]), y: avrunda(c[1]), vrid: 0, pts: v.fotavtryck.map(p => [p[0] - c[0], p[1] - c[1]]),
      nock0: v.nockriktning == null ? null : v.nockriktning, lankar: [], golvAuto: false, pa: null };
    return v;
  }
  /** Mitten av primitiven (eller fotavtryckets tyngdpunkt). */
  const mitt = v => (v.primitiv ? [v.primitiv.x, v.primitiv.y] : tyngdpunkt(v.fotavtryck));

  // ------------------------------------------------------------------
  // Taket: plan för takfallen (samma höjder som Platsanalys.takhojd) och exakta ytor
  // ------------------------------------------------------------------
  /** Takfallens plan [a, b, c] (z = a·x + b·y + c); takets höjd är det lägsta av dem. null för platt tak. */
  function plan(v) {
    if (nyForm(v)) return null;
    const bas = v.golv + v.takfot;
    if (!v.takform || v.takform === 'platt' || !(v.taklutning > 0)) return null;
    const t = Math.tan(v.taklutning * RAD), vinkel = (v.nockriktning != null ? v.nockriktning : langsida(v.fotavtryck)) * RAD;
    const ux = Math.cos(vinkel), uy = Math.sin(vinkel);
    const tv = v.fotavtryck.map(p => -p[0] * uy + p[1] * ux), lg = v.fotavtryck.map(p => p[0] * ux + p[1] * uy);
    const tmin = Math.min(...tv), tmax = Math.max(...tv), lmin = Math.min(...lg), lmax = Math.max(...lg);
    // d = −x·uy + y·ux (tvärs nocken), l = x·ux + y·uy (längs nocken)
    const minusD = c => [t * uy, -t * ux, c], plusD = c => [-t * uy, t * ux, c];
    if (v.takform === 'pulpet') return [minusD(bas + tmax * t)];
    const m = (tmin + tmax) / 2, halv = (tmax - tmin) / 2;
    const p = [minusD(bas + (halv + m) * t), plusD(bas + (halv - m) * t)];
    if (v.takform === 'valm') p.push([t * ux, t * uy, bas - lmin * t], [-t * ux, -t * uy, bas + lmax * t]);
    return p;
  }
  /** Takets höjd (RH 2000) i (x, y). */
  function hojdVid(v, x, y, pl = plan(v)) {
    if (nyForm(v)) { const z = KG().hojdVid(harledd(v), x, y); return z == null ? v.golv + v.takfot : z; }
    const bas = v.golv + v.takfot;
    if (!pl) return bas;
    let h = Infinity;
    for (const [a, b, c] of pl) h = Math.min(h, a * x + b * y + c);
    return Math.max(bas, h);
  }
  /**
   * Taket som exakta plana ytor och gavlarna ovanför takfoten, för konvexa fotavtryck:
   * { pos: [x, y, z, …] i zonen, index: [...] }. null för platt tak eller ett inbuktat fotavtryck
   * (3D-vyn ritar då taket i ett rutnät som förut).
   */
  function takytor(v) {
    if (nyForm(v)) return null;
    const pl = plan(v);
    if (!pl) return null;
    const fot = moturs(v.fotavtryck);
    if (!konvex(fot)) return null;
    const bas = v.golv + v.takfot, pos = [], index = [];
    const punkt = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
    const fall = [];
    pl.forEach(([a, b, c], k) => {
      let poly = fot;
      pl.forEach(([a2, b2, c2], j) => { if (j !== k && poly.length >= 3) poly = klipp(poly, (x, y) => (a2 - a) * x + (b2 - b) * y + (c2 - c)); });
      if (poly.length >= 3 && Math.abs(yta(poly)) > 1e-6) fall.push(poly);
    });
    for (const f of fall) {
      const p = moturs(f), id = p.map(([x, y]) => punkt(x, y, hojdVid(v, x, y, pl)));
      for (let i = 1; i + 1 < id.length; i++) index.push(id[0], id[i], id[i + 1]);
    }
    // gavlarna: lodrätt från takfoten upp till taket längs varje sida
    for (let i = 0; i < fot.length; i++) {
      const A = fot[i], B = fot[(i + 1) % fot.length], ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey;
      if (l2 < 1e-9) continue;
      const ts = [0, 1];
      for (const f of fall) for (const q of f) {
        const tt = ((q[0] - A[0]) * ex + (q[1] - A[1]) * ey) / l2, ax = A[0] + ex * tt, ay = A[1] + ey * tt;
        if (tt > 1e-6 && tt < 1 - 1e-6 && Math.hypot(q[0] - ax, q[1] - ay) < 1e-6) ts.push(tt);
      }
      ts.sort((p, q) => p - q);
      for (let n = 0; n + 1 < ts.length; n++) {
        if (ts[n + 1] - ts[n] < 1e-6) continue;
        const p0 = [A[0] + ex * ts[n], A[1] + ey * ts[n]], p1 = [A[0] + ex * ts[n + 1], A[1] + ey * ts[n + 1]];
        const h0 = hojdVid(v, ...p0, pl), h1 = hojdVid(v, ...p1, pl);
        if (h0 - bas < 0.01 && h1 - bas < 0.01) continue;
        const a0 = punkt(p0[0], p0[1], bas), a1 = punkt(p1[0], p1[1], bas), b1 = punkt(p1[0], p1[1], h1), b0 = punkt(p0[0], p0[1], h0);
        index.push(a0, a1, b1, a0, b1, b0);
      }
    }
    return { pos, index };
  }
  /** Om punkten ligger inuti volymen (marginalen eps från ytorna). */
  function inutiVolym(v, x, y, z, eps = 0) {
    if (nyForm(v)) {
      const h = harledd(v);
      if (z <= h.golv + eps || !h.ringar.some(pol => inuti(pol[0], x, y) && !pol.slice(1).some(r => inuti(r, x, y)))) return false;
      const t = KG().hojdVid(h, x, y);
      return t != null && z < t - eps;
    }
    if (z <= v.golv + eps || !inuti(v.fotavtryck, x, y)) return false;
    if (eps && tillKant(v.fotavtryck, x, y) <= eps) return false;
    return z < hojdVid(v, x, y) - eps;
  }

  // ------------------------------------------------------------------
  // Snäpp
  // ------------------------------------------------------------------
  /**
   * Snäpper fotavtrycket fot mot målen (listor av punkter; sluten: polygon, annars linje) inom tol meter.
   * I första hand yta mot yta: en sida som är parallell med en målsida och nära den läggs an mot den,
   * och hörnen ställs i linje om de är nära. Annars hörn mot hörn, sist hörn mot kant.
   * Ett mål med prio (0 först) får stå tillbaka för ett närmare prioriterat: volymer före hus före gränser.
   * Ger { dx, dy, typ: 'yta'|'hörn'|'kant', mal (målets index), linje: { p, n } (för avstånd) } eller null.
   */
  function snapp(fot, mal, tol) {
    const sin = Math.sin(2 * RAD), c0 = tyngdpunkt(fot);
    let bast = null;
    const sidor = m => { const ut = []; const n = m.pts.length; for (let i = 0; i + 1 < n || (m.sluten && i < n); i++) ut.push([m.pts[i], m.pts[(i + 1) % n]]); return ut; };
    // yta mot yta
    mal.forEach((m, mi) => {
      for (const [c, d] of sidor(m)) {
        const lf = Math.hypot(d[0] - c[0], d[1] - c[1]);
        if (lf < 1e-6) continue;
        const w = [(d[0] - c[0]) / lf, (d[1] - c[1]) / lf];
        for (let i = 0; i < fot.length; i++) {
          const a = fot[i], b = fot[(i + 1) % fot.length], le = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (le < 1e-6) continue;
          const u = [(b[0] - a[0]) / le, (b[1] - a[1]) / le];
          if (Math.abs(u[0] * w[1] - u[1] * w[0]) > sin) continue;
          const n = [-w[1], w[0]], dist = (a[0] - c[0]) * n[0] + (a[1] - c[1]) * n[1];
          if (Math.abs(dist) > tol) continue;
          // sidorna måste gå förbi varandra
          const s0 = (a[0] - c[0]) * w[0] + (a[1] - c[1]) * w[1], s1 = (b[0] - c[0]) * w[0] + (b[1] - c[1]) * w[1];
          if (Math.min(lf, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1)) < Math.min(0.2, le * 0.2)) continue;
          let dx = -dist * n[0], dy = -dist * n[1];
          // hörnen i linje längs sidan, om de är nära
          let langs = null;
          for (const q of [s0, s1]) for (const r of [0, lf]) if (Math.abs(r - q) < tol && (langs == null || Math.abs(r - q) < Math.abs(langs))) langs = r - q;
          if (langs != null) { dx += langs * w[0]; dy += langs * w[1]; }
          const poang = Math.abs(dist) + (langs != null ? Math.abs(langs) * 0.5 : tol * 0.3) + (m.prio || 0) * tol * 0.5;
          if (!bast || poang < bast.poang) {
            // normalen pekar från målsidan mot volymen
            const sida = (c0[0] - c[0]) * n[0] + (c0[1] - c[1]) * n[1] >= 0 ? 1 : -1;
            bast = { poang, dx, dy, typ: 'yta', mal: mi, linje: { p: c, n: [n[0] * sida, n[1] * sida], sida: i } };
          }
        }
      }
    });
    if (bast) return bast;
    // hörn mot hörn
    mal.forEach((m, mi) => m.pts.forEach(q => fot.forEach(p => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < tol && (!bast || d < bast.poang)) bast = { poang: d, dx: q[0] - p[0], dy: q[1] - p[1], typ: 'hörn', mal: mi };
    })));
    if (bast) return bast;
    // hörn mot kant
    mal.forEach((m, mi) => {
      for (const [c, d] of sidor(m)) fot.forEach(p => {
        const q = narmast(c, d, p[0], p[1]), dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (dd < tol && (!bast || dd < bast.poang)) bast = { poang: dd, dx: q[0] - p[0], dy: q[1] - p[1], typ: 'kant', mal: mi };
      });
    });
    return bast;
  }

  // ------------------------------------------------------------------
  // Kontakter och grupper
  // ------------------------------------------------------------------
  /** Takets högsta höjd (nocken) ungefär: största höjden i hörnen och längs nocken. */
  function topp(v) {
    if (nyForm(v)) return harledd(v).topp;
    const pl = plan(v);
    if (!pl) return v.golv + v.takfot;
    let m = v.golv + v.takfot;
    const t = takytor(v);
    if (t) { for (let i = 2; i < t.pos.length; i += 3) m = Math.max(m, t.pos[i]); return m; }
    const xs = v.fotavtryck.map(p => p[0]), ys = v.fotavtryck.map(p => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.5) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.5) if (inuti(v.fotavtryck, x, y)) m = Math.max(m, hojdVid(v, x, y, pl));
    return m;
  }
  /**
   * Volymer som rör vid varandra: sida mot sida, ovanpå varandra eller in i varandra.
   * Ger [{ a, b (id), punkt: [x, y, z] }] där punkt är mitt i fogen (för kedjeikonen).
   */
  function kontakter(volymer, tol = 0.03) {
    const ut = [];
    for (let i = 0; i < volymer.length; i++) for (let j = i + 1; j < volymer.length; j++) {
      const A = volymer[i], B = volymer[j], fa = A.fotavtryck, fb = B.fotavtryck;
      const za = [A.golv, A.golv + A.takfot], zb = [B.golv, B.golv + B.takfot];
      const z0 = Math.max(za[0], zb[0]), z1 = Math.min(za[1], zb[1]);
      // sida mot sida: parallella sidor som ligger an och går förbi varandra
      let fog = null;
      if (z1 - z0 > tol) {
        for (let p = 0; p < fa.length && !fog; p++) {
          const a = fa[p], b = fa[(p + 1) % fa.length], le = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (le < 1e-6) continue;
          const u = [(b[0] - a[0]) / le, (b[1] - a[1]) / le], n = [-u[1], u[0]];
          for (let q = 0; q < fb.length && !fog; q++) {
            const c = fb[q], d = fb[(q + 1) % fb.length];
            if (Math.abs((c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1]) > tol || Math.abs((d[0] - a[0]) * n[0] + (d[1] - a[1]) * n[1]) > tol) continue;
            const s0 = (c[0] - a[0]) * u[0] + (c[1] - a[1]) * u[1], s1 = (d[0] - a[0]) * u[0] + (d[1] - a[1]) * u[1];
            const lo = Math.max(0, Math.min(s0, s1)), hi = Math.min(le, Math.max(s0, s1));
            if (hi - lo > 0.1) { const s = (lo + hi) / 2; fog = [a[0] + u[0] * s, a[1] + u[1] * s, (z0 + z1) / 2]; }
          }
        }
      }
      if (!fog && overlappar(fa, fb)) {
        if (Math.abs(B.golv - za[1]) < tol || Math.abs(A.golv - zb[1]) < tol) {
          // ovanpå: fogen mitt under den övre
          const ovre = Math.abs(B.golv - za[1]) < tol ? B : A, c = tyngdpunkt(ovre.fotavtryck);
          fog = [c[0], c[1], ovre.golv];
        } else if (z1 - z0 > tol) {
          // in i varandra
          const ca = tyngdpunkt(fa), cb = tyngdpunkt(fb);
          fog = [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, (z0 + z1) / 2];
        }
      }
      if (fog) ut.push({ a: A.id, b: B.id, punkt: fog });
    }
    return ut;
  }
  /** Alla volymer som hänger ihop med id genom länkar (kedjeikonen), id själv inräknat. */
  function komponent(volymer, id) {
    const per = new Map(volymer.map(v => [v.id, v]));
    const sedd = new Set([id]), ko = [id];
    while (ko.length) {
      const v = per.get(ko.pop());
      for (const l of (v && v.primitiv && v.primitiv.lankar) || []) if (per.has(l) && !sedd.has(l)) { sedd.add(l); ko.push(l); }
    }
    return sedd;
  }
  /** Om någon kropp i id:s grupp (kedjan) har låst placering, last (0.16.6). */
  const komponentLast = (volymer, id) => { const per = new Map(volymer.map(v => [v.id, v])); return [...komponent(volymer, id)].some(x => per.get(x) && per.get(x).last === true); };
  /** Om a och b är direkt länkade. */
  const lankade = (a, b) => !!(a.primitiv && (a.primitiv.lankar || []).includes(b.id));
  /** Länkar ihop a och b, eller löser upp länken om de redan är länkade. Ger true om de är länkade efteråt. */
  function vaxlaLank(a, b) {
    for (const v of [a, b]) franVolym(v);
    if (lankade(a, b)) {
      a.primitiv.lankar = a.primitiv.lankar.filter(x => x !== b.id);
      b.primitiv.lankar = b.primitiv.lankar.filter(x => x !== a.id);
      return false;
    }
    a.primitiv.lankar.push(b.id); b.primitiv.lankar.push(a.id);
    return true;
  }

  // ------------------------------------------------------------------
  // Flytta och vrida
  // ------------------------------------------------------------------
  function flytta(v, dx, dy, dz = 0) {
    franVolym(v);
    v.primitiv.x = avrunda(v.primitiv.x + dx); v.primitiv.y = avrunda(v.primitiv.y + dy);
    v.golv = avrunda(v.golv + dz);
    return uppdatera(v);
  }
  /** Vrider volymen grader moturs kring punkten (px, py). */
  function vrid(v, grader, px, py) {
    franVolym(v);
    const c = Math.cos(grader * RAD), s = Math.sin(grader * RAD), dx = v.primitiv.x - px, dy = v.primitiv.y - py;
    v.primitiv.x = avrunda(px + dx * c - dy * s); v.primitiv.y = avrunda(py + dx * s + dy * c);
    v.primitiv.vrid = avrunda((((v.primitiv.vrid || 0) + grader) % 360 + 360) % 360, 4);
    return uppdatera(v);
  }
  /** Volymen som fotavtrycket står på: den (utanför grupp) vars fotavtryck har mitten inuti, högst först. */
  function underlag(v, volymer, utom = new Set()) {
    const c = mitt(v);
    let bast = null;
    for (const w of volymer) {
      if (w === v || utom.has(w.id) || !inuti(w.fotavtryck, c[0], c[1])) continue;
      if (!bast || w.golv + w.takfot > bast.golv + bast.takfot) bast = w;
    }
    return bast;
  }

  // ------------------------------------------------------------------
  // Konturer för volymer som går in i varandra
  // ------------------------------------------------------------------
  const PROV = 16;
  /** Hur många av provpunkterna runt sträckans mitt som ligger inuti någon volym (0–16). */
  function inutiRunt(volymer, p, d, eps) {
    const l = Math.hypot(d[0], d[1], d[2]) || 1, u = [d[0] / l, d[1] / l, d[2] / l];
    const hj = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let e1 = [u[1] * hj[2] - u[2] * hj[1], u[2] * hj[0] - u[0] * hj[2], u[0] * hj[1] - u[1] * hj[0]];
    const l1 = Math.hypot(...e1); e1 = e1.map(q => q / l1);
    const e2 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]];
    let n = 0;
    for (let k = 0; k < PROV; k++) {
      const a = (k + 0.5) / PROV * 2 * Math.PI, ca = Math.cos(a) * eps, sa = Math.sin(a) * eps;
      const x = p[0] + e1[0] * ca + e2[0] * sa, y = p[1] + e1[1] * ca + e2[1] * sa, z = p[2] + e1[2] * ca + e2[2] * sa;
      for (const v of volymer) {
        const b = v._box;
        if (b && (x < b[0] || x > b[1] || y < b[2] || y > b[3] || z < b[4] || z > b[5])) continue;
        if (inutiVolym(v, x, y, z)) { n++; break; }
      }
    }
    return n;
  }
  function lador(volymer) {
    for (const v of volymer) {
      const xs = v.fotavtryck.map(p => p[0]), ys = v.fotavtryck.map(p => p[1]);
      Object.defineProperty(v, '_box', { value: [Math.min(...xs) - 0.1, Math.max(...xs) + 0.1, Math.min(...ys) - 0.1, Math.max(...ys) + 0.1, v.golv - 0.1, topp(v) + 0.1], configurable: true, enumerable: false, writable: true });
    }
  }
  /**
   * Behåller de delar av kanterna som syns när volymerna slås ihop: inte inuti en annan volym och
   * inte mitt på en plan yta (där två volymer möts kant i kant). sträckor: [[[x, y, z], [x, y, z]], …] i zonen.
   */
  function synligaKanter(strackor, volymer, { eps = 0.04 } = {}) {
    lador(volymer);
    const ut = [];
    for (const [a, b] of strackor) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
      if (l < 1e-4) continue;
      // bara volymerna nära sträckan prövas
      const nara = volymer.filter(v => { const q = v._box; return Math.max(a[0], b[0]) >= q[0] && Math.min(a[0], b[0]) <= q[1] && Math.max(a[1], b[1]) >= q[2] && Math.min(a[1], b[1]) <= q[3] && Math.max(a[2], b[2]) >= q[4] && Math.min(a[2], b[2]) <= q[5]; });
      if (nara.length <= 1) { ut.push([a, b]); continue; }
      const n = Math.max(1, Math.min(60, Math.ceil(l / 0.5)));
      let start = null;
      for (let k = 0; k <= n; k++) {
        let syns = false;
        if (k < n) {
          const t = (k + 0.5) / n, p = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
          const c = inutiRunt(nara, p, d, eps);
          syns = c > 0 && c < PROV && Math.abs(c - PROV / 2) >= 2;
        }
        if (syns && start == null) start = k;
        if (!syns && start != null) {
          const t0 = start / n, t1 = k / n;
          ut.push([[a[0] + d[0] * t0, a[1] + d[1] * t0, a[2] + d[2] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1, a[2] + d[2] * t1]]);
          start = null;
        }
      }
    }
    return ut;
  }
  /**
   * Där taken på två kroppar har samma höjd: nivålinjen noll för skillnaden, i ett rutnät längs A:s riktning över det
   * område där fotavtrycken går in i varandra. Exakt för plana takfall.
   */
  function takmoten(A, B) {
    const lutar = v => (v.primitiv && v.primitiv.th > 0 && v.primitiv.tak !== 'platt') || (v.takform && v.takform !== 'platt' && v.taklutning > 0);
    if (!lutar(A) && !lutar(B)) return [];
    const a = ((A.primitiv && A.primitiv.vrid) || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), o = A.fotavtryck[0];
    const lok = p => [(p[0] - o[0]) * c + (p[1] - o[1]) * s, -(p[0] - o[0]) * s + (p[1] - o[1]) * c];
    const lada = v => { const f = v.fotavtryck.map(lok), x = f.map(p => p[0]), y = f.map(p => p[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; };
    const la = lada(A), lb = lada(B), m = 0.002;
    const x0 = Math.max(la[0], lb[0]) + m, x1 = Math.min(la[1], lb[1]) - m, y0 = Math.max(la[2], lb[2]) + m, y1 = Math.min(la[3], lb[3]) - m;
    if (x1 - x0 < 0.05 || y1 - y0 < 0.05) return [];
    const nx = Math.min(60, Math.ceil((x1 - x0) / 0.25)), ny = Math.min(60, Math.ceil((y1 - y0) / 0.25)), nod = [], ut = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = x0 + (x1 - x0) * i / nx, w = y0 + (y1 - y0) * j / ny, x = o[0] + u * c - w * s, y = o[1] + u * s + w * c;
      if (!inuti(A.fotavtryck, x, y) || !inuti(B.fotavtryck, x, y)) { nod.push(null); continue; }
      const z = hojdVid(A, x, y);
      nod.push([x, y, z, z - hojdVid(B, x, y)]);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = j * (nx + 1) + i, h = [nod[n], nod[n + 1], nod[n + nx + 2], nod[n + nx + 1]];
      if (h.some(q => !q || !isFinite(q[3]))) continue;
      const p = [];
      for (let k = 0; k < 4; k++) {
        const q = h[k], r = h[(k + 1) % 4];
        if ((q[3] > 1e-6) === (r[3] > 1e-6)) continue;
        const t = q[3] / (q[3] - r[3]);
        p.push([0, 1, 2].map(d => q[d] + (r[d] - q[d]) * t));
      }
      if (p.length === 2 && Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) > 1e-3) ut.push(p);
    }
    return ut;
  }
  /**
   * Linjer där två volymer möts och som inte är kanter på någon av dem: lodräta där väggarna korsar
   * varandra, där ett tak eller ett golv möter en vägg, och där två tak möts (vinkelrännan, 0.17.10). Prövas sedan med synligaKanter.
   */
  function skarningar(volymer) {
    const ut = [];
    for (let i = 0; i < volymer.length; i++) for (let j = 0; j < volymer.length; j++) {
      if (i === j) continue;
      const A = volymer[i], B = volymer[j], fa = A.fotavtryck, fb = B.fotavtryck;
      const xa = fa.map(p => p[0]), ya = fa.map(p => p[1]), xb = fb.map(p => p[0]), yb = fb.map(p => p[1]);
      if (Math.max(...xa) < Math.min(...xb) || Math.max(...xb) < Math.min(...xa) || Math.max(...ya) < Math.min(...yb) || Math.max(...yb) < Math.min(...ya)) continue;
      // lodrätt där väggarna korsar varandra (en gång per par)
      if (i < j) for (let p = 0; p < fa.length; p++) for (let q = 0; q < fb.length; q++) {
        const s = skar(fa[p], fa[(p + 1) % fa.length], fb[q], fb[(q + 1) % fb.length]);
        if (!s) continue;
        const z0 = Math.max(A.golv, B.golv), z1 = Math.min(hojdVid(A, s[0], s[1]), hojdVid(B, s[0], s[1]));
        if (z1 - z0 > 0.01) ut.push([[s[0], s[1], z0], [s[0], s[1], z1]]);
      }
      if (i < j) ut.push(...takmoten(A, B));
      // A:s väggar där de går in under B:s tak eller över B:s golv
      for (let p = 0; p < fa.length; p++) {
        const a = fa[p], b = fa[(p + 1) % fa.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.ceil(l / 0.5));
        for (const niva of ['tak', 'golv']) {
          let forra = null;
          for (let k = 0; k <= n; k++) {
            const t = k / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
            const z = niva === 'tak' ? hojdVid(B, x, y) : B.golv;
            const ok = inuti(fb, x, y) || tillKant(fb, x, y) < 1e-6;
            const iVagg = z > A.golv + 0.01 && z < hojdVid(A, x, y) - 0.01;
            const q = ok && iVagg ? [x, y, z] : null;
            if (q && forra) ut.push([forra, q]);
            forra = q;
          }
        }
      }
    }
    return ut;
  }


  // ------------------------------------------------------------------
  // Takanslutning (0.16.1): taket dras ut i 3D utan att fotavtrycket i plan ändras
  // ------------------------------------------------------------------
  /** Nockens riktning (enhetsvektor) och fotavtryckets läge längs den: { u, lg, lmin, lmax, tv, tmin, tmax }. */
  function nockAxel(v) {
    const a = (v.nockriktning != null ? v.nockriktning : langsida(v.fotavtryck)) * RAD, u = [Math.cos(a), Math.sin(a)];
    const lg = v.fotavtryck.map(p => p[0] * u[0] + p[1] * u[1]), tv = v.fotavtryck.map(p => -p[0] * u[1] + p[1] * u[0]);
    return { u, grader: a / RAD, lg, lmin: Math.min(...lg), lmax: Math.max(...lg), tv, tmin: Math.min(...tv), tmax: Math.max(...tv) };
  }
  const harTakfall = v => !!(v && v.takform && v.takform !== 'platt' && v.taklutning > 0);
  /**
   * Volymen som den ritas i 3D och räknas i analyserna: med takutdrag = [bak, fram] (meter) flyttas hörnen
   * vid gavlarna längs nocken (bak = mot nockens början, fram = i nockens riktning), så att taket når in i
   * en annan kropp. Fotavtrycket i plan är oförändrat. Utan utdrag (eller med platt tak) samma objekt.
   */
  function utdragen(v) {
    const d = v && v.takutdrag;
    if (!d || !harTakfall(v) || !((d[0] > 0) || (d[1] > 0)) || !v.fotavtryck || v.fotavtryck.length < 3) return v;
    const ax = nockAxel(v), u = ax.u, tol = 0.01;
    const fot = v.fotavtryck.map((p, i) => (ax.lg[i] > ax.lmax - tol && d[1] > 0 ? [p[0] + u[0] * d[1], p[1] + u[1] * d[1]]
      : ax.lg[i] < ax.lmin + tol && d[0] > 0 ? [p[0] - u[0] * d[0], p[1] - u[1] * d[0]] : p));
    return Object.assign({}, v, { fotavtryck: fot, nockriktning: v.nockriktning != null ? v.nockriktning : avrunda(ax.grader, 4), utdragen: true });
  }

  // ------------------------------------------------------------------
  // Den nya kroppen (förarbete till 0.17.0, från 0.16.5): Kroppgeo ger fotavtryck och mesh
  // ------------------------------------------------------------------
  const KG = () => (typeof Kroppgeo !== 'undefined' ? Kroppgeo : (typeof require === 'function' ? require('./kroppgeo.js') : null));
  const NYA_TYPER = ['yta', 'mur', 'sfar'];
  /** Om primitiven är skriven i den nya modellen (takform i primitiven, ändar, gård, n-hörn, mur, yta, sfär). */
  const nyStil = p => !!p && (p.tak != null || NYA_TYPER.includes(p.typ) || !!p.gard || Array.isArray(p.gavlar) || !!p.n || p.mansard != null);
  const standardAnde = e => !e || ((e.form || 'gavel') === 'gavel' && !(+e.gering));
  const valmAnde = e => !!e && e.form === 'tak' && !(+e.start) && !(+e.gering);
  /**
   * Taket i dagens fält (takform, taklutning, nockriktning) för en ny kropp, om det går att säga så:
   * platt, sadel och pulpet med raka gavlar och valm med båda ändarna som takfallen. Annars null, och
   * kroppen räknas ur meshen (nyForm).
   */
  function gammaltTak(v) {
    const p = v.primitiv;
    if (!nyStil(p)) return { takform: v.takform, taklutning: v.taklutning, nockriktning: v.nockriktning };
    if (p.typ === 'mur' || p.typ === 'sfar') return null;
    const g = p.gavlar || [], vr = +p.vrid || 0, tak = p.tak || 'platt';
    if (tak === 'platt' && !p.gard) return { takform: 'platt', taklutning: 0, nockriktning: null };
    if (p.typ !== 'block' || p.gard) return null;
    const lut = KG().lutning(KG().tillProto(v));
    if (!(lut > 0)) return { takform: 'platt', taklutning: 0, nockriktning: null };
    const nock = a => avrunda(((a % 360) + 360) % 360, 2);
    if (tak === 'sadel' && standardAnde(g[0]) && standardAnde(g[1])) return { takform: 'sadel', taklutning: avrunda(lut, 4), nockriktning: nock(vr) };
    if (tak === 'sadel' && valmAnde(g[0]) && valmAnde(g[1])) return { takform: 'valm', taklutning: avrunda(lut, 4), nockriktning: nock(vr) };
    // prototypens pulpet är högt på den lokala norrsidan, plan() lägger högsidan mot nockriktningen − 90°
    if (tak === 'pulpet' && standardAnde(g[0]) && standardAnde(g[1])) return { takform: 'pulpet', taklutning: avrunda(lut, 4), nockriktning: nock(vr + 180) };
    return null;
  }
  /** Om kroppen bara går att räkna ur meshen: dagens fält (fotavtryck, takform …) räcker inte för den. */
  const nyForm = v => !!(v && nyStil(v.primitiv) && (gammaltTak(v) === null || v.primitiv.gard || v.primitiv.typ === 'mur'));
  const cache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  /**
   * Härledd geometri för alla volymer: { ringar, mesh, golv, topp } (se Kroppgeo.harledd). Volymer utan
   * primitiv och polygoner får meshen ur fotavtrycket och dagens tak (takytor, annars rutnät).
   */
  function harledd(v, opt = {}) {
    const nyckel = JSON.stringify([v.primitiv, v.golv, v.takfot, v.sockel, v.takform, v.taklutning, v.nockriktning, v.fotavtryck && v.fotavtryck.length, !!opt.markH, v.slag || '']);
    if (cache && !opt.markH) { const c = cache.get(v); if (c && c.nyckel === nyckel) return c.h; }
    let h;
    const p = v.primitiv;
    if (p && p.typ !== 'polygon') h = KG().harledd(v, opt);
    else h = harleddPolygon(v);
    if (cache && !opt.markH) cache.set(v, { nyckel, h });
    return h;
  }
  /** Fritt fotavtryck: väggar, botten och taket som i dag (exakta takytor för konvexa, annars lyfta trianglar). */
  function harleddPolygon(v) {
    const fot = moturs(v.fotavtryck || []), golv = +v.golv || 0, bas = golv + (+v.takfot || 0), pos = [], index = [], del = [];
    if (fot.length < 3) return { typ: 'polygon', ringar: [], mesh: { pos, index, del }, golv, topp: bas };
    const punkt = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
    const tri = KG().triangulera(fot);
    for (const [a, b, c] of tri) { index.push(punkt(...fot[a], golv), punkt(...fot[c], golv), punkt(...fot[b], golv)); del.push('botten'); }
    fot.forEach((q, i) => {
      const r = fot[(i + 1) % fot.length], a = punkt(q[0], q[1], golv), b = punkt(r[0], r[1], golv), c = punkt(r[0], r[1], bas), d = punkt(q[0], q[1], bas);
      index.push(a, b, c, a, c, d); del.push('vagg', 'vagg');
    });
    const t = takytor(v), pl = plan(v);
    if (t) {
      const o = pos.length / 3;
      pos.push(...t.pos); t.index.forEach(i => index.push(i + o));
      for (let i = 0; i < t.index.length / 3; i++) del.push('tak');
      // takytor har gavlarna ovanför takfoten men inte locket under taket: ingen lucka, eftersom takfallen täcker fotavtrycket
    } else for (const [a, b, c] of tri) { index.push(punkt(...fot[a], hojdVid(v, ...fot[a], pl)), punkt(...fot[b], hojdVid(v, ...fot[b], pl)), punkt(...fot[c], hojdVid(v, ...fot[c], pl))); del.push('tak'); }
    let topp = bas;
    for (let i = 2; i < pos.length; i += 3) topp = Math.max(topp, pos[i]);
    return { typ: 'polygon', ringar: [[fot]], mesh: { pos, index, del }, golv, topp };
  }
  /** Ritar om dagens fält (fotavtryck, takform, taklutning, nockriktning) ur en ny primitiv. */
  function uppdateraNy(v) {
    const h = KG().harledd(v);
    if (h.ringar.length && h.ringar[0][0].length >= 3) v.fotavtryck = h.ringar[0][0].map(q => [avrunda(q[0]), avrunda(q[1])]);
    const t = gammaltTak(v) || { takform: 'platt', taklutning: 0, nockriktning: null };
    v.takform = t.takform; v.taklutning = t.taklutning; v.nockriktning = t.nockriktning;
    return v;
  }

  /**
   * En volym tillbaka från cad-apa (Utbyte.lasSkiss ger bara dagens åtta fält). Är geometrin densamma som
   * när den skickades behålls kroppens parametrar (primitiv, roll, sockel …), så att en cylinder inte blir en
   * polygon med 32 hörn och en ny kropp inte förlorar gård och ändar. Är den ändrad i cad-apa blir den en
   * polygon som förut. Ger volymen att använda.
   */
  const BEHALL = ['primitiv', 'roll', 'sockel', 'vaningar', 'grupp', 'last'];
  function behallForm(ny, forra) {
    if (!ny || !forra || !forra.primitiv || !Array.isArray(ny.fotavtryck) || !Array.isArray(forra.fotavtryck)) return ny;
    const a = ny.fotavtryck, b = forra.fotavtryck, n = a.length;
    if (n !== b.length || !n) return ny;
    const nara = (p, q) => Math.abs(p[0] - q[0]) <= 0.01 && Math.abs(p[1] - q[1]) <= 0.01;
    let samma = false;
    for (let k = 0; k < n && !samma; k++) if (nara(a[0], b[k])) samma = a.every((p, i) => nara(p, b[(i + k) % n]));
    const talLika = (x, y) => (x == null || x !== x) ? (y == null || y !== y) : Math.abs(x - (y == null ? NaN : y)) <= 0.01;
    const vinkelLika = (x, y) => (x == null || y == null) ? x == y : Math.abs((((x - y) % 360) + 540) % 360 - 180) <= 0.01;   // eslint-disable-line eqeqeq
    if (!samma || !talLika(ny.golv, forra.golv) || !talLika(ny.takfot, forra.takfot) || (ny.takform || 'platt') !== (forra.takform || 'platt')
      || !talLika(ny.taklutning || 0, forra.taklutning || 0) || !vinkelLika(ny.nockriktning, forra.nockriktning)) return ny;
    const ut = Object.assign({}, ny, { fotavtryck: forra.fotavtryck, nockriktning: forra.nockriktning });
    for (const k of BEHALL) if (forra[k] !== undefined) ut[k] = JSON.parse(JSON.stringify(forra[k]));
    return ut;
  }

  // ------------------------------------------------------------------
  // Skissa i 3D (0.17.0): nya kroppar, takformer och lutning
  // ------------------------------------------------------------------
  /** Basformerna i paletten och deras startmått. N-hörn är en cylinder med n hörn. */
  const BASFORMER = {
    block: { typ: 'block', b: 12, d: 8, hojd: 6 },
    cylinder: { typ: 'cylinder', b: 8, hojd: 6 },
    manghorn: { typ: 'cylinder', b: 10, n: 6, hojd: 6 },
    sfar: { typ: 'sfar', b: 10, hojd: 10 },
    // 0.17.5: pelaren är en smal cylinder (eller ett smalt block) som redovisas som pelare; mur, yta och polygon ritas
    // med punkter (mall.pts i zonen)
    pelare: { typ: 'cylinder', b: 0.3, hojd: 3, slag: 'pelare' },
    mur: { typ: 'mur', hojd: 1.2, tjocklek: 0.2 },
    yta: { typ: 'yta', hojd: 0.3 },
    polygon: { typ: 'polygon', hojd: 3 },
  };
  /**
   * En ny kropp i den nya modellen (0.17.0) ur en mall { bas | typ, b, d, n, hojd, tak, th, vrid }, mitten i (x, y).
   * Golvet följer marken (golvAuto) tills det sätts. Mur, yta och polygon (0.17.5) tar mall.pts, punkterna i zonen;
   * mitten blir då mitten av punkternas omskrivna rektangel, och (x, y) används inte. Pelaren (mall.bas 'pelare')
   * får slag 'pelare', och mall.form 'fyrkant' gör den till ett block.
   */
  function nyKropp(mall, x, y, golv, id, namn) {
    const m = Object.assign({}, BASFORMER[mall.bas] || BASFORMER[mall.typ] || BASFORMER.block, mall);
    if (m.slag === 'pelare' && m.form === 'fyrkant') { m.typ = 'block'; m.d = m.b; }
    const medPunkter = ['mur', 'yta', 'polygon'].includes(m.typ) && Array.isArray(m.pts) && m.pts.length >= (m.typ === 'mur' ? 2 : 3);
    const typ = ['block', 'cylinder', 'sfar'].includes(m.typ) || medPunkter ? m.typ : 'block';
    if (medPunkter) {
      const xs = m.pts.map(q => q[0]), ys = m.pts.map(q => q[1]);
      x = avrunda((Math.min(...xs) + Math.max(...xs)) / 2); y = avrunda((Math.min(...ys) + Math.max(...ys)) / 2);
    }
    const p = { typ, x, y, vrid: +m.vrid || 0, lankar: [], golvAuto: true, pa: null };
    if (medPunkter) {
      p.pts = m.pts.map(q => [avrunda(q[0] - x), avrunda(q[1] - y)]);
      if (typ === 'mur') { p.tjocklek = Math.max(0.02, +m.tjocklek || 0.2); p.topp = (['mark', 'rak', 'segment'].includes(m.topp) ? m.topp : 'mark'); p.tak = 'platt'; }
      if (typ === 'yta') { p.tak = 'platt'; p.th = 0; }
      if (typ === 'polygon') { p.nock0 = null; p.golvAuto = true; }
    } else {
      Object.assign(p, { b: Math.max(0.1, +m.b || 10), tak: m.tak || 'platt', th: Math.max(0, +m.th || 0) });
      if (typ === 'block') p.d = Math.max(0.1, +m.d || 8);
      if (typ === 'cylinder') p.n = Math.round(+m.n || 0);
    }
    const v = { id, namn, golv, takfot: Math.max(0.05, +m.hojd || 3), takform: 'platt', taklutning: 0, nockriktning: null, roll: m.roll === 'omgivning' ? 'omgivning' : 'projekt', primitiv: p };
    if (typ === 'sfar') v.takfot = Math.min(p.b, Math.max(0.1, +m.hojd || p.b));
    if (m.slag === 'pelare') { v.slag = 'pelare'; v.huvudbyggnad = false; }
    return uppdatera(v);
  }
  /**
   * Skriver om en kropp från 0.10.0–0.16.x (block, cylinder, prisma) i den nya modellen, så att den kan få de nya
   * takformerna, ändarna och gården. Fotavtrycket och taket blir desamma. Polygoner och nya kroppar lämnas.
   */
  function tillNyStil(v) {
    const p = v.primitiv;
    if (!p || nyStil(p) || p.typ === 'polygon') return v;
    if (p.typ === 'prisma') {
      const b = KG().tillProto(v);
      const np = { typ: 'block', x: p.x, y: p.y, vrid: avrunda((((p.vrid || 0) + (b.vridTill || 0)) % 360 + 360) % 360, 4), b: b.b, d: b.d, tak: b.tak, th: avrunda(b.th, 3),
        lankar: (p.lankar || []).slice(), golvAuto: p.golvAuto, pa: p.pa };
      if (b.ea) np.gavlar = [{ form: 'tak', lutning: 60, start: 0, gering: 0 }, { form: 'tak', lutning: 60, start: 0, gering: 0 }];
      v.primitiv = np;
    } else if (p.typ === 'cylinder') {
      v.primitiv = { typ: 'cylinder', x: p.x, y: p.y, vrid: p.vrid || 0, b: p.diam || 6, n: 0, tak: 'platt', th: 0, lankar: (p.lankar || []).slice(), golvAuto: p.golvAuto, pa: p.pa };
    } else {
      p.tak = 'platt'; p.th = 0;
    }
    if (!v.roll) v.roll = 'projekt';
    return uppdatera(v);
  }
  /** Takformerna som går för kroppen (Kroppgeo.TAK), också för dagens polygon. */
  function takFor(v) {
    const p = v && v.primitiv;
    if (!p) return ['platt', 'pulpet', 'sadel', 'valm'];
    if (p.typ === 'polygon') return KG().TAK.polygon;
    // pelaren har inget tak (0.17.5.1, HI)
    if (v.slag === 'pelare') return ['platt'];
    // valm på blocket är sadeltak med båda ändarna som takfallen (0.17.1: samma tak i planvyn och 3D-vyn)
    const medValm = l => { const u = l.slice(); u.splice(u.indexOf('sadel') + 1, 0, 'valm'); return u; };
    if (p.typ === 'prisma') return medValm(KG().TAK.block);
    if (p.typ === 'cylinder' && !nyStil(p)) return KG().TAK.cylinder;
    if (p.typ === 'block' && !p.gard) return medValm(KG().TAK.block);
    return KG().TAK[p.gard ? 'blockGard' : p.typ] || ['platt'];
  }
  /** Takets lutning i grader (null för platt tak och kupol). */
  function lutningFor(v) {
    const p = v.primitiv;
    if (!p || !nyStil(p)) return v.takform && v.takform !== 'platt' ? v.taklutning : null;
    return KG().lutning(KG().tillProto(v));
  }
  /** Sätter takets lutning (grader) genom takhöjden. */
  function satLutning(v, grader) {
    const p = v.primitiv;
    if (!p || !nyStil(p)) { v.taklutning = Math.min(75, Math.max(0, grader)); return uppdatera(v); }
    // takhöjden som ger lutningen exakt (takhojdFor avrundar till centimeter, och då blev 35° 34,99°)
    const lut = th => KG().lutning(Object.assign(KG().tillProto(v), { th }));
    let a = 0, b = Math.max(1, KG().takhojdFor(KG().tillProto(v), grader) * 2 + 1);
    if (!(lut(b) >= grader)) { p.th = Math.max(0, KG().takhojdFor(KG().tillProto(v), grader)); return uppdatera(v); }
    for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (lut(m) < grader) a = m; else b = m; }
    p.th = Math.round((a + b) / 2 * 1e4) / 1e4;
    return uppdatera(v);
  }
  /** Byter takform. En ny kropp får 27° (pulpet 10°) när taket var platt; polygonen behåller sin lutning. */
  function satTak(v, tak) {
    tillNyStil(v);
    const p = v.primitiv;
    if (!takFor(v).includes(tak)) return v;
    if (tak === 'valm' && nyStil(p) && p.typ === 'block') {
      satTak(v, 'sadel');
      v.primitiv.gavlar = [0, 1].map(() => ({ form: 'tak', lutning: 60, start: 0, gering: 0 }));
      return uppdatera(v);
    }
    // från valm till sadel: ändarna blir gavlar igen
    if (tak === 'sadel' && nyStil(p) && (gammaltTak(v) || {}).takform === 'valm') { p.gavlar = [0, 1].map(() => ({ form: 'gavel', lutning: 60, start: 0, gering: 0 })); return uppdatera(v); }
    if (!nyStil(p)) {
      v.takform = tak;
      if (tak !== 'platt' && !(v.taklutning > 0)) v.taklutning = tak === 'pulpet' ? 10 : 27;
      return uppdatera(v);
    }
    if ((p.tak || 'platt') === tak) return v;
    p.tak = tak;
    if (tak === 'mansard' && !p.mansard) p.mansard = { nedreLutning: 70, nedreBredd: 1 };
    // takhöjden räknas om efter en lutning som passar formen
    if (tak === 'platt') p.th = 0;
    else if (tak === 'kupol') p.th = Math.round(p.b / 2 * 100) / 100;
    else if (tak === 'valv') p.th = Math.round((p.d || p.b) / 4 * 100) / 100;
    else p.th = KG().takhojdFor(Object.assign(KG().tillProto(v), { th: 0 }), tak === 'pulpet' ? 10 : tak === 'mansard' ? 30 : 27);
    return uppdatera(v);
  }
  /** Våningarna: det satta värdet eller uppskattat ur vägghöjden, 3 m per våning (prototypens bta). */
  const vaningar = v => (v.vaningar > 0 ? Math.round(v.vaningar) : Math.max(1, Math.round((+v.takfot || 3) / 3)));
  /** Konturerna i en mesh ur harledd (Kroppgeo.kanter): veck, kanter och silhuetten för krökta ytor. */
  const kanter = (mesh, opt) => KG().kanter(mesh, opt);
  /** Silhuetten för de krökta ytorna, sedd från ögat (Kroppgeo.silhuett). */
  const silhuett = (mesh, oga) => KG().silhuett(mesh, oga);

  // ------------------------------------------------------------------
  // Pelarraden (0.17.5.1, HI): rader × kolumner av samma pelare. Varje pelare är en egen kropp med fältet
  // rad = { id, i, j, nx, ny, ax, ay, dolda: ['i,j', …] } (ax längs kolumnerna, ay längs raderna, c/c i meter, i
  // pelarens egen vridning). De hänger ihop med länkar, så att de flyttas och vrids tillsammans. En dold pelare
  // finns inte som kropp; den står bara i dolda och kan visas igen utan att raden går sönder.
  // ------------------------------------------------------------------
  const RAD_MAX = 400;
  const arPelare = v => !!v && v.slag === 'pelare';
  /** Radens origo (pelaren i, j = 0, 0) och axlar ur en av dess pelare. */
  function radAxlar(v) {
    const p = v.primitiv, r = v.rad || { i: 0, j: 0, ax: 3, ay: 3 }, a = (p.vrid || 0) * Math.PI / 180;
    const u = [Math.cos(a), Math.sin(a)], w = [-Math.sin(a), Math.cos(a)];
    return { u, w, o: [p.x - u[0] * r.i * r.ax - w[0] * r.j * r.ay, p.y - u[1] * r.i * r.ax - w[1] * r.j * r.ay] };
  }
  /**
   * Gör om pelarraden som pelaren id hör till med de nya värdena (nx, ny, ax, ay, dolda). Ger { volymer, id } med
   * listan där radens pelare är utbytta, och id för pelaren på samma plats i raden (eller den första). nyttId() ger
   * id till nya pelare. Med en pelare och inga dolda försvinner raden och pelaren blir en vanlig pelare.
   */
  function pelarrad(volymer, id, ny, nyttId) {
    const v = volymer.find(x => x.id === id);
    if (!arPelare(v)) return { volymer, id };
    const r0 = Object.assign({ id: 'r' + id, i: 0, j: 0, nx: 1, ny: 1, ax: 3, ay: 3, dolda: [] }, v.rad || {});
    const heltal = (x, d) => (typeof x === 'number' && isFinite(x) ? Math.max(1, Math.min(50, Math.round(x))) : d);
    const matt = (x, d) => (typeof x === 'number' && isFinite(x) && x > 0 ? Math.min(500, x) : d);
    const r = { id: r0.id, nx: heltal(ny.nx, r0.nx), ny: heltal(ny.ny, r0.ny), ax: matt(ny.ax, r0.ax), ay: matt(ny.ay, r0.ay), dolda: Array.isArray(ny.dolda) ? ny.dolda.slice() : (r0.dolda || []).slice() };
    while (r.nx * r.ny > RAD_MAX) { if (r.nx >= r.ny) r.nx--; else r.ny--; }
    r.dolda = [...new Set(r.dolda)].filter(k => { const [i, j] = k.split(',').map(Number); return i < r.nx && j < r.ny; });
    const { u, w, o } = radAxlar(Object.assign({}, v, { rad: r0 }));
    const gamla = volymer.filter(x => x.rad && x.rad.id === r0.id);
    if (!gamla.length) gamla.push(v);
    const perPlats = new Map(gamla.map(x => [`${(x.rad || { i: 0 }).i},${(x.rad || { j: 0 }).j}`, x]));
    const ids = new Set(gamla.map(x => x.id));
    // länkar till annat än raden står kvar på den första pelaren
    const andraLankar = [...new Set(gamla.flatMap(x => (x.primitiv.lankar || []).filter(l => !ids.has(l))))];
    const bas = String(v.namn || 'Pelare').replace(/\s*\(\d+:\d+\)$/, '');
    let synliga = [];
    for (let j = 0; j < r.ny; j++) for (let i = 0; i < r.nx; i++) if (!r.dolda.includes(`${i},${j}`)) synliga.push([i, j]);
    if (!synliga.length) { synliga = [[r0.i, r0.j]]; r.dolda = r.dolda.filter(k => k !== `${r0.i},${r0.j}`); }
    const ensam = r.nx * r.ny === 1;
    const nya = synliga.map(([i, j]) => {
      const fore = perPlats.get(`${i},${j}`);
      const k = JSON.parse(JSON.stringify(v));
      k.id = fore ? fore.id : nyttId();
      k.primitiv.x = Math.round((o[0] + u[0] * i * r.ax + w[0] * j * r.ay) * 1000) / 1000;
      k.primitiv.y = Math.round((o[1] + u[1] * i * r.ax + w[1] * j * r.ay) * 1000) / 1000;
      k.primitiv.lankar = [];
      if (fore) { k.golv = fore.golv; k.primitiv.pa = fore.primitiv.pa; }
      if (ensam) { delete k.rad; k.namn = bas; } else { k.rad = Object.assign({}, r, { i, j, dolda: r.dolda.slice() }); k.namn = `${bas} (${j + 1}:${i + 1})`; }
      return uppdatera(k);
    });
    nya.forEach((k, n) => { if (n > 0) { k.primitiv.lankar.push(nya[n - 1].id); nya[n - 1].primitiv.lankar.push(k.id); } });
    nya[0].primitiv.lankar.push(...andraLankar);
    andraLankar.forEach(l => { const a = volymer.find(x => x.id === l); if (a) a.primitiv.lankar = [...new Set((a.primitiv.lankar || []).filter(x => !ids.has(x)).concat(nya[0].id))]; });
    const ut = [];
    let lagt = false;
    for (const x of volymer) {
      if (ids.has(x.id)) { if (!lagt) { ut.push(...nya); lagt = true; } continue; }
      ut.push(x);
    }
    const r1 = v.rad || { i: 0, j: 0 }, sammaPlats = nya.find(k => (k.rad ? k.rad.i : 0) === r1.i && (k.rad ? k.rad.j : 0) === r1.j);
    return { volymer: ut, id: (sammaPlats || nya[0]).id };
  }
  /** Platserna i raden som är dolda, i zonen: [{ nyckel: 'i,j', x, y }]. */
  function doldaPelare(v) {
    if (!v || !v.rad || !(v.rad.dolda || []).length) return [];
    const { u, w, o } = radAxlar(v), r = v.rad;
    return r.dolda.map(k => { const [i, j] = k.split(',').map(Number); return { nyckel: k, x: o[0] + u[0] * i * r.ax + w[0] * j * r.ay, y: o[1] + u[1] * i * r.ax + w[1] * j * r.ay }; });
  }
  /** Pelarens mått från ett annat pelarmått (form, b, d, höjd) till alla i samma rad. */
  function likaPelare(volymer, v) {
    if (!v || !v.rad) return;
    for (const x of volymer) {
      if (x === v || !x.rad || x.rad.id !== v.rad.id) continue;
      const p = x.primitiv, q = v.primitiv;
      Object.assign(p, { typ: q.typ, b: q.b, n: q.n, tak: 'platt', th: 0 });
      if (q.typ === 'block') p.d = q.d; else delete p.d;
      x.takfot = v.takfot;
      if (!p.golvAuto) x.golv = v.golv;
      uppdatera(x);
    }
  }

  /**
   * Vinklarna i hörnen på en oregelbunden kropp (0.17.5.1): polygon, skiva, mur och fotavtryck som inte är
   * rektanglar. Runda kroppar, N-hörn och pelare har inga. Ger [{ p: [x, y], vinkel (grader, inre), bisektris:
   * [ux, uy] (in i formen), fran (radianer: bågen går moturs från den riktningen) }]; muren vinkeln mellan
   * sträckorna i brytpunkterna.
   */
  function hornVinklar(v) {
    const p = (v && v.primitiv) || {};
    if (!v || arPelare(v) || p.typ === 'sfar' || p.typ === 'cylinder') return [];
    const ut = [], vinkel = (q, a, b) => {
      const u = [a[0] - q[0], a[1] - q[1]], w = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u), lw = Math.hypot(...w);
      if (lu < 1e-6 || lw < 1e-6) return null;
      // från w moturs till u: den inre vinkeln i en moturs ring (från nästa hörn till förra)
      let g = Math.atan2(w[0] * u[1] - w[1] * u[0], w[0] * u[0] + w[1] * u[1]) * 180 / Math.PI;
      if (g < 0) g += 360;
      const m = [u[0] / lu + w[0] / lw, u[1] / lu + w[1] / lw], lm = Math.hypot(...m);
      let bis = lm > 1e-6 ? [m[0] / lm, m[1] / lm] : [-w[1] / lw, w[0] / lw];
      if (g > 180) bis = [-bis[0], -bis[1]];
      return { vinkel: Math.round(g * 100) / 100, bisektris: bis, fran: Math.atan2(w[1], w[0]), franU: Math.atan2(u[1], u[0]) };
    };
    if (p.typ === 'mur' && Array.isArray(p.pts)) {
      const r = (p.vrid || 0) * Math.PI / 180, c = Math.cos(r), s2 = Math.sin(r);
      const P = p.pts.map(([a, b]) => [p.x + a * c - b * s2, p.y + a * s2 + b * c]), n = P.length, slut = !!p.sluten && n >= 3;
      for (let i = slut ? 0 : 1; i < (slut ? n : n - 1); i++) {
        const g = vinkel(P[i], P[(i - 1 + n) % n], P[(i + 1) % n]);
        // en rak fortsättning (en ny punkt mitt på en sträcka, 0.17.6) har ingen vinkel att visa
        if (g && Math.abs(Math.min(g.vinkel, 360 - g.vinkel) - 180) > 0.05) ut.push({ p: P[i], vinkel: Math.min(g.vinkel, 360 - g.vinkel), bisektris: g.vinkel > 180 ? [-g.bisektris[0], -g.bisektris[1]] : g.bisektris, fran: g.vinkel > 180 ? g.franU : g.fran });
      }
      return ut;
    }
    const f = moturs(v.fotavtryck || []);
    if (f.length < 3 || f.length > 40) return ut;
    if (f.length === 4) {
      let rak = true;
      for (let i = 0; i < 4 && rak; i++) { const a = f[i], b = f[(i + 1) % 4], c2 = f[(i + 2) % 4]; const u = [b[0] - a[0], b[1] - a[1]], w = [c2[0] - b[0], c2[1] - b[1]]; rak = Math.abs(u[0] * w[0] + u[1] * w[1]) / (Math.hypot(...u) * Math.hypot(...w) || 1) < 0.001; }
      if (rak) return ut;
    }
    f.forEach((q, i) => { const g = vinkel(q, f[(i - 1 + f.length) % f.length], f[(i + 1) % f.length]); if (g && Math.abs(g.vinkel - 180) > 0.05) ut.push(Object.assign({ p: q }, g)); });
    return ut;
  }

  return {
    hornVinklar,
    pelarrad, doldaPelare, likaPelare, arPelare,
    BASFORMER, nyKropp, tillNyStil, takFor, lutningFor, satLutning, satTak, vaningar, kanter, silhuett,
    nyStil, nyForm, gammaltTak, harledd, behallForm,
    utdragen, nockAxel, harTakfall,
    TYPER, ny, franVolym, uppdatera, fotavtryck, mitt, plan, hojdVid, takytor, inutiVolym, topp,
    snapp, kontakter, komponent, komponentLast, lankade, vaxlaLank, flytta, vrid, underlag, synligaKanter, skarningar,
    tyngdpunkt, inuti, konvex, overlappar, langsida,
  };
}));
