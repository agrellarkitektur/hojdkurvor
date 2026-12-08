// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Platsen för Archicad (0.17.8): det som tillägget i archicad/ läser (plan-archicad-tillagg.md).
 *
 * All geodata räknas här; tillägget placerar bara elementen. Mappen archicad/ i nedladdningen har
 *   plats.json           platspaketet (Utbyte.platspaket) med fälten archicad, terrangTin, vatten,
 *                        strandlinje och byggnadsmodeller, utan rutnätet och ortofotots data-URL
 *   ortofoto_lokal.jpg   ortofotot omritat till Archicads axlar, nedre vänstra hörnet i Archicads origo
 *
 * Archicads koordinater: de lokala axlarna (nollpunkt och vridning, som DXF-filerna med _lokal), med origo
 * i utsnittets nedre vänstra hörn räknat i de lokala axlarna (A). Utan vridning och med standardnollpunkten är
 * A = (0, 0), och Archicad och de lokala filerna har samma koordinater. Höjden är RH 2000 − Z0.
 * Archicads textur börjar i projektets origo, därför origo i bildens hörn (steg 0, 8 december 2026).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Archicad = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const T = () => (typeof Terrang !== 'undefined' ? Terrang : globalThis.Terrang);
  const P = () => (typeof Platsanalys !== 'undefined' ? Platsanalys : globalThis.Platsanalys);

  const VERSION = 1;
  const FELGRANS = { tomt: 0.05, ute: 0.25 };     // m: hur mycket TIN:en får avvika från rutnätet
  const TAK = 40000, TAK_MAX = 150000;              // punkter i marken (steg 0: 40 000 tog 2,9 s)
  const TAK_VAL = [10000, 40000, 80000, 150000];
  const BILD_MAX = 8192;                            // px per sida, som ortofotot
  const TOMT_MARGINAL = 10;                         // m runt tomten som räknas till tomten
  const MIN_VATTEN = 4;                             // m²: mindre vattenytor tas inte med
  const avr = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
  const RAD = Math.PI / 180;

  // ------------------------------------------------------------------
  // Ramen: från zonen till Archicads koordinater
  // ------------------------------------------------------------------
  /**
   * o: { r (utsnittet i zonen), X0, Y0, Z0, vrid (grader, som Terrang.lokal.vrid) }.
   * Ger { A, bredd, hojd, Z0, vrid, tillAc(x, y), franAc(x, y), kontur } där kontur är utsnittets hörn i
   * Archicads koordinater (moturs, från sydvästra hörnet).
   */
  function ram(o) {
    const { r, X0, Y0 } = o, Z0 = o.Z0 || 0, vrid = o.vrid || 0;
    const v = vrid * RAD, c = Math.cos(v), s = Math.sin(v);
    const lokal = (x, y) => { const a = x - X0, b = y - Y0; return [a * c + b * s, -a * s + b * c]; };
    const horn = [[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]].map(([x, y]) => lokal(x, y));
    const A = [avr(Math.min(...horn.map(p => p[0]))), avr(Math.min(...horn.map(p => p[1])))];
    const bredd = Math.max(...horn.map(p => p[0])) - A[0], hojd = Math.max(...horn.map(p => p[1])) - A[1];
    const tillAc = (x, y) => { const [lx, ly] = lokal(x, y); return [lx - A[0], ly - A[1]]; };
    const franAc = (x, y) => { const lx = x + A[0], ly = y + A[1]; return [X0 + lx * c - ly * s, Y0 + lx * s + ly * c]; };
    return { A, bredd, hojd, Z0, vrid, X0, Y0, tillAc, franAc, kontur: horn.map(p => [p[0] - A[0], p[1] - A[1]]) };
  }

  /**
   * Talen till Archicad: survey point, georeferering, nord och platsen för solen.
   * o: { ram, epsg, zonNamn, lat, lon, konvergens (grader, som platspaketets sannNord) }.
   * Nord i Archicad är rutnätsnord (ägarens besked 8 december: Kartans nord). Archicad räknar survey
   * point-koordinaterna med projektets nord, och med rutnätsnord blir de exakta (steg 0).
   */
  function tal(o) {
    const R = o.ram, v = R.vrid * RAD;
    const [E, N] = R.franAc(0, 0);
    return {
      version: VERSION,
      origo: { lokal: [R.A[0], R.A[1]], E: avr(E), N: avr(N), Z: avr(R.Z0) },
      epsg: o.epsg, crs: `EPSG:${o.epsg}`, zonNamn: o.zonNamn || '', hojdsystem: 'RH 2000', vertikalDatum: 'RH2000 (EPSG:5613)',
      vridning: avr(R.vrid, 6), xAxel: [avr(Math.cos(v), 9), avr(Math.sin(v), 9)],
      nord: avr((90 - R.vrid) * RAD, 9), nordVal: 'rutnat',
      sannNord: avr((90 + (o.konvergens || 0) - R.vrid) * RAD, 9),
      lat: avr(o.lat, 7), lon: avr(o.lon, 7), tidszonMinuter: 60, sommartid: false,
      utsnitt: { bredd: avr(R.bredd), hojd: avr(R.hojd), kontur: R.kontur.map(p => [avr(p[0]), avr(p[1])]) },
    };
  }

  // ------------------------------------------------------------------
  // Ortofotot i Archicads axlar
  // ------------------------------------------------------------------
  /**
   * Bildens storlek och avbildningen från ortofotot (zonens bild: övre vänstra hörnet x0k, y1k, pixeln s)
   * till den nya bilden, som canvasens setTransform(a, b, c, d, e, f): (u, v) → (a u + c v + e, b u + d v + f).
   * Den nya bilden täcker [0, bredd] × [0, hojd] i Archicads koordinater, rad 0 överst.
   */
  function bildAvbildning(R, orto) {
    const s2 = Math.max(orto.s, R.bredd / BILD_MAX, R.hojd / BILD_MAX);
    const W = Math.max(1, Math.round(R.bredd / s2)), H = Math.max(1, Math.round(R.hojd / s2));
    const sx = R.bredd / W, sy = R.hojd / H;
    // (u, v) i ortofotot → zonen → Archicad → nya pixlar; allt är affint, så tre punkter räcker
    const x0k = orto.x0 - orto.s / 2, y1k = orto.y1 + orto.s / 2;
    const ut = (u, v) => { const [x, y] = R.tillAc(x0k + u * orto.s, y1k - v * orto.s); return [x / sx, (R.hojd - y) / sy]; };
    const o = ut(0, 0), ex = ut(1, 0), ey = ut(0, 1);
    return { W, H, pixel: avr(sx, 4), matris: [ex[0] - o[0], ex[1] - o[1], ey[0] - o[0], ey[1] - o[1], o[0], o[1]] };
  }

  // ------------------------------------------------------------------
  // Marken som TIN (RTIN: högerställda trianglar som delas där felet är för stort)
  // ------------------------------------------------------------------
  /** Fyller tomma noder (NaN) med närmaste värde i raden, sedan i kolumnen, sist medelvärdet. */
  function fyllTomma(g) {
    const { W, H } = g, z = Float32Array.from(g.z);
    let sum = 0, st = 0;
    for (let k = 0; k < z.length; k++) if (z[k] === z[k]) { sum += z[k]; st++; }
    if (st === z.length) return z;
    const medel = st ? sum / st : 0;
    for (let j = 0; j < H; j++) {
      let senast = NaN;
      for (let i = 0; i < W; i++) { const k = j * W + i; if (z[k] === z[k]) senast = z[k]; else if (senast === senast) z[k] = senast; }
      senast = NaN;
      for (let i = W - 1; i >= 0; i--) { const k = j * W + i; if (z[k] === z[k]) senast = z[k]; else if (senast === senast) z[k] = senast; }
    }
    for (let k = 0; k < z.length; k++) if (z[k] !== z[k]) z[k] = medel;
    return z;
  }
  /** Rutnätets noder inom ringarna (zonens koordinater), utvidgat med m meter. */
  function tomtMask(g, ringar, m) {
    const { W, H, s, x0, y1 } = g, mask = new Uint8Array(W * H);
    if (!ringar || !ringar.length) return mask;
    for (let j = 0; j < H; j++) {
      const y = y1 - j * s, xs = [];
      for (const p of ringar) for (let a = 0; a < p.length; a++) {
        const A = p[a], B = p[(a + 1) % p.length];
        if ((A[1] > y) !== (B[1] > y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - x0) / s)), i1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / s));
        for (let i = i0; i <= i1; i++) mask[j * W + i] = 1;
      }
    }
    const n = Math.round(m / s);
    if (n < 1) return mask;
    // utvidga med en kvadrat (rader, sedan kolumner)
    const tmp = new Uint8Array(W * H), ut = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
      let senast = -1e9;
      for (let i = 0; i < W; i++) { if (mask[j * W + i]) senast = i; if (i - senast <= n) tmp[j * W + i] = 1; }
      senast = 1e9;
      for (let i = W - 1; i >= 0; i--) { if (mask[j * W + i]) senast = i; if (senast - i <= n) tmp[j * W + i] = 1; }
    }
    for (let i = 0; i < W; i++) {
      let senast = -1e9;
      for (let j = 0; j < H; j++) { if (tmp[j * W + i]) senast = j; if (j - senast <= n) ut[j * W + i] = 1; }
      senast = 1e9;
      for (let j = H - 1; j >= 0; j--) { if (tmp[j * W + i]) senast = j; if (senast - j <= n) ut[j * W + i] = 1; }
    }
    return ut;
  }
  /** Douglas–Peucker på en profil [[d, z]]: höjdfelet mot den raka linjen. Ger index som behålls. */
  function forenklaProfil(p, tol) {
    const n = p.length, keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let max = -1, idx = -1;
      for (let k = a + 1; k < b; k++) {
        const t = (p[k][0] - p[a][0]) / ((p[b][0] - p[a][0]) || 1), z = p[a][1] + t * (p[b][1] - p[a][1]);
        const e = Math.abs(z - p[k][1]) - tol(k);
        if (e > max) { max = e; idx = k; }
      }
      if (idx >= 0 && max > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
    }
    const ut = [];
    for (let k = 0; k < n; k++) if (keep[k]) ut.push(k);
    return ut;
  }

  /**
   * Förenklad markmodell. g: rutnätet ({ W, H, s, x0, y1, z }, rad 0 norr, RH 2000), R: ramen,
   * opt: { tomt: [ringar i zonen], felTomt, felUte, tak }.
   * Ger { kontur: [[x, y, z]], punkter: [[x, y, z]], antal, felTomt, felUte, skala, maxFel } i Archicads
   * koordinater (z = RH 2000 − Z0). skala > 1 betyder att felgränserna fick höjas för att hålla taket.
   */
  function tin(g, R, opt = {}) {
    const felTomt = opt.felTomt || FELGRANS.tomt, felUte = opt.felUte || FELGRANS.ute;
    const tak = Math.max(100, Math.min(TAK_MAX, opt.tak || TAK));
    const { W, H } = g, z = fyllTomma(g);
    let k = 0;
    while ((1 << k) + 1 < Math.max(W, H)) k++;
    const M = 1 << k, N = M + 1;
    // höjderna i ett kvadratiskt rutnät 2^k + 1; utanför det riktiga rutnätet upprepas kanten
    const t = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) t[y * N + x] = z[Math.min(y, H - 1) * W + Math.min(x, W - 1)];
    const fel = new Float32Array(N * N);
    // felet i hypotenusans mitt: avvikelsen där, och det största felet i trianglarna under
    const rakna = (ax, ay, bx, by, cx, cy) => {
      if (Math.abs(ax - cx) + Math.abs(ay - cy) <= 1) return;
      const mx = (ax + bx) >> 1, my = (ay + by) >> 1, mi = my * N + mx;
      let e = Math.abs((t[ay * N + ax] + t[by * N + bx]) / 2 - t[mi]);
      rakna(cx, cy, ax, ay, mx, my); rakna(bx, by, cx, cy, mx, my);
      if (Math.abs(cx - mx) + Math.abs(cy - my) > 1) {
        e = Math.max(e, fel[((cy + ay) >> 1) * N + ((cx + ax) >> 1)], fel[((by + cy) >> 1) * N + ((bx + cx) >> 1)]);
      }
      if (e > fel[mi]) fel[mi] = e;
    };
    rakna(0, 0, M, M, M, 0); rakna(M, M, 0, 0, 0, M);
    const mask = tomtMask(g, opt.tomt, TOMT_MARGINAL);
    const grans = (x, y) => (mask[Math.min(y, H - 1) * W + Math.min(x, W - 1)] ? felTomt : felUte);
    const vald = new Uint8Array(N * N);
    const samla = (f) => {
      vald.fill(0);
      const steg = (ax, ay, bx, by, cx, cy) => {
        if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1) {
          const mx = (ax + bx) >> 1, my = (ay + by) >> 1;
          if (fel[my * N + mx] > grans(mx, my) * f) { steg(cx, cy, ax, ay, mx, my); steg(bx, by, cx, cy, mx, my); return; }
        }
        vald[ay * N + ax] = 1; vald[by * N + bx] = 1; vald[cy * N + cx] = 1;
      };
      steg(0, 0, M, M, M, 0); steg(M, M, 0, 0, 0, M);
    };
    const inre = () => { let n = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (vald[y * N + x]) n++; return n; };
    // konturen: rutnätets kant, förenklad med samma felgränser
    const kantIdx = [];
    for (let i = 0; i < W; i++) kantIdx.push([i, H - 1]);
    for (let j = H - 2; j >= 0; j--) kantIdx.push([W - 1, j]);
    for (let i = W - 2; i >= 0; i--) kantIdx.push([i, 0]);
    for (let j = 1; j < H - 1; j++) kantIdx.push([0, j]);
    const horn = [0, W - 1, W - 1 + H - 1, 2 * (W - 1) + H - 1];
    const konturFor = f => {
      const ut = [];
      for (let h = 0; h < 4; h++) {
        const a = horn[h], b = h < 3 ? horn[h + 1] : kantIdx.length;
        const sida = [];
        for (let q = a; q <= b; q++) sida.push(kantIdx[q % kantIdx.length]);
        const prof = sida.map(([i, j], q) => [q, z[j * W + i]]);
        for (const q of forenklaProfil(prof, q => grans(sida[q][0], sida[q][1]) * f).slice(0, -1)) ut.push(sida[q]);
      }
      return ut;
    };
    let f = 1;
    samla(f);
    let kontur = konturFor(f), antal = inre() + kontur.length;
    if (antal > tak) {
      // höj felgränserna tills punkterna ryms (bisektion på en gemensam faktor)
      let lo = 1, hi = 2;
      for (;;) { samla(hi); if (inre() + konturFor(hi).length <= tak || hi > 1e4) break; lo = hi; hi *= 2; }
      for (let it = 0; it < 18; it++) { const mid = (lo + hi) / 2; samla(mid); if (inre() + konturFor(mid).length <= tak) hi = mid; else lo = mid; }
      f = hi; samla(f); kontur = konturFor(f); antal = inre() + kontur.length;
    }
    const pt = (i, j) => { const [x, y] = R.tillAc(g.x0 + i * g.s, g.y1 - j * g.s); return [avr(x), avr(y), avr(z[j * W + i] - R.Z0)]; };
    const punkter = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (vald[y * N + x]) punkter.push(pt(x, y));
    const konturP = kontur.map(([i, j]) => pt(i, j));
    let minZ = Infinity, maxZ = -Infinity;
    for (const q of punkter.concat(konturP)) { if (q[2] < minZ) minZ = q[2]; if (q[2] > maxZ) maxZ = q[2]; }
    return {
      kontur: konturP, punkter, antal,
      felTomt: avr(felTomt * f, 3), felUte: avr(felUte * f, 3), skala: avr(f, 3), tak, minZ: avr(minZ), maxZ: avr(maxZ),
    };
  }

  // ------------------------------------------------------------------
  // Vattenytor: vattnet i utsnittet som slutna ytor med nivå ur markmodellen
  // ------------------------------------------------------------------
  const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const A = p[i], B = p[(i + 1) % p.length]; a += A[0] * B[1] - B[0] * A[1]; } return a / 2; };
  /**
   * r: utsnittet, vatten: [{ id, typ, namn, yta, sluten, inre, pts, kalla }] i zonen (marktäcket och OSM),
   * dem: rutnätet. Ger [{ ringar (första yttre, resten öar), niva (RH 2000), namn, typ, kalla, yta }] i zonen.
   * Vattnet ritas i ett rutnät över utsnittet (klippta stränder som i strandskyddet, Platsanalys.fyllKlipptVatten),
   * delas i sammanhängande ytor och spåras som ringar. Nivån är medianen av markmodellen i ytan.
   */
  function vattenYtor(r, vatten, dem) {
    const ytor = (vatten || []).filter(v => v && v.yta && v.pts && v.pts.length >= 2);
    if (!ytor.length) return [];
    const bx = r.xmax - r.xmin, by = r.ymax - r.ymin;
    const s = Math.max(0.5, Math.ceil(Math.sqrt(bx * by / 1e6) * 2) / 2);
    const W = Math.ceil(bx / s) + 3, H = Math.ceil(by / s) + 3, x0 = r.xmin - s, y1 = r.ymax + s;
    const g = { W, H, s, x0, y1 };
    const alla = new Uint8Array(W * H);
    // per vatten (id), som i strandskyddet: hela ringar jämnt–udda (öar blir land), klippta stränder med väggar
    const grupper = new Map();
    ytor.forEach((v, nr) => { const id = v.id != null ? String(v.id) : '#' + nr; if (!grupper.has(id)) grupper.set(id, []); grupper.get(id).push(v); });
    const mitt = [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2];
    let ofyllda = 0;
    const fyllda = [];   // [{ lista, mask }]: vilka rutor varje vatten fyllde, för namnet och källan
    // OpenStreetMap först (har öarna); marktäckets yta (bara yttre ringen) bara där OSM inte redan har vattnet
    const lm = lista => lista.every(v => v.kalla === 'marktäcke');
    const ordning = [...grupper.values()].sort((a, b) => lm(a) - lm(b));
    for (const lista of ordning) {
      const hela = lista.filter(v => v.sluten !== false && v.pts.length > 2).map(v => v.pts);
      const klippta = lista.filter(v => v.sluten === false).map(v => v.pts);
      const f = new Float64Array(W * H).fill(1);
      if (klippta.length) {
        if (!P().fyllKlipptVatten(f, g, klippta, mitt, hela, dem)) { ofyllda++; continue; }
      } else {
        for (let j = 0; j < H; j++) {
          const y = y1 - j * s, xs = [];
          for (const p of hela) for (let a = 0; a < p.length; a++) {
            const A = p[a], B = p[(a + 1) % p.length];
            if ((A[1] > y) !== (B[1] > y)) xs.push(A[0] + (y - A[1]) * (B[0] - A[0]) / (B[1] - A[1]));
          }
          xs.sort((a, b) => a - b);
          for (let k = 0; k + 1 < xs.length; k += 2) {
            const i0 = Math.max(0, Math.ceil((xs[k] - x0) / s)), i1 = Math.min(W - 1, Math.floor((xs[k + 1] - x0) / s));
            for (let i = i0; i <= i1; i++) f[j * W + i] = 0;
          }
        }
      }
      const mask = new Uint8Array(W * H);
      let n = 0, redan = 0;
      for (let k = 0; k < W * H; k++) if (f[k] === 0) { mask[k] = 1; n++; if (alla[k]) redan++; }
      if (lm(lista) && n && redan / n > 0.3) { fyllda.push({ lista, mask }); continue; }   // samma vatten, men OSM:s form
      for (let k = 0; k < W * H; k++) if (mask[k]) alla[k] = 1;
      fyllda.push({ lista, mask });
    }
    // bara inom utsnittet: ramen runt om är land
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = x0 + i * s, y = y1 - j * s;
      if (x < r.xmin || x > r.xmax || y < r.ymin || y > r.ymax) alla[j * W + i] = 0;
    }
    // sammanhängande ytor (4-grannar)
    const etikett = new Int32Array(W * H).fill(-1), ko = new Int32Array(W * H);
    const delar = [];
    for (let start = 0; start < W * H; start++) {
      if (!alla[start] || etikett[start] >= 0) continue;
      const nr = delar.length; let h = 0, t = 0; ko[t++] = start; etikett[start] = nr;
      while (h < t) {
        const k = ko[h++], i = k % W, j = (k - i) / W;
        const prova = q => { if (alla[q] && etikett[q] < 0) { etikett[q] = nr; ko[t++] = q; } };
        if (i > 0) prova(k - 1); if (i + 1 < W) prova(k + 1); if (j > 0) prova(k - W); if (j + 1 < H) prova(k + W);
      }
      delar.push(t);
    }
    const ut = [];
    delar.forEach((antal, nr) => {
      if (antal * s * s < MIN_VATTEN) return;
      const z = new Float32Array(W * H);
      for (let k = 0; k < W * H; k++) z[k] = etikett[k] === nr ? 1 : 0;
      const ringar = T().kurvorForNiva({ W, H, s, x0, y1, z }, 0.5)
        .map(l => { let p = l.pts; if (p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-6) p = p.slice(0, -1); return T().forenkla(p.concat([p[0]]), s / 2).slice(0, -1); })
        .filter(p => p.length >= 3)
        .sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
      if (!ringar.length) return;
      // yttre ringen moturs, öarna medurs
      const ringarO = ringar.map((p, i) => ((area(p) > 0) === (i === 0) ? p : p.slice().reverse()));
      // nivån: medianen av markmodellen i ytan
      const hojder = [];
      if (dem) {
        const steg = Math.max(1, Math.round(s / dem.s));
        for (let j = 0; j < dem.H; j += steg) for (let i = 0; i < dem.W; i += steg) {
          const zz = dem.z[j * dem.W + i];
          if (zz !== zz) continue;
          const gi = Math.round((dem.x0 + i * dem.s - x0) / s), gj = Math.round((y1 - (dem.y1 - j * dem.s)) / s);
          if (gi >= 0 && gi < W && gj >= 0 && gj < H && etikett[gj * W + gi] === nr) hojder.push(zz);
        }
      }
      hojder.sort((a, b) => a - b);
      const niva = hojder.length ? hojder[Math.floor(hojder.length / 2)] : null;
      // namnet och källan ur de vatten som fyllde rutor i ytan (det som fyllde mest först)
      const med = fyllda.map(f => { let n = 0; for (let k = 0; k < f.mask.length; k++) if (f.mask[k] && etikett[k] === nr) n++; return { lista: f.lista, n }; })
        .filter(f => f.n).sort((a, b) => b.n - a.n).flatMap(f => f.lista);
      const traff = med.filter(v => v.namn);
      const kallor = [...new Set(med.map(v => (v.kalla === 'marktäcke' ? 'lm' : 'osm')))];
      // ringarna hålls inom utsnittet (konturen går mitt mellan rutorna)
      ut.push({
        ringar: ringarO.map(p => p.map(q => [avr(Math.min(r.xmax, Math.max(r.xmin, q[0]))), avr(Math.min(r.ymax, Math.max(r.ymin, q[1])))])),
        niva: niva == null ? null : avr(niva, 2),
        namn: traff.length ? traff[0].namn : '', typ: (traff[0] || med[0] || {}).typ || 'sjö',
        kalla: kallor.length ? kallor.join(',') : 'osm', yta: avr(Math.abs(area(ringarO[0])) - ringarO.slice(1).reduce((a, p) => a + Math.abs(area(p)), 0), 1),
      });
    });
    if (ofyllda) ut.ofyllda = ofyllda;
    return ut;
  }

  // ------------------------------------------------------------------
  // Byggnader och kroppar som trianglar
  // ------------------------------------------------------------------
  /**
   * Trianglar (pos x, y, z i zonen och RH 2000, index) → { punkter: [[x, y, z]], trianglar: [[a, b, c]] } i
   * Archicads koordinater, med gemensamma hörn (inom en millimeter) och utan trianglar som är för små.
   */
  function modell(meshar, R) {
    const punkter = [], trianglar = [], nyckel = new Map();
    const id = (x, y, z) => {
      const [ax, ay] = R.tillAc(x, y), p = [avr(ax), avr(ay), avr(z - R.Z0)];
      const k = p.join(',');
      if (!nyckel.has(k)) { nyckel.set(k, punkter.length); punkter.push(p); }
      return nyckel.get(k);
    };
    for (const m of meshar) {
      if (!m || !m.pos || !m.index) continue;
      for (let i = 0; i + 2 < m.index.length; i += 3) {
        const q = [m.index[i], m.index[i + 1], m.index[i + 2]].map(n => id(m.pos[n * 3], m.pos[n * 3 + 1], m.pos[n * 3 + 2]));
        if (q[0] === q[1] || q[1] === q[2] || q[0] === q[2]) continue;
        const [a, b, c] = q.map(n => punkter[n]);
        const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
        const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
        const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.hypot(nx, ny, nz) < 1e-6) continue;
        trianglar.push(q);
      }
    }
    return { punkter, trianglar, ytor: ytorAv(punkter, trianglar) };
  }
  /**
   * Trianglar som ligger i samma plan och hänger ihop slås ihop till ytor (morfens polygoner), så att Archicad
   * inte ritar triangelkanterna: { yttre: [punkternas index, moturs sett utifrån], hal: [[medurs]] }.
   */
  function ytorAv(punkter, trianglar) {
    const n = trianglar.length, plan = trianglar.map(([a, b, c]) => {
      const A = punkter[a], B = punkter[b], C = punkter[c];
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nn);
      const N = nn.map(x => x / l);
      return { N, d: N[0] * A[0] + N[1] * A[1] + N[2] * A[2] };
    });
    const forald = Int32Array.from({ length: n }, (_, i) => i);
    const rot = i => { while (forald[i] !== i) { forald[i] = forald[forald[i]]; i = forald[i]; } return i; };
    const kant = new Map();
    trianglar.forEach((t, i) => { for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; if (!kant.has(key)) kant.set(key, []); kant.get(key).push(i); } });
    for (const lista of kant.values()) {
      if (lista.length !== 2) continue;
      const [i, j] = lista, P = plan[i], Q = plan[j];
      if (P.N[0] * Q.N[0] + P.N[1] * Q.N[1] + P.N[2] * Q.N[2] > 0.99996 && Math.abs(P.d - Q.d) < 0.01) forald[rot(i)] = rot(j);
    }
    const grupper = new Map();
    for (let i = 0; i < n; i++) { const r = rot(i); if (!grupper.has(r)) grupper.set(r, []); grupper.get(r).push(i); }
    const ytor = [];
    for (const lista of grupper.values()) {
      // kanterna som bara en triangel i gruppen har, i triangelns riktning, blir slingor
      const riktade = new Map();
      for (const i of lista) { const t = trianglar[i]; for (let k = 0; k < 3; k++) riktade.set(t[k] + ',' + t[(k + 1) % 3], [t[k], t[(k + 1) % 3]]); }
      const fran = new Map();
      for (const [key, [a, b]] of riktade) if (!riktade.has(b + ',' + a)) { if (!fran.has(a)) fran.set(a, []); fran.get(a).push(b); }
      const slingor = [];
      for (const start of [...fran.keys()]) {
        while (fran.has(start) && fran.get(start).length) {
          const slinga = [start];
          let p = fran.get(start).pop();
          let varv = 0;
          while (p !== start && varv++ < 100000) {
            slinga.push(p);
            const ut = fran.get(p);
            if (!ut || !ut.length) break;
            p = ut.pop();
          }
          if (p === start && slinga.length >= 3) slingor.push(slinga);
        }
      }
      if (!slingor.length) continue;
      // arean i planet (med normalen): positiv = yttre
      const N = plan[lista[0]].N;
      const yta = sl => { let x = 0, y = 0, z = 0; for (let k = 0; k < sl.length; k++) { const A = punkter[sl[k]], B = punkter[sl[(k + 1) % sl.length]]; x += A[1] * B[2] - A[2] * B[1]; y += A[2] * B[0] - A[0] * B[2]; z += A[0] * B[1] - A[1] * B[0]; } return (x * N[0] + y * N[1] + z * N[2]) / 2; };
      const yttre = slingor.filter(sl => yta(sl) > 0), hal = slingor.filter(sl => yta(sl) <= 0);
      if (yttre.length === 1) ytor.push(hal.length ? { yttre: yttre[0], hal } : { yttre: yttre[0] });
      else for (const i of lista) ytor.push({ yttre: trianglar[i].slice() });   // ovanligt: trianglarna var för sig
    }
    return ytor;
  }

  // ------------------------------------------------------------------
  // Paketet
  // ------------------------------------------------------------------
  /**
   * paket: platspaketet (Utbyte.platspaket); o: { ram, tal, tin, vatten (vattenYtor), strandlinje
   * ([{ pts, namn, kalla }] i zonen), byggnadsmodeller ([{ id, namn, typ, roll, status, meshar }]), ortofoto
   * ({ fil, pixel } eller null) }. Ger paketet med fälten för Archicad, utan rutnätet och ortofotots data-URL
   * (bilden ligger bredvid). Platspaketets äldre fält står kvar i zonens koordinater.
   */
  function paket(paket, o) {
    const R = o.ram, p = Object.assign({}, paket);
    if (p.terrang) { p.terrang = Object.assign({}, p.terrang); delete p.terrang.rutnat; }
    if (p.ortofoto) { p.ortofoto = Object.assign({}, p.ortofoto); delete p.ortofoto.bild; }
    p.archicad = Object.assign({}, o.tal, {
      ortofoto: o.ortofoto ? { fil: o.ortofoto.fil, bredd: avr(R.bredd), hojd: avr(R.hojd), pixel: o.ortofoto.pixel, ar: o.ortofoto.ar || null } : null,
      koordinater: 'Fälten terrangTin, vatten, strandlinje och byggnadsmodeller är i Archicads koordinater (meter, z = RH 2000 − origo.Z). De andra fälten är i zonen, som i platspaketet.',
    });
    if (o.tin) p.terrangTin = o.tin;
    if (o.vatten && o.vatten.length) {
      p.vatten = o.vatten.map(v => ({ namn: v.namn, typ: v.typ, kalla: v.kalla, niva: v.niva, nivaLokal: v.niva == null ? null : avr(v.niva - R.Z0, 3), yta: v.yta,
        ringar: v.ringar.map(ring => ring.map(q => R.tillAc(q[0], q[1]).map(c => avr(c)))) }));
    }
    if (o.strandlinje && o.strandlinje.length) {
      p.strandlinje = o.strandlinje.map(l => ({ namn: l.namn || '', kalla: l.kalla || '', sluten: !!l.sluten, pts: l.pts.map(q => R.tillAc(q[0], q[1]).map(c => avr(c))) }));
    }
    if (o.byggnadsmodeller && o.byggnadsmodeller.length) {
      p.byggnadsmodeller = o.byggnadsmodeller.map(b => {
        const m = modell(b.meshar, R);
        return { id: String(b.id), namn: b.namn || '', typ: b.typ || '', roll: b.roll || 'befintlig', status: b.status || 'befintlig', punkter: m.punkter, ytor: m.ytor };
      }).filter(b => b.ytor.length);
    }
    return p;
  }

  /** Text till zip-filen: vad mappen är och hur den läses in. */
  function lasMig(o) {
    const t = o.tal, rad = [];
    rad.push('PLATSEN FÖR ARCHICAD (Höjdkurvor ' + (o.version || '') + ')', '',
      'Mappen läses av skriptet Höjdkurvor för Archicad, som körs med tillägget Tapir i Archicad 29 eller 30.', '',
      'INSTALLERA (en gång)',
      '1. Installera Tapir: https://github.com/ENZYME-APD/tapir-archicad-automation (Tapir Installer).',
      '2. I Archicad: Window > Palettes > Tapir Palette. Klicka på kugghjulet (Script Manager),',
      '   Add scripts > A GitHub repository: agrellarkitektur/hojdkurvor, mappen archicad.',
      '', 'LÄSA IN PLATSEN',
      '1. Packa upp zip-filen. Öppna (helst) ett nytt projekt.',
      '2. Kör Höjdkurvor – läs in platsen i Tapir-paletten och välj plats.json i den här mappen.',
      '   Skriptet ändrar projektets plats (survey point, georeferering, nord och platsen för solen).',
      '3. Allt hamnar på lager som börjar med HK. Kör skriptet igen med en ny plats.json:',
      '   elementen från förra gången byts ut. Det du har ritat själv rörs inte.',
      '', 'BYTA TRÄDEN MOT PROXIES (till exempel Enscape-träd)',
      '1. Visa lagret HK Proxies och lägg ett exemplar av varje proxy du vill använda där. Dölj lagret igen.',
      '2. Kör Höjdkurvor – byt till proxies i Tapir-paletten och kryssa i vilka proxies varje trädsort ska få.',
      '3. Proxyerna hamnar på HK Träd proxy, skalade till trädens höjd. De enkla träden ligger kvar på HK Träd.',
      '   Kör skriptet igen efter en ny inläsning, eller för att byta proxies; valet sparas i projektet.',
      '', 'PLACERINGEN',
      `  Projektets origo (survey point): E ${t.origo.E.toFixed(3)}, N ${t.origo.N.toFixed(3)}, höjd ${t.origo.Z.toFixed(3)} (RH 2000) i ${t.zonNamn} (${t.crs}).`,
      `  Nord i Archicad: kartans nord (rutnätsnord), ${(t.nord / RAD).toFixed(4)}° från x-axeln. Solen blir ungefär`,
      `  ${Math.abs(t.sannNord - t.nord) / RAD < 0.005 ? '0' : (Math.abs(t.sannNord - t.nord) / RAD).toFixed(2)}° fel (skillnaden mot sann nord), några minuter i en solstudie.`,
      `  Ritningen är vriden ${t.vridning}° (som DXF-filerna med _lokal).`,
      t.origo.lokal[0] || t.origo.lokal[1]
        ? `  OBS: Archicads origo ligger i utsnittets nedre vänstra hörn, lokalt X = ${t.origo.lokal[0].toFixed(3)}, Y = ${t.origo.lokal[1].toFixed(3)}. Lägger du in de lokala DXF-filerna: flytta dem med (${(-t.origo.lokal[0]).toFixed(3)}, ${(-t.origo.lokal[1]).toFixed(3)}).`
        : '  Archicads koordinater är desamma som i DXF-filerna med _lokal.',
      '', 'FILER',
      '  plats.json          platsen: mark, byggnader, gränser, träd, vatten, placering',
      o.ortofoto ? '  ortofoto_lokal.jpg  ortofotot, läggs som yta på marken' : '  (inget ortofoto: kryssa i Ortofoto om du vill ha det på marken)',
      '', 'Data: Lantmäteriet (CC BY 4.0) och OpenStreetMap-bidragsgivare (ODbL), se plats.json.', '');
    return rad.join('\r\n');
  }

  return { VERSION, FELGRANS, TAK, TAK_MAX, TAK_VAL, BILD_MAX, ram, tal, bildAvbildning, tin, tomtMask, vattenYtor, modell, paket, lasMig };
}));
