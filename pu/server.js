// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * PU-proxyn för Höjdkurvor (0.17.10): fastighetsgränser, byggnader och ortofoto för besökare utan eget
 * konto hos Lantmäteriet, med organisationens systemkonto. Lantmäteriets beslut LM2026/189237 och LM2026/195389; kraven
 * JE–JV står under 0.17.10 i docs/SYNPUNKTER.md. Körs bara på UpCloud-servern i Stockholm
 * (pu.hojdkurvor.se), bakom nginx. Driften står i agrellarkitektur/apps (drift/pu/).
 *
 *   GET /status                     läget: öppen eller stängd, gallringen och cachen (inga data)
 *   GET /v1/fastighet/vid           beteckningen på fastigheten vid en punkt (Hämta från kartan)
 *   GET /v1/fastighet               fastighetsgränserna i utsnittet, högst 4 km² (JM, JN)
 *   GET /v1/byggnad                 byggnadernas fotavtryck utan attribut (JQ, JR)
 *   GET /v1/ortofoto                ortofotot över utsnittet som JPEG (JT)
 *   GET /v1/hojd/<n>_<e>.tif        en ruta ur Markhöjdmodell (öppna data), med Range, för läget utan konto
 *                                   (ägarens besked 21 december). Inget PU-data; inget sparas.
 *   GET /v1/laser/<sökväg>.copc.laz en ruta ur Laserdata skog (öppna data), med Range, på samma sätt
 *   GET /v1/marktacke               marktäcket i utsnittet (öppna data) ur kommunfilen, som cachas som de andra
 *
 * Fastigheter på spärrlistan (sparrlista.js) tas bort ur svaren för fastighet, byggnad och ortofoto, som då har
 * undantag: true.
 *
 * Parametrar: epsg (SWEREF 99-zonen), xmin, ymin, xmax, ymax (utsnittet i zonen), kommuner (koder,
 * kommaseparerade), för fastigheter x, y (en punkt i den valda fastigheten) och för marktäcket vatten
 * (meter utanför utsnittet där vattenytorna också behövs, för strandskyddet).
 */
'use strict';
const http = require('http');
const { las: lasInstallningar } = require('./installningar.js');
const { Terrang, Ortofoto } = require('./moduler.js');
const cache = require('./cache.js');
const urval = require('./urval.js');
const sparrar = require('./sparrar.js');
const sparrlista = require('./sparrlista.js');
const VERSION = require('./package.json').version;

const jpeg = require('jpeg-js');

function skapaServer(inst, deps = {}) {
  globalThis.self = globalThis;
  globalThis.TERRANG_STAC_BAS = inst.stacBas;
  if (inst.dlRot !== 'https://dl1.lantmateriet.se') globalThis.TERRANG_DL_ROT = inst.dlRot;
  const sp = sparrar.skapa(inst, deps.sparrar || {});
  const ortoKo = sparrar.ko(1);
  const vektorKo = sparrar.ko(2);
  const auth = cache.basicAuth(inst.lmAnv, inst.lmLosen);
  const logg = deps.logg || (t => console.log(t));

  const cors = (req, res) => {
    const o = req.headers.origin;
    if (o && inst.ursprung.includes(o)) {
      res.setHeader('Access-Control-Allow-Origin', o);
      res.setHeader('Access-Control-Expose-Headers', 'X-PU-Bild, Content-Range, Content-Length, Accept-Ranges');
    }
    res.setHeader('Vary', 'Origin');
  };
  const svara = (res, status, data, typ = 'application/json; charset=utf-8') => {
    res.statusCode = status;
    res.setHeader('Content-Type', typ);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
  };

  async function filerFor(produkt, koder, ip) {
    const filer = [];
    for (const kod of koder) {
      const k = await cache.kommunfil(inst, produkt, kod, { fetch: deps.fetch, nyHamtning: () => sp.nyKommun(ip) });
      filer.push(...k.filer);
    }
    return filer;
  }

  /**
   * De spärrade fastigheterna vid utsnittet (0.17.12, sparrlista.js): { ytor, dolda (nycklarna), undantag }.
   * Kommunens fastighetsfil behövs också för byggnader och ortofoto, men bara där något är spärrat. Den räknas
   * inte mot besökarens gräns för nya kommunfiler. Går den inte att hämta blir det ett fel, inte ett svar utan spärr.
   */
  async function sparrade(r, epsg) {
    const ytor = [];
    for (const [kod, beteckningar] of sparrlista.forUtsnitt(inst, r, epsg)) {
      const k = await cache.kommunfil(inst, 'fastighet', kod, { fetch: deps.fetch });
      ytor.push(...urval.sparradeYtor(k.filer, r, epsg, beteckningar));
    }
    return { ytor, dolda: new Set(ytor.map(y => y.nyckel)), undantag: urval.berorUtsnitt(ytor, r) };
  }
  /** Säger i svaret att en fastighet i utsnittet inte visas, utan att säga vilken. */
  const medUndantag = (svar, sparr) => (sparr.undantag ? Object.assign(svar, { undantag: true }) : svar);

  /**
   * Markhöjdmodell och Laserdata skog (öppna data, CC BY 4.0) för läget utan konto: skickar vidare en
   * Range-förfrågan mot en ruta på Lantmäteriets nedladdning med systemkontot och strömmar svaret. Bara
   * rutornas adresser (vagen byggs av den som anropar), bara med Range och högst 32 MB per förfrågan.
   * Inget sparas på servern.
   */
  async function oppenRuta(slag, vagen, req, res, ip) {
    const range = String(req.headers.range || '');
    const m = range.match(/^bytes=(\d+)-(\d+)$/);
    if (!m || Number(m[2]) < Number(m[1]) || Number(m[2]) - Number(m[1]) >= 32 * 1048576) throw new urval.Fel(416, 'Bara delar av rutan (Range), högst 32 MB åt gången.');
    sp.raknaOppna(slag, ip, Number(m[2]) - Number(m[1]) + 1);
    const r = await (deps.fetch || fetch)(inst.dlRot + vagen, { headers: { Authorization: auth, Range: range }, signal: AbortSignal.timeout(120000) });
    if (r.status === 401 || r.status === 403) throw new urval.Fel(502, 'Lantmäteriet nekade systemkontot ' + (slag === 'laser' ? 'laserdatan.' : 'höjddatan.'));
    if (r.status === 404) throw new urval.Fel(404, slag === 'laser' ? 'Laserrutan finns inte.' : 'Rutan finns inte (troligen hav).');
    if (r.status !== 206 && r.status !== 200) throw new urval.Fel(502, `Lantmäteriet svarade ${r.status}.`);
    res.statusCode = r.status;
    for (const h of ['content-range', 'content-length', 'content-type', 'accept-ranges', 'etag', 'last-modified'])
      if (r.headers.get(h)) res.setHeader(h, r.headers.get(h));
    res.setHeader('Cache-Control', 'no-store');
    const { Readable } = require('stream');
    const { pipeline } = require('stream/promises');
    await pipeline(Readable.fromWeb(r.body), res);
    return r.status;
  }
  /** Lantmäteriets sökväg för en höjdruta. Kastar 404 utanför Sverige. */
  function hojdVag(n, e) {
    if (+n < 610 || +n > 770 || +e < 15 || +e > 95) throw new urval.Fel(404, 'Rutan finns inte.');
    return `/hojd/data/grid/mhm/${Math.floor(+n / 10)}_${Math.floor(+e / 10)}/m${n}_${e}.tif`;
  }

  const vagar = {
    async '/status'() {
      return { tjanst: 'Höjdkurvor PU-proxy', version: VERSION, oppen: inst.oppen, fastighetBuffert: inst.fastighetBuffert,
        maxYtaKm2: inst.maxYta / 1e6, sparrlista: sparrlista.lage(inst), cache: await cache.status(inst) };
    },

    async '/v1/fastighet/vid'(q, ip) {
      const epsg = Number(q.epsg), x = Number(q.x), y = Number(q.y);
      const r = { xmin: x - 2, xmax: x + 2, ymin: y - 2, ymax: y + 2 };
      urval.utsnitt({ epsg, ...r }, inst.maxYta);
      const koder = urval.kommuner(q, 1);
      sp.rakna(ip, 0);
      return vektorKo(async () => {
        const sparr = await sparrade(r, epsg);
        return { fastigheter: urval.fastighetVid(urval.fastighetsObjekt(await filerFor('fastighet', koder, ip), r, epsg, 1), x, y, sparr.dolda) };
      });
    },

    async '/v1/fastighet'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      const koder = urval.kommuner(q, inst.maxKommuner);
      const b = inst.fastighetBuffert;
      const punkt = q.x != null && q.y != null && q.x !== '' ? [Number(q.x), Number(q.y)] : null;
      if (b > 0 && !(punkt && punkt.every(Number.isFinite))) throw new urval.Fel(400, 'Välj en fastighet.');
      sp.rakna(ip, tmYta);
      return vektorKo(async () => {
        const sparr = await sparrade(r, epsg);
        return medUndantag(urval.fastighetUrval(urval.fastighetsObjekt(await filerFor('fastighet', koder, ip), r, epsg, b + 1), r, punkt, b, sparr.dolda), sparr);
      });
    },

    async '/v1/byggnad'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      const koder = urval.kommuner(q, inst.maxKommuner);
      sp.rakna(ip, tmYta);
      return vektorKo(async () => {
        const sparr = await sparrade(r, epsg);
        return medUndantag({ byggnader: urval.byggnadUrval(await filerFor('byggnad', koder, ip), r, epsg, sparr.ytor) }, sparr);
      });
    },

    async '/v1/marktacke'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      const koder = urval.kommuner(q, inst.maxKommuner);
      const vatten = Math.min(500, Math.max(0, Number(q.vatten) || 0));
      sp.rakna(ip, tmYta);
      return vektorKo(async () => urval.marktackeUrval(await filerFor('marktacke', koder, ip), r, epsg, vatten));
    },

    async '/v1/ortofoto'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      sp.rakna(ip, tmYta);
      return ortoKo(async () => {
        const sparr = await vektorKo(() => sparrade(r, epsg));
        const tm = globalThis.Kommunfil.tmRuta(r, epsg, 2);
        const items = await (deps.sok || Ortofoto.sok)(tm);
        const v = Ortofoto.valj(items, tm);
        if (!v) throw new urval.Fel(404, 'Inget ortofoto i färg täcker området.');
        // systemkontot skickas bara till Lantmäteriets egen nedladdning
        v.valda = v.valda.filter(it => String(it.href).startsWith('https://dl1.lantmateriet.se/'));
        const onskad = Number(q.s);
        const s = Math.max(Ortofoto.upplosning(r, v.upplosning), Number.isFinite(onskad) && onskad > 0 && onskad <= 8 ? onskad : 0);
        const mal = Ortofoto.rutnat(r, s);
        const bild = await Ortofoto.las(v.valda, mal, epsg, auth, { oppna: deps.oppna });
        if (!bild.tackt) throw new urval.Fel(404, 'Ortofotot gick inte att läsa för området.');
        urval.maskera(bild, mal, sparr.ytor);
        const jpg = jpeg.encode({ data: bild.rgba, width: bild.W, height: bild.H }, 88).data;
        return { bild: jpg, info: medUndantag({ W: bild.W, H: bild.H, s, x0: mal.x0, y1: mal.y1, tackt: Math.round(bild.tackt * 1000) / 1000,
          ar: v.ar, datum: v.datum, spektral: v.spektral, upplosning: v.upplosning, kalla: Ortofoto.kallText(v) }, sparr) };
      });
    },
  };

  return http.createServer(async (req, res) => {
    const start = Date.now();
    let status = 500;
    const url = new URL(req.url, 'http://pu');
    try {
      cors(req, res);
      if (req.method === 'OPTIONS') {
        if (req.headers.origin && inst.ursprung.includes(req.headers.origin)) {
          res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'X-PU-Prov, Range');
          res.setHeader('Access-Control-Max-Age', '600');
          status = 204;
        } else status = 403;
        res.statusCode = status; res.end(); return;
      }
      const hojd = url.pathname.match(/^\/v1\/hojd\/(\d{3})_(\d{2})\.tif$/);
      // bara bokstäver, siffror, _ och - mellan snedstrecken: ingen väg ut ur /hojd/data/
      const laser = url.pathname.match(/^\/v1\/laser\/((?:[a-z0-9_-]+\/){1,5}[a-z0-9_-]+\.copc\.laz)$/i);
      const vag = vagar[url.pathname];
      if (req.method !== 'GET' || !(vag || hojd || laser)) { status = 404; svara(res, 404, { fel: 'Finns inte.' }); return; }
      if (url.pathname !== '/status') sp.huvuden(req.headers);
      const ip = inst.bakomNginx ? (req.headers['x-real-ip'] || req.socket.remoteAddress) : req.socket.remoteAddress;
      if (hojd) { status = await oppenRuta('hojd', hojdVag(hojd[1], hojd[2]), req, res, ip); return; }
      if (laser) { status = await oppenRuta('laser', '/hojd/data/' + laser[1], req, res, ip); return; }
      const svar = await vag(Object.fromEntries(url.searchParams), ip);
      status = 200;
      if (svar && svar.bild) {
        res.setHeader('X-PU-Bild', encodeURIComponent(JSON.stringify(svar.info)));
        svara(res, 200, Buffer.from(svar.bild), 'image/jpeg');
      } else svara(res, 200, svar);
    } catch (e) {
      status = e.status || 500;
      if (status >= 500 && !e.status) logg(`fel: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
      if (!res.headersSent) svara(res, status, { fel: e.status ? e.message : 'Något gick fel i proxyn.' });
      else res.end();
    } finally {
      // inga koordinater, inga data och ingen IP-adress i loggen; rutornas namn är koordinater
      logg(`${req.method} ${url.pathname.replace(/^(\/v1\/(?:hojd|laser)\/).*$/, '$1')} ${status} ${Date.now() - start} ms`);
    }
  });
}

if (require.main === module) {
  const inst = lasInstallningar();
  if (!inst.lmAnv || !inst.lmLosen) console.warn('Systemkontot saknas (LM_ANV, LM_LOSEN i hemligt.env). Inga hämtningar går.');
  if (!inst.oppen && !inst.provnyckel) console.warn('Proxyn är stängd och saknar provnyckel: den svarar inte på några hämtningar.');
  skapaServer(inst).listen(inst.port, inst.vard, () => console.log(`PU-proxyn ${VERSION} lyssnar på ${inst.vard}:${inst.port} (${inst.oppen ? 'öppen' : 'stängd'}, fastighetsgränser: ${inst.fastighetBuffert > 0 ? `vald fastighet + ${inst.fastighetBuffert} m` : 'hela utsnittet'})`));
}

module.exports = { skapaServer };
