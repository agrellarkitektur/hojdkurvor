// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * 3D-förhandsvisning av utsnittet: terrängen (med ortofoto om det finns), höjdkurvor, träd, befintliga byggnader,
 * fastighetsgränser, vägar och skissade volymer. Varje lager kan slås av och på (0.7.0).
 * three.js (vendor/three/three.module.min.js) laddas först när vyn öppnas.
 * Egen enkel styrning: dra för att snurra, scrolla eller nyp för att zooma, högerdra, skift-dra eller
 * dra med två fingrar för att flytta (0.8.0). Läget Flytta gör vanlig dragning till flyttning (0.8.1).
 * Återställ vy (knappen) tar kameran tillbaka; dubbelklick gör det inte längre (0.17.6).
 *
 * 0.9.0: skuggor efter solens läge (js/sol.js, samma beräkning som skuggstudien i PDF:en), konturer på
 * byggnaderna, färg på befintliga byggnader och skissen, trädmodeller (js/trad3d.js) i två nivåer,
 * ögonhöjd (gå med WASD eller spaken på mobilen) och bilder i högre upplösning, också för AI (js/bild3d.js).
 *
 * 0.9.1: färg på konturerna och fastighetsgränserna, takformer ur laserdatan (Byggnad.takmodell),
 * realistiska träd med lövkort och ögonhöjd utan pekarlås (musen syns hela tiden).
 */
(function () {
  'use strict';
  let THREEP = null;
  const skriptUrl = document.currentScript ? document.currentScript.src : location.href;
  const RAD = Math.PI / 180;
  const OGONHOJD = 1.6, GA = 4, SPRINGA = 14;   // meter, meter per sekund

  async function visa(yta, data) {
    const THREE = await (THREEP = THREEP || import(new URL('../vendor/three/three.module.min.js', skriptUrl).href));
    yta.innerHTML = '';
    yta.classList.remove('skissar');   // 0.17.2: ramen från förra Skissa följde annars med när vyn öppnades igen
    const mobil = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const pekskarm = mobil || (navigator.maxTouchPoints || 0) > 0;
    const W = () => yta.clientWidth || 800, H = () => yta.clientHeight || 600;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(W(), H());
    // skuggorna räknas bara om när något har ändrats (solen, lagren, träden), inte varje bild
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    yta.append(renderer.domElement);
    const scen = new THREE.Scene();
    const bakgrund = new THREE.Color(data.bakgrund || '#f0eee9');
    scen.background = bakgrund;
    const g = data.rutnat, r = data.utsnitt;
    const cx = (r.xmin + r.xmax) / 2, cy = (r.ymin + r.ymax) / 2;
    // höjdnivå: lägsta punkten i utsnittet
    let zmin = Infinity, zmax = -Infinity;
    for (const v of g.z) if (v === v) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
    let faktor = 1;
    const grupp = new THREE.Group();
    scen.add(grupp);
    const skuggaOm = () => { renderer.shadowMap.needsUpdate = true; };
    // lager som kan slås av och på: namn → grupp
    const lager = {};
    const nyttLager = namn => { const l = new THREE.Group(); l.name = namn; grupp.add(l); lager[namn] = l; return l; };
    /** Markhöjden i (x, y) ur rutnätet, bilinjärt. */
    const markZ = (x, y) => {
      const fi = Math.max(0, Math.min(g.W - 1.001, (x - g.x0) / g.s)), fj = Math.max(0, Math.min(g.H - 1.001, (g.y1 - y) / g.s));
      const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
      const z = (a, b) => { const q = g.z[b * g.W + a]; return q === q ? q : zmin; };
      return (z(i, j) * (1 - u) + z(i + 1, j) * u) * (1 - v) + (z(i, j + 1) * (1 - u) + z(i + 1, j + 1) * u) * v;
    };
    /** Markens höjd i scenen (med överdriften) under scenpunkten (x, z). */
    const markScen = (x, z) => (markZ(x + cx, -z + cy) - zmin) * faktor;
    /** Linjer draperade på marken (tätare punkter än rutnätet), lyfta lyft meter. */
    const draperade = (linjer, farg, lyft) => {
      const p = [], steg = Math.max(0.5, g.s);
      for (const pts of linjer) for (let n = 0; n + 1 < pts.length; n++) {
        const [xa, ya] = pts[n], [xb, yb] = pts[n + 1];
        const delar = Math.max(1, Math.ceil(Math.hypot(xb - xa, yb - ya) / steg));
        for (let d = 0; d < delar; d++) {
          const t0 = d / delar, t1 = (d + 1) / delar;
          const x0 = xa + (xb - xa) * t0, y0 = ya + (yb - ya) * t0, x1 = xa + (xb - xa) * t1, y1 = ya + (yb - ya) * t1;
          p.push(x0 - cx, markZ(x0, y0) - zmin + lyft, -(y0 - cy), x1 - cx, markZ(x1, y1) - zmin + lyft, -(y1 - cy));
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: farg }));
    };

    // terräng: glesa till högst ~250 000 noder
    let k = 1;
    while (Math.ceil(g.W / k) * Math.ceil(g.H / k) > 250000) k++;
    const nx = Math.floor((g.W - 1) / k) + 1, ny = Math.floor((g.H - 1) / k) + 1;
    const pos = new Float32Array(nx * ny * 3), farg = new Float32Array(nx * ny * 3);
    const mark = new THREE.Color(data.mark || '#8f4f22'), ljus = new THREE.Color('#e9e4da');
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = (j * k) * g.W + i * k, z = g.z[q] === g.z[q] ? g.z[q] : zmin;
      const n = j * nx + i;
      pos[n * 3] = g.x0 + i * k * g.s - cx; pos[n * 3 + 1] = z - zmin; pos[n * 3 + 2] = -(g.y1 - j * k * g.s - cy);
      const t = zmax > zmin ? (z - zmin) / (zmax - zmin) : 0, c = ljus.clone().lerp(mark, 0.15 + 0.35 * t);
      farg[n * 3] = c.r; farg[n * 3 + 1] = c.g; farg[n * 3 + 2] = c.b;
    }
    const idx = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(farg, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const markMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
    const terrang = new THREE.Mesh(geo, markMat);
    terrang.castShadow = terrang.receiveShadow = true;
    grupp.add(terrang);

    // ortofoto som textur: o.x0, o.y1 = bildens övre vänstra hörn, o.bredd × o.hojd i meter
    let ortoMat = null;
    if (data.ortofoto && data.ortofoto.canvas) {
      const o = data.ortofoto, max = Math.min(4096, renderer.capabilities.maxTextureSize || 4096);
      let src = o.canvas;
      if (Math.max(src.width, src.height) > max) {
        const f = max / Math.max(src.width, src.height), c = document.createElement('canvas');
        c.width = Math.max(1, Math.floor(src.width * f)); c.height = Math.max(1, Math.floor(src.height * f));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        src = c;
      }
      const uv = new Float32Array(nx * ny * 2);
      for (let n = 0; n < nx * ny; n++) {
        const X = pos[n * 3] + cx, Y = -pos[n * 3 + 2] + cy;
        uv[n * 2] = (X - o.x0) / o.bredd; uv[n * 2 + 1] = 1 - (o.y1 - Y) / o.hojd;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const tex = new THREE.CanvasTexture(src);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      ortoMat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
      terrang.material = ortoMat;
    }

    // utsnittets ram
    const ramPts = [[r.xmin, r.ymin], [r.xmax, r.ymin], [r.xmax, r.ymax], [r.xmin, r.ymax], [r.xmin, r.ymin]].map(([x, y]) => {
      const i = Math.round((x - g.x0) / g.s), j = Math.round((g.y1 - y) / g.s), z = g.z[Math.min(g.H - 1, Math.max(0, j)) * g.W + Math.min(g.W - 1, Math.max(0, i))];
      return new THREE.Vector3(x - cx, (z === z ? z : zmin) - zmin + 0.2, -(y - cy));
    });
    grupp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ramPts), new THREE.LineBasicMaterial({ color: data.ram || '#1d4f8c' })));

    // ------------------------------------------------------------------
    // Träd: gran, tall eller lövträd efter formen, enkla eller detaljerade (0.9.0).
    // De detaljerade har flera varianter per art (0.10.0), en InstancedMesh per typ.
    // ------------------------------------------------------------------
    const Trad3D = window.Trad3D;
    // ett träd i scenen; dolt (0.11.0) = användaren har dolt det, det ritas inte men finns kvar så att det kan visas igen
    const tradIScen = t => {
      const v = Trad3D ? Trad3D.variation(t) : { vrid: 0, ljus: 1 };
      // ett eget träd från planvyn har ingen markhöjd: den tas ur rutnätet (0.16.7, EZ)
      const zm = t.zMark != null ? t.zMark : t.mark != null ? t.mark : markZ(t.x, t.y);
      return { x: t.x - cx, z: -(t.y - cy), b: zm - zmin, h: Math.max(1, t.hojd), kr: Math.max(1, t.krona),
        art: Trad3D ? Trad3D.art(t) : 'lov', typ: Trad3D ? Trad3D.typ(t) : 'lov', vrid: v.vrid, ljus: v.ljus, dolt: !!t.dolt };
    };
    const trad = (data.trad || []).map(tradIScen);
    const tradMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const NIVAER = ['enkel', 'detaljerad'];
    const tradMesh = { enkel: {}, detaljerad: {} };   // nivå → art eller typ → InstancedMesh
    let tradniva = data.tradniva === 'detaljerad' || data.tradniva === 'realistisk' ? 'detaljerad' : 'enkel', tradskugga = data.tradskuggor !== false;
    let tradLager = trad.length && Trad3D ? nyttLager('trad') : null;
    const instanser = (geo, mat, antal) => {
      const im = new THREE.InstancedMesh(geo, mat, antal);
      im.count = 0; im.castShadow = tradskugga; im.receiveShadow = true;
      im.frustumCulled = false;
      tradLager.add(im);
      return im;
    };
    const geometri = m => {
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
      tg.setAttribute('normal', new THREE.BufferAttribute(m.norm, 3));
      tg.setAttribute('color', new THREE.BufferAttribute(m.farg, 3));
      return tg;
    };
    /** Ser till att det finns en mesh för nivån och typen (eller arten) med plats för minst antal träd. */
    const tradMeshFor = (niva, nyckel, antal) => {
      const im = tradMesh[niva][nyckel];
      if (im && im.instanceMatrix.count >= antal) return im;
      if (im) { tradLager.remove(im); im.geometry.dispose(); im.dispose(); }
      return (tradMesh[niva][nyckel] = instanser(geometri(Trad3D.modell(nyckel, niva)), tradMat, Math.max(antal, im ? Math.ceil(im.instanceMatrix.count * 1.5) : antal)));
    };
    const allaTradMesh = () => Object.values(tradMesh.enkel).concat(Object.values(tradMesh.detaljerad));
    // Se dolda (0.16.4, CB): dolda träd och hus visas utgråade och går att välja, så att de kan visas igen en och en
    let seDolda = false;
    const doldMat = new THREE.MeshBasicMaterial({ color: '#8c9196', transparent: true, opacity: 0.35, depthWrite: false });
    const spokTrad = {};
    const spokTradMesh = (art, antal) => {
      const im = spokTrad[art];
      if (im && im.instanceMatrix.count >= antal) return im;
      if (im) { tradLager.remove(im); im.geometry.dispose(); im.dispose(); }
      const ny = new THREE.InstancedMesh(geometri(Trad3D.modell(art, 'enkel')), doldMat, Math.max(antal, 16));
      ny.count = 0; ny.castShadow = false; ny.receiveShadow = false; ny.frustumCulled = false; ny.renderOrder = 5;
      tradLager.add(ny);
      return (spokTrad[art] = ny);
    };
    // detaljerade träd närmast kameran, enkla längre bort (mobilen orkar färre)
    const MAX_NARA = mobil ? 600 : 4000, NARA_MOBIL = 250;
    let tradPlats = null;
    const placeraTrad = () => {
      if (!tradLager) return;
      const kp = aktivKam().position, m = new THREE.Matrix4(), q = new THREE.Quaternion(), ax = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
      const nara = new Set();
      if (tradniva !== 'enkel') {
        // i toppvyn räknas avståndet från mitten av det som syns
        const fran = toppvy ? mal : kp;
        const avst = trad.map((t, i) => [t.dolt ? Infinity : Math.hypot(t.x - fran.x, t.z - fran.z), i]).sort((a, b) => a[0] - b[0]);
        for (let n = 0; n < Math.min(MAX_NARA, avst.length); n++) { if (mobil && avst[n][0] > NARA_MOBIL) break; nara.add(avst[n][1]); }
      }
      // först hur många av varje sort, så att varje mesh har plats
      const sort = trad.map((t, i) => (t.dolt ? null : nara.has(i) ? ['detaljerad', t.typ] : ['enkel', t.art]));
      const behov = new Map();
      sort.forEach(k => { if (k) behov.set(k.join(':'), (behov.get(k.join(':')) || 0) + 1); });
      for (const [k, n] of behov) { const [niva, nyckel] = k.split(':'); tradMeshFor(niva, nyckel, n); }
      const raknare = new Map();
      trad.forEach((t, i) => {
        if (!sort[i]) return;
        const im = tradMesh[sort[i][0]][sort[i][1]];
        const n = raknare.get(im) || 0; raknare.set(im, n + 1);
        m.compose(new THREE.Vector3(t.x, t.b, t.z), q.setFromAxisAngle(ax, t.vrid), new THREE.Vector3(t.kr, t.h, t.kr));
        im.setMatrixAt(n, m); im.setColorAt(n, c.setScalar(t.ljus));
      });
      for (const im of allaTradMesh()) {
        im.count = raknare.get(im) || 0;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      // de dolda som spöken när Se dolda är på
      const spok = seDolda ? trad.filter(t => t.dolt) : [];
      const perArt = new Map();
      spok.forEach(t => { if (!perArt.has(t.art)) perArt.set(t.art, []); perArt.get(t.art).push(t); });
      for (const art of new Set([...Object.keys(spokTrad), ...perArt.keys()])) {
        const lista = perArt.get(art) || [];
        if (!lista.length && !spokTrad[art]) continue;
        const im = spokTradMesh(art, lista.length);
        lista.forEach((t, n) => { m.compose(new THREE.Vector3(t.x, t.b, t.z), q.setFromAxisAngle(ax, t.vrid), new THREE.Vector3(t.kr, t.h, t.kr)); im.setMatrixAt(n, m); });
        im.count = lista.length; im.instanceMatrix.needsUpdate = true;
      }
      tradPlats = kp.clone();
      skuggaOm();
    };

    // höjdkurvor på sin egen höjd, lite ovanför marken så att de syns
    // (svarta om inget annat anges, färgen kan bytas med kurvfarg)
    let kurvMat = null;
    if (data.kurvor && data.kurvor.length) {
      const p = [];
      for (const k of data.kurvor) {
        const pts = k.sluten ? k.pts.concat([k.pts[0]]) : k.pts, y = (k.h != null ? k.h : k.z) - zmin + 0.05;
        for (let n = 0; n + 1 < pts.length; n++) p.push(pts[n][0] - cx, y, -(pts[n][1] - cy), pts[n + 1][0] - cx, y, -(pts[n + 1][1] - cy));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      kurvMat = new THREE.LineBasicMaterial({ color: data.kurva || '#000000' });
      nyttLager('kurvor').add(new THREE.LineSegments(geo, kurvMat));
    }

    // fastighetsgränser och vägar draperade på marken
    let gransMat = null;
    if (data.fastigheter && data.fastigheter.length) {
      const l = draperade(data.fastigheter, data.gransfarg || data.fastighet || '#b0306a', 0.25);
      gransMat = l.material;
      nyttLager('fastigheter').add(l);
    }
    if (data.vagar && data.vagar.length) nyttLager('vagar').add(draperade(data.vagar, data.vag || '#6b6258', 0.15));
    // gång- och cykelvägar i ett eget lager (0.11.0)
    if (data.gangvagar && data.gangvagar.length) nyttLager('gangvagar').add(draperade(data.gangvagar, data.vagGang || '#8a7f72', 0.12));

    // konturer: svarta kanter på byggnaderna och skissen, av från början (0.9.0)
    const konturMat = new THREE.LineBasicMaterial({ color: data.konturfarg || '#000000' });
    const konturer = [];
    let visaKonturer = !!data.konturer;
    const kontur = (mesh, vinkel = 20) => {
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, vinkel), konturMat);
      ls.visible = visaKonturer; ls.userData.kontur = true;
      mesh.add(ls); konturer.push(ls);
    };

    // befintliga byggnader: lådor till höjden ur laserdatan, fotavtryck på marken för dem utan höjd.
    // Med takformer (0.9.1) byts lådan mot väggar till takfoten och taket ur laserdatan.
    const befMat = new THREE.MeshLambertMaterial({ color: data.befintlig || '#b9b3aa' });
    // taken ur laserdatan skuggas per yta, så att nockar och takfall syns (samma färg som husen)
    const takMat = new THREE.MeshLambertMaterial({ color: befMat.color, flatShading: true, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
    let harBefintliga = false, fotMat = null;
    const formade = new Map();   // id → { lada, form }
    let takformerPa = false;
    /** Väggarna: fotavtrycket (med gårdar) extruderat från golvet till höjden h. */
    const vaggar = (v, h) => {
      const shape = new THREE.Shape(v.fotavtryck.map(p => new THREE.Vector2(p[0] - cx, p[1] - cy)));
      (v.hal || []).forEach(hl => shape.holes.push(new THREE.Path(hl.map(p => new THREE.Vector2(p[0] - cx, p[1] - cy)))));
      const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(g, befMat);
      mesh.position.y = v.golv - zmin;
      mesh.castShadow = mesh.receiveShadow = true;
      kontur(mesh);
      return mesh;
    };
    /** Huset med väggar till takfoten och taket t (ur Byggnad.takmodell, i zonens koordinater, RH 2000). */
    const byggForm = (v, t) => {
      const form = new THREE.Group();
      form.add(vaggar(v, Math.max(0.5, t.takfot - v.golv)));
      const tp = new Float32Array(t.pos.length);
      for (let i = 0; i < t.pos.length; i += 3) { tp[i] = t.pos[i] - cx; tp[i + 1] = t.pos[i + 2] - zmin; tp[i + 2] = -(t.pos[i + 1] - cy); }
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setIndex(new THREE.BufferAttribute(t.index, 1)); tg.computeVertexNormals();
      const tak = new THREE.Mesh(tg, takMat);
      tak.castShadow = tak.receiveShadow = true;
      kontur(tak, 35);
      form.add(tak);
      form.traverse(o => { o.userData.hus = v.id; });
      return form;
    };
    const befAvId = new Map();
    let husLager = null;
    if ((data.befintliga && data.befintliga.length) || (data.fotavtryck && data.fotavtryck.length) || (data.fotavtryckHus && data.fotavtryckHus.length)) {
      const l = husLager = nyttLager('byggnader');
      const former = new Map((data.takmodeller || []).map(t => [t.id, t]));
      (data.befintliga || []).forEach(v => {
        const lada = vaggar(v, v.takfot);
        lada.traverse(o => { o.userData.hus = v.id; });
        l.add(lada);
        harBefintliga = true;
        befAvId.set(v.id, v);
        const t = former.get(v.id);
        if (!t) return;
        const form = byggForm(v, t);
        form.visible = false;
        l.add(form);
        formade.set(v.id, { lada, form });
      });
      if (data.fotavtryck && data.fotavtryck.length) {
        const fl = draperade(data.fotavtryck.map(f => f.concat([f[0]])), data.konturfarg || data.byggnad || '#5b4636', 0.3);
        fotMat = fl.material;
        l.add(fl);
      }
      // hus utan höjd i laserdatan går att klicka på (0.17.5), så att de kan ersättas med en kropp: en osynlig
      // platta på marken med husets id
      const valjbar = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      (data.fotavtryckHus || []).forEach(f => {
        if (!f || !f.id || !Array.isArray(f.fotavtryck) || f.fotavtryck.length < 3) return;
        const z0 = Math.min(...f.fotavtryck.map(q => markZ(q[0], q[1])).filter(isFinite));
        if (!isFinite(z0)) return;
        const shape = new THREE.Shape(f.fotavtryck.map(q => new THREE.Vector2(q[0] - cx, q[1] - cy)));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, valjbar);
        m.position.y = z0 - zmin; m.userData.hus = f.id; m.userData.utanHojd = true;
        l.add(m);
      });
    }
    /** Byter taket på ett befintligt hus (0.10.0, egen takform). t = null tar bort takformen. */
    const bytTak = (id, t) => {
      const v = befAvId.get(id), f = formade.get(id);
      if (!v) return false;
      if (f) {
        husLager.remove(f.form);
        f.form.traverse(o => { if (o.geometry) o.geometry.dispose(); const i = konturer.indexOf(o); if (i >= 0) konturer.splice(i, 1); });
      }
      if (!t) { if (f) { f.lada.visible = true; formade.delete(id); } skuggaOm(); return true; }
      const lada = f ? f.lada : husLager.children.find(o => o.userData.hus === id && o.isMesh);
      const form = byggForm(v, t);
      husLager.add(form);
      formade.set(id, { lada, form });
      lada.visible = !takformerPa; form.visible = takformerPa;
      skuggaOm();
      return true;
    };
    const visaTakformer = pa => {
      takformerPa = !!pa;
      formade.forEach(({ lada, form }) => { lada.visible = !takformerPa; form.visible = takformerPa; });
      skuggaOm();
    };

    // ------------------------------------------------------------------
    // Skissen: volymer med väggar till takfoten och tak efter takformen, i skissens färg.
    // Sedan 0.10.0 kan de ritas och ändras här (se Modellera nedan); taket är exakta plana ytor
    // (Volym3D.takytor) och volymer som går in i varandra får gemensamma konturer.
    // ------------------------------------------------------------------
    const V3 = window.Volym3D;
    const kopia = v => JSON.parse(JSON.stringify(v));
    const KRO = () => (typeof Kropp !== 'undefined' ? Kropp : globalThis.Kropp);
    const skissMat = new THREE.MeshLambertMaterial({ color: data.skissfarg || data.volym || '#e85528', side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
    const skissTakMat = new THREE.MeshLambertMaterial({ color: skissMat.color, side: THREE.DoubleSide, shadowSide: THREE.FrontSide, flatShading: true });
    // vald volym: ljusare; volymer i samma grupp: lite ljusare; spöket när en ny volym placeras: genomskinligt
    const valdMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true });
    const gruppMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true });
    const spokMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.45, depthWrite: false });
    // ytorna skjuts lite bakåt i djupet, så att konturerna ritas hela och lika tjocka framför och bakom (0.17.1, FU)
    const OFFSET = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    [skissMat, skissTakMat, valdMat, gruppMat, befMat, takMat].forEach(m => Object.assign(m, OFFSET));
    const satSkissfarg = c => {
      skissMat.color.set(c); skissTakMat.color.set(c);
      const vit = new THREE.Color('#ffffff');
      valdMat.color.copy(skissMat.color).lerp(vit, 0.45); valdMat.emissive.copy(skissMat.color).multiplyScalar(0.25);
      gruppMat.color.copy(skissMat.color).lerp(vit, 0.22);
      spokMat.color.copy(skissMat.color).lerp(vit, 0.3);
    };
    satSkissfarg(skissMat.color.getStyle());
    let volymer = (data.volymer || []).map(v => (V3 ? V3.franVolym(kopia(v)) : kopia(v)));
    const skiss = nyttLager('skiss');
    let skissKontur = null, valdId = null, redigera = false;
    /** Zonens punkt (x, y, z i RH 2000) som scenpunkt (före överdriften, som allt i gruppen). */
    const iScen = (x, y, z) => new THREE.Vector3(x - cx, z - zmin, -(y - cy));
    /** En volym som grupp av ytor (väggar, sockel, tak), med material efter om den är vald. */
    // omgivningen (0.17.0, CS): kroppar som ersätter ett hus i omgivningen, i husens färg
    const omgMat = new THREE.MeshLambertMaterial({ color: befMat.color, side: THREE.DoubleSide, shadowSide: THREE.FrontSide, flatShading: true });
    Object.assign(omgMat, OFFSET);
    /** En kropp i den nya modellen (0.17.0): meshen ur Kroppgeo, med marken under för sockel och mur. */
    const byggKropp = (v, mat, takMat2) => {
      const g = new THREE.Group();
      g.userData.volym = v.id;
      const h = V3.harledd(v, { markH: (x, y) => markZ(x, y) }), { pos, index, del } = h.mesh;
      const delar = { tak: [], ovrigt: [] };
      for (let t = 0; t < index.length; t += 3) (del[t / 3] === 'tak' ? delar.tak : delar.ovrigt).push(index[t], index[t + 1], index[t + 2]);
      for (const [namn, ix] of Object.entries(delar)) {
        if (!ix.length) continue;
        const p3 = new Float32Array(ix.length * 3);
        ix.forEach((k, i) => { p3[i * 3] = pos[k * 3] - cx; p3[i * 3 + 1] = pos[k * 3 + 2] - zmin; p3[i * 3 + 2] = -(pos[k * 3 + 1] - cy); });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(p3, 3));
        geo.computeVertexNormals();
        g.add(new THREE.Mesh(geo, namn === 'tak' ? takMat2 : mat));
      }
      g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = mat !== spokMat; o.userData.volym = v.id; } });
      // konturerna ur meshen (0.17.1, FU): alla veck i taken, också flacka valmar, men inte fasetterna på krökta ytor
      g.userData.kanter = V3.kanter(h.mesh, v.primitiv && ['mur', 'yta'].includes(v.primitiv.typ) ? { vinkel: 40 } : undefined);
      // krökta ytor (0.17.2, GC): silhuetten mot luften räknas efter kamerans läge, se ritaSilhuett
      if ((h.mesh.mjuk || []).some(Boolean)) g.userData.mjukMesh = h.mesh;
      return g;
    };
    const byggVolym = (v, mat, takMat2) => {
      if (V3 && V3.nyStil(v.primitiv) && v.primitiv.typ !== 'polygon') {
        return byggKropp(v, mat, takMat2);
      }
      const g = new THREE.Group();
      g.userData.volym = v.id;
      // takanslutningen (0.16.1): taket och väggarna under det dras ut i 3D, inte i plan
      const fp0 = V3 ? V3.franVolym(v).fotavtryck : v.fotavtryck;
      const vu = V3 && V3.utdragen ? V3.utdragen(Object.assign({}, v, { fotavtryck: fp0 })) : v;
      const fp = vu.fotavtryck;
      const shape = new THREE.Shape(fp.map(p => new THREE.Vector2(p[0] - cx, p[1] - cy)));
      // skärmtak (0.16.1): ett tunt tak på stolpar i hörnen i stället för väggar
      const skarm = v.slag === 'skarmtak', TJ = Math.min(0.25, Math.max(0.05, v.takfot) / 2);
      const vagg = new THREE.ExtrudeGeometry(shape, { depth: skarm ? TJ : Math.max(0.05, v.takfot), bevelEnabled: false });
      vagg.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(vagg, mat);
      mesh.position.y = v.golv - zmin + (skarm ? Math.max(0.05, v.takfot) - TJ : 0);
      g.add(mesh);
      if (skarm) {
        const c = fp.reduce((s2, p) => [s2[0] + p[0] / fp.length, s2[1] + p[1] / fp.length], [0, 0]);
        for (const p of fp) {
          const dx = c[0] - p[0], dy = c[1] - p[1], l = Math.hypot(dx, dy) || 1, q = [p[0] + dx / l * 0.2, p[1] + dy / l * 0.2];
          const st = new THREE.Mesh(new THREE.BoxGeometry(0.15, Math.max(0.05, v.takfot - TJ), 0.15), mat);
          st.position.set(q[0] - cx, v.golv - zmin + (v.takfot - TJ) / 2, -(q[1] - cy));
          g.add(st);
        }
      }
      // sockel ner till marken där den sluttar under volymen
      const lagst = Math.min(...fp.map(p => markZ(p[0], p[1])));
      if (!skarm && v.golv - lagst > 0.05 && !(v.primitiv && v.primitiv.pa)) {
        const sg = new THREE.ExtrudeGeometry(shape, { depth: v.golv - lagst, bevelEnabled: false });
        sg.rotateX(-Math.PI / 2);
        const sockel = new THREE.Mesh(sg, mat);
        sockel.position.y = lagst - zmin;
        g.add(sockel);
      }
      if (v.takform && v.takform !== 'platt' && v.taklutning > 0) {
        const t = V3 ? V3.takytor(vu) : null;
        let tg = null;
        if (t) {
          const tp = new Float32Array(t.pos.length);
          for (let i = 0; i < t.pos.length; i += 3) { tp[i] = t.pos[i] - cx; tp[i + 1] = t.pos[i + 2] - zmin; tp[i + 2] = -(t.pos[i + 1] - cy); }
          tg = new THREE.BufferGeometry();
          tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setIndex(t.index);
        } else if (typeof Platsanalys !== 'undefined') {
          // inbuktat fotavtryck: taket i ett rutnät på 0,5 m (som före 0.10.0)
          const xs = fp.map(p => p[0]), ys = fp.map(p => p[1]), st = 0.5;
          const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          const mx = Math.ceil((x1 - x0) / st) + 1, my = Math.ceil((y1 - y0) / st) + 1;
          const tp = new Float32Array(mx * my * 3), inne = new Uint8Array(mx * my), ti = [];
          for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) {
            const x = Math.min(x1, x0 + i * st), y = Math.min(y1, y0 + j * st), n = j * mx + i;
            inne[n] = Platsanalys.inuti(fp, x, y) ? 1 : 0;
            tp[n * 3] = x - cx; tp[n * 3 + 1] = Platsanalys.takhojd(vu, x, y) - zmin; tp[n * 3 + 2] = -(y - cy);
          }
          for (let j = 0; j < my - 1; j++) for (let i = 0; i < mx - 1; i++) {
            const a = j * mx + i, b = a + 1, c = a + mx, d = c + 1;
            if (inne[a] && inne[b] && inne[c]) ti.push(a, c, b);
            if (inne[b] && inne[c] && inne[d]) ti.push(b, c, d);
          }
          tg = new THREE.BufferGeometry();
          tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setIndex(ti);
        }
        if (tg) { tg.computeVertexNormals(); g.add(new THREE.Mesh(tg, takMat2)); }
      }
      g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = mat !== spokMat; o.userData.volym = v.id; } });
      return g;
    };
    const kastaBort = o => o.traverse(q => { if (q.geometry) q.geometry.dispose(); });
    const vaningMat = new THREE.LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35 });
    /** Kanterna på volymerna i zonens koordinater, för konturerna. */
    const kanterAv = grp => {
      const ut = [];
      if (grp.userData.kanter) return grp.userData.kanter.slice();
      grp.updateMatrixWorld(true);
      // murar och skivor följer marken: deras trianglar är inga kanter (0.17.6, HT)
      const vv = typeof perId0 === 'function' ? perId0(grp.userData.volym) : null;
      const grans = vv && vv.primitiv && ['mur', 'yta'].includes(vv.primitiv.typ) ? 40 : 8;
      grp.traverse(o => {
        if (!o.isMesh) return;
        const e = new THREE.EdgesGeometry(o.geometry, grans), p = e.attributes.position, q = new THREE.Vector3();
        const zon = i => { q.fromBufferAttribute(p, i).applyMatrix4(o.matrix); return [q.x + cx, -q.z + cy, q.y + zmin]; };
        for (let i = 0; i < p.count; i += 2) ut.push([zon(i), zon(i + 1)]);
        e.dispose();
      });
      return ut;
    };
    /**
     * Ritar om skissen. Med kanter (inte medan man drar) räknas konturerna som en union:
     * kanter inuti en annan volym eller mitt på en plan yta tas bort, skärningarna läggs till.
     */
    // silhuetten för sfärer, runda cylindrar, valv och kupoler (0.17.2, GC): ritas om när ögat flyttar sig
    let silhuettLinjer = null, silhuettOga = null, kamerorKlara = false;
    const ritaSilhuett = (tvinga = false) => {
      if (!kamerorKlara) return;
      const meshar = skiss.children.filter(g => g.userData.mjukMesh).map(g => g.userData.mjukMesh);
      if (!meshar.length) { if (silhuettLinjer) silhuettLinjer.visible = false; return; }
      const kam = aktivKam(), oga = kam.position.clone();
      if (kam.isOrthographicCamera) { const d = new THREE.Vector3(); kam.getWorldDirection(d); oga.addScaledVector(d, -1e5); }
      skiss.updateMatrixWorld(true);
      skiss.worldToLocal(oga);
      if (!tvinga && silhuettOga && silhuettOga.distanceTo(oga) < 0.02 * Math.max(1, oga.length() / 50)) return;
      silhuettOga = oga.clone();
      const z = [oga.x + cx, -oga.z + cy, oga.y + zmin], p = [];
      for (const m of meshar) for (const [a, b] of V3.silhuett(m, z)) p.push(a[0] - cx, a[2] - zmin, -(a[1] - cy), b[0] - cx, b[2] - zmin, -(b[1] - cy));
      if (!silhuettLinjer) {
        silhuettLinjer = new THREE.LineSegments(new THREE.BufferGeometry(), konturMat);
        silhuettLinjer.userData.kontur = true; silhuettLinjer.userData.hjalp = true;
        skiss.add(silhuettLinjer); konturer.push(silhuettLinjer);
      }
      silhuettLinjer.geometry.dispose();
      silhuettLinjer.geometry = new THREE.BufferGeometry();
      silhuettLinjer.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      silhuettLinjer.visible = visaKonturer || redigera;
    };
    // den valda konturen (0.17.6, HT, HU): synliga linjer fulla, dolda (bakom mark och kroppar) uttonade
    const valdKonturMat = new THREE.LineBasicMaterial({ color: '#1f6fff', transparent: true, opacity: 0.95 });
    const valdDoldMat = new THREE.LineBasicMaterial({ color: '#1f6fff', depthTest: false, depthWrite: false, transparent: true, opacity: 0.28 });
    const perId0 = id => volymer.find(v => v.id === id);
    const ritaSkiss = ({ kanter = true } = {}) => {
      const grupp2 = V3 && valdId ? V3.komponent(volymer, valdId) : new Set();
      for (const o of skiss.children.slice()) { skiss.remove(o); kastaBort(o); }
      if (skissKontur) { const i = konturer.indexOf(skissKontur); if (i >= 0) konturer.splice(i, 1); skissKontur = null; }
      if (silhuettLinjer) { const i = konturer.indexOf(silhuettLinjer); if (i >= 0) konturer.splice(i, 1); silhuettLinjer = null; }
      const alla = [];
      for (const v of volymer) {
        const vald = redigera && v.id === valdId, iGrupp = redigera && grupp2.has(v.id);
        const omg = v.roll === 'omgivning' && !vald && !iGrupp;
        const g = byggVolym(v, vald ? valdMat : iGrupp ? gruppMat : omg ? omgMat : skissMat, vald ? valdMat : iGrupp ? gruppMat : omg ? omgMat : skissTakMat);
        skiss.add(g);
        if (kanter || !redigera) alla.push(...kanterAv(g));
      }
      // våningarna (0.17.1): en tunn linje runt fasaderna vid varje bjälklag, och vid FG (0.17.7) där sockeln börjar
      const vp = [];
      for (const v of volymer) {
        const p = v.primitiv || {}, n = V3.vaningar(v);
        if (['sfar', 'mur', 'yta'].includes(p.typ) || v.slag === 'skarmtak' || p.skarmtak || V3.arPelare(v)) continue;
        const ringar = V3.nyForm(v) ? V3.harledd(v).ringar.flat() : [v.fotavtryck];
        for (let k = 0; k < Math.max(1, n); k++) {
          const z = v.golv + v.takfot * k / n - zmin;
          for (const r of ringar) r.forEach((q, i) => { const w = r[(i + 1) % r.length]; vp.push(q[0] - cx, z, -(q[1] - cy), w[0] - cx, z, -(w[1] - cy)); });
        }
      }
      if (vp.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3));
        skiss.add(new THREE.LineSegments(geo, vaningMat));
      }
      if (alla.length) {
        let strackor = alla;
        const vu = V3 && V3.utdragen ? volymer.map(v => V3.utdragen(v)) : volymer;
        if (V3 && kanter && volymer.length > 1) strackor = V3.synligaKanter(alla.concat(V3.skarningar(vu)), vu);
        const p = [];
        for (const [a, b] of strackor) p.push(a[0] - cx, a[2] - zmin, -(a[1] - cy), b[0] - cx, b[2] - zmin, -(b[1] - cy));
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        skissKontur = new THREE.LineSegments(geo, konturMat);
        skissKontur.userData.kontur = true;
        skissKontur.visible = visaKonturer || redigera;
        skiss.add(skissKontur); konturer.push(skissKontur);
      }
      // dolda pelare i raden (0.17.5.1, HI): streckade spöken när en pelare i raden är vald, klicka för att visa
      const vk0 = redigera && valdId && perId0(valdId);
      if (vk0 && vk0.rad) for (const d of V3.doldaPelare(vk0)) {
        const k = kopia(vk0); k.id = 'dold'; k.primitiv.x = d.x; k.primitiv.y = d.y; k.primitiv.lankar = []; V3.uppdatera(k);
        const g = byggVolym(k, spokMat, spokMat);
        g.traverse(o => { if (o.isMesh) { o.userData.dold = d.nyckel; delete o.userData.volym; o.castShadow = o.receiveShadow = false; } });
        delete g.userData.volym; g.userData.dold = d.nyckel; g.userData.hjalp = true;
        skiss.add(g);
      }
      // den valda kroppen och dess grupp får en kontur i kontrastfärg som syns genom marken och andra kroppar
      // (0.17.5.1, HK): förut var det svårt att se vad som var valt och var hörnen låg
      if (redigera && valdId) {
        const vp2 = [];
        for (const g of skiss.children) {
          if (!g.userData || !grupp2.has(g.userData.volym)) continue;
          const v = perId0(g.userData.volym);
          let k2 = g.userData.kanter || kanterAv(g);
          if (v && (!k2.length || g.userData.mjukMesh)) {
            const f = v.fotavtryck || [], z0 = v.golv, z1 = V3.topp(v);
            k2 = k2.concat(f.map((q, i) => [[q[0], q[1], z0], [f[(i + 1) % f.length][0], f[(i + 1) % f.length][1], z0]]));
            if (!k2.length) k2 = f.map((q, i) => [[q[0], q[1], z1], [f[(i + 1) % f.length][0], f[(i + 1) % f.length][1], z1]]);
          }
          for (const [a, b] of k2) vp2.push(a[0] - cx, a[2] - zmin, -(a[1] - cy), b[0] - cx, b[2] - zmin, -(b[1] - cy));
        }
        if (vp2.length) {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(vp2, 3));
          const l = new THREE.LineSegments(geo, valdKonturMat);
          l.renderOrder = 20; l.userData.hjalp = true;
          const ld = new THREE.LineSegments(geo, valdDoldMat);
          ld.renderOrder = 19; ld.userData.hjalp = true; ld.userData.dolda = true;
          skiss.add(ld, l);
        }
      }
      ritaSilhuett(true);
      skuggaOm();
    };
    ritaSkiss();

    // ------------------------------------------------------------------
    // Sol på fasaderna (0.15.0): en ruta per fasadpunkt, 5 cm utanför väggen, färgad efter summan
    // (kWh/m²) eller timtoppen (W/m²) med skalan i Fasadsol.SKALA. Försvinner när skissen ändras,
    // eftersom värdena då inte längre gäller.
    // ------------------------------------------------------------------
    const fasadLager = nyttLager('fasadsol');
    let fasadData = data.fasadsol && data.fasadsol.punkter && window.Fasadsol ? data.fasadsol : null, fasadLage = null;
    const fasadMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // medan fasaderna är färgade är skissen ljusgrå, så att färgerna går att läsa (taken syns)
    let skissFargEgen = null;
    const ritaFasadsol = () => {
      for (const o of fasadLager.children.slice()) { fasadLager.remove(o); if (!o.isSprite) kastaBort(o); }
      const pa = !!(fasadData && fasadLage);
      if (pa && !skissFargEgen) { skissFargEgen = '#' + skissMat.color.getHexString(); satSkissfarg('#d9d6cf'); }
      else if (!pa && skissFargEgen) { satSkissfarg(skissFargEgen); skissFargEgen = null; }
      if (!pa) return;
      const p = fasadData.punkter, n = p.x.length, varden = p[fasadLage], [a, b] = (fasadData.skala || window.Fasadsol.SKALA)[fasadLage];
      const pos = new Float32Array(n * 18), col = new Float32Array(n * 18), c = new THREE.Color();
      for (let k = 0; k < n; k++) {
        const x = p.x[k] + p.nx[k] * 0.05, y = p.y[k] + p.ny[k] * 0.05, z = p.z[k];
        const tx = -p.ny[k] * p.w[k] / 2, ty = p.nx[k] * p.w[k] / 2, hz = p.h[k] / 2;
        const horn = [[x - tx, y - ty, z - hz], [x + tx, y + ty, z - hz], [x + tx, y + ty, z + hz], [x - tx, y - ty, z + hz]];
        const rgb = window.Fasadsol.farg((varden[k] - a) / (b - a));
        c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
        [0, 1, 2, 0, 2, 3].forEach((h, i) => {
          const q = horn[h], o = (k * 6 + i) * 3;
          pos[o] = q[0] - cx; pos[o + 1] = q[2] - zmin; pos[o + 2] = -(q[1] - cy);
          col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
        });
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      fasadLager.add(new THREE.Mesh(geo, fasadMat));
      // fasadernas nummer som på bladet (0.16.1): mitt på varje vägg, en meter ut
      if (p.f && fasadData.fasadNr) {
        const sum = new Map();
        for (let k = 0; k < n; k++) {
          const f = p.f[k], a2 = p.w[k] * p.h[k], o = sum.get(f) || { a: 0, x: 0, y: 0, z: 0, nx: p.nx[k], ny: p.ny[k] };
          o.a += a2; o.x += p.x[k] * a2; o.y += p.y[k] * a2; o.z += p.z[k] * a2;
          sum.set(f, o);
        }
        for (const [f, o] of sum) {
          const nr = fasadData.fasadNr[f];
          if (!nr) continue;
          const sp = new THREE.Sprite(nummerMaterial(nr));
          sp.position.set(o.x / o.a + o.nx * 1.0 - cx, o.z / o.a - zmin, -(o.y / o.a + o.ny * 1.0 - cy));
          // fast storlek mot byggnaderna (0.16.8): 1,6 m, så att numren inte växer över allt när man zoomar ut
          sp.scale.set(1.6, 1.6, 1);
          sp.renderOrder = 5;
          fasadLager.add(sp);
        }
      }
    };
    const nummerCache = new Map();
    /** En rund orange bricka med fasadens nummer, som på bladet (0.16.1). Sedan 0.16.8 lika stor som 1,6 m i modellen. */
    function nummerMaterial(nr) {
      if (nummerCache.has(nr)) return nummerCache.get(nr);
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#e85528'; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
      g.lineWidth = 4; g.strokeStyle = '#ffffff'; g.stroke();
      g.fillStyle = '#ffffff'; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(nr), 32, 34);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.SpriteMaterial({ map: t, sizeAttenuation: true, depthTest: true, transparent: true });
      nummerCache.set(nr, m);
      return m;
    }

    // ------------------------------------------------------------------
    // Ljus och skuggor
    // ------------------------------------------------------------------
    const storlek = Math.max(r.xmax - r.xmin, r.ymax - r.ymin);
    const himmel = new THREE.HemisphereLight('#ffffff', '#8a8070', 1.6);
    scen.add(himmel);
    const sol = new THREE.DirectionalLight('#ffffff', 1.6);
    const SOL_START = new THREE.Vector3(-200, 300, 150);
    sol.position.copy(SOL_START);
    scen.add(sol, sol.target);
    {
      const sk = sol.shadow, halv = storlek * 0.75, karta = Math.min(mobil ? 2048 : 4096, renderer.capabilities.maxTextureSize || 4096);
      sk.mapSize.set(karta, karta);
      Object.assign(sk.camera, { left: -halv, right: halv, top: halv, bottom: -halv, near: 1, far: storlek * 5 });
      sk.camera.updateProjectionMatrix();
      sk.bias = -0.0004;
      sk.normalBias = Math.max(0.05, 2 * halv / karta);
    }
    const kanSkugga = !!(data.sol && window.Sol && data.sol.lat != null);
    let skuggorPa = false, soltid = data.sol && data.sol.tid || Date.now(), solLage = null;
    const uppdateraSol = () => {
      if (!skuggorPa) {
        sol.castShadow = false; sol.position.copy(SOL_START); sol.target.position.set(0, 0, 0);
        sol.intensity = 1.6; himmel.intensity = 1.6;
        return;
      }
      const p = solLage = window.Sol.solensLage(soltid, data.sol.lat, data.sol.lon);
      // azimuten är från geografisk nord; rutnätets nord pekar konvergensen öster om den (som Analys.skuggor)
      const az = (p.az - (data.sol.konvergens || 0)) * RAD, h = Math.max(0.5, p.h) * RAD, D = storlek * 2.5;
      const mitt = (zmax - zmin) / 2 * faktor;
      sol.target.position.set(0, mitt, 0);
      sol.position.set(Math.sin(az) * Math.cos(h) * D, mitt + Math.sin(h) * D, -Math.cos(az) * Math.cos(h) * D);
      sol.castShadow = p.h > 0;
      sol.intensity = p.h > 0 ? 2.4 * Math.min(1, 0.35 + Math.sin(p.h * RAD) * 1.6) : 0;
      himmel.intensity = p.h > 0 ? 0.9 : 0.55;
      skuggaOm();
    };

    // ------------------------------------------------------------------
    // Kamera och styrning
    // ------------------------------------------------------------------
    const kamera = new THREE.PerspectiveCamera(40, W() / H(), 0.5, storlek * 20);
    // toppvyn (0.10.0): ortografisk rakt uppifrån, norr (rutnätets) uppåt, för exakt plan
    const orto = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, storlek * 40);
    orto.up.set(0, 0, -1);
    let toppvy = false;
    const aktivKam = () => (toppvy ? orto : kamera);
    kamerorKlara = true;
    const START = { azimut: -0.6, lutning: 0.65, avst: storlek * 1.4, mal: [0, (zmax - zmin) / 2, 0] };
    let azimut = START.azimut, lutning = START.lutning, avst = START.avst;
    const mal = new THREE.Vector3(...START.mal);
    // läge: 'oversikt' (snurra runt), 'valj' (klicka på marken där du vill stå) eller 'ogon' (gå runt i ögonhöjd)
    let lage = 'oversikt';
    const ogon = { x: 0, z: 0, yaw: 0, pitch: 0 };
    const lyssnare = [];
    const meddela = () => lyssnare.forEach(f => { try { f({ lage, last: document.pointerLockElement === el }); } catch (e) { console.error(e); } });
    const placera = () => {
      if (toppvy) {
        const hh = avst * Math.tan(20 * RAD), a = W() / H();
        Object.assign(orto, { left: -hh * a, right: hh * a, top: hh, bottom: -hh });
        orto.position.set(mal.x, (zmax - zmin) * faktor + storlek * 4, mal.z);
        orto.lookAt(mal.x, 0, mal.z);
        orto.updateProjectionMatrix();
        uppdateraOverlagg();
        return;
      }
      if (lage === 'ogon') {
        kamera.position.set(ogon.x, markScen(ogon.x, ogon.z) + OGONHOJD, ogon.z);
        const cp = Math.cos(ogon.pitch);
        kamera.lookAt(ogon.x + Math.sin(ogon.yaw) * cp, kamera.position.y + Math.sin(ogon.pitch), ogon.z + Math.cos(ogon.yaw) * cp);
        return;
      }
      kamera.position.set(mal.x + avst * Math.cos(lutning) * Math.sin(azimut), mal.y + avst * Math.sin(lutning), mal.z + avst * Math.cos(lutning) * Math.cos(azimut));
      kamera.lookAt(mal);
      uppdateraOverlagg();
    };
    // ikonerna ovanpå scenen (kedjor, vridning) följer kameran; sätts när modelleringen är byggd
    let uppdateraOverlagg = () => {};
    placera();
    placeraTrad();
    /**
     * Flyttar punkten som kameran tittar på längs marken, som att dra kartan med handen.
     * dx, dy i pixlar; meter per pixel följer avståndet. Punkten hålls inom utsnittet plus en halv bredd.
     */
    const panorera = (dx, dy) => {
      const mpp = 2 * avst * Math.tan(20 * Math.PI / 180) / H();
      if (toppvy) {
        mal.x -= dx * mpp; mal.z -= dy * mpp;
        const grans = storlek;
        mal.x = Math.max(-grans, Math.min(grans, mal.x)); mal.z = Math.max(-grans, Math.min(grans, mal.z));
        return;
      }
      const sa = Math.sin(azimut), ca = Math.cos(azimut), fram = mpp / Math.max(0.35, Math.sin(lutning));
      mal.x += -dx * mpp * ca - dy * fram * sa;
      mal.z += dx * mpp * sa - dy * fram * ca;
      const grans = storlek;
      mal.x = Math.max(-grans, Math.min(grans, mal.x)); mal.z = Math.max(-grans, Math.min(grans, mal.z));
      mal.y = (markZ(mal.x + cx, -mal.z + cy) - zmin) * faktor;
    };
    // utsnittets kanter i scenen, för att hålla den som går inom området
    const kant = { x0: r.xmin - cx, x1: r.xmax - cx, z0: -(r.ymax - cy), z1: -(r.ymin - cy) };
    /** Var en skärmpunkt träffar marken (scenkoordinater), eller null. Går längs strålen och halverar. */
    const traffMark = (sx, sy) => {
      const b = el.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((sx - b.left) / b.width * 2 - 1, -((sy - b.top) / b.height) * 2 + 1), aktivKam());
      const o = ray.ray.origin, d = ray.ray.direction, steg = Math.max(0.5, g.s), max = storlek * 20;
      const under = t => o.y + d.y * t <= markScen(o.x + d.x * t, o.z + d.z * t);
      let forra = 0;
      for (let t = steg; t < max; t += steg) {
        const x = o.x + d.x * t, z = o.z + d.z * t;
        if (under(t)) {
          if (x < kant.x0 || x > kant.x1 || z < kant.z0 || z > kant.z1) return null;
          let a = forra, c = t;
          for (let n = 0; n < 20; n++) { const m = (a + c) / 2; if (under(m)) c = m; else a = m; }
          return { x: o.x + d.x * c, z: o.z + d.z * c };
        }
        forra = t;
      }
      return null;
    };
    const ogonhojdVid = (p, franKamera) => {
      ogon.x = p.x; ogon.z = p.z;
      // titta bort från där kameran var, ut över platsen
      const dx = p.x - franKamera.x, dz = p.z - franKamera.z;
      ogon.yaw = Math.atan2(dx, dz); ogon.pitch = -0.05;
      lage = 'ogon';
      kamera.fov = 60; kamera.near = 0.1; kamera.updateProjectionMatrix();
      spak.hidden = !(pekskarm || anvandTouch);
      el.style.cursor = 'grab';
      placera(); placeraTrad(); meddela();
    };
    const tillOversikt = () => {
      if (lage === 'oversikt') return;
      const varOgon = lage === 'ogon';
      lage = 'oversikt';
      if (document.pointerLockElement === el && document.exitPointerLock) document.exitPointerLock();
      spak.hidden = true; spakVektor.x = spakVektor.y = 0;
      for (const t in tangent) tangent[t] = false;
      el.style.cursor = '';
      if (varOgon) {
        kamera.fov = 40; kamera.near = 0.5; kamera.updateProjectionMatrix();
        // fortsätt snurra runt platsen där man stod
        mal.set(ogon.x, markScen(ogon.x, ogon.z), ogon.z);
        avst = Math.min(avst, storlek * 0.6);
      }
      placera(); placeraTrad(); meddela();
    };

    // modelleringen (längre ner) får se pekarhändelserna först
    let skissNed = null, skissFlytt = null, skissUpp = null, skissKlick = null, skissDubbel = null;
    const pekare = new Map();
    let pinch = null, mitt = null, panLage = false, dragLage = 'snurra', nedVid = null, anvandTouch = false, mittKnapp = false, vansterStilla = false;
    const el = renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') anvandTouch = true;
      if (skissNed && skissNed(e)) return;
      // Skissa (0.17.0): vänster redigerar bara och högerknappen gör ingenting; mitthjulet panorerar och
      // Shift + mitthjulet snurrar, i alla lägen (Shift läses vid varje rörelse)
      if (redigera && e.pointerType === 'mouse' && e.button === 2) return;
      pekare.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId);
      nedVid = [e.clientX, e.clientY];
      mittKnapp = e.pointerType === 'mouse' && e.button === 1;
      if (mittKnapp) e.preventDefault();
      vansterStilla = redigera && e.pointerType === 'mouse' && e.button === 0;
      // höger- eller mittenknappen, eller skift/ctrl med vänster, gör det motsatta mot valt läge (Snurra/Flytta)
      const byt = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey);
      panLage = (dragLage === 'flytta') !== byt;
    });
    el.addEventListener('pointermove', e => {
      if (skissFlytt && skissFlytt(e)) return;
      const f = pekare.get(e.pointerId);
      if (!f) return;
      if (lage === 'ogon') {
        // dra för att titta (pekarlåset sköts av mousemove nedan)
        if (document.pointerLockElement !== el && pekare.size === 1) titta(e.clientX - f[0], e.clientY - f[1]);
        pekare.set(e.pointerId, [e.clientX, e.clientY]);
        return;
      }
      if (pekare.size === 1 && vansterStilla) { pekare.set(e.pointerId, [e.clientX, e.clientY]); return; }
      if (pekare.size === 1) {
        if (mittKnapp ? !e.shiftKey || toppvy : panLage || toppvy) panorera(e.clientX - f[0], e.clientY - f[1]);
        else {
          azimut -= (e.clientX - f[0]) * 0.008;
          lutning = Math.max(0.08, Math.min(1.5, lutning + (e.clientY - f[1]) * 0.006));
        }
      }
      pekare.set(e.pointerId, [e.clientX, e.clientY]);
      if (pekare.size === 2) {
        // två fingrar: nyp för att zooma, dra för att flytta
        const [a, b] = [...pekare.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch) avst = Math.max(storlek * 0.05, Math.min(storlek * 8, avst * pinch / d));
        if (mitt) panorera(m[0] - mitt[0], m[1] - mitt[1]);
        pinch = d; mitt = m;
      }
      placera();
    });
    const slapp = e => {
      if (skissUpp && skissUpp(e)) return;
      const klick = nedVid && pekare.size === 1 && Math.hypot(e.clientX - nedVid[0], e.clientY - nedVid[1]) < 6 && e.type === 'pointerup';
      pekare.delete(e.pointerId); if (pekare.size < 2) { pinch = null; mitt = null; } if (!pekare.size) { panLage = false; mittKnapp = false; vansterStilla = false; }
      if (!klick) return;
      if (skissKlick && skissKlick(e)) return;
      if (lage === 'valj' && (e.pointerType !== 'mouse' || e.button === 0)) {
        const p = traffMark(e.clientX, e.clientY);
        if (p) ogonhojdVid(p, kamera.position.clone());
      }
      // i ögonhöjd låses inte musen (0.9.1): pekaren ska synas, och Esc ska inte råka ta en ur läget
    };
    el.addEventListener('pointerup', slapp); el.addEventListener('pointercancel', slapp);
    el.addEventListener('wheel', e => {
      e.preventDefault();
      if (lage === 'ogon') return;
      avst = Math.max(storlek * 0.05, Math.min(storlek * 8, avst * Math.exp(e.deltaY * 0.001))); placera();
    }, { passive: false });
    // dubbelklick avslutar en mur eller polygon som ritas (0.17.5); vyn återställs inte längre av dubbelklick (0.17.6)
    el.addEventListener('dblclick', () => { if (skissDubbel) skissDubbel(); });
    const aterstall = () => {
      if (lage !== 'oversikt') tillOversikt();
      azimut = START.azimut; lutning = START.lutning; avst = START.avst; mal.set(...START.mal); mal.y *= faktor; placera(); placeraTrad();
    };

    // titta runt i ögonhöjd: dra med musen eller fingret, och gå med tangenterna eller spaken.
    // Pekarlåset finns kvar om en webbläsare låser ändå, men vyn ber inte om det sedan 0.9.1.
    const titta = (dx, dy) => {
      ogon.yaw -= dx * 0.0035;
      ogon.pitch = Math.max(-1.35, Math.min(1.35, ogon.pitch - dy * 0.0035));
      placera();
    };
    const musLas = e => { if (lage === 'ogon' && document.pointerLockElement === el) titta(e.movementX || 0, e.movementY || 0); };
    document.addEventListener('mousemove', musLas);
    const lasAndrat = () => {
      // Esc släpper pekarlåset i webbläsaren utan att skicka tangenten vidare: tillbaka till översikten
      if (lage === 'ogon' && document.pointerLockElement !== el && lastVar) tillOversikt();
      lastVar = document.pointerLockElement === el;
      meddela();
    };
    let lastVar = false;
    document.addEventListener('pointerlockchange', lasAndrat);
    const tangent = { fram: false, bak: false, vanster: false, hoger: false, spring: false };
    const TANGENTER = { KeyW: 'fram', ArrowUp: 'fram', KeyS: 'bak', ArrowDown: 'bak', KeyA: 'vanster', ArrowLeft: 'vanster', KeyD: 'hoger', ArrowRight: 'hoger', ShiftLeft: 'spring', ShiftRight: 'spring' };
    const tangentNed = e => {
      if (lage !== 'ogon' || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
      const t = TANGENTER[e.code];
      if (t) { tangent[t] = true; e.preventDefault(); }
    };
    const tangentUpp = e => { const t = TANGENTER[e.code]; if (t) tangent[t] = false; };
    window.addEventListener('keydown', tangentNed);
    window.addEventListener('keyup', tangentUpp);
    const slappTangenter = () => { for (const t in tangent) tangent[t] = false; };
    window.addEventListener('blur', slappTangenter);

    // spaken på pekskärmen: dra från mitten för att gå, längst ut springer man
    const spak = document.createElement('div');
    spak.className = 'vy3d-spak'; spak.hidden = true; spak.setAttribute('aria-hidden', 'true');
    const knopp = document.createElement('div');
    knopp.className = 'vy3d-spak-knopp'; spak.append(knopp);
    yta.append(spak);
    const spakVektor = { x: 0, y: 0 };
    let spakId = null;
    const spakFlytta = e => {
      const b = spak.getBoundingClientRect(), rr = b.width / 2;
      let x = (e.clientX - b.left - rr) / rr, y = (e.clientY - b.top - rr) / rr;
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      spakVektor.x = x; spakVektor.y = y;
      knopp.style.transform = `translate(${x * rr * 0.6}px, ${y * rr * 0.6}px)`;
    };
    spak.addEventListener('pointerdown', e => { e.stopPropagation(); spakId = e.pointerId; spak.setPointerCapture(e.pointerId); spakFlytta(e); });
    spak.addEventListener('pointermove', e => { if (e.pointerId === spakId) spakFlytta(e); });
    const spakSlapp = e => { if (e.pointerId !== spakId) return; spakId = null; spakVektor.x = spakVektor.y = 0; knopp.style.transform = ''; };
    spak.addEventListener('pointerup', spakSlapp); spak.addEventListener('pointercancel', spakSlapp);

    const ga = dt => {
      let fram = (tangent.fram ? 1 : 0) - (tangent.bak ? 1 : 0), sida = (tangent.hoger ? 1 : 0) - (tangent.vanster ? 1 : 0);
      let fart = tangent.spring ? SPRINGA : GA;
      if (spakVektor.x || spakVektor.y) {
        fram = -spakVektor.y; sida = spakVektor.x;
        const l = Math.hypot(fram, sida);
        fart = l > 0.92 ? SPRINGA : GA;
        if (l > 1) { fram /= l; sida /= l; }
      } else {
        const l = Math.hypot(fram, sida); if (l > 1) { fram /= l; sida /= l; }
      }
      if (!fram && !sida) return false;
      const s = Math.sin(ogon.yaw), c = Math.cos(ogon.yaw);
      ogon.x += (s * fram - c * sida) * fart * dt;
      ogon.z += (c * fram + s * sida) * fart * dt;
      ogon.x = Math.max(kant.x0, Math.min(kant.x1, ogon.x)); ogon.z = Math.max(kant.z0, Math.min(kant.z1, ogon.z));
      placera();
      return true;
    };

    // ------------------------------------------------------------------
    // Modellera (0.10.0): rita volymer med mått, markera, flytta, vrida, snäppa och länka.
    // Bara med mus (datorn); på mobilen visas skissen som förut.
    // ------------------------------------------------------------------
    const skissLyssnare = [], husLyssnare = [];
    let historik = [], framat = [], placering = null, spoke = null, skissDrag = null, senasteSnapp = null, skissAndrad = false;
    const perId = id => volymer.find(v => v.id === id);
    const nyttId = () => 'v' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    const nyttNamn = (bas = 'Volym') => { let n = bas === 'Volym' ? volymer.length + 1 : volymer.filter(v => String(v.namn || '').startsWith(bas)).length + 1; while (volymer.some(v => v.namn === `${bas} ${n}` || String(v.namn || '').startsWith(`${bas} ${n} (`))) n++; return `${bas} ${n}`; };
    // imorterade volymer vars golv ligger på marken följer marken när de flyttas
    volymer.forEach(v => {
      if (!v.primitiv || v.primitiv.typ !== 'polygon' || v.primitiv.golvAuto) return;
      const c = V3.mitt(v);
      if (Math.abs(markZ(c[0], c[1]) - v.golv) < 0.05) v.primitiv.golvAuto = true;
    });
    /** Hur långt det är (m) från den snäppta sidan till linjen den snäppte mot. */
    const aktuelltAvstand = () => {
      const sn = senasteSnapp, v = sn && sn.linje && perId(sn.id);
      if (!v) return null;
      const a = v.fotavtryck[sn.linje.sida % v.fotavtryck.length];
      return Math.round(((a[0] - sn.linje.p[0]) * sn.linje.n[0] + (a[1] - sn.linje.p[1]) * sn.linje.n[1]) * 1000) / 1000;
    };
    const meddelaSkiss = typ => {
      if (typ === 'andrad' && fasadData) { fasadData = null; fasadLage = null; ritaFasadsol(); }
      const v = valdId && perId(valdId);
      const ut = { typ, redigera, toppvy, volymer: volymer.map(kopia), vald: v ? kopia(v) : null, placerar: !!placering || !!ritning, ritar: ritning ? ritning.bas : null, vrider: !!vridOp, matar: !!matning,
        grupp: v ? V3.komponent(volymer, v.id).size : 0, under: v && v.primitiv && v.primitiv.pa ? (perId(v.primitiv.pa) || {}).namn || null : null,
        snapp: senasteSnapp && v && senasteSnapp.id === v.id ? { typ: senasteSnapp.typ, mot: senasteSnapp.mot, avstand: aktuelltAvstand() } : null,
        kanAngra: historik.length > 0, kanGoraOm: framat.length > 0, andrad: skissAndrad };
      skissLyssnare.forEach(f => { try { f(ut); } catch (e) { console.error(e); } });
    };
    const sparaHistorik = () => { historik.push(JSON.stringify(volymer)); if (historik.length > 80) historik.shift(); framat = []; };
    // mål att snäppa mot: befintliga hus, fastighetsgränser och de andra volymerna
    const fastaMal = [];
    (data.befintliga || []).forEach(v => fastaMal.push({ pts: v.fotavtryck, sluten: true, mot: 'befintligt hus', prio: 1, z: isFinite(v.golv) && isFinite(v.takfot) ? [v.golv, v.golv + v.takfot] : null }));
    (data.fotavtryck || []).forEach(f => fastaMal.push({ pts: f, sluten: true, mot: 'befintligt hus', prio: 1 }));
    (data.fastigheter || []).forEach(f => fastaMal.push({ pts: f, sluten: false, mot: 'fastighetsgräns', prio: 2 }));
    fastaMal.forEach(m => { const xs = m.pts.map(p => p[0]), ys = m.pts.map(p => p[1]); m.box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; });
    // utanLm (0.17.10, JL): omgivningen fäster bara mot andra kroppar, inte mot Lantmäteriets hus och gränser (fastaMal)
    const utanLm = ids => [...ids].some(id => { const v = perId(id); return v && v.roll === 'omgivning'; });
    const malFor = (fot, utom, r, utan = false) => {
      const xs = fot.map(p => p[0]), ys = fot.map(p => p[1]), b = [Math.min(...xs) - r, Math.max(...xs) + r, Math.min(...ys) - r, Math.max(...ys) + r];
      const ut = fastaMal.filter(m => !utan && m.box[1] >= b[0] && m.box[0] <= b[1] && m.box[3] >= b[2] && m.box[2] <= b[3]);
      volymer.forEach(v => { if (!utom.has(v.id)) ut.push({ pts: v.fotavtryck, sluten: true, mot: v.namn }); });
      return ut;
    };
    /** Golvet för en volym som följer underlaget: den volym den står på, annars marken mitt under. */
    const golvFor = (v, utom) => {
      const u = V3.underlag(v, volymer, utom), c = V3.mitt(v);
      return u ? { golv: Math.round((u.golv + u.takfot) * 1000) / 1000, pa: u.id } : { golv: Math.round(markZ(c[0], c[1]) * 100) / 100, pa: null };
    };
    /** Volymerna som står på id, direkt eller ovanpå varandra (de kan inte bära den). */
    const ovanpa = id => {
      const ut = new Set();
      for (let andr = true; andr;) {
        andr = false;
        for (const v of volymer) if (v.primitiv && v.primitiv.pa && !ut.has(v.id) && (v.primitiv.pa === id || ut.has(v.primitiv.pa))) { ut.add(v.id); andr = true; }
      }
      return ut;
    };
    /** Volymer som följer underlaget får rätt golv igen (nerifrån och upp), utom de i utom. */
    const foljUnderlag = (utom = new Set()) => {
      for (let varv = 0; varv < 4; varv++) {
        let andr = false;
        for (const v of volymer.slice().sort((a, b) => a.golv - b.golv)) {
          if (utom.has(v.id) || !v.primitiv || !v.primitiv.golvAuto) continue;
          // en kropp i samma kedja kan bära den (0.17.1: en staplad kropp föll ner till marken när den låstes ihop med
          // den under); bara de som står ovanpå den kan inte det
          const g = golvFor(v, ovanpa(v.id));
          if (Math.abs(g.golv - v.golv) > 1e-3 || g.pa !== v.primitiv.pa) { v.golv = g.golv; v.primitiv.pa = g.pa; andr = true; }
        }
        if (!andr) break;
      }
    };
    const andring = () => { skissAndrad = true; foljUnderlag(); ritaSkiss(); bygOverlagg(); meddelaSkiss('andrad'); };
    const ogonblick = id => new Map([...V3.komponent(volymer, id)].map(i => [i, kopia(perId(i))]));
    const aterstallFran = start => start.forEach((s0, id) => { const v = perId(id); v.primitiv = kopia(s0.primitiv); v.golv = s0.golv; V3.uppdatera(v); });
    /** Flyttar gruppen (dx, dy) från läget i start, snäpper och låter golvet följa underlaget. */
    /** Punkten för ett hörngrepp: -1 mitten, 100 + k pelarens kontrollpunkt k (0.17.6), annars fotavtryckets hörn. */
    const hornPunkt = (v, i) => {
      if (!v) return null;
      if (i === -1) return [v.primitiv.x, v.primitiv.y];
      if (i >= 100) { const q = KRO().styrpunkter(v)[i - 100]; return q ? q.p : null; }
      return v.fotavtryck[i] || null;
    };
    const flyttaGrupp = (start, primId, dx, dy, { snappa = true, tol = 0.5, horn = null } = {}) => {
      aterstallFran(start);
      const ids = new Set(start.keys()), prim = perId(primId);
      ids.forEach(id => V3.flytta(perId(id), dx, dy));
      senasteSnapp = null;
      if (snappa) {
        // hörngreppet (0.17.1): bara det hörnet fäster, mot andra hörn och kanter
        const fot = horn != null && hornPunkt(prim, horn) ? [hornPunkt(prim, horn)] : prim.fotavtryck;
        let mal = malFor(prim.fotavtryck, ids, tol + 1, utanLm(ids)), sn = V3.snapp(fot, mal, tol);
        // det ursprungliga läget går också att fästa mot (0.17.5.1, HH), men de andra kropparna går före
        if (!sn) {
          mal = [];
          start.forEach(s0 => { if (s0.fotavtryck && s0.fotavtryck.length >= 2) mal.push({ pts: s0.fotavtryck, sluten: true, mot: 'ursprungligt läge' }); });
          sn = mal.length ? V3.snapp(fot, mal, tol) : null;
          // att stå kvar där den var är inget snäpp
          if (sn && Math.hypot(dx + sn.dx, dy + sn.dy) < 1e-6) sn = null;
        }
        if (sn) { ids.forEach(id => V3.flytta(perId(id), sn.dx, sn.dy)); senasteSnapp = Object.assign(sn, { id: primId, mot: mal[sn.mal].mot }); }
      }
      if (prim.primitiv.golvAuto) {
        const u = new Set(ids); ids.forEach(id => ovanpa(id).forEach(i => u.add(i)));
        const g = golvFor(prim, u), dz = g.golv - prim.golv;
        prim.primitiv.pa = g.pa;
        if (Math.abs(dz) > 1e-6) ids.forEach(id => { const v = perId(id); v.golv = Math.round((v.golv + dz) * 1000) / 1000; });
      }
      return senasteSnapp;
    };
    const vridGrupp = (start, primId, grader) => {
      aterstallFran(start);
      const p = perId(primId).primitiv;
      start.forEach((s0, id) => V3.vrid(perId(id), grader, p.x, p.y));
    };

    // --- träffar under pekaren
    const ray = new THREE.Raycaster();
    const straleFran = (sx, sy) => { const b = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((sx - b.left) / b.width * 2 - 1, -((sy - b.top) / b.height) * 2 + 1), aktivKam()); return ray; };
    const synligt = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const traffA = (sx, sy, rot, nyckel) => {
      const t = straleFran(sx, sy).intersectObjects(rot, true).find(h => h.object.isMesh && h.object.userData[nyckel] != null && synligt(h.object));
      return t ? { id: t.object.userData[nyckel], punkt: t.point } : null;
    };
    /** Var strålen träffar ett vågrätt plan på världshöjden y, i zonens koordinater. */
    const iPlan = (sx, sy, y) => {
      const r = straleFran(sx, sy).ray;
      if (Math.abs(r.direction.y) < 1e-6) return null;
      const t = (y - r.origin.y) / r.direction.y;
      if (t < 0) return null;
      return { x: r.origin.x + r.direction.x * t + cx, y: -(r.origin.z + r.direction.z * t) + cy };
    };
    // laserdatan som snäppkälla (0.17.5.1, L): ytmodellen (RH 2000) i rutnätet, om den finns
    const dsm = data.yta && data.yta.dsm ? data.yta : null;
    let snappLaser = !!dsm;
    const dsmVid = (x, y) => {
      const i = Math.round((x - dsm.x0) / dsm.s), j = Math.round((dsm.y1 - y) / dsm.s);
      if (i < 0 || j < 0 || i >= dsm.W || j >= dsm.H) return NaN;
      return dsm.dsm[j * dsm.W + i];
    };
    /** Höjderna i laserdatan inom kroppens fotavtryck: nivåer som många celler har, och toppen (97 %). */
    const laserHojder = v => {
      const f = v.fotavtryck || [];
      if (f.length < 3) return [];
      const xs = f.map(q => q[0]), ys = f.map(q => q[1]), st = dsm.s, hs = [];
      for (let y = Math.min(...ys) + st / 2; y < Math.max(...ys); y += st) for (let x = Math.min(...xs) + st / 2; x < Math.max(...xs); x += st) {
        if (!V3.inuti(f, x, y)) continue;
        const z = dsmVid(x, y);
        if (z === z && z > v.golv + 1) hs.push(z);
      }
      if (hs.length < 5) return [];
      const fack = new Map();
      for (const z of hs) { const k = Math.round(z / 0.5); const l = fack.get(k) || []; l.push(z); fack.set(k, l); }
      const min = Math.max(4, hs.length * 0.06), ut = [];
      for (const [k, l] of fack) if (l.length >= min && l.length >= (fack.get(k - 1) || []).length && l.length >= (fack.get(k + 1) || []).length) ut.push({ v: l.reduce((a, c) => a + c, 0) / l.length, namn: 'laserhöjd' });
      hs.sort((a, c) => a - c);
      ut.push({ v: hs[Math.min(hs.length - 1, Math.floor(0.97 * hs.length))], namn: 'laserns topp' });
      return ut;
    };
    /** Var taket i laserdatan tar slut längs axeln ax från punkten fast, närmast längden nara (inom 1,5 m). */
    const laserKant = (v, fast, ax, nara) => {
      const troskel = v.golv + Math.max(1.5, 0.6 * v.takfot), tv = [-ax[1], ax[0]];
      const p = v.primitiv || {}, halv = (Math.abs(ax[0] * Math.cos((p.vrid || 0) * RAD) + ax[1] * Math.sin((p.vrid || 0) * RAD)) > 0.7 ? p.d : p.b) / 2 || 2;
      const fynd = [];
      for (const f of [-0.35, 0, 0.35]) {
        const o = f * halv;
        let fore = null, bast = null;
        for (let t = 0; t <= nara + 6; t += 0.25) {
          const z = dsmVid(fast[0] + ax[0] * t + tv[0] * o, fast[1] + ax[1] * t + tv[1] * o), inne = z > troskel;
          if (fore === true && !inne) { const k = t - 0.125; if (bast === null || Math.abs(k - nara) < Math.abs(bast - nara)) bast = k; }
          fore = inne;
        }
        if (bast !== null && Math.abs(bast - nara) < 1.5) fynd.push(bast);
      }
      if (fynd.length < 2) return null;
      fynd.sort((a, c) => a - c);
      const m = fynd[fynd.length >> 1];
      return Math.abs(m - nara) < 0.8 ? Math.round(m * 100) / 100 : null;
    };
    /** Snäppavståndet: tio pixlar i meter där man drar. */
    const tolerans = varld => {
      const mpp = toppvy ? (orto.top - orto.bottom) / H() : 2 * kamera.position.distanceTo(varld) * Math.tan(20 * RAD) / H();
      return Math.max(0.05, Math.min(3, mpp * 10));
    };

    /** En ny kropp ur mallen: basformerna i paletten (bas) i den nya modellen (0.17.0), annars som förut. */
    const skapaFranMall = (mall, x, y, id) => (mall.bas ? V3.nyKropp(mall, x, y, 0, id, id) : V3.ny(mall, x, y, 0, id, id));
    // --- spöket när en ny volym placeras
    const taBortSpoke = () => { if (spoke) { grupp.remove(spoke.grupp); kastaBort(spoke.grupp); spoke = null; } };
    const visaSpoke = (sx, sy, snappa) => {
      const p = traffMark(sx, sy);
      taBortSpoke();
      if (!p) return null;
      const v = skapaFranMall(placering.mall, p.x + cx, -p.z + cy, 'spoke');
      const g0 = golvFor(v, new Set()); v.golv = g0.golv; v.primitiv.pa = g0.pa;
      if (snappa) {
        const sn = V3.snapp(v.fotavtryck, malFor(v.fotavtryck, new Set(), 2), tolerans(new THREE.Vector3(p.x, markScen(p.x, p.z), p.z)));
        if (sn) { V3.flytta(v, sn.dx, sn.dy); const g = golvFor(v, new Set()); v.golv = g.golv; v.primitiv.pa = g.pa; }
      }
      spoke = { v, grupp: byggVolym(v, spokMat, spokMat) };
      grupp.add(spoke.grupp);
      return v;
    };
    const placeraVolym = v => {
      sparaHistorik();
      v.id = nyttId(); v.namn = nyttNamn(v.slag === 'pelare' ? 'Pelare' : 'Volym');
      volymer.push(v);
      placering = null; taBortSpoke(); el.style.cursor = '';
      valdId = v.id; senasteSnapp = null;
      andring();
    };

    // --- ikoner ovanpå scenen: kedjor där volymer möts och ett handtag för att vrida den valda
    const overlagg = document.createElement('div');
    overlagg.className = 'vy3d-overlagg';
    yta.append(overlagg);
    const KEDJA = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    const VRID = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    let ikoner = [];   // { el, punkt: [x, y, z] (zon) }
    let altIkoner = [];   // hus med modeller i biblioteket (0.17.7): { el, id, punkt }
    const tillSkarm = q => {
      const w = iScen(q[0], q[1], q[2]); w.y *= faktor;
      // kamerans matris uppdateras annars först när scenen ritas, så ikonerna och handtagen låg en bild
      // efter kameran och darrade när vyn rörde sig (0.17.1, FT)
      const k = aktivKam(); k.updateMatrixWorld();
      w.project(k);
      return { x: (w.x + 1) / 2 * el.clientWidth, y: (1 - w.y) / 2 * el.clientHeight, syns: w.z < 1 && w.z > -1 && Math.abs(w.x) < 1.05 && Math.abs(w.y) < 1.05, framfor: w.z < 1 && w.z > -1 };
    };
    const scenPunkt = q => { const w2 = iScen(q[0], q[1], q[2]); w2.y *= faktor; return w2; };
    uppdateraOverlagg = () => {
      overlagg.hidden = lage !== 'oversikt';
      for (const ik of ikoner) {
        const s2 = tillSkarm(ik.punkt);
        ik.el.hidden = !s2.syns || !!skissDrag;
        ik.el.style.transform = `translate(${s2.x}px, ${s2.y}px)`;
      }
      // hus med användarskapade modeller i biblioteket (0.17.7, CT): en diskret lapp över huset
      for (const ak of altIkoner) {
        const s2 = tillSkarm(ak.punkt);
        ak.el.hidden = !s2.syns || !!skissDrag || doldaHus.has(ak.id);
        ak.el.style.left = s2.x + 'px'; ak.el.style.top = s2.y + 'px';
      }
      placeraHandtag();
      if (typeof placeraMat === 'function') placeraMat();
      // punkterna att fästa mot och lappen följer kroppen när vyn flyttas (0.17.6, HR)
      if (typeof ritaFastPunkter === 'function') ritaFastPunkter();
      if (typeof flyttaLappMedVy === 'function') flyttaLappMedVy();
    };

    // --- handtagen (0.17.0, Skissa i 3D): push-pull på sidorna och ovansidan, med måttet medan man drar och
    // ett mått att skriva in efteråt (siffror och Enter). Bara handtagen går att dra, inte ytorna.
    const handtagLager = document.createElement('div');
    handtagLager.className = 'vy3d-handtagslager';
    yta.append(handtagLager);
    const mattLapp = document.createElement('div');
    mattLapp.className = 'vy3d-mattlapp'; mattLapp.hidden = true; mattLapp.setAttribute('aria-live', 'polite');
    yta.append(mattLapp);
    let handtag = [], hDrag = null, aktivt = null, skriv = '';
    // 0.17.5: det som pågår av ritning (mur, polygon, skiva), Vrid i tre klick och Flytta härifrån (se längre ner)
    let ritning = null, vridOp = null, malFlytt = null;
    const HNAMN = { pt: 'Punkt', 'b+': 'Bredd', 'b-': 'Bredd', 'd+': 'Djup', 'd-': 'Djup', r: 'Diameter', h: 'Vägghöjd', th: 'Takhöjd', sh: 'Höjd', horn: 'Hörn' };
    // pilen på push-pull-handtagen (0.17.1, FT): pekar åt höger i ritningen och vrids efter axeln på skärmen
    const PIL = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M2 10h11M9 5l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const tal2 = x => (Math.round(x * 100) / 100).toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const axlar = v => { const a = (v.primitiv.vrid || 0) * RAD; return { u: [Math.cos(a), Math.sin(a)], w: [-Math.sin(a), Math.cos(a)] }; };
    const kanHandtag = v => !!v && !!v.primitiv && ['block', 'cylinder', 'prisma', 'sfar', 'mur', 'yta', 'polygon'].includes(v.primitiv.typ) && !V3.komponentLast(volymer, v.id) && !v.lastForm;
    /** Punkterna i mur, skiva och polygon (0.17.5) i zonen. */
    const punkterI = v => { const p = v.primitiv, r = (p.vrid || 0) * RAD, c = Math.cos(r), s2 = Math.sin(r); return (p.pts || []).map(([u, w]) => [p.x + u * c - w * s2, p.y + u * s2 + w * c]); };
    /** Handtagen för kroppen: { typ, punkt (zon, RH 2000), axel ([x, y] eller 'z') }. */
    const handtagFor = v => {
      if (!kanHandtag(v)) return [];
      const p = v.primitiv, { u, w } = axlar(v), c = [p.x, p.y], ut = [];
      // mur, skiva och polygon (0.17.5): ett grepp per punkt och höjden
      if (['mur', 'yta', 'polygon'].includes(p.typ)) {
        if (!Array.isArray(p.pts) || p.pts.length > 40) return ut;
        punkterI(v).forEach((q, i) => ut.push({ typ: 'pt', i, punkt: [q[0], q[1], p.typ === 'mur' ? markZ(q[0], q[1]) : v.golv], axel: null }));
        const t = p.typ === 'mur' ? (() => { const q = punkterI(v)[0]; return [q[0], q[1], markZ(q[0], q[1]) + v.takfot]; })() : [c[0], c[1], v.golv + v.takfot];
        ut.push({ typ: 'h', punkt: t, axel: 'z' });
        return ut;
      }
      const pa = (d, s0, z) => [c[0] + d[0] * s0, c[1] + d[1] * s0, z];
      // pelaren (0.17.5.1, HI): mitten är fästpunkten; måtten ställs in i panelen
      if (v.slag === 'pelare') {
        // rutan runt pelaren (0.17.6, HS): hörnen, sidornas mitt och mitten
        KRO().styrpunkter(v).forEach((q, k) => ut.push({ typ: 'horn', i: k ? 100 + k : -1, punkt: [q.p[0], q.p[1], v.golv], axel: null }));
        ut.push({ typ: 'h', punkt: [c[0], c[1], v.golv + v.takfot], axel: 'z' });
        return ut;
      }
      // sidornas handtag mitt på väggen (0.17.1, FT), så att pilen sitter på ytan den drar i
      const topp = V3.topp(v), hm = v.golv + v.takfot / 2;
      if (p.typ === 'sfar') {
        const R = p.b / 2, zc = v.golv + v.takfot - R;
        ut.push({ typ: 'r', punkt: pa(u, R, Math.max(v.golv + 0.3, zc)), axel: u });
        ut.push({ typ: 'sh', punkt: [c[0], c[1], v.golv + v.takfot], axel: 'z' });
        return ut;
      }
      const B = p.typ === 'cylinder' ? (p.diam || p.b) : p.b;
      if (p.typ === 'cylinder') ut.push({ typ: 'r', punkt: pa(u, B / 2, hm), axel: u });
      else {
        ut.push({ typ: 'b+', punkt: pa(u, B / 2, hm), axel: u }, { typ: 'b-', punkt: pa(u, -B / 2, hm), axel: [-u[0], -u[1]] });
        ut.push({ typ: 'd+', punkt: pa(w, p.d / 2, hm), axel: w }, { typ: 'd-', punkt: pa(w, -p.d / 2, hm), axel: [-w[0], -w[1]] });
      }
      // greppen i hörnen (0.17.1, FT): flyttar kroppen, och hörnet fäster mot andra hörn
      if (p.typ !== 'cylinder' && (v.fotavtryck || []).length <= 8) v.fotavtryck.forEach((q, i) => ut.push({ typ: 'horn', i, punkt: [q[0], q[1], v.golv], axel: null }));
      const platt = topp - (v.golv + v.takfot) < 0.05;
      // vägghöjden: mitt på taket när det är platt, annars vid takfoten på den sida som syns
      if (platt) ut.push({ typ: 'h', punkt: [c[0], c[1], v.golv + v.takfot], axel: 'z' });
      else {
        const sida = p.typ === 'cylinder' ? pa(u, -B / 2, v.golv + v.takfot) : pa(w, -p.d / 2, v.golv + v.takfot);
        ut.push({ typ: 'h', punkt: sida, axel: 'z' });
        if (V3.nyStil(p) || p.typ === 'prisma') ut.push({ typ: 'th', punkt: [c[0], c[1], topp], axel: 'z' });
      }
      return ut;
    };
    const vardeFor = (v, typ) => {
      const p = v.primitiv;
      if (typ === 'b+' || typ === 'b-') return p.b;
      if (typ === 'd+' || typ === 'd-') return p.d;
      if (typ === 'r') return p.diam || p.b;
      if (typ === 'th') return V3.nyStil(p) ? p.th || 0 : V3.topp(v) - v.golv - v.takfot;
      return v.takfot;
    };
    /** Sätter måttet x på handtaget typ, med kroppen som den var i s0 (motsatta sidan står still). */
    const satHandtag = (v, typ, x, s0) => {
      const p = v.primitiv, q = s0.primitiv, { u, w } = axlar(s0);
      if (!(x === x)) return;
      if (typ === 'b+' || typ === 'b-' || typ === 'd+' || typ === 'd-') {
        const ax = typ[0] === 'b' ? u : w, nytt = Math.max(0.5, x), diff = nytt - q[typ[0]], t = typ[1] === '+' ? 1 : -1;
        p[typ[0]] = Math.round(nytt * 1000) / 1000;
        p.x = Math.round((q.x + ax[0] * diff / 2 * t) * 1000) / 1000; p.y = Math.round((q.y + ax[1] * diff / 2 * t) * 1000) / 1000;
      } else if (typ === 'r') { if (p.diam != null && !V3.nyStil(p)) p.diam = Math.max(0.5, x); else p.b = Math.max(0.5, x); if (p.typ === 'sfar') v.takfot = Math.min(v.takfot, p.b); }
      else if (typ === 'th') p.th = Math.max(0, x);
      else if (typ === 'sh') v.takfot = Math.min(p.b, Math.max(0.1, x));
      else v.takfot = Math.max(0.1, x);
      V3.uppdatera(v);
    };
    const byggHandtag = () => {
      if (hDrag) return;
      handtagLager.innerHTML = ''; handtag = [];
      const v = redigera && lage === 'oversikt' && valdId && !ritning && !vridOp && !malFlytt ? perId(valdId) : null;
      if (!v) { mattLapp.hidden = true; return; }
      if (aktivt && aktivt.id !== v.id) { aktivt = null; skriv = ''; }
      for (const h of handtagFor(v)) {
        const b = document.createElement('button');
        const grepp = h.typ === 'horn' || h.typ === 'pt';
        b.type = 'button'; b.className = 'vy3d-handtag' + (grepp ? ' horn' : ' pil') + (aktivt && aktivt.typ === h.typ ? ' aktivt' : '');
        if (!grepp) b.innerHTML = PIL;
        b.title = h.typ === 'horn' && h.i === -1 ? 'Mitten: dra för att flytta pelaren, klicka för smartmenyn. Mitten fäster mot hörn och kanter. Alt utan snäpp.'
          : h.typ === 'horn' ? 'Hörn: dra för att flytta kroppen, klicka för smartmenyn. Hörnet fäster mot andra hörn. Alt utan snäpp.'
          : h.typ === 'pt' ? 'Punkt: dra för att flytta den. Den fäster mot hörn och 45°; Alt utan snäpp.'
            : `${HNAMN[h.typ]}: dra, eller klicka och skriv ett mått och Enter. Alt utan snäpp.`;
        b.setAttribute('aria-label', h.typ === 'horn' && h.i === -1 ? 'Mitten' : HNAMN[h.typ]);
        b.addEventListener('pointerdown', e => startaHandtag(e, h, b));
        b.addEventListener('pointermove', e => { if (hDrag && e.pointerId === hDrag.pekare) draHandtag(e); else if (skissDrag && skissDrag.horn != null) flyttDrag(e); });
        const slut = e => { if (hDrag && e.pointerId === hDrag.pekare) slutaHandtag(); else if (skissDrag && skissDrag.horn != null && e.pointerId === skissDrag.pekare) slutaDra(); };
        b.addEventListener('pointerup', slut); b.addEventListener('pointercancel', slut);
        handtagLager.append(b);
        handtag.push(Object.assign({ el: b }, h));
      }
      // gavelspetsarna i gårdens hörn (0.17.5.1): två trianglar per hörn, en för varje länga; klick växlar om längan
      // går igenom med en gavelspets eller om hörnet är gerat
      const pg0 = v.primitiv || {};
      if (pg0.typ === 'block' && pg0.gard && pg0.tak && pg0.tak !== 'platt' && !v.lastForm) {
        const { u, w } = axlar(v), B = pg0.b / 2, D = pg0.d / 2, hd = Math.max(1, Math.min(pg0.gard.husdjup || 10, Math.min(pg0.b, pg0.d) / 2 - 0.5));
        const z = v.golv + v.takfot + (pg0.th || 0) * 0.55;
        for (const su of [-1, 1]) for (const sv of [-1, 1]) {
          const nyckel = `${su},${sv}`, f = (pg0.gard.gavlar || {})[nyckel] || { x: false, z: false };
          for (const led of ['x', 'z']) {
            const a = led === 'x' ? [B - hd * 0.22, D - hd / 2] : [B - hd / 2, D - hd * 0.22];
            const q = [pg0.x + u[0] * su * a[0] + w[0] * sv * a[1], pg0.y + u[1] * su * a[0] + w[1] * sv * a[1], z];
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'vy3d-gavelspets' + (f[led] ? ' pa' : '');
            b.innerHTML = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 1.5L11 10.5H1z"/></svg>';
            b.setAttribute('aria-pressed', String(!!f[led]));
            b.title = f[led] ? 'Gavelspets: längan går igenom till hörnet. Klicka för att gera hörnet.' : 'Klicka för en gavelspets här: längan går igenom till hörnet.';
            b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
            b.addEventListener('click', e => {
              e.preventDefault(); e.stopPropagation();
              const k = perId(v.id); if (!k || !k.primitiv.gard) return;
              sparaHistorik();
              const g = k.primitiv.gard.gavlar || (k.primitiv.gard.gavlar = {}), f0 = g[nyckel] || { x: false, z: false };
              g[nyckel] = Object.assign({}, f0, { [led]: !f0[led] });
              if (!g[nyckel].x && !g[nyckel].z) delete g[nyckel];
              V3.uppdatera(k); andring();
            });
            handtagLager.append(b);
            handtag.push({ el: b, typ: 'spets', punkt: q });
          }
        }
      }
      // vinklarna i hörnen på en oregelbunden form (0.17.5.1)
      for (const h of V3.hornVinklar(v)) {
        const l = document.createElement('span');
        l.className = 'vy3d-vinkel';
        l.textContent = `${tal2(h.vinkel).replace(/,00$/, '')}°`;
        handtagLager.append(l);
        const z = v.primitiv && v.primitiv.typ === 'mur' ? markZ(h.p[0], h.p[1]) : v.golv;
        handtag.push({ el: l, typ: 'vinkel', punkt: [h.p[0], h.p[1], z], mot: [h.p[0] + h.bisektris[0], h.p[1] + h.bisektris[1], z] });
      }
      placeraHandtag();
    };
    function placeraHandtag() {
      handtagLager.hidden = lage !== 'oversikt';
      const kp = aktivKam().position;
      // en kropp som är liten på skärmen får inga handtag: de skulle täcka den, så att den inte gick att ta tag i
      const vk = valdId && perId(valdId);
      let liten = false;
      if (vk && vk.fotavtryck && !hDrag) {
        const sp = vk.fotavtryck.map(q => tillSkarm([q[0], q[1], vk.golv]));
        liten = Math.max(Math.max(...sp.map(q => q.x)) - Math.min(...sp.map(q => q.x)), Math.max(...sp.map(q => q.y)) - Math.min(...sp.map(q => q.y))) < 56;
      }
      handtagLager.classList.toggle('liten', liten);
      for (const h of handtag) {
        const s2 = tillSkarm(h.punkt);
        // en sida som vetter bort från kameran har inget handtag (det svävade bakom kroppen)
        let vetter = true, vinkel = 0;
        // rakt uppifrån går det inte att dra i höjden, och pilen skulle ligga mitt på taket där man tar tag i kroppen
        if (h.axel === 'z') { vinkel = -90; vetter = !toppvy; }
        else if (h.axel) {
          const P = scenPunkt(h.punkt), N = new THREE.Vector3(h.axel[0], 0, -h.axel[1]);
          vetter = toppvy || N.dot(new THREE.Vector3().subVectors(kp, P)) > 0;
          const s3 = tillSkarm([h.punkt[0] + h.axel[0], h.punkt[1] + h.axel[1], h.punkt[2]]);
          vinkel = Math.atan2(s3.y - s2.y, s3.x - s2.x) / RAD;
        }
        if (h.typ === 'spets') {
          h.el.hidden = !s2.syns || !!hDrag || !!skissDrag;
          h.el.style.transform = `translate(${s2.x.toFixed(1)}px, ${s2.y.toFixed(1)}px)`;
          continue;
        }
        if (h.typ === 'vinkel') {
          const m = tillSkarm(h.mot), dx = m.x - s2.x, dy = m.y - s2.y, l = Math.hypot(dx, dy) || 1;
          h.el.hidden = !s2.syns || !!hDrag || !!skissDrag;
          h.el.style.transform = `translate(${(s2.x + dx / l * 24).toFixed(1)}px, ${(s2.y + dy / l * 24).toFixed(1)}px) translate(-50%, -50%)`;
          continue;
        }
        const dras = hDrag && hDrag.typ === h.typ && hDrag.i === h.i;
        if (h.typ === 'pt') { h.el.hidden = !s2.syns || (!!hDrag && !dras) || !!skissDrag; h.el.style.transform = `translate(${s2.x.toFixed(1)}px, ${s2.y.toFixed(1)}px)`; continue; }
        h.el.hidden = !s2.syns || (!!skissDrag && !(h.typ === 'horn' && skissDrag.horn === h.i)) || (!vetter && !dras) || (!!hDrag && !dras && h.typ === 'horn');
        h.el.style.transform = `translate(${s2.x.toFixed(1)}px, ${s2.y.toFixed(1)}px)` + (h.typ === 'horn' ? '' : ` rotate(${vinkel.toFixed(1)}deg)`);
      }
      visaMattLapp();
    }
    function visaMattLapp() {
      const v = valdId && perId(valdId), a = hDrag || aktivt;
      if (a && a.typ === 'pt') { mattLapp.hidden = true; return; }
      const h = a && handtag.find(x => x.typ === a.typ);
      if (!v || !h || !redigera) { mattLapp.hidden = true; return; }
      const s2 = tillSkarm(h.punkt);
      mattLapp.hidden = !s2.syns;
      mattLapp.style.transform = `translate(${s2.x + 14}px, ${s2.y - 30}px)`;
      mattLapp.textContent = `${HNAMN[h.typ]} ${skriv ? skriv + ' ▍' : tal2(vardeFor(v, h.typ))} m` + (hDrag && hDrag.snapp ? ` · ${hDrag.snapp}` : '');
      mattLapp.classList.toggle('skriver', !!skriv);
    }
    /** Var på axeln (parametern t) strålen från pekaren går närmast. P0 i scenen, D enhetsvektor i scenen. */
    const axelParam = (sx, sy, P0, D) => {
      const r2 = straleFran(sx, sy).ray, O = r2.origin, R = r2.direction;
      const w0 = new THREE.Vector3().subVectors(P0, O), b = D.dot(R), d = D.dot(w0), e2 = R.dot(w0), n = 1 - b * b;
      if (Math.abs(n) < 1e-6) return null;
      return (b * e2 - d) / n;
    };
    function startaHandtag(e, h, knapp) {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const v = perId(valdId);
      if (!v) return;
      knapp.setPointerCapture(e.pointerId);
      if (h.typ === 'horn') {
        const y = (v.golv - zmin) * faktor, q0 = iPlan(e.clientX, e.clientY, y);
        if (!q0) return;
        const hp = hornPunkt(v, h.i);
        skissDrag = { typ: 'flytta', id: v.id, y, varld: scenPunkt([hp[0], hp[1], v.golv]), fran: q0, ned: [e.clientX, e.clientY], start: ogonblick(v.id), flyttat: false, pekare: e.pointerId, horn: h.i };
        return;
      }
      // ett fält i panelen ska inte få måttet som skrivs efteråt
      if (document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) document.activeElement.blur();
      sparaHistorik();
      if (h.typ === 'pt') {
        hDrag = { typ: 'pt', i: h.i, id: v.id, s0: kopia(v), pekare: e.pointerId, flyttat: false, ned: [e.clientX, e.clientY], punkt: h.punkt, axel: null };
        return;
      }
      if (!V3.nyStil(v.primitiv) && v.primitiv.typ !== 'polygon') { V3.tillNyStil(v); }
      const P0 = scenPunkt(h.punkt), D = h.axel === 'z' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(h.axel[0], 0, -h.axel[1]);
      const t0 = axelParam(e.clientX, e.clientY, P0, D);
      hDrag = { typ: h.typ, id: v.id, s0: kopia(v), P0, D, t0: t0 == null ? 0 : t0, pekare: e.pointerId, flyttat: false, ned: [e.clientX, e.clientY], punkt: h.punkt, axel: h.axel };
      aktivt = { typ: h.typ, id: v.id }; skriv = '';
      handtag.forEach(x => x.el.classList.toggle('aktivt', x.typ === h.typ));
      visaMattLapp();
    }
    function draHandtag(e) {
      const d = hDrag, v = perId(d.id);
      if (!v) return;
      if (!d.flyttat && Math.hypot(e.clientX - d.ned[0], e.clientY - d.ned[1]) < 3) return;
      d.flyttat = true;
      if (d.typ === 'pt') {
        // en punkt i mur, skiva eller polygon (0.17.5): i planet där den ligger, fäster mot hörn
        const p = v.primitiv, hh = !e.altKey && hornNara(e, new Set([v.id]));
        let q = hh ? [hh.p[0], hh.p[1]] : (() => { const m = markPunkt(e); return m && [m[0], m[1]]; })();
        if (!q) return;
        if (!hh && !e.altKey) q = q.map(x => Math.round(x * 10) / 10);
        // en ände dragen till den andra änden sluter muren när man släpper (0.17.5.1, HJ)
        d.sluta = false;
        const n0 = d.s0.primitiv.pts.length;
        if (p.typ === 'mur' && !p.sluten && n0 >= 4 && (d.i === 0 || d.i === n0 - 1)) {
          const s0v = kopia(d.s0); V3.uppdatera(s0v);
          const P0 = punkterI(s0v), andra = P0[d.i === 0 ? n0 - 1 : 0], s2 = tillSkarm([andra[0], andra[1], markZ(andra[0], andra[1])]), [px, py] = pixel(e);
          if (Math.hypot(s2.x - px, s2.y - py) < 14) { q = andra.slice(); d.sluta = true; }
        }
        visaFastPunkter(e, new Set([v.id]), hh || null);
        const r = (p.vrid || 0) * RAD, dx = q[0] - p.x, dy = q[1] - p.y;
        p.pts = d.s0.primitiv.pts.map(x => x.slice());
        p.pts[d.i] = [Math.round((dx * Math.cos(r) + dy * Math.sin(r)) * 1000) / 1000, Math.round((-dx * Math.sin(r) + dy * Math.cos(r)) * 1000) / 1000];
        V3.uppdatera(v);
        ritaSkiss({ kanter: false });
        const ny = handtagFor(v);
        for (const h of handtag) { const n = ny.find(x => x.typ === h.typ && x.i === h.i); if (n) h.punkt = n.punkt; }
        placeraHandtag();
        meddelaSkiss('drar');
        return;
      }
      const t = axelParam(e.clientX, e.clientY, d.P0, d.D);
      if (t == null) return;
      let delta = t - d.t0;
      if (d.axel === 'z') delta /= faktor;
      const fak = d.typ === 'r' ? 2 : 1, bas = vardeFor(d.s0, d.typ);
      let x = bas + delta * fak;
      d.snapp = null;
      if (!e.altKey) {
        // snäpp mot andra kroppars hörn längs axeln och deras höjder; annars hela decimeter
        const tol = tolerans(d.P0) * 0.8, utom = V3.komponent(volymer, d.id);
        let bast = null;
        if (d.axel === 'z') {
          const z0 = d.typ === 'th' ? d.s0.golv + d.s0.takfot : d.s0.golv;
          for (const o of volymer) if (!utom.has(o.id)) for (const [z, namn] of [[o.golv + o.takfot, 'takfot'], [V3.topp(o), 'topp']]) {
            const kand = z - z0;
            if (Math.abs(kand - x) < tol && (!bast || Math.abs(kand - x) < bast.d)) bast = { x: kand, d: Math.abs(kand - x), text: `${o.namn}s ${namn}` };
          }
          // laserdatan (0.17.5.1, L): takets nivåer och toppen inom kroppen
          if (snappLaser && dsm) for (const k of laserHojder(d.s0)) {
            if (d.typ === 'th' && k.namn !== 'laserns topp') continue;
            const kand = k.v - z0;
            if (kand > 0.1 && Math.abs(kand - x) < tol * 1.5 && (!bast || Math.abs(kand - x) < bast.d)) bast = { x: kand, d: Math.abs(kand - x), text: k.namn };
          }
        } else if (d.typ !== 'r') {
          const F0 = d.punkt, ax = d.axel;
          for (const o of volymer) if (!utom.has(o.id)) for (const q of o.fotavtryck || []) {
            const s0 = (q[0] - F0[0]) * ax[0] + (q[1] - F0[1]) * ax[1], kand = bas + s0;
            if (Math.abs(kand - x) < tol && (!bast || Math.abs(kand - x) < bast.d)) bast = { x: kand, d: Math.abs(kand - x), text: o.namn };
          }
          // takets kant i laserdatan (0.17.5.1, L), från den motsatta sidan och utåt
          if (snappLaser && dsm) {
            const k = laserKant(d.s0, [F0[0] - ax[0] * bas, F0[1] - ax[1] * bas], ax, x);
            if (k != null && (!bast || Math.abs(k - x) < bast.d)) bast = { x: k, d: Math.abs(k - x), text: 'takets kant i laserdatan' };
          }
        }
        if (bast) { x = bast.x; d.snapp = bast.text; } else x = Math.round(x * 10) / 10;
      }
      satHandtag(v, d.typ, x, d.s0);
      ritaSkiss({ kanter: false });
      const ny = handtagFor(v);
      for (const h of handtag) { const n = ny.find(q => q.typ === h.typ); if (n) h.punkt = n.punkt; }
      placeraHandtag();
      meddelaSkiss('drar');
    }
    function slutaHandtag() {
      const d = hDrag;
      hDrag = null;
      if (!d) return;
      visaFastPunkter(null);
      if (!d.flyttat) {
        historik.pop(); byggHandtag();
        // klick på en pil (0.17.5, HF): smartmenyn med måttet; på en punkt kroppens meny (där muren kan slutas)
        const b = el.getBoundingClientRect();
        if (d.typ !== 'pt') oppnaMeny3d({ typ: 'sida', id: d.id, h: d.typ, axel: d.axel }, d.ned[0] - b.left, d.ned[1] - b.top);
        else oppnaMeny3d({ typ: 'kropp', id: d.id, pt: d.i }, d.ned[0] - b.left, d.ned[1] - b.top);
        return;
      }
      if (d.typ === 'pt' && d.sluta) {
        const v = perId(d.id);
        if (v) { v.primitiv.pts = d.s0.primitiv.pts.filter((x, i) => i !== d.i).map(x => x.slice()); v.primitiv.sluten = true; V3.uppdatera(v); beskedSkiss('Muren är sluten.'); }
      }
      andring();
    }
    /** Ett inskrivet mått på det aktiva handtaget: siffror, komma, Backspace, Enter och Esc. true om tangenten togs. */
    const skrivTangent = e => {
      if (!redigera || !aktivt || hDrag) return false;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') || e.ctrlKey || e.metaKey || e.altKey) return false;
      if (/^[0-9]$/.test(e.key) || ((e.key === ',' || e.key === '.') && !/[,.]/.test(skriv))) skriv += e.key === '.' ? ',' : e.key;
      else if (e.key === 'Backspace' && skriv) skriv = skriv.slice(0, -1);
      else if (e.key === 'Enter' && skriv) {
        const v = perId(aktivt.id), x = Number(skriv.replace(',', '.'));
        skriv = '';
        if (SM3) SM3.stang();
        if (v && isFinite(x) && x > 0) {
          sparaHistorik();
          if (!V3.nyStil(v.primitiv) && v.primitiv.typ !== 'polygon') V3.tillNyStil(v);
          satHandtag(v, aktivt.typ, x, kopia(v));
          andring();
        }
      } else return false;
      e.preventDefault(); e.stopPropagation();
      visaMattLapp();
      return true;
    };
    window.addEventListener('keydown', e => { skrivTangent(e); }, true);
    const bygOverlagg = () => {
      byggHandtag();
      overlagg.innerHTML = ''; ikoner = [];
      if (!redigera || lage !== 'oversikt') return;
      for (const k of V3.kontakter(volymer)) {
        const a = perId(k.a), b = perId(k.b), lank = V3.lankade(a, b);
        const knapp = document.createElement('button');
        knapp.type = 'button'; knapp.className = 'vy3d-kedja' + (lank ? ' lankad' : '');
        knapp.innerHTML = KEDJA; knapp.dataset.a = k.a; knapp.dataset.b = k.b;
        knapp.title = lank ? `${a.namn} och ${b.namn} sitter ihop. Klicka för att lösa upp.` : `Klicka för att sätta ihop ${a.namn} och ${b.namn}, så att de flyttas och vrids tillsammans.`;
        knapp.setAttribute('aria-pressed', String(lank));
        knapp.addEventListener('click', () => { sparaHistorik(); V3.vaxlaLank(a, b); andring(); });
        overlagg.append(knapp); ikoner.push({ el: knapp, punkt: k.punkt });
      }
      const v = valdId && perId(valdId);
      // en kropp med låst placering (0.16.6, planvyns Lås placering) har inget handtag att vrida med
      if (v && !V3.komponentLast(volymer, v.id)) {
        // handtaget utanför volymen, framför den sett från kameran
        const p = v.primitiv, r = Math.max(...v.fotavtryck.map(q => Math.hypot(q[0] - p.x, q[1] - p.y))) + 1.5;
        const fram = toppvy ? [0, -1] : (() => { const d = new THREE.Vector3(); kamera.getWorldDirection(d); const l = Math.hypot(d.x, d.z) || 1; return [-d.x / l, d.z / l]; })();
        const handtag = document.createElement('button');
        handtag.type = 'button'; handtag.className = 'vy3d-vrid'; handtag.innerHTML = VRID;
        handtag.title = 'Dra för att vrida. Håll ned skift för steg om 15°.';
        handtag.addEventListener('pointerdown', e => {
          if (e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          handtag.setPointerCapture(e.pointerId);
          const y = (v.golv - zmin) * faktor, q0 = iPlan(e.clientX, e.clientY, y);
          if (!q0) return;
          skissDrag = { typ: 'vrid', id: v.id, y, start: ogonblick(v.id), a0: Math.atan2(q0.y - p.y, q0.x - p.x), vrid0: p.vrid || 0, flyttat: false, pekare: e.pointerId };
        });
        handtag.addEventListener('pointermove', e => { if (skissDrag && skissDrag.typ === 'vrid' && e.pointerId === skissDrag.pekare) vridDrag(e); });
        const slut = e => { if (skissDrag && skissDrag.typ === 'vrid' && e.pointerId === skissDrag.pekare) slutaDra(); };
        handtag.addEventListener('pointerup', slut); handtag.addEventListener('pointercancel', slut);
        overlagg.append(handtag); ikoner.push({ el: handtag, punkt: [p.x + fram[0] * r, p.y + fram[1] * r, v.golv] });
      }
      uppdateraOverlagg();
    };
    const vridDrag = e => {
      const d = skissDrag, p0 = d.start.get(d.id).primitiv, q = iPlan(e.clientX, e.clientY, d.y);
      if (!q) return;
      if (!d.flyttat) { sparaHistorik(); d.flyttat = true; }
      let g = (Math.atan2(q.y - p0.y, q.x - p0.x) - d.a0) / RAD;
      if (e.shiftKey) g = Math.round((d.vrid0 + g) / 15) * 15 - d.vrid0;
      vridGrupp(d.start, d.id, Math.round(g * 100) / 100);
      senasteSnapp = null;
      ritaSkiss({ kanter: false });
      d.vridning = Math.round(((d.vrid0 + g) % 360 + 360) % 360);
      meddelaSkiss('drar');
    };
    const slutaDra = () => {
      const d = skissDrag;
      skissDrag = null;
      visaUrsprung(null); visaFastPunkter(null);
      if (d && d.flyttat) { andring(); return; }
      bygOverlagg();
      // ett klick utan att dra (0.17.5, HF): smartmenyn för hörnet eller kroppen, som i planvyn
      if (d && d.typ === 'flytta' && d.ned) {
        const b = el.getBoundingClientRect();
        oppnaMeny3d(d.horn != null ? { typ: 'horn', id: d.id, i: d.horn } : { typ: 'kropp', id: d.id, varld: d.varld ? [d.varld.x + cx, -d.varld.z + cy] : null }, d.ned[0] - b.left, d.ned[1] - b.top);
      }
    };

    // --- pekaren
    skissNed = e => {
      if (!redigera || lage !== 'oversikt' || e.pointerType !== 'mouse' || e.button !== 0 || placering || matning) return false;
      if (ritning || vridOp || malFlytt) return false;   // klicket sätter en punkt (0.17.5)
      if (e.shiftKey || e.ctrlKey || e.metaKey) return false;
      if (SM3) SM3.stang();
      const t = traffA(e.clientX, e.clientY, skiss.children, 'volym');
      if (!t) return false;
      if (valdId !== t.id) { valdId = t.id; senasteSnapp = null; ritaSkiss(); bygOverlagg(); meddelaSkiss('val'); }
      if (V3.komponentLast(volymer, t.id)) return true;   // låst placering: markeras men flyttas inte (0.16.6)
      el.setPointerCapture(e.pointerId);
      const q0 = iPlan(e.clientX, e.clientY, t.punkt.y);
      skissDrag = { typ: 'flytta', id: t.id, y: t.punkt.y, varld: t.punkt.clone(), fran: q0, ned: [e.clientX, e.clientY], start: ogonblick(t.id), flyttat: false, pekare: e.pointerId };
      return true;
    };
    skissFlytt = e => {
      if (placering && !pekare.size && !skissDrag) { visaSpoke(e.clientX, e.clientY, !e.altKey); return false; }
      if ((ritning || vridOp || malFlytt || matning) && !pekare.size && !skissDrag) { opFlytt(e); return false; }
      const d = skissDrag;
      if (!d || d.typ !== 'flytta' || e.pointerId !== d.pekare) return false;
      if (!d.flyttat && Math.hypot(e.clientX - d.ned[0], e.clientY - d.ned[1]) < 4) return true;
      const q = iPlan(e.clientX, e.clientY, d.y);
      if (!q || !d.fran) return true;
      if (!d.flyttat) { sparaHistorik(); d.flyttat = true; uppdateraOverlagg(); visaUrsprung(d.start); }
      flyttaGrupp(d.start, d.id, q.x - d.fran.x, q.y - d.fran.y, { snappa: !e.altKey, tol: tolerans(d.varld), horn: d.horn });
      visaFastPunkter(e, new Set(d.start.keys()));
      ritaSkiss({ kanter: false });
      if (d.horn != null) { const v = perId(d.id), ny = handtagFor(v); for (const h of handtag) { const n = ny.find(q => q.typ === h.typ && q.i === h.i); if (n) h.punkt = n.punkt; } placeraHandtag(); }
      meddelaSkiss('drar');
      return true;
    };
    function flyttDrag(e) { skissFlytt(e); }
    skissUpp = e => {
      if (!skissDrag || skissDrag.typ !== 'flytta' || e.pointerId !== skissDrag.pekare) return false;
      slutaDra();
      return true;
    };
    skissKlick = e => {
      if (lage !== 'oversikt' || (e.pointerType === 'mouse' && e.button !== 0)) return false;
      if (redigera && matning) { matKlick(e); return true; }
      if (redigera) {
        if (opKlick(e)) return true;
        if (SM3 && SM3.oppen()) { SM3.stang(); return true; }
        // en dold pelare i raden visas igen (0.17.5.1)
        const dp = !placering && traffA(e.clientX, e.clientY, skiss.children, 'dold');
        if (dp) { andraVald({ visa: dp.id }); return true; }
        if (placering) { const v = visaSpoke(e.clientX, e.clientY, !e.altKey); if (v) placeraVolym(v); return true; }
        if (valdId) { valdId = null; senasteSnapp = null; aktivt = null; skriv = ''; ritaSkiss(); bygOverlagg(); meddelaSkiss('val'); }
        // ett befintligt hus går att välja också när man skissar, för att ersätta det (0.17.0, CM)
        const t = husLager && traffA(e.clientX, e.clientY, husLager.children, 'hus');
        husLyssnare.forEach(f => { try { f(t ? t.id : null); } catch (err) { console.error(err); } });
        return true;
      }
      // utanför modelleringen: ett klick på ett befintligt hus väljer det (egen takform), på ett träd trädet (0.11.0)
      return valjObjekt(e.clientX, e.clientY, e.shiftKey);
    };
    /** shift: lägg till eller ta bort trädet ur urvalet (0.14.4); husen och tomma klick berörs inte. */
    const valjObjekt = (sx, sy, shift = false) => {
      const t = husLager && traffA(sx, sy, husLager.children, 'hus');
      const tr = traffTrad(sx, sy);
      const husD = t ? straleFran(sx, sy).ray.origin.distanceTo(t.punkt) : Infinity;
      const tradVald = !!tr && tr.d < husD;
      if (shift) {
        if (!tradVald) return false;
        tradLyssnare.forEach(f => { try { f(tr.i, { shift: true }); } catch (err) { console.error(err); } });
        return true;
      }
      husLyssnare.forEach(f => { try { f(t && !tradVald ? t.id : null); } catch (err) { console.error(err); } });
      tradLyssnare.forEach(f => { try { f(tradVald ? tr.i : null); } catch (err) { console.error(err); } });
      return !!t || tradVald;
    };
    const redigeraTangent = e => {
      if (!redigera || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) gorOm(); else angra(); }
      else if (ctrl && e.code === 'KeyY') { e.preventDefault(); gorOm(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && valdId) { e.preventDefault(); taBortVald(); }
    };
    window.addEventListener('keydown', redigeraTangent);
    const angra = () => {
      if (!historik.length) return false;
      framat.push(JSON.stringify(volymer)); volymer = JSON.parse(historik.pop());
      if (valdId && !perId(valdId)) valdId = null;
      senasteSnapp = null; skissAndrad = true; ritaSkiss(); bygOverlagg(); meddelaSkiss('andrad'); return true;
    };
    const gorOm = () => {
      if (!framat.length) return false;
      historik.push(JSON.stringify(volymer)); volymer = JSON.parse(framat.pop());
      if (valdId && !perId(valdId)) valdId = null;
      senasteSnapp = null; skissAndrad = true; ritaSkiss(); bygOverlagg(); meddelaSkiss('andrad'); return true;
    };
    const taBortVald = () => {
      const v = valdId && perId(valdId);
      if (!v) return false;
      sparaHistorik();
      // en pelare i en rad tar bort hela raden (0.17.5.1); Dölj pelaren tar bort en ur raden
      const bort = new Set(v.rad ? volymer.filter(w => w.rad && w.rad.id === v.rad.id).map(w => w.id) : [v.id]);
      volymer = volymer.filter(w => !bort.has(w.id));
      volymer.forEach(w => { if (w.primitiv && w.primitiv.lankar) w.primitiv.lankar = w.primitiv.lankar.filter(i => !bort.has(i)); });
      valdId = null; senasteSnapp = null;
      andring(); return true;
    };
    const andraVald = f => {
      const v = valdId && perId(valdId);
      if (!v) return null;
      sparaHistorik();
      const p = V3.franVolym(v).primitiv, tal = x => (typeof x === 'number' && isFinite(x) ? x : null);
      // pelaren (0.17.5.1, HI): rund eller rektangulär, raden, och dölja och visa enskilda pelare i raden
      if (V3.arPelare(v)) {
        if (f.form === 'rund' && p.typ === 'block') { p.typ = 'cylinder'; p.b = Math.max(p.b, p.d || p.b); delete p.d; p.n = 0; }
        else if (f.form === 'fyrkant' && p.typ === 'cylinder') { p.typ = 'block'; p.d = p.b; delete p.n; }
        if (V3.nyStil(p)) { p.tak = 'platt'; p.th = 0; }
        const radNy = f.rad ? Object.assign({}, f.rad) : f.dolj ? { dolda: ((v.rad && v.rad.dolda) || []).concat(v.rad ? `${v.rad.i},${v.rad.j}` : []) } : f.visa ? { dolda: ((v.rad && v.rad.dolda) || []).filter(k => f.visa === 'alla' ? false : k !== f.visa) } : null;
        if (f.dolj && !v.rad) { historik.pop(); return kopia(v); }
        if (radNy) {
          V3.uppdatera(v);
          const r2 = V3.pelarrad(volymer, v.id, radNy, nyttId);
          volymer = r2.volymer; valdId = r2.id;
          senasteSnapp = null;
          andring();
          return kopia(perId(valdId));
        }
      }
      if (typeof f.namn === 'string' && f.namn.trim()) v.namn = f.namn.trim().slice(0, 60);
      if (tal(f.hojd) > 0) v.takfot = tal(f.hojd);
      if (['platt', 'sadel', 'pulpet', 'valm'].includes(f.takform) && (p.typ === 'polygon' || (p.typ === 'prisma' && f.takform !== 'platt'))) v.takform = f.takform;
      if (tal(f.taklutning) != null) v.taklutning = Math.min(75, Math.max(0, tal(f.taklutning)));
      if (tal(f.b) > 0 && p.b != null) p.b = tal(f.b);
      if (tal(f.d) > 0 && p.d != null) p.d = tal(f.d);
      if (tal(f.diam) > 0 && p.diam != null) p.diam = tal(f.diam);
      if (tal(f.diam) > 0 && V3.nyStil(p) && p.typ !== 'block') p.b = tal(f.diam);
      if (tal(f.vrid) != null && v.rad) {
        // en pelarrad vrids som en helhet kring sin mitt
        const ids = [...V3.komponent(volymer, v.id)], c = ids.map(i => perId(i).primitiv).reduce((a, q) => [a[0] + q.x / ids.length, a[1] + q.y / ids.length], [0, 0]);
        const g = tal(f.vrid) - (p.vrid || 0);
        ids.forEach(i => V3.vrid(perId(i), g, c[0], c[1]));
      } else if (tal(f.vrid) != null) V3.vrid(v, tal(f.vrid) - (p.vrid || 0), p.x, p.y);
      if (f.golvAuto === true) p.golvAuto = true;
      if (tal(f.golv) != null) { p.golvAuto = false; p.pa = null; v.golv = tal(f.golv); }
      // sockeln (0.17.7): djupet under golvet i meter, eller automatiskt ner till marken (null)
      if ('sockel' in f) { if (tal(f.sockel) != null) v.sockel = Math.min(50, Math.max(0, Math.round(tal(f.sockel) * 1000) / 1000)); else delete v.sockel; }
      // Skissa i 3D (0.17.0): takformerna, lutningen, ändarna, gården, roll och våningar
      if (f.roll === 'projekt' || f.roll === 'omgivning') v.roll = f.roll;
      // muren (0.17.5): tjocklek och överkant
      if (p.typ === 'mur' && tal(f.tjocklek) > 0) p.tjocklek = Math.min(5, Math.max(0.02, tal(f.tjocklek)));
      if (p.typ === 'mur' && ['mark', 'rak', 'segment'].includes(f.topp)) p.topp = f.topp;
      // skärmtak (0.17.1): taket på stolpar, utan väggar; samma som Redovisas i plan: Skärmtak
      if (typeof f.skarmtak === 'boolean') { if (f.skarmtak) { v.slag = 'skarmtak'; v.huvudbyggnad = false; } else if (v.slag === 'skarmtak') delete v.slag; }
      if ('vaningar' in f) { if (tal(f.vaningar) > 0) v.vaningar = Math.min(200, Math.round(tal(f.vaningar))); else delete v.vaningar; }
      if (typeof f.tak === 'string') V3.satTak(v, f.tak);
      if ((f.gavel || f.gard !== undefined || f.mansard || tal(f.th) != null || tal(f.n) != null) && !V3.nyStil(p) && p.typ !== 'polygon') V3.tillNyStil(v);
      const q = v.primitiv;
      if (V3.nyStil(q)) {
        if (tal(f.diam) > 0 && q.typ !== 'block') q.b = tal(f.diam);
        if (tal(f.n) != null && q.typ === 'cylinder') q.n = tal(f.n) >= 3 ? Math.min(32, Math.round(tal(f.n))) : 0;
        if (tal(f.th) != null) q.th = Math.max(0, tal(f.th));
        if (f.mansard && q.tak === 'mansard') {
          const m = q.mansard || (q.mansard = { nedreLutning: 70, nedreBredd: 1 });
          if (tal(f.mansard.nedreLutning) != null) m.nedreLutning = Math.min(89, Math.max(5, tal(f.mansard.nedreLutning)));
          if (tal(f.mansard.nedreBredd) != null) m.nedreBredd = Math.max(0, tal(f.mansard.nedreBredd));
        }
        if (f.gavel && q.typ === 'block' && (f.gavel.i === 0 || f.gavel.i === 1)) {
          const gv = q.gavlar || (q.gavlar = [{ form: 'gavel', lutning: 60, start: 0, gering: 0 }, { form: 'gavel', lutning: 60, start: 0, gering: 0 }]);
          const e = gv[f.gavel.i] || (gv[f.gavel.i] = { form: 'gavel', lutning: 60, start: 0, gering: 0 });
          if (['gavel', 'tak', 'egen'].includes(f.gavel.form)) e.form = f.gavel.form;
          if (tal(f.gavel.lutning) != null) e.lutning = Math.min(89.9, Math.max(5, tal(f.gavel.lutning)));
          if (tal(f.gavel.start) != null) e.start = Math.min(1, Math.max(0, tal(f.gavel.start)));
          if (tal(f.gavel.gering) != null) e.gering = Math.min(60, Math.max(-60, tal(f.gavel.gering)));
          if (gv.every(x => (x.form || 'gavel') === 'gavel' && !x.gering && !x.start)) delete q.gavlar;
        }
        if (f.gard === false) delete q.gard;
        else if (f.gard && (q.typ === 'block' || q.typ === 'cylinder')) {
          q.gard = q.gard || { husdjup: 10, gavlar: {} };
          if (tal(f.gard.husdjup) != null) q.gard.husdjup = Math.max(1, tal(f.gard.husdjup));
          if (!V3.takFor(v).includes(q.tak || 'platt')) V3.satTak(v, 'platt');
        }
        if (tal(f.lutning) != null) V3.satLutning(v, tal(f.lutning));
        if (q.typ === 'sfar' && tal(f.hojd) > 0) v.takfot = Math.min(q.b, tal(f.hojd));
      } else if (tal(f.lutning) != null) V3.satLutning(v, tal(f.lutning));
      V3.uppdatera(v);
      if (v.rad) V3.likaPelare(volymer, v);
      senasteSnapp = f.behallSnapp ? senasteSnapp : null;
      andring();
      return kopia(v);
    };
    const avstand = m => {
      const sn = senasteSnapp, v = sn && sn.linje && perId(sn.id), nu = aktuelltAvstand();
      if (!v || nu == null || !isFinite(m)) return null;
      sparaHistorik();
      const d = m - nu;
      V3.komponent(volymer, v.id).forEach(id => V3.flytta(perId(id), sn.linje.n[0] * d, sn.linje.n[1] * d));
      andring();
      return aktuelltAvstand();
    };
    const kopieraVald = () => {
      const v = valdId && perId(valdId);
      if (!v) return null;
      sparaHistorik();
      const k = kopia(v), p = V3.franVolym(k).primitiv, r = (p.vrid || 0) * RAD;
      // bredvid originalet, längs dess egen x-axel, så att sidorna ligger an
      const xs = v.fotavtryck.map(q => (q[0] - p.x) * Math.cos(r) + (q[1] - p.y) * Math.sin(r)), bredd = Math.max(...xs) - Math.min(...xs);
      k.id = nyttId(); k.namn = nyttNamn(); p.lankar = []; delete k.rad;
      V3.flytta(k, Math.cos(r) * bredd, Math.sin(r) * bredd);
      volymer.push(k); valdId = k.id; senasteSnapp = null;
      andring();
      return kopia(k);
    };
    // Skissa (0.17.0): blå ram runt vyn och ett svagt blått rutnät draperat på marken
    let skissNat = null;
    const visaSkissNat = pa => {
      if (pa && !skissNat) {
        const sid = Math.max(r.xmax - r.xmin, r.ymax - r.ymin), steg = [5, 10, 20, 25, 50, 100, 200].find(x => sid / x <= 60) || 500;
        const linjer = [];
        for (let x = Math.ceil(r.xmin / steg) * steg; x <= r.xmax; x += steg) linjer.push([[x, r.ymin], [x, r.ymax]]);
        for (let y = Math.ceil(r.ymin / steg) * steg; y <= r.ymax; y += steg) linjer.push([[r.xmin, y], [r.xmax, y]]);
        const p = [], d0 = Math.max(2, g.s);
        for (const [[xa, ya], [xb, yb]] of linjer) {
          const n = Math.max(1, Math.ceil(Math.hypot(xb - xa, yb - ya) / d0));
          for (let i = 0; i < n; i++) {
            const x0 = xa + (xb - xa) * i / n, y0 = ya + (yb - ya) * i / n, x1 = xa + (xb - xa) * (i + 1) / n, y1 = ya + (yb - ya) * (i + 1) / n;
            p.push(x0 - cx, markZ(x0, y0) - zmin + 0.08, -(y0 - cy), x1 - cx, markZ(x1, y1) - zmin + 0.08, -(y1 - cy));
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        skissNat = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#2f6fd6', transparent: true, opacity: 0.28, depthWrite: false }));
        skissNat.userData.steg = steg;
        grupp.add(skissNat);
      }
      if (skissNat) skissNat.visible = pa;
      yta.classList.toggle('skissar', pa);
    };
    // --- verktygen i Skissa (0.17.0): spegla, lås, förena, mät, urklipp och en ny kropp utifrån
    /** Speglar en kopia av den valda längs dess egen bredd: ändarna, gårdens hörn och punkterna byter sida. */
    const speglaVald = () => {
      const v = valdId && perId(valdId);
      if (!v) return null;
      sparaHistorik();
      const k = kopia(v);
      if (!V3.nyStil(k.primitiv) && k.primitiv.typ !== 'polygon') V3.tillNyStil(k);
      const p = k.primitiv, r = (p.vrid || 0) * RAD;
      if (Array.isArray(p.gavlar)) p.gavlar = [p.gavlar[1], p.gavlar[0]].map(e => (e ? Object.assign({}, e) : e));
      if (p.gard && p.gard.gavlar) { const g = {}; for (const [n, f] of Object.entries(p.gard.gavlar)) { const [su, sv] = n.split(','); g[`${-Number(su)},${sv}`] = f; } p.gard.gavlar = g; }
      if (Array.isArray(p.pts)) p.pts = p.pts.map(q => [-q[0], q[1]]).reverse();
      if (p.typ === 'polygon' && k.nockriktning != null) p.nock0 = 180 - (p.nock0 || 0);
      // bredvid originalet, längs dess bredd
      const xs = v.fotavtryck.map(q => (q[0] - p.x) * Math.cos(r) + (q[1] - p.y) * Math.sin(r)), bredd = Math.max(...xs) - Math.min(...xs);
      k.id = nyttId(); k.namn = nyttNamn(); p.lankar = [];
      p.x += Math.cos(r) * bredd; p.y += Math.sin(r) * bredd;
      V3.uppdatera(k);
      volymer.push(k); valdId = k.id; senasteSnapp = null;
      andring();
      return kopia(k);
    };
    /** Låser eller låser upp den valda (låst placering, som i planvyn). */
    const lasVald = () => {
      const v = valdId && perId(valdId);
      if (!v) return null;
      sparaHistorik();
      if (v.last) delete v.last; else v.last = true;
      aktivt = null; skriv = '';
      andring();
      return !!v.last;
    };
    /** Förena (J): sätter ihop den valda med kropparna den rör vid, eller löser upp dem om de redan sitter ihop. */
    const forenaVald = () => {
      const v = valdId && perId(valdId);
      if (!v) return 0;
      const rors = V3.kontakter(volymer).filter(k => k.a === v.id || k.b === v.id).map(k => perId(k.a === v.id ? k.b : k.a)).filter(Boolean);
      if (!rors.length) return 0;
      sparaHistorik();
      const alla = rors.every(o => V3.lankade(v, o));
      for (const o of rors) if (V3.lankade(v, o) === alla) V3.vaxlaLank(v, o);
      andring();
      return alla ? -rors.length : rors.length;
    };
    let urklipp = null;
    const kopieraUrklipp = (klipp = false) => {
      const v = valdId && perId(valdId);
      if (!v) return false;
      urklipp = kopia(v);
      if (klipp && !V3.komponentLast(volymer, v.id)) taBortVald();
      return true;
    };
    const klistraIn = () => {
      if (!urklipp) return null;
      sparaHistorik();
      const k = kopia(urklipp), p = V3.franVolym(k).primitiv;
      k.id = nyttId(); k.namn = nyttNamn(); p.lankar = []; delete k.last; delete k.kalla; delete k.rad; delete k.bibl;
      // två meter snett ut från originalet, så att kopian syns
      V3.flytta(k, 2, -2);
      volymer.push(k); valdId = k.id; senasteSnapp = null;
      andring();
      return kopia(k);
    };
    /** En färdig kropp in i skissen (Ersätt), vald. En lista sätts ihop (förenas) med den första, som blir vald. */
    const laggTill = lista => {
      sparaHistorik();
      const nya = (Array.isArray(lista) ? lista : [lista]).map(v => {
        const q = kopia(v);
        while (!q.id || volymer.some(w => w.id === q.id)) q.id = nyttId();
        if (!q.namn) q.namn = nyttNamn();
        V3.franVolym(q); V3.uppdatera(q);
        volymer.push(q);
        return q;
      });
      const k = nya[0];
      nya.slice(1).forEach(q => V3.vaxlaLank(k, q));
      valdId = k.id; senasteSnapp = null;
      if (!redigera) satRedigera(true);
      andring();
      return kopia(k);
    };
    // Mät (M): två klick ger avståndet; punkterna fäster mot kropparnas hörn (golv, takfot, topp) inom 12 bildpunkter
    let matning = null;
    const matGrupp = new THREE.Group(); grupp.add(matGrupp);
    const matMat = new THREE.LineBasicMaterial({ color: '#2f6fd6', depthTest: false });
    const matPunkt = e => {
      const h0 = !e.altKey && hornNara(e);
      if (h0) return h0.p;
      let bast = null;
      if (!e.altKey) for (const v of volymer) {
        const top = V3.topp(v), zs = [v.golv, v.golv + v.takfot, top];
        for (const q of v.fotavtryck) for (const z of zs) {
          const s2 = tillSkarm([q[0], q[1], z]), d = Math.hypot(s2.x - (e.clientX - el.getBoundingClientRect().left), s2.y - (e.clientY - el.getBoundingClientRect().top));
          if (s2.syns && d < 12 && (!bast || d < bast.d)) bast = { d, p: [q[0], q[1], z] };
        }
      }
      if (bast) return bast.p;
      const t = traffA(e.clientX, e.clientY, skiss.children, 'volym');
      if (t) return [t.punkt.x + cx, -t.punkt.z + cy, t.punkt.y / faktor + zmin];
      const m = traffMark(e.clientX, e.clientY);
      return m ? [m.x + cx, -m.z + cy, markZ(m.x + cx, -m.z + cy)] : null;
    };
    const matLappar = [];
    function matKlick(e) {
      const q = matPunkt(e);
      if (!q) return;
      if (!matning.a) { matning.a = q; return; }
      const a = matning.a, dx = q[0] - a[0], dy = q[1] - a[1], dz = q[2] - a[2], L = Math.hypot(dx, dy, dz), Lh = Math.hypot(dx, dy);
      const geo = new THREE.BufferGeometry().setFromPoints([iScen(...a), iScen(...q)]);
      const linje = new THREE.Line(geo, matMat); linje.renderOrder = 10; matGrupp.add(linje);
      const lapp = document.createElement('div');
      lapp.className = 'vy3d-mattlapp matning';
      lapp.textContent = `${tal2(L)} m` + (Math.abs(dz) > 0.005 && Lh > 0.005 ? ` (vågrätt ${tal2(Lh)}, höjd ${tal2(dz)})` : '');
      yta.append(lapp);
      matLappar.push({ el: lapp, punkt: [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2, (a[2] + q[2]) / 2] });
      matning.a = null;
      placeraMat();
    }
    function placeraMat() {
      for (const m of matLappar) { const s2 = tillSkarm(m.punkt); m.el.hidden = !s2.syns || lage !== 'oversikt'; m.el.style.transform = `translate(${s2.x}px, ${s2.y}px)`; }
    }
    const startaMat = () => { if (!redigera) satRedigera(true); placering = null; taBortSpoke(); matning = { a: null }; el.style.cursor = 'crosshair'; meddelaSkiss('mat'); };
    function avslutaMat() {
      matning = null; el.style.cursor = ''; visaFastPunkter(null);
      for (const m of matLappar) m.el.remove();
      matLappar.length = 0;
      for (const o of matGrupp.children.slice()) { matGrupp.remove(o); o.geometry.dispose(); }
      meddelaSkiss('mat');
    }
    // ------------------------------------------------------------------
    // 0.17.5: rita med punkter (mur, polygon och skiva), Vrid i tre klick, Flytta härifrån och smartmenyn (HF)
    // ------------------------------------------------------------------
    const KR = () => (typeof Kropp !== 'undefined' ? Kropp : globalThis.Kropp);
    const PAL = () => (typeof Palett !== 'undefined' ? Palett : globalThis.Palett);
    const SMx = () => (typeof Smartmeny !== 'undefined' ? Smartmeny : globalThis.Smartmeny);
    const hjalpGrupp = new THREE.Group(); hjalpGrupp.renderOrder = 9; grupp.add(hjalpGrupp);
    const hjalpMat = new THREE.LineBasicMaterial({ color: '#2f6fd6', depthTest: false, transparent: true });
    const ledMat = new THREE.LineDashedMaterial({ color: '#2f6fd6', depthTest: false, transparent: true, opacity: 0.6, dashSize: 0.6, gapSize: 0.4 });
    // den låsta riktningen (Shift) i orange (0.17.7, IC)
    const lasMat = new THREE.LineDashedMaterial({ color: '#f08a00', depthTest: false, transparent: true, opacity: 0.95, dashSize: 1, gapSize: 0.4 });
    const ritLapp = document.createElement('div');
    ritLapp.className = 'vy3d-mattlapp'; ritLapp.hidden = true; ritLapp.setAttribute('aria-live', 'polite');
    yta.append(ritLapp);
    const rensaHjalp = () => { for (const o of hjalpGrupp.children.slice()) { hjalpGrupp.remove(o); o.geometry.dispose(); } };
    const hjalpLinje = (pts, mat = hjalpMat) => {
      if (pts.length < 2) return;
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(q => scenPunkt([q[0], q[1], (q[2] != null ? q[2] : markZ(q[0], q[1])) + 0.15]))), mat);
      if (mat === ledMat || mat === lasMat) l.computeLineDistances();
      l.renderOrder = 10; hjalpGrupp.add(l);
    };
    let senasteLapp = null;
    const visaLapp = (q, text) => {
      senasteLapp = q && text ? [q, text] : null;
      if (!q || !text) { ritLapp.hidden = true; return; }
      const s2 = tillSkarm([q[0], q[1], q[2] != null ? q[2] : markZ(q[0], q[1])]);
      ritLapp.hidden = !s2.syns; ritLapp.textContent = text;
      ritLapp.style.transform = `translate(${s2.x + 14}px, ${s2.y - 30}px)`;
    };
    function flyttaLappMedVy() { if (senasteLapp && !ritLapp.hidden) visaLapp(senasteLapp[0], senasteLapp[1]); }
    const beskedSkiss = text => skissLyssnare.forEach(f => { try { f({ typ: 'besked', text }); } catch (err) { console.error(err); } });
    const pixel = e => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    /**
     * Punkterna att fästa mot på en kropp (0.17.5.1, HH): hörnen vid golvet och takfoten, mitten av sidorna och
     * kroppens mitt. Runda kroppar har mitten och fyra punkter på omkretsen. Mur, skiva och polygon har sina punkter.
     * [{ p: [x, y, z], typ: 'hörn'|'mittpunkt'|'mitt' }]
     */
    const fastPunkterFor = v => {
      const p = v.primitiv || {}, ut = [], z0 = v.golv, z1 = v.golv + (v.takfot || 0);
      const f = v.fotavtryck || [];
      const rund = p.typ === 'sfar' || (p.typ === 'cylinder' && !(p.n >= 3));
      const c = p.x != null ? [p.x, p.y] : V3.mitt(v);
      // pelaren fäster med sin ruta och mitten (0.17.6, HS)
      if (v.slag === 'pelare') return KRO().styrpunkter(v).map(q => ({ p: [q.p[0], q.p[1], z0], typ: q.typ }));
      if (rund) {
        const R = (p.typ === 'cylinder' ? (p.diam || p.b) : p.b) / 2, a0 = (p.vrid || 0) * RAD;
        ut.push({ p: [c[0], c[1], z0], typ: 'mitt' });
        for (let k = 0; k < 4; k++) { const a = a0 + k * Math.PI / 2; ut.push({ p: [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, z0], typ: 'hörn' }); }
        return ut;
      }
      if (['mur', 'yta', 'polygon'].includes(p.typ) && Array.isArray(p.pts)) {
        const P = punkterI(v), slut = p.typ !== 'mur' || p.sluten;
        P.forEach((q, i) => {
          const z = p.typ === 'mur' ? markZ(q[0], q[1]) : z0;
          ut.push({ p: [q[0], q[1], z], typ: 'hörn' });
          const r = P[(i + 1) % P.length];
          if (i + 1 < P.length || slut) ut.push({ p: [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2, z], typ: 'mittpunkt' });
        });
        if (p.typ !== 'mur') ut.push({ p: [c[0], c[1], z0], typ: 'mitt' });
        return ut;
      }
      if (f.length > 40) return ut;
      f.forEach((q, i) => {
        const r = f[(i + 1) % f.length];
        ut.push({ p: [q[0], q[1], z0], typ: 'hörn' });
        if (z1 - z0 > 0.05) ut.push({ p: [q[0], q[1], z1], typ: 'hörn' });
        ut.push({ p: [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2, z0], typ: 'mittpunkt' });
      });
      ut.push({ p: [c[0], c[1], z0], typ: 'mitt' });
      return ut;
    };
    // det ursprungliga läget för det som flyttas eller vrids (spöket): dess punkter går också att fästa mot
    let spokPunkter = [];
    const spokGrupp = new THREE.Group(); grupp.add(spokGrupp);
    const spokLinjeMat = new THREE.LineDashedMaterial({ color: '#1f6fff', depthTest: false, transparent: true, opacity: 0.55, dashSize: 0.4, gapSize: 0.3 });
    /** Visar det ursprungliga läget (start: ögonblicksbilden) som streckade konturer, eller tar bort det. */
    const visaUrsprung = start => {
      for (const o of spokGrupp.children.slice()) { spokGrupp.remove(o); o.geometry.dispose(); }
      spokPunkter = [];
      if (!start) return;
      const vp = [];
      start.forEach(s0 => {
        const v = kopia(s0);
        V3.uppdatera(v);
        fastPunkterFor(v).forEach(q => spokPunkter.push(Object.assign({}, q, { namn: 'ursprungligt läge' })));
        // hela formen med taket (0.17.6, HR), ur samma mesh som kroppen ritas med
        let k2 = [];
        try { const g = byggVolym(v, spokMat, spokMat); k2 = kanterAv(g); kastaBort(g); } catch (err) { k2 = []; }
        if (k2.length) for (const [a, b] of k2) vp.push(scenPunkt(a), scenPunkt(b));
        else {
          const f = v.fotavtryck || [], z0 = v.golv, z1 = V3.topp(v);
          f.forEach((q, i) => {
            const r = f[(i + 1) % f.length];
            for (const z of [z0, z1]) vp.push(scenPunkt([q[0], q[1], z]), scenPunkt([r[0], r[1], z]));
            if (f.length <= 12) vp.push(scenPunkt([q[0], q[1], z0]), scenPunkt([q[0], q[1], z1]));
          });
        }
      });
      if (!vp.length) return;
      const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(vp), spokLinjeMat);
      l.computeLineDistances(); l.renderOrder = 19;
      spokGrupp.add(l);
    };
    /**
     * Den närmaste punkten att fästa mot inom 12 bildpunkter (0.17.5.1, HH): hörn, mitten av sidor och kroppars mitt
     * på de andra kropparna, och det ursprungliga läget när något flyttas eller vrids. { d, p, namn, text }
     */
    const hornNara = (e, utom = new Set()) => {
      const [px, py] = pixel(e);
      let bast = null;
      const prova = (q, namn) => {
        const s2 = tillSkarm(q.p), d = Math.hypot(s2.x - px, s2.y - py) + (q.typ === 'hörn' ? 0 : 2);
        if (s2.syns && d < 12 && (!bast || d < bast.d)) bast = { d, p: q.p.slice(), namn, typ: q.typ, text: q.typ === 'hörn' ? `hörn på ${namn}` : q.typ === 'mittpunkt' ? `mitten av en sida på ${namn}` : `mitten av ${namn}` };
      };
      for (const v of volymer) if (!utom.has(v.id)) for (const q of fastPunkterFor(v)) prova(q, v.namn);
      for (const q of spokPunkter) prova(q, 'ursprungligt läge');
      if (bast && bast.namn === 'ursprungligt läge') bast.text = bast.typ === 'hörn' ? 'hörn i ursprungligt läge' : bast.typ === 'mittpunkt' ? 'mittpunkt i ursprungligt läge' : 'mitten i ursprungligt läge';
      return bast;
    };
    // punkterna man kan fästa mot (0.17.5.1): kroppen under pekaren och det ursprungliga läget, medan ett verktyg pågår
    const punktLager = document.createElement('div');
    punktLager.className = 'vy3d-punktlager'; punktLager.hidden = true;
    yta.append(punktLager);
    let punktVisning = null;   // { e, utom, aktiv }
    const visaFastPunkter = (e, utom = new Set(), aktiv = null) => {
      punktVisning = e ? { x: e.clientX, y: e.clientY, utom, aktiv } : null;
      ritaFastPunkter();
    };
    function ritaFastPunkter() {
      const P = punktVisning;
      punktLager.innerHTML = '';
      if (!P || lage !== 'oversikt') { punktLager.hidden = true; return; }
      const lista = spokPunkter.slice();
      const t = traffA(P.x, P.y, skiss.children, 'volym');
      if (t && !P.utom.has(t.id)) { const v = perId(t.id); if (v) lista.push(...fastPunkterFor(v)); }
      if (P.aktiv && P.aktiv.namn && P.aktiv.namn !== 'ursprungligt läge') { const v = volymer.find(w => w.namn === P.aktiv.namn); if (v && (!t || t.id !== v.id) && !P.utom.has(v.id)) lista.push(...fastPunkterFor(v)); }
      const delar = [];
      for (const q of lista.slice(0, 160)) {
        const s2 = tillSkarm(q.p);
        if (!s2.syns) continue;
        const ar = P.aktiv && Math.hypot(P.aktiv.p[0] - q.p[0], P.aktiv.p[1] - q.p[1]) < 1e-3 && Math.abs((P.aktiv.p[2] || 0) - q.p[2]) < 1e-3;
        delar.push(`<span class="vy3d-fastpunkt ${q.typ === 'hörn' ? 'horn' : 'mitt'}${ar ? ' aktiv' : ''}" style="transform: translate(${s2.x.toFixed(1)}px, ${s2.y.toFixed(1)}px)"></span>`);
      }
      punktLager.innerHTML = delar.join('');
      punktLager.hidden = !delar.length;
    }
    /** Var pekaren träffar marken, i zonen [x, y, z]. */
    const markPunkt = e => { const m = traffMark(e.clientX, e.clientY); return m ? [m.x + cx, -m.z + cy, markZ(m.x + cx, -m.z + cy)] : null; };
    /** Raka kanter att rikta in sig mot: andra kroppars sidor och de egna ritade sträckorna. */
    const raka = (egna = []) => {
      const ut = [];
      for (const v of volymer) {
        const p = v.primitiv || {};
        if (p.typ === 'sfar' || (p.typ === 'cylinder' && !(p.n >= 3))) continue;
        const f = v.fotavtryck || [];
        for (let i = 0; i < f.length; i++) ut.push([f[i], f[(i + 1) % f.length]]);
      }
      for (let i = 0; i + 1 < egna.length; i++) ut.push([egna[i], egna[i + 1]]);
      return ut;
    };
    /** Parallellt eller vinkelrätt mot en kant (inom 1,7°), som prototypens parallellKant. */
    const parallellKant = (a, egna) => {
      let bast = null;
      for (const [p, q] of raka(egna)) {
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5) continue;
        const ek = Math.atan2(q[1] - p[1], q[0] - p[0]);
        let d = ((a - ek) % (Math.PI / 2) + Math.PI) % (Math.PI / 2);
        if (d > Math.PI / 4) d -= Math.PI / 2;
        if (Math.abs(d) < 0.03 && (!bast || Math.abs(d) < Math.abs(bast.d))) bast = { d, p, q, e: ek };
      }
      if (bast) bast.namn = Math.abs(Math.sin(a - bast.d - bast.e)) < 0.5 ? 'parallell med kant' : 'vinkelrät mot kant';
      return bast;
    };

    // --- rita med punkter: mur (linje), polygon och skiva (sluten)
    // ritning = { bas, ritas, pts: [[x, y]], pek: { p, namn, stang }, skriv, t }
    const ritPunkt = e => {
      const R = ritning, sist = R.pts[R.pts.length - 1];
      // tillbaka till startpunkten stänger polygonen och skivan, och sluter muren (0.17.5.1, HJ)
      if (R.pts.length >= 3) {
        const s0 = tillSkarm([R.pts[0][0], R.pts[0][1], markZ(R.pts[0][0], R.pts[0][1])]), [px, py] = pixel(e);
        if (Math.hypot(s0.x - px, s0.y - py) < 14) return { p: R.pts[0].slice(), namn: R.ritas === 'linje' ? 'slut muren' : 'stäng', stang: true };
      }
      const h = !e.altKey && hornNara(e);
      if (h) return { p: [h.p[0], h.p[1]], namn: h.text, fast: h };
      const m = markPunkt(e);
      if (!m) return null;
      let x = m[0], y = m[1], namn = '', led = null;
      if (sist && !e.altKey) {
        let a = Math.atan2(y - sist[1], x - sist[0]);
        const L = Math.round(Math.hypot(x - sist[0], y - sist[1]) * 10) / 10, st = e.shiftKey ? Math.PI / 12 : Math.PI / 4, q = Math.round(a / st) * st;
        const pk = !e.shiftKey ? parallellKant(a, R.pts) : null;
        if (pk) { a -= pk.d; namn = pk.namn; const ux = Math.cos(pk.e), uy = Math.sin(pk.e); led = [[pk.p[0] - ux * 6, pk.p[1] - uy * 6], [pk.q[0] + ux * 6, pk.q[1] + uy * 6]]; }
        else if (e.shiftKey || Math.abs(a - q) < 0.06) { a = q; namn = e.shiftKey ? '15°-steg' : '45°-steg'; }
        x = sist[0] + Math.cos(a) * L; y = sist[1] + Math.sin(a) * L;
      } else if (!e.altKey) { x = Math.round(x * 10) / 10; y = Math.round(y * 10) / 10; }
      return { p: [x, y], namn, led };
    };
    const ritVisa = () => {
      rensaHjalp();
      const R = ritning;
      if (!R) { ritLapp.hidden = true; return; }
      const pts = R.pts.slice();
      if (R.pek) pts.push(R.pek.p);
      if (R.ritas === 'yta' && pts.length > 2) pts.push(pts[0]);
      hjalpLinje(pts);
      if (R.pek && R.pek.led) hjalpLinje(R.pek.led, ledMat);
      if (R.e) visaFastPunkter(R.e, new Set(), R.pek && R.pek.fast);
      const sist = R.pts[R.pts.length - 1];
      if (R.skriv) visaLapp(R.pek ? R.pek.p : sist, `Längd ${R.skriv} ▍ m`);
      else if (R.pek && sist) visaLapp(R.pek.p, `${tal2(Math.hypot(R.pek.p[0] - sist[0], R.pek.p[1] - sist[1]))} m${R.pek.namn ? ' · ' + R.pek.namn : ''}`);
      else visaLapp(R.pek && R.pek.p, R.pek && R.pek.namn);
    };
    const startaRitning = bas => {
      avbrytOp();
      ritning = { bas, ritas: PAL().ritas(bas), pts: [], pek: null, skriv: '', t: 0 };
      valdId = null; senasteSnapp = null; el.style.cursor = 'crosshair';
      ritaSkiss(); bygOverlagg(); meddelaSkiss('placerar');
    };
    const avbrytRitning = () => { ritning = null; rensaHjalp(); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; meddelaSkiss('val'); };
    const ritLagg = p => { ritning.pts.push([Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]); ritning.t = performance.now(); ritVisa(); };
    function ritKlick(e) {
      const R = ritning, q = ritPunkt(e);
      if (!q) return;
      if (q.stang) { klarRitning({ sluten: ritning.ritas === 'linje' }); return; }
      const sist = R.pts[R.pts.length - 1], nu = performance.now();
      // ett klick till på den senaste punkten (dubbelklick) avslutar muren öppen där (0.17.7, IE)
      if (sist) {
        const s0 = tillSkarm([sist[0], sist[1], q.p[2] != null ? q.p[2] : markZ(sist[0], sist[1])]), [px0, py0] = pixel(e);
        const nara = Math.hypot(q.p[0] - sist[0], q.p[1] - sist[1]) < 0.05 || Math.hypot(s0.x - px0, s0.y - py0) < 7;
        if (nara) { if (R.pts.length >= (R.ritas === 'linje' ? 2 : 3) || nu - R.t < 450) klarRitning(); return; }
      }
      ritLagg(q.p);
    }
    /** Lägger nästa punkt längd meter bort i pekarens riktning (inskrivet mått). */
    const ritLangd = L => {
      const R = ritning, sist = R.pts[R.pts.length - 1];
      if (!sist || !(L > 0)) return;
      const p = R.pek ? R.pek.p : [sist[0] + 1, sist[1]], d = Math.hypot(p[0] - sist[0], p[1] - sist[1]);
      const u = d > 0.01 ? [(p[0] - sist[0]) / d, (p[1] - sist[1]) / d] : [1, 0];
      ritLagg([sist[0] + u[0] * L, sist[1] + u[1] * L]);
    };
    const klarRitning = ({ sluten = false } = {}) => {
      const R = ritning, min = R.ritas === 'linje' ? 2 : 3;
      if (!R || R.pts.length < min) { beskedSkiss(R && R.ritas === 'linje' ? 'Muren behöver minst två punkter.' : 'Polygonen behöver minst tre hörn.'); return null; }
      if (R.fortsatt && perId(R.fortsatt.id)) {
        // fortsatt mur (0.17.6, HT): samma mur med fler punkter
        const g = perId(R.fortsatt.id), n0 = g.primitiv.pts.length;
        sparaHistorik();
        const P = R.fortsatt.franStart ? R.pts.slice().reverse() : R.pts.slice(), off = R.fortsatt.franStart ? P.length - n0 : 0, B = {};
        Object.entries(R.fortsatt.bagar || {}).forEach(([k, r2]) => { B[+k + off] = r2; });
        if (sluten && P.length >= 3) g.primitiv.sluten = true;
        satMurPunkter(g, P, B);
        ritning = null; rensaHjalp(); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; senastKlar = performance.now();
        valdId = g.id; andring();
        beskedSkiss(`Muren har ${P.length} punkter${sluten ? ' och är sluten' : ''}.`);
        return kopia(g);
      }
      const v = V3.nyKropp({ bas: R.bas, pts: R.pts }, 0, 0, 0, 'ny', 'ny');
      if (sluten && R.bas === 'mur' && R.pts.length >= 3) { v.primitiv.sluten = true; V3.uppdatera(v); }
      const g0 = golvFor(v, new Set());
      v.golv = g0.golv; v.primitiv.pa = g0.pa;
      if (R.bas === 'polygon') { v.status = 'ny'; }
      ritning = null; rensaHjalp(); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; senastKlar = performance.now();
      placering = { mall: { bas: R.bas } }; placeraVolym(v);
      beskedSkiss(R.bas === 'mur' ? `Muren${sluten ? ' är sluten,' : ' är'} 0,2 m tjock och 1,2 m hög och följer marken. Ändra i panelen eller dra i punkterna.`
        : R.bas === 'yta' ? 'Skivan är 0,3 m tjock och ligger på marken. Ändra golvet och tjockleken i panelen, eller dra i punkterna.'
          : 'Polygonen är 3 m hög. Ändra höjden och taket i panelen, eller dra i punkterna.');
      return kopia(v);
    };

    // --- Vrid i tre klick: vridpunkt, referens och mål; 45° i taget, Shift 15° (som Rotera i planvyn)
    // vridOp = { id, steg: 'punkt'|'ref'|'mal', c, a0, start, grader, skriv }
    const startaVrid = (id, c) => {
      if (!id || !perId(id) || V3.komponentLast(volymer, id)) { beskedSkiss('Välj en kropp som inte är låst först.'); return false; }
      avbrytOp();
      vridOp = { id, steg: c ? 'ref' : 'punkt', c: c || null, a0: null, start: ogonblick(id), grader: 0, skriv: '' };
      el.style.cursor = 'crosshair'; byggHandtag(); visaUrsprung(vridOp.start);
      beskedSkiss(c ? 'Vrid: klicka referensen (en punkt i riktningen som ska vridas).' : 'Vrid: klicka vridpunkten. Hörnen fäster.');
      meddelaSkiss('placerar');
      return true;
    };
    const vridPunkt = e => {
      const h = !e.altKey && hornNara(e, vridOp && vridOp.steg === 'mal' ? new Set(vridOp.start.keys()) : new Set());
      if (vridOp) vridOp.fast = h || null;
      return h ? h.p : markPunkt(e);
    };
    const vridVinkel = (e, q) => {
      const V = vridOp;
      let g = (Math.atan2(q[1] - V.c[1], q[0] - V.c[0]) - V.a0) / RAD;
      g = ((g + 180) % 360 + 360) % 360 - 180;
      if (!e.altKey) { const st = e.shiftKey ? 15 : 45, r = Math.round(g / st) * st; if (e.shiftKey || Math.abs(r - g) < 4) g = r; else g = Math.round(g * 10) / 10; }
      return g;
    };
    const vridTill = g => {
      const V = vridOp;
      aterstallFran(V.start);
      V.start.forEach((s0, id) => V3.vrid(perId(id), g, V.c[0], V.c[1]));
      V.grader = g;
    };
    const vridVisa = q => {
      rensaHjalp();
      const V = vridOp;
      if (!V) { ritLapp.hidden = true; return; }
      if (V.c && q) hjalpLinje([V.c, q]);
      if (V.c && V.ref) hjalpLinje([V.c, V.ref], ledMat);
      const fast = V.fast ? ' · ' + V.fast.text : '';
      if (V.steg === 'mal') visaLapp(q || V.c, V.skriv ? `Vinkel ${V.skriv} ▍°` : `${tal2(V.grader)}° moturs${fast}`);
      else visaLapp(q, (V.steg === 'punkt' ? 'vridpunkt' : 'referens') + fast);
    };
    // --- Vrid mot linje (0.17.5.1, HK): klicka en sida på kroppen och sedan en linje (en sida på en annan kropp, ett
    // hus eller en fastighetsgräns). Kroppen vrids kring sin mitt så att sidan blir parallell med linjen.
    /** Den närmaste raka linjen inom 10 bildpunkter: { a, b, namn, id } i zonen. */
    const kantNara = (e, { bara = null, utom = new Set() } = {}) => {
      const mal = utanLm(utom) ? [] : fastaMal;
      const [px, py] = pixel(e);
      let bast = null;
      const prova = (a, b, z, namn, id) => {
        if (!isFinite(z)) z = markZ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        // också långa gränser och sidor som går utanför bilden (0.17.7, IF): bara framför kameran
        const A = tillSkarm([a[0], a[1], z]), B = tillSkarm([b[0], b[1], z]);
        if (!isFinite(A.x) || !isFinite(B.x) || (!A.syns && !B.syns && !(A.framfor && B.framfor))) return;
        const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy;
        if (L2 < 9) return;
        const t = Math.max(0, Math.min(1, ((px - A.x) * dx + (py - A.y) * dy) / L2)), d = Math.hypot(A.x + dx * t - px, A.y + dy * t - py);
        if (d < 14 && (!bast || d < bast.d)) bast = { d, a, b, z, namn, id };
      };
      for (const v of volymer) {
        if (bara ? v.id !== bara : utom.has(v.id)) continue;
        const pr0 = v.primitiv || {};
        if (pr0.typ === 'sfar' || (pr0.typ === 'cylinder' && !(pr0.n >= 3))) continue;
        const f = v.fotavtryck || [];
        for (const z of [v.golv, v.golv + v.takfot]) f.forEach((q, i) => prova(q, f[(i + 1) % f.length], z, v.namn, v.id));
      }
      if (!bara) for (const m of mal) {
        const pts = m.pts;
        for (let i = 0; i + 1 < pts.length || (m.sluten && i < pts.length); i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          // husen vid marken och vid takfoten, så att man kan klicka på väggen (0.17.7, IF)
          for (const z of m.z || [markZ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)]) prova(a, b, z, m.mot, null);
        }
      }
      if (bast) return bast;
      // ett klick på ett hus eller marken (0.17.7, IF): den närmaste husväggen eller gränsen i planet, inom 2 m
      if (!bara) {
        const th = husLager ? traffA(e.clientX, e.clientY, [husLager], 'hus') : null;
        let h = th ? [th.punkt.x + cx, -th.punkt.z + cy] : null;
        if (!h) { const pm = traffMark(e.clientX, e.clientY); if (pm) h = [pm.x + cx, -pm.z + cy]; }
        if (h) {
          let b2 = null;
          for (const m of mal) {
            if (m.box && (h[0] < m.box[0] - 3 || h[0] > m.box[1] + 3 || h[1] < m.box[2] - 3 || h[1] > m.box[3] + 3)) continue;
            const pts = m.pts;
            for (let i = 0; i + 1 < pts.length || (m.sluten && i < pts.length); i++) {
              const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
              if (L2 < 1e-6) continue;
              const tt = Math.max(0, Math.min(1, ((h[0] - a[0]) * dx + (h[1] - a[1]) * dy) / L2)), d = Math.hypot(a[0] + dx * tt - h[0], a[1] + dy * tt - h[1]);
              if (d < (th ? 3 : 2) && (!b2 || d < b2.dm)) b2 = { d: 99, dm: d, a, b, z: m.z ? m.z[0] : markZ(h[0], h[1]), namn: m.mot, id: null };
            }
          }
          if (b2) return b2;
        }
      }
      // ett klick på en yta (0.17.6, HU): den närmaste sidan på kroppen som träffas, så att man inte måste pricka kanten
      const t = traffA(e.clientX, e.clientY, skiss.children, 'volym');
      if (t && (bara ? t.id === bara : !utom.has(t.id))) {
        const v = perId(t.id), h = [t.punkt.x + cx, -t.punkt.z + cy], f = (v && v.fotavtryck) || [];
        const pr0 = (v && v.primitiv) || {};
        if (!(pr0.typ === 'sfar' || (pr0.typ === 'cylinder' && !(pr0.n >= 3)))) f.forEach((a, i) => {
          const b = f[(i + 1) % f.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
          if (L2 < 1e-6) return;
          const tt = Math.max(0, Math.min(1, ((h[0] - a[0]) * dx + (h[1] - a[1]) * dy) / L2)), d = Math.hypot(a[0] + dx * tt - h[0], a[1] + dy * tt - h[1]);
          if (!bast || d < bast.dm) bast = { d: 99, dm: d, a, b, z: v.golv, namn: v.namn, id: v.id };
        });
      }
      return bast;
    };
    const startaVridLinje = (id, sida = null) => {
      if (!id || !perId(id) || V3.komponentLast(volymer, id)) { beskedSkiss('Välj en kropp som inte är låst först.'); return false; }
      avbrytOp();
      const v = perId(id), p = v.primitiv || {};
      const c = p.x != null ? [p.x, p.y] : V3.mitt(v);
      vridOp = { id, linje: true, steg: sida ? 'linje' : 'sida', c: [c[0], c[1], v.golv], sida, start: ogonblick(id), grader: 0, skriv: '' };
      el.style.cursor = 'crosshair'; byggHandtag(); visaUrsprung(vridOp.start);
      beskedSkiss(sida ? 'Vrid mot linje: klicka linjen som sidan ska bli parallell med (en annan kropp, ett hus eller en gräns).' : 'Vrid mot linje: klicka den sida på kroppen som ska vridas.');
      meddelaSkiss('placerar');
      return true;
    };
    const vridLinjeFlytt = e => {
      const V = vridOp;
      rensaHjalp();
      const k = V.steg === 'sida' ? kantNara(e, { bara: V.id }) : kantNara(e, { utom: V3.komponent(volymer, V.id) });
      if (k) hjalpLinje([[k.a[0], k.a[1], k.z], [k.b[0], k.b[1], k.z]]);
      if (V.sida) hjalpLinje([[V.sida.a[0], V.sida.a[1], V.sida.z], [V.sida.b[0], V.sida.b[1], V.sida.z]], ledMat);
      visaLapp(k ? [k.a[0] / 2 + k.b[0] / 2, k.a[1] / 2 + k.b[1] / 2, k.z] : null, k ? (V.steg === 'sida' ? 'sidan som ska vridas' : `parallell med ${k.namn}`) : '');
    };
    /** Vinkeln (grader) som vrider sidan a→b parallell med linjen c→d, den minsta åt något håll. */
    const vinkelMotLinje = (sida, linje) => {
      const a1 = Math.atan2(sida.b[1] - sida.a[1], sida.b[0] - sida.a[0]), a2 = Math.atan2(linje.b[1] - linje.a[1], linje.b[0] - linje.a[0]);
      let g = (a2 - a1) / RAD;
      g = ((g % 180) + 180) % 180;
      if (g > 90) g -= 180;
      return Math.round(g * 1000) / 1000;
    };
    function vridKlick(e) {
      if (vridOp.linje) {
        const V = vridOp;
        if (V.steg === 'sida') {
          const k = kantNara(e, { bara: V.id });
          if (!k) { beskedSkiss('Klicka på en sida på kroppen som ska vridas.'); return; }
          V.sida = k; V.steg = 'linje';
          beskedSkiss('Klicka linjen som sidan ska bli parallell med (en annan kropp, ett hus eller en gräns).');
          vridLinjeFlytt(e); return;
        }
        const k = kantNara(e, { utom: V3.komponent(volymer, V.id) });
        if (!k) { beskedSkiss(utanLm([V.id]) ? 'Ingen linje här. Klicka på en annan kropp; omgivningen riktas inte mot Lantmäteriets hus och gränser.' : 'Ingen linje här. Klicka på en sida på en annan kropp, ett hus eller en fastighetsgräns.'); return; }
        sparaHistorik();
        // hundradels grader: hörnen är avrundade till millimeter, så vinkeln ur dem är nästan aldrig jämn
        const v0 = (V.start.get(V.id).primitiv || {}).vrid || 0;
        vridTill(Math.round((v0 + vinkelMotLinje(V.sida, k)) * 100) / 100 - v0);
        klarVrid();
        beskedSkiss(`Vriden ${tal2(V.grader)}° så att sidan är parallell med ${k.namn}.`);
        return;
      }
      const V = vridOp, q = vridPunkt(e);
      if (!q) return;
      if (V.steg === 'punkt' && V.refRiktning != null) {
        // sidan är referensen (smartmenyn): bara vridpunkt och mål
        V.c = q; V.a0 = V.refRiktning; V.ref = [q[0] + Math.cos(V.a0) * 5, q[1] + Math.sin(V.a0) * 5, q[2]]; V.steg = 'mal'; sparaHistorik();
        beskedSkiss('Klicka målet, eller skriv vinkeln i grader och Enter. 45° i taget, Shift 15°, Alt fritt.');
        vridVisa(q); return;
      }
      if (V.steg === 'punkt') { V.c = q; V.steg = 'ref'; beskedSkiss('Klicka referensen: en punkt i riktningen som ska vridas.'); vridVisa(q); return; }
      if (V.steg === 'ref') {
        if (Math.hypot(q[0] - V.c[0], q[1] - V.c[1]) < 0.05) return;
        V.ref = q; V.a0 = Math.atan2(q[1] - V.c[1], q[0] - V.c[0]); V.steg = 'mal'; sparaHistorik();
        beskedSkiss('Klicka målet, eller skriv vinkeln i grader och Enter. 45° i taget, Shift 15°, Alt fritt.');
        vridVisa(q); return;
      }
      vridTill(vridVinkel(e, q));
      klarVrid();
    }
    const klarVrid = () => { vridOp = null; rensaHjalp(); visaUrsprung(null); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; andring(); };
    const avbrytVrid = () => {
      const V = vridOp;
      if (!V) return;
      if (V.steg === 'mal') { aterstallFran(V.start); historik.pop(); }
      vridOp = null; rensaHjalp(); visaUrsprung(null); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; ritaSkiss(); bygOverlagg(); meddelaSkiss('val');
    };

    // --- Flytta härifrån: kroppen följer pekaren med baspunkten, tills nästa klick (hörnen fäster)
    // malFlytt = { id, bas: [x, y, z], start }
    const startaMalFlytt = (id, bas, { kopiera = false } = {}) => {
      if (!perId(id) || (!kopiera && V3.komponentLast(volymer, id))) return false;
      avbrytOp();
      sparaHistorik();
      malFlytt = { id, bas, start: ogonblick(id), kopiera, skriv: '', las: null, senast: null };
      el.style.cursor = 'crosshair'; byggHandtag(); visaUrsprung(malFlytt.start);
      beskedSkiss(`${kopiera ? 'Kopiera härifrån' : 'Flytta härifrån'}: klicka målpunkten. Hörn och mittpunkter fäster; Alt utan. Shift låser riktningen. Skriv en längd och Enter för att ${kopiera ? 'kopiera' : 'flytta'} så långt i riktningen. Esc avbryter.`);
      return true;
    };
    /** Målpunkten: en punkt att fästa mot, eller pekaren i baspunktens plan. Shift låser riktningen (0.17.6, HR). */
    const malPunkt = e => {
      const M = malFlytt;
      const h = !e.altKey && hornNara(e, V3.komponent(volymer, M.id));
      const y = (M.bas[2] - zmin) * faktor, q0 = iPlan(e.clientX, e.clientY, y);
      let ut = h ? { p: h.p, namn: h.text, fast: h } : q0 ? { p: [q0.x, q0.y, M.bas[2]], namn: '' } : null;
      if (e.shiftKey && ut) {
        if (!M.las) {
          // riktningen just nu (mot punkten man siktar på), annars kroppens närmaste axel
          let dx = ut.p[0] - M.bas[0], dy = ut.p[1] - M.bas[1];
          if (Math.hypot(dx, dy) < 0.05) { const v = perId(M.id), a = ((v && v.primitiv && v.primitiv.vrid) || 0) * RAD; dx = Math.cos(a); dy = Math.sin(a); }
          if (!h) { const st = 15 * RAD, a = Math.round(Math.atan2(dy, dx) / st) * st; dx = Math.cos(a); dy = Math.sin(a); }
          const l = Math.hypot(dx, dy); M.las = [dx / l, dy / l];
        }
        const pk = h ? h.p : q0 ? [q0.x, q0.y] : ut.p;
        const t = (pk[0] - M.bas[0]) * M.las[0] + (pk[1] - M.bas[1]) * M.las[1];
        ut = { p: [M.bas[0] + M.las[0] * t, M.bas[1] + M.las[1] * t, ut.p[2]], namn: h ? `i linje med ${h.text}` : 'låst riktning', fast: h || null };
      } else if (!e.shiftKey) M.las = null;
      if (ut) { M.senast = ut.p.slice(); M.senastFast = !!(ut.fast && !M.las); }
      return ut;
    };
    const malFlyttTill = q => {
      const M = malFlytt;
      flyttaGrupp(M.start, M.id, q[0] - M.bas[0], q[1] - M.bas[1], { snappa: false });
      ritaSkiss({ kanter: false });
    };
    /** Avslutar Flytta/Kopiera härifrån med målpunkten q. Kopiera lämnar originalet och lägger kopior på målet. */
    const klarMalFlytt = q => {
      const M = malFlytt;
      if (q) malFlyttTill(q);
      if (M.kopiera) {
        const dx = q ? q[0] - M.bas[0] : 0, dy = q ? q[1] - M.bas[1] : 0;
        aterstallFran(M.start);
        const nya = new Map();
        M.start.forEach((s0, id) => nya.set(id, nyttId()));
        let forsta = null;
        M.start.forEach((s0, id) => {
          const k = kopia(perId(id) || s0);
          k.id = nya.get(id); k.namn = nyttNamn(); delete k.rad; delete k.last; delete k.lastForm; delete k.kalla; delete k.bibl;
          if (k.primitiv) k.primitiv.lankar = (k.primitiv.lankar || []).filter(l => nya.has(l)).map(l => nya.get(l));
          V3.flytta(k, dx, dy);
          volymer.push(k); if (!forsta) forsta = k.id;
        });
        if (forsta) valdId = forsta;
      }
      malFlytt = null; rensaHjalp(); visaUrsprung(null); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; andring();
      if (M.kopiera) beskedSkiss('Kopierad.');
    };
    const malLapp = q => {
      const M = malFlytt;
      rensaHjalp();
      if (M.las) { const L = 400, z = M.bas[2]; hjalpLinje([[M.bas[0] - M.las[0] * L, M.bas[1] - M.las[1] * L, z], [M.bas[0] + M.las[0] * L, M.bas[1] + M.las[1] * L, z]], lasMat); }
      hjalpLinje([M.bas, q.p], M.las ? lasMat : ledMat);
      const d = Math.hypot(q.p[0] - M.bas[0], q.p[1] - M.bas[1]);
      visaLapp(q.p, M.skriv ? `${M.kopiera ? 'Kopiera' : 'Flytta'} ${M.skriv} ▍m` : `${tal2(d)} m${q.namn ? ' · ' + q.namn : ''}`);
    };
    const avbrytMalFlytt = () => { if (!malFlytt) return; aterstallFran(malFlytt.start); historik.pop(); malFlytt = null; rensaHjalp(); visaUrsprung(null); visaFastPunkter(null); ritLapp.hidden = true; el.style.cursor = ''; ritaSkiss(); bygOverlagg(); };
    /** Avbryter det som pågår av ritning, vridning, flytt och smartmenyn. */
    function avbrytOp() {
      if (ritning) avbrytRitning();
      if (vridOp) avbrytVrid();
      if (malFlytt) avbrytMalFlytt();
      if (SM3) SM3.stang();
      if (placering) { placering = null; taBortSpoke(); }
      if (matning) avslutaMat();
    }
    /** Pekaren när något av det ovan pågår (utan knapp nere). true om den togs. */
    const opFlytt = e => {
      if (ritning) { ritning.pek = ritPunkt(e); ritning.e = { clientX: e.clientX, clientY: e.clientY }; ritVisa(); return true; }
      if (vridOp) {
        if (vridOp.linje) { vridLinjeFlytt(e); return true; }
        const q = vridPunkt(e);
        if (q && vridOp.steg === 'mal') { vridTill(vridVinkel(e, q)); ritaSkiss({ kanter: false }); }
        vridVisa(q);
        visaFastPunkter(e, vridOp.steg === 'mal' ? new Set(vridOp.start.keys()) : new Set(), vridOp.fast);
        return true;
      }
      if (malFlytt) {
        const q = malPunkt(e);
        if (q) { malFlyttTill(q.p); malLapp(q); }
        visaFastPunkter(e, V3.komponent(volymer, malFlytt.id), q && q.fast);
        return true;
      }
      if (matning) { const h = !e.altKey && hornNara(e); visaFastPunkter(e, new Set(), h); }
      return false;
    };
    const opKlick = e => {
      if (ritning) { ritKlick(e); return true; }
      if (vridOp) { vridKlick(e); return true; }
      if (malFlytt) {
        const q = malPunkt(e);
        klarMalFlytt(q ? q.p : null);
        return true;
      }
      return false;
    };
    let senastKlar = 0;
    skissDubbel = () => { if (ritning) { klarRitning(); return true; } return performance.now() - senastKlar < 800; };
    /** Siffror, komma, Backspace och Enter medan man ritar eller vrider. true om tangenten togs. */
    const opTangent = e => {
      // Shift låser riktningen där pekaren är just nu (0.17.6, HR): mot punkten man siktar på, annars i steg om 15°
      if (e.key === 'Shift' && malFlytt && !malFlytt.las && malFlytt.senast) {
        const M = malFlytt;
        let dx = M.senast[0] - M.bas[0], dy = M.senast[1] - M.bas[1];
        if (Math.hypot(dx, dy) > 0.05) {
          if (!M.senastFast) { const st = 15 * RAD, a = Math.round(Math.atan2(dy, dx) / st) * st; dx = Math.cos(a); dy = Math.sin(a); }
          const l = Math.hypot(dx, dy); M.las = [dx / l, dy / l];
          beskedSkiss('Riktningen är låst så länge du håller ned Shift.');
        }
        return false;
      }
      const O = ritning || (vridOp && vridOp.steg === 'mal' ? vridOp : null) || malFlytt;
      if (!O || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') || e.ctrlKey || e.metaKey || e.altKey) return false;
      const minus = O === vridOp && e.key === '-' && !O.skriv;
      if (/^[0-9]$/.test(e.key) || minus || ((e.key === ',' || e.key === '.') && !/[,.]/.test(O.skriv))) O.skriv += e.key === '.' ? ',' : e.key;
      else if (e.key === 'Backspace' && O.skriv) O.skriv = O.skriv.slice(0, -1);
      else if (e.key === 'Enter') {
        const x = Number(O.skriv.replace(',', '.'));
        if (O === ritning) { if (O.skriv) { O.skriv = ''; ritLangd(x); } else klarRitning(); }
        else if (O === malFlytt) {
          // en längd i riktningen mot målet (eller den låsta riktningen), 0.17.6 HR
          const M = malFlytt, mal = M.senast;
          let r = M.las;
          if (!r && mal) { const dx = mal[0] - M.bas[0], dy = mal[1] - M.bas[1], l = Math.hypot(dx, dy); if (l > 1e-3) r = [dx / l, dy / l]; }
          if (O.skriv && isFinite(x) && r) { O.skriv = ''; klarMalFlytt([M.bas[0] + r[0] * x, M.bas[1] + r[1] * x, M.bas[2]]); }
          else if (O.skriv) { O.skriv = ''; beskedSkiss('För pekaren åt det håll kroppen ska, skriv längden och Enter.'); }
          e.preventDefault(); e.stopPropagation(); return true;
        }
        else if (O.skriv && isFinite(x)) { O.skriv = ''; vridTill(x); klarVrid(); e.preventDefault(); e.stopPropagation(); return true; }
      } else return false;
      e.preventDefault(); e.stopPropagation();
      if (ritning) ritVisa(); else if (vridOp) vridVisa(null);
      else if (malFlytt && malFlytt.senast) malLapp({ p: malFlytt.senast, namn: '' });
      return true;
    };
    window.addEventListener('keydown', e => { if (redigera) opTangent(e); }, true);

    // --- smartmenyn (HF): ett klick utan att dra på ett hörn, en sida eller en kropp, som i planvyn
    const SM3 = SMx() ? SMx().skapa(yta) : null;
    const decimalT = (x, d = 2) => (x == null || !isFinite(x) ? '' : String(Math.round(x * 10 ** d) / 10 ** d).replace('.', ','));
    /** Flyttar den valda (med gruppen) så att punkten bas hamnar där texten säger (@dx;dy, längd<vinkel eller E;N). */
    const flyttaText = (id, bas, text) => {
      const s0 = String(text || '').trim();
      if (!s0) return true;
      if (/^[-−\d\s,.]+$/.test(s0)) { beskedSkiss('Skriv @dx;dy, längd<vinkel (vinkeln moturs från öster) eller E;N.'); return false; }
      const r2 = KR().tolka(s0, { bas: [bas[0], bas[1]], axel: 0, mot: null });
      if (!r2 || r2.typ !== 'punkt') { beskedSkiss('Förstod inte. Skriv @dx;dy, längd<vinkel eller E;N.'); return false; }
      if (V3.komponentLast(volymer, id)) { beskedSkiss('Kroppen har låst placering.'); return false; }
      sparaHistorik();
      flyttaGrupp(ogonblick(id), id, r2.p[0] - bas[0], r2.p[1] - bas[1], { snappa: false });
      andring();
      beskedSkiss('Flyttad.');
      return true;
    };
    const vridText = (id, c, text) => {
      const g = Number(String(text || '').trim().replace(',', '.').replace('−', '-'));
      if (!String(text || '').trim()) return true;
      if (!isFinite(g)) { beskedSkiss('Skriv vinkeln i grader, moturs (negativ medurs).'); return false; }
      if (V3.komponentLast(volymer, id)) { beskedSkiss('Kroppen har låst placering.'); return false; }
      sparaHistorik();
      const st = ogonblick(id);
      aterstallFran(st);
      st.forEach((s0, i) => V3.vrid(perId(i), g, c[0], c[1]));
      andring();
      return true;
    };
    // --- muren (0.17.6, HT): sträckan man klickade på, öppna där, ny punkt, båge och fortsätt rita
    const murSegment = (v, kx) => (kx && kx.varld ? KRO().murSegment(v, kx.varld, Math.max(2, ((v.primitiv && v.primitiv.tjocklek) || 0.2) * 4)) : null);
    const satMurPunkter = (v, P, bagar) => KRO().satPunkter(v, P, bagar);
    const oppnaMurVid = (v, i) => KRO().oppnaMur(v, i);
    const murNyPunkt = (v, i) => KRO().murNyPunkt(v, i);
    const murBage = (v, i, r) => KRO().murBage(v, i, r);
    /** Fortsätt rita muren från en ände: punkterna läggs till, och muren byts ut när man avslutar. */
    const fortsattMur = (id, franStart) => {
      const v = perId(id);
      if (!v) return;
      const P = punkterI(v);
      startaRitning('mur');
      ritning.pts = (franStart ? P.slice().reverse() : P.slice()).map(q => [q[0], q[1]]);
      ritning.fortsatt = { id, franStart, bagar: v.primitiv.bagar || null };
      beskedSkiss('Fortsätt muren: klicka nästa punkt. Enter eller dubbelklick avslutar; Esc tar bort senaste punkten.');
      ritVisa();
    };
    const FLYTT_FALT = '<label>Flytta, m <input data-m3="flytta" data-fokus autocomplete="off" placeholder="@3;4 · 5<90 · E;N" style="width: 130px"></label>';
    /** Smartmenyns innehåll i 3D-vyn för { typ: 'horn'|'sida'|'kropp', id, i, punkt }. Samma upplägg som planvyns menyFor. */
    const meny3d = kx => {
      const v = perId(kx.id);
      if (!v) return null;
      const lastP = V3.komponentLast(volymer, v.id), ut = { titel: '', lista: [] }, L = ut.lista, p = v.primitiv || {};
      const c = [p.x != null ? p.x : V3.mitt(v)[0], p.y != null ? p.y : V3.mitt(v)[1]];
      if (kx.typ === 'horn') {
        const q = kx.i === -1 ? c : hornPunkt(v, kx.i) || c;
        ut.titel = kx.i === -1 ? `Mitten · ${v.namn || 'Kropp'}` : kx.i >= 100 ? `${(KRO().styrpunkter(v)[kx.i - 100] || {}).namn || 'Punkt'} · ${v.namn || 'Pelare'}` : `Hörn ${kx.i + 1} · ${v.namn || 'Kropp'}`;
        ut.falt = `<div class="pv-sm-falt">${FLYTT_FALT}<label>Vrid, ° <input data-m3="vrid" inputmode="decimal" autocomplete="off" placeholder="moturs" style="width: 60px"></label></div>`;
        ut.andrat = el2 => (el2.dataset.m3 === 'flytta' ? flyttaText(v.id, [q[0], q[1]], el2.value) : el2.dataset.m3 === 'vrid' ? vridText(v.id, q, el2.value) : true);
        L.push({ text: 'Flytta härifrån', av: lastP, tips: kx.i === -1 ? 'Mitten är baspunkten; klicka sedan målpunkten' : 'Punkten är baspunkten; klicka sedan målpunkten', fn: () => startaMalFlytt(v.id, [q[0], q[1], v.golv]) });
        L.push({ text: 'Kopiera härifrån', tips: 'Punkten är baspunkten; klicka var kopian ska. Originalet står kvar', fn: () => startaMalFlytt(v.id, [q[0], q[1], v.golv], { kopiera: true }) });
        if (v.rad) L.push({ text: 'Dölj pelaren', av: lastP || v.rad.nx * v.rad.ny - (v.rad.dolda || []).length < 2, tips: 'Pelaren tas bort ur raden men kan visas igen', fn: () => andraVald({ dolj: true }) });
        L.push({ text: 'Vrid kring hörnet', av: lastP, tips: 'Hörnet är vridpunkten; klicka sedan referens och mål', fn: () => { valdId = v.id; startaVrid(v.id, [q[0], q[1], v.golv]); } });
        ut.not = 'Flytta: @dx;dy från hörnet, längd<vinkel eller koordinaten E;N dit hörnet ska. Vrid: grader moturs kring hörnet.';
        return ut;
      }
      if (kx.typ === 'sida') {
        const namn = HNAMN[kx.h] || 'Mått';
        ut.titel = `${namn} · ${v.namn || 'Kropp'}`;
        ut.falt = `<div class="pv-sm-falt"><label>${namn}, m <input data-m3="matt" inputmode="decimal" autocomplete="off" value="${decimalT(vardeFor(v, kx.h))}" style="width: 70px"></label></div>`;
        ut.andrat = el2 => {
          const x = Number(String(el2.value).replace(',', '.'));
          if (!(x > 0)) { beskedSkiss('Skriv ett mått större än noll.'); return false; }
          sparaHistorik();
          if (!V3.nyStil(v.primitiv) && v.primitiv.typ !== 'polygon') V3.tillNyStil(v);
          satHandtag(v, kx.h, x, kopia(v));
          aktivt = null; skriv = '';
          andring();
          return true;
        };
        if (kx.axel && kx.axel !== 'z') L.push({ text: 'Vrid, sidan som referens', av: lastP, tips: 'Klicka vridpunkten och sedan målet', fn: () => { if (startaVrid(v.id, null)) { vridOp.refRiktning = Math.atan2(kx.axel[0], -kx.axel[1]); } } });
        if (kx.axel && kx.axel !== 'z') L.push({ text: 'Vrid mot linje', av: lastP, tips: 'Klicka en linje som sidan ska bli parallell med', fn: () => { const t = [kx.axel[1], -kx.axel[0]], q = handtagFor(v).find(h => h.typ === kx.h); const m = q ? q.punkt : [c[0], c[1], v.golv]; startaVridLinje(v.id, { a: [m[0] - t[0], m[1] - t[1]], b: [m[0] + t[0], m[1] + t[1]], z: v.golv, namn: v.namn }); } });
        L.push({ text: 'Klar', fn: () => { aktivt = null; skriv = ''; byggHandtag(); } });
        ut.not = 'Skriv måttet direkt och Enter, eller i fältet. Motsatta sidan står still. Du kan också dra i pilen.';
        return ut;
      }
      ut.titel = `${v.namn || 'Kropp'}${v.roll === 'omgivning' ? ' · omgivning' : ''}`;
      ut.falt = `<div class="pv-sm-falt">${FLYTT_FALT}<label>Vrid, ° <input data-m3="vrid" inputmode="decimal" autocomplete="off" placeholder="moturs" style="width: 60px"></label></div>`;
      ut.andrat = el2 => (el2.dataset.m3 === 'flytta' ? flyttaText(v.id, c, el2.value) : el2.dataset.m3 === 'vrid' ? vridText(v.id, c, el2.value) : true);
      L.push({ text: 'Vrid', av: lastP, tips: 'Vridpunkt, referens och mål (R)', fn: () => startaVrid(v.id, null) });
      if (!(p.typ === 'sfar' || (p.typ === 'cylinder' && !(p.n >= 3)))) L.push({ text: 'Vrid mot linje', av: lastP, tips: 'Klicka en sida på kroppen och sedan en linje som den ska bli parallell med', fn: () => startaVridLinje(v.id) });
      if (p.typ === 'mur') {
        // muren (0.17.6, HT): öppnas där man klickade, fortsätter från en ände, punkter mitt på en sträcka och bågar
        const P = punkterI(v), n = P.length, seg = murSegment(v, kx);
        const andar = !p.sluten && kx.pt != null && (kx.pt === 0 || kx.pt === n - 1);
        if (andar) L.push({ text: 'Fortsätt rita muren', av: lastP, tips: 'Fortsätt från den här änden; Enter eller dubbelklick avslutar', fn: () => fortsattMur(v.id, kx.pt === 0) });
        if (p.sluten) L.push({ text: seg != null ? 'Öppna muren här' : 'Öppna muren', av: lastP, tips: seg != null ? 'Sträckan du klickade på tas bort, så att muren får två ändar där' : 'Muren får två ändar mellan sista och första punkten', fn: () => { sparaHistorik(); oppnaMurVid(v, seg != null ? seg : n - 1); andring(); } });
        else if (n >= 3) L.push({ text: 'Slut muren', av: lastP, tips: 'Muren går runt, från sista punkten tillbaka till den första', fn: () => { sparaHistorik(); p.sluten = true; V3.uppdatera(v); andring(); } });
        if (seg != null) L.push({ text: 'Ny punkt här', av: lastP, tips: 'En punkt mitt på sträckan, att dra i', fn: () => { sparaHistorik(); murNyPunkt(v, seg); andring(); } });
        if (seg != null) L.push({ text: (p.bagar || {})[seg] ? 'Rak sträcka' : 'Båge', av: lastP, tips: (p.bagar || {})[seg] ? 'Sträckan blir rak igen' : 'Sträckan blir en cirkelbåge; skriv radien i fältet', fn: () => { sparaHistorik(); murBage(v, seg, (p.bagar || {})[seg] ? null : Math.max(1, Math.hypot(P[(seg + 1) % n][0] - P[seg][0], P[(seg + 1) % n][1] - P[seg][1]) * 0.75)); andring(); } });
        if (seg != null && (p.bagar || {})[seg]) {
          ut.falt = (ut.falt || '') + `<div class="pv-sm-falt"><label>Radie, m <input data-m3="radie" inputmode="decimal" autocomplete="off" value="${decimalT(Math.abs(p.bagar[seg]))}" style="width: 70px"></label><label class="pv-falt-rad"><input type="checkbox" data-m3="bageut"${p.bagar[seg] < 0 ? ' checked' : ''}> Åt andra hållet</label></div>`;
          const forra = ut.andrat;
          ut.andrat = el2 => {
            if (el2.dataset.m3 === 'radie') { const x = Number(String(el2.value).replace(',', '.')); if (!(x > 0)) { beskedSkiss('Skriv en radie större än noll.'); return false; } sparaHistorik(); murBage(v, seg, x * Math.sign(p.bagar[seg] || 1)); andring(); return true; }
            if (el2.dataset.m3 === 'bageut') { sparaHistorik(); murBage(v, seg, -(p.bagar[seg] || 1)); andring(); return true; }
            return forra ? forra(el2) : true;
          };
        }
      }
      if (v.rad) L.push({ text: 'Dölj pelaren', av: lastP || v.rad.nx * v.rad.ny - (v.rad.dolda || []).length < 2, tips: 'Pelaren tas bort ur raden men kan visas igen', fn: () => andraVald({ dolj: true }) });
      if (v.rad && (v.rad.dolda || []).length) L.push({ text: 'Visa alla pelare', fn: () => andraVald({ visa: 'alla' }) });
      // nocken (0.17.6): som i planvyn
      const takNu = V3.nyStil(p) ? p.tak : v.takform;
      if (takNu && !['platt', 'pyramid', 'kon', 'kupol'].includes(takNu) && v.slag !== 'pelare' && !['mur', 'yta', 'sfar', 'cylinder'].includes(p.typ) && !p.gard) {
        L.push({ text: 'Vrid nocken 90°', av: !!v.last || !!v.lastForm, tips: 'Nocken går åt andra hållet; fotavtrycket står kvar', fn: () => { sparaHistorik(); const t = KRO().vridNock(v); if (!t) historik.pop(); else { andring(); beskedSkiss(t); } } });
        if (takNu === 'pulpet' && V3.nyStil(p)) L.push({ text: 'Vänd pulpettaket', av: !!v.last || !!v.lastForm, tips: 'Högsidan byter sida', fn: () => { sparaHistorik(); const t = KRO().vridNock(v, true); if (!t) historik.pop(); else { andring(); beskedSkiss(t); } } });
      }
      L.push({ text: 'Kopiera', fn: () => kopieraVald() });
      L.push({ text: 'Spegla', fn: () => speglaVald() });
      L.push({ text: 'Lås form', tryckt: !!v.lastForm, av: !!v.last, tips: 'Storleken och formen ligger fast', fn: () => { sparaHistorik(); if (v.lastForm) delete v.lastForm; else v.lastForm = true; andring(); } });
      L.push({ text: 'Lås placering', tryckt: !!v.last, tips: 'Kroppen går inte att flytta, vrida eller ändra', fn: () => lasVald() });
      L.push({ text: 'Ta bort', av: !!v.last, fn: () => taBortVald() });
      ut.not = 'Flytta: @dx;dy, längd<vinkel (moturs från öster) eller E;N för mitten. Vrid: grader moturs kring mitten.';
      return ut;
    };
    const oppnaMeny3d = (kx, sx, sy) => {
      if (!SM3) return;
      const m = meny3d(kx);
      if (m) SM3.oppna(m, sx, sy); else SM3.stang();
    };
    // kortkommandon i Skissa (0.17.0): Ctrl+C/X/V/D, M mäter, J förenar
    window.addEventListener('keydown', e => {
      if (!redigera || /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.code === 'KeyC') { if (kopieraUrklipp()) e.preventDefault(); }
      else if (ctrl && e.code === 'KeyX') { if (kopieraUrklipp(true)) e.preventDefault(); }
      else if (ctrl && e.code === 'KeyV') { if (klistraIn()) e.preventDefault(); }
      else if (ctrl && e.code === 'KeyD') { e.preventDefault(); kopieraVald(); }
      else if (!ctrl && !e.altKey && e.code === 'KeyM') { e.preventDefault(); if (matning) avslutaMat(); else startaMat(); }
      else if (!ctrl && !e.altKey && e.code === 'KeyJ') { e.preventDefault(); forenaVald(); }
      else if (!ctrl && !e.altKey && e.code === 'KeyR' && valdId && !vridOp) { e.preventDefault(); startaVrid(valdId, null); }
      else if (!ctrl && !e.altKey && e.code === 'KeyA' && valdId && !vridOp) { e.preventDefault(); startaVridLinje(valdId); }
      else if (!ctrl && !e.altKey && e.code === 'KeyL') { e.preventDefault(); if (!dsm) beskedSkiss('Laserdata saknas: skapa underlaget med laserdata först.'); else { snappLaser = !snappLaser; beskedSkiss(snappLaser ? 'Handtagen fäster mot laserdatan (L).' : 'Handtagen fäster inte mot laserdatan (L).'); } }
    });
    const satRedigera = pa => {
      pa = !!pa;
      if (pa === redigera) return redigera;
      redigera = pa;
      if (!pa && matning) avslutaMat();
      if (!pa) { aktivt = null; skriv = ''; }
      visaSkissNat(pa);
      if (redigera) { if (lage !== 'oversikt') tillOversikt(); skiss.visible = true; }
      else { placering = null; taBortSpoke(); valdId = null; senasteSnapp = null; el.style.cursor = ''; }
      ritaSkiss(); bygOverlagg(); meddelaSkiss('lage');
      return redigera;
    };
    const satToppvy = pa => {
      pa = !!pa;
      if (pa === toppvy) return toppvy;
      if (pa && lage !== 'oversikt') tillOversikt();
      toppvy = pa;
      placera(); placeraTrad(); bygOverlagg(); meddelaSkiss('vy');
      return toppvy;
    };
    // markerat befintligt hus (egen takform)
    const valdHusMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true });
    let markeratHus = null;
    const markeraHus = id => {
      if (!husLager) return;
      valdHusMat.color.copy(befMat.color).lerp(new THREE.Color('#ffd27a'), 0.55);
      husLager.traverse(o => {
        if (!o.isMesh || o.userData.hus == null) return;
        if (!o.userData.egenMat) o.userData.egenMat = o.material;
        o.material = o.userData.hus === id ? valdHusMat : o.userData.egenMat;
      });
      markeratHus = id;
    };

    // ------------------------------------------------------------------
    // Enskilda träd och hus (0.11.0): välja, markera, ändra och dölja
    // ------------------------------------------------------------------
    /** Trädet som strålen träffar först: en lodrät cylinder per träd (nästan kronans radie), billigare än modellerna. */
    const traffTrad = (sx, sy) => {
      if (!tradLager || !synligt(tradLager)) return null;
      const r = straleFran(sx, sy).ray, f = faktor;
      const ox = r.origin.x, oy = r.origin.y / f, oz = r.origin.z, dx = r.direction.x, dy = r.direction.y / f, dz = r.direction.z;
      let bast = null;
      trad.forEach((t, i) => {
        if (t.dolt && !seDolda) return;
        const R = Math.max(0.6, t.kr * 0.45), ex = ox - t.x, ez = oz - t.z;
        const a = dx * dx + dz * dz, b = 2 * (ex * dx + ez * dz), c = ex * ex + ez * ez - R * R;
        const kand = [];
        if (a > 1e-12) { const D = b * b - 4 * a * c; if (D >= 0) { const q = Math.sqrt(D); kand.push((-b - q) / (2 * a), (-b + q) / (2 * a)); } }
        if (Math.abs(dy) > 1e-12) kand.push((t.b + t.h - oy) / dy);
        for (const u of kand) {
          if (!(u > 0) || (bast && u >= bast.d)) continue;
          const px = ex + u * dx, pz = ez + u * dz, py = oy + u * dy;
          if (px * px + pz * pz <= R * R + 1e-6 && py >= t.b - 0.1 && py <= t.b + t.h + 0.1) bast = { i, d: u };
        }
      });
      return bast;
    };
    const tradLyssnare = [];
    const tradMarkMat = new THREE.LineBasicMaterial({ color: '#ffb000', depthTest: false, transparent: true });
    let tradMark = null, markeratTrad = null;
    /**
     * En ring i marknivå runt det valda trädet, kronans bredd (0.14.4; förut en cylinder, som såg ut
     * som fler träd än det var). i = ett index, en lista med index (lassot, 0.12.0) eller null.
     */
    const markeraTrad = i => {
      if (tradMark) { tradMark.parent.remove(tradMark); tradMark.geometry.dispose(); tradMark = null; }
      markeratTrad = i == null || Array.isArray(i) ? null : i;
      const lista = (Array.isArray(i) ? i : i == null ? [] : [i]).map(k => trad[k]).filter(t => t && (!t.dolt || seDolda));
      if (!lista.length || !tradLager) return;
      const p = [];
      for (const t of lista) {
        const n = lista.length > 50 ? 16 : 32, R = Math.max(0.5, t.kr / 2), y0 = t.b + 0.15;
        const pk = a => [t.x + R * Math.cos(a), t.z + R * Math.sin(a)];
        for (let k = 0; k < n; k++) { const [a, b] = pk(k / n * 2 * Math.PI), [c, d] = pk((k + 1) / n * 2 * Math.PI); p.push(a, y0, b, c, y0, d); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      tradMark = new THREE.LineSegments(g, tradMarkMat); tradMark.renderOrder = 10;
      tradLager.add(tradMark);
    };
    /** Döljer eller visar ett befintligt hus: objekten tas ur lagret, så att de inte syns, kastar skugga eller kan väljas. */
    const doldaHus = new Map();
    /** Ett dolt hus som spöke (pa) i lagret, eller tillbaka ur lagret med sitt eget material (0.16.4, CB). */
    const spokHus = (obj, pa) => obj.forEach(o => {
      if (pa) {
        if (!o.userData.doldVisning) { o.userData.doldVisning = { mat: o.material, skugga: o.castShadow }; if (o.isMesh) o.material = doldMat; o.castShadow = false; }
        husLager.add(o);
      } else {
        if (o.userData.doldVisning) { o.material = o.userData.doldVisning.mat; o.castShadow = o.userData.doldVisning.skugga; delete o.userData.doldVisning; }
        husLager.remove(o);
      }
    });
    const doljHus = (id, dolt) => {
      if (!husLager) return false;
      if (dolt) {
        if (doldaHus.has(id)) return true;
        const obj = husLager.children.filter(o => o.userData.hus === id);
        if (!obj.length) return false;
        obj.forEach(o => husLager.remove(o));
        doldaHus.set(id, obj);
        if (seDolda) spokHus(obj, true);
        if (markeratHus === id) markeraHus(seDolda ? id : null);
      } else {
        const obj = doldaHus.get(id);
        if (!obj) return false;
        spokHus(obj, false);
        obj.forEach(o => husLager.add(o));
        doldaHus.delete(id);
      }
      skuggaOm();
      return true;
    };
    const satSeDolda = pa => {
      seDolda = !!pa;
      for (const obj of doldaHus.values()) spokHus(obj, seDolda);
      if (!seDolda) { markeraTrad(null); if (markeratHus != null && doldaHus.has(markeratHus)) markeraHus(null); }
      placeraTrad(); skuggaOm();
    };
    (data.doldaHus || []).forEach(id => doljHus(id, true));

    const storleksandring = () => { renderer.setSize(W(), H()); kamera.aspect = W() / H(); kamera.updateProjectionMatrix(); placera(); };
    window.addEventListener('resize', storleksandring);
    // ytan ändrar storlek också när raderna ovanför bryts om (lager, solraden); canvasen följer med
    const iakttagare = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (el.width !== Math.round(W() * renderer.getPixelRatio()) || el.height !== Math.round(H() * renderer.getPixelRatio())) storleksandring(); }) : null;
    if (iakttagare) iakttagare.observe(yta);

    let aktiv = true, forraTid = performance.now(), tradTid = 0;
    const loop = nu => {
      if (!aktiv) return;
      nu = nu || performance.now();
      const dt = Math.min(0.25, (nu - forraTid) / 1000); forraTid = nu;
      if (lage === 'ogon') ga(dt);
      // byt detaljerade och enkla träd när kameran har flyttat sig en bit
      if (tradniva !== 'enkel' && tradPlats && nu - tradTid > 250) {
        const flytt = aktivKam().position.distanceTo(tradPlats), avstand = Math.max(10, toppvy ? avst : kamera.position.distanceTo(mal));
        if (flytt > Math.min(20, Math.max(2, avstand * 0.05))) { placeraTrad(); tradTid = nu; }
      }
      ritaSilhuett();
      renderer.render(scen, aktivKam());
      requestAnimationFrame(loop);
    };
    skuggaOm();
    loop();

    // ------------------------------------------------------------------
    // Bilder (0.9.0): färgbild i högre upplösning, och för AI lermodell, kantlinjer och djupkarta
    // ------------------------------------------------------------------
    const djupMat = new THREE.ShaderMaterial({
      uniforms: { bortre: { value: 1 } }, side: THREE.DoubleSide,
      vertexShader: `varying float vD;
        void main() { vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
          vec4 mv = modelViewMatrix * p; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float bortre; varying float vD;
        void main() {
          float v = clamp(vD / bortre, 0.0, 0.99999);
          vec3 e = fract(v * vec3(1.0, 255.0, 65025.0)); e -= e.yzz * vec3(1.0 / 255.0, 1.0 / 255.0, 0.0);
          gl_FragColor = vec4(e, 1.0); }`,
    });
    const normalMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `varying vec3 vN;
        void main() { vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
          vN = normalize(normalMatrix * n); gl_Position = projectionMatrix * modelViewMatrix * p; }`,
      fragmentShader: `varying vec3 vN;
        void main() {
          vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); gl_FragColor = vec4(n * 0.5 + 0.5, 1.0); }`,
    });
    const leraMat = new THREE.MeshLambertMaterial({ color: '#f4f2ee', side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
    /** Byter material på alla ytor under gor() och tar tillbaka dem efteråt. */
    const medMaterial = (mat, gor) => {
      const byten = [];
      scen.traverse(o => { if (o.isMesh && !o.userData.hjalp) { byten.push([o, o.material]); o.material = mat; } });
      try { return gor(); } finally { byten.forEach(([o, m]) => { o.material = m; }); }
    };

    /** Ritar scenen i en bild w × h och läser tillbaka pixlarna (nerifrån och upp). */
    const rendera = (kam, w, h, { msaa = true, srgb = true } = {}) => {
      const rt = new THREE.WebGLRenderTarget(w, h, { samples: msaa ? 4 : 0, type: THREE.UnsignedByteType, format: THREE.RGBAFormat });
      rt.texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      renderer.setRenderTarget(rt);
      renderer.render(scen, kam);
      const px = new Uint8Array(w * h * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
      renderer.setRenderTarget(null);
      rt.dispose();
      return px;
    };
    const tillCanvas = (rgba, w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
      return c;
    };
    const somPng = c => new Promise((ok, fel) => c.toBlob(b => (b ? ok(b) : fel(new Error('Bilden blev för stor för webbläsaren.'))), 'image/png'));
    /** Döljer linjerna (kurvor, gränser, ram, konturer) under en rendering och tar tillbaka dem efteråt. */
    const utanLinjer = gor => {
      const dolda = [];
      scen.traverse(o => { if ((o.isLine || o.isLineSegments) && o.visible) { o.visible = false; dolda.push(o); } });
      try { return gor(); } finally { dolda.forEach(o => { o.visible = true; }); }
    };

    async function bilder({ skala = 2, ai = false } = {}) {
      const Bild3D = window.Bild3D;
      const gl = renderer.getContext();
      const maxSida = Math.min(8192, renderer.capabilities.maxTextureSize || 4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096);
      const st = Bild3D.storlek(W(), H(), skala, { maxSida, maxPx: mobil ? 16e6 : 40e6 });
      const w = st.bredd, h = st.hojd;
      const kam = aktivKam().clone();
      if (toppvy) { const hh = kam.top; kam.left = -hh * w / h; kam.right = hh * w / h; } else kam.aspect = w / h;
      kam.updateProjectionMatrix();
      const ut = { bredd: w, hojd: h, skala: st.skala };
      ut.farg = await somPng(tillCanvas(Bild3D.vand(rendera(kam, w, h), w, h), w, h));
      if (!ai) return ut;
      // lermodell: allt vitt, utan linjer, med skuggorna som de är
      scen.background = new THREE.Color('#ffffff');
      try { ut.lera = await somPng(tillCanvas(Bild3D.vand(medMaterial(leraMat, () => utanLinjer(() => rendera(kam, w, h))), w, h), w, h)); }
      finally { scen.background = bakgrund; }
      // djup och normaler utan kantutjämning, himlen genomskinlig
      const forraKlar = renderer.getClearAlpha(), forraFarg = renderer.getClearColor(new THREE.Color());
      scen.background = null; renderer.setClearColor(0x000000, 0);
      let djupPx, normPx;
      djupMat.uniforms.bortre.value = kam.far;
      try {
        utanLinjer(() => {
          djupPx = medMaterial(djupMat, () => rendera(kam, w, h, { msaa: false, srgb: false }));
          normPx = medMaterial(normalMat, () => rendera(kam, w, h, { msaa: false, srgb: false }));
        });
      } finally { scen.background = bakgrund; renderer.setClearColor(forraFarg, forraKlar); }
      const d = Bild3D.avkodaDjup(djupPx, w, h, kam.far);
      ut.djup = await somPng(tillCanvas(Bild3D.djupbild(d, w, h), w, h));
      const n = Bild3D.avkodaNormaler(normPx, w, h);
      ut.kanter = await somPng(tillCanvas(Bild3D.kanter(d, n, w, h, { bredd: Math.max(1, Math.round(st.skala)) }), w, h));
      return ut;
    }

    const material = () => [markMat, ortoMat, tradMat, kurvMat, konturMat, befMat, skissMat, skissTakMat, valdMat, gruppMat, spokMat, takMat, valdHusMat];
    return {
      /** Ortofotot på eller av; null om det saknas. */
      ortofoto(pa) { if (!ortoMat) return null; if (pa != null) terrang.material = pa ? ortoMat : markMat; return terrang.material === ortoMat; },
      /** Lagren som finns i vyn och om de syns: { kurvor: true, … }. */
      lager() { const ut = {}; for (const n in lager) ut[n] = lager[n].visible; return ut; },
      /** Slår ett lager av eller på; returnerar om det syns, eller null om det saknas. */
      visaLager(namn, pa) { const l = lager[namn]; if (!l) return null; if (pa != null && l.visible !== !!pa) { l.visible = !!pa; skuggaOm(); } return l.visible; },
      overdriv(f) {
        if (f == null) return faktor;
        mal.y = mal.y / faktor * f; faktor = f; grupp.scale.set(1, f, 1);
        uppdateraSol(); placera(); skuggaOm(); return faktor;
      },
      /** Höjdkurvornas färg (#rrggbb); utan argument den nuvarande. null om kurvor saknas. */
      kurvfarg(c) { if (!kurvMat) return null; if (c) kurvMat.color.set(c); return '#' + kurvMat.color.getHexString(); },
      /** Färgen på befintliga byggnader (0.9.0); null om det inte finns några med höjd. */
      byggnadsfarg(c) { if (!harBefintliga) return null; if (c) { befMat.color.set(c); takMat.color.set(c); } return '#' + befMat.color.getHexString(); },
      /** Skissens färg (0.9.0); null om det inte finns någon skiss. */
      skissfarg(c) {
        if (c) { if (skissFargEgen) skissFargEgen = c; else satSkissfarg(c); }
        return skissFargEgen || '#' + skissMat.color.getHexString();
      },
      /** Svarta konturer på byggnaderna och skissen (0.9.0); null om det inte finns några. */
      /** Färgen på husens konturer och fotavtrycken utan höjd (0.9.1); null om det inte finns några. */
      konturfarg(c) {
        if (!konturer.length && !fotMat) return null;
        if (c) { konturMat.color.set(c); if (fotMat) fotMat.color.set(c); }
        return '#' + (konturer.length ? konturMat : fotMat).color.getHexString();
      },
      /** Fastighetsgränsernas färg (0.9.1); null om gränser saknas. */
      gransfarg(c) { if (!gransMat) return null; if (c) gransMat.color.set(c); return '#' + gransMat.color.getHexString(); },
      /** Takformer ur laserdatan på de befintliga husen (0.9.1); null om inget hus har en takform. */
      takformer(pa) { if (!formade.size) return null; if (pa != null) visaTakformer(pa); return takformerPa; },
      /** Hur många hus som har en takform, för testerna. */
      takformantal() { return formade.size; },
      konturer(pa) { if (!konturer.length) return null; if (pa != null) { visaKonturer = !!pa; konturer.forEach(l => { l.visible = visaKonturer; }); } return visaKonturer; },
      /**
       * Sol på fasaderna (0.15.0): 'summa', 'topp' eller '' (av). null om det inte finns något att visa
       * (inte räknat, eller skissen är ändrad sedan dess).
       */
      fasadsol(lage) { if (!fasadData) return null; if (lage !== undefined) { fasadLage = lage || null; ritaFasadsol(); } return fasadLage || ''; },
      /** Skuggor efter solens läge (0.9.0); null om platsen saknas. */
      skuggor(pa) { if (!kanSkugga) return null; if (pa != null) { skuggorPa = !!pa; uppdateraSol(); } return skuggorPa; },
      /** Tidpunkten för solen (ms, UTC). Returnerar solens läge { az, h } i grader, eller null. */
      soltid(ms) { if (!kanSkugga) return null; if (ms != null) { soltid = ms; uppdateraSol(); } return window.Sol.solensLage(soltid, data.sol.lat, data.sol.lon); },
      /** Om träden kastar skugga (kan stängas av om det blir tungt på mobilen). null om träd saknas. */
      tradskuggor(pa) {
        if (!trad.length) return null;
        if (pa != null) { tradskugga = !!pa; for (const im of allaTradMesh()) im.castShadow = tradskugga; skuggaOm(); }
        return tradskugga;
      },
      /** 'enkel' eller 'detaljerad' ('realistisk' från 0.9.1 blir detaljerad); null om träd saknas. */
      tradniva(n) { if (!tradLager) return null; if (n === 'realistisk') n = 'detaljerad'; if (NIVAER.includes(n)) { tradniva = n; placeraTrad(); } return tradniva; },
      /** Hur många träd som visas per nivå och art eller typ, för testerna: { enkel: { gran: 3 }, detaljerad: { bjork: 2 } }. */
      tradantal() { const ut = {}; for (const n of NIVAER) { ut[n] = {}; for (const k in tradMesh[n]) ut[n][k] = tradMesh[n][k].count; } return ut; },
      /** Vad det gör att dra med ett finger eller vänster musknapp: 'snurra' eller 'flytta' (0.8.1). */
      dragLage(l) { if (l === 'snurra' || l === 'flytta') dragLage = l; return dragLage; },
      /**
       * Ögonhöjd (0.9.0): första anropet väntar på ett klick på marken, nästa (eller Esc) går tillbaka.
       * Med en punkt { x, y } i zonens koordinater ställer det sig där direkt (för testerna).
       */
      ogonhojd(punkt) {
        if (toppvy) satToppvy(false);
        if (punkt) { ogonhojdVid({ x: punkt.x - cx, z: -(punkt.y - cy) }, kamera.position.clone()); return lage; }
        if (lage === 'oversikt') { lage = 'valj'; el.style.cursor = 'crosshair'; meddela(); }
        else tillOversikt();
        return lage;
      },
      /** 'oversikt', 'valj' eller 'ogon'. */
      lage() { return lage; },
      /** Tillbaka till översikten från ögonhöjd eller valet av punkt. */
      oversikt() { tillOversikt(); },
      /** Går i ögonhöjd som om tangenterna hölls nere i sek sekunder (för testerna). */
      ga(fram, sida, sek) { if (lage !== 'ogon') return null; tangent.fram = fram > 0; tangent.bak = fram < 0; tangent.hoger = sida > 0; tangent.vanster = sida < 0; for (let t = 0; t < sek; t += 0.05) ga(0.05); for (const t in tangent) tangent[t] = false; return { x: ogon.x + cx, y: -ogon.z + cy, z: kamera.position.y / faktor + zmin }; },
      /** Anropas med { lage, last } när läget ändras. */
      lyssna(fn) { lyssnare.push(fn); },
      bilder,
      // --- egen takform på befintliga hus (0.10.0)
      /** Anropas med husets id (som i Byggnad.somVolymer) när man klickar på ett hus, null utanför. */
      lyssnaHus(fn) { husLyssnare.push(fn); },
      /** Markerar ett hus (null tar bort markeringen). */
      markeraHus(id) { markeraHus(id); },
      /**
       * Hus som har användarskapade modeller i biblioteket (0.17.7, CT): [{ id, punkt: [x, y, z], text, tips }].
       * Ett klick på lappen är som ett klick på huset. Tom lista tar bort lapparna.
       */
      alternativ(lista) {
        for (const ak of altIkoner) ak.el.remove();
        altIkoner = (lista || []).map(a => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'vy3d-alternativ'; b.textContent = a.text || '◆'; if (a.tips) b.title = a.tips;
          b.addEventListener('pointerdown', e => e.stopPropagation());
          b.addEventListener('click', e => { e.stopPropagation(); markeraHus(a.id); for (const fn of husLyssnare) fn(a.id); });
          overlagg.append(b);
          return { el: b, id: a.id, punkt: a.punkt };
        });
        uppdateraOverlagg();
        return altIkoner.length;
      },
      /** Byter takformen på ett hus: t ur Byggnad.takmodell, null = ingen takform. Slår på takformerna. */
      bytTak(id, t) {
        const ok = bytTak(id, t);
        if (ok && t && !takformerPa) visaTakformer(true);
        if (ok && markeratHus === id) markeraHus(id);
        return ok;
      },
      // --- enskilda träd och hus (0.11.0)
      /** Anropas med trädets index (i data.trad) när man klickar på ett träd, null utanför. */
      lyssnaTrad(fn) { tradLyssnare.push(fn); },
      /** Markerar ett träd, flera (lista med index) eller inget (null). */
      markeraTrad(i) { markeraTrad(i); },
      /** Träden som syns, med läget på skärmen (klientkoordinater) mitt i kronan, för lassot (0.12.0). */
      tradPaSkarm() {
        const b = el.getBoundingClientRect();
        return trad.map((t, i) => {
          if (t.dolt && !seDolda) return null;
          const q = tillSkarm([t.x + cx, -t.z + cy, t.b + zmin + t.h * 0.6]);
          return q.syns ? { i, x: b.left + q.x, y: b.top + q.y } : null;
        }).filter(Boolean);
      },
      /**
       * Byter alla träd (0.16.7, EZ): träd som har lagts till, flyttats eller tagits bort i planvyn. Samma
       * form och ordning som data.trad; indexen i lyssnaTrad följer den nya listan.
       */
      sattTradLista(lista) {
        if (!Trad3D) return false;
        if (!tradLager) tradLager = nyttLager('trad');
        trad.length = 0;
        (lista || []).forEach(t => trad.push(tradIScen(t)));
        if (markeratTrad != null) markeraTrad(null);
        placeraTrad();
        return true;
      },
      /** Byter träd i (samma form som i data.trad, zonens koordinater); t.dolt döljer det. */
      bytTrad(i, t) {
        if (!trad[i] || !t) return false;
        trad[i] = tradIScen(t);
        placeraTrad();
        if (markeratTrad === i) markeraTrad(trad[i].dolt && !seDolda ? null : i);
        return true;
      },
      /** Döljer (dolt = true) eller visar ett befintligt hus. */
      doljHus(id, dolt) { return doljHus(id, !!dolt); },
      /** Se dolda (0.16.4): dolda träd och hus utgråade och valbara (true), eller borta (false). Utan argument: läget. */
      seDolda(pa) { if (pa !== undefined) satSeDolda(pa); return seDolda; },
      /** Om huset är dolt. */
      husDolt(id) { return doldaHus.has(id); },
      /** Klickar på ett träd som om man klickade i vyn (för testerna): siktar mitt på kronan. */
      klickaTrad(i) {
        const t = trad[i];
        if (!t) return null;
        const q = tillSkarm([t.x + cx, -t.z + cy, t.b + zmin + t.h * 0.7]), b = el.getBoundingClientRect();
        return q ? valjObjekt(b.left + q.x, b.top + q.y) : null;
      },
      /** Klickar på ett hus som om man klickade i vyn (för testerna); zonens koordinater. */
      klickaHus(x, y) {
        const p = tillSkarm([x, y, (markZ(x, y))]), b = el.getBoundingClientRect();
        for (let dz = 0; dz < 30; dz += 1) {
          const q = tillSkarm([x, y, markZ(x, y) + dz]), t = traffA(b.left + q.x, b.top + q.y, husLager ? husLager.children : [], 'hus');
          if (t) { husLyssnare.forEach(f => f(t.id)); return t.id; }
        }
        return p && null;
      },

      // --- modellera volymer (0.10.0)
      /** Modelleringen på eller av; utan argument om den är på. */
      modellera(pa) { return pa == null ? redigera : satRedigera(pa); },
      /** För testerna (0.17.2): antalet streck i silhuetten för de krökta ytorna, och om de syns. */
      silhuett() { return silhuettLinjer ? { streck: silhuettLinjer.geometry.attributes.position ? silhuettLinjer.geometry.attributes.position.count / 2 : 0, synlig: silhuettLinjer.visible } : null; },
      /** Toppvyn (ortografisk, norr uppåt) på eller av. */
      toppvy(pa) { return pa == null ? toppvy : satToppvy(pa); },
      /**
       * Ny volym ur en mall { typ: 'block'|'cylinder'|'prisma', b, d, diam, hojd, takform, taklutning, vrid }.
       * Utan punkt följer den pekaren tills man klickar; med punkt { x, y } (zonen) placeras den direkt.
       */
      nyVolym(mall, punkt) {
        if (!redigera) satRedigera(true);
        // mur, polygon och skiva ritas med punkter (0.17.5); med mall.pts skapas den direkt
        if (mall && mall.bas && PAL() && PAL().ritas(mall.bas) !== 'klick') {
          if (Array.isArray(mall.pts)) { startaRitning(mall.bas); ritning.pts = mall.pts.map(q => q.slice()); return klarRitning(); }
          startaRitning(mall.bas);
          return null;
        }
        avbrytOp();
        if (punkt) {
          const v = skapaFranMall(mall, punkt.x, punkt.y, 'ny'), g = golvFor(v, new Set());
          v.golv = g.golv; v.primitiv.pa = g.pa;
          placering = { mall }; placeraVolym(v);
          return kopia(v);
        }
        placering = { mall }; valdId = null; senasteSnapp = null; el.style.cursor = 'crosshair';
        ritaSkiss(); bygOverlagg(); meddelaSkiss('placerar');
        return null;
      },
      /** Avbryter en placering, tar bort markeringen eller går ur modelleringen; true om något avbröts (Esc). */
      avbryt(urModell = true) {
        // först ett mått som håller på att skrivas, sedan det aktiva handtaget (0.17.0)
        if (SM3 && SM3.oppen()) { SM3.stang(); return true; }
        if (ritning) { if (ritning.skriv) { ritning.skriv = ''; ritVisa(); } else if (ritning.pts.length) { ritning.pts.pop(); ritVisa(); } else avbrytRitning(); return true; }
        if (vridOp) { avbrytVrid(); return true; }
        if (malFlytt) { avbrytMalFlytt(); return true; }
        if (skriv) { skriv = ''; visaMattLapp(); return true; }
        if (aktivt) { aktivt = null; byggHandtag(); return true; }
        if (matning) { avslutaMat(); return true; }
        if (placering) { placering = null; taBortSpoke(); el.style.cursor = ''; meddelaSkiss('val'); return true; }
        if (redigera && valdId) { valdId = null; senasteSnapp = null; ritaSkiss(); bygOverlagg(); meddelaSkiss('val'); return true; }
        // utan något valt går Esc ur modelleringen i stället för att stänga vyn
        if (redigera && urModell) { satRedigera(false); return true; }
        return false;
      },
      /** Volymerna i skissen (kopior, i zonens koordinater). */
      volymer() { return volymer.map(kopia); },
      /** Den valda volymen (kopia) eller null; med id väljs den. */
      vald(id) {
        if (id !== undefined) { valdId = id && perId(id) ? id : null; senasteSnapp = null; ritaSkiss(); bygOverlagg(); meddelaSkiss('val'); }
        return valdId && perId(valdId) ? kopia(perId(valdId)) : null;
      },
      /** Ändrar den valda: { namn, hojd, takform, taklutning, b, d, diam, vrid, golv, golvAuto }. */
      andraVald: andraVald,
      taBortVald: taBortVald,
      kopieraVald: kopieraVald,
      /** Skissa i 3D (0.17.0): spegla en kopia, lås, förena (J), mät (M), klistra in och lägga till en färdig kropp. */
      speglaVald, lasVald, forenaVald, laggTill,
      /**
       * 0.17.5: Vrid i tre klick för den valda (eller id); med c, ref och mal ([x, y] i zonen) vrids den direkt
       * (för testerna). Ger true om vridningen startade eller gjordes.
       */
      vrid(id, c, ref, mal) {
        id = id || valdId;
        if (!c) return startaVrid(id, null);
        if (!perId(id) || V3.komponentLast(volymer, id)) return false;
        sparaHistorik();
        const st = ogonblick(id), g = (Math.atan2(mal[1] - c[1], mal[0] - c[0]) - Math.atan2(ref[1] - c[1], ref[0] - c[0])) / RAD;
        aterstallFran(st); st.forEach((s0, i) => V3.vrid(perId(i), g, c[0], c[1]));
        andring(); return true;
      },
      /** Pågår en vridning, ritning eller flytt (0.17.5)? */
      pagar() { return ritning ? 'ritar' : vridOp ? 'vrider' : malFlytt ? 'flyttar' : placering ? 'placerar' : null; },
      /** Smartmenyn (0.17.5, HF) för { typ: 'horn'|'sida'|'kropp', id, i, h } vid skärmpunkten (sx, sy) i vyn; ger menyns element. */
      smartmeny(kx, sx = 200, sy = 200) { if (kx) oppnaMeny3d(kx, sx, sy); return SM3 ? SM3.el : null; },
      /** Flyttar kroppen id så att punkten bas hamnar där texten säger (@dx;dy, längd<vinkel, E;N), som smartmenyn. */
      flyttaText(id, bas, text) { return flyttaText(id, bas, text); },
      /** Väljer kroppen id (för testerna). */
      valj(id) { if (!perId(id)) return false; valdId = id; senasteSnapp = null; ritaSkiss(); bygOverlagg(); meddelaSkiss('val'); return true; },
      /** Om handtagen fäster mot laserdatan (L); pa sätter. null utan laserdata. */
      laserSnapp(pa) { if (!dsm) return null; if (pa != null) snappLaser = !!pa; return snappLaser; },
      _test: {
        laserHojder(id) { const v = perId(id); return v && dsm ? laserHojder(v) : null; },
        valdKontur() { const l = skiss.children.find(o => o.isLineSegments && o.material === valdKonturMat), d = skiss.children.find(o => o.isLineSegments && o.material === valdDoldMat); return l ? { strackor: l.geometry.attributes.position.count / 2, djup: l.material.depthTest, dolda: d ? { djup: d.material.depthTest, opacitet: d.material.opacity } : null } : null; },
        spoke() { return { linjer: spokGrupp.children.length, punkter: spokPunkter.length }; },
      },
      mat(pa) { if (pa === undefined) return !!matning; if (pa && !matning) startaMat(); else if (!pa && matning) avslutaMat(); return !!matning; },
      /** Avståndet (m) från den senast snäppta sidan till det den snäppte mot. */
      avstand(m) { return m == null ? aktuelltAvstand() : avstand(m); },
      angra, gorOm,
      /** Flyttar volymen (och dess grupp) dx, dy meter som när man drar, med snäpp (för testerna). */
      dra(id, dx, dy, { snappa = true, tol = 0.5 } = {}) {
        if (!perId(id)) return null;
        sparaHistorik(); valdId = id;
        const sn = flyttaGrupp(ogonblick(id), id, dx, dy, { snappa, tol });
        andring();
        return sn ? { typ: sn.typ, mot: sn.mot } : null;
      },
      /** Vrider volymen (och dess grupp) grader kring dess mitt (för testerna). */
      vrida(id, grader) { if (!perId(id)) return; sparaHistorik(); vridGrupp(ogonblick(id), id, grader); andring(); },
      /** Länkar ihop eller löser upp två volymer (kedjeikonen). */
      lanka(a, b) { if (!perId(a) || !perId(b)) return null; sparaHistorik(); const l = V3.vaxlaLank(perId(a), perId(b)); andring(); return l; },
      /** Kedjeikonerna som syns: [{ a, b, lankad }]. */
      kedjor() { return [...overlagg.querySelectorAll('.vy3d-kedja')].map(k => ({ a: k.dataset.a, b: k.dataset.b, lankad: k.classList.contains('lankad') })); },
      /** Riktar kameran mot punkten (x, y) i zonen på avståndet avstand (för testerna och bilderna). */
      tittaPa(x, y, avstand) { mal.set(x - cx, (markZ(x, y) - zmin) * faktor, -(y - cy)); if (avstand > 0) avst = avstand; placera(); placeraTrad(); },
      /** Var en punkt i zonen (x, y, z i RH 2000) hamnar på skärmen (för testerna). */
      /** Markhöjden i punkten (RH 2000), för testerna (0.17.7). */
      markhojd(x, y) { return markZ(x, y); },
      skarmpunkt(x, y, z) { const b = el.getBoundingClientRect(), q = tillSkarm([x, y, z]); return { x: b.left + q.x, y: b.top + q.y, syns: q.syns }; },
      /** Anropas med { typ, volymer, vald, … } när skissen eller valet ändras. */
      lyssnaSkiss(fn) { skissLyssnare.push(fn); },
      /** Om skissen har ändrats sedan vyn öppnades. */
      skissAndrad() { return skissAndrad; },
      /** Kameran tillbaka till startläget (knappen Återställ vy). */
      aterstall() { aterstall(); },
      /** Kamerans läge, för testerna. */
      kameralage() { return { azimut, lutning, avst, mal: [mal.x, mal.y, mal.z], lage, position: kamera.position.toArray() }; },
      /** Flyttar vyn dx, dy pixlar som när man drar (för testerna). */
      panorera(dx, dy) { panorera(dx, dy); placera(); },
      /** Var en skärmpunkt träffar marken i zonens koordinater, eller null (för testerna). */
      traff(sx, sy) { const p = traffMark(sx, sy); return p && { x: p.x + cx, y: -p.z + cy }; },
      stang() {
        aktiv = false;
        if (document.pointerLockElement === el && document.exitPointerLock) document.exitPointerLock();
        window.removeEventListener('resize', storleksandring);
        if (iakttagare) iakttagare.disconnect();
        window.removeEventListener('keydown', tangentNed);
        window.removeEventListener('keyup', tangentUpp);
        window.removeEventListener('keydown', redigeraTangent);
        window.removeEventListener('blur', slappTangenter);
        document.removeEventListener('mousemove', musLas);
        document.removeEventListener('pointerlockchange', lasAndrat);
        // Grafikminnet släpps (0.16.3, C16): dolda hus och fasadnumren ligger utanför scenen, skuggkartan
        // släpps inte av renderer.dispose(), och kontexten lever annars tills webbläsaren städar.
        const slapp = o => o.traverse(q => { if (q.geometry) q.geometry.dispose(); if (q.material && q.material.dispose) { if (q.material.map) q.material.map.dispose(); q.material.dispose(); } });
        doldaHus.forEach(lista => lista.forEach(slapp)); doldaHus.clear();
        nummerCache.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); nummerCache.clear();
        if (sol.shadow && sol.shadow.map) sol.shadow.dispose();
        scen.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
        material().concat([djupMat, normalMat, leraMat]).forEach(m => { if (m) { if (m.map) m.map.dispose(); m.dispose(); } });
        renderer.dispose();
        renderer.forceContextLoss();
        yta.innerHTML = '';
      },
    };
  }
  /** version: ska vara samma som i version.js (test/version.test.js kontrollerar). */
  window.Vy3D = { visa, version: '0.17.10.1' };
}());
