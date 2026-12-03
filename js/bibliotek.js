// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Biblioteket med användarskapade omgivningsbyggnader (0.17.7, CÅ och CT–CV; etapp 3 i
 * utredning-anvandarskapad-omgivning.md). Läser modellerna i utsnittet från bibliotek.php, matchar dem mot
 * husen i hämtningen och gör kroppar av dem i arbetszonen. Allt som räknas här är rena funktioner, så att de
 * kan provas i Node (test/bibliotek.test.js).
 *
 * En modell: { id, version, namn, av, licens, datum, hashar: [kontrollsumma], fot: [[E, N]] (SWEREF 99 TM),
 *              kroppar: [kropp i SWEREF 99 TM, som i projektfilen] }
 *
 * Matchningen (beslut 27 november 2026): biblioteket sparar ingenting ur Lantmäteriets byggnadsskikt, inte
 * heller objektidentiteten. Modellen har en kontrollsumma av fotavtrycket på huset som pekades ut med Ersätt.
 *   1. Kontrollsumman stämmer med ett hus i hämtningen: det huset ersätts.
 *   2. Annars överlapp: ett hus ersätts när minst halva modellens fotavtryck och halva husets täcker varandra.
 *      Flera hus under en modell går (ett kvarter som Lantmäteriet delat i flera hus).
 *   3. Ingen träff: modellen visas ändå och markeras för översyn.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Bibliotek = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LICENS = 'CC BY 4.0';
  /** Gränsen för överlappet: andelen av både modellens och husets fotavtryck. */
  const OVERLAPP = 0.5;

  const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
  /** Fotavtrycket i fast form: utan dubbletter och stängande punkt, avrundat till decimeter, moturs, från minsta hörnet. */
  function normFot(pts) {
    let p = (pts || []).filter(q => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1])).map(q => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
    p = p.filter((q, i) => { const r = p[(i + p.length - 1) % p.length]; return p.length < 2 || q[0] !== r[0] || q[1] !== r[1]; });
    if (p.length < 3) return p;
    if (area(p) < 0) p.reverse();
    let k = 0;
    p.forEach((q, i) => { if (q[0] < p[k][0] || (q[0] === p[k][0] && q[1] < p[k][1])) k = i; });
    return p.slice(k).concat(p.slice(0, k));
  }
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  /**
   * Kontrollsumman av ett fotavtryck i SWEREF 99 TM (SHA-256, de första 32 tecknen). Samma hus ger samma summa
   * så länge Lantmäteriet inte ändrar det, men geometrin går inte att räkna tillbaka ur summan.
   */
  async function kontrollsumma(fotTM) {
    const text = 'hk1:' + normFot(fotTM).map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(';');
    const sub = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : (typeof require === 'function' ? require('crypto').webcrypto.subtle : null);
    if (!sub) throw new Error('Webbläsaren saknar SHA-256.');
    return hex(await sub.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 32);
  }

  function inuti(p, x, y) {
    let in_ = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) in_ = !in_;
    }
    return in_;
  }
  const lada = p => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  /**
   * Hur mycket två fotavtryck täcker varandra: { a, b } = andelen av a:s och av b:s yta. Räknas i ett rutnät
   * över det gemensamma området (ungefär 60 × 60 rutor), vilket räcker för gränsen på hälften.
   */
  function overlapp(a, b) {
    const la = lada(a), lb = lada(b), x0 = Math.max(la[0], lb[0]), y0 = Math.max(la[1], lb[1]), x1 = Math.min(la[2], lb[2]), y1 = Math.min(la[3], lb[3]);
    const Aa = Math.abs(area(a)), Ab = Math.abs(area(b));
    if (x1 <= x0 || y1 <= y0 || !(Aa > 0) || !(Ab > 0)) return { a: 0, b: 0 };
    const s = Math.max(0.1, Math.max(x1 - x0, y1 - y0) / 60);
    let n = 0;
    for (let x = x0 + s / 2; x < x1; x += s) for (let y = y0 + s / 2; y < y1; y += s) if (inuti(a, x, y) && inuti(b, x, y)) n++;
    const yta = n * s * s;
    return { a: Math.min(1, yta / Aa), b: Math.min(1, yta / Ab) };
  }

  /**
   * Matchar modellerna mot husen. hus = [{ id, fotTM, hash }] (hash kan saknas). Ger
   * [{ modell, hus: [id], metod: 'summa' | 'overlapp' | null }], en per modell.
   */
  function matcha(modeller, hus) {
    return (modeller || []).map(m => {
      const hashar = new Set(m.hashar || []);
      const avSumma = hus.filter(h => h.hash && hashar.has(h.hash)).map(h => String(h.id));
      if (avSumma.length) return { modell: m, hus: avSumma, metod: 'summa' };
      if (!Array.isArray(m.fot) || m.fot.length < 3) return { modell: m, hus: [], metod: null };
      const lm = lada(m.fot);
      const avYta = hus.filter(h => {
        if (!h.fotTM || h.fotTM.length < 3) return false;
        const lh = lada(h.fotTM);
        if (lh[2] < lm[0] || lh[0] > lm[2] || lh[3] < lm[1] || lh[1] > lm[3]) return false;
        const o = overlapp(m.fot, h.fotTM);
        // halva modellen och halva huset, eller (flera hus under en modell) huset nästan helt under modellen
        return (o.a >= OVERLAPP && o.b >= OVERLAPP) || o.b >= 0.9;
      }).map(h => String(h.id));
      return { modell: m, hus: avYta, metod: avYta.length ? 'overlapp' : null };
    });
  }

  const kopia = o => JSON.parse(JSON.stringify(o));
  /** Kroppens id och länkarna mellan kropparna byts mot nya, samma inom modellen. */
  function nyaId(kroppar, nyttId) {
    const karta = new Map(kroppar.map(k => [k.id, nyttId()]));
    return kroppar.map(k0 => {
      const k = kopia(k0);
      k.id = karta.get(k0.id) || nyttId();
      if (k.primitiv) {
        k.primitiv.lankar = (k.primitiv.lankar || []).filter(l => karta.has(l)).map(l => karta.get(l));
        if (k.primitiv.pa != null) k.primitiv.pa = karta.has(k.primitiv.pa) ? karta.get(k.primitiv.pa) : null;
      }
      return k;
    });
  }
  /**
   * Kropparna för biblioteket ur kropparna i arbetszonen: i SWEREF 99 TM (flytta = Projekt.flyttaVolym, tillTM),
   * utan sådant som bara gäller projektet (förslag, lås, mått, entréer, källan). Ger { kroppar, fot }.
   */
  function forBibliotek(kroppar, { flytta, tillTM, union }) {
    const ut = kroppar.map(v => {
      const k = flytta(v, tillTM);
      ['forslag', 'last', 'lastForm', 'matt', 'entre', 'kalla', 'bibl', 'rad', 'annot', 'huvudbyggnad', 'status'].forEach(f => delete k[f]);
      k.roll = 'omgivning';
      if (k.primitiv) k.primitiv.golvAuto = false;
      return k;
    });
    const ringar = union ? union(ut.map(k => k.fotavtryck).filter(f => f && f.length >= 3)) : ut.map(k => k.fotavtryck);
    const yttre = ringar.filter(r => area(r) > 0).sort((a, b) => area(b) - area(a));
    const fot = (yttre[0] || ringar[0] || []).map(q => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
    return { kroppar: ut, fot };
  }
  /**
   * Modellens kroppar i arbetszonen (flytta = Projekt.flyttaVolym, franTM), som omgivning och befintligt, med
   * markeringen bibl = { id, version, namn, av, licens, datum } och kalla = husen den ersätter (kommaseparerade).
   */
  function iZon(modell, hus, { flytta, franTM, nyttId }) {
    const bibl = { id: modell.id, version: modell.version, namn: modell.namn, av: modell.av || '', licens: modell.licens || LICENS, datum: modell.datum || '' };
    return nyaId(modell.kroppar || [], nyttId).map((k, i) => {
      const v = flytta(k, franTM);
      v.roll = 'omgivning'; v.status = 'befintlig';
      v.bibl = Object.assign({}, bibl);
      v.kalla = i === 0 && hus && hus.length ? hus.map(String).join(',') : null;
      if (!v.namn) v.namn = modell.namn;
      if (v.primitiv) v.primitiv.golvAuto = false;
      return v;
    });
  }
  /** Raden i utskrifternas upplysning: modellnamn, bidragsgivare och licens för modellerna som används. */
  function kallrad(kroppar) {
    const sett = new Map();
    for (const v of kroppar || []) if (v && v.bibl && v.bibl.id && !sett.has(v.bibl.id)) sett.set(v.bibl.id, v.bibl);
    if (!sett.size) return '';
    const delar = [...sett.values()].map(b => `${b.namn}${b.av ? ` (${b.av})` : ''}`);
    return `Omgivning ur Höjdkurvors bibliotek, ${LICENS}: ${delar.join(', ')}.`;
  }
  /** Hämtar modellerna i rutan [E1, N1, E2, N2] (SWEREF 99 TM). Ger { uppsatt, modeller } eller kastar. */
  async function hamta(url, ruta, { tid = 8000 } = {}) {
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ac ? setTimeout(() => ac.abort(), tid) : 0;
    try {
      const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}bbox=${ruta.map(x => Math.round(x)).join(',')}`, { signal: ac ? ac.signal : undefined, headers: { Accept: 'application/json' } });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || !d.ok) throw new Error((d && d.fel) || `Biblioteket svarade ${r.status}.`);
      return { uppsatt: d.uppsatt !== false, modeller: Array.isArray(d.modeller) ? d.modeller : [] };
    } finally { if (t) clearTimeout(t); }
  }
  /** Lägger in en modell (bara med bibliotekets nyckel i den här versionen). Ger { id, version }. */
  async function skicka(url, modell, nyckel) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bibliotek-Nyckel': nyckel || '' }, body: JSON.stringify(modell) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || !d.ok) throw new Error((d && d.fel) || `Biblioteket svarade ${r.status}.`);
    return d;
  }

  return { LICENS, OVERLAPP, normFot, kontrollsumma, overlapp, matcha, forBibliotek, iZon, kallrad, hamta, skicka, inuti };
}));
