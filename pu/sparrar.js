// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Spärrar mot massnedladdning och automatiserad hämtning (JH), på servern:
 * - Origin måste vara Höjdkurvor (https://hojdkurvor.se eller www).
 * - Uppenbara skript och verktyg avvisas (User-Agent, Sec-Fetch-huvudena).
 * - Gräns per IP-adress och minut och per dygn, sammanlagd yta per dygn och antal nya kommunfiler per dygn.
 * - Stängd tills ägaren öppnar den (PU_OPPEN): då svarar den bara på förfrågningar med provnyckeln.
 *
 * Räknarna ligger bara i minnet och nollställs när tjänsten startas om. IP-adressen sparas som en
 * HMAC med en slumpnyckel som skapas vid start, inte i klartext, och loggas aldrig.
 */
'use strict';
const crypto = require('crypto');

const SKRIPT = /curl|wget|python|httpie|go-http|java\/|okhttp|libwww|perl|ruby|php\/|axios|node-fetch|undici|aiohttp|scrapy|headless|phantom|selenium|puppeteer|playwright|postman|insomnia|\bbot\b|bot\/|spider|crawl/i;

class Sparr extends Error {
  constructor(status, text) { super(text); this.status = status; }
}

function skapa(inst, { nu = () => Date.now() } = {}) {
  const salt = crypto.randomBytes(32);
  const per = new Map();
  const nyckel = ip => crypto.createHmac('sha256', salt).update(String(ip)).digest('base64url').slice(0, 22);

  function post(ip) {
    const k = nyckel(ip), t = nu();
    let p = per.get(k);
    if (!p || t - p.dygnStart >= 864e5) { p = { dygnStart: t, dygn: 0, yta: 0, nya: 0, minut: [], oppna: { hojd: { minut: [], byte: 0 }, laser: { minut: [], byte: 0 } } }; per.set(k, p); }
    p.minut = p.minut.filter(x => t - x < 6e4);
    return p;
  }
  // städa bort gamla poster en gång i timmen
  const stad = setInterval(() => { const t = nu(); for (const [k, p] of per) if (t - p.dygnStart >= 864e5) per.delete(k); }, 36e5);
  if (stad.unref) stad.unref();

  /** Kontrollerar huvudena. Kastar Sparr. */
  function huvuden(h) {
    const ursprung = h.origin;
    if (!ursprung || !inst.ursprung.includes(ursprung)) throw new Sparr(403, 'Bara för Höjdkurvor.');
    const ua = h['user-agent'] || '';
    if (!ua || SKRIPT.test(ua) || !/Mozilla\//.test(ua)) throw new Sparr(403, 'Bara för Höjdkurvor i en webbläsare.');
    const mode = h['sec-fetch-mode'], site = h['sec-fetch-site'];
    if (mode && mode !== 'cors') throw new Sparr(403, 'Bara för Höjdkurvor i en webbläsare.');
    if (site && !['same-site', 'cross-site', 'same-origin'].includes(site)) throw new Sparr(403, 'Bara för Höjdkurvor i en webbläsare.');
    if (!inst.oppen) {
      const prov = String(h['x-pu-prov'] || '');
      const a = Buffer.from(prov), b = Buffer.from(inst.provnyckel || '');
      if (!b.length || a.length !== b.length || !crypto.timingSafeEqual(a, b))
        throw new Sparr(503, 'Fastighetsgränser, byggnader och ortofoto utan konto är inte öppet än.');
    }
  }

  /** Räknar en förfrågan med ytan (m²) från ip. Kastar Sparr om en gräns är nådd. */
  function rakna(ip, yta) {
    const p = post(ip);
    if (p.minut.length >= inst.perMinut) throw new Sparr(429, 'För många hämtningar på kort tid. Vänta en minut.');
    if (p.dygn >= inst.perDygn) throw new Sparr(429, 'Gränsen för hämtningar i dag är nådd.');
    if (p.yta + yta > inst.ytaPerDygn) throw new Sparr(429, 'Gränsen för hämtad yta i dag är nådd.');
    p.minut.push(nu()); p.dygn++; p.yta += yta;
  }

  /**
   * En Range-förfrågan mot öppna data: slag 'hojd' (Markhöjdmodell) eller 'laser' (Laserdata skog). En
   * hämtning läser många små delar ur rutorna, så gränserna är egna för varje slag: förfrågningar per
   * minut och byte per dygn.
   */
  function raknaOppna(slag, ip, byte) {
    const o = post(ip).oppna[slag], t = nu(), namn = slag === 'laser' ? 'laserdata' : 'höjddata';
    o.minut = o.minut.filter(x => t - x < 6e4);
    if (o.minut.length >= inst[slag + 'PerMinut']) throw new Sparr(429, `För många hämtningar av ${namn} på kort tid. Vänta en minut.`);
    if (o.byte + byte > inst[slag + 'BytePerDygn']) throw new Sparr(429, `Gränsen för ${namn} i dag är nådd.`);
    o.minut.push(t); o.byte += byte;
  }

  /** En ny kommunfil som inte finns i cachen ska hämtas åt ip. */
  function nyKommun(ip) {
    const p = post(ip);
    if (p.nya >= inst.nyaKommunerPerDygn) throw new Sparr(429, 'Gränsen för nya kommuner i dag är nådd.');
    p.nya++;
  }

  return { huvuden, rakna, raknaOppna, nyKommun, nyckel };
}

/** Kör högst n jobb samtidigt; övriga väntar i högst vanta ms. */
function ko(n, vanta = 60000) {
  let igang = 0; const kon = [];
  const nasta = () => { if (igang < n && kon.length) { igang++; kon.shift().ok(); } };
  return async jobb => {
    if (igang >= n) {
      await new Promise((ok, fel) => {
        const post = { ok: () => { clearTimeout(t); ok(); } };
        const t = setTimeout(() => { const i = kon.indexOf(post); if (i >= 0) kon.splice(i, 1); fel(new Sparr(503, 'Servern är upptagen. Försök igen om en stund.')); }, vanta);
        kon.push(post);
      });
    } else igang++;
    try { return await jobb(); } finally { igang--; nasta(); }
  };
}

module.exports = { skapa, ko, Sparr, SKRIPT };
