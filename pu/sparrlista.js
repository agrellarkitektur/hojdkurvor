// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Spärrlistan (0.17.12): fastigheter som ägaren har beslutat att inte visa utan konto, efter en invändning
 * enligt artikel 21 i dataskyddsförordningen. Listan ligger bara på servern (PU_SPARRLISTA, skrivs av
 * pu-drift sparra och pu-drift slapp) och finns aldrig i något repo. En rad per fastighet:
 *
 *   0513;Staren 1:2;2027-01-10
 *
 * Den läses vid varje hämtning, så en ändring gäller direkt. Saknas filen är listan tom. Går den inte att
 * läsa, eller är en rad fel, nekas fastigheter, byggnader och ortofoto tills den är rättad: hellre det än
 * att en spärrad fastighet visas.
 *
 * Vad som tas bort: fastighetens yta, beteckning och träffen vid punkten, hus som till minst hälften ligger på
 * fastigheten, och fastigheten i ortofotot (vit). Gränslinjerna och gränspunkterna är kvar, eftersom de också är
 * grannarnas (ägarens besked 31 december 2026). Öppna data (höjd, laser, marktäcke) påverkas inte.
 *
 * Kommunerna avgörs här, ur data/kommuner.json, och inte av kommunerna i frågan.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { Terrang } = require('./moduler.js');

class Fel extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

const RAD = /^(\d{4});([^;]*\d[^;]*)(?:;(\d{4}-\d\d-\d\d))?$/;
/** Så långt utanför kommunens gräns i kommuner.json som en post ändå prövas: gränserna där är grovt förenklade. */
const MARGINAL = 15000;

/** Beteckningen i en form som går att jämföra: versaler, enkla mellanslag, och utan *: (block saknas). */
function norm(s) {
  return String(s || '').normalize('NFC').toUpperCase().replace(/\s+/g, ' ').replace(/\s*:\s*/g, ':').replace(/\*:/g, '').trim();
}
/** Är det samma fastighet? Listan får ha kommunens namn först, som i "Kinda Staren 1:2". */
function samma(post, beteckning, kommun) {
  const b = norm(beteckning), p = norm(post);
  return p === b || p === norm(`${kommun} ${beteckning}`);
}

function tolka(text) {
  return String(text).split(/\r?\n/).map(r => r.trim()).filter(r => r && !r.startsWith('#')).map(r => {
    const m = r.match(RAD);
    if (!m) throw new Error('en rad i spärrlistan går inte att tolka');
    return { kommun: m[1], beteckning: m[2].trim(), datum: m[3] || null };
  });
}

/** Posterna i listan. Kastar 503 om filen finns men inte går att läsa eller tolka. */
function las(inst) {
  let text;
  try { text = fs.readFileSync(inst.sparrlista, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw new Fel(503, 'Kartdata utan konto är inte tillgänglig just nu.');
  }
  try { return tolka(text); } catch (e) { throw new Fel(503, 'Kartdata utan konto är inte tillgänglig just nu.'); }
}
/** 'ok' eller 'fel', för /status. Antalet visas inte: det är ingen uppgift för allmänheten. */
function lage(inst) { try { las(inst); return 'ok'; } catch (e) { return 'fel'; } }

let GRANSER = null;
function granser() {
  if (!GRANSER) GRANSER = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data/kommuner.json'), 'utf8')).features;
  return GRANSER;
}

/** Ligger kommunen kod vid utsnittet r (zonen epsg), med marginalen? Okända koder räknas som nära. */
function nara(kod, r, epsg) {
  const f = granser().filter(x => x.properties.kod === kod);
  if (!f.length) return true;
  const mitt = Terrang.omvandlare(epsg, 4326).forward([(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2]);
  const kx = 111320 * Math.cos(mitt[1] * Math.PI / 180), ky = 111320;
  const grans = MARGINAL + Math.hypot(r.xmax - r.xmin, r.ymax - r.ymin) / 2;
  for (const { geometry: g } of f) {
    for (const ringar of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
      let inne = false;
      const p = ringar[0].map(q => [(q[0] - mitt[0]) * kx, (q[1] - mitt[1]) * ky]);
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const [ax, ay] = p[j], [bx, by] = p[i], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
        if (Math.hypot(ax + t * dx, ay + t * dy) <= grans) return true;
        if ((ay > 0) !== (by > 0) && 0 < (bx - ax) * (0 - ay) / (by - ay) + ax) inne = !inne;
      }
      if (inne) return true;
    }
  }
  return false;
}

/** Posterna som kan beröra utsnittet, per kommun: Map(kod → [beteckning]). */
function forUtsnitt(inst, r, epsg) {
  const per = new Map();
  for (const p of las(inst)) {
    if (!per.has(p.kommun)) per.set(p.kommun, []);
    per.get(p.kommun).push(p.beteckning);
  }
  for (const kod of [...per.keys()]) if (!nara(kod, r, epsg)) per.delete(kod);
  return per;
}

module.exports = { las, lage, tolka, norm, samma, nara, forUtsnitt, Fel };
