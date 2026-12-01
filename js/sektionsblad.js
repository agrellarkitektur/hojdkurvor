// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Sektionerna som PDF (0.17.3, EC): en sektion per A3-blad i en vanlig arkitektskala, med marken i snittet,
 * husen och skissen i snitt (fyllda) och i vy, träden och terrängen bakom, en referenslinje med avstånden och
 * höjderna, och bokstäverna i ändarna. Samma geometri som DXF:en (Analys.sektion och Sektionsvy.rita).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./utskrift.js'));
  else root.Sektionsblad = factory(root.Utskrift);
}(typeof self !== 'undefined' ? self : this, function (UtskriftMod) {
  'use strict';
  const U = () => (typeof Utskrift !== 'undefined' ? Utskrift : UtskriftMod);
  const komma = (v, d = 0) => Number(v).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const SKALOR = [100, 200, 250, 400, 500, 1000, 2000, 5000];
  const FARG = {
    mark: [120, 84, 52], markYta: [236, 230, 220], markVy: [176, 150, 120], byggnad: [205, 200, 194], skiss: [250, 222, 205],
    vy: [72, 76, 80], vySkiss: [214, 90, 40], trad: [63, 122, 58], blck: [23, 25, 27], gra: [120, 124, 128],
  };

  /** Största skalan (mest detalj) där bredden och höjden får plats. */
  function skala(bredd, hojd, fw, fh) {
    return SKALOR.find(s => bredd * 1000 / s <= fw && hojd * 1000 / s <= fh) || SKALOR[SKALOR.length - 1];
  }

  /**
   * opt: { sektioner: [{ namn, langd, mark, yta, vy (Sektionsvy.rita) }], titel: { projekt, kommun, kallor, datum }, fonter, dz }
   * Ger PDF:en som ArrayBuffer.
   */
  function pdf(opt) {
    const Ut = U(), format = 'a3', liggande = true;
    const [PW, PH] = Ut.papper(format, liggande), MARG = Ut.MARG;
    const { doc, font, mono } = Ut.nyttDokument(format, liggande, opt.fonter);
    doc.setProperties({ title: `Sektioner ${(opt.titel && opt.titel.projekt) || ''}`.trim(), creator: 'Höjdkurvor' });
    const text = (s, x, y, pt, o = {}) => {
      doc.setFont(o.mono ? mono : font, o.mono ? 'normal' : (o.vikt || 'normal')); doc.setFontSize(pt); doc.setTextColor(...(o.farg || FARG.blck));
      doc.text(String(s), x, y, { align: o.ha || 'left', baseline: o.va || 'middle', angle: o.vinkel || 0 });
    };
    const t = opt.titel || {};
    opt.sektioner.forEach((s, nr) => {
      if (nr) doc.addPage(format, 'landscape');
      const v = s.vy || { snitt: [], vy: [], trad: [], markVy: [] };
      // höjderna som ska få plats
      let zmin = Infinity, zmax = -Infinity;
      const med = p => { if (p[1] < zmin) zmin = p[1]; if (p[1] > zmax) zmax = p[1]; };
      s.mark.forEach(med); s.yta.forEach(med);
      [].concat(v.snitt, v.vy, v.trad).forEach(l => l.pts.forEach(med)); v.markVy.forEach(l => l.forEach(med));
      const ref = Math.floor((zmin - 2) / 5) * 5;
      const top = zmax + 2;
      // ritytan: rubriken överst, referenslinjens text och sidfoten nederst
      const fx = MARG + 16, fw = PW - 2 * MARG - 26, fy = MARG + 20, fh = PH - 2 * MARG - 40;
      const sk = skala(s.langd, top - ref, fw, fh), k = 1000 / sk;
      const x0 = fx + (fw - s.langd * k) / 2, yRef = fy + fh - (fh - (top - ref) * k) / 2;
      const P = (d, z) => [x0 + d * k, yRef - (z - ref) * k];
      const L = (pts, stang) => { const [a, b] = P(...pts[0]); doc.moveTo(a, b); for (let i = 1; i < pts.length; i++) { const [x, y] = P(...pts[i]); doc.lineTo(x, y); } if (stang) doc.close(); };

      // rubriken
      text(`Sektion ${s.namn}–${s.namn}´${t.projekt ? ' – ' + t.projekt : ''}`, MARG, MARG + 4, 16, { vikt: 'bold' });
      text([t.kommun, `Längd ${komma(s.langd, 1)} m`, v.djup ? `siktdjup ${komma(v.djup)} m` : null, 'höjder i RH 2000', `skala 1:${komma(sk)} i A3`].filter(Boolean).join('. ') + '.', MARG, MARG + 11, 7.5);

      doc.saveGraphicsState();
      doc.rect(fx - 14, fy - 4, fw + 18, fh + 8, null); doc.clip(); doc.discardPath();
      // terrängen bakom snittet, tunt
      doc.setLineDashPattern([], 0);
      doc.setDrawColor(...FARG.markVy); doc.setLineWidth(0.15);
      v.markVy.forEach(l => { L(l, false); doc.stroke(); });
      // husen och skissen i vy
      for (const l of v.vy) { doc.setDrawColor(...(l.slag === 'skiss' ? FARG.vySkiss : FARG.vy)); doc.setLineWidth(l.slag === 'skiss' ? 0.22 : 0.15); L(l.pts, false); doc.stroke(); }
      // träden
      doc.setDrawColor(...FARG.trad);
      for (const l of v.trad) { doc.setLineWidth(l.snitt ? 0.2 : 0.13); L(l.pts, false); doc.stroke(); }
      // marken i snittet: fylld ner till referenslinjen
      if (s.mark.length > 1) {
        doc.setFillColor(...FARG.markYta);
        L(s.mark.concat([[s.mark[s.mark.length - 1][0], ref], [s.mark[0][0], ref]]), true); doc.fill();
      }
      // det som skärs: fyllt med en tjock kontur
      for (const l of v.snitt) {
        doc.setFillColor(...(l.slag === 'skiss' ? FARG.skiss : FARG.byggnad)); doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.5);
        L(l.pts, l.sluten); if (l.sluten) doc.fillStroke(); else doc.stroke();
      }
      doc.setDrawColor(...FARG.mark); doc.setLineWidth(0.5);
      if (s.mark.length > 1) { L(s.mark, false); doc.stroke(); }
      doc.restoreGraphicsState();

      // referenslinjen med avstånden var 10:e meter (eller glesare i små skalor)
      const steg = [5, 10, 20, 50, 100, 200].find(x => x * k >= 12) || 200;
      doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.2);
      const [ra, rb] = [P(0, ref), P(s.langd, ref)];
      doc.line(ra[0], ra[1], rb[0], rb[1]);
      for (let d = 0; d <= s.langd + 1e-6; d += steg) { const [x, y] = P(d, ref); doc.line(x, y, x, y + 1.5); text(komma(d), x, y + 3.6, 6, { ha: 'center', mono: true }); }
      text(`+${komma(ref - (opt.dz || 0), 1)}`, ra[0] - 2, ra[1], 6.5, { ha: 'right', mono: true });
      // höjdskala till vänster
      const zsteg = [1, 2, 5, 10, 20, 50].find(x => x * k >= 8) || 50;
      for (let z = ref + zsteg; z <= top; z += zsteg) { const [x, y] = P(0, z); doc.setDrawColor(...FARG.gra); doc.line(x - 4, y, x - 2.5, y); text(`+${komma(z - (opt.dz || 0))}`, x - 5, y, 5.5, { ha: 'right', mono: true, farg: FARG.gra }); }
      // bokstäverna och markens höjder i ändarna
      for (const [d, nm] of [[0, s.namn], [s.langd, s.namn + '´']]) {
        const zm = (s.mark.find(p => Math.abs(p[0] - d) < 0.3) || s.mark[d ? s.mark.length - 1 : 0])[1];
        const [x, y] = P(d, zm);
        text(nm, x, P(0, top)[1] - 2, 14, { ha: 'center', vikt: 'bold' });
        doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.3); doc.setLineDashPattern([2, 1], 0);
        doc.line(x, P(0, top)[1] + 1, x, y - 1.5); doc.setLineDashPattern([], 0);
        text(`+${komma(zm - (opt.dz || 0), 2)}`, x + (d ? -1 : 1), y - 3, 6.5, { ha: d ? 'right' : 'left', mono: true });
      }

      // teckenförklaringen och skalstocken nederst
      const fy2 = PH - MARG - 8;
      const rad = [];
      rad.push([(x, y) => { doc.setFillColor(...FARG.markYta); doc.rect(x, y - 1.1, 7, 2.2, 'F'); doc.setDrawColor(...FARG.mark); doc.setLineWidth(0.5); doc.line(x, y - 1.1, x + 7, y - 1.1); }, 'Mark i snittet']);
      if (v.markVy.length) rad.push([(x, y) => { doc.setDrawColor(...FARG.markVy); doc.setLineWidth(0.15); doc.line(x, y, x + 7, y); }, 'Mark bakom']);
      if (v.snitt.some(l => l.slag !== 'skiss')) rad.push([(x, y) => { doc.setFillColor(...FARG.byggnad); doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.5); doc.rect(x, y - 1.1, 7, 2.2, 'FD'); }, 'Byggnad i snitt']);
      if (v.snitt.some(l => l.slag === 'skiss')) rad.push([(x, y) => { doc.setFillColor(...FARG.skiss); doc.setDrawColor(...FARG.blck); doc.setLineWidth(0.5); doc.rect(x, y - 1.1, 7, 2.2, 'FD'); }, 'Skiss i snitt']);
      if (v.vy.some(l => l.slag !== 'skiss')) rad.push([(x, y) => { doc.setDrawColor(...FARG.vy); doc.setLineWidth(0.15); doc.rect(x, y - 1.1, 7, 2.2, 'S'); }, 'Byggnad i vy']);
      if (v.vy.some(l => l.slag === 'skiss')) rad.push([(x, y) => { doc.setDrawColor(...FARG.vySkiss); doc.setLineWidth(0.22); doc.rect(x, y - 1.1, 7, 2.2, 'S'); }, 'Skiss i vy']);
      if (v.trad.length) rad.push([(x, y) => { doc.setDrawColor(...FARG.trad); doc.setLineWidth(0.15); doc.circle(x + 3.5, y - 0.3, 1.2, 'S'); doc.line(x + 3.5, y + 0.9, x + 3.5, y + 1.6); }, 'Träd']);
      let lx = MARG;
      for (const [rita, namn] of rad) { rita(lx, fy2); text(namn, lx + 9, fy2, 6.5); doc.setFont(font, 'normal'); doc.setFontSize(6.5); lx += 9 + doc.getTextWidth(namn) + 6; }
      // skalstock
      const sx = lx + 4, segm = steg / 2;
      doc.setLineWidth(0.2); doc.setDrawColor(...FARG.blck);
      for (let i = 0; i < 4; i++) { doc.setFillColor(...(i % 2 ? [255, 255, 255] : FARG.blck)); doc.rect(sx + i * segm * k, fy2 - 0.8, segm * k, 1.6, 'FD'); }
      text('0', sx, fy2 - 2.4, 5.5, { ha: 'center', mono: true }); text(`${komma(segm * 4)} m`, sx + 4 * segm * k, fy2 - 2.4, 5.5, { ha: 'center', mono: true });
      const not = [v.djup ? `Byggnader, skiss och träd inom ${komma(v.djup)} m bakom snittet, så långt de finns i underlaget (utsnittet).` : 'Utan siktdjup: bara det som skärs.',
        'Husens höjder och tak ur laserdatan, förenklade. Träden är symboler skalade efter höjd och krona; de är hittade automatiskt i laserdatan, högst ungefärliga, och fel förekommer.', t.kallor || '© Lantmäteriet (CC BY 4.0).'].join(' ');
      doc.setFont(font, 'normal'); doc.setFontSize(5.5);
      doc.splitTextToSize(not, PW - 2 * MARG - 60).slice(0, 2).forEach((r, i) => text(r, MARG, fy2 + 4.5 + i * 2.6, 5.5, { farg: FARG.gra }));
      if (t.datum) text(t.datum, PW - MARG - 34, MARG + 4, 7, { ha: 'right', mono: true });
      Ut.marke(doc, PW - MARG - 30, PH - MARG - 4.6, 4.5, Ut.F.blck, Ut.F.annot);
      doc.setFont(font, 'bold'); doc.setFontSize(8);
      Ut.ordbild(doc, PW - MARG - 24.4, PH - MARG - 1.8);
    });
    return doc.output('arraybuffer');
  }

  return { pdf, skala, SKALOR };
}));
