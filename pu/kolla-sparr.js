// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Finns fastigheten i Lantmäteriets fil? Körs av pu-drift sparra, så att en felskriven beteckning märks.
 *   node pu/kolla-sparr.js 0513 "Staren 1:2"
 * Läser bara en fil som redan är sparad; inget hämtas (JE). Slutkod 0 = finns, 1 = finns inte, 2 = ingen sparad fil.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { las } = require('./installningar.js');
const urval = require('./urval.js');
const sparrlista = require('./sparrlista.js');

function kolla(inst, kod, beteckning) {
  const mapp = path.join(inst.cache, 'fastighet', String(kod));
  let filer = [];
  try { filer = fs.readdirSync(mapp).filter(f => /\.gpkg$/i.test(f)).map(f => path.join(mapp, f)); } catch (e) { /* inte sparad */ }
  if (!filer.length) return 2;
  const sverige = { xmin: 200000, ymin: 6100000, xmax: 1000000, ymax: 7700000 };
  const ytor = urval.ytorMedBeteckning(urval.fastighetsObjekt(filer, sverige, 3006, 0));
  return ytor.some(y => sparrlista.samma(beteckning, y.beteckning, y.kommun)) ? 0 : 1;
}

if (require.main === module) {
  const [kod, beteckning] = process.argv.slice(2);
  const svar = kolla(las(), kod, beteckning);
  console.log(['Fastigheten finns i Lantmäteriets fil.', 'Fastigheten finns INTE i Lantmäteriets fil. Kontrollera stavningen och kommunkoden.',
    'Ingen fil för kommunen är sparad på servern just nu, så beteckningen är inte kontrollerad. Prova platsen med provnyckeln.'][svar]);
  process.exit(svar);
}
module.exports = { kolla };
