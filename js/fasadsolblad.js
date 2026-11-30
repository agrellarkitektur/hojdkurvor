// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Sol på fasaderna som PDF (0.15.0): A3 liggande, med
 *   0. (0.16.1) en översikt: byggnaderna i 3D från två håll med summan på fasaderna, en nyckelplan och ett kort
 *      per fasad (kropp och väderstreck). Fasaderna är numrerade, och numren följer med på alla sidor.
 *   1. staplar per kropp och väderstreck (summa i kWh/m² och högsta samtidiga fasadmedel i W/m²),
 *      en tabell med lokal och samtidig topp och hur mycket skuggningen tar bort,
 *   2. timme × dag per kropp och väderstreck,
 *   3. värsta dygnet per kropp och väderstreck.
 * Beräkningen finns i js/fasadsol.js; här ritas bara. jsPDF via Utskrift.nyttDokument.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./utskrift.js'), require('./fasadsol.js'), require('./volym3d.js'));
  else root.Fasadsolblad = factory(root.Utskrift, root.Fasadsol, root.Volym3D);
}(typeof self !== 'undefined' ? self : this, function (U, Fs, V3) {
  'use strict';
  const M = U.MARG, Fa = U.F;
  const MANAD = ['jan', 'feb', 'mars', 'april', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const tal = (v, d = 0) => Number(v).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const narText = n => (n ? `${n.dag.dag} ${MANAD[n.dag.man - 1]} kl. ${String(n.tim).padStart(2, '0')}–${String(n.tim + 1).padStart(2, '0')}` : '–');
  const RAD = Math.PI / 180;
  const ytaMt = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += (p[i][0] - p[0][0]) * (q[1] - p[0][1]) - (q[0] - p[0][0]) * (p[i][1] - p[0][1]); } return a; };
  const moturs = p => (ytaMt(p) < 0 ? p.slice().reverse() : p);
  /**
   * Delar en triangel (tre punkter i 3D) i fyra vid kanternas mitt tills ingen kant är längre än max. f = en flagga per
   * kant (kanten i → i+1); de nya kanterna inne i triangeln får false. Ger [{ q, f }].
   */
  function delaTriangel(q, f, max, djup = 0) {
    const l = i => Math.hypot(...q[i].map((c, j) => c - q[(i + 1) % 3][j]));
    if (djup > 6 || Math.max(l(0), l(1), l(2)) <= max) return [{ q, f }];
    const m = i => q[i].map((c, j) => (c + q[(i + 1) % 3][j]) / 2), [m0, m1, m2] = [m(0), m(1), m(2)];
    return [
      ...delaTriangel([q[0], m0, m2], [f[0], false, f[2]], max, djup + 1),
      ...delaTriangel([m0, q[1], m1], [f[0], f[1], false], max, djup + 1),
      ...delaTriangel([m2, m1, q[2]], [false, f[1], f[2]], max, djup + 1),
      ...delaTriangel([m0, m1, m2], [false, false, false], max, djup + 1),
    ];
  }

  /**
   * opt: { res (Fasadsol.berakna), titel: { projekt, kommun, system }, fonter, notis: [text],
   *        punkter (Fasadsol.punkter, för översikten), volymer (kropparna som räknades, 0.16.1) }.
   * Utan punkter och volymer blir det ingen översiktssida.
   * Ger PDF:en som ArrayBuffer (eller dokumentet med opt.dok).
   */
  function blad(opt) {
    const res = opt.res, PW = 420, PH = 297;
    // opt.sammanfattning = { dok, ruta } (0.16.7, CG): en sammanfattning på ett blad i platsanalysen, i rutan
    const sf = opt.sammanfattning || null;
    const { doc, font, mono } = sf ? sf.dok : U.nyttDokument('a3', true, opt.fonter);
    if (!sf) doc.setProperties({ title: `Sol på fasaderna ${opt.titel.projekt || ''}`.trim(), creator: 'Höjdkurvor' });
    const text = (s, x, y, pt, o = {}) => {
      doc.setFont(o.mono ? mono : font, o.mono ? 'normal' : (o.vikt || 'normal')); doc.setFontSize(pt);
      doc.setTextColor(...(o.farg || Fa.blck)); doc.text(String(s), x, y, { align: o.ha || 'left', baseline: o.va || 'middle', angle: o.vinkel || 0 });
    };
    const period = Fs.PERIODER[res.period].namn, tid = Fs.TIDER[res.tid].namn;
    let sida = 0;
    const huvud = (rubrik, under) => {
      if (sida++) doc.addPage('a3', 'landscape');
      text(`${rubrik}${opt.titel.projekt ? ' – ' + opt.titel.projekt : ''}`, M, M + 4, 16, { vikt: 'bold' });
      text(under || [opt.titel.kommun, opt.titel.system, `${period} ${res.ar}, ${tid}, klar himmel`].filter(Boolean).join('. '), M, M + 11, 7.5);
      U.marke(doc, PW - M - 30, PH - M - 4.6, 4.5, Fa.blck, Fa.annot);
      doc.setFont(font, 'bold'); doc.setFontSize(8);
      U.ordbild(doc, PW - M - 24.4, PH - M - 1.8);
      text(`Sida ${sida}`, PW - M - 34, PH - M - 1.8, 6.5, { ha: 'right', farg: Fa.gra });
    };
    const fyll = rgb => { doc.setFillColor(...rgb); };
    const skalstock = (x, y, w, h, [a, b], enhet) => {
      const n = 40;
      for (let i = 0; i < n; i++) { fyll(Fs.farg((i + 0.5) / n)); doc.rect(x + i * w / n, y, w / n + 0.05, h, 'F'); }
      doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.1); doc.rect(x, y, w, h, 'S');
      for (let k = 0; k <= 4; k++) text(tal(a + (b - a) * k / 4), x + w * k / 4, y + h + 2.5, 6, { ha: 'center' });
      text(enhet, x + w + 2, y + h / 2, 6.5);
    };

    const SK = Fs.skala(res);
    // --- 0. Översikt (0.16.1): numrerade fasader, 3D från två håll med summan på fasaderna, nyckelplan och ett kort per fasad
    const nummer = new Map(res.grupper.map((g, i) => [g, i + 1]));
    const gruppNamn = g => `${g.namn}, ${Fs.STRECK_NAMN[g.streck]}`;
    const gruppFor = f => res.grupper.find(g => g.volym === f.volym && g.streck === f.streck);
    const badge = (x, y, n, r = 2.6) => {
      fyll(Fa.annot); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.35); doc.circle(x, y, r, 'FD');
      text(String(n), x, y + 0.1, r > 2.4 ? 7.5 : 6.2, { ha: 'center', vikt: 'bold', farg: [255, 255, 255] });
    };
    if (sf) { sammanfattning(sf.ruta); return null; }
    /**
     * Sammanfattningen i platsanalysen: 3D från sydväst, nyckelplanen och en tabell med en rad per fasad
     * (nummer, summa, samtidig topp, skugga). Hela redovisningen finns i fasadsol/…_sol_pa_fasader.pdf.
     */
    function sammanfattning(ru) {
      const harVy = opt.punkter && opt.volymer && opt.punkter.length;
      // båda vyerna, från sydväst och från nordost (0.16.8, FB), och nyckelplanen
      const tw = 128, vw = (ru.w - tw - 12) / 3 - 2;
      const VY = ru.h - 16;
      if (harVy) {
        axonometri({ x: ru.x, y: ru.y, w: vw, h: VY }, 45, 'Från sydväst');
        axonometri({ x: ru.x + vw + 4, y: ru.y, w: vw, h: VY }, 225, 'Från nordost');
        nyckelplan({ x: ru.x + 2 * (vw + 4), y: ru.y, w: vw, h: VY });
        skalstock(ru.x + 4, ru.y + VY + 3, Math.min(110, vw * 2 - 30), 3, SK.summa, 'kWh/m² under perioden (fasadens färg)');
      }
      // tabellen
      const tx = ru.x + ru.w - tw;
      let y = ru.y + 4;
      text(`${period} ${res.ar}, ${tid}, klar himmel`, tx, y, 7, { farg: Fa.gra }); y += 7;
      // med träden (0.16.8) en kolumn till: summan med träden
      const mt = !!res.trad;
      const kol = mt ? [tx + 9, tx + 56, tx + 76, tx + 94, tx + 112, tx + tw] : [tx + 9, tx + 70, tx + 92, tx + 112, tx + tw];
      text('Fasad', kol[0], y, 6, { farg: Fa.gra });
      text('kWh/m²', kol[2], y, 6, { ha: 'right', farg: Fa.gra });
      if (mt) text('Med träd', kol[3], y, 6, { ha: 'right', farg: Fa.gra });
      text('Topp W/m²', kol[mt ? 4 : 3], y, 6, { ha: 'right', farg: Fa.gra });
      text('Skugga', kol[mt ? 5 : 4], y, 6, { ha: 'right', farg: Fa.gra });
      y += 3; doc.setDrawColor(...Fa.ljus); doc.setLineWidth(0.2); doc.line(tx, y, tx + tw, y); y += 3.5;
      const radH = 5.6, ryms = Math.max(1, Math.floor((ru.y + ru.h - 30 - y) / radH));
      const visa = res.grupper.length > ryms ? res.grupper.slice(0, ryms - 1) : res.grupper;
      for (const g of visa) {
        badge(tx + 3, y, nummer.get(g), 2.2);
        const namn = doc.splitTextToSize(gruppNamn(g), mt ? 44 : 58)[0];
        text(namn, kol[0], y, 7);
        fyll(Fs.farg(g.summa / SK.summa[1])); doc.rect(kol[1], y - 1.6, 5, 3.2, 'F');
        text(tal(g.summa), kol[2], y, 7.5, { ha: 'right', vikt: 'bold' });
        if (mt) text(g.medTrad ? tal(g.medTrad.summa) : '–', kol[3], y, 7.5, { ha: 'right', vikt: 'bold' });
        text(tal(g.samtidig), kol[mt ? 4 : 3], y, 7, { ha: 'right' });
        const sk = (g.skuggning.volymer + g.skuggning.omgivning) * 100;
        text(`${tal(sk)} %`, kol[mt ? 5 : 4], y, 7, { ha: 'right' });
        y += radH;
      }
      if (visa.length < res.grupper.length) { text(`och ${res.grupper.length - visa.length} fasader till`, kol[0], y, 7, { farg: Fa.gra }); y += radH; }
      y += 2; doc.setDrawColor(...Fa.ljus); doc.line(tx, y - 3, tx + tw, y - 3);
      const max = res.grupper.reduce((m, g) => (g.samtidig > m.samtidig ? g : m), res.grupper[0]);
      if (max) { text(`Högst samtidig topp: ${nummer.get(max)}, ${gruppNamn(max)}, ${tal(max.samtidig)} W/m²`, tx, y, 6.5); y += 4; if (max.nar) { text(narText(max.nar), tx, y, 6.5, { farg: Fa.gra }); y += 4; } }
      doc.setFont(font, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...Fa.gra);
      const rad = doc.splitTextToSize('Topp = högsta timmedel för hela fasaden (för kylningen). Skugga = så mycket mindre direkt sol fasaden får av andra byggnader och omgivningen. Väggar mot en annan kropp räknas inte.'
        + (mt ? ' kWh/m² är utan träd; Med träd = med träden som kronor som släpper igenom en del av solen. ' + Fs.tradText() : '')
        + ' Hela redovisningen (staplar, timme × dag, värsta dygnet) finns i fasadsol/ i zip-filen.', tw);
      rad.forEach((t, i) => doc.text(t, tx, y + 1 + i * 2.8, { baseline: 'middle' }));
    }
    if (opt.punkter && opt.volymer && opt.punkter.length) {
      huvud('Sol på fasaderna – översikt');
      // fler än 8 fasader: lägre vyer och två rader kort på samma sida
      const tvaRader = res.grupper.length > 8;
      const Y0 = M + 20, VY = tvaRader ? 100 : 150;   // vyernas höjd
      const vy1 = { x: M, y: Y0, w: 132, h: VY }, vy2 = { x: M + 136, y: Y0, w: 132, h: VY }, plan = { x: M + 274, y: Y0, w: PW - 2 * M - 274, h: VY };
      axonometri(vy1, 45, 'Från sydväst');
      axonometri(vy2, 225, 'Från nordost');
      nyckelplan(plan);
      // skalan under vyerna
      skalstock(M + 4, Y0 + VY + 3, 110, 3, SK.summa, 'kWh/m² under perioden (fasadens färg)');
      // korten
      const per = 8, kw = (PW - 2 * M - (per - 1) * 3) / per, KY = Y0 + VY + 16, rader = tvaRader ? 2 : 1;
      const KH = (PH - M - 8 - KY - (rader - 1) * 4) / rader;
      res.grupper.slice(0, per * rader).forEach((g, i) => kort(g, M + (i % per) * (kw + 3), KY + Math.floor(i / per) * (KH + 4), kw, KH));
      // byggnaderna med träden och omgivningen som ingick i analysen (0.17.0, FJ): fasaderna i summans färg med
      // träden, och omgivningen genomskinlig
      const om = opt.omgivning || null;
      if (om && ((om.trad && om.trad.length) || (om.hus && om.hus.length))) {
        const mt = !!(res.trad && res.punkt.summaMed);
        huvud(mt ? 'Sol på fasaderna – med träd och omgivning' : 'Sol på fasaderna – med omgivningen');
        const H = PH - M - 30 - Y0;
        const w2 = (PW - 2 * M - 4) / 2;
        axonometri({ x: M, y: Y0, w: w2, h: H }, 45, 'Från sydväst', { omg: om });
        axonometri({ x: M + w2 + 4, y: Y0, w: w2, h: H }, 225, 'Från nordost', { omg: om });
        skalstock(M + 4, Y0 + H + 3, 110, 3, SK.summa[1] ? SK.summa : [0, 1], mt ? 'kWh/m² med träden (fasadens färg)' : 'kWh/m² under perioden (fasadens färg)');
        doc.setFont(font, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...Fa.gra);
        const f = (mt ? 'Fasaderna har färgen för summan med träden. Grönt: trädens kronor som de räknas (ellipsoider). ' : '')
          + 'Grått och genomskinligt: befintliga hus inom 25 m, med höjden ur laserdatan. Terrängen och husen längre bort ingår i analysen men visas inte.';
        doc.splitTextToSize(f, PW - 2 * M - 190).forEach((t, i) => doc.text(t, M + 190, Y0 + H + 4 + i * 2.8, { baseline: 'middle' }));
      }
      for (let s0 = per * rader; s0 < res.grupper.length; s0 += 3 * per) {
        huvud('Sol på fasaderna – fasaderna');
        const kh = (PH - M - 8 - (M + 24) - 8) / 3;
        res.grupper.slice(s0, s0 + 3 * per).forEach((g, i) => kort(g, M + (i % per) * (kw + 3), M + 24 + Math.floor(i / per) * (kh + 4), kw, kh));
      }
    }
    /**
     * Byggnaderna i parallellprojektion sedd mot kompassriktningen mot (grader, 45 = mot nordost), 30° ovanifrån.
     * Väggarna, taken och fasadpunkterna ritas bakifrån och fram (en vägg eller en takyta i taget), punkterna i
     * summans färg, och fasadernas nummer där fasaden vetter mot betraktaren.
     */
    function axonometri(ruta, mot, rubrik, med = null) {
      // ljuset från nordväst och ovanifrån, som på en karta: takfallen får olika ton
      const ljus = n => { const L = [-0.45, 0.45, 0.77]; return Math.max(0, Math.min(1, 0.35 + 0.65 * (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]))); };
      const el = 30 * RAD, a = mot * RAD, d = [Math.sin(a), Math.cos(a)], r = [Math.cos(a), -Math.sin(a)];
      const vol = opt.volymer.filter(v => v.fotavtryck && v.fotavtryck.length >= 3 && v.golv === v.golv);
      const alla = vol.flatMap(v => v.fotavtryck);
      const cx = alla.reduce((s, p) => s + p[0], 0) / alla.length, cy = alla.reduce((s, p) => s + p[1], 0) / alla.length;
      const z0 = Math.min(...vol.map(v => v.golv));
      const pr = (x, y, z) => { const hx = x - cx, hy = y - cy; return [hx * r[0] + hy * r[1], (z - z0) * Math.cos(el) + (hx * d[0] + hy * d[1]) * Math.sin(el)]; };
      const djup = (x, y, z) => (x - cx) * d[0] + (y - cy) * d[1] - (z - z0) * Math.tan(el) * 0.001;
      const enheter = [];
      // riktningen mot betraktaren, för att hoppa över takytor som vetter bort (0.16.8, FB)
      const motOss = [-d[0] * Math.cos(el), -d[1] * Math.cos(el), Math.sin(el)];
      // en vägg som helt ligger an mot en högre kropp syns inte och ritas inte (0.16.8, FB: tillbyggnadens vägg mot
      // huset ritades ovanpå husets tak)
      const inuti = (q, f) => { let c = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) if ((f[i][1] > q[1]) !== (f[j][1] > q[1]) && q[0] < (f[j][0] - f[i][0]) * (q[1] - f[i][1]) / (f[j][1] - f[i][1]) + f[i][0]) c = !c; return c; };
      const dold = (v, A, B, nx, ny, topp) => vol.some(w => w !== v && [0.1, 0.5, 0.9].every(t => inuti([A[0] + (B[0] - A[0]) * t + nx * 0.05, A[1] + (B[1] - A[1]) * t + ny * 0.05], w.fotavtryck)) && w.golv <= v.golv + 0.05 && w.golv + w.takfot >= topp - 0.05);
      // väggarna med sina punkter
      const perVagg = new Map();
      opt.punkter.forEach((p, k) => {
        const f = res.fasader[p.f];
        if (!f) return;
        const nyck = `${f.id}:${f.sida}`;
        if (!perVagg.has(nyck)) perVagg.set(nyck, []);
        perVagg.get(nyck).push(k);
      });
      // med = { omg: { trad, hus } }: omgivningen som ingick i analysen, genomskinlig, och fasaderna med träden
      // (0.17.0, FJ)
      const summa = med && res.punkt.summaMed && res.trad ? res.punkt.summaMed : res.punkt.summa, skS = SK.summa[1];
      for (const v of vol) {
        const fot = moturs(v.fotavtryck), pl = V3 ? V3.plan(v) : null;
        fot.forEach((A, s) => {
          const B = fot[(s + 1) % fot.length], ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey);
          if (L < 0.1) return;
          const nx = ey / L, ny = -ex / L;
          if (nx * d[0] + ny * d[1] > -0.02) return;   // vetter bort
          const topp = [];
          for (let i = 0; i <= 16; i++) {
            const t = i / 16, x = A[0] + ex * t, y = A[1] + ey * t;
            topp.push([x, y, pl && V3 ? Math.max(v.golv + v.takfot, V3.hojdVid(v, x - nx * 0.01, y - ny * 0.01, pl)) : v.golv + v.takfot]);
          }
          const pk = perVagg.get(`${v.id}:${s}`) || [];
          if (!pk.length && dold(v, A, B, nx, ny, Math.max(...topp.map(q => q[2])))) return;
          // väggen i 16 lodräta remsor med var sitt djup (0.16.8, FB): med ett djup för hela väggen ritades en lång
          // vägg ovanpå en lägre kropp framför den
          let nr = null;
          if (pk.length) {
            const f = res.fasader[opt.punkter[pk[0]].f], dl = (f.delar && f.delar.length ? f.delar : [[0, 1]]).reduce((m2, q) => (q[1] - q[0] > m2[1] - m2[0] ? q : m2));
            const zs = pk.map(i => opt.punkter[i].z);
            nr = { t: (dl[0] + dl[1]) / 2, f, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
          }
          // punkterna går över remsornas gränser: varje remsa får den del av punkten som ligger i den, [t0, t1]
          const N = topp.length - 1, remsa = Array.from({ length: N }, () => []);
          for (const i of pk) {
            const q = opt.punkter[i], t = ((q.x - A[0]) * ex + (q.y - A[1]) * ey) / (L * L), hw = (q.w / 2 + 0.06) / L;
            for (let j = Math.max(0, Math.floor((t - hw) * N)); j <= Math.min(N - 1, Math.floor((t + hw) * N)); j++) {
              const t0 = Math.max(t - hw, j / N), t1 = Math.min(t + hw, (j + 1) / N);
              if (t1 > t0) remsa[j].push({ i, t0, t1 });
            }
          }
          const vagg = `${v.id}:${s}`;
          for (let i = 0; i < N; i++) {
            const a0 = topp[i], b0 = topp[i + 1], panel = [[a0[0], a0[1], v.golv], a0, b0, [b0[0], b0[1], v.golv]];
            enheter.push({ djup: djup((a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2, v.golv + v.takfot / 2), typ: 'vagg', panel, delar: remsa[i], forst: i === 0, sist: i === N - 1, vagg, nr, A, ex, ey });
          }
        });
        // taket: takytorna (utan gavlarna) eller det platta taket. Trianglarna delas i bitar på högst 1,5 m, så att
        // ordningen bakifrån och fram blir rätt mot väggarna intill (0.17.0, FJ: en vägg bakom en lägre kropp
        // ritades ovanpå dess tak), och takets kanter (nock, takfot, gavel och grat) ritas som konturer.
        const t = V3 && V3.takytor ? V3.takytor(v) : null;
        if (t) {
          const tri = [];
          for (let i = 0; i < t.index.length; i += 3) {
            const q = [0, 1, 2].map(j => t.pos.slice(t.index[i + j] * 3, t.index[i + j] * 3 + 3));
            const u1 = q[1].map((c, j) => c - q[0][j]), u2 = q[2].map((c, j) => c - q[0][j]);
            let n = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]];
            const nl = Math.hypot(...n);
            if (!nl || Math.abs(n[2] / nl) < 0.1) continue;   // gavlar
            n = n.map(c => c / nl * Math.sign(n[2]));
            tri.push({ q, n });
          }
          // kanterna: en kant är en kontur om ingen annan takyta i samma plan delar den
          const nyck = (a, b) => { const k1 = a.map(c => Math.round(c * 50)).join(','), k2 = b.map(c => Math.round(c * 50)).join(','); return k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1; };
          const kanter = new Map();
          tri.forEach((T, ti) => [0, 1, 2].forEach(e => { const k = nyck(T.q[e], T.q[(e + 1) % 3]); if (!kanter.has(k)) kanter.set(k, []); kanter.get(k).push(ti); }));
          for (const T of tri) {
            if (T.n[0] * motOss[0] + T.n[1] * motOss[1] + T.n[2] * motOss[2] <= 0.01) continue;   // vetter bort
            const flaggor = [0, 1, 2].map(e => {
              const ann = (kanter.get(nyck(T.q[e], T.q[(e + 1) % 3])) || []).map(j => tri[j]).filter(o => o !== T);
              return !ann.length || ann.every(o => o.n[0] * T.n[0] + o.n[1] * T.n[1] + o.n[2] * T.n[2] < 0.999);
            });
            const lj = ljus(T.n);
            for (const b of delaTriangel(T.q, flaggor, 1.5)) {
              const c = [0, 1, 2].map(j => (b.q[0][j] + b.q[1][j] + b.q[2][j]) / 3);
              enheter.push({ djup: djup(c[0], c[1], c[2]) - 0.05, typ: 'tak', poly: b.q, ljus: lj, kant: b.f });
            }
          }
        } else {
          const z = v.golv + v.takfot;
          const c = fot.reduce((s2, p) => [s2[0] + p[0] / fot.length, s2[1] + p[1] / fot.length], [0, 0]);
          enheter.push({ djup: djup(c[0], c[1], z) - 0.3, typ: 'tak', poly: fot.map(p => [p[0], p[1], z]), ljus: ljus([0, 0, 1]), kant: fot.map(() => true) });
        }
      }
      // omgivningen (0.17.0, FJ): befintliga hus som prismor och träden som kronor, nära byggnaderna
      const omg = [];
      if (med && med.omg) {
        const bx = alla.map(p => p[0]), by = alla.map(p => p[1]), MARG = 25;
        const nara = (x, y) => x > Math.min(...bx) - MARG && x < Math.max(...bx) + MARG && y > Math.min(...by) - MARG && y < Math.max(...by) + MARG;
        for (const h of med.omg.hus || []) {
          if (!h.fotavtryck || h.fotavtryck.length < 3 || h.mark == null || !(h.hojd > 0)) continue;
          const f = moturs(h.fotavtryck), c = f.reduce((s2, p) => [s2[0] + p[0] / f.length, s2[1] + p[1] / f.length], [0, 0]);
          if (!nara(c[0], c[1])) continue;
          const zt = h.mark + h.hojd;
          f.forEach((A, i) => {
            const B = f[(i + 1) % f.length], ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey);
            if (L < 0.1 || (ey / L) * d[0] + (-ex / L) * d[1] > -0.02) return;
            const n = Math.max(1, Math.ceil(L / 2));
            for (let j = 0; j < n; j++) {
              const a = [A[0] + ex * j / n, A[1] + ey * j / n], b = [A[0] + ex * (j + 1) / n, A[1] + ey * (j + 1) / n];
              omg.push({ djup: djup((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, h.mark), typ: 'omgvagg', poly: [[a[0], a[1], h.mark], [b[0], b[1], h.mark], [b[0], b[1], zt], [a[0], a[1], zt]] });
            }
          });
          omg.push({ djup: djup(c[0], c[1], zt) - 0.3, typ: 'omgtak', poly: f.map(p => [p[0], p[1], zt]) });
        }
        for (const tr of med.omg.trad || []) if (nara(tr.x, tr.y)) omg.push({ djup: djup(tr.x, tr.y, tr.zc), typ: 'krona', t: tr });
      }
      // skala: allt får plats i rutan
      const P = [];
      for (const e of enheter) (e.panel || e.poly).forEach(q => P.push(pr(...q)));
      for (const e of omg) {
        if (e.poly) e.poly.forEach(q => P.push(pr(...q)));
        else { const T = e.t; [[T.x - T.r, T.y, T.zc - T.hz], [T.x + T.r, T.y, T.zc + T.hz], [T.x, T.y - T.r, T.zc], [T.x, T.y + T.r, T.zc], [T.x, T.y, T.zc - T.hz * 2.2]].forEach(q => P.push(pr(...q))); }
      }
      const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
      const k = Math.min((ruta.w - 8) / (bx1 - bx0 || 1), (ruta.h - 22) / (by1 - by0 || 1));
      const ox = ruta.x + ruta.w / 2 - (bx0 + bx1) / 2 * k, oy = ruta.y + 14 + (ruta.h - 22) / 2 + (by0 + by1) / 2 * k;
      const S = q => { const p = pr(...q); return [ox + p[0] * k, oy - p[1] * k]; };
      const polygon = (pts, stil) => { const s0 = S(pts[0]); doc.moveTo(s0[0], s0[1]); for (let i = 1; i < pts.length; i++) { const s1 = S(pts[i]); doc.lineTo(s1[0], s1[1]); } doc.close(); doc[stil === 'FD' ? 'fillStroke' : stil === 'F' ? 'fill' : 'stroke'](); };
      fyll([250, 249, 246]); doc.rect(ruta.x, ruta.y, ruta.w, ruta.h, 'F');
      text(rubrik, ruta.x + 3, ruta.y + 5, 8, { vikt: 'bold' });
      doc.saveGraphicsState(); doc.rect(ruta.x, ruta.y, ruta.w, ruta.h, null); doc.clip(); doc.discardPath();
      const genom = a => { if (doc.GState && doc.setGState) doc.setGState(new doc.GState({ opacity: a })); };
      // marken: en skugga av fotavtrycken rakt under
      fyll([226, 223, 216]);
      for (const v of vol) polygon(moturs(v.fotavtryck).map(p => [p[0] + 0.6, p[1] - 0.6, z0 - 0.05]), 'F');
      for (const e of omg) enheter.push(e);
      enheter.sort((p, q) => q.djup - p.djup);
      // väggens nummer efter dess sista remsa, så att det står över väggen men under det som står framför den
      const sistaRemsa = new Map();
      enheter.forEach((e, i) => { if (e.vagg) sistaRemsa.set(e.vagg, i); });
      enheter.forEach((e, ei) => {
        if (e.typ === 'tak') {
          // mörkare tak mot den ljusa bakgrunden (0.16.8, FB: kontrasten var för låg)
          const g = Math.round(118 + 82 * e.ljus), rgb = [g, g - 2, g - 6];
          // samma färg på kanten, så att trianglarna inte syns som linjer
          fyll(rgb); doc.setDrawColor(...rgb); doc.setLineWidth(0.05); polygon(e.poly, 'FD');
          // takets konturer (0.17.0, FJ)
          doc.setDrawColor(70, 72, 76); doc.setLineWidth(0.25);
          e.poly.forEach((q, i) => { if (!e.kant || !e.kant[i]) return; const a = S(q), b = S(e.poly[(i + 1) % e.poly.length]); doc.line(a[0], a[1], b[0], b[1]); });
          return;
        }
        if (e.typ === 'omgvagg' || e.typ === 'omgtak') {
          genom(e.typ === 'omgtak' ? 0.35 : 0.25); fyll([150, 152, 156]); polygon(e.poly, 'F'); genom(1);
          doc.setDrawColor(120, 122, 128); doc.setLineWidth(0.12); polygon(e.poly, 'S');
          return;
        }
        if (e.typ === 'krona') {
          const T = e.t, c = S([T.x, T.y, T.zc]), fot = S([T.x, T.y, T.zc - T.hz * 2.2]);
          const rx = T.r * k, ry = Math.hypot(T.hz * Math.cos(el), T.r * Math.sin(el)) * k;
          doc.setDrawColor(110, 90, 70); doc.setLineWidth(0.3); doc.line(fot[0], fot[1], c[0], c[1] + ry * 0.4);
          genom(0.4); fyll([92, 150, 84]); doc.ellipse(c[0], c[1], rx, ry, 'F'); genom(1);
          doc.setDrawColor(60, 110, 60); doc.setLineWidth(0.15); doc.ellipse(c[0], c[1], rx, ry, 'S');
          return;
        }
        // remsan fylls utan kant; väggens kontur är remsornas över- och underkant och ändarna
        fyll([214, 211, 204]); doc.setDrawColor(214, 211, 204); doc.setLineWidth(0.12); polygon(e.panel, 'FD');
        // punkterna klipps mot väggens överkant, så att de inte sticker upp som tänder längs gaveln (0.17.0, FJ)
        const [pa0, pa1, pb1, pb0] = e.panel, tLen = Math.hypot(pb0[0] - pa0[0], pb0[1] - pa0[1]) || 1;
        const toppVid = (x, y) => { const s0 = Math.max(0, Math.min(1, Math.hypot(x - pa1[0], y - pa1[1]) / tLen)); return pa1[2] + (pb1[2] - pa1[2]) * s0; };
        for (const { i, t0, t1 } of e.delar) {
          const p = opt.punkter[i], hh = p.h / 2 + 0.06, o = 0.03;
          const x0 = e.A[0] + e.ex * t0 + p.nx * o, y0 = e.A[1] + e.ey * t0 + p.ny * o, x1 = e.A[0] + e.ex * t1 + p.nx * o, y1 = e.A[1] + e.ey * t1 + p.ny * o;
          const lo = Math.max(pa0[2], p.z - hh), h0 = Math.min(p.z + hh, toppVid(x0, y0)), h1 = Math.min(p.z + hh, toppVid(x1, y1));
          if (h0 <= lo && h1 <= lo) continue;
          const c = Fs.farg(summa[i] / skS);
          fyll(c); doc.setDrawColor(...c); doc.setLineWidth(0.05);
          polygon([[x0, y0, lo], [x1, y1, lo], [x1, y1, Math.max(lo, h1)], [x0, y0, Math.max(lo, h0)]], 'FD');
        }
        doc.setDrawColor(70, 72, 76); doc.setLineWidth(0.18);
        const [q0, q1, q2, q3] = e.panel.map(S);
        doc.line(q0[0], q0[1], q3[0], q3[1]); doc.line(q1[0], q1[1], q2[0], q2[1]);
        if (e.forst) doc.line(q0[0], q0[1], q1[0], q1[1]);
        if (e.sist) doc.line(q3[0], q3[1], q2[0], q2[1]);
        if (e.nr && sistaRemsa.get(e.vagg) === ei) {
          const f = e.nr.f, g = gruppFor(f), tm = e.nr.t;
          const bp = S([f.a[0] + (f.b[0] - f.a[0]) * tm + f.nx * 0.2, f.a[1] + (f.b[1] - f.a[1]) * tm + f.ny * 0.2, e.nr.z]);
          badge(bp[0], bp[1], nummer.get(g));
        }
      });
      doc.restoreGraphicsState();
      // norrpil i hörnet: rutnätets nord i projektionen
      const n0 = [ruta.x + ruta.w - 10, ruta.y + ruta.h - 10], nv = [-d[1] * 0 + r[1], Math.sin(el) * d[1]];
      const nl = Math.hypot(nv[0], nv[1]) || 1, nn = [nv[0] / nl * 6, -nv[1] / nl * 6];
      doc.setDrawColor(...Fa.blck); doc.setLineWidth(0.3); doc.line(n0[0] - nn[0], n0[1] - nn[1], n0[0] + nn[0], n0[1] + nn[1]);
      fyll(Fa.blck); doc.triangle(n0[0] + nn[0], n0[1] + nn[1], n0[0] + nn[0] * 0.55 - nn[1] * 0.3, n0[1] + nn[1] * 0.55 + nn[0] * 0.3, n0[0] + nn[0] * 0.55 + nn[1] * 0.3, n0[1] + nn[1] * 0.55 - nn[0] * 0.3, 'F');
      text('N', n0[0] + nn[0] * 1.5, n0[1] + nn[1] * 1.5, 7, { ha: 'center', vikt: 'bold' });
    }
    /** Nyckelplanen: fotavtrycken, fasaderna i summans färg och deras nummer. */
    function nyckelplan(ruta) {
      const vol = opt.volymer.filter(v => v.fotavtryck && v.fotavtryck.length >= 3);
      const pts = vol.flatMap(v => v.fotavtryck);
      const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
      const k = Math.min((ruta.w - 24) / (x1 - x0 || 1), (ruta.h - 40) / (y1 - y0 || 1));
      const ox = ruta.x + ruta.w / 2 - (x0 + x1) / 2 * k, oy = ruta.y + 12 + (ruta.h - 30) / 2 + (y0 + y1) / 2 * k;
      const S = p => [ox + p[0] * k, oy - p[1] * k];
      fyll([250, 249, 246]); doc.rect(ruta.x, ruta.y, ruta.w, ruta.h, 'F');
      text('Nyckelplan', ruta.x + 3, ruta.y + 5, 8, { vikt: 'bold' });
      for (const v of vol) {
        const f = moturs(v.fotavtryck), s0 = S(f[0]);
        doc.moveTo(s0[0], s0[1]); f.slice(1).forEach(p => { const s1 = S(p); doc.lineTo(s1[0], s1[1]); }); doc.close();
        fyll([226, 223, 216]); doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.15); doc.fillStroke();
      }
      // byggnadernas namn i nyckelplanen (0.17.0, FJ), ett per namn mitt i den största kroppen med det namnet
      const perNamn = new Map();
      opt.volymer.forEach((v, vi) => {
        if (!v.fotavtryck || v.fotavtryck.length < 3) return;
        const n = v.namn || `Kropp ${vi + 1}`, a = Math.abs(ytaMt(v.fotavtryck));
        if (!perNamn.has(n) || perNamn.get(n).a < a) perNamn.set(n, { a, v });
      });
      for (const [n, { v }] of perNamn) {
        const f = v.fotavtryck, c = f.reduce((s2, p) => [s2[0] + p[0] / f.length, s2[1] + p[1] / f.length], [0, 0]), m = S(c);
        doc.setFont(font, 'bold'); doc.setFontSize(7.5);
        const w = doc.getTextWidth(n);
        fyll([255, 255, 255]); doc.rect(m[0] - w / 2 - 1, m[1] - 2, w + 2, 4, 'F');
        text(n, m[0], m[1], 7.5, { ha: 'center', vikt: 'bold' });
      }
      const skS = SK.summa[1];
      // bara de delar av väggen som räknas får färg; en inbyggd del (mot en annan kropp) blir grå (0.16.7, CG)
      const punktPa = (f, t) => [f.a[0] + (f.b[0] - f.a[0]) * t, f.a[1] + (f.b[1] - f.a[1]) * t];
      const delar = f => f.delar && f.delar.length ? f.delar : [[0, 1]];
      for (const f of res.fasader) {
        doc.setDrawColor(...Fs.farg(f.summa / skS)); doc.setLineWidth(1.6);
        for (const [t0, t1] of delar(f)) { const a = S(punktPa(f, t0)), b = S(punktPa(f, t1)); doc.line(a[0], a[1], b[0], b[1]); }
      }
      // ett nummer per fasadgrupp och vägg, utanför mitten av den längsta delen som räknas
      for (const f of res.fasader) {
        const d = delar(f).reduce((m, q) => (q[1] - q[0] > m[1] - m[0] ? q : m)), g = gruppFor(f), m = S(punktPa(f, (d[0] + d[1]) / 2));
        badge(m[0] + f.nx * 5.5, m[1] - f.ny * 5.5, nummer.get(g), 2.3);
      }
      // norrpil och skala
      const nx = ruta.x + ruta.w - 9, ny = ruta.y + 12;
      fyll(Fa.blck); doc.triangle(nx, ny - 5, nx - 2, ny + 2, nx + 2, ny + 2, 'F');
      text('N', nx, ny - 7.5, 7, { ha: 'center', vikt: 'bold' });
      const st = [5, 10, 20, 50, 100].find(m => m * k >= 15) || 100;
      doc.setDrawColor(...Fa.blck); doc.setLineWidth(0.3);
      const sx = ruta.x + 4, sy = ruta.y + ruta.h - 6;
      doc.line(sx, sy, sx + st * k, sy); doc.line(sx, sy - 1, sx, sy + 1); doc.line(sx + st * k, sy - 1, sx + st * k, sy + 1);
      text(`${st} m`, sx + st * k + 2, sy, 6);
    }
    /** Kortet för en fasadgrupp: nummer, summan stort, topparna, timme × dag och värsta dygnet i litet format. */
    function kort(g, x, y, w, h) {
      const skS = SK.summa[1], skT = SK.topp[1];
      doc.setDrawColor(...Fa.ljus); doc.setLineWidth(0.2); fyll([255, 255, 255]); doc.rect(x, y, w, h, 'FD');
      fyll(Fs.farg(g.summa / skS)); doc.rect(x, y, w, 2.2, 'F');
      badge(x + 5, y + 7.5, nummer.get(g), 3);
      const namn = doc.splitTextToSize(g.namn, w - 12);
      text(namn[0], x + 10, y + 6, 7, { vikt: 'bold' });
      text(Fs.STRECK_NAMN[g.streck].replace(/^./, c => c.toUpperCase()) + `, ${tal(g.area)} m²`, x + 10, y + 9.6, 6, { farg: Fa.gra });
      text(tal(g.summa), x + 3, y + 17.5, 15, { vikt: 'bold' });
      text('kWh/m²', x + 3 + doc.getTextWidth(tal(g.summa)) + 1, y + 18.2, 6, { farg: Fa.gra });
      const rad = (et, v, yy) => { text(et, x + 3, yy, 5.6, { farg: Fa.gra }); text(v, x + w - 3, yy, 6.2, { ha: 'right', vikt: 'bold' }); };
      rad('Lokal topp', `${tal(g.lokal)} W/m²`, y + 24);
      rad('Samtidig topp', `${tal(g.samtidig)} W/m²`, y + 27.6);
      text(g.nar ? narText(g.nar) : '–', x + w - 3, y + 30.8, 5.4, { ha: 'right', farg: Fa.gra });
      rad('Skugga, byggnader', `${tal(g.skuggning.volymer * 100)} %`, y + 34.4);
      rad('Skugga, omgivning', `${tal(g.skuggning.omgivning * 100)} %`, y + 38);
      // med träden (0.16.8): summan när kronorna tar en del av solen, under kortets rubrik
      if (g.medTrad) text(`Med träd ${tal(g.medTrad.summa)} kWh/m²${g.medTrad.skuggning >= 0.005 ? ` (${tal(g.medTrad.skuggning * 100)} % mindre direkt sol)` : ''}`, x + 3, y + 21.2, 5.4, { farg: Fa.gra });
      // timme × dag och värsta dygnet i litet format; på ett lågt kort bredvid varandra
      const bredvid = h < 85, nd = res.dagar.length;
      const hx = x + 3, hy = y + 41.5, hw = bredvid ? (w - 9) / 2 : w - 6;
      const hh2 = bredvid ? h - 41.5 - 6 : Math.max(10, (h - 41.5 - 16) * 0.55);
      const kol = Math.min(nd, 60), per = nd / kol;
      for (let c = 0; c < kol; c++) for (let t = 0; t < 24; t++) {
        let m = 0;
        for (let dd = Math.floor(c * per); dd < Math.floor((c + 1) * per) || dd === Math.floor(c * per); dd++) m = Math.max(m, g.matris[Math.min(nd - 1, dd) * 24 + t] || 0);
        if (m < 1) continue;
        fyll(Fs.farg(m / skT)); doc.rect(hx + c * hw / kol, hy + t * hh2 / 24, hw / kol + 0.03, hh2 / 24 + 0.03, 'F');
      }
      doc.setDrawColor(...Fa.ljus); doc.setLineWidth(0.1); doc.rect(hx, hy, hw, hh2, 'S');
      text('Timme × dag', hx, hy + hh2 + 2.2, 5, { farg: Fa.gra });
      // värsta dygnet
      const dx0 = bredvid ? hx + hw + 3 : hx, dy0 = bredvid ? hy : hy + hh2 + 5, dh = bredvid ? hh2 : h - (dy0 - y) - 5;
      if (dh > 5) {
        fyll([240, 238, 232]); doc.rect(dx0 + hw * 8 / 24, dy0, hw * 9 / 24, dh, 'F');
        doc.setDrawColor(...Fa.annot); doc.setLineWidth(0.4);
        let forra = null;
        for (let t = 0; t < 24; t++) {
          const p = [dx0 + hw * (t + 0.5) / 24, dy0 + dh - dh * Math.min(1, g.dygn[t] / 1000)];
          if (forra) doc.line(forra[0], forra[1], p[0], p[1]);
          forra = p;
        }
        doc.setDrawColor(...Fa.ljus); doc.setLineWidth(0.1); doc.rect(dx0, dy0, hw, dh, 'S');
        const d = g.varstaDag >= 0 ? res.dagar[g.varstaDag] : null;
        text(d ? (bredvid ? `Värst ${d.dag} ${MANAD[d.man - 1]}` : `Värsta dygnet ${d.dag} ${MANAD[d.man - 1]}`) : 'Värsta dygnet', dx0, dy0 + dh + 2.2, 5, { farg: Fa.gra });
      }
    }

    // --- 1. Staplar och tabell
    const kroppar = [];
    for (const g of res.grupper) { let k = kroppar.find(q => q.volym === g.volym); if (!k) kroppar.push(k = { volym: g.volym, namn: g.namn, grupper: [] }); k.grupper.push(g); }
    // axlarna: fyra jämna steg (1, 2, 2,5 eller 5 gånger en tiopotens) upp över det största värdet
    const axel = m => { const r = m / 4, p = 10 ** Math.floor(Math.log10(r)), st = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= r); return st * 4; };
    const sS = axel(Math.max(SK.summa[1], ...res.grupper.map(g => g.summa))), sT = axel(Math.max(SK.topp[1], ...res.grupper.map(g => g.samtidig)));
    const RAD_H = 50, PER_SIDA = 4;
    const staplar = (x, y, w, h, grupper, falt, skala, fargSkala, rubrik) => {
      text(rubrik, x, y - 3, 7, { vikt: 'bold' });
      doc.setDrawColor(...Fa.ljus); doc.setLineWidth(0.1);
      for (let k = 0; k <= 4; k++) { const yy = y + h - h * k / 4; doc.line(x, yy, x + w, yy); text(tal(skala * k / 4), x - 1.5, yy, 5.5, { ha: 'right', farg: Fa.gra }); }
      const bw = w / 4;
      Fs.STRECK.forEach((s, i) => {
        const g = grupper.find(q => q.streck === s), bx = x + i * bw + bw * 0.2;
        text(s, bx + bw * 0.3, y + h + 3, 7, { ha: 'center' });
        if (!g) return;
        badge(bx + bw * 0.3, y + h + 7.5, nummer.get(g), 2);
        const v = g[falt], bh = h * Math.min(1, v / skala);
        fyll(Fs.farg(v / fargSkala)); doc.rect(bx, y + h - bh, bw * 0.6, bh, 'F');
        text(tal(v), bx + bw * 0.3, y + h - bh - 2, 6.5, { ha: 'center', vikt: 'bold' });
      });
    };
    for (let s0 = 0; s0 < Math.max(1, kroppar.length); s0 += PER_SIDA) {
      huvud('Sol på fasaderna');
      const y0 = M + 26;
      kroppar.slice(s0, s0 + PER_SIDA).forEach((k, i) => {
        const y = y0 + i * RAD_H;
        text(k.namn, M, y, 9, { vikt: 'bold' });
        staplar(M + 12, y + 9, 80, RAD_H - 22, k.grupper, 'summa', sS, SK.summa[1], 'Summa, kWh/m²');
        staplar(M + 112, y + 9, 80, RAD_H - 22, k.grupper, 'samtidig', sT, SK.topp[1], 'Högsta samtidiga fasadmedel, W/m²');
      });
      if (s0 === 0) {
        // tabellen
        // tabellen ryms inom marginalen (0.17.0, FJ: den gick 8 mm utanför) och har en kolumn med träden
        const tx = 222, tw = PW - M - tx, mt = !!res.trad;
        const def = [['Kropp', 28, 'l'], ['Väderstreck', 16, 'l'], ['Area, m²', 12, 'r'], ['Summa, kWh/m²', 15, 'r'],
          ...(mt ? [['Med träd, kWh/m²', 15, 'r']] : []), ['Lokal topp, W/m²', 15, 'r'], ['Samtidig topp, W/m²', 16, 'r'],
          ['Samtidig topp, när', 30, 'l'], ['Skugga av andra byggnader', 17, 'r'], ['Skugga av omgivningen', 17, 'r']];
        const sk = tw / def.reduce((a, c) => a + c[1], 0), kol = [];
        def.reduce((x, c) => { kol.push(x); return x + c[1] * sk; }, 0);
        const xFor = i => tx + kol[i] + (def[i][2] === 'r' ? def[i][1] * sk - 1.5 : 0), haFor = i => (def[i][2] === 'r' ? 'right' : 'left');
        let y = y0;
        text('Per kropp och väderstreck', tx, y - 4, 9, { vikt: 'bold' });
        doc.setFont(font, 'bold'); doc.setFontSize(5.8);
        let rubrRader = 1;
        def.forEach(([r, w], i) => { const rr0 = doc.splitTextToSize(r, w * sk - 1.5); rubrRader = Math.max(rubrRader, rr0.length); rr0.forEach((rr, n) => text(rr, xFor(i), y + 1 + n * 2.6, 5.8, { vikt: 'bold', ha: haFor(i) })); });
        y += 4 + rubrRader * 2.6;
        doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.15); doc.line(tx, y - 2.5, tx + tw, y - 2.5);
        for (const g of res.grupper) {
          if (y > PH - M - 70) { text(`… och ${res.grupper.length - res.grupper.indexOf(g)} till, se CSV-filen.`, tx, y, 6.5); break; }
          doc.setFont(font, 'normal'); doc.setFontSize(6.2);
          const v = [doc.splitTextToSize(g.namn, def[0][1] * sk - 2)[0], Fs.STRECK_NAMN[g.streck], tal(g.area), tal(g.summa),
            ...(mt ? [g.medTrad ? tal(g.medTrad.summa) : '–'] : []), tal(g.lokal), tal(g.samtidig), narText(g.nar),
            `${tal(g.skuggning.volymer * 100)} %`, `${tal(g.skuggning.omgivning * 100)} %`];
          badge(tx - 3.5, y, nummer.get(g), 1.8);
          v.forEach((s1, i) => text(s1, xFor(i), y, 6.2, { ha: haFor(i), mono: def[i][2] === 'r' }));
          y += 4.2;
        }
        // förklaringen
        const forkl = [
          'Summa: instrålningen per kvadratmeter fasad under perioden och tiden ovan, medel för fasaderna åt det hållet.',
          'Lokal topp: högsta timmedel i någon punkt på fasaden, alltså det värsta rummet. Används för solvärmelasten per rum.',
          'Samtidig topp: högsta timmedel för hela fasaden på en gång (areaviktat). Används för kylsystemet.',
          'Skugga: hur mycket mindre direkt sol fasaden får av de andra byggnaderna i skissen, och sedan av omgivningen',
          res.trad ? '(terräng, befintliga hus och fjärran horisont), jämfört med byggnaden ensam.' : '(terräng, befintliga hus, träd och fjärran horisont), jämfört med byggnaden ensam.',
          ...(res.trad ? ['', 'Två versioner (0.16.8): siffrorna, färgerna och diagrammen är utan träd. Med träd på korten är summan när',
            `träden (${res.trad} st) står där de står i 3D-vyn och planvyn. ${Fs.tradText()}`] : []),
          '',
          'Klar himmel varje dag (ESRA, Linkes grumlighetsfaktor 3). Topparna dimensionerar; summorna blir högre än med',
          'verkligt väder. Diffus strålning efter Hay–Davies med den del av himlen fasaden ser, reflex från marken med',
          'albedo 0,2. Fasadpunkter i ett rutnät på cirka 1 m. Svensk tid, med sommartid när den gäller.',
          ...(opt.notis || []),
        ];
        let fy = y + 10;
        text('Så läses bladet', tx, fy, 8, { vikt: 'bold' }); fy += 5;
        doc.setFont(font, 'normal'); doc.setFontSize(6.3);
        for (const r of forkl) { for (const rr of doc.splitTextToSize(r, tw)) { text(rr, tx, fy, 6.3); fy += 3.1; } }
      }
    }

    // --- 2. Timme × dag
    const ng = res.grupper.length, nd = res.dagar.length;
    const RUTOR = 8, KOL = 4;
    const cw = (PW - 2 * M - 12) / KOL, chh = (PH - M - 40 - 22) / 2;
    const skala = SK.topp[1];
    const nivaer = 30;
    for (let s0 = 0; s0 < ng; s0 += RUTOR) {
      huvud('Instrålning över dygnet och perioden');
      res.grupper.slice(s0, s0 + RUTOR).forEach((g, i) => {
        const x = M + 12 + (i % KOL) * cw, y = M + 28 + Math.floor(i / KOL) * chh;
        const w = cw - 14, h = chh - 22;
        badge(x + 2.2, y - 2.4, nummer.get(g), 2.2);
        text(gruppNamn(g), x + 6, y - 2, 8, { vikt: 'bold' });
        const dx = w / nd, dy = h / 24;
        for (let hh = 0; hh < 24; hh++) {
          let start = 0, niva = -1;
          const ritaRun = (fran, till, nv) => { if (nv <= 0) return; fyll(Fs.farg((nv - 0.5) / nivaer)); doc.rect(x + fran * dx, y + hh * dy, (till - fran) * dx + 0.04, dy + 0.04, 'F'); };
          for (let d = 0; d <= nd; d++) {
            const v = d < nd ? g.matris[d * 24 + hh] : -1;
            const nv = d < nd ? (v > 1 ? Math.min(nivaer, Math.ceil(v / skala * nivaer)) : 0) : -2;
            if (nv !== niva) { ritaRun(start, d, niva); start = d; niva = nv; }
          }
        }
        doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.12); doc.rect(x, y, w, h, 'S');
        // kontorstiden
        doc.setDrawColor(...Fa.blck); doc.setLineWidth(0.15); doc.setLineDashPattern([0.8, 0.8], 0);
        for (const t of [8, 17]) doc.line(x, y + t * dy, x + w, y + t * dy);
        doc.setLineDashPattern([], 0);
        for (const t of [0, 6, 12, 18, 24]) text(String(t), x - 1.5, y + t * dy, 5.5, { ha: 'right', farg: Fa.gra });
        // månaderna
        const forstaEtikett = res.dagar.findIndex(d => d.dag === 1);
        res.dagar.forEach((d, k) => {
          if (nd <= 62 && d.dag % 10 === 0) { doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.1); doc.line(x + k * dx, y + h, x + k * dx, y + h + 0.8); text(String(d.dag), x + k * dx, y + h + 3, 5.5, { ha: 'center', farg: Fa.gra }); }
          if (d.dag === 1 || (k === 0 && (forstaEtikett < 0 || forstaEtikett > 12))) { doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.1); doc.line(x + k * dx, y + h, x + k * dx, y + h + 1.2); text(k === 0 && d.dag !== 1 ? `${d.dag} ${MANAD[d.man - 1]}` : MANAD[d.man - 1], x + k * dx + 0.5, y + h + 3, 5.5); }
        });
        if (g.nar) text(`Samtidig topp ${tal(g.samtidig)} W/m², ${narText(g.nar)}`, x, y + h + 7, 6);
      });
      text('Timme (svensk tid), streckat: kl. 8 och 17. Areaviktat medel för fasaderna åt det hållet, alla timmar.', M + 12, PH - M - 14, 6.5);
      skalstock(M + 12, PH - M - 10, 90, 3, SK.topp, 'W/m²');
    }

    // --- 3. Värsta dygnet
    for (let s0 = 0; s0 < ng; s0 += RUTOR) {
      huvud('Värsta dygnet per fasad');
      res.grupper.slice(s0, s0 + RUTOR).forEach((g, i) => {
        const x = M + 14 + (i % KOL) * cw, y = M + 28 + Math.floor(i / KOL) * chh;
        const w = cw - 18, h = chh - 24;
        const d = g.varstaDag >= 0 ? res.dagar[g.varstaDag] : null;
        badge(x + 2.2, y - 6.4, nummer.get(g), 2.2);
        text(gruppNamn(g), x + 6, y - 6, 8, { vikt: 'bold' });
        text(d ? `${d.dag} ${MANAD[d.man - 1]} ${res.ar}` : 'ingen sol under tiden', x, y - 2, 6.5);
        const ymax = 1000;
        // kontorstiden i grått
        fyll([238, 236, 230]); doc.rect(x + w * 8 / 24, y, w * 9 / 24, h, 'F');
        doc.setDrawColor(...Fa.ljus); doc.setLineWidth(0.1);
        for (let k = 0; k <= 5; k++) { const yy = y + h - h * k / 5; doc.line(x, yy, x + w, yy); text(tal(ymax * k / 5), x - 1.5, yy, 5.5, { ha: 'right', farg: Fa.gra }); }
        for (const t of [0, 6, 12, 18, 24]) text(String(t), x + w * t / 24, y + h + 3, 5.5, { ha: 'center', farg: Fa.gra });
        doc.setDrawColor(...Fa.annot); doc.setLineWidth(0.45);
        const P = hh => [x + w * (hh + 0.5) / 24, y + h - h * Math.min(1, g.dygn[hh] / ymax)];
        let forra = null;
        for (let hh = 0; hh < 24; hh++) {
          const p = P(hh);
          if (forra) doc.line(forra[0], forra[1], p[0], p[1]);
          forra = p;
        }
        doc.setDrawColor(...Fa.gra); doc.setLineWidth(0.12); doc.rect(x, y, w, h, 'S');
        if (g.nar) text(`Topp ${tal(g.samtidig)} W/m² kl. ${String(g.nar.tim).padStart(2, '0')}–${String(g.nar.tim + 1).padStart(2, '0')}`, x, y + h + 7, 6);
      });
      text('Areaviktat timmedel för fasaderna åt det hållet, W/m². Värsta dygnet är dagen med den högsta samtidiga toppen under tiden; grått: kl. 8–17.', M + 14, PH - M - 12, 6.5);
    }
    if (opt.dok) return doc;
    return doc.output('arraybuffer');
  }

  /** Fasaderna som CSV (semikolon, decimalkomma), en rad per fasad. */
  function csv(res, { dx = 0, dy = 0 } = {}) {
    const k = (v, d = 0) => v.toFixed(d).replace('.', ',');
    const rader = ['kropp;sida;vaderstreck;azimut;langd_m;synlig_langd_m;area_m2;x1;y1;x2;y2;summa_kWh_m2;lokal_topp_W_m2;samtidig_topp_W_m2;samtidig_topp_datum;samtidig_topp_timme' + (res.trad ? ';summa_med_trad_kWh_m2' : '')];
    for (const f of res.fasader) {
      rader.push([f.namn.replace(/;/g, ','), f.sida + 1, f.streck, k(f.az, 1), k(f.langd, 2), k(f.synlig != null ? f.synlig : f.langd, 2), k(f.area, 1), k(f.a[0] - dx, 3), k(f.a[1] - dy, 3), k(f.b[0] - dx, 3), k(f.b[1] - dy, 3),
        k(f.summa), k(f.lokal), k(f.samtidig), f.nar ? `${res.ar}-${String(f.nar.dag.man).padStart(2, '0')}-${String(f.nar.dag.dag).padStart(2, '0')}` : '', f.nar ? `${f.nar.tim}-${f.nar.tim + 1}` : ''].concat(res.trad ? [f.summaMed != null ? k(f.summaMed) : ''] : []).join(';'));
    }
    return rader.join('\r\n') + '\r\n';
  }

  return { blad, csv };
}));
