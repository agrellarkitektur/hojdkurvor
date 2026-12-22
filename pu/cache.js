// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Kommunfilerna på disken hos UpCloud (ägarens besked 5, JE, JF, JG).
 *
 * - En fil hämtas först när en besökare begär ett utsnitt i kommunen (JE). Ingen förhämtning.
 * - Bara den uppackade GeoPackagen sparas, inte zip-filen.
 * - Lantmäteriet tillfrågas (HEAD) högst en gång i timmen om filen har ändrats; då hämtas den igen.
 * - Gallring (JG): en fil raderas 30 dagar efter hämtningen, oavsett hur ofta den används. Gallringen
 *   körs av ett jobb på servern (gallra.js, systemd-timern hojdkurvor-pu-gallring) och skriver vad den
 *   gjorde i _gallring.json och _gallring.log, som också visas av /status.
 * - Tak: blir cachen större än taket raderas de filer som användes längst tillbaka först.
 *
 * Mappar: <cache>/<produkt>/<kommunkod>/{*.gpkg, meta.json}
 */
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const JSZip = require('../vendor/jszip.min.js');

const PRODUKTER = {
  byggnad: kod => `/byggnadsverk/byggnad_kn${kod}.zip`,
  fastighet: kod => `/fastighet/fastighetsindelning_kn${kod}.zip`,
  /** Öppna data, men samma gallring och tak (ägarens besked 11). */
  marktacke: kod => `/mark/marktacke/marktacke_kn${kod}.zip`,
};

const pagaende = new Map();

function basicAuth(anv, losen) {
  return 'Basic ' + Buffer.from(`${anv}:${losen}`, 'utf8').toString('base64');
}

class Fel extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

async function lasMeta(mapp) {
  try { return JSON.parse(await fsp.readFile(path.join(mapp, 'meta.json'), 'utf8')); } catch (e) { return null; }
}
async function sparaMeta(mapp, meta) {
  const tmp = path.join(mapp, 'meta.json.' + crypto.randomBytes(4).toString('hex'));
  await fsp.writeFile(tmp, JSON.stringify(meta));
  await fsp.rename(tmp, path.join(mapp, 'meta.json'));
}
async function gpkgIMapp(mapp) {
  return (await fsp.readdir(mapp)).filter(f => /\.gpkg$/i.test(f)).sort().map(f => path.join(mapp, f));
}

async function huvud(inst, url, auth, fetchFn) {
  try {
    const r = await fetchFn(url, { method: 'HEAD', headers: { Authorization: auth }, signal: AbortSignal.timeout(20000) });
    if (r.status === 401 || r.status === 403) return { nekad: true };
    if (!r.ok) return null;
    return { etag: r.headers.get('etag'), andrad: r.headers.get('last-modified') };
  } catch (e) { return null; }
}

/** Hämtar zip-filen till disken och packar upp GeoPackagen i en ny mapp, som sedan ersätter den gamla. */
async function hamta(inst, produkt, kod, url, auth, h, fetchFn) {
  const rot = path.join(inst.cache, produkt);
  await fsp.mkdir(path.join(inst.cache, '_tmp'), { recursive: true });
  await fsp.mkdir(rot, { recursive: true });
  const id = crypto.randomBytes(6).toString('hex');
  const zipFil = path.join(inst.cache, '_tmp', `${produkt}_${kod}_${id}.zip`);
  const ny = path.join(rot, `.${kod}.${id}`);
  try {
    const r = await fetchFn(url, { headers: { Authorization: auth }, signal: AbortSignal.timeout(15 * 60000) });
    if (r.status === 401 || r.status === 403) throw new Fel(502, 'Lantmäteriet nekade systemkontot åtkomst till filen.');
    if (r.status === 404) throw new Fel(404, `Lantmäteriet har ingen fil för kommun ${kod}.`);
    if (!r.ok) throw new Fel(502, `Lantmäteriet svarade ${r.status}.`);
    const ut = fs.createWriteStream(zipFil);
    const { Readable } = require('stream');
    const { pipeline } = require('stream/promises');
    await pipeline(Readable.fromWeb(r.body), ut);
    const zip = await JSZip.loadAsync(await fsp.readFile(zipFil));
    const filer = Object.values(zip.files).filter(f => !f.dir && /\.gpkg$/i.test(f.name));
    if (!filer.length) throw new Fel(502, 'Filen från Lantmäteriet innehöll ingen GeoPackage.');
    await fsp.mkdir(ny);
    let storlek = 0;
    for (const f of filer) {
      const namn = path.basename(f.name).replace(/[^\w.-]/g, '_');
      // packas upp direkt till disken: en stor kommuns GeoPackage får inte plats i minnet på servern
      await pipeline(f.nodeStream(), fs.createWriteStream(path.join(ny, namn)));
      storlek += (await fsp.stat(path.join(ny, namn))).size;
    }
    const nu = Date.now();
    await sparaMeta(ny, { produkt, kod, etag: (h && h.etag) || r.headers.get('etag'), andrad: (h && h.andrad) || r.headers.get('last-modified'),
      hamtad: nu, anvand: nu, kollad: nu, storlek });
    const mapp = path.join(rot, kod);
    const gammal = path.join(rot, `.${kod}.${id}.gammal`);
    try { await fsp.rename(mapp, gammal); } catch (e) { /* fanns inte */ }
    await fsp.rename(ny, mapp);
    await fsp.rm(gammal, { recursive: true, force: true });
    return mapp;
  } catch (e) {
    await fsp.rm(ny, { recursive: true, force: true });
    throw e;
  } finally {
    await fsp.rm(zipFil, { force: true });
  }
}

/**
 * GeoPackage-filerna för produkten och kommunen, hämtade vid behov.
 * opt.fetch: för tester. opt.nyHamtning(): anropas innan en fil som inte finns i cachen hämtas;
 * kastar om besökaren har nått sin gräns för nya kommunfiler (JH).
 * Returnerar { filer: [sökväg], meta }.
 */
async function kommunfil(inst, produkt, kod, opt = {}) {
  if (!PRODUKTER[produkt]) throw new Fel(400, 'Okänd produkt.');
  if (!/^\d{4}$/.test(String(kod))) throw new Fel(400, 'Ogiltig kommunkod.');
  const nyckel = `${produkt}:${kod}`;
  while (pagaende.has(nyckel)) { try { await pagaende.get(nyckel); } catch (e) { /* prövas nedan */ } }
  const jobb = (async () => {
    const fetchFn = opt.fetch || fetch;
    const auth = basicAuth(inst.lmAnv, inst.lmLosen);
    const url = inst.dlRot + PRODUKTER[produkt](kod);
    const mapp = path.join(inst.cache, produkt, String(kod));
    const nu = Date.now();
    let meta = await lasMeta(mapp);
    if (meta && nu - meta.hamtad < inst.maxAlder) {
      if (nu - (meta.kollad || 0) > inst.kollaVarje) {
        const h = await huvud(inst, url, auth, fetchFn);
        const andrad = h && !h.nekad && ((h.etag && meta.etag && h.etag !== meta.etag) || (!h.etag && h.andrad && meta.andrad && h.andrad !== meta.andrad));
        if (andrad) {
          await hamta(inst, produkt, kod, url, auth, h, fetchFn);
          meta = await lasMeta(mapp);
        } else {
          meta.kollad = nu;
        }
      }
      meta.anvand = nu;
      await sparaMeta(mapp, meta);
      return { filer: await gpkgIMapp(mapp), meta };
    }
    if (opt.nyHamtning) opt.nyHamtning();
    const h = await huvud(inst, url, auth, fetchFn);
    if (h && h.nekad) throw new Fel(502, 'Lantmäteriet nekade systemkontot åtkomst till filen.');
    await hamta(inst, produkt, kod, url, auth, h, fetchFn);
    meta = await lasMeta(mapp);
    await gallra(inst, { baraTak: true });
    return { filer: await gpkgIMapp(mapp), meta };
  })();
  pagaende.set(nyckel, jobb);
  try { return await jobb; } finally { pagaende.delete(nyckel); }
}

/** Alla sparade kommunfiler: [{ mapp, produkt, kod, meta }] */
async function lista(inst) {
  const ut = [];
  for (const produkt of Object.keys(PRODUKTER)) {
    let mappar = [];
    try { mappar = await fsp.readdir(path.join(inst.cache, produkt)); } catch (e) { continue; }
    for (const kod of mappar) {
      const mapp = path.join(inst.cache, produkt, kod);
      if (kod.startsWith('.')) { ut.push({ mapp, produkt, kod, meta: null, skrap: true }); continue; }
      ut.push({ mapp, produkt, kod, meta: await lasMeta(mapp) });
    }
  }
  return ut;
}

/**
 * Gallringen (JG). Raderar filer som hämtades för mer än maxAlder sedan, filer utan giltig meta
 * och halvfärdiga hämtningar; sedan, om cachen är över taket, de som användes längst tillbaka.
 * baraTak: hoppa över åldersgallringen (körs efter varje ny hämtning). Skriver resultatet i
 * _gallring.json och en rad i _gallring.log (bara när jobbet körs, inte vid baraTak).
 */
async function gallra(inst, { nu = Date.now(), baraTak = false } = {}) {
  await fsp.mkdir(inst.cache, { recursive: true });
  const raderade = [];
  let filer = await lista(inst);
  if (!baraTak) {
    for (const f of filer) {
      const gammal = f.meta && nu - f.meta.hamtad >= inst.maxAlder;
      if (f.skrap || !f.meta || gammal) {
        // halvfärdiga hämtningar som pågår just nu lämnas (yngre än en timme)
        if (f.skrap) { try { if (nu - (await fsp.stat(f.mapp)).mtimeMs < 36e5) continue; } catch (e) { continue; } }
        await fsp.rm(f.mapp, { recursive: true, force: true });
        raderade.push({ produkt: f.produkt, kod: f.kod, orsak: gammal ? 'äldre än 30 dagar' : 'ofullständig' });
      }
    }
    try {
      for (const t of await fsp.readdir(path.join(inst.cache, '_tmp'))) {
        const p = path.join(inst.cache, '_tmp', t);
        if (nu - (await fsp.stat(p)).mtimeMs > 36e5) await fsp.rm(p, { force: true });
      }
    } catch (e) { /* ingen tmp */ }
    filer = await lista(inst);
  }
  let kvar = filer.filter(f => f.meta && !f.skrap && !pagaende.has(`${f.produkt}:${f.kod}`))
    .sort((a, b) => (a.meta.anvand || 0) - (b.meta.anvand || 0));
  let summa = filer.reduce((s, f) => s + ((f.meta && f.meta.storlek) || 0), 0);
  while (summa > inst.cacheTak && kvar.length > 1) {
    const f = kvar.shift();
    await fsp.rm(f.mapp, { recursive: true, force: true });
    summa -= f.meta.storlek || 0;
    raderade.push({ produkt: f.produkt, kod: f.kod, orsak: 'taket för cachen' });
  }
  const resultat = { senast: new Date(nu).toISOString(), raderade, antal: kvar.length, storlek: summa, baraTak };
  if (!baraTak) {
    await fsp.writeFile(path.join(inst.cache, '_gallring.json'), JSON.stringify(resultat, null, 1));
    await fsp.appendFile(path.join(inst.cache, '_gallring.log'),
      `${resultat.senast} gallring: ${raderade.length} raderade (${raderade.map(r => `${r.produkt} ${r.kod}: ${r.orsak}`).join('; ') || 'inga'}), ` +
      `${kvar.length} kvar, ${(summa / 1e6).toFixed(0)} MB\n`);
  }
  return resultat;
}

/** Läget för /status: senaste gallringen och cachens storlek. Inga data ur filerna. */
async function status(inst) {
  let senaste = null;
  try { senaste = JSON.parse(await fsp.readFile(path.join(inst.cache, '_gallring.json'), 'utf8')); } catch (e) { /* aldrig körd */ }
  const filer = (await lista(inst)).filter(f => f.meta);
  const aldsta = filer.length ? Math.min(...filer.map(f => f.meta.hamtad)) : null;
  return {
    gallring: senaste && { senast: senaste.senast, raderade: senaste.raderade.length },
    filer: filer.length,
    storlek: filer.reduce((s, f) => s + (f.meta.storlek || 0), 0),
    tak: inst.cacheTak,
    aldstaHamtad: aldsta ? new Date(aldsta).toISOString() : null,
    maxAlderDagar: Math.round(inst.maxAlder / 864e5),
  };
}

module.exports = { kommunfil, gallra, status, lista, basicAuth, Fel, PRODUKTER };
