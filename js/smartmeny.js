// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Smartmenyn (0.17.5, HF): menyn som dyker upp bredvid klicket på ett hörn, en sida eller en byggnad, samma i
 * planvyn och i 3D-vyn (planvyn hade den sedan 0.16.6). Ägaren 1 december: funktionerna och utseendet ska vara
 * gemensamma i 2D och 3D.
 *
 *   const m = Smartmeny.skapa(behallare)    behallare = elementet som menyn läggs i (position: relative)
 *   m.oppna(meny, sx, sy)                    meny = { titel, lista: [{ text, fn, av, tryckt, tips }], falt, andrat(el), not }
 *                                            sx, sy = klicket i behållarens bildpunkter
 *   m.stang(), m.oppen(), m.el
 *
 * Menyn går att flytta genom att dra i rubriken (0.17.7), om den hamnar i vägen.
 *
 * falt är HTML med fält (label/input/select) i klassen pv-sm-falt. andrat(el) anropas när ett fält ändras
 * och när Enter trycks i ett; returnerar den false stängs menyn inte vid Enter.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Smartmeny = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** Menyns HTML. */
  function html(m) {
    return `<div class="pv-sm-rubrik" title="Dra här för att flytta menyn">${esc(m.titel)}</div>${m.falt || ''}<div class="pv-sm-knappar">${(m.lista || []).map((b, i) =>
      `<button type="button" class="knapp liten" data-sm="${i}"${b.av ? ' disabled' : ''}${b.tryckt != null ? ` aria-pressed="${!!b.tryckt}"` : ''}${b.tips ? ` title="${esc(b.tips)}"` : ''}>${esc(b.text)}</button>`).join('')}</div>${m.not ? `<p class="pv-sm-not">${esc(m.not)}</p>` : ''}`;
  }
  /** Var menyn ska stå: till höger och under klicket, eller till vänster och upp när den inte får plats. */
  function lage(sx, sy, bw, bh, W, H) {
    let x = sx + 16, y = sy + 12;
    if (x + bw > W - 6) x = Math.max(6, sx - bw - 16);
    if (y + bh > H - 6) y = Math.max(6, H - bh - 6);
    return [x, y];
  }
  function skapa(behallare) {
    const el = document.createElement('div');
    el.className = 'planvy-smart';
    el.setAttribute('role', 'menu');
    el.hidden = true;
    behallare.append(el);
    let meny = null, hanterad = null;
    const stang = () => { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; } meny = null; };
    function oppna(m, sx, sy) {
      if (!m || (!(m.lista || []).length && !m.falt)) { stang(); return; }
      meny = m;
      el.innerHTML = html(m);
      el.hidden = false;
      const [x, y] = lage(sx, sy, el.offsetWidth || 220, el.offsetHeight || 80, behallare.clientWidth || 800, behallare.clientHeight || 600);
      el.style.left = x + 'px'; el.style.top = y + 'px';
      const forst = el.querySelector('input[data-fokus]');
      if (forst) { forst.focus(); forst.select(); }
    }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-sm]');
      if (!b || !meny) return;
      const f = meny.lista[+b.dataset.sm];
      stang();
      if (f && f.fn) f.fn();
    });
    // ett fält som redan gällt med Enter ska inte gälla en gång till när det försvinner (change vid blur)
    el.addEventListener('change', e => { if (e.target === hanterad) return; if (meny && meny.andrat) meny.andrat(e.target); });
    // dra i rubriken för att flytta menyn (0.17.7), inom behållaren
    let drag = null;
    el.addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (!e.target.closest('.pv-sm-rubrik') || e.button !== 0) return;
      e.preventDefault();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: el.offsetLeft, t: el.offsetTop };
      el.setPointerCapture(e.pointerId); el.classList.add('pv-sm-drar');
    });
    el.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      e.stopPropagation();
      const W = behallare.clientWidth || 800, H = behallare.clientHeight || 600;
      el.style.left = Math.max(0, Math.min(W - 40, drag.l + e.clientX - drag.x)) + 'px';
      el.style.top = Math.max(0, Math.min(H - 20, drag.t + e.clientY - drag.y)) + 'px';
    });
    const slapp = e => { if (!drag || e.pointerId !== drag.id) return; e.stopPropagation(); drag = null; el.classList.remove('pv-sm-drar'); };
    el.addEventListener('pointerup', slapp); el.addEventListener('pointercancel', slapp);
    el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { stang(); return; }
      if (e.key === 'Enter' && e.target.matches('input') && meny && meny.andrat) {
        e.preventDefault();
        hanterad = e.target;
        if (meny.andrat(e.target) !== false) stang(); else hanterad = null;
      }
    });
    return { el, oppna, stang, oppen: () => !el.hidden, meny: () => meny };
  }
  return { skapa, html, lage };
}));
