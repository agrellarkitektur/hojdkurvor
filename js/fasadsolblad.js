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
    const gruppFor = f => res.grupper.find(g => g.volym === f.volym && g.streck === f.streck && !!g.gard === !!f.gard);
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
      // sida 1 (0.17.2): översikterna utan träd överst, med träd och omgivning under (eller slutsatserna), och alla
      // fasadkort från sida 2, så att korten inte delas av sidan med träden
      huvud('Sol på fasaderna – översikt');
      const om = opt.omgivning || null, harOmg = !!(om && ((om.trad && om.trad.length) || (om.hus && om.hus.length)));
      const mt = !!(res.trad && res.punkt.summaMed);
      const Y0 = M + 20, VY = harOmg ? 116 : 150, BR = 132;
      axonometri({ x: M, y: Y0, w: BR, h: VY }, 45, 'Från sydväst, utan träd');
      axonometri({ x: M + BR + 4, y: Y0, w: BR, h: VY }, 225, 'Från nordost, utan träd');
      nyckelplan({ x: M + 2 * (BR + 4), y: Y0, w: PW - 2 * M - 2 * (BR + 4), h: VY });
      skalstock(M + 4, Y0 + VY + 3, 110, 3, SK.summa, 'kWh/m² under perioden (fasadens färg)');
      const Y1 = Y0 + VY + 12, H1 = PH - M - 8 - Y1;
      if (harOmg) {
        // byggnaderna med träden och omgivningen som ingick i analysen (0.17.0, FJ): fasaderna i summans färg med
        // träden, och omgivningen genomskinlig
        axonometri({ x: M, y: Y1, w: BR, h: H1 }, 45, mt ? 'Från sydväst, med träd' : 'Från sydväst, med omgivningen', { omg: om });
        axonometri({ x: M + BR + 4, y: Y1, w: BR, h: H1 }, 225, mt ? 'Från nordost, med träd' : 'Från nordost, med omgivningen', { omg: om });
        slutsatser({ x: M + 2 * (BR + 4), y: Y1, w: PW - 2 * M - 2 * (BR + 4), h: H1 }, { omg: true, mt });
      } else slutsatser({ x: M, y: Y1, w: PW - 2 * M, h: H1 }, { omg: false, mt });
      // korten, 3 rader om 8 per sida
      const per = 8, kw = (PW - 2 * M - (per - 1) * 3) / per;
      for (let s0 = 0; s0 < res.grupper.length; s0 += 3 * per) {
        huvud('Sol på fasaderna – fasaderna');
        const kh = (PH - M - 8 - (M + 24) - 8) / 3;
        res.grupper.slice(s0, s0 + 3 * per).forEach((g, i) => kort(g, M + (i % per) * (kw + 3), M + 24 + Math.floor(i / per) * (kh + 4), kw, kh));
      }
    }
    /**
     * Slutsatserna på översiktssidan (0.17.2): vilka fasader som får mest och minst sol, den högsta samtidiga toppen,
     * vad som skuggar mest och vad som ingår i analysen. Räknat ur resultatet, inga bedömningar.
     */
    function slutsatser(ru, { omg, mt }) {
      fyll([250, 249, 246]); doc.rect(ru.x, ru.y, ru.w, ru.h, 'F');
      text('Slutsatser', ru.x + 3, ru.y + 5, 8, { vikt: 'bold' });
      const G = res.grupper.filter(g => g.area > 0);
      if (!G.length) return;
      const nr = g => `${nummer.get(g)} (${gruppNamn(g)})`;
      const max = (f, lista = G) => lista.reduce((m, g) => (f(g) > f(m) ? g : m), lista[0]);
      const rader = [];
      const mest = max(g => g.summa), minst = max(g => -g.summa);
      rader.push(['Mest sol', `${nr(mest)}: ${tal(mest.summa)} kWh/m²`]);
      rader.push(['Minst sol', `${nr(minst)}: ${tal(minst.summa)} kWh/m²`]);
      const topp = max(g => g.samtidig);
      rader.push(['Högst samtidig topp', `${nr(topp)}: ${tal(topp.samtidig)} W/m²${topp.nar ? ', ' + narText(topp.nar) : ''}`]);
      // söderfasaderna (öster till väster om söder) med mycket skugga, så att det syns vad som tar solen
      const skB = max(g => g.skuggning.volymer), skO = max(g => g.skuggning.omgivning);
      rader.push(['Mest skugga av andra byggnader', skB.skuggning.volymer >= 0.01 ? `${nr(skB)}: ${tal(skB.skuggning.volymer * 100)} % mindre direkt sol` : 'ingen fasad skuggas märkbart']);
      rader.push(['Mest skugga av omgivningen', skO.skuggning.omgivning >= 0.01 ? `${nr(skO)}: ${tal(skO.skuggning.omgivning * 100)} % mindre direkt sol (terräng och befintliga hus)` : 'ingen fasad skuggas märkbart']);
      if (mt) {
        const tr = max(g => (g.medTrad ? g.medTrad.skuggning : 0));
        rader.push(['Mest skugga av träden', tr.medTrad && tr.medTrad.skuggning >= 0.01 ? `${nr(tr)}: ${tal(tr.medTrad.skuggning * 100)} % mindre direkt sol, ${tal(tr.medTrad.summa)} i stället för ${tal(tr.summa)} kWh/m²` : 'träden tar ingen märkbar sol från fasaderna']);
      }
      const skugga = g => g.skuggning.volymer + (1 - g.skuggning.volymer) * g.skuggning.omgivning;
      const skuggade = G.filter(g => g.streck === 'S' && skugga(g) >= 0.15);
      if (skuggade.length) rader.push(['Söderfasader i skugga', skuggade.map(g => `${nummer.get(g)} (${tal(skugga(g) * 100)} %)`).join(', ')]);
      const lx = ru.x + 3, vx = ru.x + (omg ? 3 : 52), bw = ru.w - (vx - ru.x) - 3;
      let y = ru.y + 11;
      for (const [et, v] of rader) {
        if (omg) { text(et, lx, y, 6, { farg: Fa.gra }); y += 3.4; }
        else text(et, lx, y, 7, { farg: Fa.gra });
        doc.setFont(font, 'bold'); doc.setFontSize(omg ? 6.8 : 7.5);
        const vr = doc.splitTextToSize(v, bw);
        vr.forEach((t, i) => text(t, vx, y + i * 3.4, omg ? 6.8 : 7.5, { vikt: 'bold' }));
        y += vr.length * 3.4 + (omg ? 2 : 2.4);
      }
      // vad som ingår, så att det går att se vad som tar solen
      y += 1;
      doc.setFont(font, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...Fa.gra);
      const ing = 'Så är det räknat: klar himmel varje dag. Utan träd skuggar byggnaderna i projektet, terrängen (också längre bort) och de befintliga husen ur laserdatan; '
        + 'annan växtlighet i laserdatan räknas inte. ' + (mt ? 'Med träd skuggar också träden som syns i 3D-vyn, som kronor som släpper igenom en del av solen. ' : '')
        + 'Skugga = så mycket mindre direkt sol fasaden får; byggnadens egna delar (en gård, en flygel på samma kropp) räknas inte som skugga. '
        + 'Väggar mot en annan kropp räknas inte. Sfärer har inga lodräta fasader och räknas inte, men skuggar.'
        + (omg ? ' Grått och genomskinligt: befintliga hus inom 25 m, med höjden ur laserdatan. Fasaderna i de nedre vyerna har färgen för summan med träden.' : '');
      doc.splitTextToSize(ing, ru.w - 6).forEach((t, i) => { if (y + i * 2.8 < ru.y + ru.h - 2) doc.text(t, lx, y + i * 2.8, { baseline: 'middle' }); });
    }
    /**
     * Byggnaderna i parallellprojektion sedd mot kompassriktningen mot (grader, 45 = mot nordost), 30° ovanifrån.
     * Väggarna, taken och fasadpunkterna ritas bakifrån och fram (en vägg eller en takyta i taget), punkterna i
     * summans färg, och fasadernas nummer där fasaden vetter mot betraktaren.
     */
    /** Byggnaderna i projektet (0.17.1, FX: omgivningen, som Ersätt ger, är inga byggnader på bladet). */
    function projektVol() { return (opt.volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3 && v.golv === v.golv && v.roll !== 'omgivning'); }
    function omgVol() { return (opt.volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3 && v.golv === v.golv && v.roll === 'omgivning'); }
    function axonometri(ruta, mot, rubrik, med = null) {
      // ljuset från nordväst och ovanifrån, som på en karta: takfallen får olika ton
      const ljus = n => { const L = [-0.45, 0.45, 0.77]; return Math.max(0, Math.min(1, 0.35 + 0.65 * (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]))); };
      const el = 30 * RAD, a = mot * RAD, d = [Math.sin(a), Math.cos(a)], r = [Math.cos(a), -Math.sin(a)];
      // omgivningen (roll omgivning, Ersätt) är inga byggnader i projektet och ritas inte här (0.17.1, FX)
      const vol = projektVol();
      const alla = vol.flatMap(v => v.fotavtryck);
      const cx = alla.reduce((s, p) => s + p[0], 0) / alla.length, cy = alla.reduce((s, p) => s + p[1], 0) / alla.length;
      const z0 = Math.min(...vol.map(v => v.golv));
      const pr = (x, y, z) => { const hx = x - cx, hy = y - cy; return [hx * r[0] + hy * r[1], (z - z0) * Math.cos(el) + (hx * d[0] + hy * d[1]) * Math.sin(el)]; };
      // djupet längs blicken (0.17.2): bortåt i plan och nedåt; förut räknades bara avståndet i plan
      const djup = (x, y, z) => ((x - cx) * d[0] + (y - cy) * d[1]) * Math.cos(el) - (z - z0) * Math.sin(el);
      const enheter = [];
      // riktningen mot betraktaren, för att hoppa över ytor som vetter bort (0.16.8, FB)
      const motOss = [-d[0] * Math.cos(el), -d[1] * Math.cos(el), Math.sin(el)];
      // fasadernas punkter per fasad
      const perFasad = new Map();
      opt.punkter.forEach((p, k) => { if (!perFasad.has(p.f)) perFasad.set(p.f, []); perFasad.get(p.f).push(k); });
      const summa = med && res.punkt.summaMed && res.trad ? res.punkt.summaMed : res.punkt.summa, skS = SK.summa[1];
      const nyck = q => q.map(c => Math.round(c * 1000)).join(',');
      /**
       * Kropparna ur meshen (0.17.1, FU, FW, FY, FZ): samma geometri som 3D-vyn, så att valm, brutet tak, valv, sfär
       * och gård ritas som de är. Varje triangel som vetter mot betraktaren delas i bitar (högst 0,75 m på fasader med
       * punkter, annars 1,5 m) som ritas bakifrån och fram. Fasadens bitar får färgen av punkten de ligger i. Konturerna
       * är meshens veck och, för krökta ytor, bara silhuetten mot luften (Volym3D.kanter).
       */
      vol.forEach(v => {
        const h = V3.harledd(v), { pos, index, del } = h.mesh, mjuk = h.mesh.mjuk || [];
        const kontur = new Set(V3.kanter(h.mesh, { mot: motOss }).map(([a, b]) => { const k1 = nyck(a), k2 = nyck(b); return k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1; }));
        const arKontur = (a, b) => { const k1 = nyck(a), k2 = nyck(b); return kontur.has(k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1); };
        const fasader = res.fasader.map((f, fi) => ({ f, fi })).filter(({ f }) => f.id === v.id);
        const andra = vol.filter(w => w !== v);
        for (let t = 0; t < index.length; t += 3) {
          if (del[t / 3] === 'botten') continue;
          const q = [0, 1, 2].map(j => [pos[index[t + j] * 3], pos[index[t + j] * 3 + 1], pos[index[t + j] * 3 + 2]]);
          const u1 = q[1].map((c, j) => c - q[0][j]), u2 = q[2].map((c, j) => c - q[0][j]);
          let n = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]];
          const nl = Math.hypot(...n);
          if (!nl) continue;
          n = n.map(c => c / nl);
          if (n[0] * motOss[0] + n[1] * motOss[1] + n[2] * motOss[2] <= 0.005) continue;   // vetter bort
          const c = [0, 1, 2].map(j => (q[0][j] + q[1][j] + q[2][j]) / 3);
          // en yta som ligger an mot eller inne i en annan kropp syns inte (FB, och förenade kroppar). Prövas per bit
          // (0.17.2, GD): en hel vägg vars mitt låg inne i en lägre kropp framför försvann annars också ovanför den
          const inneI = m => andra.some(w => V3.inutiVolym(w, m[0] + n[0] * 0.05, m[1] + n[1] * 0.05, m[2] + n[2] * 0.05));
          // krökta ytor (sfär, valv, kupol) får takens ton hela vägen, annars blev klotet randigt vid ekvatorn
          const lodrat = Math.abs(n[2]) < 0.1 && !mjuk[t / 3];
          // fasaden som triangeln hör till: samma riktning och på fasadens linje
          let fas = null;
          if (lodrat) for (const { f, fi } of fasader) {
            if (f.nx * n[0] + f.ny * n[1] < 0.99) continue;
            const ex = f.b[0] - f.a[0], ey = f.b[1] - f.a[1], L2 = ex * ex + ey * ey;
            const tt = ((c[0] - f.a[0]) * ex + (c[1] - f.a[1]) * ey) / L2, dd = Math.abs((c[0] - f.a[0]) * f.nx + (c[1] - f.a[1]) * f.ny);
            if (dd < 0.08 && tt > -0.01 && tt < 1.01) { fas = { f, fi, ex, ey, L2 }; break; }
          }
          const pk = fas ? perFasad.get(fas.fi) || [] : [];
          const flaggor = [0, 1, 2].map(e => arKontur(q[e], q[(e + 1) % 3]));
          const lj = ljus(n);
          // bitar som delvis ligger inne i en annan kropp delas en gång till (0.17.2), så att kanten mot den blir jämn
          const bitar = [];
          for (const b of delaTriangel(q, flaggor, pk.length ? 0.75 : 1.5)) {
            if (!andra.length) { bitar.push(b); continue; }
            const m0 = [0, 1, 2].map(j => (b.q[0][j] + b.q[1][j] + b.q[2][j]) / 3);
            const hornInne = b.q.map(h => inneI(h.map((x, j) => x + (m0[j] - x) * 0.02))), antal = hornInne.filter(Boolean).length;
            if (antal === 0) bitar.push(b);
            else if (antal < 3) for (const bb of delaTriangel(b.q, b.f, 0.15)) { const mm = [0, 1, 2].map(j => (bb.q[0][j] + bb.q[1][j] + bb.q[2][j]) / 3); if (!inneI(mm)) bitar.push(Object.assign(bb, { vidKropp: true })); }
          }
          for (const b of bitar) {
            const m = [0, 1, 2].map(j => (b.q[0][j] + b.q[1][j] + b.q[2][j]) / 3);
            let rgb = null;
            if (pk.length) {
              // punkten som biten ligger i (punkterna är rutor w × h på väggen), annars den närmaste inom en ruta
              const tm = ((m[0] - fas.f.a[0]) * fas.ex + (m[1] - fas.f.a[1]) * fas.ey) / fas.L2 * Math.sqrt(fas.L2);
              let bast = null, bd = Infinity;
              for (const i of pk) {
                const p = opt.punkter[i], tp = ((p.x - fas.f.a[0]) * fas.ex + (p.y - fas.f.a[1]) * fas.ey) / Math.sqrt(fas.L2);
                const dx = Math.abs(tm - tp) / (p.w / 2), dz = Math.abs(m[2] - p.z) / (p.h / 2), dd = Math.max(dx, dz);
                if (dd < bd) { bd = dd; bast = i; }
              }
              if (bast != null && bd < 2) rgb = Fs.farg(summa[bast] / skS);
            }
            if (!rgb) { const g = lodrat ? Math.round(150 + 64 * lj) : Math.round(118 + 82 * lj); rgb = lodrat ? [g, g - 3, g - 10] : [g, g - 2, g - 6]; }
            // bitarna vid en annan kropp ritas lite tidigare, så att den andra kroppens kant hamnar över dem
            const dj = djup(m[0], m[1], m[2]) - (lodrat ? 0 : 0.02) + (b.vidKropp ? 0.3 : 0);
            enheter.push({ djup: dj, typ: 'yta', poly: b.q, rgb, kant: b.f, fas: fas ? fas.fi : null });
          }
        }
      });
      // omgivningen (0.17.0, FJ): befintliga hus som prismor och träden nära byggnaderna. Kroppar i omgivningen
      // (Ersätt) räknas som hus (0.17.1, FX). Träden är 3D-vyns detaljerade modeller i rätt storlek (0.17.1, FZ).
      const omg = [];
      if (med && med.omg) {
        const bx = alla.map(p => p[0]), by = alla.map(p => p[1]), MARG = 25;
        const nara = (x, y) => x > Math.min(...bx) - MARG && x < Math.max(...bx) + MARG && y > Math.min(...by) - MARG && y < Math.max(...by) + MARG;
        const hus = (med.omg.hus || []).concat(omgVol().map(v => ({ fotavtryck: v.fotavtryck, mark: v.golv, hojd: V3.topp(v) - v.golv })));
        for (const h of hus) {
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
              omg.push({ djup: djup((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, h.mark), typ: 'omgvagg', poly: [[a[0], a[1], h.mark], [b[0], b[1], h.mark], [b[0], b[1], zt], [a[0], a[1], zt]], forst: j === 0, sist: j === n - 1 });
            }
          });
          omg.push({ djup: djup(c[0], c[1], zt) - 0.3, typ: 'omgtak', poly: f.map(p => [p[0], p[1], zt]) });
        }
        const T3 = typeof Trad3D !== 'undefined' ? Trad3D : (typeof require === 'function' ? (() => { try { return require('./trad3d.js'); } catch (e) { return null; } })() : null);
        const trad = (med.omg.trad || []).filter(tr => nara(tr.x, tr.y));
        // högst 80 träd, de närmaste byggnaderna först
        trad.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
        for (const tr of trad.slice(0, 80)) omg.push({ djup: djup(tr.x, tr.y, tr.zc), typ: 'krona', t: tr, modell: T3 && tr.hojd > 0 ? tradTrianglar(T3, tr) : null });
      }
      /** Trädets trianglar i zonen: modellen (1 m hög och bred) skalad till höjden och kronbredden och vriden som i 3D-vyn. */
      function tradTrianglar(T3, tr) {
        const t = { x: tr.x, y: tr.y, hojd: tr.hojd, krona: tr.krona || tr.r * 2, art: tr.art };
        const m = T3.modell(T3.typ(t), 'detaljerad'), va = T3.variation(t), cv = Math.cos(va.vrid), sv = Math.sin(va.vrid);
        const kr = Math.max(1, t.krona), hh = Math.max(1, t.hojd), zm = tr.zMark != null ? tr.zMark : tr.zc - tr.hz * 2;
        const ut = [];
        for (let i = 0; i < m.pos.length; i += 9) {
          const q = [0, 1, 2].map(j => { const x = m.pos[i + j * 3] * kr, y = m.pos[i + j * 3 + 1] * hh, z = m.pos[i + j * 3 + 2] * kr; const xr = x * cv + z * sv, zr = -x * sv + z * cv; return [tr.x + xr, tr.y - zr, zm + y]; });
          const u1 = q[1].map((c, j) => c - q[0][j]), u2 = q[2].map((c, j) => c - q[0][j]);
          let n = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]];
          const nl = Math.hypot(...n); if (!nl) continue; n = n.map(c => c / nl);
          if (n[0] * motOss[0] + n[1] * motOss[1] + n[2] * motOss[2] <= 0) continue;
          const l = (0.55 + 0.6 * ljus(n)) * va.ljus, f = [m.farg[i], m.farg[i + 1], m.farg[i + 2]];
          // modellens färger är linjära; till sRGB med ljuset
          const rgb = f.map(c => Math.round(255 * Math.min(1, Math.pow(Math.min(1, c * l), 1 / 2.2))));
          const c = [0, 1, 2].map(j => (q[0][j] + q[1][j] + q[2][j]) / 3);
          ut.push({ q, rgb, dj: djup(c[0], c[1], c[2]) });
        }
        ut.sort((a, b) => b.dj - a.dj);
        return ut;
      }
      // skala: allt får plats i rutan
      const P = [];
      for (const e of enheter) e.poly.forEach(q => P.push(pr(...q)));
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
      // marken: en skugga av fotavtrycken rakt under, med gårdarna öppna
      fyll([226, 223, 216]);
      // varje kropp på sin egen golvhöjd, så att skuggan hamnar under den
      for (const v of vol) polygon(moturs(v.fotavtryck).map(p => [p[0] + 0.6, p[1] - 0.6, v.golv - 0.05]), 'F');
      fyll([250, 249, 246]);
      for (const v of vol) if (V3.nyForm(v)) V3.harledd(v).ringar.forEach(pol => pol.slice(1).forEach(hal => polygon(hal.map(p => [p[0] + 0.6, p[1] - 0.6, v.golv - 0.05]), 'F')));
      // ett träd framför en byggnad tonas ut, så att fasaden syns genom det (0.17.1, FZ)
      const volBox = vol.map(v => {
        const h = V3.harledd(v), pts = [];
        for (let i = 0; i < h.mesh.pos.length; i += 3) pts.push(S([h.mesh.pos[i], h.mesh.pos[i + 1], h.mesh.pos[i + 2]]));
        const c = V3.mitt(v);
        return { x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), y1: Math.max(...pts.map(p => p[1])), dj: djup(c[0], c[1], v.golv + v.takfot / 2) };
      });
      for (const e of omg) {
        if (e.typ === 'krona') {
          const T = e.t, a = S([T.x - T.r, T.y, T.zc + T.hz]), b = S([T.x + T.r, T.y, T.zc - T.hz * 2.2]);
          const x0 = Math.min(a[0], b[0]) - T.r * k, x1 = Math.max(a[0], b[0]) + T.r * k, y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
          e.framfor = volBox.some(q => x1 > q.x0 && x0 < q.x1 && y1 > q.y0 && y0 < q.y1 && e.djup < q.dj);
        }
        enheter.push(e);
      }
      // konturerna som egna streck (0.17.2), ritade efter ytorna (0.17.5.1)
      const streck = [];
      for (const e of enheter) {
        if (e.typ !== 'yta' || !e.kant) continue;
        e.poly.forEach((q, i) => { if (e.kant[i]) streck.push({ typ: 'kontur', a: q, b: e.poly[(i + 1) % e.poly.length] }); });
      }
      // kanter mitt på en yta där två kroppar möts plant (lika höga tak, väggar i liv) är inga konturer (0.17.4, GO)
      const vu = V3.utdragen ? vol.map(v => V3.utdragen(v)) : vol;
      if (vol.length > 1 && V3.synligaKanter) {
        const kvar = [];
        for (const st of streck) for (const [a, b] of V3.synligaKanter([[st.a, st.b]], vu)) kvar.push(Object.assign({}, st, { a, b }));
        streck.length = 0; streck.push(...kvar);
      }
      // linjerna där två kroppar möts (0.17.4, GN): en lägre kropps tak mot den högres vägg och väggar som korsar
      // varandra är inga kanter i någon av meshen. Samma linjer som 3D-vyn (Volym3D.skarningar), bara de som syns
      // när kropparna slås ihop
      if (vol.length > 1 && V3.skarningar && V3.synligaKanter) {
        let sk = [];
        try { sk = V3.synligaKanter(V3.skarningar(vu), vu); } catch (e) { sk = []; }
        for (const [a, b] of sk) streck.push({ typ: 'kontur', a, b });
      }
      /*
       * Konturerna ritas efter ytorna, i bitar om 0,25 m som var och en prövas med en stråle mot betraktaren mot alla
       * kroppars trianglar (0.17.5.1, HO). Förut sorterades de in bland ytorna efter djupet, och en stor yta bakom
       * kunde lägga sig över en del av en kant (det saknade strecket vid fasad 5) eller en bit bakom ett hörn synas.
       */
      const tri = [];
      for (const v of vu) {
        let m = null;
        try { m = V3.harledd(v).mesh; } catch (e) { m = null; }
        if (!m) continue;
        for (let i = 0; i + 2 < m.index.length; i += 3) {
          const T = [m.index[i], m.index[i + 1], m.index[i + 2]].map(k2 => [m.pos[k2 * 3], m.pos[k2 * 3 + 1], m.pos[k2 * 3 + 2]]);
          const P2 = T.map(q => pr(...q));
          tri.push({ T, x0: Math.min(P2[0][0], P2[1][0], P2[2][0]), x1: Math.max(P2[0][0], P2[1][0], P2[2][0]), y0: Math.min(P2[0][1], P2[1][1], P2[2][1]), y1: Math.max(P2[0][1], P2[1][1], P2[2][1]) });
        }
      }
      const skyms = (p, steg = 0.06) => {
        const o = p.map((c, i) => c + motOss[i] * steg), p2 = pr(...p);
        for (const t of tri) {
          if (p2[0] < t.x0 - 0.01 || p2[0] > t.x1 + 0.01 || p2[1] < t.y0 - 0.01 || p2[1] > t.y1 + 0.01) continue;
          const [A, B, C] = t.T;
          const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
          const h = [motOss[1] * e2[2] - motOss[2] * e2[1], motOss[2] * e2[0] - motOss[0] * e2[2], motOss[0] * e2[1] - motOss[1] * e2[0]];
          const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
          if (Math.abs(det) < 1e-12) continue;
          const f = 1 / det, sv = [o[0] - A[0], o[1] - A[1], o[2] - A[2]], u = f * (sv[0] * h[0] + sv[1] * h[1] + sv[2] * h[2]);
          if (u < -1e-9 || u > 1 + 1e-9) continue;
          const q = [sv[1] * e1[2] - sv[2] * e1[1], sv[2] * e1[0] - sv[0] * e1[2], sv[0] * e1[1] - sv[1] * e1[0]];
          const w = f * (motOss[0] * q[0] + motOss[1] * q[1] + motOss[2] * q[2]);
          if (w < -1e-9 || u + w > 1 + 1e-9) continue;
          if (f * (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) > 1e-4) return true;
        }
        return false;
      };
      // de synliga delarna av varje kontur, sammanhängande bitar som en linje
      const linjer = [], NUDD = [[0.03, 0, 0], [-0.03, 0, 0], [0, 0.03, 0], [0, -0.03, 0], [0, 0, 0.03], [0, 0, -0.03]];
      for (const st of streck) {
        const a = st.a, b = st.b, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.25));
        const vid = t => a.map((c, i) => c + (b[i] - c) * t);
        // en kant i ett inre hörn ligger i två ytor: prövas också en bit närmare betraktaren, så att den inte
        // skyms av ytan den själv ligger i (0.17.6, HW), och en liten bit åt sidorna (0.17.7, IG)
        const synsT = t => { const pj = vid(t); return !skyms(pj) || !skyms(pj, 0.2) || NUDD.some(o => !skyms([pj[0] + o[0], pj[1] + o[1], pj[2] + o[2]])); };
        // gränsen mellan synligt och skymt söks upp mellan två prov (0.17.7, IG): förut föll en hel bit om 0,25 m
        // bort där en kant gick in bakom en annan kropp, och det blev små luckor i hörnen
        const grans = (t0, t1, s0) => { for (let k = 0; k < 12; k++) { const m = (t0 + t1) / 2; if (synsT(m) === s0) t0 = m; else t1 = m; } return (t0 + t1) / 2; };
        const prov = Array.from({ length: n }, (_, j) => (j + 0.5) / n), syn = prov.map(synsT);
        let start = syn[0] ? 0 : null;
        for (let j = 1; j <= n; j++) {
          if (j === n) { if (start != null) linjer.push([vid(start), b.slice()]); break; }
          if (syn[j] === syn[j - 1]) continue;
          const tg = grans(prov[j - 1], prov[j], syn[j - 1]);
          if (syn[j]) start = tg; else { linjer.push([vid(start), vid(tg)]); start = null; }
        }
      }
      enheter.sort((p, q) => q.djup - p.djup);
      // fasadernas nummer efter allt annat (0.17.5.1, HO), på en synlig punkt längs fasaden
      const nummerAtt = [];
      const numrerade = new Set();
      for (const e of enheter) {
        if (e.typ !== 'yta' || e.fas == null || numrerade.has(e.fas)) continue;
        numrerade.add(e.fas);
        const f = res.fasader[e.fas], pk = perFasad.get(e.fas) || [];
        if (!pk.length || f.nx * d[0] + f.ny * d[1] >= -0.02) continue;
        const dl = (f.delar && f.delar.length ? f.delar : [[0, 1]]).reduce((m2, q) => (q[1] - q[0] > m2[1] - m2[0] ? q : m2));
        const zs = pk.map(i => opt.punkter[i].z), zm = (Math.min(...zs) + Math.max(...zs)) / 2;
        const punkt = t => [f.a[0] + (f.b[0] - f.a[0]) * t + f.nx * 0.2, f.a[1] + (f.b[1] - f.a[1]) * t + f.ny * 0.2, zm];
        const tm = (dl[0] + dl[1]) / 2;
        const prov = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].map(s2 => dl[0] + (dl[1] - dl[0]) * s2);
        const t = prov.find(t2 => !skyms(punkt(t2)));
        if (t != null) nummerAtt.push({ p: S(punkt(t)), nr: nummer.get(gruppFor(f)) });
        else if (!skyms(punkt(tm))) nummerAtt.push({ p: S(punkt(tm)), nr: nummer.get(gruppFor(f)) });
      }
      enheter.forEach(e => {
        if (e.typ === 'yta') {
          // samma färg på kanten, så att bitarna inte syns som linjer
          fyll(e.rgb); doc.setDrawColor(...e.rgb); doc.setLineWidth(0.06); polygon(e.poly, 'FD');
          return;
        }
        if (e.typ === 'omgvagg' || e.typ === 'omgtak') {
          genom(e.typ === 'omgtak' ? 0.35 : 0.25); fyll([150, 152, 156]); polygon(e.poly, 'F'); genom(1);
          doc.setDrawColor(120, 122, 128); doc.setLineWidth(0.12);
          if (e.typ === 'omgtak') polygon(e.poly, 'S');
          else {
            // bara väggens kontur, inte remsornas skarvar
            const [q0, q1, q2, q3] = e.poly.map(S);
            doc.line(q0[0], q0[1], q1[0], q1[1]); doc.line(q3[0], q3[1], q2[0], q2[1]);
            if (e.forst) doc.line(q0[0], q0[1], q3[0], q3[1]);
            if (e.sist) doc.line(q1[0], q1[1], q2[0], q2[1]);
          }
          return;
        }
        if (e.typ === 'krona') {
          if (e.modell && e.modell.length) {
            genom(e.framfor ? 0.3 : 1);
            // utan kant när trädet är uttonat, annars syns trianglarna som ett nät
            for (const tq of e.modell) { fyll(tq.rgb); if (e.framfor) polygon(tq.q, 'F'); else { doc.setDrawColor(...tq.rgb); doc.setLineWidth(0.04); polygon(tq.q, 'FD'); } }
            genom(1);
            return;
          }
          const T = e.t, c = S([T.x, T.y, T.zc]), fot = S([T.x, T.y, T.zc - T.hz * 2.2]);
          const rx = T.r * k, ry = Math.hypot(T.hz * Math.cos(el), T.r * Math.sin(el)) * k;
          doc.setDrawColor(110, 90, 70); doc.setLineWidth(0.3); doc.line(fot[0], fot[1], c[0], c[1] + ry * 0.4);
          genom(0.4); fyll([92, 150, 84]); doc.ellipse(c[0], c[1], rx, ry, 'F'); genom(1);
          doc.setDrawColor(60, 110, 60); doc.setLineWidth(0.15); doc.ellipse(c[0], c[1], rx, ry, 'S');
        }
      });
      doc.setDrawColor(70, 72, 76); doc.setLineWidth(0.22);
      if (doc.setLineCap) doc.setLineCap('round');
      for (const [a3, b3] of linjer) { const a = S(a3), b = S(b3); doc.line(a[0], a[1], b[0], b[1]); }
      if (doc.setLineCap) doc.setLineCap('butt');
      for (const n of nummerAtt) badge(n.p[0], n.p[1], n.nr);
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
      const vol = projektVol();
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
        // innergården (0.17.1, FW)
        if (V3 && V3.nyForm(v)) V3.harledd(v).ringar.forEach(pol => pol.slice(1).forEach(hal => {
          const h0 = S(hal[0]); doc.moveTo(h0[0], h0[1]); hal.slice(1).forEach(p => { const s1 = S(p); doc.lineTo(s1[0], s1[1]); }); doc.close();
          fyll([250, 249, 246]); doc.fillStroke();
        }));
      }
      // byggnadernas namn i nyckelplanen (0.17.0, FJ), ett per namn mitt i den största kroppen med det namnet
      const perNamn = new Map();
      vol.forEach((v, vi) => {
        const n = v.namn || `Kropp ${vi + 1}`, a = Math.abs(ytaMt(v.fotavtryck));
        if (!perNamn.has(n) || perNamn.get(n).a < a) perNamn.set(n, { a, v });
      });
      for (const [n, { v }] of perNamn) {
        const f = v.fotavtryck;
        let c = f.reduce((s2, p) => [s2[0] + p[0] / f.length, s2[1] + p[1] / f.length], [0, 0]);
        // en kropp med gård: namnet i den södra längan, inte mitt i gården (0.17.1)
        const hal = V3 && V3.nyForm(v) ? V3.harledd(v).ringar.flatMap(pol => pol.slice(1)) : [];
        if (hal.length) { const y0 = Math.min(...f.map(p => p[1])), yh = Math.min(...hal[0].map(p => p[1])); c = [c[0], (y0 + yh) / 2]; }
        const m = S(c);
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
        // fasaderna mot gården: numret strax innanför väggen, så att det stannar i gården (0.17.1)
        const o = f.gard ? 2.2 : 5.5;
        badge(m[0] + f.nx * o, m[1] - f.ny * o, nummer.get(g), f.gard ? 1.8 : 2.3);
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
