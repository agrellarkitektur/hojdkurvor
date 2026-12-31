// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Proxyns inställningar ur miljön. På servern sätts de i /etc/hojdkurvor-pu/pu.env
 * (vanliga inställningar) och /etc/hojdkurvor-pu/hemligt.env (systemkontot och
 * provnyckeln), som systemd läser in. Inget av det finns i något repo.
 */
'use strict';

const tal = (v, standard) => (v == null || v === '' || !isFinite(Number(v)) ? standard : Number(v));
/** pu-drift skriver kontot base64-kodat, så att inga tecken tolkas av systemd. */
const b64 = v => (v ? Buffer.from(String(v), 'base64').toString('utf8') : '');
const ja = v => /^(1|ja|true|on)$/i.test(String(v || ''));

function las(env = process.env) {
  return {
    port: tal(env.PU_PORT, 8417),
    vard: env.PU_VARD || '127.0.0.1',
    /** Var kommunfilerna sparas. Bara på UpCloud-servern (JF). */
    cache: env.PU_CACHE || '/var/lib/hojdkurvor-pu/cache',
    /** Tak för cachen i byte (ägarens besked 5: 12 GB). Äldst använda raderas först. */
    cacheTak: tal(env.PU_CACHE_TAK, 12e9),
    /** Gallring (JG): kommunfiler raderas så här länge efter hämtningen. */
    maxAlder: tal(env.PU_MAX_ALDER_DAGAR, 30) * 864e5,
    /** Hur ofta Lantmäteriet tillfrågas om en sparad fil har ändrats. */
    kollaVarje: tal(env.PU_KOLLA_MINUTER, 60) * 6e4,

    /**
     * Öppen för besökare utan konto? Stängd tills JV är klar och ägaren har testat.
     * Stängd: bara förfrågningar med rätt provnyckel (huvudet X-PU-Prov) får svar.
     */
    oppen: ja(env.PU_OPPEN),
    provnyckel: env.PU_PROVNYCKEL || '',

    /** Systemkontot hos Lantmäteriet (hemligt.env). Lämnar aldrig servern (JH). */
    lmAnv: env.LM_ANV || b64(env.LM_ANV_B64),
    lmLosen: env.LM_LOSEN || b64(env.LM_LOSEN_B64),
    /** Byts bara i tester. */
    dlRot: env.PU_DL_ROT || 'https://dl1.lantmateriet.se',
    stacBas: env.PU_STAC_BAS || 'https://api.lantmateriet.se',

    /** Ursprung som får fråga (CORS och Origin-kontrollen, JH). */
    ursprung: (env.PU_URSPRUNG || 'https://hojdkurvor.se,https://www.hojdkurvor.se').split(',').map(s => s.trim()).filter(Boolean),

    /**
     * JM: 0 = fastighetsgränser i hela utsnittet, högst maxYta (Lantmäteriets beslut LM2026/195389,
     * 23 december 2026). Över 0 = bara den valda fastigheten med så här många meter runt om.
     */
    fastighetBuffert: tal(env.PU_FASTIGHET_BUFFERT, 0),
    /** JR, JT: största yta per hämtning i m² (4 km²). */
    maxYta: tal(env.PU_MAX_YTA, 4e6),
    /** Högst så många kommuner per hämtning (ett utsnitt på 4 km² berör sällan fler än två). */
    maxKommuner: tal(env.PU_MAX_KOMMUNER, 4),

    /** Spärrlistan (0.17.12): fastigheter som inte visas utan konto. Bara på servern, se sparrlista.js. */
    sparrlista: env.PU_SPARRLISTA || '/etc/hojdkurvor-pu/sparrlista.txt',

    /** Spärrar per IP-adress (JH). */
    perMinut: tal(env.PU_PER_MINUT, 20),
    perDygn: tal(env.PU_PER_DYGN, 300),
    /** Sammanlagd yta per IP-adress och dygn, m² (100 km² = 25 fulla utsnitt). */
    ytaPerDygn: tal(env.PU_YTA_PER_DYGN, 100e6),
    /** Nya kommunfiler (inte i cachen) som en IP-adress får få hämtade per dygn (tre produkter per kommun). */
    nyaKommunerPerDygn: tal(env.PU_NYA_KOMMUNER_PER_DYGN, 9),
    /** Markhöjdmodell (öppna data) i läget utan konto: Range-förfrågningar per minut och byte per dygn. */
    hojdPerMinut: tal(env.PU_HOJD_PER_MINUT, 900),
    hojdBytePerDygn: tal(env.PU_HOJD_BYTE_PER_DYGN, 3e9),
    /** Laserdata skog (öppna data), på samma sätt: en nod i COPC-filen per förfrågan. */
    laserPerMinut: tal(env.PU_LASER_PER_MINUT, 1800),
    laserBytePerDygn: tal(env.PU_LASER_BYTE_PER_DYGN, 3e9),
    /** Om proxyn ligger bakom nginx på samma server: läs klientens adress ur X-Real-IP. */
    bakomNginx: env.PU_BAKOM_NGINX == null ? true : ja(env.PU_BAKOM_NGINX),
  };
}

module.exports = { las };
