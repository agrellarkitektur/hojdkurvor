// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Situationsplanen (0.16.0): det som planvyn, PDF:en och DXF:en har gemensamt.
 *
 *   enheter(volymer, { oppen })   Det som ritas som en byggnad: kroppar med samma status som går in i
 *                                 varandra eller ligger an blir ett yttre skal (unionen). Den markerade
 *                                 kroppens skal (oppen = kroppens id) delas upp i sina kroppar, så att de
 *                                 kan ändras var för sig.
 *   matt(volymer, granser, opt)   Måtten: till tomtgräns (nya och tillbyggnader), yttermått och mått mellan
 *                                 byggnader, räknade på enheterna. Dolda och flyttade mått ur kroppens fält
 *                                 matt (se nedan).
 *   ritning(data, { skala })      Hela planen som linjer, ytor och texter i zonens koordinater, med
 *                                 papperets mått (mm) för linjebredder och texthöjder. PDF och DXF ritar den.
 *   pdf(opt), dxf(opt)            Situationsplanen som vektor-PDF (A4/A3, ritningshuvud, teckenförklaring,
 *                                 norrpil och skalstock) och som DXF med ett lager per innehåll.
 *   ram(opt)                      Kartfältet i zonen för ett format och en skala.
 *
 * Kroppens fält matt (valfritt, 0.16.0): { "<enhet>|<mått>": { dold: true } | { off: meter } }. Enheten är
 * kropparnas id i bokstavsordning med +, måttet t.ex. g0 (första gränsmåttet), y|90|0 (yttermått, normalens
 * riktning och ordning) eller r|<annan enhet>|0. Fältet ligger på enhetens första kropp (i bokstavsordning).
 * Sedan 0.16.6 också: gh|<hörn> { horn, mot } (ett eget gränsmått från hörnet i skalet), ys|<sida> { sida, off }
 * (ett eget yttermått), et|<k> { t: [dx, dy], pil: [dx, dy] } (etikettens text och ledarens pil, relativt
 * etikettens mitt) och nr|<ring>.<hörn> { d: [dx, dy] } (hörnets nummer flyttat).
 *
 * Kräver Kropp (och Utskrift, Dxf för pdf och dxf).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Situationsplan = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const g = n => (typeof globalThis !== 'undefined' && globalThis[n]) || (typeof window !== 'undefined' && window[n]) || null;
  const K = () => g('Kropp') || require('./kropp.js');
  const RAD = Math.PI / 180;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, s) => [a[0] * s, a[1] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const perp = a => [-a[1], a[0]];
  const tyngd = p => mul(p.reduce((s, q) => add(s, q), [0, 0]), 1 / p.length);
  const fmt = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d).replace('.', ',');
  /** Mått i meter med två decimaler, också när de är jämna (0.17.1, ägarens synpunkt: samma antal decimaler). */
  const mattText = v => fmt(v, 2);
  const ORDNING = { rivs: 0, befintlig: 1, tillbyggnad: 2, ny: 3 };

  // ------------------------------------------------------------------
  // Enheterna
  // ------------------------------------------------------------------
  const enhetsId = ids => ids.slice().sort().join('+');
  /** Enheterna att rita och måttsätta. Varje enhet: { id, status, kroppar, ringar, yttre, agare, oppen, volymer }. */
  function enheter(volymer, opt = {}) {
    const Kr = K(), lista = (volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3);
    const per = new Map(lista.map(v => [v.id, v]));
    const ut = [];
    for (const s of Kr.skal(lista)) {
      const vol = s.kroppar.map(id => per.get(id));
      if (opt.oppen != null && s.kroppar.length > 1 && s.kroppar.includes(opt.oppen)) {
        vol.forEach(v => ut.push({ id: enhetsId([v.id]), status: s.status, kroppar: [v.id], ringar: [Kr.moturs(v.fotavtryck)], yttre: Kr.moturs(v.fotavtryck), agare: v.id, oppen: true, skal: s.id, volymer: [v] }));
      } else {
        const ids = s.kroppar.slice().sort();
        ut.push({ id: enhetsId(s.kroppar), status: s.status, kroppar: s.kroppar, ringar: s.ringar, yttre: s.yttre, agare: ids[0], oppen: false, skal: s.id, volymer: vol });
      }
    }
    return ut;
  }
  /** Enheten som en kropp hör till. */
  const enhetFor = (enh, id) => enh.find(e => e.kroppar.includes(id)) || null;

  // ------------------------------------------------------------------
  // Måtten
  // ------------------------------------------------------------------
  /** Kroppens sida som en sida i skalet kan ändras genom: samma linje, och skalsidans slut i kroppssidans slut. */
  function sidaIKropp(e, s, tol = 0.005) {
    const Kr = K();
    for (const v of e.volymer) {
      for (const x of Kr.sidor(v.fotavtryck)) {
        if (dot(x.u, s.u) < 0.99999) continue;
        if (Math.abs(dot(sub(s.a, x.a), x.n)) > tol || Math.abs(dot(sub(s.b, x.a), x.n)) > tol) continue;
        if (len(sub(s.b, x.b)) > tol) continue;
        const ta = dot(sub(s.a, x.a), x.u);
        if (ta < -tol || ta > x.l + tol) continue;
        return { kropp: v.id, i: x.i, l: x.l };
      }
    }
    return null;
  }
  /** Nycklarna för yttermåtten: normalens riktning (hela grader) och ordningen bland sidor med samma riktning. */
  function sidnycklar(sd) {
    const ut = new Map(), grupp = new Map();
    sd.forEach(s => { const a = Math.round(((Math.atan2(s.n[1], s.n[0]) / RAD) % 360 + 360) % 360) % 360; if (!grupp.has(a)) grupp.set(a, []); grupp.get(a).push(s); });
    for (const [a, l] of grupp) l.sort((x, y) => dot(y.a, y.n) - dot(x.a, x.n)).forEach((s, k) => ut.set(s.i, `y|${a}|${k}`));
    return ut;
  }
  /**
   * Måtten för planen. opt: { oppen, visa: { grans, ytter, relativa } }.
   * Ger [{ typ: 'grans'|'sida'|'relativ', nyckel, agare, enhet, kroppar, fran, till, n, d, text, off, dold, andra }]:
   *   n    sidan som måttlinjen ligger åt (yttermått och mått mellan byggnader)
   *   off  sparad förskjutning i meter (eller null: ritas med standardavståndet)
   *   andra hur måttet ändras: { flytta: [dx, dy] per meter, kroppar } eller { kropp, i } (sidans längd), eller null
   */
  /** Mitten och radien för en rund kropp (cylinder utan hörn, sfär), annars null. */
  function rundKropp(v) {
    const p = v && v.primitiv;
    if (!p || !(p.typ === 'sfar' || (p.typ === 'cylinder' && !(p.n >= 3)))) return null;
    const c = [p.x, p.y], f = v.fotavtryck || [];
    if (f.length < 8) return null;
    return { c, r: Math.max(...f.map(q => len(sub(q, c)))) };
  }
  function matt(volymer, granser, opt = {}) {
    // omgivningen måttsätts inte (0.17.0, CS), och inte heller pelare och murar (0.17.5.1, HI)
    const arMur = v => !!(v && v.primitiv && v.primitiv.typ === 'mur');
    volymer = (volymer || []).filter(v => !K().omgivning(v) && !K().pelare(v) && !arMur(v));
    const Kr = K(), visa = Object.assign({ grans: true, ytter: true, relativa: true }, opt.visa || {});
    const enh = (opt.enheter || enheter(volymer, opt)).filter(e => !e.volymer.every(v => K().omgivning(v) || K().pelare(v) || arMur(v)));
    const per = new Map((volymer || []).map(v => [v.id, v]));
    const annot = (e, nyckel) => { const v = per.get(e.agare), a = v && v.matt && v.matt[`${e.id}|${nyckel}`]; return a || {}; };
    const egna = (e, prefix) => egnaFor(volymer, e, prefix);
    const ut = [];
    const pseudo = enh.map(e => ({ id: e.id, fotavtryck: e.yttre, e }));
    const gm = new Map();
    const gpts = (granser || []).map(g => g.pts || g);
    if (granser && granser.length) pseudo.forEach(p => {
      if (p.e.status !== 'ny' && p.e.status !== 'tillbyggnad') return;
      // en rund byggnad (0.17.2, GF): från mitten vinkelrätt mot de två närmaste gränserna (åt olika håll), inte från
      // polygonens hörn
      const rund = p.e.kroppar.length === 1 ? rundKropp(per.get(p.e.kroppar[0])) : null;
      let m = rund ? radiellaGransmatt(rund.c, gpts) : Kr.gransmatt(p.fotavtryck, granser);
      gm.set(p.id, m);
      if (!visa.grans) return;
      m.forEach((x, k) => {
        const nyckel = 'g' + k, a = annot(p.e, nyckel);
        // måttet draget till en annan gräns (0.16.4, DG): { mot: [gräns, sträcka] }, om hörnet går att mäta
        // vinkelrätt mot den
        let till = x.till, d = x.d, mot = null;
        if (Array.isArray(a.mot)) {
          const g = gpts[a.mot[0]], s0 = g && g[a.mot[1]], s1 = g && g[a.mot[1] + 1];
          if (s0 && s1) {
            const e = sub(s1, s0), l2 = dot(e, e), t = l2 ? dot(sub(x.fran, s0), e) / l2 : -1;
            if (t >= -0.01 && t <= 1.01) { const f = add(s0, mul(e, t)), dd = len(sub(f, x.fran)); if (dd > 0.05) { till = f; d = dd; mot = a.mot; } }
          }
        }
        ut.push({ typ: 'grans', nyckel, agare: p.e.agare, enhet: p.e.id, kroppar: p.e.kroppar, fran: x.fran, till, d, text: mattText(d), off: null, dold: !!a.dold, mot,
          andra: { flytta: norm(sub(x.fran, till)), kroppar: p.e.kroppar } });
      });
      // egna gränsmått från valda hörn (0.16.6, BN/BO): gh|<hörn> = { horn, mot }
      // Ett hörn kan ha två (0.17.4): gh|<hörn>|2 går utan vald gräns till den närmaste i en annan riktning än
      // måtten som redan går från hörnet
      for (const [nyckel, a] of egna(p.e, 'gh|')) {
        const c = p.fotavtryck[a.horn];
        if (!c) continue;
        const undan = ut.filter(m => m.typ === 'grans' && m.enhet === p.e.id && !m.dold && len(sub(m.fran, c)) < 0.002 && m.d > 0.05).map(m => norm(sub(m.till, m.fran)));
        const r = gransVinkelratt(c, gpts, a.mot, undan);
        if (!r) continue;
        ut.push({ typ: 'grans', nyckel, agare: p.e.agare, enhet: p.e.id, kroppar: p.e.kroppar, fran: c, till: r.till, d: r.d, text: mattText(r.d), off: null, dold: false, mot: r.mot, egen: true,
          andra: { flytta: norm(sub(c, r.till)), kroppar: p.e.kroppar } });
      }
    });
    const tillb = pseudo.filter(q => q.e.status === 'tillbyggnad');
    if (visa.ytter) pseudo.forEach(p => {
      if (p.e.status === 'rivs') return;
      // en rund byggnad måttsätts med radien, inte som en polygon (0.17.1)
      const rund = p.e.kroppar.length === 1 ? rundKropp(per.get(p.e.kroppar[0])) : null;
      if (rund) {
        const a = annot(p.e, 'radie'), vk = (a.vinkel != null ? a.vinkel : 45) * Math.PI / 180;
        ut.push({ typ: 'radie', nyckel: 'radie', agare: p.e.agare, enhet: p.e.id, kroppar: p.e.kroppar, fran: rund.c, till: add(rund.c, [rund.r * Math.cos(vk), rund.r * Math.sin(vk)]),
          d: rund.r, text: `R ${mattText(rund.r)}`, off: null, dold: !!a.dold, andra: null });
        return;
      }
      const sd = Kr.sidor(p.fotavtryck), nyck = sidnycklar(sd);
      // en befintlig byggnad får bara yttermått på sidan där en tillbyggnad sitter (0.16.4, DH), utanför den
      const befintlig = p.e.status === 'befintlig';
      const sidorna = befintlig ? [...Kr.fogsidor(p, tillb)] : Kr.yttermattSidor(p, pseudo.filter(q => q.e.status !== 'rivs'), gm.get(p.id));
      sidorna.forEach(i => {
        const s = sd.find(x => x.i === i);
        if (!s) return;
        const nyckel = nyck.get(i), a = annot(p.e, nyckel);
        const andra = p.e.kroppar.length === 1 ? { kropp: p.e.kroppar[0], i: s.i } : sidaIKropp(p.e, s);
        let bas = 0;
        if (befintlig) for (const q of tillb) if (Kr.fogsidor(q, [p]).size) for (const r of q.fotavtryck) bas = Math.max(bas, dot(sub(r, s.a), s.n));
        ut.push({ typ: 'sida', nyckel, agare: p.e.agare, enhet: p.e.id, kroppar: p.e.kroppar, fran: s.a, till: s.b, n: s.n, d: s.l, text: mattText(s.l), off: a.off != null ? a.off : null, bas, dold: !!a.dold, andra });
      });
      // egna yttermått på valda sidor (0.16.6): ys|<sida> = { sida, off }
      const auto = new Set(sidorna);
      for (const [nyckel, a] of egna(p.e, 'ys|')) {
        const s = sd.find(x => x.i === a.sida);
        if (!s || auto.has(s.i)) continue;
        const andra = p.e.kroppar.length === 1 ? { kropp: p.e.kroppar[0], i: s.i } : sidaIKropp(p.e, s);
        ut.push({ typ: 'sida', nyckel, agare: p.e.agare, enhet: p.e.id, kroppar: p.e.kroppar, fran: s.a, till: s.b, n: s.n, d: s.l, text: mattText(s.l), off: a.off != null ? a.off : null, bas: 0, dold: false, egen: true, andra });
      }
    });
    if (visa.relativa) {
      const lista = pseudo.filter(q => q.e.status !== 'rivs');
      const raknare = new Map();
      Kr.relativaMatt(lista).forEach(r => {
        const e = lista.find(q => q.id === r.kropp).e, bas = `r|${r.mot}`, k = raknare.get(bas) || 0;
        raknare.set(bas, k + 1);
        const nyckel = `${bas}|${k}`, a = annot(e, nyckel);
        ut.push({ typ: 'relativ', nyckel, agare: e.agare, enhet: e.id, kroppar: e.kroppar, fran: r.fran, till: r.till, n: r.n, d: r.d, text: mattText(r.d), off: a.off != null ? a.off : null, dold: !!a.dold,
          andra: { flytta: norm(sub(r.ande, r.fast)), kroppar: e.kroppar } });
      });
    }
    raderna(ut.filter(m => (m.typ === 'sida' || m.typ === 'relativ') && !m.dold), pseudo);
    return ut;
  }
  /**
   * Måtten på samma sida samlas i rader utanför byggnaden (0.16.6, BQ): yttermått och mått mellan byggnader
   * som har samma riktning, hör till byggnader som ligger an mot varandra och följer på varandra längs sidan
   * ritas på en gemensam linje utanför det yttersta av dem (en måttkedja). Ett mått som spänner över andra
   * (yttermåttet för hela huset) hamnar på raden utanför. Sätter bas (meter från måttets början ut till
   * kedjans linje) och rad (0, 1 …); ritningen lägger raderna 4 mm + 5 mm per rad utanför. Flyttade mått
   * (off) behåller sitt läge.
   */
  function raderna(lista, pseudo) {
    const Kr = K();
    // byggnader som ligger an mot varandra hör ihop
    const rot = new Map(pseudo.map(p => [p.e.id, p.e.id]));
    const hitta = x => { while (rot.get(x) !== x) x = rot.get(x); return x; };
    for (let i = 0; i < pseudo.length; i++) for (let j = i + 1; j < pseudo.length; j++) {
      if (Kr.fogsidor(pseudo[i], [pseudo[j]]).size) rot.set(hitta(pseudo[i].e.id), hitta(pseudo[j].e.id));
    }
    const grupper = [];
    for (const m of lista) {
      const u = [m.n[1], -m.n[0]], a = dot(m.fran, u), b = dot(m.till, u);
      const x = { m, lo: Math.min(a, b), hi: Math.max(a, b), niva: dot(m.fran, m.n) + (m.bas || 0), kl: hitta(m.enhet) };
      const g = grupper.find(q => q.kl === x.kl && dot(q.n, m.n) > 0.9999);
      if (g) g.lista.push(x); else grupper.push({ kl: x.kl, n: m.n, lista: [x] });
    }
    for (const g of grupper) {
      // delgrupper längs sidan: mått som överlappar eller möts
      const l = g.lista.slice().sort((p, q) => p.lo - q.lo), delar = [];
      for (const x of l) { const d = delar[delar.length - 1]; if (d && x.lo <= d.hi + 0.05) { d.lista.push(x); d.hi = Math.max(d.hi, x.hi); } else delar.push({ hi: x.hi, lista: [x] }); }
      for (const d of delar) {
        const niva = Math.max(...d.lista.map(x => x.niva)), lagda = [];
        d.lista.sort((p, q) => (p.hi - p.lo) - (q.hi - q.lo));
        for (const x of d.lista) {
          let rad = 0;
          for (const y of lagda) if (Math.min(x.hi, y.hi) - Math.max(x.lo, y.lo) > 0.02) rad = Math.max(rad, y.rad + 1);
          x.rad = rad; lagda.push(x);
          x.m.bas = niva - dot(x.m.fran, x.m.n);
          x.m.rad = rad;
        }
      }
    }
  }
  /** Avståndet ut till en måttrad, i meter: bas + 4 mm + 5 mm per rad (0.16.6). */
  const mattAvst = (m, mm) => (m.off != null ? m.off : (m.bas || 0) + (4 + 5 * (m.rad || 0)) * mm);
  /** Kroppens egna anteckningar för enheten som börjar på prefix: [[nyckel, värde]]. */
  function egnaFor(volymer, e, prefix) {
    const v = (volymer || []).find(x => x.id === e.agare);
    if (!v || !v.matt) return [];
    const ut = [], f = e.id + '|' + prefix;
    for (const [k, a] of Object.entries(v.matt)) if (k.startsWith(f) && a && typeof a === 'object') ut.push([k.slice(e.id.length + 1), a]);
    return ut;
  }
  /**
   * Ett vinkelrätt mått från hörnet c till närmaste gränssträcka (eller till sträckan mot = [gräns, sträcka]), utan
   * vald sträcka bara åt ett annat håll än riktningarna i undan. Ger { till, d, mot } eller null.
   */
  /**
   * Gränsmåtten för en rund byggnad (0.17.2): från mitten c vinkelrätt mot den närmaste gränssträckan och mot den
   * närmaste som går i en annan riktning (mer än 30°, inte rakt motsatt). Ger [{ fran, till, d }] som Kropp.gransmatt.
   */
  function radiellaGransmatt(c, gpts) {
    const kand = [];
    gpts.forEach(g => { for (let si = 0; si + 1 < g.length; si++) {
      const s0 = g[si], s1 = g[si + 1], e = sub(s1, s0), l2 = dot(e, e), t = l2 ? dot(sub(c, s0), e) / l2 : -1;
      if (t < 0 || t > 1) continue;
      const f = add(s0, mul(e, t)), d = len(sub(f, c));
      if (d > 0.05 && d < 150) kand.push({ fran: c, till: f, d, u: norm(sub(f, c)) });
    } });
    kand.sort((a, b) => a.d - b.d);
    const ut = kand.slice(0, 1);
    const andra = kand.find(k => ut.length && Math.abs(dot(k.u, ut[0].u)) < Math.cos(30 * RAD));
    if (andra) ut.push(andra);
    return ut.map(({ fran, till, d }) => ({ fran, till, d }));
  }
  function gransVinkelratt(c, gpts, mot, undan = []) {
    let bast = null;
    const prova = (gi, si, fri) => {
      const g = gpts[gi], s0 = g && g[si], s1 = g && g[si + 1];
      if (!s0 || !s1) return;
      const e = sub(s1, s0), l2 = dot(e, e), t = l2 ? dot(sub(c, s0), e) / l2 : -1;
      if (t < -0.01 || t > 1.01) return;
      const f = add(s0, mul(e, t)), d = len(sub(f, c));
      // undan (0.17.4): riktningar som redan har ett mått från hörnet; ett nytt mått går mer än 30° från dem
      if (!fri && d > 0.05 && undan.some(u => dot(norm(sub(f, c)), u) > Math.cos(30 * RAD))) return;
      if (d > 0.05 && d < 150 && (!bast || d < bast.d)) bast = { till: f, d, mot: [gi, si] };
    };
    if (Array.isArray(mot)) prova(mot[0], mot[1], true);
    if (!bast) gpts.forEach((g, gi) => { for (let si = 0; si + 1 < g.length; si++) prova(gi, si); });
    return bast;
  }
  /** Sätter (eller tar bort) en anteckning för ett mått på kroppen som äger det. Ändrar volymen. */
  function satAnnot(volymer, m, varde) {
    const v = (volymer || []).find(x => x.id === m.agare);
    if (!v) return;
    const k = `${m.enhet}|${m.nyckel}`;
    v.matt = Object.assign({}, v.matt || {});
    if (varde == null) delete v.matt[k]; else v.matt[k] = varde;
    if (!Object.keys(v.matt).length) delete v.matt;
  }
  /** Tar bort dolda mått (alla, eller för en enhet). */
  function visaDolda(volymer) {
    for (const v of volymer || []) {
      if (!v.matt) continue;
      for (const [k, a] of Object.entries(v.matt)) if (a && a.dold) { if (Object.keys(a).length > 1) { const b = Object.assign({}, a); delete b.dold; v.matt[k] = b; } else delete v.matt[k]; }
      if (!Object.keys(v.matt).length) delete v.matt;
    }
  }

  // ------------------------------------------------------------------
  // Etiketter
  // ------------------------------------------------------------------
  /**
   * Etiketternas texter för en enhet (0.16.4, DI), samma i planvyn och på ritningen. mm = meter per mm på papperet.
   * Namnet i fetstil, FG och arean mindre. Får texterna inte plats i byggnaden står de utanför, med en ledare in
   * till fotavtrycket, åt det håll där det är mest plats. marken: [[lager, linje]] (nockar flyttar texten åt sidan);
   * enh: alla enheter (för att hålla texten borta från de andra byggnaderna).
   * Ger { texter: [{ p, text, h (mm), vinkel, fet, halo, ha }], rutor: [{ p, vinkel, b, h }] (m), ledare: [ledarGeometri] }.
   */
  function etikettText(e, volymer, mm, marken, enh, hinder) {
    const Kr = K(), ut = { texter: [], rutor: [], ledare: [], grupper: [] }, RH = 3.0;
    const bredd = r => r.text.length * r.h * 0.58 * mm;
    const per = new Map((volymer || []).map(v => [v.id, v]));
    const agare = per.get(e.agare), annot = k => (agare && agare.matt && agare.matt[`${e.id}|et|${k}`]) || {};
    const arPunkt = p => Array.isArray(p) && p.length === 2 && p.every(x => typeof x === 'number' && isFinite(x));
    etiketter(e, volymer).forEach((et, k) => {
      const rad = et.rader.filter(r => r.text);
      if (!rad.length) return;
      const u = [Math.cos(et.vinkel), Math.sin(et.vinkel)], nn = [-u[1], u[0]];
      const a = annot(k), gi = ut.grupper.length;
      const grupp = { k, nyckel: 'et|' + k, agare: e.agare, enhet: e.id, bas: et.p, text: null, pil: null, flyttad: arPunkt(a.t), pilVald: arPunkt(a.pil) };
      ut.grupper.push(grupp);
      // flyttad av användaren (0.16.6, BN): texten där den släpptes, med ledare om den står utanför byggnaden
      // eller om pilen är vald; annars i byggnadens riktning
      if (grupp.flyttad) {
        const q = add(et.p, a.t), inne = e.ringar.some(r => Kr.inuti(r, q[0], q[1])) && !grupp.pilVald;
        grupp.text = q;
        if (inne) {
          const y0 = (rad.length - 1) / 2 * RH * mm;
          rad.forEach((r, i) => {
            const p = add(q, mul(nn, y0 - i * RH * mm));
            ut.texter.push({ p, text: r.text, h: r.h, vinkel: et.vinkel, fet: r.fet, halo: false, ha: 'center', g: gi });
            ut.rutor.push({ p, vinkel: et.vinkel, b: bredd(r) + 1.6 * mm, h: r.h * 1.5 * mm });
          });
          return;
        }
        const pil = add(et.p, grupp.pilVald ? a.pil : [0, 0]);
        grupp.pil = pil;
        ledareMedText(ut, rad, pil, q, mm, gi, bredd, RH);
        return;
      }
      const passar = rad.every(r => bredd(r) < et.bredd - 1.2 * mm) && et.djup >= (rad.length * RH + 0.6) * mm;
      if (passar && !grupp.pilVald) {
        const y0 = (rad.length - 1) / 2 * RH * mm;
        // en nock genom etikettens mitt: texten flyttas till sidan av den (0.16.1)
        const skift = sidanOmNock(et.p, nn, (marken || []).filter(m => m[0] === 'NOCK').map(m => m[1]), (rad.length * RH * mm) / 2 + 0.6 * mm);
        grupp.text = add(et.p, skift);
        rad.forEach((r, i) => {
          const p = add(add(et.p, skift), mul(nn, y0 - i * RH * mm));
          ut.texter.push({ p, text: r.text, h: r.h, vinkel: et.vinkel, fet: r.fet, halo: false, ha: 'center', g: gi });
          ut.rutor.push({ p, vinkel: et.vinkel, b: bredd(r) + 1.6 * mm, h: r.h * 1.5 * mm });
        });
        return;
      }
      // utanför byggnaden, med en ledare (0.16.4, DI); bort från andra byggnader och från måtten (0.16.6, BQ)
      const c = et.p, andra = (enh || []).filter(x => x !== e && x.status !== 'rivs'), pil = add(c, grupp.pilVald ? a.pil : [0, 0]);
      const tb = Math.max(...rad.map(bredd)), th = rad.length * RH * mm;
      let bast = null;
      for (const ut2 of [6, 14, 24]) for (let k2 = 0; k2 < 8; k2++) {
        const vk = (45 + k2 * 45) * RAD, d = [Math.cos(vk), Math.sin(vk)];
        const R = Math.max(0, ...e.yttre.map(q => dot(sub(q, c), d)));
        const q = add(c, mul(d, R + ut2 * mm));
        const mitt = add(q, [(d[0] >= 0 ? 1 : -1) * (tb / 2 + 3 * mm), 0]);
        let poang = 1e9;
        for (const o of andra) {
          for (const r of o.ringar) if (Kr.inuti(r, mitt[0], mitt[1]) || Kr.inuti(r, q[0], q[1])) poang = -1e9;
          for (const p of o.yttre) poang = Math.min(poang, len(sub(p, mitt)));
        }
        // textens ruta mot måttlinjerna: avståndet från rutan, negativt när en linje går genom den
        for (const [a2, b2] of hinder || []) poang = Math.min(poang, rutaAvst(mitt, tb / 2 + 1.5 * mm, th / 2 + 1 * mm, a2, b2) + 2 * mm);
        if (Kr.inuti(e.yttre, mitt[0], mitt[1])) poang -= 1e6;
        poang += d[1] * 0.02 + d[0] * 0.01 - ut2 * mm * 0.05;   // hellre nära, uppåt och åt höger när det är lika
        if (!bast || poang > bast.poang + 1e-9) bast = { q, poang };
      }
      grupp.text = bast.q; grupp.pil = pil;
      ledareMedText(ut, rad, pil, bast.q, mm, gi, bredd, RH);
    });
    return ut;
  }
  /** Ledaren från pil till q och texterna efter den (0.16.4, utbrutet 0.16.6). */
  function ledareMedText(ut, rad, pil, q, mm, gi, bredd, RH) {
    const g = ledarGeometri({ pts: [pil, q], text: 'x' }, mm);
    if (!g) return;
    g.g = gi;
    ut.ledare.push(g);
    const y0 = (rad.length - 1) / 2 * RH * mm, sgn = g.ha === 'left' ? 1 : -1;
    rad.forEach((r, i) => {
      const p = add(g.textP, [0, y0 - i * RH * mm]);
      ut.texter.push({ p, text: r.text, h: r.h, vinkel: 0, fet: r.fet, halo: true, ha: g.ha, g: gi });
      ut.rutor.push({ p: add(p, [sgn * bredd(r) / 2, 0]), vinkel: 0, b: bredd(r) + 1.6 * mm, h: r.h * 1.5 * mm });
    });
  }
  /** Avståndet från en axelparallell ruta (mitt c, halva bredden hb, halva höjden hh) till sträckan a–b; negativt om den går igenom. */
  function rutaAvst(c, hb, hh, a, b) {
    let bast = Infinity;
    const N = Math.min(200, Math.ceil(len(sub(b, a)) / Math.max(0.05, Math.min(hb, hh) / 2)) + 1);
    for (let i = 0; i <= N; i++) {
      const p = add(a, mul(sub(b, a), i / N)), dx = Math.abs(p[0] - c[0]) - hb, dy = Math.abs(p[1] - c[1]) - hh;
      const d = dx <= 0 && dy <= 0 ? Math.max(dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
      bast = Math.min(bast, d);
    }
    return bast;
  }
  /** Etiketterna för en enhet: [{ p, vinkel (rad, läsbar), rader: [{ text, fet, h (mm) }], bredd (m, sidans längd), djup (m) }]. */
  function etiketter(e, volymer) {
    const Kr = K();
    const lasVinkel = sd => { let a = Math.atan2(sd.u[1], sd.u[0]); while (a > Math.PI / 2 + 1e-9) a -= Math.PI; while (a <= -Math.PI / 2 + 1e-9) a += Math.PI; return a; };
    const plats = (fot, p) => {
      // den längsta sidan; är flera nästan lika långa (en kvadrat) den som ligger närmast vågrätt (0.17.2, GG)
      const alla = Kr.sidor(fot).sort((a, b) => b.l - a.l), lmax = alla.length ? alla[0].l : 0;
      const sd = alla.filter(x => x.l >= lmax * 0.98).sort((x, y) => Math.abs(lasVinkel(x)) - Math.abs(lasVinkel(y)))[0];
      const a = sd ? lasVinkel(sd) : 0;
      const nn = sd ? perp(sd.u) : [0, 1];
      const djup = Math.max(...fot.map(q => Math.abs(dot(sub(q, fot[0]), nn))));
      return { p, vinkel: a, bredd: sd ? sd.l : 0, djup };
    };
    // namnet i fetstil, FG och arean mindre (0.16.4, DI)
    const NAMN = 2.6, LITEN = 2.0;
    // en mur har ingen text (0.17.5.1): den är ingen byggnad, och en sluten mur skulle få hela den inneslutna arean
    if (e.volymer.every(v => v.primitiv && v.primitiv.typ === 'mur')) return [];
    if (e.status === 'rivs') {
      const v = e.volymer.slice().sort((a, b) => Math.abs(Kr.area(b.fotavtryck)) - Math.abs(Kr.area(a.fotavtryck)))[0];
      return [Object.assign(plats(Kr.moturs(v.fotavtryck), tyngd(Kr.moturs(v.fotavtryck))), { rader: [{ text: 'RIVS', fet: true, h: NAMN }] })];
    }
    const yta = Math.abs((e.ringar || []).reduce((s, r) => s + Kr.area(r), 0));
    const areaRad = { text: `${fmt(yta, 1)} m²`, fet: false, h: LITEN };
    const golv = e.volymer.map(v => v.golv).filter(x => x === x && x != null);
    const lika = golv.length === e.volymer.length && golv.every(x => Math.abs(x - golv[0]) < 0.005);
    const stor = e.volymer.slice().sort((a, b) => (b.huvudbyggnad - a.huvudbyggnad) || (Math.abs(Kr.area(b.fotavtryck)) - Math.abs(Kr.area(a.fotavtryck))));
    if (e.volymer.length === 1 || lika) {
      // flera kroppar (0.17.2, GG): texten efter hela byggnadens skal och mitt i det, inte efter den största kroppen
      const v = stor[0], f = e.volymer.length > 1 && e.yttre ? Kr.moturs(e.yttre) : Kr.moturs(v.fotavtryck), pl = plats(f, tyngd(f));
      // gården (0.17.5.1): texten i en länga, inte i gården
      const hal = (e.ringar || []).filter(r => Kr.area(r) < 0);
      if (e.volymer.length > 1 || hal.length) { const fri = friDel(f, hal, pl.vinkel); if (fri) Object.assign(pl, fri); }
      return [Object.assign(pl, { rader: [{ text: (v.namn || '').toUpperCase(), fet: true, h: NAMN }, { text: Kr.fgText(v, volymer), fet: false, h: LITEN }, areaRad] })];
    }
    // olika golv i samma byggnad: FG per kropp, i den del av kroppen som inte täcks av de andra; namnet och arean i den största
    return stor.map((v, i) => {
      // den kropp som är hel i planen (nivaHel) får hela sitt fotavtryck för texten, de andra det som blir kvar
      const f = Kr.moturs(v.fotavtryck), andra = v.nivaHel ? [] : e.volymer.filter(x => x !== v).map(x => Kr.moturs(x.fotavtryck));
      const pl = plats(f, tyngd(f)), fri = friDel(f, andra, pl.vinkel);
      if (fri) Object.assign(pl, fri);
      const fg = { text: Kr.fgText(v, volymer), fet: false, h: LITEN };
      return Object.assign(pl, { rader: i === 0 ? [{ text: (v.namn || '').toUpperCase(), fet: true, h: NAMN }, fg, areaRad] : [fg] });
    });
  }
  /**
   * Mitten och utbredningen av den del av fotavtrycket f som inte ligger i någon av polygonerna andra, ungefär
   * (ett rutnät med 16 × 16 prov längs textens riktning). Ger { p, bredd, djup } eller null.
   */
  function friDel(f, andra, vinkel) {
    const Kr = K(), u = [Math.cos(vinkel), Math.sin(vinkel)], n = perp(u), N = 16;
    const lu = f.map(q => dot(q, u)), ln = f.map(q => dot(q, n));
    const u0 = Math.min(...lu), u1 = Math.max(...lu), n0 = Math.min(...ln), n1 = Math.max(...ln);
    const prov = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = u0 + (u1 - u0) * (i + 0.5) / N, b = n0 + (n1 - n0) * (j + 0.5) / N, p = add(mul(u, a), mul(n, b));
      if (Kr.inuti(f, p[0], p[1]) && !andra.some(o => Kr.inuti(o, p[0], p[1]))) prov.push({ p, a, b });
    }
    if (!prov.length) return null;
    // provens mitt, eller det prov som ligger närmast den om mitten hamnar utanför (en L-formad rest)
    const am = prov.reduce((s, q) => s + q.a, 0) / prov.length, bm = prov.reduce((s, q) => s + q.b, 0) / prov.length;
    let c = add(mul(u, am), mul(n, bm));
    // mitten i ett hål (en gård, 0.17.5.1): texten mitt i en länga, den bredaste, helst den nedre och mitt på
    if (andra.some(o => Kr.inuti(o, c[0], c[1]))) {
      const kant = (q, r) => { let d = Infinity; r.forEach((a, i) => { const b = r[(i + 1) % r.length], e = sub(b, a), l2 = dot(e, e), t = l2 ? Math.max(0, Math.min(1, dot(sub(q, a), e) / l2)) : 0; d = Math.min(d, len(sub(q, add(a, mul(e, t))))); }); return d; };
      prov.forEach(q => { q.fri = Math.min(kant(q.p, f), ...andra.map(o => kant(q.p, o))); });
      const max = Math.max(...prov.map(q => q.fri)), bra = prov.filter(q => q.fri >= 0.85 * max);
      bra.sort((x, y) => (x.b - y.b) || Math.abs(x.a - am) - Math.abs(y.a - am));
      const val = bra[0], rad = prov.filter(q => Math.abs(q.b - val.b) < 1e-9 && q.fri >= 0.5 * max).map(q => q.a);
      return { p: val.p, bredd: (Math.max(...rad) - Math.min(...rad)) + (u1 - u0) / N, djup: 2 * val.fri };
    }
    if (!prov.some(q => len(sub(q.p, c)) < Math.max(u1 - u0, n1 - n0) / N)) c = prov.sort((x, y) => len(sub(x.p, c)) - len(sub(y.p, c)))[0].p;
    const as = prov.map(q => q.a), bs = prov.map(q => q.b);
    const bredd = (Math.max(...as) - Math.min(...as)) + (u1 - u0) / N, djup = (Math.max(...bs) - Math.min(...bs)) + (n1 - n0) / N;
    // texten längs den längre riktningen i den fria delen
    return djup > bredd * 1.15 ? { p: c, bredd: djup, djup: bredd, vinkel: lasbar(vinkel + Math.PI / 2) } : { p: c, bredd, djup };
  }

  // ------------------------------------------------------------------
  // Ritningen i zonens koordinater
  // ------------------------------------------------------------------
  /** Delarna av linjen genom p i riktningen u som ligger inuti ringarna (jämn–udda). */
  /** Delarna av sträckan l = [a, b] som inte ligger i något av hålen (gårdarna). */
  function utanforHal(l, hal) {
    const [a, b] = l, d = sub(b, a), ts = [0, 1];
    for (const r of hal) for (let i = 0; i < r.length; i++) {
      const p = r[i], q = r[(i + 1) % r.length], s2 = sub(q, p), den = d[0] * s2[1] - d[1] * s2[0];
      if (Math.abs(den) < 1e-12) continue;
      const w = sub(p, a), t = (w[0] * s2[1] - w[1] * s2[0]) / den, v = (w[0] * d[1] - w[1] * d[0]) / den;
      if (t > 0 && t < 1 && v >= 0 && v <= 1) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    const ut = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      if (ts[i + 1] - ts[i] < 1e-6) continue;
      const m = add(a, mul(d, (ts[i] + ts[i + 1]) / 2));
      if (!hal.some(r => K().inuti(r, m[0], m[1]))) ut.push([add(a, mul(d, ts[i])), add(a, mul(d, ts[i + 1]))]);
    }
    return ut;
  }
  function klippLinje(p, u, ringar) {
    const ts = [];
    for (const r of ringar) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], s = sub(b, a), q = u[0] * s[1] - u[1] * s[0];
      if (Math.abs(q) < 1e-12) continue;
      const w = sub(a, p), t = (w[0] * s[1] - w[1] * s[0]) / q, v = (w[0] * u[1] - w[1] * u[0]) / q;
      if (v >= 0 && v < 1) ts.push(t);
    }
    ts.sort((a, b) => a - b);
    const ut = [];
    for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 1e-6) ut.push([add(p, mul(u, ts[i])), add(p, mul(u, ts[i + 1]))]);
    return ut;
  }
  /** Skrafferingen (45° mot rutnätet) med avståndet steg (m). */
  function skraffering(ringar, steg) {
    const u = norm([1, 1]), n = perp(u), all = ringar.flat();
    const proj = all.map(q => dot(q, n)), lo = Math.min(...proj), hi = Math.max(...proj);
    const ut = [];
    for (let s = Math.ceil(lo / steg) * steg; s <= hi; s += steg) ut.push(...klippLinje(mul(n, s), u, ringar));
    return ut;
  }
  /**
   * Koordinatkryssens steg i meter. 0.16.7 (DR): minst 40 mm mellan kryssen på papperet, vilket gav 20 m i 1:400
   * och var för tätt. Sedan 0.16.8 (FF): 50 m, eller det avstånd användaren har valt (visa.kryssSteg).
   */
  const KRYSS_STD = 50;
  function kryssSteg(k, eget) { return eget >= 1 && eget <= 1000 ? eget : KRYSS_STD; }
  /** Kryssen inom rutan z (zonens koordinater) med steget st: { xs, ys }. */
  function kryssLinjer(z, st) {
    const xs = [], ys = [];
    for (let x = Math.ceil(z.xmin / st - 1e-9) * st; x <= z.xmax + 1e-9; x += st) xs.push(x);
    for (let y = Math.ceil(z.ymin / st - 1e-9) * st; y <= z.ymax + 1e-9; y += st) ys.push(y);
    return { xs, ys };
  }
  /**
   * Entrépilen och namnet (0.16.8, FE). ep = Kropp.entrePunkt, mm = meter per millimeter på papperet.
   * Pilens mått i mm ur entrén (Kropp.entrePil): längd l, bredd b, avstånd d från fasaden. Namnet står utanför
   * pilen, parallellt med fasaden och med toppen åt samma håll som pilens spets (mot fasaden).
   * Ger { pil: [spets, bas1, bas2], text: { p, vinkel (rad), ha } }.
   */
  function entreGeo(ep, mm, h = 1.8) {
    const pm = K().entrePil(ep.e), n = ep.n, u = perp(n);
    const tip = add(ep.p, mul(n, pm.d * mm)), bas = add(ep.p, mul(n, (pm.d + pm.l) * mm));
    const pil = [tip, add(bas, mul(u, pm.b / 2 * mm)), sub(bas, mul(u, pm.b / 2 * mm))];
    // läsriktningen: texten har uppåt = -n (mot fasaden), alltså x-led = (-n.y, n.x). På en fasad mot
    // nordväst, norr eller nordost skulle den bli upp och ned; där vänds den ett halvt varv (0.17.0, FH).
    let vinkel = Math.atan2(n[0], -n[1]);
    if (Math.cos(vinkel) < -1e-6) vinkel = vinkel > 0 ? vinkel - Math.PI : vinkel + Math.PI;
    return { pil, text: { p: add(ep.p, mul(n, (pm.d + pm.l + 0.8 + h * 0.5) * mm)), vinkel, ha: 'center' } };
  }
  /** Förr (0.16.7): var namnet står, { p, ha }. Finns kvar för äldre anrop; använder entreGeo. */
  function entreText(ep, mm) { const g = entreGeo(Object.assign({ e: null }, ep), mm); return { p: g.text.p, ha: 'center', vinkel: g.text.vinkel }; }
  /**
   * Planen som primitiver. data: { volymer, granser, hus, ytor (fastigheternas beteckningar { etikett, ankare }),
   * ledare: [{ id, pts: [pil, text], text }] (0.16.1), underlag: { kurvor, trad, vagar, skydd } (0.16.1),
   * visa: { matt, grans, ytter, relativa, koord, koordlista, entre, kurvor, trad, vagar, skydd } }.
   * skala: 400 eller 500 (för texthöjder och avstånd).
   * Ger { linjer: [{ lager, pts, sluten, b (mm), streck, farg }], ytor: [{ lager, ringar, fyll }],
   *       texter: [{ lager, p, text, h (mm), vinkel (rad), ha, va, fet, mono, halo }], pilar: [{ lager, pts }],
   *       cirklar: [{ lager, p, r (m), b }], trad: [{ lager, p, s (radien, m), sym, b }] (0.17.3), koordlista: [{ nr, x, y }] }.
   * underlag.tradsymbol (0.17.3): 'art', 'lov', 'barr' eller 'ring'.
   */
  function ritning(data, { skala = 400 } = {}) {
    const Kr = K(), mm = skala / 1000;
    const visa = Object.assign({ matt: true, grans: true, ytter: true, relativa: true, koord: false, koordlista: false, entre: true }, data.visa || {});
    // omgivningen (0.17.0, CS) ritas som de befintliga husen ur Lantmäteriet: tunn linje, inga mått eller texter
    const omg = (data.volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3 && Kr.omgivning(v));
    // pelarna (0.17.5.1, HI) är fyllda, utan text, FG, area och mått
    const pelare = (data.volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3 && !Kr.omgivning(v) && Kr.pelare(v));
    const vol = (data.volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3 && !Kr.omgivning(v) && !Kr.pelare(v));
    const enh = enheter(vol).sort((a, b) => ORDNING[a.status] - ORDNING[b.status]);
    const R = { linjer: [], ytor: [], texter: [], pilar: [], cirklar: [], trad: [], koordlista: [] };
    const linje = (lager, pts, b, o = {}) => R.linjer.push(Object.assign({ lager, pts, b }, o));
    const text = (lager, p, s, h, o = {}) => R.texter.push(Object.assign({ lager, p, text: String(s), h, vinkel: 0, ha: 'center', va: 'middle' }, o));
    // underlaget (0.16.1): höjdkurvor, vägar, skydd och träd under byggnaderna
    // rutan på papperet, för vägnamnen (0.17.6)
    let ruta = data.underlag && data.underlag.ruta;
    if (!ruta && data.format) try { ruta = ram({ format: data.format, liggande: data.liggande !== false, skala, centrum: data.centrum || mitt(data.volymer) }).zon; } catch (e) { ruta = null; }
    underlag(R, Object.assign({}, data.underlag || {}, { ruta }), visa, mm, linje, text);
    // befintliga hus från Lantmäteriet
    for (const h of (data.hus || []).concat(omg)) if (h.fotavtryck && h.fotavtryck.length >= 3) R.ytor.push({ lager: 'LMHUS', ringar: [h.fotavtryck], fyll: 'lmhus', kant: 0.18 });
    // måtten räknas före etiketterna, så att texterna utanför byggnaderna kan hålla sig borta från dem (0.16.6)
    const alla = visa.matt !== false ? matt(vol, data.granser, { visa, enheter: enh }).filter(m => !m.dold) : [];
    const hinder = mattHinder(alla, mm);
    // byggnaderna
    for (const e of enh) {
      const lager = e.status.toUpperCase();
      const yta = { lager, ringar: e.ringar, fyll: e.status, kant: e.status === 'ny' || e.status === 'tillbyggnad' ? 0.5 : 0.25, streck: e.status === 'rivs' ? 'rivs' : null };
      R.ytor.push(yta);
      // gränsen mellan olika golvnivåer i samma byggnad, streckad (0.17.1)
      if (e.status !== 'rivs') for (const l of nivagranser(e)) linje('NIVAGRANS', l, 0.35, { streck: 'niva' });
      const marken = [];
      for (const v of e.volymer) {
        // kryss, nock och skärmtak med indrag från hörnen (0.16.1); ritas efter texterna, som de lämnar plats för
        if (e.status !== 'rivs') for (const l of Kr.planmarke(v, 1.5 * mm)) marken.push([Kr.slag(v) === 'huvud' ? 'KRYSS' : Kr.slag(v) === 'komplement' ? 'NOCK' : 'SKARMTAK', l]);
        // entréerna (0.16.8: flera, med egen form och namnet parallellt med fasaden)
        if (visa.entre && e.status !== 'rivs') for (const p of Kr.entrePunkter(v)) {
          const g = entreGeo(p, mm);
          R.pilar.push({ lager: 'ENTRE', pts: g.pil });
          if (p.e.namn) text('ENTRETEXT', g.text.p, p.e.namn, 1.8, { ha: 'center', vinkel: g.text.vinkel });
        }
      }
      // rivs: ett stort kryss mot norr, oavsett hur byggnaden är vriden (0.16.4, DG)
      if (e.status === 'rivs') for (const l of Kr.rivsKryss(e.ringar, 1.5 * mm)) marken.push(['RIVSKRYSS', l]);
      // tecknen går inte över gården (0.17.5.1)
      const halR = e.ringar.filter(r => Kr.area(r) < 0);
      if (halR.length) for (let i = marken.length - 1; i >= 0; i--) {
        const [lager, l] = marken[i], delar = utanforHal(l, halR);
        marken.splice(i, 1, ...delar.map(d => [lager, d]));
      }
      const et = etikettText(e, vol, mm, marken, enh, hinder);
      et.texter.forEach(t => text('ETIKETT', t.p, t.text, t.h, t));
      et.ledare.forEach(g => { linje('ETIKETTLEDARE', g.linje, 0.18); R.pilar.push({ lager: 'ETIKETTLEDARE', pts: g.pil }); });
      const rutor = et.rutor;
      for (const [lager, l] of marken) for (const del of utanforRutor([l], rutor)) linje(lager, del, lager === 'RIVSKRYSS' ? 0.25 : 0.18);
      // skrafferingen lämnar plats för texterna, så att de går att läsa (0.16.1); nya byggnader skrafferas
      // också (0.16.4, DF)
      if (e.status === 'tillbyggnad' || e.status === 'ny') {
        const sk = utanforRutor(skraffering(e.ringar, 1.2 * mm), rutor);
        yta.skraff = sk;
        sk.forEach(s => linje('SKRAFF', s, 0.13));
      }
      if (visa.koord && !visa.koordlista && (e.status === 'ny' || e.status === 'tillbyggnad')) {
        const c = tyngd(e.yttre);
        for (const r of e.ringar) for (const q of hornOrdning(r)) {
          const d = norm(sub(q, c));
          {
            const t = add(q, mul(d, 7 * mm));
            text('KOORD', add(t, [0, 1.1 * mm]), 'N ' + fmt(q[1], 2), 1.7, { mono: true, halo: true });
            text('KOORD', sub(t, [0, 1.1 * mm]), 'E ' + fmt(q[0], 2), 1.7, { mono: true, halo: true });
          }
        }
      }
    }
    // numrerade hörn och en koordinatlista (0.16.1): nya byggnader först, sedan tillbyggnader
    if (visa.koordlista) for (const h of numreradeHorn(enh, vol)) {
      R.koordlista.push({ nr: h.nr, x: h.p[0], y: h.p[1], grupp: h.grupp });
      const q = nrPunkt(h, mm);
      text('KOORDNR', q, String(h.nr), 2.0, { fet: true, halo: true });
      // flyttat nummer (0.16.6, BQ): en tunn linje till hörnet
      const l = nrLinje(h, q, mm);
      if (l) linje('KOORDNR', l, 0.13);
    }
    for (const v of pelare) if (Kr.status(v) !== 'rivs') R.ytor.push({ lager: 'PELARE', ringar: [Kr.moturs(v.fotavtryck)], fyll: 'pelare', kant: 0.18 });
    // fastighetsgränser och beteckningar ovanpå byggnaderna, så att ingen byggnad skymmer en gräns (0.16.1)
    for (const gr of data.granser || []) { const pts = gr.pts || gr; if (pts.length >= 2) linje('GRANS', pts, HMK().BREDD.grans, { streck: 'grans' }); }
    for (const y of data.ytor || []) if (y.ankare && y.etikett) text('FASTIGHET', y.ankare, y.etikett, 3.2, { halo: true });
    // måtten
    for (const m of alla) {
      if (m.typ === 'radie') {
        // radien: från mitten ut till kanten, snedstreck vid kanten och texten utanför (0.17.1)
        const g = radieGeo(m, mm);
        linje('MATT', [m.fran, g.ut], HMK().BREDD.matt);
        linje('MATT', [sub(m.till, g.tk), add(m.till, g.tk)], 0.25);
        linje('MATT', [sub(m.fran, mul(g.d, 0.6 * mm)), add(m.fran, mul(g.d, 0.6 * mm))], HMK().BREDD.matt); linje('MATT', [sub(m.fran, mul(g.n, 0.6 * mm)), add(m.fran, mul(g.n, 0.6 * mm))], HMK().BREDD.matt);
        text('MATTEXT', g.textP, m.text, 2.2, { vinkel: g.vinkel, halo: true });
        continue;
      }
      if (m.typ === 'grans') {
        const d = norm(sub(m.till, m.fran)), n = perp(d), tk = mul(norm(add(d, n)), 0.9 * mm);
        linje('MATT', [m.fran, m.till], HMK().BREDD.matt);
        linje('MATT', [sub(m.fran, tk), add(m.fran, tk)], 0.25);
        // vinkelrätsymbol där måttet möter gränsen (0.16.4, DG), på motsatt sida om texten
        const q = Math.min(1.6 * mm, m.d / 3), b = mul(n, -q), a = mul(d, -q);
        linje('MATT', [add(m.till, a), add(add(m.till, a), b), add(m.till, b)], HMK().BREDD.matt);
        text('MATTEXT', add(mul(add(m.fran, m.till), 0.5), mul(n, 1.4 * mm)), m.text, 2.2, { vinkel: lasbar(Math.atan2(d[1], d[0])), halo: true });
      } else {
        const off = mattAvst(m, mm), u = norm(sub(m.till, m.fran)), n = m.n;
        const a2 = add(m.fran, mul(n, off)), b2 = add(m.till, mul(n, off)), tk = mul(norm(add(u, n)), 0.9 * mm);
        linje('MATT', [add(m.fran, mul(n, 0.8 * mm)), add(m.fran, mul(n, off + 1.2 * mm))], HMK().BREDD.matt);
        linje('MATT', [add(m.till, mul(n, 0.8 * mm)), add(m.till, mul(n, off + 1.2 * mm))], HMK().BREDD.matt);
        linje('MATT', [a2, b2], HMK().BREDD.matt);
        linje('MATT', [sub(a2, tk), add(a2, tk)], 0.25); linje('MATT', [sub(b2, tk), add(b2, tk)], 0.25);
        text('MATTEXT', add(mul(add(a2, b2), 0.5), mul(n, 1.4 * mm)), m.text, 2.2, { vinkel: lasbar(Math.atan2(u[1], u[0])) });
      }
    }
    // ledare med fritext (0.16.1)
    for (const l of data.ledare || []) {
      const g = ledarGeometri(l, mm);
      if (!g) continue;
      linje('LEDARE', g.linje, 0.18);
      R.pilar.push({ lager: 'LEDARE', pts: g.pil });
      text('LEDARTEXT', g.textP, l.text, 2.2, { ha: g.ha, halo: true });
    }
    return R;
  }
  /**
   * Hur långt en etikett i p (tvärs riktningen nn) ska flyttas för att inte ligga på en nock (0.16.1):
   * [0, 0] om ingen nock går nära p, annars nn × halv (åt det håll som är närmast).
   */
  function sidanOmNock(p, nn, nockar, halv) {
    for (const [a, b] of nockar) {
      const e = sub(b, a), l2 = dot(e, e);
      if (!l2) continue;
      const t = dot(sub(p, a), e) / l2;
      if (t < 0 || t > 1) continue;
      const d = dot(sub(p, add(a, mul(e, t))), nn);
      if (Math.abs(d) < halv) return mul(nn, (d >= 0 ? 1 : -1) * halv - d);
    }
    return [0, 0];
  }
  /**
   * Ledarens linje, pil och textens läge (0.16.1). l = { pts: [pil, text], text }. mm = meter per mm på papperet.
   * Linjen går från pilen till textpunkten och sedan en kort vågrät bit åt det håll texten står.
   */
  function ledarGeometri(l, mm) {
    if (!l || !l.text || !Array.isArray(l.pts) || l.pts.length < 2) return null;
    const [a, b] = l.pts, d = sub(b, a), L = len(d);
    if (L < 1e-6) return null;
    const hoger = d[0] >= 0, hylla = add(b, [(hoger ? 1 : -1) * 2 * mm, 0]), u = mul(d, 1 / L), w = perp(u);
    const s = Math.min(1.6 * mm, L / 3), tip = a, bas = add(a, mul(u, 2.4 * mm > L / 2 ? L / 2 : 2.4 * mm));
    return {
      linje: [a, b, hylla],
      pil: [tip, add(bas, mul(w, s / 2.4)), sub(bas, mul(w, s / 2.4))],
      textP: add(hylla, [(hoger ? 1 : -1) * 0.8 * mm, 0]), ha: hoger ? 'left' : 'right',
    };
  }
  /** Måttens linjer och textrutor som sträckor, för att hålla etiketterna borta från dem (0.16.6). */
  function mattHinder(lista, mm) {
    const ut = [];
    for (const m of lista) {
      if (m.typ === 'grans') { ut.push([m.fran, m.till]); continue; }
      if (m.typ === 'radie') { const g = radieGeo(m, mm); ut.push([m.fran, g.ut]); continue; }
      const off = mattAvst(m, mm), a2 = add(m.fran, mul(m.n, off)), b2 = add(m.till, mul(m.n, off)), t2 = mul(m.n, 2.6 * mm);
      ut.push([a2, b2], [add(a2, t2), add(b2, t2)]);
    }
    return ut;
  }
  /**
   * Gränserna mellan kroppar med olika golv i samma byggnad (enheten e), som linjer (0.17.1): sidorna där två kroppar
   * ligger an mot varandra, eller där den ena går in i den andra. Ett prov var 0,25 m strax utanför sidan.
   */
  function nivagranser(e) {
    const Kr = K(), ut = [], vol = (e.volymer || []).filter(v => v.golv === v.golv && v.golv != null);
    /** Sidorna i f som ligger an mot eller inne i g. */
    const inne = (f, g) => {
      const r = [];
      f.forEach((a, k) => {
        const b = f[(k + 1) % f.length], d = sub(b, a), L = len(d);
        if (L < 0.05) return;
        const u = mul(d, 1 / L), n = [u[1], -u[0]], N = Math.max(2, Math.ceil(L / 0.25));
        let start = null;
        for (let s = 0; s <= N; s++) {
          const i = s < N && (() => { const p = add(add(a, mul(u, (s + 0.5) * L / N)), mul(n, 0.05)); return Kr.inuti(g, p[0], p[1]); })();
          if (i && start == null) start = s;
          if (!i && start != null) { r.push([add(a, mul(u, start * L / N)), add(a, mul(u, s * L / N))]); start = null; }
        }
      });
      return r;
    };
    for (let i = 0; i < vol.length; i++) for (let j = i + 1; j < vol.length; j++) {
      if (Math.abs(vol[i].golv - vol[j].golv) < 0.005) continue;
      // en kropp som står ovanpå en annan är ingen annan golvnivå i plan
      if (vol[i].golv >= vol[j].golv + vol[j].takfot - 0.05 || vol[j].golv >= vol[i].golv + vol[i].takfot - 0.05) continue;
      // en kropp som är vald som hel (0.17.2, GG, nivaHel): dess sidor inne i den andra är gränsen
      const hel = vol[i].nivaHel && !vol[j].nivaHel ? vol[i] : vol[j].nivaHel && !vol[i].nivaHel ? vol[j] : null;
      if (hel) {
        const andra = hel === vol[i] ? vol[j] : vol[i], l = inne(Kr.moturs(hel.fotavtryck), Kr.moturs(andra.fotavtryck));
        if (l.length) { ut.push(...l); continue; }
      }
      const [A, B] = Math.abs(Kr.area(vol[i].fotavtryck)) <= Math.abs(Kr.area(vol[j].fotavtryck)) ? [vol[i], vol[j]] : [vol[j], vol[i]];
      const f = Kr.moturs(A.fotavtryck), g = Kr.moturs(B.fotavtryck);
      // den större kroppens sidor inne i den mindre (där den mindre skjuter ut), annars den mindres i den större
      const l = inne(g, f);
      ut.push(...(l.length ? l : inne(f, g)));
    }
    return ut;
  }
  /** Radiemåttets linje (ut till 7 mm utanför kanten), snedstreck och textens läge och vinkel. */
  function radieGeo(m, mm) {
    const d = norm(sub(m.till, m.fran)), n = perp(d), ut = add(m.till, mul(d, 7 * mm));
    return { d, n, ut, tk: mul(norm(add(d, n)), 0.9 * mm), textP: add(add(m.till, mul(d, 3.8 * mm)), mul(n, 1.4 * mm)), vinkel: lasbar(Math.atan2(d[1], d[0])) };
  }
  /** Hörnnumrets läge: utanför hörnet, eller där användaren har dragit det (0.16.6). */
  const nrPunkt = (h, mm) => add(add(h.p, mul(h.ut, 2.6 * mm)), h.d || [0, 0]);
  /** En tunn linje från ett flyttat nummer till hörnet, när numret står mer än 3 mm från sin plats. */
  function nrLinje(h, q, mm) {
    if (!h.d || len(h.d) < 3 * mm) return null;
    const d = sub(h.p, q), l = len(d);
    if (l < 3 * mm) return null;
    const u = mul(d, 1 / l);
    return [add(q, mul(u, 1.6 * mm)), sub(h.p, mul(u, 0.5 * mm))];
  }
  /**
   * Hörnen att numrera i koordinatlistan (0.16.1): nya byggnader först, sedan tillbyggnader, varje ring medurs
   * från det nordvästligaste hörnet. enh = enheter(…) eller volymerna. Ger [{ nr, p, ut (riktning från mitten) }].
   */
  function numreradeHorn(enh, volymer) {
    // omgivningen (Ersätt) är inga byggnader i projektet och får inga nummer (0.17.2)
    // murar har inga numrerade hörn (0.17.6): inner- och ytterhörnet hamnade nästan ovanpå varandra
    const ingaNr = v => K().omgivning(v) || K().pelare(v) || !!(v.primitiv && v.primitiv.typ === 'mur');
    if (enh.length && enh[0].fotavtryck) { volymer = volymer || enh; enh = enheter(enh.filter(v => !ingaNr(v))); }
    else enh = enh.filter(e => !e.volymer.every(v => ingaNr(v)));
    volymer = volymer || enh.flatMap(e => e.volymer);
    const ut = [], per = new Map(volymer.map(v => [v.id, v]));
    // grupperade per byggnad med en beskrivning (0.16.4, DJ): nya, tillbyggnader och sist befintliga
    for (const st of ['ny', 'tillbyggnad', 'befintlig']) for (const e of enh.filter(x => x.status === st)) {
      const c = tyngd(e.yttre), namn = e.volymer.map(v => v.namn).filter(Boolean).sort()[0];
      const grupp = K().beskrivning(e.volymer, volymer) + (namn ? ` (${namn})` : '');
      const v = per.get(e.agare);
      // en rund byggnad (cylinder utan hörn, sfär): bara mitten, inte polygonens hörn (0.17.2, GF)
      const rund = e.kroppar.length === 1 ? rundKropp(v) : null;
      if (rund) {
        const nyckel = 'nr|mitt', a = v && v.matt && v.matt[`${e.id}|${nyckel}`];
        const d = a && Array.isArray(a.d) && a.d.length === 2 && a.d.every(x => typeof x === 'number' && isFinite(x)) ? a.d : null;
        ut.push({ nr: ut.length + 1, p: rund.c, ut: [Math.SQRT1_2, -Math.SQRT1_2], grupp: grupp + ', mitten', agare: e.agare, enhet: e.id, nyckel, d, mitt: true });
        continue;
      }
      e.ringar.forEach((r, ri) => hornOrdning(r).forEach((q, k) => {
        // numret kan dras till en annan plats (0.16.6, BQ): nr|<ring>.<hörn> = { d: [dx, dy] }
        const nyckel = `nr|${ri}.${k}`, a = v && v.matt && v.matt[`${e.id}|${nyckel}`];
        const d = a && Array.isArray(a.d) && a.d.length === 2 && a.d.every(x => typeof x === 'number' && isFinite(x)) ? a.d : null;
        ut.push({ nr: ut.length + 1, p: q, ut: norm(sub(q, c)), grupp, agare: e.agare, enhet: e.id, nyckel, d });
      }));
    }
    return ut;
  }
  /** Hörnen medurs från det nordvästligaste, som en koordinatlista brukar vara (0.16.1). */
  function hornOrdning(r) {
    const p = K().area(r) > 0 ? r.slice().reverse() : r.slice();
    let i0 = 0;
    p.forEach((q, i) => { if (q[1] - q[0] > p[i0][1] - p[i0][0] + 1e-9) i0 = i; });
    return p.slice(i0).concat(p.slice(0, i0));
  }
  /** Delarna av sträckorna som ligger utanför rutorna { p, vinkel, b, h } (0.16.1). */
  function utanforRutor(strackor, rutor) {
    if (!rutor.length) return strackor;
    let ut = strackor;
    for (const r of rutor) {
      const u = [Math.cos(r.vinkel), Math.sin(r.vinkel)], n = perp(u), hb = r.b / 2, hh = r.h / 2, nya = [];
      for (const [a, b] of ut) {
        // rutans koordinater: s längs texten, t tvärs
        const sa = dot(sub(a, r.p), u), ta = dot(sub(a, r.p), n), sb = dot(sub(b, r.p), u), tb = dot(sub(b, r.p), n);
        let t0 = 0, t1 = 1;
        for (const [p0, dp, lo, hi] of [[sa, sb - sa, -hb, hb], [ta, tb - ta, -hh, hh]]) {
          if (Math.abs(dp) < 1e-12) { if (p0 < lo || p0 > hi) { t0 = 1; t1 = 0; } continue; }
          let x0 = (lo - p0) / dp, x1 = (hi - p0) / dp;
          if (x0 > x1) [x0, x1] = [x1, x0];
          t0 = Math.max(t0, x0); t1 = Math.min(t1, x1);
        }
        if (t0 >= t1) { nya.push([a, b]); continue; }
        const P = t => add(a, mul(sub(b, a), t));
        if (t0 > 1e-6) nya.push([a, P(t0)]);
        if (t1 < 1 - 1e-6) nya.push([P(t1), b]);
      }
      ut = nya;
    }
    return ut;
  }
  /** Underlaget på ritningen (0.16.1): det som är ikryssat och finns. */
  function underlag(R, u, visa, mm, linje, text) {
    if (visa.kurvor && u.kurvor && u.kurvor.length) {
      // HMK (0.17.6, B.1.1): 0,18 mm och 0,35 mm var femte meter, siffrorna med överdelen mot högre höjd
      const harHel = u.kurvor.some(k => k.lager === 'HOJDKURVA_1M' || k.lager === 'HOJDKURVA_5M' || k.lager === 'HOJDKURVA_10M');
      for (const k of u.kurvor) {
        if (!k.pts || k.pts.length < 2) continue;
        linje('KURVA', k.pts, HMK().kurvBredd(k.lager, k.h), { sluten: !!k.sluten, farg: 'kurva' });
        // en siffra per hel meter-kurva, där kurvan är tillräckligt lång
        if (k.h == null || (harHel && k.lager !== 'HOJDKURVA_1M' && k.lager !== 'HOJDKURVA_5M' && k.lager !== 'HOJDKURVA_10M')) continue;
        let tot = 0;
        for (let i = 1; i < k.pts.length; i++) tot += len(sub(k.pts[i], k.pts[i - 1]));
        if (tot < 40 * mm) continue;
        // fler siffror (0.17.7, II): ungefär var 60:e mm på papperet längs kurvan, jämnt fördelade, minst en
        const antal = Math.max(1, Math.round(tot / (60 * mm))), lagen = Array.from({ length: antal }, (_, j) => tot * (j + 0.5) / antal);
        let acc = 0, nasta = 0;
        for (let i = 1; i < k.pts.length && nasta < lagen.length; i++) {
          const a = k.pts[i - 1], b = k.pts[i], l = len(sub(b, a));
          while (nasta < lagen.length && acc + l >= lagen[nasta]) {
            const p = add(a, mul(sub(b, a), l ? (lagen[nasta] - acc) / l : 0));
            // siffran står på linjen, inte i den (0.17.7, II): linjen går hel, och siffrans fot ligger mot linjen
            // på den högre sidan, med överdelen mot högre höjd
            const vk = HMK().kurvVinkel(a, b, u.hojd), upp = [-Math.sin(vk), Math.cos(vk)], q = add(p, mul(upp, 0.3 * mm));
            if (!u.ruta || (p[0] > u.ruta.xmin + 4 * mm && p[0] < u.ruta.xmax - 4 * mm && p[1] > u.ruta.ymin + 4 * mm && p[1] < u.ruta.ymax - 4 * mm))
              text('KURVTEXT', q, fmt(k.h, k.h % 1 ? 1 : 0), 1.8, { vinkel: vk, va: 'bottom', farg: 'kurvsiffra' });
            nasta++;
          }
          acc += l;
        }
      }
    }
    if (visa.vagar && u.vagar) {
      if (g('Vagar')) R.vagKalla = g('Vagar').kallnamn(u.vagar, true);
      const ytor = u.vagar.ytor ? (u.vagar.ytor.bil || []).concat(u.vagar.ytor.gang || []) : [];
      // HMK (0.17.6, B.1.6): vägbana och gång- och cykelbana i grått med svarta kanter 0,18 mm
      if (ytor.length) {
        for (const p of u.vagar.ytor.bil || []) R.ytor.push({ lager: 'VAG', ringar: p.ringar, fyll: 'vag', kant: HMK().BREDD.vagkant });
        for (const p of u.vagar.ytor.gang || []) R.ytor.push({ lager: 'VAG', ringar: p.ringar, fyll: 'vaggang', kant: HMK().BREDD.vagkant });
      } else for (const l of u.vagar.linjer || []) if (l.pts && l.pts.length >= 2) linje('VAG', l.pts, l.slag === 'gang' ? 0.18 : 0.25, { streck: l.slag === 'gang' ? 'gang' : null, farg: 'vag' });
      // vägnamnen (0.17.6), läsbara längs vägen
      if (visa.vagnamn !== false && u.ruta) for (const t of HMK().vagnamn(u.vagar.linjer || [], u.ruta, { minAvst: 150 * mm, minLangd: 25 * mm })) text('VAGNAMN', t.p, t.text, 2.0, { vinkel: t.vinkel, ruta: true, farg: 'vagnamn' });
    }
    if (visa.skydd && u.skydd) {
      const s = u.skydd;
      // HMK (0.17.6, B.2.3 och B.1.2): gränsen 0,5 mm ljusblå, ytan inom 100 m ljus, strandlinjen 0,25 mm och vattnet
      // ljusblått; i svartvitt grå streckade linjer utan ytor
      const sv = HMK().val().svartvitt, B = HMK().BREDD;
      if (s.strand && s.strand.zoner) {
        if (!sv && (s.strand.zoner.yta100 || []).length) R.ytor.push({ lager: 'STRAND', ringar: s.strand.zoner.yta100, fyll: 'strandyta', kant: 0 });
        for (const p of s.strand.zoner.m100 || []) linje('STRAND', p, sv ? 0.35 : B.strandskydd, { farg: sv ? 'gra' : 'strandskydd', streck: sv ? 'strand' : null });
        for (const p of s.strand.zoner.m300 || []) linje('STRAND', p, 0.25, { streck: 'strand', farg: sv ? 'gra' : 'strandskydd' });
      }
      // strandlinjen som avstånden räknas från (0.16.6, BG); slutna vatten fylls
      if (s.strand && Array.isArray(s.strand.linjer)) for (const l of s.strand.linjer) if (l.pts && l.pts.length >= 2) {
        if (l.sluten && !sv && l.pts.length >= 3) R.ytor.push({ lager: 'STRAND', ringar: [l.pts], fyll: 'vatten', kant: 0 });
        linje('STRAND', l.pts, B.strandlinje, { sluten: !!l.sluten, farg: sv ? 'blck' : 'strandlinje' });
      }
      // gränsen streckad och avskuren rakt där området är klippt, ytan svagt fylld under allt annat (0.16.7)
      for (const o of Array.isArray(s.natur) ? s.natur : []) {
        if ((o.ringar || []).length) R.ytor.push({ lager: 'NATUR', ringar: o.ringar, fyll: 'natur', kant: 0 });
        for (const l of o.kanter || (o.ringar || []).map(r => r.concat([r[0]]))) linje('NATUR', l, 0.3, { streck: 'natur', farg: 'natur' });
      }
      for (const l of Array.isArray(s.lamningar) ? s.lamningar : []) if (l.x != null) {
        R.cirklar.push({ lager: 'LAMNING', p: [l.x, l.y], r: 1.1 * mm, b: 0.25, farg: 'lamning' });
        text('LAMNING', [l.x + 1.6 * mm, l.y], l.klass || 'Lämning', 1.7, { ha: 'left', halo: true, farg: 'lamning' });
      }
    }
    // träden med den valda symbolen (0.17.3, DZ): block i DXF:en, linjer i PDF:en
    const TS = g('Tradsymbol');
    if (visa.trad && u.trad) for (const t of u.trad) {
      if (t.dolt || !(t.krona > 0)) continue;
      R.trad.push({ lager: 'TRAD', p: [t.x, t.y], s: t.krona / 2, sym: TS ? TS.symbolFor(t, u.tradsymbol) : 'ring', b: HMK().BREDD.trad });
    }
  }
  function lasbar(a) {
    while (a > Math.PI / 2 + 1e-9) a -= Math.PI;
    while (a <= -Math.PI / 2 + 1e-9) a += Math.PI;
    return a;
  }

  // ------------------------------------------------------------------
  // Papperet
  // ------------------------------------------------------------------
  const HMK = () => g('Hmk') || require('./hmk.js');
  const FORMAT = { a4: [297, 210], a3: [420, 297] };
  const MARG = 10, VMARG = 20;   // vänster marginal för pärm
  const papper = (format, liggande) => { const [a, b] = FORMAT[format] || FORMAT.a3; return liggande ? [a, b] : [b, a]; };
  /**
   * Kartfältet på papperet (mm) och i zonen, och slipsen (0.17.7): en spalt till höger hela vägen från ramens
   * överkant till underkant med norrpil, upplysning, koordinatlista, teckenförklaring och ritningshuvud. Kartan
   * till vänster blir mer kvadratisk, och centrum hamnar mitt i den.
   */
  function ram({ format = 'a3', liggande = true, skala = 400, centrum }) {
    const [PW, PH] = papper(format, liggande), k = 1000 / skala;
    const hel = { x: VMARG, y: MARG, w: PW - VMARG - MARG, h: PH - 2 * MARG };
    const bw = Math.round(Math.min(118, hel.w * (liggande ? 0.32 : 0.42)));
    const f = { x: hel.x, y: hel.y, w: hel.w - bw, h: hel.h }, slips = { x: hel.x + hel.w - bw, y: hel.y, w: bw, h: hel.h };
    const c = centrum || [0, 0];
    const x0 = c[0] - f.w / 2 / k, y1 = c[1] + f.h / 2 / k;
    return { papper: [PW, PH], falt: f, slips, hel, k, zon: { xmin: x0, xmax: x0 + f.w / k, ymax: y1, ymin: y1 - f.h / k } };
  }
  /** Mitten av byggnaderna (eller utsnittets mitt). */
  function mitt(volymer, utsnitt) {
    const pts = (volymer || []).flatMap(v => v.fotavtryck || []);
    if (!pts.length) return utsnitt ? [(utsnitt.xmin + utsnitt.xmax) / 2, (utsnitt.ymin + utsnitt.ymax) / 2] : [0, 0];
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  }

  const FARG = { blck: [23, 25, 27], gra: [94, 98, 102], grans: [23, 25, 27], lmhus: [222, 220, 216], ny: [205, 205, 205], befintlig: [255, 255, 255], annot: [232, 85, 40],
    // underlaget (0.16.1)
    kurva: [160, 120, 80], vag: [120, 122, 125], vagyta: [236, 234, 229], strand: [40, 105, 170], natur: [40, 125, 70], naturyta: [232, 242, 233], lamning: [140, 60, 130], trad: [70, 125, 65] };
  // HMK – Kartografi 2025 (0.17.6, FS): färgerna ur Hmk ersätter de egna
  (function () {
    const H = (typeof self !== 'undefined' && self.Hmk) || (typeof module === 'object' ? require('./hmk.js') : null);
    if (!H) return;
    Object.assign(FARG, { kurva: H.FARG.kurva, kurvsiffra: H.FARG.kurvsiffra, vag: [0, 0, 0], vagyta: H.FARG.vagbana, vaggang: H.FARG.gangbana, strand: H.FARG.strandlinje,
      strandskydd: H.FARG.strandskydd, strandyta: H.FARG.strandyta, strandlinje: H.FARG.strandlinje, vatten: H.FARG.vatten, trad: H.FARG.trad, lmkant: H.FARG.takkant, vagnamn: [40, 40, 40], gra: H.FARG.gra });
  }());
  const STRECK = { niva: [1.2, 0.8], grans: [4, 0.8, 0.6, 0.8], rivs: [1.6, 1], gang: [1, 0.8], strand: [3, 1.5], natur: [3, 1, 0.6, 1] };
  const TECKEN = [
    ['ny', 'Ny byggnad'], ['tillbyggnad', 'Tillbyggnad'], ['befintlig', 'Befintlig byggnad'], ['rivs', 'Byggnad som rivs'],
    ['lmhus', 'Befintlig byggnad, takkant (Lantmäteriet)'], ['grans', 'Fastighetsgräns'], ['kryss', 'Huvudbyggnad'], ['nock', 'Komplementbyggnad'], ['skarmtak', 'Skärmtak'],
    ['pelare', 'Pelare'], ['entre', 'Entré'], ['matt', 'Mått i meter'],
    ['kurva', 'Höjdkurva (RH 2000)'], ['vag', 'Väg'], ['vaggang', 'Gång- och cykelbana'], ['trad', 'Träd (laserdata, ungefärliga)'], ['strand', 'Strandskydd 100 och 300 m (indikation)'],
    ['strandlinje', 'Strandlinje'], ['koordkryss', 'Koordinatkryss'],
    ['natur', 'Skyddad natur'], ['lamning', 'Lämning (Kulturmiljöregistret)'], ['ledare', 'Anteckning'],
  ];
  /** Upplysningen om träden (0.17.4): de är hittade automatiskt i laserdatan. */
  const TRAD_NOT = 'Träden är hittade automatiskt i laserdata och är högst ungefärliga: läge, höjd och krona kan vara fel, träd kan saknas och annat kan ha tagits för träd. Mät in träd som har betydelse.';
  /** Lagren som ligger under byggnaderna (0.16.1). */
  const UNDER = new Set(['KURVA', 'KURVTEXT', 'VAG', 'VAGNAMN', 'STRAND', 'NATUR', 'TRAD', 'LAMNING']);

  /**
   * Situationsplanen som PDF. opt: { format, liggande, skala, centrum, volymer, granser, hus, ytor, visa,
   *   uppgifter: { fastighet, kommun, uppdrag, ritadAv, ritningsnummer, datum }, zonNamn, fonter, kallor }.
   * Ger en ArrayBuffer.
   */
  function pdf(opt) {
    const U = g('Utskrift') || require('./utskrift.js');
    const { format = 'a3', liggande = true, skala = 400 } = opt;
    const rm = ram({ format, liggande, skala, centrum: opt.centrum || mitt(opt.volymer) });
    const [PW, PH] = rm.papper, f = rm.falt, k = rm.k, z = rm.zon;
    const { doc, font, mono } = U.nyttDokument(format, liggande, opt.fonter);
    const up = opt.uppgifter || {};
    doc.setProperties({ title: `Situationsplan ${up.fastighet || ''} 1:${skala}`.trim(), creator: 'Höjdkurvor' });
    const P = q => [f.x + (q[0] - z.xmin) * k, f.y + (z.ymax - q[1]) * k];
    const L = (pts, stang) => { const [a, b] = P(pts[0]); doc.moveTo(a, b); for (let i = 1; i < pts.length; i++) { const [x, y] = P(pts[i]); doc.lineTo(x, y); } if (stang) doc.close(); };
    const pt = h => h / 0.3528;   // mm → punkter
    const skrift = (s, x, y, h, o = {}) => {
      doc.setFont(o.mono ? mono : font, o.mono ? 'normal' : (o.fet ? 'bold' : 'normal')); doc.setFontSize(o.pt || pt(h));
      // jsPDF vrider inte förskjutningen för align och baseline med texten, så en vriden text hamnade vid sidan
      // av sin punkt (0.16.4, DI: måtten långt från linjerna). Punkten räknas därför fram här, med texten
      // vänsterställd på baslinjen.
      const ar = (o.vinkel || 0) * RAD, dir = [Math.cos(ar), -Math.sin(ar)], upp = [-Math.sin(ar), -Math.cos(ar)];
      const hmm = (o.pt || pt(h)) * 0.3528, w = doc.getTextWidth(String(s));
      const dx = o.ha === 'center' ? -w / 2 : o.ha === 'right' ? -w : 0;
      const va = o.va || 'middle', dy = va === 'middle' ? -0.34 * hmm : va === 'top' ? -0.72 * hmm : va === 'bottom' ? 0.22 * hmm : 0;
      x += dir[0] * dx + upp[0] * dy; y += dir[1] * dx + upp[1] * dy;
      const arg = { align: 'left', baseline: 'alphabetic', angle: o.vinkel || 0 };
      // höjdkurvornas värden och vägnamnen ligger på linjen: en tunn vit kontur runt tecknen (0.17.7, II), inte en
      // vit ruta, som såg konstig ut över färgade ytor (vägar, strandskydd); linjen går hel under siffran
      if (o.ruta) {
        doc.setLineJoin('round'); doc.setDrawColor(255, 255, 255); doc.setLineWidth(Math.max(0.25, hmm * 0.22));
        doc.text(String(s), x, y, Object.assign({ renderingMode: 'stroke' }, arg));
      }
      doc.setTextColor(...(o.farg || FARG.blck));
      doc.text(String(s), x, y, Object.assign({ renderingMode: 'fill' }, arg));
    };
    const R = ritning(opt, { skala });
    const fargAv = n => (n === 'tradHmk' ? HMK().tradfarg() : n && FARG[n]) || FARG.blck;
    const ritaLinje = l => {
      doc.setDrawColor(...fargAv(l.farg)); doc.setLineWidth(l.b); doc.setLineDashPattern(l.streck ? STRECK[l.streck] : [], 0);
      L(l.pts, l.sluten); doc.stroke();
    };
    const ritaText = t => { const [x, y] = P(t.p); skrift(t.text, x, y, t.h, { ha: t.ha, va: t.va, vinkel: t.vinkel / RAD, fet: t.fet, mono: t.mono, ruta: t.ruta, farg: t.farg ? fargAv(t.farg) : null }); };

    doc.saveGraphicsState(); doc.rect(f.x, f.y, f.w, f.h, null); doc.clip(); doc.discardPath();
    const visaKryss = !opt.visa || opt.visa.kryss !== false, kst = kryssSteg(k, opt.visa && opt.visa.kryssSteg);
    // kryss och streck närmare ramen än 4 mm ritas inte, så att kryssen inte går ihop med strecken längs ramen och
    // texterna inte hamnar i hörnen (0.17.0, FI)
    const kr = visaKryss ? kryssLinjer(z, kst) : { xs: [], ys: [] }, KANT = 4, KPT = 5.5;
    // strängare vid övre och vänstra kanten (0.17.1, FÖ): ett östvärde får inte stå där nordvärdena står, och ett
    // nordvärde inte där östvärdena står, så att texterna i hörnet uppe till vänster inte krockar
    doc.setFont(mono, 'normal'); doc.setFontSize(KPT);
    const kbredd = Math.max(doc.getTextWidth('N ' + fmt(z.ymax, 0)), doc.getTextWidth('E ' + fmt(z.xmax, 0)));
    kr.xs = kr.xs.filter(x => { const a = P([x, z.ymax])[0]; return a > f.x + kbredd + 2.5 && a < f.x + f.w - KANT; });
    kr.ys = kr.ys.filter(y => { const b = P([z.xmin, y])[1]; return b > f.y + kbredd + 2.5 && b < f.y + f.h - KANT; });
    // underlaget först (0.16.1): vägytor, linjer, träd och deras texter, under byggnaderna
    for (const y of R.ytor) if (y.fyll === 'natur') {
      doc.setFillColor(...FARG.naturyta); y.ringar.forEach(r => L(r, true)); doc.fillEvenOdd();
    }
    for (const y of R.ytor) if (y.fyll === 'strandyta' || y.fyll === 'vatten') {
      doc.setFillColor(...FARG[y.fyll]); y.ringar.forEach(r => L(r, true)); doc.fillEvenOdd();
    }
    for (const y of R.ytor) if (y.fyll === 'vag' || y.fyll === 'vaggang') {
      doc.setLineWidth(y.kant); doc.setDrawColor(...FARG.vag); doc.setFillColor(...(y.fyll === 'vaggang' ? FARG.vaggang : FARG.vagyta)); doc.setLineDashPattern([], 0);
      y.ringar.forEach(r => L(r, true)); doc.fillStrokeEvenOdd();
    }
    for (const l of R.linjer) if (UNDER.has(l.lager)) ritaLinje(l);
    doc.setLineDashPattern([], 0);
    for (const c of R.cirklar) {
      const [x, y] = P(c.p);
      doc.setDrawColor(...fargAv(c.farg)); doc.setLineWidth(c.b); doc.circle(x, y, c.r * k, 'S');
    }
    const TS = g('Tradsymbol');
    if (TS) for (const t of R.trad) {
      doc.setDrawColor(...HMK().tradfarg()); doc.setLineWidth(t.b);
      for (const e of TS.plan(t.sym)) {
        if (e.typ === 'cirkel') { const [x, y] = P([t.p[0] + e.x * t.s, t.p[1] + e.y * t.s]); doc.circle(x, y, Math.max(0.15, e.r * t.s * k), 'S'); continue; }
        L(e.pts.map(q => [t.p[0] + q[0] * t.s, t.p[1] + q[1] * t.s]), !!e.sluten); doc.stroke();
      }
    }
    for (const t of R.texter) if (UNDER.has(t.lager)) ritaText(t);
    // ytorna: hus och byggnader
    for (const y of R.ytor) {
      if (['vag', 'vaggang', 'natur', 'strandyta', 'vatten'].includes(y.fyll)) continue;
      const fyll = y.fyll === 'lmhus' ? FARG.lmhus : y.fyll === 'pelare' ? FARG.blck : y.fyll === 'ny' || y.fyll === 'tillbyggnad' || y.fyll === 'befintlig' ? FARG.befintlig : null;
      // Lantmäteriets fotavtryck är takkantskarterade: grå kontur (HMK B.1.3, 0.17.6)
      doc.setLineWidth(y.kant); doc.setDrawColor(...(y.fyll === 'lmhus' ? (FARG.lmkant || FARG.gra) : FARG.blck));
      doc.setLineDashPattern(y.streck ? STRECK[y.streck] : [], 0);
      y.ringar.forEach(r => L(r, true));
      if (fyll) { doc.setFillColor(...fyll); doc.fillStrokeEvenOdd(); } else doc.stroke();
      // skrafferingen ritas direkt efter ytan (nya byggnader och tillbyggnader), före konturen ovanpå
      if (y.fyll === 'tillbyggnad' || y.fyll === 'ny') {
        doc.setLineDashPattern([], 0); doc.setLineWidth(0.13);
        (y.skraff || []).forEach(l => { L(l, false); doc.stroke(); });
        doc.setLineWidth(y.kant); y.ringar.forEach(r => L(r, true)); doc.stroke();
      }
    }
    doc.setLineDashPattern([], 0);
    for (const l of R.linjer) if (l.lager !== 'SKRAFF' && !UNDER.has(l.lager)) ritaLinje(l);
    doc.setLineDashPattern([], 0);
    doc.setFillColor(...FARG.blck);
    for (const a of R.pilar) { const [p, q, r] = a.pts.map(P); doc.triangle(p[0], p[1], q[0], q[1], r[0], r[1], 'F'); }
    for (const t of R.texter) if (!UNDER.has(t.lager)) ritaText(t);
    // koordinatkryssen överst på ritningen (0.16.8, FF; i 0.16.7 under allt annat, så att skydd, byggnader och
    // vägar dolde dem)
    if (visaKryss) {
      doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.18); doc.setLineDashPattern([], 0);
      for (const x of kr.xs) for (const y of kr.ys) { const [a, b] = P([x, y]); doc.line(a - 2, b, a + 2, b); doc.line(a, b - 2, a, b + 2); }
    }
    doc.restoreGraphicsState();
    doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.35); doc.rect(f.x, f.y, f.w, f.h, 'S');
    // kryssens värden längs ramen, som på Nacka kommuns nybyggnadskarta (0.17.0, FI): östvärdet lodrätt till höger
    // om strecket vid överkanten, läst uppifrån och ned, och nordvärdet vågrätt ovanför strecket vid vänsterkanten.
    // Strecken svarta (0.16.8, FF) och värdena utan vit kontur.
    if (visaKryss) {
      const streck = (x1, y1, x2, y2) => { doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.25); doc.setLineDashPattern([], 0); doc.line(x1, y1, x2, y2); };
      const PT = 5.5, hmm = PT * 0.3528, upptaget = [];
      doc.setFont(mono, 'normal'); doc.setFontSize(PT);
      const bredd = t => doc.getTextWidth(t);
      const norrpil = { x: -1e4, y: -1e4, w: 0, h: 0 };   // norrpilen ligger i slipsen sedan 0.17.7
      const krock = (r, q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h;
      for (const x of kr.xs) {
        const a = P([x, z.ymax])[0], t = 'E ' + fmt(x, 0), ruta = { x: a, y: f.y + 0.8, w: hmm + 0.8, h: bredd(t) };
        // ett värde som krockar med norrpilen ritas inte, och inte heller dess streck (0.17.1, FÖ)
        if (krock(ruta, norrpil)) continue;
        // strecket går längs hela texten (0.17.1, FÖ)
        streck(a, f.y, a, f.y + 0.8 + bredd(t) + 0.6); streck(a, f.y + f.h, a, f.y + f.h - 2.2);
        skrift(t, a + 0.5, f.y + 0.8, 0, { pt: PT, mono: true, vinkel: -90, ha: 'left', va: 'baseline' });
        upptaget.push(ruta);
      }
      for (const y of kr.ys) {
        const b = P([z.xmin, y])[1], t = 'N ' + fmt(y, 0);
        const ruta = { x: f.x + 0.8, y: b - hmm - 0.6, w: bredd(t), h: hmm + 0.4 };
        if (upptaget.some(q => krock(ruta, q))) continue;
        // strecket under hela texten (0.17.1, FÖ)
        streck(f.x, b, f.x + 0.8 + bredd(t) + 0.6, b); streck(f.x + f.w, b, f.x + f.w - 2.2, b);
        skrift(t, ruta.x, b - 0.6, 0, { pt: PT, mono: true, ha: 'left', va: 'baseline' });
      }
    }

    R.kryssVisas = visaKryss && kr.xs.length > 0 && kr.ys.length > 0;
    rama(doc, skrift, font, opt, R, rm, skala, format);
    return doc.output('arraybuffer');
  }
  /** Ramen runt planen (0.16.4 utbruten ur pdf): norrpil, ritningshuvud, teckenförklaring, koordinatlista, upplysning, skalstock. */
  function rama(doc, skrift, font, opt, R, rm, skala, format) {
    const [, PH] = rm.papper, f = rm.falt, k = rm.k, S = rm.slips;
    const bx = S.x, bw = S.w;
    // slipsen (0.17.7): vit spalt med ram, hela vägen upp
    doc.setFillColor(255, 255, 255); doc.setDrawColor(23, 25, 27); doc.setLineWidth(0.35); doc.rect(S.x, S.y, S.w, S.h, 'FD');
    // norrpil överst i slipsen: sann nord, vriden med meridiankonvergensen i planens mitt (0.16.6; förut rutnätets nord).
    // opt.sannNord = vinkeln i grader medurs från rutnätets nord.
    const nx = bx + 12, ny = S.y + 18, a = (opt.sannNord || 0) * RAD, c0 = [nx, ny - 4];
    const R2 = (x, y) => { const dx = x - c0[0], dy = y - c0[1]; return [c0[0] + dx * Math.cos(a) - dy * Math.sin(a), c0[1] + dx * Math.sin(a) + dy * Math.cos(a)]; };
    const [t1, v1, m1, h1, n1] = [R2(nx, ny - 10), R2(nx - 3.2, ny + 2), R2(nx, ny), R2(nx + 3.2, ny + 2), R2(nx, ny - 13.6)];
    doc.setFillColor(...FARG.blck); doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.25);
    doc.triangle(t1[0], t1[1], v1[0], v1[1], m1[0], m1[1], 'F'); doc.triangle(t1[0], t1[1], h1[0], h1[1], m1[0], m1[1], 'S');
    skrift('N', n1[0], n1[1] + 1.1, 0, { pt: 10, fet: true, ha: 'center' });
    // skalstocken bredvid norrpilen: 4 delar à 2, 5 eller 10 m
    const steg = [2, 5, 10, 20].find(s2 => s2 * 4 * k >= 30 && s2 * 4 * k <= bw - 34) || [2, 5, 10, 20].find(s2 => s2 * 4 * k >= 20) || 20;
    const sx = bx + 26, sy = S.y + 16;
    doc.setLineWidth(0.2); doc.setDrawColor(...FARG.blck);
    for (let i = 0; i < 4; i++) { doc.setFillColor(...(i % 2 ? [255, 255, 255] : FARG.blck)); doc.rect(sx + i * steg * k, sy, steg * k, 1.4, 'FD'); }
    for (const i of [0, 2, 4]) skrift(String(i * steg), sx + i * steg * k, sy - 1.2, 0, { pt: 6, mono: true, ha: 'center', va: 'bottom' });
    skrift('m', sx + 4 * steg * k + 2, sy - 1.2, 0, { pt: 6, mono: true, va: 'bottom' });
    skrift(`Skala 1:${skala} (${format.toUpperCase()})`, sx, sy + 5.2, 0, { pt: 6, mono: true, va: 'bottom' });
    doc.setLineWidth(0.15); doc.setDrawColor(23, 25, 27); doc.line(bx, S.y + 26, bx + bw, S.y + 26);

    // ritningshuvudet nederst i slipsen, teckenförklaringen och koordinatlistan ovanför
    const tOvre = tecken(doc, skrift, R, bx, bw, ritningshuvud(doc, skrift, font, opt, bx, bw, f, skala, format));
    const kOvre = koordinatlista(doc, skrift, R.koordlista, bx, bw, tOvre, f, opt.zonNamn);
    // upplysningen och licenstexterna under norrpilen (0.17.7: förut nere till vänster på kartan)
    const upp = [
      'Fastighetsgränser och byggnader ur Lantmäteriets fastighetsindelning och byggnadsskikt (© Lantmäteriet, CC BY 4.0).',
      'Gränserna är inte juridiskt säkerställda. Kontrollera med kommunen vilket kartunderlag som krävs.',
      `Hörnkoordinater i ${opt.zonNamn || 'arbetszonen'}, höjder i RH 2000. FG = färdigt golv. Mått i meter.${opt.sannNord != null ? ' Norrpilen visar sann nord.' : ''}`,
    ].concat(R.trad && R.trad.length ? [TRAD_NOT] : [], opt.kallor ? [opt.kallor] : [],
      // kartdeklarationen (0.17.6, HMK 3.4.3): aktualitet, osäkerhet och hänvisningen till handboken
      HMK().deklaration({ laserDatum: opt.deklaration && opt.deklaration.laserDatum, fastighetDatum: opt.deklaration && opt.deklaration.fastighetDatum,
        fastigheter: R.linjer.some(l => l.lager === 'GRANS'), byggnader: R.ytor.some(y => y.fyll === 'lmhus') }),
      opt.omgivningKalla ? [opt.omgivningKalla] : [],
      ['Skriv ut i verklig storlek (100 %). Kontrollera skalan med skalstocken.']);
    const uy0 = S.y + 29, ledigt = (kOvre != null ? kOvre : tOvre) - 2 - uy0;
    let pt = 6.2, rader;
    // texten krymper lite om slipsen blir trång, men inte under 5 pt
    for (;;) {
      doc.setFont(font, 'normal'); doc.setFontSize(pt);
      rader = upp.flatMap(s2 => doc.splitTextToSize(s2, bw - 6));
      if (rader.length * pt * 0.45 <= ledigt || pt <= 5) break;
      pt -= 0.3;
    }
    rader.forEach((r, i) => skrift(r, bx + 3, uy0 + 1.6 + i * pt * 0.45, 0, { pt, farg: FARG.gra }));
  }
  /**
   * Rutorna på papperet som döljer planen (0.16.4, DF): ritningshuvudet, teckenförklaringen, koordinatlistan,
   * upplysningen, skalstocken och norrpilen, som [{ x, y, w, h }] i mm (papperets hörn uppe till vänster), och
   * ram(). Räknas som i pdf() men med ett låtsasdokument som skattar textbredderna.
   */
  function rutor(opt) {
    const { format = 'a3', liggande = true, skala = 400 } = opt;
    const rm = ram({ format, liggande, skala, centrum: opt.centrum || mitt(opt.volymer) });
    const ut = [];
    let fs = 10;
    const bredd = t => String(t).length * fs * 0.3528 * 0.5;
    const doc = new Proxy({}, {
      get: (o, namn) => {
        if (namn === 'rect') return (x, y, w, h, st) => { if (st && /F/.test(st)) ut.push({ x, y, w, h }); return doc; };
        if (namn === 'setFontSize') return v => { fs = v; return doc; };
        if (namn === 'getFontSize') return () => fs;
        if (namn === 'getTextWidth') return t => bredd(t);
        if (namn === 'splitTextToSize') return (t, w) => {
          const rader = [];
          let rad = '';
          for (const ord of String(t).split(' ')) { const prov = rad ? rad + ' ' + ord : ord; if (bredd(prov) > w && rad) { rader.push(rad); rad = ord; } else rad = prov; }
          if (rad) rader.push(rad);
          return rader.length ? rader : [''];
        };
        return () => doc;
      },
    });
    const skrift = () => {};
    rama(doc, skrift, 'x', opt, ritning(opt, { skala }), rm, skala, format);
    const f = rm.falt;
    // allt utom kartan ligger i slipsen sedan 0.17.7, så inget döljer planen längre
    return { ram: rm, rutor: ut.filter(r => r.x >= f.x - 0.01 && r.x + r.w <= f.x + f.w + 0.01 && r.y >= f.y - 0.01 && r.w > 0 && r.h > 0) };
  }
  /** Ritningshuvudet. Ger överkanten (mm). */
  function ritningshuvud(doc, skrift, font, opt, bx, bw, f, skala, format) {
    const U = g('Utskrift') || require('./utskrift.js');
    const up = opt.uppgifter || {}, b = K().byaMedHus(opt.volymer || [], opt.hus || [], opt.ytor || [], up.fastighet);
    const rad = (etikett, varde) => [etikett, varde == null || varde === '' ? '–' : String(varde)];
    const falt = [
      rad('Fastighet', up.fastighet), rad('Kommun', up.kommun), rad('Åtgärd', up.uppdrag),
      rad('Skala', `1:${skala} (${format.toUpperCase()})`), rad('Datum', up.datum), rad('Ritad av', up.ritadAv), rad('Ritningsnummer', up.ritningsnummer),
      rad('Koordinatsystem', `${opt.zonNamn || ''}, RH 2000`.replace(/^, /, '')),
      rad('Byggnadsarea', `tillkommande ${fmt(b.tillkommande, 1)} m², befintlig ${fmt(b.befintlig, 1)} m²${b.lmhus ? ` (inräknat ${b.lmhus} hus från Lantmäteriet)` : !b.tomt && (opt.hus || []).length ? ' (bara inritade byggnader)' : ''}, totalt ${fmt(b.totalt, 1)} m²`),
    ];
    doc.setFontSize(7);
    const vw = bw - 30, varden = falt.map(([, v]) => doc.splitTextToSize(v, vw - 2));
    const bh = 13 + varden.reduce((s, v) => s + v.length * 3.1 + 0.6, 0) + 8, by = f.y + f.h - bh;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(23, 25, 27); doc.setLineWidth(0.35); doc.rect(bx, by, bw, bh, 'FD');
    skrift('SITUATIONSPLAN', bx + 3, by + 6, 0, { pt: 13, fet: true });
    doc.setLineWidth(0.15); doc.line(bx, by + 10.5, bx + bw, by + 10.5);
    let y = by + 14;
    falt.forEach(([e], i) => {
      skrift(e, bx + 3, y, 0, { pt: 6, farg: FARG.gra });
      varden[i].forEach((r, j) => skrift(r, bx + 28, y + j * 3.1, 0, { pt: 7, fet: i === 0 }));
      y += varden[i].length * 3.1 + 0.6;
    });
    U.marke(doc, bx + 3, by + bh - 6.8, 4.6, U.F.blck, U.F.annot);
    doc.setFontSize(8); doc.setFont(font, 'bold');
    U.ordbild(doc, bx + 9, by + bh - 3.8);
    return by;
  }
  /** Teckenförklaringen ovanför ritningshuvudet, bara det som finns på planen. Ger överkanten. */
  function tecken(doc, skrift, R, bx, bw, botten) {
    const finns = new Set();
    R.ytor.forEach(y => { if (y.fyll !== 'natur') finns.add(y.fyll); });
    if (R.linjer.some(l => l.lager === 'GRANS')) finns.add('grans');
    for (const [lager, id] of [['KRYSS', 'kryss'], ['NOCK', 'nock'], ['SKARMTAK', 'skarmtak'], ['MATT', 'matt'], ['KURVA', 'kurva'], ['VAG', 'vag'], ['STRAND', 'strand'], ['NATUR', 'natur'], ['LEDARE', 'ledare']]) {
      if (R.linjer.some(l => l.lager === lager)) finns.add(id);
    }
    if (R.ytor.some(y => y.fyll === 'vag')) finns.add('vag');
    // HMK 3.4.1 a (0.17.6): allt som syns står i teckenförklaringen
    if (R.linjer.some(l => l.lager === 'STRAND' && l.farg === 'strandlinje') || R.linjer.some(l => l.lager === 'STRAND' && l.farg === 'blck')) finns.add('strandlinje');
    if (R.kryssVisas) finns.add('koordkryss');
    ['strandyta', 'vatten'].forEach(x => finns.delete(x));
    if (finns.has('vaggang') && !finns.has('vag')) finns.add('vag');
    if (R.trad.length) finns.add('trad');
    if (R.cirklar.some(c => c.lager === 'LAMNING')) finns.add('lamning');
    if (R.pilar.some(p => p.lager === 'ENTRE')) finns.add('entre');
    // nya byggnader och tillbyggnader har samma tecken (0.16.4, DF): en rad
    const tva0 = finns.has('ny') && finns.has('tillbyggnad');
    if (tva0) finns.delete('tillbyggnad');
    const vagKalla = R.vagKalla || 'OpenStreetMap';   // NVDB, OpenStreetMap eller båda (0.17.12)
    const rader = TECKEN.filter(([id]) => finns.has(id)).map(([id, t]) => [id, id === 'ny' && tva0 ? 'Ny byggnad och tillbyggnad' : /^vag/.test(id) ? `${t} (${vagKalla})` : t]);
    if (!rader.length) return botten;
    // två spalter när det blir många rader (0.16.1)
    const tva = rader.length > 9, per = tva ? Math.ceil(rader.length / 2) : rader.length;
    const h = 5 + per * 4, y0 = botten - h;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(23, 25, 27); doc.setLineWidth(0.25); doc.rect(bx, y0, bw, h, 'FD');
    let y = y0 + 4.2;
    for (const [k, [id, t]] of rader.entries()) {
      const x = bx + 3 + (tva && k >= per ? bw / 2 : 0);
      if (tva && k === per) y = y0 + 4.2;
      doc.setLineDashPattern([], 0); doc.setDrawColor(23, 25, 27);
      if (['ny', 'tillbyggnad', 'befintlig', 'rivs', 'lmhus'].includes(id)) {
        doc.setLineWidth(id === 'ny' || id === 'tillbyggnad' ? 0.5 : id === 'lmhus' ? 0.18 : 0.25);
        if (id === 'rivs') doc.setLineDashPattern(STRECK.rivs, 0);
        if (id === 'lmhus') doc.setDrawColor(...(FARG.lmkant || FARG.gra));
        const fyll = id === 'lmhus' ? FARG.lmhus : id === 'rivs' ? null : FARG.befintlig;
        if (fyll) { doc.setFillColor(...fyll); doc.rect(x, y - 1.3, 8, 2.6, 'FD'); } else doc.rect(x, y - 1.3, 8, 2.6, 'S');
        if (id === 'rivs') { doc.setLineDashPattern([], 0); doc.setLineWidth(0.25); doc.line(x + 2.7, y - 1.3, x + 5.3, y + 1.3); doc.line(x + 2.7, y + 1.3, x + 5.3, y - 1.3); }
        if (id === 'tillbyggnad' || id === 'ny') { doc.setLineWidth(0.13); for (let s = -2; s < 8; s += 1.2) { const a = Math.max(0, -s), b = Math.min(2.6, 8 - s); if (b > a) doc.line(x + s + a, y + 1.3 - a, x + s + b, y + 1.3 - b); } }
        doc.setLineDashPattern([], 0);
      } else if (id === 'pelare') { doc.setFillColor(...FARG.blck); doc.setLineWidth(0.18); doc.rect(x + 2.9, y - 1.1, 2.2, 2.2, 'FD'); }
      else if (id === 'grans') { doc.setLineWidth(HMK().BREDD.grans); doc.setLineDashPattern(STRECK.grans, 0); doc.line(x, y, x + 8, y); doc.setLineDashPattern([], 0); }
      else if (id === 'kryss') { doc.setLineWidth(0.5); doc.rect(x, y - 1.3, 8, 2.6, 'S'); doc.setLineWidth(0.18); doc.line(x + 0.8, y - 1.0, x + 7.2, y + 1.0); doc.line(x + 0.8, y + 1.0, x + 7.2, y - 1.0); }
      else if (id === 'nock') { doc.setLineWidth(0.5); doc.rect(x, y - 1.3, 8, 2.6, 'S'); doc.setLineWidth(0.18); doc.line(x + 1, y, x + 7, y); }
      else if (id === 'skarmtak') { doc.setLineWidth(0.5); doc.rect(x, y - 1.3, 8, 2.6, 'S'); doc.setLineWidth(0.18); doc.line(x + 0.8, y + 1.0, x + 7.2, y - 1.0); }
      else if (id === 'kurva') { doc.setDrawColor(...FARG.kurva); doc.setLineWidth(0.2); doc.lines([[2, -1], [2, 1], [2, -0.6], [2, 0.4]], x, y); }
      else if (id === 'vag') { doc.setDrawColor(...FARG.vag); doc.setFillColor(...FARG.vagyta); doc.setLineWidth(0.18); doc.rect(x, y - 1.1, 8, 2.2, 'FD'); }
      else if (id === 'vaggang') { doc.setDrawColor(...FARG.vag); doc.setFillColor(...FARG.vaggang); doc.setLineWidth(0.18); doc.rect(x, y - 1.1, 8, 2.2, 'FD'); }
      else if (id === 'strandlinje') { doc.setDrawColor(...(HMK().val().svartvitt ? FARG.blck : FARG.strandlinje)); doc.setLineWidth(HMK().BREDD.strandlinje); doc.line(x, y, x + 8, y); }
      else if (id === 'koordkryss') { doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.18); doc.line(x + 2, y, x + 6, y); doc.line(x + 4, y - 1.6, x + 4, y + 1.6); }
      else if (id === 'trad') {
        // de symboler som finns på ritningen, bredvid varandra (0.17.3)
        doc.setDrawColor(...HMK().tradfarg()); doc.setLineWidth(0.18);
        const TS = g('Tradsymbol'), syms = [...new Set(R.trad.map(t => t.sym))].slice(0, 3);
        syms.forEach((sym, i) => {
          const cx = x + 1.5 + i * 3.1;
          for (const e of TS ? TS.plan(sym) : []) {
            if (e.typ === 'cirkel') { doc.circle(cx + e.x * 1.3, y - e.y * 1.3, Math.max(0.1, e.r * 1.3), 'S'); continue; }
            const p = e.pts.map(q => [cx + q[0] * 1.3, y - q[1] * 1.3]);
            doc.moveTo(p[0][0], p[0][1]); p.slice(1).forEach(q => doc.lineTo(q[0], q[1])); if (e.sluten) doc.close(); doc.stroke();
          }
        });
      }
      else if (id === 'strand') {
        const sv = HMK().val().svartvitt;
        if (!sv) { doc.setFillColor(...FARG.strandyta); doc.rect(x, y - 1.3, 8, 1.3, 'F'); }
        doc.setDrawColor(...(sv ? FARG.gra : FARG.strandskydd)); doc.setLineWidth(sv ? 0.35 : HMK().BREDD.strandskydd); if (sv) doc.setLineDashPattern(STRECK.strand, 0); doc.line(x, y - 0.6, x + 8, y - 0.6);
        doc.setLineWidth(0.25); doc.setLineDashPattern(STRECK.strand, 0); doc.line(x, y + 0.9, x + 8, y + 0.9); doc.setLineDashPattern([], 0);
      }
      else if (id === 'natur') { doc.setFillColor(...FARG.naturyta); doc.rect(x, y - 1.3, 8, 2.6, 'F'); doc.setDrawColor(...FARG.natur); doc.setLineWidth(0.3); doc.setLineDashPattern(STRECK.natur, 0); doc.line(x, y - 1.3, x + 8, y - 1.3); doc.setLineDashPattern([], 0); }
      else if (id === 'lamning') { doc.setDrawColor(...FARG.lamning); doc.setLineWidth(0.25); doc.circle(x + 4, y, 0.8, 'S'); }
      else if (id === 'ledare') { doc.setLineWidth(0.18); doc.line(x, y + 1, x + 5, y - 0.6); doc.line(x + 5, y - 0.6, x + 8, y - 0.6); doc.setFillColor(23, 25, 27); doc.triangle(x, y + 1, x + 1.5, y + 0.1, x + 1.0, y + 0.95, 'F'); }
      else if (id === 'entre') { doc.setFillColor(23, 25, 27); doc.triangle(x + 4, y - 1.2, x + 2.4, y + 1.6, x + 5.6, y + 1.6, 'F'); }
      else if (id === 'matt') { doc.setLineWidth(HMK().BREDD.matt); doc.line(x, y, x + 8, y); doc.setLineWidth(0.25); doc.line(x - 0.6, y + 0.6, x + 0.6, y - 0.6); doc.line(x + 7.4, y + 0.6, x + 8.6, y - 0.6); }
      skrift(t, x + 11, y, 0, { pt: 6.5 });
      y += 4;
    }
    return y0;
  }

  /**
   * Koordinatlistan (0.16.1): numrerade hörn med N och E, ovanför teckenförklaringen; i flera spalter om den
   * blir hög. Ger överkanten.
   */
  function koordinatlista(doc, skrift, lista, bx, bw, botten, f, zonNamn) {
    if (!lista || !lista.length) return botten;
    // en rubrik per byggnad (0.16.4, DJ), sedan hörnen; i spalter om 56 mm så att listan inte blir högre än 22 rader
    // (14 före 0.17.7, då slipsen inte gick hela vägen upp)
    const rader = [];
    lista.forEach((p, i) => { if (p.grupp && (i === 0 || lista[i - 1].grupp !== p.grupp)) rader.push({ rubrik: p.grupp }); rader.push(p); });
    const radH = 3.0, SW = 56, maxSp = Math.max(1, Math.floor(bw / SW));
    const sp = Math.min(maxSp, Math.max(1, Math.ceil(rader.length / 22)));
    // spalterna delas så att en rubrik inte hamnar sist i en spalt
    const spalter = [];
    let kvar = rader.slice();
    for (let c = 0; c < sp; c++) {
      const n = Math.ceil(kvar.length / (sp - c));
      let del = kvar.slice(0, n);
      if (del.length > 1 && del[del.length - 1].rubrik && c < sp - 1) del = del.slice(0, -1);
      spalter.push(del); kvar = kvar.slice(del.length);
    }
    if (kvar.length) spalter[spalter.length - 1].push(...kvar);
    const per = Math.max(...spalter.map(x => x.length));
    const h = 9 + per * radH, y0 = botten - h;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(23, 25, 27); doc.setLineWidth(0.25); doc.rect(bx, y0, bw, h, 'FD');
    skrift(`KOORDINATER, ${zonNamn || 'zonen'}`, bx + 3, y0 + 3.4, 0, { pt: 6.5, fet: true });
    spalter.forEach((del, c) => {
      const x = bx + 3 + c * SW;
      skrift('Nr', x, y0 + 7, 0, { pt: 5.8, farg: FARG.gra });
      skrift('N', x + 28, y0 + 7, 0, { pt: 5.8, farg: FARG.gra, ha: 'right' });
      skrift('E', x + 50, y0 + 7, 0, { pt: 5.8, farg: FARG.gra, ha: 'right' });
      del.forEach((p, i) => {
        const y = y0 + 10 + i * radH;
        if (p.rubrik) { skrift(doc.splitTextToSize(p.rubrik, SW - 4)[0], x, y, 0, { pt: 6.0, fet: true }); return; }
        skrift(String(p.nr), x + 2, y, 0, { pt: 6.2 });
        skrift(fmt(p.y, 2), x + 28, y, 0, { pt: 6.2, mono: true, ha: 'right' });
        skrift(fmt(p.x, 2), x + 50, y, 0, { pt: 6.2, mono: true, ha: 'right' });
      });
    });
    return y0;
  }

  /**
   * Situationsplanen som DXF (R12), ett lager per innehåll. Texthöjderna följer skalan. I zonens koordinater, eller
   * i de lokala med dx och dy (nollpunkten; vridningen som i de andra lokala filerna, 0.17.11).
   * opt som pdf (utan format och fonter). Ger texten.
   */
  function dxf(opt) {
    const D = g('Dxf') || require('./dxf.js');
    const skala = opt.skala || 400, mm = skala / 1000;
    const R = ritning(opt, { skala });
    const LAGER = {
      SITPLAN_FASTIGHETSGRANS: 7, SITPLAN_FASTIGHETSBETECKNING: 7, SITPLAN_BYGGNAD_LM: 8,
      SITPLAN_NY: 7, SITPLAN_TILLBYGGNAD: 7, SITPLAN_SKRAFFERING: 8, SITPLAN_BEFINTLIG: 7, SITPLAN_RIVS: 1,
      SITPLAN_HUVUDBYGGNAD: 7, SITPLAN_ENTRE: 7, SITPLAN_MATT: 3, SITPLAN_MATTEXT: 3, SITPLAN_TEXT: 7, SITPLAN_KOORDINATER: 5,
      // 0.16.1
      SITPLAN_KOMPLEMENT: 7, SITPLAN_SKARMTAK: 7, SITPLAN_KOORDINATLISTA: 5, SITPLAN_LEDARE: 7, SITPLAN_HOJDKURVA: 34, SITPLAN_HOJDKURVA_TEXT: 34,
      SITPLAN_VAG: 8, SITPLAN_TRAD: 3, SITPLAN_STRANDSKYDD: 5, SITPLAN_SKYDDAD_NATUR: 3, SITPLAN_LAMNING: 6,
      SITPLAN_NORRPIL: 7, SITPLAN_PELARE: 7, SITPLAN_VAGNAMN: 8,
    };
    const NAMN = { PELARE: 'SITPLAN_PELARE', GRANS: 'SITPLAN_FASTIGHETSGRANS', FASTIGHET: 'SITPLAN_FASTIGHETSBETECKNING', LMHUS: 'SITPLAN_BYGGNAD_LM', NY: 'SITPLAN_NY', TILLBYGGNAD: 'SITPLAN_TILLBYGGNAD',
      SKRAFF: 'SITPLAN_SKRAFFERING', BEFINTLIG: 'SITPLAN_BEFINTLIG', RIVS: 'SITPLAN_RIVS', RIVSKRYSS: 'SITPLAN_RIVS', ETIKETTLEDARE: 'SITPLAN_TEXT', KRYSS: 'SITPLAN_HUVUDBYGGNAD', ENTRE: 'SITPLAN_ENTRE', ENTRETEXT: 'SITPLAN_ENTRE', MATT: 'SITPLAN_MATT',
      MATTEXT: 'SITPLAN_MATTEXT', ETIKETT: 'SITPLAN_TEXT', KOORD: 'SITPLAN_KOORDINATER',
      NIVAGRANS: 'SITPLAN_NIVAGRANS', NOCK: 'SITPLAN_KOMPLEMENT', SKARMTAK: 'SITPLAN_SKARMTAK', KOORDNR: 'SITPLAN_KOORDINATLISTA', LEDARE: 'SITPLAN_LEDARE', LEDARTEXT: 'SITPLAN_LEDARE',
      KURVA: 'SITPLAN_HOJDKURVA', KURVTEXT: 'SITPLAN_HOJDKURVA_TEXT', VAG: 'SITPLAN_VAG', VAGNAMN: 'SITPLAN_VAGNAMN', TRAD: 'SITPLAN_TRAD', STRAND: 'SITPLAN_STRANDSKYDD', NATUR: 'SITPLAN_SKYDDAD_NATUR', LAMNING: 'SITPLAN_LAMNING' };
    const obj = [];
    // skyddad natur bara som gränslinjer i DXF:en, inte slutna längs klippningen (0.16.7)
    R.ytor.forEach(y => { if (!['natur', 'strandyta', 'vatten'].includes(y.fyll)) y.ringar.forEach(r => obj.push({ typ: 'pl', lager: NAMN[y.lager], pts: r, sluten: true })); });
    R.linjer.forEach(l => obj.push({ typ: 'pl', lager: NAMN[l.lager], pts: l.pts, sluten: !!l.sluten }));
    R.pilar.forEach(a => obj.push({ typ: 'pl', lager: NAMN[a.lager], pts: a.pts, sluten: true }));
    R.cirklar.forEach(c => obj.push({ typ: 'cirkel', lager: NAMN[c.lager], x: c.p[0], y: c.p[1], r: c.r }));
    // träden som block (0.17.3, EA), samma namn som i trädfilerna
    const TS = g('Tradsymbol') || require('./tradsymbol.js'), block = {};
    R.trad.forEach(t => {
      const bn = TS.BLOCK[t.sym];
      if (!block[bn]) block[bn] = { objekt: TS.plan(t.sym) };
      obj.push({ typ: 'insert', lager: NAMN[t.lager], block: bn, x: t.p[0], y: t.p[1], s: t.s });
    });
    // texter med foten mot punkten (höjdkurvornas siffror, 0.17.7) flyttas upp en halv texthöjd: DXF:en centrerar
    const upp = t => (t.va === 'bottom' ? [-Math.sin(t.vinkel) * t.h * mm * 0.45, Math.cos(t.vinkel) * t.h * mm * 0.45] : [0, 0]);
    R.texter.forEach(t => obj.push({ typ: 'text', lager: NAMN[t.lager], x: t.p[0] + upp(t)[0], y: t.p[1] + upp(t)[1], h: t.h * mm * 0.75, text: t.text, vinkel: t.vinkel / RAD, centrerad: !t.ha || t.ha === 'center', just: t.ha }));
    // utbredningen med en slinga: med höjdkurvorna blir det hundratusentals punkter, och Math.min(...pts)
    // sprängde stacken (0.16.4, DF: filen blev 0 kB)
    let ext = null;
    for (const o of obj) for (const p of o.pts || [[o.x, o.y]]) {
      if (!(isFinite(p[0]) && isFinite(p[1]))) continue;
      if (!ext) ext = { xmin: p[0], ymin: p[1], xmax: p[0], ymax: p[1] };
      else { if (p[0] < ext.xmin) ext.xmin = p[0]; if (p[0] > ext.xmax) ext.xmax = p[0]; if (p[1] < ext.ymin) ext.ymin = p[1]; if (p[1] > ext.ymax) ext.ymax = p[1]; }
    }
    // norrpilen, sann nord (0.16.6): ovanför planens högra hörn, vriden med meridiankonvergensen
    if (opt.sannNord != null && ext) {
      const a = opt.sannNord * RAD, c = [ext.xmax + 6 * mm, ext.ymax + 12 * mm];
      const P2 = (x, y) => [c[0] + (x * Math.cos(a) + y * Math.sin(a)) * mm, c[1] + (-x * Math.sin(a) + y * Math.cos(a)) * mm];
      obj.push({ typ: 'pl', lager: 'SITPLAN_NORRPIL', pts: [P2(0, 6), P2(-3.2, -6), P2(0, -4), P2(3.2, -6)], sluten: true });
      obj.push({ typ: 'pl', lager: 'SITPLAN_NORRPIL', pts: [P2(0, 6), P2(-3.2, -6), P2(0, -4)], sluten: true });
      const n = P2(0, 9.5);
      obj.push({ typ: 'text', lager: 'SITPLAN_NORRPIL', x: n[0], y: n[1], h: 3 * mm, text: 'N', vinkel: 0, centrerad: true });
    }
    // koordinatkryss med jämna intervall över ritningens ram (0.16.7, DR)
    if ((!opt.visa || opt.visa.kryss !== false) && opt.format) {
      const rm = ram({ format: opt.format, liggande: opt.liggande !== false, skala, centrum: opt.centrum || mitt(opt.volymer) });
      const z = rm.zon, st = kryssSteg(rm.k, opt.visa && opt.visa.kryssSteg), { xs, ys } = kryssLinjer(z, st), a = 1.8 * mm, h = 1.6 * mm;
      LAGER.SITPLAN_KOORDINATKRYSS = 7;
      for (const x of xs) for (const y of ys) {
        obj.push({ typ: 'pl', lager: 'SITPLAN_KOORDINATKRYSS', pts: [[x - a, y], [x + a, y]] });
        obj.push({ typ: 'pl', lager: 'SITPLAN_KOORDINATKRYSS', pts: [[x, y - a], [x, y + a]] });
      }
      for (const x of xs) obj.push({ typ: 'text', lager: 'SITPLAN_KOORDINATKRYSS', x: x + 0.8 * mm, y: ys.length ? ys[ys.length - 1] + 0.8 * mm : z.ymax, h, text: 'E ' + fmt(x, 0) });
      for (const y of ys) obj.push({ typ: 'text', lager: 'SITPLAN_KOORDINATKRYSS', x: (xs.length ? xs[0] : z.xmin) + 0.8 * mm, y: y - 2.4 * mm, h, text: 'N ' + fmt(y, 0) });
    }
    // koordinatlistan som text till höger om planen (0.16.1)
    if (R.koordlista.length && ext) {
      const h = 2.0 * mm, x = ext.xmax + 10 * mm;
      let y = ext.ymax;
      const rad = s => { obj.push({ typ: 'text', lager: 'SITPLAN_KOORDINATLISTA', x, y, h, text: s }); y -= h * 1.6; };
      rad(`KOORDINATER (${opt.zonNamn || 'zonen'})   NR   N   E`);
      R.koordlista.forEach((p, i) => {
        if (p.grupp && (i === 0 || R.koordlista[i - 1].grupp !== p.grupp)) rad(p.grupp.toUpperCase());
        rad(`${p.nr}   N ${fmt(p.y, 3)}   E ${fmt(p.x, 3)}`);
      });
    }
    return D.skriv(LAGER, obj, { dx: opt.dx || 0, dy: opt.dy || 0, ext, block, markning: opt.markning });
  }

  return { nivagranser, rundKropp, radieGeo, KRYSS_STD, entreGeo, entreText, kryssSteg, kryssLinjer, enheter, enhetFor, matt, satAnnot, visaDolda, sidaIKropp, etiketter, skraffering, klippLinje, utanforRutor, hornOrdning, numreradeHorn, ledarGeometri, sidanOmNock, ritning, mattAvst, mattHinder, nrPunkt, nrLinje, gransVinkelratt, ram, rutor, mitt, pdf, dxf, mattText, etikettText, FORMAT };
}));
