// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Paletten för skissen (0.17.5, HG): samma basformer, tak och verktyg med samma ikoner i 3D-vyn och i
 * planvyn. Ägaren 1 december: funktionerna och utseendet ska vara gemensamma i 2D och 3D.
 *
 *   Palett.BAS      [{ id, namn, tips, ikon, ritas }]   ritas: 'klick' (en punkt), 'linje' (mur), 'yta' (sluten)
 *   Palett.TAK      [{ id, namn, tips, ikon }]
 *   Palett.VERKTYG  [{ id, namn, tips, ikon }]          verktygen i 3D-vyn (planvyn har sina i verktygsraden)
 *   Palett.knappar(lista, attr, { av, pa }) → HTML med knapparna (klassen vy3d-ikon)
 *   Palett.ikon(id) → SVG för en basform, ett tak eller ett verktyg
 *   Palett.mall(id) → mallen för Volym3D.nyKropp
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Palett = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const BAS = [
    { id: 'block', namn: 'Block', tips: 'Rätblock', ritas: 'klick', ikon: '<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/>' },
    { id: 'cylinder', namn: 'Cylinder', tips: 'Cylinder', ritas: 'klick', ikon: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>' },
    { id: 'manghorn', namn: 'N-hörn', tips: 'N-hörning, antalet hörn väljs i panelen', ritas: 'klick', ikon: '<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/>' },
    { id: 'sfar', namn: 'Sfär', tips: 'Sfär (klot), med synlig höjd', ritas: 'klick', ikon: '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3"/>' },
    { id: 'polygon', namn: 'Polygon', tips: 'Fritt fotavtryck: klicka hörnen, Enter eller klick på första hörnet stänger', ritas: 'yta', ikon: '<path d="M4 18l2-12 7 4 7-5-2 13z"/>' },
    { id: 'mur', namn: 'Mur', tips: 'Mur eller plank: klicka punkterna, Enter eller dubbelklick avslutar', ritas: 'linje', ikon: '<path d="M3 17l7-7 5 4 6-6"/><path d="M3 20l7-7 5 4 6-6" stroke-dasharray="2 2"/>' },
    { id: 'pelare', namn: 'Pelare', tips: 'Pelare eller stolpe: klicka där den ska stå', ritas: 'klick', ikon: '<path d="M9 4h6M9 20h6M10.5 4v16M13.5 4v16"/>' },
    { id: 'yta', namn: 'Skiva', tips: 'Polygon med tjocklek och höjd över mark, till exempel ett trädäck: klicka hörnen, Enter stänger', ritas: 'yta', ikon: '<path d="M3 14l6-5h12l-6 5z"/><path d="M3 14v2h12l6-5v-2M15 14v2"/>' },
  ];
  const TAK = [
    { id: 'platt', namn: 'Platt', tips: 'Platt tak', ikon: '<path d="M4 10h16v10H4z"/>' },
    { id: 'pulpet', namn: 'Pulpet', tips: 'Pulpettak', ikon: '<path d="M4 12l16-6v14H4z"/>' },
    { id: 'sadel', namn: 'Sadel', tips: 'Sadeltak', ikon: '<path d="M4 12l8-8 8 8v8H4z"/>' },
    { id: 'valm', namn: 'Valm', tips: 'Valmat tak (sadeltak med båda ändarna som takfall)', ikon: '<path d="M4 12l5-7h6l5 7v8H4z"/><path d="M9 5l-5 7M15 5l5 7"/>' },
    { id: 'mansard', namn: 'Brutet', tips: 'Brutet tak (mansardtak)', ikon: '<path d="M3 20v-7l3-5h12l3 5v7z"/><path d="M6 8l6-4 6 4"/>' },
    { id: 'pyramid', namn: 'Pyramid', tips: 'Pyramidtak', ikon: '<path d="M4 13l8-9 8 9v7H4z"/><path d="M12 4v9M4 13h16"/>' },
    { id: 'valv', namn: 'Valv', tips: 'Tunnvalv', ikon: '<path d="M4 20v-8a8 7 0 0116 0v8z"/>' },
    { id: 'kon', namn: 'Kon', tips: 'Kon (på cylinder)', ikon: '<path d="M12 3l7 13H5z"/><path d="M5 16v4h14v-4"/>' },
    { id: 'kupol', namn: 'Kupol', tips: 'Kupol (på cylinder)', ikon: '<path d="M5 14a7 7 0 0114 0z"/><path d="M5 14v6h14v-6"/>' },
  ];
  const VERKTYG = [
    { id: 'stapla', namn: 'Stapla', tips: 'Ett mindre block ovanpå den valda', ikon: '<path d="M5 14l7-3 7 3-7 3z"/><path d="M5 14v4l7 3 7-3v-4M9 9V4h6v5"/>' },
    { id: 'kopiera', namn: 'Kopia', tips: 'Kopia bredvid (Ctrl+D)', ikon: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M4 16V5a1 1 0 011-1h11"/>' },
    { id: 'spegla', namn: 'Spegla', tips: 'Spegla en kopia', ikon: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 6L3 18h6zM15 6l6 12h-6z"/>' },
    { id: 'vrid', namn: 'Vrid', tips: 'Vrid i tre klick: vridpunkt, referens och mål. 45° i taget, Shift 15° (R)', ikon: '<path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/>' },
    { id: 'forena', namn: 'Förena', tips: 'Sätt ihop med kropparna den rör vid, eller lös upp (J)', ikon: '<path d="M4 4h10v6h6v10H10v-6H4z"/>' },
    { id: 'las', namn: 'Lås', tips: 'Lås eller lås upp den valda', ikon: '<rect x="5" y="11" width="14" height="10" rx="1.5"/><path d="M8 11V8a4 4 0 018 0v3"/>' },
    { id: 'mat', namn: 'Mät', tips: 'Mät avstånd: klicka två punkter (M). Esc rensar', ikon: '<path d="M3 16l13-13 5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>' },
    { id: 'tabort', namn: 'Ta bort', tips: 'Ta bort (Delete)', ikon: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>' },
  ];
  const alla = [...BAS, ...TAK, ...VERKTYG];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** SVG för basformen, taket eller verktyget id (tom sträng om det inte finns). */
  const ikon = id => { const x = alla.find(q => q.id === id); return x ? svg(x.ikon) : ''; };
  /**
   * Knapparna för listan, med data-<attr>="id". opt.av(id) → true gör knappen avstängd, opt.pa(id) → true
   * markerar den, opt.tips(x) ändrar tipset.
   */
  function knappar(lista, attr, opt = {}) {
    return lista.map(x => `<button type="button" class="vy3d-ikon${opt.pa && opt.pa(x.id) ? ' pa' : ''}" data-${attr}="${x.id}" title="${esc(opt.tips ? opt.tips(x) : x.tips)}"${opt.av && opt.av(x.id) ? ' disabled' : ''}>${svg(x.ikon)}<span>${esc(x.namn)}</span></button>`).join('');
  }
  /** Mallen till Volym3D.nyKropp för basformen (pelaren är en smal cylinder som redovisas som pelare). */
  const mall = id => (id === 'pelare' ? { bas: 'pelare' } : { bas: id });
  /** Hur basformen ritas: 'klick', 'linje' eller 'yta'. */
  const ritas = id => { const x = BAS.find(q => q.id === id); return x ? x.ritas : 'klick'; };
  return { BAS, TAK, VERKTYG, ikon, knappar, mall, ritas };
}));
