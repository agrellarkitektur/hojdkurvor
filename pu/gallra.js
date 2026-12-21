// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Gallringen (JG): raderar kommunfiler som hämtades för mer än 30 dagar sedan och håller cachen under
 * taket. Körs av systemd-timern hojdkurvor-pu-gallring (varje natt och efter start). Resultatet står i
 * <cache>/_gallring.json och _gallring.log, i journalen (journalctl -u hojdkurvor-pu-gallring) och på
 * https://pu.hojdkurvor.se/status.
 */
'use strict';
const { las } = require('./installningar.js');
const { gallra } = require('./cache.js');

gallra(las()).then(r => {
  console.log(`Gallring ${r.senast}: ${r.raderade.length} raderade, ${r.antal} kvar, ${(r.storlek / 1e6).toFixed(0)} MB.`);
  for (const x of r.raderade) console.log(`  ${x.produkt} ${x.kod}: ${x.orsak}`);
}).catch(e => { console.error('Gallringen misslyckades:', e.message); process.exit(1); });
