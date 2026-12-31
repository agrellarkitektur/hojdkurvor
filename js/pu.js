// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Läget utan konto (0.17.10): fastighetsgränser, byggnader, ortofoto, höjddata, laserdata och marktäcke genom PU-proxyn
 * på pu.hojdkurvor.se (UpCloud i Stockholm), med organisationens systemkonto. Lantmäteriets beslut
 * LM2026/189237 och LM2026/195389; kraven JE–JV under 0.17.10 i docs/SYNPUNKTER.md, proxyn i pu/.
 *
 * Av tills vidare: läget används bara när config.js har puProxy och antingen puOppen är satt (först
 * när JV är klar) eller webbläsaren har provnyckeln (öppna sidan en gång med ?puprov=…, se
 * pu-drift hemligheter i agrellarkitektur/apps). Proxyn själv är också stängd utan provnyckeln.
 *
 * Resultaten har samma form som Fastighet.hamta, Byggnad.hamta och Ortofoto.las, så att resten av
 * appen inte behöver veta varifrån de kom. Proxyn har redan tagit bort attributen (JN, JQ).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Pu = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const G = () => (typeof self !== 'undefined' ? self : globalThis);
  const KONF = () => G().TERRANG_KONFIG || {};
  const PROV = 'hk-pu-prov';

  function lagring() { try { return G().localStorage || null; } catch (e) { return null; } }

  /** Proxyns adress utan avslutande snedstreck, eller ''. Tester sätter TERRANG_PU. */
  function adress() { return String(G().TERRANG_PU || KONF().puProxy || '').replace(/\/+$/, ''); }

  /** Provnyckeln i den här webbläsaren (sparas med ?puprov=…, tas bort med ?puprov=bort). */
  function provnyckel() { const l = lagring(); try { return (l && l.getItem(PROV)) || ''; } catch (e) { return ''; } }

  /** Läser ?puprov= ur adressen, sparar den och tar bort den ur adressfältet. */
  function lasProvnyckel(loc = G().location, hist = G().history) {
    try {
      const u = new URL(loc.href);
      const v = u.searchParams.get('puprov');
      if (v == null) return false;
      const l = lagring();
      if (l) { if (v === '' || v === 'bort') l.removeItem(PROV); else l.setItem(PROV, v); }
      u.searchParams.delete('puprov');
      if (hist && hist.replaceState) hist.replaceState(hist.state, '', u.pathname + u.search + u.hash);
      return true;
    } catch (e) { return false; }
  }

  /** Används läget utan konto i den här webbläsaren? */
  function aktiv() { return !!adress() && (!!KONF().puOppen || !!provnyckel()); }

  /** Huvudena till proxyn; används i stället för inloggningen (Terrang.huvud). */
  function huvud() { const p = provnyckel(); return p ? { 'X-PU-Prov': p } : {}; }

  async function fraga(vag, q, opt = {}) {
    const url = `${adress()}${vag}?${new URLSearchParams(q)}`;
    let r;
    try { r = await (opt.fetch || fetch)(url, { headers: huvud(), cache: 'no-store' }); } catch (e) {
      throw new Error('Kunde inte nå Höjdkurvors server för kartdata (pu.hojdkurvor.se).');
    }
    if (!r.ok) {
      let text = null;
      try { text = (await r.json()).fel; } catch (e) { /* ingen text */ }
      throw Object.assign(new Error(text || `Höjdkurvors server för kartdata svarade ${r.status}.`), { status: r.status });
    }
    return r;
  }
  const utsnittQ = (r, epsg, kommuner) => ({ epsg, xmin: r.xmin, ymin: r.ymin, xmax: r.xmax, ymax: r.ymax, kommuner: kommuner.join(',') });

  /** Höjdrutans adress genom proxyn (Terrang.lasHojder, opts.urlFor). */
  function hojdUrl(ruta) { return `${adress()}/v1/hojd/${ruta.id}.tif`; }

  /** Laserrutans adress genom proxyn (Laser.lasRutvis, urlFor). ruta.href ur Lantmäteriets katalog. */
  function laserUrl(ruta) {
    const m = String(ruta.href).match(/^https:\/\/dl1\.lantmateriet\.se\/hojd\/data\/(.+\.copc\.laz)$/i);
    if (!m) throw new Error('Laserrutan har en adress som Höjdkurvors server inte känner till.');
    return `${adress()}/v1/laser/${m[1]}`;
  }

  /** Marktäcket i utsnittet, i samma form som Marktacke.hamtaUtsnitt. */
  async function marktacke({ utsnitt, epsg, kommuner, vattenMarginal }, opt = {}) {
    return (await fraga('/v1/marktacke', Object.assign(utsnittQ(utsnitt, epsg, kommuner), { vatten: vattenMarginal || 0 }), opt)).json();
  }

  // ------------------------------------------------------------------
  // Fastighetsindelning (JM, JN, JO)
  // ------------------------------------------------------------------
  // Serverns spärrlista (0.17.12): en fastighet i utsnittet visas inte, och svaret säger undantag: true. Då säger
  // också märkningen det, så att den som ritar vet att hus och beteckningar kan saknas. Nollställs av Skapa.
  let undantag = false;
  const UNDANTAG = 'Uppgifter om minst en fastighet i utsnittet visas inte: beteckning, byggnader och ortofoto saknas där.';
  const notera = j => { if (j && j.undantag) undantag = true; return j; };
  const nollstall = () => { undantag = false; };
  const harUndantag = () => undantag;

  /**
   * Fastighetsgränserna i utsnittet (beslut LM2026/195389). punkten [x, y] i zonen används bara när serverns
   * buffert är över 0: då gäller den fastigheten med bufferten runt om (urval i svaret).
   * Returnerar samma form som Fastighet.hamta, utan listan över fastigheter (JO), och urval.
   */
  async function fastigheter({ utsnitt, epsg, kommuner, punkt }, opt = {}) {
    const q = utsnittQ(utsnitt, epsg, kommuner);
    if (punkt) { q.x = punkt[0]; q.y = punkt[1]; }
    const j = notera(await (await fraga('/v1/fastighet', q, opt)).json());
    return {
      ytor: j.ytor.map(y => ({ beteckning: y.beteckning, etikett: y.etikett, typ: 'fastighetsområde', omrade: 1, osaker: false,
        kommun: y.kommun, ringar: y.ringar, ankare: y.ankare, yta: y.yta, ref: `${y.kommun}|${y.beteckning}`, vald: !!y.vald })),
      granser: j.granser.map(g => ({ typ: g.typ || 'fastighetsgräns', osakerhet: g.osakerhet == null ? null : g.osakerhet, metod: null, pts: g.pts })),
      punkter: j.punkter.map(p => ({ x: p.x, y: p.y, typ: 'gränspunkt', markering: null, etikett: null, osakerhet: null })),
      fastigheter: [],
      urval: j.urval,
    };
  }

  /** Fastigheterna vid punkten: [{beteckning, kommun}] (Hämta från kartan). */
  async function fastighetVid({ x, y, epsg, kommun }, opt = {}) {
    const j = await (await fraga('/v1/fastighet/vid', { epsg, x, y, kommun }, opt)).json();
    return j.fastigheter;
  }

  // ------------------------------------------------------------------
  // Byggnad (JQ, JR)
  // ------------------------------------------------------------------
  function tyngdpunkt(p) {
    const [ox, oy] = p[0];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < p.length; i++) {
      const x0 = p[i][0] - ox, y0 = p[i][1] - oy, x1 = p[(i + 1) % p.length][0] - ox, y1 = p[(i + 1) % p.length][1] - oy, k = x0 * y1 - x1 * y0;
      a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
    }
    if (Math.abs(a) < 1e-9) return [ox, oy];
    return [ox + cx / (3 * a), oy + cy / (3 * a)];
  }
  function area(p) {
    let a = 0;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
    return Math.abs(a / 2);
  }
  /**
   * Nyckeln för ett hus utan objektidentitet (JQ): tyngdpunkten på decimetern. Räknas ur geometrin i
   * webbläsaren och används bara för valen per hus i besökarens eget projekt (dolt, takform, modell).
   */
  function husId(fotavtryck) {
    const [x, y] = tyngdpunkt(fotavtryck);
    return `g:${Math.round(x * 10)}:${Math.round(y * 10)}`;
  }

  /** Byggnaderna som berör utsnittet, i samma form som Byggnad.hamta men utan attribut. */
  async function byggnader({ utsnitt, epsg, kommuner }, opt = {}) {
    const j = notera(await (await fraga('/v1/byggnad', utsnittQ(utsnitt, epsg, kommuner), opt)).json());
    return j.byggnader.map(b => ({
      id: husId(b.fotavtryck), typ: 'Byggnad', andamal: [], husnummer: null, namn: null, huvud: false,
      hal: b.hal || [], fotavtryck: b.fotavtryck, yta: area(b.fotavtryck), hojd: null, mark: null, utanAttribut: true,
    }));
  }

  // ------------------------------------------------------------------
  // Ortofoto (JT)
  // ------------------------------------------------------------------
  /** Avkodar JPEG-bilden till RGBA (webbläsaren). Tester skickar in en egen avkodare. */
  async function avkoda(blob) {
    const bmp = await createImageBitmap(blob);
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    const cx = c.getContext('2d');
    cx.drawImage(bmp, 0, 0);
    return { rgba: cx.getImageData(0, 0, bmp.width, bmp.height).data, W: bmp.width, H: bmp.height };
  }

  /**
   * Ortofotot över utsnittet. Returnerar { b: som Ortofoto.las (rgba, W, H, tackt, rutor), v: valet
   * (ar, datum, spektral, upplosning), s, mal: {x0, y1, s, W, H} }.
   */
  async function ortofoto({ utsnitt, epsg }, opt = {}) {
    const q = { epsg, xmin: utsnitt.xmin, ymin: utsnitt.ymin, xmax: utsnitt.xmax, ymax: utsnitt.ymax };
    const r = await fraga('/v1/ortofoto', q, opt);
    const info = notera(JSON.parse(decodeURIComponent(r.headers.get('X-PU-Bild') || '%7B%7D')));
    const bild = await (opt.avkoda || avkoda)(await r.blob());
    return {
      b: { rgba: bild.rgba, W: bild.W, H: bild.H, tackt: info.tackt, rutor: [] },
      v: { ar: info.ar, datum: info.datum, spektral: info.spektral, upplosning: info.upplosning },
      s: info.s, mal: { x0: info.x0, y1: info.y1, s: info.s, W: info.W, H: info.H }, jpeg: opt.behallJpeg ? bild : null,
    };
  }

  // ------------------------------------------------------------------
  // Upplysningen (JI, JJ)
  // ------------------------------------------------------------------
  const PRODUKT = {
    fastighet: 'Fastighetsindelning Nedladdning, vektor',
    byggnad: 'Byggnad Nedladdning, vektor',
    ortofoto: 'Ortofoto Nedladdning',
  };
  /**
   * Märkningen för filer med uppgifter ur produkterna (JI): produktnamn, © Lantmäteriet, bearbetat,
   * CC BY 4.0 och att uppgifterna bara får användas för det egna ritarbetet.
   */
  function markning(produkter) {
    const p = Object.keys(PRODUKT).filter(k => produkter.includes(k));
    if (!p.length) return '';
    const anv = 'Uppgifterna får bara användas för det egna ritarbetet.';
    return `${p.map(k => PRODUKT[k]).join(', ')}. © Lantmäteriet. Bearbetat av Höjdkurvor. Licens: CC BY 4.0. ${anv}${undantag ? ' ' + UNDANTAG : ''}`;
  }

  /** Lägger text som kommentar (COM) direkt efter början av en JPEG-fil. Returnerar en ny ArrayBuffer. */
  function jpegKommentar(jpg, text) {
    const in8 = new Uint8Array(jpg);
    if (in8[0] !== 0xFF || in8[1] !== 0xD8) return jpg;
    const t = new TextEncoder().encode(String(text)).slice(0, 65000);
    const ut = new Uint8Array(in8.length + 4 + t.length);
    ut.set(in8.subarray(0, 2), 0);
    ut.set([0xFF, 0xFE, (t.length + 2) >> 8, (t.length + 2) & 0xFF], 2);
    ut.set(t, 6);
    ut.set(in8.subarray(2), 6 + t.length);
    return ut.buffer;
  }

  let crcTabell = null;
  function crc32(u8) {
    if (!crcTabell) {
      crcTabell = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcTabell[n] = c >>> 0; }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = crcTabell[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /** Lägger text (UTF-8, iTXt) efter IHDR i en PNG-fil. Returnerar en ny ArrayBuffer. */
  function pngText(png, nyckel, text) {
    const in8 = new Uint8Array(png);
    if (in8[1] !== 0x50 || in8[2] !== 0x4E || in8[3] !== 0x47) return png;
    const enc = new TextEncoder();
    const data = new Uint8Array([...enc.encode(nyckel), 0, 0, 0, 0, 0, ...enc.encode(String(text))]);
    const bit = new Uint8Array(12 + data.length), dv = new DataView(bit.buffer);
    dv.setUint32(0, data.length);
    bit.set(enc.encode('iTXt'), 4); bit.set(data, 8);
    dv.setUint32(8 + data.length, crc32(bit.subarray(4, 8 + data.length)));
    const efterIhdr = 8 + 12 + new DataView(in8.buffer, in8.byteOffset).getUint32(8);
    const ut = new Uint8Array(in8.length + bit.length);
    ut.set(in8.subarray(0, efterIhdr), 0); ut.set(bit, efterIhdr); ut.set(in8.subarray(efterIhdr), efterIhdr + bit.length);
    return ut.buffer;
  }

  /** Texterna om läget utan konto (data-pu) syns bara när läget är öppet i webbläsaren, och de som kräver konto (data-utan-pu) bara annars. */
  function visaTexter(dok) {
    if (!aktiv()) return;
    dok.querySelectorAll('[data-pu]').forEach(el => { el.hidden = false; });
    // det som bara stämmer när ett eget konto krävs (0.17.11)
    dok.querySelectorAll('[data-utan-pu]').forEach(el => { el.hidden = true; });
    // inloggningen blir ett tillval: hopfälld med en egen rubrik
    dok.querySelectorAll('details[data-pu-tillval]').forEach(el => { el.open = false; });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => visaTexter(document)); else visaTexter(document);
  }

  return { visaTexter, jpegKommentar, pngText, adress, provnyckel, lasProvnyckel, aktiv, huvud, hojdUrl, laserUrl, marktacke, fastigheter, fastighetVid, byggnader, husId, ortofoto, markning, nollstall, harUndantag, UNDANTAG, PRODUKT };
}));
