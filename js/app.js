// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/* Höjdkurvor – kartan och gränssnittet */
(function () {
  'use strict';
  /** Versionen den här filen hör till. Ska vara samma som i version.js (test/version.test.js kontrollerar). */
  const FILVERSION = '0.17.12';
  const VERSION = window.HOJDKURVOR ? window.HOJDKURVOR.version : FILVERSION;
  /**
   * Säger till när webbläsaren eller webbhotellet har gamla filer kvar, så att sidan blandar versioner.
   * Visas överst på sidan med en knapp som laddar om.
   */
  function varnaGamlaFiler(fil, version) {
    if (version === VERSION || document.getElementById('gamla-filer')) return;
    const d = document.createElement('div');
    d.id = 'gamla-filer'; d.className = 'gamla-filer'; d.setAttribute('role', 'alert');
    d.textContent = `Sidan har gamla filer (${fil} är version ${version || 'okänd'}, sidan ${VERSION}), så allt fungerar inte. `;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'knapp liten'; b.textContent = 'Ladda om';
    b.addEventListener('click', () => location.reload());
    d.append(b);
    document.body.prepend(d);
  }
  varnaGamlaFiler('app.js', FILVERSION);
  const T = window.Terrang;
  T.registreraZoner();

  const $ = id => document.getElementById(id);
  const fmt = (v, d = 0) => Number(v).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MAX_AREA = 4e6, STOR_AREA = 1e6, STEG = 10;

  const state = {
    geo: null,          // ritat område som [[lat,lon] sv, [lat,lon] no]
    utsnitt: null,      // avrundat utsnitt i vald zon
    epsg: 3009,
    zonManuell: false,
    kommun: null,
    zipBlob: null,
    kommuner: null,
    bakgrund: 'osm',
    ortho: false,
    horPunkt: null,     // [lat, lon] för horisonten, annars utsnittets mitt
    skuggaVal: 0,
    proj: null,         // projektet (0.13.0), se blocket Projektet
    projektKlar: false, // sant när projektet är inläst vid start; först då sparas ändringar
  };

  // ------------------------------------------------------------------
  // Lagring (fungerar även om webbläsaren spärrar den)
  // ------------------------------------------------------------------
  const lager = {
    las(typ, nyckel) { try { return JSON.parse(window[typ].getItem(nyckel)); } catch (e) { return null; } },
    spara(typ, nyckel, v) { try { window[typ].setItem(nyckel, JSON.stringify(v)); } catch (e) { /* ignoreras */ } planeraSpara(); },
    ta(typ, nyckel) { try { window[typ].removeItem(nyckel); } catch (e) { /* ignoreras */ } planeraSpara(); },
  };
  const farg = n => Tema.farg(n);

  // ------------------------------------------------------------------
  // Karta och bakgrunder
  // ------------------------------------------------------------------
  const KONF = window.TERRANG_KONFIG || {};
  // läget utan konto (0.17.10): ägarens provnyckel ur ?puprov=… sparas i webbläsaren och tas bort ur adressen
  if (typeof Pu !== 'undefined') Pu.lasProvnyckel();
  if (typeof Nvdb !== 'undefined') { Nvdb.lasProv(); if (Nvdb.adress() && $('vag-kalla')) $('vag-kalla').textContent = 'NVDB och OpenStreetMap'; }   // ?nvdb=prov (0.17.12)
  const karta = L.map('karta', { zoomSnap: 0.5, preferCanvas: true, maxZoom: 19 }).fitBounds([[55.2, 10.9], [69.1, 24.2]]);
  if (window.TERRANG_TEST) { window.TERRANG_TEST.karta = karta; window.TERRANG_TEST.senaste = () => state.senaste; }   // testkrokar: kartan och det senaste underlaget i gränssnittstesterna
  if (window.TERRANG_TEST) {   // testkrokar för sol på fasaderna (0.15.0): höjden på en byggnad, platsen till cad-apa, projektet
    window.TERRANG_TEST.satVolymHojd = (i, h) => { state.volymer[i].takfot = h; sparaVolymer(); ritaVolymer(); nollstallResultat(); };
    window.TERRANG_TEST.platspaket = () => platspaket();
    window.TERRANG_TEST.byggProjekt = () => byggProjekt();
  }
  const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bidragsgivare';
  const inloggning = () => { const a = $('anv').value.trim(), l = $('losen').value; return a && l ? T.basicAuth(a, l) : null; };
  const BAKGRUNDER = [
    { id: 'osm', namn: 'KARTA', skapa: () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: OSM_ATTR }) },
    { id: 'otm', namn: 'TERRÄNG', skapa: () => L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      subdomains: 'abc', maxZoom: 19, maxNativeZoom: 17,
      attribution: `Kartdata: ${OSM_ATTR}, SRTM. Kartstil: © <a href="https://opentopomap.org">OpenTopoMap</a> (CC BY-SA)` }) },
    { id: 'lm', namn: 'LANTMÄTERIET' },
    { id: 'ingen', namn: 'INGEN', skapa: () => null },
  ];
  if (KONF.esriNyckel) {
    BAKGRUNDER.splice(3, 0, { id: 'foto', namn: 'FLYGFOTO', skapa: () => L.tileLayer(
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=' + encodeURIComponent(KONF.esriNyckel),
      { maxZoom: 19, attribution: 'Powered by <a href="https://www.esri.com">Esri</a>. Källor: Esri, Maxar, Earthstar Geographics' }) });
  }
  const bakgrundCache = {};
  let bakgrundLager = null, lmAuth = null;
  function bakgrundFor(id) {
    if (id === 'lm') {
      const a = inloggning();
      if (!a) return undefined;
      if (!bakgrundCache.lm || lmAuth !== a) {
        bakgrundCache.lm = Topowebb.leafletLager(L, a, { omvandla: T.omvandlare(4326, 3006).forward, fel: kartfel });
        lmAuth = a;
      }
      return bakgrundCache.lm;
    }
    if (!(id in bakgrundCache)) bakgrundCache[id] = BAKGRUNDER.find(b => b.id === id).skapa();
    return bakgrundCache[id];
  }
  let senasteKartfel = 0;
  function kartfel(e) {
    if (Date.now() - senasteKartfel < 5000) return;
    senasteKartfel = Date.now();
    lagerpanelMeddelande(e instanceof T.InloggningsFel ? e.message : 'Lantmäteriets karta kunde inte visas: ' + e.message);
  }
  function valjBakgrund(id, tyst) {
    if (!BAKGRUNDER.some(b => b.id === id)) id = 'osm';
    const ny = bakgrundFor(id);
    if (ny === undefined) {
      if (!tyst) lagerpanelMeddelande('Fyll i inloggningen till Lantmäteriet (steg 01 Plats) för att visa deras karta.');
      if (state.bakgrund === id) id = 'osm'; else return false;
      return valjBakgrund(id, true);
    }
    if (bakgrundLager && bakgrundLager !== ny) bakgrundLager.remove();
    bakgrundLager = ny;
    if (ny && !karta.hasLayer(ny)) { ny.addTo(karta); ny.bringToBack(); }
    state.bakgrund = id;
    lager.spara('localStorage', 'terrang-bakgrund', id);
    ritaValjare();
    passar();
    return true;
  }

  // testkrok: skärmpunkt för en lat/lng (används av de automatiska testerna)
  window.__punkt = ll => { const p = karta.latLngToContainerPoint(ll), r = karta.getContainer().getBoundingClientRect(); return [r.left + p.x, r.top + p.y]; };
  // Höjdkurvorna och laserpunkterna ritas på egna canvas i ett eget lager under resultaten, som inte tar musen
  // (0.16.4, BÖ): en canvas tar alla mushändelser över hela kartan, och låg kurvornas canvas ovanpå de andra
  // kom ingen info upp när man höll över skydd, byggnader och annat. Höjdpunkterna ritas med kartans vanliga
  // canvas, eftersom de har info. Egna canvas skapas en gång; skapades de vid varje Skapa lades en ny canvas
  // ovanpå de andra varje gång och tog musen från ramen (AT).
  karta.createPane('ickeMusPane');
  Object.assign(karta.getPane('ickeMusPane').style, { zIndex: 390, pointerEvents: 'none' });
  const kurvRitare = L.canvas({ padding: 0.5, pane: 'ickeMusPane' });
  const laserRitare = L.canvas({ padding: 0.3, pane: 'ickeMusPane' });

  const tillLatLng = (epsg) => {
    const f = T.omvandlare(epsg, 4326).forward;
    return p => { const [lon, lat] = f(p); return [lat, lon]; };
  };
  const franLatLng = (epsg) => {
    const f = T.omvandlare(4326, epsg).forward;
    return ([lat, lon]) => f([lon, lat]);
  };

  // --- kontroller: 90°-läge, skala med nordpil, lagerpanel
  const Knapp = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const d = L.DomUtil.create('div', 'leaflet-bar');
      const b = L.DomUtil.create('button', 'karta-knapp', d);
      b.type = 'button'; b.id = 'ortho'; b.textContent = '90°';
      b.title = 'Sektioner längs koordinataxlarna (eller håll in Shift)';
      b.setAttribute('aria-label', 'Ortogonalt läge: sektioner längs koordinataxlarna');
      b.setAttribute('aria-pressed', 'false');
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.on(b, 'click', () => { state.ortho = !state.ortho; b.setAttribute('aria-pressed', String(state.ortho)); });
      return d;
    },
  });
  new Knapp().addTo(karta);
  const SkalRuta = L.Control.extend({
    options: { position: 'bottomleft' },
    onAdd(m) {
      const d = L.DomUtil.create('div', 'skala-ruta');
      d.innerHTML = '<svg viewBox="0 0 16 28" role="img" aria-label="Norr uppåt"><path d="M8 2 L14 20 L8 16 L2 20 Z" fill="none" stroke="currentColor" stroke-width="1.3"/><text x="8" y="27" font-size="8" text-anchor="middle" fill="currentColor">N</text></svg>';
      const sk = L.control.scale({ imperial: false, maxWidth: 120 });
      sk._map = m;
      d.append(sk.onAdd(m));
      return d;
    },
  });
  new SkalRuta().addTo(karta);

  // --- resultatlager som visas på kartan och i utskriften
  // [id, namn, symbol, färg, grupp]
  const RES = [
    ['kurvor', 'Höjdkurvor', 'linje', 'sw-kurva', 'u'], ['hojdpunkter', 'Höjdpunkter', 'ring', 'annot', 'u'], ['byggnader', 'Byggnader', 'yta', 'sw-byggnad', 'u'], ['fastigheter', 'Fastighetsgränser', 'linje', 'sw-fastighet', 'u'], ['marktacke', 'Marktäcke', 'yta', 'sw-mark', 'u'], ['ortofoto', 'Ortofoto', 'yta', 'sw-orto', 'u'],
    ['hom', 'Höjd över mark', 'yta', 'sw-hom', 'u'], ['trad', 'Träd', 'ring', 'sw-trad', 'u'], 
    ['vagar', 'Vägar', 'linje', 'sw-vag', 'u'], ['gangvagar', 'Gång- och cykelvägar', 'linje', 'sw-vag-gang', 'u'], ['laser', 'Laserpunkter', 'yta', 'sw-skugga', 'u'],
    ['lutning', 'Lutning', 'yta', 'sw-lutning', 'a'], ['skyfall', 'Skyfall', 'yta', 'sw-skyfall', 'a'], ['skugga', 'Skugga', 'yta', 'sw-skugga', 'a'],
    ['lamningar', 'Lämningar (RAÄ)', 'ring', 'sw-lamning', 'a'], ['natur', 'Skyddad natur', 'linje', 'sw-natur', 'a'], ['strandskydd', 'Strandskydd (indikation)', 'linje', 'sw-strand', 'a'], ['oversvamning', 'Översvämning', 'yta', 'sw-skyfall', 'a'],
  ];
  const GRUPPER = { u: 'UNDERLAG', a: 'ANALYS', s: 'SKISS' };
  const TRAD_VID_HUS = 1;   // meter: träd så nära en byggnad räknas som byggnaden
  const UTSKRIVBARA = new Set(['ortofoto', 'kurvor', 'byggnader', 'fastigheter', 'marktacke', 'hom', 'skugga', 'trad', 'vagar', 'gangvagar', 'sektioner', 'hojdpunkter', 'lutning', 'skyfall', 'volymer']);
  const resultat = {};
  karta.createPane('ortofotoPane').style.zIndex = 350;      // under kurvor och andra resultat
  // Ramen och greppet att dra i ligger över resultaten (AT): kartlager som ritas på en egen
  // canvas (laserpunkter, skyfall) lade sig annars ovanpå greppet efter några Skapa.
  karta.createPane('ramPane').style.zIndex = 450;
  const ramRitare = L.svg({ pane: 'ramPane', padding: 0.5 });
  const dolda = new Set(lager.las('localStorage', 'terrang-dolda-lager') || []);
  const synlig = id => !dolda.has(id);
  function visaResultatLager(id, lagerObj, stil) {
    if (resultat[id]) { resultat[id].lager.remove(); delete resultat[id]; }
    if (lagerObj) {
      resultat[id] = { lager: lagerObj, stil };
      if (synlig(id)) lagerObj.addTo(karta);
    }
    ritaLagerlista();
  }
  function satSynlig(id, pa) {
    if (pa) dolda.delete(id); else dolda.add(id);
    lager.spara('localStorage', 'terrang-dolda-lager', [...dolda]);
    const o = id === 'sektioner' ? sektionLager : id === 'volymer' ? volymLager : resultat[id] && resultat[id].lager;
    if (o) { if (pa) o.addTo(karta); else o.remove(); }
  }

  // --- lagerpanelen
  const Lagerpanel = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const d = L.DomUtil.create('section', 'lagerpanel');
      d.setAttribute('aria-label', 'Karta och lager');
      d.innerHTML = `
        <div class="rubrikrad"><h2>KARTA OCH LAGER</h2><button type="button" class="fall" id="lp-fall" aria-expanded="true" aria-controls="lp-innehall">Dölj</button></div>
        <div class="innehall" id="lp-innehall">
          <span class="etikett" id="lp-bg-r">BAKGRUND</span>
          <div class="seg fyra" role="radiogroup" aria-labelledby="lp-bg-r" id="lp-bakgrund"></div>
          <p class="hjalp" id="lp-medd" hidden></p>
          <span class="etikett">LAGER</span>
          <div class="lager-lista" id="lp-lager"></div>
          <button type="button" class="knapp" id="lp-skriv" aria-expanded="false" aria-controls="lp-utskrift" disabled>SKRIV UT I SKALA</button>
          <div class="utskriftsruta" id="lp-utskrift" hidden>
            <div class="falt-rad"><label for="pr-format">Format</label>
              <select id="pr-format"><option value="a4">A4</option><option value="a3" selected>A3</option><option value="a2">A2</option><option value="a1">A1</option></select></div>
            <div class="falt-rad"><label for="pr-orient">Riktning</label>
              <select id="pr-orient"><option value="1">Liggande</option><option value="0">Stående</option></select></div>
            <div class="falt-rad"><label for="pr-skala">Skala</label>
              <select id="pr-skala"><option value="100">1:100</option><option value="200">1:200</option><option value="250">1:250</option><option value="400">1:400</option><option value="500">1:500</option><option value="1000">1:1000</option><option value="2000">1:2000</option><option value="5000">1:5000</option></select></div>
            <div class="falt-rad" id="pr-bg-rad" hidden><label for="pr-bg">Bakgrund</label>
              <select id="pr-bg"><option value="farg">Nedtonad</option><option value="gra">Gråskala</option><option value="ingen">Full färg</option></select></div>
            <label class="kryss"><input type="checkbox" id="pr-siffror" checked> Höjdsiffror</label>
            <label class="kryss"><input type="checkbox" id="pr-rutnat" checked> Koordinatkryss</label>
            <label class="kryss"><input type="checkbox" id="pr-noll" checked> Nollpunkt</label>
            <p class="hjalp" id="pr-passar"></p>
            <p class="hjalp" id="pr-bg-info"></p>
            <button type="button" class="knapp primar" id="pr-skapa">SKAPA PDF</button>
            <p class="hjalp">Utskriften visar lagren som är på. Skriv ut i verklig storlek (100 %).</p>
          </div>
        </div>`;
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.disableScrollPropagation(d);
      return d;
    },
  });
  const lagerpanel = new Lagerpanel().addTo(karta).getContainer();
  const panelHojd = () => { lagerpanel.style.maxHeight = Math.max(160, karta.getSize().y - 50) + 'px'; };
  panelHojd(); karta.on('resize', panelHojd);
  if (window.innerWidth < 760) { lagerpanel.classList.add('ihop'); $('lp-fall').textContent = 'Visa'; $('lp-fall').setAttribute('aria-expanded', 'false'); }
  $('lp-fall').addEventListener('click', () => {
    const ihop = lagerpanel.classList.toggle('ihop');
    $('lp-fall').textContent = ihop ? 'Visa' : 'Dölj';
    $('lp-fall').setAttribute('aria-expanded', String(!ihop));
  });
  function lagerpanelMeddelande(t) {
    const p = $('lp-medd');
    p.textContent = t || ''; p.hidden = !t;
    if (t) { lagerpanel.classList.remove('ihop'); setTimeout(() => { if (p.textContent === t) p.hidden = true; }, 9000); }
  }
  function segKnappar(el, val, aktiv, vid) {
    el.innerHTML = '';
    val.forEach(([id, namn]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(id === aktiv)); b.textContent = namn;
      b.addEventListener('click', () => vid(id));
      el.append(b);
    });
  }
  function ritaValjare() {
    segKnappar($('lp-bakgrund'), BAKGRUNDER.map(b => [b.id, b.namn]), state.bakgrund, id => valjBakgrund(id));
  }
  function ritaLagerlista() {
    const el = $('lp-lager');
    el.innerHTML = '';
    const rader = RES.filter(([id]) => resultat[id]);
    if (state.sektioner && state.sektioner.length) rader.push(['sektioner', 'Sektioner', 'linje', 'annot', 'u']);
    if (state.volymer && state.volymer.length) rader.push(['volymer', 'Volymer', 'yta', 'annot', 's']);
    if (!rader.length) { el.innerHTML = '<p class="tom">Lagren visas här när underlaget är skapat.</p>'; }
    rader.sort((a, b) => 'uas'.indexOf(a[4]) - 'uas'.indexOf(b[4]));
    let grupp = null;
    for (const [id, namn, form, sw, gr] of rader) {
      if (gr !== grupp) {
        grupp = gr;
        const h = document.createElement('span'); h.className = 'etikett lager-grupp'; h.textContent = GRUPPER[gr];
        el.append(h);
      }
      const rad = document.createElement('div');
      rad.className = 'lager-rad';
      rad.innerHTML = `<label><input type="checkbox" ${synlig(id) ? 'checked' : ''}><span class="sw ${form}" style="${form === 'yta' ? 'background' : form === 'linje' ? 'border-top-color' : 'border-color'}: var(--${sw})"></span>${esc(namn)}</label>`;
      rad.querySelector('input').addEventListener('change', e => satSynlig(id, e.target.checked));
      if (id === 'skugga' && state.senaste && state.senaste.skuggor && state.senaste.skuggor.length > 1) {
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Tidpunkt för skuggan');
        state.senaste.skuggor.forEach((t, i) => {
          const o = document.createElement('option');
          o.value = i; o.textContent = `${KORT_DATUM[t.k]} ${t.etikett.replace(':', '.')}`; o.selected = i === state.skuggaVal;
          sel.append(o);
        });
        sel.addEventListener('change', () => { state.skuggaVal = +sel.value; visaSkugga(); });
        rad.append(sel);
      }
      el.append(rad);
    }
    $('lp-skriv').disabled = !state.senaste;
    if (!state.senaste && utskriftsram) visaUtskriftsram();
  }
  const KORT_DATUM = { mars: '20 mar', juni: '21 jun', sept: '23 sep', dec: '21 dec' };
  document.addEventListener('temabyte', () => {
    ritaValjare();
    if (utskriftsram) utskriftsram.linje.setStyle({ color: farg('annot') });
    if (utsnittLager) utsnittLager.setStyle({ color: farg('ram') });
    ritaSektioner();
    Object.values(resultat).forEach(r => { if (r.stil) r.stil(); });
  });
  // ------------------------------------------------------------------
  // Koordinatsystem
  // ------------------------------------------------------------------
  const zonVal = $('zon');
  [...T.ZONER.filter(z => z.epsg !== 3006).sort((a, b) => a.lon0 - b.lon0), T.zon(3006)].forEach(z => {
    const o = document.createElement('option');
    o.value = z.epsg;
    o.textContent = z.epsg === 3006 ? 'SWEREF 99 TM (rikstäckande)' : z.namn;
    zonVal.append(o);
  });
  zonVal.value = state.epsg;

  fetch('data/kommuner.json').then(r => r.json()).then(d => { state.kommuner = d.features; }).catch(() => {});

  function iRing(pt, ring) {
    let inne = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inne = !inne;
    }
    return inne;
  }
  function hittaKommun(lon, lat) {
    if (!state.kommuner) return null;
    for (const f of state.kommuner) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const p of polys) {
        if (iRing([lon, lat], p[0]) && !p.slice(1).some(h => iRing([lon, lat], h))) return f.properties;
      }
    }
    return null;
  }

  /** Kommunkoder som utsnittet berör (hörn, kantmitter och mitt). */
  function kommunerIUtsnitt() {
    if (!state.utsnitt || !state.kommuner) return [];
    const r = state.utsnitt, t = tillLatLng(state.epsg), koder = new Set();
    const xs = [r.xmin, (r.xmin + r.xmax) / 2, r.xmax], ys = [r.ymin, (r.ymin + r.ymax) / 2, r.ymax];
    xs.forEach(x => ys.forEach(y => {
      const [lat, lon] = t([x, y]);
      const k = hittaKommun(lon, lat);
      if (k) koder.add(k.kod);
    }));
    return [...koder];
  }

  /** Uppdaterar kommunen efter inskrivna koordinater, utan att byta koordinatsystem. */
  function uppdateraKommun() {
    const [s0, w0] = state.geo[0], [n0, e0] = state.geo[1];
    const k = hittaKommun((w0 + e0) / 2, (s0 + n0) / 2);
    state.kommun = k;
    if (k && k.epsg && k.epsg !== state.epsg)
      $('zon-hjalp').textContent = `Området ligger i ${k.namn} kommun, som normalt använder ${T.zon(k.epsg).namn}. Kontrollera mot grundkartan.`;
    else if (k && k.epsg) $('zon-hjalp').textContent = `${T.zon(state.epsg).namn} är förslaget för ${k.namn} kommun. Kontrollera mot grundkartan.`;
  }

  function foreslaZon(lat, lon) {
    const k = hittaKommun(lon, lat);
    const forra = state.kommun && state.kommun.namn;
    state.kommun = k;
    let epsg, text;
    if (k && k.epsg) {
      epsg = k.epsg;
      text = `Förslag för ${k.namn} kommun. Kontrollera mot kommunens grundkarta.`;
    } else if (k) {
      epsg = T.narmasteZon(lon, [3015, 3016, 3017, 3018]);
      text = `${k.namn} kommun använder flera zoner. Det här är zonen närmast platsen – kontrollera mot grundkartan.`;
    } else {
      epsg = T.narmasteZon(lon);
      text = 'Kunde inte avgöra kommunen. Zonen närmast platsen är vald – kontrollera mot grundkartan.';
    }
    if (!state.zonManuell || (k && k.namn) !== forra) {
      state.zonManuell = false;
      state.epsg = epsg;
      zonVal.value = epsg;
      $('zon-hjalp').textContent = text;
    }
  }

  zonVal.addEventListener('change', () => {
    state.zonManuell = true;
    state.epsg = Number(zonVal.value);
    $('zon-hjalp').textContent = state.kommun && state.kommun.epsg && state.kommun.epsg !== state.epsg
      ? `Du har valt ett annat system än förslaget för ${state.kommun.namn} kommun (${T.zon(state.kommun.epsg).namn}).`
      : 'Valt manuellt.';
    if (state.geo) beraknaUtsnitt();
  });

  // ------------------------------------------------------------------
  // Utsnitt
  // ------------------------------------------------------------------
  function beraknaUtsnitt() {
    const f = franLatLng(state.epsg);
    const [s, w] = state.geo[0], [n, e] = state.geo[1];
    const pts = [[s, w], [s, e], [n, e], [n, w]].map(f);
    state.utsnitt = T.avrunda({
      xmin: Math.min(...pts.map(p => p[0])), xmax: Math.max(...pts.map(p => p[0])),
      ymin: Math.min(...pts.map(p => p[1])), ymax: Math.max(...pts.map(p => p[1])),
    }, STEG);
    visaUtsnitt();
  }

  function satGeoFranUtsnitt() {
    const t = tillLatLng(state.epsg), r = state.utsnitt;
    const pts = [[r.xmin, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax], [r.xmax, r.ymin]].map(t);
    state.geo = [[Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1]))],
                 [Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))]];
  }

  // --- grafik: ram, handtag, kryssruta, mått och nollpunkt
  let utsnittLager = null, stangMarkor = null, nollMarkor = null, ramGrepp = null;
  const handtag = {}, matt = {};
  const svgHandtag = v => v
    ? '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="M3 7.5 l3 -3 l3 3 M3 12.5 l3 3 l3 -3"/></svg>'
    : '<svg viewBox="0 0 20 12" aria-hidden="true"><path d="M7.5 3 l-3 3 l3 3 M12.5 3 l3 3 l-3 3"/></svg>';
  function nyttHandtag(kant) {
    const v = kant === 'n' || kant === 's';
    const m = L.marker([0, 0], {
      draggable: true, keyboard: false, zIndexOffset: 1000, title: 'Dra för att ändra storleken',
      icon: L.divIcon({ className: 'handtag-wrap ' + (v ? 'ns' : 'ew'), html: `<div class="handtag ${v ? 'v' : 'h'}">${svgHandtag(v)}</div>`, iconSize: v ? [24, 30] : [30, 24], iconAnchor: v ? [12, 15] : [15, 12] }),
    });
    m.on('drag', e => {
      const [x, y] = franLatLng(state.epsg)([e.latlng.lat, e.latlng.lng]);
      const r = { ...state.utsnitt }, snap = q => Math.round(q / STEG) * STEG;
      if (kant === 'n') r.ymax = Math.max(r.ymin + STEG, snap(y));
      if (kant === 's') r.ymin = Math.min(r.ymax - STEG, snap(y));
      if (kant === 'o') r.xmax = Math.max(r.xmin + STEG, snap(x));
      if (kant === 'v') r.xmin = Math.min(r.xmax - STEG, snap(x));
      state.utsnitt = r; state.mitt = null;
      ritaUtsnittsGrafik(kant);
      $('storlek-text').textContent = `${fmt(r.xmax - r.xmin)} × ${fmt(r.ymax - r.ymin)} m`;
      visaLatLon();
    });
    m.on('dragend', () => { satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt(); });
    return m;
  }
  /** Ramen går inte att ändra när området är låst eller medan underlaget skapas (0.16.3, C1). */
  const ramLast = () => state.last || !!state.skapar;
  /** Flytta hela området genom att dra i ramen. Kanterna stannar på jämna STEG. */
  let ramDrag = null;
  function startaRamDrag(e) {
    if (ritar || punktlage || !state.utsnitt || ramLast()) return;
    if (e.originalEvent && e.originalEvent.button) return;
    L.DomEvent.stop(e);
    const p0 = franLatLng(state.epsg)([e.latlng.lat, e.latlng.lng]);
    ramDrag = { p0, r0: { ...state.utsnitt }, mitt0: state.mitt ? state.mitt.slice() : null, flyttad: false };
    karta.dragging.disable();
    document.body.classList.add('ramdrag');
    karta.on('mousemove', ramFlytt);
    document.addEventListener('mouseup', ramSlut, { once: true });
  }
  function ramFlytt(e) {
    if (!ramDrag) return;
    const [x, y] = franLatLng(state.epsg)([e.latlng.lat, e.latlng.lng]);
    const dx = Math.round((x - ramDrag.p0[0]) / STEG) * STEG, dy = Math.round((y - ramDrag.p0[1]) / STEG) * STEG;
    const r0 = ramDrag.r0;
    if (dx === state.utsnitt.xmin - r0.xmin && dy === state.utsnitt.ymin - r0.ymin) return;
    state.utsnitt = { xmin: r0.xmin + dx, xmax: r0.xmax + dx, ymin: r0.ymin + dy, ymax: r0.ymax + dy };
    if (ramDrag.mitt0) state.mitt = [ramDrag.mitt0[0] + dx, ramDrag.mitt0[1] + dy];
    ramDrag.flyttad = true;
    ritaUtsnittsGrafik();
    visaLatLon();
  }
  function ramSlut() {
    karta.off('mousemove', ramFlytt);
    karta.dragging.enable();
    document.body.classList.remove('ramdrag');
    const flyttad = ramDrag && ramDrag.flyttad;
    ramDrag = null;
    if (flyttad) { satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt(); }
  }
  function rensaUtsnittsGrafik() {
    [utsnittLager, ramGrepp, stangMarkor, nollMarkor, ...Object.values(handtag), ...Object.values(matt)].forEach(o => { if (o) o.remove(); });
  }
  /** Ritar ram, handtag, kryssruta, mått och nollpunkt. utom = handtaget som dras just nu. */
  function ritaUtsnittsGrafik(utom) {
    const r = state.utsnitt;
    if (!r) { rensaUtsnittsGrafik(); return; }
    const t = tillLatLng(state.epsg);
    const poly = T.kantlinje(r).map(t);
    if (!utsnittLager) utsnittLager = L.polygon(poly, { pane: 'ramPane', renderer: ramRitare, color: farg('ram'), weight: 1.2, fill: false, interactive: false });
    else utsnittLager.setLatLngs(poly).setStyle({ color: farg('ram') });
    if (!karta.hasLayer(utsnittLager)) utsnittLager.addTo(karta);
    // en osynlig, bred linje längs ramen som går att gripa och dra i (0.12.0)
    if (!ramGrepp) {
      ramGrepp = L.polygon(poly, { pane: 'ramPane', renderer: ramRitare, color: '#000', opacity: 0, weight: 16, fill: false, interactive: true, bubblingMouseEvents: false });
      ramGrepp.on('mousedown', startaRamDrag);
    } else ramGrepp.setLatLngs(poly);
    if (!karta.hasLayer(ramGrepp) && !ramLast()) ramGrepp.addTo(karta);
    if (ramLast()) ramGrepp.remove();
    const mx = (r.xmin + r.xmax) / 2, my = (r.ymin + r.ymax) / 2;
    const pos = { n: [mx, r.ymax], s: [mx, r.ymin], v: [r.xmin, my], o: [r.xmax, my] };
    for (const k of ['n', 's', 'v', 'o']) {
      if (!handtag[k]) handtag[k] = nyttHandtag(k);
      if (k !== utom) handtag[k].setLatLng(t(pos[k]));
      if (ramLast()) handtag[k].remove();
      else if (!karta.hasLayer(handtag[k])) handtag[k].addTo(karta);
    }
    // kryssrutan sitter i ramens övre högra innerhörn
    if (!stangMarkor) {
      stangMarkor = L.marker([0, 0], {
        keyboard: false, zIndexOffset: 1100, title: 'Ta bort markeringen',
        icon: L.divIcon({ className: '', html: '<button type="button" class="stang-utsnitt" aria-label="Ta bort markeringen"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5 l7 7 M8.5 1.5 l-7 7"/></svg></button>', iconSize: [16, 16], iconAnchor: [16, 0] }),
      });
      stangMarkor.on('click', rensaUtsnitt);
    }
    stangMarkor.setLatLng(t([r.xmax, r.ymax]));
    if (ramLast()) stangMarkor.remove();
    else if (!karta.hasLayer(stangMarkor)) stangMarkor.addTo(karta);
    // mått utan decimaler: bredden ovanför ramen, höjden till höger
    const mattIkon = (txt, klass) => L.divIcon({ className: '', html: `<span class="matt ${klass}">${txt}</span>`, iconSize: [0, 0] });
    if (!matt.b) matt.b = L.marker([0, 0], { interactive: false, keyboard: false });
    if (!matt.h) matt.h = L.marker([0, 0], { interactive: false, keyboard: false });
    matt.b.setIcon(mattIkon(fmt(r.xmax - r.xmin), 'ovan')).setLatLng(t([mx, r.ymax]));
    matt.h.setIcon(mattIkon(fmt(r.ymax - r.ymin), 'hoger')).setLatLng(t([r.xmax, my]));
    [matt.b, matt.h].forEach(m => { if (!karta.hasLayer(m)) m.addTo(karta); });
    ritaNollpunkt();
  }
  /** Nollpunkten: hårkors i ring och koordinaterna på två rader. */
  function ritaNollpunkt() {
    if (!state.utsnitt) { if (nollMarkor) nollMarkor.remove(); return; }
    const np = lasNollpunkt();
    const x = np.ok && np.varde ? np.varde.x : state.utsnitt.xmin, y = np.ok && np.varde ? np.varde.y : state.utsnitt.ymin;
    const ikon = L.divIcon({
      className: '', iconSize: [30, 30], iconAnchor: [15, 15],
      html: `<div class="nollpunkt" title="Lokal nollpunkt"><svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="6"/><path d="M1 15 H29 M15 1 V29"/></svg><div class="text">X = ${fmt(x, x % 1 ? 3 : 0)}<br>Y = ${fmt(y, y % 1 ? 3 : 0)}</div></div>`,
    });
    if (!nollMarkor) nollMarkor = L.marker([0, 0], { interactive: false, keyboard: false, zIndexOffset: 500 });
    nollMarkor.setIcon(ikon).setLatLng(tillLatLng(state.epsg)([x, y]));
    if (!karta.hasLayer(nollMarkor)) nollMarkor.addTo(karta);
  }
  function rensaUtsnitt() {
    state.utsnitt = null; state.geo = null;
    if (state.last) satLas(false);
    if (typeof Hamtminne !== 'undefined') Hamtminne.tom();
    $('koord-kopiera').hidden = true;
    $('kopiera-projektlank').disabled = true;
    rensaUtsnittsGrafik();
    nollstallResultat();
    $('utsnitt').hidden = true;
    $('ladda-sol').disabled = true;
    $('skapa').disabled = true;
    $('steg-omrade').classList.remove('klar');
    ritKnapp.textContent = 'Rita område på kartan';
    visaStatus('Välj ett område för att börja.');
    planeraSpara(); flaggaUtanfor();
  }

  /**
   * Låst område (AY): ramen går inte att dra, handtagen och krysset är borta och det går inte att
   * rita om eller skriva in nya hörn förrän man låser upp. Det hämtade underlaget används igen
   * vid nästa Skapa så länge området är detsamma (Hamtminne nedan).
   */
  function satLas(pa) {
    state.last = !!pa && !!state.utsnitt;
    if (state.last) { if (ritar) satRitlage(false); if (punktlage) satPunktlage(false); }
    document.body.classList.toggle('omrade-last', state.last);
    const k = $('las-omrade');
    k.setAttribute('aria-pressed', String(state.last));
    k.textContent = state.last ? 'Lås upp området' : 'Lås området';
    $('las-hjalp').textContent = state.last
      ? 'Området är låst och flyttas inte av misstag när du drar i kartan. Det underlag som redan är hämtat används igen när du skapar på nytt.'
      : 'Lås området när det ligger rätt, så flyttas det inte av misstag.';
    ['rita', 'punkt-radie', 'radie', 'xmin', 'xmax', 'ymin', 'ymax', 'koord-klistra', 'zon'].forEach(id => { const el = $(id); if (el) el.disabled = state.last; });
    ritaUtsnittsGrafik();
    planeraSpara();
  }
  $('las-omrade').addEventListener('click', () => satLas(!state.last));

  function visaUtsnitt() {
    const r = state.utsnitt;
    if (!r) return;
    ritaUtsnittsGrafik();
    $('koord-kopiera').hidden = false;
    sparaUtsnittForBestallning();
    $('kopiera-projektlank').disabled = false;
    if (state.volymEpsg && state.volymEpsg !== state.epsg) ritaVolymer();   // ett annat system: räkna om volymerna
    planeraSpara(); flaggaUtanfor();
    if (typeof uppdateraMobil === 'function') setTimeout(uppdateraMobil, 0);
    const b = r.xmax - r.xmin, h = r.ymax - r.ymin;
    $('utsnitt').hidden = false;
    $('ladda-sol').disabled = false;
    if (!ritar) ritKnapp.textContent = 'Rita om området';
    $('steg-omrade').classList.add('klar');
    $('steg-zon').classList.add('klar');
    $('zon-namn-kort').textContent = T.zon(state.epsg).namn;
    $('np-hjalp').textContent = `Ange projektets nollpunkt i ${T.zon(state.epsg).namn}. Z dras av från alla höjder i de lokala filerna, så att till exempel färdigt golv kan bli 0.`;
    ['xmin', 'xmax', 'ymin', 'ymax'].forEach(k => { $(k).value = r[k]; });
    const area = b * h;
    $('storlek-text').textContent = `${fmt(b)} × ${fmt(h)} m` + (area >= 1e6 ? ` (${fmt(area / 1e6, 2)} km²)` : '') + (state.kommun ? `  ·  ${state.kommun.namn}` : '');
    visaLatLon();
    nollstallResultat();
    if (state.projektKlar) sammanfatta();   // knappen: nytt område = inte "igen"
    if (area > MAX_AREA) {
      visaStatus(`Området är för stort. Högst ${fmt(MAX_AREA / 1e6)} km² går att hämta på en gång.`, true);
      $('skapa').disabled = true;
    } else {
      visaStatus(area > STOR_AREA ? 'Stort område – det kan ta en halv minut eller mer.' : 'Klart att skapa underlag.');
      $('skapa').disabled = !!state.skapar;   // inte upplåst mitt i en körning (0.16.3, C1)
    }
  }

  ['xmin', 'xmax', 'ymin', 'ymax'].forEach(k => $(k).addEventListener('change', () => {
    state.mitt = null;
    const v = {};
    for (const n of ['xmin', 'xmax', 'ymin', 'ymax']) {
      v[n] = parseFloat(String($(n).value).replace(',', '.').replace(/\s/g, ''));
      if (!isFinite(v[n])) { visaUtsnitt(); return; }
    }
    if (v.xmax < v.xmin) [v.xmin, v.xmax] = [v.xmax, v.xmin];
    if (v.ymax < v.ymin) [v.ymin, v.ymax] = [v.ymax, v.ymin];
    state.utsnitt = T.avrunda(v, STEG);
    satGeoFranUtsnitt();
    uppdateraKommun();
    visaUtsnitt();
    visaPaKartan();
  }));

  let visaTimer = 0;
  function visaPaKartan() {
    clearTimeout(visaTimer);
    visaTimer = setTimeout(passaKartan, 250);
  }
  function passaKartan() {
    karta.stop();
    if (utsnittLager) karta.fitBounds(utsnittLager.getBounds(), { paddingTopLeft: [70, 60], paddingBottomRight: [60 + panelBredd(), 60], maxZoom: 18 });
  }
  /** Hur mycket av kartans högra del lagerpanelen täcker. */
  function panelBredd() {
    const p = document.querySelector('.lagerpanel');
    if (!p) return 0;
    const k = karta.getContainer().getBoundingClientRect(), r = p.getBoundingClientRect();
    if (!r.width || r.height > k.height * 0.9) return 0;
    const w = k.right - r.left;
    return w > 0 && w < k.width * 0.5 ? w : 0;
  }

  // --- kopiera och klistra in hörnens koordinater
  function koordinatText() {
    const r = state.utsnitt, projekt = $('projekt').value.trim();
    return [projekt ? `Höjdkurvor – ${projekt}` : 'Höjdkurvor', `${T.zon(state.epsg).namn} (EPSG:${state.epsg})`,
      `Väst ${r.xmin}`, `Öst ${r.xmax}`, `Syd ${r.ymin}`, `Nord ${r.ymax}`].join('\n');
  }
  /** Sparar utsnittet så att sidan Beställ kan hämta det. */
  function sparaUtsnittForBestallning() {
    if (!state.utsnitt) return;
    lager.spara('localStorage', 'terrang-utsnitt', { epsg: state.epsg, system: T.zon(state.epsg).namn, r: state.utsnitt,
      projekt: $('projekt').value.trim(), kommun: state.kommun ? state.kommun.namn : '', text: koordinatText() });
  }
  $('projekt').addEventListener('change', sparaUtsnittForBestallning);
  /** Läser väst, öst, syd och nord ur fri text. Östvärden är under 5 000 000 och nordvärden över, så ordningen spelar ingen roll. */
  function lasKoordinater(text) {
    let epsg = null;
    const e = /EPSG\s*:?\s*(\d{4})/i.exec(text);
    if (e && T.ZONER.some(z => z.epsg === +e[1])) epsg = +e[1];
    if (!epsg) {
      const n = /SWEREF\s*99\s*(TM|\d{2}\s?\d{2})/i.exec(text);
      if (n) {
        const k = n[1].replace(/\s/g, '').toUpperCase();
        const z = T.ZONER.find(z => z.namn.replace(/\s/g, '').toUpperCase() === 'SWEREF99' + k);
        if (z) epsg = z.epsg;
      }
    }
    const tal = (text.replace(/EPSG\s*:?\s*\d{4}/gi, ' ').match(/\d{1,3}(?:[  ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g) || [])
      .map(t => parseFloat(t.replace(/[  ]/g, '').replace(',', '.'))).filter(v => v >= 10000);
    const ost = tal.filter(v => v < 5e6), nord = tal.filter(v => v >= 5e6);
    if (ost.length < 2 || nord.length < 2) return null;
    return { epsg, xmin: Math.min(ost[0], ost[1]), xmax: Math.max(ost[0], ost[1]), ymin: Math.min(nord[0], nord[1]), ymax: Math.max(nord[0], nord[1]) };
  }
  /** Ställer in utsnittet efter tolkade koordinater k i systemet epsg. */
  function anvandKoordinater(k, epsg) {
    if (epsg !== state.epsg) {
      state.epsg = epsg; zonVal.value = epsg;
    }
    state.zonManuell = true;
    $('zon-hjalp').textContent = `${T.zon(epsg).namn}, valt när koordinaterna klistrades in.`;
    for (const n of ['xmin', 'xmax', 'ymin', 'ymax']) $(n).value = k[n];
    $('xmin').dispatchEvent(new Event('change'));   // uppdaterar kommunen och säger till om systemet inte är kommunens
    $('koord-status').textContent = `Koordinaterna är inklistrade i ${T.zon(epsg).namn}.`;
  }
  async function kopieraText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* reserv nedan */ }
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.append(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    t.remove();
    return ok;
  }
  $('koord-kopiera').addEventListener('click', async () => {
    if (!state.utsnitt) return;
    const ok = await kopieraText(koordinatText());
    $('koord-status').textContent = ok ? 'Hörnens koordinater är kopierade.' : 'Kunde inte kopiera. Markera koordinaterna ovan och kopiera dem för hand.';
  });
  // --- dialogen Klistra in koordinater: text, kommun och koordinatsystem (0.7.0)
  const kd = { dlg: $('koorddialog'), k: null, kand: [] };
  [...T.ZONER.filter(z => z.epsg !== 3006).sort((a, b) => a.lon0 - b.lon0), T.zon(3006)].forEach(z => {
    const o = document.createElement('option');
    o.value = z.epsg; o.textContent = z.epsg === 3006 ? 'SWEREF 99 TM (rikstäckande)' : z.namn;
    $('kd-zon').append(o);
  });
  const sifferText = v => fmt(Math.round(v));
  /** Var mitten av de tolkade koordinaterna hamnar i det valda systemet. */
  function kdKontroll() {
    const k = kd.k, epsg = Number($('kd-zon').value), ut = $('kd-kontroll');
    $('kd-ok').disabled = !k;
    if (!k) { ut.textContent = ''; return; }
    const rad = T.tolkaZon((k.xmin + k.xmax) / 2, (k.ymin + k.ymax) / 2, hittaKommun).find(t => t.epsg === epsg);
    const namn = T.zon(epsg).namn;
    if (!state.kommuner) ut.textContent = `Läser in kommungränserna … Kontrollera att ${namn} stämmer.`;
    else if (!rad || !rad.kommun) ut.textContent = `I ${namn} hamnar området utanför Sveriges kommuner. Koordinaterna hör troligen till ett annat system.`;
    else if (rad.passar) ut.textContent = `I ${namn} hamnar området i ${rad.kommun.namn} kommun, som normalt använder just det systemet.`;
    else if (rad.kommun.epsg) ut.textContent = `I ${namn} hamnar området i ${rad.kommun.namn} kommun, som normalt använder ${T.zon(rad.kommun.epsg).namn}. Kontrollera att systemet stämmer.`;
    else ut.textContent = `I ${namn} hamnar området i ${rad.kommun.namn} kommun, som använder flera zoner. Kontrollera att systemet stämmer.`;
    const andra = (kd.kand || []).filter(t => t.epsg !== epsg);
    if (andra.length) ut.textContent += ` Koordinaterna passar också ${andra.map(t => `${T.zon(t.epsg).namn} (${t.kommun.namn} kommun)`).join(' och ')}. Välj den kommun som gäller.`;
  }
  /** Tolkar texten och föreslår system: det som står i texten, annars ett som passar kommunen där området hamnar. */
  function kdTolka() {
    const text = $('kd-text').value, k = text.trim() ? lasKoordinater(text) : null;
    kd.k = k; kd.kand = [];
    if (!k) {
      $('kd-tolkat').textContent = text.trim() ? 'Hittade inte fyra koordinater i texten. Två östvärden och två nordvärden behövs.'
        : 'Klistra in med Ctrl+V (Cmd+V på Mac). Två östvärden och två nordvärden behövs.';
      kdKontroll();
      return;
    }
    $('kd-tolkat').textContent = `Väst ${sifferText(k.xmin)}, öst ${sifferText(k.xmax)}, syd ${sifferText(k.ymin)}, nord ${sifferText(k.ymax)}: ${fmt(k.xmax - k.xmin)} × ${fmt(k.ymax - k.ymin)} m.`;
    let epsg = k.epsg, kommun = null;
    kd.kand = state.kommuner ? T.tolkaZon((k.xmin + k.xmax) / 2, (k.ymin + k.ymax) / 2, hittaKommun).filter(t => t.passar && t.epsg !== 3006) : [];
    if (!epsg && kd.kand.length) {
      const kand = kd.kand;
      const val = kand.find(t => state.kommun && t.kommun.kod === state.kommun.kod) || kand.find(t => t.epsg === state.epsg) || kand[0];
      if (val) { epsg = val.epsg; kommun = val.kommun; }
    }
    if (epsg) {
      $('kd-zon').value = epsg;
      if (!kommun) { const rad = T.tolkaZon((k.xmin + k.xmax) / 2, (k.ymin + k.ymax) / 2, hittaKommun).find(t => t.epsg === epsg); kommun = rad && rad.kommun; }
      $('kd-kommun').value = kommun ? kommun.kod : '';
    }
    kdKontroll();
    if (k.epsg) $('kd-kontroll').textContent = `${T.zon(k.epsg).namn} står i texten. ` + $('kd-kontroll').textContent;
  }
  function oppnaKoordDialog(text) {
    if (!$('kd-kommun').options[1] && state.kommuner) {
      [...state.kommuner].map(f => f.properties).sort((a, b) => a.namn.localeCompare(b.namn, 'sv')).forEach(p => {
        const o = document.createElement('option');
        o.value = p.kod; o.textContent = p.namn;
        $('kd-kommun').append(o);
      });
    }
    $('kd-zon').value = state.epsg;
    $('kd-kommun').value = state.kommun ? state.kommun.kod : '';
    $('kd-text').value = text || '';
    kdTolka();
    kd.dlg.showModal();
    $('kd-text').focus();
  }
  $('kd-text').addEventListener('input', kdTolka);
  $('kd-zon').addEventListener('change', kdKontroll);
  $('kd-kommun').addEventListener('change', () => {
    const f = (state.kommuner || []).find(f => f.properties.kod === $('kd-kommun').value);
    if (f && f.properties.epsg) $('kd-zon').value = f.properties.epsg;
    kdKontroll();
    if (f && !f.properties.epsg) $('kd-kontroll').textContent = `${f.properties.namn} kommun använder flera zoner. Välj systemet nedan. ` + $('kd-kontroll').textContent;
  });
  kd.dlg.addEventListener('click', e => { if (e.target === kd.dlg || e.target.closest('[data-kd-avbryt]')) kd.dlg.close(); });
  kd.dlg.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    if (!kd.k) return;
    anvandKoordinater(kd.k, Number($('kd-zon').value));
    kd.dlg.close();
  });
  kd.dlg.addEventListener('close', () => $('koord-klistra').focus());
  $('koord-klistra').addEventListener('click', async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (e) { text = ''; }
    oppnaKoordDialog(text && lasKoordinater(text) ? text : '');
  });
  // klistrar man in alla fyra värden i ett av fälten öppnas dialogen med dem
  ['xmin', 'xmax', 'ymin', 'ymax'].forEach(n => $(n).addEventListener('paste', e => {
    const text = (e.clipboardData || window.clipboardData).getData('text');
    if (text && lasKoordinater(text)) { e.preventDefault(); oppnaKoordDialog(text); }
  }));

  function nyttOmrade(sv, no) {
    state.geo = [sv, no];
    state.mitt = null;
    foreslaZon((sv[0] + no[0]) / 2, (sv[1] + no[1]) / 2);
    beraknaUtsnitt();
  }

  // Rita rektangel
  const ritKnapp = $('rita');
  let ritar = false, start = null, tillfallig = null;
  function satRitlage(pa) {
    ritar = pa;
    ritKnapp.setAttribute('aria-pressed', String(pa));
    ritKnapp.textContent = pa ? 'Avbryt ritning' : (state.utsnitt ? 'Rita om området' : 'Rita område på kartan');
    document.body.classList.toggle('ritlage', pa);
    if (pa) karta.dragging.disable(); else karta.dragging.enable();
    // på pekskärm ska fingret rita, inte rulla sidan
    karta.getContainer().style.touchAction = pa ? 'none' : '';
  }
  ritKnapp.addEventListener('click', () => { if (punktlage) satPunktlage(false); satRitlage(!ritar); });

  // Punkt och radie (0.12.0): klick på kartan ger en kvadrat med punkten i mitten
  const punktKnapp = $('punkt-radie');
  let punktlage = false;
  function satPunktlage(pa) {
    punktlage = pa;
    punktKnapp.setAttribute('aria-pressed', String(pa));
    punktKnapp.textContent = pa ? 'Klicka på kartan …' : 'Punkt och radie';
    document.body.classList.toggle('punktlage', pa);
  }
  const radie = () => Math.max(STEG, Math.min(1000, Math.round((Number($('radie').value) || 50) / STEG) * STEG));
  function kvadratKring(x, y) {
    const R = radie(), cx = Math.round(x / STEG) * STEG, cy = Math.round(y / STEG) * STEG;
    state.mitt = [cx, cy];
    state.utsnitt = { xmin: cx - R, xmax: cx + R, ymin: cy - R, ymax: cy + R };
    satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt();
  }
  punktKnapp.addEventListener('click', () => { if (ritar) satRitlage(false); satPunktlage(!punktlage); });
  karta.on('click', e => {
    if (!punktlage) return;
    satPunktlage(false);
    foreslaZon(e.latlng.lat, e.latlng.lng);
    const [x, y] = franLatLng(state.epsg)([e.latlng.lat, e.latlng.lng]);
    kvadratKring(x, y);
  });
  $('radie').addEventListener('change', () => {
    $('radie').value = radie();
    if (state.mitt && state.utsnitt) kvadratKring(state.mitt[0], state.mitt[1]);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && punktlage) satPunktlage(false); });

  // Fastighetsnamn ur kartan (AX, 0.13.1): nästa klick på kartan fyller i fältet Projekt eller fastighet
  const fastKnapp = $('projekt-karta'), FAST_HJALP = $('projekt-hjalp').innerHTML;
  let fastlage = false;
  const fastStatus = (text, fel = false) => { const p = $('projekt-hjalp'); if (text == null) p.innerHTML = FAST_HJALP; else p.textContent = text; p.classList.toggle('fel', fel); };
  function satFastlage(pa) {
    fastlage = pa;
    fastKnapp.setAttribute('aria-pressed', String(pa));
    fastKnapp.textContent = pa ? 'Klicka på kartan …' : 'Hämta från kartan';
    document.body.classList.toggle('fastlage', pa);
  }
  fastKnapp.addEventListener('click', () => {
    if (ritar) satRitlage(false);
    if (punktlage) satPunktlage(false);
    satFastlage(!fastlage);
    fastStatus(fastlage ? 'Klicka på fastigheten i kartan. Esc avbryter.' : null);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && fastlage) { satFastlage(false); fastStatus(null); } });
  /**
   * Punkten i den valda fastigheten (Hämta från kartan) i zonen epsg, annars utsnittets mitt. Behövs i
   * läget utan konto bara när servern begränsar urvalet till fastigheten och en buffert (PU_FASTIGHET_BUFFERT).
   */
  function valdFastighetsPunkt(r, epsg) {
    const p = state.fastighetPunkt && (epsg === 3006 ? state.fastighetPunkt.slice() : T.omvandlare(3006, epsg).forward(state.fastighetPunkt));
    // en punkt från en annan plats gäller inte här
    if (p && p[0] >= r.xmin && p[0] <= r.xmax && p[1] >= r.ymin && p[1] <= r.ymax) return p;
    return [(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2];
  }
  /**
   * Fastigheterna under punkten (x, y i zonen epsg). Källa i tur och ordning: det senaste underlaget,
   * kommunens fil i webbläsaren och sist Lantmäteriet (kräver inloggning och beställning).
   */
  async function fastigheterVid(x, y, epsg, lat, lon) {
    const s = state.senaste;
    if (s && s.fastigheter && s.epsg === epsg && x >= s.r.xmin && x <= s.r.xmax && y >= s.r.ymin && y <= s.r.ymax)
      return Fastighet.vid(s.fastigheter, x, y);
    const k = hittaKommun(lon, lat);
    if (!k) throw new Error('kunde inte avgöra vilken kommun punkten ligger i.');
    // utan konto (0.17.10): bara beteckningen, genom PU-proxyn
    if (!inloggning() && Pu.aktiv()) {
      fastStatus('Letar efter fastigheten …');
      return Pu.fastighetVid({ x, y, epsg, kommun: k.kod });
    }
    await laddaSkript('vendor/sql-wasm.js');
    const r = { xmin: x - 2, xmax: x + 2, ymin: y - 2, ymax: y + 2 };
    const opt = { kommuner: [k.kod], utsnitt: r, epsg };
    try {
      return Fastighet.vid(await Fastighet.hamta(Object.assign({ baraSparad: true }, opt)), x, y);
    } catch (e) { if (!e.inteSparad) throw e; }
    const auth = inloggning();
    if (!auth) throw new Error(`fastighetsindelningen för ${k.namn} är inte hämtad än. Fyll i inloggningen till Lantmäteriet först.`);
    fastStatus(`Hämtar fastighetsindelningen för ${k.namn} …`);
    return Fastighet.vid(await Fastighet.hamta(Object.assign({ auth, logg: t => fastStatus(t),
      bekrafta: async storlek => window.confirm(`Fastighetsindelningen för kommunen är ${fmt(storlek / 1e6)} MB. Den hämtas en gång och sparas sedan i webbläsaren. Vill du hämta den?`) }, opt)), x, y);
  }
  karta.on('click', async e => {
    if (!fastlage) return;
    satFastlage(false);
    const { lat, lng } = e.latlng;
    const epsg = state.epsg;
    const [x, y] = franLatLng(epsg)([lat, lng]);
    fastStatus('Letar efter fastigheten …');
    try {
      const ytor = await fastigheterVid(x, y, epsg, lat, lng);
      if (!ytor.length) { fastStatus('Ingen fastighet på den punkten' + (!inloggning() && Pu.aktiv() ? ', eller så visas den inte utan eget konto' : '') + '. Prova att klicka en bit in från gränsen.', true); return; }
      // punkten sparas i projektet: behövs om servern begränsar urvalet till fastigheten (PU_FASTIGHET_BUFFERT)
      state.fastighetPunkt = runda3(franLatLng(3006)([lat, lng]));
      $('projekt').value = ytor[0].beteckning;
      $('projekt').dispatchEvent(new Event('input'));
      $('projekt').dispatchEvent(new Event('change'));
      fastStatus(`${ytor[0].beteckning}${ytor[0].kommun ? ', ' + ytor[0].kommun : ''}. Du kan ändra namnet i fältet.` + (namnBytt() ? ' ' + NAMN_NOT : ''));
    } catch (err) {
      console.error(err);
      fastStatus('Fastigheten: ' + (err instanceof T.InloggningsFel ? err.message : err.message.replace(/^./, c => c.toUpperCase())), true);
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ritar) satRitlage(false); });

  const kartBehallare = karta.getContainer();
  kartBehallare.addEventListener('pointerdown', e => {
    if (!ritar || e.button !== 0) return;
    if (e.target.closest('.leaflet-control')) return;
    e.preventDefault();
    kartBehallare.setPointerCapture(e.pointerId);
    start = karta.mouseEventToLatLng(e);
    tillfallig = L.rectangle([start, start], { color: farg('ram'), weight: 1.2, dashArray: '5 4', fillOpacity: 0.04, interactive: false }).addTo(karta);
  });
  kartBehallare.addEventListener('pointermove', e => {
    if (!ritar || !start || !tillfallig) return;
    tillfallig.setBounds([start, karta.mouseEventToLatLng(e)]);
  });
  kartBehallare.addEventListener('pointerup', e => {
    if (!ritar || !start) return;
    const slut = karta.mouseEventToLatLng(e);
    const p0 = karta.latLngToContainerPoint(start), p1 = karta.latLngToContainerPoint(slut);
    if (tillfallig) { tillfallig.remove(); tillfallig = null; }
    const s0 = start; start = null;
    if (Math.abs(p0.x - p1.x) < 6 || Math.abs(p0.y - p1.y) < 6) return;   // för litet, fortsätt rita
    satRitlage(false);
    nyttOmrade([Math.min(s0.lat, slut.lat), Math.min(s0.lng, slut.lng)],
               [Math.max(s0.lat, slut.lat), Math.max(s0.lng, slut.lng)]);
  });

  // ------------------------------------------------------------------
  // Adressök (Nominatim)
  // ------------------------------------------------------------------
  $('sok').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('sok-text').value.trim();
    const lista = $('sokresultat');
    if (!q) return;
    lista.hidden = false;
    lista.innerHTML = '<li><button type="button" disabled>Söker …</button></li>';
    try {
      const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=se&limit=6&accept-language=sv&q=' + encodeURIComponent(q);
      const svar = await (await fetch(url)).json();
      lista.innerHTML = '';
      if (!svar.length) { lista.innerHTML = '<li><button type="button" disabled>Inga träffar. Prova med ort eller gatuadress.</button></li>'; return; }
      svar.forEach(t => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button';
        b.textContent = t.display_name;
        b.addEventListener('click', () => {
          const bb = t.boundingbox.map(Number);
          const liten = Math.abs(bb[1] - bb[0]) < 0.003;
          if (liten) karta.setView([+t.lat, +t.lon], 17);
          else karta.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]], { maxZoom: 17 });
          lista.hidden = true;
          if (!state.utsnitt) satRitlage(true);
        });
        li.append(b); lista.append(li);
      });
    } catch (err) {
      lista.innerHTML = '<li><button type="button" disabled>Sökningen fungerade inte just nu. Zooma in på kartan i stället.</button></li>';
    }
  });

  // ------------------------------------------------------------------
  // Inställningar och inloggning
  // ------------------------------------------------------------------
  /** Måtten till tomtgräns, entréerna och situationsplanen (visaSituationsplan i config.js; testerna sätter TERRANG_SITUATIONSPLAN). */
  const SITPLAN = window.TERRANG_SITUATIONSPLAN != null ? !!window.TERRANG_SITUATIONSPLAN : !!KONF.visaSituationsplan;
  const SITPLAN_VAL = 'terrang-situationsplan', PLANVISA = 'terrang-planvy-visa';
  /** Ritningshuvudets fält under 04 Skiss → fälten i projektet. */
  const SP_FALT = { 'sp-fastighet': 'fastighet', 'sp-uppdrag': 'uppdrag', 'sp-ritadav': 'ritadAv', 'sp-nummer': 'ritningsnummer' };
  const inst = lager.las('localStorage', 'terrang-installningar') || {};
  if (inst.intervall) $('intervall').value = inst.intervall;
  if (inst.mesh) $('mesh').value = inst.mesh;
  if (inst.utjamning !== undefined) {
    const r = document.querySelector(`input[name=utjamning][value="${inst.utjamning}"]`);
    if (r) r.checked = true;
  }
  const utjamning = () => Number(document.querySelector('input[name=utjamning]:checked').value);
  function sparaInst() {
    lager.spara('localStorage', 'terrang-installningar',
      { intervall: $('intervall').value, mesh: $('mesh').value, utjamning: utjamning(), format: formatVal(), tillval: tillval(),
        vrid: $('vrid').value, vridGrader: $('vrid-grader').value, kapitel: kapitel(), ritprogram: state.ritprogram || null,
        hojdpunktSteg: $('hojdpunkt-steg').value, archicadPunkter: $('archicad-punkter').value });
    nollstallResultat();
    sammanfatta();
  }
  ['intervall', 'mesh', 'hojdpunkt-steg', 'archicad-punkter'].forEach(id => $(id).addEventListener('change', sparaInst));
  if (inst.hojdpunktSteg) $('hojdpunkt-steg').value = inst.hojdpunktSteg;
  if (inst.archicadPunkter && [...$('archicad-punkter').options].some(o => o.value === String(inst.archicadPunkter))) $('archicad-punkter').value = String(inst.archicadPunkter);
  // Raden med antalet punkter syns bara när platsen för Archicad är vald (0.17.8)
  const visaArchicadRad = () => { const c = document.querySelector('input[name=format][value=archicad]'); $('archicad-rad').hidden = $('archicad-hjalp').hidden = !(c && c.checked); };

  // Stegen: Plats, Underlag, Analys, Skiss
  const flikar = [...document.querySelectorAll('.stegnav [role=tab]')];
  function visaSteg(namn) {
    const f = $('flik-' + namn);
    flikar.forEach(x => {
      const vald = x === f;
      x.setAttribute('aria-selected', String(vald)); x.tabIndex = vald ? 0 : -1;
      $(x.getAttribute('aria-controls')).hidden = !vald;
    });
    $('panel-rulla').scrollTop = 0;
    lager.spara('sessionStorage', 'terrang-steg', namn);
    if (state.projektKlar) sammanfatta();
  }
  flikar.forEach((f, i) => {
    f.addEventListener('click', () => visaSteg(f.id.replace('flik-', '')));
    f.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = flikar[(i + (e.key === 'ArrowRight' ? 1 : flikar.length - 1)) % flikar.length];
      visaSteg(n.id.replace('flik-', '')); n.focus();
    });
  });

  // Projekt eller fastighet → filnamn, så länge filnamnet inte ändrats för hand
  let namnAndrat = false;
  const slug = v => v.trim().replace(/[^\wåäöÅÄÖ.-]+/g, '_').replace(/^_+|_+$/g, '');
  $('namn').addEventListener('input', () => { namnAndrat = true; });
  // Ett nytt namn kastar inte underlaget (0.13.4, BE): kartan, 3D-vyn och zip-filen ligger kvar.
  // Utskrifterna och platsen till cad-apa får det nya namnet direkt; filerna i zip:en behåller det
  // gamla tills underlaget skapas igen, och det säger hjälptexten under fältet.
  const NAMN_NOT = 'Underlaget ligger kvar. Zip-filen har det gamla namnet tills du väljer Skapa igen.';
  /** För in det nya namnet i det skapade underlaget. Ger true om zip-filen har ett annat namn. */
  function namnBytt() {
    const s = state.senaste, nytt = $('projekt').value.trim();
    if (!s) return false;
    if (s.projektSkapat === undefined) s.projektSkapat = s.projekt;
    if (s.projekt !== nytt) planeraResultatSpara();
    s.projekt = nytt;
    return nytt !== s.projektSkapat;
  }
  // anteckningen (0.17.6) sparas i projektet men står inte på ritningarna
  $('anteckning').addEventListener('input', () => { if (state.proj) state.proj.d.projekt.anteckning = $('anteckning').value; planeraSpara(); });
  $('projekt').addEventListener('input', () => {
    if (!namnAndrat) $('namn').value = slug($('projekt').value) || 'terrang';
    fastStatus(namnBytt() ? NAMN_NOT : null);
  });

  // Tillval
  const tillval = () => {
    const t = {};
    document.querySelectorAll('input[name=tillval]').forEach(c => { t[c.value] = c.checked; });
    return t;
  };
  if (inst.tillval) document.querySelectorAll('input[name=tillval]').forEach(c => {
    if (c.value in inst.tillval) c.checked = !!inst.tillval[c.value];
  });
  document.querySelectorAll('input[name=tillval]').forEach(c => c.addEventListener('change', sparaInst));
  const SOL_AR = new Date().getFullYear();
  $('sol-ar').textContent = SOL_AR;

  // Lokal nollpunkt
  const nollpunktsVal = () => document.querySelector('input[name=nollpunkt]:checked').value;
  document.querySelectorAll('input[name=nollpunkt]').forEach(r => r.addEventListener('change', () => {
    const egen = nollpunktsVal() === 'egen';
    $('egen-nollpunkt').hidden = !egen;
    if (egen && state.utsnitt && !$('np-x').value && !$('np-y').value) {
      $('np-x').value = state.utsnitt.xmin;
      $('np-y').value = state.utsnitt.ymin;
    }
    if (egen) $('np-x').focus();
    nollstallResultat();
    ritaNollpunkt();
  }));
  ['np-x', 'np-y', 'np-z'].forEach(id => $(id).addEventListener('change', () => { nollstallResultat(); ritaNollpunkt(); }));

  // Vridning av lokala filer
  if (inst.vrid) $('vrid').value = inst.vrid;
  if (inst.vridGrader) $('vrid-grader').value = inst.vridGrader;
  $('vrid-egen-rad').hidden = $('vrid').value !== 'egen';
  ['vrid', 'vrid-grader'].forEach(id => $(id).addEventListener('change', () => { $('vrid-egen-rad').hidden = $('vrid').value !== 'egen'; sparaInst(); }));
  const tal = v => {
    const t = String(v).trim().replace(/[\s\u00a0]/g, '').replace(',', '.');
    return t === '' ? NaN : Number(t);
  };
  function lasNollpunkt() {
    if (nollpunktsVal() !== 'egen') return { ok: true, varde: null };
    const x = tal($('np-x').value), y = tal($('np-y').value);
    const zt = $('np-z').value.trim(), z = zt === '' ? 0 : tal(zt);
    if (!isFinite(x) || !isFinite(y) || !isFinite(z))
      return { ok: false, fel: 'Ange egen nollpunkt med siffror för X och Y, och Z om höjden ska flyttas.' };
    return { ok: true, varde: { x, y, z } };
  }

  // Filer att skapa
  const formatVal = () => {
    const f = {};
    document.querySelectorAll('input[name=format]').forEach(c => { f[c.value] = c.checked; });
    return f;
  };
  if (inst.format) document.querySelectorAll('input[name=format]').forEach(c => {
    if (c.value in inst.format) c.checked = !!inst.format[c.value];
  });
  document.querySelectorAll('input[name=format]').forEach(c => c.addEventListener('change', () => { sparaInst(); visaArchicadRad(); }));
  visaArchicadRad();
  document.querySelectorAll('input[name=utjamning]').forEach(r => r.addEventListener('change', sparaInst));
  $('steg-installningar').classList.add('klar');

  // Platsanalysens kapitel
  const kapitel = () => {
    const k = {};
    document.querySelectorAll('input[name=kapitel]').forEach(c => { k[c.value] = c.checked; });
    return k;
  };
  if (inst.kapitel) document.querySelectorAll('input[name=kapitel]').forEach(c => { if (c.value in inst.kapitel) c.checked = !!inst.kapitel[c.value]; });
  document.querySelectorAll('input[name=kapitel]').forEach(c => c.addEventListener('change', sparaInst));
  /** Det som faktiskt skapas: analysernas val gäller bara när platsanalysen är på. */
  function effektivaVal() {
    const t = tillval(), k = kapitel(), pa = !!t.platsanalys;
    return Object.assign({}, t, {
      sol: pa && k.sol && t.sol, horisont: pa && k.sol && t.sol && t.horisont, skugga: pa && k.sol && t.skugga,
      // sol på fasaderna (0.15.0) räknas bara när det finns byggnadskroppar
      fasadsol: !!(pa && k.sol && t.fasadsol && typeof Fasadsol !== 'undefined' && Kropp.forAnalys(state.volymer || []).length),
      lutning: pa && k.terrang, skyfall: pa && k.vatten, skydd: pa && k.skydd,
      byggnadshojd: !!(t.byggnader && t.byggnadshojd), vagytor: !!(t.vagar && t.vagytor),
      // Ritade sektioner kommer alltid med, utan kryssruta (0.14.4)
      sektion: !!(state.sektioner && state.sektioner.length),
      // situationsplanen (0.17.11) kommer med när det finns en byggnad i skissen
      situationsplan: SITPLAN && sitplanVal().med && planByggnader(state.volymer).length > 0,
    });
  }

  // Förval efter ritprogram
  const RITPROGRAM = {
    archicad: { format: { dxf: true, xyz: true, csv: false, archicad: true }, hojdpunkter: true, text: 'Archicad: kurvor som DXF (File › Interoperability › Merge), markmodell som XYZ för Mesh och platsen för tillägget (Tapir).' },
    revit: { format: { dxf: true, xyz: false, csv: true }, hojdpunkter: false, text: 'Revit: kurvor som DXF och punkter som CSV för Toposolid.' },
    autocad: { format: { dxf: true, xyz: false, csv: false }, hojdpunkter: true, text: 'AutoCAD: kurvor och höjdpunkter som DXF.' },
    annat: { format: { dxf: true, xyz: true, csv: true }, hojdpunkter: true, text: 'Alla terrängfiler. Välj bort det du inte behöver.' },
  };
  const harRitprogram = p => typeof p === 'string' && Object.prototype.hasOwnProperty.call(RITPROGRAM, p);
  function visaRitprogram() {
    document.querySelectorAll('#ritprogram button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.prog === state.ritprogram)));
    const rp = harRitprogram(state.ritprogram) ? RITPROGRAM[state.ritprogram] : null;
    if (rp) $('ritprogram-hjalp').textContent = rp.text + ' Du kan ändra filerna nedan.';
  }
  state.ritprogram = inst.ritprogram || null;
  document.querySelectorAll('#ritprogram button').forEach(b => b.addEventListener('click', () => {
    const p = RITPROGRAM[b.dataset.prog];
    state.ritprogram = b.dataset.prog;
    document.querySelectorAll('input[name=format]').forEach(c => { c.checked = !!p.format[c.value]; });
    document.querySelector('input[name=tillval][value=hojdpunkter]').checked = p.hojdpunkter;
    visaRitprogram(); visaArchicadRad();
    sparaInst();
  }));
  visaRitprogram();

  // Sammanfattningar på de ihopfällda grupperna och längst ner i panelen
  const kryssad = (namn, v) => { const c = document.querySelector(`input[name=${namn}][value=${v}]`); return !!(c && c.checked); };
  function sammanfatta() {
    visaArchicadRad();
    const lista = (par) => { const v = par.filter(([n, , vv]) => kryssad(n, vv)).map(([, t]) => t); return v.length ? `${v.join(', ')} · ${v.length} av ${par.length}` : 'inget valt'; };
    $('sf-terrang').textContent = lista([['format', 'kurvor', 'dxf'], ['format', 'XYZ', 'xyz'], ['format', 'CSV', 'csv'], ['tillval', 'höjdpunkter', 'hojdpunkter'], ['format', 'Archicad', 'archicad']]);
    $('sf-laser').textContent = lista([['tillval', 'punktmoln', 'laser'], ['tillval', 'träd', 'trad'], ['tillval', 'höjd över mark', 'hom']]);
    $('sf-kartdata').textContent = lista([['tillval', 'ortofoto', 'ortofoto'], ['tillval', 'byggnader', 'byggnader'], ['tillval', 'fastighetsgränser', 'fastigheter'], ['tillval', 'marktäcke', 'marktacke'], ['tillval', 'vägar', 'vagar']]);
    const sek = state.sektioner || [];
    $('sf-sektioner').textContent = sek.length ? sek.map(x => `${x.namn}–${x.namn}`).join(', ') : 'ingen ritad';
    const np = document.querySelector('input[name=nollpunkt]:checked');
    $('sf-lokalt').textContent = `${np && np.value === 'egen' ? 'egen nollpunkt' : 'SV-hörnet'} · ${({ ingen: 'ej vriden', sann: 'mot sann nord', egen: 'egen vinkel' })[$('vrid').value]}`;
    const k = kapitel(), kn = ['sol', 'terrang', 'vatten', 'skydd'].filter(x => k[x]).length;
    $('sf-kapitel').textContent = `${kn} av 4`;
    $('kapitel').classList.toggle('av', !kryssad('tillval', 'platsanalys'));
    $('sf-sol').textContent = [kryssad('tillval', 'sol') && 'soldiagram', kryssad('tillval', 'sol') && kryssad('tillval', 'horisont') && 'horisont', kryssad('tillval', 'skugga') && 'skuggor', kryssad('tillval', 'fasadsol') && 'fasader'].filter(Boolean).join(', ') || 'inget valt';
    const ev = effektivaVal(), f = formatVal();
    const antal = ['dxf', 'xyz', 'csv'].filter(x => f[x]).length + ['hojdpunkter', 'laser', 'trad', 'hom', 'ortofoto', 'byggnader', 'fastigheter', 'marktacke', 'vagar', 'sektion'].filter(x => ev[x]).length;
    const vol = (state.volymer || []).length;
    visaSitplanVal();
    $('val-sammanf').innerHTML = `<span>Underlag · ${antal} val</span><span>Platsanalys · ${ev.platsanalys ? `${kn} kapitel` : 'av'}</span><span>Skiss · ${vol ? vol + (vol === 1 ? ' volym' : ' volymer') + (ev.situationsplan ? ' och situationsplan' : '') : '–'}</span>`;
    // Är underlaget redan hämtat för området säger knappen det (AY): då hämtas inget igen.
    const vad = ev.platsanalys ? 'underlag och platsanalys' : 'underlag';
    const minne = typeof Hamtminne !== 'undefined' && state.utsnitt && Hamtminne.galler({ r: state.utsnitt, epsg: state.epsg });
    // samma utsnitt som det sparade resultatet räknas också som en uppdatering (0.16.8): vägar, vatten och skydd
    // finns i det varaktiga minnet, fast höjd- och laserdata hämtas igen efter en omladdning
    const sammaSom = !minne && !!(state.senaste && state.utsnitt && state.senaste.epsg === state.epsg && JSON.stringify(state.senaste.r) === JSON.stringify(state.utsnitt));
    const igen = minne || sammaSom;
    const flik = (document.querySelector('.stegnav [aria-selected=true]') || {}).id;
    // DV (0.16.5): andra gången uppdateras samma utsnitt, och det går mycket fortare; det ska synas i knappen
    $('skapa').textContent = !igen ? `Skapa ${vad} →` : flik === 'flik-skiss' ? 'Uppdatera analyserna →' : `Uppdatera ${vad} →`;
    $('skapa').title = igen ? 'Samma utsnitt: det som redan är hämtat hämtas inte igen, bara det du har ändrat räknas om.' : '';
    const hj = $('skapa-hjalp');
    hj.hidden = !igen || $('skapa').disabled;
    hj.textContent = minne ? 'Samma utsnitt: det som redan är hämtat används igen, så det går fortare än första gången.'
      : sammaSom ? 'Samma utsnitt: vägar, vatten och skydd finns sparade, men höjd- och laserdata hämtas igen eftersom sidan har laddats om.' : '';
  }
  ['change', 'input'].forEach(t => $('steg-underlag').addEventListener(t, sammanfatta));
  ['change'].forEach(t => $('steg-analys').addEventListener(t, sammanfatta));
  ['change'].forEach(t => $('g-lokalt').addEventListener(t, sammanfatta));

  const NYCKEL = 'terrang-inloggning';
  // Enter i inloggningen ska inte skicka formuläret. Lyssnaren ersätter onsubmit i sidan (0.16.3), så att
  // sidorna är fria från inbäddade skript och en Content-Security-Policy utan 'unsafe-inline' går att slå på.
  $('inloggning').addEventListener('submit', e => e.preventDefault());
  const b64url = {
    koda(text) {
      let bin = '';
      new TextEncoder().encode(text).forEach(b => { bin += String.fromCharCode(b); });
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    avkoda(s) {
      const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
      return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
    },
  };
  function fyllInlogg(u, kalla) {
    if (!u || !u.anv) return false;
    $('anv').value = u.anv; $('losen').value = u.losen || '';
    if (kalla) { $('inlogg-kalla').textContent = kalla; $('inlogg-kalla').hidden = false; }
    return true;
  }
  // 1. Länk med inloggning (#lm=...). Tas bort ur adressfältet direkt.
  let franLank = false;
  const lmMatch = location.hash.match(/(?:^#|&)lm=([^&]+)/);
  if (lmMatch) {
    try {
      const u = JSON.parse(b64url.avkoda(lmMatch[1]));
      franLank = fyllInlogg({ anv: u.a, losen: u.l }, 'Inloggningen kommer från länken du öppnade.');
    } catch (e) { /* trasig länk, ignoreras */ }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignoreras */ }
  }
  // 2. Förifylld i config.js (intranät), 3. sparad på datorn, 4. sparad i fliken
  if (!franLank && !fyllInlogg(KONF.inloggning, 'Inloggningen är förifylld för den här installationen.')) {
    fyllInlogg(lager.las('localStorage', NYCKEL)) || fyllInlogg(lager.las('sessionStorage', NYCKEL));
  }
  const komIhag = $('kom-ihag');
  komIhag.value = lager.las('localStorage', 'terrang-kom-ihag') || (lager.las('localStorage', NYCKEL) ? 'dator' : 'flik');
  function sparaInlogg() {
    const val = komIhag.value, u = { anv: $('anv').value.trim(), losen: $('losen').value };
    lager.spara('localStorage', 'terrang-kom-ihag', val);
    lager.ta('localStorage', NYCKEL); lager.ta('sessionStorage', NYCKEL);
    if (!u.anv || !u.losen) return;
    if (val === 'dator') lager.spara('localStorage', NYCKEL, u);
    else if (val === 'flik') lager.spara('sessionStorage', NYCKEL, u);
  }
  komIhag.addEventListener('change', sparaInlogg);

  function inloggKlar() {
    $('steg-inloggning').classList.toggle('klar', !!($('anv').value && $('losen').value));
  }
  ['anv', 'losen'].forEach(id => $(id).addEventListener('input', () => { inloggKlar(); $('inlogg-kalla').hidden = true; }));
  inloggKlar();

  $('kopiera-lank').addEventListener('click', async () => {
    const anv = $('anv').value.trim(), losen = $('losen').value;
    const hjalp = $('lank-hjalp');
    if (!anv || !losen) { hjalp.textContent = 'Fyll i användarnamn och lösenord först.'; return; }
    const lank = location.origin + location.pathname + '#lm=' + b64url.koda(JSON.stringify({ a: anv, l: losen }));
    try {
      await navigator.clipboard.writeText(lank);
      hjalp.textContent = 'Länken är kopierad. Den innehåller lösenordet, så dela den bara i en betrodd miljö.';
    } catch (e) {
      window.prompt('Kopiera länken:', lank);
    }
  });

  // ------------------------------------------------------------------
  // Skapa underlag
  // ------------------------------------------------------------------
  function visaStatus(text, fel = false) {
    const p = $('status-text');
    p.textContent = text;
    p.classList.toggle('fel', fel);
    if (skapaKlocka && skapaKlocka.start) loggaSkapa((fel ? 'FEL: ' : '') + text);
  }

  // Klockan och loggen under Skapa (0.16.5, DU och DW): klockan tickar så att man ser att något händer,
  // och säger vilket steg som väntar när ett steg tar lång tid. Loggen kan kopieras som text.
  // var, inte const: visaStatus kan anropas innan raden har körts
  var skapaKlocka = { start: 0, steg: '', stegStart: 0, timer: 0 };
  var skapaLogg = [];
  const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function loggaSkapa(text) {
    if (!skapaKlocka.start) return;
    // stegets namn skrivs först när något händer i det, så att steg som inte gör något inte fyller loggen
    if (skapaKlocka.vantande) { const v = skapaKlocka.vantande; skapaKlocka.vantande = ''; loggaSkapa(`${v} …`); }
    const rad = `${mmss(Date.now() - skapaKlocka.start)}  ${String(text).replace(/\s+/g, ' ').trim().slice(0, 300)}`;
    if (skapaLogg[skapaLogg.length - 1] !== rad) skapaLogg.push(rad);
    if (skapaLogg.length > 300) skapaLogg.splice(0, skapaLogg.length - 300);
  }
  function visaKlocka() {
    const p = $('status-klocka');
    if (!skapaKlocka.start) { p.hidden = true; return; }
    const nu = Date.now(), iSteg = nu - skapaKlocka.stegStart, vantar = skapaKlocka.steg && iSteg > 15000;
    p.hidden = false;
    p.classList.toggle('vantar', !!vantar);
    p.textContent = `${mmss(nu - skapaKlocka.start)}${skapaKlocka.steg ? ` · ${skapaKlocka.steg}${vantar ? `: väntar sedan ${Math.round(iSteg / 1000)} s` : ''}` : ''}`;
  }
  function startaKlocka() {
    skapaLogg = [];
    Object.assign(skapaKlocka, { start: Date.now(), steg: '', stegStart: Date.now(), vantande: '' });
    loggaSkapa(`Skapa startar. Version ${VERSION}.`);
    clearInterval(skapaKlocka.timer);
    skapaKlocka.timer = setInterval(visaKlocka, 1000);
    visaKlocka();
    $('status-kopiera').hidden = true;
  }
  function klockSteg(namn) {
    if (!skapaKlocka.start) return;
    const tid = Date.now() - skapaKlocka.stegStart;
    if (skapaKlocka.steg && (tid >= 1000 || !skapaKlocka.vantande)) loggaSkapa(`${skapaKlocka.steg} klart på ${mmss(tid)}.`);
    skapaKlocka.steg = namn; skapaKlocka.stegStart = Date.now(); skapaKlocka.vantande = namn;
    visaKlocka();
  }
  function stoppaKlocka(slut) {
    if (!skapaKlocka.start) return;
    klockSteg('');
    skapaKlocka.vantande = '';
    loggaSkapa(slut);
    clearInterval(skapaKlocka.timer);
    skapaKlocka.start = 0;
    $('status-klocka').hidden = true;
    $('status-kopiera').hidden = false;
  }
  /** Status, sammanfattning och logg som text att klistra in vid felsökning (DW). */
  function loggText() {
    const dl = $('sammanfattning'), rader = [];
    dl.querySelectorAll('dt').forEach(dt => { const dd = dt.nextElementSibling; rader.push(`  ${dt.textContent}: ${dd ? dd.textContent : ''}`); });
    return [
      `Höjdkurvor ${VERSION}, ${new Date().toLocaleString('sv-SE')}`,
      `Webbläsare: ${navigator.userAgent}`,
      `Område: ${state.utsnitt ? T.latLonText(state.epsg, (state.utsnitt.xmin + state.utsnitt.xmax) / 2, (state.utsnitt.ymin + state.utsnitt.ymax) / 2) : 'inget'}${state.utsnitt ? `, ${fmt(state.utsnitt.xmax - state.utsnitt.xmin)} × ${fmt(state.utsnitt.ymax - state.utsnitt.ymin)} m, ${T.zon(state.epsg).namn}` : ''}`,
      '', 'STATUS', $('status-text').textContent,
      ...(rader.length ? ['', 'SAMMANFATTNING', ...rader] : []),
      ...(skapaLogg.length ? ['', 'LOGG', ...skapaLogg] : []),
      ...(felLogg.length ? ['', 'FEL I SIDAN', ...felLogg] : []),
    ].join('\n');
  }
  $('kopiera-logg').addEventListener('click', async () => {
    const k = $('kopiera-logg'), t = loggText();
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    k.textContent = ok ? 'Kopierat. Klistra in det i ett mejl eller i chatten.' : 'Det gick inte att kopiera.';
    setTimeout(() => { k.textContent = 'Kopiera status och logg'; }, 2500);
  });
  function matare(p) {
    $('matare').hidden = p === null;
    $('matare-fyll').style.width = (p || 0) + '%';
  }
  function visaLatLon() {
    const r = state.utsnitt;
    $('latlon-text').textContent = r ? T.latLonText(state.epsg, (r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2) : '';
  }
  $('kopiera-latlon').addEventListener('click', async () => {
    const t = $('latlon-text').textContent, k = $('kopiera-latlon');
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (e) {
      const sel = window.getSelection(), rng = document.createRange();
      rng.selectNodeContents($('latlon-text')); sel.removeAllRanges(); sel.addRange(rng);
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    }
    k.textContent = ok ? 'Kopierat' : 'Markerat, kopiera själv';
    setTimeout(() => { k.textContent = 'Kopiera'; }, 1800);
  });
  /**
   * Tar bort resultatet ur panelen och kartan. Det sparade resultatet (0.13.6) tas också bort,
   * eftersom det inte längre stämmer med det man har matat in, utom med { behall: true }
   * (när ett annat projekt öppnas).
   */
  function nollstallResultat(o) {
    const behall = !!(o && o.behall === true);
    if (state.senaste && !behall) glomResultat();
    $('resultat').hidden = true;
    $('visa-3d').hidden = true;
    $('skapa').classList.remove('gjord');
    state.zipBlob = null; state.zipFiler = null; state.zipSparad = null;
    state.senaste = null;
    visaPdfKnappar([]);
    Object.keys(resultat).forEach(n => visaResultatLager(n, null));
    $('lp-utskrift').hidden = true;
    $('lp-skriv').setAttribute('aria-expanded', 'false');
    ritaLagerlista();
  }

  // ------------------------------------------------------------------
  // Bibliotek som bara laddas när de behövs
  // ------------------------------------------------------------------
  const laddade = {};
  function laddaSkript(src) {
    if (!laddade[src]) laddade[src] = new Promise((ok, fel) => {
      const el = document.createElement('script');
      el.src = src + '?v=' + encodeURIComponent(VERSION); el.onload = ok;
      el.onerror = () => { delete laddade[src]; fel(new Error('Kunde inte ladda ' + src)); };
      document.head.append(el);
    });
    return laddade[src];
  }
  async function base64Fil(url) {
    // en felsida är inget typsnitt (0.16.3, C9): förut sparades den och alla PDF:er gick fel till omladdning
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} kunde inte hämtas (${r.status})`);
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  let fonter = null;

  // ------------------------------------------------------------------
  // Hjälp
  // ------------------------------------------------------------------
  const RAD = Math.PI / 180;
  async function laddaPdf() {
    await laddaSkript('vendor/jspdf.umd.min.js');
    if (!fonter) fonter = { normal: await base64Fil('vendor/fonts/familjen-400.ttf'), bold: await base64Fil('vendor/fonts/familjen-700.ttf'), mono: await base64Fil('vendor/fonts/plexmono-400.ttf') };
  }
  function laddaNer(data, filnamn, typ = 'application/octet-stream') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: typ }));
    a.download = filnamn;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
  /**
   * "Spara som": väljer fil med webbläsarens dialog där den finns (Chrome, Edge), annars vanlig nedladdning.
   * Måste anropas direkt vid klicket. Returnerar ett filhandtag, null (vanlig nedladdning) eller AVBRUTET.
   */
  const AVBRUTET = Symbol('avbrutet');
  async function valjFil(filnamn, typ, beskrivning) {
    if (typeof window.showSaveFilePicker !== 'function') return null;
    const ext = '.' + filnamn.split('.').pop();
    try {
      return await window.showSaveFilePicker({ suggestedName: filnamn, types: [{ description: beskrivning, accept: { [typ]: [ext] } }] });
    } catch (e) {
      return e && e.name === 'AbortError' ? AVBRUTET : null;
    }
  }
  /**
   * Öppnar en tom flik för en PDF som håller på att skapas (0.14.4). null om webbläsaren stoppar
   * fliken; då sparas filen som förut.
   */
  function oppnaPdfFlik(filnamn) {
    let f = null;
    try { f = window.open('', '_blank'); } catch (e) { f = null; }
    if (!f) return null;
    try {
      const d = f.document;
      d.title = filnamn;
      d.body.style.cssText = 'margin:0;font:14px system-ui,sans-serif;background:#525659;color:#eee;display:grid;place-items:center;height:100vh';
      d.body.textContent = 'Skapar PDF …';
    } catch (e) { /* fliken kan inte skrivas i: visas ändå när PDF:en är klar */ }
    return f;
  }
  /** Visar PDF:en i fliken, med en knapp som sparar den under rätt filnamn. */
  function visaPdfIFlik(f, blob, filnamn) {
    const url = URL.createObjectURL(blob);
    try {
      const d = f.document;
      d.body.textContent = '';
      d.body.style.cssText = 'margin:0;height:100vh;display:flex;flex-direction:column;background:#525659;font:14px system-ui,sans-serif';
      const rad = d.createElement('div');
      rad.style.cssText = 'display:flex;gap:12px;align-items:center;padding:6px 12px;background:#323639;color:#eee';
      const namn = d.createElement('span'); namn.textContent = filnamn; namn.style.flex = '1';
      const spara = d.createElement('a'); spara.href = url; spara.download = filnamn; spara.textContent = 'Spara PDF';
      spara.style.cssText = 'color:#fff;background:#e85528;padding:5px 12px;border-radius:3px;text-decoration:none';
      rad.append(namn, spara);
      const ram = d.createElement('iframe'); ram.src = url; ram.title = filnamn;
      ram.style.cssText = 'flex:1;border:0;width:100%';
      d.body.append(rad, ram);
    } catch (e) { f.location.href = url; }
  }
  async function skrivFil(mal, blob, filnamn) {
    if (mal) { const w = await mal.createWritable(); await w.write(blob); await w.close(); return; }
    laddaNer(blob, filnamn);
  }
  /** Utsnittets mitt och meridiankonvergens för ett koordinatsystem (rutnätets nord, öster +). */
  function konvergens(epsg, lat, lon) {
    const f = T.omvandlare(4326, epsg).forward;
    const a = f([lon, lat]), b = f([lon, lat + 0.01]);
    return -Math.atan2(b[0] - a[0], b[1] - a[1]) / RAD;
  }
  function utsnittsMitt() {
    const r = state.utsnitt, t = tillLatLng(state.epsg);
    const [lat, lon] = t([(r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2]);
    return { lat, lon, konvergens: konvergens(state.epsg, lat, lon) };
  }
  /** Rektangel i zonen → omslutande ruta i SWEREF 99 TM. */
  function tmRuta(rr, epsg, marg = 2) {
    const tillTM = epsg === 3006 ? (q => q) : T.omvandlare(epsg, 3006).forward;
    const k = T.kantlinje(rr).map(tillTM);
    return { xmin: Math.min(...k.map(q => q[0])) - marg, xmax: Math.max(...k.map(q => q[0])) + marg,
      ymin: Math.min(...k.map(q => q[1])) - marg, ymax: Math.max(...k.map(q => q[1])) + marg };
  }
  const forena = (a, b) => (!a ? b : !b ? a : { xmin: Math.min(a.xmin, b.xmin), ymin: Math.min(a.ymin, b.ymin), xmax: Math.max(a.xmax, b.xmax), ymax: Math.max(a.ymax, b.ymax) });
  const kommunText = () => (state.kommun ? `${state.kommun.namn} kommun` : '');
  const idag = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  // ------------------------------------------------------------------
  // Soldiagram
  // ------------------------------------------------------------------
  async function skapaSoldiagram(extra = {}) {
    await laddaPdf();
    const m = utsnittsMitt();
    const bas = { lat: m.lat, lon: m.lon, ar: SOL_AR, namn: $('projekt').value.trim(), kommun: kommunText(),
      zonNamn: T.zon(state.epsg).namn, konvergens: m.konvergens, fonter, ...extra };
    return { svart: Sol.soldiagramPdf({ ...bas, farg: 'svart' }), vit: Sol.soldiagramPdf({ ...bas, farg: 'vit' }), opt: bas };
  }
  $('ladda-sol').addEventListener('click', async () => {
    if (!state.utsnitt) return;
    const knapp = $('ladda-sol');
    const filnamn = `${slug($('projekt').value) || 'soldiagram'}_soldiagram_${SOL_AR}.zip`;
    const mal = await valjFil(filnamn, 'application/zip', 'Zip-fil');
    if (mal === AVBRUTET) return;
    knapp.disabled = true;
    try {
      const sd = await skapaSoldiagram();
      const zip = new JSZip();
      zip.file(`soldiagram_${SOL_AR}_svart.pdf`, sd.svart);
      zip.file(`soldiagram_${SOL_AR}_vit.pdf`, sd.vit);
      await skrivFil(mal, await zip.generateAsync({ type: 'blob' }), filnamn);
    } catch (e) {
      console.error(e);
      visaStatus('Soldiagrammet kunde inte skapas: ' + e.message, true);
    } finally { knapp.disabled = false; }
  });

  // ------------------------------------------------------------------
  // Sektionslinjer
  // ------------------------------------------------------------------
  state.sektioner = [];   // sparas i projektet (0.13.0), förut i sessionStorage
  let sektionRitar = false, sektionStart = null, sektionTemp = null;
  const sektionLager = L.layerGroup();
  if (synlig('sektioner')) sektionLager.addTo(karta);
  /** Ändpunktens dekor: tick och öppen pil åt blickriktningen, bokstaven i linjens förlängning. */
  function sektionsAnde(s, vid) {
    const p1 = karta.latLngToLayerPoint(s.a), p2 = karta.latLngToLayerPoint(s.b);
    const l = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1, dx = (p2.x - p1.x) / l, dy = (p2.y - p1.y) / l;
    const nx = s.vand ? -dy : dy, ny = s.vand ? dx : -dx;          // vänster om A→B på skärmen, eller höger om vänd
    const ut = vid === 'a' ? -1 : 1, T1 = [nx * 16, ny * 16];
    const arm = sgn => [T1[0] - nx * 5 + sgn * dx * 3.6, T1[1] - ny * 5 + sgn * dy * 3.6];
    const [a1, a2] = [arm(1), arm(-1)];
    const vinkel = Math.atan2(nx, -ny) * 180 / Math.PI;
    const f = v => v.toFixed(1);
    return L.divIcon({
      className: 'sektion-ande', iconSize: [60, 60], iconAnchor: [30, 30],
      html: `<svg width="60" height="60" viewBox="-30 -30 60 60" aria-hidden="true"><path d="M0 0 L${f(T1[0])} ${f(T1[1])} M${f(a1[0])} ${f(a1[1])} L${f(T1[0])} ${f(T1[1])} L${f(a2[0])} ${f(a2[1])}"/>` +
        `<text transform="translate(${f(dx * ut * 9)} ${f(dy * ut * 9)}) rotate(${f(vinkel)})" text-anchor="middle">${esc(s.namn)}</text></svg>`,
    });
  }
  function ritaSektioner() {
    sektionLager.clearLayers();
    const lista = $('sektionslista');
    lista.innerHTML = '';
    state.sektioner.forEach((s, i) => {
      const linje = L.polyline([s.a, s.b], { color: farg('annot'), weight: 1.3, interactive: true, bubblingMouseEvents: false })
        .bindTooltip(`${esc(s.namn)}–${esc(s.namn)}: klicka för att vända blickriktningen`, { sticky: true });
      linje.on('click', () => vandSektion(i));
      linje.addTo(sektionLager);
      L.marker(s.a, { interactive: false, keyboard: false, icon: sektionsAnde(s, 'a') }).addTo(sektionLager);
      L.marker(s.b, { interactive: false, keyboard: false, icon: sektionsAnde(s, 'b') }).addTo(sektionLager);
      // siktdjupet (0.17.3, EC): streckad linje parallell med snittet, med ett handtag i mitten att dra i
      const f = franLatLng(state.epsg), tl = tillLatLng(state.epsg), za = f(s.a), zb = f(s.b);
      const djup = sektionsDjup(s);
      const sikt = () => { const [p, q] = Sektionsvy.siktlinje(za, zb, sektionsDjup(s), s.vand); return [tl(za), tl(p), tl(q), tl(zb)]; };
      const djupLinje = L.polyline(sikt(), { color: farg('annot'), weight: 1, dashArray: '3 5', opacity: 0.85, interactive: false }).addTo(sektionLager);
      const mittD = () => { const l = sikt(); return [(l[1][0] + l[2][0]) / 2, (l[1][1] + l[2][1]) / 2]; };
      const grepp = L.marker(mittD(), { draggable: !state.skapar, keyboard: false, title: `Siktdjup för ${s.namn}–${s.namn}: dra för att ändra`,
        icon: L.divIcon({ className: 'sektion-djup', iconSize: [14, 14], iconAnchor: [7, 7] }) }).addTo(sektionLager);
      grepp.on('drag', e => {
        const ll = e.target.getLatLng();
        s.djup = Sektionsvy.rundaDjup(Sektionsvy.djupFor(za, zb, s.vand, f([ll.lat, ll.lng])));
        djupLinje.setLatLngs(sikt());
        grepp.setTooltipContent(`Siktdjup ${fmt(s.djup)} m`);
      });
      grepp.on('dragend', () => { grepp.setLatLng(mittD()); sparaSektioner(); ritaSektioner(); if (state.senaste && state.senaste.sektioner) nollstallResultat(); });
      grepp.bindTooltip(`Siktdjup ${fmt(djup)} m`, { direction: 'top', offset: [0, -8] });
      const li = document.createElement('li');
      li.innerHTML = `<span>${esc(s.namn)}–${esc(s.namn)}, ${fmt(karta.distance(s.a, s.b))} m</span>`;
      const dj = document.createElement('label'); dj.className = 'sektion-djupfalt';
      dj.innerHTML = `siktdjup <input type="text" inputmode="numeric" spellcheck="false" value="${djup}" aria-label="Siktdjup för sektion ${esc(s.namn)}, meter"> m`;
      dj.querySelector('input').addEventListener('change', e => {
        const v = Number(String(e.target.value).replace(',', '.'));
        if (!(v >= 0)) { e.target.value = sektionsDjup(s); return; }
        s.djup = Sektionsvy.rundaDjup(v); sparaSektioner(); ritaSektioner();
        if (state.senaste && state.senaste.sektioner) nollstallResultat();
      });
      li.firstChild.append(document.createTextNode(', '), dj);
      const knappar = document.createElement('span'); knappar.className = 'knappar';
      const v = document.createElement('button');
      v.type = 'button'; v.className = 'lank-ta-bort'; v.textContent = 'Vänd';
      v.setAttribute('aria-label', `Vänd blickriktningen för sektion ${s.namn}`);
      v.addEventListener('click', () => vandSektion(i));
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lank-ta-bort'; b.textContent = 'Ta bort';
      b.setAttribute('aria-label', `Ta bort sektion ${s.namn}`);
      b.addEventListener('click', () => { state.sektioner.splice(i, 1); sparaSektioner(); ritaSektioner(); nollstallResultat(); });
      knappar.append(v, b); li.append(knappar); lista.append(li);
    });
    ritaLagerlista();
    sammanfatta();
  }
  /** Sektionens siktdjup i meter (0.17.3): förvalt 30 m för sektioner utan. */
  const sektionsDjup = s => (typeof s.djup === 'number' && isFinite(s.djup) ? Sektionsvy.rundaDjup(s.djup) : Sektionsvy.DJUP);
  function vandSektion(i) {
    state.sektioner[i].vand = !state.sektioner[i].vand;
    sparaSektioner(); ritaSektioner();
    if (state.senaste && state.senaste.sektioner) nollstallResultat();
  }
  function sparaSektioner() { planeraSpara(); }
  function satSektionslage(pa) {
    sektionRitar = pa; sektionStart = null;
    if (sektionTemp) { sektionTemp.remove(); sektionTemp = null; }
    $('rita-sektion').setAttribute('aria-pressed', String(pa));
    $('rita-sektion').textContent = pa ? 'Klicka start och slut på kartan …' : 'Rita sektionslinje';
    document.body.classList.toggle('ritlage', pa);
    // Shift används för 90°-linjer, så rutzoomen får vila medan man ritar
    if (pa) karta.boxZoom.disable(); else karta.boxZoom.enable();
    if (pa && ritar) satRitlage(false);
    if (pa) satHorisontlage(false);
  }
  /** Låser linjen till koordinataxlarna (zonens x eller y). */
  function ortho(start, slut) {
    const f = franLatLng(state.epsg), t = tillLatLng(state.epsg);
    const a = f(start), b = f(slut);
    return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? t([b[0], a[1]]) : t([a[0], b[1]]);
  }
  $('rita-sektion').addEventListener('click', () => satSektionslage(!sektionRitar));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sektionRitar) satSektionslage(false); });
  karta.on('mousemove', e => {
    if (!sektionRitar || !sektionStart) return;
    let slut = [e.latlng.lat, e.latlng.lng];
    if (state.ortho || (e.originalEvent && e.originalEvent.shiftKey)) slut = ortho(sektionStart, slut);
    if (!sektionTemp) sektionTemp = L.polyline([sektionStart, slut], { color: farg('annot'), weight: 1.2, dashArray: '4 4', interactive: false }).addTo(karta);
    else sektionTemp.setLatLngs([sektionStart, slut]);
  });

  // ------------------------------------------------------------------
  // Betraktelsepunkt för horisonten
  // ------------------------------------------------------------------
  state.horPunkt = null;   // sparas i projektet (0.13.0)
  let horValjer = false, horMarkor = null;
  function satHorisontlage(pa) {
    horValjer = pa;
    $('hor-valj').setAttribute('aria-pressed', String(pa));
    $('hor-valj').textContent = pa ? 'Klicka på kartan …' : 'Välj punkt på kartan';
    document.body.classList.toggle('ritlage', pa || sektionRitar);
  }
  function ritaHorPunkt() {
    if (horMarkor) { horMarkor.remove(); horMarkor = null; }
    const p = $('hor-punkt-text');
    if (!state.horPunkt) { p.textContent = 'Punkten är utsnittets mitt.'; return; }
    horMarkor = L.marker(state.horPunkt, {
      draggable: !state.skapar, keyboard: false, title: 'Betraktelsepunkt för horisonten',
      icon: L.divIcon({ className: 'horpunkt', iconSize: [22, 22], iconAnchor: [11, 11], html: '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8"/><circle class="prick" cx="11" cy="11" r="2.5"/></svg>' }),
    }).addTo(karta);
    horMarkor.on('dragend', () => { const ll = horMarkor.getLatLng(); state.horPunkt = [ll.lat, ll.lng]; planeraSpara(); ritaHorPunkt(); nollstallResultat(); });
    const [x, y] = franLatLng(state.epsg)(state.horPunkt);
    p.innerHTML = `Vald punkt: X ${fmt(x)}, Y ${fmt(y)}. <button type="button" class="lank-ta-bort" id="hor-aterstall">Använd utsnittets mitt</button>`;
    $('hor-aterstall').addEventListener('click', () => { state.horPunkt = null; planeraSpara(); ritaHorPunkt(); nollstallResultat(); });
  }
  $('hor-valj').addEventListener('click', () => { if (sektionRitar) satSektionslage(false); satHorisontlage(!horValjer); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && horValjer) satHorisontlage(false); });

  karta.on('click', e => {
    if (horValjer) {
      state.horPunkt = [e.latlng.lat, e.latlng.lng];
      planeraSpara();
      satHorisontlage(false);
      ritaHorPunkt();
      const kryss = document.querySelector('input[name=tillval][value=horisont]');
      if (kryss && !kryss.checked) { kryss.checked = true; sparaInst(); }
      nollstallResultat();
      return;
    }
    if (!sektionRitar) return;
    if (!sektionStart) {
      sektionStart = [e.latlng.lat, e.latlng.lng];
      return;
    }
    let slut = [e.latlng.lat, e.latlng.lng];
    if (state.ortho || (e.originalEvent && e.originalEvent.shiftKey)) slut = ortho(sektionStart, slut);
    if (karta.distance(sektionStart, slut) < 5) return;
    if (karta.distance(sektionStart, slut) > 2000) { visaStatus('En sektion kan vara högst 2 km lång.', true); return; }
    const anv = new Set(state.sektioner.map(s => s.namn));
    const namn = 'ABCDEFGHJKLMNPRSTUVXYZ'.split('').find(c => !anv.has(c)) || String(state.sektioner.length + 1);
    state.sektioner.push({ id: Utbyte.nyttId(), namn, a: sektionStart, b: slut, vand: false, djup: Sektionsvy.DJUP });
    sparaSektioner();
    satSektionslage(false);
    ritaSektioner();
    const kryss = document.querySelector('input[name=tillval][value=sektion]');
    if (kryss && !kryss.checked) { kryss.checked = true; sparaInst(); }
    nollstallResultat();
  });

  // ------------------------------------------------------------------
  // Sparade filer
  // ------------------------------------------------------------------
  const datumKort = ms => { if (!ms) return '–'; const d = new Date(ms); return `${d.getDate()} ${['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][d.getMonth()]} ${d.getFullYear()}`; };
  const storlekText = b => b < 1e6 ? `${fmt(Math.max(1, Math.round(b / 1e3)))} kB` : `${fmt(b / 1e6, 1)} MB`;
  async function visaLagring() {
    const lista = await Kommunfil.listaSparade();
    const ul = $('lagring-lista');
    ul.innerHTML = '';
    const total = lista.reduce((a, f) => a + f.storlek, 0);
    $('lagring-status').textContent = lista.length
      ? `${lista.length} ${lista.length === 1 ? 'fil' : 'filer'}, ${storlekText(total)}. Filerna ligger kvar tills du tar bort dem eller rensar webbplatsdata.`
      : 'Inget sparat.';
    lista.sort((a, b) => (b.anvand || 0) - (a.anvand || 0)).forEach(f => {
      const k = state.kommuner && state.kommuner.find(x => x.properties.kod === f.kod);
      const li = document.createElement('li');
      const prod = Kommunfil.PRODUKTER[f.produkt];
      li.innerHTML = `<span>${esc(prod ? prod.namn : f.produkt)} ${esc(k ? k.properties.namn : f.kod)}, ${storlekText(f.storlek)}<br><small>hämtat ${datumKort(f.sparad)}, använt ${datumKort(f.anvand)}</small></span>`;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lank-ta-bort'; b.textContent = 'Ta bort';
      b.addEventListener('click', async () => { await Kommunfil.taBort(f.nyckel); visaLagring(); });
      li.append(b); ul.append(li);
    });
    $('lagring-tom').hidden = !lista.length;
    visaSparadeProjekt();
  }
  $('lagring-tom').addEventListener('click', async () => {
    if (!window.confirm('Ta bort alla sparade filer? De hämtas på nytt nästa gång de behövs.')) return;
    await Kommunfil.taBort(null); visaLagring();
  });
  $('g-sparat').addEventListener('toggle', () => { if ($('g-sparat').open) visaLagring(); });
  setTimeout(visaLagring, 500);

  // ------------------------------------------------------------------
  // Inställningar för analyserna sparas med övriga
  // ------------------------------------------------------------------
  const extraInst = lager.las('localStorage', 'terrang-analys') || {};
  if (extraInst.skuggdatum) document.querySelectorAll('input[name=skuggdatum]').forEach(c => { c.checked = extraInst.skuggdatum.includes(c.value); });
  if (extraInst.skuggtider) $('skuggtider').value = extraInst.skuggtider;
  if (extraInst.ogonhojd) $('ogonhojd').value = extraInst.ogonhojd;
  if (extraInst.solHojder) $('sol-hojder').value = extraInst.solHojder;
  const satValj = (id, v) => { if (v && [...$(id).options].some(o => o.value === v)) $(id).value = v; };
  satValj('fasadsol-period', extraInst.fasadsolPeriod); satValj('fasadsol-tid', extraInst.fasadsolTid);
  satValj('tradsymbol', extraInst.tradsymbol);
  const sparaExtra = () => {
    lager.spara('localStorage', 'terrang-analys', {
      skuggdatum: [...document.querySelectorAll('input[name=skuggdatum]:checked')].map(c => c.value),
      skuggtider: $('skuggtider').value, ogonhojd: $('ogonhojd').value, solHojder: $('sol-hojder').value,
      fasadsolPeriod: $('fasadsol-period').value, fasadsolTid: $('fasadsol-tid').value, tradsymbol: $('tradsymbol').value,
    });
    nollstallResultat();
  };
  document.querySelectorAll('input[name=skuggdatum]').forEach(c => c.addEventListener('change', sparaExtra));
  ['skuggtider', 'ogonhojd', 'sol-hojder', 'fasadsol-period', 'fasadsol-tid', 'tradsymbol'].forEach(id => $(id).addEventListener('change', sparaExtra));
  // HMK-valen (0.17.6, FS): transparens, strandskyddet i svartvitt och trädens färg, för alla ritningar
  const HMK_VAL = 'terrang-hmk';
  const hmkSparat = lager.las('localStorage', HMK_VAL) || {};
  $('hmk-transparens').checked = !!hmkSparat.transparens; $('hmk-svartvitt').checked = !!hmkSparat.svartvitt;
  if (Hmk.rgb(hmkSparat.tradfarg)) $('tradfarg').value = Hmk.hex(Hmk.rgb(hmkSparat.tradfarg));
  const satHmk = () => {
    const v = Hmk.satVal({ transparens: $('hmk-transparens').checked, svartvitt: $('hmk-svartvitt').checked, tradfarg: $('tradfarg').value });
    lager.spara('localStorage', HMK_VAL, { transparens: v.transparens, svartvitt: v.svartvitt, tradfarg: Hmk.hex(v.tradfarg) });
    const sf = $('sf-redovisning');
    if (sf) sf.textContent = ['HMK', v.transparens ? 'genomskinligt' : '', v.svartvitt ? 'svartvitt strandskydd' : ''].filter(Boolean).join(', ');
  };
  satHmk();
  ['hmk-transparens', 'hmk-svartvitt', 'tradfarg'].forEach(id => $(id).addEventListener('change', satHmk));
  /** Trädsymbolen i exporterna (0.17.3, DZ): 'art', 'lov', 'barr' eller 'ring'. */
  const tradsymbol = () => Tradsymbol.giltigt($('tradsymbol').value);
  /**
   * Fler höjder för soldiagrammet (0.17.3, DY): "7,5; +112,4" → [{ hojd: 7.5 }, { plus: 112.4 }]. Höjd över mark,
   * eller plushöjd i RH 2000 med + först. Högst fem; det som inte går att läsa ger fel.
   */
  function lasSolHojder(s) {
    const ut = [];
    for (const del of String(s || '').split(/[;\n]+/).map(x => x.trim()).filter(Boolean)) {
      const m = del.replace(/\s+/g, '').replace(',', '.').match(/^(\+)?(\d+(?:\.\d+)?)m?$/);
      if (!m) throw new Error(`"${del}" är ingen höjd. Skriv till exempel 7,5 eller +112,4.`);
      const v = Number(m[2]);
      if (m[1]) ut.push({ plus: v }); else if (v < 200) ut.push({ hojd: v }); else throw new Error(`${del} m över mark är för högt. En plushöjd skrivs med + först.`);
    }
    if (ut.length > 5) throw new Error('högst fem extra höjder går.');
    return ut;
  }
  $('hor-tomt').addEventListener('change', nollstallResultat);

  /** Klockslag "9, 12, 13.30" → [[9,0],[12,0],[13,30]] */
  function lasTider(s) {
    return String(s).split(/[,;\s]+/).filter(Boolean).map(t => {
      const m = t.match(/^(\d{1,2})(?:[.:](\d{1,2}))?$/);
      if (!m) return null;
      const h = +m[1], mi = +(m[2] || 0);
      return h < 24 && mi < 60 ? [h, mi] : null;
    }).filter(Boolean);
  }

  // ------------------------------------------------------------------
  // Resultat på kartan
  // ------------------------------------------------------------------
  /** Ritar om en bild i zonens rutnät till kartans (lat/lon-rätvinklig) så att den hamnar rätt. */
  function bildTillKarta(canvas, x0, y1, s, epsg) {
    const W = canvas.width, H = canvas.height, t = tillLatLng(epsg);
    const v = x0 - s / 2, o = y1 + s / 2;
    const h = [[v, o], [v + W * s, o], [v, o - H * s], [v + W * s, o - H * s]].map(t);
    const n = Math.max(...h.map(p => p[0])), so = Math.min(...h.map(p => p[0])), w = Math.min(...h.map(p => p[1])), e = Math.max(...h.map(p => p[1]));
    const ut = document.createElement('canvas'); ut.width = W + 4; ut.height = H + 4;
    const px = ([lat, lng]) => [(lng - w) / (e - w) * ut.width, (n - lat) / (n - so) * ut.height];
    const m = Topowebb.affin([[0, 0], [W, 0], [0, H]], [px(h[0]), px(h[1]), px(h[2])]);
    const cx = ut.getContext('2d');
    cx.setTransform(m.a, m.c, m.b, m.d, m.e, m.f);
    cx.drawImage(canvas, 0, 0);
    return { url: ut.toDataURL('image/png'), bounds: [[so, w], [n, e]] };
  }
  function visaSkugga() {
    const s = state.senaste;
    if (!s || !s.skuggor || !s.skuggor.length) return;
    const t = tillLatLng(s.epsg), f = s.skuggor[Math.min(state.skuggaVal, s.skuggor.length - 1)];
    const stil = () => ({ color: farg('skugga'), weight: 0.5, opacity: 0.6, fillColor: farg('skugga'), fillOpacity: +farg('skugga-op') || 0.3, interactive: false });
    const grp = L.featureGroup(f.konturer.map(l => L.polygon(l.pts.map(t), stil())));
    visaResultatLager('skugga', grp, () => grp.setStyle(stil()));
  }

  // ------------------------------------------------------------------
  // Kartlagren ur resultatet. Används av Skapa och när ett sparat resultat läses in (0.13.6).
  // ------------------------------------------------------------------
  function visaKurvor(kurvor, tt) {
    const stil = {
      HOJDKURVA_10M: { weight: 2.4, opacity: 1 }, HOJDKURVA_5M: { weight: 1.7, opacity: 0.95 }, HOJDKURVA_1M: { weight: 1, opacity: 0.85 },
      HOJDKURVA_0_5M: { weight: 0.6, opacity: 0.7 }, HOJDKURVA_0_25M: { weight: 0.4, opacity: 0.6 },
    };
    const kGrp = L.featureGroup(kurvor.map(k => {
      const pts = k.pts.map(tt);
      if (k.sluten) pts.push(pts[0]);
      return L.polyline(pts, Object.assign({ color: farg('kurva'), renderer: kurvRitare, interactive: false }, stil[k.lager]));
    }));
    visaResultatLager('kurvor', kGrp, () => kGrp.setStyle({ color: farg('kurva') }));
  }
  /** Laserpunkterna på kartan: urvalet { x, y, k } (högst 25 000). */
  function visaLaserKarta(lk, tt) {
    const ritare = laserRitare, pts = [];
    for (let i = 0; i < lk.x.length; i++) {
      const c = Laser.klassInfo(lk.k[i]).rgb;
      pts.push(L.circleMarker(tt([lk.x[i], lk.y[i]]), { radius: 1.3, stroke: false, fillOpacity: 0.85, fillColor: `rgb(${c[0]},${c[1]},${c[2]})`, renderer: ritare, interactive: false }));
    }
    visaResultatLager('laser', L.layerGroup(pts));
  }
  /** En bild på kartan (höjd över mark, ortofotot). Bilden och läget sparas i senaste.kartbilder. */
  function visaKartbild(senaste, id, kb, opt) {
    (senaste.kartbilder || (senaste.kartbilder = {}))[id] = { url: kb.url, bounds: kb.bounds, opt };
    visaResultatLager(id, L.imageOverlay(kb.url, kb.bounds, opt));
  }
  function visaFastigheter(fi, tt) {
    const fstil = g => ({ color: farg('fastighet'), weight: 1.6, opacity: 0.95, dashArray: g.osakerhet > Fastighet.OSAKER ? '6 5' : null, interactive: true });
    const fgrp = L.featureGroup([
      ...fi.granser.map(g => L.polyline(g.pts.map(tt), fstil(g))
        .bindTooltip(`${esc(g.typ)}${g.osakerhet != null ? `, osäkerhet ${fmt(g.osakerhet, 2)} m` : ''}${g.metod ? `<br><small>${esc(g.metod)}</small>` : ''}`, { sticky: true })),
      ...fi.ytor.filter(y => y.ankare).map(y => L.marker(tt(y.ankare), { interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'fastighet-etikett', html: `<span>${esc(y.etikett)}</span>`, iconSize: null }) })),
    ]);
    visaResultatLager('fastigheter', fgrp, () => fgrp.eachLayer(l => { if (l.setStyle) l.setStyle({ color: farg('fastighet') }); }));
  }
  function visaMarktacke(m, tt) {
    visaResultatLager('marktacke', L.layerGroup(m.ytor.map(y => {
      const f = Marktacke.farg(y.klass);
      return L.polygon(y.ringar.map(ring => ring.map(tt)), { color: f.css, weight: 0.8, fillColor: f.css, fillOpacity: 0.3 }).bindTooltip(esc(y.klass), { sticky: true });
    })));
  }

  // ------------------------------------------------------------------
  // Skapa underlag
  // ------------------------------------------------------------------
  // Skapa-flödet är uppdelat i steg. Varje steg får körningens objekt `kor`: det som
  // användaren har valt (lasSkapaVal), områdena (planeraSkapa) och det som tidigare steg har tagit
  // fram och senare steg behöver, till exempel kor.mos (höjddatan), kor.dtmZ (markmodellen),
  // kor.laserYta (ytmodellen), kor.filer (zip-filens innehåll), kor.varningar och kor.senaste
  // (det som blir state.senaste). Ett steg läser det det behöver ur kor överst och lägger det
  // det tar fram i kor. Ett steg som misslyckas lägger en varning och låter resten fortsätta;
  // bara terrängen (med höjddatan), laserdatan och visningen avbryter hela körningen (SKAPA_AVBRYTER, 0.16.3).
  /** Läser och kontrollerar det användaren har valt. Ger false (med ett besked på statusraden) om något saknas. */
  function lasSkapaVal(kor) {
    const anv = $('anv').value.trim(), losen = $('losen').value; kor.anv = anv; kor.losen = losen;
    if (!state.utsnitt) return;
    // läget utan konto (0.17.10): allt från Lantmäteriet genom PU-proxyn
    kor.pu = (!anv || !losen) && Pu.aktiv();
    if ((!anv || !losen) && !kor.pu) {
      visaStatus('Fyll i användarnamn och lösenord från Geotorget.', true);
      $(anv ? 'losen' : 'anv').focus();
      return;
    }
    if (!kor.pu) sparaInlogg();
    const np = lasNollpunkt(); kor.np = np;
    if (!np.ok) { visaStatus(np.fel, true); $('np-x').focus(); return; }
    const format = formatVal(); kor.format = format;
    const val = effektivaVal(); kor.val = val;
    const volymer = (state.volymer || []).map(v => Object.assign({}, v)); kor.volymer = volymer;
    if (!Object.values(format).some(Boolean) && !Object.values(val).some(Boolean)) { visaStatus('Välj minst en fil att skapa.', true); return; }
    if (val.platsanalys && !['sol', 'terrang', 'vatten', 'skydd'].some(k => kapitel()[k])) { visaStatus('Välj minst ett kapitel i platsanalysen, eller bocka ur den.', true); visaSteg('analys'); return; }
    const skuggTider = lasTider($('skuggtider').value); kor.skuggTider = skuggTider;
    const skuggDatum = [...document.querySelectorAll('input[name=skuggdatum]:checked')].map(c => c.value); kor.skuggDatum = skuggDatum;
    if (val.skugga && (!skuggTider.length || !skuggDatum.length)) { visaStatus('Välj minst ett datum och ett klockslag för skuggstudien.', true); return; }
    const ogon = parseFloat(String($('ogonhojd').value).replace(',', '.')); kor.ogon = ogon;
    if (val.sol && val.horisont && !(ogon >= 0 && ogon < 200)) { visaStatus('Ange höjd över mark för horisonten i meter.', true); $('ogonhojd').focus(); return; }
    // fler höjder för soldiagrammet (0.17.3, DY)
    try { kor.solHojder = val.sol ? lasSolHojder($('sol-hojder').value) : []; } catch (e) { visaStatus('Fler höjder för soldiagrammet: ' + e.message, true); $('sol-hojder').focus(); return; }
    const mittV = utsnittsMitt(); kor.mittV = mittV;
    kor.vrid = 0; kor.vridText = '';
    if ($('vrid').value === 'sann') { kor.vrid = mittV.konvergens; kor.vridText = 'sann nord uppåt'; }
    else if ($('vrid').value === 'egen') {
      kor.vrid = tal($('vrid-grader').value);
      if (!isFinite(kor.vrid) || Math.abs(kor.vrid) > 360) { visaStatus('Ange vridningen i grader medurs, till exempel 12,5.', true); visaSteg('plats'); $('g-lokalt').open = true; $('vrid-grader').focus(); return; }
      kor.vridText = 'egen vinkel';
    }
    if (val.horisont && state.horPunkt && karta.distance(state.horPunkt, [mittV.lat, mittV.lon]) > 3000) {
      visaStatus('Betraktelsepunkten för horisonten ligger mer än 3 km från utsnittet. Välj en punkt närmare.', true); return;
    }
    return true;
  }

  /** Områdena som behövs (utsnittet med marginaler för skuggor, sektioner, skyfall och horisont) och förloppets steg. */
  function planeraSkapa(kor) {
    const { anv, losen, mittV, np, val, volymer } = kor;
    const varningar = []; kor.varningar = varningar;
    if (np.varde) {
      const r0 = state.utsnitt;
      const avst = Math.hypot(np.varde.x - (r0.xmin + r0.xmax) / 2, np.varde.y - (r0.ymin + r0.ymax) / 2);
      if (avst > 5000) varningar.push(`OBS: den egna nollpunkten ligger ${fmt(avst / 1000, 1)} km från utsnittet. Kontrollera att den är angiven i ${T.zon(state.epsg).namn}.`);
    }
    const namn = ($('namn').value.trim() || 'terrang'); kor.namn = namn;
    const projekt = $('projekt').value.trim(); kor.projekt = projekt;
    // utan konto: huvudena till PU-proxyn i stället för inloggningen (Terrang.huvud)
    const auth = kor.pu ? Pu.huvud() : T.basicAuth(anv, losen); kor.auth = auth;
    kor.hojdOpt = kor.pu ? { urlFor: Pu.hojdUrl } : {};
    kor.puProdukter = []; Pu.nollstall();
    const r = state.utsnitt, epsg = state.epsg; kor.r = r; kor.epsg = epsg;
    const tt = tillLatLng(epsg), franLL = franLatLng(epsg); kor.tt = tt; kor.franLL = franLL;
    const mitt = mittV; kor.mitt = mitt;
    const horLL = val.sol && val.horisont && state.horPunkt ? { lat: state.horPunkt[0], lon: state.horPunkt[1] } : { lat: mitt.lat, lon: mitt.lon }; kor.horLL = horLL;
    const behoverYta = val.trad || val.hom || val.skugga || val.fasadsol; kor.behoverYta = behoverYta;
    const behoverLaser = val.laser || behoverYta || val.sektion || (val.sol && val.horisont) || val.byggnadshojd; kor.behoverLaser = behoverLaser;
    const behoverDtm = behoverYta || val.sektion || val.hojdpunkter || val.lutning || val.skyfall || volymer.length || val.byggnader; kor.behoverDtm = behoverDtm;

    // områden: utsnittet, marginal för skuggor, sektionslinjer, horisontens närområde
    const MARG_SKUGGA = 150; kor.MARG_SKUGGA = MARG_SKUGGA;
    kor.rm = { ...r };
    if (val.skugga || val.fasadsol) kor.rm = { xmin: r.xmin - MARG_SKUGGA, ymin: r.ymin - MARG_SKUGGA, xmax: r.xmax + MARG_SKUGGA, ymax: r.ymax + MARG_SKUGGA };
    else if (val.trad || val.hom) kor.rm = { xmin: r.xmin - 10, ymin: r.ymin - 10, xmax: r.xmax + 10, ymax: r.ymax + 10 };
    const sektioner = val.sektion ? state.sektioner.map(s => ({ namn: s.namn, a: franLL(s.a), b: franLL(s.b), vand: !!s.vand, djup: sektionsDjup(s) })) : []; kor.sektioner = sektioner;
    sektioner.forEach(s => {
      // med siktdjupet (0.17.3): terrängen bakom snittet behövs också
      const [p, q] = Sektionsvy.siktlinje(s.a, s.b, s.djup, s.vand), xs = [s.a[0], s.b[0], p[0], q[0]], ys = [s.a[1], s.b[1], p[1], q[1]];
      kor.rm = forena(kor.rm, { xmin: Math.min(...xs) - 5, xmax: Math.max(...xs) + 5, ymin: Math.min(...ys) - 5, ymax: Math.max(...ys) + 5 });
    });
    const MARG_SKYFALL = 60; kor.MARG_SKYFALL = MARG_SKYFALL;
    if (val.skyfall) kor.rm = forena(kor.rm, { xmin: r.xmin - MARG_SKYFALL, ymin: r.ymin - MARG_SKYFALL, xmax: r.xmax + MARG_SKYFALL, ymax: r.ymax + MARG_SKYFALL });
    if (val.lutning) kor.rm = forena(kor.rm, { xmin: r.xmin - 3, ymin: r.ymin - 3, xmax: r.xmax + 3, ymax: r.ymax + 3 });
    if (val.byggnader) kor.rm = forena(kor.rm, { xmin: r.xmin - 30, ymin: r.ymin - 30, xmax: r.xmax + 30, ymax: r.ymax + 30 });   // hus som sticker ut
    kor.rm = T.avrunda(kor.rm, 1);
    kor.tmBox = tmRuta(kor.rm, epsg);
    const mittTM = T.omvandlare(4326, 3006).forward([horLL.lon, horLL.lat]); kor.mittTM = mittTM;
    if (val.sol && val.horisont) kor.tmBox = forena(kor.tmBox, { xmin: mittTM[0] - 402, xmax: mittTM[0] + 402, ymin: mittTM[1] - 402, ymax: mittTM[1] + 402 });
    const yta = (kor.tmBox.xmax - kor.tmBox.xmin) * (kor.tmBox.ymax - kor.tmBox.ymin);
    if (yta > 6e6) {
      visaStatus(`Området för analyserna blir ${fmt(yta / 1e6, 1)} km², högst 6 km² går. Välj ett mindre utsnitt, kortare sektioner eller färre analyser.`, true);
      return false;
    }

    const plan = ['hojd', 'terrang', behoverLaser && 'laser', val.byggnader && 'byggnader', behoverYta && 'analys', (val.lutning || val.skyfall) && 'platsanalys', val.skydd && 'skydd', val.fastigheter && 'fastigheter', val.marktacke && 'marktacke', val.ortofoto && 'ortofoto', val.vagar && 'vagar', val.sol && 'sol', val.fasadsol && 'fasadsol', kor.format && kor.format.archicad && 'archicad', val.platsanalys && 'blad'].filter(Boolean);
    const vikt = { hojd: 2, terrang: 2, laser: 3, byggnader: 1, analys: 2, platsanalys: 2, skydd: 1, fastigheter: 1, marktacke: 2, ortofoto: 2, vagar: 1, sol: val.horisont ? 2 : 1, fasadsol: 3, archicad: 1, blad: 1 };
    const totalVikt = plan.reduce((a, k) => a + vikt[k], 0);
    const delStart = k => 100 * plan.slice(0, plan.indexOf(k)).reduce((a, x) => a + vikt[x], 0) / totalVikt;
    const delFramsteg = (k, f, txt) => { matare(delStart(k) + 100 * vikt[k] / totalVikt * Math.min(1, f)); if (txt) visaStatus(txt + ' …'); }; kor.delFramsteg = delFramsteg;
    const senaste = { r, epsg, namn, projekt, kommun: kommunText(), intervall: Number($('intervall').value) }; kor.senaste = senaste;
    return true;
  }

  /** Höjddata (en gång för hela analysområdet), terrängfilerna och markmodellen för analyserna. */
  async function skapaTerrang(kor) {
    const { auth, behoverDtm, delFramsteg, epsg, format, mitt, namn, np, projekt, r, senaste, varningar } = kor;
    // --- Höjddata (en gång för hela analysområdet)
    delFramsteg('hojd', 0, 'Hämtar höjddata från Lantmäteriet');
    const mos = await T.lasHojder(kor.tmBox, auth, Object.assign({ logg: t => { if (t.includes('finns inte')) varningar.push(t); } }, kor.hojdOpt)); kor.mos = mos;
    if (!mos.rutor.length) throw new Error('Det finns ingen höjddata för det här området.');

    // --- Terräng
    const res = await T.skapaUnderlag({
      utsnitt: r, epsg, auth, namn, projekt, mosaik: mos,
      intervall: Number($('intervall').value), meshavstand: Number($('mesh').value),
      utjamning: utjamning(), tolerans: 0.05, nollpunkt: np.varde, format, konvergens: mitt.konvergens, vridText: kor.vridText,
      kommun: state.kommun && state.kommun.epsg === epsg ? `${state.kommun.namn} kommun` : null,
      logg: t => { if (t.startsWith('OBS')) varningar.push(t); },
      framsteg: (p, t) => delFramsteg('terrang', p / 100, t),
    }); kor.res = res;
    const X0 = res.X0, Y0 = res.Y0, Z0 = res.Z0 || 0; kor.X0 = X0; kor.Y0 = Y0; kor.Z0 = Z0;
    senaste.kurvor = res.kurvor; senaste.Z0 = Z0; senaste.nollpunkt = { x: X0, y: Y0 };
    senaste.rutnat = Utbyte.glesa(T.rutnat(mos, r, 1, epsg));
    const infoNamn = Object.keys(res.filer).find(f => f.endsWith('_info.txt')); kor.infoNamn = infoNamn;
    const filer = {}; kor.filer = filer;
    Object.entries(res.filer).forEach(([f, c]) => { if (f === infoNamn || format[f.split('.').pop() === 'dxf' ? 'dxf' : f.endsWith('.csv') ? 'csv' : 'xyz']) filer[f === infoNamn ? f : 'topo/' + f] = c; });
    const extraInfo = [], sammanExtra = []; kor.extraInfo = extraInfo; kor.sammanExtra = sammanExtra;

    // --- Markmodellen för analyserna. Före laserdatan, som räknas in i den del för del.
    kor.dtmZ = null;
    if (behoverDtm) kor.dtmZ = T.rutnat(mos, kor.rm, 1, epsg);
  }

  /** Laserdata: läses ruta för ruta och räknas in i ytmodellen, trädträffarna, horisontens modell och sektionerna. */
  async function skapaLaser(kor) {
    const { X0, Y0, Z0, auth, behoverLaser, behoverYta, delFramsteg, epsg, extraInfo, filer, mos, namn, r, sammanExtra, sektioner, tt, val, varningar } = kor;
    // --- Laserdata. Punkterna läses ruta för ruta och nod för nod och räknas direkt in i
    // ytmodellen, trädträffarna, horisontens modell och sektionerna (0.13.4). Förut sparades
    // alla punkter först, med ett tak på 6 miljoner: över det föll träd, hushöjder och skuggor
    // bort ur större utsnitt. Bara punktmolnsfilerna behöver punkterna själva och har taket kvar.
    const MAX_PUNKTFIL = 6e6;
    kor.harLaser = false; kor.laserYta = null; kor.laserTM = null; kor.laserSek = null; kor.laserDatum = '';
    if (behoverLaser) {
      try {
        delFramsteg('laser', 0, 'Söker laserdata');
        await laddaSkript('vendor/copc-bundle.js');
        const valda = Laser.valjRutor(await Laser.sokRutor(kor.tmBox), kor.tmBox);
        if (!valda.valda.length) varningar.push('Laserdata: det finns ingen laserdata för området.');
        else {
          const behoverYtmodell = kor.dtmZ && (behoverYta || (val.byggnader && val.byggnadshojd));
          const ytsamlare = behoverYtmodell ? Analys.ytsamlare(kor.dtmZ, { traffar: !!val.trad }) : null;
          // horisonten: tomten räknas bort om det är valt, se Soldiagram nedan
          const rTM = tmRuta(r, epsg, 0);
          const tmSamlare = val.sol && val.horisont
            ? Analys.ytsamlareTM(mos, { utesluts: $('hor-tomt').checked ? null : (E, N) => E >= rTM.xmin && E <= rTM.xmax && N >= rTM.ymin && N <= rTM.ymax }) : null;
          const vidSektion = sektioner.length ? Analys.vidSektion(sektioner, 2) : null;
          const sekSamlare = vidSektion ? Laser.samlare() : null;
          const filSamlare = val.laser ? Laser.samlare(MAX_PUNKTFIL) : null;
          const iUtsnittet = (x, y) => x >= r.xmin && x <= r.xmax && y >= r.ymin && y <= r.ymax;
          const last = await Laser.lasRutvis(valda.valda, kor.tmBox, auth, {
            urlFor: kor.pu ? Pu.laserUrl : null,
            klassFilter: kl => !(Laser.KLASSER[kl] || {}).brus,
            framsteg: f => delFramsteg('laser', 0.05 + 0.85 * f, 'Läser laserdata'),
            mottag: del => {
              if (tmSamlare) tmSamlare.lagg(del);
              if (!ytsamlare && !sekSamlare && !filSamlare) return;
              const dz = Laser.tillZon(del, epsg, kor.rm);
              if (ytsamlare) ytsamlare.lagg(dz);
              if (sekSamlare) sekSamlare.lagg(Laser.urval(dz, vidSektion));
              if (filSamlare && !filSamlare.full) filSamlare.lagg(Laser.urval(dz, iUtsnittet));
            },
          });
          kor.harLaser = true;
          if (ytsamlare) kor.laserYta = ytsamlare.klar();
          if (tmSamlare) kor.laserTM = tmSamlare.klar();
          if (sekSamlare) kor.laserSek = sekSamlare.klar();
          kor.laserDatum = [...new Set(valda.valda.map(v => String(v.datum).slice(0, 10)))].join(', ');
          kor.senaste.laserDatum = kor.laserDatum;
          const omr = [...new Set(valda.valda.map(v => v.omrade))].join(', ');
          if (valda.tackning < 0.999) varningar.push(`Laserdata: bara ${fmt(valda.tackning * 100)} % av området täcks av samma skanning.`);
          extraInfo.push('', 'LASERDATA',
            '  Källa: Laserdata Nedladdning, skog. © Lantmäteriet. Bearbetad: utklippt, omprojicerad och analyserad.',
            '  Licens: CC BY 4.0.',
            `  Skanning: ${kor.laserDatum} (område ${omr}). Rutor: ${last.rutor.map(v => `${v.id} (${fmt(v.antal)} punkter)`).join(', ')}`,
            `  Lästa punkter i analysområdet (utsnittet med marginaler): ${fmt(last.antal)} st, räknade ruta för ruta.`);
          if (val.laser && filSamlare.full) {
            varningar.push(`Punktmoln: utsnittet har fler än ${fmt(MAX_PUNKTFIL / 1e6)} miljoner laserpunkter, så LAS- och XYZ-filerna skapades inte. Träd, byggnadshöjder, skuggor och sektioner är räknade på alla punkter. Välj ett mindre utsnitt för att få punktmolnet.`);
            extraInfo.push(`  Punktmoln: inga filer, utsnittet har fler än ${fmt(MAX_PUNKTFIL / 1e6)} miljoner punkter.`);
          } else if (val.laser) {
            const z = filSamlare.klar();
            filer[`laser/${namn}_laser_lokal.las`] = Laser.las(z, X0, Y0, Z0, 0);
            filer[`laser/${namn}_laser_sweref.las`] = Laser.las(z, 0, 0, 0, epsg);
            filer[`laser/${namn}_laser_lokal.xyz`] = Laser.xyzRgb(z, X0, Y0, Z0);
            const per = Laser.sammanfattning(z);
            extraInfo.push(`  Punktmoln: ${z.antal} st, ${fmt(z.antal / ((r.xmax - r.xmin) * (r.ymax - r.ymin)), 2)} per m². Brus (klass 7 och 18) är borttaget.`,
              ...Object.keys(per).sort((a, b) => a - b).map(kl => `    Klass ${kl} ${Laser.klassInfo(+kl).namn}: ${per[kl]} st`),
              '  Filer: _laser_lokal.las och _laser_sweref.las (LAS 1.2, klass bevarad),',
              '         _laser_lokal.xyz (X Y Z R G B, färg per klass, för Archicad). Samma nollpunkt och Z0 som terrängen.');
            sammanExtra.push(['Laserpunkter', `${fmt(z.antal)} st, skannat ${kor.laserDatum}`]);
            // på kartan högst 25 000 punkter; urvalet sparas med resultatet (0.13.6)
            const steg = Math.max(1, Math.ceil(z.antal / 25000)), n = Math.ceil(z.antal / steg);
            const lk = { x: new Float64Array(n), y: new Float64Array(n), k: new Uint8Array(n) };
            for (let i = 0, j = 0; i < z.antal; i += steg, j++) { lk.x[j] = z.x[i]; lk.y[j] = z.y[i]; lk.k[j] = z.k[i]; }
            kor.senaste.laserKarta = lk;
            visaLaserKarta(lk, tt);
          }
        }
      } catch (e) {
        if (e instanceof T.InloggningsFel) varningar.push('Laserdata: ' + e.message);
        else { console.error(e); varningar.push('Laserdata: ' + e.message); }
        kor.harLaser = false; kor.laserYta = kor.laserTM = kor.laserSek = null;
        // en halvläst laserdata ska inte ge halva filer
        Object.keys(filer).filter(f => f.startsWith('laser/')).forEach(f => { delete filer[f]; });
      }
    }
  }

  /** Befintliga byggnader, med höjd ur ytmodellen. */
  async function skapaByggnader(kor) {
    const { X0, Y0, Z0, auth, delFramsteg, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, tt, val, varningar } = kor;
    // --- Befintliga byggnader (höjd ur ytmodellen, som sedan återanvänds av analyserna)
    let ytaFardig = null;
    if (val.byggnader) {
      try {
        delFramsteg('byggnader', 0, 'Hämtar byggnader');
        const kommuner = kommunerIUtsnitt();
        if (!kommuner.length) throw new Error('kunde inte avgöra vilken kommun området ligger i.');
        let byggAlla;
        if (kor.pu) {
          // utan konto (0.17.10, JQ): bara fotavtrycken, genom PU-proxyn
          byggAlla = await Pu.byggnader({ utsnitt: r, epsg, kommuner });
          kor.puProdukter.push('byggnad');
        } else {
          await laddaSkript('vendor/sql-wasm.js');
          byggAlla = await Byggnad.hamta({
            kommuner, utsnitt: r, epsg, auth,
            logg: t => visaStatus(t),
            framsteg: f => delFramsteg('byggnader', f * 0.8),
            bekrafta: async storlek => window.confirm(`Byggnaderna för kommunen är ${fmt(storlek / 1e6)} MB. De hämtas en gång och sparas sedan i webbläsaren. Vill du hämta dem?`),
          });
        }
        delFramsteg('byggnader', 0.85, 'Räknar byggnadshöjder');
        if (kor.laserYta && val.byggnadshojd) ytaFardig = kor.laserYta;
        Byggnad.hojder(byggAlla, ytaFardig || { W: kor.dtmZ.W, H: kor.dtmZ.H, s: kor.dtmZ.s, x0: kor.dtmZ.x0, y1: kor.dtmZ.y1, dtm: kor.dtmZ.z, ndsm: new Float32Array(kor.dtmZ.z.length) });
        // användarskapade byggnader ur biblioteket (0.17.7), före allt som räknar med husen
        delFramsteg('byggnader', 0.9, 'Frågar biblioteket');
        await bibliotekISkapa(kor, byggAlla);
        // hus som användaren har dolt (0.11.0) kommer inte med någonstans
        const { byggnader: byggSynliga, dolda: byggDolda } = Objektval.tillampaHus(byggAlla, husval());
        // hus som har ritats om som byggnadskroppar (0.14.0) ersätts av kropparna
        const ers = Kropp.ersatta(kor.volymer), bygg = byggSynliga.filter(b => !ers.has(String(b.id)));
        senaste.byggnaderAlla = byggAlla; senaste.byggnader = bygg; senaste.byggnaderDolda = byggDolda;
        senaste.byggnaderErsatta = byggSynliga.filter(b => ers.has(String(b.id)));
        const medHojd = bygg.filter(b => b.hojd != null).length;
        const markning = kor.pu ? Pu.markning(['byggnad']) : null;
        filer[`byggnader/${namn}_byggnader_lokal.dxf`] = Byggnad.dxf(bygg, r, X0, Y0, Z0, { markning });
        filer[`byggnader/${namn}_byggnader_sweref.dxf`] = Byggnad.dxf(bygg, r, 0, 0, 0, { markning });
        // listan med attributen följer inte med utan konto (ägarens besked 21 december, punkt 3)
        if (!kor.pu) filer[`byggnader/${namn}_byggnader.csv`] = Byggnad.csv(bygg, X0, Y0, Z0);
        // 3D-modell i IFC för byggnader med höjd (0.8.0)
        const ifcOpt = { projekt: $('projekt').value.trim() || namn, projektId: state.projektId || namn, systemNamn: T.zon(epsg).namn, epsg,
          kalla: `Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}`.trim(), markning };
        const ifcLokal = Ifc.byggnader(bygg, Object.assign({ dx: X0, dy: Y0, dz: Z0, lokal: true, filnamn: `${namn}_byggnader_lokal.ifc` }, ifcOpt));
        if (ifcLokal.antal) {
          filer[`byggnader/${namn}_byggnader_lokal.ifc`] = ifcLokal.text;
          filer[`byggnader/${namn}_byggnader_sweref.ifc`] = Ifc.byggnader(bygg, Object.assign({ lokal: false, filnamn: `${namn}_byggnader_sweref.ifc` }, ifcOpt)).text;
        }
        else if (bygg.length) {
          // Säg till direkt, inte bara i info-filen (0.8.1).
          varningar.push('Byggnader: ingen IFC-fil skapades, eftersom ingen byggnad fick någon höjd. '
            + (!val.byggnadshojd ? 'Kryssa i Höjd ur laserdatan och skapa underlaget igen.' : 'Det finns ingen laserdata för området.'));
        }
        const per = Byggnad.perTyp(bygg);
        extraInfo.push('', 'BEFINTLIGA BYGGNADER',
          '  Källa: Byggnad Nedladdning, vektor. © Lantmäteriet. Bearbetad: utvald och omprojicerad. Licens: CC BY 4.0.',
          ...(markning ? ['  ' + markning, '  Utan eget konto kommer bara fotavtrycken med, utan typ, ändamål, husnummer och adress. Samma text står på lagret KALLA i DXF-filerna.'] : []),
          `  ${bygg.length} byggnader som berör utsnittet. Hela fotavtrycket är med, även den del som ligger utanför.`,
          ...(byggDolda.length ? [`  ${byggDolda.length} ${byggDolda.length === 1 ? 'byggnad är dold' : 'byggnader är dolda'} i 3D-vyn och är inte med i filerna eller skuggorna.`] : []),
          ...(byggSynliga.length > bygg.length ? [`  ${byggSynliga.length - bygg.length} ${byggSynliga.length - bygg.length === 1 ? 'byggnad är ritad' : 'byggnader är ritade'} som byggnadskropp i skissen och finns där i stället.`] : []),
          ...Object.keys(per).sort().map(t => `    ${t}: ${per[t]} st (lager ${Byggnad.lagerFor({ typ: t })})`),
          '  Fotavtrycken är oftast inmätta vid takkanten, inte vid fasaden, och kan avvika någon meter.',
          '  Kontrollera mot grundkartan eller en inmätning innan de används för projektering.',
          '  DXF: fotavtrycket på markhöjden, BYGGNAD_TAK på takhöjden när den är känd, BYGGNAD_TEXT med husnummer, ändamål och höjd.',
          kor.laserYta && val.byggnadshojd
            ? `  Höjd över mark ur laserdata ${kor.laserDatum} (90:e percentilen inom fotavtrycket) för ${medHojd} av ${bygg.length} byggnader. Taken är förenklade till platta.`
            : '  Ingen höjd: laserdata hämtades inte. Markhöjd ur Markhöjdmodell (median inom fotavtrycket).',
          ...(kor.pu ? [] : ['  CSV (semikolon): id, typ, ändamål, husnummer, namn, huvudbyggnad, yta, tyngdpunkt, markhöjd och höjd (höjder minus Z0).']),
          ifcLokal.antal
            ? `  IFC (IFC4): ${ifcLokal.antal} ${ifcLokal.antal === 1 ? 'byggnad som volym' : 'byggnader som volymer'} från markhöjden till takhöjden, med platta tak och gårdar som hål. Varje hus är ett eget objekt`
              + ' (IfcBuildingElementProxy) med husnummer, ändamål och höjd i egenskaperna Hojdkurvor_Byggnad. _lokal.ifc har samma nollpunkt, vridning och Z0 som'
              + ' de lokala DXF-filerna; _sweref.ifc har SWEREF-koordinater och höjder i RH 2000. Samma hus får samma id vid en ny export.'
              + (ifcLokal.utanHojd ? ` ${ifcLokal.utanHojd} ${ifcLokal.utanHojd === 1 ? 'byggnad' : 'byggnader'} utan höjd är inte med.` : '')
            : '  IFC: ingen byggnad har höjd, så ingen IFC-fil skapades. Kryssa i Höjd ur laserdatan.');
        sammanExtra.push(['Byggnader', `${bygg.length} st` + (medHojd ? `, ${medHojd} med höjd` : '')]);
        visaByggnaderKarta(bygg, tt);
        visaLagring();
      } catch (e) { console.error(e); varningar.push('Byggnader: ' + e.message); }
    }
  }

  /** Skissade volymer utan golvnivå ställs på marken. */
  function stallVolymerPaMarken(kor) {
    const { senaste, volymer } = kor;
    // skissade volymer utan golvnivå står på marken i fotavtryckets tyngdpunkt
    volymer.forEach(v => {
      if ((v.golv == null || !(v.golv === v.golv)) && kor.dtmZ) { const c = Platsanalys.tyngdpunkt(v.fotavtryck); v.golv = Math.round(Analys.nod(kor.dtmZ, kor.dtmZ.z, c[0], c[1]) * 100) / 100; }
    });
    // kroppar som ligger helt utanför utsnittet (t.ex. kvar från en äldre skiss på ett annat ställe) kommer inte med i
    // analyserna och filerna (0.17.4), så att Zooma allt i ritprogrammet visar projektet; de finns kvar i projektet
    const utanfor = volymer.filter(v => utanforUtsnittet(v.fotavtryck, kor.r));
    if (utanfor.length) kor.varningar.push(`Skissen: ${utanfor.length === 1 ? `${utanfor[0].namn || 'en kropp'} ligger` : `${utanfor.length} kroppar (${utanfor.map(v => v.namn || v.id).slice(0, 5).join(', ')}${utanfor.length > 5 ? ' …' : ''}) ligger`} utanför utsnittet och kom inte med i analyserna och filerna.`);
    senaste.volymer = volymer.filter(v => v.golv != null && v.golv === v.golv && !utanfor.includes(v));
  }
  /** Om ett fotavtryck ligger helt utanför utsnittet r (med 10 m marginal) (0.17.4). */
  function utanforUtsnittet(fot, r, marg = 10) {
    if (!r || !Array.isArray(fot) || !fot.length) return false;
    const xs = fot.map(p => p[0]), ys = fot.map(p => p[1]);
    return Math.max(...xs) < r.xmin - marg || Math.min(...xs) > r.xmax + marg || Math.max(...ys) < r.ymin - marg || Math.min(...ys) > r.ymax + marg;
  }

  /** Träd, höjd över mark och skuggstudie ur ytmodellen. */
  async function skapaAnalyser(kor) {
    const { MARG_SKUGGA, X0, Y0, Z0, behoverYta, delFramsteg, epsg, extraInfo, filer, mitt, namn, projekt, r, res, sammanExtra, senaste, skuggDatum, skuggTider, tt, val, varningar } = kor;
    // --- Analyser: träd, höjd över mark, skuggor
    if (behoverYta && (kor.laserYta || val.skugga || val.fasadsol)) {
      try {
        delFramsteg('analys', 0, 'Bygger ytmodell');
        const y = kor.laserYta || ({ W: kor.dtmZ.W, H: kor.dtmZ.H, s: kor.dtmZ.s, x0: kor.dtmZ.x0, y1: kor.dtmZ.y1, dtm: kor.dtmZ.z, ndsm: new Float32Array(kor.dtmZ.z.length), dsm: Float32Array.from(kor.dtmZ.z) });
        if (!kor.laserYta) varningar.push(`${val.skugga ? 'Skuggstudien' : 'Sol på fasaderna'} räknades utan laserdata, så bara terrängen${senaste.volymer.length ? ' och skissen' : ''} kastar skugga.`);
        senaste.yta = y;
        const iUtsnitt = t => t.x >= r.xmin && t.x <= r.xmax && t.y >= r.ymin && t.y <= r.ymax;
        let tradDolda = [];
        if (val.trad && kor.laserYta) {
          delFramsteg('analys', 0.1, 'Söker träd');
          const hittade = Analys.hittaTrad(y).filter(iUtsnitt);
          // träd på eller precis vid en byggnad är oftast takkanten, inte ett träd (0.8.0)
          const { kvar: tradHittade, borttagna: tradVidHus } = Byggnad.tradVidByggnader(hittade, senaste.byggnader, TRAD_VID_HUS);
          // egna val för enskilda träd (0.11.0): dolda och rättade
          const { trad: tradMedUtanfor, dolda } = Objektval.tillampaTrad(tradHittade, tradval());
          // egna träd utanför utsnittet (kvar från en äldre plats) kommer inte med (0.17.4)
          const trad = tradMedUtanfor.filter(iUtsnitt);
          if (trad.length < tradMedUtanfor.length) varningar.push(`Träd: ${tradMedUtanfor.length - trad.length} egna träd ligger utanför utsnittet och kom inte med.`);
          // egna träd (ritade eller flyttade i planvyn) får markhöjden ur markmodellen (0.16.7, EZ)
          for (const t of trad.concat(dolda)) if (t.zMark == null) { const z = Analys.nod(y, y.dtm, t.x, t.y); if (z === z) t.zMark = z; }
          senaste.tradAlla = tradHittade; senaste.trad = trad; tradDolda = dolda;
          const sym = tradsymbol(); kor.tradsymbol = sym;
          filer[`trad/${namn}_trad_lokal.dxf`] = Analys.dxfTrad(trad, r, X0, Y0, Z0, sym);
          filer[`trad/${namn}_trad_sweref.dxf`] = Analys.dxfTrad(trad, r, 0, 0, 0, sym);
          filer[`trad/${namn}_trad.csv`] = Analys.csvTrad(trad, X0, Y0, Z0);
          // ett IFC-objekt per träd med ursprunget i stammen vid marken (0.17.3, ED steg 1)
          let tradIfc = 0;
          if (trad.length) {
            const ifcOpt = { projekt: projekt || namn, projektId: state.projektId || namn, systemNamn: T.zon(epsg).namn, epsg,
              kalla: `Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}`.trim(), laserDatum: kor.laserDatum };
            const il = Ifc.trad(trad, Object.assign({ dx: X0, dy: Y0, dz: Z0, lokal: true, filnamn: `${namn}_trad_lokal.ifc` }, ifcOpt));
            filer[`trad/${namn}_trad_lokal.ifc`] = il.text;
            filer[`trad/${namn}_trad_sweref.ifc`] = Ifc.trad(trad, Object.assign({ lokal: false, filnamn: `${namn}_trad_sweref.ifc` }, ifcOpt)).text;
            tradIfc = il.antal;
          }
          extraInfo.push('', 'TRÄD',
            `  ${trad.length} träd med höjd minst 3 m, hittade som toppar i höjd över mark (laserdata ${kor.laserDatum}).`,
            '  Toppar utan markträffar under kronan räknas som tak och är borttagna. I tät skog hittas inte alla träd.',
            senaste.byggnader
              ? (tradVidHus.length
                ? `  ${tradVidHus.length} ${tradVidHus.length === 1 ? 'topp' : 'toppar'} på eller högst ${fmt(TRAD_VID_HUS, 1)} m från en byggnad ${tradVidHus.length === 1 ? 'är borttagen' : 'är borttagna'}, eftersom det oftast är byggnaden som är inmätt.`
                : `  Ingen topp låg på eller högst ${fmt(TRAD_VID_HUS, 1)} m från en byggnad.`)
              : '  Kryssa i Befintliga byggnader för att också ta bort toppar som ligger på eller precis vid en byggnad.',
            ...(dolda.length || trad.some(t => t.andrat) ? [`  Ändrade i 3D-vyn: ${dolda.length} dolda, ${trad.filter(t => t.andrat).length} med egen höjd, krona eller art. De dolda är inte med i filerna eller skuggorna.`] : []),
            `  DXF: ett block per träd på lagret TRAD_KRONA (${Tradsymbol.VAL.find(v => v[0] === sym)[1].toLowerCase()}), insatt i stammen på marken och skalat efter kronan,`,
            '  med attributen HOJD, KRONA, ART, TOPP och MARK (dolda). Blocken heter TRAD_LOV, TRAD_BARR och TRAD_RING och har radien 1,',
            '  så att de kan bytas mot egna block. TRAD_STAM: punkt på marken. TRAD_TEXT: höjden.',
            `  IFC (IFC4): ${tradIfc} träd som egna objekt (IfcGeographicElement) med 3D-vyns trädmodell (stam och krona), ursprunget i stammen vid marken och`,
            '  höjd, krona och art i egenskaperna Hojdkurvor_Trad. Läses in i Revit och Archicad; CSV:n kan användas för att placera egna',
            '  objekt (till exempel Enscape-proxies) på punkterna. _lokal och _sweref som för DXF-filerna.',
            '  CSV: id;x;y;x_lokal;y_lokal;markhojd;tradhojd_m;topphojd;kronbredd_m;art (höjder minus Z0; art utan val är gissad ur formen).');
          sammanExtra.push(['Träd', `${fmt(trad.length)} st`]);
          visaTradKarta(trad, tt);
        }
        if (kor.laserYta) {   // bilden behövs också som lager i utskriften
          const homC = Utskrift.homCanvas(y.ndsm, y.W, y.H), bild = homC.toDataURL('image/png');
          senaste.hom = { bild, x0: y.x0, y1: y.y1, W: y.W, H: y.H, s: y.s };
          if (val.hom) {
            const png = await (await fetch(bild)).arrayBuffer();
            filer[`hojd_over_mark/${namn}_hojd_over_mark.png`] = png;
            // världsfilen med bildens namn (SWEREF) läses av sig själv; _lokal är ett alternativ (AW)
            filer[`hojd_over_mark/${namn}_hojd_over_mark.pgw`] = Analys.varldsfil(y.x0, y.y1, y.s);
            filer[`hojd_over_mark/${namn}_hojd_over_mark_lokal.pgw`] = Analys.varldsfil(y.x0, y.y1, y.s, X0, Y0);
            extraInfo.push('', 'HÖJD ÖVER MARK',
              '  Bild med 1 m pixlar. Färg efter höjd över mark: under 1,5 m genomskinlig, 1,5–4, 4–8, 8–15, 15–25 och över 25 m.',
              '  Världsfilen .pgw med samma namn som bilden är i SWEREF. _lokal.pgw är i de lokala koordinaterna: byt namn på den om du vill ha det. Se SA_ANVANDER_DU_BILDERNA.txt.');
            // på kartan bara inom utsnittet, som i utskriften
            const i0 = Math.max(0, Math.round((r.xmin - y.x0) / y.s)), i1 = Math.min(y.W, Math.round((r.xmax - y.x0) / y.s) + 1);
            const j0 = Math.max(0, Math.round((y.y1 - r.ymax) / y.s)), j1 = Math.min(y.H, Math.round((y.y1 - r.ymin) / y.s) + 1);
            const klipp = document.createElement('canvas'); klipp.width = i1 - i0; klipp.height = j1 - j0;
            klipp.getContext('2d').drawImage(homC, -i0, -j0);
            const kb = bildTillKarta(klipp, y.x0 + i0 * y.s, y.y1 - j0 * y.s, y.s, epsg);
            visaKartbild(senaste, 'hom', kb, { opacity: 0.85, interactive: false });
            sammanExtra.push(['Höjd över mark', 'bild med världsfil']);
          }
        }
        // dolda träd och hus (0.11.0) kastar ingen skugga
        // dolda hus och hus som ersatts av en byggnadskropp skärs bort; kropparna (utom de som rivs) bränns in nedan
        if (kor.laserYta) y.dsm = Objektval.skarBort(y, y.dsm, { trad: tradDolda, hus: (senaste.byggnaderDolda || []).concat(senaste.byggnaderErsatta || []) });
        const volA = Kropp.for3d(senaste.volymer);
        // sol på fasaderna (0.15.0): omgivningen utan kropparna, och utan det som står där de står
        // utan träden i ytmodellen (0.16.8): de räknas för sig, som kronor som släpper igenom en del av solen
        // bara terrängen och husen (0.17.2): övrig växtlighet i laserdatan skuggade förut också utan träd
        if (val.fasadsol && volA.length) {
          const utanKroppar = Fasadsol.rensaUnderKroppar(y, volA);
          kor.ytaFasad = { W: y.W, H: y.H, s: y.s, x0: y.x0, y1: y.y1, dtm: y.dtm, dsm: kor.laserYta ? Objektval.baraHus(y, utanKroppar, senaste.byggnader || []) : utanKroppar };
        }
        if (volA.length) y.dsm = Platsanalys.branInVolymer(y, y.dsm, volA);
        if (val.skugga) {
          delFramsteg('analys', 0.3, 'Räknar skuggor');
          const tider = [];
          for (const k of ['mars', 'juni', 'sept', 'dec'].filter(x => skuggDatum.includes(x))) {
            const l = Sol.lokal(Sol.solhandelse(SOL_AR, k));
            for (const [h, mi] of skuggTider) {
              const ms = Sol.lokalTillMs(l.ar, l.man, l.dag, h, mi);
              const pos = Sol.solensLage(ms, mitt.lat, mitt.lon);
              tider.push({ k, ms, ...pos, etikett: `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`,
                lager: `SKUGGA_${String(l.man).padStart(2, '0')}${String(l.dag).padStart(2, '0')}_${String(h).padStart(2, '0')}${String(mi).padStart(2, '0')}` });
            }
          }
          const synliga = tider.filter(t => t.h > 2);
          const sk = Analys.skuggor(y, r, synliga, { konv: mitt.konvergens, maxAvst: MARG_SKUGGA });
          synliga.forEach((t, i) => { t.konturer = Analys.maskKonturer(sk, sk.masker[i]); t.andel = sk.masker[i].reduce((a, v) => a + v, 0) / sk.masker[i].length; });
          senaste.skuggor = synliga;
          await laddaPdf();
          const DNAMN = { mars: 'Vårdagjämning', juni: 'Sommarsolstånd', sept: 'Höstdagjämning', dec: 'Vintersolstånd' };
          const rader = ['mars', 'juni', 'sept', 'dec'].filter(x => skuggDatum.includes(x)).map(k => {
            const l = Sol.lokal(Sol.solhandelse(SOL_AR, k));
            return {
              namn: DNAMN[k], under: `${l.dag}/${l.man} ${SOL_AR}, ${Sol.offsetMin(Sol.lokalTillMs(l.ar, l.man, l.dag, 12)) === 120 ? 'sommartid' : 'normaltid'}`,
              tider: tider.filter(t => t.k === k).map(t => ({ etikett: `kl ${t.etikett}`, konturer: t.konturer || [], text: t.h > 2 ? '' : 'solen står för lågt' })),
            };
          });
          const skuggOpt = {
            utsnitt: r, rader, kurvor: res.kurvor, fonter, byggnader: senaste.byggnader, volymer: Kropp.forAnalys(senaste.volymer),
            titel: { projekt, kommun: kommunText(), system: `${T.zon(epsg).namn}, RH 2000` },
            notis: [(kor.laserYta ? `Skuggor från terräng, träd och byggnader enligt laserdata ${kor.laserDatum}. Träd räknas som täta.` : 'Skuggor från terrängen (ingen laserdata).') +
              (senaste.volymer.length ? ' Skissade volymer ingår.' : '') + ` Skuggor från objekt mer än ${MARG_SKUGGA} m utanför utsnittet ingår inte.`,
              `Grått: skugga på marken${senaste.byggnader && senaste.byggnader.length ? ', svart linje: befintliga hus' : ''}${senaste.volymer.length ? ', orange linje: skissade volymer' : ''}. Rutnätsnord uppåt. Underlag för tidiga skeden.`].concat(husMarkning(kor) || []),
          };
          senaste.skuggOpt = skuggOpt;
          filer[`skuggor/${namn}_skuggstudie.pdf`] = Utskrift.skuggblad(skuggOpt);
          extraInfo.push('', 'SKUGGSTUDIE',
            `  Skuggor på marken från terräng, träd och byggnader, ${synliga.length} tidpunkter. Träd räknas som täta.`,
            `  Objekt upp till ${MARG_SKUGGA} m utanför utsnittet är med. Upplösning 1 m.`,
            '  Fil: _skuggstudie.pdf. Tidpunkter (svensk tid):',
            ...synliga.map(t => `    ${t.lager.replace(/^SKUGGA_(\d\d)(\d\d)_.*$/, (_, mm, dd) => `${+dd}/${+mm}`)} kl ${t.etikett}: solhöjd ${fmt(t.h, 1)}°, azimut ${fmt(t.az)}°, skugga på ${fmt(t.andel * 100)} % av utsnittet`),
            ...(tider.length > synliga.length ? [`  ${tider.length - synliga.length} tidpunkter hoppades över eftersom solen stod lägre än 2°.`] : []));
          sammanExtra.push(['Skuggstudie', `${synliga.length} tidpunkter`]);
          state.skuggaVal = Math.max(0, synliga.findIndex(t => t.k === 'mars' && t.etikett === '12:00'));
        }
      } catch (e) {
        console.error(e);
        varningar.push('Analyser: ' + e.message);
      }
    }
    if ((val.trad || val.hom) && !kor.laserYta) varningar.push('Träd och höjd över mark kräver laserdata och kunde inte skapas.');
  }

  /** Höjdpunkter, lutning och skyfall ur markmodellen. */
  async function skapaMarklager(kor) {
    const { MARG_SKYFALL, X0, Y0, Z0, delFramsteg, epsg, extraInfo, filer, mos, namn, r, sammanExtra, senaste, val, varningar } = kor;
    // --- Höjdpunkter, lutning och skyfall ur markmodellen
    if (val.hojdpunkter && kor.dtmZ) {
      const hp = Platsanalys.hojdpunkter(kor.dtmZ, r, Number($('hojdpunkt-steg').value));
      senaste.hojdpunkter = hp;
      filer[`topo/${namn}_hojdpunkter_lokal.dxf`] = Platsanalys.dxfHojdpunkter(hp, r, X0, Y0, Z0);
      filer[`topo/${namn}_hojdpunkter_sweref.dxf`] = Platsanalys.dxfHojdpunkter(hp, r, 0, 0, 0);
      extraInfo.push('', 'HÖJDPUNKTER',
        `  ${hp.length} punkter var ${$('hojdpunkt-steg').value} m på jämna koordinater, markhöjd ur Markhöjdmodell (1 m).`,
        '  DXF-lager: HOJDPUNKT (punkt på rätt höjd och kryss), HOJDPUNKT_TEXT (höjd' + (Z0 ? ' minus Z0' : ' i RH 2000') + ').');
      sammanExtra.push(['Höjdpunkter', `${fmt(hp.length)} st`]);
      visaHojdpunkter(hp, epsg);
    }
    /** Ett platsanalyslager som JPEG med världsfiler (lokal och SWEREF), som ortofotot. */
    const lagerBild = async (b, bas) => {
      const url = b.canvas.toDataURL('image/jpeg', 0.9);
      filer[`${bas}.jpg`] = await (await fetch(url)).arrayBuffer();
      filer[`${bas}.jgw`] = Analys.varldsfil(b.x0, b.y1, b.s);
      filer[`${bas}_lokal.jgw`] = Analys.varldsfil(b.x0, b.y1, b.s, X0, Y0);
      return `${b.W} × ${b.H} pixlar, ${String(b.s).replace('.', ',')} m per pixel`;
    };
    if ((val.lutning || val.skyfall) && kor.dtmZ) {
      try {
        delFramsteg('platsanalys', 0, val.skyfall ? 'Räknar lutning och skyfall' : 'Räknar lutning');
        if (val.lutning) {
          const g1 = T.rutnat(mos, { xmin: r.xmin - 2, xmax: r.xmax + 2, ymin: r.ymin - 2, ymax: r.ymax + 2 }, 1, epsg);
          const ltHel = Platsanalys.lutning(g1, r, 1);
          const lt = klippRaster(ltHel, r);
          const konturer = Platsanalys.lutningKonturer(lt);
          const bild = { url: Platsanalys.lutningCanvas(lt).toDataURL('image/png'), x0: lt.x0, y1: lt.y1, s: lt.s, W: lt.W, H: lt.H };
          senaste.lutning = { lt: { andel: ltHel.andel }, konturer, bild };
          const ltBild = await lagerBild(Platsanalys.lutningBild(lt, r), `platsanalys/${namn}_lutning`);
          extraInfo.push('', 'LUTNING',
            `  Filer: _lutning.jpg (${ltBild}, med .jgw som ortofotot) och _lutning.pdf (vektor).`,
            '  Lutning ur Markhöjdmodell (1 m), räknad över 2 m. Klasser efter tillgänglighet:',
            ...Platsanalys.LUTNING.map((k, i) => `    ${k.namn}: ${fmt(ltHel.andel[i] * 100)} % av utsnittet`));
          sammanExtra.push(['Lutning', `${fmt((ltHel.andel[0] + ltHel.andel[1]) * 100)} % flackare än 1:20`]);
          visaRasterLager('lutning', bild, epsg, 0.75);
        }
        if (val.skyfall) {
          delFramsteg('platsanalys', 0.4, 'Räknar skyfall');
          const omr = { xmin: r.xmin - MARG_SKYFALL, ymin: r.ymin - MARG_SKYFALL, xmax: r.xmax + MARG_SKYFALL, ymax: r.ymax + MARG_SKYFALL };
          const sSky = Math.max(1, Math.ceil(Math.sqrt((omr.xmax - omr.xmin) * (omr.ymax - omr.ymin) / 1.5e6)));
          const gs = T.rutnat(mos, omr, sSky, epsg);
          const befSpar = senaste.byggnader ? Byggnad.somVolymer(senaste.byggnader, { utanHojd: 3 }) : [];
          const hinder = Kropp.for3d(senaste.volymer).concat(befSpar);
          if (hinder.length) gs.z = Platsanalys.branInVolymer(gs, gs.z, hinder, { spar: true });
          await new Promise(ok => setTimeout(ok, 0));
          const sk = Platsanalys.skyfall(gs, r);
          senaste.skyfall = sk;
          const skBild = await lagerBild(Platsanalys.skyfallBild(sk, r), `platsanalys/${namn}_skyfall`);
          extraInfo.push('', 'SKYFALL',
            `  Filer: _skyfall.jpg (${skBild}, med .jgw som ortofotot) och _skyfall.pdf (vektor).`,
            `  Lågpunkter (instängda områden) och flödesvägar ur Markhöjdmodell (${sSky} m), ${MARG_SKYFALL} m runt utsnittet.` + (senaste.volymer.length ? ' Skissade volymer räknas som hinder.' : '') + (befSpar.length ? ` ${befSpar.length} befintliga byggnader räknas som hinder.` : ''),
            '  Ingen hänsyn till ledningar, trummor, infiltration eller regnets mängd.',
            ...sk.lagpunkter.map((l, i) => `    L${i + 1}: ${fmt(l.yta)} m², största djup ${fmt(l.maxDjup, 2)} m, ${fmt(l.volym, 1)} m³`));
          sammanExtra.push(['Skyfall', `${sk.lagpunkter.length} lågpunkter, ${sk.floden.length} flödesvägar`]);
          visaSkyfall(sk, epsg);
        }
      } catch (e) { console.error(e); varningar.push('Platsanalys: ' + e.message); }
    }
  }

  /** Skissens volymer som DXF. */
  /** Koordinatkryss med jämna intervall över utsnittet, som ett eget DXF-lager i zip-filen (0.16.7, DR). */
  function skapaKoordinatkryss(kor) {
    const { X0, Y0, extraInfo, filer, namn, r, varningar } = kor;
    try {
      const { steg } = Platsanalys.koordinatkryss(r);
      filer[`koordinater/${namn}_koordinatkryss_lokal.dxf`] = Platsanalys.dxfKoordinatkryss(r, X0, Y0);
      filer[`koordinater/${namn}_koordinatkryss_sweref.dxf`] = Platsanalys.dxfKoordinatkryss(r, 0, 0);
      extraInfo.push('', 'KOORDINATKRYSS',
        `  koordinater/: kryss var ${fmt(steg)}:e meter i ${T.zon(kor.epsg).namn} (lagret KOORDINATKRYSS), med öst- och nordvärdet vid varje kryss (KOORDINATKRYSS_TEXT).`,
        '  I den lokala filen ligger kryssen på sina SWEREF-värden, flyttade och vridna som resten av de lokala filerna.');
    } catch (e) { console.error(e); varningar.push('Koordinatkryssen: ' + e.message); }
  }
  function skapaSkissfiler(kor) {
    const { X0, Y0, Z0, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, varningar } = kor;
    if (senaste.volymer.length) {
      filer[`skiss/${namn}_volymer_lokal.dxf`] = Platsanalys.dxfVolymer(senaste.volymer, r, X0, Y0, Z0);
      filer[`skiss/${namn}_volymer_sweref.dxf`] = Platsanalys.dxfVolymer(senaste.volymer, r, 0, 0, 0);
      sammanExtra.push(['Skiss', `${senaste.volymer.length} volymer`]);
      // skissen som IFC (0.17.4), samma form som i 3D-vyn. Kroppar som ersätter Lantmäteriets hus ligger med de
      // befintliga byggnaderna i byggnader/ (0.17.5, ägarens synpunkt), inte i skissen.
      try {
        const opt = ifcInst(kor);
        const ersatt = v => v.kalla != null && (Kropp.omgivning(v) || Kropp.status(v) === 'befintlig');
        const skissV = senaste.volymer.filter(v => !ersatt(v)), ersV = senaste.volymer.filter(v => ersatt(v) && Kropp.status(v) !== 'rivs');
        if (ersV.length) {
          const bygg = (senaste.byggnader || []).filter(b => b.hojd != null && b.mark != null);
          const bl = Ifc.byggnader(bygg, Object.assign({ dx: X0, dy: Y0, dz: Z0, lokal: true, filnamn: `${namn}_byggnader_lokal.ifc`, ersatta: ersV, markning: husMarkning(kor) }, opt));
          filer[`byggnader/${namn}_byggnader_lokal.ifc`] = bl.text;
          filer[`byggnader/${namn}_byggnader_sweref.ifc`] = Ifc.byggnader(bygg, Object.assign({ lokal: false, filnamn: `${namn}_byggnader_sweref.ifc`, ersatta: ersV, markning: husMarkning(kor) }, opt)).text;
          extraInfo.push('', 'ERSATTA HUS',
            `  byggnader/: ${bl.ersatta} ${bl.ersatta === 1 ? 'hus som är ersatt' : 'hus som är ersatta'} av en kropp ligger i byggnadernas IFC med kroppens form (IfcBuildingElementProxy, egenskaperna Hojdkurvor_Skiss),`,
            '  inte i skissens IFC.');
        }
        const il = Ifc.skiss(skissV, Object.assign({ dx: X0, dy: Y0, dz: Z0, lokal: true, filnamn: `${namn}_volymer_lokal.ifc` }, opt));
        if (il.antal) {
          filer[`skiss/${namn}_volymer_lokal.ifc`] = il.text;
          filer[`skiss/${namn}_volymer_sweref.ifc`] = Ifc.skiss(skissV, Object.assign({ lokal: false, filnamn: `${namn}_volymer_sweref.ifc` }, opt)).text;
          extraInfo.push('', 'SKISS',
            `  skiss/: kropparna som DXF (fotavtryck, takfot och ytor) och IFC (${il.antal} ${il.antal === 1 ? 'kropp' : 'kroppar'} med samma form som i 3D-vyn, IfcBuildingElementProxy`,
            '  med status, golv och höjd i egenskaperna Hojdkurvor_Skiss). Det som rivs är inte med i IFC:n.');
        }
      } catch (e) { console.error(e); varningar.push('Skissen som IFC: ' + e.message); }
    }
  }
  /** Terrängen som IFC i topo/ (0.17.5, ägarens synpunkt): markmodellen som en triangelyta, utglesad vid stora utsnitt. */
  function skapaTerrangIfc(kor) {
    const { X0, Y0, Z0, extraInfo, filer, namn, senaste, varningar } = kor;
    if (!senaste.rutnat) return;
    try {
      const opt = ifcInst(kor);
      const il = Ifc.terrang(senaste.rutnat, Object.assign({ dx: X0, dy: Y0, dz: Z0, lokal: true, filnamn: `${namn}_terrang_lokal.ifc` }, opt));
      if (!il.antal) return;
      filer[`topo/${namn}_terrang_lokal.ifc`] = il.text;
      filer[`topo/${namn}_terrang_sweref.ifc`] = Ifc.terrang(senaste.rutnat, Object.assign({ lokal: false, filnamn: `${namn}_terrang_sweref.ifc` }, opt)).text;
      extraInfo.push('', 'TERRÄNG SOM IFC',
        `  topo/: markmodellen som en triangelyta (IfcGeographicElement, TERRAIN) med ${il.trianglar} trianglar, ${fmt(il.steg)} m mellan punkterna.`,
        '  Samma terräng ligger i den samlade IFC:n i roten.');
    } catch (e) { console.error(e); varningar.push('Terrängen som IFC: ' + e.message); }
  }
  /** Det som är gemensamt för IFC-filerna. */
  /** Märkningen (JI) för en fil med hus ur Byggnad i läget utan konto, annars null (0.17.10). */
  const husMarkning = kor => (kor.pu && kor.puProdukter.includes('byggnad') ? Pu.markning(['byggnad']) : null);
  function ifcInst(kor) {
    return { projekt: $('projekt').value.trim() || kor.namn, projektId: state.projektId || kor.namn, systemNamn: T.zon(kor.epsg).namn, epsg: kor.epsg,
      kalla: `Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}`.trim(), laserDatum: kor.laserDatum };
  }
  /**
   * Samlad IFC i roten (0.17.4): befintliga byggnader med höjd, skissen och träden i en fil, med samma id som i de
   * separata filerna; från 0.17.5 också terrängen. Bara när det finns något utöver terrängen.
   */
  function skapaSamladIfc(kor) {
    const { X0, Y0, Z0, extraInfo, filer, namn, senaste, varningar } = kor;
    const delar = { byggnader: (senaste.byggnader || []).filter(b => b.hojd != null && b.mark != null), volymer: (senaste.volymer || []).filter(v => Kropp.status(v) !== 'rivs'), trad: senaste.trad || [],
      terrang: senaste.rutnat || null };
    if ([delar.byggnader, delar.volymer, delar.trad].filter(l => l.length).length < 1) return;
    try {
      const opt = ifcInst(kor);
      const il = Ifc.modell(delar, Object.assign({ dx: X0, dy: Y0, dz: Z0, lokal: true, filnamn: `${namn}_samlad_lokal.ifc`, markning: husMarkning(kor) }, opt));
      filer[`${namn}_samlad_lokal.ifc`] = il.text;
      filer[`${namn}_samlad_sweref.ifc`] = Ifc.modell(delar, Object.assign({ lokal: false, filnamn: `${namn}_samlad_sweref.ifc`, markning: husMarkning(kor) }, opt)).text;
      extraInfo.push('', 'SAMLAD IFC',
        `  _samlad_lokal.ifc och _samlad_sweref.ifc innehåller ${[il.antal.byggnader && `${il.antal.byggnader} befintliga byggnader`, il.antal.skiss && `${il.antal.skiss} skissade kroppar`, il.antal.trad && `${il.antal.trad} träd`, il.antal.terrang && 'terrängen'].filter(Boolean).join(', ')} i en fil,`,
        '  med samma id som i filerna under byggnader/, skiss/, trad/ och topo/, så att en ny export kan ersätta en gammal.');
    } catch (e) { console.error(e); varningar.push('Samlad IFC: ' + e.message); }
  }

  /** Skydd och risker från andra myndigheter. */
  async function skapaSkydd(kor) {
    const { delFramsteg, epsg, extraInfo, r, sammanExtra, senaste, val, varningar } = kor;
    // --- Skydd och risker från andra myndigheter
    if (val.skydd) {
      delFramsteg('skydd', 0, 'Hämtar fornlämningar, skyddad natur och översvämning');
      const tillZon = epsg === 3006 ? (p => p) : (f => p => f(p))(T.omvandlare(3006, epsg).forward);
      const llTillZon = (f => p => f(p))(T.omvandlare(4326, epsg).forward);
      const b100 = tmRuta({ xmin: r.xmin - 100, ymin: r.ymin - 100, xmax: r.xmax + 100, ymax: r.ymax + 100 }, epsg, 0);
      const bUts = tmRuta(r, epsg, 0);
      const llUts = (() => { const t = tillLatLng(epsg), k = T.kantlinje(r).map(t);
        return { syd: Math.min(...k.map(q => q[0])), nord: Math.max(...k.map(q => q[0])), vast: Math.min(...k.map(q => q[1])), ost: Math.max(...k.map(q => q[1])) }; })();
      const ll = (() => { const t = tillLatLng(epsg), k = T.kantlinje({ xmin: r.xmin - 300, ymin: r.ymin - 300, xmax: r.xmax + 300, ymax: r.ymax + 300 }).map(t);
        return { syd: Math.min(...k.map(q => q[0])), nord: Math.max(...k.map(q => q[0])), vast: Math.min(...k.map(q => q[1])), ost: Math.max(...k.map(q => q[1])) }; })();
      const fel = e => ({ fel: (e && e.message) || 'okänt fel' });
      // Vattnet till strandskyddet tas om hand i skapaStrandskydd, efter marktäcket (0.13.5); frågan går under tiden
      kor.vattenOsm = Geodata.vatten(ll, llTillZon).then(v => ({ v }), e => ({ fel: (e && e.message) || 'okänt fel' }));
      const [lam, nat, ovs] = await Promise.allSettled([
        Geodata.lamningar(b100, tillZon), Geodata.skyddadNatur(bUts, tillZon, llUts, llTillZon), Geodata.oversvamning(bUts),
      ]);
      senaste.lamningar = lam.status === 'fulfilled' ? lam.value : fel(lam.reason);
      senaste.natur = nat.status === 'fulfilled' ? nat.value : fel(nat.reason);
      // klippta till utsnittet med 50 m marginal (0.16.4, DE): stora områden gjorde kartan och planvyn sega
      if (Array.isArray(senaste.natur)) {
        const ruta = { xmin: r.xmin - 50, ymin: r.ymin - 50, xmax: r.xmax + 50, ymax: r.ymax + 50 };
        senaste.natur.forEach(o => {
          const n = o.ringar.reduce((s, x) => s + x.length, 0);
          o.ringar = Geodata.klippRingar(o.ringar, ruta);
          if (o.ringar.reduce((s, x) => s + x.length, 0) < n) o.klippt = true;
          // gränslinjerna slutar rakt vid klippningen i stället för att gå runt längs den (0.16.7)
          o.kanter = Geodata.kanter(o.ringar, ruta);
        });
        for (let i = senaste.natur.length - 1; i >= 0; i--) if (!senaste.natur[i].ringar.length) senaste.natur.splice(i, 1);
      }
      if (nat.status === 'fulfilled' && nat.value.reserv) {
        // Naturvårdsverket svarade inte: det som finns i OpenStreetMap visas i stället (0.14.4)
        const rv = nat.value.reserv;
        varningar.push(`Skyddad natur: Naturvårdsverket svarade inte (${rv.fel}). ${rv.antal ? `${rv.antal} område${rv.antal > 1 ? 'n' : ''} från OpenStreetMap visas i stället, inte kontrollerade mot Naturvårdsregistret.` : 'OpenStreetMap har inget skyddat område här, men det är inte säkert att det stämmer.'}`);
        senaste.naturReserv = true;
      } else if (nat.status === 'fulfilled' && nat.value.saknas) {
        // Svarade bara den ena av Naturvårdsverkets två tjänster går det inte att säga att området är fritt (0.13.4)
        if (nat.value.length) varningar.push(`Skyddad natur: listan är inte fullständig (${nat.value.saknas}).`);
        else senaste.natur = { fel: nat.value.saknas };
      }
      senaste.oversvamning = ovs.status === 'fulfilled' ? ovs.value : fel(ovs.reason);
      if (ovs.status === 'fulfilled') {
        const tillTM = epsg === 3006 ? ((x, y) => [x, y]) : (f => (x, y) => f([x, y]))(T.omvandlare(epsg, 3006).forward);
        senaste.oversvamningBilder = ovs.value.filter(o => o.andel > 0).slice(0, 1).map(o => {
          const s0 = (bUts.xmax - bUts.xmin) / o.bild.width, Wz = Math.ceil((r.xmax - r.xmin) / s0), Hz = Math.ceil((r.ymax - r.ymin) / s0);
          const c = Topowebb.omprojicera({ canvas: o.bild, x0: bUts.xmin, y1: bUts.ymax, s: s0 }, { x0: r.xmin, y1: r.ymax, s: s0, W: Wz, H: Hz }, tillTM);
          return { url: c.toDataURL('image/png'), x0: r.xmin + s0 / 2, y1: r.ymax - s0 / 2, s: s0, W: Wz, H: Hz };
        });
      }
      [['Lämningar', senaste.lamningar], ['Skyddad natur', senaste.natur], ['Översvämning', senaste.oversvamning]]
        .forEach(([n, v]) => { if (v && v.fel) varningar.push(`${n}: kunde inte hämtas (${v.fel}).`); });
      extraInfo.push('', 'SKYDD OCH RISKER',
        '  Lämningar inom 100 m: ' + (Array.isArray(senaste.lamningar) ? (senaste.lamningar.length ? senaste.lamningar.map(l => `${l.klass}${l.id ? ' ' + l.id : ''}`).join('; ') : 'inga registrerade') : 'kunde inte kontrolleras'),
        '  Skyddad natur: ' + (Array.isArray(senaste.natur) ? (senaste.natur.length ? senaste.natur.map(o => `${o.typ}${o.namn ? ' ' + o.namn : ''}${o.kalla === 'osm' ? ' (OpenStreetMap)' : ''}`).join('; ') : 'inget skyddat område') : 'kunde inte kontrolleras')
          + (senaste.naturReserv ? '. Naturvårdsverket svarade inte; områdena märkta OpenStreetMap är inte kontrollerade mot Naturvårdsregistret.' : ''),
        '  Översvämning: ' + (Array.isArray(senaste.oversvamning) ? senaste.oversvamning.map(o => `${o.namn} ${o.andel > 0.001 ? fmt(o.andel * 100) + ' %' : 'nej'}`).join(', ') : 'kunde inte kontrolleras'),
        '  ' + [Geodata.KALLOR.natur, senaste.naturReserv && Geodata.KALLOR.naturOsm, Geodata.KALLOR.lamningar, Geodata.KALLOR.oversvamning].filter(Boolean).join(' '));
      sammanExtra.push(['Skydd och risker', [Array.isArray(senaste.lamningar) ? `${senaste.lamningar.length} lämningar` : null, Array.isArray(senaste.natur) ? `${senaste.natur.length} skyddade områden` : null].filter(Boolean).join(', ') || 'se varningar']);
      visaSkydd(senaste, epsg, bUts);
    }
  }

  /**
   * Husen och kropparna som mesh för sektionerna (0.17.3, EC): skissens kroppar (utom de som rivs; omgivningen räknas
   * som befintlig) och Lantmäteriets hus med höjd, med taket ur laserdatan (Byggnad.takmodell) när det finns.
   */
  function sektionsKroppar(senaste) {
    const ut = [];
    for (const v of Kropp.forAnalys(senaste.volymer || [])) {
      try {
        const h = Volym3D.harledd(v);
        if (h && h.mesh && h.mesh.index.length) ut.push({ mesh: h.mesh, slag: Kropp.omgivning(v) || Kropp.status(v) === 'befintlig' ? 'befintlig' : 'skiss' });
      } catch (e) { console.error(e); }
    }
    const tv = takval();
    for (const b of senaste.byggnader || []) {
      if (b.mark == null || b.hojd == null || !b.fotavtryck || b.fotavtryck.length < 3) continue;
      let t = null;
      try { t = Byggnad.takmodell(b, tv[husNyckel(b)]); } catch (e) { t = null; }
      const v = Byggnad.somVolymer([b])[0], grupp = 'hus:' + (b.id || ut.length);
      const tak = t && t.index && t.index.length;
      if (tak) v.takfot = Math.max(0.5, t.takfot - b.mark);
      try {
        // med taket ur laserdatan: väggarna och botten utan det platta locket, så att snittet blir en linje runt huset
        const m = Volym3D.harledd(v).mesh;
        if (tak && m.del) {
          const index = [];
          for (let i = 0; i < m.index.length; i += 3) if (m.del[i / 3] !== 'tak') index.push(m.index[i], m.index[i + 1], m.index[i + 2]);
          ut.push({ mesh: { pos: m.pos, index }, slag: 'befintlig', grupp });
        } else ut.push({ mesh: m, slag: 'befintlig', grupp });
      } catch (e) { console.error(e); }
      if (tak) ut.push({ mesh: { pos: t.pos, index: t.index }, slag: 'befintlig', grupp });
    }
    return ut;
  }

  /** Sektioner: marken, och husen, skissen och träden i snitt och i vy ut till siktdjupet (0.17.3), som DXF och PDF. */
  async function skapaSektioner(kor) {
    const { X0, Y0, Z0, extraInfo, filer, namn, projekt, r, sammanExtra, sektioner, senaste, varningar } = kor;
    // --- Sektioner
    if (sektioner.length) {
      try {
        // profilen ritas från vänster till höger sett i blickriktningen: A→B normalt, B→A om linjen är vänd
        const sek = sektioner.map(s => Object.assign({ namn: s.namn, a: s.a, b: s.b, vand: s.vand, djup: s.djup }, s.vand ? Analys.sektion(s.b, s.a, kor.dtmZ, kor.laserSek) : Analys.sektion(s.a, s.b, kor.dtmZ, kor.laserSek)));
        // husen, skissen och träden (0.17.3, EC)
        const kroppar = sektionsKroppar(senaste), trad = senaste.trad || [], sym = tradsymbol();
        const mark = kor.dtmZ ? ((x, y) => Analys.nod(kor.dtmZ, kor.dtmZ.z, x, y)) : null;
        for (const s of sek) {
          try {
            s.vy = Sektionsvy.rita({ a: s.vand ? s.b : s.a, b: s.vand ? s.a : s.b, djup: s.djup, mark, kroppar, trad, tradsymbol: sym, markSnitt: s.mark });
          } catch (e) { console.error(e); varningar.push(`Sektion ${s.namn}: husen och träden kunde inte ritas (${e.message}).`); }
        }
        senaste.sektioner = sek;
        filer[`sektioner/${namn}_sektioner.dxf`] = Analys.dxfSektioner(sek, Z0, { markning: husMarkning(kor) });
        filer[`sektioner/${namn}_sektionslinjer_lokal.dxf`] = Analys.dxfSektionslinjer(sek, r, X0, Y0);
        filer[`sektioner/${namn}_sektionslinjer_sweref.dxf`] = Analys.dxfSektionslinjer(sek, r, 0, 0);
        try {
          await laddaPdf();
          filer[`sektioner/${namn}_sektioner.pdf`] = Sektionsblad.pdf({ sektioner: sek, fonter,
            titel: { projekt: projekt || namn, kommun: kommunText(), datum: idag(),
              kallor: `Ur Markhöjdmodell${kor.laserSek ? ', Laserdata skog' : ''}${senaste.byggnader ? ' och Byggnad' : ''} © Lantmäteriet (CC BY 4.0). Skapat med Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}. Underlag för tidiga skeden.`
                + (kor.pu && senaste.byggnader ? ' ' + Pu.markning(['byggnad']) : '') } });
        } catch (e) { console.error(e); varningar.push('Sektionerna som PDF: ' + e.message); }
        const antal = s => s.vy ? `${s.vy.antal.snitt} i snitt, ${s.vy.antal.kroppar} hus och kroppar och ${s.vy.antal.trad} träd inom ${fmt(s.djup)} m` : 'bara marken';
        extraInfo.push('', 'SEKTIONER',
          `  ${sek.map(s => `${s.namn}–${s.namn} ${fmt(s.langd, 1)} m (${antal(s)})`).join(', ')}.`,
          '  Blickriktningen visas med pilar i _sektionslinjer-filerna, och siktdjupet med SEKTION_SIKTDJUP. Profilen ritas så som den syns i blickriktningen.',
          '  _sektioner.dxf: x = avstånd längs linjen (m), y = höjd i RH 2000' + (Z0 ? ` minus Z0 (${fmt(Z0, 3)})` : '') + '. Sektionerna ligger under varandra.',
          '  Lager: SEKTION_MARK (marken), SEKTION_YTA (övre kontur av träd och byggnader ur laserpunkterna), SEKTION_PUNKTER (laserpunkter inom 2 m),',
          '         SEKTION_REF (referenslinje med avstånd var 10:e meter), SEKTION_TEXT,',
          '         SEKTION_SNITT_BYGGNAD och SEKTION_SNITT_SKISS (det som skärs av snittet), SEKTION_VY_BYGGNAD och SEKTION_VY_SKISS (synligt bakom snittet),',
          '         SEKTION_TRAD (träden som symboler skalade efter höjd och krona) och SEKTION_MARK_VY (terrängen bakom, där den syns över marken i snittet).',
          '  Husen har taket ur laserdatan (förenklat, som i 3D-vyn) eller platt tak. Gårdar i Lantmäteriets hus är inte med. Bara hus och träd',
          '  som finns i underlaget kommer med, alltså inom utsnittet. Det som skyms av hus, skiss eller terräng närmare snittet ritas inte.',
          '  _sektioner.pdf: en sektion per A3-blad i en vanlig skala, med samma innehåll.',
          ...(kor.laserSek ? [] : ['  Laserdata saknas, så sektionerna visar bara marken och skissen.']));
        sammanExtra.push(['Sektioner', sek.map(s => s.namn).join(', ')]);
      } catch (e) { console.error(e); varningar.push('Sektioner: ' + e.message); }
    }
  }

  /** Fastighetsindelning. */
  async function skapaFastigheter(kor) {
    const { X0, Y0, auth, delFramsteg, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, tt, val, varningar } = kor;
    // --- Fastighetsindelning
    if (val.fastigheter) {
      try {
        delFramsteg('fastigheter', 0, 'Hämtar fastighetsindelning');
        const kommuner = kommunerIUtsnitt();
        if (!kommuner.length) throw new Error('kunde inte avgöra vilken kommun området ligger i.');
        let fi;
        if (kor.pu) {
          // utan konto: gränserna i hela utsnittet genom PU-proxyn (beslut LM2026/195389). Står serverns buffert
          // över 0 gäller den valda fastigheten med bufferten runt om, och svaret säger det i urval.
          fi = await Pu.fastigheter({ utsnitt: r, epsg, kommuner, punkt: valdFastighetsPunkt(r, epsg) });
          kor.puProdukter.push('fastighet');
        } else {
          await laddaSkript('vendor/sql-wasm.js');
          fi = await Fastighet.hamta({
            kommuner, utsnitt: r, epsg, auth,
            logg: t => visaStatus(t),
            framsteg: f => delFramsteg('fastigheter', f * 0.9),
            bekrafta: async storlek => window.confirm(`Fastighetsindelningen för kommunen är ${fmt(storlek / 1e6)} MB. Den hämtas en gång och sparas sedan i webbläsaren. Vill du hämta den?`),
          });
        }
        senaste.fastigheter = fi;
        // kartdeklarationen (0.17.6): när Lantmäteriets fil ändrades, annars när den hämtades
        if (kor.pu) senaste.fastighetDatum = Hmk.datum(Date.now());
        else try {
          const sp = (await Kommunfil.listaSparade()).filter(x => x.produkt === 'fastighet' && kommuner.map(String).includes(String(x.kod)));
          const t = sp.map(x => x.andrad ? Date.parse(x.andrad) : x.sparad).filter(Number.isFinite);
          senaste.fastighetDatum = t.length ? Hmk.datum(Math.min(...t)) : '';
        } catch (e) { senaste.fastighetDatum = ''; }
        const markning = kor.pu ? Pu.markning(['fastighet']) : null;
        filer[`fastigheter/${namn}_fastigheter_lokal.dxf`] = Fastighet.dxf(fi, r, X0, Y0, { markning });
        filer[`fastigheter/${namn}_fastigheter_sweref.dxf`] = Fastighet.dxf(fi, r, 0, 0, { markning });
        const pl = Fastighet.perLager(fi), begransat = fi.urval && fi.urval.buffert > 0;
        extraInfo.push('', 'FASTIGHETSINDELNING',
          '  Källa: Fastighetsindelning Nedladdning, vektor. © Lantmäteriet. Bearbetad: utklippt och omprojicerad. Licens: CC BY 4.0.',
          ...Fastighet.VARNING.match(/.{1,100}(\s|$)/g).map(t => '  ' + t.trim()),
          '  DXF-lager:',
          ...Object.keys(pl).sort().map(l => `    ${l}: ${pl[l]} linjer`),
          `    _OSAKER i lagernamnet: lägesosäkerhet över ${Fastighet.OSAKER} m enligt registret.`,
          `    GRANSPUNKT: ${fi.punkter.length} gränspunkter. FASTIGHET_BETECKNING: beteckningen inne i varje område.`,
          // ingen lista över fastigheterna i utsnittet, i något läge (ägarens besked 21 december, JO)
          ...(begransat ? [`  Urval: ${fi.urval.vald}${fi.urval.kommun ? ', ' + fi.urval.kommun : ''} med ${fi.urval.buffert} m runt om, inom utsnittet.`,
            '  Välj en annan fastighet med Hämta från kartan (steg 01 Plats).'] : []),
          ...(markning ? ['  ' + markning, '  Samma text står på lagret KALLA i DXF-filerna.'] : []));
        if (begransat) sammanExtra.push(['Fastighetsgränser', `${fi.urval.vald} + ${fi.urval.buffert} m`]);
        visaFastigheter(fi, tt);
        visaLagring();
      } catch (e) { console.error(e); varningar.push('Fastighetsindelning: ' + e.message); }
    }
  }

  /** Marktäcke. */
  async function skapaMarktacke(kor) {
    const { X0, Y0, auth, delFramsteg, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, tt, val, varningar } = kor;
    // --- Marktäcke
    if (val.marktacke) {
      try {
        delFramsteg('marktacke', 0, 'Hämtar marktäcke');
        if (!kor.pu) await laddaSkript('vendor/sql-wasm.js');
        const kommuner = kommunerIUtsnitt();
        if (!kommuner.length) throw new Error('kunde inte avgöra vilken kommun området ligger i.');
        const vattenMarginal = val.skydd ? 300 : 0;
        // utan konto klipper proxyn ut marktäcket (0.17.10), så att kommunens fil inte behöver laddas ner
        const m = kor.pu ? await Pu.marktacke({ kommuner, utsnitt: r, epsg, vattenMarginal }) : await Marktacke.hamtaUtsnitt({
          kommuner, utsnitt: r, epsg, auth, vattenMarginal,
          logg: t => visaStatus(t),
          framsteg: f => delFramsteg('marktacke', f * 0.9),
          bekrafta: async storlek => window.confirm(`Marktäcket för kommunen är ${fmt(storlek / 1e6)} MB. Det hämtas en gång och sparas sedan i webbläsaren. Vill du hämta det?`),
        });
        senaste.marktacke = m;
        filer[`marktacke/${namn}_marktacke_lokal.dxf`] = Marktacke.dxf(m, r, X0, Y0);
        filer[`marktacke/${namn}_marktacke_sweref.dxf`] = Marktacke.dxf(m, r, 0, 0);
        const typer = Object.keys(m.klasser).sort();
        extraInfo.push('', 'MARKTÄCKE',
          '  Källa: Marktäcke Nedladdning, vektor. © Lantmäteriet. Bearbetad: utklippt och omprojicerad.',
          '  Licens: CC BY 4.0.',
          `  Kommuner: ${kommuner.map(kod => { const f = state.kommuner.find(x => x.properties.kod === kod); return f ? `${f.properties.namn} (${kod})` : kod; }).join(', ')}`,
          '  DXF-lager (slutna polylinjer, ett lager per typ):',
          ...(ln => typer.map(t => `    ${ln[t]}: ${t}, ${m.klasser[t]} st`))(Marktacke.lagerNamn(m.ytor.map(y => y.klass).concat(m.linjer.map(l => l.klass)))));
        sammanExtra.push(['Marktäcke', `${typer.length} typer, ${m.ytor.length} ytor`]);
        visaMarktacke(m, tt);
        visaLagring();
      } catch (e) { console.error(e); varningar.push('Marktäcke: ' + e.message); }
    }
  }

  /**
   * Strandskydd (indikation, 0.13.5): vatten ur marktäcket (om det är valt) och OpenStreetMap, reglerna
   * från 1 juli 2025 (Platsanalys.strandKlass) och linjerna 100 och 300 m från vattnet.
   * Svarar inte OpenStreetMap räcker marktäcket, men då saknas bäckar och namn.
   */
  async function skapaStrandskydd(kor) {
    const { X0, Y0, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, val, varningar } = kor;
    if (!val.skydd || !kor.vattenOsm) return;
    delFramstegFor(kor, 'Strandskydd');
    const osm = await kor.vattenOsm;
    const mt = (senaste.marktacke && senaste.marktacke.vatten) || [];
    if (osm.fel && !mt.length) {
      senaste.strand = { fel: osm.fel };
      varningar.push(`Strandskydd: kunde inte hämtas (${osm.fel}).`);
      extraInfo.push('', 'STRANDSKYDD (INDIKATION)', '  Kunde inte kontrolleras.');
      return;
    }
    const vatten = mt.concat(osm.v || []);
    const st = Platsanalys.strandskydd(r, vatten, { zoner: true, dem: senaste.rutnat || null });
    // marktäckets ytor har inga namn: låna namnet från OpenStreetMap om samma slags vatten ligger lika nära
    if (st.objekt && !st.objekt.namn && osm.v) {
      const n = Platsanalys.narmasteVatten(r, osm.v.filter(v => v.typ === st.objekt.typ && v.namn));
      if (n.objekt && Math.abs(n.avstand - st.avstand) < 15) st.objekt = Object.assign({}, st.objekt, { namn: n.objekt.namn });
    }
    st.kalla = mt.length && osm.v ? 'Lantmäteriets marktäcke och OpenStreetMap' : mt.length ? 'Lantmäteriets marktäcke' : 'OpenStreetMap';
    // strandlinjen som räknas, för kartan och planvyn (0.16.6, BG): vattnet med strandskydd, med källan
    st.linjer = mt.map(v => [v, 'lm']).concat((osm.v || []).map(v => [v, 'osm'])).filter(([v]) => Platsanalys.strandKlass(v).skydd && v.pts && v.pts.length >= 2 && !st.iVatten.has(v))
      .map(([v, k]) => ({ pts: v.pts.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]), sluten: !!(v.yta && v.sluten !== false && v.pts.length > 2), kalla: k, namn: v.namn || '' }));
    if (st.zoner && st.zoner.ofyllda) varningar.push(`Strandskydd: för ${st.zoner.ofyllda === 1 ? 'ett vatten' : st.zoner.ofyllda + ' vatten'} gick det inte att avgöra vilken sida av stranden som är vatten, så gränserna kan ligga på båda sidor där. Strandlinjen visas på kartan.`);
    // mittlinjer i ett vatten med strandlinjer räknas inte (0.16.7, ES); mängden sparas inte i resultatet
    const vattenSt = vatten.filter(v => !st.iVatten.has(v)), utanMitt = vatten.length - vattenSt.length;
    delete st.iVatten;
    if (utanMitt) st.mittlinjer = utanMitt;
    senaste.strand = st; senaste.vatten = vattenSt;
    if (osm.fel) varningar.push(`Strandskydd: OpenStreetMap svarade inte (${osm.fel}). Bara marktäckets vatten är med; bäckar saknas.`);
    if (st.zoner || vatten.length) {
      filer[`strandskydd/${namn}_strandskydd_lokal.dxf`] = Platsanalys.dxfStrandskydd(st, vattenSt, r, X0, Y0);
      filer[`strandskydd/${namn}_strandskydd_sweref.dxf`] = Platsanalys.dxfStrandskydd(st, vattenSt, r, 0, 0);
    }
    extraInfo.push('', 'STRANDSKYDD (INDIKATION)',
      '  ' + Platsanalysblad.strandText(st).lang,
      '  Reglerna från 1 juli 2025: inget generellt strandskydd vid insjöar under 1 ha, vattendrag högst 2 m breda och vatten anlagda efter juni 1975.',
      '  Bäckar ur OpenStreetMap räknas som högst 2 m breda. Upphävanden i detaljplaner, dispenser och utvidgat strandskydd finns inte i underlaget.',
      ...(st.zoner ? ['  strandskydd/: STRANDSKYDD_100 och STRANDSKYDD_300 = 100 och 300 m från vattnet (STRANDSKYDD_VATTEN), räknat i ett rutnät (± några meter).'] : []),
      ...(st.mittlinjer ? [`  ${st.mittlinjer === 1 ? 'En mittlinje' : st.mittlinjer + ' mittlinjer'} för vattendrag i OpenStreetMap ligger i ett vatten som har sina strandlinjer och räknas inte.`] : []),
      '  Vatten: ' + st.kalla + '.' + (osm.v ? ' ' + Geodata.KALLOR.vatten.replace(/^Vatten: /, '') : ''));
    sammanExtra.push(['Strandskydd', Platsanalysblad.strandText(st).kort]);
    visaStrandskydd(st);
  }
  function delFramstegFor(kor, text) { if (kor.delFramsteg) kor.delFramsteg('skydd', 0.95, text); }

  // ------------------------------------------------------------------
  // Guider till bilderna i zip-filen (0.14.3, AR och AW)
  // ------------------------------------------------------------------
  const tal2 = (v, d = 2) => fmt(v, Math.abs(v % 1) > 1e-9 ? d : 0);
  /** Utsnittets mått och hörn, lokalt och i SWEREF, för guiderna. */
  function bildMatt(kor) {
    const { r, X0, Y0, epsg } = kor;
    const b = r.xmax - r.xmin, h = r.ymax - r.ymin;
    const [lx, ly] = T.tillLokal(X0, Y0)(r.xmin, r.ymin);
    return { b, h, lx, ly, sx: r.xmin, sy: r.ymin, zon: T.zon(epsg).namn, vrid: kor.vrid || 0, standard: Math.abs(lx) < 0.001 && Math.abs(ly) < 0.001 };
  }
  /** Ortofotot som textur på terrängen i Archicad (AR): ägarens arbetsflöde, med utsnittets mått. */
  function texturGuide(kor, bild) {
    const m = bildMatt(kor);
    return [
      'ORTOFOTOT SOM TEXTUR PÅ TERRÄNGEN',
      '',
      `Bilden ${bild} täcker exakt utsnittet: ${tal2(m.b)} m i öst–väst och ${tal2(m.h)} m i nord–syd.`,
      'Den behöver ingen världsfil för det här, bara rätt storlek.',
      '',
      'ARCHICAD',
      '1. Läs in terrängen som vanligt (mesh ur DXF:en eller IFC:en i lokala koordinater).',
      '2. Skapa en ny yta (Ytor/Surfaces, i äldre versioner Material) och kalla den Ortofoto.',
      `3. Under Textur: välj ${bild}. Ange bredden ${tal2(m.b)} m och höjden ${tal2(m.h)} m.`,
      '   Lås inte proportionerna till bildens pixlar; skriv in måtten.',
      '4. Markera terrängen (meshen) och välj ytan Ortofoto för översidan',
      '   (Inställningar för mesh > Modell > ersätt ytor > Översida).',
      '5. Öppna 3D-fönstret. Bilden ska ligga rätt mot husen och vägarna.',
      '',
      m.standard && !m.vrid
        ? 'Nollpunkten är utsnittets sydvästra hörn och ritningen är inte vriden, så texturen börjar rätt utan justering.'
        : [
          'Nollpunkten är inte utsnittets sydvästra hörn' + (m.vrid ? ', och ritningen är vriden' : '') + '. Texturen börjar då i projektets nollpunkt',
          'och hamnar fel. Justera den med Justera 3D-textur (Align 3D Texture): sätt texturens',
          `origo i utsnittets sydvästra hörn, lokalt X = ${tal2(m.lx, 3)}, Y = ${tal2(m.ly, 3)}` + (m.vrid ? `, och riktningen ${tal2(-m.vrid, 4)}° från X-axeln.` : '.'),
        ].join('\r\n'),
      '',
      'REVIT OCH ANDRA PROGRAM',
      'Samma sak: ett material med bilden som textur, storleken som ovan och början i utsnittets sydvästra hörn.',
      '',
      'Se också SA_ANVANDER_DU_BILDERNA.txt i zip-filens rot.',
      '',
    ].join('\r\n');
  }
  /** Steg för steg för bilderna med världsfiler (AR): i roten när zip-filen har bilder. */
  async function skrivBildguide(kor) {
    const { filer } = kor;
    const bilder = Object.keys(filer).filter(f => /\.(jpg|png)$/i.test(f) && filer[f.replace(/\.(jpg|png)$/i, m => (m.toLowerCase() === '.jpg' ? '.jgw' : '.pgw'))]);
    if (!bilder.length) return;
    const m = bildMatt(kor);
    filer['SA_ANVANDER_DU_BILDERNA.txt'] = [
      'BILDERNA OCH VÄRLDSFILERNA',
      '',
      'Bilderna i zip-filen (ortofoto, lutning, skyfall, höjd över mark) täcker exakt utsnittet:',
      `${tal2(m.b)} m i öst–väst och ${tal2(m.h)} m i nord–syd, med norr uppåt.`,
      '',
      'Bilder i zip-filen:',
      ...bilder.map(b => '  ' + b),
      '',
      'VAD ÄR EN VÄRLDSFIL?',
      'En världsfil (.jgw till .jpg, .pgw till .png) är en liten textfil med sex rader: pixelns storlek,',
      'vridning och koordinaten för mitten av bildens övre vänstra pixel. Program som kan läsa',
      'världsfiler lägger då bilden på rätt plats och i rätt skala av sig själva.',
      '',
      'Varje bild har två:',
      `  bild.jgw        i ${m.zon} (SWEREF). Heter som bilden och läses av sig själv.`,
      '  bild_lokal.jgw  i de lokala koordinaterna (nollpunkt' + (m.vrid ? ' och vridning' : '') + ' som DXF-filerna med _lokal).',
      'Vill du ha den lokala: ta bort bild.jgw (eller flytta den) och döp om bild_lokal.jgw till bild.jgw.',
      'Bilden och världsfilen måste ligga i samma mapp och heta likadant, bara med olika filändelse.',
      '',
      'PROGRAM SOM LÄSER VÄRLDSFILER',
      '  QGIS och andra GIS-program: öppna bilden, klart.',
      '  AutoCAD Map 3D och Civil 3D: MAPIINSERT läser världsfilen.',
      '',
      'PROGRAM SOM INTE LÄSER VÄRLDSFILER (placera för hand)',
      '  AutoCAD (vanliga): IMAGEATTACH, välj bilden och ange',
      `    insättningspunkt (nedre vänstra hörnet): lokalt ${tal2(m.lx, 3)}, ${tal2(m.ly, 3)}  eller SWEREF ${tal2(m.sx, 3)}, ${tal2(m.sy, 3)}`,
      `    skala: ${tal2(m.b)} (bildens bredd i meter, ritningen i meter)` + (m.vrid ? `\r\n    vridning: ${tal2(-m.vrid, 4)}° i den lokala ritningen, 0 i SWEREF` : '\r\n    vridning: 0'),
      '  Archicad, i plan: lägg in bilden som figur, ställ in storleken till',
      `    ${tal2(m.b)} × ${tal2(m.h)} m och placera nedre vänstra hörnet i lokalt ${tal2(m.lx, 3)}, ${tal2(m.ly, 3)}` + (m.vrid ? `, vridning ${tal2(-m.vrid, 4)}°.` : '.'),
      '  Archicad, i 3D: ortofotot som textur på terrängen, se ortofoto/ORTOFOTO_SOM_TEXTUR.txt.',
      '',
      'KONTROLL',
      'Lägg en DXF ur samma zip-fil (till exempel höjdkurvorna) ovanpå. Vägar, hus och kurvor ska',
      'stämma med bilden. Gör de inte det är det oftast fel världsfil (lokal i stället för SWEREF',
      'eller tvärtom), eller en bild som skalats om i ett annat program.',
      '',
    ].join('\r\n');
  }

  /** Ortofoto. */
  async function skapaOrtofoto(kor) {
    const { X0, Y0, auth, delFramsteg, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, val, varningar } = kor;
    // --- Ortofoto
    if (val.ortofoto) {
      try {
        delFramsteg('ortofoto', 0, 'Söker ortofoto');
        let v, s, mal, b;
        if (kor.pu) {
          // utan konto (0.17.10, JT): proxyn läser bilden och skickar den som JPEG över utsnittet
          delFramsteg('ortofoto', 0.05, 'Läser ortofoto');
          ({ v, s, mal, b } = await Pu.ortofoto({ utsnitt: r, epsg }));
          kor.puProdukter.push('ortofoto');
        } else {
          const tmR = tmRuta(r, epsg);
          v = Ortofoto.valj(await Ortofoto.sok(tmR), tmR);
          if (!v) throw new Error('det finns inget ortofoto i färg för området.');
          s = Ortofoto.upplosning(r, v.upplosning); mal = Ortofoto.rutnat(r, s);
          delFramsteg('ortofoto', 0.05, `Läser ortofoto från ${v.ar}`);
          b = await Ortofoto.las(v.valda, mal, epsg, auth, { framsteg: f => delFramsteg('ortofoto', 0.05 + 0.8 * f) });
        }
        if (!b.tackt) throw new Error('bildfilerna innehöll ingen bild inom utsnittet.');
        delFramsteg('ortofoto', 0.9, 'Sparar ortofotot');
        const c = document.createElement('canvas'); c.width = b.W; c.height = b.H;
        const cx = c.getContext('2d');
        cx.putImageData(new ImageData(b.rgba, b.W, b.H), 0, 0);
        // JPEG saknar genomskinlighet: tomma delar blir vita
        const jc = document.createElement('canvas'); jc.width = b.W; jc.height = b.H;
        const jx = jc.getContext('2d'); jx.fillStyle = '#ffffff'; jx.fillRect(0, 0, b.W, b.H); jx.drawImage(c, 0, 0);
        const bild = jc.toDataURL('image/jpeg', 0.88);
        const x0c = mal.x0 + s / 2, y1c = mal.y1 - s / 2;     // mitten av övre vänstra pixeln
        filer[`ortofoto/${namn}_ortofoto.jpg`] = await (await fetch(bild)).arrayBuffer();
        filer[`ortofoto/${namn}_ortofoto.jgw`] = Analys.varldsfil(x0c, y1c, s);
        filer[`ortofoto/${namn}_ortofoto_lokal.jgw`] = Analys.varldsfil(x0c, y1c, s, X0, Y0);
        filer[`ortofoto/ORTOFOTO_SOM_TEXTUR.txt`] = texturGuide(kor, `${namn}_ortofoto.jpg`);
        // märkningen (JI): i bilden själv (JPEG-kommentar) och i en textfil bredvid
        const ortoMarkning = kor.pu ? Pu.markning(['ortofoto']) : null;
        if (ortoMarkning) {
          filer[`ortofoto/${namn}_ortofoto.jpg`] = Pu.jpegKommentar(filer[`ortofoto/${namn}_ortofoto.jpg`], ortoMarkning);
          filer[`ortofoto/LAS_MIG_ortofoto.txt`] = `${ortoMarkning}\r\n${Ortofoto.kallText(v)}\r\n`;
        }
        senaste.ortofoto = { bild, x0: x0c, y1: y1c, W: b.W, H: b.H, s, canvas: jc, ar: v.ar };
        const sTxt = String(s).replace('.', ',');
        extraInfo.push('', 'ORTOFOTO',
          '  Källa: ' + Ortofoto.kallText(v) + ' © Lantmäteriet. Bearbetad: utklippt och omprojicerad.',
          '  Licens: CC BY 4.0.',
          ...(ortoMarkning ? ['  ' + ortoMarkning] : [`  Rutor: ${b.rutor.join(', ')}`]),
          `  Bild: ${b.W} × ${b.H} pixlar, ${sTxt} m per pixel, i ${T.zon(epsg).namn}. JPEG utan genomskinlighet; delar utan bild är vita.`,
          '  Världsfilen _ortofoto.jgw är i SWEREF och läses av sig själv där programmet kan läsa världsfiler. _lokal.jgw är i de lokala koordinaterna. Se SA_ANVANDER_DU_BILDERNA.txt och ortofoto/ORTOFOTO_SOM_TEXTUR.txt.');
        if (b.tackt < 0.995) varningar.push(`Ortofoto: bara ${fmt(b.tackt * 100)} % av utsnittet har bild från ${v.ar}.`);
        sammanExtra.push(['Ortofoto', `flygår ${v.ar}, ${sTxt} m per pixel`]);
        // på kartan i lägre upplösning (stora bilder blir tunga som överlägg)
        const f = Math.max(1, Math.ceil(Math.max(b.W, b.H) / 2048));
        const liten = document.createElement('canvas'); liten.width = Math.ceil(b.W / f); liten.height = Math.ceil(b.H / f);
        liten.getContext('2d').drawImage(c, 0, 0, b.W / f, b.H / f);
        const kb = bildTillKarta(liten, mal.x0 + s * f / 2, mal.y1 - s * f / 2, s * f, epsg);
        visaKartbild(senaste, 'ortofoto', kb, { pane: 'ortofotoPane', interactive: false });
      } catch (e) { console.error(e); varningar.push('Ortofoto: ' + e.message); }
    }
  }

  /** Vägar ur NVDB och OpenStreetMap (0.17.12), eller bara OpenStreetMap. Efter ortofotot, som bredden mäts i. */
  async function skapaVagar(kor) {
    const { X0, Y0, delFramsteg, epsg, extraInfo, filer, namn, r, sammanExtra, senaste, tt, val, varningar } = kor;
    // --- Vägar
    if (val.vagar) {
      try {
        const nvdb = Nvdb.adress();
        delFramsteg('vagar', 0, nvdb ? 'Hämtar vägar från NVDB och OpenStreetMap' : 'Hämtar vägar från OpenStreetMap');
        const v = await Vagar.hamta({ utsnitt: r, epsg, nvdb });
        if (v.varning) varningar.push('Vägar: ' + v.varning);
        const kn = v.kallor || { nvdb: false, osm: true };
        senaste.vagar = v;
        // utkast till vägytorna (0.11.0): bredden ur OSM, mätt i ortofotot eller schablonen
        if (val.vagytor) {
          delFramsteg('vagar', 0.4, senaste.ortofoto ? 'Mäter vägarnas bredd i ortofotot' : 'Ritar vägytorna');
          await new Promise(res => setTimeout(res, 0));
          v.ytor = Vagar.utkast(v, r, ortofotoPixlar(senaste.ortofoto));
        }
        const slagFil = { bil: 'vagar', gang: 'gangvagar' };
        for (const sl of ['bil', 'gang']) {
          if (!v.linjer.some(l => l.slag === sl)) continue;
          filer[`vagar/${namn}_${slagFil[sl]}_lokal.dxf`] = Vagar.dxf(v, r, X0, Y0, { slag: sl });
          filer[`vagar/${namn}_${slagFil[sl]}_sweref.dxf`] = Vagar.dxf(v, r, 0, 0, { slag: sl });
        }
        const per = {};
        v.linjer.forEach(l => { per[l.lager] = (per[l.lager] || 0) + 1; });
        const antalSlag = sl => v.linjer.filter(l => l.slag === sl).length;
        const y = v.ytor, kallText = { nvdb: 'bredd i NVDB', osm: 'bredd i OSM', korfalt: 'antal körfält i OSM', ortofoto: 'mätt i ortofotot', gatan: 'samma bredd som resten av gatan', schablon: 'schablon för vägtypen' };
        const perKalla = {};
        if (y) y.profiler.forEach(p => { perKalla[p.kalla] = (perKalla[p.kalla] || 0) + 1; });
        extraInfo.push('', 'VÄGAR',
          ...(kn.nvdb ? [`  Källa: Trafikverket, NVDB (nationella vägdatabasen), licens CC0. Hämtat ${v.nvdbHamtad || idag()}.`] : []),
          ...(kn.osm ? [`  ${kn.nvdb ? `Vägar som saknas i NVDB (${v.linjer.filter(l => l.kalla === 'osm').length} linjer)` : 'Källa'}: © OpenStreetMap-bidragsgivare, licens ODbL (www.openstreetmap.org/copyright). Hämtat via Overpass API.`] : []),
          '  Mittlinjer i 2D (Z = 0), klippta mot utsnittet. Kvaliteten varierar; kontrollera mot grundkartan.',
          `  Bilvägar och gångvägar i varsin fil: _vagar (${antalSlag('bil')} linjer) och _gangvagar (${antalSlag('gang')} linjer).`,
          '  DXF-lager:',
          ...Object.keys(Vagar.KLASSER).filter(k => per[k]).map(k => `    ${k}: ${Vagar.KLASSER[k].namn}, ${per[k]} linjer`),
          ...(y ? [
            `  VÄGYTOR (utkast, beräknade): slutna polylinjer i lagren VAG_YTA_BIL_BERAKNAD och VAG_YTA_GANG_BERAKNAD, ihopslagna i korsningarna. Kanterna är beräknade ur ${kn.nvdb ? 'vägbredden i NVDB, ' : ''}ortofotot (bilvägar), OSM:s bredd eller en schablon, inte inmätta.`,
            `    Bredden kommer från ${kn.nvdb ? 'NVDB, ' : ''}OSM:s bredd eller antal körfält när de finns, annars en schablon för vägtypen.`
              + (y.medBild ? (kn.nvdb ? ' För bilvägar utan bredd är bredd och läge mätta' : ' Bilvägarnas bredd och läge är mätta') + ' i ortofotot där vägbanan syns (färgen mitt på vägen följs ut till kanterna).' : ' Kryssa i Ortofoto för att mäta bilvägarnas bredd i bilden.'),
            `    Vägarna är delade i sträckor mellan korsningarna, och varje sträcka har en och samma bredd (medianen av mätningen, avrundad till 0,5 m). Sträckor under ${Vagar.KORT} m får bredden från resten av gatan. Hörnen i korsningarna är rundade med radien ${fmt(Vagar.RADIE.bil)} m (gångvägar ${fmt(Vagar.RADIE.gang)} m), en schablon.`,
            `    ${Object.keys(perKalla).map(k => `${perKalla[k]} ${perKalla[k] === 1 ? 'sträcka' : 'sträckor'}: ${kallText[k]}`).join(', ')}.`,
            '    Träd över vägen, skuggor, parkeringar och infarter gör mätningen osäker. Ett utkast att rätta, inte en inmätning.',
          ] : []));
        sammanExtra.push(['Vägar', `${antalSlag('bil')} bilvägar, ${antalSlag('gang')} gångvägar (${Vagar.kallnamn(v)})` + (y ? `, ytor ${y.matta ? `(${y.matta} mätta i ortofotot)` : '(schablon)'}` : '')]);
        visaVagar(v, tt);
      } catch (e) { console.error(e); varningar.push('Vägar: ' + e.message); }
    }
  }

  /** Soldiagram, med horisont om den är vald. */
  async function skapaSol(kor) {
    const { auth, delFramsteg, epsg, extraInfo, filer, franLL, horLL, mitt, mittTM, mos, ogon, sammanExtra, senaste, val, varningar } = kor;
    // --- Soldiagram, med horisont om den är vald
    if (val.sol) {
      try {
        delFramsteg('sol', 0, val.horisont ? 'Räknar horisont' : 'Ritar soldiagram');
        let extra = {};
        let horFel = null, horCtx = null;
        if (val.horisont) {
          // Misslyckas horisonten skapas soldiagrammet ändå, utan horisont (0.12.1).
          try {
            const medTomt = $('hor-tomt').checked;
            const bara = { ...mos, s: 1 };
            let nara = kor.laserTM || bara;   // laserTM är byggd utan tomten om det är valt, se Laserdata ovan
            if (Kropp.forAnalys(senaste.volymer).length) {   // skissen räknas med i horisonten
              const tm = epsg === 3006 ? (q => q) : T.omvandlare(epsg, 3006).forward;
              const volTM = Kropp.for3d(senaste.volymer).map(v => Object.assign({}, v, { fotavtryck: v.fotavtryck.map(q => tm(q)) }));
              nara = Object.assign({}, nara, { data: Platsanalys.branInVolymer({ x0: nara.E0 + 0.5, y1: nara.N1 - 0.5, s: 1, W: nara.w, H: nara.h }, nara.data, volTM) });
            }
            // står punkten i ett hus eller under en krona räknas det objektet bort
            const rensat = kor.laserTM ? Analys.rensaVidPunkt(nara, mos, mittTM[0], mittTM[1]) : 0;
            const fjarr = await T.lasHojderGrov({ xmin: mittTM[0] - 5000, xmax: mittTM[0] + 5000, ymin: mittTM[1] - 5000, ymax: mittTM[1] + 5000 }, 8, auth, kor.hojdOpt);
            const luckor = fjarr.fel.length ? ` ${fjarr.fel.length} av Markhöjdmodellens rutor runt platsen gick inte att läsa (${fjarr.fel.join(', ')}); horisonten saknar terrängen där.` : '';
            if (luckor) varningar.push('Horisont:' + luckor);
            const z0 = T.sampla(mos, mittTM[0], mittTM[1]) + ogon;
            const konvH = konvergens(3006, horLL.lat, horLL.lon);
            const varText = state.horPunkt ? 'i vald punkt' : 'i utsnittets mitt';
            const hor = Analys.horisont(mittTM[0], mittTM[1], z0, nara, fjarr, konvH);
            const horMark = kor.laserTM ? Analys.horisont(mittTM[0], mittTM[1], z0, bara, fjarr, konvH) : null;
            horCtx = { nara, bara, fjarr, konvH, varText, zMark: z0 - ogon };
            const ogonTxt = String(ogon).replace('.', ',');
            const rensatTxt = rensat ? ` Ett träd eller en byggnad (${fmt(rensat)} m²) står på punkten och räknas inte.` : '';
            extra = {
              horisont: hor,
              horisontMark: horMark,
              horisontPunkt: `${ogonTxt} m över mark ${varText}`,
              // punkten och höjden i underrubriken (0.17.4, GX)
              punkt: { lat: horLL.lat, lon: horLL.lon, plus: z0, text: `${ogonTxt} m över mark` },
              horisontText: `Horisont: terräng, sedd ${ogonTxt} m över mark ${varText}.`,
              horisontNot: `Horisont ur Markhöjdmodell (5 km)${kor.laserTM ? ` och Laserdata skog ${kor.laserDatum} (400 m)` : ''}.` +
                (kor.laserTM ? (medTomt ? ' Träd och byggnader inom utsnittet ingår.' : ' Träd och byggnader inom utsnittet ingår inte.') + rensatTxt : ' Laserdata saknas, så bara terrängen ingår.') + luckor,
            };
            senaste.horisont = hor;
            extraInfo.push('', 'HORISONT',
              `  Sedd ${state.horPunkt ? `från vald punkt (X ${fmt(franLL(state.horPunkt)[0])}, Y ${fmt(franLL(state.horPunkt)[1])})` : 'från utsnittets mitt'}, ${ogonTxt} m över mark (${fmt(z0, 2)} m i RH 2000).`,
              `  Terräng inom 5 km (8 m upplösning) och ${kor.laserTM ? 'träd och byggnader inom 400 m' : 'ingen laserdata'}. Jordkrökning och refraktion är med.`,
              ...(rensat ? [`  Punkten står i eller under ett träd eller en byggnad (${fmt(rensat)} m²). Det objektet räknas inte.`] : []),
              ...(luckor ? ['  ' + luckor.trim()] : []),
              `  Horisontens höjdvinkel var 15:e grad (azimut: ${horMark ? 'terräng / med träd och byggnader' : 'vinkel'}):`,
              '    ' + Array.from({ length: 24 }, (_, i) => `${i * 15}°: ${horMark ? fmt(Math.max(0, horMark[i * 30]), 1) + ' / ' : ''}${fmt(Math.max(0, hor[i * 30]), 1)}°`).join(', '));
          } catch (e) {
            console.error(e);
            horFel = e.message;
            extra = {};
            senaste.horisont = null;
            varningar.push('Horisont: ' + e.message + ' Soldiagrammet är gjort utan horisont.');
          }
        }
        const sd = await skapaSoldiagram(extra);
        senaste.solOpt = sd.opt;
        filer[`soldiagram/soldiagram_${SOL_AR}_svart.pdf`] = sd.svart;
        filer[`soldiagram/soldiagram_${SOL_AR}_vit.pdf`] = sd.vit;
        extraInfo.push('', 'SOLDIAGRAM',
          `  Dagjämningar och solstånd ${SOL_AR} för ${state.horPunkt && extra.horisont ? 'vald punkt' : 'utsnittets mitt'}, ${Sol.koordText(horLL.lat, horLL.lon)} (latitud, longitud).`,
          '  Beräknat med NOAA:s solalgoritm och Meeus, kontrollerat mot NREL SPA.');
        // fler höjder i samma punkt (0.17.3, DY): horisonten räknas om från varje höjd, bara bladen i mappen
        const fler = kor.solHojder || [];
        if (fler.length && !horCtx) varningar.push(`Soldiagram: de ${fler.length === 1 ? 'extra höjden' : fler.length + ' extra höjderna'} kräver horisonten, så ${fler.length === 1 ? 'den' : 'de'} gjordes inte.`);
        const gjorda = [];
        if (fler.length && horCtx) {
          const c = horCtx, ogonTxt0 = String(ogon).replace('.', ',');
          for (const h of fler) {
            const z = h.plus != null ? h.plus : c.zMark + h.hojd;
            const txt = h.plus != null ? `+${fmt(h.plus, 2)} (RH 2000)` : `${fmt(h.hojd, h.hojd % 1 ? 1 : 0)} m över mark`;
            if (!(z > c.zMark)) { varningar.push(`Soldiagram: ${txt} ligger under marken i punkten (+${fmt(c.zMark, 2)}) och gjordes inte.`); continue; }
            const hor = Analys.horisont(mittTM[0], mittTM[1], z, c.nara, c.fjarr, c.konvH);
            const horMark = kor.laserTM ? Analys.horisont(mittTM[0], mittTM[1], z, c.bara, c.fjarr, c.konvH) : null;
            const sdx = await skapaSoldiagram(Object.assign({}, extra, { horisont: hor, horisontMark: horMark,
              horisontPunkt: `${txt} ${c.varText}`, horisontText: `Horisont: terräng, sedd ${txt} ${c.varText}.`,
              punkt: { lat: horLL.lat, lon: horLL.lon, plus: z, text: h.plus != null ? '' : txt } }));
            const etikett = h.plus != null ? `plus_${fmt(h.plus, 2).replace(/\s/g, '')}` : `${fmt(h.hojd, h.hojd % 1 ? 1 : 0)}m`;
            filer[`soldiagram/soldiagram_${SOL_AR}_${etikett}_svart.pdf`] = sdx.svart;
            filer[`soldiagram/soldiagram_${SOL_AR}_${etikett}_vit.pdf`] = sdx.vit;
            gjorda.push(`${txt} (+${fmt(z, 2)}): soldiagram_${SOL_AR}_${etikett}_*.pdf`);
          }
          if (gjorda.length) extraInfo.push(`  Fler höjder i samma punkt, med horisonten räknad från varje höjd (det första bladet är sett ${ogonTxt0} m över mark):`,
            ...gjorda.map(g => '    ' + g), '  Bara det första bladet är med i platsanalysen.');
        }
        sammanExtra.push(['Soldiagram', `${SOL_AR}${extra.horisont ? ', med horisont' : (horFel ? ', utan horisont (fel)' : '')}${gjorda.length ? `, ${gjorda.length + 1} höjder` : ''}`]);
      } catch (e) { console.error(e); varningar.push('Soldiagram: ' + e.message); }
    }
  }

  /**
   * Sol på fasaderna (0.15.0): byggnadskropparnas fasader (utom de som rivs) med klar himmel.
   * js/fasadsol.js räknar, js/fasadsolblad.js ritar PDF:en. Omgivningen är ytmodellen utan kropparna
   * (kor.ytaFasad, se skapaAnalyser) och terrängen bortom den (Markhöjdmodell inom 5 km).
   */
  async function skapaFasadsol(kor) {
    const { auth, delFramsteg, epsg, extraInfo, filer, mitt, namn, projekt, sammanExtra, senaste, val, varningar, MARG_SKUGGA } = kor;
    if (!val.fasadsol) return;
    const volA = Kropp.for3d(senaste.volymer);
    if (!volA.length) return;
    try {
      delFramsteg('fasadsol', 0, 'Räknar sol på fasaderna');
      const yta = kor.ytaFasad || null, konv = mitt.konvergens;
      // skärmtak har inga fasader men skuggar (0.16.1)
      // Kropparna först och skärmtaken sist i hinderrastret, så att kroppens nummer är samma i punkterna och
      // i rastret (0.16.3, B4: annars räknades en annan kropps skugga som kroppens egen)
      // bara byggnaderna i projektet har fasader (0.17.0: inte omgivningen, muren, polygonen eller sfären)
      const kroppar = volA.filter(v => Kropp.harFasader(v)), skarmtak = volA.filter(v => !Kropp.harFasader(v));
      if (!kroppar.length) return;
      const { punkter, fasader } = Fasadsol.punkter(kroppar, { steg: 1, konv, mark: yta ? (x, y) => Analys.nod(yta, yta.dtm, x, y) : null });
      if (!punkter.length) { varningar.push('Sol på fasaderna: byggnaderna har inga fasader ovan mark.'); return; }
      const miljo = { yta, vol: Fasadsol.hinderraster(kroppar.concat(skarmtak)) }, DEL = 150;
      for (let k = 0; k < punkter.length; k += DEL) {
        Fasadsol.horisonter(punkter, miljo, { fran: k, till: Math.min(punkter.length, k + DEL), maxAvst: MARG_SKUGGA });
        delFramsteg('fasadsol', 0.7 * Math.min(1, (k + DEL) / punkter.length));
        await new Promise(ok => setTimeout(ok, 0));
      }
      // terrängen bortom ytmodellen, sedd från kropparnas mitt på fasadernas medelhöjd
      let fjarr = null, fjarrText = '';
      const aSum = punkter.reduce((t, p) => t + p.a, 0);
      const cx = punkter.reduce((t, p) => t + p.x * p.a, 0) / aSum, cy = punkter.reduce((t, p) => t + p.y * p.a, 0) / aSum, zMedel = punkter.reduce((t, p) => t + p.z * p.a, 0) / aSum;
      try {
        delFramsteg('fasadsol', 0.72, 'Räknar horisonten för fasaderna');
        const tm = epsg === 3006 ? (q => q) : T.omvandlare(epsg, 3006).forward;
        const [E, N] = tm([cx, cy]);
        const fj = await T.lasHojderGrov({ xmin: E - 5000, xmax: E + 5000, ymin: N - 5000, ymax: N + 5000 }, 8, auth, kor.hojdOpt);
        const ll = T.omvandlare(3006, 4326).forward([E, N]);
        fjarr = Analys.horisont(E, N, zMedel, null, fj, konvergens(3006, ll[1], ll[0]), { minAvst: MARG_SKUGGA });
        if (fj.fel.length) fjarrText = ` ${fj.fel.length} av Markhöjdmodellens rutor runt platsen gick inte att läsa; horisonten saknar terrängen där.`;
      } catch (e) {
        console.error(e);
        fjarrText = ` Terrängen längre bort än ${MARG_SKUGGA} m kunde inte läsas (${e.message}) och skuggar inte.`;
      }
      if (fjarrText) varningar.push('Sol på fasaderna:' + fjarrText);
      delFramsteg('fasadsol', 0.8, 'Summerar sol på fasaderna');
      await new Promise(ok => setTimeout(ok, 0));
      const period = $('fasadsol-period').value, tid = $('fasadsol-tid').value;
      // träden som kronor (0.16.8): de synliga träden, utom de som står inne i en byggnad
      const kronor = Fasadsol.tradKronor((senaste.trad || []).filter(t => !volA.some(v => Fasadsol.inuti(v.fotavtryck, t.x, t.y)))
        .map(t => Object.assign({}, t, { art: t.art || (typeof Trad3D !== 'undefined' ? Trad3D.art(t) : 'lov') })));
      const res = Fasadsol.berakna(punkter, fasader, { lat: mitt.lat, lon: mitt.lon, konv, ar: SOL_AR, period, tid, fjarr, trad: kronor });
      // det som 3D-vyn och det sparade resultatet behöver; x och y i Float64 (zonens koordinater är stora)
      const n = punkter.length, f32 = k => Float32Array.from(punkter, p => p[k]);
      senaste.fasadsol = {
        period, tid, ar: SOL_AR, skala: Fasadsol.skala(res),
        punkter: { x: Float64Array.from(punkter, p => p.x), y: Float64Array.from(punkter, p => p.y), z: f32('z'), nx: f32('nx'), ny: f32('ny'), w: f32('w'), h: f32('h'), summa: res.punkt.summa, topp: res.punkt.topp,
          f: Uint16Array.from(punkter, p => p.f) },
        // fasadernas nummer som på bladet (0.16.1): kropp och väderstreck i bladets ordning
        fasadNr: res.fasader.map(f => res.grupper.findIndex(g => g.volym === f.volym && g.streck === f.streck && !!g.gard === !!f.gard) + 1),
        grupper: res.grupper.map(g => ({ id: g.id, namn: g.namn, streck: g.streck, gard: !!g.gard, area: g.area, summa: g.summa, lokal: g.lokal, samtidig: g.samtidig, skuggning: g.skuggning, medTrad: g.medTrad })),
        paket: Fasadsol.tillPaket(res, { horisont: fjarr }),
      };
      await laddaPdf();
      const PN = Fasadsol.PERIODER[period].namn, TN = Fasadsol.TIDER[tid].namn;
      filer[`fasadsol/${namn}_sol_pa_fasader.pdf`] = Fasadsolblad.blad({
        res, fonter, punkter, volymer: volA, titel: { projekt, kommun: kommunText(), system: `${T.zon(epsg).namn}, RH 2000` },
        // omgivningen som ingick (0.17.0, FJ): träden som kronor och de befintliga husen som inte står under en kropp
        omgivning: { trad: kronor, hus: (senaste.byggnader || []).filter(b => b.fotavtryck && !volA.some(v => Fasadsol.inuti(v.fotavtryck, ...Byggnad.tyngdpunkt(b.fotavtryck)))) },
        notis: [`Omgivningen: ${kor.laserYta ? `terräng och hus ur laserdata ${kor.laserDatum}${kronor.length ? '; träden räknas för sig (Med träd)' : ''}` : 'bara terrängen (ingen laserdata)'} inom ${MARG_SKUGGA} m, terrängen inom 5 km bortom det. Byggnader som rivs räknas inte.`].concat(husMarkning(kor) || []),
      });
      filer[`fasadsol/${namn}_fasader.csv`] = Fasadsolblad.csv(res);
      kor.fasadsolBlad = { res, punkter, volymer: volA };   // sammanfattningen i platsanalysen (0.16.7, CG)
      const max = (l, k) => l.reduce((m, g) => Math.max(m, g[k]), 0);
      extraInfo.push('', 'SOL PÅ FASADERNA',
        `  ${fmt(volA.length)} ${volA.length === 1 ? 'byggnad' : 'byggnader'}, ${fmt(fasader.length)} fasader, ${fmt(n)} punkter i ett rutnät på cirka 1 m. ${PN} ${SOL_AR}, ${TN}, svensk tid.`,
        '  Klar himmel varje dag (ESRA, Linkes grumlighetsfaktor 3), diffus strålning efter Hay–Davies, reflex från marken med albedo 0,2.',
        `  Skuggor från de andra byggnaderna och omgivningen: ${kor.laserYta ? `terräng och hus (laserdata ${kor.laserDatum}; annan växtlighet än träden räknas inte)` : 'terrängen'} inom ${MARG_SKUGGA} m och terrängen inom 5 km.` + fjarrText,
        ...(kronor.length ? [`  Med träd: ${fmt(kronor.length)} träd räknas för sig. ${Fasadsol.tradText()}`] : []),
        '  Summa (kWh/m²), lokal topp (högsta timmedel i en punkt, för rummen) och samtidig topp (högsta timmedel för hela fasaden, för kylningen):',
        ...res.grupper.map(g => `    ${g.namn}, ${Fasadsol.STRECK_NAMN[g.streck]}: ${fmt(g.summa)} kWh/m², lokal ${fmt(g.lokal)} W/m², samtidig ${fmt(g.samtidig)} W/m²` +
          (g.skuggning.volymer > 0.005 || g.skuggning.omgivning > 0.005 ? `, ${fmt(g.skuggning.volymer * 100)} % mindre direkt sol av andra byggnader och ${fmt(g.skuggning.omgivning * 100)} % av omgivningen` : '') +
          (g.medTrad ? `; med träd ${fmt(g.medTrad.summa)} kWh/m², samtidig ${fmt(g.medTrad.samtidig)} W/m²` : '')),
        '  Filer: _sol_pa_fasader.pdf (staplar, timme × dag, värsta dygnet) och _fasader.csv (en rad per fasad, SWEREF).');
      sammanExtra.push(['Sol på fasaderna', `${fasader.length} fasader, samtidig topp högst ${fmt(max(res.grupper, 'samtidig'))} W/m²`]);
    } catch (e) {
      console.error(e);
      varningar.push('Sol på fasaderna: ' + e.message);
    }
  }

  /** Lutning och skyfall som egna PDF:er (vektor), med hus och gränser för orientering. */
  async function skapaLagerPdf(kor) {
    const { epsg, filer, namn, projekt, r, senaste, varningar } = kor;
    // --- Lutning och skyfall som egna PDF:er (vektor), med hus och gränser för orientering
    if (senaste.lutning || senaste.skyfall) {
      try {
        await laddaPdf();
        const liggande = r.xmax - r.xmin >= r.ymax - r.ymin;
        let format = 'a3', skala = Utskrift.foreslaSkala(r, format, liggande);
        if (skala > 2000) { format = 'a1'; skala = Utskrift.foreslaSkala(r, format, liggande); }
        const bas = {
          byggnader: senaste.byggnader ? senaste.byggnader.map(b => Object.assign({ centrum: Byggnad.tyngdpunkt(b.fotavtryck) }, b)) : null,
          fastigheter: senaste.fastigheter || null, ram: true,
        };
        const lagerPdf = (rubrik, lager) => Utskrift.plan({
          format, liggande, skala, utsnitt: r, fonter, lager: Object.assign({}, bas, lager),
          titel: { projekt: `${rubrik} – ${projekt || namn}`, kommun: kommunText(), system: `Koordinatsystem ${T.zon(epsg).namn}`, datum: idag(),
            kallor: `Ur Markhöjdmodell © Lantmäteriet (CC BY 4.0). Skapat med Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}. Underlag för tidiga skeden.`
              + (kor.pu && kor.puProdukter.length ? ' ' + Pu.markning(kor.puProdukter.filter(k => k !== 'ortofoto')) : '') },
        });
        if (senaste.lutning) filer[`platsanalys/${namn}_lutning.pdf`] = lagerPdf('Lutning', { lutning: { konturer: senaste.lutning.konturer } });
        if (senaste.skyfall) filer[`platsanalys/${namn}_skyfall.pdf`] = lagerPdf('Skyfall', { skyfall: senaste.skyfall });
      } catch (e) { console.error(e); varningar.push('Lagren som PDF: ' + e.message); }
    }
  }

  /** Platsanalysbladet. */
  async function skapaBlad(kor) {
    const { delFramsteg, epsg, filer, namn, projekt, r, res, sammanExtra, senaste, val, varningar } = kor;
    // --- Platsanalysbladet
    if (val.platsanalys) {
      try {
        delFramsteg('blad', 0, 'Ritar platsanalysbladet');
        await laddaPdf();
        const kap = kapitel();
        const kallor = [['Markhöjdmodell', kor.harLaser && 'Laserdata skog', val.byggnader && 'Byggnad', val.fastigheter && 'Fastighetsindelning', val.marktacke && 'Marktäcke']
          .filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' och $1') + ': © Lantmäteriet (CC BY 4.0).'];
        if (val.fastigheter) kallor.push(Fastighet.VARNING);
        if (kor.pu && kor.puProdukter.length) kallor.push(Pu.markning(kor.puProdukter));   // JI
        if (val.skydd) kallor.push(...Object.values(Geodata.KALLOR));
        if (val.sol) kallor.push('Solens läge: NOAA:s solalgoritm och Meeus, kontrollerat mot NREL SPA.');
        if (typeof Bibliotek !== 'undefined' && Bibliotek.kallrad(senaste.volymer)) kallor.push(Bibliotek.kallrad(senaste.volymer));
        kallor.push(`Skapat ${idag()} med Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}.`);
        filer[`${namn}_platsanalys.pdf`] = Platsanalysblad.skapa({
          fonter, r, kurvor: res.kurvor, markhojd: { lo: res.lo, hi: res.hi },
          titel: { projekt: projekt || namn, kommun: kommunText(), system: `${T.zon(epsg).namn}, RH 2000`, datum: idag() },
          kapitel: { sol: kap.sol, terrang: kap.terrang, vatten: kap.vatten, skydd: kap.skydd },
          lutning: senaste.lutning, skyfall: senaste.skyfall, volymer: Kropp.forAnalys(senaste.volymer), byggnader: senaste.byggnader, fastigheter: senaste.fastigheter,
          sol: kap.sol ? senaste.solOpt : null, skuggor: kap.sol ? senaste.skuggOpt : null,
          fasadsol: kap.sol ? kor.fasadsolBlad || null : null,
          solSammanfattning: senaste.horisont ? [['Horisont', state.horPunkt ? 'från vald punkt, se blad 2' : 'från utsnittets mitt, se blad 2']] : null,
          natur: senaste.natur, lamningar: senaste.lamningar, oversvamning: senaste.oversvamning, oversvamningBilder: senaste.oversvamningBilder, strand: senaste.strand,
          // ortofotot under kartorna (0.17.6), när det är hämtat
          ortofoto: senaste.ortofoto && senaste.ortofoto.bild ? senaste.ortofoto : null,
          kallor: kallor.concat(Hmk.deklaration({ laserDatum: senaste.laserDatum, fastighetDatum: senaste.fastighetDatum, fastigheter: !!senaste.fastigheter, byggnader: !!(senaste.byggnader && senaste.byggnader.length) }).join(' ')),
        });
        sammanExtra.push(['Platsanalys', 'blad i PDF']);
      } catch (e) { console.error(e); varningar.push('Platsanalysbladet: ' + e.message); }
    }
  }

  /** Projektfilen i zip:ens rot. */
  async function skapaProjektfilen(kor) {
    const { extraInfo, filer, namn, senaste, val, varningar } = kor;
    // --- Projektfilen i roten (0.13.0): mappen räcker för att öppna projektet och skapa underlaget igen
    try {
      projektEfterSkapa(senaste, val);
      filer[`${namn}${Projekt.ANDELSE}`] = await projektfilData('uint8array');
      extraInfo.push('', 'PROJEKTFIL',
        `  ${namn}${Projekt.ANDELSE} innehåller utsnittet, valen och det du har matat in (volymer, sektioner, rättelser),`,
        '  men inget underlag från Lantmäteriet. Öppna den i Höjdkurvor med Öppna projektfil under 01 Plats,',
        '  eller dra den till kartan, och välj Skapa för att hämta underlaget igen.');
    } catch (e) { console.error(e); varningar.push('Projektfilen: ' + e.message); }
  }

  /** Samlad DXF i roten. */
  function skapaSamladDxf(kor) {
    const { extraInfo, filer, namn, varningar } = kor;
    // --- Samlad DXF i roten: alla DXF-underlag i en fil, en för lokala koordinater och en för SWEREF
    for (const sys of ['lokal', 'sweref']) {
      const delar = Object.keys(filer).filter(f => f.includes('/') && !f.startsWith('situationsplan/') && f.endsWith(`_${sys}.dxf`)).sort();
      if (delar.length < 2) continue;
      try {
        filer[`${namn}_samlad_${sys}.dxf`] = Dxf.sammanfoga(delar.map(f => filer[f]));
        if (sys === 'lokal') extraInfo.push('', 'SAMLAD DXF',
          `  _samlad_lokal.dxf och _samlad_sweref.dxf innehåller alla ${delar.length} DXF-underlag med sina lager, kopierade in i en fil:`,
          ...delar.map(f => '    ' + f.replace(`_${sys}.dxf`, '')),
          '  Ortofotot och lagren som bild (JPEG) ingår inte; lägg in dem med världsfilerna.');
      } catch (e) { console.error(e); varningar.push('Samlad DXF: ' + e.message); }
    }
  }

  /**
   * Info-filen och filerna till zip-filen. Sedan 0.13.5 packas zip-filen först när man laddar ner
   * (packaZipNu), så att Skapa blir klar fortare och inte packar om i onödan.
   */
  function forberedZip(kor) {
    const { extraInfo, filer, infoNamn, namn, res } = kor;
    // utan konto (0.17.10, JI): märkningen överst i info-filen; samma text visas före nedladdningen (JJ)
    const puMarkning = kor.pu ? Pu.markning(kor.puProdukter || []) : '';
    state.puMarkning = puMarkning; kor.senaste.puMarkning = puMarkning;
    const huvud = puMarkning ? 'FASTIGHETSGRÄNSER, BYGGNADER OCH ORTOFOTO UTAN EGET KONTO\r\n  ' + puMarkning + '\r\n\r\n' : '';
    if (extraInfo.length || huvud) filer[infoNamn] = huvud + res.filer[infoNamn] + (extraInfo.length ? extraInfo.join('\r\n') + '\r\n' : '');
    visaPuUpplysning();
    const mapp = namn.replace(/[^\wåäöÅÄÖ.-]+/g, '_');
    state.zipFiler = filer; state.zipBlob = null; state.zipNamn = `${mapp}.zip`; state.zipSparad = null;
    $('ladda-ner').textContent = `Ladda ner ${mapp}.zip (${Object.keys(filer).length} filer)`;
    $('ladda-ner').disabled = false;
    visaPdfKnappar(Object.keys(filer));
  }
  /** Upplysningen före nedladdningen (JJ), när underlaget har uppgifter ur PU-proxyn. */
  function visaPuUpplysning() {
    const el = $('pu-upplysning');
    if (!el) return;
    el.hidden = !state.puMarkning;
    el.textContent = state.puMarkning ? 'Kartdata från Lantmäteriet utan eget konto. ' + state.puMarkning : '';
  }
  /** Packar zip-filen en gång per Skapa; sparas sedan till nästa Skapa. */
  async function packaZipNu() {
    if (state.zipBlob) return state.zipBlob;
    if (!state.zipFiler && state.zipSparad) {   // ett inläst resultat: filerna läses ur webbläsaren först nu
      const id = state.zipSparad;
      visaStatus('Läser zip-filens innehåll ur webbläsaren …');
      const f = await Resultat.lasZip(id);
      if (state.zipSparad !== id) return null;
      if (!f) throw new Error('zip-filen finns inte längre i webbläsaren. Välj Skapa igen.');
      state.zipFiler = f;
    }
    const filer = state.zipFiler;
    const zip = new JSZip();
    Object.entries(filer).forEach(([fil, innehall]) => zip.file(fil, innehall));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }, m => visaStatus(`Packar zip-filen … ${Math.round(m.percent)} %`));
    if (state.zipFiler !== filer) return null;   // ett nytt Skapa har börjat under tiden
    state.zipBlob = blob;
    $('ladda-ner').textContent = `Ladda ner ${state.zipNamn} (${fmt(blob.size / 1e6, 1)} MB)`;
    return blob;
  }

  // ------------------------------------------------------------------
  // Öppna PDF:erna direkt från 03 Analys (0.16.7), utan att packa upp zip-filen
  // ------------------------------------------------------------------
  /** Visar Öppna PDF vid det som finns bland filerna (namnen i zip-filen). */
  function visaPdfKnappar(namn) {
    const PDF_SLAG = {
      platsanalys: f => /^[^/]+_platsanalys\.pdf$/.test(f),
      lutning: f => /^platsanalys\/.+_lutning\.pdf$/.test(f),
      skyfall: f => /^platsanalys\/.+_skyfall\.pdf$/.test(f),
      soldiagram: f => /^soldiagram\/soldiagram_\d+_svart\.pdf$/.test(f),
      sektioner: f => /^sektioner\/.+_sektioner\.pdf$/.test(f),
      skuggor: f => /^skuggor\/.+_skuggstudie\.pdf$/.test(f),
      fasadsol: f => /^fasadsol\/.+\.pdf$/.test(f),
      situationsplan: f => /^situationsplan\/.+\.pdf$/.test(f),
    };
    let nagon = false;
    document.querySelectorAll('.oppna-pdf').forEach(b => {
      const fil = (namn || []).find(f => PDF_SLAG[b.dataset.pdf] && PDF_SLAG[b.dataset.pdf](f)) || '';
      b.dataset.fil = fil; b.hidden = !fil;
      if (fil && b.closest('#oppna-pdfer')) nagon = true;
    });
    $('oppna-pdfer').hidden = !nagon;
  }
  /** Öppnar en PDF ur det senaste resultatet i en ny flik (sparas som fil om fliken stoppas). */
  async function oppnaResultatPdf(fil) {
    const kort = fil.split('/').pop(), flik = oppnaPdfFlik(kort);
    try {
      let filer = state.zipFiler;
      if (!filer && state.zipSparad) filer = await Resultat.lasZip(state.zipSparad);
      const data = filer && filer[fil];
      if (!data) throw new Error('PDF:en finns inte längre. Välj Skapa igen.');
      const blob = new Blob([data], { type: 'application/pdf' });
      if (flik) visaPdfIFlik(flik, blob, kort); else laddaNer(blob, kort, 'application/pdf');
    } catch (e) {
      if (flik) try { flik.close(); } catch (e2) { /* stängd redan */ }
      visaStatus('Kunde inte öppna PDF:en: ' + e.message, true);
    }
  }
  document.querySelectorAll('.oppna-pdf').forEach(b => b.addEventListener('click', () => { if (b.dataset.fil) oppnaResultatPdf(b.dataset.fil); }));

  /** Sammanfattningen, resultatet på kartan och statusraden. */
  function visaKlart(kor) {
    const { epsg, filer, r, res, sammanExtra, senaste, tt, varningar } = kor;
    const rader = [
      ['Nollpunkt', `X ${fmt(res.X0, res.X0 % 1 ? 3 : 0)}, Y ${fmt(res.Y0, res.Y0 % 1 ? 3 : 0)}` + (res.Z0 ? `, Z ${fmt(res.Z0, 3)}` : '') + (res.egen ? ' (egen)' : '')],
      ...(kor.vrid ? [['Vridning', `${fmt(kor.vrid, 2)}° medurs (${kor.vridText})`]] : []),
      ['System', T.zon(epsg).namn],
      ['Storlek', `${fmt(r.xmax - r.xmin)} × ${fmt(r.ymax - r.ymin)} m`],
      ['Markhöjd', `${fmt(res.lo, 2)}–${fmt(res.hi, 2)} m`],
      ['Kurvor', `${fmt(res.kurvor.length)} linjer`],
      ...sammanExtra,
      ['Filer', Object.keys(filer).length + ' st i zip-filen'],
    ];
    const dl = $('sammanfattning');
    dl.innerHTML = '';
    rader.forEach(([a, b]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; dl.append(dt, dd); });
    state.senaste = senaste;
    visaSkugga();
    $('resultat').hidden = false;
    senaste.visning = { rader, tid: Date.now(), zipNamn: state.zipNamn, antalFiler: Object.keys(filer).length, pdfer: Object.keys(filer).filter(f => f.endsWith('.pdf')) };
    $('visa-3d').hidden = !senaste.rutnat;
    $('skapa').classList.add('gjord');
    matare(null);
    visaStatus(varningar.length ? varningar.join('\n') : 'Klart. Resultatet visas på kartan som kontroll.', false);

    visaKurvor(res.kurvor, tt);
    senaste.visning.kartlager = Object.keys(resultat);
    sparaResultat(true);
    fyllUtskrift();
    visaPaKartan();
    $('resultat').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (window.innerWidth >= 760) lagerpanel.classList.remove('ihop');
  }

  // ------------------------------------------------------------------
  // Platsen för Archicad (0.17.8, plan-archicad-tillagg.md): archicad/ i zip-filen, läses av archicad/hojdkurvor_archicad.py
  // ------------------------------------------------------------------
  const ARCHICAD_PUNKTER = 'archicad-punkter';
  /** Tomten för TIN:en: fastigheten som heter som projektet, annars den som utsnittets mitt ligger på. */
  function archicadTomt(kor) {
    const { r, senaste, projekt } = kor, fi = senaste.fastigheter;
    if (!fi || !fi.ytor || !fi.ytor.length) return null;
    const p = (projekt || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const namnet = p ? fi.ytor.filter(y => [y.beteckning, y.etikett].some(b => b && (b.toLowerCase() === p || b.toLowerCase().endsWith(' ' + p)))) : [];
    const ytor = namnet.length ? namnet : Fastighet.vid(fi, (r.xmin + r.xmax) / 2, (r.ymin + r.ymax) / 2);
    return ytor.length ? ytor[0].ringar.slice(0, 1) : null;
  }
  /** Husen och kropparna som trianglar i zonen (som sektionernas, men ett hus i taget med taket ur laserdatan). */
  function archicadModeller(senaste) {
    const ut = [], tv = takval();
    for (const b of senaste.byggnader || []) {
      if (b.mark == null || b.hojd == null || !b.fotavtryck || b.fotavtryck.length < 3) continue;
      let t = null;
      try { t = Byggnad.takmodell(b, tv[husNyckel(b)]); } catch (e) { t = null; }
      const v = Byggnad.somVolymer([b])[0], tak = t && t.index && t.index.length;
      if (tak) v.takfot = Math.max(0.5, t.takfot - b.mark);
      try {
        const m = Volym3D.harledd(v).mesh, meshar = [];
        if (tak && m.del) {
          const index = [];
          for (let i = 0; i < m.index.length; i += 3) if (m.del[i / 3] !== 'tak') index.push(m.index[i], m.index[i + 1], m.index[i + 2]);
          meshar.push({ pos: m.pos, index }, { pos: t.pos, index: t.index });
        } else meshar.push(m);
        ut.push({ id: 'hus-' + (b.id || ut.length), namn: b.namn || b.typ || 'Byggnad', typ: b.typ || '', roll: 'befintlig', status: 'befintlig', meshar });
      } catch (e) { console.error(e); }
    }
    // skissens kroppar: de som ersätter hus och omgivningen är befintliga, resten är skiss
    for (const v of senaste.volymer || []) {
      try {
        const h = Volym3D.harledd(v);
        if (!h || !h.mesh || !h.mesh.index.length) continue;
        const ersatt = v.kalla != null && (Kropp.omgivning(v) || Kropp.status(v) === 'befintlig');
        ut.push({ id: 'kropp-' + (v.id || ut.length), namn: v.namn || '', typ: (v.primitiv && v.primitiv.typ) || 'kropp',
          roll: ersatt ? 'befintlig' : Kropp.omgivning(v) ? 'omgivning' : 'skiss', status: Kropp.status(v) || 'ny', meshar: [h.mesh] });
      } catch (e) { console.error(e); }
    }
    return ut;
  }
  async function skapaArchicad(kor) {
    const { X0, Y0, Z0, epsg, filer, r, senaste, varningar, format, sammanExtra, extraInfo, mittV } = kor;
    if (!format.archicad) return;
    if (!senaste.rutnat) { varningar.push('Platsen för Archicad: markmodellen saknas.'); return; }
    kor.delFramsteg('archicad', 0, 'Platsen för Archicad');
    const R = Archicad.ram({ r, X0, Y0, Z0, vrid: kor.vrid || 0 });
    const tal = Archicad.tal({ ram: R, epsg, zonNamn: T.zon(epsg).namn, lat: mittV.lat, lon: mittV.lon, konvergens: mittV.konvergens });
    const tak = Number($(ARCHICAD_PUNKTER).value) || Archicad.TAK;
    const tin = Archicad.tin(senaste.rutnat, R, { tomt: archicadTomt(kor), tak });
    kor.delFramsteg('archicad', 0.3, 'Platsen för Archicad: vatten');
    // vattnet: det som strandskyddet redan har hämtat, annars OpenStreetMap för utsnittet
    let vattenKalla = senaste.vatten;
    if (!vattenKalla) {
      try {
        const t = tillLatLng(epsg), k = T.kantlinje({ xmin: r.xmin - 50, ymin: r.ymin - 50, xmax: r.xmax + 50, ymax: r.ymax + 50 }).map(t);
        const ll = { syd: Math.min(...k.map(q => q[0])), nord: Math.max(...k.map(q => q[0])), vast: Math.min(...k.map(q => q[1])), ost: Math.max(...k.map(q => q[1])) };
        vattenKalla = await Geodata.vatten(ll, (f => p => f(p))(T.omvandlare(4326, epsg).forward));
      } catch (e) { vattenKalla = []; varningar.push('Platsen för Archicad: vattnet kunde inte hämtas från OpenStreetMap (' + e.message + ').'); }
    }
    let vatten = [];
    try { vatten = Archicad.vattenYtor(r, vattenKalla, senaste.rutnat); } catch (e) { console.error(e); varningar.push('Platsen för Archicad: vattenytorna (' + e.message + ').'); }
    if (vatten.ofyllda) varningar.push(`Platsen för Archicad: för ${vatten.ofyllda === 1 ? 'ett vatten' : vatten.ofyllda + ' vatten'} gick det inte att avgöra vilken sida av stranden som är vatten. Det är inte med.`);
    kor.delFramsteg('archicad', 0.5, 'Platsen för Archicad: ortofoto');
    let orto = null;
    const o = senaste.ortofoto;
    if (o && o.canvas) {
      const b = Archicad.bildAvbildning(R, o), c = document.createElement('canvas');
      c.width = b.W; c.height = b.H;
      const cx = c.getContext('2d');
      cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, b.W, b.H);
      cx.imageSmoothingQuality = 'high';
      cx.setTransform(...b.matris); cx.drawImage(o.canvas, 0, 0);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88));
      filer['archicad/ortofoto_lokal.jpg'] = kor.pu ? Pu.jpegKommentar(await blob.arrayBuffer(), Pu.markning(['ortofoto'])) : await blob.arrayBuffer();
      orto = { fil: 'ortofoto_lokal.jpg', pixel: b.pixel, ar: o.ar };
    }
    kor.delFramsteg('archicad', 0.8, 'Platsen för Archicad: byggnader');
    const paket = Archicad.paket(platspaket(senaste), {
      ram: R, tal, tin, vatten, strandlinje: senaste.strand && senaste.strand.linjer, byggnadsmodeller: archicadModeller(senaste), ortofoto: orto,
    });
    if (kor.pu && kor.puProdukter.length) paket.licens = `${paket.licens} ${Pu.markning(kor.puProdukter)}`;   // JI: hamnar på lagret HK Info
    filer['archicad/plats.json'] = JSON.stringify(paket);
    const ver = window.HOJDKURVOR ? window.HOJDKURVOR.version : '';
    filer['archicad/LAS_MIG.txt'] = Archicad.lasMig({ tal, ortofoto: !!orto, version: ver })
      + (kor.pu && kor.puProdukter.length ? '\r\n' + Pu.markning(kor.puProdukter) + '\r\n' : '');
    sammanExtra.push(['Archicad', `marken ${fmt(tin.antal)} punkter${vatten.length ? `, ${vatten.length} vattenytor` : ''}${orto ? ', ortofoto' : ''}`]);
    extraInfo.push('', 'PLATSEN FÖR ARCHICAD (archicad/)',
      `  plats.json läses av skriptet Höjdkurvor för Archicad (Tapir). Se archicad/LAS_MIG.txt.`,
      `  Marken: ${fmt(tin.antal)} punkter, felgräns ${fmt(tin.felTomt, 2)} m på tomten och ${fmt(tin.felUte, 2)} m utanför${tin.skala > 1 ? ' (höjd för att rymmas i ' + fmt(tin.tak) + ' punkter)' : ''}.`,
      `  Survey point: E ${tal.origo.E.toFixed(3)}, N ${tal.origo.N.toFixed(3)}, höjd ${tal.origo.Z.toFixed(3)}. Nord: rutnätsnord.`,
      ...(R.A[0] || R.A[1] ? [`  Archicads origo är utsnittets nedre vänstra hörn: de lokala DXF-filerna ligger (${fmt(-R.A[0], 3)}; ${fmt(-R.A[1], 3)}) m därifrån.`] : []));
    if (tin.skala > 1) varningar.push(`Platsen för Archicad: marken fick ${fmt(tin.antal)} punkter. Felgränsen höjdes till ${fmt(tin.felTomt, 2)} m på tomten för att rymmas; välj fler punkter om det behövs.`);
  }

  /** En rad i sammanfattningen om hur mycket som togs ur hämtminnet (AY). */
  async function noteraHamtminne(kor) {
    if (typeof Hamtminne === 'undefined' || !kor.sammanExtra) return;
    const st = Hamtminne.stat();
    if (st.traffar) kor.sammanExtra.push(['Hämtat', st.hamtade ? `${fmt(st.traffar)} delar fanns redan, ${fmt(st.hamtade)} hämtades nu` : 'inget nytt, allt fanns redan sedan förra gången']);
    if (st.varaktiga) loggaSkapa(`${fmt(st.varaktiga)} svar från OpenStreetMap och myndigheternas tjänster fanns sparade i webbläsaren.`);
  }

  /**
   * Stegen efter förberedelserna, i den ordning de körs. Ordningen spelar roll: laserdatan
   * räknas in i markmodellen från skapaTerrang, byggnaderna behövs för träden och skuggorna,
   * ortofotot för vägarnas bredd, och bladet, den samlade DXF:en och zip-filen kommer sist.
   */
  const SKAPA_AVBRYTER = new Set([skapaTerrang, skapaLaser, visaKlart]);
  /** Stegen med namn i en varning, när de går fel (0.16.3). */
  const STEG_NAMN = { skapaTerrang: 'Terrängen', skapaLaser: 'Laserdatan', visaKlart: 'Visningen', skapaByggnader: 'Byggnaderna', stallVolymerPaMarken: 'Skissvolymerna', skapaAnalyser: 'Analyserna', skapaMarklager: 'Marklagren',
    skapaSkissfiler: 'Skissfilerna', skapaTerrangIfc: 'Terrängen som IFC', skapaKoordinatkryss: 'Koordinatkryssen', skapaSkydd: 'Skydd', skapaSektioner: 'Sektionerna', skapaFastigheter: 'Fastighetsindelningen', skapaMarktacke: 'Marktäcket',
    skapaStrandskydd: 'Strandskyddet', skapaOrtofoto: 'Ortofotot', skapaVagar: 'Vägarna', skapaSol: 'Solen',
    skapaFasadsol: 'Sol på fasaderna', skapaArchicad: 'Platsen för Archicad', skapaLagerPdf: 'Lager-PDF:en', skapaBlad: 'Platsanalysbladet', skrivBildguide: 'Bildguiden',
    skapaProjektfilen: 'Projektfilen', skapaSitplan: 'Situationsplanen', skapaSamladDxf: 'Den samlade DXF:en', skapaSamladIfc: 'Den samlade IFC:n', forberedZip: 'Zip-filen', noteraHamtminne: 'Hämtminnet' };
  const SKAPA_STEG = [skapaTerrang, skapaLaser, skapaByggnader, stallVolymerPaMarken, skapaAnalyser, skapaMarklager, skapaSkissfiler, skapaTerrangIfc, skapaKoordinatkryss, skapaSkydd, skapaSektioner, skapaFastigheter, skapaMarktacke, skapaStrandskydd, skapaOrtofoto, skapaVagar, skapaSitplan, skapaSol, skapaFasadsol, skapaArchicad, skapaLagerPdf, skapaBlad, skrivBildguide, skapaProjektfilen, skapaSamladDxf, skapaSamladIfc, forberedZip, noteraHamtminne, visaKlart];

  // Avbryt (0.16.8): stoppar hämtningarna direkt och körningen före nästa steg
  let skapaStopp = null;
  $('skapa-avbryt').addEventListener('click', () => {
    if (!skapaStopp || skapaStopp.signal.aborted) return;
    skapaStopp.abort();
    $('skapa-avbryt').disabled = true; $('skapa-avbryt').textContent = 'Avbryter …';
    loggaSkapa('Avbryt valt.');
  });
  const avbrutet = e => !!(e && (e.avbrutet || (skapaStopp && skapaStopp.signal.aborted && e.name === 'AbortError')));
  $('skapa').addEventListener('click', async () => {
    const kor = {};
    if (!lasSkapaVal(kor)) return;
    const knapp = $('skapa');
    knapp.disabled = true;
    skapaStopp = new AbortController();
    kor.stopp = skapaStopp.signal;
    Object.assign($('skapa-avbryt'), { hidden: false, disabled: false, textContent: 'Avbryt' });
    lasProjektbyte(true);
    // Det sparade resultatet tas bort först när terrängen är klar (0.16.3, C8): säger planeringen nej eller
    // går höjddatan inte att hämta (fel lösenord, Lantmäteriet nere) läses det förra underlaget in igen.
    nollstallResultat({ behall: true });
    const projektId = aktivtProjekt();
    let felText = null;
    matare(0);
    startaKlocka();
    try {
      klockSteg('Planerar');
      if (!planeraSkapa(kor)) { matare(null); return; }
      // De lokala filernas vridning läses av Terrang.tillLokal under hela körningen och
      // nollställs i finally. Den är fortfarande en inställning i Terrang, inte ett argument.
      T.lokal.vrid = kor.vrid;
      // det som redan är hämtat för samma område används igen (AY)
      if (typeof Hamtminne !== 'undefined') Hamtminne.borja({ r: kor.r, epsg: kor.epsg }, { signal: kor.stopp });
      for (const steg of SKAPA_STEG) {
        if (kor.stopp.aborted) { const e = new Error('Avbrutet.'); e.avbrutet = true; throw e; }
        klockSteg(STEG_NAMN[steg.name] || steg.name);
        // Höjddatan, terrängen, laserdatan och visningen avbryter körningen. Ett fel i något annat steg blir en
        // varning, så att resten av underlaget blir klart (0.16.3, C3). Det gäller också när Lantmäteriet nekar
        // en produkt (0.17.9.1): inloggningen är redan godkänd för höjddatan, så det är kontots behörighet till
        // just den produkten som saknas, och resten ska ändå levereras.
        if (SKAPA_AVBRYTER.has(steg)) await steg(kor);
        else {
          try { await steg(kor); } catch (e) {
            if (avbrutet(e) || kor.stopp.aborted) throw e;
            if (!(e instanceof T.InloggningsFel)) console.error(e);
            kor.varningar.push(`${STEG_NAMN[steg.name] || steg.name} gick inte att göra: ${(e && e.message) || e}`);
            loggaSkapa(`VARNING: ${kor.varningar[kor.varningar.length - 1]}`);
          }
        }
        if (steg === skapaTerrang) { glomResultat(); kor.forraBorta = true; }
      }
    } catch (err) {
      matare(null);
      nollstallResultat({ behall: true });   // lagren som hann ritas hör inte till något resultat (C3)
      if (avbrutet(err) || kor.stopp.aborted) { felText = 'avbrutet av dig'; kor.avbrutet = true; visaStatus(kor.forraBorta ? 'Avbrutet. Välj Skapa för att göra underlaget.' : 'Avbrutet.', false); }
      else if (err instanceof T.InloggningsFel) { felText = err.message; visaStatus(err.message, true); $('anv').focus(); }
      else { console.error(err); felText = (err && err.message) || 'Något gick fel när underlaget skapades.'; visaStatus(felText, true); }
    } finally {
      if (typeof Hamtminne !== 'undefined') Hamtminne.sluta();
      (kor.varningar || []).forEach(v => { if (!skapaLogg.some(r => r.includes(v.slice(0, 120)))) loggaSkapa(`Varning: ${v}`); });
      stoppaKlocka(felText ? `Avbrutet: ${felText}` : `Klart${kor.varningar && kor.varningar.length ? ` med ${kor.varningar.length} varning${kor.varningar.length > 1 ? 'ar' : ''}` : ''}.`);
      knapp.disabled = false;
      $('skapa-avbryt').hidden = true; skapaStopp = null;
      sammanfatta();
      T.lokal.vrid = 0;
      lasProjektbyte(false);
    }
    if (!kor.forraBorta && !state.senaste && projektId === aktivtProjekt()) {
      const st = $('status-text'), text = kor.avbrutet ? 'Avbrutet.' : felText || st.textContent, fel = !kor.avbrutet && (!!felText || st.classList.contains('fel'));
      await lasInResultat(projektId);
      if (state.senaste) visaStatus(`${text} Det förra underlaget finns kvar.`, fel);
    }
  });


  // ------------------------------------------------------------------
  // Resultatet sparat i webbläsaren (0.13.6, BJ). Lagringen i js/resultat.js.
  // ------------------------------------------------------------------
  // Efter Skapa sparas state.senaste och zip-filens filer i IndexedDB för projektet. När projektet
  // öppnas igen (också efter Instruktioner, Om eller Beställ och tillbaka) läses det in och
  // lagren ritas om. Det sparade tas bort när man ändrar något som gör resultatet inaktuellt
  // (nollstallResultat) och när projektet tas bort.
  const aktivtProjekt = () => (state.proj && state.proj.d && state.proj.d.projekt ? state.proj.d.projekt.id : null);
  let resultatKo = Promise.resolve();
  const iKo = f => { resultatKo = resultatKo.then(f).catch(e => console.warn('Det sparade underlaget:', e)); return resultatKo; };
  /** Det som sparas: state.senaste utan ytmodellen (stor, används inte efter Skapa) och utan ortofotots canvas (görs om ur bilden). */
  function resultatAttSpara(s) {
    const d = Object.assign({}, s);
    delete d.yta;
    if (s.ortofoto) d.ortofoto = Object.assign({}, s.ortofoto, { canvas: null });
    return d;
  }
  /** Sparar det som visas. medZip: också zip-filens filer (efter Skapa). */
  function sparaResultat(medZip) {
    const id = aktivtProjekt(), s = state.senaste, zip = medZip ? state.zipFiler : null;
    if (!id || !s || typeof Resultat === 'undefined') return;
    clearTimeout(resultatTimer);
    iKo(async () => {
      if (state.senaste !== s) return;   // ett nytt Skapa eller ett annat projekt
      const r = medZip ? await Resultat.spara(id, resultatAttSpara(s), zip, { app: VERSION }) : await Resultat.sparaData(id, resultatAttSpara(s), VERSION);
      if (medZip && state.senaste === s) visaSparat(r);
    });
  }
  let resultatTimer = 0;
  /** Efter en ändring i 3D-vyn (träd, hus, skiss) eller av namnet: spara om utan zip-filen. */
  function planeraResultatSpara() {
    clearTimeout(resultatTimer);
    resultatTimer = setTimeout(() => sparaResultat(false), 1500);
  }
  function glomResultat() {
    const id = aktivtProjekt();
    clearTimeout(resultatTimer);
    if (id && typeof Resultat !== 'undefined') iKo(() => Resultat.taBort(id));
  }
  /** En rad i sammanfattningen om var underlaget finns. */
  function visaSparat(r) {
    const dl = $('sammanfattning');
    let dd = dl.querySelector('dd[data-sparat]');
    if (!dd) {
      const dt = document.createElement('dt'); dt.textContent = 'Sparat';
      dd = document.createElement('dd'); dd.dataset.sparat = '';
      dl.append(dt, dd);
    }
    dd.textContent = !r || !r.sparat ? 'inte i webbläsaren (för stort); försvinner om du byter sida'
      : r.zip ? 'i webbläsaren, finns kvar om du byter sida' : 'i webbläsaren utan zip-filen (för stor)';
  }
  const bildTillCanvas = url => new Promise((ok, fel) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); ok(c); };
    img.onerror = () => fel(new Error('bilden kunde inte läsas'));
    img.src = url;
  });
  /** Läser in det sparade resultatet för projektet, om området och systemet är desamma. */
  async function lasInResultat(id) {
    if (!id || typeof Resultat === 'undefined') return;
    let r = null;
    try { await resultatKo; r = await Resultat.las(id); } catch (e) { console.warn('Det sparade underlaget kunde inte läsas:', e); return; }
    const inaktuellt = () => state.senaste || state.skapar || aktivtProjekt() !== id;
    if (!r || inaktuellt()) return;
    const s = r.data, u = state.utsnitt;
    if (!u || !s.r || s.epsg !== state.epsg || ['xmin', 'xmax', 'ymin', 'ymax'].some(k => Math.abs(u[k] - s.r[k]) > 1e-6)) return;
    try {
      if (s.ortofoto && s.ortofoto.bild && !s.ortofoto.canvas) s.ortofoto.canvas = await bildTillCanvas(s.ortofoto.bild);
    } catch (e) { console.warn(e); s.ortofoto = null; }
    if (inaktuellt()) return;
    visaInlastResultat(s, r.meta);
  }
  function visaInlastResultat(s, meta) {
    const v = s.visning || {};
    const dl = $('sammanfattning');
    dl.innerHTML = '';
    (v.rader || []).forEach(([a, b]) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = a; dd.textContent = b; dl.append(dt, dd); });
    state.senaste = s;
    state.puMarkning = s.puMarkning || ''; visaPuUpplysning();
    state.zipFiler = null; state.zipBlob = null; state.zipNamn = v.zipNamn || 'underlag.zip';
    state.zipSparad = meta.zip ? meta.id : null;
    $('ladda-ner').textContent = meta.zip ? `Ladda ner ${state.zipNamn} (${v.antalFiler} filer)` : 'Zip-filen sparades inte. Välj Skapa igen för den.';
    $('ladda-ner').disabled = !meta.zip;
    visaPdfKnappar(meta.zip ? v.pdfer || [] : []);
    visaSparat({ sparat: true, zip: meta.zip });
    ritaSparadeLager(s, v.kartlager || []);
    $('resultat').hidden = false;
    $('visa-3d').hidden = !s.rutnat;
    $('skapa').classList.add('gjord');
    if (state.proj) for (const b of s.byggnaderAlla || []) if (b && b.id != null) state.proj.kandaHus.add(String(b.id));
    // biblioteket (0.17.7): modellerna för platsen, för valet per hus (kropparna finns redan i projektet)
    if (s.byggnaderAlla) hamtaBibliotek(s.byggnaderAlla, s.epsg, s.r).then(() => { if (tillampaOmgivning()) visaBiblioteksstatus(); }).catch(e => console.warn(e));
    fyllUtskrift();
    sammanfatta();   // knappen säger Uppdatera när utsnittet är detsamma (0.16.8)
    const t = new Date(v.tid || meta.tid);
    const nar = `${datumKort(t.getTime())} kl. ${String(t.getHours()).padStart(2, '0')}.${String(t.getMinutes()).padStart(2, '0')}`;
    visaStatus(`Underlaget från ${nar} är inläst från webbläsaren. Välj Skapa för att hämta det på nytt.`);
  }
  /** Ritar lagren som syntes efter Skapa, i samma ordning som Skapa ritar dem. */
  function ritaSparadeLager(s, ids) {
    const tt = tillLatLng(s.epsg), har = id => ids.includes(id);
    const rita = (id, f) => { try { f(); } catch (e) { console.warn(`Lagret ${id} kunde inte ritas:`, e); } };
    const bild = id => { const b = s.kartbilder && s.kartbilder[id]; if (b && har(id)) rita(id, () => visaResultatLager(id, L.imageOverlay(b.url, b.bounds, b.opt))); };
    if (har('laser') && s.laserKarta) rita('laser', () => visaLaserKarta(s.laserKarta, tt));
    if (har('byggnader') && s.byggnader) rita('byggnader', () => visaByggnaderKarta(s.byggnader, tt));
    if (har('trad') && s.trad) rita('trad', () => visaTradKarta(s.trad, tt));
    bild('hom');
    if (har('hojdpunkter') && s.hojdpunkter) rita('hojdpunkter', () => visaHojdpunkter(s.hojdpunkter, s.epsg));
    if (har('lutning') && s.lutning && s.lutning.bild) rita('lutning', () => visaRasterLager('lutning', s.lutning.bild, s.epsg, 0.75));
    if (har('skyfall') && s.skyfall) rita('skyfall', () => visaSkyfall(s.skyfall, s.epsg));
    if (har('lamningar') || har('natur') || har('oversvamning')) rita('skydd', () => visaSkydd(s, s.epsg));
    if (har('fastigheter') && s.fastigheter) rita('fastigheter', () => visaFastigheter(s.fastigheter, tt));
    if (har('marktacke') && s.marktacke) rita('marktacke', () => visaMarktacke(s.marktacke, tt));
    if (har('strandskydd') && s.strand) rita('strandskydd', () => visaStrandskydd(s.strand));
    bild('ortofoto');
    if ((har('vagar') || har('gangvagar')) && s.vagar) rita('vagar', () => visaVagar(s.vagar, tt));
    if (har('skugga')) rita('skugga', visaSkugga);
    if (har('kurvor') && s.kurvor) rita('kurvor', () => visaKurvor(s.kurvor, tt));
  }

  // Filen väljs före packningen: dialogen kräver att den öppnas direkt på klicket (0.13.5)
  $('ladda-ner').addEventListener('click', async () => {
    if (!state.zipFiler && !state.zipSparad) return;
    const knapp = $('ladda-ner'), namn = state.zipNamn;
    const mal = await valjFil(namn, 'application/zip', 'Zip-fil');
    if (mal === AVBRUTET) return;
    knapp.disabled = true;
    const fore = $('status-text').textContent;   // varningarna från Skapa står kvar efter packningen
    try {
      const packas = !state.zipBlob;
      const blob = await packaZipNu();
      if (packas) visaStatus(fore, false);
      if (!blob) return;
      await skrivFil(mal, blob, namn);
    } catch (e) { console.error(e); visaStatus('Filen kunde inte sparas: ' + e.message, true); }
    finally { knapp.disabled = false; }
  });

  // ------------------------------------------------------------------
  // Skalenlig utskrift: speglar lagren som är på i kartan
  // ------------------------------------------------------------------
  const prInst = lager.las('localStorage', 'terrang-utskrift') || {};
  ['pr-format', 'pr-orient', 'pr-bg'].forEach(id => { if (prInst[id]) $(id).value = prInst[id]; });
  ['pr-siffror', 'pr-rutnat', 'pr-noll'].forEach(id => { if (id in prInst) $(id).checked = !!prInst[id]; });
  function sparaPr() {
    const v = {};
    ['pr-format', 'pr-orient', 'pr-bg'].forEach(id => { v[id] = $(id).value; });
    ['pr-siffror', 'pr-rutnat', 'pr-noll'].forEach(id => { v[id] = $(id).checked; });
    lager.spara('localStorage', 'terrang-utskrift', v);
  }
  $('lp-skriv').addEventListener('click', () => {
    const ruta = $('lp-utskrift'), visa = ruta.hidden;
    ruta.hidden = !visa;
    $('lp-skriv').setAttribute('aria-expanded', String(visa));
    if (visa) { fyllUtskrift(); requestAnimationFrame(() => $('pr-skapa').scrollIntoView({ block: 'nearest' })); }
    else visaUtskriftsram();
  });
  function fyllUtskrift() {
    const s = state.senaste;
    if (!s) return;
    $('pr-skala').value = String(Utskrift.foreslaSkala(s.r, $('pr-format').value, $('pr-orient').value === '1'));
    passar();
  }
  /**
   * Förhandsvy av utskriften (0.14.4): kartfältet på pappret som en streckad ram på kartan,
   * så länge utskriftsrutan är öppen. Det som ligger utanför ramen kommer inte med.
   */
  let utskriftsram = null, prFlytt = null;
  /**
   * Utskriftsytans mitt när den är flyttad (0.16.4, BÄ): gäller bara det utsnitt den flyttades i, och mitten
   * ligger alltid inom utsnittet. null = utsnittets mitt.
   */
  function prCentrum() {
    const s = state.senaste, f = prFlytt;
    if (!s || !f || f.nyckel !== [s.r.xmin, s.r.ymin, s.r.xmax, s.r.ymax].join()) return null;
    return [Math.min(s.r.xmax, Math.max(s.r.xmin, f.c[0])), Math.min(s.r.ymax, Math.max(s.r.ymin, f.c[1]))];
  }
  function visaUtskriftsram(passa) {
    if (utskriftsram) { utskriftsram.remove(); utskriftsram = null; }
    const s = state.senaste;
    if (!s || $('lp-utskrift').hidden) return;
    const f = Utskrift.kartfalt(s.r, $('pr-format').value, $('pr-orient').value === '1', +$('pr-skala').value, prCentrum());
    const t = tillLatLng(s.epsg);
    const ram = [[f.xmin, f.ymin], [f.xmax, f.ymin], [f.xmax, f.ymax], [f.xmin, f.ymax]].map(t);
    // Utanför pappret tonas kartan ned, så att det som kommer med syns tydligt
    const M = 5000, utanfor = [[f.xmin - M, f.ymin - M], [f.xmax + M, f.ymin - M], [f.xmax + M, f.ymax + M], [f.xmin - M, f.ymax + M]].map(t);
    const linje = L.polygon(ram, { pane: 'ramPane', renderer: ramRitare, color: farg('annot'), weight: 2.5, dashArray: '8 6', fill: false, interactive: false });
    // dra i ramen för att flytta utskriftsytan inom utsnittet (0.16.4, BÄ)
    const grepp = L.polygon(ram, { pane: 'ramPane', renderer: ramRitare, color: '#000', opacity: 0, weight: 16, fill: false, interactive: true, bubblingMouseEvents: false });
    grepp.on('mousedown', e => {
      L.DomEvent.stop(e);
      karta.dragging.disable();
      const fran = franLatLng(s.epsg), p0 = fran([e.latlng.lat, e.latlng.lng]), c0 = prCentrum() || [(s.r.xmin + s.r.xmax) / 2, (s.r.ymin + s.r.ymax) / 2];
      const nyckel = [s.r.xmin, s.r.ymin, s.r.xmax, s.r.ymax].join();
      // musen följs på hela sidan: ramen ritas om under pekaren, och dess händelser bubblar inte till kartan
      const flytta = ev => {
        const ll = karta.mouseEventToLatLng(ev), p = fran([ll.lat, ll.lng]);
        prFlytt = { nyckel, c: [c0[0] + p[0] - p0[0], c0[1] + p[1] - p0[1]] };
        visaUtskriftsram();
      };
      const slut = () => { document.removeEventListener('mousemove', flytta); document.removeEventListener('mouseup', slut); karta.dragging.enable(); passar(); };
      document.addEventListener('mousemove', flytta);
      document.addEventListener('mouseup', slut);
    });
    utskriftsram = L.featureGroup([
      L.polygon([utanfor, ram], { pane: 'ramPane', renderer: ramRitare, stroke: false, fillColor: '#000', fillOpacity: 0.35, interactive: false }),
      linje, grepp,
    ]).addTo(karta);
    utskriftsram.linje = linje;
    if (passa) {
      const uts = [[s.r.xmin, s.r.ymin], [s.r.xmax, s.r.ymax]].map(t);
      karta.fitBounds(linje.getBounds().extend(L.latLngBounds(uts)), { padding: [30, 30], maxZoom: 19 });
    }
  }
  function passar() {
    const s = state.senaste;
    if (!s || !$('pr-passar')) { visaUtskriftsram(); return; }
    const [W, H] = Utskrift.papper($('pr-format').value, $('pr-orient').value === '1');
    const sk = +$('pr-skala').value, bw = (s.r.xmax - s.r.xmin) * 1000 / sk, bh = (s.r.ymax - s.r.ymin) * 1000 / sk;
    const ryms = !(bw > W - 20 || bh > H - 56);
    $('pr-passar').textContent = `Utsnittet blir ${fmt(bw)} × ${fmt(bh)} mm.` + (ryms ? ' Den streckade ramen på kartan visar vad som kommer med.' : ' Det får inte plats helt: bara det inom den streckade ramen på kartan kommer med.')
      + ' Dra i ramen för att flytta utskriftsytan.';
    visaUtskriftsram(!ryms && !prCentrum());
    const lm = state.bakgrund === 'lm';
    $('pr-bg-rad').hidden = !lm;
    $('pr-bg-info').textContent = lm
      ? (sk <= 500 ? 'Lantmäteriets karta är grov i den här skalan (0,5 m per pixel) och blir suddig.' : 'Bakgrund: Lantmäteriets karta.')
      : 'OpenStreetMap och terrängkartan kan inte skrivas ut. Välj LANTMÄTERIET som bakgrund för att få med en karta.';
  }
  ['pr-format', 'pr-orient'].forEach(id => $(id).addEventListener('change', () => {
    if (state.senaste) $('pr-skala').value = String(Utskrift.foreslaSkala(state.senaste.r, $('pr-format').value, $('pr-orient').value === '1'));
    passar(); sparaPr();
  }));
  $('pr-skala').addEventListener('change', passar);
  ['pr-bg', 'pr-siffror', 'pr-rutnat', 'pr-noll'].forEach(id => $(id).addEventListener('change', sparaPr));

  const MFARG = klass => {
    const k = klass.toLowerCase();
    if (/sjö|vatten|hav/.test(k)) return [205, 225, 243];
    if (/skog|barr|löv|bland/.test(k)) return [222, 236, 214];
    if (/åker|odling/.test(k)) return [244, 238, 205];
    if (/bebyggelse|industri/.test(k)) return [238, 222, 222];
    if (/myr|sank|våtmark/.test(k)) return [215, 234, 232];
    return [238, 238, 236];
  };

  /** Lantmäteriets karta för utskriftens kartfält, omritad till zonen. */
  async function utskriftsbakgrund(s, format, liggande, skala, lage) {
    const a = inloggning();
    if (!a) throw new Error('fyll i inloggningen till Lantmäteriet för att få med kartan.');
    const falt = Utskrift.kartfalt(s.r, format, liggande, skala, prCentrum());
    const tillTM = s.epsg === 3006 ? ((x, y) => [x, y]) : (f => (x, y) => f([x, y]))(T.omvandlare(s.epsg, 3006).forward);
    const hörn = [[falt.xmin, falt.ymin], [falt.xmax, falt.ymin], [falt.xmax, falt.ymax], [falt.xmin, falt.ymax]].map(([x, y]) => tillTM(x, y));
    const tm = { xmin: Math.min(...hörn.map(p => p[0])) - 10, xmax: Math.max(...hörn.map(p => p[0])) + 10, ymin: Math.min(...hörn.map(p => p[1])) - 10, ymax: Math.max(...hörn.map(p => p[1])) + 10 };
    const k = await Topowebb.oppna(a);
    const b = await Topowebb.bild(k, tm, skala * 0.0254 / 150);
    if (!b.hittade) throw new Error('Lantmäteriets karta saknas för området.');
    const sMal = Math.max(b.s / 1.5, (falt.xmax - falt.xmin) / 5000);
    const W = Math.ceil((falt.xmax - falt.xmin) / sMal), H = Math.ceil((falt.ymax - falt.ymin) / sMal);
    const c = Topowebb.omprojicera(b, { x0: falt.xmin, y1: falt.ymax, s: sMal, W, H }, tillTM);
    Topowebb.tona(c, lage);
    return { bild: c.toDataURL('image/jpeg', 0.86), x0: falt.xmin, y1: falt.ymax, W, H, s: sMal, niva: b.niva };
  }

  $('pr-skapa').addEventListener('click', async () => {
    const s = state.senaste;
    if (!s) return;
    const knapp = $('pr-skapa');
    const format = $('pr-format').value, liggande = $('pr-orient').value === '1', skala = +$('pr-skala').value;
    const filnamn = `${s.namn}_1-${skala}_${format.toUpperCase()}.pdf`;
    // PDF:en öppnas i en ny flik (0.14.4). Fliken måste öppnas direkt vid klicket, annars stoppas den.
    const flik = oppnaPdfFlik(filnamn);
    const mal = flik ? null : await valjFil(filnamn, 'application/pdf', 'PDF');
    if (mal === AVBRUTET) return;
    knapp.disabled = true; knapp.textContent = 'SKAPAR …';
    try {
      await laddaPdf();
      const syns = id => resultat[id] && synlig(id);
      let bakgrund = null, bgFel = '';
      if (state.bakgrund === 'lm') {
        try { bakgrund = await utskriftsbakgrund(s, format, liggande, skala, $('pr-bg').value); } catch (e) { console.error(e); bgFel = e.message; }
      }
      const sk = syns('skugga') && s.skuggor && s.skuggor[state.skuggaVal];
      const np = s.nollpunkt;
      const pdf = Utskrift.plan({
        format, liggande, skala, utsnitt: s.r, fonter, centrum: prCentrum(),
        lager: {
          bakgrund,
          ortofoto: syns('ortofoto') ? s.ortofoto : null,
          kurvor: syns('kurvor') ? s.kurvor : null, siffror: syns('kurvor') && $('pr-siffror').checked,
          fastigheter: syns('fastigheter') && s.fastigheter ? s.fastigheter : null,
          byggnader: syns('byggnader') && s.byggnader ? s.byggnader.map(b => Object.assign({ centrum: Byggnad.tyngdpunkt(b.fotavtryck) }, b)) : null,
          marktacke: syns('marktacke') ? s.marktacke : null, marktackeFarg: MFARG,
          hom: syns('hom') ? s.hom : null,
          skuggor: sk ? { konturer: sk.konturer, etikett: `${KORT_DATUM[sk.k]} kl ${sk.etikett}` } : null,
          trad: syns('trad') ? s.trad : null, tradsymbol: tradsymbol(), dz: s.Z0 || 0,
          vagar: vagarTillUtskrift(s.vagar, syns),
          lutning: syns('lutning') && s.lutning ? s.lutning.bild : null, skyfall: syns('skyfall') ? s.skyfall : null,
          hojdpunkter: syns('hojdpunkter') ? s.hojdpunkter : null, volymer: synlig('volymer') && s.volymer && s.volymer.length ? s.volymer : null,
          sektioner: s.sektioner && synlig('sektioner') ? s.sektioner : null,
          nollpunkt: $('pr-noll').checked ? np : null, ram: true, rutnat: $('pr-rutnat').checked,
          hojdVid: markhojdVid,
        },
        titel: { projekt: s.projekt || s.namn, kommun: s.kommun, system: `Koordinatsystem ${T.zon(s.epsg).namn}`, datum: idag(),
          laserDatum: s.laserDatum || '', fastighetDatum: s.fastighetDatum || '',
          ekvidistans: `${String(s.intervall).replace('.', ',')} m`,
          kallor: ['© Lantmäteriet (CC BY 4.0)', bakgrund ? 'Bakgrund: Topografisk webbkarta' : '', syns('vagar') || syns('gangvagar') ? Vagar.kallrad(s.vagar) : '', 'Underlag för tidiga skeden.'].filter(Boolean).join('. ')
            + (typeof Bibliotek !== 'undefined' && Bibliotek.kallrad(s.volymer) ? ' ' + Bibliotek.kallrad(s.volymer) : '')
            + (state.puMarkning ? ' ' + state.puMarkning : '') },
      });
      const blob = new Blob([pdf], { type: 'application/pdf' });
      if (flik) visaPdfIFlik(flik, blob, filnamn); else await skrivFil(mal, blob, filnamn);
      if (bgFel) lagerpanelMeddelande('PDF:en skapades utan bakgrundskarta: ' + bgFel);
    } catch (e) {
      console.error(e);
      if (flik && !flik.closed) flik.close();
      lagerpanelMeddelande('Utskriften kunde inte skapas: ' + e.message);
    } finally { knapp.disabled = false; knapp.textContent = 'SKAPA PDF'; }
  });

  // ------------------------------------------------------------------
  // Nya lager: höjdpunkter, lutning, skyfall, skydd och risker
  // ------------------------------------------------------------------
  /** Klipper ett nodraster (lutning) till utsnittet. */
  function klippRaster(lt, r) {
    const i0 = Math.max(0, Math.round((r.xmin - lt.x0) / lt.s)), i1 = Math.min(lt.W - 1, Math.round((r.xmax - lt.x0) / lt.s));
    const j0 = Math.max(0, Math.round((lt.y1 - r.ymax) / lt.s)), j1 = Math.min(lt.H - 1, Math.round((lt.y1 - r.ymin) / lt.s));
    const W = i1 - i0 + 1, H = j1 - j0 + 1, klass = new Uint8Array(W * H), varde = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { klass[j * W + i] = lt.klass[(j + j0) * lt.W + i + i0]; varde[j * W + i] = lt.varde[(j + j0) * lt.W + i + i0]; }
    return { W, H, s: lt.s, x0: lt.x0 + i0 * lt.s, y1: lt.y1 - j0 * lt.s, klass, varde, andel: lt.andel };
  }
  function visaRasterLager(id, b, epsg, opacitet) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = b.W; c.height = b.H; c.getContext('2d').drawImage(img, 0, 0);
      const kb = bildTillKarta(c, b.x0, b.y1, b.s, epsg);
      visaResultatLager(id, L.imageOverlay(kb.url, kb.bounds, { opacity: opacitet, interactive: false }));
    };
    img.src = b.url;
  }
  function visaHojdpunkter(hp, epsg) {
    const t = tillLatLng(epsg), Z = (state.senaste && state.senaste.Z0) || 0;
    const etiketter = hp.length <= 400;
    const grp = L.featureGroup(hp.map(p => {
      const m = L.circleMarker(t([p.x, p.y]), { radius: 2.2, stroke: false, fillColor: farg('annot'), fillOpacity: 1 });
      m.bindTooltip(Platsanalys.hojdText(p.z, Z), etiketter ? { permanent: true, direction: 'right', className: 'hojd-etikett', offset: [3, 0] } : { direction: 'top' });
      return m;
    }));
    visaResultatLager('hojdpunkter', grp, () => grp.eachLayer(m => m.setStyle({ fillColor: farg('annot') })));
  }
  function visaSkyfall(sk, epsg) {
    const t = tillLatLng(epsg);
    const stil = () => ({ color: farg('skyfall'), weight: 1, fillColor: farg('skyfall'), fillOpacity: 0.35 });
    const lag = sk.lagpunkter.flatMap((l, i) => l.konturer.map(k => L.polygon(k.map(t), stil())
      .bindTooltip(`L${i + 1}: ${fmt(l.yta)} m², djup ${fmt(l.maxDjup, 2)} m, ${fmt(l.volym, 1)} m³`, { sticky: true })));
    const flo = sk.floden.map(f => L.polyline(f.pts.map(t), { color: farg('skyfall'), weight: f.ack > 4 * sk.troskel ? 2.4 : 1.5, opacity: 0.9, interactive: false }));
    const grp = L.featureGroup([...lag, ...flo]);
    visaResultatLager('skyfall', grp, () => { lag.forEach(p => p.setStyle(stil())); flo.forEach(p => p.setStyle({ color: farg('skyfall') })); });
  }
  function visaSkydd(s, epsg, bUts) {
    const t = tillLatLng(epsg);
    if (Array.isArray(s.lamningar)) {
      const ikon = L.divIcon({ className: 'lamning-ikon', iconSize: [14, 14], iconAnchor: [7, 7], html: '<span></span>' });
      const grp = L.featureGroup(s.lamningar.filter(l => l.x != null).map(l => L.marker(t([l.x, l.y]), { icon: ikon, keyboard: false })
        .bindPopup(`<strong>${esc(l.klass)}</strong>${l.namn ? '<br>' + esc(l.namn) : ''}${l.id ? '<br><small>' + esc(l.id) + '</small>' : ''}<br><a href="https://app.raa.se/open/fornsok/" target="_blank" rel="noopener">Fornsök</a>`)));
      visaResultatLager('lamningar', grp);
    } else {
      visaResultatLager('lamningar', L.tileLayer.wms(Geodata.TJANSTER.lamningarWms, { layers: Geodata.LAMNINGAR.map(l => l.lager).join(','), format: 'image/png', transparent: true, maxZoom: 19, attribution: 'Lämningar: Riksantikvarieämbetet' }));
    }
    if (Array.isArray(s.natur) && s.natur.length) {
      // ytan med en svag fyllning och gränsen streckad; gränsen slutar rakt där området är klippt (0.16.7)
      const stil = () => ({ stroke: false, fillColor: farg('natur'), fillOpacity: 0.1 });
      const kant = () => ({ color: farg('natur'), weight: 2, dashArray: '6 4', fill: false });
      // källan står i infon (0.16.4, BÖ): Naturvårdsverket eller OpenStreetMap
      const info = o => esc(`${o.typ}${o.namn ? ': ' + o.namn : ''}`)
        + `<br><small>${o.kalla === 'osm' ? 'OpenStreetMap, inte kontrollerat mot Naturvårdsregistret' : 'Naturvårdsverket'}${o.klippt ? ', klippt till utsnittet' : ''}</small>`;
      const pol = s.natur.flatMap(o => o.ringar.map(rg => L.polygon(rg.map(t), stil()).bindTooltip(info(o), { sticky: true })));
      const lin = s.natur.flatMap(o => naturKanter(o).map(l => L.polyline(l.map(t), kant()).bindTooltip(info(o), { sticky: true })));
      const grp = L.featureGroup(pol.concat(lin));
      visaResultatLager('natur', grp, () => { pol.forEach(p => p.setStyle(stil())); lin.forEach(p => p.setStyle(kant())); });
    }
    visaResultatLager('oversvamning', L.tileLayer.wms(Geodata.TJANSTER.oversvamningWms, { layers: '13', format: 'image/png', transparent: true, opacity: 0.6, maxZoom: 19, attribution: 'Översvämning: Myndigheten för civilt försvar' }));
  }

  /** Skyddade områdens gränslinjer: kanterna utan klippningen (0.16.7), eller ringarna slutna i äldre resultat. */
  function naturKanter(o) { return o.kanter || (o.ringar || []).map(r => r.concat([r[0]])); }
  /** Linjerna 100 m (heldragen) och 300 m (streckad) från vattnet med strandskydd (0.13.5). */
  function visaStrandskydd(st) {
    if (!st || (!st.zoner && !(st.linjer && st.linjer.length))) { visaResultatLager('strandskydd', null); return; }
    const t = tillLatLng(state.epsg);
    const stil = m => (m === 'vatten' ? { color: farg('strandlinje'), weight: 2.5, opacity: 0.9, fill: false } : { color: farg('strand'), weight: m === 100 ? 2 : 1.5, dashArray: m === 100 ? null : '8 6', fill: false });
    const linjer = [];
    // strandlinjen som avstånden räknas från (0.16.6, BG), så att det syns vad OpenStreetMap har för vatten
    for (const l of st.linjer || []) {
      const pts = l.pts.map(t);
      if (l.sluten) pts.push(pts[0]);
      linjer.push(Object.assign(L.polyline(pts, stil('vatten')).bindTooltip(`Strandlinje${l.namn ? ': ' + esc(l.namn) : ''}<br><small>${l.kalla === 'osm' ? 'OpenStreetMap' : 'Lantmäteriets marktäcke'}; strandskyddet räknas härifrån</small>`, { sticky: true }), { meter: 'vatten' }));
    }
    if (st.zoner) 
    [[100, st.zoner.m100], [300, st.zoner.m300]].forEach(([m, lista]) => lista.forEach(p =>
      linjer.push(Object.assign(L.polyline(p.map(t), stil(m)).bindTooltip(`${m} m från vatten med strandskydd (indikation)${st.kalla ? `<br><small>Vatten: ${esc(st.kalla)}</small>` : ''}`, { sticky: true }), { meter: m }))));
    visaResultatLager('strandskydd', L.featureGroup(linjer), () => linjer.forEach(l => l.setStyle(stil(l.meter))));
  }

  // ------------------------------------------------------------------
  // Skiss: volymer från cad-apa eller DXF
  // ------------------------------------------------------------------
  const volymLager = L.featureGroup();
  if (synlig('volymer')) volymLager.addTo(karta);
  state.volymer = [];          // sparas i projektet (0.13.0), förut i sessionStorage
  state.ledareTM = [];         // situationsplanens ledare i SWEREF 99 TM (0.16.1), sparas i projektet
  state.volymEpsg = null;      // systemet som volymernas koordinater är i
  function sparaVolymer() { state.volymEpsg = state.volymEpsg || state.epsg; planeraSpara(); }
  /**
   * Byter koordinatsystem på volymerna om utsnittets system har ändrats. Sedan 0.13.0 följer också
   * primitivens mitt och vridning och nockriktningen med (Projekt.flyttaVolym).
   */
  function volymerIZon() {
    if (state.volymEpsg && state.volymEpsg !== state.epsg && state.volymer.length) {
      const f = T.omvandlare(state.volymEpsg, state.epsg).forward;
      state.volymer = state.volymer.map(v => { const n = Projekt.flyttaVolym(v, f); if (n.golv == null) n.golv = NaN; return n; });
    }
    state.volymEpsg = state.epsg;
  }
  const TAKFORMER = { platt: 'Platt', pulpet: 'Pulpet', sadel: 'Sadel', valm: 'Valm' };
  function ritaVolymer() {
    volymerIZon();
    volymLager.clearLayers();
    const t = tillLatLng(state.epsg);
    // byggnaderna som yttre skal (0.16.0): kroppar med samma status som går in i varandra blir en kontur.
    // Status (0.14.0): befintliga tunnare, de som rivs streckade och utan fyllning.
    const per = new Map(state.volymer.map(v => [v.id, v]));
    Kropp.skal(state.volymer).forEach(sk => {
      const st = sk.status, vs = sk.kroppar.map(id => per.get(id));
      const namn = vs.map(v => esc(v.namn)).join(', '), bya = Kropp.unionArea(sk.ringar.filter(r => Kropp.area(r) > 0));
      L.polygon(sk.ringar.map(r => r.map(t)), { color: farg('annot'), weight: st === 'ny' || st === 'tillbyggnad' ? 2 : 1.2, dashArray: st === 'rivs' ? '6 4' : null,
        fillColor: farg('annot'), fillOpacity: st === 'rivs' ? 0 : st === 'befintlig' ? 0.05 : 0.12 })
        .bindTooltip(`${namn}: ${fmt(Math.abs(bya))} m²${vs.length === 1 ? `, ${TAKFORMER[vs[0].takform] || ''} tak` : ''}${st !== 'ny' ? ', ' + Kropp.STATUS[st].toLowerCase() : ''}`, { sticky: true }).addTo(volymLager);
    });
    const ul = $('volymlista');
    ul.innerHTML = '';
    // listan är extra information (0.17.6): hopfälld bakom en listikon, pelarna som en rad per pelargrupp
    const sedda = new Set();
    let rader = 0;
    state.volymer.forEach((v, i) => {
      if (sedda.has(v.id)) return;
      if (Kropp.pelare(v)) {
        const k = Volym3D.komponent(state.volymer, v.id), g = state.volymer.filter(w => Kropp.pelare(w) && k.has(w.id));
        g.forEach(w => sedda.add(w.id)); rader++;
        const li = document.createElement('li');
        li.innerHTML = `<div class="volym-huvud"><strong>${g.length > 1 ? `Pelargrupp (${g.length} pelare)` : esc(v.namn)}</strong><span>pelare</span></div><button type="button" class="lank-ta-bort">Ta bort</button>`;
        li.querySelector('.lank-ta-bort').addEventListener('click', () => { const bort = new Set(g.map(w => w.id)); state.volymer = state.volymer.filter(w => !bort.has(w.id)); sparaVolymer(); nollstallResultat(); ritaVolymer(); });
        ul.append(li);
        return;
      }
      sedda.add(v.id); rader++;
      const li = document.createElement('li');
      li.innerHTML = `<div class="volym-huvud"><strong>${esc(v.namn)}</strong><span>${fmt(Platsanalys.area(v.fotavtryck))} m²</span></div>
        <div class="volym-falt">
          <label>Golv (FG)<input type="text" inputmode="decimal" data-f="golv" value="${esc(v.golv === v.golv && v.golv != null ? String(v.golv).replace('.', ',') : '')}" placeholder="marken"></label>
          <label>Takfot, m<input type="text" inputmode="decimal" data-f="takfot" value="${esc(String(v.takfot).replace('.', ','))}"></label>
          <label>Tak<select data-f="takform">${Object.entries(TAKFORMER).map(([k, n]) => `<option value="${k}"${k === v.takform ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>Lutning, °<input type="text" inputmode="decimal" data-f="taklutning" value="${esc(v.taklutning || 0)}"></label>
        </div>
        <button type="button" class="lank-ta-bort">Ta bort</button>`;
      li.querySelectorAll('[data-f]').forEach(el => el.addEventListener('change', () => {
        const f = el.dataset.f;
        if (f === 'takform') v.takform = el.value;
        else { const x = tal(el.value); v[f] = f === 'golv' && !isFinite(x) ? NaN : (isFinite(x) ? x : v[f]); }
        sparaVolymer(); nollstallResultat(); ritaVolymer();
      }));
      li.querySelector('.lank-ta-bort').addEventListener('click', () => { state.volymer.splice(i, 1); sparaVolymer(); nollstallResultat(); ritaVolymer(); });
      ul.append(li);
    });
    $('volym-hjalp').hidden = !state.volymer.length;
    $('volymlista-ruta').hidden = !rader;
    $('volymlista-antal').textContent = `Lista över kropparna (${rader})`;
    ritaLagerlista();
    sammanfatta();
  }
  /**
   * Tar emot en skiss ({ plats, volymer }) och öppnar platsen om den inte redan är öppen. Hör skissen
   * till ett annat projekt (0.13.0) öppnas det projektet först, eller ett nytt med samma id.
   */
  async function laddaSkiss(sk, kalla) {
    if (bytetLast()) return;
    stangVyer();
    const p = sk.plats;
    if (p && p.utsnitt && p.koordinatsystem && p.koordinatsystem.plan) {
      const e = Number(p.koordinatsystem.plan.epsg), u = p.utsnitt;
      let samma = state.utsnitt && state.epsg === e && ['xmin', 'ymin', 'xmax', 'ymax'].every(k => Math.abs(state.utsnitt[k] - u[k]) < 0.5);
      const id = p.projekt && p.projekt.id;
      if (id && state.proj && id !== state.proj.d.projekt.id) {
        await sparaProjektNu();
        const post = await Projekt.dbLas(id).catch(() => null);
        if (post) oppnaPost(post);
        else oppnaProjekt(Object.assign(Projekt.nytt({ id, app: VERSION }), { val: lasVal() }));
        samma = state.utsnitt && state.epsg === e && ['xmin', 'ymin', 'xmax', 'ymax'].every(k => Math.abs(state.utsnitt[k] - u[k]) < 0.5);
      }
      if (!samma && T.ZONER.some(z => z.epsg === e)) {
        state.epsg = e; state.zonManuell = true; zonVal.value = e;
        state.utsnitt = { xmin: u.xmin, ymin: u.ymin, xmax: u.xmax, ymax: u.ymax };
        if (p.projekt && p.projekt.namn) { $('projekt').value = p.projekt.namn; $('projekt').dispatchEvent(new Event('input')); }
        if (p.nollpunkt && (Math.abs(p.nollpunkt.x - u.xmin) > 0.001 || Math.abs(p.nollpunkt.y - u.ymin) > 0.001 || p.nollpunkt.z)) {
          document.querySelector('input[name=nollpunkt][value=egen]').checked = true; $('egen-nollpunkt').hidden = false;
          $('np-x').value = p.nollpunkt.x; $('np-y').value = p.nollpunkt.y; $('np-z').value = p.nollpunkt.z || '';
        }
        satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt(); passaKartan();
      }
    }
    state.volymEpsg = state.epsg;
    // status, huvudbyggnad, källa och entré (0.14.0), dolda och flyttade mått (0.16.0), slag och takutdrag (0.16.1) följer inte med
    // cad-apa; de behålls för kroppar med samma id
    const forra = new Map(state.volymer.map(v => [v.id, v]));
    state.volymer = sk.volymer.map(v => {
      // en kropp som inte är ändrad i cad-apa behåller sina parametrar (0.16.5)
      const id = v.id || Utbyte.nyttId(), n = Volym3D.behallForm(Object.assign({}, v, { id }), forra.get(id)), f = forra.get(n.id);
      if (f) ['status', 'huvudbyggnad', 'kalla', 'matt', 'slag', 'takutdrag', 'last', 'lastForm', 'nivaHel', 'ogon'].forEach(k => { if (n[k] == null && f[k] != null) n[k] = f[k]; });
      if (f && f.entre && n.entre == null && f.fotavtryck.length === n.fotavtryck.length) n.entre = f.entre;
      return n;
    });
    sparaVolymer(); nollstallResultat(); ritaVolymer();
    if (state.proj) Projekt.logga(state.proj.d, `Skiss från ${kalla} (${sk.volymer.length} ${sk.volymer.length === 1 ? 'volym' : 'volymer'})`);
    visaSteg('skiss');
    const pa = document.querySelector('input[name=tillval][value=platsanalys]');
    $('skiss-status').textContent = `${sk.volymer.length} ${sk.volymer.length === 1 ? 'volym' : 'volymer'} från ${kalla}. ` + (pa.checked ? 'Välj Skapa för att räkna om platsanalysen med skissen.' : 'Slå på platsanalysen under 03 Analys och välj Skapa för att pröva skissen.');
    visaStatus(`Skissen från ${kalla} är inläst.`);
  }
  let dxfVantar = null;
  $('skiss-importera').addEventListener('click', () => $('skiss-fil').click());
  $('skiss-fil').addEventListener('change', async () => {
    const fil = $('skiss-fil').files[0];
    $('skiss-fil').value = '';
    if (!fil) return;
    try {
      if (/\.hojdkurvor$/i.test(fil.name)) { await oppnaProjektfil(fil); return; }
      const text = await fil.text();
      if (/^\s*\{/.test(text)) {
        const d = JSON.parse(text);
        if (d.format === Utbyte.PLATS) throw new Error('det här är en platsfil från Höjdkurvor. Den öppnas i cad-apa.');
        if (d.format === Projekt.FORMAT) { await oppnaProjektfil(fil); return; }
        laddaSkiss(Utbyte.lasSkiss(d), 'filen');
      } else {
        const fa = Platsanalys.lasDxfFotavtryck(text);
        if (!fa.length) throw new Error('hittade inga slutna polylinjer i DXF-filen.');
        dxfVantar = fa;
        $('skiss-dxf').hidden = false;
        $('skiss-status').textContent = `${fa.length} slutna polylinjer i ${fil.name}. Ange hur koordinaterna är angivna.`;
      }
    } catch (e) { $('skiss-status').textContent = 'Filen kunde inte läsas: ' + e.message; }
  });
  $('skiss-dxf-ok').addEventListener('click', () => {
    if (!dxfVantar || !state.utsnitt) { $('skiss-status').textContent = 'Välj ett område först.'; return; }
    const lokal = document.querySelector('input[name=dxf-koord]:checked').value === 'lokal';
    const np = lasNollpunkt(), n0 = np.varde || { x: state.utsnitt.xmin, y: state.utsnitt.ymin, z: 0 };
    const vrid = $('vrid').value === 'sann' ? utsnittsMitt().konvergens : $('vrid').value === 'egen' ? (tal($('vrid-grader').value) || 0) : 0;
    const volymer = dxfVantar.map((f, i) => ({
      id: 'dxf' + (i + 1), namn: f.lager && f.lager !== '0' ? `${f.lager} ${i + 1}` : `Volym ${i + 1}`,
      fotavtryck: lokal ? f.pts.map(p => Utbyte.lokalTillZon(p, n0, vrid)) : f.pts,
      golv: NaN, takfot: 6, takform: 'sadel', taklutning: 27, nockriktning: null,
    }));
    const r = state.utsnitt, utanfor = volymer.filter(v => !v.fotavtryck.some(p => p[0] > r.xmin - 500 && p[0] < r.xmax + 500 && p[1] > r.ymin - 500 && p[1] < r.ymax + 500));
    if (utanfor.length === volymer.length) { $('skiss-status').textContent = 'Fotavtrycken hamnar långt från utsnittet. Kontrollera om koordinaterna är lokala eller SWEREF.'; return; }
    dxfVantar = null; $('skiss-dxf').hidden = true;
    laddaSkiss({ plats: null, volymer }, 'DXF-filen');
  });

  // ------------------------------------------------------------------
  // Vägar (0.11.0): bilvägar och gångvägar som egna lager, vägytorna som utkast
  // ------------------------------------------------------------------
  /** Ortofotots pixlar för mätningen av vägarna: { rgba, W, H, x0, y1, s }, eller null. */
  function ortofotoPixlar(o) {
    if (!o || !o.canvas) return null;
    try {
      const d = o.canvas.getContext('2d').getImageData(0, 0, o.W, o.H);
      return { rgba: d.data, W: o.W, H: o.H, x0: o.x0, y1: o.y1, s: o.s };
    } catch (e) { console.error(e); return null; }
  }
  /** Ritar vägarna på kartan: bilvägar i lagret Vägar, gång- och cykelvägar i sitt eget, ytorna under linjerna. */
  function visaVagar(v, tt) {
    const gang = l => l.slag === 'gang';
    const vStil = l => ({ color: farg(gang(l) ? 'vag-gang' : 'vag'), weight: l.lager === 'VAG_HUVUDVAG' ? 3 : gang(l) ? 1.2 : 2, dashArray: gang(l) ? '4 3' : null, opacity: 0.85 });
    // ytorna i en klar färg som syns mot ortofotot (AJ: grått mot asfalt syntes dåligt)
    const yStil = sl => ({ color: farg(sl === 'gang' ? 'vag-yta-gang' : 'vag-yta'), weight: 1.6, fillColor: farg(sl === 'gang' ? 'vag-yta-gang' : 'vag-yta'), fillOpacity: 0.22, opacity: 0.95 });
    for (const [id, sl] of [['vagar', 'bil'], ['gangvagar', 'gang']]) {
      const linjer = v.linjer.filter(l => l.slag === sl), ytor = v.ytor ? v.ytor[sl] : [];
      if (!linjer.length && !ytor.length) { visaResultatLager(id, null); continue; }
      const yGrp = ytor.map(p => L.polygon(p.ringar.map(ring => ring.map(tt)), yStil(sl))
        .bindTooltip(sl === 'gang' ? 'Gångvägsyta, beräknad (utkast)' : 'Vägyta, beräknad ur ortofotot (utkast)', { sticky: true }));
      const lGrp = linjer.map(l => L.polyline(l.pts.map(tt), vStil(l)).bindTooltip(esc(l.namn || l.vagslag || l.typ), { sticky: true }));
      const grp = L.featureGroup(yGrp.concat(lGrp));
      visaResultatLager(id, grp, () => { yGrp.forEach(p => p.setStyle(yStil(sl))); lGrp.forEach((pl, i) => pl.setStyle(vStil(linjer[i]))); });
    }
  }
  /** Vägarnas linjer till 3D-vyn för ett slag: mittlinjerna och ytornas kanter (slutna). */
  function vagar3d(v, sl) {
    if (!v) return null;
    const ut = v.linjer.filter(l => (l.slag || Vagar.slag(l.lager)) === sl).map(l => l.pts);
    if (v.ytor) for (const p of v.ytor[sl] || []) for (const ring of p.ringar) ut.push(ring.concat([ring[0]]));
    return ut.length ? ut : null;
  }
  /** Vägarna till utskriften: bara de lager som syns. */
  function vagarTillUtskrift(v, syns) {
    if (!v) return null;
    const med = sl => syns(sl === 'gang' ? 'gangvagar' : 'vagar');
    if (!med('bil') && !med('gang')) return null;
    return {
      kallor: v.kallor, linjer: v.linjer.filter(l => med(l.slag || Vagar.slag(l.lager))),
      ytor: v.ytor ? { bil: med('bil') ? v.ytor.bil : [], gang: med('gang') ? v.ytor.gang : [] } : null,
    };
  }

  // ------------------------------------------------------------------
  // cad-apa
  // ------------------------------------------------------------------
  const CADAPA = window.TERRANG_CADAPA || KONF.cadApaUrl || 'https://cad-apa.danaid.cloud/';   // TERRANG_CADAPA: testkrok
  // Knapparna till cad-apa är dolda tills cad-apa är i beta (0.16.6, BV/AÄ). Testerna ser dem (TERRANG_CADAPA).
  if (KONF.visaCadApa || window.TERRANG_CADAPA) document.querySelectorAll('[data-cadapa]').forEach(el => { el.hidden = false; });
  function platspaket(s = state.senaste) {
    const r = state.utsnitt;
    const np = lasNollpunkt();
    const n0 = s && s.nollpunkt ? { x: s.nollpunkt.x, y: s.nollpunkt.y, z: s.Z0 || 0 } : (np.varde || { x: r.xmin, y: r.ymin, z: 0 });
    const m = utsnittsMitt();
    if (!state.projektId) state.projektId = state.proj ? state.proj.d.projekt.id : Utbyte.nyttId();
    return Utbyte.platspaket({
      projekt: $('projekt').value.trim(), kommun: kommunText(), projektId: state.projektId,
      epsg: state.epsg, systemNamn: T.zon(state.epsg).namn, utsnitt: r, nollpunkt: n0,
      vridning: $('vrid').value === 'sann' ? m.konvergens : $('vrid').value === 'egen' ? (tal($('vrid-grader').value) || 0) : 0,
      sannNord: m.konvergens,
      rutnat: s && s.rutnat, kurvor: s && s.kurvor, trad: s && s.trad, vagar: s && s.vagar,
      volymer: state.volymer, byggnader: s && s.byggnader, fastigheter: s && s.fastigheter, fastighetVarning: Fastighet.VARNING,
      ortofoto: ortofotoTillCadApa(s), fasadsol: s && s.fasadsol && !s.fasadsol.inaktuell ? s.fasadsol.paket : null, projektlank: projektlank(), kalla: `Höjdkurvor ${window.HOJDKURVOR ? window.HOJDKURVOR.version : ''}`.trim(),
    });
  }
  /**
   * Ortofotot till cad-apa: sedan 0.11.0 i full upplösning, samma bild som i zip:en (högst 8 192 pixlar
   * per sida, se Ortofoto.upplosning). 0.10.1 skalade ned till 4 096 pixlar.
   */
  function ortofotoTillCadApa(s) {
    const o = s && s.ortofoto;
    return o ? { bild: o.bild, x0: o.x0, y1: o.y1, s: o.s, W: o.W, H: o.H, ar: o.ar } : null;
  }
  /** Påminnelse om fastighetsgränser och byggnader som inte kom med, eftersom de inte var ikryssade (0.8.0). */
  function saknasTillCadApa() {
    const s = state.senaste;
    if (!s) return '';
    const saknas = [!s.fastigheter && 'Fastighetsgränser', !s.byggnader && 'Befintliga byggnader', !s.ortofoto && 'Ortofotot'].filter(Boolean);
    return saknas.length ? ` ${saknas.length > 1 ? saknas.slice(0, -1).join(', ') + ' och ' + saknas[saknas.length - 1].toLowerCase() : saknas[0]} kom inte med. Kryssa i dem och skapa underlaget igen om du vill ha med dem.` : '';
  }
  async function tillCadApa(statusEl) {
    if (!state.utsnitt) { statusEl.textContent = 'Välj ett område först.'; return; }
    const paket = platspaket();
    statusEl.textContent = state.senaste ? 'Öppnar cad-apa …' : 'Öppnar cad-apa med platsen. Terrängen följer med när du har skapat underlaget.';
    try {
      const svar = await Utbyte.skickaTillCadApa(CADAPA, paket);
      statusEl.textContent = (svar === 'mottaget' ? 'Platsen är öppnad i cad-apa.' : 'Platsen är skickad till cad-apa.') + saknasTillCadApa();
    } catch (e) { statusEl.textContent = 'cad-apa: ' + e.message; }
  }
  $('skiss-cadapa').addEventListener('click', () => tillCadApa($('skiss-status')));

  // ------------------------------------------------------------------
  // Planvyn (0.14.0): byggnadskroppar i plan mot fastighetsgränserna (js/planvy.js)
  // ------------------------------------------------------------------
  let planvy = null, planAndrad = false;
  /** Markens höjd ur det senaste underlaget, eller NaN. */
  function markhojdVid(x, y) {
    const s = state.senaste, g = s && s.epsg === state.epsg ? s.rutnat : null;
    return g ? Analys.nod(g, g.z, x, y) : NaN;
  }
  /** Kropparna från planvyn: skissen, kartan, projektet och (utan att räkna om) det sparade resultatet. */
  function skissFranPlan(vol) {
    state.volymer = vol;
    planAndrad = true;
    const s = state.senaste;
    if (s) {
      if (s.fasadsol) s.fasadsol.inaktuell = true;   // sol på fasaderna gäller den gamla skissen
      s.volymer = vol.filter(v => v.golv === v.golv && v.golv != null).map(v => Object.assign({}, v));
      if (s.byggnaderAlla) objektAndrat(); else planeraResultatSpara();
    }
    sparaVolymer(); ritaVolymer();
  }
  /** Situationsplanens val (0.17.11): { med, format, liggande, skala }. */
  function sitplanVal() {
    const v = lager.las('localStorage', SITPLAN_VAL) || {};
    return { med: v.med !== false, format: v.format === 'a4' ? 'a4' : 'a3', liggande: v.liggande !== false, skala: Number(v.skala) === 500 ? 500 : 400 };
  }
  /**
   * Det som planvyn ritar mot och som situationsplanen redovisar, ur ett underlag s (state.senaste, eller
   * kor.senaste medan det skapas): husen (också de dolda, med dolt: true), gränserna, ytorna och kartlagren.
   */
  function planUnderlag(s) {
    const hv = husval(), o = s && s.ortofoto;
    const hus = s && s.byggnaderAlla ? Objektval.tillampaHus(s.byggnaderAlla, hv, { medDolda: true }).byggnader : (s && s.byggnader) || [];
    return {
      hus: hus.map(b => ({ id: b.id, fotavtryck: b.fotavtryck, hal: b.hal || [], mark: b.mark, hojd: b.hojd, huvudbyggnad: !!b.huvud, namn: Byggnad.beteckning(b) || 'Befintlig byggnad',
        dolt: !!(b.id != null && hv[String(b.id)] && hv[String(b.id)].dolt) })),
      granser: s && s.fastigheter ? s.fastigheter.granser : [],
      ytor: s && s.fastigheter ? s.fastigheter.ytor : [],
      underlag: s ? {
        ortofoto: o && o.bild ? { url: o.bild, x0: o.x0, y1: o.y1, s: o.s, W: o.W, H: o.H } : null,
        kurvor: s.kurvor || null, trad: Objektval.tillampaTrad(s.tradAlla || [], tradval(), { medDolda: true }).trad,
        vagar: s.vagar ? { linjer: s.vagar.linjer || [], ytor: s.vagar.ytor || null, kallor: s.vagar.kallor } : null,
        skydd: s.strand || Array.isArray(s.natur) || Array.isArray(s.lamningar)
          ? { strand: s.strand && !s.strand.fel ? s.strand : null, natur: Array.isArray(s.natur) ? s.natur : null, lamningar: Array.isArray(s.lamningar) ? s.lamningar : null } : null,
      } : {},
    };
  }
  /** Ritningshuvudets fält ur projektet. */
  function planUppgifter() {
    const p = state.proj ? state.proj.d.projekt : {};
    return { fastighet: p.fastighet || $('projekt').value.trim(), uppdrag: p.uppdrag, ritadAv: p.ritadAv, ritningsnummer: p.ritningsnummer };
  }
  function satPlanUppgifter(delar) {
    if (!state.proj) return;
    Object.assign(state.proj.d.projekt, delar);
    planeraSpara(); visaSitplanVal();
  }
  /** Allt som Situationsplan.pdf och Situationsplan.dxf behöver, ur underlaget s och kropparna. markning: upplysningen (JI). */
  function sitplanData(s, volymer, markning) {
    const epsg = s.epsg, val = sitplanVal(), und = planUnderlag(s), u = und.underlag, p = state.proj ? state.proj.d.projekt : {};
    const visa = Object.assign({}, Planvy.VISA, lager.las('localStorage', PLANVISA) || {});
    const tillZon = franTM(epsg), ersatta = Kropp.ersatta(volymer);
    const centrum = p.ramCentrum ? tillZon(p.ramCentrum) : Situationsplan.mitt(volymer, s.r);
    const g = s.rutnat;
    return {
      volymer, granser: und.granser, ytor: und.ytor, visa,
      ledare: (state.ledareTM || []).map(l => ({ id: l.id, text: l.text, pts: l.pts.map(tillZon) })),
      underlag: { kurvor: u.kurvor, trad: u.trad, vagar: u.vagar, skydd: u.skydd, tradsymbol: tradsymbol(), hojd: (x, y) => (g ? Analys.nod(g, g.z, x, y) : NaN) },
      // kartdeklarationens uppgifter (0.17.6, HMK 3.4.3)
      deklaration: { laserDatum: s.laserDatum || '', fastighetDatum: s.fastighetDatum || '' },
      // modellerna ur biblioteket (0.17.7): namn, bidragsgivare och licens
      omgivningKalla: typeof Bibliotek !== 'undefined' ? Bibliotek.kallrad(volymer) || null : null,
      kallor: [visa.vagar && u.vagar ? Vagar.kallrad(u.vagar) + '.' : '',
        visa.skydd && u.skydd ? `Skydd: ${(u.skydd.natur || []).some(o => o.kalla === 'osm') ? 'Naturvårdsverket och OpenStreetMap' : 'Naturvårdsverket'}, Riksantikvarieämbetet; strandskyddet är en indikation${u.skydd.strand && u.skydd.strand.kalla ? ` (vatten: ${u.skydd.strand.kalla})` : ''}.` : '',
        visa.kurvor && u.kurvor ? 'Höjdkurvor ur Lantmäteriets markhöjdmodell.' : '',
        markning || ''].filter(Boolean).join(' ') || null,
      markning: markning || null,
      hus: und.hus.filter(b => !b.dolt && !ersatta.has(String(b.id))),
      zonNamn: T.zon(epsg).namn, centrum, format: val.format, liggande: val.liggande, skala: val.skala,
      // norrpilen visar sann nord i planens mitt (0.16.6, ägarens beslut 28 november)
      sannNord: (() => { try { const [lat, lon] = tillLatLng(epsg)(centrum); return -konvergens(epsg, lat, lon); } catch (e) { return null; } })(),
      uppgifter: Object.assign(planUppgifter(), { kommun: state.kommun ? state.kommun.namn : p.kommun, datum: idag() }),
    };
  }
  /** Projektets byggnader: de som ger en situationsplan (inte omgivningen, murar, skivor och pelare). */
  function planByggnader(vol) { return (vol || []).filter(v => !Kropp.omgivning(v) && !Kropp.ejByggnad(v)); }
  /**
   * Situationsplanen bland de andra filerna (0.17.11): PDF i skala och DXF i lokala koordinater och SWEREF. Görs när
   * det finns minst en byggnad i skissen, med måtten, golven, entréerna och ledarna som de står i Rita i plan.
   */
  async function skapaSitplan(kor) {
    const { X0, Y0, extraInfo, filer, namn, sammanExtra, senaste, varningar } = kor;
    if (!kor.val.situationsplan) return;
    const byggnader = planByggnader(senaste.volymer);
    if (!byggnader.length) return;
    await laddaPdf();
    const d = sitplanData(senaste, senaste.volymer, kor.pu && kor.puProdukter.length ? Pu.markning(kor.puProdukter) : '');
    const f = `${d.format.toUpperCase()}, 1:${d.skala}`, z = Situationsplan.ram(d).zon;
    filer[`situationsplan/${namn}_situationsplan_1-${d.skala}_${d.format.toUpperCase()}.pdf`] = Situationsplan.pdf(Object.assign({ fonter }, d));
    filer[`situationsplan/${namn}_situationsplan_lokal.dxf`] = Situationsplan.dxf(Object.assign({}, d, { dx: X0, dy: Y0 }));
    filer[`situationsplan/${namn}_situationsplan_sweref.dxf`] = Situationsplan.dxf(d);
    const utanfor = byggnader.filter(v => v.fotavtryck.some(([x, y]) => x < z.xmin || x > z.xmax || y < z.ymin || y > z.ymax));
    if (utanfor.length) varningar.push(`Situationsplanen: ${utanfor.length === 1 ? `${utanfor[0].namn || 'en byggnad'} ryms` : `${utanfor.length} byggnader ryms`} inte på ${f}. Välj en annan skala eller ett annat format under 04 Skiss, eller flytta ramen i Rita i plan.`);
    extraInfo.push('', 'SITUATIONSPLAN',
      `  situationsplan/: ${f}, med det som är ritat i Rita i plan: byggnaderna med yttermått, färdigt golv och entréer${d.granser.length ? ' och mått till tomtgräns' : ''}.`,
      ...(d.granser.length ? ['  Gränserna är Lantmäteriets och inte rättsligt säkerställda, så måtten till dem är ungefärliga.'] : ['  Fastighetsgränserna är inte med: välj Fastighetsgränser under 02 Underlag för att få mått till tomtgräns.']),
      '  Fråga kommunen vilket kartunderlag som krävs innan planen används i en ansökan om bygglov.',
      '  DXF:erna har ett lager per innehåll (SITPLAN_…). De ingår inte i den samlade DXF:en, som redan har gränserna och husen.');
    sammanExtra.push(['Situationsplan', f + (d.granser.length ? '' : ', utan fastighetsgränser')]);
  }
  if (window.TERRANG_TEST) {   // testkrok: situationsplanen av det som är ritat just nu, utan att skapa om underlaget
    window.TERRANG_TEST.situationsplan = async typ => {
      const s = state.senaste, d = sitplanData(s, state.volymer, state.puMarkning);
      if (typ === 'dxf') return Situationsplan.dxf(d);
      await laddaPdf();
      const b = new Uint8Array(Situationsplan.pdf(Object.assign({ fonter }, d)));
      let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      return btoa(t);
    };
  }
  // Valen under 04 Skiss: om planen ska med, format, skala och ritningshuvudet
  function visaSitplanVal() {
    $('g-situationsplan').hidden = !SITPLAN;
    if (!SITPLAN) return;
    const v = sitplanVal(), u = planUppgifter();
    $('sp-med').checked = v.med; $('sp-format').value = `${v.format}:${v.liggande ? 1 : 0}`; $('sp-skala').value = String(v.skala);
    $('sp-val').hidden = !v.med;
    for (const [id, f] of Object.entries(SP_FALT)) if (document.activeElement !== $(id)) $(id).value = u[f] || '';
    $('sf-situationsplan').textContent = !v.med ? 'inte med' : `${v.format.toUpperCase()} · 1:${v.skala}${planByggnader(state.volymer).length ? '' : ' · när en byggnad är ritad'}`;
  }
  /** Ett val om situationsplanen är ändrat: resten av underlaget gäller fortfarande, men planen är från förra gången. */
  function sitplanAndrad() {
    visaSitplanVal();
    if (state.senaste && planByggnader(state.volymer).length) {
      $('skapa').classList.remove('gjord');
      visaStatus('Situationsplanens val är ändrade. Välj Uppdatera för att göra om planen.');
    }
  }
  ['sp-med', 'sp-format', 'sp-skala'].forEach(id => $(id).addEventListener('change', () => {
    const [format, l] = $('sp-format').value.split(':');
    lager.spara('localStorage', SITPLAN_VAL, { med: $('sp-med').checked, format, liggande: l === '1', skala: Number($('sp-skala').value) });
    sitplanAndrad(); sammanfatta();
  }));
  for (const [id, f] of Object.entries(SP_FALT)) $(id).addEventListener('change', () => { satPlanUppgifter({ [f]: $(id).value.trim() }); sitplanAndrad(); });
  /**
   * Sidan bakom en öppen planvy eller 3D-vy går inte att nå (0.16.3, D6): förut kom man med Tab till Skapa och
   * till en andra 3D-vy bakom den öppna. Planvyn kan öppnas ovanpå 3D-vyn, och då är 3D-vyn bakgrund.
   */
  function satVyBakgrund() {
    const plan = !!planvy, tre = !$('vy3d').hidden;
    document.querySelector('.toppmeny').inert = plan || tre;
    document.querySelector('.layout').inert = plan || tre;
    $('vy3d').inert = plan && tre;
  }
  /** Stänger planvyn och 3D-vyn. Båda håller en egen kopia av kropparna, och nästa ändring där skulle skriva
   * tillbaka den över en ny skiss eller in i ett annat projekt (0.16.3, C7). */
  function stangVyer() {
    if (planvy) planvy.stang();
    if (!$('vy3d').hidden) stang3d();
  }
  function oppnaPlanvy() {
    if (planvy) return;
    if (!state.utsnitt) { visaStatus('Rita ett utsnitt under 01 Plats först.'); return; }
    volymerIZon();
    const s = state.senaste && state.senaste.epsg === state.epsg ? state.senaste : null;
    // också de dolda husen (dolt: true), som planvyn visar utgråade med Se dolda (0.16.6, BP)
    const { hus, granser, ytor, underlag } = planUnderlag(s);
    const saknas = [!granser.length && 'fastighetsgränser', !hus.length && 'byggnader'].filter(Boolean);
    planAndrad = false;
    const tillZon = franTM(state.epsg), franZon = tillTM(state.epsg);
    document.body.classList.add('planvy-oppen');
    planvy = Planvy.oppna($('planvy'), {
      volymer: state.volymer, granser, redovisning: SITPLAN,
      ytor, hus,
      husAndrat: s && s.byggnaderAlla ? husIPlan : null,
      utsnitt: state.utsnitt, zonNamn: T.zon(state.epsg).namn, sannNord: -utsnittsMitt().konvergens,
      markhojd: markhojdVid, nyttId: () => Utbyte.nyttId(), andrad: skissFranPlan,
      // Ersätt i planvyn ger samma förenklade kropp som i 3D-vyn (0.17.6, HX)
      kroppAvHus: h => { const b = ((s && (s.byggnaderAlla || s.byggnader)) || []).find(x => x.id != null && String(x.id) === String(h.id)) || h; try { return kroppAvHus(b); } catch (err) { console.error(err); return null; } },
      ram: sitplanVal(),
      // ramen flyttad av användaren (0.16.4, DF), i projektet i SWEREF 99 TM
      ramCentrum: state.proj && state.proj.d.projekt.ramCentrum ? tillZon(state.proj.d.projekt.ramCentrum) : null,
      ramCentrumAndrad: c => { if (!state.proj) return; state.proj.d.projekt.ramCentrum = c ? franZon(c) : null; planeraSpara(); },
      uppgifter: planUppgifter, satUppgifter: satPlanUppgifter,
      underlag,
      visa: lager.las('localStorage', PLANVISA) || null,
      visaAndrad: v => lager.spara('localStorage', PLANVISA, v),
      ledare: (state.ledareTM || []).map(l => ({ id: l.id, text: l.text, pts: l.pts.map(tillZon) })),
      ledareAndrad: l => { state.ledareTM = l.map(x => ({ id: x.id, text: x.text, pts: x.pts.map(franZon) })); planeraSpara(); },
      tradAndrat: s ? tradIPlan : null,
      fastighetVid: (x, y) => {
        if (s && s.fastigheter) return Fastighet.vid(s.fastigheter, x, y);
        const [lat, lon] = tillLatLng(state.epsg)([x, y]);
        return fastigheterVid(x, y, state.epsg, lat, lon);
      },
      // 3D-vyn från planvyn: Stäng i 3D-vyn går tillbaka till planvyn (0.17.0)
      till3d: s && s.rutnat ? () => { tillbakaTillPlan = true; $('visa-3d').click(); } : null,
      saknas: saknas.length ? `Underlaget saknar ${saknas.join(' och ')}. Välj ${saknas.length > 1 ? 'dem' : 'det'} under 02 Underlag och välj Skapa för att rita mot ${saknas.length > 1 ? 'dem' : 'det'}.` : null,
      stangd: () => {
        document.body.classList.remove('planvy-oppen');
        planvy = null;
        satVyBakgrund();
        if (planAndrad && state.senaste) {
          $('skapa').classList.remove('gjord');
          visaStatus('Skissen är ändrad i planvyn. Välj Uppdatera för att räkna om analyserna och filerna med den' + (SITPLAN ? ', också situationsplanen.' : '.'));
        }
        visaSitplanVal();
        if (window.TERRANG_TEST) window.TERRANG_TEST.planvy = null;
        const k = $('skiss-plan'); if (k && $('vy3d').hidden) k.focus();
      },
    });
    if (window.TERRANG_TEST) window.TERRANG_TEST.planvy = planvy;
    satVyBakgrund();
  }
  $('skiss-plan').addEventListener('click', oppnaPlanvy);
  $('till-cadapa').addEventListener('click', () => tillCadApa($('status-text')));
  $('spara-platsfil').addEventListener('click', async () => {
    if (!state.utsnitt) return;
    const namn = `${($('namn').value.trim() || 'plats')}.hkplats.json`;
    const mal = await valjFil(namn, 'application/json', 'Platsfil för cad-apa');
    if (mal === AVBRUTET) return;
    await skrivFil(mal, new Blob([JSON.stringify(platspaket())], { type: 'application/json' }), namn);
  });
  Utbyte.lyssnaPaCadApa(CADAPA, data => laddaSkiss(Utbyte.lasSkiss(data), 'cad-apa'));

  // ------------------------------------------------------------------
  // Projektlänk: utsnitt och val i adressen (#p=...), utan inloggning
  // ------------------------------------------------------------------
  function projektlank() {
    if (!state.utsnitt) return null;
    const r = state.utsnitt, np = lasNollpunkt(), t = tillval(), k = kapitel(), f = formatVal();
    const p = {
      v: 1, e: state.epsg, r: [r.xmin, r.ymin, r.xmax, r.ymax], n: $('projekt').value.trim() || undefined,
      np: np.varde ? [np.varde.x, np.varde.y, np.varde.z] : undefined,
      vr: $('vrid').value !== 'ingen' ? [$('vrid').value, $('vrid-grader').value] : undefined,
      t: Object.keys(t).filter(x => t[x]), k: Object.keys(k).filter(x => k[x]), f: Object.keys(f).filter(x => f[x]),
      i: $('intervall').value, m: $('mesh').value, u: utjamning(), hp: $('hojdpunkt-steg').value,
      s: state.sektioner.length ? state.sektioner.map(x => [x.namn, ...x.a.map(c => +c.toFixed(6)), ...x.b.map(c => +c.toFixed(6)), x.vand ? 1 : 0, sektionsDjup(x)]) : undefined,
      h: state.horPunkt ? state.horPunkt.map(c => +c.toFixed(6)) : undefined,
    };
    return location.origin + location.pathname + '#p=' + b64url.koda(JSON.stringify(p));
  }
  function lasProjektlank() {
    const m = location.hash.match(/(?:^#|&)p=([^&]+)/);
    if (!m) return false;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignoreras */ }
    let p;
    try { p = JSON.parse(b64url.avkoda(m[1])); } catch (e) { visaStatus('Projektlänken gick inte att läsa.', true); return false; }
    const arTal = v => typeof v === 'number' && isFinite(v);
    if (!p || p.v !== 1 || !Array.isArray(p.r) || p.r.length < 4 || !p.r.slice(0, 4).every(arTal) || !(p.r[2] > p.r[0] && p.r[3] > p.r[1]) || (p.r[2] - p.r[0]) * (p.r[3] - p.r[1]) > MAX_AREA || Math.max(p.r[2] - p.r[0], p.r[3] - p.r[1]) > 10000 || !T.ZONER.some(z => z.epsg === p.e)) return false;
    const satt = (namn, lista) => { if (Array.isArray(lista)) document.querySelectorAll(`input[name=${namn}]`).forEach(c => { if (!c.disabled) c.checked = lista.includes(c.value); }); };
    satt('tillval', p.t); satt('kapitel', p.k); satt('format', p.f);
    if (p.i) $('intervall').value = p.i;
    if (p.m) $('mesh').value = p.m;
    if (p.hp) $('hojdpunkt-steg').value = p.hp;
    if (p.u != null) { const rr = [...document.querySelectorAll('input[name=utjamning]')].find(c => c.value === String(p.u)); if (rr) rr.checked = true; }
    if (p.n) { $('projekt').value = p.n; $('projekt').dispatchEvent(new Event('input')); }
    if (Array.isArray(p.np) && p.np.length >= 2) {
      document.querySelector('input[name=nollpunkt][value=egen]').checked = true; $('egen-nollpunkt').hidden = false;
      [$('np-x').value, $('np-y').value, $('np-z').value] = p.np.map(String);
    }
    if (Array.isArray(p.vr)) { $('vrid').value = p.vr[0]; $('vrid-grader').value = p.vr[1] || ''; $('vrid-egen-rad').hidden = p.vr[0] !== 'egen'; }
    if (Array.isArray(p.s)) {
      state.sektioner = p.s.filter(x => Array.isArray(x) && [1, 2, 3, 4].every(i => typeof x[i] === 'number' && isFinite(x[i])))
        .map(x => Object.assign({ id: Utbyte.nyttId(), namn: String(x[0] == null ? '' : x[0]).slice(0, 40), a: [x[1], x[2]], b: [x[3], x[4]], vand: !!x[5] }, arTal(x[6]) ? { djup: Sektionsvy.rundaDjup(x[6]) } : {}));
      sparaSektioner(); ritaSektioner();
    }
    if (Array.isArray(p.h) && p.h.length === 2 && p.h.every(arTal)) state.horPunkt = p.h;
    state.epsg = p.e; state.zonManuell = true; zonVal.value = p.e;
    state.utsnitt = { xmin: p.r[0], ymin: p.r[1], xmax: p.r[2], ymax: p.r[3] };
    satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt();
    karta.whenReady(() => setTimeout(passaKartan, 50));
    sparaInst();
    visaStatus('Området och valen kommer från projektlänken. Fyll i inloggningen och välj Skapa.');
    return true;
  }
  $('kopiera-projektlank').addEventListener('click', async () => {
    const l = projektlank();
    if (!l) return;
    const ok = await kopieraText(l);
    $('projektlank-status').textContent = ok ? 'Länken är kopierad. Den innehåller område och val, men ingen inloggning.' : 'Kopiera länken: ' + l;
  });

  // ------------------------------------------------------------------
  // Projektet (0.13.0): det man har matat in och valt sparas i webbläsaren medan man arbetar
  // (Projekt.db…, IndexedDB) och kan sparas som projektfil (<namn>.hojdkurvor). Se docs/PROJEKTFIL.md.
  // Geometrin ligger i SWEREF 99 TM i projektet; utsnittet, mitten och nollpunkten i arbetszonen.
  // ------------------------------------------------------------------
  const FLIK = Utbyte.nyttId();
  const KANAL = typeof BroadcastChannel === 'function' ? new BroadcastChannel('hojdkurvor-projekt') : null;
  const tillTM = epsg => (epsg === 3006 ? (p => p.slice()) : T.omvandlare(epsg, 3006).forward);
  const franTM = epsg => (epsg === 3006 ? (p => p.slice()) : T.omvandlare(3006, epsg).forward);
  const runda3 = p => [Projekt.runda(p[0]), Projekt.runda(p[1])];
  const talEllerNull = v => { const x = tal(v); return isFinite(x) ? x : null; };
  /** Nytt tillstånd för projektet d. */
  function nyttProjektlage(d, o = {}) {
    return {
      d, iDb: !!o.iDb, laser: false, timer: 0, senastInnehall: o.senastInnehall || null,
      filInnehall: o.filInnehall || null, sparadFil: o.sparadFil || null, bilagor: o.bilagor || {},
      kandaHus: new Set(Object.keys(d.inmatning.rattelser.tak || {}).concat(Object.keys(d.inmatning.rattelser.hus || {}))),
      annanFlik: false,
    };
  }

  /** Valen som de står i panelen. */
  function lasVal() {
    const lista = o => Object.keys(o).filter(x => o[x]);
    return {
      tillval: lista(tillval()), kapitel: lista(kapitel()), format: lista(formatVal()),
      intervall: $('intervall').value, mesh: $('mesh').value, hojdpunktSteg: $('hojdpunkt-steg').value,
      utjamning: utjamning(), ritprogram: state.ritprogram || null,
      analys: {
        skuggdatum: [...document.querySelectorAll('input[name=skuggdatum]:checked')].map(c => c.value),
        skuggtider: $('skuggtider').value, ogonhojd: $('ogonhojd').value, horisontTom: $('hor-tomt').checked,
        fasadsolPeriod: $('fasadsol-period').value, fasadsolTid: $('fasadsol-tid').value,
        solHojder: $('sol-hojder').value, tradsymbol: $('tradsymbol').value,
      },
      utskrift: lager.las('localStorage', 'terrang-utskrift') || {},
      dolda3d: lager.las('sessionStorage', 'terrang-3d-dolda') || [],
    };
  }
  /** Ställer in panelen efter sparade val. Bara det som finns i v ändras. */
  function tillampaVal(v) {
    if (!v) return;
    const satt = (namn, lista) => {
      if (!Array.isArray(lista)) return;
      document.querySelectorAll(`input[name=${namn}]`).forEach(c => {
        const ska = lista.includes(c.value);
        if (!c.disabled && c.checked !== ska) { c.checked = ska; c.dispatchEvent(new Event('change', { bubbles: true })); }
      });
    };
    satt('tillval', v.tillval); satt('kapitel', v.kapitel); satt('format', v.format);
    if (v.intervall) $('intervall').value = v.intervall;
    if (v.mesh) $('mesh').value = v.mesh;
    if (v.hojdpunktSteg) $('hojdpunkt-steg').value = v.hojdpunktSteg;
    if (v.utjamning != null) { const r = [...document.querySelectorAll('input[name=utjamning]')].find(c => c.value === String(v.utjamning)); if (r) r.checked = true; }
    // ett ritprogram som den här versionen inte känner till (en fil från en nyare version) räknas som inget val
    if (v.ritprogram !== undefined) { state.ritprogram = harRitprogram(v.ritprogram) ? v.ritprogram : null; visaRitprogram(); }
    const a = v.analys;
    if (a) {
      if (Array.isArray(a.skuggdatum)) document.querySelectorAll('input[name=skuggdatum]').forEach(c => { c.checked = a.skuggdatum.includes(c.value); });
      if (a.skuggtider != null) $('skuggtider').value = a.skuggtider;
      if (a.ogonhojd != null) $('ogonhojd').value = a.ogonhojd;
      if (a.horisontTom != null) $('hor-tomt').checked = !!a.horisontTom;
      satValj('fasadsol-period', a.fasadsolPeriod); satValj('fasadsol-tid', a.fasadsolTid);
      if (a.solHojder != null) $('sol-hojder').value = String(a.solHojder).slice(0, 80);
      satValj('tradsymbol', a.tradsymbol);
      sparaExtra();
    }
    if (v.utskrift && Object.keys(v.utskrift).length) {
      ['pr-format', 'pr-orient', 'pr-bg'].forEach(id => { if (v.utskrift[id]) $(id).value = v.utskrift[id]; });
      ['pr-siffror', 'pr-rutnat', 'pr-noll'].forEach(id => { if (id in v.utskrift) $(id).checked = !!v.utskrift[id]; });
      sparaPr();
    }
    if (Array.isArray(v.dolda3d)) lager.spara('sessionStorage', 'terrang-3d-dolda', v.dolda3d);
    sparaInst();
  }
  /** Platsen: utsnitt, mitt och nollpunkt i arbetszonen, horisontens punkt i SWEREF 99 TM. */
  function lasPlats() {
    const r = state.utsnitt, egen = nollpunktsVal() === 'egen';
    return {
      crs: 'EPSG:3006', zon: state.epsg, zonManuell: !!state.zonManuell,
      utsnitt: r ? { xmin: r.xmin, ymin: r.ymin, xmax: r.xmax, ymax: r.ymax } : null,
      mitt: state.mitt ? state.mitt.slice() : null, radie: Number($('radie').value) || null,
      nollpunkt: egen ? { typ: 'egen', x: talEllerNull($('np-x').value), y: talEllerNull($('np-y').value), z: talEllerNull($('np-z').value) } : { typ: 'auto' },
      vridning: { typ: $('vrid').value, grader: talEllerNull($('vrid-grader').value) || 0 },
      horisontpunkt: state.horPunkt ? runda3(franLatLng(3006)(state.horPunkt)) : null,
      fastighetspunkt: state.fastighetPunkt ? runda3(state.fastighetPunkt) : null,
      last: !!state.last,
    };
  }
  /** Rättelserna som hör till projektet: hus och tak som projektet känner till, träd inom utsnittet. */
  function samlaRattelser() {
    const tv = takval(), hv = husval(), ut = { tak: {}, trad: {}, hus: {} };
    for (const id of state.proj.kandaHus) {
      if (tv[id]) ut.tak[id] = tv[id];
      if (hv[id]) ut.hus[id] = hv[id];
    }
    const r = state.utsnitt, M = 20;
    if (r) ut.trad = Projekt.flyttaTradval(tradval(), tillTM(state.epsg), (x, y) => x >= r.xmin - M && x <= r.xmax + M && y >= r.ymin - M && y <= r.ymax + M);
    else ut.trad = Object.assign({}, (state.proj.d.inmatning.rattelser || {}).trad);
    return ut;
  }
  function lasInmatning(g) {
    volymerIZon();
    const f = tillTM(state.epsg), ll = franLatLng(3006), gi = g.inmatning;
    const forslag = gi.forslag && gi.forslag.length ? gi.forslag : [{ id: Utbyte.nyttId(), namn: 'Basfall', aktivt: true }];
    const aktivt = (forslag.find(x => x.aktivt) || forslag[0]).id;
    state.volymer.forEach(v => { if (!v.id) v.id = Utbyte.nyttId(); });
    state.sektioner.forEach(s => { if (!s.id) s.id = Utbyte.nyttId(); });
    return {
      forslag,
      volymer: state.volymer.map(v => Object.assign(Projekt.flyttaVolym(v, f), { forslag: v.forslag || aktivt })),
      sektioner: state.sektioner.map(s => ({ id: s.id, namn: s.namn, a: runda3(ll(s.a)), b: runda3(ll(s.b)), vand: !!s.vand, djup: sektionsDjup(s) })),
      rattelser: samlaRattelser(),
      ledare: (state.ledareTM || []).map(l => ({ id: l.id, text: l.text, pts: l.pts.map(runda3) })),
      omgivning: { lage: state.omgivning.lage, val: Object.assign({}, state.omgivning.val) },
    };
  }
  /** Projektet som det ser ut nu, med okända fält ur det som lästes in. */
  function byggProjekt() {
    const g = state.proj.d;
    const ny = {
      format: Projekt.FORMAT, version: Projekt.VERSION, app: VERSION, skapad: g.skapad, sparad: g.sparad || null,
      projekt: {
        id: g.projekt.id, namn: $('projekt').value.trim(), kommun: state.kommun ? state.kommun.namn : (g.projekt.kommun || ''),
        fastighet: g.projekt.fastighet || '', uppdrag: g.projekt.uppdrag || '', anteckning: $('anteckning').value,
        ritadAv: g.projekt.ritadAv || '', ritningsnummer: g.projekt.ritningsnummer || '',
        ramCentrum: g.projekt.ramCentrum || null,
      },
      plats: lasPlats(), val: lasVal(), inmatning: lasInmatning(g), underlag: g.underlag, historik: g.historik,
    };
    return Projekt.bevara(g, ny);
  }

  /** Planerar att spara projektet i webbläsaren en halv sekund efter den senaste ändringen. */
  function planeraSpara() {
    if (!state.projektKlar || !state.proj || state.proj.laser) return;
    clearTimeout(state.proj.timer);
    state.proj.timer = setTimeout(() => { sparaProjektNu().catch(e => console.error(e)); }, 500);
  }
  const arTomt = d => !d.plats.utsnitt && !d.inmatning.volymer.length && !d.inmatning.sektioner.length && !d.plats.horisontpunkt;
  /** Sparar projektet i webbläsaren nu, om något har ändrats (eller tvinga). */
  async function sparaProjektNu(tvinga) {
    const pr = state.proj;
    if (!state.projektKlar || !pr || pr.laser) return;
    clearTimeout(pr.timer);
    const d = byggProjekt(), inn = Projekt.innehall(d);
    if (!tvinga && inn === pr.senastInnehall) { pr.d = d; visaProjektStatus(); return; }
    if (arTomt(d) && !pr.iDb) { pr.d = d; visaProjektStatus(); return; }
    if (pr.annanFlik) { visaProjektStatus(); return; }
    const forra = pr.d.plats.utsnitt;
    if (pr.senastInnehall && d.plats.utsnitt && forra && Projekt.stabil(forra) !== Projekt.stabil(d.plats.utsnitt)) Projekt.logga(d, 'Utsnittet ändrat');
    pr.d = d; pr.senastInnehall = inn;
    const post = {
      id: d.projekt.id, namn: d.projekt.namn, kommun: d.projekt.kommun, andrad: Date.now(), sparadFil: pr.sparadFil,
      filInnehall: pr.filInnehall, forhand: forhandsbild(), antal: Projekt.sammanfatta(d), data: d, bilagor: pr.bilagor,
    };
    post.storlek = Projekt.storlek(post);
    try {
      await Projekt.dbSpara(post);
      pr.iDb = true;
      lager.spara('sessionStorage', 'terrang-projekt-aktivt', d.projekt.id);
      if (!state.persistBegard && navigator.storage && navigator.storage.persist) { state.persistBegard = true; navigator.storage.persist().catch(() => {}); }
      if (KANAL) KANAL.postMessage({ id: d.projekt.id, flik: FLIK });
      $('projekt-lagringsfel').hidden = true;
    } catch (e) {
      console.error(e);
      pr.senastInnehall = null;
      $('projekt-lagringsfel').hidden = false;
      $('projekt-lagringsfel').textContent = 'Projektet kunde inte sparas i webbläsaren: ' + e.message + ' Spara en projektfil så att inget går förlorat.';
    }
    visaProjektStatus();
    ritaProjektlista();
  }
  /** En liten bild av utsnittet med volymer och sektioner (SVG), för listan Senaste projekt. */
  function forhandsbild() {
    const r = state.utsnitt;
    if (!r) return '';
    const b = r.xmax - r.xmin, h = r.ymax - r.ymin, k = 44 / Math.max(b, h), m = 2;
    const X = x => (m + (x - r.xmin) * k).toFixed(1), Y = y => (m + (r.ymax - y) * k).toFixed(1);
    const f = franLatLng(state.epsg);
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(b * k + 2 * m).toFixed(1)} ${(h * k + 2 * m).toFixed(1)}" width="48" height="48" aria-hidden="true">`;
    svg += `<rect class="fh-ram" x="${m}" y="${m}" width="${(b * k).toFixed(1)}" height="${(h * k).toFixed(1)}"/>`;
    for (const v of state.volymer) svg += `<polygon class="fh-volym" points="${v.fotavtryck.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}"/>`;
    for (const s of state.sektioner) { const a = f(s.a), c = f(s.b); svg += `<line class="fh-sektion" x1="${X(a[0])}" y1="${Y(a[1])}" x2="${X(c[0])}" y2="${Y(c[1])}"/>`; }
    return svg + '</svg>';
  }

  /**
   * Medan underlaget skapas (0.13.3) går det inte att byta projekt. Annars skrivs källorna och husen
   * in i det nya projektet, och projektfilen i zip:en blir det nya projektets.
   */
  function lasProjektbyte(pa) {
    state.skapar = pa;
    ['projekt-nytt', 'projekt-oppna', 'projekt-las-igen', 'skiss-importera'].forEach(id => { $(id).disabled = pa; });
    document.querySelectorAll('#projekt-lista .projekt-post:not(.aktivt)').forEach(b => { b.disabled = pa; });
    // Panelen och ramen ligger stilla medan underlaget skapas (0.16.3, C1 och C2): stegen läser panelen under
    // körningen, och en ändring där tog bort lager som redan var ritade eller släppte Skapa-knappen.
    $('panel-rulla').inert = pa;
    document.body.classList.toggle('skapar', pa);
    if (pa) {
      if (ritar) satRitlage(false);
      if (punktlage) satPunktlage(false);
      if (sektionRitar) satSektionslage(false);
      if (horValjer) satHorisontlage(false);
    }
    if (horMarkor && horMarkor.dragging) { if (pa) horMarkor.dragging.disable(); else horMarkor.dragging.enable(); }
    if (state.utsnitt) ritaUtsnittsGrafik();
  }
  /** Sant, med ett besked, om ett projektbyte försöks medan underlaget skapas (fil som släpps på kartan, skiss från cad-apa). */
  function bytetLast() {
    if (!state.skapar) return false;
    const besked = 'Vänta tills underlaget är skapat. Det går inte att byta projekt eller läsa in en skiss under tiden.';
    visaProjektbesked(besked);
    visaStatus(besked, true);   // också på statusraden, så att det syns var man än är i panelen (AZ)
    return true;
  }
  /** Ett besked på projektets statusrad som står kvar några sekunder, också om projektet sparas under tiden. */
  function visaProjektbesked(besked) {
    visaProjektbesked.text = besked;
    $('projekt-status').textContent = besked;
    clearTimeout(visaProjektbesked.timer);
    visaProjektbesked.timer = setTimeout(() => { visaProjektbesked.text = ''; visaProjektStatus(); }, 6000);
  }

  /** Öppnar projektet d: panelen, utsnittet och inmatningen byts mot projektets. */
  function oppnaProjekt(d, o = {}) {
    const forra = state.proj;
    try { oppnaProjektInre(d, o); } catch (e) {
      // Öppnandet avbröts (0.16.3). Panelen visar då delar av båda projekten, och nästa autospar skulle skriva
      // det förra projektets innehåll under det nya projektets id. Gå tillbaka till det som var öppet.
      if (forra) {
        try { oppnaProjektInre(forra.d, { iDb: forra.iDb, senastInnehall: forra.senastInnehall, filInnehall: forra.filInnehall, sparadFil: forra.sparadFil, bilagor: forra.bilagor }); }
        catch (e2) { console.error(e2); state.proj = forra; }
      } else state.proj = null;
      throw e;
    }
  }
  function oppnaProjektInre(d, o = {}) {
    if (state.proj) clearTimeout(state.proj.timer);
    stangVyer();
    if (sektionRitar) satSektionslage(false);
    if (horValjer) satHorisontlage(false);
    if (ritar) satRitlage(false);
    if (punktlage) satPunktlage(false);
    state.proj = nyttProjektlage(d, o);
    state.proj.laser = true;
    try {
      nollstallResultat({ behall: true });
      state.projektId = d.projekt.id;
      tillampaVal(d.val);
      namnAndrat = false;
      $('projekt').value = d.projekt.namn || '';
      $('anteckning').value = d.projekt.anteckning || '';
      $('namn').value = slug($('projekt').value) || 'terrang';
      const pl = d.plats;
      if (pl.zon && T.ZONER.some(z => z.epsg === pl.zon)) { state.epsg = pl.zon; zonVal.value = pl.zon; state.zonManuell = !!pl.zonManuell; }
      const np = pl.nollpunkt || { typ: 'auto' }, egen = np.typ === 'egen';
      document.querySelector(`input[name=nollpunkt][value=${egen ? 'egen' : 'horn'}]`).checked = true;
      $('egen-nollpunkt').hidden = !egen;
      const sTal = v => (v == null ? '' : String(v));
      $('np-x').value = egen ? sTal(np.x) : ''; $('np-y').value = egen ? sTal(np.y) : ''; $('np-z').value = egen && np.z ? sTal(np.z) : '';
      const vr = pl.vridning || {};
      if (['ingen', 'sann', 'egen'].includes(vr.typ)) $('vrid').value = vr.typ;
      $('vrid-grader').value = vr.typ === 'egen' && vr.grader ? String(vr.grader).replace('.', ',') : '';
      $('vrid-egen-rad').hidden = $('vrid').value !== 'egen';
      if (pl.radie) $('radie').value = pl.radie;
      // inmatningen, i arbetszonen
      const f = franTM(state.epsg), ll = tillLatLng(3006), im = d.inmatning;
      state.volymer = im.volymer.map(v => { const n = Projekt.flyttaVolym(v, f); if (n.golv == null) n.golv = NaN; return n; });
      state.volymEpsg = state.epsg;
      // valet av omgivning (0.17.7)
      state.omgivning = im.omgivning ? { lage: im.omgivning.lage === 'anvandarskapad' ? 'anvandarskapad' : 'standard', val: Object.assign({}, im.omgivning.val) } : { lage: 'standard', val: {} };
      $('omgivning-lage').value = state.omgivning.lage;
      state.sektioner = im.sektioner.filter(s => s.a && s.b).map(s => Object.assign({ id: s.id || Utbyte.nyttId(), namn: s.namn, a: ll(s.a), b: ll(s.b), vand: !!s.vand }, typeof s.djup === 'number' ? { djup: s.djup } : {}));
      state.horPunkt = pl.horisontpunkt ? ll(pl.horisontpunkt) : null;
      state.fastighetPunkt = pl.fastighetspunkt ? pl.fastighetspunkt.slice() : null;
      state.ledareTM = (im.ledare || []).map(l => ({ id: l.id, text: l.text, pts: l.pts.map(q => q.slice()) }));
      // rättelserna gäller samma hus och träd i alla projekt, så de förs in bland de globala
      const rt = im.rattelser || {};
      const tak = takval(), hus = husval(), trad = tradval();
      Object.assign(tak, rt.tak || {}); Object.assign(hus, rt.hus || {}); Projekt.slaIhopTradval(trad, Projekt.flyttaTradval(rt.trad || {}, f));
      lager.spara('localStorage', TAKVAL, tak); lager.spara('localStorage', HUSVAL, hus); lager.spara('localStorage', TRADVAL, trad);
      if (pl.utsnitt) {
        state.utsnitt = Object.assign({}, pl.utsnitt);
        satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt();
        karta.whenReady(() => setTimeout(passaKartan, 50));
      } else if (state.utsnitt) rensaUtsnitt();
      state.mitt = Array.isArray(pl.mitt) && pl.utsnitt ? pl.mitt.slice() : null;
      satLas(pl.last === true && !!pl.utsnitt);
      ritaVolymer(); ritaSektioner(); ritaHorPunkt();
      sammanfatta();
    } finally { state.proj.laser = false; }
    lager.spara('sessionStorage', 'terrang-projekt-aktivt', d.projekt.id);
    // det som byggs nu är projektet som det öppnades
    const nu = byggProjekt();
    state.proj.d = nu;
    const inn = Projekt.innehall(nu);
    if (o.franFil) state.proj.filInnehall = inn;
    if (o.franDb) state.proj.senastInnehall = inn;
    visaProjektStatus(); flaggaUtanfor(); ritaProjektlista();
  }
  /** Öppnar en post ur webbläsaren. */
  function oppnaPost(post) {
    const d = Projekt.las(post.data);
    oppnaProjekt(d, { iDb: true, franDb: true, filInnehall: post.filInnehall, sparadFil: post.sparadFil, bilagor: post.bilagor || {} });
    lasInResultat(d.projekt.id);   // det senaste resultatet, om det finns sparat (0.13.6)
    // filInnehall i posten jämförs mot det som byggs nu; samma innehåll = inga osparade ändringar
  }
  async function oppnaFranDb(id) {
    if (bytetLast()) return;
    await sparaProjektNu();
    const post = await Projekt.dbLas(id);
    if (!post) { visaStatus('Projektet finns inte längre i webbläsaren.', true); ritaProjektlista(); return; }
    oppnaPost(post);
    visaSteg('plats');
    visaStatus(`Projektet ${post.namn || 'utan namn'} är öppnat.`);
  }
  async function nyttProjekt() {
    if (bytetLast()) return;
    await sparaProjektNu();
    const d = Projekt.nytt({ app: VERSION });
    d.val = lasVal();
    oppnaProjekt(d);
    lager.ta('sessionStorage', 'terrang-projekt-aktivt');
    visaSteg('plats');
    visaStatus('Nytt projekt. Rita ett område, eller öppna ett sparat projekt.');
  }

  /** Projektfilen som Blob eller Uint8Array. Sätter tiden då den sparades. */
  async function projektfilData(typ) {
    await sparaProjektNu();
    const d = byggProjekt();
    d.sparad = new Date().toISOString();
    return Projekt.packa(d, state.proj.bilagor, JSZip, typ);
  }
  async function sparaProjektfil() {
    const namn = `${slug($('projekt').value) || 'projekt'}${Projekt.ANDELSE}`;
    const mal = await valjFil(namn, 'application/zip', 'Projektfil för Höjdkurvor');
    if (mal === AVBRUTET) return;
    try {
      Projekt.logga(state.proj.d, 'Projektfilen sparad');
      const blob = await projektfilData('blob');
      await skrivFil(mal, blob, namn);
      state.proj.d.sparad = new Date().toISOString();
      state.proj.filInnehall = Projekt.innehall(state.proj.d);
      state.proj.sparadFil = Date.now();
      await sparaProjektNu(true);
      $('projekt-status').textContent = `Projektfilen ${namn} är sparad.`;
    } catch (e) { console.error(e); visaStatus('Projektfilen kunde inte sparas: ' + e.message, true); }
  }
  /** Öppnar en projektfil (.hojdkurvor eller .json). Finns projektet redan i webbläsaren med annat innehåll: fråga. */
  async function oppnaProjektfil(fil) {
    if (bytetLast()) return;
    try {
      const { data, bilagor } = await Projekt.lasFil(await fil.arrayBuffer(), JSZip);
      await sparaProjektNu();
      let d = data;
      const fore = await Projekt.dbLas(d.projekt.id).catch(() => null);
      if (fore && Projekt.innehall(Projekt.las(fore.data)) !== Projekt.innehall(d)) {
        const svar = await fragaOenighet(d, fore);
        if (!svar) return;
        if (svar === 'webblasare') { oppnaPost(fore); visaStatus(`Webbläsarens version av ${fore.namn || 'projektet'} är öppnad. Filen är inte inläst.`); return; }
        if (svar === 'kopia') d = Projekt.somKopia(d);
      }
      Projekt.logga(d, `Öppnat från ${fil.name}`);
      oppnaProjekt(d, { franFil: d.projekt.id === data.projekt.id, sparadFil: d.sparad ? Date.parse(d.sparad) : null, bilagor });
      await sparaProjektNu(true);
      visaSteg('plats');
      visaStatus(`Projektet ${d.projekt.namn || 'utan namn'} är öppnat från ${fil.name}.` + (state.utsnitt ? ' Välj Skapa för att hämta underlaget.' : ''));
    } catch (e) {
      console.error(e);
      visaStatus(e instanceof Projekt.NyareVersion ? e.message : 'Projektfilen kunde inte öppnas: ' + e.message, true);
    }
  }
  /** Frågar vilken version som gäller när filen och webbläsaren är oense. 'fil', 'webblasare', 'kopia' eller null. */
  function fragaOenighet(d, fore) {
    const dlg = $('projektdialog');
    const tid = ms => { if (!ms) return 'okänt när'; const t = new Date(ms); return `${datumKort(ms).replace(/ \d{4}$/, '')} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
    $('pd-text').textContent = `Projektet ${d.projekt.namn || 'utan namn'} finns redan i webbläsaren, med annat innehåll än i filen.`;
    $('pd-fil').textContent = `Öppna filens version (sparad ${d.sparad ? tid(Date.parse(d.sparad)) : 'okänt när'})`;
    $('pd-webb').textContent = `Behåll webbläsarens (ändrad ${tid(fore.andrad)})`;
    return new Promise(ok => {
      const klar = v => { dlg.close(); ['pd-fil', 'pd-webb', 'pd-kopia', 'pd-avbryt', 'pd-stang'].forEach(id => { $(id).onclick = null; }); ok(v); };
      $('pd-fil').onclick = () => klar('fil'); $('pd-webb').onclick = () => klar('webblasare');
      $('pd-kopia').onclick = () => klar('kopia'); $('pd-avbryt').onclick = () => klar(null); $('pd-stang').onclick = () => klar(null);
      dlg.oncancel = () => klar(null);
      dlg.showModal();
    });
  }

  /** Visar om projektet är sparat i en fil och om något är ändrat sedan dess. */
  function visaProjektStatus() {
    const pr = state.proj;
    if (!pr) return;
    const d = pr.d, tomt = arTomt(d), knapp = $('projekt-spara');
    const osparad = !tomt && pr.filInnehall !== Projekt.innehall(d);
    knapp.classList.toggle('osparad', osparad);
    knapp.title = osparad ? 'Osparade ändringar sedan senaste projektfil' : '';
    const namn = d.projekt.namn || 'Projekt utan namn';
    let text;
    if (tomt && !pr.iDb) text = 'Nytt projekt. Det sparas i webbläsaren så snart du har ritat ett område.';
    else if (!pr.filInnehall) text = `${namn}. Sparas i webbläsaren medan du arbetar. Ingen projektfil är sparad.`;
    else if (osparad) text = `${namn}. Ändrat sedan projektfilen sparades${pr.sparadFil ? ' ' + datumKort(pr.sparadFil) : ''}. Allt finns kvar i webbläsaren.`;
    else text = `${namn}. Samma som projektfilen${pr.sparadFil ? ' från ' + datumKort(pr.sparadFil) : ''}.`;
    if (pr.annanFlik === 'borttaget') text = 'Projektet är borttaget i en annan flik. Ändringar här sparas inte, om du inte väljer att behålla det.';
    else if (pr.annanFlik) text = 'Projektet har ändrats i en annan flik. Ändringar här sparas inte förrän du väljer.';
    $('projekt-status').textContent = visaProjektbesked.text || text;
    $('projekt-annan-flik').hidden = !pr.annanFlik;
    $('projekt-las-igen').hidden = pr.annanFlik === 'borttaget';
  }
  /** Säger till om volymer eller sektioner hamnat utanför utsnittet. De ligger kvar i projektet. */
  function flaggaUtanfor() {
    const el = $('projekt-utanfor');
    if (!el || !state.proj) return;
    const f = franLatLng(state.epsg);
    volymerIZon();
    const u = Projekt.utanfor(state.volymer, state.sektioner.map(s => [f(s.a), f(s.b)]), state.utsnitt);
    el.textContent = state.utsnitt ? Projekt.utanforText(u) : '';
    el.hidden = !el.textContent;
  }
  /** Listan Senaste projekt under 01 Plats. */
  let listaTimer = 0;
  function ritaProjektlista() {
    clearTimeout(listaTimer);
    listaTimer = setTimeout(async () => {
      let alla = [];
      try { alla = await Projekt.dbAlla(); } catch (e) { $('projekt-senaste').hidden = true; return; }
      const ul = $('projekt-lista'), aktivt = state.proj && state.proj.d.projekt.id;
      ul.innerHTML = '';
      const visa = alla.slice(0, 8);
      visa.forEach(p => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'projekt-post' + (p.id === aktivt ? ' aktivt' : '');
        const tid = new Date(p.andrad);
        b.innerHTML = `<span class="fh">${p.forhand || ''}</span><span class="pp-text"><strong>${esc(p.namn || 'Utan namn')}</strong>` +
          `<small>${p.kommun ? esc(p.kommun) + ' · ' : ''}${datumKort(p.andrad)} ${String(tid.getHours()).padStart(2, '0')}:${String(tid.getMinutes()).padStart(2, '0')}</small>` +
          `<small>${esc(Projekt.sammanfattningText(p.antal || {}))}${p.id === aktivt ? ' · öppet' : ''}</small></span>`;
        if (p.id === aktivt) b.setAttribute('aria-current', 'true');
        b.addEventListener('click', () => { if (p.id !== aktivt) oppnaFranDb(p.id); });
        if (state.skapar && p.id !== aktivt) b.disabled = true;
        li.append(b); ul.append(li);
      });
      $('projekt-senaste').hidden = !alla.length;
      $('projekt-senaste-antal').textContent = alla.length > visa.length ? ` (${visa.length} av ${alla.length}, alla under 02 Underlag › Sparat i webbläsaren)` : ` (${alla.length})`;
      if ($('g-sparat').open) visaSparadeProjekt(alla);
    }, 50);
  }
  /** Projekten under Sparat i webbläsaren, med storlek och Ta bort. */
  async function visaSparadeProjekt(alla) {
    if (!alla) { try { alla = await Projekt.dbAlla(); } catch (e) { alla = []; } }
    let res = [];
    try { res = await Resultat.alla(); } catch (e) { /* ignoreras */ }
    const ul = $('lagring-projekt');
    ul.innerHTML = '';
    alla.forEach(p => {
      const li = document.createElement('li');
      const rs = res.find(m => m.id === p.id);
      const rsText = rs ? `<br><small>senaste underlaget ${storlekText((rs.storlek || 0) + (rs.zip ? rs.zipStorlek || 0 : 0))}${rs.zip ? '' : ', utan zip-filen'}</small>` : '';
      li.innerHTML = `<span>Projekt ${esc(p.namn || 'utan namn')}, ${storlekText(p.storlek || 0)}<br><small>ändrat ${datumKort(p.andrad)}${p.sparadFil ? ', projektfil ' + datumKort(p.sparadFil) : ', ingen projektfil'}</small>${rsText}</span>`;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lank-ta-bort'; b.textContent = 'Ta bort';
      b.setAttribute('aria-label', `Ta bort projektet ${p.namn || 'utan namn'}`);
      b.addEventListener('click', async () => {
        const oppet = state.proj && p.id === state.proj.d.projekt.id;
        if (oppet && bytetLast()) return;
        if (!window.confirm(`Ta bort projektet ${p.namn || 'utan namn'} ur webbläsaren?` + (oppet ? ' Det är öppet, så ett nytt, tomt projekt öppnas.' : '') + ' En sparad projektfil påverkas inte.')) return;
        await Projekt.dbTaBort(p.id);
        try { await Resultat.taBort(p.id); } catch (e) { /* ignoreras */ }
        // en annan flik med projektet öppet ska inte spara tillbaka det (0.16.3, A6)
        if (KANAL) KANAL.postMessage({ id: p.id, flik: FLIK, borttaget: true });
        if (oppet) { state.proj.iDb = false; state.proj.senastInnehall = Projekt.innehall(state.proj.d); await nyttProjekt(); }
        ritaProjektlista(); visaSparadeProjekt();
      });
      li.append(b); ul.append(li);
    });
    $('lagring-projekt-rubrik').hidden = !alla.length;
  }
  /** Efter Skapa: husen i utsnittet hör till projektet (för rättelserna) och källorna noteras. */
  function projektEfterSkapa(s, val) {
    if (!state.proj) return;
    for (const b of s.byggnaderAlla || []) if (b && b.id != null) state.proj.kandaHus.add(String(b.id));
    const dag = new Date().toISOString().slice(0, 10);
    const prod = [['Markhöjdmodell Nedladdning', true], ['Laserdata Nedladdning, skog', val.laser || val.trad || val.hom || val.byggnadshojd],
      ['Ortofoto Nedladdning', val.ortofoto], ['Byggnad Nedladdning, vektor', val.byggnader], ['Fastighetsindelning Nedladdning, vektor', val.fastigheter],
      ['Marktäcke Nedladdning, vektor', val.marktacke], ['NVDB (Trafikverket)', val.vagar && s.vagar && s.vagar.kallor && s.vagar.kallor.nvdb], ['OpenStreetMap (Overpass)', val.vagar && !(s.vagar && s.vagar.kallor && !s.vagar.kallor.osm)],
      ['Naturvårdsverket, Riksantikvarieämbetet och MCF', val.skydd]];
    const d = state.proj.d;
    d.underlag = Object.assign({}, d.underlag, { senastSkapat: new Date().toISOString(), kallor: prod.filter(p => p[1]).map(p => ({ produkt: p[0], hamtad: dag })) });
    Projekt.logga(d, 'Underlaget skapat');
    planeraSpara();
  }

  // --- knappar, fil och dra-och-släpp
  $('projekt-nytt').addEventListener('click', nyttProjekt);
  $('projekt-spara').addEventListener('click', sparaProjektfil);
  $('projekt-oppna').addEventListener('click', () => $('projekt-fil').click());
  $('projekt-fil').addEventListener('change', () => {
    const fil = $('projekt-fil').files[0];
    $('projekt-fil').value = '';
    if (fil) oppnaProjektfil(fil);
  });
  $('projekt-las-igen').addEventListener('click', () => { if (state.proj) { state.proj.annanFlik = false; oppnaFranDb(state.proj.d.projekt.id); } });
  $('projekt-behall').addEventListener('click', () => { if (state.proj) { state.proj.annanFlik = false; sparaProjektNu(true); } });
  const kartYta = karta.getContainer();
  const harFil = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  kartYta.addEventListener('dragover', e => { if (!harFil(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; document.body.classList.add('slapp-fil'); });
  kartYta.addEventListener('dragleave', () => document.body.classList.remove('slapp-fil'));
  kartYta.addEventListener('drop', e => {
    if (!harFil(e)) return;
    e.preventDefault();
    document.body.classList.remove('slapp-fil');
    const fil = e.dataTransfer.files[0];
    if (!fil) return;
    if (/\.(hojdkurvor|json|zip)$/i.test(fil.name)) oppnaProjektfil(fil);
    else visaStatus(`${fil.name} är ingen projektfil. Dra en fil som slutar på ${Projekt.ANDELSE} till kartan.`, true);
  });
  // ändringar i panelen sparas (det mesta går också via lager.spara)
  document.addEventListener('change', planeraSpara, true);
  $('projekt').addEventListener('input', planeraSpara);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sparaProjektNu().catch(() => {}); });
  if (KANAL) KANAL.onmessage = e => {
    const m = e.data || {};
    if (!state.proj || m.flik === FLIK) return;
    if (m.id === state.proj.d.projekt.id) {
      state.proj.annanFlik = m.borttaget ? 'borttaget' : true;
      if (m.borttaget) state.proj.iDb = false;
      visaProjektStatus();
    }
    ritaProjektlista();
  };

  /**
   * Vid start: projektet som var öppet i fliken (efter omladdning), annars det som låg i
   * sessionStorage och localStorage före 0.13.0, annars ett nytt. En projektlänk ger ett nytt projekt.
   */
  async function startaProjekt(franLank) {
    let d = null;
    try {
      if (!franLank) {
        const aktivt = lager.las('sessionStorage', 'terrang-projekt-aktivt');
        const post = aktivt ? await Projekt.dbLas(aktivt) : null;
        if (post) { oppnaPost(post); state.projektKlar = true; visaProjektStatus(); return; }
        d = flyttaGamlaData();
      }
    } catch (e) { console.error(e); }
    if (!state.proj) state.proj = nyttProjektlage(Object.assign(Projekt.nytt({ app: VERSION }), { val: lasVal() }));
    if (d) { state.proj = nyttProjektlage(d); }
    if (franLank) Projekt.logga(state.proj.d, 'Öppnat från en projektlänk');
    state.projektId = state.proj.d.projekt.id;
    state.projektKlar = true;
    state.proj.d = byggProjekt();
    if (d || franLank) await sparaProjektNu(true);
    visaProjektStatus(); flaggaUtanfor(); ritaProjektlista();
  }
  /** Det som sparades före 0.13.0 förs in i ett projekt, en gång. Returnerar projektet eller null. */
  function flyttaGamlaData() {
    const vol = lager.las('sessionStorage', 'terrang-volymer'), sek = lager.las('sessionStorage', 'terrang-sektioner');
    const hp = lager.las('sessionStorage', 'terrang-horpunkt'), pid = lager.las('sessionStorage', 'terrang-projektid');
    const uts = lager.las('localStorage', 'terrang-projekt-flyttat') ? null : lager.las('localStorage', 'terrang-utsnitt');
    ['terrang-volymer', 'terrang-sektioner', 'terrang-horpunkt', 'terrang-projektid'].forEach(k => { try { sessionStorage.removeItem(k); } catch (e) { /* ignoreras */ } });
    try { localStorage.setItem('terrang-projekt-flyttat', 'true'); } catch (e) { /* ignoreras */ }
    const harVol = vol && Array.isArray(vol.volymer) && vol.volymer.length, harSek = Array.isArray(sek) && sek.length;
    const harUts = uts && uts.r && T.ZONER.some(z => z.epsg === uts.epsg);
    if (!harVol && !harSek && !hp && !harUts) return null;
    const d = Projekt.nytt({ id: typeof pid === 'string' ? pid : undefined, app: VERSION });
    d.val = lasVal();
    state.proj = nyttProjektlage(d);
    if (harUts && !state.utsnitt) {
      state.epsg = uts.epsg; zonVal.value = uts.epsg; state.zonManuell = true;
      state.utsnitt = { xmin: uts.r.xmin, ymin: uts.r.ymin, xmax: uts.r.xmax, ymax: uts.r.ymax };
      if (uts.projekt) { $('projekt').value = uts.projekt; $('namn').value = slug(uts.projekt) || 'terrang'; }
      satGeoFranUtsnitt(); uppdateraKommun(); visaUtsnitt();
      karta.whenReady(() => setTimeout(passaKartan, 50));
    }
    if (harVol) {
      state.volymer = vol.volymer.map(v => Object.assign({}, v, { golv: v.golv == null ? NaN : v.golv }));
      state.volymEpsg = vol.epsg || state.epsg;
    }
    if (harSek) state.sektioner = sek.filter(s => s && s.a && s.b).map(s => Object.assign({ id: Utbyte.nyttId() }, s));
    if (hp) state.horPunkt = hp;
    ritaVolymer(); ritaSektioner(); ritaHorPunkt();
    Projekt.logga(d, 'Fört över från en tidigare version av Höjdkurvor');
    visaStatus('Det du hade sparat i webbläsaren är nu ett projekt. Det sparas medan du arbetar, och du kan spara det som projektfil under 01 Plats.');
    return d;
  }

  // ------------------------------------------------------------------
  // Felrapport
  // ------------------------------------------------------------------
  const felLogg = [];
  window.addEventListener('error', e => { felLogg.push(String(e.message || e.error).slice(0, 200)); if (felLogg.length > 5) felLogg.shift(); });
  window.addEventListener('unhandledrejection', e => { felLogg.push(String((e.reason && e.reason.message) || e.reason).slice(0, 200)); if (felLogg.length > 5) felLogg.shift(); });
  $('felrapport').addEventListener('click', () => {
    const rader = [
      'Beskriv vad du gjorde och vad som hände:', '', '', '',
      '--- Teknisk information (ta bort det du inte vill skicka) ---',
      `Version: ${window.HOJDKURVOR ? window.HOJDKURVOR.version : '?'}`,
      `Webbläsare: ${navigator.userAgent}`,
      `Skärm: ${window.innerWidth} × ${window.innerHeight}, tema ${Tema.aktuellt}`,
      `Projekt: ${projektlank() || 'inget område valt'}`,
      `Meddelande: ${$('status-text').textContent.slice(0, 400)}`,
      ...(felLogg.length ? ['Fel:', ...felLogg] : []),
    ];
    const kropp = rader.join('\n').slice(0, 1800);
    location.href = `mailto:kontakt@agrellarkitektur.se?subject=${encodeURIComponent('Felrapport Höjdkurvor')}&body=${encodeURIComponent(kropp)}`;
  });

  // ------------------------------------------------------------------
  // Mobilflödet
  // ------------------------------------------------------------------
  const mobilMQ = window.matchMedia('(max-width: 760px) and (pointer: coarse)');
  const mobilVald = () => mobilMQ.matches && !lager.las('localStorage', 'terrang-hela-verktyget');
  function satMobil(pa) {
    document.body.classList.toggle('mobilflode', pa);
    ['mobil-sok', 'mobil-blad'].forEach(id => { $(id).hidden = !pa; });
    $('mobil-ram').hidden = !pa || !!state.utsnitt;
    document.querySelector('.mobilvy-rad').hidden = pa || !mobilMQ.matches;
    // vägen tillbaka syns också på kartan och i menyn (0.16.4, DT): länken längst ner i panelen var svår att hitta
    $('mobilvy-flyt').hidden = pa || !mobilMQ.matches;
    document.querySelectorAll('[data-mobilvy]').forEach(b => { b.hidden = pa || !mobilMQ.matches; });
    setTimeout(() => { karta.invalidateSize(); placeraRam(); }, 50);
    uppdateraMobil();
  }
  function uppdateraMobil() {
    if (!document.body.classList.contains('mobilflode')) return;
    const r = state.utsnitt;
    $('mobil-markera').hidden = !!r; $('mobil-resultat').hidden = !r; $('mobil-ram').hidden = !!r;
    if (!r) { placeraRam(); return; }
    $('mobil-storlek').textContent = `${fmt(r.xmax - r.xmin)} × ${fmt(r.ymax - r.ymin)} m`;
    $('mobil-kommun').textContent = state.kommun ? `${state.kommun.namn} kommun` : '';
    $('mobil-system').textContent = `HÖRN I ${T.zon(state.epsg).namn.toUpperCase()}`;
    $('mobil-koord').innerHTML = [['Väst', r.xmin], ['Öst', r.xmax], ['Syd', r.ymin], ['Nord', r.ymax]].map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('');
  }
  /**
   * Ramens format (BS, 0.16.2): ett förhållande mellan sidorna ('1:1', '3:2', '2:3', '2:1') eller 'fri' med
   * bredd och höjd i bildpunkter. Ramen står mitt mellan sökrutan och bladet, och hörnen går att dra
   * (symmetriskt kring mitten), vilket gör formatet fritt. Valet sparas i webbläsaren.
   */
  const mobilFormat = Object.assign({ format: '1:1', b: 240, h: 160, andel: 1, oppen: false }, lager.las('localStorage', 'terrang-mobil-format') || {});
  if (!(mobilFormat.andel > 0.2 && mobilFormat.andel <= 1)) mobilFormat.andel = 1;
  /** Ytan som ramen får använda, i bildpunkter relativt kartytan. */
  function ramYta() {
    const k = $('mobil-ram').parentElement.getBoundingClientRect(), sok = $('mobil-sok').getBoundingClientRect(), blad = $('mobil-blad').getBoundingClientRect();
    const top = (sok.height ? sok.bottom - k.top : 0) + 34, bot = (blad.height ? blad.top - k.top : k.height) - 14;
    return { x0: 20, x1: k.width - 20, y0: top, y1: Math.max(top + 80, bot) };
  }
  const kvotFor = f => { const [p, q] = f.split(':').map(Number); return p / q || 1; };
  /** Största ramen för ett låst format. */
  const maxFor = (y, kvot) => { const b = Math.min((y.x1 - y.x0) * 0.9, (y.y1 - y.y0) * 0.92 * kvot); return [b, b / kvot]; };
  function placeraRam() {
    const ram = $('mobil-ram');
    // formatväljaren går att fälla ihop (0.16.4, DT); knappen visar valt format
    $('mobil-format').hidden = !mobilFormat.oppen;
    $('mobil-format-knapp').setAttribute('aria-expanded', String(!!mobilFormat.oppen));
    $('mobil-format-namn').textContent = mobilFormat.format === 'fri' ? 'FRITT' : mobilFormat.format;
    if (ram.hidden) return;
    const y = ramYta(), bMax = y.x1 - y.x0, hMax = y.y1 - y.y0;
    let b, h;
    if (mobilFormat.format === 'fri') {
      b = Math.min(Math.max(mobilFormat.b, 60), bMax); h = Math.min(Math.max(mobilFormat.h, 60), hMax);
    } else {
      // ett låst format behåller sina proportioner; hörnen ändrar bara storleken (0.16.4, DT)
      const [mb, mh] = maxFor(y, kvotFor(mobilFormat.format));
      b = mb * mobilFormat.andel; h = mh * mobilFormat.andel;
    }
    const cx = (y.x0 + y.x1) / 2, cy = (y.y0 + y.y1) / 2;
    Object.assign(ram.style, { left: `${cx - b / 2}px`, top: `${cy - h / 2}px`, width: `${b}px`, height: `${h}px`, right: 'auto', bottom: 'auto' });
    $('mobil-format').querySelectorAll('button').forEach(k => k.setAttribute('aria-checked', String(k.dataset.format === mobilFormat.format)));
    mobilMatt();
  }
  function sparaMobilFormat() { lager.spara('localStorage', 'terrang-mobil-format', mobilFormat); }
  $('mobil-format-knapp').addEventListener('click', () => { mobilFormat.oppen = !mobilFormat.oppen; sparaMobilFormat(); placeraRam(); });
  $('mobil-format').addEventListener('click', e => {
    const k = e.target.closest('button[data-format]');
    if (!k) return;
    if (k.dataset.format === 'fri' && mobilFormat.format !== 'fri') {
      const r = $('mobil-ram').getBoundingClientRect();
      if (r.width) { mobilFormat.b = r.width; mobilFormat.h = r.height; }
    }
    if (k.dataset.format !== 'fri') mobilFormat.andel = 1;
    mobilFormat.format = k.dataset.format; mobilFormat.oppen = false; sparaMobilFormat(); placeraRam();
  });
  // Fler än ett finger på skärmen (nypa för att zooma): ett hörn som dras släpps och ramen blir som förut, så att
  // formatet inte ändras av misstag (0.16.4, DT).
  let flerFingrar = false, hornAvbryt = null;
  document.addEventListener('touchstart', e => { if (e.touches.length > 1) { flerFingrar = true; if (hornAvbryt) hornAvbryt(); } }, { passive: true });
  document.addEventListener('touchend', e => { if (!e.touches.length) flerFingrar = false; }, { passive: true });
  // Dra i ett hörn: ramen ändras lika mycket åt båda håll, så att mitten ligger still. Fritt format ändrar bredd
  // och höjd var för sig; ett låst format ändrar bara storleken.
  $('mobil-ram').querySelectorAll('.hörn').forEach(h => {
    h.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (flerFingrar || !e.isPrimary) return;
      try { h.setPointerCapture(e.pointerId); } catch (_) { /* pekaren kan sakna fångst */ }
      const r = $('mobil-ram').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const fore = Object.assign({}, mobilFormat);
      const flytta = ev => {
        if (flerFingrar) return;
        const dx = 2 * Math.abs(ev.clientX - cx), dy = 2 * Math.abs(ev.clientY - cy);
        if (mobilFormat.format === 'fri') { mobilFormat.b = dx; mobilFormat.h = dy; }
        else {
          const kvot = kvotFor(mobilFormat.format), [mb] = maxFor(ramYta(), kvot);
          mobilFormat.andel = Math.min(1, Math.max(0.25, Math.max(dx, dy * kvot) / mb));
        }
        placeraRam();
      };
      const slut = () => { h.removeEventListener('pointermove', flytta); hornAvbryt = null; if (!flerFingrar) sparaMobilFormat(); };
      hornAvbryt = () => { h.removeEventListener('pointermove', flytta); Object.assign(mobilFormat, fore); placeraRam(); hornAvbryt = null; };
      h.addEventListener('pointermove', flytta);
      h.addEventListener('pointerup', slut, { once: true });
      h.addEventListener('pointercancel', slut, { once: true });
    });
  });
  window.addEventListener('resize', () => { if (document.body.classList.contains('mobilflode') && !state.utsnitt) placeraRam(); });
  /** Ramens storlek i meter, visas ovanför ramen. */
  function mobilMatt() {
    const ram = $('mobil-ram').getBoundingClientRect(), k = karta.getContainer().getBoundingClientRect();
    if (!ram.width) return;
    const a = karta.containerPointToLatLng([ram.left - k.left, ram.bottom - k.top]), b = karta.containerPointToLatLng([ram.right - k.left, ram.top - k.top]);
    const w = karta.distance(a, [a.lat, b.lng]), h = karta.distance(a, [b.lat, a.lng]);
    $('mobil-matt').textContent = `ca ${fmt(Math.round(w / 10) * 10)} × ${fmt(Math.round(h / 10) * 10)} m`;
  }
  karta.on('move zoom', () => { if (document.body.classList.contains('mobilflode') && !state.utsnitt) mobilMatt(); });
  // kartans läge i mobilvyn sparas, så att man kommer tillbaka dit efter en omladdning (0.16.4, DT)
  karta.on('moveend', () => {
    if (!document.body.classList.contains('mobilflode') || state.utsnitt) return;
    const c = karta.getCenter();
    lager.spara('localStorage', 'terrang-mobil-vy', { lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6), z: karta.getZoom() });
  });
  $('mobil-markera-knapp').addEventListener('click', () => {
    const ram = $('mobil-ram').getBoundingClientRect(), k = karta.getContainer().getBoundingClientRect();
    const sv = karta.containerPointToLatLng([ram.left - k.left, ram.bottom - k.top]), no = karta.containerPointToLatLng([ram.right - k.left, ram.top - k.top]);
    const yta = karta.distance(sv, [sv.lat, no.lng]) * karta.distance(sv, [no.lat, sv.lng]);
    if (yta > MAX_AREA) { $('mobil-markera').querySelector('p').textContent = `Ramen täcker ${fmt(yta / 1e6, 1)} km². Zooma in, högst ${fmt(MAX_AREA / 1e6)} km² går.`; return; }
    nyttOmrade([sv.lat, sv.lng], [no.lat, no.lng]);
    uppdateraMobil();
  });
  $('mobil-om').addEventListener('click', () => { rensaUtsnitt(); uppdateraMobil(); });
  [$('mobil-hela'), $('mobil-hela-2')].forEach(b => b.addEventListener('click', () => { lager.spara('localStorage', 'terrang-hela-verktyget', true); satMobil(false); }));
  const tillMobilvy = () => { lager.ta('localStorage', 'terrang-hela-verktyget'); satMobil(true); window.scrollTo(0, 0); };
  $('till-mobilvy').addEventListener('click', tillMobilvy);
  $('mobilvy-flyt').addEventListener('click', tillMobilvy);
  document.querySelectorAll('[data-mobilvy]').forEach(b => b.addEventListener('click', tillMobilvy));
  $('mobil-kopiera').addEventListener('click', async () => {
    const ok = state.utsnitt && await kopieraText(koordinatText());
    $('mobil-hjalp').textContent = ok ? 'Koordinaterna är kopierade. Klistra in dem på datorn under Område, eller på sidan Beställ.' : 'Kunde inte kopiera.';
  });
  $('mobil-dela').addEventListener('click', async () => {
    const l = projektlank();
    if (!l) return;
    const data = { title: `Höjdkurvor${$('projekt').value.trim() ? ' – ' + $('projekt').value.trim() : ''}`, text: 'Område att skapa underlag för:', url: l };
    try {
      if (navigator.share) { await navigator.share(data); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const ok = await kopieraText(l);
    $('mobil-hjalp').textContent = ok ? 'Länken är kopierad. Skicka den till dig själv och öppna den på datorn.' : 'Kopiera länken: ' + l;
  });
  $('mobil-sok').addEventListener('submit', async e => {
    e.preventDefault();
    const q = $('mobil-sok-text').value.trim(), lista = $('mobil-sokresultat');
    if (!q) return;
    lista.hidden = false; lista.innerHTML = '<li><button type="button" disabled>Söker …</button></li>';
    try {
      const svar = await (await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=se&limit=5&accept-language=sv&q=' + encodeURIComponent(q))).json();
      lista.innerHTML = svar.length ? '' : '<li><button type="button" disabled>Inga träffar.</button></li>';
      svar.forEach(t => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button'; b.textContent = t.display_name;
        b.addEventListener('click', () => { karta.setView([+t.lat, +t.lon], 17); lista.hidden = true; $('mobil-sok-text').blur(); });
        li.append(b); lista.append(li);
      });
    } catch (err) { lista.innerHTML = '<li><button type="button" disabled>Sökningen fungerade inte just nu.</button></li>'; }
  });
  mobilMQ.addEventListener && mobilMQ.addEventListener('change', () => satMobil(mobilVald()));

  // ------------------------------------------------------------------
  // 3D-förhandsvisning (three.js laddas först när den öppnas)
  // ------------------------------------------------------------------
  let vy3d = null;
  let utanfor3d = [];   // kropparna som 3D-vyn inte fick (de som rivs); de står kvar när 3D-vyn ändrar skissen
  const HJALP3D = $('vy3d-hjalp').innerHTML;
  /** Sparade val i 3D-vyn: en färg (#rrggbb) ur localStorage, annars förvalet. */
  const sparadFarg = (nyckel, forval) => { const c = lager.las('localStorage', nyckel); return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : forval; };
  // En vy i taget (0.16.3, C17): två klick innan den första vyn är klar gav två vyer, och den första ritade
  // vidare utan att synas och behöll sina lyssnare.
  let oppnar3d = false;
  $('visa-3d').addEventListener('click', async () => {
    if (oppnar3d) return;
    oppnar3d = true;
    try { await visa3d(); } finally { oppnar3d = false; }
  });
  async function visa3d() {
    const s = state.senaste;
    if (!s || !s.rutnat) return;
    $('vy3d').hidden = false;
    document.body.classList.add('vy3d-oppen');
    satVyBakgrund();
    try {
      await Promise.all([!window.Trad3D && 'js/trad3d.js', 'js/bild3d.js', !window.Volym3D && 'js/volym3d.js'].filter(Boolean).map(laddaSkript));
      await laddaSkript('js/vy3d.js');
      varnaGamlaFiler('vy3d.js', Vy3D.version);
      if (vy3d) vy3d.stang();
      stoppaUppspelning();
      let sol = null;
      try { const m = utsnittsMitt(); sol = { lat: m.lat, lon: m.lon, konvergens: m.konvergens, tid: soltid3d() }; } catch (e) { console.error(e); }
      // alla träd och hus, de dolda markerade, så att de kan visas igen (0.11.0)
      // egna träd från planvyn kommer med också när laserdatan inte gav några träd (0.16.7, EZ)
      trad3d = s.trad || s.tradAlla ? Objektval.tillampaTrad(s.tradAlla || s.trad, tradval(), { medDolda: true }).trad : [];
      // hus som är ritade som byggnadskroppar (0.14.0) visas som kroppar, och kroppar som rivs inte alls
      const ers = Kropp.ersatta(state.volymer), utanErsatta = l => l && l.filter(b => !ers.has(String(b.id)));
      const husAlla = utanErsatta(s.byggnaderAlla || s.byggnader);
      const takm = takmodeller3d(husAlla);
      // hus utan höjd i laserdatan (0.17.5): valbara i 3D-vyn, så att de kan ersättas med en kropp
      const fotHus = (utanErsatta(s.byggnader) || []).filter(b => b.hojd == null && b.fotavtryck && b.fotavtryck.length >= 3).map((b, i) => {
        const id = 'fot-' + (b.id || i);
        hus3d.set(id, b);
        return { id, fotavtryck: b.fotavtryck };
      });
      const vol3d = Kropp.forAnalys(s.volymer);
      const i3d = new Set(vol3d.map(v => v.id));
      utanfor3d = state.volymer.filter(v => !i3d.has(v.id));
      vy3d = await Vy3D.visa($('vy3d-yta'), { rutnat: s.rutnat, utsnitt: s.r, trad: trad3d.length ? trad3d : null, volymer: vol3d, befintliga: husAlla ? Byggnad.somVolymer(husAlla) : null,
        doldaHus: doldaHus3d(),
        // ytmodellen med husen kvar (0.17.5.1): handtagen fäster mot laserdatan (L), också för ersatta hus
        yta: s.yta && s.yta.ndsm && s.yta.dtm ? (() => { const y = s.yta, z = new Float32Array(y.W * y.H); for (let c = 0; c < z.length; c++) z[c] = y.dtm[c] + y.ndsm[c]; return { W: y.W, H: y.H, s: y.s, x0: y.x0, y1: y.y1, dsm: z }; })() : null,
        fotavtryck: s.byggnader ? utanErsatta(s.byggnader).filter(b => b.hojd == null).map(b => b.fotavtryck) : null, fotavtryckHus: fotHus,
        kurvor: s.kurvor, fastigheter: s.fastigheter ? s.fastigheter.granser.map(g => g.pts) : null, vagar: vagar3d(s.vagar, 'bil'), gangvagar: vagar3d(s.vagar, 'gang'),
        kurva: kurvfarg3d(), fastighet: farg('fastighet'), vag: farg('vag'), vagGang: farg('vag-gang'), byggnad: farg('byggnad'),
        befintlig: sparadFarg('terrang-3d-husfarg', '#b9b3aa'), skissfarg: sparadFarg('terrang-3d-skissfarg', farg('annot')),
        konturfarg: sparadFarg('terrang-3d-konturfarg', '#000000'), gransfarg: sparadFarg('terrang-3d-gransfarg', farg('fastighet')),
        takmodeller: takm,
        fasadsol: s.fasadsol && !s.fasadsol.inaktuell ? s.fasadsol : null,
        tradniva: ['detaljerad', 'realistisk'].includes(lager.las('localStorage', 'terrang-3d-trad')) ? 'detaljerad' : 'enkel',
        konturer: lager.las('localStorage', 'terrang-3d-konturer') === true, sol,
        bakgrund: farg('karta-bg'), mark: farg('kurva'), ram: farg('ram'), volym: farg('annot'),
        ortofoto: s.ortofoto ? { canvas: s.ortofoto.canvas, x0: s.ortofoto.x0 - s.ortofoto.s / 2, y1: s.ortofoto.y1 + s.ortofoto.s / 2, bredd: s.ortofoto.W * s.ortofoto.s, hojd: s.ortofoto.H * s.ortofoto.s } : null });
      // hjälpraden kan stå kvar med Skissas text från förra gången (då finns inget vy3d-faktor; 0.17.1)
      $('vy3d-hjalp').innerHTML = HJALP3D;
      const orto = vy3d.ortofoto();
      $('vy3d-orto').hidden = orto == null;
      $('vy3d-orto').setAttribute('aria-pressed', String(!!orto));
      vy3d.dragLage(dragLage3d);
      vy3d.lyssna(visaLage3d);
      vy3d.lyssnaSkiss(skissFran3d);
      vy3d.lyssnaHus(visaTakpanel);
      visaAlternativ3d();
      vy3d.lyssnaTrad(visaTradpanel);
      stangTakpanel(); stangTradpanel();
      objektAndrade = false;
      uppdateraDoldaKnapp();
      vantarPlacering = false;
      skissFran3d({ typ: 'start', redigera: false, toppvy: false, vald: null, kanAngra: false, kanGoraOm: false });
      visaLage3d({ lage: 'oversikt' });
      if (window.TERRANG_TEST) { window.TERRANG_TEST.vy3d = vy3d; window.TERRANG_TEST.byggnader = s.byggnader; window.TERRANG_TEST.senaste = () => state.senaste; }   // testkrokar: kamerans läge och takformerna i gränssnittstestet
      ritaLager3d();
      $('vy3d-kurvfarg-rad').hidden = vy3d.kurvfarg() == null;
      $('vy3d-kurvfarg').value = kurvfarg3d();
      const hus = vy3d.byggnadsfarg(), skiss = vy3d.skissfarg(), kont = vy3d.konturer(), tn = vy3d.tradniva();
      const kf = vy3d.konturfarg(), gf = vy3d.gransfarg(), tf = vy3d.takformer();
      $('vy3d-husfarg-rad').hidden = hus == null; if (hus) $('vy3d-husfarg').value = hus;
      $('vy3d-skissfarg-rad').hidden = skiss == null; if (skiss) $('vy3d-skissfarg').value = skiss;
      $('vy3d-konturfarg-rad').hidden = kf == null; if (kf) $('vy3d-konturfarg').value = kf;
      $('vy3d-gransfarg-rad').hidden = gf == null; if (gf) $('vy3d-gransfarg').value = gf;
      $('vy3d-konturer').hidden = kont == null; $('vy3d-konturer').setAttribute('aria-pressed', String(!!kont));
      $('vy3d-tradniva-rad').hidden = tn == null; if (tn) $('vy3d-tradniva').value = tn;
      $('vy3d-takformer').hidden = tf == null;
      if (tf != null) { const pa = vy3d.takformer(lager.las('localStorage', 'terrang-3d-takformer') === true); $('vy3d-takformer').setAttribute('aria-pressed', String(!!pa)); }
      $('vy3d-tradskuggor').hidden = vy3d.tradskuggor() == null; $('vy3d-tradskuggor').setAttribute('aria-pressed', 'true');
      $('vy3d-lasso').hidden = !(trad3d && trad3d.length && vy3d.tradPaSkarm);
      const kan = vy3d.skuggor() != null;
      $('vy3d-skuggor').hidden = !kan;
      satSkuggor3d(kan && lager.las('sessionStorage', 'terrang-3d-skuggor') === true);
      if (vy3d.fasadsol() != null) { const fl = lager.las('sessionStorage', 'terrang-3d-fasadsol'); satFasadsol3d(typeof fl === 'string' ? fl : 'summa'); }
      else satFasadsol3d(null);
    } catch (e) {
      console.error(e);
      $('vy3d-yta').textContent = '3D-vyn kunde inte öppnas: ' + e.message;
    }
    $('vy3d-stang').focus();
  }
  // 3D-vyn öppnad från planvyn: Stäng och Esc går tillbaka dit (0.17.0; förut kom man till panelen)
  let tillbakaTillPlan = false;
  const stang3dTillbaka = () => { const p = tillbakaTillPlan; stang3d(); if (p) oppnaPlanvy(); };
  const stang3d = () => {
    tillbakaTillPlan = false;
    stoppaUppspelning(); $('vy3d').hidden = true; document.body.classList.remove('vy3d-oppen');
    satVyBakgrund();
    const andrad = vy3d && vy3d.skissAndrad();
    stangTakpanel(); stangTradpanel(); stangLasso(); $('vy3d-modell').hidden = true;
    if (vy3d) { vy3d.stang(); vy3d = null; }
    if (andrad) {
      // underlaget i zip:en och PDF:en har den gamla skissen tills man skapar igen
      $('skapa').classList.remove('gjord');
      visaStatus('Skissen är ändrad i 3D-vyn. Välj Skapa igen för att räkna om skuggor, horisont och filer med den.');
    } else if (objektAndrade) {
      $('skapa').classList.remove('gjord');
      visaStatus('Träd eller hus är ändrade i 3D-vyn. Kartan har ändringen; välj Skapa igen för att få den i filerna och skuggorna.');
    }
    objektAndrade = false;
    $('visa-3d').focus();
  };
  $('vy3d-stang').addEventListener('click', stang3dTillbaka);
  $('vy3d-plan').addEventListener('click', () => { stang3d(); oppnaPlanvy(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('vy3d').hidden) return;
    // Esc avbryter först en placering eller ett val i modelleringen, och stänger takpanelen
    if (vy3d && vy3d.avbryt()) return;
    if (!$('vy3d-lassopanel').hidden) { stangLasso(); return; }
    if (!$('vy3d-tak').hidden) { stangTakpanel(); return; }
    if (!$('vy3d-trad').hidden) { stangTradpanel(); return; }
    // i ögonhöjd går Esc tillbaka till översikten, annars stänger den vyn
    if (vy3d && vy3d.lage() !== 'oversikt') { vy3d.oversikt(); return; }
    stang3dTillbaka();
  });
  /** En knapp per lager som finns i 3D-vyn, i samma ordning varje gång. Valen sparas så länge fliken är öppen. */
  const LAGER3D = [['kurvor', 'Höjdkurvor'], ['trad', 'Träd'], ['byggnader', 'Byggnader'], ['fastigheter', 'Fastighetsgränser'], ['vagar', 'Vägar'], ['gangvagar', 'Gångvägar'], ['skiss', 'Skiss']];
  function ritaLager3d() {
    const rad = $('vy3d-lager'), finns = vy3d.lager(), dolda = lager.las('sessionStorage', 'terrang-3d-dolda') || [];
    rad.querySelectorAll('[data-lager3d]').forEach(b => b.remove());
    for (const [namn, text] of LAGER3D) {
      if (!(namn in finns)) continue;
      const pa = !dolda.includes(namn);
      vy3d.visaLager(namn, pa);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'knapp liten'; b.dataset.lager3d = namn; b.textContent = text;
      b.setAttribute('aria-pressed', String(pa));
      b.addEventListener('click', () => {
        const nu = vy3d.visaLager(namn, !vy3d.visaLager(namn));
        b.setAttribute('aria-pressed', String(nu));
        const d = (lager.las('sessionStorage', 'terrang-3d-dolda') || []).filter(n => n !== namn);
        if (!nu) d.push(namn);
        lager.spara('sessionStorage', 'terrang-3d-dolda', d);
      });
      rad.append(b);
    }
    // övriga val sist i raden, i samma ordning varje gång
    rad.append($('vy3d-orto'), $('vy3d-takformer'), $('vy3d-konturer'), $('vy3d-tradniva-rad'), $('vy3d-skuggor'), $('vy3d-dolda'), $('vy3d-kurvfarg-rad'), $('vy3d-husfarg-rad'), $('vy3d-konturfarg-rad'), $('vy3d-gransfarg-rad'), $('vy3d-skissfarg-rad'));
  }
  $('vy3d-orto').addEventListener('click', () => {
    if (!vy3d) return;
    const pa = vy3d.ortofoto(!vy3d.ortofoto());
    $('vy3d-orto').setAttribute('aria-pressed', String(!!pa));
  });
  /** Höjdkurvornas färg i 3D-vyn: svart om inget annat är valt. Valet sparas i webbläsaren. */
  function kurvfarg3d() { return sparadFarg('terrang-3d-kurvfarg', '#000000'); }
  $('vy3d-kurvfarg').addEventListener('input', e => {
    if (!vy3d) return;
    vy3d.kurvfarg(e.target.value);
    lager.spara('localStorage', 'terrang-3d-kurvfarg', e.target.value);
  });
  $('vy3d-husfarg').addEventListener('input', e => {
    if (!vy3d) return;
    vy3d.byggnadsfarg(e.target.value);
    lager.spara('localStorage', 'terrang-3d-husfarg', e.target.value);
  });
  $('vy3d-skissfarg').addEventListener('input', e => {
    if (!vy3d) return;
    vy3d.skissfarg(e.target.value);
    lager.spara('localStorage', 'terrang-3d-skissfarg', e.target.value);
  });
  $('vy3d-konturfarg').addEventListener('input', e => {
    if (!vy3d) return;
    vy3d.konturfarg(e.target.value);
    lager.spara('localStorage', 'terrang-3d-konturfarg', e.target.value);
  });
  $('vy3d-gransfarg').addEventListener('input', e => {
    if (!vy3d) return;
    vy3d.gransfarg(e.target.value);
    lager.spara('localStorage', 'terrang-3d-gransfarg', e.target.value);
  });
  $('vy3d-takformer').addEventListener('click', () => {
    if (!vy3d) return;
    const pa = vy3d.takformer(!vy3d.takformer());
    $('vy3d-takformer').setAttribute('aria-pressed', String(!!pa));
    lager.spara('localStorage', 'terrang-3d-takformer', !!pa);
  });
  /**
   * Takformer ur laserdatan för husen som har höjd (0.9.1), med samma id som Byggnad.somVolymer ger,
   * så att 3D-vyn kan byta lådan mot huset med tak. Tomt om laserdatan inte finns kvar.
   */
  function takmodeller3d(byggnader) {
    hus3d = new Map();
    if (!byggnader) return null;
    const val = takval();
    return byggnader.filter(b => b.mark != null && b.hojd != null).map((b, i) => {
      const id = 'befintlig-' + (b.id || i);
      hus3d.set(id, b);
      const t = Byggnad.takmodell(b, val[husNyckel(b)]);
      return t && Object.assign(t, { id });
    }).filter(Boolean);
  }
  // ------------------------------------------------------------------
  // Egen takform på befintliga hus (0.10.0): klicka på ett hus i 3D-vyn
  // ------------------------------------------------------------------
  const TAKVAL = 'terrang-takval';
  const TAKNAMN = { sadeltak: 'Sadeltak', valmat: 'Valmat', pulpettak: 'Pulpettak', platt: 'Platt' };
  /** Valen per hus (nyckel: objektidentiteten), sparade i webbläsaren. */
  const takval = () => { const v = lager.las('localStorage', TAKVAL); return v && typeof v === 'object' ? v : {}; };
  const husNyckel = b => (b && b.id ? String(b.id) : null);
  let hus3d = new Map(), husVal = null;
  const decimal = (v, d = 2) => (v == null || !isFinite(v) ? '' : String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ','));
  function stangTakpanel() {
    $('vy3d-tak').hidden = true; husVal = null;
    if (vy3d) vy3d.markeraHus(null);
  }
  function visaTakpanel(id) {
    const b = id && hus3d.get(id);
    if (!b || !vy3d) { stangTakpanel(); return; }
    husVal = { id, b };
    vy3d.markeraHus(id);
    $('tak-namn').textContent = Byggnad.beteckning(b) || 'Hus';
    // ett hus utan höjd i laserdatan (0.17.5) har inget tak att ändra; Ersätt ger en kropp med en schablonhöjd
    const utanHojd = b.hojd == null;
    document.querySelectorAll('#vy3d-tak .vy3d-rad, #tak-aterstall').forEach(x => { x.hidden = utanHojd; });
    const e = takval()[husNyckel(b)] || {};
    $('tak-form').value = e.form || '';
    $('tak-lutning').value = decimal(e.lutning, 1);
    $('tak-riktning').value = e.tvars ? 'tvars' : '';
    $('tak-nock').value = decimal(e.nock);
    $('tak-vand').checked = !!e.vand;
    uppdateraTak(false);
    if (utanHojd) $('tak-info').textContent = 'Huset har ingen höjd i laserdatan. Ersätt ger en kropp med 3 m vägghöjd och platt tak, som du ändrar för hand.';
    $('hus-dolj').textContent = vy3d.husDolt(id) ? 'Visa huset' : 'Dölj huset';
    visaHusModell(b);
    $('vy3d-tak').hidden = false;
  }
  /** Räknar om taket med valen i panelen; spara = valen sparas och taket byts i vyn. */
  function uppdateraTak(spara) {
    if (!husVal) return;
    const e = {};
    if ($('tak-form').value) e.form = $('tak-form').value;
    const lut = tal($('tak-lutning').value), nock = tal($('tak-nock').value);
    if (lut > 0) e.lutning = lut;
    if (nock > 0) e.nock = nock;
    if ($('tak-riktning').value === 'tvars') e.tvars = true;
    if (e.form === 'pulpettak' && $('tak-vand').checked) e.vand = true;
    $('tak-vand-rad').hidden = e.form !== 'pulpettak';
    const t = Byggnad.takmodell(husVal.b, e), nyckel = husNyckel(husVal.b);
    if (spara) {
      const alla = takval();
      if (nyckel) { if (Object.keys(e).length) alla[nyckel] = e; else delete alla[nyckel]; lager.spara('localStorage', TAKVAL, alla); }
      vy3d.bytTak(husVal.id, t && Object.assign(t, { id: husVal.id }));
      $('vy3d-takformer').hidden = false; $('vy3d-takformer').setAttribute('aria-pressed', 'true');
      lager.spara('localStorage', 'terrang-3d-takformer', true);
    }
    $('tak-info').textContent = !t ? 'Huset har ingen laserdata för taket, så formen kan inte ritas.'
      : `${TAKNAMN[t.form]}${t.form !== 'platt' ? ` ${t.lutning}°` : ''}, nock ${decimal(t.nock)} och takfot ${decimal(t.takfot)} (RH 2000).`
        + (Object.keys(e).length ? '' : ' Allt ur laserdatan.') + (nyckel ? '' : ' Valet sparas inte, huset saknar id.');
  }
  ['tak-form', 'tak-lutning', 'tak-riktning', 'tak-nock', 'tak-vand'].forEach(id => $(id).addEventListener('change', () => uppdateraTak(true)));
  $('tak-aterstall').addEventListener('click', () => {
    ['tak-form', 'tak-lutning', 'tak-riktning', 'tak-nock'].forEach(id => { $(id).value = ''; });
    $('tak-vand').checked = false;
    uppdateraTak(true);
  });
  $('tak-stang').addEventListener('click', stangTakpanel);
  /**
   * Ersätt (0.17.0, CM): en kropp på husets plats med höjden och taket ur laserdatan, som omgivning. Ett hus som
   * är nästan en rektangel blir ett block (med taket som laserdatan säger), annars en form med räta hörn. Huset tonas bort (kroppen pekar på det med kalla), och kroppen är vald i Skissa.
   */
  /**
   * En förenklad kropp av ett hus från Lantmäteriet (0.17.6, HX): block med gård, block med taket ur laserdatan,
   * cylinder, eller en form med räta hörn. Sedan 0.17.10 alltid efter ögonmått (Kropp.ogonmatt: halva meter och hela
   * grader), aldrig det riktiga fotavtrycket, så att kroppen kan delas i biblioteket (JL, ägarens besked 22 december).
   * En vinkelbyggnad (L) blir två block som går in i varandra, vart och ett med sitt tak: fler är de andra kropparna.
   * Samma i 3D-vyn och planvyn. { v, fler, gf, t } eller { fel } när huset inte går att beskriva.
   */
  function kroppAvHus(b) {
    const harGard = (b.hal || []).some(h => Array.isArray(h) && h.length >= 3);
    // ett hus med innergård blir ett block med gård när gården och huset är rektanglar (0.17.5.1, CQ)
    const gf0 = harGard ? Kropp.gardForm(b) : null, gf = gf0 && Kropp.ogonmattGard(gf0);
    if (harGard && !gf) return { fel: 'Huset har en innergård som inte går att beskriva som ett block med gård. Rita det som ett block med Innergård i Skissa i stället.' };
    const mark = b.mark != null && isFinite(b.mark) ? b.mark : markhojdVid(...Volym3D.tyngdpunkt(b.fotavtryck));
    let t = null;
    try { t = Byggnad.takmodell(b, takval()[husNyckel(b)] || {}); } catch (err) { t = null; }
    const F = gf ? null : Kropp.ogonmatt(b.fotavtryck);
    if (!gf && !F) return { fel: 'Huset gick inte att göra till en kropp.' };
    let v, fler = [];
    if (gf) {
      v = Volym3D.nyKropp({ bas: 'block', b: gf.b, d: gf.d, vrid: gf.vrid, hojd: 3, roll: 'omgivning' }, gf.x, gf.y, mark, null, null);
      v.primitiv.gard = { husdjup: gf.husdjup, gavlar: {} };
      // höjden ur laserdatan (90:e percentilen över längorna), taket platt: gårdshusets tak rättas i 3D-vyn
      v.takfot = b.hojd != null ? Math.max(1, Math.round(b.hojd * 100) / 100) : 3;
      v.primitiv.golvAuto = false;
      Volym3D.uppdatera(v);
    } else if (F.typ === 'block') {
      const tvars = !!(takval()[husNyckel(b)] || {}).tvars;
      const form = t && t.form !== 'platt' ? { sadeltak: 'sadel', valmat: 'sadel', pulpettak: 'pulpet' }[t.form] : null;
      v = Volym3D.nyKropp({ bas: 'block', b: tvars ? F.d : F.b, d: tvars ? F.b : F.d, vrid: (F.vrid + (tvars ? 90 : 0)) % 360, hojd: 3, roll: 'omgivning' }, F.x, F.y, mark, null, null);
      const takfot = t ? (form ? t.takfot : t.nock) : (b.hojd != null ? mark + b.hojd : mark + 3);
      v.takfot = Math.max(1, Math.round((takfot - mark) * 100) / 100);
      if (form) {
        v.primitiv.tak = form; v.primitiv.th = Math.max(0, Math.round((t.nock - t.takfot) * 100) / 100);
        if (t.form === 'valmat') v.primitiv.gavlar = [{ form: 'tak', lutning: 60, start: 0, gering: 0 }, { form: 'tak', lutning: 60, start: 0, gering: 0 }];
      }
      v.primitiv.golvAuto = false;
      Volym3D.uppdatera(v);
    } else if (F.typ === 'cylinder') {
      v = Volym3D.nyKropp({ bas: 'cylinder', b: F.b, hojd: b.hojd != null ? Math.max(1, Math.round(b.hojd * 100) / 100) : 3, roll: 'omgivning' }, F.x, F.y, mark, null, null);
      v.primitiv.golvAuto = false;
      Volym3D.uppdatera(v);
    } else if (F.vinkel) {
      const r2 = vinkelKroppar(b, F.vinkel, mark);
      v = r2.v; fler = r2.fler; t = r2.t;
    } else {
      v = Kropp.franHus(Object.assign({}, b, { fotavtryck: F.pts, hal: [] }), { golv: mark });
      if (!v) return { fel: 'Huset gick inte att göra till en kropp.' };
      if (t) { v.takfot = Math.max(1, Math.round(((t.form === 'platt' ? t.nock : t.takfot) - mark) * 100) / 100); if (t.form !== 'platt') { v.takform = t.form === 'sadeltak' ? 'sadel' : t.form === 'pulpettak' ? 'pulpet' : 'valm'; v.taklutning = t.lutning; } }
      Volym3D.franVolym(v); v.primitiv.golvAuto = false; Volym3D.uppdatera(v);
    }
    [v, ...fler].forEach(k => { k.status = 'befintlig'; k.kalla = b.id != null ? String(b.id) : null; k.ogon = true; });
    return { v, fler, gf, t };
  }
  /**
   * En vinkelbyggnad som två block (Kropp.vinkelDelar), med taket ur laserdatan för varje arm för sig (0.17.10). Delen med den
   * högsta nocken går igenom, annars den längsta. Ligger takfötterna nästan lika blir de lika, så att väggarna går i liv.
   */
  function vinkelKroppar(b, vinkel, mark) {
    const r2 = x => Math.round(x * 100) / 100, eget = takval()[husNyckel(b)] || {};
    const armar = Kropp.vinkelDelar(vinkel), tak = [null, null];
    armar.forEach(a => {
      // tak går inte att räkna upp och följer inte med i Object.assign. Nocken längs armen: takmodellen lägger den annars längs den fria delens långsida
      try { tak[a.arm] = Byggnad.takmodell(Object.assign({}, b, { fotavtryck: a.fri, hal: [], tak: b.tak }), Object.assign({}, eget, { tvars: a.friLangd < a.d })); } catch (err) { tak[a.arm] = null; }
    });
    tak.forEach((t, i) => { if (!t) tak[i] = tak[1 - i]; });
    const FORM = { sadeltak: 'sadel', valmat: 'sadel', pulpettak: 'pulpet' };
    const m = tak.map(t => {
      if (!t) return { form: null, takfot: b.hojd != null ? b.hojd : 3, th: 0 };
      const form = t.form !== 'platt' ? FORM[t.form] : null;
      return { form, valm: t.form === 'valmat', takfot: (form ? t.takfot : t.nock) - mark, th: form ? Math.max(0, t.nock - t.takfot) : 0 };
    });
    let huvud = armar[0].arm;
    const nock = i => m[i].takfot + m[i].th;
    if (nock(1 - huvud) > nock(huvud) + 0.15) huvud = 1 - huvud;
    const A = m[huvud], B = m[1 - huvud];
    if (Math.abs(A.takfot - B.takfot) <= 0.6) {
      const nA = nock(huvud), nB = Math.min(nock(1 - huvud), nA), tf = (A.takfot + B.takfot) / 2;
      A.takfot = B.takfot = tf;
      if (A.form) A.th = Math.max(0, nA - tf);
      if (B.form) B.th = Math.max(0, nB - tf);
    }
    const ut = Kropp.vinkelDelar(vinkel, huvud).map((d, i) => {
      const q = m[d.arm], v = Volym3D.nyKropp({ bas: 'block', b: d.b, d: d.d, vrid: d.vrid, hojd: 3, roll: 'omgivning' }, d.x, d.y, mark, null, null);
      v.takfot = Math.max(1, r2(q.takfot));
      if (q.form) {
        v.primitiv.tak = q.form; v.primitiv.th = r2(q.th);
        const valm = { form: 'tak', lutning: 60, start: 0, gering: 0 }, gavel = { form: 'gavel', lutning: 60, start: 0, gering: 0 };
        // den andra delens inre ände ligger under huvuddelens tak och är alltid en gavel
        if (q.valm) v.primitiv.gavlar = [i ? gavel : Object.assign({}, valm), Object.assign({}, valm)];
      }
      v.primitiv.golvAuto = false;
      return Volym3D.uppdatera(v);
    });
    return { v: ut[0], fler: ut.slice(1), t: tak[huvud] };
  }
  function ersattHus(id3) {
    const b = id3 && hus3d.get(id3);
    if (!b || !vy3d) return null;
    const r = kroppAvHus(b);
    if (r.fel) { $('tak-info').textContent = r.fel; return null; }
    const { v, fler, gf, t } = r;
    v.roll = 'omgivning';
    v.namn = Byggnad.beteckning(b) || 'Omgivning';
    fler.forEach((q, i) => { q.roll = 'omgivning'; q.namn = `${v.namn}, del ${i + 2}`; });
    stangTakpanel();
    if (!vy3d.modellera()) satSkissa3d(true);
    const ny = vy3d.laggTill([v, ...fler]);
    vy3d.doljHus(id3, true);
    objektAndrat();
    $('vy3d-hjalp').textContent = gf ? `Huset är ersatt av ett block med innergård (husdjup ${decimal(gf.husdjup)} m) och höjden ur laserdatan, med platt tak. Välj taket i paletten och rätta måtten med handtagen.`
      : !t && b.hojd == null
      ? 'Huset är ersatt av en kropp med en schablonhöjd på 3 m, eftersom laserdatan inte ger någon höjd. Ändra höjden och taket med handtagen och paletten; Roll avgör om den hör till projektet eller omgivningen.'
      : fler.length ? 'Huset är ersatt av två block i vinkel efter ögonmått, med höjden och taken ur laserdatan. De sitter ihop och visas som en byggnad när ingen av dem är vald. Klicka på en del för att rätta den.'
      : 'Huset är ersatt av en enkel kropp efter ögonmått, med höjden ur laserdatan. Rätta den med handtagen och taken; Roll avgör om den hör till projektet eller omgivningen.';
    return ny;
  }
  $('hus-ersatt').addEventListener('click', () => { if (husVal) ersattHus(husVal.id); });
  // ------------------------------------------------------------------
  // Biblioteket (0.17.7, CÅ och CT–CV): användarskapade omgivningsbyggnader ur bibliotek.php. Modellerna
  // matchas mot husen på överlapp (js/bibliotek.js; kontrollsumman är borta sedan 0.17.10, JF/JL). Valet per
  // projekt (Omgivning) och per hus sparas i projektet (inmatning.omgivning), och den valda modellen läggs in
  // som kroppar med en kopia av geometrin (bibl säger varifrån), så att projektet öppnas likadant även om
  // biblioteket ändras. Analyserna och filerna följer valet eftersom kropparna ersätter husen som andra kroppar.
  // ------------------------------------------------------------------
  state.omgivning = { lage: 'standard', val: {} };
  state.bibl = { status: 'av', modeller: [], traffar: [], fel: '' };
  const biblUrl = () => window.TERRANG_BIBLIOTEK || KONF.bibliotek || '';
  /** Nyckeln för valet per hus: det första husets id, eller modellens id när den inte träffar något hus. */
  const biblNyckel = t => (t.hus.length ? String(t.hus[0]) : 'm:' + t.modell.id);
  /** Modellerna i utsnittet, matchade mot husen (byggAlla i zonen epsg). Sätter state.bibl. */
  async function hamtaBibliotek(byggAlla, epsg, r) {
    const url = biblUrl();
    if (!url || typeof Bibliotek === 'undefined' || !r || !byggAlla) { state.bibl = { status: 'av', modeller: [], traffar: [], fel: '' }; visaBiblioteksstatus(); return state.bibl; }
    state.bibl = { status: 'hamtar', modeller: [], traffar: [], fel: '' };
    try {
      const tm = tillTM(epsg), M = 60;
      const hornTM = [[r.xmin - M, r.ymin - M], [r.xmax + M, r.ymin - M], [r.xmax + M, r.ymax + M], [r.xmin - M, r.ymax + M]].map(tm);
      const ruta = [Math.min(...hornTM.map(p => p[0])), Math.min(...hornTM.map(p => p[1])), Math.max(...hornTM.map(p => p[0])), Math.max(...hornTM.map(p => p[1]))];
      const { uppsatt, modeller } = await Bibliotek.hamta(url, ruta);
      // bara hus nära någon modell
      const lador = modeller.map(m => { const f = m.fot || []; return f.length ? [Math.min(...f.map(p => p[0])) - 20, Math.min(...f.map(p => p[1])) - 20, Math.max(...f.map(p => p[0])) + 20, Math.max(...f.map(p => p[1])) + 20] : null; }).filter(Boolean);
      const hus = [];
      for (const b of byggAlla) {
        if (!b || b.id == null || !b.fotavtryck || b.fotavtryck.length < 3) continue;
        const fotTM = b.fotavtryck.map(tm), xs = fotTM.map(p => p[0]), ys = fotTM.map(p => p[1]);
        if (!lador.some(l => Math.max(...xs) >= l[0] && Math.min(...xs) <= l[2] && Math.max(...ys) >= l[1] && Math.min(...ys) <= l[3])) continue;
        hus.push({ id: String(b.id), fotTM });
      }
      state.bibl = { status: uppsatt ? 'klar' : 'ej', modeller, traffar: Bibliotek.matcha(modeller, hus), fel: '', epsg };
    } catch (e) {
      console.warn('Biblioteket:', e);
      state.bibl = { status: 'fel', modeller: [], traffar: [], fel: e.message || String(e) };
    }
    visaBiblioteksstatus();
    return state.bibl;
  }
  /** Modellerna per hus (nyckel → [träff]), nyaste först. */
  function biblPerHus() {
    const per = new Map();
    for (const t of state.bibl.traffar || []) { const k = biblNyckel(t); if (!per.has(k)) per.set(k, []); per.get(k).push(t); }
    for (const l of per.values()) l.sort((a, b) => String(b.modell.datum || '').localeCompare(String(a.modell.datum || '')));
    return per;
  }
  /**
   * För in valet i skissen: den valda modellen som kroppar, och bort med modeller som inte är valda. Egna
   * ritade kroppar för huset går före projektets val, men ett val för just huset går före dem. Ger true om
   * kropparna ändrades.
   */
  function tillampaOmgivning({ uppdatera = null } = {}) {
    if (!state.bibl.traffar || !state.bibl.traffar.length) return false;
    const epsg = state.epsg, f = franTM(epsg), lage = state.omgivning.lage, val = state.omgivning.val || {};
    let andrat = false;
    for (const [k, lista] of biblPerHus()) {
      const husIds = lista[0].hus, egna = state.volymer.filter(v => !v.bibl && v.kalla && String(v.kalla).split(',').some(id => husIds.includes(id)));
      const valt = val[k] || (lage === 'anvandarskapad' && !egna.length ? 'bibl:' + lista[0].modell.id : 'standard');
      const t = valt.startsWith('bibl:') ? lista.find(x => x.modell.id === valt.slice(5)) : null;
      // bort med de modeller för huset som inte är valda (och den valda om den ska uppdateras)
      const bort = new Set(lista.map(x => x.modell.id).filter(id => !t || id !== t.modell.id || uppdatera === id));
      const fore = state.volymer.length;
      state.volymer = state.volymer.filter(v => !(v.bibl && bort.has(v.bibl.id)));
      if (state.volymer.length !== fore) andrat = true;
      if (!t) continue;
      if (val[k] && egna.length) { const e = new Set(egna.map(v => v.id)); state.volymer = state.volymer.filter(v => !e.has(v.id)); andrat = true; }
      if (state.volymer.some(v => v.bibl && v.bibl.id === t.modell.id)) continue;
      const aktivt = state.proj && state.proj.d.inmatning.forslag && (state.proj.d.inmatning.forslag.find(x => x.aktivt) || {}).id;
      const nya = Bibliotek.iZon(t.modell, husIds, { flytta: Projekt.flyttaVolym, franTM: f, nyttId: Utbyte.nyttId });
      nya.forEach(v => { if (aktivt) v.forslag = aktivt; if (Volym3D.nyStil(v.primitiv)) Volym3D.uppdatera(v); });
      state.volymer.push(...nya);
      andrat = true;
    }
    if (andrat) {
      if (state.senaste) {
        state.senaste.volymer = state.volymer.filter(v => v.golv === v.golv && v.golv != null && !utanforUtsnittet(v.fotavtryck, state.utsnitt)).map(v => Object.assign({}, v));
        if (state.senaste.fasadsol) state.senaste.fasadsol.inaktuell = true;
      }
      sparaVolymer(); ritaVolymer(); objektAndrat();
    }
    return andrat;
  }
  /** Raden under Omgivning: hur många modeller biblioteket har för platsen. */
  function visaBiblioteksstatus() {
    const el = $('bibliotek-status'), b = state.bibl;
    if (!el) return;
    const n = (b.traffar || []).length, anvands = new Set(state.volymer.filter(v => v.bibl).map(v => v.bibl.id)).size;
    el.textContent = b.status === 'hamtar' ? 'Frågar Höjdkurvors bibliotek …'
      : b.status === 'fel' ? `Biblioteket gick inte att nå (${b.fel}). Standardhusen används.`
        : b.status === 'ej' ? 'Biblioteket är inte uppsatt på den här servern. Standardhusen används.'
          : b.status === 'klar' ? (n ? `${n} ${n === 1 ? 'användarskapad byggnad' : 'användarskapade byggnader'} i biblioteket för platsen${anvands ? `, ${anvands} används` : ''}. Välj per hus i 3D-vyn.` : 'Biblioteket har inga användarskapade byggnader för platsen än.')
            : 'Användarskapade byggnader ur Höjdkurvors bibliotek ersätter standardhusen där det finns en modell, till exempel för landmärken. Välj per hus i 3D-vyn.';
    if (vy3d) visaAlternativ3d();
  }
  /** Lapparna i 3D-vyn över hus som har modeller och som visas som standardhus (CT). */
  function visaAlternativ3d() {
    if (!vy3d || !vy3d.alternativ) return;
    const ers = Kropp.ersatta(state.volymer), lista = [];
    for (const [k, l] of biblPerHus()) {
      const id = l[0].hus[0];
      if (!id || ers.has(String(id))) continue;
      const id3 = [...hus3d.keys()].find(x => String((hus3d.get(x) || {}).id) === String(id));
      const b = id3 && hus3d.get(id3);
      if (!b) continue;
      const c = Byggnad.tyngdpunkt(b.fotavtryck);
      lista.push({ id: id3, punkt: [c[0], c[1], (b.mark || 0) + (b.hojd || 3) + 1.5], text: '◆', tips: `${l.length === 1 ? l[0].modell.namn : l.length + ' modeller'} i biblioteket. Klicka för att välja.` });
      void k;
    }
    vy3d.alternativ(lista);
  }
  /** Skapa-steget: modellerna hämtas när husen är lästa, så att analyserna räknar med det valda. */
  async function bibliotekISkapa(kor, byggAlla) {
    await hamtaBibliotek(byggAlla, kor.epsg, kor.r);
    if (tillampaOmgivning()) {
      kor.volymer.length = 0; kor.volymer.push(...state.volymer.map(v => Object.assign({}, v)));
      loggaSkapa('Omgivningen: ' + (Bibliotek.kallrad(state.volymer) || 'standardhus.'));
    }
    const kr = Bibliotek.kallrad(state.volymer);
    if (kr) kor.extraInfo.push('', 'OMGIVNING UR BIBLIOTEKET', '  ' + kr,
      '  Modellerna är ritade av användare och ersätter husen ur laserdatan i 3D, analyserna och filerna. De ligger i skissen som omgivning.');
  }
  $('omgivning-lage').addEventListener('change', e => {
    state.omgivning.lage = e.target.value === 'anvandarskapad' ? 'anvandarskapad' : 'standard';
    planeraSpara();
    if (tillampaOmgivning()) { visaBiblioteksstatus(); if (vy3d && !$('vy3d').hidden) visa3d(); }
    else visaBiblioteksstatus();
  });
  /** Valet för ett hus (nyckel k): 'standard' eller 'bibl:<id>'. */
  function valjModell(k, varde, opt) {
    state.omgivning.val[k] = varde;
    planeraSpara();
    tillampaOmgivning(opt);
    visaBiblioteksstatus();
    if (vy3d && !$('vy3d').hidden) visa3d();
  }
  /** Raden Modell i husets panel: standard eller en av bibliotekets modeller. */
  function visaHusModell(b) {
    const rad = $('hus-modell-rad'), info = $('hus-modell-info');
    const lista = b && b.id != null ? biblPerHus().get(String(b.id)) : null;
    rad.hidden = !lista; info.hidden = !lista;
    if (!lista) return;
    $('hus-modell').innerHTML = '<option value="standard">Standard (laserdata)</option>' + lista.map(t => `<option value="bibl:${esc(t.modell.id)}">${esc(t.modell.namn)}${t.modell.av ? ' – ' + esc(t.modell.av) : ''} (${esc(t.modell.datum || '')})</option>`).join('');
    $('hus-modell').value = state.omgivning.val[String(b.id)] || 'standard';
    info.textContent = 'Användarskapade modeller ur Höjdkurvors bibliotek, CC BY 4.0. Den valda läggs i skissen som omgivning och ersätter huset i analyserna och filerna.';
  }
  $('hus-modell').addEventListener('change', e => { if (husVal && husVal.b && husVal.b.id != null) { const k = String(husVal.b.id); stangTakpanel(); valjModell(k, e.target.value); } });
  /** Rutan i Skissa för en kropp ur biblioteket: varifrån, ny version och tillbaka till standard. */
  function visaBiblVald(v) {
    const ruta = $('vald-bibl');
    ruta.hidden = !(v && v.bibl);
    if (!v || !v.bibl) return;
    const b = v.bibl, t = (state.bibl.traffar || []).find(x => x.modell.id === b.id), nyare = t && t.modell.version > b.version;
    $('vald-bibltext').textContent = `Ur Höjdkurvors bibliotek: ${b.namn}${b.av ? `, av ${b.av}` : ''}, version ${b.version} (${b.licens || 'CC BY 4.0'}).${nyare ? ` Version ${t.modell.version} finns.` : ''}${t && !t.hus.length ? ' Modellen träffar inget hus i Lantmäteriets data och behöver ses över.' : ''}`;
    $('vald-biblny').hidden = !nyare;
  }
  const biblNyckelFor = v => { const t = (state.bibl.traffar || []).find(x => x.modell.id === v.bibl.id); return t ? biblNyckel(t) : (v.kalla ? String(v.kalla).split(',')[0] : 'm:' + v.bibl.id); };
  $('vald-biblstandard').addEventListener('click', () => { const v = vy3d && vy3d.vald && vy3d.vald(); if (v && v.bibl) valjModell(biblNyckelFor(v), 'standard'); });
  $('vald-biblny').addEventListener('click', () => { const v = vy3d && vy3d.vald && vy3d.vald(); if (v && v.bibl) valjModell(biblNyckelFor(v), 'bibl:' + v.bibl.id, { uppdatera: v.bibl.id }); });

  // Dela med andra i Höjdkurvor: lägger den valda omgivningsbyggnaden (gruppen) i biblioteket, med nyckeln
  $('vald-dela').addEventListener('click', () => {
    const v = vy3d && vy3d.vald && vy3d.vald();
    if (!v) return;
    if (!biblUrl()) { $('vy3d-hjalp').textContent = 'Biblioteket finns inte på den här installationen.'; return; }
    const d = $('bibl-dialog');
    $('bibl-namn').value = (v.bibl && v.bibl.namn) || (v.namn && !/^(Omgivning|Byggnad|Kropp)/.test(v.namn) ? v.namn : '');
    $('bibl-av').value = lager.las('localStorage', 'terrang-bibl-av') || '';
    $('bibl-nyckel').value = lager.las('localStorage', 'terrang-bibl-nyckel') || '';
    $('bibl-ny-version').hidden = !v.bibl;
    $('bibl-ny-version').textContent = v.bibl ? `Byggnaden kommer ur biblioteket (${v.bibl.namn}, version ${v.bibl.version}). Den läggs in som version ${v.bibl.version + 1} av samma modell.` : '';
    $('bibl-status').textContent = '';
    d.showModal();
  });
  document.querySelectorAll('[data-bibl-avbryt]').forEach(b => b.addEventListener('click', () => $('bibl-dialog').close()));
  $('bibl-form').addEventListener('submit', async e => {
    e.preventDefault();
    const st = $('bibl-status'), v = vy3d && vy3d.vald && vy3d.vald();
    if (!v) { $('bibl-dialog').close(); return; }
    const namn = $('bibl-namn').value.trim();
    if (!namn) { st.textContent = 'Ge byggnaden ett namn.'; return; }
    const alla = vy3d.volymer(), grupp = Volym3D.komponent(alla, v.id), kroppar = alla.filter(x => grupp.has(x.id));
    if (kroppar.some(x => x.roll !== 'omgivning')) { st.textContent = 'Bara omgivningsbyggnader kan delas. Sätt Roll till Omgivning för alla kroppar i byggnaden.'; return; }
    const s = state.senaste, epsg = state.epsg, tm = tillTM(epsg);
    const allaHus = (s && s.byggnaderAlla) || [], husIds = new Set(kroppar.flatMap(x => (x.kalla ? String(x.kalla).split(',') : [])));
    const hus = allaHus.filter(b => husIds.has(String(b.id)));
    // inget ur Lantmäteriets fotavtryck och gränser i biblioteket (JL): Ersätt ger en form efter ögonmått och omgivningen
    // snäpper bara mot andra kroppar (0.17.10), men en kropp kan ha ritats i projektet först, eller i en äldre version
    const tomter = ((s && s.fastigheter && s.fastigheter.ytor) || []).flatMap(y => (y.ringar || []).map(r => ({ fotavtryck: r })));
    const foljer = kroppar.find(x => Kropp.foljerHus(x, allaHus.concat(tomter)));
    if (foljer) { st.textContent = `${foljer.namn || 'En kropp'} har samma hörn som Lantmäteriets fotavtryck eller fastighetsgränser. Biblioteket tar bara emot egna ritningar. Ta bort kroppen och välj Ersätt på huset igen, eller rita om den med egna mått.`; return; }
    try {
      $('bibl-skicka').disabled = true; st.textContent = 'Skickar …';
      // ingen kontrollsumma av husets fotavtryck längre (0.17.10, ägarens besked 1): inget ur Byggnad hos One.com
      const { kroppar: kb, fot } = Bibliotek.forBibliotek(kroppar, { flytta: Projekt.flyttaVolym, tillTM: tm, union: Kropp.union });
      const nyckel = $('bibl-nyckel').value, av = $('bibl-av').value.trim();
      const svar = await Bibliotek.skicka(biblUrl(), { id: v.bibl ? v.bibl.id : undefined, namn, av, fot, kroppar: kb, app: VERSION }, nyckel);
      lager.spara('localStorage', 'terrang-bibl-av', av); lager.spara('localStorage', 'terrang-bibl-nyckel', nyckel);
      const bibl = { id: svar.id, version: svar.version, namn, av, licens: Bibliotek.LICENS, datum: new Date().toISOString().slice(0, 10) };
      state.volymer.forEach(x => { if (grupp.has(x.id)) x.bibl = Object.assign({}, bibl); });
      if (state.senaste) state.senaste.volymer = state.volymer.filter(x => x.golv === x.golv && x.golv != null && !utanforUtsnittet(x.fotavtryck, state.utsnitt)).map(x => Object.assign({}, x));
      sparaVolymer();
      if (hus.length) state.omgivning.val[String(hus[0].id)] = 'bibl:' + svar.id;
      planeraSpara();
      st.textContent = `Byggnaden ligger i biblioteket som ${namn}, version ${svar.version}.`;
      if (s) hamtaBibliotek(s.byggnaderAlla, s.epsg, s.r);
      setTimeout(() => { if ($('bibl-dialog').open) $('bibl-dialog').close(); if (vy3d && !$('vy3d').hidden) visa3d(); }, 1200);
    } catch (err) {
      st.textContent = err.message || String(err);
    } finally { $('bibl-skicka').disabled = false; }
  });
  if (window.TERRANG_TEST) { window.TERRANG_TEST.bibliotek = () => state.bibl; window.TERRANG_TEST.omgivning = () => state.omgivning; }

  if (window.TERRANG_TEST) { window.TERRANG_TEST.husIds3d = () => [...hus3d.keys()]; window.TERRANG_TEST.visaHus3d = id => visaTakpanel(id); }   // testkrokar: Ersätt

  // ------------------------------------------------------------------
  // Enskilda träd och hus (0.11.0): dölja dem som är uppenbart fel och rätta träden. Valen sparas i
  // webbläsaren (Objektval). Kartan och platsen till cad-apa följer med direkt, filerna och skuggorna
  // när man skapar underlaget igen.
  // ------------------------------------------------------------------
  const TRADVAL = 'terrang-tradval', HUSVAL = 'terrang-husval';
  function tradval() { const v = lager.las('localStorage', TRADVAL); return v && typeof v === 'object' ? v : {}; }
  function husval() { const v = lager.las('localStorage', HUSVAL); return v && typeof v === 'object' ? v : {}; }
  const ARTNAMN = { gran: 'Gran', tall: 'Tall', lov: 'Lövträd', bjork: 'Björk' };
  let trad3d = [], tradVal = null, objektAndrade = false;
  /** Träden på kartan, som cirklar med kronans storlek. */
  function visaTradKarta(trad, tt) {
    const tstil = () => ({ color: farg('trad'), weight: 1, fillColor: farg('trad'), fillOpacity: 0.15 });
    const tgrp = L.featureGroup(trad.map(t => L.circle(tt([t.x, t.y]), Object.assign({ radius: t.krona / 2 }, tstil()))
      .bindTooltip(`${fmt(t.hojd)} m högt, krona ${fmt(t.krona, 1)} m` + (t.andrat ? ' (ändrat)' : ''), { sticky: true })));
    visaResultatLager('trad', tgrp, () => tgrp.setStyle(tstil()));
  }
  /** Byggnaderna på kartan. */
  function visaByggnaderKarta(bygg, tt) {
    const bstil = () => ({ color: farg('byggnad'), weight: 1.2, fillColor: farg('byggnad'), fillOpacity: 0.35 });
    const bgrp = L.featureGroup(bygg.map(b => L.polygon([b.fotavtryck.map(tt), ...b.hal.map(h => h.map(tt))], bstil())
      .bindTooltip(esc(Byggnad.beteckning(b)) + (b.hojd != null ? `, ${fmt(b.hojd, 1)} m` : ''), { sticky: true })));
    visaResultatLager('byggnader', bgrp, () => bgrp.setStyle(bstil()));
  }
  /** Träden för planvyn (0.16.1): ur laserdatan med rättelserna, egna träd och de dolda (dolt: true). */
  function tradForPlan() {
    const s = state.senaste;
    if (!s) return [];
    return Objektval.tillampaTrad(s.tradAlla || [], tradval(), { medDolda: true }).trad;
  }
  /** Ett träd tillagt, dolt, visat eller borttaget i planvyn (0.16.1). Ger den nya listan. */
  function tradIPlan({ typ, t, x, y, e }) {
    const val = tradval();
    if (typ === 'ny') Objektval.nyttTrad(val, Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    // höjd och krona ändrade i planvyns smartmeny (0.16.6, BP)
    else if (typ === 'andra') Objektval.sattTrad(val, t, Object.assign(Objektval.valFor(t, val), e || {}));
    else if (typ === 'bort') Objektval.sattTrad(val, t, {}, { taBort: true });
    else if (typ === 'dolj') Objektval.sattTrad(val, t, Object.assign(Objektval.valFor(t, val), { dolt: true }));
    else if (typ === 'visa') { const e = Objektval.valFor(t, val); delete e.dolt; Objektval.sattTrad(val, t, e); }
    // dragen till ett nytt läge i planvyn (0.16.7, EZ): ett eget träd flyttas; ett träd ur laserdatan döljs där det
    // stod och blir ett eget träd med samma höjd, krona och art där det släpptes
    else if (typ === 'flytta' && t) {
      // det egna trädet minns vilket träd ur laserdatan det kommer från, så att det går att ta tillbaka (0.16.8, FA)
      const e = { hojd: t.hojd, krona: t.krona, art: t.art, fran: t.ny ? t.fran : Objektval.tradNyckel(t) };
      if (t.ny) Objektval.sattTrad(val, t, {}, { taBort: true });
      else Objektval.sattTrad(val, t, Object.assign(Objektval.valFor(t, val), { dolt: true }));
      Objektval.nyttTrad(val, Math.round(x * 10) / 10, Math.round(y * 10) / 10, e);
    }
    // tillbaka till laserdatans läge, form och art (0.16.8, FA)
    else if (typ === 'aterstall' && t) Objektval.aterstall(val, t);
    lager.spara('localStorage', TRADVAL, val);
    tradListaOm();
    return tradForPlan();
  }
  /** Efter en ändring som lägger till eller tar bort träd: kartan, projektet och hela listan i 3D-vyn. */
  function tradListaOm() {
    const s = state.senaste;
    if (s && !s.tradAlla) s.tradAlla = [];
    objektAndrat(); planeraSpara();
    // 3D-vyn bakom planvyn följer med, också träd som är tillagda i plan (0.16.7, EZ)
    if (vy3d && vy3d.sattTradLista && s) {
      trad3d = Objektval.tillampaTrad(s.tradAlla || s.trad || [], tradval(), { medDolda: true }).trad;
      vy3d.sattTradLista(trad3d);
      $('vy3d-lasso').hidden = !(trad3d.length && vy3d.tradPaSkarm);
      uppdateraDoldaKnapp();
    }
  }
  /** Ett hus dolt eller visat i planvyn (0.16.6, BP), som Dölj huset i 3D-vyn. */
  function husIPlan({ typ, id }) {
    if (id == null) return false;
    const v = husval();
    if (typ === 'dolj') v[String(id)] = { dolt: true }; else delete v[String(id)];
    lager.spara('localStorage', HUSVAL, v);
    // 3D-vyn bakom planvyn följer med
    if (vy3d) for (const [id3, b] of hus3d) if (b.id != null && String(b.id) === String(id)) vy3d.doljHus(id3, typ === 'dolj');
    objektAndrat(); planeraSpara();
    return true;
  }
  /** Efter en ändring: träd och hus i state.senaste och på kartan. */
  function objektAndrat() {
    const s = state.senaste;
    if (!s) return;
    const tt = tillLatLng(s.epsg);
    if (s.tradAlla) { s.trad = Objektval.tillampaTrad(s.tradAlla, tradval()).trad; if (resultat.trad) visaTradKarta(s.trad, tt); }
    if (s.byggnaderAlla) {
      const h = Objektval.tillampaHus(s.byggnaderAlla, husval()), ers = Kropp.ersatta(state.volymer);
      s.byggnader = h.byggnader.filter(b => !ers.has(String(b.id))); s.byggnaderDolda = h.dolda;
      s.byggnaderErsatta = h.byggnader.filter(b => ers.has(String(b.id)));
      if (resultat.byggnader) visaByggnaderKarta(s.byggnader, tt);
    }
    objektAndrade = true;
    uppdateraDoldaKnapp();
    planeraResultatSpara();
  }
  /** Husen som är dolda i 3D-vyn (id som i Byggnad.somVolymer). */
  const doldaHus3d = () => { const v = husval(); return [...hus3d].filter(([, b]) => b.id != null && v[String(b.id)] && v[String(b.id)].dolt).map(([id]) => id); };
  /**
   * Se dolda (0.16.4, CB; förut Visa dolda, som visade allt på en gång): dolda träd och hus visas utgråade och går
   * att markera; Visa i panelen tar tillbaka det markerade.
   */
  function uppdateraDoldaKnapp() {
    const n = trad3d.filter(t => t.dolt).length + doldaHus3d().length, pa = !!(vy3d && vy3d.seDolda());
    if (vy3d && pa && n === 0) vy3d.seDolda(false);
    const pa2 = !!(vy3d && vy3d.seDolda());
    $('vy3d-dolda').hidden = !vy3d || (n === 0 && !pa2);
    $('vy3d-dolda').textContent = `Se dolda (${n})`;
    $('vy3d-dolda').setAttribute('aria-pressed', String(pa2));
  }
  function stangTradpanel() {
    $('vy3d-trad').hidden = true; tradVal = null;
    if (vy3d) vy3d.markeraTrad(null);
  }
  function visaTradpanel(i, o) {
    if (o && o.shift) { vaxlaUrval(i); return; }
    const t = i != null && trad3d[i];
    if (!t || !vy3d || vy3d.modellera()) { stangTradpanel(); return; }
    tradVal = i;
    vy3d.markeraTrad(i);
    const e = Objektval.valFor(t, tradval());
    $('trad-art').value = e.art || '';
    $('trad-hojd').value = decimal(e.hojd, 1); $('trad-krona').value = decimal(e.krona, 1);
    const ra = t.ra || t;
    $('trad-hojd').placeholder = decimal(ra.hojd, 1); $('trad-krona').placeholder = decimal(ra.krona, 1);
    tradInfo(t);
    $('trad-dolj').textContent = t.dolt ? 'Visa trädet' : 'Dölj trädet';
    $('vy3d-trad').hidden = false;
  }
  function tradInfo(t) {
    const ra = t.ra || t, typ = Trad3D.typ(t);
    // egna träd är inte ur laserdatan (0.16.8, FA); ett flyttat träd går att ta tillbaka
    $('vy3d-trad').querySelector('strong').textContent = t.ny ? 'Eget träd' : 'Träd ur laserdatan';
    $('trad-info').textContent = `${ARTNAMN[typ === 'bjork' ? 'bjork' : Trad3D.art(t)]}, ${decimal(t.hojd, 1)} m högt, krona ${decimal(t.krona, 1)} m.`
      + (t.ny ? (t.fran ? ' Flyttat från ett träd ur laserdatan.' : ' Tillagt för hand.')
        : t.andrat ? ` Ur laserdatan: ${decimal(ra.hojd, 1)} m, krona ${decimal(ra.krona, 1)} m.` : ' Allt ur laserdatan; arten är gissad ur formen.');
    $('trad-aterstall').hidden = !!(t.ny && !t.fran);
    $('trad-aterstall').title = t.ny ? 'Tar bort det egna trädet och visar trädet ur laserdatan där det stod' : 'Läge, höjd, krona och art som i laserdatan';
  }
  /** Sparar valet för det valda trädet och byter det i vyn. */
  function sparaTrad(e) {
    const s = state.senaste, i = tradVal;
    if (i == null || !s) return;
    const orig = (s.tradAlla || s.trad)[i] || (trad3d[i] && trad3d[i].ny ? trad3d[i] : null);   // egna träd ligger efter laserträden (0.16.1)
    if (!orig) return;
    const val = Objektval.sattTrad(tradval(), orig, e);
    lager.spara('localStorage', TRADVAL, val);
    trad3d[i] = Objektval.tillampaTrad([orig], val, { medDolda: true }).trad[0];
    vy3d.bytTrad(i, trad3d[i]);
    objektAndrat();
    if (trad3d[i].dolt) stangTradpanel(); else tradInfo(trad3d[i]);
  }
  const tradFalt = () => {
    const e = {}, h = tal($('trad-hojd').value), k = tal($('trad-krona').value);
    if ($('trad-art').value) e.art = $('trad-art').value;
    if (h > 0) e.hojd = h;
    if (k > 0) e.krona = k;
    return e;
  };
  ['trad-art', 'trad-hojd', 'trad-krona'].forEach(id => $(id).addEventListener('change', () => sparaTrad(tradFalt())));
  $('trad-aterstall').addEventListener('click', () => {
    const t = tradVal != null && trad3d[tradVal];
    // ett flyttat träd tillbaka till laserdatans läge (0.16.8, FA)
    if (t && t.ny && t.fran) { const val = tradval(); Objektval.aterstall(val, t); lager.spara('localStorage', TRADVAL, val); stangTradpanel(); tradListaOm(); visaStatus('Trädet står där laserdatan har det. Välj Skapa igen för att få det i filerna och skuggorna.'); return; }
    ['trad-art', 'trad-hojd', 'trad-krona'].forEach(id => { $(id).value = ''; }); sparaTrad({});
  });
  $('trad-dolj').addEventListener('click', () => {
    const t = tradVal != null && trad3d[tradVal];
    if (t && t.dolt) { const i = tradVal; visaTradIgen([i]); stangTradpanel(); return; }
    sparaTrad(Object.assign(tradFalt(), { dolt: true }));
  });
  $('trad-stang').addEventListener('click', stangTradpanel);
  $('hus-dolj').addEventListener('click', () => {
    if (!husVal || !vy3d) return;
    const nyckel = husNyckel(husVal.b), id = husVal.id;
    if (!nyckel) { $('tak-info').textContent = 'Huset saknar id, så det går inte att dölja.'; return; }
    if (vy3d.husDolt(id)) {
      // ett dolt hus valt under Se dolda (0.16.4, CB): visa det igen
      const hv = husval(); delete hv[nyckel];
      lager.spara('localStorage', HUSVAL, hv);
      stangTakpanel(); vy3d.doljHus(id, false); objektAndrat();
      return;
    }
    const v = husval(); v[nyckel] = { dolt: true };
    lager.spara('localStorage', HUSVAL, v);
    stangTakpanel();
    vy3d.doljHus(id, true);
    objektAndrat();
  });
  // --- Lasso (0.12.0): ringa in flera träd och dölj dem på en gång
  let lassoYta = null, lassoTrad = [];
  function stangLasso() {
    if (lassoYta) { lassoYta.remove(); lassoYta = null; }
    lassoTrad = [];
    $('vy3d-lassopanel').hidden = true;
    $('vy3d-lasso').setAttribute('aria-pressed', 'false');
    if (vy3d) vy3d.markeraTrad(null);
  }
  const innanfor = (p, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  /** Visar urvalet (lassot och Shift-klick) i vyn och i lassopanelen. */
  function visaUrval() {
    vy3d.markeraTrad(lassoTrad);
    const n = lassoTrad.length;
    $('lasso-info').textContent = (n ? `${n} träd markerade.` : 'Inga träd markerade.') + ' Shift-klicka på ett träd för att lägga till eller ta bort det.';
    const nd = lassoTrad.filter(i => trad3d[i] && trad3d[i].dolt).length, nv = n - nd;
    $('lasso-dolj').disabled = !nv;
    $('lasso-dolj').textContent = nv ? `Dölj ${nv} träd` : 'Dölj träden';
    $('lasso-visa').hidden = !nd;
    $('lasso-visa').textContent = `Visa ${nd} dolda`;
  }
  /**
   * Shift-klick på ett träd i 3D-vyn (0.14.4): lägger till det i urvalet, eller tar bort det om
   * det redan är markerat. Ett träd som var valt med vanligt klick följer med in i urvalet.
   */
  function vaxlaUrval(i) {
    if (!vy3d || i == null || !trad3d[i]) return;
    if ($('vy3d-lassopanel').hidden) {
      const forut = tradVal != null && !$('vy3d-trad').hidden ? [tradVal] : [];
      stangTradpanel(); stangTakpanel();
      lassoTrad = forut;
      $('vy3d-lassopanel').hidden = false;
    }
    const k = lassoTrad.indexOf(i);
    if (k >= 0) lassoTrad.splice(k, 1); else lassoTrad.push(i);
    visaUrval();
  }
  function startaLasso() {
    if (!vy3d) return;
    if (lassoYta) lassoYta.remove();
    stangTradpanel(); stangTakpanel();
    lassoTrad = []; vy3d.markeraTrad(null);
    $('lasso-dolj').disabled = true; $('lasso-dolj').textContent = 'Dölj träden'; $('lasso-visa').hidden = true;
    $('lasso-info').textContent = 'Dra en slinga runt träden som ska döljas, eller Shift-klicka på dem ett och ett.';
    $('vy3d-lassopanel').hidden = false;
    $('vy3d-lasso').setAttribute('aria-pressed', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'vy3d-lasso');
    const vag = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.append(vag);
    $('vy3d-yta').append(svg);
    lassoYta = svg;
    let pts = null;
    const lokal = e => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const rita = stang => { vag.setAttribute('d', pts.length ? 'M' + pts.map(p => p.join(' ')).join(' L') + (stang ? ' Z' : '') : ''); };
    let shiftNed = false;
    svg.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault(); svg.setPointerCapture(e.pointerId);
      shiftNed = e.shiftKey;
      pts = [lokal(e)]; rita(false);
    });
    svg.addEventListener('pointermove', e => {
      if (!pts) return;
      const p = lokal(e), q = pts[pts.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 4) { pts.push(p); rita(false); }
    });
    svg.addEventListener('pointerup', () => {
      if (!pts) return;
      const poly = pts; pts = null;
      if (poly.length < 3) { rita(false); return; }
      // Slingan släcks så fort musknappen släpps; de markerade träden visas i stället (0.14.4)
      vag.setAttribute('d', '');
      const b = svg.getBoundingClientRect();
      const inom = vy3d.tradPaSkarm().filter(t => innanfor([t.x - b.left, t.y - b.top], poly)).map(t => t.i);
      // Shift: slingan läggs till det som redan är markerat
      lassoTrad = shiftNed ? [...new Set(lassoTrad.concat(inom))] : inom;
      visaUrval();
      // lassot släpper vyn igen, så att man kan snurra och Shift-klicka på fler träd
      svg.style.pointerEvents = 'none';
    });
  }
  $('vy3d-lasso').addEventListener('click', () => { if (lassoYta) stangLasso(); else startaLasso(); });
  $('lasso-om').addEventListener('click', startaLasso);
  $('lasso-stang').addEventListener('click', stangLasso);
  $('lasso-visa').addEventListener('click', () => { visaTradIgen(lassoTrad.slice()); stangLasso(); });
  $('lasso-dolj').addEventListener('click', () => {
    const s = state.senaste;
    if (!vy3d || !s || !lassoTrad.length) return;
    const val = tradval();
    for (const i of lassoTrad) {
      const orig = (s.tradAlla || s.trad)[i] || (trad3d[i] && trad3d[i].ny ? trad3d[i] : null);
      if (!orig || !trad3d[i]) continue;
      const e = Objektval.valFor(trad3d[i], val);
      e.dolt = true;
      Objektval.sattTrad(val, orig, e);
      trad3d[i] = Objektval.tillampaTrad([orig], val, { medDolda: true }).trad[0];
      vy3d.bytTrad(i, trad3d[i]);
    }
    lager.spara('localStorage', TRADVAL, val);
    objektAndrat();
    stangLasso();
  });
  /** Se dolda (0.16.4, CB): växlar läget där de dolda syns utgråade och kan väljas. */
  $('vy3d-dolda').addEventListener('click', () => {
    if (!vy3d) return;
    const pa = !vy3d.seDolda();
    vy3d.seDolda(pa);
    stangTradpanel(); stangTakpanel();
    if (!pa && lassoTrad.length) stangLasso();
    uppdateraDoldaKnapp();
    if (pa) $('vy3d-hjalp').textContent = 'De dolda träden och husen syns utgråade. Klicka på ett, eller ringa in flera med lassot, och välj Visa.';
    else $('vy3d-hjalp').innerHTML = HJALP3D;
  });
  /** Visar igen träden i (index i trad3d) som är dolda (0.16.4, CB). */
  function visaTradIgen(index) {
    const s = state.senaste;
    if (!vy3d || !s) return;
    const val = tradval();
    for (const i of index) {
      const t = trad3d[i];
      if (!t || !t.dolt) continue;
      const orig = (s.tradAlla || s.trad)[i] || (t.ny ? t : null), e = Objektval.valFor(t, val);
      if (!orig) continue;
      delete e.dolt;
      Objektval.sattTrad(val, orig, e);
      trad3d[i] = Objektval.tillampaTrad([orig], val, { medDolda: true }).trad[0];
      vy3d.bytTrad(i, trad3d[i]);
    }
    lager.spara('localStorage', TRADVAL, val);
    objektAndrat();
  }

  // ------------------------------------------------------------------
  // Modellera i 3D-vyn (0.10.0): volymer med mått, snäpp och länkar. Skissen går tillbaka till
  // state.volymer (och listan under 04 Skiss) och följer med i analyserna nästa gång man skapar.
  // ------------------------------------------------------------------
  // paletten är gemensam med planvyn (0.17.5, HG, js/palett.js)
  document.querySelector('#vy3d-modell [data-palett=bas]').insertAdjacentHTML('beforeend', Palett.knappar(Palett.BAS, 'bas', { tips: x => `${x.tips}${x.ritas === 'klick' ? ': klicka i vyn där den ska stå' : ''}` }));
  document.querySelector('#vy3d-modell [data-palett=tak]').insertAdjacentHTML('beforeend', Palett.knappar(Palett.TAK, 'tak', { av: () => true }));
  $('vy3d-angra').insertAdjacentHTML('beforebegin', Palett.knappar(Palett.VERKTYG, 'verktyg', { av: id => id !== 'mat' }));
  const TYPNAMN = { block: 'Rätblock', cylinder: 'Cylinder', prisma: 'Prisma med tak', polygon: 'Fritt fotavtryck', kblock: 'Block', kcyl: 'Cylinder', ksfar: 'Sfär', kmur: 'Mur', kyta: 'Skiva', kpel: 'Pelare', kpelf: 'Pelare' };
  /** Visar fält som gäller formen (data-for="block prisma …"), döljer de andra. */
  const visaFor = (rot, typ) => rot.querySelectorAll('[data-for]').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(typ); });
  let vantarPlacering = false;
  /** Sol på fasaderna i 3D-vyn (0.15.0): '' (av), 'summa' eller 'topp'; null döljer valet. */
  function satFasadsol3d(lage) {
    const kan = lage != null && vy3d && vy3d.fasadsol() != null;
    $('vy3d-fasadsol-rad').hidden = !kan;
    $('vy3d-fasadskala').hidden = !kan || !lage;
    if (!kan) return;
    vy3d.fasadsol(lage);
    $('vy3d-fasadsol').value = lage;
    if (lage) { const sk = (state.senaste && state.senaste.fasadsol && state.senaste.fasadsol.skala) || Fasadsol.SKALA, [a, b] = sk[lage]; $('vy3d-fasadskala-a').textContent = fmt(a); $('vy3d-fasadskala-b').textContent = `${fmt(b)} ${lage === 'summa' ? 'kWh/m²' : 'W/m²'}`; }
  }
  $('vy3d-fasadsol').addEventListener('change', () => { lager.spara('sessionStorage', 'terrang-3d-fasadsol', $('vy3d-fasadsol').value); satFasadsol3d($('vy3d-fasadsol').value); });
  function skissFran3d(ut) {
    // besked från vyn (0.17.5): ritning, vridning och smartmenyn
    if (ut.typ === 'besked') { $('vy3d-hjalp').textContent = ut.text; return; }
    if (ut.typ === 'andrad') {
      // värdena på fasaderna gäller inte längre (vy3d tar bort dem själv)
      if (state.senaste && state.senaste.fasadsol) state.senaste.fasadsol.inaktuell = true;
      satFasadsol3d(null);
      const fran3d = new Set(ut.volymer.map(v => v.id));
      state.volymer = ut.volymer.map(v => Object.assign({}, v)).concat(utanfor3d.filter(v => !fran3d.has(v.id)));
      if (state.senaste) { state.senaste.volymer = state.volymer.filter(v => v.golv === v.golv && v.golv != null && !utanforUtsnittet(v.fotavtryck, state.utsnitt)).map(v => Object.assign({}, v)); planeraResultatSpara(); }
      sparaVolymer(); ritaVolymer();
      visaAlternativ3d();
    }
    $('vy3d-modellera').setAttribute('aria-pressed', String(ut.redigera));
    $('vy3d-toppvy').setAttribute('aria-pressed', String(ut.toppvy));
    $('vy3d-modell').hidden = !ut.redigera;
    // husets panel står kvar i Skissa (Ersätt, 0.17.0) tills en kropp väljs
    if (ut.redigera && (ut.vald || ut.typ === 'lage')) { stangTakpanel(); stangTradpanel(); }
    $('vy3d-angra').disabled = !ut.kanAngra; $('vy3d-gorom').disabled = !ut.kanGoraOm;
    if (vantarPlacering && !ut.placerar) { vantarPlacering = false; visaLage3d({ lage: vy3d ? vy3d.lage() : 'oversikt' }); }
    $('vy3d-visalage').setAttribute('aria-pressed', String(!ut.redigera));
    if (ut.typ === 'lage' && vy3d) visaLage3d({ lage: vy3d.lage() });
    document.querySelectorAll('#vy3d-modell [data-bas]').forEach(b => b.classList.toggle('pa', vantarPlacering && b.dataset.bas === placerarBas));
    document.querySelector('#vy3d-modell [data-verktyg=mat]').classList.toggle('pa', !!ut.matar);
    visaArea3d(ut.volymer);
    const v = ut.vald, f = $('vy3d-valdform');
    f.hidden = !v;
    $('vy3d-modellhjalp').hidden = !!v;
    // verktygen och taken som går för den valda (0.17.0)
    const tak = v ? Volym3D.takFor(v) : [], last = !!(v && v.last), nyK = !!(v && v.primitiv && Volym3D.nyStil(v.primitiv) && v.primitiv.typ !== 'polygon');
    const gt = v && nyK ? Volym3D.gammaltTak(v) : null;
    const takNu = !v ? null : gt && gt.takform === 'valm' ? 'valm' : nyK ? v.primitiv.tak || 'platt' : v.takform || 'platt';
    document.querySelectorAll('#vy3d-takpalett [data-tak]').forEach(b => {
      // dagens polygon kan bara få de gamla takformerna; valm är en inställning per ände på blocket
      b.disabled = !v || last || !tak.includes(b.dataset.tak);
      b.classList.toggle('pa', !!v && takNu === b.dataset.tak);
    });
    document.querySelectorAll('#vy3d-modell [data-verktyg]').forEach(b => { if (b.dataset.verktyg !== 'mat') b.disabled = !v || (last && !['las', 'kopiera', 'spegla'].includes(b.dataset.verktyg)); });
    const lasK = document.querySelector('#vy3d-modell [data-verktyg=las]');
    lasK.classList.toggle('pa', last); lasK.querySelector('span').textContent = last ? 'Låst' : 'Lås';
    if (!v) return;
    const p = v.primitiv || { typ: 'polygon' }, aktiv = document.activeElement;
    const slag = v.slag === 'pelare' ? (p.typ === 'block' ? 'kpelf' : 'kpel') : nyK ? { block: 'kblock', cylinder: 'kcyl', sfar: 'ksfar', mur: 'kmur', yta: 'kyta' }[p.typ] || p.typ : p.typ;
    visaFor(f, slag);
    const satt = (id, varde) => { if ($(id) !== aktiv) $(id).value = varde; };
    satt('vald-namn', v.namn || '');
    const b0 = Kropp.bta([Object.assign({}, v, { roll: 'projekt' })]);
    // pelaren redovisas utan area (0.17.5.1, HI): den är ingen byggnad
    const pel = v.slag === 'pelare', r = v.rad;
    $('vald-typ').textContent = pel ? `Pelare${r ? ` i en rad med ${r.nx * r.ny - (r.dolda || []).length} pelare (${r.ny} × ${r.nx})` : ''}. Mitten är fästpunkten.${last ? ' Låst.' : ''}`
      : `${TYPNAMN[slag] || TYPNAMN[p.typ] || ''}, ${fmt(Math.abs(Platsanalys.area(v.fotavtryck)))} m² i plan${b0.bta > 0 && b0.vaningar > 1 ? `, BTA ${fmt(b0.bta)} m²` : ''}.${last ? ' Låst.' : ''}`;
    if (pel) {
      satt('vald-pform', p.typ === 'block' ? 'fyrkant' : 'rund');
      satt('vald-rnx', String(r ? r.nx : 1)); satt('vald-rny', String(r ? r.ny : 1));
      satt('vald-rax', decimal(r ? r.ax : 3)); satt('vald-ray', decimal(r ? r.ay : 3));
      const nd = r ? (r.dolda || []).length : 0;
      $('vald-raddold').hidden = !nd;
      $('vald-raddold').textContent = nd ? `${nd === 1 ? 'En pelare är dold' : nd + ' pelare är dolda'}. De syns streckade när en pelare i raden är vald; klicka på en för att visa den igen.` : '';
      $('vald-visaalla').hidden = !nd;
      $('vald-dolj').disabled = !r || r.nx * r.ny - nd < 2;
    }
    satt('vald-roll', v.roll === 'omgivning' ? 'omgivning' : 'projekt');
    $('vald-dela').hidden = v.roll !== 'omgivning' || !biblUrl();
    visaBiblVald(v);
    satt('vald-b', decimal(p.b)); satt('vald-d', decimal(p.d)); satt('vald-diam', decimal(nyK ? p.b : p.diam)); satt('vald-h', decimal(v.takfot));
    satt('vald-n', p.n >= 3 ? String(p.n) : '');
    if (p.typ === 'mur') { satt('vald-tjocklek', decimal(p.tjocklek)); satt('vald-topp', (['mark', 'rak', 'segment'].includes(p.topp) ? p.topp : 'mark')); }
    satt('vald-tak', v.takform || 'platt'); satt('vald-lutning', decimal(v.taklutning, 2));
    // det nya taket: takhöjd och lutning med två decimaler (0.17.0)
    const lut = nyK ? Volym3D.lutningFor(v) : null;
    $('vald-takrad').hidden = !nyK || !(p.tak && p.tak !== 'platt') || !['kblock', 'kcyl'].includes(slag);
    satt('vald-th', decimal(p.th)); satt('vald-klutning', lut == null ? '' : decimal(lut, 2));
    $('vald-klutning').disabled = lut == null;
    $('vald-mansard').hidden = slag !== 'kblock' || p.tak !== 'mansard';
    if (p.mansard) { satt('vald-ml', decimal(p.mansard.nedreLutning, 2)); satt('vald-mb', decimal(p.mansard.nedreBredd)); }
    // ändarna på ett block med takfall: gavel, valm (som takfallen) eller egen lutning, halvvalm och gering
    const andar = slag === 'kblock' && !p.gard && ['sadel', 'pulpet', 'mansard', 'valv'].includes(p.tak);
    $('vald-andar').hidden = !andar && !(slag === 'kblock' && !p.gard);
    const vr = (p.vrid || 0) * Math.PI / 180;
    $('vald-andar').querySelectorAll('[data-ande]').forEach(rad => {
      const i = +rad.dataset.ande, e = (p.gavlar || [])[i] || { form: 'gavel', lutning: 60, start: 0, gering: 0 };
      const ut2 = i ? [Math.cos(vr), Math.sin(vr)] : [-Math.cos(vr), -Math.sin(vr)];
      rad.querySelector('.vy3d-andenamn').textContent = `Ände mot ${Fasadsol.STRECK_NAMN[Fasadsol.vaderstreck((Math.atan2(ut2[0], ut2[1]) * 180 / Math.PI + 360) % 360)]}`;
      const sel = rad.querySelector('[data-af=form]');
      if (sel !== aktiv) sel.value = e.form || 'gavel';
      sel.disabled = !andar;
      rad.querySelectorAll('input[data-af]').forEach(inp => { if (inp !== aktiv) inp.value = inp.dataset.af === 'start' ? decimal((e.start || 0) * 100, 0) : decimal(e[inp.dataset.af] || 0, 2); });
      rad.querySelector('[data-af-rad=lutning]').hidden = !andar || e.form !== 'egen';
      rad.querySelector('[data-af-rad=start]').hidden = !andar || (e.form || 'gavel') === 'gavel';
    });
    $('vald-gard').checked = !!p.gard; $('vald-husdjup-rad').hidden = !p.gard;
    $('vald-skarm').checked = v.slag === 'skarmtak';
    if (p.gard) satt('vald-husdjup', decimal(p.gard.husdjup));
    $('vald-vaningar').placeholder = String(Volym3D.vaningar(Object.assign({}, v, { vaningar: null })));
    satt('vald-vaningar', v.vaningar > 0 ? String(v.vaningar) : '');
    satt('vald-vrid', decimal(p.vrid, 2)); satt('vald-golv', decimal(v.golv));
    $('vald-golvauto').checked = !!p.golvAuto;
    satt('vald-sockel', typeof v.sockel === 'number' && isFinite(v.sockel) ? decimal(v.sockel) : '');
    $('vald-golvtext').textContent = p.golvAuto ? (ut.under ? `Står på ${ut.under}` : 'Står på marken') : 'Ställ på marken eller volymen under';
    const sn = ut.snapp && ut.snapp.typ === 'yta' && ut.snapp.avstand != null && (SITPLAN || ut.snapp.mot !== 'fastighetsgräns') ? ut.snapp : null;
    $('vald-snapp').hidden = !sn;
    if (sn) { $('vald-snapptext').textContent = `Avstånd till ${sn.mot}, m`; satt('vald-avstand', decimal(sn.avstand)); }
    $('vald-grupp').hidden = ut.grupp < 2 || !!v.rad;
    $('vald-grupp').textContent = ut.grupp === 2 ? 'Sitter ihop med en annan volym. De flyttas och vrids tillsammans.' : `Sitter ihop med ${ut.grupp - 1} andra volymer. De flyttas och vrids tillsammans.`;
  }
  /** BYA och BTA för skissens byggnader i projektet, under panelen (0.17.0). */
  function visaArea3d(volymer) {
    const a = Kropp.bta(volymer || []), el = $('vy3d-area');
    el.hidden = !(a.bya > 0);
    if (a.bya > 0) el.textContent = `Byggnaderna i projektet: BYA ${fmt(a.bya)} m², BTA ${fmt(a.bta)} m²${a.vaningar > 1 ? ` (upp till ${a.vaningar} våningar)` : ''}. Våningarna är uppskattade ur vägghöjden, 3 m per våning, där inget är satt. Omgivningen räknas inte.`;
  }
  /** Visa och Skissa (0.17.0): i Visa går inget att ändra. */
  function satSkissa3d(pa) {
    if (!vy3d) return;
    pa = vy3d.modellera(!!pa);
    visaLage3d({ lage: vy3d.lage() });
    if (pa) {
      stangLasso();
      // skissen ska synas när man skissar
      const b = document.querySelector('[data-lager3d=skiss]');
      if (b) b.setAttribute('aria-pressed', 'true');
      lager.spara('sessionStorage', 'terrang-3d-dolda', (lager.las('sessionStorage', 'terrang-3d-dolda') || []).filter(n => n !== 'skiss'));
    }
  }
  $('vy3d-modellera').addEventListener('click', () => satSkissa3d(true));
  $('vy3d-visalage').addEventListener('click', () => satSkissa3d(false));
  $('vy3d-toppvy').addEventListener('click', () => { if (vy3d) vy3d.toppvy(!vy3d.toppvy()); });
  // paletten: en ny kropp placeras med ett klick i vyn
  let placerarBas = null;
  document.querySelectorAll('#vy3d-modell [data-bas]').forEach(b => b.addEventListener('click', () => {
    if (!vy3d) return;
    if (vantarPlacering && placerarBas === b.dataset.bas) { vy3d.avbryt(false); vantarPlacering = false; placerarBas = null; skissFran3d({ typ: 'val', redigera: true, volymer: vy3d.volymer(), vald: null, kanAngra: true, kanGoraOm: false }); return; }
    vantarPlacering = true; placerarBas = b.dataset.bas;
    vy3d.nyVolym({ bas: b.dataset.bas });
    const ritas = Palett.ritas(b.dataset.bas);
    $('vy3d-hjalp').textContent = ritas === 'linje' ? 'Klicka murens punkter. Skriv en längd och Enter för en punkt i pekarens riktning. Enter eller dubbelklick avslutar; Esc tar bort senaste punkten. Punkterna fäster mot hörn, kanter (parallellt och vinkelrätt) och 45°; Shift 15°, Alt fritt.'
      : ritas === 'yta' ? 'Klicka hörnen. Skriv en längd och Enter för ett hörn i pekarens riktning. Klicka på första hörnet eller tryck Enter för att stänga; Esc tar bort senaste hörnet. Hörnen fäster mot hörn, kanter och 45°; Shift 15°, Alt fritt.'
        : 'Klicka i vyn där kroppen ska stå. Den snäpper mot andra kroppar, hus och gränser; Alt utan snäpp. Esc avbryter.';
  }));
  document.querySelectorAll('#vy3d-takpalett [data-tak]').forEach(b => b.addEventListener('click', () => {
    if (!vy3d || !vy3d.vald()) return;
    const v = vy3d.vald();
    if (v.primitiv && Volym3D.nyStil(v.primitiv) && v.primitiv.typ !== 'polygon') vy3d.andraVald({ tak: b.dataset.tak });
    else if (v.primitiv && v.primitiv.typ === 'polygon') vy3d.andraVald({ takform: b.dataset.tak });
    else vy3d.andraVald({ tak: b.dataset.tak });
  }));
  document.querySelectorAll('#vy3d-modell [data-verktyg]').forEach(b => b.addEventListener('click', () => {
    if (!vy3d) return;
    const vk = b.dataset.verktyg, v = vy3d.vald();
    if (vk === 'vrid') { if (v && vy3d.vrid()) $('vy3d-hjalp').textContent = 'Vrid: klicka vridpunkten. Hörnen fäster. Esc avbryter.'; return; }
    if (vk === 'mat') { vy3d.mat(!vy3d.mat()); if (vy3d.mat()) $('vy3d-hjalp').textContent = 'Klicka två punkter. Hörnen på kropparna fäster; Alt utan. M eller Esc slutar.'; else visaLage3d({ lage: vy3d.lage() }); return; }
    if (!v) return;
    if (vk === 'kopiera') vy3d.kopieraVald();
    else if (vk === 'spegla') vy3d.speglaVald();
    else if (vk === 'las') vy3d.lasVald();
    else if (vk === 'tabort') vy3d.taBortVald();
    else if (vk === 'forena') {
      const n = vy3d.forenaVald();
      $('vy3d-hjalp').textContent = n > 0 ? `Förenad med ${n === 1 ? 'en kropp' : n + ' kroppar'} som den rör vid. De flyttas och vrids tillsammans.` : n < 0 ? 'Uppdelad igen.' : 'Kroppen rör inte vid någon annan. Lägg dem an mot varandra först.';
    } else if (vk === 'stapla') {
      // ett mindre block mitt på den valda; det står på dess tak (golvet följer underlaget)
      const p = v.primitiv || {}, B = p.b || p.diam || 8, D = p.d || B;
      const c = v.primitiv ? [p.x, p.y] : Volym3D.tyngdpunkt(v.fotavtryck);
      vy3d.nyVolym({ bas: 'block', b: Math.max(1, Math.round(B * 0.6 * 10) / 10), d: Math.max(1, Math.round(D * 0.6 * 10) / 10), hojd: 3, vrid: p.vrid || 0 }, { x: c[0], y: c[1] });
    }
  }));
  $('vy3d-angra').addEventListener('click', () => vy3d && vy3d.angra());
  $('vy3d-gorom').addEventListener('click', () => vy3d && vy3d.gorOm());
  const VALDFALT = { 'vald-namn': 'namn', 'vald-b': 'b', 'vald-d': 'd', 'vald-diam': 'diam', 'vald-h': 'hojd', 'vald-tak': 'takform', 'vald-lutning': 'lutning', 'vald-vrid': 'vrid', 'vald-golv': 'golv',
    'vald-th': 'th', 'vald-klutning': 'lutning', 'vald-roll': 'roll', 'vald-tjocklek': 'tjocklek', 'vald-topp': 'topp' };
  Object.entries(VALDFALT).forEach(([id, falt]) => $(id).addEventListener('change', () => {
    if (!vy3d) return;
    const el = $(id), varde = ['namn', 'takform', 'roll', 'topp'].includes(falt) ? el.value : tal(el.value);
    if (typeof varde === 'number' && !isFinite(varde)) return;
    vy3d.andraVald({ [falt]: varde });
  }));
  $('vald-n').addEventListener('change', e => { if (vy3d) { const n = tal(e.target.value); vy3d.andraVald({ n: isFinite(n) ? n : 0 }); } });
  // pelaren och pelarraden (0.17.5.1, HI)
  $('vald-pform').addEventListener('change', e => { if (vy3d) vy3d.andraVald({ form: e.target.value }); });
  ['vald-rnx', 'vald-rny', 'vald-rax', 'vald-ray'].forEach(id => $(id).addEventListener('change', () => {
    if (!vy3d) return;
    const r = { nx: tal($('vald-rnx').value), ny: tal($('vald-rny').value), ax: tal($('vald-rax').value), ay: tal($('vald-ray').value) };
    Object.keys(r).forEach(k => { if (!isFinite(r[k]) || !(r[k] > 0)) delete r[k]; });
    vy3d.andraVald({ rad: r });
  }));
  $('vald-dolj').addEventListener('click', () => { if (vy3d) vy3d.andraVald({ dolj: true }); });
  $('vald-visaalla').addEventListener('click', () => { if (vy3d) vy3d.andraVald({ visa: 'alla' }); });
  $('vald-vaningar').addEventListener('change', e => { if (vy3d) { const n = tal(e.target.value); vy3d.andraVald({ vaningar: isFinite(n) && n > 0 ? n : null }); } });
  ['vald-ml', 'vald-mb'].forEach(id => $(id).addEventListener('change', () => { if (vy3d) vy3d.andraVald({ mansard: { nedreLutning: tal($('vald-ml').value), nedreBredd: tal($('vald-mb').value) } }); }));
  $('vald-skarm').addEventListener('change', e => { if (vy3d) vy3d.andraVald({ skarmtak: e.target.checked }); });
  $('vald-gard').addEventListener('change', e => { if (vy3d) vy3d.andraVald({ gard: e.target.checked ? { husdjup: tal($('vald-husdjup').value) } : false }); });
  $('vald-husdjup').addEventListener('change', e => { if (vy3d) vy3d.andraVald({ gard: { husdjup: tal(e.target.value) } }); });
  $('vald-andar').querySelectorAll('[data-ande]').forEach(rad => rad.querySelectorAll('[data-af]').forEach(el => el.addEventListener('change', () => {
    if (!vy3d) return;
    const g = { i: +rad.dataset.ande }, f = el.dataset.af;
    if (f === 'form') g.form = el.value;
    else { const x = tal(el.value); if (!isFinite(x)) return; g[f] = f === 'start' ? x / 100 : x; }
    vy3d.andraVald({ gavel: g });
  })));
  // sockeln (0.17.7): tomt = ner till marken, annars djupet under FG
  $('vald-sockel').addEventListener('change', e => { if (!vy3d) return; const x = tal(e.target.value); vy3d.andraVald({ sockel: String(e.target.value).trim() && isFinite(x) ? x : null }); });
  $('vald-golvauto').addEventListener('change', e => { if (vy3d && e.target.checked) vy3d.andraVald({ golvAuto: true }); else if (vy3d) vy3d.andraVald({ golv: tal($('vald-golv').value) }); });
  $('vald-avstand').addEventListener('change', e => { const m = tal(e.target.value); if (vy3d && isFinite(m)) vy3d.avstand(m); });
  // Enter i ett fält ändrar direkt utan att skicka formuläret
  $('vy3d-valdform').addEventListener('submit', e => e.preventDefault());

  $('vy3d-konturer').addEventListener('click', () => {
    if (!vy3d) return;
    const pa = vy3d.konturer(!vy3d.konturer());
    $('vy3d-konturer').setAttribute('aria-pressed', String(!!pa));
    lager.spara('localStorage', 'terrang-3d-konturer', !!pa);
  });
  $('vy3d-tradniva').addEventListener('change', e => {
    if (!vy3d) return;
    const n = vy3d.tradniva(e.target.value);
    lager.spara('localStorage', 'terrang-3d-trad', n);
  });
  $('vy3d-aterstall').addEventListener('click', () => { if (vy3d) vy3d.aterstall(); });
  /** Flytta: vanlig dragning flyttar vyn i stället för att snurra. Valet gäller så länge sidan är öppen. */
  let dragLage3d = 'snurra';
  $('vy3d-flytta').addEventListener('click', () => {
    dragLage3d = dragLage3d === 'flytta' ? 'snurra' : 'flytta';
    if (vy3d) vy3d.dragLage(dragLage3d);
    $('vy3d-flytta').setAttribute('aria-pressed', String(dragLage3d === 'flytta'));
  });
  $('vy3d-overdriv').addEventListener('click', () => {
    if (!vy3d) return;
    const f = vy3d.overdriv() === 1 ? 2 : 1;
    vy3d.overdriv(f); if ($('vy3d-faktor')) $('vy3d-faktor').textContent = String(f);
  });

  // Ögonhöjd (0.9.0): klicka på marken, gå med tangenterna eller spaken
  const pekskarm = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  $('vy3d-val').addEventListener('click', () => {
    const ut = $('vy3d-huvud').classList.toggle('utfalld');
    $('vy3d-val').setAttribute('aria-expanded', String(ut));
    $('vy3d-val').textContent = ut ? 'Dölj val' : 'Val';
  });
  function visaLage3d({ lage }) {
    $('vy3d-huvud').dataset.lage = lage;
    $('vy3d-ogon').setAttribute('aria-pressed', String(lage !== 'oversikt'));
    $('vy3d-ogon').textContent = lage === 'oversikt' ? 'Ögonhöjd' : 'Tillbaka';
    $('vy3d-flytta').hidden = lage === 'ogon';
    $('vy3d-overdriv').hidden = lage === 'ogon';
    const h = $('vy3d-hjalp');
    if (lage === 'valj') h.textContent = pekskarm() ? 'Tryck på marken där du vill stå.' : 'Klicka på marken där du vill stå. Esc avbryter.';
    else if (lage === 'ogon') h.textContent = pekskarm()
      ? 'Gå med spaken, längst ut springer du. Dra för att titta runt. Tillbaka tar dig upp igen.'
      : 'Gå med W A S D eller pilarna, skift springer. Dra med musen för att titta runt. Esc eller Tillbaka går upp igen.';
    else if (vy3d && vy3d.modellera()) h.textContent = 'Skissa: vänster väljer, flyttar och drar i handtagen. Mitthjulet panorerar, Shift + mitthjulet snurrar, scrolla för att zooma. M mäter, J förenar, Ctrl+D kopierar.';
    else h.innerHTML = HJALP3D.replace(/(<span id="vy3d-faktor">)\d+/, `$1${vy3d ? vy3d.overdriv() : 1}`);
  }
  $('vy3d-ogon').addEventListener('click', () => { if (vy3d) vy3d.ogonhojd(); });

  // Skuggor (0.9.0): datum och tid, snabbval och uppspelning över dagen
  const tvaSiffror = n => String(n).padStart(2, '0');
  /** Tidpunkten (ms) som datumet och reglaget visar. Förval: i dag kl. 12, sparat så länge fliken är öppen. */
  function soltid3d() {
    if (!$('vy3d-datum').value) {
      const sparad = lager.las('sessionStorage', 'terrang-3d-soltid');
      const l = Sol.lokal(typeof sparad === 'number' ? sparad : Date.now());
      $('vy3d-datum').value = `${l.ar}-${tvaSiffror(l.man)}-${tvaSiffror(l.dag)}`;
      if (typeof sparad === 'number') $('vy3d-tid').value = String(l.tim * 60 + l.min);
    }
    const [ar, man, dag] = $('vy3d-datum').value.split('-').map(Number), min = +$('vy3d-tid').value;
    $('vy3d-tidtext').textContent = `${tvaSiffror(Math.floor(min / 60))}:${tvaSiffror(min % 60)}`;
    return Sol.lokalTillMs(ar, man, dag, Math.floor(min / 60), min % 60);
  }
  function uppdateraSol3d() {
    const ms = soltid3d();
    lager.spara('sessionStorage', 'terrang-3d-soltid', ms);
    if (!vy3d) return;
    const p = vy3d.soltid(ms);
    if (!p) return;
    $('vy3d-solinfo').textContent = p.h > 0
      ? `Solhöjd ${Math.round(p.h)}°, azimut ${Math.round(p.az)}°`
      : 'Solen är under horisonten.';
  }
  function satSkuggor3d(pa) {
    if (!vy3d || vy3d.skuggor() == null) return;
    vy3d.skuggor(pa);
    $('vy3d-skuggor').setAttribute('aria-pressed', String(pa));
    $('vy3d-sol').hidden = !pa;
    lager.spara('sessionStorage', 'terrang-3d-skuggor', pa);
    if (pa) uppdateraSol3d(); else stoppaUppspelning();
  }
  $('vy3d-skuggor').addEventListener('click', () => satSkuggor3d(!vy3d.skuggor()));
  $('vy3d-datum').addEventListener('change', uppdateraSol3d);
  $('vy3d-tid').addEventListener('input', uppdateraSol3d);
  document.querySelectorAll('[data-solhandelse]').forEach(b => b.addEventListener('click', () => {
    const ar = +($('vy3d-datum').value.split('-')[0]) || new Date().getFullYear();
    const l = Sol.lokal(Sol.solhandelse(ar, b.dataset.solhandelse));
    $('vy3d-datum').value = `${l.ar}-${tvaSiffror(l.man)}-${tvaSiffror(l.dag)}`;
    uppdateraSol3d();
  }));
  $('vy3d-tradskuggor').addEventListener('click', () => {
    if (!vy3d) return;
    const pa = vy3d.tradskuggor(!vy3d.tradskuggor());
    $('vy3d-tradskuggor').setAttribute('aria-pressed', String(!!pa));
  });
  /** Spela dagen: från soluppgång till solnedgång på 20 sekunder, om och om igen. */
  let spelar = null;
  function stoppaUppspelning() {
    if (spelar) cancelAnimationFrame(spelar.id);
    spelar = null;
    $('vy3d-spela').setAttribute('aria-pressed', 'false');
    $('vy3d-spela').textContent = 'Spela dagen';
  }
  $('vy3d-spela').addEventListener('click', () => {
    if (spelar) { stoppaUppspelning(); return; }
    const [ar, man, dag] = $('vy3d-datum').value.split('-').map(Number);
    let start = 0, slut = 1435;
    try {
      const m = utsnittsMitt(), d = Sol.dagdata(ar, man, dag, m.lat, m.lon), l = ms => { const t = Sol.lokal(ms); return t.tim * 60 + t.min; };
      if (d.upp && d.ned) { start = Math.floor(l(d.upp) / 5) * 5; slut = Math.ceil(l(d.ned) / 5) * 5; }
    } catch (e) { console.error(e); }
    let min = +$('vy3d-tid').value;
    if (min < start || min >= slut) min = start;
    const minPerSek = (slut - start) / 20;
    let forra = performance.now();
    spelar = { id: 0 };
    $('vy3d-spela').setAttribute('aria-pressed', 'true');
    $('vy3d-spela').textContent = 'Pausa';
    const steg = nu => {
      if (!spelar) return;
      min += (nu - forra) / 1000 * minPerSek; forra = nu;
      if (min > slut) min = start;
      $('vy3d-tid').value = String(Math.round(min / 5) * 5);
      uppdateraSol3d();
      spelar.id = requestAnimationFrame(steg);
    };
    spelar.id = requestAnimationFrame(steg);
  });

  // Spara bild (0.9.0): PNG i flera gånger skärmens storlek, eller fyra bilder för AI i en zip
  async function sparaBild3d(ai) {
    if (!vy3d) return;
    const knapp = $(ai ? 'vy3d-ai' : 'vy3d-bild'), text = knapp.textContent;
    knapp.disabled = true; knapp.textContent = 'Sparar …';
    try {
      await new Promise(ok => setTimeout(ok, 30));   // låt knappen visa att det arbetar
      // utan konto (0.17.10, JJ): upplysningen före sparandet, och märkningen i bilderna (JI)
      if (state.puMarkning && !window.confirm(state.puMarkning + '\n\nSpara bilden?')) return;
      const b = await vy3d.bilder({ skala: +$('vy3d-skala').value || 3, ai });
      if (state.puMarkning) for (const k of ['farg', 'lera', 'kanter', 'djup'])
        if (b[k]) b[k] = new Blob([Pu.pngText(await b[k].arrayBuffer(), 'Copyright', state.puMarkning)], { type: 'image/png' });
      const namn = slug($('projekt').value) || 'hojdkurvor';
      if (!ai) { laddaNer(b.farg, `${namn}_3d.png`); return; }
      const zip = new JSZip();
      zip.file(`${namn}_3d_farg.png`, b.farg);
      zip.file(`${namn}_3d_lera.png`, b.lera);
      zip.file(`${namn}_3d_kanter.png`, b.kanter);
      zip.file(`${namn}_3d_djup.png`, b.djup);
      const sol = vy3d.skuggor() ? vy3d.soltid() : null;
      zip.file(`${namn}_3d_las_mig.txt`, [
        `Bilder ur 3D-vyn i Höjdkurvor ${window.HOJDKURVOR.version}, ${b.bredd} × ${b.hojd} px.`,
        'Alla fyra visar samma vy och kan läggas på varandra.', '',
        '_farg.png    Vyn som på skärmen, utan knappar.',
        '_lera.png    Lermodell: allt vitt, utan linjer' + (sol ? ', med skuggorna.' : '.'),
        '_kanter.png  Kantlinjer, svart på vitt, där djupet hoppar eller ytan byter riktning.',
        '_djup.png    Djupkarta: nära är ljust, långt bort mörkt, himlen svart (skala efter 1/avstånd).', '',
        sol && sol.h > 0 ? `Skuggor: ${$('vy3d-datum').value} kl. ${$('vy3d-tidtext').textContent}, solhöjd ${Math.round(sol.h)}°, azimut ${Math.round(sol.az)}°.` : 'Skuggor: av.',
        '', 'Underlag: Lantmäteriet (CC BY 4.0).', ...(state.puMarkning ? [state.puMarkning] : []), ''].join('\r\n'));
      laddaNer(await zip.generateAsync({ type: 'blob' }), `${namn}_3d_ai.zip`);
    } catch (e) {
      console.error(e);
      $('vy3d-hjalp').textContent = 'Bilden kunde inte sparas: ' + e.message;
    } finally { knapp.disabled = false; knapp.textContent = text; }
  }
  $('vy3d-bild').addEventListener('click', () => sparaBild3d(false));
  $('vy3d-ai').addEventListener('click', () => sparaBild3d(true));

  // ------------------------------------------------------------------
  // Start
  // ------------------------------------------------------------------
  ritaValjare();
  if (!valjBakgrund(lager.las('localStorage', 'terrang-bakgrund') || 'osm', true)) valjBakgrund('osm', true);
  ritaSektioner();
  ritaHorPunkt();
  ritaVolymer();
  ['anv', 'losen'].forEach(id => $(id).addEventListener('change', () => { if (state.bakgrund === 'lm') valjBakgrund('lm', true); }));
  const franLankProj = lasProjektlank();
  visaSteg(franLankProj ? 'plats' : (lager.las('sessionStorage', 'terrang-steg') || 'plats'));
  satMobil(mobilVald());
  sammanfatta();
  startaProjekt(franLankProj).then(() => {
    // mobilvyn utan område: tillbaka där kartan var förra gången (0.16.4, DT)
    const v = lager.las('localStorage', 'terrang-mobil-vy');
    if (document.body.classList.contains('mobilflode') && !state.utsnitt && v && isFinite(v.lat) && isFinite(v.lng) && isFinite(v.z)) karta.setView([v.lat, v.lng], v.z);
  }, e => { console.error(e); throw e; });
})();
