// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Konto utan behörighet (0.17.9.1): Lantmäteriet svarar 403 utan CORS-huvuden, så webbläsaren ser ett
// nätverksfel. Svarar servern på en förfrågan i läget no-cors är det ett nekande, annars nätverket.
// Kör: node test/behorighet.test.js
'use strict';
const assert = require('assert');
const T = require('../js/karna.js');

let lage;   // 'nekad-utan-cors' | 'natet-nere' | 401 | 403
let prov = 0;
globalThis.fetch = async (url, opt = {}) => {
  if (opt.mode === 'no-cors') {
    prov++;
    if (lage === 'natet-nere') throw new TypeError('Failed to fetch');
    return { type: 'opaque', status: 0, ok: false };
  }
  if (lage === 'nekad-utan-cors' || lage === 'natet-nere') throw new TypeError('Failed to fetch');
  return { status: lage, ok: false };
};

const box = { xmin: 545000, xmax: 545200, ymin: 6395000, ymax: 6395200 };

(async () => {
  // 403 utan CORS-huvuden: konto utan behörighet, inte nätverket
  lage = 'nekad-utan-cors';
  await assert.rejects(T.lasHojder(box, 'Basic x', {}), e => e instanceof T.InloggningsFel &&
    /Markhöjdmodell Nedladdning är beställd/.test(e.message) && !/nätverket/i.test(e.message));
  assert.strictEqual(prov, 1);

  // Nätverket nere: förfrågan i läget no-cors misslyckas också. Nytt ursprung, så att svaret ovan inte återanvänds.
  lage = 'natet-nere';
  const urlFor = r => r.url.replace('https://dl1.lantmateriet.se', 'https://nere.example');
  await assert.rejects(T.lasHojder(box, 'Basic x', { urlFor }), e => !(e instanceof T.InloggningsFel) &&
    /Kontrollera nätverket/.test(e.message));

  // Svaret sparas per server: inget nytt prov inom 30 s
  const fore = prov;
  lage = 'nekad-utan-cors';
  await assert.rejects(T.lasHojder(box, 'Basic x', {}), T.InloggningsFel);
  assert.strictEqual(prov, fore, 'svaret återanvänds');

  // Synliga svar: 401 är fel lösenord, 403 saknad behörighet
  lage = 401;
  await assert.rejects(T.lasHojder(box, 'Basic x', {}), e => e instanceof T.InloggningsFel &&
    /användarnamn och lösenord/.test(e.message) && !/beställd/.test(e.message));
  lage = 403;
  await assert.rejects(T.lasHojder(box, 'Basic x', {}), e => e instanceof T.InloggningsFel &&
    /saknar troligen behörighet/.test(e.message));

  // felVidHamtning direkt
  lage = 'nekad-utan-cors';
  const f = await T.felVidHamtning('https://dl1.lantmateriet.se/x', 'nekad', 'nät');
  assert.ok(f instanceof T.InloggningsFel && f.message === 'nekad');

  console.log('behorighet: ok');
})().catch(e => { console.error(e); process.exit(1); });
