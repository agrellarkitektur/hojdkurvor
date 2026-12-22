// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Appens egna moduler i Node: samma kod som i webbläsaren (js/ och vendor/ i repot),
 * så att proxyn läser GeoPackage, klipper och ritar om ortofotot exakt som appen.
 * Mappen pu/ läggs bredvid js/ och vendor/ på servern (se publicera-pu.yml).
 */
'use strict';
const path = require('path');
const ROT = path.join(__dirname, '..');

globalThis.proj4 = require(path.join(ROT, 'vendor/proj4.js'));
globalThis.Worker = globalThis.Worker || class {};        // webbläsarbygget av geotiff.js vill se Worker när det laddas
globalThis.GeoTIFF = require(path.join(ROT, 'vendor/geotiff.js'));
globalThis.Terrang = require(path.join(ROT, 'js/karna.js'));
globalThis.Kommunfil = require(path.join(ROT, 'js/kommunfil.js'));
const Marktacke = require(path.join(ROT, 'js/marktacke.js'));
const Ortofoto = require(path.join(ROT, 'js/ortofoto.js'));
globalThis.Terrang.registreraZoner();

module.exports = { Terrang: globalThis.Terrang, Kommunfil: globalThis.Kommunfil, Marktacke, Ortofoto };
