// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
// Kör med: node test/pu.test.js
// Klienten för läget utan konto (js/pu.js, 0.17.10) mot låtsade svar från PU-proxyn. Proxyn själv
// prövas i pu/test/pu.test.js (kräver npm ci i pu/).
const assert = require('assert');

const lager = new Map();
globalThis.localStorage = { getItem: k => (lager.has(k) ? lager.get(k) : null), setItem: (k, v) => lager.set(k, String(v)), removeItem: k => lager.delete(k) };
globalThis.TERRANG_KONFIG = { puProxy: '' };
const Pu = require('../js/pu.js');

(async () => {
  // av som förval: ingen adress
  assert.strictEqual(Pu.aktiv(), false);
  globalThis.TERRANG_KONFIG.puProxy = 'https://pu.hojdkurvor.se/';
  assert.strictEqual(Pu.adress(), 'https://pu.hojdkurvor.se');
  assert.strictEqual(Pu.aktiv(), false, 'stängd utan provnyckel och utan puOppen');
  assert.deepStrictEqual(Pu.huvud(), {});

  // provnyckeln ur adressen sparas och tas bort ur adressfältet
  let ersatt = null;
  assert.ok(Pu.lasProvnyckel({ href: 'https://hojdkurvor.se/?puprov=abc123#p=x' }, { state: null, replaceState: (s, t, u) => { ersatt = u; } }));
  assert.strictEqual(ersatt, '/#p=x');
  assert.strictEqual(Pu.provnyckel(), 'abc123');
  assert.strictEqual(Pu.aktiv(), true);
  assert.deepStrictEqual(Pu.huvud(), { 'X-PU-Prov': 'abc123' });
  assert.strictEqual(Pu.lasProvnyckel({ href: 'https://hojdkurvor.se/' }, null), false);
  Pu.lasProvnyckel({ href: 'https://hojdkurvor.se/?puprov=bort' }, null);
  assert.strictEqual(Pu.aktiv(), false);
  globalThis.TERRANG_KONFIG.puOppen = true;
  assert.strictEqual(Pu.aktiv(), true, 'öppen för alla');
  globalThis.TERRANG_KONFIG.puOppen = false;
  Pu.lasProvnyckel({ href: 'https://hojdkurvor.se/?puprov=abc123' }, null);

  assert.strictEqual(Pu.hojdUrl({ id: '642_53' }), 'https://pu.hojdkurvor.se/v1/hojd/642_53.tif');

  // laserrutans adress ur Lantmäteriets katalog; andra adresser går inte genom proxyn
  assert.strictEqual(Pu.laserUrl({ href: 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/21c007/y21c007-64275_5375_25.copc.laz' }),
    'https://pu.hojdkurvor.se/v1/laser/pointcloud/sls/21c007/y21c007-64275_5375_25.copc.laz');
  assert.throws(() => Pu.laserUrl({ href: 'https://example.com/hojd/data/x/y.copc.laz' }), /känner till/);

  // låtsad proxy
  const fragor = [];
  const svar = (status, body, h = {}) => ({ ok: status < 300, status, headers: { get: k => h[k] || null }, json: async () => body, blob: async () => 'blob' });
  const fetchFn = async (url, opt) => {
    fragor.push({ url, opt });
    const u = new URL(url);
    if (u.pathname === '/v1/fastighet') return svar(200, {
      ytor: [{ beteckning: 'Staren 1:2', etikett: '1:2', kommun: 'Kinda', ringar: [[[0, 0], [10, 0], [10, 10], [0, 10]]], ankare: [5, 5], yta: 100, vald: true }],
      granser: [{ typ: 'fastighetsgräns', osakerhet: 4.5, pts: [[0, 0], [10, 0]] }], punkter: [{ x: 0, y: 0 }],
      urval: { buffert: 100, vald: 'Staren 1:2', kommun: 'Kinda' } });
    if (u.pathname === '/v1/fastighet/vid') return svar(200, { fastigheter: [{ beteckning: 'Staren 1:3', kommun: 'Kinda' }] });
    if (u.pathname === '/v1/byggnad') return svar(200, { byggnader: [{ fotavtryck: [[100, 200], [110, 200], [110, 206], [100, 206]], hal: [] }] });
    if (u.pathname === '/v1/marktacke') return svar(200, { ytor: [], linjer: [], klasser: {}, vatten: [], fick: u.searchParams.get('vatten') });
    if (u.pathname === '/v1/ortofoto') return svar(200, null, { 'X-PU-Bild': encodeURIComponent(JSON.stringify({ W: 2, H: 1, s: 0.25, x0: 10, y1: 20, tackt: 1, ar: 2025, datum: '2025-05-01', spektral: 'rgbi', upplosning: 0.16 })) });
    return svar(503, { fel: 'Fastighetsgränser, byggnader och ortofoto utan konto är inte öppet än.' });
  };
  const r = { xmin: 539600, ymin: 6427550, xmax: 540300, ymax: 6427850 };

  assert.strictEqual((await Pu.marktacke({ utsnitt: r, epsg: 3006, kommuner: ['0513'], vattenMarginal: 300 }, { fetch: fetchFn })).fick, '300');
  fragor.length = 0;
  const fi = await Pu.fastigheter({ utsnitt: r, epsg: 3006, kommuner: ['0513'], punkt: [539800, 6427700] }, { fetch: fetchFn });
  const q = new URL(fragor[0].url).searchParams;
  assert.deepStrictEqual([q.get('epsg'), q.get('xmin'), q.get('kommuner'), q.get('x'), q.get('y')], ['3006', '539600', '0513', '539800', '6427700']);
  assert.deepStrictEqual(fragor[0].opt.headers, { 'X-PU-Prov': 'abc123' });
  assert.strictEqual(fi.ytor[0].beteckning, 'Staren 1:2');
  assert.strictEqual(fi.ytor[0].vald, true);
  assert.deepStrictEqual(fi.fastigheter, [], 'ingen lista över fastigheter (JO)');
  assert.strictEqual(fi.granser[0].osakerhet, 4.5);
  assert.strictEqual(fi.urval.vald, 'Staren 1:2');

  assert.deepStrictEqual(await Pu.fastighetVid({ x: 1, y: 2, epsg: 3006, kommun: '0513' }, { fetch: fetchFn }), [{ beteckning: 'Staren 1:3', kommun: 'Kinda' }]);

  const b = await Pu.byggnader({ utsnitt: r, epsg: 3006, kommuner: ['0513'] }, { fetch: fetchFn });
  assert.strictEqual(b.length, 1);
  assert.deepStrictEqual([b[0].id, b[0].typ, b[0].husnummer, b[0].andamal, b[0].yta], ['g:1050:2030', 'Byggnad', null, [], 60]);
  assert.strictEqual(Pu.husId([[100, 200], [110, 200], [110, 206], [100, 206]]), 'g:1050:2030', 'samma nyckel varje gång');

  const o = await Pu.ortofoto({ utsnitt: r, epsg: 3006 }, { fetch: fetchFn, avkoda: async () => ({ rgba: new Uint8ClampedArray(8), W: 2, H: 1 }) });
  assert.deepStrictEqual([o.b.W, o.b.H, o.s, o.mal.x0, o.mal.y1, o.v.ar], [2, 1, 0.25, 10, 20, 2025]);

  // felet från proxyn som text
  await assert.rejects(Pu.fastigheter({ utsnitt: r, epsg: 3006, kommuner: ['0513'] }, { fetch: async () => svar(503, { fel: 'Inte öppet än.' }) }), /Inte öppet än/);
  // 0.17.12: en spärrad fastighet i utsnittet står i märkningen tills nästa Skapa
  assert.ok(!Pu.markning(['byggnad']).includes(Pu.UNDANTAG) && !Pu.harUndantag());
  await Pu.byggnader({ utsnitt: r, epsg: 3006, kommuner: ['0513'] }, { fetch: async () => ({ ok: true, json: async () => ({ byggnader: [], undantag: true }) }) });
  assert.ok(Pu.harUndantag() && Pu.markning(['byggnad']).endsWith(Pu.UNDANTAG));
  Pu.nollstall();
  assert.ok(!Pu.markning(['byggnad']).includes(Pu.UNDANTAG));
  await assert.rejects(Pu.byggnader({ utsnitt: r, epsg: 3006, kommuner: ['0513'] }, { fetch: async () => { throw new TypeError('nät'); } }), /Kunde inte nå/);

  // märkningen (JI)
  const m = Pu.markning(['fastighet', 'byggnad']);
  for (const del of ['Fastighetsindelning Nedladdning, vektor', 'Byggnad Nedladdning, vektor', '© Lantmäteriet', 'Bearbetat', 'CC BY 4.0', 'bara användas för det egna ritarbetet'])
    assert.ok(m.includes(del), 'märkningen saknar ' + del);
  assert.ok(!m.includes('aktuella fastigheten'), 'märkningen efter LM2026/195389');
  assert.ok(/det egna ritarbetet\.$/.test(Pu.markning(['ortofoto'])));
  assert.strictEqual(Pu.markning(['hojd']), '');

  // kommentaren i JPEG-filen
  const jpg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 1, 2, 0xFF, 0xD9]).buffer;
  const med = new Uint8Array(Pu.jpegKommentar(jpg, 'Ortofoto Nedladdning. © Lantmäteriet.'));
  assert.deepStrictEqual([...med.subarray(0, 4)], [0xFF, 0xD8, 0xFF, 0xFE]);
  const n = (med[4] << 8) | med[5];
  assert.strictEqual(new TextDecoder().decode(med.subarray(6, 4 + n)), 'Ortofoto Nedladdning. © Lantmäteriet.');
  assert.deepStrictEqual([...med.subarray(4 + n)], [0xFF, 0xE0, 0, 4, 1, 2, 0xFF, 0xD9]);

  // texten i PNG-filen (iTXt efter IHDR, med rätt kontrollsumma)
  const zlib = require('zlib');
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 0;
  const bit = (typ, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const t = Buffer.concat([Buffer.from(typ), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(t)); return Buffer.concat([l, t, c]); };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), bit('IHDR', ihdr), bit('IDAT', zlib.deflateSync(Buffer.from([0, 0]))), bit('IEND', Buffer.alloc(0))]);
  const ny = Buffer.from(Pu.pngText(png.buffer.slice(png.byteOffset, png.byteOffset + png.length), 'Copyright', 'Byggnad Nedladdning, vektor. © Lantmäteriet.'));
  let o2 = 8; const bitar = [];
  while (o2 < ny.length) {
    const n2 = ny.readUInt32BE(o2), typ = ny.toString('latin1', o2 + 4, o2 + 8);
    assert.strictEqual(ny.readUInt32BE(o2 + 8 + n2), zlib.crc32(ny.subarray(o2 + 4, o2 + 8 + n2)), 'kontrollsumman för ' + typ);
    bitar.push([typ, ny.subarray(o2 + 8, o2 + 8 + n2)]); o2 += 12 + n2;
  }
  assert.deepStrictEqual(bitar.map(b => b[0]), ['IHDR', 'iTXt', 'IDAT', 'IEND']);
  assert.ok(bitar[1][1].toString('utf8').endsWith('Byggnad Nedladdning, vektor. © Lantmäteriet.'));

  console.log('pu (klienten): alla test godkända');
})().catch(e => { console.error(e); process.exit(1); });
