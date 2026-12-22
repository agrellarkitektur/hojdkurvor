// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Inställningar för den här installationen av Höjdkurvor.
 * Lämna ett värde tomt ('') eller null för att stänga av funktionen.
 */
window.TERRANG_KONFIG = {

  // Flygfoto från Esri World Imagery. Kräver en API-nyckel från ArcGIS
  // Location Platform, och Esris villkor för den nyckeln gäller.
  esriNyckel: '',

  // Reserv om webbläsaren inte får fråga Lantmäteriets öppna katalog (STAC)
  // direkt. stac.php skickar bara vidare frågor till den öppna katalogen,
  // aldrig inloggningsuppgifter. Kräver PHP på webbhotellet.
  stacProxy: 'stac.php',

  // Reserv för geodata från andra myndigheter (Naturvårdsverket, Riksantikvarie-
  // ämbetet, Myndigheten för civilt försvar) om webbläsaren inte får fråga dem
  // direkt. geodata.php släpper bara igenom de tjänsterna. Kräver PHP.
  geodataProxy: 'geodata.php',

  // Höjdkurvors bibliotek med användarskapade omgivningsbyggnader (0.17.7).
  // bibliotek.php läser och sparar modellerna; inställningarna i bibliotek-config.php
  // på servern. Lämna tomt för att bara använda standardhusen.
  bibliotek: 'bibliotek.php',

  // Adress till ritprogrammet cad-apa, för "Rita i cad-apa".
  // Skissen tas bara emot från samma ursprung som adressen.
  cadApaUrl: 'https://cad-apa.danaid.cloud/',

  // Knapparna som skickar platsen till cad-apa (Rita i cad-apa, Fortsätt rita i
  // cad-apa, Spara platsfil). Dolda tills cad-apa är i beta (0.16.6).
  visaCadApa: false,

  // Situationsplanen i Rita i plan (0.17.10): måtten till tomtgräns, entrépilarna, ledarna, koordinatlistan,
  // ritningshuvudet och PDF/DXF. Dold tills funktionen utvecklas vidare; koden och testerna finns kvar.
  visaSituationsplan: false,

  // Läget utan konto (0.17.10): allt från Lantmäteriet som appen använder genom
  // PU-proxyn hos UpCloud i Stockholm (pu/, Lantmäteriets beslut LM2026/189237). Används bara
  // när puOppen är satt eller webbläsaren har provnyckeln (?puprov=…). puOppen sätts först när
  // kontrollen JV är klar och ägaren har testat. Lämna puProxy tomt för en egen installation.
  puProxy: 'https://pu.hojdkurvor.se',
  puOppen: false,

  // ENDAST FÖR INTRANÄT eller annan miljö som bara betrodda användare når.
  // Fyller i inloggningen till Lantmäteriet åt alla som öppnar sidan.
  // Använd organisationens systemkonto, inte ett personligt konto.
  // Exempel: inloggning: { anv: 'kontoret', losen: 'hemligt' },
  inloggning: null,
};
