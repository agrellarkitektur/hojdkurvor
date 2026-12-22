# Projektfilen

Från 0.13.0. Ett projekt är det man har matat in och valt för en plats: utsnittet,
valen, skissens volymer, sektionerna, horisontens punkt och rättelserna av hus och
träd. Det sparas i webbläsaren medan man arbetar och kan sparas som en fil som
går att flytta till en annan dator, ge till en kollega eller öppna efter att appen
har flyttat till en ny adress. Koden finns i `js/projekt.js` (formatet,
omräkningarna, zip-filen och lagringen) och i blocket *Projektet* i `js/app.js`
(panelen). Testas i `test/projekt.test.js` och `test/projekt_test.py`.

## Tre lager

1. **Inmatning**: det användaren har gjort och som inte kan hämtas igen.
   Sparas alltid, både i webbläsaren och i filen.
2. **Val**: utsnitt, tillval, format, intervall, nollpunkt, vridning,
   analysernas och utskriftens inställningar. Sparas alltid.
3. **Hämtat underlag**: Lantmäteriets och andras data och allt som räknas fram ur
   dem. Sparas *inte*. Det hämtas igen när man väljer Skapa. Filen anger vilka
   produkter som användes och när (`underlag`).

Inmatningen hör till projektet, inte till en generering. Ändras utsnittet ligger
den kvar; det som hamnar helt utanför flaggas under *Projekt* i 01 Plats
(*1 volym och 1 sektion ligger utanför utsnittet. De finns kvar i projektet.*).

## Filen

`<projektnamn>.hojdkurvor` är en zip med:

- `projekt.json` – projektet, se nedan (UTF-8, indraget med ett blanksteg).
- `bilagor/` – filer som hör till projektet (eget bildunderlag, foton). Tom i
  0.13.0, men det som finns där följer med när filen sparas igen.

En ren `projekt.json` (eller en annan `.json` med samma innehåll) går också att
öppna, för felsökning och tester.

Inloggningen till Lantmäteriet finns aldrig i filen, och inget hämtat underlag:
ortofoto, byggnader och fastighetsindelning får inte bäddas in i en fil som kan
spridas förrän villkoren är kontrollerade. Rättelserna innehåller bara
Lantmäteriets objektidentitet (hus) eller läget (träd) och användarens egna värden.

## projekt.json

```jsonc
{
  "format": "hojdkurvor-projekt",
  "version": 2,                         // formatets version, se Versioner
  "app": "0.13.0",                      // appen som sparade
  "skapad": "2026-11-18T08:00:00.000Z",
  "sparad": "2026-11-18T09:12:00.000Z", // när filen sparades (null i webbläsaren)

  "projekt": { "id": "uuid", "namn": "Staren 2", "kommun": "Kinda",
               "fastighet": "", "uppdrag": "", "anteckning": "",
               "ritadAv": "", "ritningsnummer": "",   // ritningshuvudet (0.16.0)
               "ramCentrum": null },                   // flyttad ram (0.16.4)

  "plats": {
    "crs": "EPSG:3006",                 // geometrin i inmatning och horisontpunkt
    "zon": 3009,                        // arbetszonen (EPSG)
    "zonManuell": false,                // zonen vald för hand, inte kommunens förslag
    "utsnitt": { "xmin": 0, "ymin": 0, "xmax": 0, "ymax": 0 },   // i zonen
    "mitt": null,                       // Punkt och radie: [x, y] i zonen, eller null
    "radie": 50,
    "nollpunkt": { "typ": "auto" },     // eller { "typ": "egen", "x", "y", "z" } i zonen och RH 2000
    "vridning": { "typ": "ingen", "grader": 0 },   // ingen | sann | egen (grader medurs)
    "horisontpunkt": null,              // [x, y] i SWEREF 99 TM, eller null = utsnittets mitt
    "fastighetspunkt": null,            // [x, y] i SWEREF 99 TM från Hämta från kartan (0.17.10), eller null
    "last": false                       // området är låst (0.14.3); saknas = false
  },

  "val": {
    "tillval": ["laser", "byggnader"], "kapitel": ["sol"], "format": ["dxf", "xyz"],
    "intervall": "0.5", "mesh": "2", "hojdpunktSteg": "10", "utjamning": 1, "ritprogram": "archicad",
    "analys": { "skuggdatum": [], "skuggtider": "9, 12, 15", "ogonhojd": "1,6", "horisontTom": false,
                "fasadsolPeriod": "sommar", "fasadsolTid": "kontor" },   // sol på fasaderna (0.15.0): sommar | april | september, kontor | dygn
    "utskrift": { "pr-format": "a3", "…": "…" },
    "dolda3d": []                       // lager som är dolda i 3D-vyn
  },

  "inmatning": {
    "forslag": [ { "id": "uuid", "namn": "Basfall", "aktivt": true } ],
    "volymer": [ { "id": "uuid", "forslag": "uuid", "namn": "Hus A", "fotavtryck": [[x, y], …],
                   "golv": 112.5, "takfot": 6, "takform": "sadel", "taklutning": 27,
                   "nockriktning": null, "primitiv": { … },
                   "status": "ny", "huvudbyggnad": false, "kalla": null, "entre": { "sida": 0, "t": 0.5 },
                   "matt": { "<enhet>|y|90|0": { "dold": true } },   // valfritt (0.16.0); från 0.16.6 också gh|, ys|, et| och nr| (se js/situationsplan.js)
                   "slag": "huvud", "takutdrag": [0, 1.2] } ],       // valfria (0.16.1)
    "sektioner": [ { "id": "uuid", "namn": "A", "a": [x, y], "b": [x, y], "vand": false, "djup": 30 } ],
    "rattelser": { "tak": { "objektidentitet": { … } }, "trad": { "x,y": { … } }, "hus": { "objektidentitet": { … } } },
    "punkter": [], "overlagringar": [], "anteckningar": [], "vyer": [],
    "ledare": [ { "id": "uuid", "text": "Plank 1,8 m", "pts": [[x, y], [x, y]] } ]   // 0.16.1
  },

  "underlag": {
    "senastSkapat": "2026-11-18T08:30:00.000Z",
    "kallor": [ { "produkt": "Markhöjdmodell Nedladdning", "hamtad": "2026-11-18" } ]
  },

  "historik": [ { "tid": "…", "handelse": "Utsnittet ändrat" } ]
}
```

### Koordinater

- **SWEREF 99 TM** (`crs`) för all geometri i `inmatning` och för `horisontpunkt`.
  Appen räknar om till arbetszonen när projektet öppnas (`Projekt.flyttaVolym`,
  `Projekt.flyttaTradval`). En volym flyttas med fotavtryck, primitivens mitt,
  vridning (`primitiv.vrid`) och nockriktning; vinkeln mellan systemen räknas i
  volymens mitt. Det rättar också ett fel från 0.10.0: vid byte av zon följde
  bara fotavtrycket med, inte primitiven.
- **Arbetszonen** (`zon`) för `utsnitt`, `mitt` och `nollpunkt`. De är
  definierade i zonen (utsnittet är en rektangel med kanter på jämna 10 m där),
  så en omräkning skulle förstöra dem.
- Koordinater i filen avrundas till millimeter, vinklar till miljondels grad, så
  att en fil som öppnas och sparas igen blir likadan.
- Höjder i **RH 2000**. `golv: null` betyder att volymen står på marken (NaN i
  appen).
- Trädens rättelser har läget i dm som nyckel (`"539812.4,6427705.1"`), som i
  `terrang-tradval` men i SWEREF 99 TM. Ett träd känns igen inom 0,6 m.

### Fält i detalj

- `volymer[]`: samma fält som skissen (se `js/volym3d.js` och
  `docs/UTBYTE-CAD-APA.md`), plus `forslag`. Volymer från cad-apa behåller sitt
  `id`. Från 0.14.0 är de byggnadskroppar (`js/kropp.js`) med fyra fält till,
  som alla kan saknas (äldre filer läses som förut, så `version` är oförändrad):
  `status` (`ny` | `tillbyggnad` | `befintlig` | `rivs`, saknas = `ny`),
  `huvudbyggnad` (kryss i plan), `kalla` (Lantmäteriets objektidentitet när
  kroppen är tagen ur ett befintligt hus; huset ersätts då av kroppen) och
  `entre` (sedan 0.16.8 en lista `[{ sida, t, namn, l, b, d }]` eller `null`: sidan i fotavtrycket och läget längs den, 0–1, entréns namn och pilens längd, bredd och avstånd från fasaden i mm på papperet när de inte är standard; ett objekt `{ sida, t }` från en äldre version läses som en lista med en entré).
  `golv` är färdigt golv (FG). Fälten följer inte med till cad-apa (utbytet är
  oförändrat), men behålls för kroppar med samma `id` när skissen kommer tillbaka.
  Från 0.16.0 finns också `matt` (valfritt): dolda och flyttade mått i
  situationsplanen, `{ "<enhet>|<mått>": { "dold": true } | { "off": meter } }`.
  Enheten är kropparnas id i bokstavsordning med `+` (kroppar med samma status
  som går in i varandra är en byggnad); måttet `g0`–`g2` (till tomtgräns),
  `y|<normalens riktning i hela grader>|<ordning>` (yttermått) eller
  `r|<den andra enheten>|<ordning>` (mellan byggnader). Fältet ligger på enhetens
  första kropp och följer inte med till cad-apa (behålls som de andra).
  Från 0.16.1 finns `slag` (valfritt): hur kroppen redovisas i plan, `huvud`
  (kryss), `komplement` (nocklinje mellan gavlarna) eller `skarmtak` (en
  diagonal, och tak på stolpar i 3D); `huvudbyggnad` sätts efter det, så att äldre
  versioner och cad-apa ser krysset. Och `takutdrag` (valfritt): `[bak, fram]` i
  meter, hur långt taket dras ut längs nocken i 3D (bak = mot nockriktningens
  början), för takanslutningar. Det ändrar inte fotavtrycket. Ny nockriktning tar
  bort det. Båda behålls när skissen kommer tillbaka från cad-apa.
- **Kropparna i Skissa i 3D** (från 0.16.5, version 2; appen skapar dem från 0.17.0). Parametrarna ligger
  i `primitiv`, och allt lokalt i den räknas kring mitten (`x`, `y` i zonen, i filen SWEREF 99 TM) i
  kroppens eget system: `u` längs `vrid` (grader moturs från öster), `v` 90° moturs från `u` (norrut vid
  vridning 0). Lokala punkter, ändar och gård följer därför med oförändrade när volymen flyttas mellan
  zoner; bara mitten och `vrid` räknas om (`flyttaVolym`).
  - `typ`: `block`, `cylinder` (N-hörn med `n` 3–32, 0 = rund), `polygon` (fritt fotavtryck, dagens
    takformer platt, pulpet, sadel och valm i `takform`), `yta` (polygon med tjocklek och höjd över mark,
    till exempel skärmtak), `mur` (polylinje) och `sfar`. Dagens `prisma` läses som ett block med sadel,
    valm eller pulpet (`Kroppgeo.tillProto`).
  - `b`, `d`: bredd längs `u` och djup längs `v`; diametern för cylinder och sfär (`diam` i äldre filer).
  - `tak`: `platt`, `pulpet`, `sadel`, `mansard`, `pyramid`, `valv` (block), `kon`, `kupol` (cylinder),
    `pulpet` (yta). `th` = takhöjd i meter över takfoten; lutningen räknas fram. Pulpettaket är högt
    på norrsidan (`+v`). `mansard: { nedreLutning, nedreBredd }`.
  - `gavlar: [ände −u, ände +u]`, var och en `{ form: gavel | tak | egen, lutning, start, gering }`:
    `tak` = som takfallen (valm), `egen` = `lutning` grader, `start` = var lutningen börjar som andel av
    takhöjden (halvvalm), `gering` i grader: änden står `tan(gering) · v` längre ut, så positiv gering
    ger en längre norrsida.
  - `gard: { husdjup, gavlar: { "su,sv": { x, z } } }`: innergård med ett husdjup. Nyckeln är hörnets
    tecken i `u` och `v` (`"1,1"` = hörnet vid `+u`, `+v`); `x: true` låter längan längs `u` gå igenom
    med gavel, `z: true` längan längs `v`, ingen = gerat hörn.
  - `pts`: lokala punkter `[u, v]` för polygon, yta och mur. `tjocklek` och `topp` (`mark` | `rak`) för
    mur, och `sluten: true` (0.17.5.1) för en mur som går runt utan ändar; `lutningsriktning` (grader från
    `u`) för ytans pulpettak.
  - Utanför primitiven: `golv` (RH 2000; för ytan höjden över mark inräknad), `takfot` (vägghöjd, ytans
    tjocklek, murens höjd), `sockel` (meter under golvet, `null` = till lägsta marken under kroppen
    minus 0,5 m), `vaningar` (`null` = uppskattat), `roll` (`projekt` | `omgivning`), `grupp` (förenade
    kroppar), `last` (låst placering: går inte att flytta, vrida, ändra eller ta bort) och `lastForm`
    (0.16.6, låst form: storleken ligger fast, ett hörn flyttar hela kroppen). Båda saknas = false.
    `ogon: true` (0.17.10): kroppen kom ur *Ersätt* efter ögonmått.
    `slag: 'pelare'` (0.17.5) är en pelare; `rad` (0.17.5.1) pelarraden den hör till: `{ id, i, j, nx, ny, ax,
    ay, dolda: ["i,j", …] }` med kolumn `i` och rad `j`, antalet kolumner och rader, c/c i meter längs `u` och
    `v`, och de dolda platserna (som inte finns som kroppar). Raden hålls ihop med `lankar`.
  - `fotavtryck`, `takform`, `taklutning` och `nockriktning` skrivs fortfarande, härledda ur
    parametrarna (`Volym3D.uppdatera`), så att analyserna, situationsplanen och cad-apa läser kroppen
    som förut. Det som inte går att säga med dem (halvvalm, mansard, valv, gård, mur …) räknas ur
    meshen (`Volym3D.nyForm`, `Kroppgeo.harledd`). Saknas fotavtrycket i filen räknas det ur
    parametrarna. Tal och val kontrolleras när filen läses (`Projekt.rensaPrimitiv`).
- `ledare[]` (0.16.1): situationsplanens ledare med fritext, `pts` = [pilen,
  textens punkt] i SWEREF 99 TM. Högst 200 tecken. `version` är oförändrad; äldre
  filer får en tom lista.
- `projekt.fastighet`, `uppdrag`, `ritadAv`, `ritningsnummer`: ritningshuvudet i
  situationsplanen (0.16.0; `ritadAv` och `ritningsnummer` är nya, `version` är
  oförändrad). Fylls i under *Situationsplan* i planvyn.
- `projekt.ramCentrum` (0.16.4, valfri): situationsplanens ram när den är flyttad i
  planvyn, som [E, N] i SWEREF 99 TM; `null` eller saknas = ramen ligger kring
  byggnaderna. `version` är oförändrad.
- `sektioner[]`: `a` → `b` är linjen, `vand` vänder blickriktningen. `djup` (0.17.3, valfritt) är siktdjupet i meter, 0–300; saknas det gäller 30 m.
- `rattelser`: egna takformer (`terrang-takval`), dolda och rättade träd
  (`terrang-tradval`) och dolda hus (`terrang-husval`) som rör projektet: hus som
  fanns i utsnittet senast underlaget skapades, och träd inom utsnittet + 20 m.
  När projektet öppnas förs de in bland webbläsarens egna rättelser, som gäller
  alla projekt. Från 0.16.1 kan ett trädval ha `ny: true`: ett eget träd som
  lagts till i planvyn (läget är nyckeln, med `hojd`, `krona` och `art`).
- `forslag`, `punkter`, `overlagringar`, `anteckningar`, `vyer`: förberedda för
  förslag, egna berg- och jorddjupspunkter, eget bildunderlag, anteckningar och
  sparade 3D-vyer. 0.13.0 skriver bara Basfall och tomma listor, men bevarar det
  en nyare version har skrivit.
- `historik`: högst 200 händelser. Samma händelse inom tio minuter skriver bara
  om tiden.

## Regler

- **Fasta id** (uuid) på projektet, förslagen, volymerna och sektionerna.
  `projekt.id` är också platspaketets `projekt.id` till cad-apa. En skiss från
  cad-apa med ett annat projekt-id öppnar det projektet, eller ett nytt med det id:t.
- **Okända fält bevaras** (`Projekt.bevara`): fält som appen inte känner till
  ligger kvar när filen sparas igen, också i poster i listor (samma `id`). Undantag:
  rättelserna, källorna och historiken, som appen äger helt, så att det som tagits
  bort inte kommer tillbaka.
- **Innehållet** (`Projekt.innehall`) är `projekt`, `plats`, `val` och
  `inmatning` med sorterade nycklar. Tider, appversion, underlag och historik
  räknas inte. Det avgör om något är ändrat sedan filen sparades och om en fil
  och webbläsaren är oense.

## Versioner

`version` är formatets version. Ändras formatet så att en äldre app inte kan läsa
det: höj `Projekt.VERSION` och lägg till `Projekt.MIGRERA[n]`, som gör en fil i
version n till n + 1. `Projekt.las` kör dem i tur och ordning. En fil från en nyare
version ger *Filen är sparad i en nyare version av Höjdkurvor – ladda om sidan.*
Nya fält som en äldre app kan strunta i kräver ingen ny version.

- **Version 2** (0.16.5): fälten för Skissa i 3D (se *Kropparna i Skissa i 3D*). Inget i en fil i
  version 1 ändras (`MIGRERA[1]` höjer bara numret), men 0.16.4 och äldre säger att en fil i version 2
  är nyare i stället för att platta till de nya kropparna när de sparar.

## I webbläsaren

- IndexedDB-databasen `terrangunderlag`, version 3 (version 1 hade bara
  kommunfilerna, version 2 lade till `projekt` och version 3, i 0.13.6, `resultat` med det
  senaste underlaget per projekt). Objektlagringen `projekt` har `projekt.id` som nyckel. En post:
  `{ id, namn, kommun, andrad, sparadFil, filInnehall, forhand, antal, storlek,
  data, bilagor }`, där `data` är projektet i samma form som `projekt.json`,
  `forhand` en liten SVG till listan och `filInnehall` innehållet när filen
  sparades eller öppnades senast.
- **Autospar** en halv sekund efter den senaste ändringen, och när fliken döljs.
  Ett tomt projekt (inget utsnitt och ingen inmatning) sparas inte.
- sessionStorage `terrang-projekt-aktivt` håller reda på vilket projekt fliken har
  öppet, så att det öppnas igen efter omladdning. En ny flik börjar med ett nytt,
  tomt projekt; de sparade finns under *Senaste projekt*.
- `navigator.storage.persist()` begärs första gången ett projekt sparas.
- **Flera flikar**: `BroadcastChannel('hojdkurvor-projekt')`. Ändras samma projekt
  i en annan flik visar den här fliken *Läs in igen* och *Behåll den här
  fliken*, och sparar inget förrän man har valt.
- **Flytt från 0.12**: volymer, sektioner, horisontens punkt och projekt-id i
  sessionStorage, och första gången också det senaste utsnittet
  (`terrang-utsnitt` i localStorage), blir ett projekt. Nycklarna i
  sessionStorage tas bort; `terrang-utsnitt` ligger kvar för sidan Beställ.
  localStorage `terrang-projekt-flyttat` hindrar att utsnittet flyttas igen.

## Öppna och spara

- *Spara projektfil* (01 Plats) sparar `<namn>.hojdkurvor`. En prick på knappen
  betyder att projektet är ändrat sedan filen sparades.
- *Öppna projektfil*, eller dra filen till kartan. Finns samma projekt redan i
  webbläsaren med annat innehåll frågar appen: *Öppna filens version*, *Behåll
  webbläsarens* eller *Öppna filen som kopia* (nytt id, namnet med *(kopia)*).
- Projektfilen läggs alltid i nedladdningszippens rot, så att mappen räcker för
  att öppna projektet och skapa underlaget igen.
- En projektfil som väljs under 04 Skiss (Importera fil) öppnas som projekt.

## Inte med (än)

Förslag och sparade vyer (etapp 3), bilagor med överlagringar och anteckningar
(etapp 4), egna punkter (geologin) och jämförelse när underlaget skapas igen. Se
planen `plan-projektfil.md` i claude.ai-projektet och `docs/SYNPUNKTER.md`.
Projekten sparas aldrig på servern.
