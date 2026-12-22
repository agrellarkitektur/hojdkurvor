// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Planvyn (0.14.0): rita och ändra byggnadskroppar i plan, numeriskt och mot fastighetsgränserna.
 * En egen 2D-vy (SVG) i ett fönster över kartan. Samma kroppar som 3D-vyn modellerar; ändringarna
 * går tillbaka till appen med opt.andrad(volymer) efter varje steg.
 *
 *   Planvy.oppna(rot, {
 *     volymer,            kropparna (kopieras)
 *     granser,            fastighetsgränserna som polylinjer [{ pts }] (zonens koordinater)
 *     hus,                Lantmäteriets byggnader [{ id, fotavtryck, mark, hojd, huvudbyggnad, namn }]
 *     utsnitt,            { xmin, ymin, xmax, ymax }
 *     zonNamn,            t.ex. "SWEREF 99 15 00"
 *     markhojd(x, y),     markens höjd (RH 2000) eller NaN
 *     nyttId(),           id för en ny kropp
 *     andrad(volymer),    anropas efter varje ändring
 *     till3d,             (valfri) öppnar 3D-vyn
 *     stangd(),           anropas när fönstret stängs
 *     saknas,             (valfri) text om underlag som saknas (gränser, byggnader)
 *     situationsplan(typ, { volymer, visa, ram }) (valfri, 0.16.0) skapar PDF ('pdf') eller DXF ('dxf')
 *     ram,                (valfri) { format, liggande, skala } för situationsplanen; ramAndrad(ram) när den ändras
 *     uppgifter(), satUppgifter(delar)  (valfria) ritningshuvudets fält: fastighet, uppdrag, ritadAv, ritningsnummer
 *     underlag,           (valfri, 0.16.1) { ortofoto: { url, x0, y1, s, W, H }, kurvor, trad, vagar, skydd } att rita under
 *     visa, visaAndrad(visa)  (valfria, 0.16.1) vad som visas, och när det ändras
 *     ledare, ledareAndrad(ledare)  (valfria, 0.16.1) ledare med fritext [{ id, pts: [pil, text], text }]
 *     tradAndrat({ typ: 'ny'|'dolj'|'visa'|'bort', t, x, y }) (valfri, 0.16.1) ger den nya trädlistan
 *     fastighetVid(x, y)  (valfri, 0.16.1) Promise med fastigheterna i punkten [{ beteckning }]
 *     sannNord           (valfri, 0.16.6) sann nord i grader medurs från rutnätets nord, för norrpilen
 *     ytor               (valfri, 0.16.3) fastigheterna med ringar, för BYA med Lantmäteriets hus på fastigheten
 *     redovisning        (valfri, 0.17.10) false döljer situationsplanen: måtten till tomtgräns, entrépilarna, ledarna,
 *                        tecknen, koordinatlistan, ramen och PDF/DXF. Det som finns i projektet ligger kvar.
 *     husAndrat({ typ: 'dolj'|'visa', id }) (valfri, 0.16.6) döljer eller visar ett hus från Lantmäteriet; hus med
 *                        dolt: true syns bara med Se dolda
 *     tradAndrat         kan sedan 0.16.6 också få { typ: 'andra', t, e: { hojd, krona } } och { typ: 'flytta', t, x, y }
 *   }) → { stang(), volymer() }
 *
 * Sedan 0.16.6 (BN–BQ): verktygen Flytta (M) och Rotera (O), smartmenyn vid ett klick på ett hörn, en sida, en
 * byggnad, ett träd, ett hus eller en gräns, etiketter och hörnnummer som går att dra, egna gränsmått och
 * yttermått, låst form (lastForm) och låst placering (last) på kroppen.
 *
 * Kräver Kropp, Volym3D och Situationsplan. Kroppar med samma status som går in i varandra ritas som ett
 * yttre skal (0.16.0); först när en av dem markeras syns de var för sig.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Planvy = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const K = () => (typeof Kropp !== 'undefined' ? Kropp : globalThis.Kropp);
  const V3 = () => (typeof Volym3D !== 'undefined' ? Volym3D : globalThis.Volym3D);
  const SP = () => (typeof Situationsplan !== 'undefined' ? Situationsplan : globalThis.Situationsplan);
  const PL = () => (typeof Palett !== 'undefined' ? Palett : globalThis.Palett);
  const RAD = Math.PI / 180;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, s) => [a[0] * s, a[1] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const perp = a => [-a[1], a[0]];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (v, d = 2) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(d).replace('.', ',');
  /** Mått med en decimal om det räcker (på millimetern när), annars två. */
  const matt = v => (Math.abs(Math.round(v * 10) / 10 - v) < 0.0005 ? fmt(v, 1) : fmt(v, 2));
  const tyngd = p => mul(p.reduce((s, q) => add(s, q), [0, 0]), 1 / p.length);
  function inuti(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function fotpunkt(c, a, b) { const e = sub(b, a), l2 = dot(e, e), t = l2 ? dot(sub(c, a), e) / l2 : 0; return { t, f: add(a, mul(e, t)) }; }
  const kopia = o => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' && !isFinite(v) ? null : v)));

  const VERKTYG = [
    ['valj', 'Välj', 'V', 'Välj, flytta och ändra'],
    ['rekt', 'Rektangel', 'R', 'Rita en rektangel'],
    ['poly', 'Polygon', 'P', 'Rita ett fritt fotavtryck'],
    ['riktn', 'Riktning', 'D', 'Ritriktning efter en gräns eller fasad'],
    ['entre', 'Entré', 'E', 'Lägg entrépilen på en fasad'],
    ['lm', 'Befintlig', 'L', 'Ta in en byggnad från Lantmäteriet'],
    ['flytta', 'Flytta', 'M', 'Flytta en byggnad från en punkt till en annan'],
    ['rotera', 'Rotera', 'O', 'Rotera kring en punkt, från en referenslinje till en mållinje'],
    ['vridmot', 'Vrid mot', 'A', 'Vrid en byggnad så att en sida blir parallell med en annan linje'],
    ['ledare', 'Ledare', 'T', 'Ledare med fritext'],
    ['trad', 'Träd', 'G', 'Lägg till, dölj eller ta bort träd'],
    ['fast', 'Fastighet', 'F', 'Hämta fastighetsbeteckningen ur kartan'],
  ];
  /** Verktygen som bara behövs för situationsplanen. */
  const BARA_REDOVISNING = ['entre', 'ledare', 'fast'];
  // ikonerna på verktygen (0.17.1), i samma stil som paletten i 3D-vyn
  const IKON = {
    valj: '<path d="M6 3l12 9-5 1.5L10.5 19z"/>',
    rekt: '<path d="M4 6h16v12H4z"/>',
    poly: '<path d="M4 18l2-12 7 4 7-5-2 13z"/>',
    riktn: '<path d="M4 20L20 4M13 4h7v7"/><path d="M4 14v6h6" stroke-dasharray="2 2"/>',
    entre: '<path d="M12 4l6 9H6z"/><path d="M4 20h16"/>',
    lm: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>',
    flytta: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    rotera: '<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>',
    vridmot: '<path d="M4 20h16M4 20L15 7"/><path d="M11 20a7 7 0 0 0-2-5"/>',
    ledare: '<path d="M5 19l7-7h8"/><path d="M5 19l1-4 3 3z"/>',
    trad: '<path d="M12 3a6 6 0 0 1 5 9.5H7A6 6 0 0 1 12 3z"/><path d="M12 12.5V21"/>',
    fast: '<path d="M4 4h9l7 7-9 9-7-7z"/><circle cx="9" cy="9" r="1.2"/>',
  };
  const PROMPT = {
    valj: 'Klicka på en byggnad, ett hörn, en sida, ett träd eller ett hus för smartmenyn. Dra för att flytta (ett hörn snäpper). Dra i texter och nummer för att flytta dem.',
    flytta: s => (!s.op || s.op.steg === 'valj' ? 'Flytta: klicka på byggnaden.' : s.op.steg === 'bas' ? 'Klicka baspunkten (ett hörn snäpper).' : 'Klicka målpunkten, eller skriv avstånd, @dx;dy eller E;N. Esc avbryter.'),
    rotera: s => (!s.op || s.op.steg === 'valj' ? 'Rotera: klicka på byggnaden.' : s.op.steg === 'centrum' ? 'Klicka rotationspunkten.' : s.op.steg === 'ref' ? 'Klicka referenslinjen (en sida eller gräns) eller en punkt. Eller skriv vinkeln i grader moturs.' : 'Klicka mållinjen eller en punkt. Eller skriv vinkeln. Esc avbryter.'),
    rekt: s => (s.ritar.length ? 'Klicka motstående hörn eller skriv bredd x djup (12,6x9).' : 'Rektangel: klicka första hörnet eller skriv E;N.'),
    poly: s => (s.ritar.length ? 'Klicka nästa hörn eller skriv längd, längd<vinkel eller @dx;dy. Enter stänger.' : 'Polygon: klicka första hörnet eller skriv E;N.'),
    riktn: 'Klicka på en tomtgräns, en fasad eller ett hus. Ortho och vinklar följer den.',
    entre: 'Klicka på en fasad för att lägga till en entré; varje klick ger en till. En entré som redan finns flyttas med Välj (V): dra pilen längs fasaden.',
    lm: 'Klicka på ett grått hus från Lantmäteriet för att ta in det som befintlig byggnad.',
    vridmot: s => (s.vm ? 'Klicka på linjen som sidan ska bli parallell med (gräns, fasad eller hus).' : 'Vrid mot linje: klicka på den sida i byggnaden som ska vridas.'),
    ledare: s => (s.ritar.length ? 'Klicka där texten ska stå.' : 'Ledare: klicka där pilen ska peka.'),
    trad: 'Klicka för att lägga till ett träd. Klicka på ett träd för att dölja det (eller ta bort ett eget), igen för att visa det. Med Välj (V) går träden att dra till ett nytt läge.',
    fast: 'Klicka på fastigheten för att hämta beteckningen till ritningshuvudet.',
    // paletten (0.17.5, HG): samma basformer som i 3D-vyn
    form: s => `${(PL().BAS.find(x => x.id === s.bas) || {}).namn || 'Kropp'}: klicka där den ska stå, eller skriv E;N. Ändra måtten i smartmenyn, panelen eller 3D-vyn.`,
    linje: s => (s.bas === 'mur' ? (s.ritar.length ? 'Klicka nästa punkt eller skriv längd, längd<vinkel eller @dx;dy. Enter eller dubbelklick avslutar muren.' : 'Mur: klicka första punkten eller skriv E;N.')
      : (s.ritar.length ? 'Klicka nästa hörn eller skriv längd, längd<vinkel eller @dx;dy. Enter eller klick på första hörnet stänger skivan.' : 'Skiva: klicka första hörnet eller skriv E;N.')),
  };

  function oppna(rot, opt) {
    const Kr = K(), V = V3();
    // situationsplanen dold (0.17.10, ägarens besked 22 december): visaSituationsplan i config.js
    const RED = opt.redovisning !== false;
    const VT = RED ? VERKTYG : VERKTYG.filter(v => !BARA_REDOVISNING.includes(v[0]));
    const S = {
      volymer: (opt.volymer || []).map(v => Kr.normalisera(kopia(v))),
      vald: null, verktyg: 'valj', riktning: 0, ortho: false, snapp: true,
      vy: { cx: 0, cy: 0, z: 4 }, ritar: [], markor: [0, 0], traff: null, hovKant: null, hovHus: null,
      visa: Object.assign({ matt: true, ytter: true, relativa: true, grans: true, koord: false, koordlista: false, entre: true, kryss: true, ram: false,
        orto: true, kurvor: true, trad: true, vagar: false, skydd: false }, opt.visa || {}),
      ledare: kopia(opt.ledare || []).filter(l => l && Array.isArray(l.pts) && l.pts.length >= 2),
      trad: (opt.underlag && opt.underlag.trad) || [], vm: null,
      ram: Object.assign({ format: 'a3', liggande: true, skala: 400 }, opt.ram || {}),
      ramCentrum: Array.isArray(opt.ramCentrum) && opt.ramCentrum.length === 2 && opt.ramCentrum.every(isFinite) ? opt.ramCentrum.slice() : null, ramRutor: [],
      angra: [], gorom: [],
      op: null, seDolda: false, pilVal: null,
    };
    S.volymer.forEach(v => { if (v.golv == null) v.golv = NaN; });
    // utan redovisningen är de här av i vyn; användarens val sparas oförändrade (sparaVisa)
    const visaUndan = {};
    if (!RED) for (const n of ['grans', 'koord', 'koordlista', 'entre', 'ram']) { visaUndan[n] = S.visa[n]; S.visa[n] = false; }
    const granser = (opt.granser || []).map(g => (g.pts || g)).filter(p => p && p.length >= 2);
    const allaHus = (opt.hus || []).filter(b => b.fotavtryck && b.fotavtryck.length >= 3);
    const last = v => !!(v && v.last), lastForm = v => !!(v && (v.last || v.lastForm));
    /** Om någon kropp i gruppen (kedjan) har låst placering (0.16.6). */
    const gruppLast = id => [...V.komponent(S.volymer, id)].some(x => last(S.volymer.find(v => v.id === x)));

    rot.innerHTML = `
      <div class="planvy-huvud">
        <h2 id="planvy-rubrik">Rita i plan</h2>
        <div class="planvy-verktyg" role="toolbar" aria-label="Verktyg">${VT.map(([id, namn, kort, tips]) =>
          `<button type="button" class="knapp liten pv-ikonknapp" data-verktyg="${id}" aria-pressed="false" title="${esc(tips)} (${kort})"><svg viewBox="0 0 24 24" aria-hidden="true">${IKON[id] || ''}</svg>${esc(namn)}</button>`).join('')}</div>
        <div class="planvy-verktyg"><button type="button" class="knapp liten" data-pv="matt" aria-pressed="true" title="Visa eller dölj alla mått${RED ? ', också på ritningen' : ''}">Mått</button><button type="button" class="knapp liten" data-pv="ortho" aria-pressed="false" title="Ortho: klicka sedan en linje (fasad, gräns eller hus) som ritningen ska följa. F8 slår av och på utan att välja linje">Ortho</button><button type="button" class="knapp liten" data-pv="snapp" aria-pressed="true" title="Snäpp mot hörn, mittpunkter och linjer (F3)">Snäpp</button><button type="button" class="knapp liten" data-pv="angra" title="Ctrl+Z" disabled>Ångra</button><button type="button" class="knapp liten" data-pv="gorom" title="Ctrl+Y" disabled>Gör om</button><button type="button" class="knapp liten" data-pv="passa" title="Växlar mellan hela utsnittet och byggnaderna">Passa</button><button type="button" class="knapp liten" data-pv="sedolda" aria-pressed="false" title="Visa dolda hus och träd utgråade, så att de går att visa igen">Se dolda</button>${opt.till3d ? '<button type="button" class="knapp liten" data-pv="3d">3D</button>' : ''}<button type="button" class="knapp liten" data-pv="stang">Stäng</button></div>
      </div>
      <div class="planvy-kropp">
        <div class="planvy-yta"><svg class="planvy-svg" aria-label="Planvy"><g class="pv-under"></g><g class="pv-dyn"></g></svg><input class="planvy-textin" hidden autocomplete="off" aria-label="Ledarens text" placeholder="Text, Enter"><input class="planvy-mattin" hidden autocomplete="off" inputmode="decimal" aria-label="Nytt mått"><button type="button" class="planvy-mattdolj knapp liten" hidden title="Dölj måttet på planen">Dölj</button><div class="planvy-besked" aria-live="polite"></div></div>
        <aside class="planvy-panel" aria-label="Byggnadskroppar"></aside>
      </div>
      <div class="planvy-fot">
        <span class="planvy-prompt"></span>
        <input class="planvy-kommando" autocomplete="off" spellcheck="false" aria-label="Inmatning" placeholder="12,6x9 · 6 · 6<90 · @3;4 · E;N">
        <span class="planvy-status"></span>
      </div>`;
    const $ = s => rot.querySelector(s);
    const svg = $('.planvy-svg'), under = $('.pv-under'), dyn = $('.pv-dyn'), textin = $('.planvy-textin'), yta = $('.planvy-yta'), panel = $('.planvy-panel'), kommando = $('.planvy-kommando'), mattin = $('.planvy-mattin'), mattdolj = $('.planvy-mattdolj');
    let W = 800, H = 600;

    // ------------------------------------------------------------------
    // Vyn
    // ------------------------------------------------------------------
    const w2s = p => [W / 2 + (p[0] - S.vy.cx) * S.vy.z, H / 2 - (p[1] - S.vy.cy) * S.vy.z];
    const s2w = (x, y) => [S.vy.cx + (x - W / 2) / S.vy.z, S.vy.cy - (y - H / 2) / S.vy.z];
    const px = v => v / S.vy.z;   // skärmpixlar → meter
    // en millimeter på ritningen i meter (0.16.4, DI): texter och mått ritas i modellens mått, som de plottas
    const MM = () => (S.ram && S.ram.skala ? S.ram.skala : 400) / 1000;
    const pxmm = h => h * MM() * S.vy.z;
    const P = p => { const s = w2s(p); return s[0].toFixed(1) + ',' + s[1].toFixed(1); };
    const poly = (p, cls, extra = '') => `<polygon class="${cls}" points="${p.map(P).join(' ')}" ${extra}/>`;
    const linje = (a, b, cls, extra = '') => { const s = w2s(a), t = w2s(b); return `<line class="${cls}" x1="${s[0].toFixed(1)}" y1="${s[1].toFixed(1)}" x2="${t[0].toFixed(1)}" y2="${t[1].toFixed(1)}" ${extra}/>`; };
    /** Text vriden exakt som vinkelRad, också upp och ned (entréns namn följer pilen, 0.16.8). */
    function textFri(p, str, storlek, cls, vinkelRad) {
      const s = w2s(p), a = -vinkelRad / RAD;
      return `<text class="${cls}" x="${s[0].toFixed(1)}" y="${s[1].toFixed(1)}" font-size="${storlek}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${a.toFixed(2)} ${s[0].toFixed(1)} ${s[1].toFixed(1)})">${esc(str)}</text>`;
    }
    function text(p, str, storlek, cls, vinkelRad = 0, ankare = 'middle', extra = '') {
      const s = w2s(p);
      let a = -vinkelRad / RAD;
      while (a > 90) a -= 180;
      while (a <= -90) a += 180;
      return `<text class="${cls}" x="${s[0].toFixed(1)}" y="${s[1].toFixed(1)}" font-size="${storlek}" text-anchor="${ankare}" dominant-baseline="middle" transform="rotate(${a.toFixed(2)} ${s[0].toFixed(1)} ${s[1].toFixed(1)})" ${extra}>${esc(str)}</text>`;
    }
    /** Hela utsnittet, eller (narmare) kropparna med 15 m runt om. */
    function passa(narmare) {
      W = yta.clientWidth || 800; H = yta.clientHeight || 600;
      const pts = [];
      const r = opt.utsnitt;
      if (narmare && S.volymer.length) S.volymer.forEach(v => v.fotavtryck.forEach(q => pts.push([q[0] - 15, q[1] - 15], [q[0] + 15, q[1] + 15])));
      else if (r) pts.push([r.xmin, r.ymin], [r.xmax, r.ymax]);
      if (!pts.length) S.volymer.forEach(v => pts.push(...v.fotavtryck));
      if (!pts.length) return;
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const w = Math.max(...xs) - Math.min(...xs) + 10, h = Math.max(...ys) - Math.min(...ys) + 10;
      S.vy.cx = (Math.max(...xs) + Math.min(...xs)) / 2; S.vy.cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      S.vy.z = Math.max(0.2, Math.min(W / w, H / h));
    }
    const axlar = () => { const a = S.riktning * RAD; return [[Math.cos(a), Math.sin(a)], [-Math.sin(a), Math.cos(a)]]; };
    /** Situationsplanens ram (0.16.0): kartfältet för formatet och skalan, kring byggnaderna. */
    // ramen kan flyttas (0.16.4, DF): S.ramCentrum, annars kring byggnaderna
    const ramMitt = () => S.ramCentrum || SP().mitt(S.volymer, opt.utsnitt);
    const ramHorn = () => { const z = SP().ram(Object.assign({ centrum: ramMitt() }, S.ram)).zon; return [[z.xmin, z.ymin], [z.xmax, z.ymin], [z.xmax, z.ymax], [z.xmin, z.ymax]]; };

    // ------------------------------------------------------------------
    // Ångra och ändringar
    // ------------------------------------------------------------------
    // ångra omfattar kropparna och ledarna (0.16.1)
    const ogonblick = () => JSON.stringify({ v: kopia(S.volymer), l: S.ledare });
    let senasteLedare = JSON.stringify(S.ledare);
    const aterstall = s => {
      const o = JSON.parse(s);
      S.volymer = o.v.map(v => { if (v.golv == null) v.golv = NaN; return v; });
      S.ledare = o.l || [];
      if (!S.volymer.some(v => v.id === S.vald)) S.vald = null;
    };
    function meddela() {
      $('[data-pv=angra]').disabled = !S.angra.length;
      $('[data-pv=gorom]').disabled = !S.gorom.length;
      if (opt.andrad) opt.andrad(S.volymer.map(kopia).map(v => { if (v.golv == null) v.golv = NaN; return v; }));
      const l = JSON.stringify(S.ledare);
      if (l !== senasteLedare) { senasteLedare = l; if (opt.ledareAndrad) opt.ledareAndrad(kopia(S.ledare)); }
    }
    const sparaVisa = () => { if (opt.visaAndrad) opt.visaAndrad(Object.assign({}, S.visa, visaUndan)); };
    function andra(fn) {
      S.angra.push(ogonblick()); if (S.angra.length > 100) S.angra.shift(); S.gorom = [];
      fn();
      meddela(); allt();
    }
    function angra() { if (!S.angra.length) return; S.gorom.push(ogonblick()); aterstall(S.angra.pop()); meddela(); allt(); }
    function gorOm() { if (!S.gorom.length) return; S.angra.push(ogonblick()); aterstall(S.gorom.pop()); meddela(); allt(); }
    const vald = () => S.volymer.find(v => v.id === S.vald) || null;

    // ------------------------------------------------------------------
    // Snäpp
    // ------------------------------------------------------------------
    const ersatta = () => Kr.ersatta(S.volymer);
    const synligaHus = () => { const e = ersatta(); return allaHus.filter(b => !e.has(String(b.id)) && !b.dolt); };
    const doldaHus = () => { const e = ersatta(); return allaHus.filter(b => !e.has(String(b.id)) && b.dolt); };
    /** Alla linjer att snäppa mot: { a, b, typ, k (kroppens id), i (sidans index), hus }. */
    function kanter(utom) {
      const ut = [];
      const [x0, y1] = s2w(-50, -50), [x1, y0] = s2w(W + 50, H + 50);
      const iVyn = (a, b) => !(Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[1], b[1]) < y0 || Math.min(a[1], b[1]) > y1);
      granser.forEach((g, gi) => { for (let i = 0; i + 1 < g.length; i++) if (iVyn(g[i], g[i + 1])) ut.push({ a: g[i], b: g[i + 1], typ: 'gräns', gi, si: i }); });
      S.volymer.forEach(v => { if (utom && utom.has(v.id)) return; const f = v.fotavtryck, pel = Kr.pelare(v); f.forEach((a, i) => ut.push({ a, b: f[(i + 1) % f.length], typ: 'kropp', k: v.id, i, pel })); });
      synligaHus().forEach(h => { const f = h.fotavtryck; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; if (iVyn(a, b)) ut.push({ a, b, typ: 'hus', hus: h }); } });
      return ut;
    }
    /**
     * Omgivningen ritas efter ögonmått och kan delas i biblioteket (0.17.10, JL): den fäster bara mot andra kroppar, inte
     * mot Lantmäteriets hus eller fastighetsgränser (ägarens besked 22 december). ids: kropparna som flyttas eller ändras.
     */
    const utanLm = ids => !!ids && [...ids].some(id => Kr.omgivning(S.volymer.find(v => v.id === id)));
    function hittaSnapp(sx, sy, bas, utom) {
      if (!S.snapp) return null;
      const aktiva = utom || (S.op ? opGrupp() : S.fortsatt ? [S.fortsatt.k] : null);
      const E = utanLm(aktiva) ? kanter(utom).filter(e => e.typ === 'kropp') : kanter(utom), tolP = 11, tolL = 8;
      let bast = null;
      const pröva = (p, typ, tol) => { const s = w2s(p), d = Math.hypot(s[0] - sx, s[1] - sy); if (d < tol && (!bast || d < bast.d - 0.01)) bast = { p, typ, d }; };
      // pelarna fäster med sin ruta och mitten, inte med de många punkterna på omkretsen (0.17.6, HS)
      E.forEach(e => { if (e.pel) return; pröva(e.a, 'hörn', tolP); pröva(e.b, 'hörn', tolP); });
      S.volymer.forEach(v => { if ((utom && utom.has(v.id)) || !Kr.pelare(v)) return; Kr.styrpunkter(v).forEach(q => pröva(q.p, q.typ === 'mittpunkt' ? 'mitt' : 'hörn', tolP)); });
      S.ritar.forEach(p => pröva(p, 'hörn', tolP));
      // det ursprungliga läget när man drar (0.17.7, ID): hörnen, pelarnas ruta och mitten
      if (utom && S.spok) S.spok.forEach(v => (Kr.pelare(v) ? Kr.styrpunkter(v).map(q => q.p) : v.fotavtryck).forEach(p => pröva(p, 'ursprungligt läge', tolP)));
      if (bast) return bast;
      E.forEach(e => { if (!e.pel) pröva(mul(add(e.a, e.b), 0.5), 'mitt', tolP); });
      if (utom && S.spok) S.spok.forEach(v => { if (Kr.pelare(v)) return; const f = v.fotavtryck; f.forEach((a, i) => pröva(mul(add(a, f[(i + 1) % f.length]), 0.5), 'ursprungligt läge', tolP)); });
      if (bast) return bast;
      if (bas) E.forEach(e => { const f = fotpunkt(bas, e.a, e.b); if (f.t > 0 && f.t < 1) pröva(f.f, 'vinkelrätt', tolP); });
      if (bast) return bast;
      const w = s2w(sx, sy);
      E.forEach(e => { const f = fotpunkt(w, e.a, e.b); if (f.t >= 0 && f.t <= 1) pröva(f.f, 'närmast', tolL); });
      return bast;
    }
    /** Linjerna som Vrid mot linje kan riktas mot. */
    const vridmotLinje = () => { const g = V.komponent(S.volymer, S.vm.k), utan = utanLm(g); return x => (x.typ === 'kropp' ? !g.has(x.k) : !utan); };
    function orthoPunkt(bas, p) {
      const [ax, ay] = axlar(), d = sub(p, bas), lx = dot(d, ax), ly = dot(d, ay);
      return Math.abs(lx) >= Math.abs(ly) ? add(bas, mul(ax, lx)) : add(bas, mul(ay, ly));
    }
    function plocka(sx, sy, bas, utom) {
      const sn = hittaSnapp(sx, sy, bas, utom);
      S.traff = sn;
      if (sn) return sn.p;
      let w = s2w(sx, sy);
      if (bas && S.ortho) w = orthoPunkt(bas, w);
      return w;
    }
    function narmasteKant(sx, sy, filter, tol = 12) {
      let bast = null;
      const w = s2w(sx, sy);
      kanter().filter(filter).forEach(e => {
        const f = fotpunkt(w, e.a, e.b);
        if (f.t < 0 || f.t > 1) return;
        const s = w2s(f.f), d = Math.hypot(s[0] - sx, s[1] - sy);
        if (d < tol && (!bast || d < bast.d)) bast = Object.assign({ d, t: f.t }, e);
      });
      return bast;
    }

    // ------------------------------------------------------------------
    // Måtten
    // ------------------------------------------------------------------
    let entreDrag = null, entreGrepp = [];
    let senasteMatt = [], mattDrag = null, ledarDrag = null, senasteEtiketter = [], senasteNr = [], etDrag = null, nrDrag = null;
    const ordning = { rivs: 0, befintlig: 1, tillbyggnad: 2, ny: 3 };
    /** Måttlinje längs a–b, förskjuten off meter åt n, i ritningens mått (0.16.4). */
    function mattlinje(a, b, n, off, str, data, extra = '') {
      const mm = MM(), u = norm(sub(b, a)), a2 = add(a, mul(n, off)), b2 = add(b, mul(n, off));
      let o = linje(add(a, mul(n, 0.8 * mm)), add(a, mul(n, off + 1.2 * mm)), 'pv-matt') + linje(add(b, mul(n, 0.8 * mm)), add(b, mul(n, off + 1.2 * mm)), 'pv-matt') + linje(a2, b2, 'pv-matt');
      const tk = mul(norm(add(u, n)), 0.9 * mm);
      o += linje(sub(a2, tk), add(a2, tk), 'pv-matt pv-tick') + linje(sub(b2, tk), add(b2, tk), 'pv-matt pv-tick');
      o += text(add(mul(add(a2, b2), 0.5), mul(n, 1.4 * mm)), str, pxmm(2.2), 'pv-mattext' + extra, Math.atan2(u[1], u[0]), 'middle', data);
      // hela måttlinjen går att ta tag i och dra (0.16.7, EX), inte bara siffran
      if (data) o += linje(a2, b2, 'pv-matthit', data);
      return o;
    }
    /**
     * Måtten (0.16.0): räknas av Situationsplan.matt på byggnadernas yttre skal, eller på kropparna i den
     * markerade byggnaden. Dolda mått ritas inte; flyttade har sin förskjutning i meter. Sedan 0.16.4 i
     * ritningens mått, med vinkelrätsymbol mot gränsen, och ett gränsmått kan dras till en annan gräns.
     */
    /** Måtten räknas före byggnaderna, så att etiketterna kan hålla sig borta från dem (0.16.6). */
    function raknaMatt(enh) {
      senasteMatt = S.visa.matt === false ? [] : SP().matt(S.volymer, granser, { enheter: enh, visa: S.visa });
      return SP().mattHinder(senasteMatt.filter(m => !m.dold), MM());
    }
    function ritaMatt() {
      let o = '';
      if (S.visa.matt === false) return o;
      const mm = MM();
      senasteMatt.forEach((m, i) => {
        if (m.dold) return;
        const drar = mattDrag && (mattDrag.i === i || mattDrag.snapp === i) ? ' pv-drar' : '';
        if (m.typ === 'radie') {
          const g = SP().radieGeo(m, mm);
          o += linje(m.fran, g.ut, 'pv-gmatt') + linje(sub(m.till, g.tk), add(m.till, g.tk), 'pv-gmatt pv-tick');
          o += linje(sub(m.fran, mul(g.d, 0.6 * mm)), add(m.fran, mul(g.d, 0.6 * mm)), 'pv-gmatt') + linje(sub(m.fran, mul(g.n, 0.6 * mm)), add(m.fran, mul(g.n, 0.6 * mm)), 'pv-gmatt');
          o += text(g.textP, m.text, pxmm(2.2), 'pv-gmattext' + drar, Math.atan2(g.d[1], g.d[0]), 'middle', `data-matt="${i}"`);
          return;
        }
        if (m.typ === 'grans') {
          const f = mattDrag && mattDrag.i === i && mattDrag.forslag ? mattDrag.forslag : null;
          const till = f ? f.till : m.till, dl = len(sub(till, m.fran));
          const d = norm(sub(till, m.fran)), n = perp(d), tk = mul(norm(add(d, n)), 0.9 * mm);
          const q = Math.min(1.6 * mm, dl / 3), vb = mul(n, -q), va = mul(d, -q);
          o += linje(m.fran, till, 'pv-gmatt' + (f ? ' pv-forslag' : '')) + linje(sub(m.fran, tk), add(m.fran, tk), 'pv-gmatt pv-tick');
          o += `<polyline class="pv-gmatt" fill="none" points="${[add(till, va), add(add(till, va), vb), add(till, vb)].map(P).join(' ')}"/>`;
          o += text(add(mul(add(m.fran, till), 0.5), mul(n, 1.4 * mm)), f ? matt(dl) : m.text, pxmm(2.2), 'pv-gmattext' + drar, Math.atan2(d[1], d[0]), 'middle', `data-matt="${i}"`);
        } else {
          const off = mattDrag && mattDrag.i === i ? mattDrag.off : m.off;
          o += mattlinje(m.fran, m.till, m.n, off != null ? off : SP().mattAvst(m, mm), m.text, `data-matt="${i}"`, drar);
        }
      });
      return o;
    }

    // ------------------------------------------------------------------
    // Underlaget (0.16.1): ortofoto, höjdkurvor, vägar, skydd och träd, som i kartan. Ritas en gång i
    // zonens koordinater (relativt utsnittets hörn, så att talen blir små) och flyttas med en transform.
    // ------------------------------------------------------------------
    const U = opt.underlag || {};
    const O = opt.utsnitt ? [opt.utsnitt.xmin, opt.utsnitt.ymin] : [0, 0];
    const L0 = p => (p[0] - O[0]).toFixed(2) + ',' + (p[1] - O[1]).toFixed(2);
    const vag = (pts, sluten) => 'M' + pts.map(L0).join('L') + (sluten ? 'Z' : '');
    const NS = 'vector-effect="non-scaling-stroke"';
    function byggUnderlag() {
      let o = '';
      const v = S.visa;
      if (v.orto && U.ortofoto && U.ortofoto.url) {
        const b = U.ortofoto;
        o += `<g transform="translate(${(b.x0 - b.s / 2 - O[0]).toFixed(3)} ${(b.y1 + b.s / 2 - O[1]).toFixed(3)}) scale(${b.s} ${-b.s})"><image class="pv-u-orto" href="${b.url}" width="${b.W}" height="${b.H}" preserveAspectRatio="none"/></g>`;
      }
      if (v.kurvor && U.kurvor) {
        const grupper = {};
        for (const k of U.kurvor) if (k.pts && k.pts.length >= 2) (grupper[k.lager] = grupper[k.lager] || []).push(vag(k.pts, k.sluten));
        for (const [lager, d] of Object.entries(grupper)) o += `<path class="pv-u-kurva pv-u-${lager.toLowerCase()}" d="${d.join('')}" ${NS}/>`;
      }
      if (v.vagar && U.vagar) {
        const ytor = U.vagar.ytor ? (U.vagar.ytor.bil || []).concat(U.vagar.ytor.gang || []) : [];
        if (ytor.length) o += `<path class="pv-u-vagyta" fill-rule="evenodd" d="${ytor.flatMap(p => p.ringar.map(r => vag(r, true))).join('')}" ${NS}/>`;
        else o += `<path class="pv-u-vag" d="${(U.vagar.linjer || []).filter(l => l.pts && l.pts.length >= 2).map(l => vag(l.pts)).join('')}" ${NS}/>`;
      }
      if (v.skydd && U.skydd) {
        const sk = U.skydd;
        if (sk.strand && sk.strand.zoner) {
          o += `<path class="pv-u-strand" d="${(sk.strand.zoner.m100 || []).map(p => vag(p)).join('')}" ${NS}/>`;
          o += `<path class="pv-u-strand pv-u-strand300" d="${(sk.strand.zoner.m300 || []).map(p => vag(p)).join('')}" ${NS}/>`;
        }
        // strandlinjen som avstånden räknas från (0.16.6, BG)
        if (sk.strand && Array.isArray(sk.strand.linjer) && sk.strand.linjer.length) o += `<path class="pv-u-strandlinje" d="${sk.strand.linjer.map(l => vag(l.pts, l.sluten)).join('')}" ${NS}/>`;
        // ytan svagt fylld, gränsen streckad och avskuren rakt där området är klippt (0.16.7)
        if (Array.isArray(sk.natur)) {
          o += `<path class="pv-u-natur-yta" d="${sk.natur.flatMap(n => (n.ringar || []).map(r => vag(r, true))).join('')}" ${NS}/>`;
          o += `<path class="pv-u-natur" d="${sk.natur.flatMap(n => n.kanter || (n.ringar || []).map(r => r.concat([r[0]]))).map(l => vag(l)).join('')}" ${NS}/>`;
        }
        if (Array.isArray(sk.lamningar)) sk.lamningar.filter(l => l.x != null).forEach(l => { o += `<circle class="pv-u-lamning" cx="${(l.x - O[0]).toFixed(2)}" cy="${(l.y - O[1]).toFixed(2)}" r="1.2" ${NS}><title>${esc(l.klass || 'Lämning')}</title></circle>`; });
      }
      if (v.trad || S.verktyg === 'trad' || S.seDolda) {
        for (const t of S.trad) {
          if (t.dolt && S.verktyg !== 'trad' && !S.seDolda) continue;
          if (!t.dolt && !v.trad && S.verktyg !== 'trad') continue;
          o += `<circle class="pv-u-trad${t.dolt ? ' pv-u-dolt' : ''}${t.ny ? ' pv-u-egen' : ''}" cx="${(t.x - O[0]).toFixed(2)}" cy="${(t.y - O[1]).toFixed(2)}" r="${Math.max(0.5, t.krona / 2).toFixed(2)}" ${NS}/>`;
        }
      }
      under.innerHTML = o;
    }
    const satUnderTransform = () => under.setAttribute('transform', `matrix(${S.vy.z} 0 0 ${-S.vy.z} ${(W / 2 + (O[0] - S.vy.cx) * S.vy.z).toFixed(2)} ${(H / 2 - (O[1] - S.vy.cy) * S.vy.z).toFixed(2)})`);
    /** Trädet under skärmpunkten (inom kronan eller 10 px). */
    function tradVid(sx, sy) {
      const w = s2w(sx, sy);
      let bast = null;
      for (const t of S.trad) {
        const d = Math.hypot(t.x - w[0], t.y - w[1]);
        if (d <= Math.max(t.krona / 2, px(10)) && (!bast || d < bast.d)) bast = { t, d };
      }
      return bast && bast.t;
    }

    // ------------------------------------------------------------------
    // Ritningen
    // ------------------------------------------------------------------
    /** En rektangel bakom en text (0.16.1), så att den går att läsa på skrafferingen. */
    const textbak = (p, bredd, hojd, vinkelRad) => {
      const u = [Math.cos(vinkelRad), Math.sin(vinkelRad)], n = perp(u), a = mul(u, px(bredd / 2)), b = mul(n, px(hojd / 2));
      return poly([sub(sub(p, a), b), sub(add(p, a), b), add(add(p, a), b), add(sub(p, a), b)], 'pv-textbak');
    };
    /** Samma, med bredd och höjd i meter (0.16.4). */
    const textbakM = (p, b, h, vinkelRad) => {
      const u = [Math.cos(vinkelRad), Math.sin(vinkelRad)], n = perp(u), a = mul(u, b / 2), c = mul(n, h / 2);
      return poly([sub(sub(p, a), c), sub(add(p, a), c), add(add(p, a), c), add(sub(p, a), c)], 'pv-textbak');
    };
    /**
     * En byggnad (0.16.0): kroppar med samma status som går in i varandra ritas som ett yttre skal. Är en av
     * dem markerad ritas skalets kroppar var för sig (enh har då en enhet per kropp, oppen = true).
     */
    let stangdaEnheter = new Map(), ritadeSkal = new Set();
    function ritaEnhet(e, alla, hinder) {
      const st = e.status, sel = e.kroppar.includes(S.vald);
      const d = e.ringar.map(r => 'M' + r.map(P).join(' L') + ' Z').join(' ');
      // omgivningen (Ersätt) ritas som de befintliga husen, utan texter och tecken (0.17.2, GE), men går att markera
      if (e.volymer.every(v => Kr.omgivning(v))) return `<path class="pv-kropp pv-hus pv-omghus${sel ? ' pv-vald' : ''}" fill-rule="evenodd" d="${d}" data-k="${esc(e.kroppar[0])}"><title>Ersatt hus i omgivningen</title></path>`;
      // pelaren (0.17.5.1, HI): fylld, utan text, FG, area, tecken och mått; dolda pelare i raden streckade
      if (e.volymer.every(v => Kr.pelare(v))) {
        let o2 = `<path class="pv-kropp pv-pelare${sel ? ' pv-vald' : ''}" fill-rule="evenodd" d="${d}" data-k="${esc(e.kroppar[0])}"><title>${esc(e.volymer[0].namn || 'Pelare')}</title></path>`;
        const v0 = e.volymer[0];
        if (sel && v0.rad) for (const q of V.doldaPelare(v0)) {
          const k2 = JSON.parse(JSON.stringify(v0)); k2.primitiv.x = q.x; k2.primitiv.y = q.y; V.uppdatera(k2);
          o2 += `<path class="pv-pelare-dold" d="M${k2.fotavtryck.map(P).join(' L')} Z" data-dold="${esc(q.nyckel)}"><title>Dold pelare: klicka för att visa den</title></path>`;
        }
        return o2;
      }
      let o = `<path class="pv-kropp pv-${st}${sel ? ' pv-vald' : ''}${e.oppen ? ' pv-oppen' : ''}" fill-rule="evenodd" d="${d}" data-k="${esc(e.kroppar[0])}"/>`;
      // gränsen mellan olika golvnivåer i samma byggnad (0.17.1)
      if (st !== 'rivs' && !e.oppen) for (const l of SP().nivagranser(e)) o += linje(l[0], l[1], 'pv-nivagrans');
      const mm = MM(), marken = [];
      for (const v of e.volymer) {
        // kryss, nock och skärmtak med indrag (0.16.1), i ritningens mått (0.16.4)
        if (RED && st !== 'rivs') Kr.planmarke(v, 1.5 * mm).forEach(l => marken.push([Kr.slag(v) === 'komplement' ? 'NOCK' : 'KRYSS', l]));
        // entréerna (0.16.8: flera, var och en med egen form och avstånd från fasaden)
        if (S.visa.entre && st !== 'rivs') for (const ep of Kr.entrePunkter(v)) {
          {
            const u = perp(ep.n), g = SP().entreGeo(ep, mm), [tip, b1, b2] = g.pil, bas = mul(add(b1, b2), 0.5), hb = Math.max(len(sub(b1, b2)) / 2, 1.5 * mm);
            const ev = S.entreVald === v.id && S.entreNr === ep.i;
            // pilen går att markera och dra längs fasaden (0.16.7); en bredare osynlig yta att ta tag i
            o += poly(g.pil, 'pv-entre' + (ev ? ' pv-entre-vald' : ''));
            // ritas sist (i rita), ovanpå måtten, så att pilen går att ta också där ett mått ligger
            entreGrepp.push(poly([sub(tip, mul(ep.n, 1.5 * mm)), add(add(bas, mul(ep.n, 1.5 * mm)), mul(u, hb + 1.2 * mm)), sub(add(bas, mul(ep.n, 1.5 * mm)), mul(u, hb + 1.2 * mm))], 'pv-entregrepp', `data-entre="${esc(v.id)}" data-entrenr="${ep.i}"`));
            // entréns namn utanför pilen, parallellt med fasaden och med toppen mot fasaden som pilen (0.16.8)
            if (ep.e.namn) o += textFri(g.text.p, ep.e.namn, pxmm(2.0), 'pv-entrenamn', g.text.vinkel);
            // tillfälliga mått till fasadens ändar medan pilen är markerad, inne i byggnaden
            if (ev) {
              const f = v.fotavtryck, a0 = f[ep.e.sida], b0 = f[(ep.e.sida + 1) % f.length], inn = mul(ep.n, -1);
              o += '<g class="pv-tillf">';
              if (len(sub(ep.p, a0)) > 0.05) o += mattlinje(a0, ep.p, inn, 3.5 * mm, matt(len(sub(ep.p, a0))), '');
              if (len(sub(b0, ep.p)) > 0.05) o += mattlinje(ep.p, b0, inn, 3.5 * mm, matt(len(sub(b0, ep.p))), '');
              o += '</g>';
            }
          }
        }
      }
      // rivs: ett stort kryss mot norr (0.16.4, DG)
      if (st === 'rivs') Kr.rivsKryss(e.ringar, 1.5 * mm).forEach(l => marken.push(['RIVS', l]));
      marken.forEach(([lager, [a, b]]) => { o += linje(a, b, lager === 'RIVS' ? 'pv-huvudkryss pv-rivskryss' : 'pv-huvudkryss'); });
      // texterna som på ritningen (0.16.4, DI): namnet i fetstil, FG och arean mindre, i ritningens storlek;
      // får de inte plats står de utanför med en ledare
      const bak = st === 'tillbyggnad' || st === 'ny' || marken.length;
      // en markerad byggnad som visas kropp för kropp har kvar byggnadens gemensamma text (0.17.2, GG), en gång, så
      // att den går att dra och står där den står på ritningen
      let eEt = e;
      if (e.oppen) { eEt = stangdaEnheter.get(e.skal) || null; if (!eEt || ritadeSkal.has(e.skal)) eEt = null; else ritadeSkal.add(e.skal); }
      const et = eEt ? SP().etikettText(eEt, S.volymer, mm, marken, alla, hinder) : { texter: [], rutor: [], ledare: [], grupper: [] };
      // texterna och ledarens pil går att dra (0.16.6, BN); index i senasteEtiketter
      const g0 = senasteEtiketter.length;
      senasteEtiketter.push(...et.grupper);
      et.ledare.forEach(g => { o += `<polyline class="pv-ledare" fill="none" points="${g.linje.map(P).join(' ')}"/>` + poly(g.pil, 'pv-etikettpil', g.g != null ? `data-etikettpil="${g0 + g.g}"` : ''); });
      if (bak) et.rutor.forEach(r => { o += textbakM(r.p, r.b, r.h, r.vinkel); });
      et.texter.forEach(t => { o += text(t.p, t.text, pxmm(t.h), 'pv-etikett' + (t.fet ? ' pv-fet' : '') + (etDrag && etDrag.gi === g0 + t.g ? ' pv-drar' : ''), t.vinkel, t.ha === 'left' ? 'start' : t.ha === 'right' ? 'end' : 'middle', t.g != null ? `data-etikett="${g0 + t.g}"` : ''); });
      if (S.visa.koord && !S.visa.koordlista && st !== 'befintlig') {
        const c = tyngd(e.yttre), rund = e.kroppar.length === 1 ? SP().rundKropp(e.volymer[0]) : null;
        // en rund byggnad: bara mitten (0.17.2, GF)
        (rund ? [[rund.c]] : e.ringar).forEach(r => r.forEach(q => {
          const mm = MM(), dd = rund ? [Math.SQRT1_2, -Math.SQRT1_2] : norm(sub(q, c)), t = add(q, mul(dd, 7 * mm));
          o += text(add(t, [0, 1.1 * mm]), 'N ' + fmt(q[1], 2), pxmm(1.7), 'pv-koord') + text(sub(t, [0, 1.1 * mm]), 'E ' + fmt(q[0], 2), pxmm(1.7), 'pv-koord');
        }));
      }
      return o;
    }
    function rita() {
      W = yta.clientWidth || W; H = yta.clientHeight || H;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      satUnderTransform();
      let o = `<defs><pattern id="pv-skraff" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" class="pv-skraff-bg"/><line x1="0" y1="0" x2="0" y2="7" class="pv-skraff-linje"/></pattern></defs>`;
      const r = opt.utsnitt;
      if (r) o += poly([[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax]], 'pv-utsnitt');
      synligaHus().forEach(h => { o += poly(h.fotavtryck, 'pv-hus' + (S.hovHus === h ? ' pv-hov' : ''), ''); });
      // dolda hus utgråade med Se dolda (0.16.6, BP)
      if (S.seDolda) doldaHus().forEach(h => { o += poly(h.fotavtryck, 'pv-hus pv-husdolt' + (S.hovHus === h ? ' pv-hov' : ''), ''); });
      const enh = SP().enheter(S.volymer, { oppen: S.vald }).sort((a, b) => ordning[a.status] - ordning[b.status] || (a.kroppar.includes(S.vald) - b.kroppar.includes(S.vald)));
      const hinder = raknaMatt(enh);
      stangdaEnheter = new Map(SP().enheter(S.volymer).map(x => [x.skal, x])); ritadeSkal = new Set();
      senasteEtiketter = []; entreGrepp = [];
      enh.forEach(e => { o += ritaEnhet(e, enh, hinder); });
      // gränserna ovanpå byggnaderna, så att ingen byggnad skymmer dem (0.16.1)
      granser.forEach(g => { o += `<polyline class="pv-grans" points="${g.map(P).join(' ')}"/>`; });
      if (S.vy.z > 2) granser.forEach(g => g.forEach(q => { const s = w2s(q); if (s[0] > -5 && s[0] < W + 5 && s[1] > -5 && s[1] < H + 5) o += `<circle class="pv-granspunkt" cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="2.2"/>`; }));
      // hörnens nummer går att dra (0.16.6, BQ)
      senasteNr = S.visa.koordlista ? SP().numreradeHorn(S.volymer) : [];
      senasteNr.forEach((h, i) => {
        const q = SP().nrPunkt(h, MM()), l = SP().nrLinje(h, q, MM());
        if (l) o += linje(l[0], l[1], 'pv-nrlinje');
        o += text(q, String(h.nr), pxmm(2.0), 'pv-koordnr' + (nrDrag && nrDrag.i === i ? ' pv-drar' : ''), 0, 'middle', `data-nr="${i}"`);
      });
      o += ritaMatt();
      o += ritaLedare();
      if (S.verktyg === 'valj') o += entreGrepp.join('');
      // ett träd som dras (0.16.7, EZ): kronan där trädet hamnar, med en linje från där det stod
      if (drag && drag.typ === 'trad' && drag.flyttad && drag.p) {
        const c = w2s(drag.p), r = Math.max(4, drag.t.krona / 2 * S.vy.z);
        o += linje([drag.t.x, drag.t.y], drag.p, 'pv-gummi');
        o += `<circle class="pv-tradspoke" cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${r.toFixed(1)}"/>`;
      }
      if (S.visa.ram && S.ram) {
        // det som ritningshuvudet, teckenförklaringen och upplysningen täcker (0.16.4, DF)
        const rm = SP().ram(Object.assign({ centrum: ramMitt() }, S.ram)), f = rm.falt, z = rm.zon;
        const Z = (x, y) => [z.xmin + (x - f.x) / rm.k, z.ymax - (y - f.y) / rm.k];
        (S.ramRutor || []).forEach(r => { o += poly([Z(r.x, r.y), Z(r.x + r.w, r.y), Z(r.x + r.w, r.y + r.h), Z(r.x, r.y + r.h)], 'pv-ramdold'); });
        o += poly(ramHorn(), 'pv-ram');
        o += poly(ramHorn(), 'pv-ramgrepp', 'data-ramgrepp="1"');
      }
      const k = vald();
      // inga grepp på en kropp med låst placering (0.16.6)
      // inga hörngrepp på en rund kropp (0.17.2): radien ändras med måttet, formen i 3D-vyn
      // mur, skiva och polygon (0.17.5.1): punkterna är handtagen, som i 3D-vyn
      const kp = k && S.verktyg === 'valj' && !last(k) && !k.lastForm ? Kr.punkter(k) : null;
      if (kp) kp.forEach((p, i) => { const s = w2s(p); o += `<rect class="pv-grepp" data-ppt="${i}" x="${(s[0] - 5).toFixed(1)}" y="${(s[1] - 5).toFixed(1)}" width="10" height="10"/>`; });
      else if (k && S.verktyg === 'valj' && Kr.pelare(k)) {
        // pelarens ruta med kontrollpunkterna (0.17.6, HS)
        const sp = Kr.styrpunkter(k);
        o += `<path class="pv-pelarruta" d="M${sp.slice(1, 5).map(q => w2s(q.p).map(x => x.toFixed(1)).join(',')).join(' L')} Z"/>`;
        // greppen krymper med pelaren, så att den syns mellan dem
        const hs = Math.max(2.2, Math.min(4.5, Math.hypot(...sub(sp[1].p, sp[3].p)) * S.vy.z / 8));
        sp.forEach((q, i) => { const s = w2s(q.p); o += q.typ === 'hörn' ? `<rect class="pv-grepp pv-styr" data-styr="${i}" x="${(s[0] - hs).toFixed(1)}" y="${(s[1] - hs).toFixed(1)}" width="${(2 * hs).toFixed(1)}" height="${(2 * hs).toFixed(1)}"/>` : `<circle class="pv-grepp pv-styr" data-styr="${i}" cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="${hs.toFixed(1)}"/>`; });
      }
      else if (k && S.verktyg === 'valj' && !last(k) && !SP().rundKropp(k) && !Kr.pelare(k)) k.fotavtryck.forEach((p, i) => { const s = w2s(p); o += `<rect class="pv-grepp${lastForm(k) ? ' pv-grepp-last' : ''}" data-grepp="${i}" x="${(s[0] - 5).toFixed(1)}" y="${(s[1] - 5).toFixed(1)}" width="10" height="10"/>`; });
      // vinklarna i hörnen på en oregelbunden form (0.17.5.1): en båge och vinkeln i grader
      if (k && S.verktyg === 'valj' && !drag) for (const h of V.hornVinklar(k)) {
        const r = 15 / S.vy.z, n = Math.max(4, Math.ceil(h.vinkel / 12)), pts = [];
        for (let j = 0; j <= n; j++) { const a = h.fran + h.vinkel * RAD * j / n; pts.push(w2s([h.p[0] + Math.cos(a) * r, h.p[1] + Math.sin(a) * r])); }
        o += `<polyline class="pv-vinkelbage" fill="none" points="${pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}"/>`;
        const tp = [h.p[0] + h.bisektris[0] * 32 / S.vy.z, h.p[1] + h.bisektris[1] * 32 / S.vy.z], vt = `${fmt(h.vinkel, Math.abs(h.vinkel - Math.round(h.vinkel)) < 0.005 ? 0 : 2)}°`;
        o += textbak(tp, vt.length * 7.4 + 6, 16, 0) + text(tp, vt, 12.5, 'pv-vinkeltext');
      }
      if (k && last(k)) { const c = w2s(tyngd(k.fotavtryck)); o += `<text class="pv-lasikon" x="${c[0].toFixed(1)}" y="${(c[1] + 22).toFixed(1)}" text-anchor="middle">låst</text>`; }
      // pågående ritning
      if (S.verktyg === 'rekt' && S.ritar.length === 1) {
        o += poly(rektFran(S.ritar[0], S.markor), 'pv-gummi');
        const m = rektMatt(S.ritar[0], S.markor);
        o += text(add(S.markor, [px(12), px(-12)]), `${fmt(m[0], 2)} × ${fmt(m[1], 2)}`, 11, 'pv-hjalptext', 0, 'start');
      }
      if ((S.verktyg === 'poly' || S.verktyg === 'linje') && S.ritar.length) {
        o += `<polyline class="pv-gummi" fill="none" points="${S.ritar.concat([S.markor]).map(P).join(' ')}"/>`;
        const sista = S.ritar[S.ritar.length - 1], d = sub(S.markor, sista), l = len(d);
        if (l > 0.01) { const a = ((Math.atan2(d[1], d[0]) / RAD - S.riktning) % 360 + 360) % 360; o += text(add(S.markor, [px(12), px(-12)]), `${fmt(l, 2)} m  ${fmt(a, 1)}°`, 11, 'pv-hjalptext', 0, 'start'); }
      }
      o += ritaOp();
      // det ursprungliga läget streckat medan man drar (0.17.7, ID), också för en pelarrad
      if (S.spok) S.spok.forEach(v => { o += poly(v.fotavtryck, 'pv-spoke pv-ursprung'); });
      if (S.spokLas) o += linje(sub(S.spokLas.p, mul(S.spokLas.u, px(4000))), add(S.spokLas.p, mul(S.spokLas.u, px(4000))), 'pv-axellas');
      if (S.hovKant) o += linje(S.hovKant.a, S.hovKant.b, 'pv-hovkant');
      if (S.traff) {
        const s = w2s(S.traff.p), q = 6, t = S.traff.typ;
        if (t === 'hörn') o += `<rect class="pv-snapp" x="${s[0] - q}" y="${s[1] - q}" width="${2 * q}" height="${2 * q}"/>`;
        else if (t === 'mitt') o += `<polygon class="pv-snapp" points="${s[0]},${s[1] - q} ${s[0] + q},${s[1] + q} ${s[0] - q},${s[1] + q}"/>`;
        else if (t === 'vinkelrätt') o += `<path class="pv-snapp" d="M${s[0] - q},${s[1] - q} V${s[1] + q} H${s[0] + q} M${s[0] - q},${s[1]} H${s[0]} V${s[1] + q}"/>`;
        else o += `<path class="pv-snapp" d="M${s[0] - q},${s[1] - q} L${s[0] + q},${s[1] + q} M${s[0] + q},${s[1] - q} L${s[0] - q},${s[1] + q}"/>`;
      }
      // ritriktningen och norrpilen
      const [ax, ay] = axlar(), bx = 34, by = H - 34, L = 26;
      o += `<g class="pv-ucs"><path d="M${bx},${by} L${bx + ax[0] * L},${by - ax[1] * L} M${bx},${by} L${bx + ay[0] * L},${by - ay[1] * L}"/><text x="${bx + ax[0] * (L + 9)}" y="${by - ax[1] * (L + 9) + 4}" text-anchor="middle">x</text><text x="${bx + ay[0] * (L + 9)}" y="${by - ay[1] * (L + 9) + 4}" text-anchor="middle">y</text><text x="${bx + 6}" y="${by + 20}">${fmt(S.riktning, 1)}°</text></g>`;
      // sann nord (0.16.6): vriden med meridiankonvergensen
      o += `<g class="pv-norr" transform="translate(${W - 30},40) rotate(${(opt.sannNord || 0).toFixed(3)})"><title>Sann nord</title><path d="M0,-16 L7,8 L0,3 L-7,8z"/><text x="0" y="24" text-anchor="middle" transform="rotate(${(-(opt.sannNord || 0)).toFixed(3)} 0 20)">N</text></g>`;
      dyn.innerHTML = o;
    }
    /** Ledarna (0.16.1): linje, pil och text; texten och pilen går att dra, texten att klicka på. */
    function ritaLedare() {
      let o = '';
      if (!RED) return o;
      S.ledare.forEach((l, i) => {
        const pts = ledarDrag && ledarDrag.i === i ? ledarDrag.pts : l.pts;
        const g = SP().ledarGeometri(Object.assign({}, l, { pts, text: l.text || ' ' }), MM());
        if (!g) return;
        o += `<polyline class="pv-ledare" fill="none" points="${g.linje.map(P).join(' ')}"/>`;
        o += poly(g.pil, 'pv-ledarpil', `data-ledarpil="${i}"`);
        o += text(g.textP, l.text, Math.max(6, pxmm(2.2)), 'pv-ledartext', 0, g.ha === 'left' ? 'start' : 'end', `data-ledare="${i}"`);
      });
      if (S.verktyg === 'ledare' && S.ritar.length === 1) o += `<polyline class="pv-gummi" fill="none" points="${[S.ritar[0], S.markor].map(P).join(' ')}"/>`;
      return o;
    }
    // ------------------------------------------------------------------
    // Flytta och Rotera (0.16.6, BN): som i CAD, baspunkt och mål, rotationspunkt, referens och mål
    // ------------------------------------------------------------------
    const rot2 = (p, c, a) => { const co = Math.cos(a), si = Math.sin(a), d = sub(p, c); return [c[0] + d[0] * co - d[1] * si, c[1] + d[0] * si + d[1] * co]; };
    /** Vinkeln (rad) från rotationspunkten mot det som pekas ut: ett hörn, annars en linje, annars markören. */
    function riktningVid(sx, sy, c) {
      const sn = hittaSnapp(sx, sy, null, S.op && S.op.typ === 'rotera' && S.op.steg === 'mal' ? opGrupp() : null);
      // ett hörn är en punkt (riktningen från rotationspunkten); en mittpunkt eller en linje är linjen
      if (sn && len(sub(sn.p, c)) > 0.01 && sn.typ === 'hörn') return { a: Math.atan2(sn.p[1] - c[1], sn.p[0] - c[0]), linje: false, p: sn.p, traff: sn };
      const utan = S.op && utanLm(opGrupp());
      const k = narmasteKant(sx, sy, x => !(utan && x.typ !== 'kropp') && !(S.op && S.op.steg === 'mal' && x.typ === 'kropp' && opGrupp().has(x.k)), 10);
      if (k) return { a: Math.atan2(k.b[1] - k.a[1], k.b[0] - k.a[0]), linje: true, kant: k };
      const w = s2w(sx, sy);
      return len(sub(w, c)) > 1e-6 ? { a: Math.atan2(w[1] - c[1], w[0] - c[0]), linje: false, p: w } : null;
    }
    /** Vridningen (grader moturs) från referensen till målet; mellan två linjer den minsta (±90°). */
    function opVinkel(ref, mal) {
      let d = (mal.a - ref.a) / RAD;
      if (ref.linje || mal.linje) { while (d > 90) d -= 180; while (d <= -90) d += 180; } else { while (d > 180) d -= 360; while (d <= -180) d += 360; }
      return d;
    }
    const opGrupp = () => (S.op && S.op.k ? V.komponent(S.volymer, S.op.k) : new Set());
    /** Spöket av det som flyttas eller roteras, och gummibandet. */
    function ritaOp() {
      const op = S.op;
      if (!op || op.steg === 'valj') return '';
      const g = opGrupp(), vol = S.volymer.filter(v => g.has(v.id));
      let o = '', f = null;
      if (op.typ === 'flytta' && op.steg === 'mal') {
        const d = sub(S.markor, op.bas);
        f = p => add(p, d);
        // låst riktning (Shift) i orange längs hela axeln (0.17.7, IC)
        if (op.las) o += linje(sub(op.bas, mul(op.las, px(4000))), add(op.bas, mul(op.las, px(4000))), 'pv-axellas');
        o += linje(op.bas, S.markor, 'pv-opband' + (op.las ? ' pv-las' : ''));
        o += text(add(S.markor, [px(12), px(-12)]), `${fmt(len(d), 2)} m`, 11, 'pv-hjalptext', 0, 'start');
      }
      if (op.typ === 'rotera') {
        const c = op.c;
        if (c) o += `<circle class="pv-opcentrum" cx="${w2s(c)[0].toFixed(1)}" cy="${w2s(c)[1].toFixed(1)}" r="5"/>`;
        if (op.steg === 'ref' && c) o += linje(c, S.markor, 'pv-opband');
        if (op.steg === 'mal' && c) {
          const ri = op.hov, ref = op.ref;
          const L = Math.max(px(80), 4), u = [Math.cos(ref.a), Math.sin(ref.a)];
          o += linje(c, add(c, mul(u, L)), 'pv-opref');
          if (ri) {
            const d = opVinkel(ref, ri), a = d * RAD;
            f = p => rot2(p, c, a);
            o += linje(c, add(c, mul([Math.cos(ref.a + a), Math.sin(ref.a + a)], L)), 'pv-opband');
            o += text(add(S.markor, [px(12), px(-12)]), `${fmt(d, 2)}°`, 11, 'pv-hjalptext', 0, 'start');
          }
        }
      }
      if (f) vol.forEach(v => { o += poly(v.fotavtryck.map(f), 'pv-spoke'); });
      return o;
    }
    function startaOp(typ, k, forval = {}) {
      if (k && gruppLast(k)) { besked('Byggnaden har låst placering. Lås upp den i smartmenyn eller panelen först.'); return; }
      const op = { typ, k: k || null, steg: k ? (typ === 'flytta' ? 'bas' : 'centrum') : 'valj' };
      Object.assign(op, forval);
      if (k) S.vald = k;
      if (satVerktyg(typ, true) === false) return;
      S.op = op;
      allt();
    }
    /** Ett klick i Flytta eller Rotera. */
    function klickOp(sx, sy) {
      const op = S.op, w = s2w(sx, sy);
      if (!op) return;
      if (op.steg === 'valj') {
        const t = kroppVid(w);
        if (!t) { besked('Klicka på en byggnad.'); return; }
        if (gruppLast(t.id)) { besked('Byggnaden har låst placering.'); return; }
        S.vald = t.id; op.k = t.id; op.steg = op.typ === 'flytta' ? 'bas' : 'centrum'; allt(); return;
      }
      if (op.typ === 'flytta') {
        if (op.steg === 'bas') { op.bas = plocka(sx, sy, null); op.steg = 'mal'; S.markor = op.bas; allt(); return; }
        slutFlytta(op.las ? S.markor : plocka(sx, sy, op.bas, null));
        return;
      }
      if (op.steg === 'centrum') {
        op.c = plocka(sx, sy, null); S.markor = op.c;
        // referensen redan vald ur smartmenyn (en sida)
        if (op.forRef) { op.ref = op.forRef; op.steg = 'mal'; op.hov = null; } else op.steg = 'ref';
        allt(); return;
      }
      const ri = riktningVid(sx, sy, op.c);
      if (!ri) return;
      if (op.steg === 'ref') { op.ref = ri; op.steg = 'mal'; op.hov = null; allt(); return; }
      slutRotera(opVinkel(op.ref, ri), ri.linje ? (ri.kant.typ === 'gräns' ? 'gränsen' : 'linjen') : 'punkten');
    }
    /** Shift låser riktningen från baspunkten (0.17.6, HR): mot punkten man siktar på, annars ritriktningen. */
    function lasRiktning(op, p, shift) {
      if (!shift) { op.las = null; return p; }
      if (!op.las) {
        const d = sub(p, op.bas);
        if (len(d) > 1e-6 && S.traff) op.las = norm(d);
        else if (len(d) > 1e-6) { const st = 15 * RAD, a = Math.round(Math.atan2(d[1], d[0]) / st) * st; op.las = [Math.cos(a), Math.sin(a)]; }
        else op.las = axlar()[0];
      }
      const t = dot(sub(p, op.bas), op.las);
      return add(op.bas, mul(op.las, t));
    }
    function slutFlytta(mal) {
      const op = S.op, d = sub(mal, op.bas);
      // Kopiera härifrån (0.17.6, HR): originalet står kvar, kopian hamnar på målet
      if (op.kopiera) {
        andra(() => {
          const g = V.komponent(S.volymer, op.k), nya = new Map();
          S.volymer.filter(v => g.has(v.id)).forEach(v => nya.set(v.id, opt.nyttId()));
          let forsta = null;
          S.volymer.filter(v => g.has(v.id)).forEach(v => {
            const c = kopia(v);
            c.id = nya.get(v.id); c.namn = Kr.pelare(v) ? `Pelare ${S.volymer.filter(x => Kr.pelare(x)).length + 1}` : (v.namn || 'Byggnad') + ' (kopia)'; c.kalla = null; delete c.bibl;
            delete c.last; delete c.lastForm; delete c.matt; delete c.rad;
            if (c.status === 'befintlig' || c.status === 'rivs') c.status = 'ny';
            if (c.primitiv) c.primitiv.lankar = (c.primitiv.lankar || []).filter(l => nya.has(l)).map(l => nya.get(l));
            V.flytta(c, d[0], d[1]);
            S.volymer.push(c); if (!forsta) forsta = c.id;
          });
          if (forsta) S.vald = forsta;
        });
        besked(`Kopierad ${fmt(len(d), 3)} m bort.`);
        S.op = null; satVerktyg('valj');
        return;
      }
      if (len(d) > 1e-6) {
        andra(() => {
          Kr.flytta(S.volymer, op.k, d[0], d[1]);
          const k = S.volymer.find(v => v.id === op.k);
          if (k && dockaTillbyggnad(k)) setTimeout(() => besked('Tillbyggnaden är dockad mot fasaden.'), 0);
        });
        besked(`Flyttad ${fmt(len(d), 3)} m.`);
      }
      S.op = null; satVerktyg('valj');
    }
    function slutRotera(grader, mot) {
      const op = S.op;
      if (Math.abs(grader) > 1e-6) andra(() => Kr.vrid(S.volymer, op.k, Math.round(grader * 1e4) / 1e4, op.c));
      besked(`Roterad ${fmt(grader, 2)}°${mot ? ' mot ' + mot : ''}.`);
      S.op = null; satVerktyg('valj');
    }
    /** Kroppen under punkten (den översta). */
    const kroppVid = w => S.volymer.slice().sort((a, b) => ordning[Kr.status(b)] - ordning[Kr.status(a)]).find(v => inuti(v.fotavtryck, w[0], w[1])) || null;

    const rektMatt = (a, b) => { const [ax, ay] = axlar(), d = sub(b, a); return [Math.abs(dot(d, ax)), Math.abs(dot(d, ay))]; };
    function rektFran(a, b) { const [ax, ay] = axlar(), d = sub(b, a), lx = dot(d, ax), ly = dot(d, ay); return [a, add(a, mul(ax, lx)), add(add(a, mul(ax, lx)), mul(ay, ly)), add(a, mul(ay, ly))]; }

    // ------------------------------------------------------------------
    // Panelen
    // ------------------------------------------------------------------
    const tal = s => Kr.tal(s);
    const TAKNAMN = { platt: 'Platt', pulpet: 'Pulpet', sadel: 'Sadel', valm: 'Valm', mansard: 'Brutet', pyramid: 'Pyramid', valv: 'Valv', kon: 'Kon', kupol: 'Kupol' };
    const decimal = (v, d = 2) => (v == null || !(v === v) ? '' : String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ','));
    /** Om kroppen har en gräns mot en annan golvnivå i samma byggnad (0.17.2, GG). */
    function harNivagrans(k) {
      const e = SP().enheter(S.volymer).find(x => x.kroppar.includes(k.id));
      return !!e && e.kroppar.length > 1 && e.volymer.some(v => v !== k && Math.abs((v.golv || 0) - (k.golv || 0)) >= 0.005) && SP().nivagranser(e).length > 0
        || !!k.nivaHel;
    }
    /** Paletten med basformerna överst i panelen (0.17.5, HG): samma knappar som i 3D-vyn. */
    const BAS_VERKTYG = { block: 'rekt', polygon: 'poly' };
    const aktivBas = () => (S.verktyg === 'form' || S.verktyg === 'linje' ? S.bas : S.verktyg === 'rekt' ? 'block' : S.verktyg === 'poly' ? 'polygon' : null);
    function valjBas(id) {
      if (aktivBas() === id) { satVerktyg('valj'); return; }
      const ritas = PL().ritas(id);
      if (BAS_VERKTYG[id]) satVerktyg(BAS_VERKTYG[id]);
      else { satVerktyg(ritas === 'klick' ? 'form' : 'linje'); S.bas = id; prompt(); }
      S.vald = null; allt();
    }
    function ritaPanel() {
      const k = vald();
      let o = `<section class="pv-palett"><div class="vy3d-palett" role="group" aria-label="Ny kropp"><span class="vy3d-palett-rubrik">Ny kropp</span>${PL().knappar(PL().BAS, 'bas', { pa: id => id === aktivBas(),
        tips: x => (x.id === 'block' ? 'Rätblock: klicka två hörn eller skriv bredd x djup (R)' : x.id === 'polygon' ? 'Fritt fotavtryck: klicka hörnen (P)' : x.ritas === 'klick' ? `${x.tips}: klicka där den ska stå` : x.tips) })}</div></section>`;
      if (k && Kr.pelare(k)) {
        // pelaren (0.17.5.1, HI): form, mått, höjd och raden; mitten är fästpunkten; inget tak, ingen area
        const pr = k.primitiv || {}, r = k.rad, fyrk = pr.typ === 'block', av = last(k) ? ' disabled' : '';
        o += `<section><h3>Pelare</h3>
          <label class="pv-falt">Namn <input data-f="namn" maxlength="60" value="${esc(k.namn)}"></label>
          <label class="pv-falt">Status <select data-f="status">${Object.entries(Kr.STATUS).map(([s2, t]) => `<option value="${s2}"${s2 === Kr.status(k) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="pv-falt">Form <select data-pf="form"${av}><option value="rund"${fyrk ? '' : ' selected'}>Rund</option><option value="fyrkant"${fyrk ? ' selected' : ''}>Rektangulär</option></select></label>
          ${fyrk ? `<label class="pv-falt">Bredd, m <input data-pf="b" inputmode="decimal" value="${decimal(pr.b)}"${av}></label><label class="pv-falt">Djup, m <input data-pf="d" inputmode="decimal" value="${decimal(pr.d)}"${av}></label>`
            : `<label class="pv-falt">Diameter, m <input data-pf="b" inputmode="decimal" value="${decimal(pr.b)}"${av}></label>`}
          <label class="pv-falt">Höjd, m <input data-pf="h" inputmode="decimal" value="${decimal(k.takfot)}"${av}></label>
          <label class="pv-falt">Golv, RH 2000 <input data-f="golv" inputmode="decimal" value="${decimal(k.golv)}" placeholder="marken"></label>
          <label class="pv-falt">Mitten E <input data-pm="0" inputmode="decimal" value="${fmt(pr.x, 3)}"${av}></label>
          <label class="pv-falt">Mitten N <input data-pm="1" inputmode="decimal" value="${fmt(pr.y, 3)}"${av}></label>
          <fieldset class="pv-anslut"><legend>Pelarrad</legend>
            <label class="pv-falt" title="Antal pelare längs bredden">Kolumner <input data-pr="nx" inputmode="numeric" value="${r ? r.nx : 1}"${av}></label>
            <label class="pv-falt">c/c, m <input data-pr="ax" inputmode="decimal" value="${decimal(r ? r.ax : 3)}"${av}></label>
            <label class="pv-falt" title="Antal pelare längs djupet">Rader <input data-pr="ny" inputmode="numeric" value="${r ? r.ny : 1}"${av}></label>
            <label class="pv-falt">c/c, m <input data-pr="ay" inputmode="decimal" value="${decimal(r ? r.ay : 3)}"${av}></label>
            ${r && (r.dolda || []).length ? `<p class="pv-not">${r.dolda.length === 1 ? 'En pelare är dold' : r.dolda.length + ' pelare är dolda'}; de syns streckade. Klicka på en för att visa den.</p>` : ''}
            <div class="pv-knappar">${r ? `<button type="button" class="knapp liten" data-a="doljpelare"${last(k) || r.nx * r.ny - (r.dolda || []).length < 2 ? ' disabled' : ''}>Dölj pelaren</button>` : ''}${r && (r.dolda || []).length ? '<button type="button" class="knapp liten" data-a="visapelare">Visa alla</button>' : ''}</div>
          </fieldset>
          <div class="pv-knappar">
            <button type="button" class="knapp liten" data-a="flytta" title="Baspunkt och målpunkt (M)"${av}>Flytta</button>
            <button type="button" class="knapp liten" data-a="rotera" title="Rotationspunkt, referens och mål (O)"${av}>Rotera</button>
            <button type="button" class="knapp liten" data-a="kopiera">Kopiera</button>
            <button type="button" class="knapp liten" data-a="tabort">Ta bort</button>
            <button type="button" class="knapp liten" data-a="avmarkera">Klar</button>
          </div>
          <div class="pv-knappar pv-las"><button type="button" class="knapp liten" data-a="lasplats" aria-pressed="${!!k.last}" title="Pelaren går inte att flytta, vrida, ändra eller ta bort">Lås placering</button></div>
          <p class="pv-not">Mitten är pelarens fästpunkt. Pelaren har ingen text, inget tak och inga ${RED ? 'mått till tomtgräns' : 'mått'}, och räknas inte i byggnadsarean.</p>
        </section>`;
      } else if (k) {
        const st = Kr.status(k), nv = Kr.nockVal(k);
        // taken som i 3D-vyn (0.17.1): samma former och samma ikoner; ett tak som bara finns i den nya modellen ritas
        // ur meshen och ändras vidare i 3D-vyn
        const nyF = V.nyForm(k), gt = V.gammaltTak(k), nu = gt && gt.takform ? gt.takform : (k.primitiv && k.primitiv.tak) || k.takform || 'platt';
        const form = nyF ? 'ny' : k.takform || 'platt', tillatna = V.takFor(k);
        const ikon = t => PL().ikon(t);
        o += `<section><h3>Byggnadskropp</h3>
          <label class="pv-falt">Namn <input data-f="namn" maxlength="60" value="${esc(k.namn)}"></label>
          <label class="pv-falt">Status <select data-f="status">${Object.entries(Kr.STATUS).map(([s, t]) => `<option value="${s}"${s === st ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          ${Kr.ejByggnad(k) || !RED ? '' : `<label class="pv-falt">Redovisas i plan <select data-f="slag"><option value="">Inget tecken</option>${Object.entries(Kr.SLAG).map(([v, t]) => `<option value="${v}"${v === Kr.slag(k) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`}
          <label class="pv-falt">Färdigt golv, RH 2000 <input data-f="golv" inputmode="decimal" value="${decimal(k.golv)}" placeholder="marken"></label>
          <label class="pv-falt">Takfot över golvet, m <input data-f="takfot" inputmode="decimal" value="${decimal(k.takfot)}"></label>
          ${harNivagrans(k) ? `<label class="pv-kryss" title="Kroppen ritas hel, och gränsen mellan golvnivåerna följer dess kant inne i den andra kroppen"><input type="checkbox" data-f="nivaHel"${k.nivaHel ? ' checked' : ''}> Hel vid gränsen mot den andra golvnivån</label>` : ''}
          ${k.primitiv && k.primitiv.typ === 'mur' ? '' : `<div class="pv-falt pv-takval"><span>Tak</span><div class="vy3d-palett pv-takpalett" role="group" aria-label="Tak">${Object.entries(TAKNAMN).map(([t, n]) => `<button type="button" class="vy3d-ikon${t === nu ? ' pa' : ''}" data-tak="${t}" title="${n}"${tillatna.includes(t) ? '' : ' disabled'}>${ikon(t)}<span>${n}</span></button>`).join('')}</div></div>`}
          ${nyF && !(k.primitiv && k.primitiv.typ === 'mur') ? '<p class="pv-not">Taket ritas ur 3D-modellen. Lutning, ändar och gård ändras i 3D-vyn.</p>' : ''}
          ${form !== 'platt' && !nyF ? `<label class="pv-falt">Lutning, ° <input data-f="taklutning" inputmode="decimal" value="${decimal(k.taklutning, 1)}"></label>
          <label class="pv-falt">${form === 'pulpet' ? 'Högsida' : 'Nock'} <select data-f="nock">${nv.map(n => `<option value="${n.vinkel}"${n.vald ? ' selected' : ''}>${esc(n.text)}</option>`).join('')}</select></label>` : ''}
          ${form !== 'platt' && !nyF && !V.konvex(Kr.moturs(k.fotavtryck)) ? '<p class="pv-not">Taket ritas förenklat på ett inbuktat fotavtryck. Dela gärna upp kroppen i två.</p>' : ''}
          ${form !== 'platt' && !nyF ? `<fieldset class="pv-anslut"><legend>Takanslutning (bara i 3D)</legend>${Kr.gavlar(k).map(g => `<label class="pv-falt">${esc(g.text)}, m <input data-f="utdrag${g.ande}" inputmode="decimal" value="${decimal((k.takutdrag || [0, 0])[g.ande])}" placeholder="0"></label>`).join('')}
            <div class="pv-knappar"><button type="button" class="knapp liten" data-a="anslut" title="Dra ut taket vid gavlar som ligger an mot en annan kropp, tills gaveln är inne i den">Anslut taket</button></div>
            <p class="pv-not">Taket dras ut längs nocken in i kroppen bredvid, så att taken möts. Fotavtrycket i plan ändras inte.</p></fieldset>` : ''}
          ${(RED ? Kr.entreer(k) : []).map((en, i) => `<label class="pv-falt">${Kr.entreer(k).length > 1 ? `Entré ${i + 1}, namn` : 'Entréns namn'} <input data-f="entrenamn" data-i="${i}" value="${esc(en.namn || '')}" placeholder="Huvudentré" maxlength="40"></label>`).join('')}
          <div class="pv-harlett" data-harlett></div>
          <div class="pv-knappar">
            <button type="button" class="knapp liten" data-a="flytta" title="Baspunkt och målpunkt (M)"${last(k) ? ' disabled' : ''}>Flytta</button>
            <button type="button" class="knapp liten" data-a="rotera" title="Rotationspunkt, referens och mål (O)"${last(k) ? ' disabled' : ''}>Rotera</button>
            <button type="button" class="knapp liten" data-a="folj" title="Vrid så att närmaste sida följer ritriktningen">Följ ritriktning</button>
            <button type="button" class="knapp liten" data-a="vrid">Vrid…</button>
            <button type="button" class="knapp liten" data-a="vridmot" title="Klicka på en sida i byggnaden och sedan på en linje (A)">Vrid mot linje</button>
            <button type="button" class="knapp liten" data-a="kopiera">Kopiera</button>
            ${RED && k.entre ? `<button type="button" class="knapp liten" data-a="utanentre">${Kr.entreer(k).length > 1 ? 'Ta bort entréerna' : 'Ta bort entré'}</button>` : ''}
            <button type="button" class="knapp liten" data-a="tabort">Ta bort</button>
            <button type="button" class="knapp liten" data-a="avmarkera">Klar</button>
          </div>
          <div class="pv-knappar pv-las"><button type="button" class="knapp liten" data-a="lasform" aria-pressed="${!!k.lastForm}"${k.last ? ' disabled' : ''} title="Storleken och formen ligger fast; ett hörn flyttar hela byggnaden">Lås form</button><button type="button" class="knapp liten" data-a="lasplats" aria-pressed="${!!k.last}" title="Byggnaden går inte att flytta, vrida, ändra eller ta bort">Lås placering</button></div>
          ${k.last ? '<p class="pv-not">Placeringen är låst. Namn, status, golv och tak går fortfarande att ändra.</p>' : k.lastForm ? '<p class="pv-not">Formen är låst: ett hörn eller en ny koordinat flyttar hela byggnaden.</p>' : ''}
        </section>
        <section><h3>Hörn och sidor</h3><table class="pv-horn" data-horn></table>
          <p class="pv-not">${Kr.arRektangel(k.fotavtryck) ? 'Rektangel: en ny koordinat flyttar hela kroppen, en ny sidlängd flyttar motstående sida.' : 'En ny koordinat flyttar hörnet, en ny sidlängd flyttar nästa hörn.'} Koordinaterna är i ${esc(opt.zonNamn || 'zonen')}.</p></section>`;
      } else {
        // Lantmäteriets hus på fastigheten räknas som befintliga, som på situationsplanen (0.16.3)
        const b = Kr.byaMedHus(S.volymer, synligaHus(), opt.ytor || [], opt.uppgifter ? opt.uppgifter().fastighet : null);
        // listan är extra information (0.17.6): hopfälld bakom en listikon, och pelarna grupperade per pelargrupp
        const rader = [], sedda = new Set();
        S.volymer.forEach(v => {
          if (sedda.has(v.id)) return;
          if (Kr.pelare(v)) {
            const g = S.volymer.filter(w => Kr.pelare(w) && V.komponent(S.volymer, v.id).has(w.id));
            g.forEach(w => sedda.add(w.id));
            rader.push(`<button type="button" data-valj="${esc(v.id)}"><span>${g.length > 1 ? `Pelargrupp (${g.length} pelare)` : esc(v.namn)}</span><span class="pv-tagg">Pelare</span></button>`);
            return;
          }
          sedda.add(v.id);
          rader.push(`<button type="button" data-valj="${esc(v.id)}"><span>${esc(v.namn)}</span><span class="pv-tagg">${Kr.STATUS[Kr.status(v)]}</span></button>`);
        });
        const LISTIKON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 3.5h1.5M2 8h1.5M2 12.5h1.5M5.5 3.5H14M5.5 8H14M5.5 12.5H14" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>';
        o += `<section><h3>Byggnadskroppar</h3>${rader.length ? `<details class="pv-listruta" data-listruta${S.listaOppen ? ' open' : ''}><summary title="Visa eller dölj listan över kropparna">${LISTIKON} Lista (${rader.length})</summary><div class="pv-lista">${rader.join('')}</div></details>` : '<p class="pv-not">Inga kroppar än. Rita med Rektangel eller Polygon, eller ta in ett befintligt hus.</p>'}
          <div class="pv-harlett">BYA tillkommande ${fmt(b.tillkommande, 1)} m²<br>BYA befintlig ${fmt(b.befintlig, 1)} m²<br>BYA totalt ${fmt(b.totalt, 1)} m²${b.rivs ? `<br>Rivs ${fmt(b.rivs, 1)} m²` : ''}${b.lmhus ? `<br>Befintlig inräknat ${b.lmhus} hus från Lantmäteriet` : ''}</div>
          ${opt.saknas ? `<p class="pv-not">${esc(opt.saknas)}</p>` : ''}</section>`;
        if (S.visa.koordlista) {
          const kl = SP().numreradeHorn(S.volymer);
          if (kl.length) o += `<section><h3>Koordinatlista</h3><table class="pv-horn"><tr><th>Nr</th><th>N</th><th>E</th></tr>${kl.map((h, i) => (h.grupp && (!i || kl[i - 1].grupp !== h.grupp) ? `<tr class="pv-grupp"><td colspan="3">${esc(h.grupp)}</td></tr>` : '') + `<tr><td class="pv-nr">${h.nr}</td><td>${fmt(h.p[1], 3)}</td><td>${fmt(h.p[0], 3)}</td></tr>`).join('')}</table><p class="pv-not">I ${esc(opt.zonNamn || 'zonen')}. Nya byggnader först, sedan tillbyggnader och befintliga, varje byggnad medurs från nordväst.</p></section>`;
        }
      }
      const dolda = senasteMatt.filter(m => m.dold).length || SP().matt(S.volymer, granser, { oppen: S.vald, visa: S.visa }).filter(m => m.dold).length;
      const kryss = ([n, t, ind]) => `<label class="pv-kryss${ind ? ' pv-indrag' : ''}"><input type="checkbox" data-visa="${n}"${S.visa[n] !== false && S.visa[n] ? ' checked' : ''}${ind && S.visa.matt === false ? ' disabled' : ''}> ${t}</label>`;
      const und = [['orto', RED ? 'Ortofoto (bara här)' : 'Ortofoto', U.ortofoto], ['kurvor', 'Höjdkurvor', U.kurvor && U.kurvor.length], ['trad', 'Träd', S.trad.length || opt.tradAndrat],
        ['vagar', 'Vägar', U.vagar], ['skydd', 'Skydd (strandskydd, natur, lämningar)', U.skydd]].filter(x => x[2]);
      o += `<section><h3>Visa</h3>${[['matt', 'Mått'], ['ytter', 'Yttermått', 1], ['relativa', 'Mått mellan byggnader', 1], ['grans', 'Avstånd till tomtgräns', 1], ['koord', 'Hörnkoordinater'], ['koordlista', 'Numrerade hörn och koordinatlista'], ['kryss', 'Koordinatkryss (PDF och DXF)'], ['entre', 'Entrépil'], ['ram', 'Ritningens ram']]
        .filter(x => RED || ['matt', 'ytter', 'relativa'].includes(x[0])).map(kryss).join('')}
        ${RED ? `<label class="pv-falt pv-indrag">Koordinatkryss var, m <input data-ksteg inputmode="decimal" value="${S.visa.kryssSteg || SP().KRYSS_STD}"${S.visa.kryss === false ? ' disabled' : ''}></label>` : ''}
        ${und.length ? `<h4 class="pv-under-rubrik">${RED ? 'Underlag, också på ritningen' : 'Underlag'}</h4>${und.map(([n, t]) => kryss([n, t])).join('')}` : ''}
        ${dolda ? `<div class="pv-knappar"><button type="button" class="knapp liten" data-a="visadolda">Visa dolda mått (${dolda})</button></div>` : ''}
        <p class="pv-not">Klicka på ett mått för att ändra det eller dölja det, dra det för att flytta måttlinjen. ${RED ? 'Måtten till tomtgräns går vinkelrätt mot två gränser: två från långsidan, ett från kortsidan. Gränserna är Lantmäteriets och inte säkerställda; hörnkoordinaterna är det säkra måttet.' : 'Fastighetsgränserna är Lantmäteriets och inte juridiskt säkerställda.'}</p>
        <p class="pv-not">Kroppar med samma status som går in i varandra visas som en byggnad. Markera en av dem för att ändra dem var för sig.</p>
        <p class="pv-not pv-teckn"><span class="pv-t pv-t-ny"></span>Ny <span class="pv-t pv-t-tillbyggnad"></span>Tillbyggnad <span class="pv-t pv-t-befintlig"></span>Befintlig <span class="pv-t pv-t-rivs"></span>Rivs</p></section>`;
      if (!k && RED && opt.situationsplan) {
        const u = (opt.uppgifter && opt.uppgifter()) || {}, r = S.ram;
        o += `<section class="pv-sitplan"><h3>Situationsplan</h3>
          <label class="pv-falt">Format <select data-ram="format">${[['a3:1', 'A3 liggande'], ['a3:0', 'A3 stående'], ['a4:1', 'A4 liggande'], ['a4:0', 'A4 stående']].map(([v, t]) => `<option value="${v}"${v === r.format + ':' + (r.liggande ? 1 : 0) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="pv-falt">Skala <select data-ram="skala">${[400, 500].map(x => `<option value="${x}"${x === r.skala ? ' selected' : ''}>1:${x}</option>`).join('')}</select></label>
          ${[['fastighet', 'Fastighet'], ['uppdrag', 'Åtgärd', 'Nybyggnad av enbostadshus'], ['ritadAv', 'Ritad av'], ['ritningsnummer', 'Ritningsnummer']].map(([f, t, ph]) =>
            `<label class="pv-falt">${t} <input data-u="${f}" maxlength="120" value="${esc(u[f] || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`).join('')}
          <div class="pv-knappar"><button type="button" class="knapp liten" data-a="sp-pdf">PDF</button><button type="button" class="knapp liten" data-a="sp-dxf">DXF</button>${S.ramCentrum ? '<button type="button" class="knapp liten" data-a="ram-mitt" title="Lägg ramen kring byggnaderna igen">Ramen kring byggnaderna</button>' : ''}</div>
          <p class="pv-not">Ritningshuvudet hämtar kommunen och dagens datum själv. Hämta fastigheten med verktyget Fastighet. Ramen på planen visar vad som kommer med, och det gråa det som ritningshuvudet och texterna täcker. Dra i ramens kant för att flytta den. Underlaget som är ikryssat under Visa kommer med (utom ortofotot). DXF:en är i ${esc(opt.zonNamn || 'zonen')}, med ett lager per innehåll.</p></section>`;
      }
      panel.innerHTML = o;
      ritaHarlett();
    }
    function ritaHarlett() {
      const k = vald(), d = panel.querySelector('[data-harlett]'), hb = panel.querySelector('[data-horn]');
      if (!k || !d) return;
      const f = k.fotavtryck, n = f.length, golv = k.golv === k.golv && k.golv != null;
      const s = Kr.sidor(f);
      d.innerHTML = (Kr.ejByggnad(k) ? 'Räknas inte i byggnadsarean' : `BYA ${fmt(Kr.bya([Object.assign({}, k, { status: 'ny' })]).totalt, 1)} m²`) + (golv ? `<br>Takfot +${Kr.hojdText(k.golv + k.takfot)}<br>Nock +${Kr.hojdText(V.topp(k))}` : '<br>Golvet följer marken')
        + (Kr.arRektangel(f) && s.length === 4 ? `<br>Yttermått ${fmt(s[0].l, 2)} × ${fmt(s[1].l, 2)} m` : '');
      if (!hb || hb.contains(document.activeElement)) return;
      let o = '<tr><th></th><th>E</th><th>N</th></tr>';
      f.forEach((q, i) => {
        const av = last(k) ? ' disabled' : '', avForm = lastForm(k) ? ' disabled' : '';
        o += `<tr><td class="pv-nr">${i + 1}</td><td><input data-h="${i}" data-c="0" inputmode="decimal" value="${fmt(q[0], 3)}"${av}></td><td><input data-h="${i}" data-c="1" inputmode="decimal" value="${fmt(q[1], 3)}"${av}></td></tr>`;
        o += `<tr class="pv-sida"><td></td><td colspan="2"><label>sida ${i + 1}–${(i + 1) % n + 1} <input data-sida="${i}" inputmode="decimal" value="${fmt(len(sub(f[(i + 1) % n], q)), 3)}"${avForm}> m</label></td></tr>`;
      });
      hb.innerHTML = o;
    }
    // listans läge (öppen eller hopfälld) står kvar när panelen ritas om
    panel.addEventListener('toggle', e => { if (e.target && e.target.dataset && e.target.dataset.listruta != null) S.listaOppen = e.target.open; }, true);
    panel.addEventListener('change', e => {
      const t = e.target, k = vald();
      if (t.dataset.visa) {
        S.visa[t.dataset.visa] = t.checked;
        if (t.dataset.visa === 'matt') vaxlaKnapp('matt', t.checked);
        if (['orto', 'kurvor', 'trad', 'vagar', 'skydd'].includes(t.dataset.visa)) byggUnderlag();
        sparaVisa(); allt(); return;
      }
      // koordinatkryssens avstånd (0.16.8, FF): 50 m om inget annat är valt
      if (t.dataset.ksteg != null) {
        const x = tal(t.value);
        if (x >= 1 && x <= 1000) { if (x === SP().KRYSS_STD) delete S.visa.kryssSteg; else S.visa.kryssSteg = x; sparaVisa(); allt(); }
        else besked('Skriv ett avstånd mellan 1 och 1000 m.');
        return;
      }
      if (t.dataset.ram) {
        if (t.dataset.ram === 'format') { const [f, l] = t.value.split(':'); S.ram.format = f; S.ram.liggande = l === '1'; } else S.ram.skala = +t.value;
        S.visa.ram = true; if (opt.ramAndrad) opt.ramAndrad(Object.assign({}, S.ram)); allt(); return;
      }
      if (t.dataset.u) { if (opt.satUppgifter) opt.satUppgifter({ [t.dataset.u]: t.value.trim() }); return; }
      if (!k) return;
      // pelaren (0.17.5.1): formen, måtten, mitten och raden
      if (Kr.pelare(k) && (t.dataset.pf || t.dataset.pr || t.dataset.pm != null)) {
        if (last(k)) return;
        const pr = k.primitiv;
        if (t.dataset.pf === 'form') { andra(() => { if (t.value === 'fyrkant' && pr.typ === 'cylinder') { pr.typ = 'block'; pr.d = pr.b; delete pr.n; } else if (t.value === 'rund' && pr.typ === 'block') { pr.typ = 'cylinder'; pr.b = Math.max(pr.b, pr.d || pr.b); delete pr.d; pr.n = 0; } V.uppdatera(k); V.likaPelare(S.volymer, k); }); return; }
        const x = tal(t.value);
        if (!isFinite(x)) return;
        if (t.dataset.pm != null) { const d = [0, 0]; d[+t.dataset.pm] = x - (t.dataset.pm === '0' ? pr.x : pr.y); andra(() => [...V.komponent(S.volymer, k.id)].forEach(id => V.flytta(S.volymer.find(v => v.id === id), d[0], d[1]))); return; }
        if (!(x > 0)) return;
        if (t.dataset.pf) { andra(() => { if (t.dataset.pf === 'h') k.takfot = x; else pr[t.dataset.pf] = x; V.uppdatera(k); V.likaPelare(S.volymer, k); }); return; }
        if (t.dataset.pr) { pelarRad(k, { [t.dataset.pr]: x }); return; }
      }
      const f = t.dataset.f;
      if (f) {
        andra(() => {
          if (f === 'namn') k.namn = t.value.trim() || k.namn;
          else if (f === 'status') { k.status = t.value; if (dockaTillbyggnad(k)) setTimeout(() => besked('Tillbyggnaden är dockad mot fasaden.'), 0); }
          else if (f === 'huvudbyggnad') k.huvudbyggnad = t.checked;
          else if (f === 'nivaHel') {
            // bara en kropp i byggnaden är hel
            const e = SP().enheter(S.volymer).find(x => x.kroppar.includes(k.id));
            if (t.checked) { (e ? e.volymer : []).forEach(v => { if (v !== k) delete v.nivaHel; }); k.nivaHel = true; } else delete k.nivaHel;
          }
          else if (f === 'slag') Kr.satSlag(k, t.value);
          else if (f === 'utdrag0' || f === 'utdrag1') {
            const x = tal(t.value || '0'), d = (k.takutdrag || [0, 0]).slice();
            if (isFinite(x) && x >= 0) { d[+f.slice(-1)] = Math.min(40, x); if (d[0] > 0 || d[1] > 0) k.takutdrag = d; else delete k.takutdrag; }
          }
          else if (f === 'golv') { const x = tal(t.value); k.golv = isFinite(x) ? x : NaN; if (k.primitiv) k.primitiv.golvAuto = false; }
          else if (f === 'takfot') { const x = tal(t.value); if (x > 0) k.takfot = x; }
          else if (f === 'takform') Kr.satTakform(k, t.value);
          else if (f === 'taklutning') { const x = tal(t.value); if (isFinite(x)) { k.taklutning = Math.min(75, Math.max(0.5, x)); V.uppdatera(k); } }
          else if (f === 'nock') Kr.satNock(k, Number(t.value));
          else if (f === 'entrenamn' && k.entre) { const en = Kr.entreer(k)[+t.dataset.i || 0], v = t.value.trim(); if (en) { if (v) en.namn = v.slice(0, 40); else delete en.namn; } }
        });
        return;
      }
      if (t.dataset.h != null) {
        const i = +t.dataset.h, c = +t.dataset.c, x = tal(t.value);
        if (!isFinite(x)) return;
        andra(() => {
          const p = k.fotavtryck.map(q => q.slice()), d = [0, 0];
          d[c] = x - p[i][c];
          if (Kr.arRektangel(p) || lastForm(k)) Kr.flytta(S.volymer, k.id, d[0], d[1]);
          else { p[i] = add(p[i], d); if (Kr.satHorn(k, p) === false) besked('Hörnet kan inte ligga där: sidorna skulle korsa varandra.'); }
        });
        return;
      }
      if (t.dataset.sida != null) {
        const x = tal(t.value);
        if (x > 0.1) andra(() => satSida(k, +t.dataset.sida, x));
      }
    });
    /** Ändrar sidan i:s längd. En rektangel flyttar motstående sida, annars flyttas nästa hörn. */
    function satSida(k, i, l) {
      const p = k.fotavtryck.map(q => q.slice()), n = p.length, a = p[i], b = p[(i + 1) % n], u = norm(sub(b, a)), d = mul(u, l - len(sub(b, a)));
      if (Kr.arRektangel(p)) { p[(i + 1) % n] = add(p[(i + 1) % n], d); p[(i + 2) % n] = add(p[(i + 2) % n], d); }
      else p[(i + 1) % n] = add(b, d);
      if (Kr.satHorn(k, p) === false) besked('Sidan kan inte vara så lång: sidorna skulle korsa varandra.');
    }
    panel.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.bas) { valjBas(b.dataset.bas); return; }
      if (b.dataset.tak) {
        const k = vald();
        if (!k || b.disabled) return;
        // fria fotavtryck får dagens tak (med nockens riktning), de andra kropparna samma tak som i 3D-vyn
        andra(() => { if (k.primitiv && k.primitiv.typ === 'polygon') Kr.satTakform(k, b.dataset.tak); else V.satTak(k, b.dataset.tak); });
        return;
      }
      if (b.dataset.valj) { S.vald = b.dataset.valj; allt(); return; }
      if (b.dataset.a === 'visadolda') { andra(() => SP().visaDolda(S.volymer)); return; }
      if (b.dataset.a === 'ram-mitt') { S.ramCentrum = null; if (opt.ramCentrumAndrad) opt.ramCentrumAndrad(null); allt(); return; }
      if (b.dataset.a === 'sp-pdf' || b.dataset.a === 'sp-dxf') {
        panel.querySelectorAll('[data-u]').forEach(el => { if (opt.satUppgifter) opt.satUppgifter({ [el.dataset.u]: el.value.trim() }); });
        opt.situationsplan(b.dataset.a === 'sp-pdf' ? 'pdf' : 'dxf', { volymer: S.volymer.map(kopia), visa: Object.assign({}, S.visa), ram: Object.assign({ centrum: ramMitt() }, S.ram), ledare: kopia(S.ledare), trad: S.trad });
        return;
      }
      const k = vald(), a = b.dataset.a;
      if (!k || !a) return;
      if (a === 'avmarkera') { S.vald = null; allt(); }
      else if (a === 'tabort') taBort();
      else if (a === 'utanentre') andra(() => { k.entre = null; });
      else if (a === 'anslut') {
        let r = null;
        andra(() => { r = Kr.anslutTak(k, S.volymer); });
        besked(r && (r.utdrag[0] || r.utdrag[1]) ? `Taket draget ${[r.utdrag[0], r.utdrag[1]].filter(x => x).map(x => fmt(x, 2) + ' m').join(' och ')} in i kroppen bredvid. Se resultatet i 3D.` : 'Ingen gavel ligger an mot en annan kropp, eller taket når inte in i den.');
      }
      else if (a === 'vridmot') { satVerktyg('vridmot'); }
      else if (a === 'kopiera') kopieraKropp(k);
      else if (a === 'doljpelare' && k.rad) pelarRad(k, { dolda: (k.rad.dolda || []).concat(`${k.rad.i},${k.rad.j}`) });
      else if (a === 'visapelare' && k.rad) pelarRad(k, { dolda: [] });
      else if (a === 'lasform') andra(() => { if (k.lastForm) delete k.lastForm; else k.lastForm = true; });
      else if (a === 'lasplats') andra(() => { if (k.last) delete k.last; else k.last = true; });
      else if (a === 'flytta' || a === 'rotera') startaOp(a, k.id);
      else if (['folj', 'vrid', 'vridmot', 'tabort'].includes(a) && gruppLast(k.id)) besked('Byggnaden har låst placering. Lås upp den först.');
      else if (a === 'folj') andra(() => {
        const sd = Kr.sidor(k.fotavtryck).sort((x, y) => y.l - x.l)[0];
        if (!sd) return;
        let d = S.riktning - Math.atan2(sd.u[1], sd.u[0]) / RAD;
        while (d > 45) d -= 90;
        while (d < -45) d += 90;
        Kr.vrid(S.volymer, k.id, d, tyngd(k.fotavtryck));
      });
      else if (a === 'vrid') {
        if (b.parentElement.querySelector('.pv-vridin')) return;
        const inp = document.createElement('input');
        inp.className = 'pv-vridin'; inp.placeholder = 'grader moturs'; inp.inputMode = 'decimal'; inp.setAttribute('aria-label', 'Vrid, grader moturs');
        b.parentElement.append(inp); inp.focus();
        inp.addEventListener('keydown', ev => {
          ev.stopPropagation();
          if (ev.key === 'Enter') { const x = tal(inp.value); if (isFinite(x) && x) andra(() => Kr.vrid(S.volymer, k.id, x, tyngd(k.fotavtryck))); else inp.remove(); }
          if (ev.key === 'Escape') inp.remove();
        });
      }
    });
    /**
     * En tillbyggnad dockar mot en befintlig fasad (0.16.4, DH): ligger en sida nära och nästan parallell med en
     * befintlig byggnads sida (en kropp eller ett hus från Lantmäteriet) vrids och flyttas den ut i fasadlivet.
     * Ger true om den flyttades.
     */
    function dockaTillbyggnad(k) {
      if (!k || Kr.status(k) !== 'tillbyggnad' || gruppLast(k.id)) return false;
      const egen = V.komponent(S.volymer, k.id);
      const mal = S.volymer.filter(v => !egen.has(v.id) && Kr.status(v) === 'befintlig').map(v => v.fotavtryck).concat(synligaHus().map(h => h.fotavtryck));
      const r = Kr.dockning(k, mal, { maxAvst: Math.max(0.6, px(24)) });
      if (!r || (Math.abs(r.vrid) < 1e-6 && len(r.d) < 0.0005)) return false;
      if (r.vrid) Kr.vrid(S.volymer, k.id, r.vrid, r.c);
      Kr.flytta(S.volymer, k.id, r.d[0], r.d[1]);
      return true;
    }
    /** En kopia bredvid, med ny status om originalet är befintligt (0.14.0; utbrutet 0.16.6). Kopian är olåst. */
    function kopieraKropp(k) {
      andra(() => {
        const c = kopia(k), [ax] = axlar(), sd = Kr.sidor(k.fotavtryck), bredd = Math.max(...sd.map(s => Math.abs(dot(s.u, ax)) * s.l)) || 5;
        c.id = opt.nyttId(); c.namn = (k.namn || 'Byggnad') + ' (kopia)'; c.kalla = null; delete c.bibl;
        delete c.last; delete c.lastForm; delete c.matt; delete c.rad;
        if (c.status === 'befintlig' || c.status === 'rivs') c.status = 'ny';
        if (c.golv == null) c.golv = NaN;
        if (c.primitiv) c.primitiv.lankar = [];
        V.flytta(c, ax[0] * (bredd + 2), ax[1] * (bredd + 2));
        S.volymer.push(c); S.vald = c.id;
      });
    }
    function taBort() {
      const k = vald();
      if (!k) return;
      if (last(k)) { besked('Byggnaden har låst placering och tas inte bort. Lås upp den först.'); return; }
      // en pelare i en rad tar bort hela raden (0.17.5.1); en enstaka pelare döljs i raden i stället
      const bort = new Set(k.rad ? S.volymer.filter(v => v.rad && v.rad.id === k.rad.id).map(v => v.id) : [k.id]);
      andra(() => {
        S.volymer = S.volymer.filter(v => !bort.has(v.id));
        S.volymer.forEach(v => { if (v.primitiv && v.primitiv.lankar) v.primitiv.lankar = v.primitiv.lankar.filter(x => !bort.has(x)); });
        S.vald = null;
      });
      if (bort.size > 1) besked('Hela pelarraden är borttagen. Dölj pelaren tar bort en pelare ur raden.');
    }

    // ------------------------------------------------------------------
    // Rita nytt
    // ------------------------------------------------------------------
    const golvVid = p => { const h = opt.markhojd ? opt.markhojd(p[0], p[1]) : NaN; return isFinite(h) ? Math.round(h * 100) / 100 : NaN; };
    const nyttNamn = () => `Byggnad ${S.volymer.length + 1}`;
    function klarRekt(a, ax, ay, lx, ly) {
      if (Math.abs(lx) < 0.3 || Math.abs(ly) < 0.3) { besked('För liten rektangel.'); return; }
      const c = add(a, add(mul(ax, lx / 2), mul(ay, ly / 2)));
      andra(() => {
        const v = Kr.nyRektangel(a, ax, ay, lx, ly, { id: opt.nyttId(), namn: nyttNamn(), golv: golvVid(c), takfot: 3, takform: 'sadel', taklutning: 27 });
        S.volymer.push(v); S.vald = v.id;
      });
      S.ritar = []; satVerktyg('valj');
    }
    function klarPoly() {
      if (S.ritar.length < 3) { besked('Minst tre hörn.'); return; }
      const pts = S.ritar.slice();
      if (Math.abs(Kr.area(pts)) < 0.5) { besked('Fotavtrycket blir för litet.'); return; }
      andra(() => {
        const v = Kr.nyPolygon(pts, { id: opt.nyttId(), namn: nyttNamn(), golv: golvVid(tyngd(pts)), takfot: 3 });
        S.volymer.push(v); S.vald = v.id;
      });
      S.ritar = []; satVerktyg('valj');
    }
    /** En kropp ur paletten med mitten i p (0.17.5, HG), som ett klick i 3D-vyn. */
    function klarForm(p) {
      const m = PL().mall(S.bas);
      andra(() => {
        const v = V.nyKropp(m, Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000, golvVid(p), opt.nyttId(), m.slag === 'pelare' || S.bas === 'pelare' ? `Pelare ${S.volymer.filter(x => Kr.pelare(x)).length + 1}` : nyttNamn());
        v.status = 'ny'; Kr.normalisera(v);
        S.volymer.push(v); S.vald = v.id;
      });
      satVerktyg('valj');
      besked('Kroppen står där. Ändra måtten i smartmenyn (klicka på den), i panelen eller i 3D-vyn.');
    }
    /** Mur eller skiva ur punkterna som ritats (0.17.5, HG). */
    /** Fortsätt rita muren från en ände (0.17.6, HT): punkterna ligger i ritningen och muren byts ut vid Klar. */
    function fortsattMur(k, franStart) {
      const P = Kr.punkter(k);
      if (!P) return;
      S.bas = 'mur'; satVerktyg('linje');
      S.ritar = (franStart ? P.slice().reverse() : P.slice()).map(q => q.slice());
      S.fortsatt = { k: k.id, franStart, n0: P.length, bagar: k.primitiv.bagar || null };
      besked('Fortsätt muren: klicka nästa punkt. Enter avslutar; Esc tar bort senaste punkten.');
      allt();
    }
    function klarLinje(sluten = false) {
      const min = S.bas === 'mur' ? 2 : 3;
      // inga punkter två gånger på samma ställe (dubbelklick)
      S.ritar = S.ritar.filter((p, i, a) => i === 0 || len(sub(p, a[i - 1])) > 0.01);
      if (S.ritar.length < min) { besked(S.bas === 'mur' ? 'Minst två punkter.' : 'Minst tre hörn.'); return; }
      const F = S.fortsatt, gammal = F && S.volymer.find(v => v.id === F.k);
      S.fortsatt = null;
      if (gammal && S.bas === 'mur') {
        const P = F.franStart ? S.ritar.slice().reverse() : S.ritar.slice(), off = F.franStart ? P.length - F.n0 : 0, B = {};
        Object.entries(F.bagar || {}).forEach(([i, r]) => { B[+i + off] = r; });
        andra(() => { if (sluten && P.length >= 3) gammal.primitiv.sluten = true; Kr.satPunkter(gammal, P, B); S.vald = gammal.id; });
        S.ritar = []; satVerktyg('valj');
        besked(`Muren har ${P.length} punkter${sluten ? ' och är sluten' : ''}.`);
        return;
      }
      const pts = S.ritar.slice();
      andra(() => {
        const v = V.nyKropp({ bas: S.bas, pts }, 0, 0, golvVid(tyngd(pts)), opt.nyttId(), S.bas === 'mur' ? 'Mur' : 'Skiva');
        // en mur som ritas tillbaka till startpunkten går runt (0.17.5.1, HJ)
        if (sluten && S.bas === 'mur' && pts.length >= 3) { v.primitiv.sluten = true; V.uppdatera(v); }
        v.status = 'ny'; Kr.normalisera(v);
        S.volymer.push(v); S.vald = v.id;
      });
      S.ritar = []; satVerktyg('valj');
      if (sluten && S.bas === 'mur') besked('Muren är sluten.');
    }
    function franHus(h, roll) {
      // ett hus med en rektangulär innergård blir ett block med gård (0.17.5.1, CQ); andra hus med gård blir ingen kropp
      if ((h.hal || []).some(r => r && r.length >= 3) && !Kr.gardForm(h)) {
        besked('Huset har en innergård som inte går att beskriva som ett block med gård. Rita det som ett block med Innergård i 3D-vyn i stället.');
        return;
      }
      // förenklad efter ögonmått som i 3D-vyn (0.17.6, HX; 0.17.10), aldrig det riktiga fotavtrycket
      const r = opt.kroppAvHus ? opt.kroppAvHus(h) : null;
      if (!r || !r.v) { besked((r && r.fel) || 'Huset gick inte att göra till en kropp.'); return; }
      andra(() => {
        const v = r.v, namn = h.namn || 'Befintlig byggnad';
        v.id = opt.nyttId(); v.namn = h.namn || 'Befintlig byggnad'; v.huvudbyggnad = !!h.huvudbyggnad; Kr.normalisera(v);
        // Ersätt (0.17.0, BP): en kropp i omgivningen, som i 3D-vyn
        if (roll === 'omgivning') v.roll = 'omgivning'; else delete v.roll;
        S.volymer.unshift(v); S.vald = v.id;
        // en vinkelbyggnad är två block som sitter ihop (0.17.10); utan markering syns de som en byggnad
        (r.fler || []).forEach((q, i) => {
          q.id = `${v.id}-${i + 2}`; q.namn = `${namn}, del ${i + 2}`; q.huvudbyggnad = false; Kr.normalisera(q);
          if (v.roll) q.roll = v.roll; else delete q.roll;
          S.volymer.splice(i + 1, 0, q); V.vaxlaLank(v, q);
        });
      });
      besked(roll === 'omgivning' ? 'Ersatt av en enkel kropp efter ögonmått, i omgivningen. Rätta form och tak i 3D-vyn (Skissa); den räknas i analyserna men inte i BYA.'
        : 'Inlagd som befintlig byggnad efter ögonmått. Sidor, läge och höjd är ungefärliga; ändra dem i panelen innan du måttsätter mot den.');
      satVerktyg('valj');
    }

    // ------------------------------------------------------------------
    // Mus och pekare
    // ------------------------------------------------------------------
    let drag = null, mellanslag = false, ramDrag = null;
    const avrundaP = p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
    /** Börjar dra kroppen k (och de länkade) med greppet i punkten grepp. */
    function borjaFlytta(e, k, grepp, sx, sy, kontext) {
      // dockade tillbyggnader följer med (0.16.8)
      const grupp = Kr.medDockade(S.volymer, V.komponent(S.volymer, k));
      drag = { typ: 'flytta', k, grepp, fore: ogonblick(), flyttad: false, grupp, sx, sy, kontext,
        orig: new Map(S.volymer.filter(v => grupp.has(v.id)).map(v => [v.id, JSON.stringify(kopia(v))])) };
      svg.setPointerCapture(e.pointerId);
    }
    /**
     * Det som ligger under markören, för smartmenyn (0.16.6, BN): ett hörn eller en sida i en byggnad (den
     * markerade först), en byggnad, ett träd, ett hus från Lantmäteriet eller en fastighetsgräns.
     */
    function kontextVid(sx, sy) {
      const w = s2w(sx, sy);
      const kroppar = S.volymer.slice().sort((a, b) => ((b.id === S.vald) - (a.id === S.vald)) || ordning[Kr.status(b)] - ordning[Kr.status(a)]);
      for (const v of kroppar) {
        // pelaren (0.17.6, HS): rutans hörn, sidornas mitt och mitten är punkterna, inte omkretsens
        if (Kr.pelare(v)) {
          if (v.id !== S.vald) continue;
          for (const q of Kr.styrpunkter(v)) { const s2 = w2s(q.p); if (Math.hypot(s2[0] - sx, s2[1] - sy) < 9) return { typ: 'horn', k: v.id, i: -1, p: q.p.slice(), styr: q.namn }; }
          continue;
        }
        for (let i = 0; i < v.fotavtryck.length; i++) {
          const q = w2s(v.fotavtryck[i]);
          if (Math.hypot(q[0] - sx, q[1] - sy) < 9) return { typ: 'horn', k: v.id, i, p: v.fotavtryck[i].slice() };
        }
      }
      const kant = narmasteKant(sx, sy, x => x.typ === 'kropp' && !x.pel, 6);
      if (kant) return { typ: 'sida', k: kant.k, i: kant.i, a: kant.a, b: kant.b, t: kant.t, p: add(kant.a, mul(sub(kant.b, kant.a), kant.t)) };
      const v = kroppVid(w);
      if (v) return { typ: 'kropp', k: v.id, p: w };
      if (S.visa.trad || S.seDolda) { const tr = tradVid(sx, sy); if (tr && (!tr.dolt || S.seDolda)) return { typ: 'trad', t: tr, p: [tr.x, tr.y] }; }
      const h = synligaHus().concat(S.seDolda ? doldaHus() : []).find(b => inuti(b.fotavtryck, w[0], w[1]));
      if (h) return { typ: 'hus', h, p: w };
      const g = narmasteKant(sx, sy, x => x.typ === 'gräns', 6);
      if (g) return { typ: 'grans', kant: g, p: w };
      return null;
    }

    // ------------------------------------------------------------------
    // Smartmenyn (0.16.6, BN): ett klick på ett hörn, en sida, en byggnad, ett träd, ett hus eller en gräns
    // visar verktygen för just det, bredvid klicket (som smartmenyn i cad-apa)
    // ------------------------------------------------------------------
    // gemensam med 3D-vyn sedan 0.17.5 (HF, js/smartmeny.js)
    const SM = (typeof Smartmeny !== 'undefined' ? Smartmeny : globalThis.Smartmeny).skapa(yta), smart = SM.el;
    const stangMeny = () => SM.stang();
    function oppnaMeny(kx, sx, sy) {
      S.sistaMeny = [sx, sy];
      const m = kx && menyFor(kx);
      if (!m || !m.lista.length) { stangMeny(); return; }
      SM.oppna(m, sx, sy);
    }
    /** Den stängda enheten (skalet) som kroppen hör till. */
    const skalFor = id => SP().enheter(S.volymer).find(e => e.kroppar.includes(id)) || null;
    const nara = (a, b, tol = 0.002) => len(sub(a, b)) < tol;
    /** Smartmenyns innehåll: { titel, lista: [{ text, fn, av, tryckt, tips }], falt, andrat, not }. */
    /** Gör om pelarraden som pelaren k hör till (0.17.5.1, HI), se Volym3D.pelarrad. */
    function pelarRad(k, ny) {
      if (!k || last(k)) return;
      andra(() => {
        const r = V.pelarrad(S.volymer, k.id, ny, opt.nyttId);
        S.volymer.length = 0; S.volymer.push(...r.volymer);
        S.volymer.forEach(v => { if (v.rad && !v.status) { v.status = k.status || 'ny'; Kr.normalisera(v); } });
        S.vald = r.id;
      });
      stangMeny();
    }
    function menyFor(kx) {
      const k = kx.k ? S.volymer.find(v => v.id === kx.k) : null, ut = { titel: '', lista: [] }, L = ut.lista;
      const lastP = k && gruppLast(k.id), st = k && Kr.status(k);
      if (kx.typ === 'horn' && k && (kx.styr || !Kr.pelare(k))) {
        ut.titel = kx.styr ? `${kx.styr} · ${k.namn || 'Pelare'}` : `Hörn ${kx.i + 1} · ${k.namn || 'Byggnad'}`;
        L.push({ text: 'Flytta härifrån', av: lastP, tips: 'Punkten är baspunkten; klicka sedan målpunkten. Shift låser riktningen; skriv en längd och Enter', fn: () => { startaOp('flytta', k.id, { steg: 'mal', bas: kx.p }); S.markor = kx.p; } });
        L.push({ text: 'Kopiera härifrån', tips: 'Punkten är baspunkten; klicka var kopian ska. Originalet står kvar', fn: () => { startaOp('flytta', k.id, { steg: 'mal', bas: kx.p, kopiera: true }); S.markor = kx.p; } });
        if (kx.styr) return ut;
        L.push({ text: 'Rotera kring hörnet', av: lastP, tips: 'Hörnet är rotationspunkten; klicka sedan referens och mål', fn: () => startaOp('rotera', k.id, { steg: 'ref', c: kx.p }) });
        const e = Kr.pelare(k) ? null : skalFor(k.id);
        if (RED && e && granser.length && (e.status === 'ny' || e.status === 'tillbyggnad')) {
          const hi = e.yttre.findIndex(q => nara(q, kx.p));
          // två mått till gräns från samma hörn (0.17.4): det andra går till närmaste gräns åt ett annat håll
          const fran = hi >= 0 ? SP().matt(S.volymer, granser, { visa: S.visa }).filter(m => m.typ === 'grans' && m.enhet === e.id && !m.dold && nara(m.fran, kx.p)) : [];
          const ref = n => ({ agare: e.agare, enhet: e.id, nyckel: n });
          const nycklar = hi >= 0 ? [`gh|${hi}`, `gh|${hi}|2`] : [];
          const egna = nycklar.filter(n => annotFor(ref(n)).horn != null);
          egna.forEach((n, i) => L.push({ text: egna.length > 1 ? (i ? 'Ta bort det andra måttet till gräns' : 'Ta bort det första måttet till gräns') : 'Ta bort måttet till gräns',
            fn: () => andra(() => SP().satAnnot(S.volymer, ref(n), null)) }));
          const ledig = nycklar.find(n => !egna.includes(n));
          if (hi < 0 || (ledig && fran.length < 2)) L.push({ text: fran.length ? 'Mått till en annan tomtgräns härifrån' : 'Mått till tomtgräns härifrån', av: hi < 0,
            tips: hi < 0 ? 'Hörnet ligger inne i byggnaden' : fran.length ? 'Vinkelrätt mot närmaste gräns åt ett annat håll än det första måttet; dra det till en annan gräns om det behövs' : 'Vinkelrätt mot närmaste gräns; dra måttet till en annan gräns om det behövs',
            fn: () => { andra(() => SP().satAnnot(S.volymer, ref(ledig), { horn: hi })); visaSkalet(e); } });
          else if (!egna.length) L.push({ text: 'Mått till tomtgräns härifrån', av: true, tips: 'Hörnet har redan två mått till gräns' });
        }
        return ut;
      }
      if (kx.typ === 'sida' && k && !Kr.pelare(k) && !(k.primitiv && k.primitiv.typ === 'mur')) {
        const n = k.fotavtryck.length;
        ut.titel = `Sida ${kx.i + 1}–${(kx.i + 1) % n + 1} · ${k.namn || 'Byggnad'}`;
        // pulpettaket: välj högsidan genom att klicka på den (0.17.0)
        if (k.takform === 'pulpet' && !last(k)) {
          const A = k.fotavtryck[kx.i], B = k.fotavtryck[(kx.i + 1) % n];
          const vk = ((Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI) % 360 + 360) % 360;
          const val = Kr.nockVal(k).find(o => { const d = ((o.vinkel - vk) % 360 + 360) % 360; return Math.min(d, 360 - d) < 0.5; });
          if (val) L.push({ text: 'Högsidan här', tryckt: val.vald, tips: 'Pulpettaket blir högt på den här sidan', fn: () => { if (!val.vald) andra(() => Kr.satNock(k, val.vinkel)); } });
        }
        const e = skalFor(k.id);
        if (e && st !== 'rivs') {
          const mitt = mul(add(kx.a, kx.b), 0.5), sd = Kr.sidor(e.yttre).find(x => Math.abs(dot(sub(mitt, x.a), x.n)) < 0.003 && dot(sub(mitt, x.a), x.u) > -0.003 && dot(sub(mitt, x.a), x.u) < x.l + 0.003);
          if (sd) {
            const m = SP().matt(S.volymer, granser, { visa: Object.assign({}, S.visa, { ytter: true }) }).find(x => x.typ === 'sida' && x.enhet === e.id && nara(x.fran, sd.a) && nara(x.till, sd.b));
            const ref = m ? { agare: m.agare, enhet: m.enhet, nyckel: m.nyckel } : { agare: e.agare, enhet: e.id, nyckel: `ys|${sd.i}` };
            if (m && m.egen) L.push({ text: 'Ta bort yttermåttet', fn: () => andra(() => SP().satAnnot(S.volymer, ref, null)) });
            else if (m && !m.dold) L.push({ text: 'Dölj yttermåttet', fn: () => andra(() => SP().satAnnot(S.volymer, ref, Object.assign({}, annotFor(ref), { dold: true }))) });
            else if (m && m.dold) L.push({ text: 'Visa yttermåttet', fn: () => andra(() => { const a = Object.assign({}, annotFor(ref)); delete a.dold; SP().satAnnot(S.volymer, ref, Object.keys(a).length ? a : null); }) });
            else L.push({ text: 'Yttermått på sidan', fn: () => { andra(() => SP().satAnnot(S.volymer, ref, { sida: sd.i })); visaSkalet(e); } });
          }
        }
        L.push({ text: 'Rotera, sidan som referens', av: lastP, tips: 'Klicka rotationspunkten och sedan mållinjen', fn: () => startaOp('rotera', k.id, { steg: 'centrum', forRef: { a: Math.atan2(kx.b[1] - kx.a[1], kx.b[0] - kx.a[0]), linje: true } }) });
        L.push({ text: 'Vrid mot linje', av: lastP, tips: 'Vrider byggnaden så att sidan blir parallell med en linje du klickar på', fn: () => { satVerktyg('vridmot'); S.vm = { k: k.id, u: norm(sub(kx.b, kx.a)), p: kx.p }; S.vald = k.id; allt(); } });
        // flera entréer (0.16.8, FE): Entré här lägger till en
        if (RED && st !== 'rivs' && !Kr.ejByggnad(k)) L.push({ text: k.entre ? 'Ny entré här' : 'Entré här', fn: () => andra(() => { k.entre = Kr.entreer(k).concat([nyEntre(kx.i, kx.t)]); }) });
        L.push({ text: 'Ritriktning efter sidan', fn: () => satRiktning(kx.a, kx.b, 'fasaden') });
        return ut;
      }
      // muren (0.17.6, HT): öppna där man klickar, fortsätt från en ände, ny punkt, båge; ingen entré
      if (k && k.primitiv && k.primitiv.typ === 'mur' && Kr.punkter(k) && (kx.typ === 'kropp' || kx.typ === 'sida')) {
        const p = k.primitiv, P = Kr.punkter(k), n = P.length, seg = kx.p ? Kr.murSegment(k, kx.p, Math.max(1, px(14))) : null, B = p.bagar || {};
        ut.titel = `${k.namn || 'Mur'} · mur${seg != null ? ` · sträcka ${seg + 1}` : ''}`;
        if (!p.sluten && kx.pt != null && (kx.pt === 0 || kx.pt === n - 1)) L.push({ text: 'Fortsätt rita muren', av: lastP, tips: 'Fortsätt från den här änden; Enter avslutar', fn: () => fortsattMur(k, kx.pt === 0) });
        if (p.sluten) L.push({ text: seg != null ? 'Öppna muren här' : 'Öppna muren', av: lastP, tips: seg != null ? 'Sträckan du klickade på tas bort, så att muren får två ändar där' : 'Muren får två ändar mellan sista och första punkten', fn: () => andra(() => Kr.oppnaMur(k, seg != null ? seg : n - 1)) });
        else if (n >= 3) L.push({ text: 'Slut muren', av: lastP, tips: 'Muren går runt, från sista punkten tillbaka till den första', fn: () => andra(() => { p.sluten = true; V.uppdatera(k); }) });
        if (seg != null) {
          L.push({ text: 'Ny punkt här', av: lastP, tips: 'En punkt mitt på sträckan, att dra i', fn: () => andra(() => Kr.murNyPunkt(k, seg)) });
          const a = P[seg], b = P[(seg + 1) % n], c = Math.hypot(b[0] - a[0], b[1] - a[1]);
          L.push({ text: B[seg] ? 'Rak sträcka' : 'Båge', av: lastP, tips: B[seg] ? 'Sträckan blir rak igen' : 'Sträckan blir en cirkelbåge; skriv radien i fältet', fn: () => { andra(() => Kr.murBage(k, seg, B[seg] ? null : Math.max(1, c * 0.75))); if (!B[seg]) setTimeout(() => oppnaMeny(kx, S.sistaMeny[0], S.sistaMeny[1]), 0); } });
          if (B[seg]) {
            ut.falt = `<div class="pv-sm-falt"><label>Radie, m <input data-mb="radie" data-fokus inputmode="decimal" value="${decimal(Math.abs(B[seg]))}" style="width: 70px"></label><label><input type="checkbox" data-mb="ut"${B[seg] < 0 ? ' checked' : ''}> Åt andra hållet</label></div>`;
            ut.andrat = el => {
              if (lastP) return;
              if (el.dataset.mb === 'ut') { andra(() => Kr.murBage(k, seg, -B[seg])); return; }
              const x = tal(el.value);
              if (!(x > 0)) { besked('Skriv en radie större än noll.'); return; }
              if (x < c / 2) besked(`Radien blir minst halva sträckan, ${fmt(c / 2, 2)} m.`);
              andra(() => Kr.murBage(k, seg, x * Math.sign(B[seg])));
            };
          }
        }
        L.push({ text: 'Flytta', av: lastP, tips: 'Baspunkt och målpunkt (M)', fn: () => startaOp('flytta', k.id) });
        L.push({ text: 'Rotera', av: lastP, tips: 'Rotationspunkt, referens och mål (O)', fn: () => startaOp('rotera', k.id) });
        L.push({ text: 'Kopiera', fn: () => kopieraKropp(k) });
        L.push({ text: 'Lås placering', tryckt: !!k.last, tips: 'Muren går inte att flytta, vrida eller ändra', fn: () => andra(() => { if (k.last) delete k.last; else k.last = true; }) });
        L.push({ text: 'Ta bort', av: last(k), fn: () => taBort() });
        ut.not = 'Klicka på en sträcka för att öppna muren där, lägga till en punkt eller göra en båge. Klicka på en ände för att fortsätta rita.';
        return ut;
      }
      // pelaren (0.17.5.1, HI): formen, måtten och raden i menyn, som panelen i 3D-vyn
      if (k && Kr.pelare(k) && (kx.typ === 'kropp' || kx.typ === 'sida' || kx.typ === 'horn')) {
        const pr = k.primitiv || {}, r = k.rad, fyrk = pr.typ === 'block', av = last(k) || !!k.lastForm;
        ut.titel = `${k.namn || 'Pelare'} · pelare${r ? ` i en rad (${r.ny} × ${r.nx})` : ''}`;
        ut.falt = `<div class="pv-sm-falt"><label>Form <select data-pf="form"${av ? ' disabled' : ''}><option value="rund"${fyrk ? '' : ' selected'}>Rund</option><option value="fyrkant"${fyrk ? ' selected' : ''}>Rektangulär</option></select></label>`
          + (fyrk ? `<label>Bredd, m <input data-pf="b" inputmode="decimal" value="${decimal(pr.b)}"></label><label>Djup, m <input data-pf="d" inputmode="decimal" value="${decimal(pr.d)}"></label>` : `<label>Diameter, m <input data-pf="b" inputmode="decimal" value="${decimal(pr.b)}"></label>`)
          + `<label>Höjd, m <input data-pf="h" inputmode="decimal" value="${decimal(k.takfot)}"></label></div>`
          + `<div class="pv-sm-falt"><label title="Antal pelare längs bredden">Kolumner <input data-pr="nx" inputmode="numeric" value="${r ? r.nx : 1}" style="width: 44px"></label><label>c/c, m <input data-pr="ax" inputmode="decimal" value="${decimal(r ? r.ax : 3)}"></label>`
          + `<label title="Antal pelare längs djupet">Rader <input data-pr="ny" inputmode="numeric" value="${r ? r.ny : 1}" style="width: 44px"></label><label>c/c, m <input data-pr="ay" inputmode="decimal" value="${decimal(r ? r.ay : 3)}"></label></div>`;
        ut.andrat = el => {
          if (av) return;
          if (el.dataset.pf === 'form') { andra(() => { if (el.value === 'fyrkant' && pr.typ === 'cylinder') { pr.typ = 'block'; pr.d = pr.b; delete pr.n; } else if (el.value === 'rund' && pr.typ === 'block') { pr.typ = 'cylinder'; pr.b = Math.max(pr.b, pr.d || pr.b); delete pr.d; pr.n = 0; } V.uppdatera(k); V.likaPelare(S.volymer, k); }); oppnaMeny({ typ: 'kropp', k: k.id }, S.sistaMeny ? S.sistaMeny[0] : 200, S.sistaMeny ? S.sistaMeny[1] : 200); return; }
          const x = tal(el.value);
          if (!(x > 0)) return;
          if (el.dataset.pf) { andra(() => { if (el.dataset.pf === 'h') k.takfot = x; else pr[el.dataset.pf] = x; V.uppdatera(k); V.likaPelare(S.volymer, k); }); return; }
          if (el.dataset.pr) pelarRad(k, { [el.dataset.pr]: x });
        };
        L.push({ text: 'Flytta', av: lastP, tips: 'Baspunkt och målpunkt (M); mitten är pelarens fästpunkt', fn: () => startaOp('flytta', k.id, { steg: 'mal', bas: [pr.x, pr.y] }) });
        L.push({ text: 'Rotera', av: lastP, tips: 'Rotationspunkt, referens och mål (O)', fn: () => startaOp('rotera', k.id) });
        if (r) L.push({ text: 'Dölj pelaren', av: lastP || r.nx * r.ny - (r.dolda || []).length < 2, tips: 'Pelaren tas bort ur raden men kan visas igen', fn: () => pelarRad(k, { dolda: (r.dolda || []).concat(`${r.i},${r.j}`) }) });
        if (r && (r.dolda || []).length) L.push({ text: 'Visa alla pelare', fn: () => pelarRad(k, { dolda: [] }) });
        L.push({ text: 'Kopiera', fn: () => kopieraKropp(k) });
        L.push({ text: 'Lås placering', tryckt: !!k.last, tips: 'Pelaren går inte att flytta, vrida eller ändra', fn: () => andra(() => { if (k.last) delete k.last; else k.last = true; }) });
        L.push({ text: 'Ta bort', av: last(k), fn: () => taBort() });
        ut.not = 'Mitten är pelarens fästpunkt. Kolumner går längs pelarens bredd, rader längs djupet. En dold pelare syns streckad när raden är vald; klicka på den för att visa den.';
        return ut;
      }
      if (kx.typ === 'kropp' && k) {
        ut.titel = `${k.namn || 'Byggnad'} · ${Kr.STATUS[st]}`;
        // runda kroppar och pelare (0.17.5, HG): diametern och höjden direkt i menyn, som handtagen i 3D-vyn
        const pr = k.primitiv || {};
        if (V.nyStil(pr) && (pr.typ === 'cylinder' || pr.typ === 'sfar') && !last(k) && !k.lastForm) {
          ut.falt = `<div class="pv-sm-falt"><label>Diameter, m <input data-kf="b" inputmode="decimal" value="${decimal(pr.b)}"></label><label>${pr.typ === 'sfar' ? 'Synlig höjd' : 'Höjd'}, m <input data-kf="h" inputmode="decimal" value="${decimal(k.takfot)}"></label></div>`;
          ut.andrat = el => {
            const x = tal(el.value);
            if (!(x > 0)) return;
            andra(() => { if (el.dataset.kf === 'b') { pr.b = x; if (pr.typ === 'sfar') k.takfot = Math.min(k.takfot, x); } else k.takfot = pr.typ === 'sfar' ? Math.min(pr.b, x) : x; V.uppdatera(k); });
          };
        }
        L.push({ text: 'Flytta', av: lastP, tips: 'Baspunkt och målpunkt (M)', fn: () => startaOp('flytta', k.id) });
        L.push({ text: 'Rotera', av: lastP, tips: 'Rotationspunkt, referens och mål (O)', fn: () => startaOp('rotera', k.id) });
        // nocken (0.17.6): samma i 3D-vyn
        const takNu = V.nyStil(pr) ? pr.tak : k.takform;
        if (takNu && !['platt', 'pyramid', 'kon', 'kupol'].includes(takNu) && !['mur', 'yta', 'sfar', 'cylinder'].includes(pr.typ) && !pr.gard) {
          L.push({ text: 'Vrid nocken 90°', av: last(k) || !!k.lastForm, tips: 'Nocken går åt andra hållet; fotavtrycket står kvar', fn: () => { let t = null; andra(() => { t = Kr.vridNock(k); }); if (t) besked(t); } });
          if (takNu === 'pulpet' && V.nyStil(pr)) L.push({ text: 'Vänd pulpettaket', av: last(k) || !!k.lastForm, tips: 'Högsidan byter sida', fn: () => { let t = null; andra(() => { t = Kr.vridNock(k, true); }); if (t) besked(t); } });
        }
        L.push({ text: 'Kopiera', fn: () => kopieraKropp(k) });
        L.push({ text: 'Lås form', tryckt: !!k.lastForm, av: !!k.last, tips: 'Storleken och formen ligger fast; ett hörn flyttar hela byggnaden', fn: () => andra(() => { if (k.lastForm) delete k.lastForm; else k.lastForm = true; }) });
        L.push({ text: 'Lås placering', tryckt: !!k.last, tips: 'Byggnaden går inte att flytta, vrida eller ändra', fn: () => andra(() => { if (k.last) delete k.last; else k.last = true; }) });
        L.push({ text: 'Ta bort', av: last(k), fn: () => taBort() });
        if (last(k)) ut.not = 'Placeringen är låst.';
        else if (lastForm(k)) ut.not = 'Formen är låst: ett hörn flyttar hela byggnaden.';
        return ut;
      }
      if (kx.typ === 'entre' && k && Kr.entreer(k)[kx.i || 0]) {
        const nr = kx.i || 0, en = () => Kr.entreer(k)[nr], pm = Kr.entrePil(en());
        ut.titel = `Entré${Kr.entreer(k).length > 1 ? ' ' + (nr + 1) : ''} · ${k.namn || 'Byggnad'}`;
        // namnet, och pilens form och avstånd från fasaden i mm på papperet (0.16.8, FE)
        ut.falt = `<div class="pv-sm-falt"><label>Namn <input data-en="namn" value="${esc(en().namn || '')}" placeholder="Huvudentré" maxlength="40" style="width: 130px"></label></div>`
          + `<div class="pv-sm-falt"><label>Längd, mm <input data-en="l" inputmode="decimal" value="${decimal(pm.l, 1)}"></label><label>Bredd, mm <input data-en="b" inputmode="decimal" value="${decimal(pm.b, 1)}"></label><label title="Pilens avstånd från fasaden, mm på papperet">Avstånd, mm <input data-en="d" inputmode="decimal" value="${decimal(pm.d, 1)}"></label></div>`;
        ut.andrat = el => {
          const f = el.dataset.en, e0 = en();
          if (!f || !e0) return;
          if (f === 'namn') {
            const v = el.value.trim();
            if (v === (e0.namn || '')) return;
            andra(() => { const e1 = Kr.entreer(k)[nr]; if (v) e1.namn = v.slice(0, 40); else delete e1.namn; });
            return;
          }
          const x = tal(el.value);
          if (!isFinite(x) || x < (f === 'd' ? 0 : 0.5) || x > 30) return;
          andra(() => { Kr.entreer(k)[nr][f] = x; Kr.normalisera(k); S.entreForm = entreForm(Kr.entreer(k)[nr]); });
        };
        if (Kr.entreer(k).length > 1 || pm.l !== Kr.ENTRE_PIL.l || pm.b !== Kr.ENTRE_PIL.b || pm.d !== Kr.ENTRE_PIL.d) L.push({ text: 'Standardform', tips: `Längd ${decimal(Kr.ENTRE_PIL.l, 1)}, bredd ${decimal(Kr.ENTRE_PIL.b, 1)} och ${decimal(Kr.ENTRE_PIL.d, 1)} mm från fasaden`, fn: () => andra(() => { const e1 = Kr.entreer(k)[nr]; delete e1.l; delete e1.b; delete e1.d; S.entreForm = null; }) });
        L.push({ text: 'Ta bort entrén', fn: () => andra(() => { const ee = Kr.entreer(k).filter((_, i) => i !== nr); k.entre = ee.length ? ee : null; S.entreVald = null; }) });
        ut.not = 'Dra pilen längs fasaden för att flytta entrén. Fler entréer: klicka på en fasad med Entré (E). Måtten gäller på papperet.';
        return ut;
      }
      if (kx.typ === 'trad' && opt.tradAndrat) {
        const t = kx.t;
        ut.titel = (t.ny ? 'Eget träd' : 'Träd ur laserdatan') + (t.dolt ? ' (dolt)' : '');
        // arten går att välja också i planen (0.16.8, FA)
        const art = [['lov', 'Lövträd'], ['bjork', 'Björk'], ['gran', 'Gran'], ['tall', 'Tall']].map(([v, n]) => `<option value="${v}"${t.art === v ? ' selected' : ''}>${n}</option>`).join('');
        ut.falt = `<div class="pv-sm-falt"><label>Höjd, m <input data-tf="hojd" inputmode="decimal" value="${decimal(t.hojd, 1)}"></label><label>Krona, m <input data-tf="krona" inputmode="decimal" value="${decimal(t.krona, 1)}"></label><label>Art <select data-tf="art">${t.art ? '' : '<option value="" selected>Ur formen</option>'}${art}</select></label></div>`;
        ut.andrat = el => {
          if (el.dataset.tf === 'art') { if (el.value) tradAndra({ typ: 'andra', t, e: { art: el.value } }, 'Trädet är ändrat.'); return; }
          const x = tal(el.value);
          if (!(x > 0) || !el.dataset.tf) return;
          tradAndra({ typ: 'andra', t, e: { [el.dataset.tf]: x } }, 'Trädet är ändrat.');
        };
        L.push({ text: t.dolt ? 'Visa trädet' : 'Dölj trädet', fn: () => tradAndra({ typ: t.dolt ? 'visa' : 'dolj', t }, t.dolt ? 'Trädet visas igen.' : 'Trädet är dolt. Se dolda visar det utgrått.') });
        // tillbaka till laserdatans läge, form och art (0.16.8, FA)
        if ((!t.ny && t.andrat) || (t.ny && t.fran)) L.push({ text: 'Ur laserdatan', tips: t.ny ? 'Det egna trädet tas bort och trädet ur laserdatan visas där det stod' : 'Höjd, krona och art som i laserdatan', fn: () => tradAndra({ typ: 'aterstall', t }, 'Trädet är som i laserdatan.') });
        if (t.ny) L.push({ text: 'Ta bort trädet', fn: () => tradAndra({ typ: 'bort', t }, 'Trädet är borttaget.') });
        ut.not = 'Höjd och krona gäller också i 3D-vyn och skuggorna.';
        return ut;
      }
      if (kx.typ === 'hus') {
        const h = kx.h;
        ut.titel = (h.namn || 'Befintlig byggnad') + (h.dolt ? ' (dolt)' : '');
        if (!h.dolt) L.push({ text: 'Ersätt i omgivningen', tips: 'Blir en förenklad kropp i omgivningen, som Ersätt i 3D-vyn: räknas i skuggor och sol, men inte i BYA eller måtten', fn: () => franHus(h, 'omgivning') });
        if (!h.dolt) L.push({ text: 'Ersätt som befintlig i projektet', tips: 'Samma förenklade kropp, men en befintlig byggnad i projektet: räknas i BYA och får mått' + (RED ? ' och hörn på situationsplanen' : ''), fn: () => franHus(h) });
        if (opt.husAndrat && h.id != null) L.push({ text: h.dolt ? 'Visa huset' : 'Dölj huset', tips: 'Som Dölj huset i 3D-vyn: borta ur skuggorna och filerna', fn: () => {
          const pa = !h.dolt;
          if (opt.husAndrat({ typ: pa ? 'dolj' : 'visa', id: String(h.id) }) === false) return;
          h.dolt = pa; allt();
          besked(pa ? 'Huset är dolt. Se dolda visar det utgrått.' : 'Huset visas igen.');
        } });
        return ut;
      }
      if (kx.typ === 'grans') {
        ut.titel = 'Fastighetsgräns';
        L.push({ text: 'Ritriktning efter gränsen', fn: () => satRiktning(kx.kant.a, kx.kant.b, 'gränsen') });
        return ut;
      }
      if (kx.typ === 'etikett') {
        const g = kx.g, a = annotFor(g);
        ut.titel = 'Text';
        L.push({ text: 'Välj vart ledaren pekar', tips: 'Klicka sedan på punkten', fn: () => { S.pilVal = g; besked('Klicka där ledaren ska peka.'); $('.planvy-prompt').textContent = 'Klicka där ledaren ska peka. Esc avbryter.'; } });
        if (a.pil) L.push({ text: 'Ledaren till mitten', fn: () => andra(() => { const b = Object.assign({}, a); delete b.pil; SP().satAnnot(S.volymer, g, Object.keys(b).length ? b : null); }) });
        if (a.t || a.pil) L.push({ text: 'Tillbaka till sin plats', fn: () => andra(() => SP().satAnnot(S.volymer, g, null)) });
        ut.not = 'Dra i texten för att flytta den. Utanför byggnaden får den en ledare.';
        return ut;
      }
      if (kx.typ === 'nr') {
        const h = kx.h;
        ut.titel = `Hörn nummer ${h.nr}`;
        if (h.d) L.push({ text: 'Tillbaka till hörnet', fn: () => andra(() => SP().satAnnot(S.volymer, h, null)) });
        ut.not = 'Dra i numret för att flytta det.';
        return ut;
      }
      return null;
    }
    /** En byggnad av flera kroppar visar sina mått som en helhet när den inte är markerad. */
    function visaSkalet(e) { if (e.kroppar.length > 1) { S.vald = null; allt(); besked('Måttet syns på byggnaden när ingen av kropparna är markerad.'); } }
    function satRiktning(a, b, vad) {
      let v = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
      while (v > 45) v -= 90;
      while (v <= -45) v += 90;
      S.riktning = Math.round(v * 1e4) / 1e4;
      besked(`Ritriktning ${fmt(S.riktning, 2)}° efter ${vad}.`);
      rita();
    }
    function tradAndra(arg, text) {
      const ny = opt.tradAndrat(arg);
      if (Array.isArray(ny)) S.trad = ny;
      byggUnderlag(); rita();
      if (text) besked(text);
    }
    const evPunkt = e => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const borjaPan = (e, sx, sy) => { drag = { typ: 'pan', sx, sy, cx: S.vy.cx, cy: S.vy.cy, flyttad: false }; svg.setPointerCapture(e.pointerId); };
    svg.addEventListener('pointerdown', e => {
      dolj(); stangMeny();
      const [sx, sy] = evPunkt(e);
      if (e.button === 1 || e.button === 2 || (e.button === 0 && mellanslag)) { e.preventDefault(); borjaPan(e, sx, sy); return; }
      if (e.button !== 0) return;
      const t = e.target, w = s2w(sx, sy);
      // flytta ritningens ram (0.16.4, DF): dra i kanten
      if (t.dataset && t.dataset.ramgrepp) {
        e.preventDefault();
        ramDrag = { sx, sy, c0: ramMitt().slice() };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      // vart en etiketts ledare pekar (0.16.6, BN): nästa klick
      if (S.pilVal) {
        const g = S.pilVal, p = plocka(sx, sy, null), a = Object.assign({}, annotFor(g));
        S.pilVal = null;
        andra(() => {
          a.pil = avrundaP(sub(p, g.bas));
          if (!a.t) a.t = avrundaP(sub(g.text || g.bas, g.bas));
          SP().satAnnot(S.volymer, g, a);
        });
        besked('Ledaren pekar dit. Dra i pilen för att flytta den igen.');
        prompt();
        return;
      }
      if (t.dataset && (t.dataset.ledare != null || t.dataset.ledarpil != null) && (S.verktyg === 'valj' || S.verktyg === 'ledare') && !S.ritar.length) {
        e.preventDefault();
        const i = +(t.dataset.ledare != null ? t.dataset.ledare : t.dataset.ledarpil), l = S.ledare[i];
        ledarDrag = { i, del: t.dataset.ledare != null ? 1 : 0, pts: l.pts.map(q => q.slice()), sx, sy, flyttad: false, ruta: t.getBoundingClientRect() };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      // etiketterna och hörnens nummer (0.16.6, BN och BQ). En text inne i en byggnad som inte är markerad tar
      // byggnaden, så att den fortfarande går att klicka på och dra i mitten.
      if (S.verktyg === 'valj' && t.dataset && (t.dataset.etikett != null || t.dataset.etikettpil != null)) {
        const gi = +(t.dataset.etikett != null ? t.dataset.etikett : t.dataset.etikettpil), g = senasteEtiketter[gi];
        const egenMarkerad = g && S.vald != null && g.enhet.split('+').includes(S.vald);
        if (g && (g.pil || egenMarkerad || t.dataset.etikettpil != null)) {
          e.preventDefault();
          etDrag = { gi, g, del: t.dataset.etikett != null ? 'text' : 'pil', start: w, sx, sy, flyttad: false, fore: ogonblick(), text0: (g.text || g.bas).slice(), pil0: (g.pil || g.bas).slice() };
          svg.setPointerCapture(e.pointerId);
          return;
        }
      }
      if (S.verktyg === 'valj' && t.dataset && t.dataset.nr != null) {
        const i = +t.dataset.nr, h = senasteNr[i];
        if (h) {
          e.preventDefault();
          nrDrag = { i, h, start: w, sx, sy, flyttad: false, fore: ogonblick(), d0: (h.d || [0, 0]).slice() };
          svg.setPointerCapture(e.pointerId);
          return;
        }
      }
      if (t.dataset && t.dataset.matt != null) {
        e.preventDefault();
        const i = +t.dataset.matt, m = senasteMatt[i];
        // greppet: var på måttet man tog tag (linjen eller siffran), så att det inte hoppar (0.16.7, EX)
        const off0 = m && m.typ !== 'grans' && m.typ !== 'radie' ? SP().mattAvst(m, MM()) : null;
        const grepp = off0 != null ? dot(sub(w, m.fran), m.n) - off0 : 0;
        mattDrag = { i, sx, sy, off: off0, grepp, flyttad: false, ruta: (t.classList.contains('pv-matthit') ? svg.querySelector(`.pv-mattext[data-matt="${i}"]`) || t : t).getBoundingClientRect(), kan: !!m, forslag: null, snapp: null };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      // entrépilen (0.16.7): markera och dra den längs fasaden; ett klick ger namnet och Ta bort i smartmenyn
      if (S.verktyg === 'valj' && t.dataset && t.dataset.entre != null) {
        const k = S.volymer.find(v => String(v.id) === t.dataset.entre), nr = +(t.dataset.entrenr || 0);
        if (k && Kr.entreer(k)[nr]) {
          e.preventDefault();
          S.entreVald = k.id; S.entreNr = nr; S.vald = k.id;
          entreDrag = { k: k.id, i: nr, fore: ogonblick(), sx, sy, flyttad: false };
          svg.setPointerCapture(e.pointerId); allt();
          return;
        }
      }
      S.entreVald = null;
      // en dold pelare i raden visas igen (0.17.5.1)
      if (S.verktyg === 'valj' && t.dataset && t.dataset.dold != null && vald()) { e.preventDefault(); pelarRad(vald(), { dolda: (vald().rad.dolda || []).filter(x => x !== t.dataset.dold) }); return; }
      if (S.verktyg === 'flytta' || S.verktyg === 'rotera') { klickOp(sx, sy); return; }
      if (S.verktyg === 'valj') {
        const k = vald();
        // ett hörn på den markerade: dra hörnet (låst form: hela byggnaden), klick ger smartmenyn
        if (t.dataset && t.dataset.ppt != null && k && Kr.punkter(k)) {
          drag = { typ: 'ppt', i: +t.dataset.ppt, k: k.id, fore: ogonblick(), sx, sy, flyttad: false, sluta: false };
          svg.setPointerCapture(e.pointerId); return;
        }
        // pelarens kontrollpunkter (0.17.6, HS): dra från punkten, klick ger menyn med Flytta och Kopiera härifrån
        if (t.dataset && t.dataset.styr != null && k && Kr.pelare(k)) {
          const q = Kr.styrpunkter(k)[+t.dataset.styr];
          if (q) { const kx = { typ: 'horn', k: k.id, i: -1, p: q.p.slice(), styr: q.namn }; if (gruppLast(k.id)) { drag = { typ: 'klick', kontext: kx, sx, sy }; svg.setPointerCapture(e.pointerId); return; } borjaFlytta(e, k.id, q.p.slice(), sx, sy, kx); return; }
        }
        if (t.dataset && t.dataset.grepp != null && k) {
          const i = +t.dataset.grepp, kx = { typ: 'horn', k: k.id, i, p: k.fotavtryck[i].slice() };
          if (lastForm(k)) { borjaFlytta(e, k.id, kx.p, sx, sy, kx); return; }
          drag = { typ: 'grepp', i, k: k.id, fore: ogonblick(), orig: k.fotavtryck.map(q => q.slice()), sx, sy, flyttad: false, kontext: kx };
          svg.setPointerCapture(e.pointerId); return;
        }
        const kx = kontextVid(sx, sy);
        if (kx && kx.k) {
          S.vald = kx.k;
          if (gruppLast(kx.k)) { drag = { typ: 'klick', kontext: kx, sx, sy }; svg.setPointerCapture(e.pointerId); allt(); return; }
          // greppet: ett hörn inom 12 px, annars punkten
          const traff = S.volymer.find(v => v.id === kx.k);
          let grepp = kx.typ === 'horn' ? kx.p : w;
          if (kx.typ !== 'horn') for (const q of traff.fotavtryck) { const s2 = w2s(q); if (Math.hypot(s2[0] - sx, s2[1] - sy) < 12) { grepp = q.slice(); break; } }
          // pelaren dras i mitten, som är dess fästpunkt (0.17.5.1, HI)
          if (Kr.pelare(traff) && traff.primitiv) grepp = [traff.primitiv.x, traff.primitiv.y];
          borjaFlytta(e, kx.k, grepp, sx, sy, kx);
          allt(); return;
        }
        // ett träd går att dra till ett nytt läge (0.16.7, EZ); ett klick utan att dra ger smartmenyn
        if (kx && kx.typ === 'trad' && opt.tradAndrat && !kx.t.dolt) { drag = { typ: 'trad', kontext: kx, t: kx.t, sx, sy, flyttad: false, p: null }; svg.setPointerCapture(e.pointerId); return; }
        if (kx) { drag = { typ: 'klick', kontext: kx, sx, sy }; svg.setPointerCapture(e.pointerId); return; }
        S.vald = null; borjaPan(e, sx, sy); allt(); return;
      }
      if (S.verktyg === 'rekt') {
        const p = plocka(sx, sy, null);
        if (!S.ritar.length) { S.ritar = [p]; rita(); prompt(); }
        else { const [ax, ay] = axlar(), d = sub(p, S.ritar[0]); klarRekt(S.ritar[0], ax, ay, dot(d, ax), dot(d, ay)); }
        return;
      }
      if (S.verktyg === 'poly') {
        if (S.ritar.length >= 3) { const s0 = w2s(S.ritar[0]); if (Math.hypot(s0[0] - sx, s0[1] - sy) < 11) { klarPoly(); return; } }
        S.ritar.push(plocka(sx, sy, S.ritar[S.ritar.length - 1])); rita(); prompt(); return;
      }
      if (S.verktyg === 'form') { klarForm(plocka(sx, sy, null)); return; }
      if (S.verktyg === 'linje') {
        if (S.ritar.length >= 3) { const s0 = w2s(S.ritar[0]); if (Math.hypot(s0[0] - sx, s0[1] - sy) < 11) { klarLinje(S.bas === 'mur'); return; } }
        // ett klick till på den senaste punkten (dubbelklick) avslutar muren öppen där (0.17.7, IE)
        if (S.ritar.length >= 2) { const sn = w2s(S.ritar[S.ritar.length - 1]); if (Math.hypot(sn[0] - sx, sn[1] - sy) < 6) { klarLinje(); return; } }
        S.ritar.push(plocka(sx, sy, S.ritar[S.ritar.length - 1])); rita(); prompt(); return;
      }
      if (S.verktyg === 'riktn') {
        const k2 = narmasteKant(sx, sy, () => true);
        if (!k2) { besked('Klicka närmare en linje.'); return; }
        const d = sub(k2.b, k2.a);
        let a = Math.atan2(d[1], d[0]) / RAD;
        while (a > 45) a -= 90;
        while (a <= -45) a += 90;
        S.riktning = Math.round(a * 1e4) / 1e4;
        besked(`${S.orthoVal ? 'Ortho följer' : 'Ritriktning'} ${fmt(S.riktning, 2)}° efter ${k2.typ === 'gräns' ? 'gränsen' : k2.typ === 'kropp' ? 'fasaden' : 'huset'}.`);
        S.orthoVal = false;
        satVerktyg('valj'); return;
      }
      if (S.verktyg === 'entre') {
        const k2 = narmasteKant(sx, sy, x => x.typ === 'kropp' && !Kr.ejByggnad(S.volymer.find(v => v.id === x.k)), 16);
        if (!k2) { besked('Klicka på en fasad.'); return; }
        // varje klick lägger till en entré (0.16.8, FE); en som finns flyttas med Välj
        andra(() => { const v = S.volymer.find(x => x.id === k2.k); v.entre = Kr.entreer(v).concat([nyEntre(k2.i, k2.t)]); S.vald = v.id; S.entreVald = v.id; S.entreNr = v.entre.length - 1; });
        return;
      }
      if (S.verktyg === 'vridmot') {
        if (!S.vm) {
          const k2 = narmasteKant(sx, sy, x => x.typ === 'kropp', 16);
          if (!k2) { besked('Klicka på en sida i en byggnad.'); return; }
          if (gruppLast(k2.k)) { besked('Byggnaden har låst placering.'); return; }
          S.vm = { k: k2.k, u: norm(sub(k2.b, k2.a)), p: add(k2.a, mul(sub(k2.b, k2.a), k2.t)) };
          S.vald = k2.k; S.hovKant = null; allt(); return;
        }
        const k2 = narmasteKant(sx, sy, vridmotLinje());
        if (!k2) { besked(utanLm([S.vm.k]) ? 'Klicka på en annan kropp. Omgivningen riktas inte mot Lantmäteriets hus och gränser.' : 'Klicka närmare en linje.'); return; }
        const ref = norm(sub(k2.b, k2.a));
        let d = (Math.atan2(ref[1], ref[0]) - Math.atan2(S.vm.u[1], S.vm.u[0])) / RAD;
        while (d > 90) d -= 180;
        while (d <= -90) d += 180;
        const vm = S.vm;
        S.vm = null;
        if (Math.abs(d) > 1e-6) andra(() => Kr.vrid(S.volymer, vm.k, d, vm.p));
        besked(`Vriden ${fmt(d, 2)}° så att sidan följer ${k2.typ === 'gräns' ? 'gränsen' : k2.typ === 'kropp' ? 'fasaden' : 'huset'}.`);
        satVerktyg('valj'); return;
      }
      if (S.verktyg === 'ledare') {
        const p = plocka(sx, sy, S.ritar[0] || null);
        if (!S.ritar.length) { S.ritar = [p]; rita(); prompt(); return; }
        const pts = [S.ritar[0], p], sp = w2s(p);
        S.ritar = [];
        // efter mousedown, som annars tar fokus från rutan
        setTimeout(() => oppnaText(null, pts, sp), 0);
        return;
      }
      if (S.verktyg === 'trad') {
        if (!opt.tradAndrat) { besked('Träden kan inte ändras här.'); return; }
        const tr = tradVid(sx, sy);
        const typ = tr ? (tr.ny && !tr.dolt ? 'bort' : tr.dolt ? 'visa' : 'dolj') : 'ny';
        const ny = opt.tradAndrat({ typ, t: tr, x: w[0], y: w[1] });
        if (Array.isArray(ny)) S.trad = ny;
        byggUnderlag(); rita();
        besked({ ny: 'Ett träd tillagt (8 m högt, krona 5 m). Ändra det i 3D-vyn.', bort: 'Trädet borttaget.', dolj: 'Trädet dolt. Klicka igen för att visa det.', visa: 'Trädet visas igen.' }[typ]);
        return;
      }
      if (S.verktyg === 'fast') {
        if (!opt.fastighetVid) { besked('Fastighetsindelningen finns inte i underlaget.'); return; }
        besked('Letar efter fastigheten …');
        Promise.resolve(opt.fastighetVid(w[0], w[1])).then(ytor => {
          if (!ytor || !ytor.length) { besked('Ingen fastighet på den punkten.'); return; }
          if (opt.satUppgifter) opt.satUppgifter({ fastighet: ytor[0].beteckning });
          besked(`Fastighet: ${ytor[0].beteckning}`);
          satVerktyg('valj'); ritaPanel();
        }, err => besked('Fastigheten: ' + (err && err.message ? err.message : err)));
        return;
      }
      if (S.verktyg === 'lm') {
        const h = synligaHus().find(b => inuti(b.fotavtryck, w[0], w[1]));
        if (h) franHus(h); else besked(allaHus.length ? 'Klicka på ett grått hus.' : 'Det finns inga hus från Lantmäteriet. Välj Byggnader under 02 Underlag och skapa underlaget.');
      }
    });
    svg.addEventListener('contextmenu', e => e.preventDefault());
    svg.addEventListener('pointermove', e => {
      const [sx, sy] = evPunkt(e);
      if (ramDrag) { S.ramCentrum = [ramDrag.c0[0] + (sx - ramDrag.sx) / S.vy.z, ramDrag.c0[1] - (sy - ramDrag.sy) / S.vy.z]; rita(); return; }
      if (mattDrag) { if (mattDrag.kan) dragMatt(sx, sy); return; }
      if (entreDrag) {
        if (!entreDrag.flyttad && Math.hypot(sx - entreDrag.sx, sy - entreDrag.sy) <= 3) return;
        entreDrag.flyttad = true;
        const k = S.volymer.find(v => v.id === entreDrag.k);
        if (k && Kr.entreer(k)[entreDrag.i]) { const ny = entreVid(k, s2w(sx, sy)); if (ny) { const ee = Kr.entreer(k).slice(); ee[entreDrag.i] = Object.assign({}, ee[entreDrag.i], ny); k.entre = ee; } }
        rita();
        return;
      }
      if (etDrag || nrDrag) {
        const d0 = etDrag || nrDrag;
        if (Math.hypot(sx - d0.sx, sy - d0.sy) > 3) d0.flyttad = true;
        if (!d0.flyttad) return;
        const dw = sub(s2w(sx, sy), d0.start);
        if (etDrag) {
          const g = etDrag.g, a = Object.assign({}, annotFor(g));
          if (etDrag.del === 'text') a.t = avrundaP(sub(add(etDrag.text0, dw), g.bas));
          else { a.pil = avrundaP(sub(plocka(sx, sy, null), g.bas)); if (!a.t) a.t = avrundaP(sub(etDrag.text0, g.bas)); }
          SP().satAnnot(S.volymer, g, a);
        } else SP().satAnnot(S.volymer, nrDrag.h, { d: avrundaP(add(nrDrag.d0, dw)) });
        rita();
        return;
      }
      if (ledarDrag) {
        if (Math.hypot(sx - ledarDrag.sx, sy - ledarDrag.sy) > 3) ledarDrag.flyttad = true;
        if (ledarDrag.flyttad) { ledarDrag.pts[ledarDrag.del] = plocka(sx, sy, null); rita(); }
        return;
      }
      if (drag && drag.typ === 'pan') {
        S.vy.cx = drag.cx - (sx - drag.sx) / S.vy.z; S.vy.cy = drag.cy + (sy - drag.sy) / S.vy.z; rita(); return;
      }
      if (drag && drag.typ === 'flytta') {
        // Shift låser riktningen också när man drar (0.17.6, HR)
        drag.bas = drag.grepp;
        const mal = lasRiktning(drag, plocka(sx, sy, null, drag.grupp), e.shiftKey), d = sub(mal, drag.grepp);
        if (len(d) * S.vy.z > 2 || drag.flyttad) {
          if (!drag.flyttad) S.spok = [...drag.orig.values()].map(t => JSON.parse(t));
          drag.flyttad = true;
          S.spokLas = drag.las ? { p: drag.grepp, u: drag.las } : null;
          // från läget vid starten varje gång, så att avrundningen inte växer
          S.volymer = S.volymer.map(v => {
            if (!drag.grupp.has(v.id)) return v;
            const n = JSON.parse(drag.orig.get(v.id));
            if (n.golv == null) n.golv = NaN;
            return V.flytta(n, d[0], d[1]);
          });
          rita(); ritaHarlett(); status(mal);
        }
        return;
      }
      if (drag && drag.typ === 'klick') return;
      if (drag && drag.typ === 'trad') {
        if (!drag.flyttad && Math.hypot(sx - drag.sx, sy - drag.sy) <= 3) return;
        drag.flyttad = true;
        drag.p = plocka(sx, sy, null);
        rita(); status(drag.p);
        return;
      }
      if (drag && drag.typ === 'ppt') {
        if (!drag.flyttad && Math.hypot(sx - drag.sx, sy - drag.sy) <= 3) return;
        drag.flyttad = true;
        const k = S.volymer.find(v => v.id === drag.k);
        if (!k) return;
        let p = plocka(sx, sy, null, new Set([k.id]));
        // en ände dragen till den andra änden sluter muren (0.17.5.1, HJ)
        const P = Kr.punkter(JSON.parse(drag.fore).v.find(v => v.id === k.id)) || [];
        drag.sluta = false;
        if (k.primitiv.typ === 'mur' && !k.primitiv.sluten && P.length >= 4 && (drag.i === 0 || drag.i === P.length - 1)) {
          const ann = P[drag.i === 0 ? P.length - 1 : 0], s2 = w2s(ann);
          if (Math.hypot(s2[0] - sx, s2[1] - sy) < 11) { p = ann.slice(); drag.sluta = true; }
        }
        Kr.satPunkt(k, drag.i, p);
        rita(); status(p);
        return;
      }
      if (drag && drag.typ === 'grepp') {
        if (!drag.flyttad && Math.hypot(sx - drag.sx, sy - drag.sy) <= 3) return;
        drag.flyttad = true;
        const k = S.volymer.find(v => v.id === drag.k), p = plocka(sx, sy, null, new Set([k.id])), o = drag.orig;
        if (Kr.arRektangel(o) && !e.altKey) {
          const mot = o[(drag.i + 2) % 4], ax = norm(sub(o[1], o[0])), ay = perp(ax), d = sub(p, mot), lx = dot(d, ax), ly = dot(d, ay);
          if (Math.abs(lx) > 0.2 && Math.abs(ly) > 0.2) {
            const q = [mot, add(mot, mul(ax, lx)), add(add(mot, mul(ax, lx)), mul(ay, ly)), add(mot, mul(ay, ly))];
            Kr.satHorn(k, q);
          }
        } else { const q = o.map(x => x.slice()); q[drag.i] = p; Kr.satHorn(k, q); }
        rita(); ritaHarlett(); status(p);
        return;
      }
      const bas = S.verktyg === 'poly' || S.verktyg === 'linje' ? S.ritar[S.ritar.length - 1] : null;
      S.hovKant = null; S.hovHus = null;
      const op = S.op;
      if (S.pilVal) S.markor = plocka(sx, sy, null);
      else if (op && op.steg !== 'valj' && (op.typ === 'flytta' || op.typ === 'rotera')) {
        // originalet står kvar tills målet är klickat, så man fäster också mot det (0.17.7, IC, ID)
        if (op.typ === 'flytta') S.markor = op.steg === 'mal' ? lasRiktning(op, plocka(sx, sy, op.bas, null), e.shiftKey) : plocka(sx, sy, null);
        else if (op.steg === 'centrum') S.markor = plocka(sx, sy, null);
        else {
          const ri = riktningVid(sx, sy, op.c);
          S.markor = ri && ri.p ? ri.p : s2w(sx, sy);
          S.traff = ri && ri.traff ? ri.traff : null;
          S.hovKant = ri && ri.kant ? ri.kant : null;
          if (op.steg === 'mal') op.hov = ri;
        }
      }
      else if (['rekt', 'poly', 'ledare', 'form', 'linje'].includes(S.verktyg)) S.markor = plocka(sx, sy, S.verktyg === 'ledare' ? (S.ritar[0] || null) : bas);
      else { S.markor = s2w(sx, sy); S.traff = null; }
      if (S.verktyg === 'riktn') S.hovKant = narmasteKant(sx, sy, () => true);
      if (S.verktyg === 'entre') S.hovKant = narmasteKant(sx, sy, x => x.typ === 'kropp', 16);
      if (S.verktyg === 'vridmot') S.hovKant = S.vm ? narmasteKant(sx, sy, vridmotLinje()) : narmasteKant(sx, sy, x => x.typ === 'kropp', 16);
      if (S.verktyg === 'lm') S.hovHus = synligaHus().find(b => inuti(b.fotavtryck, S.markor[0], S.markor[1])) || null;
      if (S.verktyg === 'valj' && !S.pilVal) { const kx = kontextVid(sx, sy); svg.style.cursor = kx ? (kx.typ === 'horn' ? 'crosshair' : 'pointer') : ''; }
      status(S.markor);
      rita();
    });
    svg.addEventListener('pointerup', () => {
      if (ramDrag) {
        ramDrag = null;
        if (opt.ramCentrumAndrad) opt.ramCentrumAndrad(S.ramCentrum ? S.ramCentrum.slice() : null);
        allt(); return;
      }
      if (ledarDrag) {
        const d = ledarDrag;
        ledarDrag = null;
        if (d.flyttad) andra(() => { S.ledare[d.i].pts = d.pts; });
        else { rita(); const l = S.ledare[d.i]; if (l) setTimeout(() => oppnaText(d.i, l.pts, null, d.ruta), 0); }
        return;
      }
      if (mattDrag) {
        const d = mattDrag, m = senasteMatt[d.i];
        mattDrag = null;
        if (d.flyttad && m && m.typ === 'radie') andra(() => SP().satAnnot(S.volymer, m, Object.assign({}, annotFor(m), { vinkel: d.vinkel })));
        else if (d.flyttad && m && m.typ === 'grans') {
          // gränsmåttet släppt på en annan gräns (0.16.4, DG)
          if (d.forslag) andra(() => SP().satAnnot(S.volymer, m, Object.assign({}, annotFor(m), { mot: d.forslag.mot })));
          else { besked('Släpp måttet på en gräns som hörnet kan mätas vinkelrätt mot.'); rita(); }
        } else if (d.flyttad && m) andra(() => SP().satAnnot(S.volymer, m, Object.assign({}, annotFor(m), { off: Math.round(d.off * 100) / 100 })));
        else { rita(); setTimeout(() => oppnaMatt(d.i, d.ruta), 0); }
        return;
      }
      if (entreDrag) {
        const d = entreDrag;
        entreDrag = null;
        if (d.flyttad) { S.angra.push(d.fore); if (S.angra.length > 100) S.angra.shift(); S.gorom = []; meddela(); allt(); }
        else { rita(); oppnaMeny({ typ: 'entre', k: d.k, i: d.i }, d.sx, d.sy); }
        return;
      }
      if (etDrag || nrDrag) {
        const d = etDrag || nrDrag, ar = !!etDrag;
        etDrag = null; nrDrag = null;
        if (d.flyttad) { S.angra.push(d.fore); if (S.angra.length > 100) S.angra.shift(); S.gorom = []; meddela(); allt(); }
        else { rita(); oppnaMeny(ar ? { typ: 'etikett', g: d.g } : { typ: 'nr', h: d.h }, d.sx, d.sy); }
        return;
      }
      if (!drag) return;
      const d = drag;
      drag = null; S.spok = null; S.spokLas = null;
      if (d.typ === 'klick') { allt(); oppnaMeny(d.kontext, d.sx, d.sy); return; }
      if (d.typ === 'trad') {
        if (!d.flyttad || !d.p) { allt(); oppnaMeny(d.kontext, d.sx, d.sy); return; }
        tradAndra({ typ: 'flytta', t: d.t, x: Math.round(d.p[0] * 10) / 10, y: Math.round(d.p[1] * 10) / 10 }, 'Trädet är flyttat.');
        return;
      }
      if (d.typ === 'ppt') {
        if (!d.flyttad) { allt(); oppnaMeny({ typ: 'kropp', k: d.k, pt: d.i }, d.sx, d.sy); return; }
        const k = S.volymer.find(v => v.id === d.k);
        if (d.sluta && k) { k.primitiv.pts = k.primitiv.pts.filter((x, i) => i !== d.i); k.primitiv.sluten = true; V.uppdatera(k); besked('Muren är sluten.'); }
        S.angra.push(d.fore); if (S.angra.length > 100) S.angra.shift(); S.gorom = [];
        meddela(); allt();
        return;
      }
      if (d.typ === 'flytta' || d.typ === 'grepp') {
        if (!d.flyttad) { allt(); if (d.kontext) oppnaMeny(d.kontext, d.sx, d.sy); return; }
        if (d.typ === 'flytta') { const k = S.volymer.find(v => v.id === d.k); if (k && dockaTillbyggnad(k)) besked('Tillbyggnaden är dockad mot fasaden.'); }
        S.angra.push(d.fore); if (S.angra.length > 100) S.angra.shift(); S.gorom = [];
        S.traff = null;
        meddela(); allt();
      }
    });
    svg.addEventListener('dblclick', () => { if (S.verktyg === 'poly' && S.ritar.length >= 3) klarPoly(); if (S.verktyg === 'linje') klarLinje(); });
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const [sx, sy] = evPunkt(e), w = s2w(sx, sy), f = Math.exp(-e.deltaY * 0.0015);
      S.vy.z = Math.min(200, Math.max(0.05, S.vy.z * f));
      const w2 = s2w(sx, sy);
      S.vy.cx += w[0] - w2[0]; S.vy.cy += w[1] - w2[1];
      rita();
    }, { passive: false });

    // ------------------------------------------------------------------
    // Ledarens text (0.16.1)
    // ------------------------------------------------------------------
    let textMal = null;
    /** Öppnar textrutan för en ny ledare (i = null, pts) eller för ledaren i. s = skärmpunkt eller r = textens ruta. */
    function oppnaText(i, pts, s, r) {
      const yr = yta.getBoundingClientRect();
      const x = r ? r.left - yr.left : s[0] + 6, y = r ? r.top - yr.top - 4 : s[1] - 14;
      textMal = { i, pts };
      textin.hidden = false;
      textin.style.left = Math.max(4, Math.min(x, W - 230)) + 'px'; textin.style.top = Math.max(4, y) + 'px';
      textin.value = i != null && S.ledare[i] ? S.ledare[i].text : '';
      textin.placeholder = i != null ? 'Text (tom tar bort), Enter' : 'Text, Enter';
      textin.focus(); textin.select();
    }
    function stangText() { textin.hidden = true; textMal = null; }
    textin.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { stangText(); rita(); return; }
      if (e.key !== 'Enter' || !textMal) return;
      const txt = textin.value.trim(), m = textMal;
      stangText();
      if (m.i == null) {
        if (!txt) { rita(); return; }
        andra(() => S.ledare.push({ id: opt.nyttId ? opt.nyttId() : 'l' + Date.now(), pts: m.pts, text: txt.slice(0, 200) }));
        besked('Ledaren är inlagd. Dra i texten eller pilen för att flytta, klicka på texten för att ändra den.');
      } else if (!txt) andra(() => { S.ledare.splice(m.i, 1); });
      else andra(() => { S.ledare[m.i].text = txt.slice(0, 200); });
    });
    textin.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== textin) { stangText(); rita(); } }, 150));

    // ------------------------------------------------------------------
    // Ändra ett mått
    // ------------------------------------------------------------------
    let mattIndex = null;
    function oppnaMatt(i, r) {
      const m = senasteMatt[i];
      if (!m) return;
      mattIndex = i;
      const yr = yta.getBoundingClientRect();
      mattin.hidden = false; mattdolj.hidden = false;
      const x = r.left - yr.left + r.width / 2 - 40, y = r.top - yr.top + r.height / 2 - 14;
      mattin.style.left = x + 'px'; mattin.style.top = y + 'px';
      mattdolj.style.left = (x + 84) + 'px'; mattdolj.style.top = y + 'px';
      mattin.value = fmt(m.d, 3); mattin.readOnly = !m.andra && m.typ !== 'radie';
      mattdolj.textContent = m.egen ? 'Ta bort' : 'Dölj';
      mattin.title = m.andra ? 'Skriv ett nytt mått och tryck Enter' : 'Markera byggnaden för att ändra den här sidan';
      mattin.focus(); mattin.select();
    }
    function dolj() { mattin.hidden = true; mattdolj.hidden = true; mattIndex = null; }
    /** Flyttar kropparna (och de länkade) dx, dy. */
    function flyttaKroppar(ids, dx, dy) {
      const alla = new Set();
      ids.forEach(id => V.komponent(S.volymer, id).forEach(x => alla.add(x)));
      S.volymer = S.volymer.map(v => (alla.has(v.id) ? V.flytta(v, dx, dy) : v));
    }
    mattin.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { dolj(); return; }
      if (e.key !== 'Enter') return;
      const x = tal(mattin.value), m = senasteMatt[mattIndex];
      dolj();
      if (!isFinite(x) || !m) return;
      if (m.typ === 'radie') {
        // radien: kroppens diameter (0.17.1)
        const k = S.volymer.find(v => v.id === m.kroppar[0]);
        if (!k || !(x > 0.1)) return;
        if (lastForm(k)) { besked('Byggnaden har låst form.'); return; }
        andra(() => { const p = k.primitiv; if (p.diam != null && !V.nyStil(p)) p.diam = 2 * x; else p.b = 2 * x; if (p.typ === 'sfar') k.takfot = Math.min(k.takfot, p.b); V.uppdatera(k); });
        return;
      }
      if (!m.andra) { besked('Den här sidan går inte att ändra som en helhet. Markera byggnaden och ändra kropparna var för sig.'); return; }
      if (m.andra.flytta) {
        if (x < 0) return;
        if (m.andra.kroppar.some(id => gruppLast(id))) { besked('Byggnaden har låst placering.'); return; }
        const u = m.andra.flytta, d = x - m.d;
        andra(() => flyttaKroppar(m.andra.kroppar, u[0] * d, u[1] * d));
        if (m.typ === 'grans') besked(`Flyttad ${fmt(d, 3)} m vinkelrätt mot gränsen.`);
      } else if (m.andra.kropp && x > 0.1) {
        const k = S.volymer.find(v => v.id === m.andra.kropp);
        if (lastForm(k)) { besked('Byggnaden har låst form.'); return; }
        if (k) andra(() => satSida(k, m.andra.i, (m.andra.l != null ? m.andra.l : m.d) + (x - m.d)));
      }
    });
    mattin.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== mattdolj) dolj(); }, 120));
    mattdolj.addEventListener('click', () => {
      const m = senasteMatt[mattIndex];
      dolj();
      if (!m) return;
      if (m.egen) { andra(() => SP().satAnnot(S.volymer, m, null)); besked('Måttet är borttaget.'); return; }
      andra(() => SP().satAnnot(S.volymer, m, Object.assign({}, annotFor(m), { dold: true })));
      besked('Måttet är dolt. Visa det igen med Visa dolda mått i panelen.');
    });
    /** Dra ett yttermått eller ett mått mellan byggnader längre ut eller in (0.16.0). */
    /** Måttets sparade anteckning ({ dold, off, mot }) eller {}. */
    function annotFor(m) {
      const v = S.volymer.find(x => x.id === m.agare);
      return (v && v.matt && v.matt[`${m.enhet}|${m.nyckel}`]) || {};
    }
    /**
     * Entréns läge närmast punkten w på kroppens sidor (0.16.7): { sida, t }. Snäpper till sidans mitt
     * (inom 8 px) och annars till hela decimetrar från sidans början.
     */
    /** Pilens form (l, b, d) om den är ändrad, annars null. */
    function entreForm(e) {
      const f = {};
      for (const n of ['l', 'b', 'd']) if (e && e[n] != null) f[n] = e[n];
      return Object.keys(f).length ? f : null;
    }
    /**
     * En ny entré med samma form som den förra (0.17.0, FH): den senast ändrade pilen, annars den senast
     * lagda entrén i ritningen som har en egen form.
     */
    function nyEntre(sida, t) {
      let f = S.entreForm;
      if (f === undefined) {
        f = null;
        for (const v of S.volymer) for (const e of Kr.entreer(v)) { const g = entreForm(e); if (g) f = g; }
      }
      return Object.assign({ sida, t: Math.round(t * 1000) / 1000 }, f || {});
    }
    function entreVid(k, w) {
      const f = k.fotavtryck;
      let bast = null;
      for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length], fp = fotpunkt(w, a, b), t = Math.max(0, Math.min(1, fp.t));
        const d = len(sub(add(a, mul(sub(b, a), t)), w));
        if (!bast || d < bast.d) bast = { d, sida: i, t, L: len(sub(b, a)) };
      }
      if (!bast || bast.L < 0.05) return null;
      let x = bast.t * bast.L;
      if (Math.abs(x - bast.L / 2) * S.vy.z < 8) x = bast.L / 2; else x = Math.round(x * 10) / 10;
      return { sida: bast.sida, t: Math.round(Math.max(0, Math.min(1, x / bast.L)) * 10000) / 10000 };
    }
    function dragMatt(sx, sy) {
      const m = senasteMatt[mattDrag.i], w = s2w(sx, sy);
      if (m.typ === 'radie') {
        // radien vrids runt mitten (0.17.1), i steg om 15°
        if (Math.hypot(sx - mattDrag.sx, sy - mattDrag.sy) > 3) mattDrag.flyttad = true;
        const a = Math.round(Math.atan2(w[1] - m.fran[1], w[0] - m.fran[0]) * 180 / Math.PI / 15) * 15;
        mattDrag.vinkel = a; m.till = add(m.fran, [m.d * Math.cos(a * Math.PI / 180), m.d * Math.sin(a * Math.PI / 180)]);
        rita();
        return;
      }
      if (m.typ === 'grans') {
        // dra gränsmåttet till en annan gräns (0.16.4, DG): närmaste gränssträcka som hörnet når vinkelrätt
        if (Math.hypot(sx - mattDrag.sx, sy - mattDrag.sy) > 3) mattDrag.flyttad = true;
        let bast = null;
        for (const k of kanter().filter(x => x.typ === 'gräns')) {
          const f = fotpunkt(m.fran, k.a, k.b);
          if (f.t < -0.01 || f.t > 1.01 || len(sub(f.f, m.fran)) < 0.05) continue;
          const fp = fotpunkt(w, k.a, k.b), q = add(k.a, mul(sub(k.b, k.a), Math.max(0, Math.min(1, fp.t))));
          const d = len(sub(q, w)) * S.vy.z;
          if (d < 40 && (!bast || d < bast.d)) bast = { d, till: f.f, mot: [k.gi, k.si] };
        }
        mattDrag.forslag = bast;
        rita();
        return;
      }
      let off = Math.max(1.5 * MM(), dot(sub(w, m.fran), m.n) - (mattDrag.grepp || 0));
      // snäpp mot andra mått med samma riktning, så att måtten kan bilda en kedja i samma liv (0.16.7, EY)
      mattDrag.snapp = null;
      const bas = dot(m.fran, m.n);
      let bast = 8;
      senasteMatt.forEach((m2, j) => {
        if (j === mattDrag.i || m2.dold || m2.typ === 'grans' || !m2.n || dot(m2.n, m.n) < 0.9999) return;
        const kand = dot(m2.fran, m.n) + SP().mattAvst(m2, MM()) - bas;
        if (kand < 1.5 * MM()) return;
        const d = Math.abs(kand - off) * S.vy.z;
        if (d < bast) { bast = d; off = kand; mattDrag.snapp = j; }
      });
      mattDrag.off = off;
      if (Math.hypot(sx - mattDrag.sx, sy - mattDrag.sy) > 3) mattDrag.flyttad = true;
      rita();
    }

    // ------------------------------------------------------------------
    // Inmatningsraden
    // ------------------------------------------------------------------
    function markorRiktning(bas) {
      if (S.op && S.op.las) return S.op.las;
      const [ax, ay] = axlar();
      let d = sub(S.markor, bas);
      if (len(d) < 1e-6) return ax;
      if (S.ortho) { const lx = dot(d, ax), ly = dot(d, ay); return Math.abs(lx) >= Math.abs(ly) ? mul(ax, Math.sign(lx) || 1) : mul(ay, Math.sign(ly) || 1); }
      return norm(d);
    }
    kommando.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { avbryt(); kommando.value = ''; kommando.blur(); return; }
      // en bokstav i en tom rad är ett kortkommando (0.16.6): M, O … gäller direkt efter en inskriven rektangel
      if (!kommando.value && !e.ctrlKey && !e.metaKey && !e.altKey && /^[a-zåäö]$/i.test(e.key) && !(S.verktyg === 'poly' && /^[sc]$/i.test(e.key))) {
        const v = VT.find(x => x[2].toLowerCase() === e.key.toLowerCase());
        if (v) { e.preventDefault(); satVerktyg(v[0]); kommando.blur(); return; }
      }
      if (e.key !== 'Enter') return;
      const s = kommando.value.trim();
      kommando.value = '';
      const bas = S.verktyg === 'poly' || S.verktyg === 'linje' ? S.ritar[S.ritar.length - 1] : S.verktyg === 'rekt' ? S.ritar[0] : null;
      const r = Kr.tolka(s, { bas: bas || null, axel: S.riktning, mot: bas ? markorRiktning(bas) : null });
      if (S.verktyg === 'form') {
        if (r && r.typ === 'punkt') { klarForm(r.p); return; }
        besked('Skriv E;N för mitten, eller klicka.'); return;
      }
      if (S.verktyg === 'linje') {
        if (!s) { klarLinje(); return; }
        if (!r || r.typ !== 'punkt') { besked(S.ritar.length ? 'Förstod inte. Prova 6, 6<90 eller @3;4.' : 'Första punkten: skriv E;N eller klicka.'); return; }
        S.ritar.push(r.p); S.markor = r.p; rita(); prompt(); return;
      }
      if (S.verktyg === 'poly') {
        if (!s || /^[sc]$/i.test(s)) { if (S.ritar.length >= 3) klarPoly(); return; }
        if (!r || r.typ !== 'punkt') { besked(S.ritar.length ? 'Förstod inte. Prova 6, 6<90 eller @3;4.' : 'Första hörnet: skriv E;N eller klicka.'); return; }
        S.ritar.push(r.p); S.markor = r.p; rita(); prompt(); return;
      }
      if (S.verktyg === 'rekt') {
        if (!S.ritar.length) {
          if (!r || r.typ !== 'punkt') { besked('Skriv E;N för första hörnet eller klicka.'); return; }
          S.ritar = [r.p]; S.markor = add(r.p, [1, 1]); rita(); prompt(); return;
        }
        const [ax, ay] = axlar();
        if (r && r.typ === 'matt') {
          const d = sub(S.markor, S.ritar[0]), tx = Math.sign(dot(d, ax)) || 1, ty = Math.sign(dot(d, ay)) || 1;
          klarRekt(S.ritar[0], ax, ay, r.b * tx, r.d * ty); return;
        }
        if (r && r.typ === 'punkt') { const d = sub(r.p, S.ritar[0]); klarRekt(S.ritar[0], ax, ay, dot(d, ax), dot(d, ay)); return; }
        besked('Skriv bredd x djup, till exempel 12,6x9.'); return;
      }
      // Flytta: avstånd i markörens riktning, @dx;dy eller E;N; Rotera: vinkeln i grader moturs (0.16.6)
      if (S.verktyg === 'flytta' && S.op && S.op.steg === 'mal') {
        const q = Kr.tolka(s, { bas: S.op.bas, axel: S.riktning, mot: markorRiktning(S.op.bas) });
        if (q && q.typ === 'punkt') { slutFlytta(q.p); return; }
        besked('Skriv ett avstånd (5), @dx;dy eller E;N.'); return;
      }
      if (S.verktyg === 'rotera' && S.op && (S.op.steg === 'ref' || S.op.steg === 'mal')) {
        const x = tal(s);
        if (isFinite(x)) { slutRotera(x, null); return; }
        besked('Skriv vinkeln i grader, moturs (negativ medurs).'); return;
      }
      if (S.verktyg === 'valj' && vald() && s) {
        if (gruppLast(S.vald)) { besked('Byggnaden har låst placering.'); return; }
        const f = Kr.tolka(s.startsWith('@') ? s : '@' + s, { bas: [0, 0], axel: S.riktning });
        if (f && f.typ === 'punkt') { andra(() => Kr.flytta(S.volymer, S.vald, f.p[0], f.p[1])); besked('Flyttad.'); return; }
        besked('Med en byggnad vald flyttar @dx;dy den längs ritriktningen.'); return;
      }
      besked('Välj Rektangel eller Polygon för att rita.');
    });

    // ------------------------------------------------------------------
    // Verktyg, tangenter och knappar
    // ------------------------------------------------------------------
    function avbryt() { S.ritar = []; S.traff = null; rita(); prompt(); }
    function satVerktyg(t, behallOp) {
      const tradFore = S.verktyg === 'trad';
      S.verktyg = t; S.ritar = []; S.hovKant = null; S.hovHus = null; S.traff = null; S.vm = null; S.pilVal = null;
      if (t !== 'linje') S.fortsatt = null;
      stangMeny();
      // Flytta och Rotera (0.16.6): med en byggnad markerad börjar de på baspunkten eller rotationspunkten
      if (!behallOp) {
        S.op = null;
        if (t === 'flytta' || t === 'rotera') {
          const k = vald() && !gruppLast(S.vald) ? S.vald : null;
          S.op = { typ: t, k, steg: k ? (t === 'flytta' ? 'bas' : 'centrum') : 'valj' };
        }
      }
      if (tradFore !== (t === 'trad')) byggUnderlag();
      rot.querySelectorAll('[data-verktyg]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.verktyg === t)));
      rot.querySelectorAll('.pv-palett [data-bas]').forEach(b => b.classList.toggle('pa', b.dataset.bas === aktivBas()));
      yta.dataset.verktyg = t;
      prompt(); rita();
    }
    function prompt() { const p = PROMPT[S.verktyg]; $('.planvy-prompt').textContent = typeof p === 'function' ? p(S) : p; }
    function status(w) {
      $('.planvy-status').textContent = `E ${fmt(w[0], 2)}  N ${fmt(w[1], 2)}${S.traff ? ' · ' + S.traff.typ : ''}${opt.zonNamn ? ' · ' + opt.zonNamn : ''}`;
    }
    let beskedTid = null;
    function besked(t) {
      const b = $('.planvy-besked');
      b.textContent = t; b.classList.add('syns');
      clearTimeout(beskedTid); beskedTid = setTimeout(() => b.classList.remove('syns'), 3200);
    }
    function vaxla(namn) {
      S[namn] = !S[namn];
      $(`[data-pv=${namn}]`).setAttribute('aria-pressed', String(S[namn]));
    }
    const vaxlaKnapp = (namn, pa) => { const b = $(`[data-pv=${namn}]`); if (b) b.setAttribute('aria-pressed', String(!!pa)); };
    rot.querySelector('.planvy-huvud').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.verktyg) { satVerktyg(b.dataset.verktyg); return; }
      const a = b.dataset.pv;
      if (a === 'snapp') vaxla(a);
      // Ortho (0.17.6): av som förval; när det slås på väljer man linjen som det ska följa
      else if (a === 'ortho') {
        vaxla('ortho');
        if (S.ortho) { S.orthoVal = true; satVerktyg('riktn'); besked('Ortho: klicka linjen som ritningen ska följa (en fasad, en gräns eller ett hus). Esc behåller nuvarande riktning.'); }
      }
      else if (a === 'matt') { S.visa.matt = S.visa.matt === false; vaxlaKnapp('matt', S.visa.matt); sparaVisa(); allt(); }
      else if (a === 'angra') angra();
      else if (a === 'gorom') gorOm();
      else if (a === 'passa') { S.passadUtsnitt = !S.passadUtsnitt; passa(!S.passadUtsnitt); rita(); }
      else if (a === 'sedolda') { S.seDolda = !S.seDolda; vaxlaKnapp('sedolda', S.seDolda); byggUnderlag(); rita(); besked(S.seDolda ? 'Dolda hus och träd visas utgråade. Klicka på ett för att visa det igen.' : 'Dolda hus och träd syns inte.'); }
      else if (a === 'stang') stang();
      else if (a === '3d' && opt.till3d) { stang(); opt.till3d(); }
    });
    function tangent(e) {
      if (rot.hidden) return;
      const el = document.activeElement, skriver = el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'z' && !skriver) { e.preventDefault(); angra(); return; }
      if (ctrl && e.key.toLowerCase() === 'y' && !skriver) { e.preventDefault(); gorOm(); return; }
      if (e.key === 'F8') { e.preventDefault(); vaxla('ortho'); return; }
      // Shift låser riktningen där markören är (0.17.6, HR)
      if (e.key === 'Shift' && S.op && S.op.typ === 'flytta' && S.op.steg === 'mal' && S.markor && S.op.bas) { lasRiktning(S.op, S.markor, true); return; }
      if (e.key === 'F3') { e.preventDefault(); vaxla('snapp'); return; }
      if (skriver) return;
      if (e.key === ' ') { mellanslag = true; e.preventDefault(); return; }
      if (e.key === 'Escape') {
        if (!smart.hidden) stangMeny();
        else if (S.pilVal) { S.pilVal = null; prompt(); rita(); }
        else if (S.ritar.length || S.vm) { S.vm = null; avbryt(); } else if (S.verktyg !== 'valj') satVerktyg('valj'); else if (S.vald) { S.vald = null; allt(); } else stang();
        e.preventDefault(); return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && vald()) { e.preventDefault(); taBort(); return; }
      if (e.key === 'Enter' && S.verktyg === 'poly' && S.ritar.length >= 3) { e.preventDefault(); klarPoly(); return; }
      if (e.key === 'Enter' && S.verktyg === 'linje') { e.preventDefault(); klarLinje(); return; }
      const v = { v: 'valj', r: 'rekt', p: 'poly', d: 'riktn', e: 'entre', l: 'lm', m: 'flytta', o: 'rotera', a: 'vridmot', t: 'ledare', g: 'trad', f: 'fast' }[e.key.toLowerCase()];
      if (!ctrl && !e.altKey && v && VT.some(x => x[0] === v)) { satVerktyg(v); e.preventDefault(); return; }
      if (!ctrl && /^[0-9@.,\-<]$/.test(e.key)) kommando.focus();
    }
    function tangentUpp(e) { if (e.key === ' ') mellanslag = false; }
    document.addEventListener('keydown', tangent);
    document.addEventListener('keyup', tangentUpp);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => rita()) : null;
    if (ro) ro.observe(yta);

    /** Rutorna som ritningshuvudet m.m. täcker, på papperet (0.16.4, DF). Räknas om vid ändringar, inte vid varje musrörelse. */
    function raknaRamRutor() {
      if (!S.visa.ram) { S.ramRutor = []; return; }
      try {
        const smal = { kurvor: S.visa.kurvor && U.kurvor && U.kurvor.length ? [U.kurvor[0]] : null, trad: S.visa.trad ? S.trad.filter(t => !t.dolt).slice(0, 1) : null,
          vagar: S.visa.vagar ? U.vagar : null, skydd: S.visa.skydd ? U.skydd : null };
        S.ramRutor = SP().rutor(Object.assign({ volymer: S.volymer, granser, hus: synligaHus(), ytor: opt.ytor || [], visa: S.visa, ledare: S.ledare, underlag: smal,
          uppgifter: opt.uppgifter ? opt.uppgifter() : {}, zonNamn: opt.zonNamn }, S.ram)).rutor;
      } catch (e) { S.ramRutor = []; }
    }
    function allt() { raknaRamRutor(); rita(); ritaPanel(); prompt(); }
    let stangd = false;
    function stang() {
      if (stangd) return;
      stangd = true;
      document.removeEventListener('keydown', tangent);
      document.removeEventListener('keyup', tangentUpp);
      if (ro) ro.disconnect();
      rot.hidden = true;
      rot.innerHTML = '';
      if (opt.stangd) opt.stangd();
    }

    rot.hidden = false;
    // ritriktningen efter närmaste gräns om det finns en, annars rutnätet
    {
      const c = S.volymer.length ? tyngd(S.volymer[0].fotavtryck) : opt.utsnitt ? [(opt.utsnitt.xmin + opt.utsnitt.xmax) / 2, (opt.utsnitt.ymin + opt.utsnitt.ymax) / 2] : null;
      const str = c ? Kr.strackor(granser, c, 60).sort((a, b) => b.l - a.l) : [];
      if (str.length) { let a = Math.atan2(str[0].u[1], str[0].u[0]) / RAD; while (a > 45) a -= 90; while (a <= -45) a += 90; S.riktning = Math.round(a * 1e4) / 1e4; }
    }
    S.passadUtsnitt = !S.volymer.length;
    vaxlaKnapp('matt', S.visa.matt !== false);
    byggUnderlag();
    passa(true); satVerktyg('valj'); allt();
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => { passa(true); rita(); });

    return {
      stang,
      volymer: () => S.volymer.map(kopia),
      /** För testerna: tillståndet och vyns omräkning. */
      _test: { S, w2s, s2w, rita, byggUnderlag, hus: allaHus, meny: () => SM.meny(),
        zooma(x, y, z) { S.vy.cx = x; S.vy.cy = y; S.vy.z = z; allt(); }, valj(id) { S.vald = id; allt(); } },
    };
  }

  return { oppna };
}));
