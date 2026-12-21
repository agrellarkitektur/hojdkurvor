// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * PU-proxyn för Höjdkurvor (0.17.10): fastighetsgränser, byggnader och ortofoto för besökare utan eget
 * konto hos Lantmäteriet, med organisationens systemkonto. Lantmäteriets beslut LM2026/189237; kraven
 * JE–JV står under 0.17.10 i docs/SYNPUNKTER.md. Körs bara på UpCloud-servern i Stockholm
 * (pu.hojdkurvor.se), bakom nginx. Driften står i agrellarkitektur/apps (drift/pu/).
 *
 *   GET /status                     läget: öppen eller stängd, gallringen och cachen (inga data)
 *   GET /v1/fastighet/vid           beteckningen på fastigheten vid en punkt (Hämta från kartan)
 *   GET /v1/fastighet               fastighetsgränserna för den valda fastigheten + 100 m (JM, JN)
 *   GET /v1/byggnad                 byggnadernas fotavtryck utan attribut (JQ, JR)
 *   GET /v1/ortofoto                ortofotot över utsnittet som JPEG (JT)
 *
 * Parametrar: epsg (SWEREF 99-zonen), xmin, ymin, xmax, ymax (utsnittet i zonen), kommuner (koder,
 * kommaseparerade), och för fastigheter x, y (en punkt i den valda fastigheten).
 */
'use strict';
const http = require('http');
const { las: lasInstallningar } = require('./installningar.js');
const { Terrang, Ortofoto } = require('./moduler.js');
const cache = require('./cache.js');
const urval = require('./urval.js');
const sparrar = require('./sparrar.js');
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
      res.setHeader('Access-Control-Expose-Headers', 'X-PU-Bild');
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

  const vagar = {
    async '/status'() {
      return { tjanst: 'Höjdkurvor PU-proxy', version: VERSION, oppen: inst.oppen, fastighetBuffert: inst.fastighetBuffert,
        maxYtaKm2: inst.maxYta / 1e6, cache: await cache.status(inst) };
    },

    async '/v1/fastighet/vid'(q, ip) {
      const epsg = Number(q.epsg), x = Number(q.x), y = Number(q.y);
      const r = { xmin: x - 2, xmax: x + 2, ymin: y - 2, ymax: y + 2 };
      urval.utsnitt({ epsg, ...r }, inst.maxYta);
      const koder = urval.kommuner(q, 1);
      sp.rakna(ip, 0);
      return vektorKo(async () => ({ fastigheter: urval.fastighetVid(urval.fastighetsObjekt(await filerFor('fastighet', koder, ip), r, epsg, 1), x, y) }));
    },

    async '/v1/fastighet'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      const koder = urval.kommuner(q, inst.maxKommuner);
      const b = inst.fastighetBuffert;
      const punkt = q.x != null && q.y != null && q.x !== '' ? [Number(q.x), Number(q.y)] : null;
      if (b > 0 && !(punkt && punkt.every(Number.isFinite))) throw new urval.Fel(400, 'Välj en fastighet.');
      sp.rakna(ip, tmYta);
      return vektorKo(async () => urval.fastighetUrval(urval.fastighetsObjekt(await filerFor('fastighet', koder, ip), r, epsg, b + 1), r, punkt, b));
    },

    async '/v1/byggnad'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      const koder = urval.kommuner(q, inst.maxKommuner);
      sp.rakna(ip, tmYta);
      return vektorKo(async () => ({ byggnader: urval.byggnadUrval(await filerFor('byggnad', koder, ip), r, epsg) }));
    },

    async '/v1/ortofoto'(q, ip) {
      const { r, epsg, tmYta } = urval.utsnitt(q, inst.maxYta);
      sp.rakna(ip, tmYta);
      return ortoKo(async () => {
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
        const jpg = jpeg.encode({ data: bild.rgba, width: bild.W, height: bild.H }, 88).data;
        return { bild: jpg, info: { W: bild.W, H: bild.H, s, x0: mal.x0, y1: mal.y1, tackt: Math.round(bild.tackt * 1000) / 1000,
          ar: v.ar, datum: v.datum, spektral: v.spektral, upplosning: v.upplosning, kalla: Ortofoto.kallText(v) } };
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
          res.setHeader('Access-Control-Allow-Headers', 'X-PU-Prov');
          res.setHeader('Access-Control-Max-Age', '600');
          status = 204;
        } else status = 403;
        res.statusCode = status; res.end(); return;
      }
      const vag = vagar[url.pathname];
      if (req.method !== 'GET' || !vag) { status = 404; svara(res, 404, { fel: 'Finns inte.' }); return; }
      if (url.pathname !== '/status') sp.huvuden(req.headers);
      const ip = inst.bakomNginx ? (req.headers['x-real-ip'] || req.socket.remoteAddress) : req.socket.remoteAddress;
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
      // inga koordinater, inga data och ingen IP-adress i loggen
      logg(`${req.method} ${url.pathname} ${status} ${Date.now() - start} ms`);
    }
  });
}

if (require.main === module) {
  const inst = lasInstallningar();
  if (!inst.lmAnv || !inst.lmLosen) console.warn('Systemkontot saknas (LM_ANV, LM_LOSEN i hemligt.env). Inga hämtningar går.');
  if (!inst.oppen && !inst.provnyckel) console.warn('Proxyn är stängd och saknar provnyckel: den svarar inte på några hämtningar.');
  skapaServer(inst).listen(inst.port, inst.vard, () => console.log(`PU-proxyn ${VERSION} lyssnar på ${inst.vard}:${inst.port} (${inst.oppen ? 'öppen' : 'stängd'}, fastigheter + ${inst.fastighetBuffert} m)`));
}

module.exports = { skapaServer };
