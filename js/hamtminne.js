// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Hämtminnet (0.14.3, AY): det som hämtats från Lantmäteriet och de andra tjänsterna under
 * Skapa sparas i minnet, så att nästa Skapa för samma område inte hämtar allt igen. Det gäller
 * höjddata, laserdata, ortofoto, byggnader, vägar, skydd och allt annat som går via fetch,
 * också geotiff-bibliotekets bitvisa läsningar (Range).
 *
 * Minnet hör till ett område (nyckeln: utsnittet och zonen). Byts området töms det. Det finns
 * bara i fliken och försvinner när sidan laddas om. Högst TAK byte; därutöver hämtas det som
 * vanligt utan att sparas.
 *
 *   Hamtminne.borja(omrade, { signal })  töm om området är ett annat, och lägg minnet framför fetch;
 *                            signal (0.16.8) avbryter alla anrop under körningen
 *   Hamtminne.sluta()        ta bort det från fetch (minnet ligger kvar)
 *   Hamtminne.tom()          töm
 *   Hamtminne.stat()         { traffar, hamtade, byte, poster, varaktiga } för den senaste körningen
 *
 * Sedan 0.16.8 sparas svaren från OpenStreetMap och myndigheternas karttjänster också i IndexedDB
 * (databasen hojdkurvor-hamtat) i 30 dagar, så att de finns kvar efter omladdning.
 */
(function (rot) {
  const TAK = 900 * 1024 * 1024;
  let omradet = null, poster = new Map(), byte = 0, original = null, forut = null, traffar = 0, hamtade = 0;

  function headerVarde(h, namn) {
    if (!h) return '';
    if (typeof h.get === 'function') return h.get(namn) || '';
    for (const k of Object.keys(h)) if (k.toLowerCase() === namn) return String(h[k]);
    return '';
  }
  /** Nyckeln för ett anrop, eller null om det inte ska sparas. */
  function nyckel(input, opt) {
    const url = typeof input === 'string' ? input : (input && typeof input.href === 'string' ? input.href : null);
    if (!url || !/^https?:|^\/|^[a-z0-9_.-]+\.php/i.test(url)) return null;
    opt = opt || {};
    const metod = (opt.method || 'GET').toUpperCase();
    if (metod !== 'GET' && metod !== 'POST') return null;
    let kropp = '';
    if (opt.body != null) {
      if (typeof opt.body === 'string') kropp = opt.body;
      else if (typeof URLSearchParams !== 'undefined' && opt.body instanceof URLSearchParams) kropp = opt.body.toString();
      else return null;
    }
    return [metod, url, headerVarde(opt.headers, 'range'), kropp].join('\u0001');
  }
  function svar(p) {
    return new Response(p.data.slice(0), { status: p.status, statusText: p.statusText, headers: p.headers });
  }
  /** Avbryt (0.16.8): en AbortSignal för hela körningen; ett avbrott stoppar också anrop som redan väntar. */
  let stopp = null;
  const avbrottsFel = () => { const e = new Error('Avbrutet.'); e.name = 'AbortError'; e.avbrutet = true; return e; };
  function medStopp(p) {
    if (!stopp) return p;
    if (stopp.aborted) return Promise.reject(avbrottsFel());
    return new Promise((ok, fel) => {
      const av = () => fel(avbrottsFel());
      stopp.addEventListener('abort', av, { once: true });
      p.then(v => { stopp && stopp.removeEventListener('abort', av); ok(v); }, e => { stopp && stopp.removeEventListener('abort', av); fel(e); });
    });
  }
  // ------------------------------------------------------------------
  // Det varaktiga minnet (0.16.8, EÄ): svaren från OpenStreetMap (vägar, vatten, skyddad natur) och
  // myndigheternas karttjänster (skydd, lämningar, översvämning) sparas också i IndexedDB i VARAKTIG_DAGAR
  // dagar. De ändras sällan, tjänsterna är långsamma och ibland nere, och samma utsnitt efter omladdning ska
  // inte behöva vänta på dem igen. Höjd- och laserdata är för stora och sparas bara i fliken som förut.
  // ------------------------------------------------------------------
  const VARAKTIG = /\/api\/interpreter|naturvardsverket\.se|pub\.raa\.se|gis-tjanster\.mcf\.se|geodata\.php|nvdb\.php/i;
  const VARAKTIG_DAGAR = 30, VARAKTIG_MAX = 30 * 1024 * 1024;
  const varaktig = url => { const re = rot.TERRANG_VARAKTIG || VARAKTIG; return !!url && re.test(url); };
  let dbLofte = null, varaktigaTraffar = 0;
  function db() {
    if (dbLofte) return dbLofte;
    dbLofte = new Promise(ok => {
      try {
        if (typeof indexedDB === 'undefined') { ok(null); return; }
        const r = indexedDB.open('hojdkurvor-hamtat', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('svar'); };
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ok(null);
        r.onblocked = () => ok(null);
      } catch (e) { ok(null); }
    });
    return dbLofte;
  }
  async function lasVaraktig(k) {
    const d = await db();
    if (!d) return null;
    return new Promise(ok => {
      try {
        const q = d.transaction('svar', 'readonly').objectStore('svar').get(k);
        q.onsuccess = () => { const v = q.result; ok(v && Date.now() - v.tid < VARAKTIG_DAGAR * 864e5 ? v : null); };
        q.onerror = () => ok(null);
      } catch (e) { ok(null); }
    });
  }
  async function sparaVaraktig(k, p) {
    if (p.data.byteLength > VARAKTIG_MAX) return;
    const d = await db();
    if (!d) return;
    try { d.transaction('svar', 'readwrite').objectStore('svar').put(Object.assign({ tid: Date.now() }, p), k); } catch (e) { /* inte sparat */ }
  }

  async function hamta(input, opt) {
    if (stopp && stopp.aborted) throw avbrottsFel();
    const k = nyckel(input, opt);
    if (!k) return medStopp(original(input, opt));
    const p = poster.get(k);
    if (p) { traffar++; return svar(p); }
    const url = k.split('\u0001')[1];
    if (varaktig(url)) {
      const v = await lasVaraktig(k);
      if (v) {
        const q = { data: v.data, status: v.status, statusText: v.statusText, headers: v.headers };
        if (byte + q.data.byteLength <= TAK) { poster.set(k, q); byte += q.data.byteLength; }
        traffar++; varaktigaTraffar++;
        return svar(q);
      }
    }
    const r = await medStopp(original(input, opt));
    hamtade++;
    if (!(r.status === 200 || r.status === 206)) return r;
    const kopia = r.clone();
    try {
      const data = await kopia.arrayBuffer();
      const headers = [];
      r.headers.forEach((v, n) => headers.push([n, v]));
      const q = { data, status: r.status, statusText: r.statusText, headers };
      if (byte + data.byteLength <= TAK) { poster.set(k, q); byte += data.byteLength; }
      if (varaktig(url)) sparaVaraktig(k, q);
    } catch (e) { /* sparas inte; svaret går ändå fram */ }
    return r;
  }

  const Hamtminne = {
    TAK,
    nyckel,
    borja(omrade, { signal = null } = {}) {
      stopp = signal;
      const o = JSON.stringify(omrade);
      if (o !== omradet) { Hamtminne.tom(); omradet = o; }
      traffar = 0; hamtade = 0; varaktigaTraffar = 0;
      if (!original && typeof rot.fetch === 'function') {
        forut = rot.fetch;
        original = rot.fetch.bind(rot);
        rot.fetch = hamta;
      }
    },
    sluta() {
      stopp = null;
      if (original) { rot.fetch = forut; original = null; forut = null; }
    },
    tom() { poster = new Map(); byte = 0; omradet = null; },
    /** Samma område som minnet hör till? */
    galler(omrade) { return omradet !== null && JSON.stringify(omrade) === omradet && poster.size > 0; },
    stat() { return { traffar, hamtade, byte, poster: poster.size, varaktiga: varaktigaTraffar }; },
    /** Töm det varaktiga minnet (0.16.8). */
    async tomVaraktig() { const d = await db(); if (d) try { d.transaction('svar', 'readwrite').objectStore('svar').clear(); } catch (e) { /* inget */ } },
    varaktig,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Hamtminne;
  else rot.Hamtminne = Hamtminne;
})(typeof window !== 'undefined' ? window : globalThis);
