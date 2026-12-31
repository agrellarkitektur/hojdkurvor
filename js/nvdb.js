// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Vägar ur NVDB, Trafikverkets nationella vägdatabas (CC0), genom nvdb.php (0.17.12).
 *
 * NVDB har linjerna i en tabell (Vägtrafiknät) och varje egenskap i en egen: bredd, namn, vägslag. En rad i dem
 * gäller en del av en väglänk (Element_Id), från Start_Measure till End_Measure, 0–1 längs länken. `linjer` delar
 * linjerna där en egenskap ändras och ger dem samma form som Vagar.tolka, så att resten av appen inte
 * behöver veta varifrån de kom: { lager, slag, typ, namn, pts, bredd, vagslag, kalla: 'nvdb', element }.
 *
 * Avstängt tills ägaren har jämfört det med ortofotot: `nvdbPa` i config.js. Öppna sidan en gång med ?nvdb=prov
 * för att slå på det i den egna webbläsaren, ?nvdb=bort för att stänga av det igen.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Nvdb = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const G = () => (typeof self !== 'undefined' ? self : globalThis);
  const T = () => (typeof Terrang !== 'undefined' ? Terrang : globalThis.Terrang);
  const V = () => (typeof Vagar !== 'undefined' ? Vagar : globalThis.Vagar);
  const PROV = 'hk-nvdb-prov', FORMAT = 1;

  function lagring() { try { return G().localStorage || null; } catch (e) { return null; } }
  /** Läser ?nvdb=prov eller ?nvdb=bort ur adressen, sparar valet och tar bort det ur adressfältet. */
  function lasProv(loc = G().location, hist = G().history) {
    try {
      const u = new URL(loc.href), v = u.searchParams.get('nvdb');
      if (v == null) return false;
      const l = lagring();
      if (l) { if (v === 'prov') l.setItem(PROV, '1'); else l.removeItem(PROV); }
      u.searchParams.delete('nvdb');
      if (hist && hist.replaceState) hist.replaceState(hist.state, '', u.pathname + u.search + u.hash);
      return true;
    } catch (e) { return false; }
  }
  /** Adressen till nvdb.php när NVDB används i den här webbläsaren, annars ''. Tester sätter TERRANG_NVDB. */
  function adress() {
    if (G().TERRANG_NVDB != null) return G().TERRANG_NVDB;
    const k = G().TERRANG_KONFIG || {};
    let prov = false;
    try { const l = lagring(); prov = !!(l && l.getItem(PROV)); } catch (e) { /* ingen lagring */ }
    return k.nvdb && (k.nvdbPa || prov) ? k.nvdb : '';
  }

  // ------------------------------------------------------------------
  // Vägtyperna: NVDB:s vägslag som OSM:s highway, som schablonerna, lagren och cad-apa bygger på
  // ------------------------------------------------------------------
  const SLAG = {
    'motorväg': 'motorway', 'motortrafikled': 'trunk', 'mötesfri väg': 'trunk', 'landsväg': 'secondary', 'landsväg liten': 'tertiary',
    'övergripande länk': 'secondary', 'huvudgata': 'tertiary', 'lokalgata stor': 'residential', 'lokalgata liten': 'residential',
    'kvartersväg': 'service', 'parkeringsområdesväg': 'service', 'infartsväg/utfartsväg': 'service', 'leveransväg': 'service',
    'småväg': 'unclassified', 'småväg enkel standard': 'track',
  };
  /** Funktionell vägklass (0 = viktigast, 9 = minst viktig), när vägslaget saknas. */
  const klassTyp = k => { const n = parseInt(k, 10); return !(n >= 0) ? 'road' : n <= 3 ? 'secondary' : n <= 5 ? 'tertiary' : n <= 7 ? 'unclassified' : 'track'; };
  const ja = v => /^ja$/i.test(String(v || ''));

  /** { typ, vagslag, service? } för en länk, eller null om den inte ska ritas. */
  function vagtyp(nat, gcm, slag, klass) {
    const n = String(nat || '').toLowerCase();
    if (/^(cykel|g[åa]ng)/.test(n)) {
      const g = String(gcm || '').toLowerCase();
      if (g === 'cykelfält') return null;      // ligger i körbanan, som redan har sin yta
      const typ = /trappa/.test(g) ? 'steps' : /passage|överfart|övergång/.test(g) ? 'crossing'
        : /cykel/.test(g) || (!g && /^cykel/.test(n)) ? 'cycleway' : 'footway';
      return { typ, vagslag: gcm || (typ === 'cycleway' ? 'Cykelväg' : 'Gångväg') };
    }
    const [namn, gagata, gangfart, avfart] = slag || [];
    if (ja(gagata)) return { typ: 'pedestrian', vagslag: 'Gågata' };
    let typ = SLAG[String(namn || '').toLowerCase()] || klassTyp(klass);
    if (ja(gangfart)) return { typ: 'living_street', vagslag: 'Gångfartsområde' };
    if (ja(avfart) && /^(motorway|trunk|secondary|tertiary)$/.test(typ)) typ += '_link';
    const ut = { typ, vagslag: namn || 'Bilväg' };
    if (/^parkering/i.test(namn || '')) ut.service = 'parking_aisle';
    return ut;
  }

  /** Punkterna ur LINESTRING eller MULTILINESTRING (delarna i följd). */
  function lasWkt(wkt) {
    const pts = [];
    for (const m of String(wkt).matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)) {
      const p = [+m[1], +m[2]], s = pts[pts.length - 1];
      if (!s || s[0] !== p[0] || s[1] !== p[1]) pts.push(p);
    }
    return pts;
  }

  /** Delen av linjen mellan andelarna a och b (0–1) av längden. */
  function del(pts, a, b) {
    if (a <= 0 && b >= 1) return pts;
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const hel = L[L.length - 1], fran = a * hel, till = b * hel;
    const vid = s => {
      let i = 1;
      while (i < L.length - 1 && L[i] < s) i++;
      const d = L[i] - L[i - 1], t = d ? (s - L[i - 1]) / d : 0;
      return [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])];
    };
    const ut = [a <= 0 ? pts[0] : vid(fran)];
    for (let i = 0; i < pts.length; i++) if (L[i] > fran + 1e-6 && L[i] < till - 1e-6) ut.push(pts[i]);
    ut.push(b >= 1 ? pts[pts.length - 1] : vid(till));
    return ut;
  }

  /**
   * Svaret från nvdb.php som linjer. tillZon räknar om från SWEREF 99 TM till zonen. Linjerna är inte klippta.
   * Raderna i tabellerna är [element, från, till, värden …], och i nätet är det sista linjen som WKT.
   */
  function linjer(d, tillZon) {
    const tab = d.tabeller || {}, per = {};
    for (const id of ['bredd', 'namn', 'ovrigt', 'gcm', 'slag', 'klass']) {
      per[id] = new Map();
      for (const r of tab[id] || []) { if (!per[id].has(r[0])) per[id].set(r[0], []); per[id].get(r[0]).push(r); }
    }
    const EPS = 1e-6, ut = [];
    for (const [el, s0, e0, nat, wkt] of tab.natet || []) {
      const pts = lasWkt(wkt);
      if (pts.length < 2 || !(e0 > s0)) continue;
      const har = {};
      const brytningar = new Set([s0, e0]);
      for (const id of Object.keys(per)) {
        har[id] = (per[id].get(el) || []).filter(r => r[2] > s0 + EPS && r[1] < e0 - EPS);
        for (const r of har[id]) for (const m of [r[1], r[2]]) if (m > s0 + EPS && m < e0 - EPS) brytningar.add(m);
      }
      const m = [...brytningar].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > EPS);
      const delar = [];
      for (let i = 1; i < m.length; i++) {
        const mitt = (m[i - 1] + m[i]) / 2, vid = id => (har[id].find(r => r[1] <= mitt && r[2] >= mitt) || []).slice(3);
        const slag = vid('slag'), t = vagtyp(nat, vid('gcm')[0], slag.length ? slag : null, vid('klass')[0]);
        const bredd = Number(vid('bredd')[0]);
        const v = t && Object.assign({ namn: vid('namn')[0] || vid('ovrigt')[0] || '' }, t, bredd > 0.3 && bredd < 60 ? { bredd } : {});
        const nyckel = JSON.stringify(v), sist = delar[delar.length - 1];
        if (sist && sist.nyckel === nyckel) sist.till = m[i]; else delar.push({ fran: m[i - 1], till: m[i], v, nyckel });
      }
      for (const { fran, till, v } of delar) {
        if (!v) continue;
        const lager = V().klass(v.typ);
        const p = del(pts, (fran - s0) / (e0 - s0), (till - s0) / (e0 - s0)).map(q => tillZon(q));
        if (p.length > 1) ut.push(Object.assign({ lager, slag: V().slag(lager) }, v, { pts: p, kalla: 'nvdb', element: el }));
      }
    }
    return ut;
  }

  /** Hämtar vägarna i rutan r (zonen epsg) med marginalen marg. Returnerar linjerna i zonen, inte klippta. */
  async function hamta({ utsnitt: r, epsg, marg = 20, url = adress(), signal }) {
    const tillTM = epsg === 3006 ? (p => p) : T().omvandlare(epsg, 3006).forward, tillZon = epsg === 3006 ? (p => p.slice()) : T().omvandlare(3006, epsg).forward;
    const tm = T().kantlinje({ xmin: r.xmin - marg, ymin: r.ymin - marg, xmax: r.xmax + marg, ymax: r.ymax + marg }, 8).map(tillTM);
    const xs = tm.map(p => p[0]), ys = tm.map(p => p[1]);
    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => v.toFixed(0)).join(',');
    let svar, d = null;
    try { svar = await fetch(`${url}?format=${FORMAT}&bbox=${bbox}`, { signal }); } catch (e) { throw new Error('kunde inte nå Höjdkurvors server för NVDB'); }
    try { d = await svar.json(); } catch (e) { /* inget JSON */ }
    if (!svar.ok || !d || !d.ok) throw Object.assign(new Error((d && d.fel) || `servern svarade ${svar.status}`), { status: svar.status });
    if (!d.tabeller || !Array.isArray(d.tabeller.natet)) throw new Error('svaret från NVDB har inget vägnät');
    return { linjer: linjer(d, tillZon), hamtad: d.hamtad || '', saknas: Object.keys(d.saknas || {}), falt: d.falt };
  }

  return { adress, lasProv, hamta, linjer, vagtyp, lasWkt, del, FORMAT };
}));
