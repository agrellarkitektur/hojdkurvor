// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Skalenlig utskrift (PDF) med samma lager som kartan, A4–A1, och skuggstudieblad.
 * Kräver jsPDF (window.jspdf). Grafiken följer Höjdkurvor: blå ram, orange markeringar.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Utskrift = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FORMAT = { a4: [297, 210], a3: [420, 297], a2: [594, 420], a1: [841, 594] };
  const MARG = 10;
  const komma = (v, d = 0) => Number(v).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const KURVSTIL = { HOJDKURVA_0_25M: 0.06, HOJDKURVA_0_5M: 0.09, HOJDKURVA_1M: 0.14, HOJDKURVA_5M: 0.28, HOJDKURVA_10M: 0.42 };
  const F = {                                   // färger i utskriften
    kurva: [143, 79, 34], ram: [29, 79, 140], annot: [232, 85, 40], trad: [63, 122, 58], sp: [170, 30, 30],
    vag: [107, 98, 88], blck: [23, 25, 27], gra: [94, 98, 102], ljus: [217, 217, 212],
  };
  // HMK – Kartografi 2025 (0.17.6, FS): färger, bredder och valen (transparens, trädfärg)
  const HMK = () => (typeof Hmk !== 'undefined' ? Hmk : globalThis.Hmk) || (typeof require === 'function' ? require('./hmk.js') : null);
  const VAGSTIL = {
    VAG_HUVUDVAG: { b: 0.55 }, VAG_LOKALGATA: { b: 0.38 }, VAG_GANG_CYKEL: { b: 0.2, streck: [1.2, 0.8] }, VAG_OVRIG: { b: 0.28, streck: [2.5, 1] },
  };

  /** Kropp.kartytor (0.17.4, GO), eller alla volymer som skiss när Kropp saknas (enhetstester utan kropp.js). */
  function kartytor(volymer) {
    const K = typeof Kropp !== 'undefined' ? Kropp : globalThis.Kropp;
    if (K && K.kartytor) return K.kartytor(volymer || []);
    return { befintliga: [], skiss: (volymer || []).filter(v => v.fotavtryck && v.fotavtryck.length >= 3).map(v => [v.fotavtryck]) };
  }

  function nyttDokument(format, liggande, fonter) {
    const { jsPDF } = (typeof window !== 'undefined' ? window.jspdf : require('jspdf'));
    const doc = new jsPDF({ orientation: liggande ? 'landscape' : 'portrait', unit: 'mm', format, compress: true });
    let font = 'helvetica', mono = 'courier';
    if (fonter) {
      doc.addFileToVFS('Familjen-Regular.ttf', fonter.normal); doc.addFont('Familjen-Regular.ttf', 'Familjen', 'normal');
      doc.addFileToVFS('Familjen-Bold.ttf', fonter.bold); doc.addFont('Familjen-Bold.ttf', 'Familjen', 'bold');
      font = 'Familjen';
      if (fonter.mono) { doc.addFileToVFS('PlexMono.ttf', fonter.mono); doc.addFont('PlexMono.ttf', 'PlexMono', 'normal'); mono = 'PlexMono'; }
    }
    doc.setLineCap('round'); doc.setLineJoin('round');
    return { doc, font, mono };
  }

  /** Ytterformatet för pappret (mm) med hänsyn till orientering. */
  function papper(format, liggande) {
    const [a, b] = FORMAT[format];
    return liggande ? [Math.max(a, b), Math.min(a, b)] : [Math.min(a, b), Math.max(a, b)];
  }

  /** Största standardskala som får plats, bland vanliga arkitektskalor. */
  function foreslaSkala(r, format, liggande) {
    const [W, H] = papper(format, liggande);
    const fw = W - 2 * MARG, fh = H - 2 * MARG - 36;
    for (const s of [100, 200, 250, 400, 500, 1000, 2000, 5000]) {
      if ((r.xmax - r.xmin) * 1000 / s <= fw && (r.ymax - r.ymin) * 1000 / s <= fh) return s;
    }
    return 5000;
  }

  /**
   * Kartfältet i zonkoordinater för en utskrift (för att hämta bakgrundskartan). centrum (valfritt, 0.16.4, BÄ):
   * punkten som hamnar mitt i kartfältet ovanför namnrutan; annars utsnittets mitt.
   */
  function kartfalt(r, format, liggande, skala, centrum) {
    const [PW, PH] = papper(format, liggande);
    const k = 1000 / skala, fw = PW - 2 * MARG, fh = PH - 2 * MARG;
    const [mx, my] = centrum || [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2], cyOff = (fh - 34) / 2;
    return { xmin: mx - fw / 2 / k, xmax: mx + fw / 2 / k, ymax: my + cyOff / k, ymin: my - (fh - cyOff) / k };
  }

  /**
   * Var en text ska sättas (vänsterställd på baslinjen) för att hamna med ha/va i (x, y) när den är vriden
   * vinkel grader (0.16.4): jsPDF vrider inte förskjutningen för align och baseline, så vridna texter hamnade
   * bredvid sin punkt. Typsnitt och storlek ska vara satta.
   */
  function ankare(doc, s, x, y, pt, ha, va, vinkel) {
    const ar = (vinkel || 0) * Math.PI / 180, dir = [Math.cos(ar), -Math.sin(ar)], upp = [-Math.sin(ar), -Math.cos(ar)];
    const h = pt * 0.3528, w = doc.getTextWidth(s);
    const dx = ha === 'center' ? -w / 2 : ha === 'right' ? -w : 0;
    const dy = va === 'middle' ? -0.34 * h : va === 'top' ? -0.72 * h : va === 'bottom' ? 0.22 * h : 0;
    return [x + dir[0] * dx + upp[0] * dy, y + dir[1] * dx + upp[1] * dy];
  }

  /** Ordbilden höjdkurvor.se med punkten i accentfärgen, som i menyraden. Typsnitt och storlek sätts av anroparen. */
  function ordbild(doc, x, y) {
    const o = { baseline: 'middle' }, wl = doc.getTextWidth('höjdkurvor');
    doc.setTextColor(...F.blck); doc.text('höjdkurvor', x, y, o);
    doc.setTextColor(...F.annot); doc.text('.', x + wl, y, o);
    doc.setTextColor(...F.blck); doc.text('se', x + wl + doc.getTextWidth('.'), y, o);
  }

  /** Märket (tre höjdkurvor och ett kors) ritat i PDF. */
  function marke(doc, x, y, sz, ring, kors) {
    const sk = sz / 64;
    const ell = (cx, cy, rx, ry) => {
      const v = -14 * Math.PI / 180, c = Math.cos(v), s = Math.sin(v), pts = [];
      for (let i = 0; i <= 48; i++) {
        const a = i / 48 * 2 * Math.PI, ex = rx * Math.cos(a), ey = ry * Math.sin(a);
        const px = 32 + (cx - 32 + ex) * c - (cy - 32 + ey) * s, py = 32 + (cx - 32 + ex) * s + (cy - 32 + ey) * c;
        pts.push([x + px * sk, y + py * sk]);
      }
      doc.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(p => doc.lineTo(p[0], p[1])); doc.stroke();
    };
    doc.setDrawColor(...ring); doc.setLineWidth(2.4 * sk);
    ell(30, 34, 27, 21); ell(34.5, 31, 17.5, 13.5); ell(38, 29, 8.5, 6.5);
    doc.setDrawColor(...kors); doc.line(x + 36 * sk, y + 27 * sk, x + 43 * sk, y + 27 * sk); doc.line(x + 39.5 * sk, y + 23.5 * sk, x + 39.5 * sk, y + 30.5 * sk);
  }

  // ------------------------------------------------------------------
  // Plankarta i skala
  // ------------------------------------------------------------------
  /**
   * opt: { format, liggande, skala, utsnitt, lager: {...}, titel: {...}, fonter }
   * lager: { bakgrund: {bild (dataURL), x0, y1, W, H, s}, kurvor, siffror, marktacke: {ytor}, marktackeFarg,
   *          byggnader: [{fotavtryck, hal, husnummer, centrum}], fastigheter: {granser, ytor},
   *          hom: {bild, x0, y1, W, H, s}, ortofoto: {bild (JPEG), x0, y1, W, H, s, ar}, skuggor: {konturer, etikett}, trad, stompunkter, dz, vagar: {linjer},
   *          sektioner: [{namn, a, b, vand}], nollpunkt: {x, y}, ram, rutnat }
   */
  function plan(opt) {
    const { format, liggande, skala, utsnitt: r } = opt;
    const [PW, PH] = papper(format, liggande);
    const { doc, font, mono } = nyttDokument(format, liggande, opt.fonter);
    doc.setProperties({ title: `${opt.titel.projekt || 'Terrängunderlag'} 1:${skala}`, creator: 'Höjdkurvor' });
    const k = 1000 / skala;
    const fx0 = MARG, fy0 = MARG, fw = PW - 2 * MARG, fh = PH - 2 * MARG;
    // utskriftsytan kan flyttas inom utsnittet (0.16.4, BÄ): opt.centrum hamnar mitt i kartfältet
    const [mx, my] = Array.isArray(opt.centrum) ? opt.centrum : [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2];
    const cx = fx0 + fw / 2, cy = fy0 + (fh - 34) / 2;      // centrera ovanför namnrutan
    const P = (x, y) => [cx + (x - mx) * k, cy - (y - my) * k];
    const L = (pts, stang) => {
      if (pts.length < 2) return;
      const [a, b] = P(pts[0][0], pts[0][1]); doc.moveTo(a, b);
      for (let i = 1; i < pts.length; i++) { const [x, y] = P(pts[i][0], pts[i][1]); doc.lineTo(x, y); }
      if (stang) doc.close();
    };
    const text = (s, x, y, pt, o = {}) => {
      doc.setFont(o.mono ? mono : font, o.mono ? 'normal' : (o.vikt || 'normal')); doc.setFontSize(pt);
      const [ax, ay] = ankare(doc, String(s), x, y, pt, o.ha || 'left', o.va || 'middle', o.vinkel || 0);
      doc.text(String(s), ax, ay, { align: 'left', baseline: 'alphabetic', angle: o.vinkel || 0 });
    };
    const halo = (s, x, y, pt, o = {}) => {
      doc.setFont(o.mono ? mono : font, o.mono ? 'normal' : (o.vikt || 'normal')); doc.setFontSize(pt);
      [x, y] = ankare(doc, String(s), x, y, pt, o.ha || 'center', o.va || 'middle', o.vinkel || 0);
      const opt2 = { align: 'left', baseline: 'alphabetic', angle: o.vinkel || 0 };
      // ingen vit kontur runt texten (0.16.8, ägarens önskan). Över en bakgrundskarta eller ett ortofoto, där
      // kontrasten annars blir för dålig, en vit ruta bakom hela texten i stället.
      if (g.bakgrund || g.ortofoto || o.ruta) {
        const ar = (o.vinkel || 0) * Math.PI / 180, dir = [Math.cos(ar), -Math.sin(ar)], upp = [-Math.sin(ar), -Math.cos(ar)];
        const h = pt * 0.3528, w = doc.getTextWidth(String(s)), m = 0.35, lo = -0.25 * h - m, hi = 0.75 * h + m;
        const q = (a, b) => [x + dir[0] * a + upp[0] * b, y + dir[1] * a + upp[1] * b], hr = [q(-m, lo), q(w + m, lo), q(w + m, hi), q(-m, hi)];
        doc.setFillColor(255, 255, 255); doc.moveTo(hr[0][0], hr[0][1]); hr.slice(1).forEach(p => doc.lineTo(p[0], p[1])); doc.close(); doc.fill();
      }
      doc.setTextColor(...(o.farg || F.blck));
      doc.text(String(s), x, y, Object.assign({ renderingMode: 'fill' }, opt2));
    };
    const g = opt.lager || {};
    const klippRuta = (x0, y0, w, h) => { doc.saveGraphicsState(); doc.rect(x0, y0, w, h, null); doc.clip(); doc.discardPath(); };
    const klippUtsnitt = () => { doc.saveGraphicsState(); L([[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]], true); doc.clip(); doc.discardPath(); };

    klippRuta(fx0, fy0, fw, fh);

    // bakgrundskarta över hela kartfältet
    if (g.bakgrund && g.bakgrund.bild) {
      const b = g.bakgrund, [x0, y0] = P(b.x0, b.y1);
      doc.addImage(b.bild, 'JPEG', x0, y0, b.W * b.s * k, b.H * b.s * k, undefined, 'FAST');
    }
    // ortofoto, bara inom utsnittet
    if (g.ortofoto && g.ortofoto.bild) {
      klippUtsnitt();
      const o = g.ortofoto, [x0, y0] = P(o.x0 - o.s / 2, o.y1 + o.s / 2);
      doc.addImage(o.bild, 'JPEG', x0, y0, o.W * o.s * k, o.H * o.s * k, undefined, 'FAST');
      doc.restoreGraphicsState();
    }
    // marktäcke (halvgenomskinligt om det finns en bakgrundskarta eller ett ortofoto)
    if (g.marktacke) {
      doc.saveGraphicsState();
      // genomskinligt bara som val (0.17.6, HMK 3.3.3 a avråder)
      if ((g.bakgrund || g.ortofoto) && HMK().val().transparens) doc.setGState(new doc.GState({ opacity: 0.55 }));
      doc.setLineWidth(0.08); doc.setDrawColor(150, 150, 150);
      for (const y of g.marktacke.ytor) {
        doc.setFillColor(...(g.marktackeFarg ? g.marktackeFarg(y.klass) : [235, 235, 235]));
        y.ringar.forEach(ring => L(ring, true));
        doc.fillStrokeEvenOdd();
      }
      doc.restoreGraphicsState();
    }
    // höjd över mark (genomskinlig under 1,5 m), bara inom utsnittet
    if (g.hom && g.hom.bild) {
      klippUtsnitt();
      const [x0, y0] = P(g.hom.x0 - g.hom.s / 2, g.hom.y1 + g.hom.s / 2);
      doc.addImage(g.hom.bild, 'PNG', x0, y0, g.hom.W * g.hom.s * k, g.hom.H * g.hom.s * k, undefined, 'FAST');
      doc.restoreGraphicsState();
    }
    // lutning, bara inom utsnittet
    if (g.lutning && g.lutning.konturer) {
      // som vektor: en fyllning per klass (jämn–udda, så att hål blir hål)
      klippUtsnitt();
      const farger = { 1: [241, 215, 122], 2: [237, 162, 90], 3: [200, 85, 61] };
      // flackare än 1:50 är grunden under de andra klasserna
      doc.setFillColor(185, 215, 160);
      L([[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]], true); doc.fill();
      doc.setLineWidth(0.05);
      for (const kl of [1, 2, 3]) {
        const ringar = g.lutning.konturer.filter(kt => kt.klass === kl);
        if (!ringar.length) continue;
        doc.setFillColor(...farger[kl]); doc.setDrawColor(...farger[kl]);
        ringar.forEach(kt => L(kt.pts, true));
        doc.fillStrokeEvenOdd();
      }
      doc.restoreGraphicsState();
    } else if (g.lutning) {
      klippUtsnitt();
      const b = g.lutning, [x0, y0] = P(b.x0 - b.s / 2, b.y1 + b.s / 2);
      doc.saveGraphicsState(); doc.setGState(new doc.GState({ opacity: 0.8 }));
      doc.addImage(b.url, 'PNG', x0, y0, b.W * b.s * k, b.H * b.s * k, undefined, 'FAST');
      doc.restoreGraphicsState();
      doc.restoreGraphicsState();
    }
    // skyfall: lågpunkter och flödesvägar
    if (g.skyfall) {
      klippUtsnitt();
      doc.setFillColor(127, 178, 224); doc.setDrawColor(31, 111, 178); doc.setLineWidth(0.15);
      g.skyfall.lagpunkter.forEach(l => l.konturer.forEach(kt => { L(kt, true); doc.fillStroke(); }));
      g.skyfall.floden.forEach(f => { doc.setLineWidth(f.ack > 4 * (g.skyfall.troskel || 400) ? 0.45 : 0.28); L(f.pts, false); doc.stroke(); });
      doc.restoreGraphicsState();
    }
    // skuggor
    if (g.skuggor && g.skuggor.konturer.length) {
      klippUtsnitt();
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.28 }));
      doc.setFillColor(40, 40, 40);
      g.skuggor.konturer.forEach(l => L(l.pts, true));
      doc.fillEvenOdd();
      doc.restoreGraphicsState();
      doc.setLineWidth(0.1); doc.setDrawColor(90, 90, 90);
      g.skuggor.konturer.forEach(l => { L(l.pts, true); doc.stroke(); });
      doc.restoreGraphicsState();
    }
    // vägar
    if (g.vagar && g.vagar.ytor) {
      // vägytorna (0.11.0): ljus fyllning under linjerna, gårdar och rondeller som hål
      const H = HMK();
      if (H.val().transparens) {
        doc.saveGraphicsState();
        doc.setGState(new doc.GState({ opacity: 0.22 }));
        doc.setFillColor(...F.vag);
        for (const p of (g.vagar.ytor.bil || []).concat(g.vagar.ytor.gang || [])) { p.ringar.forEach(ring => L(ring, true)); doc.fillEvenOdd(); }
        doc.restoreGraphicsState();
        doc.setDrawColor(...F.vag); doc.setLineWidth(0.1);
        for (const p of (g.vagar.ytor.bil || []).concat(g.vagar.ytor.gang || [])) p.ringar.forEach(ring => { L(ring, true); doc.stroke(); });
      } else {
        // HMK B.1.6: vägbana och gång- och cykelbana täckande grå, kanterna svarta 0,18 mm
        doc.setDrawColor(...H.FARG.vagkant); doc.setLineWidth(H.BREDD.vagkant);
        doc.setFillColor(...H.FARG.vagbana); for (const p of g.vagar.ytor.bil || []) { p.ringar.forEach(ring => L(ring, true)); doc.fillStrokeEvenOdd(); }
        doc.setFillColor(...H.FARG.gangbana); for (const p of g.vagar.ytor.gang || []) { p.ringar.forEach(ring => L(ring, true)); doc.fillStrokeEvenOdd(); }
      }
    }
    if (g.vagar && g.vagar.linjer.length) {
      for (const l of g.vagar.linjer) {
        const st = VAGSTIL[l.lager] || VAGSTIL.VAG_OVRIG;
        doc.setDrawColor(...F.vag); doc.setLineWidth(st.b);
        doc.setLineDashPattern(st.streck || [], 0);
        L(l.pts, false); doc.stroke();
      }
      doc.setLineDashPattern([], 0);
    }
    // höjdkurvor
    if (g.kurvor) {
      // HMK B.1.1 (0.17.6): 0,18 mm, 0,35 mm var femte meter, och värdena med överdelen mot högre höjd
      doc.setDrawColor(...HMK().FARG.kurva);
      for (const kv of g.kurvor) {
        doc.setLineWidth(HMK().kurvBredd(kv.lager, kv.h));
        L(kv.pts, kv.sluten); doc.stroke();
      }
      if (g.siffror) {
        const harFem = g.kurvor.some(kv => kv.lager === 'HOJDKURVA_5M' || kv.lager === 'HOJDKURVA_10M');
        const ok = kv => harFem ? (kv.lager === 'HOJDKURVA_5M' || kv.lager === 'HOJDKURVA_10M') : kv.lager === 'HOJDKURVA_1M';
        for (const kv of g.kurvor) {
          if (!ok(kv)) continue;
          const pts = kv.pts.map(p => P(p[0], p[1])), vpts = kv.pts;
          let acc = 25, langd = 0;
          for (let i = 1; i < pts.length; i++) langd += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          if (langd < 30) continue;
          for (let i = 1; i < pts.length; i++) {
            const [x1, y1] = pts[i - 1], [x2, y2] = pts[i], d = Math.hypot(x2 - x1, y2 - y1);
            acc += d;
            if (acc < 70 || x2 < fx0 + 5 || x2 > fx0 + fw - 5 || y2 < fy0 + 5 || y2 > fy0 + fh - 5) continue;
            const v = HMK().kurvVinkel(vpts[i - 1], vpts[i], g.hojdVid) * 180 / Math.PI;
            halo(komma(kv.h, kv.h % 1 ? 1 : 0), (x1 + x2) / 2, (y1 + y2) / 2, 5.5, { vinkel: v, farg: HMK().FARG.kurvsiffra, ruta: true });
            acc = 0;
          }
        }
        doc.setTextColor(0, 0, 0);
      }
    }
    // befintliga byggnader, med husnummer i skala 1:1000 och större
    if (g.byggnader) {
      doc.setFillColor(205, 200, 194); doc.setDrawColor(55, 55, 55); doc.setLineWidth(0.18);
      for (const b of g.byggnader) { L(b.fotavtryck, true); (b.hal || []).forEach(h => L(h, true)); doc.fillStrokeEvenOdd(); }
      if (opt.skala <= 1000) {
        doc.setTextColor(55, 55, 55);
        for (const b of g.byggnader) {
          if (!b.husnummer || !b.centrum) continue;
          const [x, y] = P(b.centrum[0], b.centrum[1]);
          text(b.husnummer, x, y, 5, { ha: 'center' });
        }
        doc.setTextColor(0, 0, 0);
      }
    }
    // fastighetsgränser (streckade där registret anger osäkerhet över 1 m) och beteckningar
    if (g.fastigheter) {
      doc.setDrawColor(176, 48, 106);
      for (const gr of g.fastigheter.granser) {
        doc.setLineWidth(gr.typ === 'fastighetsgräns' ? HMK().BREDD.grans : 0.45);
        doc.setLineDashPattern(gr.osakerhet > 1 ? [1.6, 1.0] : [], 0);
        L(gr.pts, false); doc.stroke();
      }
      doc.setLineDashPattern([], 0);
      if (opt.skala <= 2000) for (const y of g.fastigheter.ytor) {
        if (!y.ankare) continue;
        const [x, yy] = P(y.ankare[0], y.ankare[1]);
        halo(y.etikett, x, yy, opt.skala <= 500 ? 9 : 7, { farg: [176, 48, 106] });
      }
    }
    // skissade volymer
    // befintliga kroppar (ersatta hus) som husen och de skissade som ett skal per byggnad (0.17.4, GO)
    if (g.volymer) {
      const ky = kartytor(g.volymer);
      doc.setFillColor(205, 200, 194); doc.setDrawColor(55, 55, 55); doc.setLineWidth(0.18);
      ky.befintliga.forEach(rr => { rr.forEach(r => L(r, true)); doc.fillStrokeEvenOdd(); });
      doc.setFillColor(255, 255, 255); doc.setDrawColor(...F.annot); doc.setLineWidth(0.35);
      ky.skiss.forEach(rr => { rr.forEach(r => L(r, true)); doc.fillStrokeEvenOdd(); });
    }
    // höjdpunkter
    if (g.hojdpunkter) {
      doc.setFillColor(...F.annot);
      for (const p of g.hojdpunkter) {
        const [x, y] = P(p.x, p.y);
        doc.circle(x, y, 0.35, 'F');
        if (k >= 1.5) halo((p.z - (g.dz || 0)).toFixed(2).replace('.', ','), x + 0.8, y - 0.9, 4.6, { ha: 'left', farg: F.annot, mono: true });
      }
      doc.setTextColor(0, 0, 0);
    }
    // träd
    if (g.trad) {
      doc.setDrawColor(...HMK().tradfarg()); doc.setFillColor(...HMK().tradfarg()); doc.setLineWidth(HMK().BREDD.trad);
      // med den valda symbolen (0.17.3, DZ), minst 0,4 mm i radie
      const TS = typeof Tradsymbol !== 'undefined' ? Tradsymbol : null;
      for (const t of g.trad) {
        const [x, y] = P(t.x, t.y), rs = Math.max(0.4, t.krona / 2 * k);
        if (!TS) { doc.circle(x, y, rs, 'S'); doc.circle(x, y, 0.25, 'F'); continue; }
        for (const e of TS.plan(TS.symbolFor(t, g.tradsymbol))) {
          if (e.typ === 'cirkel') { doc.circle(x + e.x * rs, y - e.y * rs, Math.max(0.12, e.r * rs), e.r < 0.5 ? 'F' : 'S'); continue; }
          const p = e.pts.map(q => [x + q[0] * rs, y - q[1] * rs]);
          doc.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) doc.lineTo(p[i][0], p[i][1]);
          if (e.sluten) doc.close();
          doc.stroke();
        }
      }
    }
    // stompunkter
    if (g.stompunkter) {
      for (const p of g.stompunkter) {
        const [x, y] = P(p.x, p.y);
        doc.setDrawColor(...F.sp); doc.setFillColor(255, 255, 255); doc.setLineWidth(0.35);
        doc.circle(x, y, 1.1, 'FD');
        doc.setTextColor(...F.sp);
        text(`${p.namn || ''}${p.z != null ? '  +' + komma(p.z - (g.dz || 0), 2) : ''}`, x + 1.8, y, 5.5, { mono: true });
      }
      doc.setTextColor(0, 0, 0);
    }
    // utsnittets ram
    if (g.ram !== false) {
      doc.setDrawColor(...F.ram); doc.setLineWidth(0.3);
      L([[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]], true); doc.stroke();
    }
    // sektionslinjer: tunn orange linje, öppna pilar åt blickriktningen, bokstäver i linjens förlängning
    if (g.sektioner) {
      for (const s of g.sektioner) {
        const [x1, y1] = P(s.a[0], s.a[1]), [x2, y2] = P(s.b[0], s.b[1]);
        const l = Math.hypot(x2 - x1, y2 - y1); if (!l) continue;
        const dx = (x2 - x1) / l, dy = (y2 - y1) / l;
        // blickriktning: vänster om A→B på kartan (pappret har y nedåt), höger om linjen är vänd
        const nx = s.vand ? -dy : dy, ny = s.vand ? dx : -dx;
        doc.setDrawColor(...F.annot); doc.setLineWidth(0.22);
        doc.line(x1, y1, x2, y2);
        for (const [ex, ey, ut] of [[x1, y1, -1], [x2, y2, 1]]) {
          const tx = ex + nx * 4, ty = ey + ny * 4;
          doc.line(ex, ey, tx, ty);
          const h = 1.3;
          doc.line(tx - nx * h + dx * h * 0.7, ty - ny * h + dy * h * 0.7, tx, ty);
          doc.line(tx - nx * h - dx * h * 0.7, ty - ny * h - dy * h * 0.7, tx, ty);
          // bokstaven: baslinjen i linjens förlängning, toppen åt blickriktningen
          const vinkel = Math.atan2(nx, -ny);      // medurs från uppåt, i papperets riktning
          const bx = ex + dx * ut * 2.6, by = ey + dy * ut * 2.6;
          doc.setFont(font, 'bold'); doc.setFontSize(9);
          const w = doc.getTextWidth(s.namn);
          const ux = Math.cos(vinkel), uy = Math.sin(vinkel);  // textens baslinjeriktning på pappret
          doc.setTextColor(...F.annot);
          doc.text(s.namn, bx - ux * w / 2, by - uy * w / 2, { angle: -vinkel * 180 / Math.PI, baseline: 'alphabetic' });
        }
        doc.setTextColor(0, 0, 0);
      }
    }
    // nollpunkt
    if (g.nollpunkt) {
      const [x, y] = P(g.nollpunkt.x, g.nollpunkt.y);
      doc.setDrawColor(...F.annot); doc.setLineWidth(0.35);
      doc.circle(x, y, 1.6, 'S'); doc.line(x - 3.2, y, x + 3.2, y); doc.line(x, y - 3.2, x, y + 3.2);
      doc.setTextColor(...F.annot);
      halo(`X = ${komma(g.nollpunkt.x, g.nollpunkt.x % 1 ? 3 : 0)}`, x + 2.6, y + 3.4, 5.8, { ha: 'left', mono: true, farg: F.annot });
      halo(`Y = ${komma(g.nollpunkt.y, g.nollpunkt.y % 1 ? 3 : 0)}`, x + 2.6, y + 6.0, 5.8, { ha: 'left', mono: true, farg: F.annot });
      doc.setTextColor(0, 0, 0);
    }
    // koordinatkryss
    const steg = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find(s => s * k >= 40) || 1000;
    if (g.rutnat !== false) {
      // svarta, tydligare kryss, streck längs ramen där linjerna går ut, och siffrorna vridna längs linjerna och
      // centrerade på dem (0.16.4, BÄ): östvärdena lodrätt vid överkanten, nordvärdena vågrätt vid vänsterkanten
      doc.setDrawColor(...F.blck); doc.setLineWidth(0.2);
      const xa = (x) => cx + (x - mx) * k, ya = (y) => cy - (y - my) * k;
      const xmin = mx - (cx - fx0) / k, xmax = mx + (fx0 + fw - cx) / k, ymax = my + (cy - fy0) / k, ymin = my - (fy0 + fh - cy) / k;
      const xs = [], ys = [];
      for (let x = Math.ceil(xmin / steg) * steg; x <= xmax; x += steg) xs.push(x);
      for (let y = Math.ceil(ymin / steg) * steg; y <= ymax; y += steg) ys.push(y);
      for (const x of xs) for (const y of ys) {
        if (xa(x) < fx0 + 3 || xa(x) > fx0 + fw - 3 || ya(y) < fy0 + 3 || ya(y) > fy0 + fh - 3) continue;
        doc.line(xa(x) - 2, ya(y), xa(x) + 2, ya(y)); doc.line(xa(x), ya(y) - 2, xa(x), ya(y) + 2);
      }
      doc.restoreGraphicsState();
      doc.setDrawColor(...F.blck); doc.setLineWidth(0.25);
      for (const x of xs) if (xa(x) > fx0 + 0.5 && xa(x) < fx0 + fw - 0.5) { doc.line(xa(x), fy0, xa(x), fy0 + 2.5); doc.line(xa(x), fy0 + fh, xa(x), fy0 + fh - 2.5); }
      for (const y of ys) if (ya(y) > fy0 + 0.5 && ya(y) < fy0 + fh - 0.5) { doc.line(fx0, ya(y), fx0 + 2.5, ya(y)); doc.line(fx0 + fw, ya(y), fx0 + fw - 2.5, ya(y)); }
      for (const x of xs) if (xa(x) > fx0 + 3 && xa(x) < fx0 + fw - 3) halo(komma(x), xa(x), fy0 + 3.4, 5.5, { ha: 'right', va: 'middle', vinkel: 90, mono: true });
      for (const y of ys) if (ya(y) > fy0 + 14 && ya(y) < fy0 + fh - 3) halo(komma(y), fx0 + 3.4, ya(y), 5.5, { ha: 'left', va: 'middle', mono: true });
      doc.setTextColor(0, 0, 0);
    } else doc.restoreGraphicsState();

    // ram runt kartan
    doc.setDrawColor(...F.blck); doc.setLineWidth(0.35); doc.rect(fx0, fy0, fw, fh, 'S');

    // nordpil (rutnätsnord uppåt)
    const nx = fx0 + fw - 12, ny = fy0 + 16;
    doc.setFillColor(...F.blck); doc.setDrawColor(...F.blck); doc.setLineWidth(0.25);
    doc.triangle(nx, ny - 9, nx - 3, ny + 2, nx, ny, 'F');
    doc.triangle(nx, ny - 9, nx + 3, ny + 2, nx, ny, 'S');
    text('N', nx, ny - 11.5, 9, { ha: 'center', vikt: 'bold' });

    // skalstock
    const sx = fx0 + 6, sy = fy0 + fh - 8, segm = steg / 2, antal = 4;
    doc.setFillColor(255, 255, 255); doc.rect(sx - 3, sy - 5.5, antal * segm * k + 9, 12.5, 'F');
    doc.setLineWidth(0.25); doc.setDrawColor(...F.blck);
    for (let i = 0; i < antal; i++) {
      doc.setFillColor(...(i % 2 ? [255, 255, 255] : F.blck));
      doc.rect(sx + i * segm * k, sy, segm * k, 1.6, 'FD');
    }
    text('0', sx, sy - 1.2, 6, { ha: 'center', va: 'bottom', mono: true });
    text(`${komma(segm * antal)} m`, sx + antal * segm * k, sy - 1.2, 6, { ha: 'center', va: 'bottom', mono: true });
    text(`Skala 1:${komma(skala)} (${format.toUpperCase()})`, sx, sy + 4.5, 6.5, { mono: true });

    // namnruta
    const t = opt.titel || {};
    // teckenförklaring och källor bestämmer rutans höjd
    const rader = [];
    if (g.ortofoto) rader.push([(x, y) => { [[118, 139, 92], [164, 158, 132], [92, 112, 80]].forEach((c, i) => { doc.setFillColor(...c); doc.rect(x + i * 2.34, y - 1.1, 2.34, 2.2, 'F'); }); }, `Ortofoto ${g.ortofoto.ar || ''}`.trim()]);
    if (g.kurvor) rader.push([(x, y) => { doc.setDrawColor(...HMK().FARG.kurva); doc.setLineWidth(HMK().BREDD.kurva5); doc.line(x, y, x + 7, y); }, `Höjdkurvor${t.ekvidistans ? ', ' + t.ekvidistans : ''}`]);
    if (g.marktacke) rader.push([(x, y) => { doc.setFillColor(220, 235, 213); doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.08); doc.rect(x, y - 1.1, 7, 2.2, 'FD'); }, 'Marktäcke']);
    if (g.byggnader || (g.volymer && kartytor(g.volymer).befintliga.length)) rader.push([(x, y) => { doc.setFillColor(205, 200, 194); doc.setDrawColor(55, 55, 55); doc.setLineWidth(0.18); doc.rect(x, y - 1.1, 7, 2.2, 'FD'); }, 'Befintlig byggnad']);
    if (g.fastigheter) rader.push([(x, y) => { doc.setDrawColor(176, 48, 106); doc.setLineWidth(HMK().BREDD.grans); doc.line(x, y, x + 3, y); doc.setLineDashPattern([1, 0.7], 0); doc.line(x + 4, y, x + 7, y); doc.setLineDashPattern([], 0); }, 'Fastighetsgräns (streckad: osäker)']);
    if (g.hom) rader.push([(x, y) => { doc.setFillColor(120, 170, 110); doc.rect(x, y - 1.1, 7, 2.2, 'F'); }, 'Höjd över mark']);
    if (g.skuggor) rader.push([(x, y) => { doc.setFillColor(170, 170, 170); doc.rect(x, y - 1.1, 7, 2.2, 'F'); }, `Skugga ${g.skuggor.etikett || ''}`]);
    if (g.lutning && g.lutning.konturer) rader.push([(x, y) => { [[185, 215, 160], [241, 215, 122], [237, 162, 90], [200, 85, 61]].forEach((c, i) => { doc.setFillColor(...c); doc.rect(x + i * 1.75, y - 1.1, 1.75, 2.2, 'F'); }); }, 'Lutning: under 1:50, 1:50–1:20, 1:20–1:12, över 1:12']);
    else if (g.lutning) rader.push([(x, y) => { [[241, 215, 122], [237, 162, 90], [200, 85, 61]].forEach((c, i) => { doc.setFillColor(...c); doc.rect(x + i * 2.34, y - 1.1, 2.34, 2.2, 'F'); }); }, 'Lutning 1:50 / 1:20 / 1:12']);
    if (g.skyfall) rader.push([(x, y) => { doc.setFillColor(127, 178, 224); doc.rect(x, y - 1.1, 3.2, 2.2, 'F'); doc.setDrawColor(31, 111, 178); doc.setLineWidth(0.35); doc.line(x + 4, y, x + 7, y); }, 'Lågpunkt och flödesväg']);
    if (g.hojdpunkter) rader.push([(x, y) => { doc.setFillColor(...F.annot); doc.circle(x + 3.5, y, 0.45, 'F'); }, 'Höjdpunkt']);
    if (g.volymer && kartytor(g.volymer).skiss.length) rader.push([(x, y) => { doc.setDrawColor(...F.annot); doc.setLineWidth(0.35); doc.rect(x, y - 1.1, 7, 2.2, 'S'); }, 'Skissad volym']);
    if (g.trad) rader.push([(x, y) => {
      doc.setDrawColor(...HMK().tradfarg()); doc.setFillColor(...HMK().tradfarg()); doc.setLineWidth(HMK().BREDD.trad);
      const TS = typeof Tradsymbol !== 'undefined' ? Tradsymbol : null;
      if (!TS) { doc.circle(x + 3.5, y, 1.1, 'S'); return; }
      const syms = [...new Set(g.trad.map(t => TS.symbolFor(t, g.tradsymbol)))].slice(0, 2);
      syms.forEach((sym, i) => TS.plan(sym).forEach(e => {
        const cx = x + (syms.length > 1 ? 2 + i * 3 : 3.5);
        if (e.typ === 'cirkel') { doc.circle(cx + e.x * 1.1, y - e.y * 1.1, Math.max(0.1, e.r * 1.1), e.r < 0.5 ? 'F' : 'S'); return; }
        const p = e.pts.map(q => [cx + q[0] * 1.1, y - q[1] * 1.1]);
        doc.moveTo(p[0][0], p[0][1]); p.slice(1).forEach(q => doc.lineTo(q[0], q[1])); if (e.sluten) doc.close(); doc.stroke();
      }));
    }, 'Träd ur laserdata (ungefärliga)']);
    if (g.stompunkter) rader.push([(x, y) => { doc.setDrawColor(...F.sp); doc.setFillColor(255, 255, 255); doc.setLineWidth(0.3); doc.circle(x + 3.5, y, 0.9, 'FD'); }, 'Stompunkt']);
    if (g.vagar && g.vagar.linjer.some(l => l.lager !== 'VAG_GANG_CYKEL')) rader.push([(x, y) => { doc.setDrawColor(...F.vag); doc.setLineWidth(0.4); doc.line(x, y, x + 7, y); }, 'Väg, mittlinje (OSM)']);
    if (g.vagar && g.vagar.linjer.some(l => l.lager === 'VAG_GANG_CYKEL')) rader.push([(x, y) => { doc.setDrawColor(...F.vag); doc.setLineWidth(VAGSTIL.VAG_GANG_CYKEL.b); doc.setLineDashPattern(VAGSTIL.VAG_GANG_CYKEL.streck || [], 0); doc.line(x, y, x + 7, y); doc.setLineDashPattern([], 0); }, 'Gång- och cykelväg (OSM)']);
    if (g.vagar && g.vagar.ytor && (g.vagar.ytor.bil.length || g.vagar.ytor.gang.length)) rader.push([(x, y) => { const H = HMK(); if (H.val().transparens) { doc.setFillColor(222, 219, 215); doc.setDrawColor(...F.vag); doc.setLineWidth(0.1); } else { doc.setFillColor(...H.FARG.vagbana); doc.setDrawColor(...H.FARG.vagkant); doc.setLineWidth(H.BREDD.vagkant); } doc.rect(x, y - 1.1, 7, 2.2, 'FD'); }, 'Vägyta, beräknad (utkast)']);
    if (g.sektioner) rader.push([(x, y) => { doc.setDrawColor(...F.annot); doc.setLineWidth(0.22); doc.line(x, y, x + 7, y); }, 'Sektionslinje']);
    if (g.ram !== false) rader.push([(x, y) => { doc.setDrawColor(...F.ram); doc.setLineWidth(0.3); doc.line(x, y, x + 7, y); }, 'Utsnitt']);
    if (g.nollpunkt) rader.push([(x, y) => { doc.setDrawColor(...F.annot); doc.setLineWidth(0.25); doc.circle(x + 3.5, y, 0.9, 'S'); doc.line(x + 1.7, y, x + 5.3, y); doc.line(x + 3.5, y - 1.6, x + 3.5, y + 1.6); }, 'Lokal nollpunkt']);
    // kartdeklarationen och hänvisningen till HMK (0.17.6)
    const dekl = HMK() ? HMK().deklaration({ laserDatum: t.laserDatum, fastighetDatum: t.fastighetDatum, fastigheter: !!g.fastigheter, byggnader: !!g.byggnader }).join(' ') : '';
    const kallor = doc.setFont(font, 'normal').setFontSize(5).splitTextToSize(`${t.kallor || '© Lantmäteriet, CC BY 4.0'}${dekl ? ' ' + dekl : ''}`, 60).slice(0, 7);
    const bw = 132, bh = Math.max(36, 4.2 + rader.length * 3.3 + 1.2 + kallor.length * 2.3 + 1), bx = fx0 + fw - bw, by = fy0 + fh - bh;
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...F.blck); doc.setLineWidth(0.35); doc.rect(bx, by, bw, bh, 'FD');
    doc.setLineWidth(0.15); doc.line(bx + 64, by, bx + 64, by + bh);
    let ty = by + 5;
    text(t.projekt || 'Terrängunderlag', bx + 3, ty, 10, { vikt: 'bold' }); ty += 5;
    if (t.kommun) { text(t.kommun, bx + 3, ty, 7); ty += 4; }
    text(`Skala 1:${komma(skala)} i ${format.toUpperCase()}`, bx + 3, ty, 7); ty += 4;
    text(t.system || '', bx + 3, ty, 6.5); ty += 3.5;
    text('Höjdsystem RH 2000', bx + 3, ty, 6.5); ty += 3.5;
    if (t.datum) text(t.datum, bx + 3, ty, 6.5, { mono: true });
    // höjdkurvor.se
    marke(doc, bx + 3, by + bh - 7.2, 5, F.blck, F.annot);
    doc.setFont(font, 'bold'); doc.setFontSize(8.5);
    ordbild(doc, bx + 9.4, by + bh - 4);
    let ly = by + 4.2;
    for (const [rita, txt] of rader) { rita(bx + 67, ly); text(txt, bx + 76, ly, 5.8); ly += 3.3; }
    kallor.forEach((k, i) => text(k, bx + 67, by + bh - 2.6 - (kallor.length - 1 - i) * 2.3, 5));

    text('Skriv ut i verklig storlek (100 %). Kontrollera skalan med skalstocken.', fx0, PH - MARG + 4.5, 6, { va: 'middle' });
    return doc.output('arraybuffer');
  }

  // ------------------------------------------------------------------
  // Skuggstudie som översiktsblad
  // ------------------------------------------------------------------
  /**
   * opt: { utsnitt, rader: [{namn, tider: [{etikett, konturer}]}], kurvor, titel, fonter, notis,
   *        byggnader: [{ fotavtryck }], volymer: [{ fotavtryck }] }
   * opt.dok = { doc, font, mono }: rita som en ny sida i ett befintligt dokument.
   * opt.ruta = { x, y, w, h } (mm, kräver opt.dok): rita i rutan på den sida som redan är öppen,
   * utan egen rubrik och ordbild (platsanalysens blad har ram och ritningshuvud).
   */
  function skuggblad(opt) {
    const r = opt.utsnitt, nr = opt.rader.length, nk = Math.max(...opt.rader.map(x => x.tider.length));
    const liggande = true, format = nk > 4 || nr > 3 ? 'a3' : 'a4';
    const [PW, PH] = papper(format, liggande);
    const { doc, font, mono } = opt.dok || nyttDokument(format, liggande, opt.fonter);
    const ruta = opt.dok && opt.ruta;
    if (opt.dok && !ruta) doc.addPage(format, 'landscape');
    else if (!opt.dok) doc.setProperties({ title: `Skuggstudie ${opt.titel.projekt || ''}`, creator: 'Höjdkurvor' });
    const text = (s, x, y, pt, o = {}) => { doc.setFont(o.mono ? mono : font, o.mono ? 'normal' : (o.vikt || 'normal')); doc.setFontSize(pt); doc.setTextColor(...(o.farg || F.blck)); doc.text(String(s), x, y, { align: o.ha || 'left', baseline: o.va || 'middle' }); };
    // ytan som rutnätet ritas i
    const B = ruta ? { x: ruta.x, y: ruta.y, w: ruta.w, h: ruta.h } : { x: MARG, y: MARG + 18, w: PW - 2 * MARG, h: PH - 2 * MARG - 18 };
    if (!ruta) {
      text(`Skuggstudie${opt.titel.projekt ? ' – ' + opt.titel.projekt : ''}`, MARG, MARG + 4, 16, { vikt: 'bold' });
      text([opt.titel.kommun, opt.titel.system].filter(Boolean).join('. '), MARG, MARG + 11, 7.5);
    }
    const top = B.y, vanster = B.x + 28, botten = B.y + B.h - 14, hoger = B.x + B.w - (ruta ? 8 : 0);
    const cw = (hoger - vanster) / nk, ch = (botten - top) / nr;
    const rw = r.xmax - r.xmin, rh = r.ymax - r.ymin;
    const k = Math.min((cw - 6) / rw, (ch - 9) / rh);
    const fot = f => f && f.length > 2;
    opt.rader.forEach((rd, i) => {
      const y0 = top + i * ch;
      text(rd.namn, B.x, y0 + ch / 2 - 2, 8, { vikt: 'bold' });
      if (rd.under) text(rd.under, B.x, y0 + ch / 2 + 2.5, 6.5);
      rd.tider.forEach((ti, j) => {
        const x0 = vanster + j * cw + (cw - rw * k) / 2, yy0 = y0 + 6;
        const P = (x, y) => [x0 + (x - r.xmin) * k, yy0 + (r.ymax - y) * k];
        const L = (pts, stang) => { const [a, b] = P(pts[0][0], pts[0][1]); doc.moveTo(a, b); for (let q = 1; q < pts.length; q++) { const [x, y] = P(pts[q][0], pts[q][1]); doc.lineTo(x, y); } if (stang) doc.close(); };
        text(ti.etikett, x0, y0 + 3, 7, { mono: true });
        doc.saveGraphicsState();
        doc.rect(x0, yy0, rw * k, rh * k, null); doc.clip(); doc.discardPath();
        if (ti.konturer && ti.konturer.length) {
          doc.setFillColor(150, 150, 150); ti.konturer.forEach(l => L(l.pts, true)); doc.fillEvenOdd();
        }
        if (opt.kurvor) {
          doc.setDrawColor(...F.kurva); doc.setLineWidth(0.08);
          opt.kurvor.filter(kv => kv.lager !== 'HOJDKURVA_0_5M' && kv.lager !== 'HOJDKURVA_0_25M').forEach(kv => { L(kv.pts, kv.sluten); doc.stroke(); });
        }
        // husens och skissens fotavtryck ovanpå skuggorna, bara konturen så att skuggan på taket syns
        doc.setDrawColor(...F.blck); doc.setLineWidth(0.12);
        (opt.byggnader || []).filter(b => fot(b.fotavtryck)).forEach(b => { L(b.fotavtryck, true); doc.stroke(); });
        const ky = kartytor(opt.volymer);
        doc.setDrawColor(...F.blck); doc.setLineWidth(0.12);
        ky.befintliga.filter(rr => fot(rr[0])).forEach(rr => { rr.forEach(r => L(r, true)); doc.stroke(); });
        doc.setDrawColor(...F.annot); doc.setLineWidth(0.25);
        ky.skiss.filter(rr => fot(rr[0])).forEach(rr => { rr.forEach(r => L(r, true)); doc.stroke(); });
        doc.restoreGraphicsState();
        if (ti.text) text(ti.text, x0 + rw * k / 2, yy0 + rh * k / 2, 7, { ha: 'center' });
        doc.setDrawColor(...F.ram); doc.setLineWidth(0.25); doc.rect(x0, yy0, rw * k, rh * k, 'S');
      });
    });
    // nordpil
    const nx = ruta ? B.x + B.w - 4 : PW - MARG - 4, ny = ruta ? B.y + 2 : MARG + 6;
    doc.setFillColor(...F.blck); doc.triangle(nx, ny - 5 + (ruta ? 7 : 0), nx - 1.8, ny + 1.5 + (ruta ? 7 : 0), nx + 1.8, ny + 1.5 + (ruta ? 7 : 0), 'F');
    text('N', nx, ny - 7 + (ruta ? 7 : 0), 7, { ha: 'center', vikt: 'bold' });
    (opt.notis || []).forEach((n, i) => text(n, B.x, B.y + B.h - 9 + i * 3.2, 6.2));
    if (ruta) return doc;
    // höjdkurvor.se
    marke(doc, PW - MARG - 30, PH - MARG - 4.6, 4.5, F.blck, F.annot);
    doc.setFont(font, 'bold'); doc.setFontSize(8);
    ordbild(doc, PW - MARG - 24.4, PH - MARG - 1.8);
    if (opt.dok) return doc;
    return doc.output('arraybuffer');
  }

  /** Färgad bild av höjd över mark (canvas). Kräver canvas. */
  function homCanvas(ndsm, W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const cx = c.getContext('2d'), img = cx.createImageData(W, H);
    const klass = [[1.5, null], [4, [205, 225, 195, 150]], [8, [160, 200, 145, 185]], [15, [110, 165, 100, 210]],
      [25, [65, 125, 65, 230]], [Infinity, [35, 85, 40, 240]]];
    for (let q = 0; q < W * H; q++) {
      const v = ndsm[q];
      const f = klass.find(k => v < k[0])[1];
      if (!f) continue;
      img.data.set(f, q * 4);
    }
    cx.putImageData(img, 0, 0);
    return c;
  }
  /** Färgad bild av höjd över mark (dataURL). */
  function homBild(ndsm, W, H) { return homCanvas(ndsm, W, H).toDataURL('image/png'); }

  return { plan, skuggblad, foreslaSkala, papper, kartfalt, homBild, homCanvas, marke, ordbild, nyttDokument, F, FORMAT, MARG };
}));
