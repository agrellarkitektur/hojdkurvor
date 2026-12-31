# Överlämning

Läget när en session slutar, så att nästa kan ta vid. Skrivs om vid varje
överlämning; historiken finns i git. Senast: 31 december 2026, **0.17.12 på `main`** (vägar ur NVDB byggt men av, spärrlistan i
PU-proxyn, läget utan konto fortfarande stängt).

## Läget

- **0.17.12, 31 december**, efter ägarens klartecken samma dag (gränslinjerna runt en spärrad fastighet är kvar; NVDB genom
  Datautbytesportalens API och inte Lastkajen; push till `main` godkänd). De nya `pu-drift`-kommandona är inte inlagda på servern än.
  - **NVDB**: `nvdb.php` på One.com-servern håller nyckeln (`nvdb-config.php`), frågar sju tabeller (`TABELLER`) och sparar svaren i
    30 dagar i systemets tillfälliga mapp (inte `/srv/apps/data`, som säkerhetskopieras). Ett svar där en valfri tabell saknas får
    status 203, så att `Hamtminne` inte sparar det. `js/nvdb.js` (`linjer`) delar väglänkarna där en egenskap ändras
    (`Element_Id`, `Start_Measure`–`End_Measure`, 0–1). `Vagar.hamta({ nvdb })`: `anslut` (ändar som nästan möts), `slaIhop`
    (OSM-vägar som redan finns i NVDB bort), `kallor` och `varning` i resultatet, `kallrad`/`kallnamn` till alla källtexter.
  - **Av för alla** (`nvdbPa: false`); `?nvdb=prov` slår på det i en webbläsare. Testkrok: `TERRANG_NVDB`, `TERRANG_OSM_VANTA`.
  - **Fältnamnen** kommer ur dokumentationen till QGIS-tillägget nvdb-downloader (bara uppgifterna, ingen kod: GPL-2.0-or-later) och
    är **inte prövade mot ett riktigt svar**. `falt` i svaret från `nvdb.php` visar vilka fält Trafikverket skickar; börja där om
    något saknas. `Vägslag` ligger i namnrymden `Vägdata.AGGREGAT_O`, övriga i `Vägdata.NVDB_DK_O`, alla schemaversion 1.2.
    API:t går att nå från testmiljön, men kräver nyckel.
  - **Licensen**: Trafikverkets sida länkar Datautbytesportalens licens till CC0 (ägaren kontrollerade 31 december).
  - **Spärrlistan**: `pu/sparrlista.js`, `pu/kolla-sparr.js`, `sparradeYtor`/`paSparrad`/`maskera` i `pu/urval.js`, `undantag: true` i
    svaren, `Pu.UNDANTAG` i märkningen. Kommandona i `drift/pu/pu-drift.sh` (apps, grenen `pu-proxy`).
  - **Inte provat:** NVDB med riktiga data, spärrlistan på servern, iPhone.

- **0.17.11, 23 december (förmiddag)**, ägarens beställning samma dag:
  - **Situationsplanen som en delmängd av leveransen**: `visaSituationsplan: true`. Planvyn har kvar måtten till tomtgräns, entréerna,
    ledarna, koordinatlistan och ramen, men inte panelen *Situationsplan* med PDF och DXF. Steget `skapaSitplan` i `SKAPA_STEG` (efter
    `skapaVagar`) gör PDF och DXF (lokal och SWEREF) i `situationsplan/` när `planByggnader` ger minst en kropp. `sitplanData(s, volymer,
    markning)` samlar allt ur ett underlag; `planUnderlag(s)` är gemensam med `oppnaPlanvy`. Valen under 04 Skiss (`#g-situationsplan`):
    `terrang-situationsplan` i localStorage har fått `med`; ritningshuvudets fält ligger i projektet som förut. `Planvy.VISA` är
    förvalen för Visa. Planen är undantagen ur den samlade DXF:en.
  - **Texterna**: *Villkor för kartdata* och *Personuppgifter* på Om-sidan. `data-pu` visas när läget är öppet, `data-utan-pu` göms då, och
    `details[data-pu-tillval]` (inloggningen) fälls ihop (`Pu.visaTexter`, också på kartsidan). Intresseavvägning, registerförteckning,
    rutiner och lanseringstexter: `texter-oppnandet.md` i claude.ai-projektet.
  - **Vägkällorna utredda**: `utredning-vagkallor.md` i claude.ai-projektet. NVDB genom Trafikverkets öppna API (CORS öppet, nyckel krävs)
    föreslås som huvudkälla med OSM som komplement. Inget byggt; ägaren skapar kontot och nyckeln först.
  - **Servern**: ägaren har kört `pu-drift buffert 0`.
  - **Inte provat:** iPhone, DXF:erna i Archicad, den riktiga proxyn.

- **0.17.10.1, 23 december**, efter ägarens första prov av läget utan konto (det mesta fungerade):
  - **Vägarna**: Overpass svarade 200 med en XML-felsida. `Vagar.hamta` är omgjord (`lasSvar`, `fragaOverpass`): felsidor och
    `remark: runtime error` räknas som tillfälliga fel, och reservservern frågas parallellt efter 12 s. Samma felsidor går nu
    vidare till reserven i `Geodata.overpass`. Reserven heter `overpass.private.coffee` (f.d. kumi.systems).
  - **Fastighetsgränserna i hela utsnittet** (LM2026/195389): standard 0 för `PU_FASTIGHET_BUFFERT`, märkningen *för det egna
    ritarbetet*, texterna. **Ägaren kör `pu-drift buffert 0` på servern**; `pu.env` där säger 100 tills dess. Appen klarar båda.
  - **Inte provat:** riktiga Overpass-svar (att private.coffee tillåter CORS från hojdkurvor.se), och 4 km² i tät stad genom proxyn.
  - **Att tänka på:** overpass-api.de avråder från användning på webbplatser (OSM-wikin, december 2026). På sikt behövs en egen
    källa för vägarna. CSP:n i `drift/apps.caddy` är bara rapporterande, men saknar reservservern och pu.hojdkurvor.se.

- **0.17.10, 22 december (förmiddag), sammanslagen med `main`.** Punkt 3 och 5 i förra överlämningen och ägarens besked 13–15
  (`docs/SYNPUNKTER.md`):
  - **Situationsplanen dold**: `visaSituationsplan: false` i `config.js`. `SITPLAN` i `app.js` blir `redovisning` till planvyn, där
    `RED` styr verktygen (`VT`, `BARA_REDOVISNING`), valen under Visa, smartmenyerna, tecknen och panelen. Användarens sparade
    val skrivs tillbaka oförändrade (`visaUndan`). I 3D-vyn är avståndet till fastighetsgränsen dolt (`vald-snapp`). Testkroken
    `TERRANG_SITUATIONSPLAN` slår på allt; alla äldre gränssnittstester sätter den. Avsnitten om situationsplanen är borttagna ur
    `instruktioner.html`; de finns i git före den här versionen (commit 421cedb) när funktionen ska visas igen.
  - **Omgivningen utan snäpp mot gränserna** (`utanLm` i `planvy.js` och `vy3d.js`), också för Rotera i planvyn, som missades i
    förra rundan. Dela jämför också med fastigheternas hörn.
  - **L-hus som två block**: `Kropp.ogonmatt` ger `vinkel`, `Kropp.vinkelDelar` de två blocken och `vinkelKroppar` i `app.js` taken.
    Delen med högst nock går igenom. `vy3d.laggTill` tar en lista och sätter ihop kropparna. T- och U-hus är fortfarande en
    polygon med förenklat tak. Obs: `b.tak` går inte att räkna upp och följer inte med i `Object.assign`.
  - **Vinkelrännan** (`takmoten` i `volym3d.js`, del av `skarningar`): nivålinjen där två tak är lika höga.
  - **Märkningen** läses nu också i *Skriv ut i skala* och 3D-bilderna (`pu_test.py`); textfilen till *Bild för AI* fick den.
  - **Texterna om läget utan konto** (`data-pu` på instruktions- och Om-sidan) visas av `Pu.visaTexter` bara när läget är öppet.
  - Prövat: alla enhetstester och alla gränssnittstester i `CLAUDE.md` i temat ritning, `ersatt_01710`, `dold_situationsplan` och
    `pu_test` i alla tre teman. **Inte provat:** den riktiga proxyn med riktiga data, iPhone.

- **0.17.10, 22 december** (samma gren): **laserdata och marktäcke utan konto** (besked 11), **stompunkterna borta** och
  **besked 2** (punkt 12 i `docs/SYNPUNKTER.md`).
  - *Laserdata:* `/v1/laser/<sökväg>.copc.laz` (`oppenRuta` i `pu/server.js`, gemensam med höjddatan; `raknaOppna` i
    `sparrar.js`; `PU_LASER_PER_MINUT`, `PU_LASER_BYTE_PER_DYGN`), `Pu.laserUrl`, `Laser.lasRutvis` med `urlFor` och
    huvuden i stället för Basic. Vid 429 väntar läsningen och försöker igen (högst fyra gånger). Då kommer träd, ytmodell,
    byggnadshöjder, skuggstudie, sol på fasaderna, horisonten med träd och hus, och byggnadernas IFC med utan konto.
  - *Marktäcke:* `/v1/marktacke` klipper ut utsnittet på servern (`Marktacke.franObjekt`, samma kod som i appen) i
    stället för att skicka hela kommunfilen, som planen sa: besökaren slipper hämta en stor fil. Kommunfilen cachas och
    gallras som de andra. GeoPackagen packas nu upp direkt till disken (`nodeStream`), så att stora kommuner får plats i
    serverns minne. Gränsen för nya kommunfiler per IP och dygn är höjd från 6 till 9 (tre produkter).
  - *Loggen* skriver inte ut rutornas namn (de är koordinater).
  - *Stompunkterna:* `js/stompunkt.js`, tillvalet, lagret, utskriften och utbytets fält är borta. Archicad-skriptet läser
    fortfarande fältet i äldre paket.
  - *Ersätt:* `Kropp.ogonmatt` (sidor och läge i halva meter, vinkeln i hela grader; block, cylinder eller polygon med räta
    hörn), i alla lägen. Omgivningen fäster inte mot Lantmäteriets hus (`utanHus` i `planvy.js` och `vy3d.js`) men mot
    gränserna. Dela stoppar kroppar på husens hörn (`Kropp.foljerHus`).
  - *Märkningen (JI)* saknades i filer som nu blir till utan konto, och i situationsplanens DXF: tillagd i byggnadernas och
    den samlade IFC:n, skuggstudien, sol på fasaderna, sektionernas DXF, situationsplanens DXF och `plats.json`.
  - Serverns nginx har fått gränsen `pulaser` i `drift/pu/pu-drift.sh` (grenen `pu-proxy` i apps). **Ägaren måste lägga
    in det nya skriptet och köra `pu-drift uppdatera`**; till dess gäller den allmänna gränsen (30 per minut), och
    laserdatan hinner inte fram.
  - **Inte provat:** den riktiga servern, riktiga laserrutor genom
    proxyn (antalet förfrågningar för 4 km²), om systemkontot har Laserdata skog och Marktäcke, iPhone.
  - Prövat 22 december: alla enhetstester (utökade `pu`, `laser`, `kropp`, `pu/test/pu.test.js`), `pu_test.py` (nu med
    allt på utan konto) och nya `ersatt_01710_test.py` i alla tre teman, och alla andra gränssnittstester i `CLAUDE.md` i
    temat ritning. Situationsplanen, sektionen, skuggstudien och lutningen utan konto är renderade och granskade.

- **0.17.10 på grenen `v0.17.10`** (21 december, ägarens klartecken samma dag), inte på `main` och inte publicerad.
  Versionsnumret är inte höjt än (`js/version.js` är 0.17.9.1). Byggt:
  - **PU-proxyn** `pu/` (Node 22.13+, `node:sqlite`, beroendena clipper-lib och jpeg-js i `pu/package.json`):
    `server.js` (adresserna), `urval.js` (fastighet + 100 m med Clipper, attributen bort, 4 km²), `cache.js`
    (kommunfilerna på disken, HEAD högst en gång i timmen, gallring 30 dagar och tak 12 GB), `sparrar.js`
    (Origin, User-Agent, Sec-Fetch, gränser per IP, stängd utan provnyckel), `gallra.js` (jobbet),
    `installningar.js` (miljön). `js/kommunfil.js` har fått `lasDatabas` så att proxyn läser GeoPackagen från
    disken. Publiceras av `.github/workflows/publicera-pu.yml` (testar vid varje push som rör `pu/`, laddar upp vid
    `main` eller för hand); `pu/` är undantagen i de andra arbetsflödena. Värdnycklarna i `.github/known_hosts_pu`.
  - **Serverns uppsättning** i agrellarkitektur/apps, grenen `pu-proxy`: `drift/pu/pu-drift.sh` (installera,
    hemligheter, nyckel, status, oppna/stang, buffert, gallra), `drift/pu/known_hosts`, `drift/pu/README.md`.
    Körd på servern 22 december (se *Nästa session*, punkt 4).
  - **Läget utan konto** i appen (`js/pu.js`, `config.js` `puProxy`/`puOppen`): Skapa utan inloggning när
    provnyckeln finns i webbläsaren (`?puprov=…`) eller `puOppen` är satt. Höjddata genom proxyn
    (`Terrang.huvud`, `opts.urlFor`), fastighetsgränser för den valda fastigheten (+ 100 m; punkten ur *Hämta från
    kartan* sparas som `plats.fastighetspunkt`), byggnader utan attribut (nyckeln `g:x:y` ur geometrin), ortofoto som
    JPEG från proxyn. Märkningen (JI) i info-filen, DXF (lagret KALLA), JPG (kommentar), PNG (iTXt) och
    PDF:ernas källrad; upplysningen (JJ) ovanför *Ladda ner* och före 3D-bilderna. Ingen byggnads-CSV utan konto.
  - **I alla lägen:** listan över fastigheterna i utsnittet är borta ur info-filen (besked 3), och bibliotekets
    kontrollsumma är borta (besked 1; `bibliotek.php` rensar gamla summor och kör VACUUM).
  - Ägarens besked under bygget (8–10 i `docs/SYNPUNKTER.md`): höjddata via proxyn, objekttypen bort, gränstyp och
    lägesosäkerhet kvar.
  - **Kontrollen JV:** `docs/PU-KONTROLL.md` (krav, fil och rad, status). Prövat: `pu/test/pu.test.js`,
    `test/pu.test.js`, `test/pu_test.py` (alla tre teman), alla enhetstester, `ui_test.py`, `fastighetsnamn_test.py`,
    `behorighet_test.py`, `bibliotek_0177_test.py` (nu matchning på överlapp), `projekt_test.py`.
  - **Inte gjort:** CHANGELOG, Om-sidan, instruktionerna om läget utan konto och versionen (punkt 5 under *Nästa session*).

- **21 december: publik visning beviljad** (dokumentationsrundan, commit 8e94cfb). Lantmäteriet beviljade publik visning av
  Fastighetsindelning, Byggnad och Ortofoto för besökare utan eget konto, med organisationens systemkonto och UpCloud
  Oy i Stockholm som lagring (beslut LM2026/189237). Det blir en egen version, **0.17.10 (PU-proxyn)**, före 0.18.0.
  Kraven ur blanketterna är JE–JV under *0.17.10* i `docs/SYNPUNKTER.md`; reglerna och var delarna ska ligga står i
  avsnittet *Publik visning (0.17.10)* nedan. Samma runda förde in ägarens prov 8 december (JB godkänd, JC delvis,
  JD i inkorgen, *Reload scripts* i `archicad/README.md`) och de punkter som återstod av P1 och P3 i granskningen 10
  december (`granskning-2026-12-10.md` i claude.ai-projektet). **Inget PU-data visas utan konto förrän JV är klar.**
- **0.17.9.1** 15 december (på `main`): rättelse efter en användares felrapport (via e-post, 15 december): ett eget
  konto hos Lantmäteriet *utan behörigheter* gav *Kunde inte nå Lantmäteriets server. Kontrollera nätverket*, fast
  konsolen visade 403. Orsaken: Lantmäteriets 403 saknar CORS-huvuden (401 har dem, kontrollerat med curl 15
  december), så `fetch` kastar. Nu frågar `Terrang.felVidHamtning` servern en gång till i läget `no-cors`
  (`serverSvarar`, sparat per ursprung i 30 s): svarar den blir det ett `InloggningsFel` med produktens namn, annars
  nätverksfelet som förut. Inlagt i `karna.js` (höjddatan, med skilda texter för 401 och 403), `laser.js`,
  `ortofoto.js`, `stompunkt.js`, `topowebb.js` och `kommunfil.js` (byggnader, fastigheter, marktäcke). I
  Skapa-slingan blir ett `InloggningsFel` i ett steg utanför `SKAPA_AVBRYTER` en varning i stället för att stoppa
  körningen. Prov: `behorighet.test.js` och `behorighet_test.py` (Playwright svarar 403 utan CORS-huvuden), alla tre
  teman; `ui_test.py`, `skapalogg_test.py`, `rattelser_test.py`, `las_test.py` och alla enhetstester körda.
  **Inte provat**: ett riktigt konto utan behörighet (att 403 verkligen saknar CORS-huvuden är slutsatsen ur
  rapporten, inte uppmätt), och företagsnät med en egen spärr (kan då tolkas som nekat i stället för nätverket).
- **0.17.9** 8 december (på `main`): **proxybytet** som eget skript, `archicad/Hojdkurvor_byt_till_proxies.py`
  (ägaren bad om det direkt). Läser `HK Trad` på *HK Träd* (`GetDetailsOfElements` med `floorIndex` och `details`:
  `origin` med absolut z, `dimensions`, `libPart.name`; sort och höjd med `GetGDLParametersOfElements`
  `parameterNames`), proxyerna på *HK Proxies* (en per biblioteksdel, höjden ur `Get3DBoundingBoxes`, utan 3D-höjd
  hoppas över), kopplingen ur `GetProjectData` (`hojdkurvor/proxykoppling`, `{sort: [biblioteksdel]}`, samma format
  som steg 0). Rutan är tkinter (kryssrutor proxy × sort), med `--ingen-dialog`/`--koppling` för testerna. Nya objekt
  med `CreateObjects` på *HK Träd proxy* (skapas av skriptet), dimensions = proxyns × (trädets höjd / proxyns 3D-höjd),
  vridning och val med `random.Random` och trädets läge på decimetern som frö, Höjdkurvor-id `proxy:x:y`. En ny körning
  tar bort de egna `proxy:`-objekten. Rapporten i Dokument (`--rapport`). Prov: `archicad_proxy_test.py` (låtsas-
  Archicad i `archicad_test.py`, utökad med objektens detaljer, GDL-parametrar, projektdata och en 3D-höjdfaktor per
  biblioteksdel). Rutan är renderad under Xvfb med uv:s Python 3.12 (har tkinter, som Tapir). **Inte provat**: i
  riktig Archicad, Enscape-proxies med mer än ZZYZX (t.ex. `useFixSize`), och om tkinter-rutan hamnar framför
  Archicad (`-topmost`). Testas som JC.
- **0.17.8.1** 8 december (på `main`): rättelse efter ägarens första prov i Archicad 29 (JB). Ägarens projekt hade
  våning 0 på 4 m och ingen våning på Z 0; marken och husen hamnade fel mot varandra. Orsaken: skriptet räknade höjderna
  från våning 0, men Tapir 2.2.0 tar bara meshens `level` relativt hemvåningen; objektens z och plattornas `level` är
  projektets höjder (`ResolveFloorIndexAndOffset` i Tapirs `CommandBase.cpp`). Nu: `vaning()` väljer våningen på Z 0
  som hemvåning (`VANING`), annars skapas *Nollplan* med `InsertStory` under den lägsta (höjden = den lägstas nivå) och
  kontrolleras med `GetStories`; ligger Z 0 mellan två våningar stoppas inläsningen (Archicad skulle flytta upp
  våningarna ovanför). `skapa()` sätter hemvåningen på allt (`floorInd` för polylinjer, annars `floorIndex`). Meshen:
  referensplanet på 0 och kjolen 0 (ägaren: ingen kjol under Z 0), under den lägsta punkten om marken går under Z 0;
  kjol 1 cm om Archicad inte tar 0. Inte provat i riktig Archicad: `InsertStory` och kjolen 0. Ägaren frågade också
  hur man byter proxyträden: proxybytet är inte byggt (steg 3); se nästa steg 1.

- **0.17.8** 8 december (grenen `v0.17.8`): **platsen för Archicad**, steg 1 och 2 i `plan-archicad-tillagg.md`
  (claude.ai-projektet), efter ägarens steg 0 i Archicad 29.1 med Tapir 2.2.0 (testskriptet `hk_test_steg0.py` i
  claude.ai-projektet var mallen för anropen) och beskeden 8 december. Ägarens besked i samma meddelande som
  beställningen: **nord i Archicad = kartans nord** (rutnätsnord). Byggt: `js/archicad.js` och steget `skapaArchicad`
  (mappen `archicad/` i zip-filen), skriptet `archicad/Hojdkurvor_las_in_platsen.py` och `archicad/README.md`,
  `archicad/` undantagen i arbetsflödena. Testpunkter IY–JA (Måste). Se *0.17.8* nedan. Körda: alla 30 enhetstester
  (nya `archicad.test.js`), nya `archicad_test.py` (skriptet mot ett låtsas-Archicad, varje anrop mot Tapir 2.2.0:s
  schema), nya `archicad_0178_test.py` i alla tre teman, och `ui_test.py`, `projekt_test.py`, `mobil_test.py`,
  `export_0173_test.py`, `bibliotek_0177_test.py` (temat ritning). **Inte provat**: skriptet i en riktig Archicad
  (meshens referensplan, morferna, plattorna, ett riktigt ortofoto i biblioteket), Archicad 30, riktiga Overpass-svar
  för vattnet.

- **0.17.7** 3 december (grenen `v0.17.7`): **biblioteket med användarskapade omgivningsbyggnader** (CÅ, CT–CV) och
  **svaren på ägarens test av 0.17.6** (IH godkänd; IC, ID, IE, IF, IG, II och fem övriga synpunkter). Ägaren bad om
  att köra 0.17.7 och publicera, och att anta att svaret från Lantmäteriet (BÅ, CF) blir positivt eller går att
  anpassa. Byggt: `bibliotek.php` och `js/bibliotek.js`, valet Omgivning per projekt och Modell per hus, lapparna i
  3D-vyn, kropparna ur biblioteket i skissen med en kopia av geometrin, Dela med andra i Höjdkurvor med nyckeln,
  källraden på ritningarna; Kopiera härifrån som fäster mot originalet och Shift i orange (IC), spöket och snäpp mot
  ursprunget när man drar i planvyn (ID), dubbelklick som avslutar muren, inga veck i murens kontur och överkanten Rak
  per sträcka (IE), Vrid mot linje mot hus och gränser (IF), gränsen mellan synligt och skymt i sol på fasaderna (IG),
  kurvsiffrorna på linjen och oftare (II), slipsen hela vägen upp med licenstexterna, sockeln som val och
  FG-linjen, ingen vit ruta bakom texter, flyttbar smartmeny. Testpunkter IP–IV (Måste) och IW–IX (Bra); IO
  (redigerbara vägar) är ett önskemål. Se *0.17.7* nedan. Körda: alla 28 enhetstester (nya `bibliotek.test.js`, som
  också startar `bibliotek.php` med `php -S` om PHP finns), nya `bibliotek_0177_test.py` och gränssnittstesterna i
  listan under *0.17.7*, i temat ritning. Situationsplanen och fasadsolbladet är renderade och granskade.
  **Ägaren måste göra**: lägga `bibliotek-config.php` på VPS:en (se *Biblioteket på servern*). Utan den svarar
  biblioteket med en tom lista och appen använder standardhusen. **Inte provat**: `bibliotek.php` på VPS:en (PHP:s
  pdo_sqlite och att Caddy släpper igenom filen; reserven är en JSON-fil, provad med `php -n`), iPhone, riktig mus,
  modeller i en annan zon än där de ritades (prövat i Node med en förskjutning, inte med en riktig zon).

- **0.17.6** 2 december (grenen `v0.17.6`): **HMK – Kartografi 2025 (FS) och svaren på ägarens test av 0.17.5.1** (HV
  godkänd; HR, HS, HT, HU, HW, HX och åtta övriga synpunkter). Ägaren bad om att köra 0.17.6 tillsammans med rättelserna
  och publicera. Byggt: Kopiera härifrån, en längd i riktningen och Shift som låser riktningen i båda vyerna (HR),
  pelarens ruta med nio kontrollpunkter och egen meny (HS), muren som öppnas där man klickar, Ny punkt här, Båge och
  Fortsätt rita muren i båda vyerna (HT), dolda linjer uttonade i den valda konturen, Vrid mot linje på en yta (HU), korta
  streck i sol på fasaderna (HW), Ersätt i planvyn med samma förenklade kropp som i 3D (HX), Ortho av som förval och med
  vald linje, listan hopfälld med pelargrupper, Vrid nocken 90° i båda vyerna, inga hörnnummer för murar, dubbelklick
  utan återställning, vägnamn på situationsplanen, fältet Anteckning, HMK på situationsplanen, Skriv ut i skala och
  platsanalysens kartor (`js/hmk.js`), ortofoto i platsanalysbladet och IfcMapConversion. Testpunkter IC–IJ (Måste) och
  IK–IN (Bra). Se *0.17.6* nedan. Körda: alla enhetstester (nya `hmk.test.js`), nya `rattelser_0176_test.py`,
  `skissa_01751_test.py` (konturen har nu djup och dolda linjer) och gränssnittstesterna i listan under *0.17.6*, i temat
  ritning. Situationsplanen är renderad och granskad (kurvornas siffror mot högre höjd). **Inte provat**: iPhone, riktig
  mus, IfcMapConversion i Archicad och Revit, vägnamnen med riktiga OSM-namn, HU med ägarens scen (felet är inte
  återskapat), HW med ägarens scen.

- **0.17.5.1** 2 december (grenen `v0.17.5.1`): **det som inte hanns med i 0.17.5 och svaren på ägarens test av 0.17.5**
  samma natt (HP och HQ godkända; HH, HI, HJ, HK, HL, HO och fem övriga synpunkter). Ägaren bad om att köra det som
  0.17.5.1 (fyra siffror, ägarens val) och publicera. Byggt: punkterna att fästa mot och det ursprungliga läget (HH),
  den valda kroppens kontur genom allt och Vrid mot linje i 3D (HK), pelaren rund eller rektangulär med mitten som fäste
  och pelarraden med dolda pelare (HI), sluten mur på tre sätt (HJ), spikfiltret i ytmodellen (HL), konturerna och
  numren i sol på fasaderna (HO), vinklarna i hörnen, gården i skalet och BYA, Ersätt av hus med rektangulär gård,
  gavelspetsarna, snäpp mot laserdatan (L), punkterna i mur, skiva och polygon som handtag i planvyn. Murar har ingen
  text eller mått längre. **Kvar** av Skissa i 3D: handtagen för nockände, var lutningen börjar och gering (finns i
  panelen), Ersätt som växer ut ur ytmodellen, CT–CV med biblioteket. **Inte byggt** (önskemål till 0.18.0, ägaren
  avgör): gränssnittets omtag HÖ (piller för 2D/3D och skissläget), IA (panelerna på samma ställe) och IB (temana Glas
  och Ritning, ljust och mörkt). Testpunkter HR–HX (Måste) och HY–HÄ (Bra). Se *0.17.5.1* nedan. Körda: alla 26
  enhetstester (utökade `kropp`, `kroppgeo`, `laser`), nya `skissa_01751_test.py` och gränssnittstesterna i listan under
  *0.17.5.1*, i temat ritning. Fasadsolbladet är renderat med en L-formad låg flygel mot ett högt hus och granskat.
  **Inte provat**: iPhone, riktig mus med mitthjulet, spikfiltret på riktig laserdata (orsaken till HL är inte
  återskapad), pelarna och den slutna muren i AutoCAD och Archicad.

- **0.17.5** 1 december (grenen `v0.17.5`): **resten av Skissa i 3D, första delen**. Ägaren bad om att köra 0.17.5 och
  publicera, med sina testsvar på 0.17.4. Svaren kom i ett andra meddelande medan versionen byggdes (GÅ, GÖ, HA, HB
  godkända) och är inarbetade: GÄ (det skymda strecket i sol på fasaderna), mappen `terrang` → `topo`, ersatta hus i
  byggnadernas IFC i stället för skissens, och terrängen som IFC (`Ifc.terrang`, steget `skapaTerrangIfc`, och i den
  samlade IFC:n). HC–HE fick inget svar och står kvar under *Bra*. Byggt: gemensam smartmeny (`js/smartmeny.js`)
  och palett (`js/palett.js`) för planvyn och 3D-vyn (HF, HG), smartmenyn i 3D-vyn på hörn, pil och kropp med
  inskrivna värden och Flytta härifrån, sfär, cylinder, N-hörn och pelare i planvyn, mur, polygon och skiva ritade med
  punkter i båda vyerna, pelare som egen objektstyp, Vrid i tre klick (R), punkterna som handtag, hus utan laserhöjd
  att ersätta i 3D-vyn och texten om att skissandet hålls enkelt. Mur, skiva och pelare räknas inte i BYA och slås
  inte ihop med byggnaderna (`Kropp.ejByggnad`). **Kvar** av Skissa i 3D: snäpp mot laserdatan och Ersätt ur
  ytmodellen, gavelspetsar och de andra handtagen, gården i situationsplanens skal, de nya kropparna att ändra med
  hörnen i planvyn, fylld pelare på situationsplanen. Testpunkter HH–HL och HO–HQ (Måste) och HM–HN (Bra). Se *0.17.5* nedan.
  Körda: alla 26 enhetstester (utökat `kropp`), nya `skissa_0175_test.py` i alla tre teman och gränssnittstesterna i
  listan under *0.17.5*. **Inte provat**: iPhone, riktig mus med mitthjulet, mur och skiva i AutoCAD och Archicad.

- **0.17.4** 1 december (grenen `v0.17.4`): **rättelser efter ägarens test samma dag** av 0.17.2 och 0.17.3 (GM, GP,
  GQ och GU godkända; GN, GO, GV, GW, GX och sex övriga synpunkter). Ägaren bad om att köra 0.17.4 och publicera.
  Byggt: 3D-vyns trädmodeller i IFC:n (GV), träden som block i sektionernas DXF (GW), punkten och plushöjden på
  soldiagrammet (GX), konturerna och skärningslinjerna i sol på fasaderna (GN), ersatta hus och skalen på
  analysernas kartor (GO), två mått till gräns från ett hörn, inget utanför utsnittet i filerna, skissen som IFC och en
  samlad IFC, texten om att träden är ungefärliga. **Till 0.17.5** (för stora för en rättelse): flytta numeriskt i 3D
  med smartmenyn (HF) och samma palett och kroppar i planvyn som i 3D-vyn (HG). ED steg 2 blir ett eget
  Archicad-tillägg som ägaren låter en annan session planera. Testpunkter GÅ, GÄ, GÖ, HA, HB (Måste) och HC–HE (Bra).
  Se *0.17.4* nedan. Körda: alla 26 enhetstester (utökade `ifc`, `sektionsvy`, `kropp`, `situationsplan`),
  `export_0173_test.py` (utökat för 0.17.4) och gränssnittstesterna i listan under *0.17.4*, i temat ritning. IFC-filerna
  (träd, skiss, samlad) är validerade och lästa med IfcOpenShell, sektionens DXF med ezdxf, fasadsolbladet och
  soldiagrammet renderade och granskade. **Inte provat**: Archicad och Revit (trädmodellerna, skissens IFC),
  AutoCAD (blocken i sektionen), iPhone.

- **Planen 1 december** (bara dokumentation): ägaren svarade på frågorna som var besked och inte test. Nästa
  versioner: 0.17.4 (rättelser vid behov), 0.17.5 (resten av Skissa i 3D), 0.17.6 (HMK), 0.17.7 (biblioteket), sedan
  0.18.0. Se *Nästa session* och *Besked 1 december 2026* i `docs/SYNPUNKTER.md`.

- **0.17.3** 1 december (grenen `v0.17.3`): **träd och sektioner i exporterna och soldiagram på höjd** (DZ, EA, ED
  steg 1, EC, DY). Ägaren hade inte hunnit testa 0.17.2 men bad om att köra nästa version och publicera, eftersom den
  skiljer sig från rättelserna; GM–GR står kvar. Testpunkter GU–GX (Måste) och GY–GZ (Bra). Se *0.17.3* nedan.
  Körda: alla 26 enhetstester (nya `sektionsvy.test.js`; utökade `dxf`, `ifc`, `situationsplan`), nya
  `export_0173_test.py` i temana ritning och mork, och `ui_test.py` (antalet IFC-filer räknar nu bara byggnaderna),
  `projekt_test.py`, `situationsplan_test.py`, `planvy_test.py`, `resultat_test.py`, `mobil_test.py` och
  `rattelser_0172_test.py` i temat ritning. Trädens DXF är läst med ezdxf (strikt), trädens IFC validerad med
  IfcOpenShell, sektions-PDF:erna renderade och granskade (också ui_test:s två sektioner genom testhuset). Panelen är
  skärmbildad i alla tre teman. **Inte provat**: AutoCAD, Archicad och Revit (blocken, attributen, IfcGeographicElement),
  iPhone, riktiga tomter med många hus och träd i sektionerna (tiden), hus med gård i sektionerna (gården ritas inte).

- **0.17.2** 1 december (grenen `v0.17.2`): **rättelser efter ägarens test natten till 1 december** av 0.17.1 (GB och
  GH godkända; GC–GG och fyra övriga synpunkter): sfärens silhuett i 3D, väggen ovanför en lägre kropp på
  fasadsolbladet, sidordningen och slutsatserna, omgivningen utan växtlighet, ersatta hus som befintliga i planvyn,
  runda byggnader (mitten, mått från mitten), valet *Hel* vid nivågränsen, byggnadens gemensamma text och den blå
  ramen. Ägaren bad om att köra nästa version och publicera. Den gamla 0.17.2 (träd och sektioner) heter nu 0.17.3.
  Testpunkter GM–GQ (Måste) och GR (Bra); önskemål GS (sol på krökta ytor) och GT (växtlighet som inte är träd).
  Se *0.17.2* nedan. Körda: alla 25 enhetstester (utökade `fasadsol`, `situationsplan`, `kroppgeo`), nya
  `rattelser_0172_test.py`, `skissa3d_test.py`, `planvy_test.py`, `situationsplan_test.py`, `fasadsol_test.py`,
  `planverktyg_test.py`, `smartmeny_test.py`, `rattelser_0168_test.py`, `projekt_test.py` och `ui_test.py` i temat
  ritning. Fasadsolbladet är renderat med en scen som ägarens (valvhus med lägre flygel, gård med brutet tak, valm,
  sfär) och granskat. **Inte provat**: iPhone, ägarens riktiga plats (varför söderfasaderna fick lite sol är inte
  återskapat; troligast växtligheten i laserdatan, som nu inte räknas), DXF:en med mitten i koordinatlistan i AutoCAD.

- **0.17.1** 30 november (grenen `v0.17.1`): **rättelser efter ägarens test samma dag** av 0.17.0 (FT–FÖ; FV
  godkänd) och ägarens övriga synpunkter: handtagen, konturerna, sol på fasaderna ur meshen, sfären, felet när 3D-vyn
  öppnades igen, staplade kroppar, våningarna, skärmtak, samma tak i planvyn och 3D, måttens decimaler, radien,
  golvnivågränsen, koordinatkryssen. Ägaren bad om att köra nästa version och publicera. Testpunkter GB–GH (Måste)
  och GI–GL (Bra). Se *0.17.1* nedan. Den gamla 0.17.1 (träd och sektioner i exporterna) heter nu 0.17.2; fråga
  ägaren om ordningen mot *0.17.x*. Körda: alla 25 enhetstester (utökade `fasadsol`, `kroppgeo`, `situationsplan`,
  `kropp`), `skissa3d_test.py` i alla tre teman, och `ui_test.py`, `planverktyg_test.py`, `planvy_test.py`,
  `situationsplan_test.py`, `fasadsol_test.py`, `smartmeny_test.py`, `rattelser_0168_test.py`,
  `rattelser_0167_test.py`, `rattelser_test.py`, `projekt_test.py`, `skapalogg_test.py`, `las_test.py`,
  `resultat_test.py`, `fastighetsnamn_test.py` och `mobil_test.py` i temat ritning. Fasadsolbladet (med gård, valm, brutet tak, sfär, omgivning och trädmodeller) och
  situationsplanen (radie, nivågräns, kryssen) är renderade och granskade. **Inte provat**: iPhone (Skissa är dolt
  på pekskärmar), en riktig mus med mitthjulet, testdatans utsnitt har inga träd (trädmodellerna på bladet är
  prövade i `fasadsol.test.js`), DXF:en med nivågränsen i AutoCAD.

- **0.17.0** 30 november (grenen `v0.17.0`): **Skissa i 3D** (CL–CV, etapp 1 av omgivningen) och **rättelser efter
  ägarens test samma dag** av 0.16.8 (FG, FK, FL godkända; FH, FI, FJ och två övriga synpunkter byggda). Ägaren bad
  om 0.17.0 hellre än 0.16.9. Skissa är byggt ovanpå 0.10.0:s modellering i 3D-vyn: lägena Visa och Skissa, styrningen
  med mitthjulet, paletten med prototypens ikoner, handtagen med inskrivet mått, ändarna, gården, verktygen, Ersätt,
  roll, BYA och BTA, och analyserna ur meshen. Se *Byggt i 0.17.0* i `docs/SKISSA-I-3D.md` för var allt sitter och vad
  som återstår (står också under *0.17.x* i `docs/SYNPUNKTER.md`). Testpunkter FT–FZ, FÄ, FÖ (Måste), FÅ och GA (Bra).
  Körda: alla 25 enhetstester (utökade `volym3d`, `kropp`, `platsanalys`, `situationsplan`, `fasadsol`), nya
  `skissa3d_test.py` i alla tre teman, `ui_test.py` (paletten i stället för Ny volym) och de andra
  gränssnittstesterna i temat ritning. Fasadsolbladet och situationsplanen är renderade. **Inte provat**: iPhone (Skissa
  är dolt på pekskärmar), mitthjulet med en riktig mus (Playwright), Ersätt på riktiga hus med valm och pulpet (testhuset
  har sadeltak), DXF:en med entréns vända text i AutoCAD.

- **0.16.8** 30 november (grenen `v0.16.8`): **rättelser efter ägarens test samma dag** av 0.16.7 (EÄ, FA, FB, FE, FF;
  EÖ godkänd) och ägarens övriga synpunkter: Avbryt, Uppdatera efter omladdning, det varaktiga hämtminnet
  (Overpass och myndigheterna i IndexedDB), sol på fasaderna med och utan träd, flera entréer, kryssen överst,
  ingen vit textkontur, dockade tillbyggnader som följer med, fasadnumren i 3D och cad-apa borta ur texterna.
  HMK – Kartografi 2025 är genomgången: förslagen står i `forslag-hmk-kartografi.md` (claude.ai-projektet), FS
  i inkorgens sortering. Testpunkter FG–FP. Se *0.16.8* nedan. Körda: alla 25 enhetstester (utökade `fasadsol`,
  `situationsplan`, `objektval`), nya `rattelser_0168_test.py` i alla tre teman, och `rattelser_0167`, `planvy`,
  `situationsplan`, `fasadsol`, `planverktyg`, `smartmeny`, `skapalogg`, `projekt`, `las`, `resultat`,
  `rattelser`, `fastighetsnamn`, `ui_test.py` och `mobil_test.py`. Fasadsolbladen och situationsplanen är
  renderade. **Inte provat**: riktiga Overpass och IndexedDB-minnet mot riktiga tjänster, iPhone, AutoCAD
  (entréernas vridna texter i DXF:en).

- **0.16.7** 30 november (grenen `v0.16.7`): **rättelser efter ägarens test 30 november** av 0.16.6 och de äldre
  punkterna, och DR ur inkorgen. Först patchen `inkorgen-sorterad-2026-11-29.patch` (claude.ai-projektet;
  OVERLAMNING-delen med `git apply`, SYNPUNKTER-delen förd in för hand med samma innehåll): inkorgen sorterad
  efter version (DR till 0.16.7, ny 0.17.1 för DZ, EA, ED steg 1, EC och DY, EB till 0.20.0, DS till
  bilagorna, BÅ och CF avvaktar). ET–EW, EO, EG, DB och CÖ godkända och strukna; ES, EX, EY, EZ och CG ledde
  till ändringar; ägarens tre övriga synpunkter (Öppna PDF, skyddad natur, entrépilen) byggda. Testpunkter
  EÄ–FF. Se *0.16.7* nedan. Körda: alla 25 enhetstester (utökade `platsanalys`, `geodata`, `fasadsol`,
  `situationsplan`), nya `rattelser_0167_test.py`, och `smartmeny`, `planverktyg`, `planvy`, `situationsplan`,
  `fasadsol`, `resultat`, `skapalogg`, `rattelser`, `las`, `projekt`, `fastighetsnamn`, `mobil` och `ui_test.py`
  i temat ritning. PDF:erna (platsanalysens fasadsolblad, situationsplanen med natur och kryss) är renderade.
  **Inte provat**: riktiga Overpass-svar för Vättern och Huskvarnaån (felet är troligt men inte återskapat
  med riktig data), iPhone (Öppna PDF i ny flik), AutoCAD/Archicad (kryssen, entréns text).

- **0.16.6** 28 november (grenen `v0.16.6`): **svar på de äldre testpunkterna** (BG, BN–BR, BT–BV, AÄ) och
  ägarens beslut samma natt (norrpilen, namnet på Om-sidan). BT och BU godkända; BR, BV, AÄ och CK strukna
  tills vidare. Byggt: strandlinjen och ett vatten i taget i strandskyddet, reservservern för Overpass efter
  12 s (BG); Flytta, Rotera, smartmenyn, låsen, texter och hörnnummer att dra, egna mått och måtten i rader
  (BN, BO, BQ); träd och hus i planvyn med Se dolda (BP, CE); knapparna till cad-apa dolda (`visaCadApa`);
  norrpilen mot sann nord. Testpunkterna är nu uppdelade i *Måste testas före nästa version* och *Bra att
  testa vid tillfälle* (ägarens önskan). Se *0.16.6* nedan. Körda: alla 25 enhetstester (utökade
  `situationsplan`, `platsanalys`, `geodata`), nya `smartmeny_test.py` i alla tre teman, `planverktyg_test.py`,
  `planvy_test.py`, `situationsplan_test.py`, `rattelser_test.py`, `projekt_test.py`, `skapalogg_test.py`,
  `las_test.py`, `resultat_test.py`, `fastighetsnamn_test.py`, `fasadsol_test.py`, `mobil_test.py` och
  `ui_test.py` i temat ritning. **Inte provat**: riktiga Overpass-svar (sjöar som möts, öar), iPhone,
  AutoCAD (norrpilen i DXF:en), smartmenyn på en pekskärm.

- **0.16.5** 28 november (grenen `v0.16.5`): **inkorgen utan att röra testet av 0.16.4** (ägaren hann inte
  testa; beslut samma kväll) och **datamodellen för 0.17.0** under ytan. DX (strandskydd ute i sjön), DU
  (vägarna hängde sig utan tidsgräns; klockan under Skapa), DV (knappen säger Uppdatera) och DW (Kopiera
  status och logg); testas som EO–ER. Etapp 2 och 3 i granskningens etappordning: `js/kroppgeo.js`,
  `Volym3D.nyStil/nyForm/harledd/behallForm`, `Projekt.rensaPrimitiv`, projektfilen version 2. **Ägarens
  beslut 28 november**: ta inte hänsyn till det som redan är ritat (polygonerna), gör det som är bäst på
  lång sikt. Se *0.16.5* nedan och *Datamodellen* i `docs/SKISSA-I-3D.md`. Körda: alla 25 enhetstester
  (nya `kroppgeo.test.js`; utökade `platsanalys`, `vagar`, `projekt`), nya `skapalogg_test.py` i alla tre
  teman, `ui_test.py`, `projekt_test.py`, `planvy_test.py` och `rattelser_test.py` i temat ritning.
  **Inte provat**: riktiga Overpass-svar för en stor sjö (DX är prövat med påhittade strandbitar),
  iPhone, kopieringen på iPhone (`navigator.clipboard` med reserv via en textruta).

- **0.16.4** 27 november (grenen `v0.16.4`): **rättelser efter ägarens test 27 november** av 0.16.1 (DD–DJ),
  0.16.2 (DT) och de öppna punkterna från 0.14.4 (BÄ, BÖ, CA, CB). DD och CA godkända och strukna; resten
  ändrat och testas som EE–EN. Synpunkterna står ordagrant under *Inarbetat ur inkorgen* i
  `docs/SYNPUNKTER.md`. Se avsnittet *Rättelserna efter testet 27 november (0.16.4)* nedan. DK–DQ (0.16.1)
  fick inget besked och står kvar. Körda: alla 24 enhetstester (nya prov i `kropp`, `situationsplan`,
  `geodata`), `mobil_test.py` (utökat: hamburgaren, ihopfälld formatväljare, låst format, mobilvyn
  tillbaka, kartans läge) i alla tre teman, `planvy_test.py` i alla tre teman och de andra
  gränssnittstesterna i temat ritning (`ui_test.py` utökat för Se dolda). PDF:en är renderad och
  DXF:en läst med ezdxf. **Inte provat**: iPhone (hamburgaren, nypning nära ett hörn), AutoCAD,
  riktiga skydd vid Vättern, att hovringsinfon (BÖ) verkligen var canvasen (inte återskapat).

- **0.16.3** 26 november (grenen `v0.16.3`): **rättelser efter granskningen av 0.16.2** (fyra sessioner
  26 november; sammanställningen `granskning-0.16.2.md`, delrapporterna A–D och session A:s patch i
  claude.ai-projektet). Byggd i förslagets ordning: B3 först (spegelvänd horisont i sol på fasaderna,
  `Fasadsol.horisonter`), sedan patchen med `git am` (A1–A4, formuläret för A8), utsnittsgränserna 4 km²
  och 10 km och takformen, `inert` under Skapa och vyerna (D6, C1, C2, C17), C7 och C8, ritningen (B2,
  B1, P6, hörn över en sida), exporten (B5, B6, B4), småsakerna (C3, C9, C16, D9, A6) och texterna
  (D1, D2, D3). **Ägarens beslut 26 november**: inget resultat av sol på fasaderna har lämnats ut, så
  inget räknas om; byggnadsarean räknar Lantmäteriets hus på fastigheten som befintliga
  (`Kropp.byaMedHus`, fastigheten är den huvudbyggnaden står på); utsnitt i fil och länk högst 4 km²
  och 10 km, samma som appen hämtar. **P6** är löst genom att ett hus med innergård inte blir någon
  kropp; gårdar som kroppar kommer med 0.17.0. **Inte gjort ur listan**: C4, C5, C6, A5, D7, D8,
  norrpilen och C14 (kan vänta enligt granskningen), Content-Security-Policyn i `drift/apps.caddy`
  (apps-repot, Report-Only först). Körda: alla 24 enhetstester (nya prov i `fasadsol`, `kropp`,
  `projekt`, `byggnad`, `platsanalys`, `geodata`), nya `rattelser_test.py` i alla tre teman, och de
  andra gränssnittstesterna i temat ritning. **Inte provat**: iPhone, riktiga Overpass-svar för
  sjöar i flera vägar, Content-Security-Policyn mot Skapa och 3D-vyn.

- **0.16.2** 25 november (grenen `v0.16.2`, publicerad samma dag): **BS**, utsnittets format på mobilen. Formatväljaren
  `#mobil-format` (1:1, 3:2, 2:3, 2:1, Fritt) under ramen; `placeraRam()` i `app.js` sätter ramens
  läge och storlek i bildpunkter mitt mellan sökrutan och bladet (`ramYta()`), och hörnen dras
  symmetriskt kring mitten (pekarhändelser på `.hörn`, som gör formatet fritt). Valet sparas i
  `terrang-mobil-format`. Testpunkt DT. Dessutom: prototyp 7 av Skissa i 3D i
  `docs/prototyper/skissa-i-3d.html` och planen för 0.17.0 i `docs/SKISSA-I-3D.md` (förd hit från
  claude.ai-projektet), och inkorgen sorterad efter versionsplanen 24 november. **Ägarens test av
  0.16.1 (DD–DQ) fanns inte när versionen byggdes**; rättelserna efter det blir 0.16.3. Körda: alla
  24 enhetstester och `mobil_test.py` (utökat med formatet) i alla tre teman. **Inte provat**:
  iPhone (hörnen med fingret, Safari/Chrome på iOS), `ui_test.py` (inget i datorflödet är ändrat).

- **0.16.1** 23 november (grenen `v0.16.1`): svar på ägarens test samma dag av situationsplanen
  (0.16.0), sol på fasaderna (0.15.0) och BG. Se avsnittet *Planvyn och situationsplanen (0.16.1)*
  nedan. Testpunkter DD–DQ; synpunkterna står ordagrant under *Inarbetat ur inkorgen* i
  `docs/SYNPUNKTER.md`. CÖ–DC och CG–CK fick inget besked och står kvar. Körda: alla 24
  enhetstester (utökade: `kropp`, `situationsplan`, `objektval`, `geodata`, `fasadsol`), nya
  `planverktyg_test.py`, `planvy_test.py`, `situationsplan_test.py`, `fasadsol_test.py`,
  `projekt_test.py` och `ui_test.py` (ritning). Testdatan byggdes med GDAL (python3.12) enligt
  *Testmiljön*. **Inte provat**: riktiga Overpass och reservservern (testmiljön når dem inte),
  riktiga tomter med många träd (testdatans utsnitt har inga träd), stora utsnitt med ortofoto i
  planvyn (bilden ritas en gång, men den är en data-URL på några MB), DXF:en i Archicad, iPhone.

- **0.16.0** 22 november (grenen `v0.16.0`): **situationsplanen**, etapp 3 i
  `plan-skiss-situationsplan.md` (claude.ai-projektet), och ägarens synpunkt samma dag: kroppar i
  vinkel ska redovisas som en union, ett yttre skal, och visas var för sig först när de markeras.
  Se avsnittet *Situationsplanen (0.16.0)* nedan. Testpunkter CÖ–DC. Byggd utan skrivrätt (grenen
  lämnades först som git-bundle); pushad till `main` och publicerad 23 november. Körda: alla 24
  enhetstester (nytt: `situationsplan.test.js`; union, skal och BYA i `kropp.test.js`), nya
  `situationsplan_test.py` och `planvy_test.py` i alla tre teman. Testdatan byggdes med GDAL
  (python3.12) enligt *Testmiljön*. **Inte provat**: riktiga tomter med sneda gränser, utskrift i
  100 % på papper, DXF:en i Archicad, iPhone.

- **0.15.0** 22 november (grenen `v0.15.0`): **sol på fasaderna** efter `overlamning-solanalys.md`
  (claude.ai-projektet; versionsnumret och adressen där är rättade), på byggnadskropparna från 0.14.0
  i stället för skissvolymerna. Se avsnittet *Sol på fasaderna* nedan. Utredningen om
  användarskapad omgivning (`utredning-anvandarskapad-omgivning.md`) är införd i
  `docs/SYNPUNKTER.md` som önskemål: etapp 1 som 0.17.0 (CL–CV), etapp 2–4 utan version (CZ–CÄ).
  Testpunkter CG–CK; väntar: pagoda, STRÅNG, reflexer (CW–CY). Körda: alla 23 enhetstester (nytt:
  `fasadsol.test.js`), nya `fasadsol_test.py` i alla tre teman, och `ui_test.py`, `projekt_test.py`,
  `resultat_test.py`, `planvy_test.py`, `mobil_test.py`, `las_test.py`, `fastighetsnamn_test.py`
  (ritning). Testdatan byggdes med GDAL (python3.12) enligt *Testmiljön*. **Inte provat**: riktiga
  tomter med många byggnader (tiden: cirka 1,5 s per 3 500 punkter utan omgivning, mer med
  ytmodellen), iPhone, och jämförelsen med Hudiksvall på den riktiga platsen (CH).

- **0.14.4** 21 november (grenen `v0.14.4`): svar på ägarens test 20 november (AÄ–BM). AÖ, BD, BF,
  BH, BI, BJ, BM godkända och strukna; ändrat och testas som BÄ, BÖ, CA, CB; nytt i inkorgen CC–CF
  (CF: licensfrågan om dynamisk inläsning utan inloggning, med bedömning).
  1. **Skyddad natur** (BB, fortfarande 503 efter 3 försök): `Geodata.skyddadNatur(bTM, tillZon,
     llRuta, llTillZon)` hämtar `skyddadNaturOsm` (Overpass: `leisure=nature_reserve`,
     `boundary=protected_area|national_park`; protected_area bara med `protect_class` 1–7 eller
     `protection_title`) när någon av Naturvårdsverkets tjänster faller bort. Relationernas ytterringar
     fogas med `fogaRingar`. Områdena har `kalla: 'osm'`; `ut.reserv` = { antal, fel } ger varningen,
     `senaste.naturReserv` märkningen i info-filen. Ett fel via proxyn slutar på *via servern*.
     `geodata.php` skickar en webbläsarlik User-Agent. **Orsaken till 503 är inte hittad**: tjänsten
     nås inte härifrån (testmiljöns proxy spärrar geodata.naturvardsverket.se, och WebFetch fick fel
     vid GetCapabilities 21 november). Ägarens varning i BÖ säger om det är direkt eller via servern.
  2. **Sektioner utan kryssruta**: `effektivaVal().sektion` = det finns ritade sektioner. Kryssrutan
     `tillval=sektion` är borttagen ur `index.html`; äldre projekt med värdet i `tillval` läses utan fel.
  3. **Trädvalet** (`vy3d.js` `markeraTrad`: en ring vid marken; `valjObjekt(sx, sy, shift)` skickar
     `{ shift: true }` till `lyssnaTrad`; `app.js` `vaxlaUrval`, `visaUrval`). Lassots slinga töms vid
     `pointerup`. Shift vid lassots start lägger till.
  4. **Utskriften** (BE): `visaUtskriftsram` ritar kartfältet (`Utskrift.kartfalt`) i `ramPane` med
     nedtoning utanför, så länge `#lp-utskrift` är öppen; `fitBounds` när utsnittet inte får plats.
     `oppnaPdfFlik` öppnar fliken vid klicket (annars stoppas den), `visaPdfIFlik` lägger PDF:en i en
     iframe med *Spara PDF* (`a[download]`). Stoppas fliken: `valjFil`/`skrivFil` som förut.
  5. `docs/UTBYTE-CAD-APA.md`: *Analyserna och vad skissen behöver* (AÄ), med önskemål till skissens
     version 2. Inget i formatet är ändrat.
  Körda: alla 22 enhetstester (utökat `geodata.test.js`), `ui_test.py`, `las_test.py`,
  `projekt_test.py`, `resultat_test.py`, `mobil_test.py`, `planvy_test.py`,
  `fastighetsnamn_test.py` (temat ritning). Testdatan byggdes med rasterio och en ersättare för
  `osgeo` utanför repot. **Inte provat**: riktiga Naturvårdsverket och Overpass, iPhone, Safari.

- **0.14.3** 20 november (grenen `v0.14.3`): svar på ägarens test av de äldre punkterna AJ–AÅ.
  AK, AL, AS, AZ, AÅ godkända och strukna; resten ändrat och testas som BW–BZ. Frågan om att
  skicka med datan (BÅ) ligger i inkorgen med en bedömning.
  1. **Lås området** (`satLas`, `state.last`, `plats.last` i projektet, `#las-omrade`). Låst:
     inget `ramGrepp`, inga handtag, inget kryss; `#rita`, `#punkt-radie`, `#radie`, hörnen,
     `#koord-klistra` och `#zon` avstängda. `rensaUtsnitt` låser upp.
  2. **Hämtminnet** (`js/hamtminne.js`): `Hamtminne.borja({ r, epsg })` före stegen i Skapa
     lägger sig framför `window.fetch` (också geotiff:s Range-läsningar), `sluta()` i `finally`.
     Nyckel: metod, adress, Range och POST-kropp. Bara 200/206, inte `blob:`/`data:`, högst
     900 MB. Ett annat område tömmer det; `rensaUtsnitt` också. Steget `noteraHamtminne` skriver
     raden Hämtat i sammanfattningen. Knappen (`sammanfatta`) säger *igen* när minnet gäller
     området och *Uppdatera analyserna* under 04 Skiss. HEAD-frågan i `kommunfil.js` och felsvar
     går fortfarande ut. **Inte gjort**: AY:s uppdelning i Hämta (02) och Skapa analys (03) som
     egna körningar; Skapa kör fortfarande alla steg, bara utan att hämta igen.
  3. **AT**: `L.canvas` skapades per Skapa för laserpunkter och höjdpunkter och lade sig över
     standardcanvasen där ramens grepp ritades (`preferCanvas`). Nu `laserRitare` och
     `hojdpunktRitare` en gång, och ramen i `ramPane` (z 450) med en egen SVG-ritare;
     `.leaflet-ramPane-pane > svg { pointer-events: none }` så att bara greppet tar musen.
  4. **AU**: lassots slinga släcks vid nästa `pointerdown`/`wheel` i `#vy3d-yta`.
  5. **Vägytorna** (`vagar.js`): `stracker` delar linjerna där de delar en punkt med en annan
     linje av samma slag; `profil` ger en bredd per sträcka (median, 0,5 m) och en
     sidförskjutning; `utkast` ger sträckor under `KORT` (30 m) gatans längdviktade bredd
     (`kalla: 'gatan'`); `ytor` rundar hörnen med `avrunda` (stängning med radien `RADIE`
     6/1 m via exakt avståndsfält, bara inom R + bredd + 3 m från korsningarna, rutnätet utvidgat
     med R + 2 m så att vägarna når kanten). Kartans ytor har `--vag-yta`/`--vag-yta-gang`.
     **Inte gjort**: radierna mätta i ortofotot.
  6. **Bilderna**: `bild.jgw` (SWEREF) + `bild_lokal.jgw`, ingen `_sweref.jgw`.
     `SA_ANVANDER_DU_BILDERNA.txt` (steget `skrivBildguide`) och
     `ortofoto/ORTOFOTO_SOM_TEXTUR.txt` (`texturGuide`), med utsnittets mått, lokala hörn och
     vridning (`bildMatt`). Archicad och vanliga AutoCAD läser inte världsfiler; guiden säger det.
  Körda: alla 22 enhetstester (nytt: `hamtminne.test.js`, utökat `vagar.test.js`),
  `ui_test.py`, nya `las_test.py`, `projekt_test.py`, `resultat_test.py`, `mobil_test.py`,
  `fastighetsnamn_test.py`, `planvy_test.py` (se CHANGELOG). Testdatan byggdes med rasterio och
  en ersättare för `osgeo` utanför repot. **Inte provat**: riktiga vägar mot riktigt ortofoto,
  Archicad, iPhone.

- **0.14.2** 20 november (grenen `v0.14.2`, sammanslagen och publicerad): **nytt Swish-kort**
  `bilder/swish-kort.png` (nytt filnamn så att ingen cachad bild av den gamla koden visas;
  `swish-qr.png` är borttagen). Hela kortet ur ägarens PDF från Swish, 450 × 681 px med
  genomskinliga hörn, 256 färger, 15 kB; visas 150 px brett (120 px under 480 px) utan egen
  bakgrund, eftersom kortet har vit ruta runt koden. Avkodat (OpenCV, `QRCodeDetectorAruco`) till
  `https://app.swish.nu/1/p/sw/?sw=1237180615&msg=Stort%20tack%20f%C3%B6r%20att%20du%20st%C3%B6ttar%20H%C3%B6jdkurvor.se!%20%3C3&src=qr`,
  som är `SWISH_URL` i `stod.js`. **Mottagaren är Agrell Arkitektur AB** (det Swish visar vid
  signeringen; ägarens uttryckliga önskan, därför med AB fast texten syns). `kalla.test.js`
  kontrollerar mottagaren. **cad-apa är klart**: `HOJDKURVOR_ORIGINS` har hojdkurvor.se (och
  www, xn--hjdkurvor-07a.se); hojdkurvor.danaid.cloud och agrellarkitektur.se står kvar där
  och kan tas bort i cad-apa senare. Platser i sparade cad-apa-projekt länkar till
  hojdkurvor.danaid.cloud, så **Caddys omdirigering av den adressen ska stå kvar**. Höjdkurvor
  bygger sina länkar på `location.origin` och behövde ingen ändring för det. Körda: alla 21
  enhetstester; Stöd-avsnittet i alla tre teman på dator och mobilbredd. **Inte körda**:
  gränssnittstesterna (`resultat_test.py` har nya filnamnet).

- **0.14.1** 20 november (grenen `v0.14.1`): **ny adress <https://hojdkurvor.se/>** och loggan
  **höjdkurvor.se** igen. Ägaren registrerade hojdkurvor.se och höjdkurvor.se hos one.com 20
  november; apps-sessionen lade sajten på hojdkurvor.se i `drift/apps.caddy` och omdirigerar
  höjdkurvor.se, www-adresserna och hojdkurvor.danaid.cloud dit. Här: adressen i README,
  `CLAUDE.md`, `docs/FLYTT.md` (ruta överst), `docs/UTBYTE-CAD-APA.md`, `.htaccess` och
  arbetsflödena. **`SIDA` i `publicera-vps.yml` är `https://hojdkurvor.se/`**: kontrollen efter
  uppladdningen följer inte omdirigeringar, så den måste gå mot den riktiga adressen. `HOST`
  (SSH) är fortfarande apps.danaid.cloud. Länkarna som appen skapar bygger på `location.origin`
  och behövde ingen ändring. `synpunkter.php` jämför Origin med Host och fungerar på vilken
  adress som helst. Loggan: `.ordbild` med `.punkt` på alla fyra sidor, `Utskrift.ordbild` i
  PDF:erna (ritningen, skuggstudien, platsanalysbladet). Appen heter Höjdkurvor i löpande text,
  i `<title>`, i PDF:ernas `creator` och i `aria-label`. cad-apa godtar den nya adressen sedan 20 november (se 0.14.2). **Att testa**: BT–BV i `docs/SYNPUNKTER.md`.

- **0.14.0** 19 november (grenen `v0.14.0`, sammanslagen och publicerad): byggnadskroppar och planvyn, etapp 1–2 i
  `plan-skiss-situationsplan.md` (claude.ai-projektet), med ägarens ändringar samma dag:
  taksprång och tak ritas inte i plan (bara nytt/befintligt och FG), krysset betyder
  huvudbyggnad (inte takform), mått mellan kroppar i samma byggnad (ägarens skiss: tillbyggnaden
  0,3 m in från husets fasad), och måtten till tomtgräns mot bara två gränser: långsidan två mått,
  kortsidan ett. Se avsnittet *Byggnadskroppar och planvyn* nedan. Körda: alla 21 enhetstester
  (nytt: `kropp.test.js`), `ui_test.py` (ritning), `projekt_test.py`, `mobil_test.py`,
  `fastighetsnamn_test.py`, `resultat_test.py` och nya `planvy_test.py` i alla tre teman.
  Testdatan byggdes med rasterio och en liten ersättare för `osgeo` (utanför repot), som förut.
  **Inte provat**: iPhone, riktiga tomter med sneda och många gränssträckor, och stora utsnitt
  (planvyn ritar om hela SVG:n vid varje musrörelse). **Nästa**: ägarens test (BN–BR i
  `docs/SYNPUNKTER.md`; BS i inkorgen: utsnittets format på mobilen), sedan 0.15.0 = solanalysen (`overlamning-solanalys.md`) och 0.16.0 =
  situationsplanen (etapp 3).

- **0.13.6** 19 november (grenen `v0.13.6`, sammanslagen och publicerad):
  1. **BJ, resultatet sparat i webbläsaren** (`js/resultat.js`, blocket *Resultatet sparat i
     webbläsaren* i `app.js`), se avsnittet nedan. Databasen `terrangunderlag` är version 3 i
     både `projekt.js` och `kommunfil.js` (objektlagringen `resultat`).
  2. **BM, Stöd-rutan**: rubrikerna Privatpersoner och Företag ovanför, kontakten en gång längst
     ner, Swish-QR:n `bilder/swish-qr.png` (ur ägarens PDF från Swish: bara koden med loggan,
     480 px, 256 färger, 9 kB; avkodad till
     `https://app.swish.nu/1/p/sw/?sw=1237180615&msg=Stort%20tack%20f%C3%B6r%20ditt%20st%C3%B6d!&src=qr`,
     som också är länken på bilden, `SWISH_URL` i `stod.js`). Vit ruta med marginal runt koden i
     alla teman. Dialogen är 600 px (bredden låg tidigare under synpunktsformulärets 520 px).
     Under 480 px flyter texten in under koden.
  Kartlagren som ritades direkt i Skapa-stegen är utbrutna till `visaKurvor`, `visaLaserKarta`,
  `visaKartbild`, `visaFastigheter`, `visaMarktacke` och `visaStompunkter`, så att de kan ritas
  ur det sparade. Körda: alla 20 enhetstester (nytt: `resultat.test.js`), `ui_test.py` (ritning),
  `projekt_test.py`, `mobil_test.py`, `fastighetsnamn_test.py` och nya `resultat_test.py`;
  Stöd-rutan i alla tre teman på dator och mobilbredd. **Inte provat**: iPhone (Safari/WebKit
  saknas i testmiljön) och riktigt stora områden, där det sparade kan bli hundratals MB.

- **0.13.5** 19 november (grenen `v0.13.5`, sammanslagen och publicerad), efter ägarens
  synpunkter samma dag (BG–BL i `docs/SYNPUNKTER.md`):
  1. **Strandskyddet** (`Platsanalys.strandKlass`, `strandskydd`, `strandZoner`,
     `dxfStrandskydd`; steget `skapaStrandskydd` efter `skapaMarktacke`). Reglerna från 1 juli
     2025: insjöar under 1 ha (bara när ringen är sluten), bäckar (OSM `waterway=stream`, antas
     ≤ 2 m) och anlagt vatten (OSM `water=basin|wastewater`, marktäckets *Anlagt vatten*) räknas
     inte; närmaste sådant vatten inom 100 m står i texten (`ovrigt`). Linjerna 100 och 300 m
     ur ett avståndsfält (exakt EDT, Felzenszwalb) över utsnittet + 300 m, rutan 2 m eller
     grövre så att det blir högst cirka 1 miljon noder, sedan `kurvorForNiva`. Kartlagret
     `strandskydd` (färgen `--strand` i alla tre teman), DXF i `strandskydd/` och i den
     samlade. Platsanalysbladets karta ritar inte linjerna (idé).
     Marktäcket läses med `vattenMarginal: 300` när Skydd är valt och ger `m.vatten` (hela
     ytor, yttre ringen). Bara kommunerna i utsnittet läses. OSM-frågan startar i `skapaSkydd`
     (`kor.vattenOsm`) och väntas in i `skapaStrandskydd`. Marktäckets ytor saknar namn; namnet
     lånas från OSM om samma slags vatten ligger inom 15 m lika långt bort.
  2. **Tidsgränsen**: `Geodata.hamta` gör ett avbrott efter `tid` till ett fel med
     `tidsgrans: true` (*svarade inte inom N s*), och `medOmforsok` försöker igen som vid 502.
     Overpass får 40 s (`[timeout:35]`). Ingen andra Overpass-server (kräver ägarens besked).
  3. **Zip-filen** packas vid *Ladda ner* (`forberedZip` i Skapa, `packaZipNu` vid klicket,
     sparas i `state.zipBlob` till nästa Skapa). Spardialogen öppnas före packningen eftersom
     den kräver klicket. **Inte provat på iPhone**: nedladdningen startar efter packningen (BH).
  4. **STÖD** (`js/stod.js`): knapp i menyraden på alla fyra sidor, dialog med samma klasser
     som synpunktsformuläret. Texten finns bara i `js/stod.js` och fylls i Om-sidans
     `[data-stod-innehall]`. `kalla.test.js` kontrollerar Swish-rutan där.
  Körda: alla 19 enhetstester, `ui_test.py` i alla tre teman, `mobil_test.py`,
  `projekt_test.py`, `fastighetsnamn_test.py`; Stöd-dialogen i alla tre teman på dator och
  mobilbredd. **Nästa**: 0.13.6 = spara resultatet i webbläsaren (BJ).

- **0.13.4** 19 november, sammanslagen med `main` och publicerad samma dag tillsammans med
  grenen `skapa-uppdelning` (grenarna kom som en git-bundle från en session utan skrivrätt;
  enhetstesterna kördes igen före sammanslagningen). Rättelser efter ägarens test 19 november (BA och BC godkända, BB delvis; BD, BE
  och BF i `docs/SYNPUNKTER.md`):
  1. **Skyddad natur** (BD): frågan stämde inte med Naturvårdsverkets tjänster. De vill ha
     `outputFormat=GEOJSON` (inte `application/json`, som ger ett XML-fel med status 200) och
     rutan med nordvärdet först (`bbox=ymin,xmin,ymax,xmax,EPSG:3006`; med östvärdet först blir
     svaret tomt utan fel). Svarets koordinater är [E, N]. Natura 2000 har fälten
     `OMRADESNAMN`, `OMRADESKOD`, `OMRADESTYP` (SPA, SCI). **Kontrollerat mot de riktiga
     tjänsterna** 19 november med webbhämtning (GetCapabilities och GetFeature för båda), men
     appen är inte körd mot dem i en webbläsare: CORS är inte prövat. Se `Geodata.wfsUrl`.
  2. **Nya försök** (BD): `Geodata.medOmforsok` och samma sak i `Vagar.hamta`: 429, 502, 503
     och 504 ger två nya försök efter 2 och 5 s (testkrok `TERRANG_PAUSER`). Ingen andra
     Overpass-server är inlagd; det vore nästa steg om 502 fortsätter (kräver ägarens besked,
     det är en ny tjänst att lita på).
  3. **Namnbyte utan nytt Skapa** (BE): `input` på `#projekt` anropade `nollstallResultat`.
     Nu `namnBytt()`: `state.senaste.projekt` får det nya namnet (utskrifterna läser det),
     `projektSkapat` minns det som zip-filen har, och hjälptexten under fältet säger det.
  4. **Laserdatan ruta för ruta** (BF): se avsnittet nedan. Ägarens misstanke stämmer med
     koden (över 6 miljoner punkter kastades all laserdata, med en varning på statusraden),
     men det är **inte återskapat på riktig data**: testlandskapet har bara 0,8 miljoner
     punkter. BF under *Att testa* är det riktiga provet.
  Körda: alla 19 enhetstester, `ui_test.py` i temat ritning (inte lugn och mork: inget i
  temana är ändrat), `mobil_test.py`, `projekt_test.py`, `fastighetsnamn_test.py`. Zip-filen
  ur gränssnittstestet är jämförd fil för fil med 0.13.3: alla DXF-, CSV-, LAS-, XYZ- och
  bildfiler är identiska, också träden.

- **Grenen `skapa-uppdelning`** (från `v0.13.4`, sammanslagen i 0.13.4, ingen egen version
  och inget i CHANGELOG: inget syns för användaren): granskningens punkt 7. Skapa-flödet i
  `app.js` var en funktion på 860 rader och är nu 23 funktioner (den längsta 107 rader), se *Skapa-flödet i
  steg* nedan. Uppdelningen är gjord mekaniskt med ett skript som läste koden (variablerna
  som delas mellan stegen flyttades till körningens objekt), inte för hand. Körda: alla 19
  enhetstester, `ui_test.py` (ritning), `projekt_test.py`, `mobil_test.py`. Zip-filen ur
  gränssnittstestet är jämförd med `v0.13.4`: samma 55 filer, och alla utom dem med klockslag
  eller slumpat id i sig (info-filen, PDF:erna, IFC, projektfilen) är identiska byte för byte;
  PDF:erna har samma storlek och skiljer på ett sextiotal byte (datum och id). Felvägarna är
  prövade i webbläsaren: saknad inloggning, fel lösenord (felet visas, knappen och
  projektlåset släpps, vridningen nollställs) och egen vridning. **Inte prövat**: avbrottet
  när analysområdet blir över 6 km² (går bara att nå med långa sektioner eller en avlägsen
  horisontpunkt); den vägen är läst.

- **0.13.3** 19 november: granskningens rättelser (grenen `granskning-2026-11-19`) och
  `qr-ruta` (platshållaren för Swish-QR:n, copyrightraden `Agrell Arkitektur AB`) är
  sammanslagna och släppta. Rättat på granskningsgrenen: sektionens namn skrevs som HTML i
  kartans tips (en projektlänk eller projektfil kunde köra skript på sidan), sektioner ur en
  projektlänk ritades inte förrän sidan laddades om, `Projekt.las` tål fält av fel sort,
  trädvalen ger inte längre tvillingar (`Projekt.slaIhopTradval`), `geodata.php` och
  `stac.php` sparar bara lyckade svar, arbetsflödena har bara de rättigheter de behöver.
  Dessutom punkt 1–3 under *Väntar på besked* i rapporten (`granskning-0.13.2.md` i
  claude.ai-projektet), efter ägarens besked:
  1. `synpunkter.php`: tak på 30 i timmen för alla tillsammans (`MAX_ALLA`, räknarna under
     ett gemensamt lås i temp-mappen) och `franEgenSida()`: `Sec-Fetch-Site` ska vara
     `same-origin` om det finns, och `Origin` (annars `Referer`) ska ha samma värdnamn som
     `Host`. Anropet ska vara `application/json`. Provat mot en lokal PHP-server med
     låtsasbrevlåda, **inte på VPS:en**: Caddy måste lämna `Host` orört (det gör
     `php_fastcgi` som standard). Se BA i `docs/SYNPUNKTER.md`.
  2. `geodata.php`: PHP följer inte omdirigeringar själv; varje steg hämtas för sig och
     målet ska vara https på en av vitlistans servrar (`omdirigering()`), högst två steg.
     Värdnamnet prövas, inte hela vitlistans början på adressen, så att en tjänst som
     hänvisar till en annan sökväg på samma server inte slutar fungera. Provat med en kopia
     mot låtsastjänster på localhost, inte mot de riktiga tjänsterna. Se BB.
  3. `lasProjektbyte(på)` i `app.js` sätter `state.skapar` och låser Nytt projekt, Öppna
     projektfil, Läs in igen, Importera skiss och de andra projekten i listan från att
     Skapa startar till `finally`. `bytetLast()` stoppar `nyttProjekt`, `oppnaProjektfil`,
     `oppnaFranDb`, `laddaSkiss` (också från cad-apa) och Ta bort av det öppna projektet,
     med ett besked på projektets statusrad (`visaProjektbesked`, står kvar sex sekunder).
     Prov i `projekt_test.py`. Se BC.
  Testdatan byggdes utan GDAL med en liten ersättare för `osgeo` ovanpå rasterio (utanför
  repot); enhetstesterna, gränssnittstestet i alla tre teman, projekttestet,
  fastighetsnamnstestet och mobiltestet är körda. **Kvar ur rapporten**: punkt 4–11 under
  *Väntar på besked* (ägaren har inte sagt något om dem), och listorna till apps- och
  cad-apa-projekten, som ska tas i de sessionerna. **Nästa version** är 0.14.0, sol på
  fasaderna; dela gärna upp Skapa-flödet först (punkt 7).

- **0.13.2** 19 november: licensbytet till AGPL-3.0-or-later och avsnittet
  Stöd utvecklingen på Om-sidan, efter `docs/LICENS.md` (samma beslut som i
  cad-apa 0.12.5.4). Länken *Källkoden* (`js/kalla.js`) får commiten inskriven
  av `publicera-vps.yml` och `release.yml`. `THIRD_PARTY.md` heter nu
  `THIRD-PARTY.md`. Inget nytt i kartan. Kvar för ägaren: CLA Assistant,
  juristen och Swish (se `docs/LICENS.md`). Gränssnittstesterna med testdata
  kördes inte (testmiljön saknade GDAL och copclib för testdatan); sidorna är
  provade i Chromium utan fel och skärmbilderna av Om-sidan är kontrollerade.
  Efteråt (samma dag, bara dokument): CLA.md märkt som utkast, med Agrell
  Arkitektur AB genom sin firmatecknare som avtalspart. **Nästa version** ska
  ta med grenen `qr-ruta`: en platshållare för Swish-QR:n i Stöd utvecklingen
  på `om.html`, och copyrightraden `Agrell Arkitektur AB` i alla källfiler
  (bolagsformen, se `docs/LICENS.md`). Den är inte publicerad. Slå ihop den
  med versionsgrenen och skriv båda i CHANGELOG.

- **0.13.1** 19 november: flytten är klar. `cadApaUrl` är
  `https://cad-apa.danaid.cloud/` (cad-apa godtar redan
  hojdkurvor.danaid.cloud i `site.ts`). FTP-publiceringen är borttagen; appen
  publiceras bara på VPS:en. Den gamla adressen stängs av helt, utan
  omdirigering och utan varning (ägarens beslut: ingen publik än), med Actions
  → *Stäng av webbhotellet*. Taggar och releaser skapas av `release.yml` vid
  varje push som ändrar `js/version.js`. AX: *Hämta från kartan* vid Projekt
  eller fastighet. Inte testad av ägaren (AÄ, AÖ).

- **0.13.0** 18 november: projektfilen, etapp 1 och 2 i `plan-projektfil.md`
  (claude.ai-projektet). Projekt i IndexedDB med autospar, Senaste projekt,
  Nytt projekt, projektfil `.hojdkurvor` (zip med `projekt.json` och
  `bilagor/`), dra-och-släpp, projektfilen i nedladdningszippen, frågan när fil
  och webbläsare är oense, flera flikar, flytt från sessionStorage. Formatet i
  `docs/PROJEKTFIL.md`. Dessutom AG: skissens DXF har väggar och tak (3DFACE).
  Testresultaten 18 november (AA, AD, AE, AG, AH, AI) är införda i
  `docs/SYNPUNKTER.md`; 3D på telefon är inte längre aktuellt. Enhetstester
  gröna, gränssnittstestet och `projekt_test.py` godkända i alla tre teman,
  mobiltestet godkänt. Inte testad av ägaren (AZ, AÅ).

- **0.12.2** 17 november: skuggstudien i platsanalysen på ett A3-blad med ram
  och ritningshuvud, husens fotavtryck och skissade volymer som linjer i
  skuggrutorna (båda skugg-PDF:erna). `docs/SYNPUNKTER.md` har fått löpnummer
  (AA, AB …) och är grupperad efter version. Ägarens namn är borttaget ur
  dokumentationen; skriv det inte i repot (se CLAUDE.md). Synpunkterna går med
  e-post från VPS:en (FLYTT.md steg 5, klart). 0.12.1 är provad: soldiagrammet
  med horisont fungerar.
- **0.12.1** 17 november: inkorgen 17 november utom fastighetsnamnet (står kvar
  i inkorgen). Soldiagrammet med horisont, platsanalysen i zip:ens rot,
  solbladet på A3 med ram, ingen DXF för skuggor, lutning och skyfall. Se
  avsnittet nedan. Enhetstester gröna, gränssnittstestet godkänt i alla tre
  teman, mobiltestet godkänt. Publiceras på båda adresserna.
- **0.12.0** 15 november, publicerad samma dag på agrellarkitektur.se/terrang/:
  inkorgen 1–15 november. Byggt: lutning och skyfall
  som JPEG + jgw och vektor-PDF, samlad DXF i roten, vägytorna märkta som
  beräknade och mer utjämnade, Punkt och radie, dra i ramen, lasso i 3D-vyn.
  Sorterat till planerna (se `docs/SYNPUNKTER.md`): eget bildunderlag
  (projektfilens bilagor), skissvolymer ur inskannat underlag, html-visaren och
  DXF med xref/ortofoto. Appen heter bara **Höjdkurvor**; flytten till
  `hojdkurvor.danaid.cloud` är förberedd i `docs/FLYTT.md` men inte gjord.
  Enhetstester gröna, gränssnittstestet godkänt i alla tre teman, mobiltestet
  godkänt.
- **Versionsplanen flyttades ett steg** (15 november): 0.12.0 blev inkorgen,
  projektfilen blir **0.13.0** och sol på fasaderna **0.14.0**. Planerna i
  claude.ai-projektet (`plan-projektfil.md`, `overlamning-solanalys.md`) är
  uppdaterade. Rättelser efter testet blir 0.12.x.
- **0.11.0** 30 oktober (gren `v0.11.0`): fyra synpunkter i
  inkorgen 30 oktober, alla inarbetade (inkorgen är tom):
  1. bilvägar och gångvägar var för sig (filer, kartlager, 3D-lager, utskrift,
     `slag` i platspaketet),
  2. utkast till vägytor med bredden mätt i ortofotot, utan AI,
  3. dölja och rätta enskilda träd och dölja hus i 3D-vyn,
  4. ortofotot till cad-apa i full upplösning och träden med art, modell och
     de detaljerade modellerna (`tradmodeller`).
  Se avsnitten nedan. Enhetstester gröna; gränssnittstestet godkänt i alla tre
  teman och mobiltestet. Inte testad av ägaren; listan står under *Att
  testa* i `docs/SYNPUNKTER.md`.
- **0.10.1** 30 oktober: ortofotot i platspaketet. Nedskalningen till 4 096 px
  togs bort i 0.11.0.
- **0.10.0** 29 oktober: modellera volymer i 3D-vyn, egen takform per
  befintligt hus och stiliserade träd. Inte testad av ägaren än.
- **0.9.0–0.9.2** (29 oktober): skuggor, konturer, färger, ögonhöjd, bilder,
  takformer ur laserdatan. 0.9.2 är provad på Windows: taken ser
  generellt bra ut.
- **0.8.1** godkänd på Windows 27 oktober. iPhone (två fingrar i 3D) är
  fortfarande inte testad.

## Publik visning (0.17.10)

Lantmäteriets beslut 21 december 2026, **LM2026/189237**, beviljar alla tre kompletteringsansökningarna: Fastighetsindelning
Nedladdning, vektor (tidigare LM2026/156925; ändamål 2 § 4 FRL), Byggnad Nedladdning, vektor (LM2026/157274; art. 6.1 f
GDPR) och Ortofoto Nedladdning (LM2026/157277; art. 6.1 f), med UpCloud Oy som extern lagring. Det som beviljades är
blanketterna som de skickades in, och allt i dem är åtaganden; Lantmäteriet kan göra stickprov och återkalla beslutet.
Beslutet och de stämplade blanketterna ligger som PDF i claude.ai-projektet och gäller om något skiljer sig. Planen är
`plan-publik-visning.md`, bakgrunden `ansokan-lantmateriet-publik-visning.md` (båda i claude.ai-projektet).

**Historik i korthet:** ansökningarna 4 december avslogs samma dag enbart för lagringen hos One.com (amerikanskt
fotavtryck i ägarkedjan, VPS i Leipzig, personal utanför EU med åtkomst). Ingen överklagan. Nya ansökningar med
UpCloud Oy (finskt, privatägt, datacenter SE-STO1, inga underbiträden, åtkomst bara från EU, säkerhetskopior i
Stockholm; skriftligt besked 16 december) skickades 17 december och beviljades 21 december.

**Var delarna ska ligga:**

- **PU-proxyn** på en egen VPS hos UpCloud i Stockholm. Bara den: Höjdkurvor i övrigt, `geodata.php`, `stac.php`,
  `synpunkter.php` och `bibliotek.php` ligger kvar hos One.com (apps.danaid.cloud). Serveruppsättningen i
  agrellarkitektur/apps, klienten här.
- Webbläsaren frågar proxyn direkt (egen adress), aldrig via One.com. Systemkontots inloggning ligger som hemlighet
  på UpCloud-servern och lämnar den aldrig.
- Dagens väg med besökarens eget konto finns kvar oförändrad: webbläsaren hämtar från dl1.lantmateriet.se och sparar i
  IndexedDB (30 dagar). Kontrollerat i 0.17.7: inget PU-data passerar One.com den vägen, utom kontrollsumman i
  biblioteket (K2 i granskningen 10 december, se JL och JF).

**Regler tills JV är klar:** inget PU-data visas för besökare utan konto; inget PU-data hos One.com, inte i loggar eller
säkerhetskopior; inga lösenord eller nycklar för systemkontot i något repo. Fastighetsgränser i hela utsnittet,
högst 4 km² (JM), sedan Lantmäteriet beviljade kompletteringen 23 december (LM2026/195389).

**Ordningen (planen):** ägaren beställer servern och kontrollerar systemkontot → proxyn (urval, attribut,
ytkontroll, spärrar, cache, gallring) → läget utan konto i appen, upplysningen före nedladdning, märkningen i alla
filer, kontroll av biblioteket och snäpp → texterna (intresseavvägning, registerförteckning, integritetstext) →
kontrollen JV och ägarens prov.

**Gjort 21 december** (grenen `v0.17.10`, se *Läget* överst): servern är beställd och grundinstallerad
(`overlamning-upcloud-server.md` i claude.ai-projektet), proxyn och läget utan konto är byggda och prövade, serverns
uppsättning ligger på grenen `pu-proxy` i apps. Kvar: texterna och ägarens prov.

**Så fungerar läget utan konto:** `Pu.aktiv()` (`js/pu.js`) kräver `puProxy` och antingen `puOppen` eller
provnyckeln i `localStorage` (`hk-pu-prov`, sparas av `?puprov=…`). Proxyn är också stängd utan provnyckeln
(`PU_OPPEN=0`). `lasSkapaVal` sätter `kor.pu` när inloggningen saknas; `planeraSkapa` gör `kor.auth` till proxyns
huvuden (`Terrang.huvud` i `karna.js` tar Basic-sträng eller huvuden) och `kor.hojdOpt` till `{ urlFor: Pu.hojdUrl }`.
Laserdatan får `urlFor: Pu.laserUrl`. Stegen för byggnader, fastigheter, marktäcke och ortofoto har en
gren för `kor.pu`; `kor.puProdukter` samlar vilka produkter som kom med, och `forberedZip` sätter `state.puMarkning`
(sparas också i `senaste.puMarkning` för inlästa resultat). Testservern + proxyn: `test/pu_test.py`.

## 0.17.8

- **Archicads koordinater** (`Archicad.ram`): de lokala axlarna (nollpunkt, vridning) med origo i utsnittets nedre
  vänstra hörn i de lokala axlarna, A = `archicad.origo.lokal`. Utan vridning och med standardnollpunkten är A = 0.
  Skälet: Archicads textur börjar i projektets origo (steg 0), och ortofotot måste börja där. Survey point i origo med
  `franAc(0, 0)` och Z0. Med vridning blir A ≠ 0 och de lokala DXF-filerna ligger förskjutna; det står i `LAS_MIG.txt`,
  info-filen och skriptets rapport. Alternativet (survey point utanför origo, `positionInProject`) är inte provat i
  steg 0.
- **Nord**: `nord = radians(90 − vridning)` (kartans nord, ägarens besked). `sannNord = radians(90 + konvergens −
  vridning)` med platspaketets tecken på `sannNord` (= `konvergens`, samma som `Terrang.nordpilar`); planens formel
  `90 − sannNord − vridning` hade motsatt tecken på konvergensen. Används bara i rapporten.
- **TIN** (`Archicad.tin`): RTIN (högerställda trianglar, som Martini) på rutnätet utökat till 2^k + 1 med kanten
  upprepad; felet räknas rekursivt (ingen koordinattabell), punkterna samlas med en felgräns per nod (tomten 0,05 m,
  utanför 0,25 m, `tomtMask` med 10 m marginal) och en gemensam faktor som bisekteras tills punkterna ryms i taket.
  Konturen är rutnätets kant förenklad med samma gränser (Douglas–Peucker på höjden). Archicad trianglar själv, så
  bara punkterna skickas; deras fel kan vara något större än RTIN:s. 1 001 × 801 noder tar cirka 0,1 s i Node.
  Tomten: fastigheten som heter som projektet, annars den vid utsnittets mitt (`archicadTomt` i `app.js`).
- **Vatten** (`Archicad.vattenYtor`): ett rutnät över utsnittet (0,5–1 m), OSM först (öarna), marktäckets ytor bara
  där OSM inte redan har vattnet (> 30 % överlapp), klippta stränder med `Platsanalys.fyllKlipptVatten` (exporterad),
  sammanhängande ytor (4-grannar) spårade med `kurvorForNiva` och hållna inom utsnittet, nivån = medianen av
  markmodellen i ytan. Utan Skydd hämtar steget OSM-vattnet för utsnittet + 50 m. Strandlinjen bara med Skydd.
- **Byggnader** (`archicadModeller` i `app.js`, `Archicad.modell` och `ytorAv`): som `sektionsKroppar` men ett hus i
  taget; trianglar i samma plan (normal inom 0,5°, avstånd inom 1 cm) slås ihop till ytor med hål, så att Archicad
  inte ritar triangelkanterna (Tapirs `edgeOverrides` fungerar inte, enligt schemat). Skissens kroppar har `roll`
  `skiss`, omgivningen `omgivning`, kroppar som ersätter hus `befintlig`.
- **Ortofotot**: canvasen ritas om med `setTransform(...Archicad.bildAvbildning().matris)`, högst 8 192 px, vitt utanför.
- **Paketet** (`Archicad.paket`): platspaketet utan `terrang.rutnat` och `ortofoto.bild`; nya fält i
  `docs/UTBYTE-CAD-APA.md` (*Platsen för Archicad*). `platspaket(s)` i `app.js` tar nu det senaste som argument (i Skapa
  är `state.senaste` inte satt än).
- **Panelen**: kryssrutan `input[name=format][value=archicad]` under Terräng, raden `#archicad-rad` med
  `#archicad-punkter` (sparas i inställningarna som `archicadPunkter`) och `#archicad-hjalp`, som syns bara när rutan är
  ikryssad (`visaArchicadRad`, också i `sammanfatta`). Ritprogrammet Archicad kryssar i den. Ingen ändring av
  projektfilen (formatvalen sparas som förut).
- **Skriptet** (`archicad/Hojdkurvor_las_in_platsen.py`): anslutningen och `eid()` som i testskriptet. Ordning:
  våning 0 (`GetStories`; höjderna räknas från dess nivå), lagren (nya skapas, `HK Proxies` dolt), elementen med
  `hojdkurvor.id` på HK-lagren tas bort (inte `HK Proxies`/`HK Träd proxy`), `SetGeoLocation` och `SetPlaceSettings`,
  ortofotot (`Hojdkurvor/hk_ortofoto_<projekt-id>.jpg`) och ytorna `HK Ortofoto`, `HK Mark`, `HK Vatten`, meshen
  (referensplanet 1 m under lägsta punkten, punkterna relativt det, kjolen 1 m; kontrolleras med `Get3DBoundingBoxes`
  och skapas om med referensplanet på 0 om höjden inte stämmer, eftersom det inte är provat), kurvorna (polylinjer,
  höjdtext på hela meter), morferna (`basePoint` 0, Solid om varje kant har två ytor), fotavtrycken, gränserna,
  gränspunkterna (kryss), beteckningarna, `HK Trad` (testskriptets GDL med `DEFINE MATERIAL`; föräldern provas
  *Modellelement*, *Model Element* …), träden, plattorna (`referencePlaneLocation: Top`, nivån + 2 cm), strandlinjen,
  stompunkterna, licenstexten på `HK Info` och `SetProjectData` (`hojdkurvor/plats`). Rapporten bredvid
  `plats.json` (eller zip-filen). Filen väljs med tkinter (som Tapirs inbyggda skript), annars den senaste zip-filen i
  Hämtade filer med `archicad/plats.json`; `--plats` och `--ingen-dialog` för testerna.
- **Inte gjort** (steg 3 och senare i planen): paletten (`ShowScriptUI`), proxybytet, lagerkombinationerna,
  renoveringsstatus, klassificering och egenskaper på husen, referensnivån *Havsnivå*, vägarna.
- **Prov**: `test/data/tapir-2.2.0-schema.json` är ett utdrag ur Tapir 2.2.0 (MIT, `LICENSES/tapir.txt`) med de 24
  kommandon skriptet använder; `archicad_test.py` prövar varje anrop mot det (`additionalProperties: false` fångar
  felstavade fält). Kommer skriptet att använda fler kommandon: lägg till dem i utdraget (skriptet som gjorde det
  läste `docs/commands/*.json` och `CommonSchemaDefinitions.json` i taggen 2.2.0 och tog bort `description`, men inte
  egenskaper som heter så).

## 0.17.7

- **Biblioteket på servern**: `bibliotek.php` läser `bibliotek-config.php` i mappen ovanför appen (`/srv/apps/www/`)
  eller i appens mapp (`/srv/apps/www/hojdkurvor/`); publiceringen skickar aldrig `*-config.php` och tar aldrig bort
  den. Filen: `<?php return ['nyckel' => '…', 'mapp' => '/srv/apps/data/hojdkurvor'];`. Mappen ska vara skrivbar för
  PHP-processen och ligga utanför appens mapp (rsync `--delete` tar annars bort databasen). SQLite om pdo_sqlite finns
  (`bibliotek.sqlite`), annars `bibliotek.json` med `flock`. `kort()` i stället för `mb_substr` om mbstring saknas.
  Kontroll: `GET bibliotek.php` ger `{ uppsatt, lagring, antal, fel }`. Skriva kräver samma värdnamn i
  `Origin`/`Referer` som `Host` (som `synpunkter.php`), JSON och `X-Bibliotek-Nyckel`. Rimlighet: läge i Sverige,
  högst 1,5 km, 200 kroppar, 1,5 MB. Svar på `?bbox=` cachas 60 s. **Om Caddy bara släpper igenom vissa PHP-filer**
  måste `bibliotek.php` läggas till i `drift/apps.caddy` (agrellarkitektur/apps); inte kontrollerat (repot är privat).
- **Klienten** (`js/bibliotek.js`, `Bibliotek`): `normFot` (decimeter, moturs, från minsta hörnet), `kontrollsumma`
  (SHA-256 av `hk1:` + hörnen, 32 tecken, `crypto.subtle`), `overlapp` (rutnät 60 × 60 över det gemensamma),
  `matcha(modeller, hus)` (summa, annars överlapp ≥ 0,5 åt båda hållen eller huset ≥ 0,9 under modellen), `forBibliotek`
  (kropparna till SWEREF 99 TM med `Projekt.flyttaVolym`, utan förslag, lås, mått, entréer, kalla, bibl; fotavtrycket
  ur `Kropp.union`, den största ringen), `iZon` (nya id med länkarna och `pa` omskrivna, `roll: 'omgivning'`,
  `status: 'befintlig'`, `bibl`, `kalla` = husens id med komma), `kallrad`, `hamta`, `skicka`.
- **`kalla` med komma** (en modell kan ersätta flera hus): `Kropp.ersatta` delar på komma. Andra ställen jämför bara
  `kalla != null`.
- **app.js**, blocket *Biblioteket* efter Ersätt: `state.omgivning = { lage, val }` (sparas som
  `inmatning.omgivning`, läses i `oppnaProjekt`, rensas i `Projekt.las`), `state.bibl = { status, modeller, traffar }`.
  `hamtaBibliotek(byggAlla, epsg, r)` räknar kontrollsummor bara för hus nära en modell. `tillampaOmgivning()` lägger
  in eller tar bort kropparna efter valet (valet per hus går före projektets; en egen kropp med `kalla` på huset går
  före `anvandarskapad`, men ett val för huset tar bort den). Skapa: `bibliotekISkapa` i `skapaByggnader` efter
  `Byggnad.hojder`, före `Kropp.ersatta`, så att analyserna räknar med det valda; `kor.volymer` byts. Inläst resultat:
  `hamtaBibliotek` i `visaInlastResultat`. `visaAlternativ3d` (lapparna, `vy3d.alternativ`), `visaHusModell` (raden
  Modell i husets panel), `visaBiblVald` (rutan i Skissa), dialogen `#bibl-dialog` (namnet och nyckeln i localStorage).
  Källraden: `omgivningKalla` till `Situationsplan.pdf` (raden i slipsen), `kallor` i Skriv ut i skala och
  platsanalysbladet, `OMGIVNING UR BIBLIOTEKET` i info-filen. Testkrokar `TERRANG_TEST.bibliotek()`, `.omgivning()`,
  `window.TERRANG_BIBLIOTEK`; testservern svarar som `bibliotek.php` med nyckeln `bibl-test`.
- **Projektfilen**: `bibl` på kroppen (`{ id, version, namn, av, licens, datum }`) och `inmatning.omgivning`
  (`{ lage, val: { husid: 'standard' | 'bibl:<id>' } }`). Inget i formatet tas bort, så `Projekt.VERSION` är kvar på 2.
- **Planvyn**: `hittaSnapp` fäster mot `S.spok` (det ursprungliga läget när man drar, `drag.orig`), ritat med
  `.pv-ursprung`; Flytta/Kopiera i steg `mal` utesluter inte den egna gruppen (originalet står kvar). `.pv-axellas` och
  `.pv-opband.pv-las` (orange) när riktningen är låst; `S.spokLas` när man drar. Muren: ett klick inom 6 px från den
  senaste punkten avslutar (`klarLinje`), dubbletter tas bort.
- **3D-vyn**: `lasMat` (orange) i `malLapp`; `ritKlick` avslutar på den senaste punkten inom 7 px; `kantNara` provar
  husen vid marken och takfoten (`fastaMal[].z`), linjer som går utanför bilden (`framfor`), och vid ett klick på ett hus
  (`husLager`) eller marken närmaste vägg eller gräns inom 3 respektive 2 m. Murens och skivans konturer med
  `V3.kanter(mesh, { vinkel: 40 })` (förut 1°, därav trianglarna i den valda konturen). `andraVald({ sockel })`,
  FG-linjen i våningsslingan (`k = 0`). `alternativ(lista)` och `markhojd(x, y)` i API:t.
- **Kroppgeo**: `topp: 'segment'` (vågrät per sträcka, högsta marken längs sträckan + höjden).
- **Sol på fasaderna** (`fasadsolblad.js`): `synsT` med `NUDD` (3 cm åt sidorna) och `grans` (bisektion, 12 steg)
  mellan proven, så att en kontur slutar där den går in bakom en kropp.
- **Situationsplanen**: `ram()` ger `falt` (kartan), `slips` och `hel`; centrum mitt i kartan. `rama` ritar slipsen med
  norrpil och skalstock överst, upplysningen (krymper ned till 5 pt om det blir trångt), koordinatlistan (högst 22 rader
  per spalt), teckenförklaringen och ritningshuvudet. `rutor()` ger inga rutor längre. Kurvsiffrorna: `va: 'bottom'`,
  0,3 mm upp på den högre sidan, ungefär var 60:e mm (`antal = round(tot / 60 mm)`), inte inom 4 mm från ramen; i DXF:en
  flyttade upp en halv texthöjd. `ruta: true` (vägnamnen) ger en vit kontur runt tecknen (`renderingMode: 'stroke'`),
  inte en vit ruta; samma i `Utskrift` över bakgrundskarta och ortofoto.
- **Smartmenyn**: drag i `.pv-sm-rubrik` (pekarhändelser på `el`, inom behållaren).
- Gränssnittstester körda för 0.17.7: `bibliotek_0177_test.py` (nytt), `rattelser_0176_test.py`, `skissa_01751_test.py`,
  `smartmeny_test.py`, `planverktyg_test.py`, `situationsplan_test.py`, `planvy_test.py`, `skissa_0175_test.py`,
  `projekt_test.py`, `fasadsol_test.py`, `ui_test.py`, `mobil_test.py`, `rattelser_0172_test.py`, `skissa3d_test.py`,
  `export_0173_test.py` (temat ritning).

## 0.17.6

- **HMK** (`js/hmk.js`, `Hmk`): `FARG`, `BREDD`, `kurvBredd(lager, h)`, `kurvVinkel(a, b, hojdVid)` (överdelen mot
  högre höjd; utan höjder läsbar), `deklaration({ laserDatum, fastighetDatum, fastigheter, byggnader })`, `vagnamn(linjer,
  ruta)`, `satVal`/`val` (transparens, svartvitt, tradfarg). `app.js` sätter valen ur `#hmk-transparens`,
  `#hmk-svartvitt`, `#tradfarg` (localStorage `terrang-hmk`). Situationsplanen: `FARG` skrivs över ur Hmk när modulen
  finns, `underlag.hojd` (markhojdVid) och `deklaration` i data, `underlag.ruta` räknas ur ramen för vägnamnen (lager
  `VAGNAMN`, `SITPLAN_VAGNAMN`), strandskyddets yta ur `strand.zoner.yta100` (slutna ringar ur avståndsfältet med en ram
  runt om, `Platsanalys` `strandZoner`), `R.kryssVisas` för teckenförklaringen. Utskrift: `lager.hojdVid`,
  `titel.laserDatum`/`fastighetDatum`. Platsanalysbladet: `opt.ortofoto` (`ritaOrto`), naturens yta bara med
  transparens. `senaste.laserDatum` och `senaste.fastighetDatum` (ur `Kommunfil.listaSparade`, som nu har `andrad`).
- **IfcMapConversion** (`ifc.js` `grund`): `IFCPROJECTEDCRS('EPSG:…')` och `IFCMAPCONVERSION` när `opt.epsg` finns; den
  lokala filen med nollpunkten, Z0 och `Terrang.lokal.vrid` som x-axelns riktning. `epsg` i alla `ifcOpt` i `app.js`.
- **3D-vyn**: `startaMalFlytt(id, bas, { kopiera })`, `malPunkt` (Shift, `M.las`), `klarMalFlytt`, `malLapp`; Shift i
  `opTangent` låser riktningen där pekaren är; en längd och Enter i `opTangent`. `hornPunkt(v, i)`: −1 mitten, 100 + k
  pelarens kontrollpunkt k (`Kropp.styrpunkter`). `visaUrsprung` ritar kanterna ur `byggVolym` (taket). `ritaFastPunkter`
  och lappen ritas om i `uppdateraOverlagg` (punkterna följer vyn). `valdKonturMat` med djup och `valdDoldMat`
  (depthTest false, 0,28). `kanterAv` med 40° för mur och skiva (inga trianglar). `kantNara` tar närmaste sidan på en
  träffad yta. Murens meny i `meny3d` (`kx.varld`, `kx.pt`), `fortsattMur` och `ritning.fortsatt` i `klarRitning`.
  Dubbelklick återställer inte vyn.
- **Kropp**: `styrpunkter(v)`, `satPunkter`, `murSegment`, `oppnaMur`, `murNyPunkt`, `murBage` (radie med tecken per
  sträcka i `primitiv.bagar`; `Kroppgeo.bagUt` delar bågen i bitar om högst 10° före murKant), `vridNock(v, halvt)`.
- **Planvyn**: Ortho av (`S.ortho: false`); knappen startar `riktn` med `S.orthoVal`. `lasRiktning(op, p, shift)` för
  Flytta och drag, Shift i `tangent`. `slutFlytta` med `op.kopiera`. Pelarens kontrollpunkter `data-styr` och
  `.pv-pelarruta`; `kontextVid` tar dem för en vald pelare och hoppar över pelarnas sidor. Murens meny före pelarens i
  `menyFor`; `fortsattMur`, `S.fortsatt` i `klarLinje`. Ingen entré på mur, skiva och pelare. `opt.kroppAvHus`
  (`app.js` `kroppAvHus`, utbruten ur `ersattHus`). Listan i `<details data-listruta>` (`S.listaOppen`), också under 04
  (`#volymlista-ruta`).
- **Situationsplanen**: murar har inga numrerade hörn (`numreradeHorn`).
- Gränssnittstester körda för 0.17.6: `rattelser_0176_test.py`, `skissa_01751_test.py`, `situationsplan_test.py`,
  `planverktyg`, `smartmeny`, `planvy`, `skissa_0175`, `skissa3d`, `rattelser_0172`,
  `export_0173`, `projekt`, `fasadsol`, `mobil`, `rattelser_0168`, `las`, `resultat`, `fastighetsnamn`, `rattelser_0167`,
  `rattelser`, `skapalogg`, `ui_test` (temat ritning).

## 0.17.5.1

- **Punkterna att fästa mot** (`vy3d.js`, efter `pixel`): `fastPunkterFor(v)` ger hörn (golv och takfot), mitten av
  sidorna och kroppens mitt; runda kroppar mitten och fyra punkter, mur/skiva/polygon sina punkter. `hornNara(e, utom)`
  söker dem på alla kroppar utom `utom` och på `spokPunkter` (det ursprungliga läget) inom 12 px och ger `{ p, namn, typ,
  text }`. `visaUrsprung(start)` ritar ögonblicksbilden streckad (`spokGrupp`, `spokLinjeMat`) och fyller `spokPunkter`;
  `visaFastPunkter(e, utom, aktiv)` ritar punkterna på kroppen under pekaren i `punktLager` (`.vy3d-fastpunkt`).
  `flyttaGrupp` lägger startlägets fotavtryck som mål för `V3.snapp` (mot 'ursprungligt läge').
- **Konturen** (`ritaSkiss`): den valda gruppens kanter som `LineSegments` med `valdKonturMat` (`depthTest: false`,
  `renderOrder` 20). Dolda pelare ritas som spöken med `userData.dold` = 'i,j'; `skissKlick` visar en med `andraVald({ visa })`.
- **Vrid mot linje** (`startaVridLinje(id, sida)`, `vridOp.linje`, `kantNara`, `vinkelMotLinje`): A eller smartmenyn.
- **Pelarraden** (`Volym3D.pelarrad(volymer, id, { nx, ny, ax, ay, dolda }, nyttId)` → `{ volymer, id }`, `doldaPelare`,
  `likaPelare`, `arPelare`): pelarna byts ut, länkas i en kedja och behåller id på samma plats. Origo räknas ur den
  valda pelaren (`radAxlar`). `andraVald` i 3D-vyn tar `form`, `rad`, `dolj` och `visa`; planvyn har `pelarRad(k, ny)`,
  en egen panel (`data-pf`, `data-pr`, `data-pm`) och meny. Ta bort tar hela raden; Kopiera tar bort `rad`.
- **Pelaren på planen**: `Situationsplan.ritning` lägger pelarna som ytor med `fyll: 'pelare'` (lager `PELARE`); `matt`,
  `numreradeHorn` och `etiketter` hoppar över pelare (och mått och text för murar). Planvyn ritar dem i `ritaEnhet`.
  Gårdar: `friDel` lägger texten mitt i den bredaste längan när mitten hamnar i ett hål, och `utanforHal` klipper
  tecknen (krysset) mot gårdarna.
- **Sluten mur**: `primitiv.sluten` → `Kroppgeo` (`b.sluten`, `murKant` runt om, inga ändar, `fotLokalt` en ring med hål).
  `Kropp.ringarFor`/`halFor`/`halIGrupp`: gårdar och murens insida som hål i `skal` och avdrag i `bya`.
- **Spikfiltret** (`Analys.spikar(ra, W, H)`): i `ytsamlare.klar` och `ytsamlareTM.klar` före stängningen.
- **Sol på fasaderna** (`fasadsolblad.js` `axonometri`): `streck` utan djup; `skyms(p)` med förfiltrering på trianglarnas
  rutor i projektionen; `linjer` ritas efter alla enheter, numren (`nummerAtt`) sist.
- **Vinklarna**: `Volym3D.hornVinklar(v)` → `[{ p, vinkel, bisektris, fran }]`; planvyn ritar båge och text
  (`.pv-vinkelbage`, `.pv-vinkeltext`), 3D-vyn lappar (`.vy3d-vinkel`, handtag med typ `vinkel`).
- **Gavelspetsarna**: handtag med typ `spets` (`.vy3d-gavelspets`) på block med gård och tak; klick växlar
  `primitiv.gard.gavlar["su,sv"].x|z`.
- **Laserdatan** (`data.yta` = ytmodellen med husen, `{ W, H, s, x0, y1, dsm }`, byggd i `app.js` ur `senaste.yta`
  dtm + ndsm eftersom `dsm` där har ersatta hus bortskurna): `laserHojder(v)` och `laserKant(v, fast, ax, nara)` i
  `draHandtag`; `snappLaser`, L, `api.laserSnapp()`.
- **Innergård till block** (`Kropp.gardForm(b)`): ytterkontur och gård som rektanglar längs husets längsta sida, längorna
  inom 1 m eller 25 % av medlet. `Kropp.franHus` och `ersattHus` i `app.js` använder den.
- **Planvyn**: `Kropp.punkter`/`satPunkt` och drag `typ: 'ppt'` (en ände till den andra sluter muren); `Kropp.satHorn`
  ändrar ett block i den nya modellen som rektangel.
- Gränssnittstester körda för 0.17.5.1: `skissa_01751_test.py`, `skissa_0175_test.py`, `skissa3d_test.py`,
  `smartmeny_test.py`, `planverktyg_test.py`, `planvy_test.py`, `situationsplan_test.py`, `rattelser_0172_test.py`,
  `export_0173_test.py`, `fasadsol_test.py`, `projekt_test.py`, `mobil_test.py`, `rattelser_0168_test.py`, `ui_test.py`
  (temat ritning).

## 0.17.5

- **Paletten** (`js/palett.js`): `BAS` (block, cylinder, manghorn, sfar, polygon, mur, pelare, yta; `ritas` = klick,
  linje eller yta), `TAK`, `VERKTYG` (med `vrid`), `knappar(lista, attr, { av, pa, tips })`, `ikon`, `mall`. 3D-vyns
  panel har bara behållarna `[data-palett=bas|tak|verktyg]` i `index.html`; `app.js` fyller dem före lyssnarna.
  Planvyns takpalett tar ikonerna ur `Palett.ikon` (förut ur 3D-vyns DOM).
- **Smartmenyn** (`js/smartmeny.js`): `Smartmeny.skapa(behallare)` → `{ el, oppna(meny, sx, sy), stang, oppen, meny }`.
  `andrat(el)` anropas vid `change` och vid Enter i ett fält (inte båda: `hanterad`). `data-fokus` på ett fält ger det
  fokus när menyn öppnas. Planvyn använder den sedan 0.17.5 (förut egen kod i `oppnaMeny`).
- **3D-vyn** (`vy3d.js`, blocket *0.17.5* före kortkommandona): `startaRitning(bas)` / `klarRitning()`,
  `startaVrid(id, c)` / `vridKlick`, `startaMalFlytt(id, bas)`, `meny3d(kx)` med `kx = { typ: 'horn'|'sida'|'kropp', id,
  i, h, axel }`, `flyttaText`, `vridText`. Pekarens flöde: `skissNed` släpper klicket när något pågår, `skissFlytt` →
  `opFlytt`, `skissKlick` → `opKlick`, dubbelklick → `skissDubbel` (avslutar ritningen; dubbelklicket som avslutade
  återställer inte vyn). Tangenterna: `opTangent` (siffror, Enter) i fångstfasen; R startar Vrid. `api`: `vrid(id, c,
  ref, mal)`, `pagar()`, `smartmeny(kx, sx, sy)`, `flyttaText(id, bas, text)`; `nyVolym({ bas: 'mur'|'yta'|'polygon',
  pts })` skapar direkt. `meddelaSkiss` skickar `{ typ: 'besked', text }` som `app.js` visar i `#vy3d-hjalp`.
- **Volym3D.nyKropp**: `BASFORMER` har `pelare` (cylinder 0,3 m, 3 m, `slag: 'pelare'`, `form: 'fyrkant'` ger block),
  `mur` (1,2 m, 0,2 m), `yta` (0,3 m) och `polygon` (3 m). Mur, yta och polygon tar `mall.pts` i zonen.
- **Kropp**: `pelare(v)`, `ejByggnad(v)`; `normalisera` behåller `slag: 'pelare'`; `bya`, `byaMedHus`, `bta`,
  `harFasader` och `skal` hoppar över dem.
- **Planvyn**: `valjBas`, `aktivBas`, verktygen `form` och `linje` (inte i verktygsraden), `klarForm`, `klarLinje`;
  smartmenyn på en rund kropp har Diameter och Höjd (`data-kf`).
- **Panelen i 3D**: `vald-tjocklek` och `vald-topp` för muren (`data-for="kmur"`); pelaren har slaget `kpel`.
- **Hus utan laserhöjd**: `fotavtryckHus` till `Vy3D.visa`, `hus3d` med id `fot-…`; `visaTakpanel` döljer takvalen.
- **Efter testet av 0.17.4**: `Fasadsolblad` hoppar över bitar av skärningslinjerna som skyms (`skyms`, en stråle mot
  betraktaren mot alla kroppars mesh; bitar om 0,25 m). `Ifc.terrang(g, opt)` / `delTerrang` (glesas ut till
  `maxNoder`, 150 000; GlobalId `…:terrang:mark`, samma i den samlade filen), `Ifc.byggnader(lista, { ersatta })`
  skriver kroppar som ersätter hus med `delSkiss` i byggnadernas fil. I `skapaSkissfiler`: kroppar med `kalla` och
  roll omgivning eller status befintlig går till `byggnader/`, resten till `skiss/`. Mappen `topo/` (förut `terrang/`).
- Gränssnittstester körda för 0.17.5: `skissa_0175_test.py` (alla tre teman), `skissa3d_test.py`, `smartmeny_test.py`,
  `planverktyg_test.py`, `planvy_test.py`, `situationsplan_test.py`, `rattelser_0172_test.py`, `export_0173_test.py`,
  `projekt_test.py`, `fasadsol_test.py`, `mobil_test.py`, `ui_test.py` (temat ritning).

## 0.17.4

- **Trädmodellerna i IFC (GV)**: `Ifc.trad` skriver `Trad3D.modell(typ, 'detaljerad')` per träd, skalad (kronan i
  plan, höjden i z) och vriden med `Trad3D.variation` som i 3D-vyn och `fasadsolblad.js`: 3D-vyns (x, y, z) blir
  IFC:s (x·cos + z·sin, x·sin − z·cos, y). Trianglarna delas efter färgen i stam, björkstam och krona
  (`IfcTriangulatedFaceSet`, 'Tessellation', en stil per del). Cirka 11 kB per träd. `opt.modeller = false` ger den
  enkla formen (cylinder och facetterad krona) som förut.
- **IFC-skrivaren** är delad i `nyFil`, `slutfor` och en skrivare per del (`delByggnader`, `delTrad`, `delSkiss`) som
  lägger till i en fil. `Ifc.skiss(volymer, opt)`: en `IfcBuildingElementProxy` per kropp ur `Volym3D.harledd` (med
  `utdragen`), placerad i fotavtryckets mitt vid golvet, egenskaperna `Hojdkurvor_Skiss` (Status, Golv, Hojd,
  Topphojd, Takform, Vaningar, Ersatter_hus); rivs är inte med. `Ifc.modell({ byggnader, volymer, trad }, opt)`: allt
  i en fil med samma GlobalId som i de separata filerna. I `app.js`: `ifcInst(kor)`, IFC:n i `skapaSkissfiler` och
  steget `skapaSamladIfc` efter `skapaSamladDxf` (bara när minst två delar finns).
- **Sektionens träd som block (GW)**: `Sektionsvy.rita` ger `tradlage` (d, z, krona, höjd, form, snitt, djup) för
  varje träd som syns. `Analys.dxfSektioner` sätter in blocken `TRAD_VY_LOV/TALL/GRAN` (`sektionBlock`, ur
  `Tradsymbol.vy`, 1 × 1 m) med skalan krona × höjd (`Dxf` insert har fått `sy`, kod 42) och attributen HOJD, KRONA,
  DJUP. De synliga linjerna ligger på `SEKTION_TRAD_SYNLIGT`, avslaget med negativ färg. PDF:en är oförändrad.
- **Soldiagrammet (GX)**: `Sol.koordText(lat, lon)` (sex decimaler, punkt). `opt.punkt = { lat, lon, plus, text }`
  från `skapaSol` (horisontpunkten, z0 och ögonhöjden; för fler höjder plushöjden). Platsen på en egen rad, punkten och
  höjden under.
- **Konturerna på fasadsolbladet (GN)**: konturstrecken får djupet `min(kanten, biten, hornDjup)` − 0,01, där
  `hornDjup` är den närmaste biten i varje hörn, så att ingen bit intill ritas över halva strecket. Kanter som
  `Volym3D.synligaKanter` stryker (inne i en annan kropp eller mitt på en plan yta) ritas inte.
  `Volym3D.skarningar` ger linjerna där kroppar möts; de ritas i bitar om en meter med djupet − 0,8.
- **Kartorna (GO)**: `Kropp.kartytor(volymer)` = { befintliga, skiss } som ringar per enhet (`skal`); befintliga är
  status befintlig och omgivningen. Används i `Platsanalysblad.ritaVolymer`, `Utskrift` (kartan i skala och
  skuggstudien), med reserv utan Kropp i enhetstesterna.
- **Två gränsmått från ett hörn**: nycklarna `gh|<hörn>` och `gh|<hörn>|2`. `gransVinkelratt(c, gpts, mot, undan)`
  hoppar utan vald sträcka över riktningar inom 30° från måtten som redan går från hörnet (`undan` räknas i `matt`).
  Smartmenyn i `planvy.js` (`menyFor`, hörn) visar ta bort per eget mått och *Mått till en annan tomtgräns härifrån*.
- **Utanför utsnittet**: `utanforUtsnittet(fot, r, 10)` i `app.js`; `stallVolymerPaMarken` och den levande
  uppdateringen av `senaste.volymer` hoppar över kroppar helt utanför, och trädsteget filtrerar `tillampaTrad` med
  `iUtsnitt`. Varningar i statusen.
- **Texterna**: `Situationsplan` `TRAD_NOT` i upplysningen när det finns träd (också i `rutor`, samma `rama`),
  teckenförklaringen *Träd (laserdata, ungefärliga)*; Utskrift *Träd ur laserdata (ungefärliga)*; sektionsbladets not.
- Gränssnittstester körda för 0.17.4: `export_0173_test.py` och `situationsplan_test.py`, `fasadsol_test.py`,
  `planvy_test.py`, `smartmeny_test.py`, `rattelser_0172_test.py`, `planverktyg_test.py`, `projekt_test.py`,
  `resultat_test.py`, `skissa3d_test.py`, `rattelser_0168_test.py`, `ui_test.py` (resultatet under *Läget*).

## 0.17.3

- **Trädsymbolen (DZ)**: `js/tradsymbol.js` (`Tradsymbol`): `plan(sym)` med radien 1 ('ring', 'lov', 'barr'),
  `symbolFor(t, val)` ('art' ger lov eller barr ur `Trad3D.art`), `vyForm`/`vy` för sektionerna (lov, tall, gran; 1 × 1
  m med stammens fot i origo). Valet `#tradsymbol` sparas i `terrang-analys` och projektets `analys.tradsymbol`;
  `tradsymbol()` i `app.js`. Används i `Analys.dxfTrad`, `Utskrift.plan` (`lager.tradsymbol`, också i
  teckenförklaringen), situationsplanen (`underlag.tradsymbol`, `R.trad` i stället för cirklar) och sektionerna.
  Planvyn och kartan ritar fortfarande cirklar.
- **Block (EA)**: `Dxf.skriv(…, { block })` skriver BLOCKS (geometrin på lager 0, ATTDEF) och `typ: 'insert'` med
  skala, vinkel (minus de lokala filernas vridning) och ATTRIB. `Dxf.sammanfoga` tar med blocken en gång. Trädfilerna:
  blocken `TRAD_LOV`, `TRAD_BARR`, `TRAD_RING` (`Analys.tradBlock`), insatta på marken (förut cirkeln på toppens
  höjd), attributen HOJD, KRONA, ART, TOPP, MARK dolda. Situationsplanens DXF har samma block utan attribut.
- **IFC (ED steg 1)**: `Ifc.trad(trad, opt)`: IfcGeographicElement (USERDEFINED, ObjectType Träd) per träd med stam
  (IfcExtrudedAreaSolid, cirkel) och krona (IfcFacetedBrep: ellipsoid för lövträd och tall, kon för gran),
  placeringen i stammen vid marken, egenskaperna `Hojdkurvor_Trad`, GlobalId ur läget i decimeter. `grund` och
  `filhuvud` är utbrutna ur `byggnader`. CSV:n har kolumnen `art` sist (`Analys.artText`, "(gissad)" utan val).
- **Sektionerna (EC)**: `js/sektionsvy.js` (`Sektionsvy.rita`): sektionens koordinater d (längs, åt höger i
  blickriktningen), t (djup, vänster om a→b) och z. Snittet per grupp (huset med väggar och laserns tak i två mesh har
  samma `grupp`, ändarna fogas inom 0,35 m) och klippt till linjens längd. Synligheten med en djupbuffert i (d, z)
  (upplösning 0,04–0,5 m): alla kroppars trianglar klippta till t ≥ 0, terrängen inom siktdjupet (rutnät 1–4 m),
  marken i snittet och snittytorna på djupet 0. Kanterna är veck över 5°, fria kanter och silhuetter för mjuka ytor;
  en bit syns om dess djup är högst det största i 3 × 3 pixlar + 5 cm. Träden skyms men skymmer inget. `markVy` är
  terrängens överkant bakom snittet där den syns över marken i snittet. `sektionsKroppar` i `app.js`: skissens kroppar
  (`Volym3D.harledd`; omgivning och status befintlig räknas som befintlig) och Lantmäteriets hus med höjd
  (`somVolymer` + `Byggnad.takmodell`; med laserns tak utan det platta locket). Gårdar i husen är inte med
  (`harleddPolygon` ignorerar `hal`). DXF-lagren i `Analys.dxfSektioner`, SEKTION_SIKTDJUP i `dxfSektionslinjer`.
  PDF:en: `js/sektionsblad.js` (`Sektionsblad.pdf`), en sektion per A3-blad i största skalan som får plats
  (100–5000), knappen *Öppna PDF* (`PDF_SLAG.sektioner`). `skapaSektioner` är nu async.
- **Siktdjupet**: `s.djup` på sektionen (förvalt `Sektionsvy.DJUP` = 30, högst 300, `sektionsDjup(s)`), i projektet
  (`Projekt.las` rensar), i projektlänken (sjunde fältet i `s`) och i flytten från en gammal version. Kartan:
  streckad linje (`Sektionsvy.siktlinje`) och ett dragbart handtag (`.sektion-djup`, `Sektionsvy.djupFor`), fältet i
  listan (`.sektion-djupfalt`). `planeraSkapa` lägger till området ut till siktdjupet, så att terrängen finns där.
- **Soldiagram på höjd (DY)**: `#sol-hojder`, `lasSolHojder` (höjd över mark eller `+plushöjd`, semikolon, högst
  fem) prövas före Skapa. `skapaSol` sparar horisontens underlag i `horCtx` och räknar `Analys.horisont` om för varje
  höjd; filerna `soldiagram_ÅÅÅÅ_7,5m_svart.pdf` och `…_plus_112,40_…`. Utan horisont blir det en varning.
  `PDF_SLAG.soldiagram` pekar bara på huvudbladet.

## 0.17.2

- **Silhuetten (GC)**: `Kroppgeo.silhuett(mesh, oga)` ger kanterna mellan mjuka trianglar där ögat ligger framför den
  ena ytans plan och bakom den andras; grannarna sparas i meshen (`_mjukaKanter`, inte uppräkningsbar). Testet gäller
  efter affina avbildningar, så `vy3d.js` (`ritaSilhuett`) ger ögat i skisslagrets egna koordinater
  (`skiss.worldToLocal`, med överdriften), en punkt långt bakom kameran i toppvyn. Linjerna (`silhuettLinjer`, i
  `konturer`) räknas om i ritslingan när ögat har flyttat sig och i `ritaSkiss`. `kamerorKlara` skyddar mot att
  `aktivKam` anropas före kamerorna (TDZ). Testkroken `vy3d.silhuett()`.
- **Fasadsolbladet (GD)**: `axonometri` prövar varje bit mot de andra kropparna (`inneI` vid bitens mitt; förut
  hela triangeln vid sin mitt, så en vägg ovanför en lägre kropp kunde försvinna). Bitar med något hörn inne i en
  annan kropp delas till 0,15 m och ritas 0,3 m tidigare (`vidKropp`). `djup` är längs blicken (plan · cos 30° −
  höjd · sin 30°). Konturerna är egna enheter (`typ: 'kontur'`) strax framför den närmaste ändpunkten.
- **Sidorna**: sida 1 är översikterna utan träd (116 mm höga med omgivning, annars 150), med träd och omgivning under
  och `slutsatser(ruta, { omg, mt })` till höger (eller över hela bredden utan omgivning). Korten börjar på sida 2,
  24 per sida. Slutsatserna räknas ur `res.grupper`; inga bedömningar.
- **Omgivningen**: `kor.ytaFasad.dsm` är `Objektval.baraHus(y, utanKroppar, senaste.byggnader)`: marken överallt
  utom inom husens fotavtryck (+0,5 m). Träden räknas bara som kronor i *med träd*. Info-filen säger det.
- **Planvyn (GE)**: en enhet där alla kroppar är omgivning ritas som `pv-kropp pv-hus pv-omghus` med `data-k` (går att
  markera) och inget annat. `Kropp.skal` slår inte ihop omgivning med projektet; `Situationsplan.matt` och
  `numreradeHorn` hoppar över omgivningen.
- **Runda (GF)**: `numreradeHorn` ger bara mitten (`mitt: true`, nyckeln `nr|mitt`) för en enhet med en rund kropp;
  planvyns hörnkoordinater också. Inga `pv-grepp` på en rund kropp. Gränsmåtten är `radiellaGransmatt(c, gpts)`: från
  mitten vinkelrätt mot den närmaste gränssträckan och den närmaste i en annan riktning (|cos| < cos 30°).
- **Nivågränsen (GG)**: `v.nivaHel` (boolean, i projektet och bland fälten som behålls i `app.js`). I
  `nivagranser` är den hela kroppens sidor inne i den andra gränsen; i `etiketter` får den hela kroppen hela sitt
  fotavtryck för FG-texten. Panelens kryssruta `data-f=nivaHel` syns när kroppen har en nivågräns (`harNivagrans`);
  bara en kropp per byggnad är hel.
- **Texten på en sammansatt byggnad**: `etiketter` lägger texten efter skalet (`e.yttre`, `friDel` utan gårdarna) och
  väljer bland sidor inom 2 % av den längsta den som är närmast vågrät. Planvyn ritar för en öppen enhet
  (markerad) den stängda enhetens texter en gång per skal (`stangdaEnheter`, `ritadeSkal`), så att nycklarna
  (`<enhet>|et|k`) är desamma som på ritningen och texten går att dra.
- **Ramen**: `Vy3D.visa` tar bort klassen `skissar` från ytan när vyn öppnas.

## 0.17.1

- **Handtagen (FT)**: `tillSkarm` i `vy3d.js` anropar `updateMatrixWorld()` på kameran före projektionen; förut låg
  ikonerna och handtagen en bild efter (kamerans matris uppdateras annars i `renderer.render`). `handtagFor` sätter
  sidornas handtag mitt på väggen (`golv + takfot / 2`) och lägger till `{ typ: 'horn', i }` per hörn (högst 8).
  `placeraHandtag` döljer en sida vars normal vetter bort från kameran och vrider pilen (`PIL`, klassen `pil`) efter
  axelns riktning på skärmen. Höjdens handtag syns inte i toppvyn, och en kropp som är mindre än 56 px på skärmen
  får inga handtag (klassen `liten`), så att den går att ta tag i. `ui_test.py` drar sedan 0.17.1 blocket en bit
  från fogen: kedjan låg förut fel efter bytet till toppvyn (samma fördröjning) och hamnade därför inte under
  pekaren. Hörnet startar en vanlig `skissDrag` med `horn: i`; `flyttaGrupp(…, { horn })` snäpper
  bara det hörnet (`V3.snapp` med en punkt ger hörn mot hörn och hörn mot kant).
- **Konturerna (FU)**: `Kroppgeo.harledd` ger `mesh.mjuk` (en flagga per triangel: klot, rund cylinders väggar,
  valv, kon, kupol). `Kroppgeo.kanter(mesh, { vinkel = 1, mjukVinkel = 35, mot })` ger veck, fria kanter och, med
  `mot`, silhuetten för krökta ytor; `Volym3D.kanter` är samma. `byggKropp` lägger dem i `userData.kanter`, som
  `kanterAv` använder. Gamla polygoner: `EdgesGeometry` med 8° (förut 25°). Ytornas material har `polygonOffset`.
- **Fasadsolbladet (FW–FZ)**: `axonometri` ritar varje kropp ur `V3.harledd(v).mesh`: trianglarna som vetter mot
  betraktaren delas med `delaTriangel` (0,75 m på fasader med punkter, annars 1,5 m), bitar inne i en annan kropp
  hoppas över, fasadens bitar får färgen av punkten de ligger i (`perFasad`), konturerna är `V3.kanter` med `mot`.
  `projektVol()`/`omgVol()`: omgivningen ritas som hus på sidan med omgivningen. Träden: `tradTrianglar` med
  `Trad3D.modell(typ, 'detaljerad')` skalad som i 3D-vyn; `framfor` (överlappar en byggnad på skärmen och ligger
  närmare) ger opacitet 0,3 utan kant. `Fasadsol.tradKronor` bär `zMark`, `hojd` och `krona`.
- **Gårdens fasader**: `Fasadsol.punkter` tar också gårdens ringar (medurs, normalen in i gården) med `sida` efter
  fotavtryckets och `f.gard = true`; grupperna har nyckeln `volym:streck:g` och namnet *… mot gården*.
  `gruppFor` och `fasadNr` jämför `gard`. Gavlarna på nya tak: `topp` ur `V3.hojdVid` också när `nyForm`.
- **Sfären**: `Volym3D.franVolym` godtar `yta`, `mur` och `sfar` (förut blev de polygoner vid Skapa).
- **3D-vyn igen**: `visa3d` sätter tillbaka `HJALP3D` i `#vy3d-hjalp` innan något skrivs i `#vy3d-faktor`.
- **Staplade kroppar**: `foljUnderlag` utesluter bara kropparna ovanpå (`ovanpa`), inte kedjan.
- **Våningarna**: `ritaSkiss` ritar `vaningMat`-linjer runt ringarna vid `golv + takfot · k / n`.
- **Skärmtak**: `#vald-skarm` → `andraVald({ skarmtak })` sätter `v.slag = 'skarmtak'`; `tillProto` ger `b.skarm` för
  block och cylinder, och `lokalaYtor` bygger taket på en skiva med stolpar (`del: 'stolpe'`). Cachenyckeln i
  `Volym3D.harledd` har `slag`.
- **Taken**: `Volym3D.takFor` har `valm` för block och prisma utan gård; `satTak(v, 'valm')` = sadel med båda
  ändarna `form: 'tak'`, och `sadel` från valm gör ändarna till gavlar. 3D-paletten har knappen Valm. Planvyns panel
  har `.pv-takpalett` med ikonerna kopierade ur `#vy3d-takpalett`; fria polygoner går via `Kropp.satTakform`, de
  andra via `V.satTak`. Verktygen i planvyn har ikoner (`IKON` i `planvy.js`).
- **Måtten**: `Situationsplan.mattText` alltid två decimaler, `Kropp.hojdText` tre. `rundKropp` (cylinder utan hörn,
  sfär) ger måttet `{ typ: 'radie' }` i stället för yttermåtten och bara det kortaste gränsmåttet; `radieGeo` ritar
  det i planen och på PDF:en, vinkeln sparas som `vinkel` i måttets anteckning (dra i planvyn), och ett nytt värde
  ändrar diametern. `nivagranser(e)`: den större kroppens sidor inne i den mindre (annars tvärtom), inte för kroppar
  ovanpå varandra; `NIVAGRANS` (streck `niva`) på planen, `.pv-nivagrans` i planvyn, DXF-lagret `SITPLAN_NIVAGRANS`.
- **Koordinatkryssen (FÖ)**: värden närmare vänster- och överkanten än textens bredd + 2,5 mm tas bort, med kryss
  och streck; strecken går under hela texten; ett nordvärde som krockar med ett östvärde tas bort i stället för att
  flyttas.

## 0.17.0

- **Skissa i 3D**: se *Byggt i 0.17.0* i `docs/SKISSA-I-3D.md`. Gränssnittet: `#vy3d-visalage` och `#vy3d-modellera`
  (Visa/Skissa), `#vy3d-modell` med paletten och `#vy3d-valdform` (fälten `vald-*`, ändarna i `#vald-andar` med
  `data-ande` och `data-af`). `skissFran3d` i `app.js` räknar ett *slag* (`kblock`, `kcyl`, `ksfar`, `kmur`, `kyta` för
  de nya kropparna, annars `primitiv.typ`) som styr `data-for`. *Ny volym*-formuläret är borttaget.
- **Entréerna (FH)**: `nyEntre(sida, t)` i planvyn tar formen ur `S.entreForm` (den senast ändrade pilen; `null` efter
  *Standardform*), annars den sista entrén i ritningen med egen form. `Situationsplan.entreGeo` vänder texten ett halvt
  varv när `cos(vinkel) < 0` (fasad mot nordväst, norr, nordost).
- **Koordinatkryssen (FI)**: i `Situationsplan.pdf` filtreras `kr.xs`/`kr.ys` bort inom 4 mm från ramen. Östvärdet
  ritas med `vinkel: -90` vid överkanten (läses uppifrån), nordvärdet vågrätt ovanför strecket vid vänsterkanten och
  flyttas åt höger förbi ett östvärde som står i vägen. DXF:en är oförändrad.
- **Fasadsolbladet (FJ)**: `delaTriangel` delar takets trianglar till högst 1,5 m med flaggor för konturkanterna
  (kanter utan granne i samma plan); `axonometri(ruta, mot, rubrik, { omg })` ritar omgivningen (hus som prismor,
  träden som ellipser, genomskinligt med `GState`) och färgar fasaderna med `summaMed`; sidan *med träd och omgivning*
  kommer efter översikten när `opt.omgivning` har träd eller hus (`app.js` skickar kronorna och husen som inte står
  under en kropp). Tabellen på sida 2 har kolumnbredder som skalas till `PW − M − 222` mm. Nyckelplanen skriver
  namnen. Punkterna klipps mot väggens överkant.
- **3D-vyn från planvyn**: `tillbakaTillPlan` i `app.js` sätts av planvyns `till3d`; `stang3dTillbaka` (Stäng och Esc)
  öppnar planvyn igen.
- **Pulpettaket**: *Högsidan här* i planvyns smartmeny för en sida (`Kropp.nockVal`, `satNock`).
- **Sol på fasaderna**: knapparna *Sol på fasaderna*, *Soldiagram* och *Skuggstudie* finns också i raden *Öppna PDF*
  under 03 Analys.

## 0.16.8

- **Det varaktiga hämtminnet (EÄ)**: `Hamtminne` sparar svaren för adresser som matchar `VARAKTIG` (Overpass
  `/api/interpreter`, naturvardsverket.se, pub.raa.se, gis-tjanster.mcf.se och `geodata.php`) i IndexedDB
  (`hojdkurvor-hamtat`, objektlagringen `svar`, nyckeln som i minnet) i 30 dagar, högst 30 MB per svar. En miss i
  minnet frågar IndexedDB före nätet. Testkrok `TERRANG_VARAKTIG` (en RegExp). `stat().varaktiga` loggas i Skapa.
  Höjd- och laserdata sparas inte (för stora). Ingen knapp att tömma än (`Hamtminne.tomVaraktig()` finns).
- **Uppdatera**: `sammanfatta` säger Uppdatera också när `state.senaste.r` och `epsg` är samma som utsnittet
  (`sammaSom`), med en egen hjälprad; `visaInlastResultat` anropar `sammanfatta`.
- **Avbryt**: `#skapa-avbryt` under Skapa; `skapaStopp` (AbortController), `kor.stopp`. `Hamtminne.borja(omrade,
  { signal })` avvisar alla fetch under körningen när den avbryts (`e.avbrutet`). Loopen kollar före varje steg;
  ett fel i ett steg som inte avbryter körningen kastas vidare om det är ett avbrott. Statusen säger *Avbrutet.*
  och det förra resultatet läses in om terrängen inte hann bli klar.
- **Träden (FA)**: `Objektval.rensaTrad` behåller `fran` ("x,y" för laserträdet) på egna träd; `tradIPlan` sätter
  det vid `flytta` och har typen `aterstall` (`Objektval.aterstall`). `tradListaOm` (utbruten ur `tradIPlan`) ritar
  om kartan och 3D-vyns lista. 3D-panelens rubrik är *Eget träd* eller *Träd ur laserdatan*, och *Ur laserdatan*
  döljs för egna träd utan `fran`. Planvyns smartmeny har `select[data-tf=art]` och *Ur laserdatan*.
- **Sol på fasaderna med träd**: `Fasadsol.tradKronor(trad)` (ellipsoider ur `TRADANTAGANDEN` per art),
  `stracka` (strålens väg genom kronan), `berakna(…, { trad })` räknar samma timmar en gång till med genomsläppet
  `exp(−k · L)` på den direkta delen (och Hay–Davies-delen kring solen): `punkt.summaMed/toppMed`,
  `grupp.medTrad = { summa, samtidig, skuggning }`, `fasad.summaMed`, `res.trad` (antalet). I appen skärs alla
  synliga laserträd ur ytmodellen för fasadsolen (`kor.ytaFasad`), så att grundversionen är utan träd; träd som
  står inne i en kropp räknas inte. `tradText()` är antagandena i klartext. Platsanalysens tabell, korten, CSV:n
  och info-filen visar *Med träd*. 3D-vyns färger är utan träd.
- **Fasadsolbladets 3D (FB)**: `axonometri` delar väggarna i 16 remsor (punkterna klipps per remsa, numret efter
  väggens sista remsa), hoppar över takytor som vetter bort (`motOss`) och väggar utan punkter som ligger an mot
  en högre kropp (`dold`). Sammanfattningen har båda vyerna och nyckelplanen i tre lika rutor.
- **Entréerna (FE)**: `kropp.entre` är en lista (`Kropp.entreer`, `normEntre`, `entrePunkter`, `entrePil`,
  `ENTRE_PIL`); ett objekt från en äldre version blir en lista med en, så `Projekt.VERSION` är oförändrad.
  `entrePunkt(v, i)` ger `{ p, n, e, i }`. `Situationsplan.entreGeo(ep, mm)` ger pilen och textens läge och vinkel
  (uppåt = −n, mot fasaden); planvyn ritar namnet med `textFri` (ingen läsbarhetsvändning). Planvyn: `S.entreNr`,
  `data-entrenr`, smartmenyn har `data-en` = namn, l, b, d och *Standardform*.
- **Koordinatkryssen (FF)**: `Situationsplan.KRYSS_STD = 50`, `kryssSteg(k, visa.kryssSteg)`; planvyn har
  `[data-ksteg]` under Visa. PDF:en ritar kryssen sist inom klippningen; strecken längs ramen sätter svart färg
  själva. Zip-filens `koordinater/` (`Platsanalys.koordinatkryss`) är oförändrad.
- **Textkonturen**: `skrift` i situationsplanen har `ruta` (vit ruta bakom texten) i stället för `halo`;
  bara `KURVTEXT` har den. `Utskrift` (`halo`) ritar en ruta över bakgrundskarta eller ortofoto och för
  höjdkurvornas siffror, annars ingenting. Planvyns `paint-order: stroke` är borttagen. Kartans etiketter
  (Leaflet, `text-shadow`) är oförändrade.
- **Dockade tillbyggnader**: `Kropp.medDockade(volymer, grupp)` lägger till tillbyggnader (inte låsta) som ligger
  an (`fogsidor`) mot gruppen, upprepat. `Kropp.flytta`, `Kropp.vrid` och planvyns `borjaFlytta` använder den.
  3D-vyns modellering använder den inte.
- **Fasadnumren i 3D**: `SpriteMaterial` med `sizeAttenuation: true` och skalan 1,6 m.

## 0.16.7

- **Strandskyddet (ES)**: `Geodata.fogaRingar` växer åt båda hållen. Förut växte en ring bara i slutet, så
  en bit som slutade där ringen började blev en egen öppen del; `fyllKlipptVatten` förlängde båda ändarna
  rakt ut genom sjön och landet, och färgningen gick inte ihop (eller blev fel). `fyllKlipptVatten` fogar
  också bitarna av samma vatten (inom en ruta, `fogaBitar`) innan ändarna förlängs. Vilken färg som är
  vatten avgörs av markmodellen när den säger något tydligt (`planastFarg`: minst 60 % av rutorna inom
  ±0,15 m från färgens vanligaste höjd och 25 procentenheter mer än den andra färgen); annars gäller
  utsnittets mitt som land, som förut. `Platsanalys.strandskydd(r, vatten, { zoner, dem })`, där `dem` är
  `senaste.rutnat`. Vattnets ytor fylls först i ett eget fält; en mittlinje (`arMittlinje`: OSM `waterway`,
  typ vattendrag, kanal eller bäck, inte yta) där minst 60 % ligger i ett fyllt vatten räknas inte
  (`st.iVatten`, en mängd med de ursprungliga objekten; tas bort före sparningen, antalet står i
  `st.mittlinjer` och info-filen). `st.linjer`, DXF:en och `senaste.vatten` är utan dem. **Orsaken** är inte
  återskapad med riktig data: fogningen är den troliga (Vättern är en stor relation med många vägar i
  slumpvis ordning), och utan marktäcke fanns inget annat som fyllde sjön.
- **Sol på fasaderna (CG)**: `Fasadsol.punkter` ger varje fasad `delar` ([[t0, t1]] längs AB där väggen är
  fasad i plan: kolumnen har punkter och är inte inbyggd i en annan kropp under 2 m över golvet) och
  `synlig` (längden). Nyckelplanen färgar bara delarna och sätter numret mitt på den längsta; 3D-bladets
  nummer likaså. CSV:n har kolumnen `synlig_langd_m`. `Fasadsolblad.blad` med `sammanfattning: { dok, ruta }`
  ritar 3D från sydväst, nyckelplanen, skalan och en tabell (summa, samtidig topp, skugga) i rutan och ger
  `null`; `Platsanalysblad` har sidan *Sol på fasaderna* (`fasadsida`, `opt.fasadsol = { res, punkter,
  volymer }`, från `kor.fasadsolBlad`) och en rad under SOL i sammanställningen.
- **Öppna PDF**: knapparna `.oppna-pdf[data-pdf]` under 03 Analys (`#oppna-pdfer` för platsanalysen, lutningen
  och skyfallet; vid Soldiagram, Skuggstudie och Sol på fasaderna i Anpassa sol). `visaPdfKnappar(namn)`
  matchar filnamnen i zip-filen (`PDF_SLAG`), från `forberedZip` och `visaInlastResultat`
  (`senaste.visning.pdfer`); `oppnaResultatPdf` öppnar fliken direkt vid klicket (`oppnaPdfFlik`) och läser
  filen ur `state.zipFiler` eller `Resultat.lasZip`.
- **Skyddad natur**: `Geodata.kanter(ringar, ruta)` ger gränslinjerna utan sträckorna längs klippningen;
  `o.kanter` sparas efter `klippRingar` i `skapaSkydd`. Kartan (polygoner utan kant + streckade linjer),
  planvyn (`pv-u-natur-yta` + `pv-u-natur`), situationsplanen (ytan `fyll: 'natur'` först, inte i DXF:en)
  och platsanalysbladet (fyllning med `GState` opacitet 0,12) ritar kanterna. Äldre resultat utan `kanter`
  sluter ringarna som förut.
- **Måtten (EX, EY)**: `.pv-matthit` (osynlig linje, 10 px) längs varje måttlinje med `data-matt`; greppet
  (`mattDrag.grepp`) gör att måttet inte hoppar. `dragMatt` snäpper till ett annat måtts liv med samma
  riktning inom 8 px (`mattDrag.snapp` markeras).
- **Träden (EZ)**: planvyn drar träd (`drag.typ 'trad'`, spöket `pv-tradspoke`) och ger `tradAndrat({ typ:
  'flytta', t, x, y })`; `tradIPlan` flyttar ett eget träd och döljer ett laserträd och lägger ett eget med
  samma höjd, krona och art. **Felet i 3D**: egna träd saknade `zMark`, så `tradIScen` gav NaN och trädet
  ritades inte. Nu tas markhöjden ur rutnätet (`markZ`) i 3D-vyn och ur markmodellen (`Analys.nod`) vid
  Skapa. `vy3d.sattTradLista(lista)` byter alla träd (lagret skapas vid behov); `tradIPlan` anropar den när
  3D-vyn finns, och 3D-vyn öppnas med egna träd också när laserdatan inte gav några.
- **Entrépilen**: `entre.namn` (högst 40 tecken; `Kropp.normalisera` och `flyttaEntre` behåller det).
  Planvyn: `.pv-entregrepp` (ritas sist, ovanpå måtten, bara med Välj) startar `entreDrag`; `entreVid(k, w)`
  lägger entrén på närmaste sida, snäpper till mitten (8 px) och till hela decimetrar. Markerad (`S.entreVald`)
  får pilen färg och tillfälliga mått inne i byggnaden till sidans ändar (`.pv-tillf`). Ett klick ger
  smartmenyn med namnet och *Ta bort entrén*; namnet finns också i panelen (`data-f=entrenamn`).
  `Situationsplan.entreText(ep, mm)` placerar namnet utanför pilen (texten `ENTRETEXT`, lagret `SITPLAN_ENTRE`).
- **Koordinatkryss (DR)**: `Situationsplan.kryssSteg(k)` (minst 40 mm mellan kryssen) och `kryssLinjer(z, st)`;
  PDF:en ritar kryssen under allt annat och värdena längs ramen, DXF:en på `SITPLAN_KOORDINATKRYSS` över
  ramens zon (kräver `format` i data); `visa.kryss` (Visa → *Koordinatkryss*). Zip-filen: steget
  `skapaKoordinatkryss` med `Platsanalys.koordinatkryss` och `dxfKoordinatkryss` (högst 10 kryss längs den
  längsta sidan; lagren `KOORDINATKRYSS` och `KOORDINATKRYSS_TEXT`) i `koordinater/`.

## Ägarens svar 28 november (natt)

Svar på frågorna efter 0.16.5 (punkt 1–3; 4–10 väntar på svar). 1 och 2 byggda i 0.16.6:
1. **Norrpilen**: sann nord på situationsplanen. Byggd: `opt.sannNord` (grader medurs från rutnätets nord,
   = −konvergensen i ramens mitt) i `Situationsplan.pdf` och `dxf` (lagret `SITPLAN_NORRPIL`) och i planvyn
   (utsnittets mitt).
2. **Ägarens namn**: borta ur `om.html` och `docs/LICENS.md`.
3. **Beställ-sidan**: håll inne med de underlag och analyser som kräver prövning hos Lantmäteriet
   (ortofoto, byggnader, fastighetsindelning). Ingen ändring.

Kvar att fråga (4–10): skyfall på kropparna och nybyggnadskartan i versionsplanen; biblioteket direkt
efter 0.17.0 eller efter 0.20.0; skärmtakets höjd i lutande terräng; källrad för användarmodeller i
utskrifter; iPhone i 3D-vyn (ett finger snurrar i Visa, skissa bara på datorn); strandskyddet när
utsnittets mitt ligger i vattnet (delvis löst i 0.16.7 med markmodellen). Sorteringen av inkorgen är gjord
(29 november, patchen införd 30 november); ägaren kan flytta punkterna.

## 0.16.6

- **Strandskyddet (BG)**: `Geodata.vatten` ger varje vatten ett `id` (`way/…`, `relation/…`, kusten `kust`) och
  relationens inre ringar `inre: true` (öar; `strandKlass` ger dem skydd, så att de hör till sjön).
  `Platsanalys.strandZoner` färgar ett vatten i taget (`fyllKlipptVatten` per id, med vattnets hela ringar
  som väggar) och fyller hela ytor jämnt–udda över vattnets alla ringar. Vatten utan id (marktäcket, gamla
  prov) färgas tillsammans som förut. `zoner.ofyllda` räknar vatten som inte gick att färga; appen varnar.
  `st.linjer` (vattnet med skydd, med källan `osm` eller `lm`) ritas på kartan (`--strandlinje` i alla tre
  teman), i planvyn (`pv-u-strandlinje`) och på situationsplanen (lagret STRAND). **Orsaken till BG** är
  inte säker (testmiljön når inte Overpass): troligast två vatten som möts (färgningen gick inte ihop och
  då fylldes inget), eller utsnittets mitt i vattnet (inte hanterat).
- **Overpass (BG)**: `Geodata.overpass` frågar reservservern när huvudservern inte har svarat på 12 s
  (`TERRANG_OVERPASS_PARALLELL`), och det första svaret gäller; huvudserverns fråga avbryts då
  (`hamta(…, { avbryt })`, felet `avbruten` prövas inte igen). Ett fel i frågan (400) går inte till reserven.
  `Vagar.hamta` har sin egen logik och är oförändrad.
- **Måtten i rader (BQ)**: `Situationsplan.raderna` (sist i `matt`): yttermått och mått mellan byggnader med
  samma riktning, i byggnader som ligger an (union–find med `Kropp.fogsidor`) och som följer på varandra
  längs sidan, får `bas` (ut till den yttersta) och `rad` (0, 1 … efter längd: det som spänner över andra
  längre ut). `mattAvst(m, mm)` = off eller bas + (4 + 5 · rad) mm; planvyn och ritningen använder den.
  Måtten räknas före etiketterna; `mattHinder` ger deras linjer, och `etikettText(…, hinder)` provar tre
  avstånd och åtta riktningar och håller textrutan borta från dem (`rutaAvst`).
- **Anteckningarna** (kroppens `matt`, samma ägare och enhet som måtten): `gh|<hörn>` { horn, mot } (eget
  gränsmått, `gransVinkelratt`), `ys|<sida>` { sida, off } (eget yttermått; måtten har `egen: true`, och
  *Ta bort* i stället för *Dölj*), `et|<k>` { t, pil } (etikettens text och ledarens pil relativt etikettens
  mitt; `etikettText` ger `grupper` med `text`, `pil`, `bas`), `nr|<ring>.<hörn>` { d } (hörnnumret;
  `nrPunkt`, `nrLinje`). Egna mått läggs på den stängda enheten (skalet); för en byggnad av flera kroppar
  syns de när den inte är markerad (`visaSkalet`). `visaDolda` behåller andra fält än `dold`.
- **Planvyn**: verktygen `flytta` (M) och `rotera` (O) med `S.op` = { typ, k, steg: valj | bas | mal |
  centrum | ref, bas, c, ref, hov, forRef }; `riktningVid` (ett hörn är en punkt, en mittpunkt eller linje
  är linjen), `opVinkel` (mellan två linjer ±90°), `ritaOp` (spöket och gummibandet). Smartmenyn
  (`.planvy-smart`, `kontextVid`, `menyFor`, `oppnaMeny`) öppnas vid pointerup utan rörelse (`drag.typ
  'klick'`, eller ett flytta/grepp-drag som inte flyttades); Esc stänger den först. `etDrag` och `nrDrag`
  drar texter och nummer (en text inne i en byggnad som inte är markerad tar byggnaden). `S.pilVal`: nästa
  klick sätter ledarens pil. En bokstav i en tom inmatningsrad är ett kortkommando.
- **Låsen**: `last` (placering; fanns i datamodellen från prototypen) och `lastForm` på kroppen.
  `gruppLast` (kedjan) stoppar drag, Flytta/Rotera, Vrid, mått som flyttar, Delete och dockning; med låst
  form blir ett hörndrag ett flyttdrag och sidlängderna är avstängda. 3D-vyn: `Volym3D.komponentLast` stoppar
  flytt och vridhandtaget. `Projekt.las` kontrollerar `lastForm`; `laddaSkiss` behåller båda.
- **Träd och hus (BP)**: planvyn får alla hus med `dolt` och `husAndrat` (`husIPlan` i app.js: `HUSVAL`,
  3D-vyn följer med); `tradIPlan` tar `typ: 'andra'` med `e` (höjd, krona). `S.seDolda` (knappen *Se dolda*)
  ritar dolda hus (`pv-husdolt`) och träd.
- **cad-apa**: `[data-cadapa]` (Rita i cad-apa, Fortsätt rita i cad-apa, Spara platsfil) är dolda om inte
  `visaCadApa` i `config.js` eller testkroken `TERRANG_CADAPA` är satt (så att `ui_test.py` når dem).
- **Testerna**: `las_test.py` väntade sig *igen* i Skapa-knappen; sedan 0.16.5 står det *Uppdatera*
  (rättat). `planverktyg_test.py` och `situationsplan_test.py` trycker Esc en gång till, eftersom den första
  stänger smartmenyn.

## 0.16.5

- **Strandskyddet (DX)**: `Platsanalys.strandZoner` samlar vatten med `yta && sluten === false` (klippta
  strandbitar ur `Geodata.vatten`; en sjö som är en enda väg räknas nu också som `yta`) och anropar
  `fyllKlipptVatten`: bitarna förlängs ut över rutnätet och ritas som väggar, ytorna mellan dem märks med
  4-grannar, grannar över en vägg (väggrutor med exakt två ytor runt sig) får olika färg, och ytan med
  utsnittets mitt är land. Det andra blir vatten (avstånd 0). Går färgningen inte ihop görs inget. Fungerar
  också för en sjö som går in och ut genom rutan flera gånger och för en udde mellan två sjöar (prov i
  `platsanalys.test.js`). Ligger utsnittets mitt i vattnet blir det fel; det är inte hanterat.
- **Vägarna (DU)**: `Vagar.hamta` har en tidsgräns per fråga (`TERRANG_OVERPASS_TID`, 40 s) och provar
  reservservern efter en tidsgräns, utan nya försök mot samma server. Felet blir en varning i
  `skapaVagar` som förut. Andra Overpass-frågor (`Geodata.overpass`) hade redan tidsgräns.
- **Klockan och loggen (DU, DW)**: blocket *Klockan och loggen under Skapa* i `app.js`. `startaKlocka` i
  lyssnaren på `#skapa`, `klockSteg(namn)` före varje steg (namnen ur `STEG_NAMN`, som nu har alla steg),
  `stoppaKlocka` i `finally`. `visaStatus` skriver till loggen under Skapa; ett stegs namn skrivs först när
  något händer i det (`vantande`), och *klart på* bara när steget tog minst 1 s eller skrev något.
  `#status-klocka` uppdateras varje sekund och säger *väntar sedan N s* efter 15 s. `#kopiera-logg`
  (`loggText`): version, webbläsare, området (mitt och storlek, ingen inloggning), status,
  sammanfattningen, loggen och `felLogg`. Variablerna är `var`, eftersom `visaStatus` anropas tidigt.
- **Uppdatera (DV)**: `sammanfatta` sätter knapptexten och `#skapa-hjalp` när hämtminnet gäller området.
- **Kropparna**: se *Datamodellen (byggd i 0.16.5)* i `docs/SKISSA-I-3D.md`. Kortversion: `Kroppgeo`
  (ren, UMD) har prototypens funktioner och `tillProto(v)` som vänder `v` till prototypens `lz`;
  `harledd` ger `{ ringar, mesh: { pos, index, del }, golv, topp, sockel }` med normalerna utåt (stråle
  per triangel, `orientera`). `Volym3D.uppdatera` går till `uppdateraNy` för nya kroppar (utom block med
  raka gavlar, som behåller dagens rektangel så att hörnens ordning är densamma). `nyForm(v)` = det går
  inte att säga med dagens fält; då är `plan` null, `takytor` null (3D-vyn ritar taket i rutnät ur
  `hojdVid`) och `hojdVid`, `inutiVolym`, `topp` går till meshen (cache i en WeakMap). `Kropp.satHorn`,
  `satFotavtryck` låter `nyForm` vara, `satTakform`, `satNock` låter `nyStil` vara. `Projekt.las`
  rensar primitiven och räknar fotavtrycket för en ny kropp som saknar det. `laddaSkiss` använder
  `Volym3D.behallForm`. `index.html` laddar `kroppgeo.js` före `volym3d.js`.
- **Nästa för 0.17.0**: etapp 4, analyserna på `harledd` (skuggor och skyfall via `hojdVid` och ringarna
  med hål, sol på fasaderna via meshens väggar, BYA och skal ur ringarna, DXF, IFC och platspaketet ur
  meshen). Jämför mot dagens resultat för de fyra gamla takformerna; de ska bli lika (provet för prisma
  i `kroppgeo.test.js` visar att taket redan är det).

## Rättelserna efter testet 27 november (0.16.4)

- **DF, DXF:en 0 kB**: `Situationsplan.dxf` räknade utbredningen med `Math.min(...pts)` över alla punkter;
  med höjdkurvorna (hundratusentals) sprängdes stacken. Felet kom efter `valjFil`, som redan hade skapat
  filen. Nu en slinga, och `skapaSituationsplan` bygger DXF:en före spardialogen och visar felet på
  statusraden. Sök efter fler `Math.min(...` på stora listor om liknande dyker upp (`kropp.js`,
  `planvy.js` har bara små listor).
- **Ramen (DF)**: `S.ramCentrum` i planvyn (zonen), till appen med `opt.ramCentrumAndrad`, i projektet som
  `projekt.ramCentrum` (SWEREF 99 TM; `Projekt.las` kontrollerar punkten). Planvyn drar i
  `.pv-ramgrepp` (osynlig bred kant). `Situationsplan.rutor(opt)` kör `rama()` (det som pdf() ritar runt
  planen, utbrutet) med ett låtsasdokument (Proxy) som skattar textbredder och samlar fyllda
  rektanglar; planvyn räknar om dem i `allt()` (`raknaRamRutor`, med ett tunt underlag för
  teckenförklaringen), inte vid varje musrörelse, och ritar dem som `.pv-ramdold`.
- **Etiketterna (DI)**: `Situationsplan.etikettText(e, volymer, mm, marken, enh)` ger texterna (namn fett 2,6
  mm, FG och area 2,0 mm, radavstånd 3,0 mm), rutorna och ledarna; både `ritning()` och planvyn använder
  den. Får texterna inte plats provas åtta riktningar ut från byggnaden, bort från de andra enheterna;
  ledaren är `ledarGeometri`. Planvyn ritar texter, mått, entrépilen, tecknen och koordinatnumren i
  ritningens mått (`MM()` = skalan/1000, `pxmm(h)`), halon i em.
- **Vridna texter i PDF (DI)**: jsPDF flyttar texten för `align` och `baseline` i sidans riktning, inte
  textens, så en vriden text hamnade bredvid sin punkt. `skrift` i situationsplan.js och `text`/`halo`
  i utskrift.js (`ankare`) räknar punkten själva och sätter texten vänsterställd på baslinjen.
- **Måtten (DG, DH)**: gränsmåttets anteckning kan ha `mot: [gräns, sträcka]` (index i `granser`); måttet
  dras då till den sträckan om hörnet når den vinkelrätt. Planvyn: `mattDrag.kan` gäller också
  gränsmått, `dragMatt` föreslår närmaste gränssträcka (`kanter()` har `gi`, `si`). Vinkelrätsymbolen är
  en linje med tre punkter i lagret MATT. En befintlig enhet får yttermått bara på `fogsidor` mot
  tillbyggnader, med `bas` = tillbyggnadens djup, så att måttlinjen hamnar utanför den.
- **Dockning (DH)**: `Kropp.dockning(v, fotavtryck, { maxAvst, maxVinkel })` ger vridning och flytt;
  planvyn (`dockaTillbyggnad`) dockar efter flytt och vid status Tillbyggnad mot befintliga kroppar och
  Lantmäteriets hus inom 0,6 m eller 24 px.
- **Tecknen (DG)**: `Kropp.planmarke` gör andra former än fyrhörningar i den omskrivna rektangeln längs
  nocken eller längsta sidan, klippt mot fotavtrycket (`Kropp.klippLinje`). `Kropp.rivsKryss(ringar,
  indrag)`: 45° mot rutnätet genom tyngdpunkten, lagret RIVSKRYSS (DXF: SITPLAN_RIVS). Nya byggnader
  skrafferas som tillbyggnader och fylls vitt; teckenförklaringen slår ihop raderna.
- **Koordinatlistan (DJ)**: `numreradeHorn(enh, volymer)` ger `grupp` = `Kropp.beskrivning(kroppar,
  volymer)` och namnet; nya, tillbyggnader och befintliga. PDF:en sätter en rubrikrad per grupp.
- **Mobilen (DT)**: `.meny-knapp` i alla fyra sidhuvuden, `kopplaMeny` i `tema.js`, `.toppmeny.meny-oppen`
  fäller ut `#huvudmeny`. `#mobil-format-knapp` fäller ut `#mobil-format` (`mobilFormat.oppen`). Låst format:
  `mobilFormat.andel` (0,25–1 av största ramen); hörnen ändrar bara storleken. Två fingrar (`touchstart`
  med fler än en beröring) avbryter ett hörndrag och återställer ramen. Kartans läge i
  `terrang-mobil-vy`, läses efter `startaProjekt` när inget område finns. `#mobilvy-flyt` och
  `[data-mobilvy]` i menyn visas i hela verktyget på mobilen.
- **Skydd (DE)**: `Geodata.klippRingar` (Sutherland–Hodgman ring för ring) i `skapaSkydd`, utsnittet + 50
  m; `o.klippt` står i infon. Naturvårdsverkets WFS lämnar hela geometrin, så hämtningen är lika stor.
- **Hovringen (BÖ)**: `kurvRitare` och `laserRitare` ligger i panen `ickeMusPane` (z 390,
  `pointer-events: none`); `hojdpunktRitare` är borta (höjdpunkterna har info och ritas med kartans
  canvas). Ägarens iakttagelse att F5 inte hjälpte men ett nytt fönster gjorde det är inte förklarad.
- **Se dolda (CB)**: `Vy3D` har `seDolda(pa)` och `husDolt(id)`. Dolda träd ritas som spöken
  (`spokTrad`, `doldMat`) och går att välja; dolda hus läggs tillbaka i husLager med `doldMat`
  (`userData.doldVisning` håller materialet). Appen: `#vy3d-dolda` växlar läget, trädpanelen och
  husets panel säger *Visa* för ett dolt, lassot har `#lasso-visa`. Läget slås av när inget är dolt.
- **Skriv ut i skala (BÄ)**: `prFlytt` = { nyckel (utsnittet), c } i appen, `prCentrum()` klampar mitten
  till utsnittet; `Utskrift.kartfalt(…, centrum)` och `Utskrift.plan({ centrum })`. Ramen dras med en
  osynlig bred kant i `ramPane`, musen följs på `document`. Kryssen är svarta 4 mm, streck 2,5 mm vid
  ramen på alla fyra sidor, östvärdena lodrätt vid överkanten och nordvärdena vågrätt vid vänsterkanten,
  centrerade på linjerna med halo.

## Planvyn och situationsplanen (0.16.1)

- **Underlaget i planvyn** (`opt.underlag` = { ortofoto: { url, x0, y1, s, W, H }, kurvor, trad,
  vagar, skydd }): `byggUnderlag()` ritar `g.pv-under` en gång, i zonens koordinater minus
  utsnittets hörn (`O`), och `satUnderTransform()` sätter en `matrix(z 0 0 −z …)` vid varje
  `rita()`. Linjerna har `vector-effect="non-scaling-stroke"`. Det dynamiska ligger i `g.pv-dyn`
  (förut `svg.innerHTML`). Valen ligger i `S.visa` (orto, kurvor, trad, vagar, skydd, matt,
  koordlista …) och sparas av appen i localStorage `terrang-planvy-visa`.
- **Situationsplanen** (`Situationsplan.ritning`): `data.underlag` och `visa` ger lagren KURVA (med
  KURVTEXT på hela meter, en per kurva längre än 40 mm), VAG (ytor om de finns, annars linjer), STRAND,
  NATUR, LAMNING och TRAD (`R.cirklar`). PDF:en ritar lagren i `UNDER` före byggnaderna.
  Gränserna kommer efter byggnaderna. `visa.matt === false` hoppar över måtten. Markeringen i plan
  (`Kropp.planmarke`, indrag 1,5 mm på papperet, 8 px i planvyn) och skrafferingen klipps runt
  texternas rutor (`utanforRutor`); planvyn lägger `pv-textbak` bakom texterna i stället.
  `numreradeHorn` ger koordinatlistan (`R.koordlista`, KOORDNR), som PDF:en ritar ovanför
  teckenförklaringen (`koordinatlista`, spalter om 56 mm, högst 12 rader per spalt) och DXF:en som
  text till höger om planen. `ledarGeometri` ger ledarens linje med hylla, pil och textpunkt; DXF-texter
  kan vara vänster- eller högerställda (`just`). Teckenförklaringen får två spalter över nio rader.
- **Verktygen** (`planvy.js`): `vridmot` (två klick; `S.vm` = sidan och punkten; vridningen är den
  minsta som gör sidorna parallella), `ledare` (två klick och `.planvy-textin`, som öppnas efter
  mousedown med `setTimeout`, annars tar mousedown fokus), `trad` (`opt.tradAndrat` →
  `tradIPlan` i `app.js`: `Objektval.nyttTrad`/`sattTrad` i `terrang-tradval`, sedan
  `objektAndrat`), `fast` (`opt.fastighetVid`: det senaste underlaget, annars `fastigheterVid`).
  Ledarna är med i ångra (`ogonblick` = { v, l }) och går till appen med `opt.ledareAndrad`, som
  sparar dem i `state.ledareTM` (SWEREF 99 TM) och projektet (`inmatning.ledare`).
- **Kroppen**: `slag` (`Kropp.SLAG`, `slag`, `satSlag`; `normalisera` håller `huvudbyggnad` i
  takt) och `takutdrag` = [bak, fram]. `Volym3D.utdragen(v)` flyttar gavlarnas hörn längs nocken
  (`nockAxel`); `Kropp.for3d` = forAnalys + utdragen och används i skuggorna, skyfallet,
  horisonten och sol på fasaderna (inte i platsanalysbladets plan). 3D-vyn drar ut i `byggVolym` och
  i konturernas `synligaKanter`. `Kropp.anslutTak` provar 0,05 m i taget till 40 m tills spetsen,
  takfoten och mitt på takfallen strax innanför gaveln är inne i en annan kropp (+ 0,05 m), bara vid
  gavlar som ligger an. Skärmtak: tunn platta och stolpar i `byggVolym`; inga fasadpunkter, men
  skuggar som en kropp.
- **Egna träd**: trädval med `ny: true` som inte rättar ett laserträd läggs sist i
  `Objektval.tillampaTrad`. I 3D-vyn ligger de efter laserträden i `trad3d`; `sparaTrad` och
  lassot tar trädet självt när index saknas i `tradAlla`.
- **Sol på fasaderna** (`fasadsolblad.js`): översikten kräver `opt.punkter` och `opt.volymer`
  (appen skickar `punkter` och `volA`). `axonometri(ruta, mot)` ritar väggar (panel + punkternas
  rutor + nummer) och takytor (utan gavlar, ton efter ljus från nordväst) som enheter sorterade
  bakifrån. Över åtta fasader blir vyerna lägre och korten två rader; fler än 16 går till nya sidor.
  `senaste.fasadsol` har `punkter.f` och `fasadNr`, och 3D-vyn sätter nummer (sprites) på väggarna.
- **BG**: `Geodata.overpass(q)` (huvudservern, sedan `overpassReserv`), `osmDelar` för `out geom(ruta)`.
- **Inte gjort**: flytta gränsmått och texter, symboler, ortofotot på PDF:en, ändra trädens storlek
  i planvyn (görs i 3D-vyn), takanslutning för valmade tak mot valm (fungerar men inte provat),
  pulpettak.

## Situationsplanen (0.16.0)

- **Union och skal** (`js/kropp.js`): `union(polys, tol = 2 mm)` delar varje sida där den möter en
  annan polygons sidor (också hörn som ligger på sidan), tar bort delar inuti en annan polygon och
  fogar (motriktade sidor som sammanfaller), behåller en av två lika riktade sidor som sammanfaller
  och fogar resten till ringar (moturs yttre, medurs hål; vid ett hörn med flera vägar den som
  svänger mest åt höger). `horIhop(A, B)`: sidor som korsar varandra, ett hörn, en sidmitt eller
  mitten inuti den andra, eller en fog. `skal(volymer)`: union–find över kroppar med **samma
  status** som hör ihop; ett hörn gemensamt räcker inte. `bya` räknar unionens area
  (tillkommande = alla utom rivs minus befintliga).
- **Enheterna** (`js/situationsplan.js`, `Situationsplan.enheter(volymer, { oppen })`): ett skal per
  byggnad, eller kropparna var för sig i skalet där `oppen` (den markerade kroppen) ingår. Planvyn
  ritar enheterna som `path` med `fill-rule="evenodd"`; de öppna har klassen `pv-oppen`
  (halvgenomskinlig fyllning, de omarkerade streckade). Kartans lager ritar `Kropp.skal`.
- **Måtten** (`Situationsplan.matt`) räknas med `Kropp.gransmatt`, `yttermattSidor` och
  `relativaMatt` på enheternas yttre ring (låtsaskroppar `{ id, fotavtryck, e }`), så att fogarna
  inom en byggnad försvinner av sig själva. Varje mått har `nyckel`, `agare` (enhetens första kropp
  i bokstavsordning), `off` och `dold` ur ägarens fält `matt[<enhet>|<nyckel>]`, och `andra`:
  `{ flytta, kroppar }` (gränsmått och mått mellan byggnader: kropparna och deras länkade flyttas)
  eller `{ kropp, i, l }` (yttermått: kroppens sida, bara om skalets sida slutar i kroppssidans
  slut, `sidaIKropp`) eller null. Planvyn: klick på en måttext öppnar rutan med *Dölj*; drag
  (yttermått och mått mellan byggnader) sätter `off` i meter. `satAnnot`, `visaDolda`.
- **Ritningen** (`Situationsplan.ritning(data, { skala })`): linjer, ytor, texter och pilar i zonens
  koordinater med papperets mm för bredder och texthöjder; `pdf` och `dxf` ritar den. Etiketter
  (`etiketter`): namn och FG längs längsta sidan; skilda golv i samma byggnad ger FG per kropp i den
  del som inte täcks av de andra (`friDel`, 16 × 16 prov). Namnet bara om det ryms, FG och RIVS
  alltid (med vit kant om de inte ryms). Skrafferingen 45° med 1,2 mm på papperet.
- **PDF** (`pdf`): A3/A4, liggande/stående, 1:400/1:500. Fältet är papperet minus 20 mm till
  vänster och 10 mm runt om; byggnadernas mitt (`mitt`) hamnar lite ovanför fältets mitt (`ram`).
  Ritningshuvudet nere till höger, teckenförklaringen ovanför (bara det som finns), upplysningen
  och skalstocken nere till vänster, norrpil (rutnätets nord) uppe till höger. Typsnitten som i de
  andra PDF:erna (`Utskrift.nyttDokument`, `ordbild`, `marke`).
- **DXF** (`dxf`): R12 i zonen, lager `SITPLAN_*`. `Dxf.skriv` har fått `vinkel` (grupp 50) och
  `centrerad` (72 = 4 med 11/21/31) för texter.
- **app.js**: `skapaSituationsplan(typ, d, und)` (PDF i ny flik som *Skriv ut i skala*, DXF med
  `valjFil`/`skrivFil`); planvyn får `ram` (localStorage `terrang-situationsplan`), `uppgifter`
  och `satUppgifter` (projektets `fastighet`, `uppdrag`, `ritadAv`, `ritningsnummer`; fastigheten
  föreslås ur `#projekt`) och husen utan de ersatta. `laddaSkiss` behåller `matt` som de andra
  fälten som inte följer med cad-apa.
- **Inte gjort**: flytta gränsmått (bara dölja), flytta texter, välja ramens läge själv (den följer
  byggnadernas mitt), symboler (infart, parkering, sopkärl, VA, LOD), nybyggnadskartan som låst
  underlag (etapp 5), skattade tak för befintliga hus, förslagen.

## Sol på fasaderna (0.15.0)

- **Beräkningen** (`js/fasadsol.js`, `Fasadsol`, ren, UMD med `Volym3D` och `Sol`; testas i
  `test/fasadsol.test.js`, tänkt att kunna tas rakt av till cad-apa):
  1. `punkter(volymer, { steg: 1, mark, konv })`: per sida i fotavtrycket (moturs, normalen utåt)
     kolumner på cirka 1 m och rader upp till väggens topp (takfoten, gavlarna upp till taket via
     `Volym3D.hojdVid` strax innanför väggen). Punkter under marken och punkter inne i en annan
     kropp (0,1 m utanför väggen, `Volym3D.inutiVolym`) räknas inte; fogen mellan två kroppar blir
     alltså ingen fasad. Varje punkt har sin area (`w × h`). Fasaderna har sant azimut och
     väderstreck (N 315–45°, Ö, S, V).
  2. `hinderraster(volymer)`: kropparna som höjdraster med 0,5 m rutor och vilken kropp som är
     högst i rutan. `rensaUnderKroppar(yta, volymer)`: ytmodellen med marken i stället för det som
     står på kropparna (plus 1 m), så att gamla tak och buskar inte skuggar kroppen.
  3. `horisonter(pts, { yta, vol }, { azSteg: 2, maxAvst: 150, start: 0,75 })`: horisonten framför
     varje punkt (90 vinklar i halvplanet framför fasaden), i tre steg på samma gång: `egen` (bara
     kroppens egna rutor, för inbuktade fotavtryck), `vol` (alla kroppar) och `alla` (kropparna och
     ytmodellen, bilinjärt). Steget börjar 0,75 m ut, så att väggens egna rutor (0,5 m) aldrig
     träffas. Ger också `sedd`, himlens andel (0,5 fri), ur `alla`.
  4. `berakna(pts, fasader, { lat, lon, konv, ar, period, tid, fjarr })`: varje dag i perioden och
     varje timme (svensk tid, mitt i timmen, `Sol.lokalTillMs`) med solen över horisonten:
     `klarHimmel` (ESRA, Linke 3) och `motFasad` (direkt, Hay–Davies, mark albedo 0,2). Summa och
     lokal topp per punkt räknas bara under tiden (kl. 8–17 = timmarna 8–16), samtidig topp per
     fasad och per grupp (kropp och väderstreck) likaså. `matris` (dagar × 24, areaviktat W/m²)
     har alla timmar, för timme × dag-diagrammet. Värsta dygnet = dagen med den samtidiga toppen.
     Skuggningen: direkt sol med bara `egen` mot `vol` mot `alla` (och den fjärran horisonten).
  5. `tillPaket(res, { horisont })`: platspaketets `fasadsol`. `skala(res)`: summans skala följer
     periodens längd (700 för 185 dagar) och växer om någon punkt får mer.
- **Kontroll mot Hudiksvall**: ett fristående block 60 × 20 × 22 m, kl. 8–17, 21/3–21/9 ger
  samtidiga toppar 816 / 850 / 780 W/m² (Ö / S / V) mot underlagets 806 / 831 / 850. Väster blir
  lägre; med timmarna 8–17 som ögonblick (inte mitt i timmen) blir det 821 / 858 / 810, så
  underlaget har troligen räknat till kl. 17:00 och blocket står inte exakt i nord–syd. Summorna
  blir högre än i underlaget (söder 957 mot 634), eftersom himlen är klar varje dag.
- **app.js**: valet `tillval=fasadsol` (`effektivaVal().fasadsol` bara när det finns kroppar,
  `Kropp.forAnalys`), `#fasadsol-period` och `#fasadsol-tid` i `val.analys` och i localStorage
  (`terrang-analys`). Med fasadsol behövs ytmodellen (`behoverYta`) och marginalen 150 m
  (`MARG_SKUGGA`). `skapaAnalyser` sparar `kor.ytaFasad` (ytmodellen efter dolda/ersatta hus,
  före inbränningen av kropparna). Steget `skapaFasadsol` (efter `skapaSol`) räknar i delar om 150
  punkter med `await`, läser terrängen inom 5 km (`T.lasHojderGrov`, 8 m) och räknar
  `Analys.horisont(…, { minAvst: 150 })` från kropparnas mitt på fasadernas medelhöjd, och
  skriver `fasadsol/<namn>_sol_pa_fasader.pdf` (`js/fasadsolblad.js`) och `_fasader.csv`.
  `senaste.fasadsol` = { period, tid, ar, skala, punkter (x och y Float64, resten Float32),
  grupper, paket }; `inaktuell: true` när skissen ändras i planvyn eller 3D-vyn.
- **3D-vyn**: lagret `fasadsol` (en ruta per punkt 5 cm utanför väggen, `MeshBasicMaterial` med
  hörnfärger i sRGB), `vy3d.fasadsol('summa' | 'topp' | '')`, null utan data. Skissen är ljusgrå
  medan fasaderna är färgade (`skissfarg()` ger fortfarande den egna färgen). `meddelaSkiss('andrad')`
  tar bort datan. I app.js `satFasadsol3d`, valet `#vy3d-fasadsol` och skalan `#vy3d-fasadskala`
  (sessionStorage `terrang-3d-fasadsol`, förval summa).
- **Inte gjort**: pagoda (utkragning per våning), STRÅNG, reflexer mellan byggnaderna, tak (bara
  fasader), sol på fasaderna i platsanalysbladet (egen PDF). cad-apa läser inte `fasadsol` än.

## Byggnadskroppar och planvyn (0.14.0)

- **Modellen** (`js/kropp.js`): en kropp är en volym (`js/volym3d.js`) med `status`
  (`ny` | `tillbyggnad` | `befintlig` | `rivs`), `huvudbyggnad`, `kalla` (Lantmäteriets id) och
  `entre` (`{ sida, t }`). Inget nytt namn i projektfilen: kropparna ligger kvar i
  `inmatning.volymer` (planen sa `kroppar` med migrering; det hade krävt ändringar i utbytet med
  cad-apa och i alla analyser för samma sak). `Projekt.VERSION` och utbytets `version` är
  oförändrade. `golv` är FG. Taket som förut (`takform`, `taklutning`, `nockriktning` i grader);
  taksprång finns inte. Nya rektanglar är prisma (med tak) eller rätblock (platt), så att 3D-vyns
  fält för bredd och djup fortsätter fungera; `Kropp.satHorn` behåller typen om hörnen är en
  rektangel i samma riktning, annars blir kroppen en polygon. `Kropp.satNock` vrider om prismat
  (byter bredd och djup) när nocken läggs tvärs; entrén läggs då om på närmaste sida
  (`andra(v, fn, true)`).
- **Måtten**: `gransmatt` väljer två grannsidor (den längre får två mått, den kortare ett från det
  gemensamma hörnet) och för varje sida den närmaste gränssträckan som är ungefär parallell (inom
  35°) och ligger utanför; de två gränserna måste vara olika (inte parallella). Reserv: de tre
  kortaste vinkelräta måtten. `relativaMatt`: motriktade sidor som ligger an (3 cm), måtten längs
  fogen från den större kroppens hörn till den mindres (`ande`/`fast` för att flytta).
  `yttermattSidor`: en lång och en kort sida för rektanglar (inte fogen, helst inte där
  gränsmåtten är, annars norr och väster), alla utom fogarna för andra former. Bara ny och
  tillbyggnad får gränsmått; alla utom rivs får yttermått.
- **Planvyn** (`js/planvy.js`, `#planvy` i `index.html`, CSS *Planvyn* i `app.css` med egna
  variabler `--pv-*` per tema): bygger sitt eget innehåll i `Planvy.oppna(rot, opt)`, ritar hela
  SVG:n som en sträng vid varje ändring och arbetar på en kopia av kropparna; `opt.andrad(volymer)`
  efter varje steg. Ångra/gör om med ögonblicksbilder (JSON). Dra flyttar från läget vid starten
  (annars växer millimeteravrundningen i `Volym3D.flytta`). Länkade kroppar (kedjan i 3D) flyttas
  och vrids tillsammans. Testkrok: `TERRANG_TEST.planvy` (`volymer()`, `_test.w2s`).
- **app.js**, blocket *Planvyn*: `oppnaPlanvy` (gränser och hus ur `state.senaste` om systemet är
  detsamma; husen utan dolda men med ersatta, så att ett borttaget ersättande hus kommer tillbaka),
  `skissFranPlan` (som `skissFran3d`: skissen, `senaste.volymer`, `objektAndrat`, sparat resultat,
  inget nytt Skapa), `markhojdVid` (golvet för nya kroppar ur `senaste.rutnat`). *Plan* i 3D-vyn
  (`#vy3d-plan`) och *3D* i planvyn byter.
- **Analyserna**: `Kropp.forAnalys` (utan rivs) i skuggornas DSM, skuggbladet, skyfallet,
  horisonten och platsanalysbladet. Hus som ersatts av en kropp (`Kropp.ersatta`, id i `kalla`)
  tas bort ur `senaste.byggnader` i `skapaByggnader` och `objektAndrat`
  (`senaste.byggnaderErsatta`) och skärs bort ur ytmodellen som dolda hus; kroppen bränns in i
  stället. Info-filen säger hur många. 3D-vyn får kropparna utan rivs och husen utan de ersatta;
  `skissFran3d` lägger tillbaka kropparna som 3D-vyn inte fick (`utanfor3d`).
- **Kartan**: skissens lager visar status (tjocklek, streckning, fyllning).
- **cad-apa**: utbytet är oförändrat, så status, huvudbyggnad, källa och entré följer inte med. När
  skissen kommer tillbaka behålls de för kroppar med samma id (`laddaSkiss`). Ska cad-apa förstå
  dem: ändra `docs/UTBYTE-CAD-APA.md`, båda sidor och `test/cad-apa-mock.html` (ägarens klartecken
  i cad-apa-projektet).
- **Inte gjort** (etapp 3 och senare): situationsplanen som PDF/DXF med ritningshuvud,
  teckenförklaring och skala; flytta och slå av enskilda mått; skattad höjd och tak för befintliga
  hus ur takrättelserna; förslagen (kroppen får `forslag` som förut).

## Resultatet i webbläsaren (0.13.6, BJ)

- **Vad**: `state.senaste` (utan `yta`, ytmodellen, som inte används efter Skapa, och utan
  `ortofoto.canvas`, som görs om ur `ortofoto.bild`) och zip-filens filer (`state.zipFiler`).
  `senaste.visning` = `{ rader, tid, zipNamn, antalFiler, kartlager }`: sammanfattningens rader
  och vilka kartlager som fanns (`Object.keys(resultat)`) när Skapa var klar.
  `senaste.kartbilder` (bilderna på kartan: höjd över mark och ortofotot, data-URL och läge) och
  `senaste.laserKarta` (de högst 25 000 laserpunkterna på kartan) är nya för att kunna rita om.
- **Lagringen** (`Resultat`): nycklarna `meta:<id>`, `data:<id>`, `zip:<id>` i objektlagringen
  `resultat`. `tillLagring` gör om allt till något IndexedDB kan spara: funktioner och
  Leaflet-lager bort, canvas → Blob (PNG, JPEG över 2 Mpx), Map/Set/fel märkta, egenskaper som
  inte är uppräkningsbara (husens `tak`) märkta i `__hkdolda`. `franLagring` gör tillbaka, och
  delade objekt (husen i `byggnader` och `byggnaderAlla`, träden) blir delade igen. Högst
  `MAX_PROJEKT` = 3 projekt och `TAK` = 600 MB (ungefärlig storlek: byte i arrayer och Blob,
  tecken i strängar); äldre projekt tas bort först, sedan sparas utan zip-filen, och är själva
  resultatet över taket sparas ingenting. Blir lagringen full (QuotaExceeded) görs ett försök utan
  zip-filen. Testlandskapet med alla tillval: 2 MB resultat och 12 MB zip.
- **app.js**: `sparaResultat(true)` sist i `visaKlart`. `planeraResultatSpara()` (1,5 s, utan
  zip-filen, `Resultat.sparaData`) efter `objektAndrat`, ändrad skiss i 3D-vyn och namnbyte.
  `nollstallResultat()` tar bort det sparade (`glomResultat`) om ett resultat visades, utom med
  `{ behall: true }` (i `oppnaProjekt`). Allt mot lagringen går i en kö (`resultatKo`), så att
  borttagningen vid Skapa hinner före sparandet efteråt. `oppnaPost` (vid start och från
  Senaste projekt) anropar `lasInResultat(id)`: läser, kontrollerar att projektet, utsnittet och
  systemet är desamma och att inget Skapa har börjat, gör om ortofotots canvas, och
  `visaInlastResultat` fyller sammanfattningen, ritar lagren (`ritaSparadeLager`, i samma ordning
  som Skapa), visar 3D-knappen och utskriften och säger *Underlaget från … är inläst från
  webbläsaren*. Zip-filen läses först när man väljer *Ladda ner* (`state.zipSparad`,
  `packaZipNu`). Raden *Sparat* i sammanfattningen (`visaSparat`) säger om det gick.
- **Sparat i webbläsaren**: varje projekt visar storleken på sitt senaste underlag; *Ta bort*
  tar bort det också. *Ta bort alla sparade filer* rör bara kommunfilerna.
- **Inte gjort**: inget besked om lagringen blir full utom raden *Sparat*; underlaget följer inte
  med i projektfilen (avsiktligt: projektfilen ska vara liten och utan Lantmäteriets data).

## Skapa-flödet i steg (sedan 0.13.4)

Blocket *Skapa underlag* i `app.js`. Lyssnaren på `#skapa` gör bara detta:

1. `lasSkapaVal(kor)`: läser och kontrollerar valen. Ger inget (och ett besked på statusraden)
   om något saknas. Inget är låst än.
2. Låser knappen och projektbytet, gör panelen `inert` och ramen fast (0.16.3), och tar bort
   resultatet från kartan. Det sparade resultatet tas bort först när terrängen är klar.
3. `planeraSkapa(kor)`: områdena (`kor.rm` i zonen, `kor.tmBox` i TM, med marginaler för
   skuggor 150 m, skyfall 60 m, hus 30 m, sektioner och horisontens 400 m) och förloppets
   vikter (`kor.delFramsteg`). Ger `false` om analysområdet blir över 6 km².
4. `T.lokal.vrid = kor.vrid`, och sedan stegen i `SKAPA_STEG` i tur och ordning:
   `skapaTerrang`, `skapaLaser`, `skapaByggnader`, `stallVolymerPaMarken`, `skapaAnalyser`
   (träd, höjd över mark, skuggor), `skapaMarklager` (höjdpunkter, lutning, skyfall),
   `skapaSkissfiler`, `skapaSkydd`, `skapaSektioner`, `skapaFastigheter`, `skapaMarktacke`, `skapaStrandskydd` (0.13.5),
   `skapaOrtofoto`, `skapaVagar`, `skapaSol`, `skapaFasadsol` (0.15.0),
   `skapaLagerPdf`, `skapaBlad`, `skrivBildguide`, `skapaProjektfilen`, `skapaSamladDxf`,
   `forberedZip` (0.13.5, förut `packaZip`), `noteraHamtminne`, `visaKlart`: 25 steg. Ett fel i
   ett steg utom `SKAPA_AVBRYTER` (terrängen, laserdatan, visningen) blir en varning med namnet ur
   `STEG_NAMN` (0.16.3).
5. `catch` (inloggningsfel och andra fel på statusraden, lagren som hann ritas tas bort) och
   `finally` (knappen, vridningen, projektlåset). Kom terrängen aldrig fram läses det förra
   resultatet in igen (0.16.3).

- **`kor`** är körningens objekt. Varje steg läser det det behöver överst
  (`const { val, r, epsg, filer, … } = kor;`) och lägger det det tar fram i `kor`
  (`const mos = …; kor.mos = mos;`). Det som skrivs om efter att det skapats läses alltid som
  `kor.x`: `vrid`, `vridText`, `rm`, `tmBox`, `dtmZ`, `harLaser`, `laserYta`, `laserTM`,
  `laserSek`, `laserDatum`. Övrigt som delas: valen (`val`, `format`, `np`, `volymer`,
  `skuggTider`, `skuggDatum`, `ogon`, `sektioner`), platsen (`r`, `epsg`, `mitt`, `mittTM`,
  `horLL`, `tt`, `franLL`), `namn`, `projekt`, `auth`, `behoverYta`/`behoverLaser`/`behoverDtm`,
  `mos` (höjddatan), `res` (terrängen), `X0`/`Y0`/`Z0`, `filer` (zip-filens innehåll),
  `infoNamn`, `extraInfo` (info-filens rader), `sammanExtra` (sammanfattningens rader),
  `varningar` och `senaste` (blir `state.senaste` i `visaKlart`).
- **Ett nytt steg** (till exempel sol på fasaderna): skriv `async function skapaX(kor)` bredvid
  de andra, läs det den behöver ur `kor`, fånga egna fel och lägg dem i `kor.varningar` så att
  resten fortsätter, och ställ den på rätt plats i `SKAPA_STEG`. Ska den ha en egen del av
  mätaren: lägg den i `plan` och `vikt` i `planeraSkapa`.
- **Ordningen spelar roll**: laserdatan räknas in i markmodellen från `skapaTerrang`,
  byggnaderna behövs för träden och skuggorna, volymerna ska stå på marken före analyserna,
  ortofotot läses före vägarna (bredden mäts i det), och bladet, projektfilen, den samlade
  DXF:en och zip-filen kommer sist.
- **Vridningen är fortfarande en inställning i `Terrang`** (`T.lokal.vrid`, läses av
  `Terrang.tillLokal` och `Analys.varldsfil`), satt under körningen och nollställd i
  `finally`. Granskningen pekade på det. Att göra den till ett argument rör ett tiotal
  anrop i flera moduler (DXF, LAS, IFC, världsfiler) och är inte gjort.
- **Inte gjort**: knappen Avbryt (granskningens punkt 8). Den blir enkel nu: en flagga i
  `kor` som slingan över `SKAPA_STEG` läser mellan stegen.
- Kommentarerna `// --- …` överst i stegen är kvar från den gamla funktionen.

## Laserdatan ruta för ruta (0.13.4)

- `Laser.lasRutvis(rutor, tmBox, auth, { klassFilter, framsteg, mottag })` läser varje ruta nod
  för nod och lämnar punkterna i TM till `mottag(del, ruta)`, en del per COPC-nod, som typade
  arrayer. Inget sparas, inget tak. Ger `{ antal, rutor: [{ id, antal }] }` (står i info-filen).
  `Laser.lasPunkter` finns kvar (allt i minnet, tak 6 miljoner) men används inte av appen.
- `Laser.samlare(max)` (lägg delar, `full` om taket sprängs) och `Laser.urval(p, behall)`.
- `Analys.ytsamlare(dtm, { utesluts, traffar })` → `lagg(p)`, `klar()` ger samma ytmodell som
  `Analys.ytmodell`. Med `traffar: true` följer `y.traffar` med: `Analys.traffrutnat`, antal
  mark- och objektträffar per halv ruta (två `Uint8Array`, 8 byte per m²).
  `Analys.hittaTrad(y)` läser träffarna där (eller bygger dem ur punkterna om de skickas med);
  den gamla listan över alla punkter (`punktIndex`) är borta. Provet träd/tak räknar träffar
  vars halvruta har mitten inom radien, i stället för varje punkt: på testlandskapet blir
  träden exakt desamma.
- `Analys.ytsamlareTM` för horisonten (TM), `Analys.vidSektion(sektioner, 2)` för att bara
  spara punkterna inom 2 m från en sektionslinje.
- Skapa (`skapaLaser`):
  markmodellen `dtmZ` görs före laserdatan. Per del: `tmSamlare` (TM), sedan
  `Laser.tillZon(del, epsg, rm)` → `ytsamlare`, `sekSamlare`, `filSamlare` (bara utsnittet, tak
  `MAX_PUNKTFIL` = 6 miljoner; över det ingen LAS/XYZ, med varning). `harLaser`, `laserYta`,
  `laserTM`, `laserSek` ersätter `pTM` och `pz`.
- Skalprov i Node: 20 miljoner punkter över 2,3 × 2,3 km tog 6,5 s och 365 MB för ytmodellen
  och träffarna, och 2 s för trädsökningen. Nedladdningen och uppackningen (laz-perf) är inte
  mätt; det är den som tar tid i webbläsaren.
- Gränserna är kvar: utsnittet får vara högst 4 km² (`MAX_AREA`, alltså 2 × 2 km), och
  analysområdet (utsnittet med marginaler, sektioner och horisontpunkt) högst 6 km²
  (`yta > 6e6`). Det ägaren såg vid 1–2 km sida låg alltså inom det tillåtna.

## 0.13.0 (`js/projekt.js`, blocket *Projektet* i `app.js`)

- `Projekt` är ren data utom `db*`: `nytt`, `las` (kontroll, `MIGRERA`, fyller
  i det som saknas), `bevara(gammal, ny)` (okända fält; `EGNA` = rättelserna,
  källorna och historiken bevaras inte), `innehall` (stabil JSON av projekt,
  plats, val, inmatning), `logga`, `somKopia`, `flyttaVolym(v, f)` (fotavtryck,
  primitivens x/y och vrid, nockriktning; vinkeln i mitten; avrundat till mm och
  1e-6°), `flyttaTradval`, `utanfor`, `packa`/`lasFil` (JSZip), `dbSpara`,
  `dbLas`, `dbTaBort`, `dbAlla`. Databasen `terrangunderlag` är version 2 både
  här och i `kommunfil.js` (samma uppgradering, båda stänger vid
  `versionchange`).
- `app.js`: `state.proj = { d, iDb, senastInnehall, filInnehall, sparadFil,
  bilagor, kandaHus, annanFlik }`. `byggProjekt()` = `lasPlats` + `lasVal` +
  `lasInmatning` (volymerna och sektionerna får id) + `bevara`.
  `oppnaProjekt(d, o)` ställer in panelen (`tillampaVal` skickar `change` på
  kryssrutor som ändras), räknar om till zonen och för in rättelserna bland de
  globala. `planeraSpara()` anropas från `lager.spara`/`lager.ta`, alla
  `change` i dokumentet, `visaUtsnitt`, `rensaUtsnitt`, volymer och sektioner;
  `sparaProjektNu` sparar bara om innehållet ändrats och inte för ett tomt
  projekt. Inget sparas förrän `startaProjekt` har kört (`state.projektKlar`).
- Rättelserna: hus och tak med id i `kandaHus` (husen i senaste Skapa, och de
  som redan fanns i projektet), träd inom utsnittet + 20 m. Trädens nycklar i
  localStorage är fortfarande i zonen; byter man zon känns de inte igen (som
  förut).
- Volymer, sektioner, horisontpunkt och projekt-id ligger inte längre i
  sessionStorage. `terrang-3d-dolda` gör det fortfarande, men följer med i
  `val.dolda3d`.
- `volym3d.js` laddas nu med sidan (för takytorna i DXF:en);
  `Platsanalys.dxfVolymer` skriver `SKISS_VOLYM` med 3DFACE (`Dxf.skriv` typ
  `yta`). Volymer med `golv: null` står på marken (förut 0).
- **AG oklart**: vid testet saknades skissen i "DXF:en", men skiss-DXF:en och
  den samlade hade lagren `SKISS_*` redan i 0.12.2 (då som linjer). Troligen
  var det volymerna som saknades som volymer, eller så avsågs
  skuggstudiens DXF som togs bort i 0.12.1. AÅ frågar vilken fil det gällde.

## 0.12.2

- `Utskrift.skuggblad(opt)`: med `opt.dok` och `opt.ruta = { x, y, w, h }`
  ritas rutnätet i rutan på den öppna sidan, utan sidbyte, rubrik och ordbild;
  nordpilen hamnar i rutans övre högra hörn och noterna längst ner i rutan.
  `Platsanalysblad.skuggsida` gör sidan med `sida()` och lämnar rutan ovanför
  ritningshuvudet; noterna hamnar till vänster om huvudet.
- `opt.byggnader` och `opt.volymer` (fotavtryck) ritas som linjer efter
  skuggor och kurvor, och varje ruta klipps mot utsnittet. `app.js` lägger dem
  i `skuggOpt` (`senaste.byggnader` är utan dolda hus).
- Provat genom att rendera båda PDF:erna med påhittade hus och skuggor i Node.

## 0.12.1

- **Horisonten**: `T.lasHojderGrov` läser varje ruta i ett eget `try`; en ruta
  som inte går att läsa (även 401) hamnar i `fel`, en som svarar 404 i
  `saknas`. Bara om ingen ruta går att läsa kastas det sista felet. `app.js`
  har ett eget `try` runt horisonten: misslyckas den görs soldiagrammet utan
  horisont och varningen säger det. Rutorna i `fel` står i varningen, i
  info-filen och i noten på soldiagrammet (`luckor`).
- **Orsaken är inte klarlagd.** Ett prov mot en ruta som inte finns gav
  `access-control-allow-origin` både utan och med inloggning (17 november), så
  404 utan CORS-huvuden var det inte. Testservern efterliknar ändå det fallet
  för saknade `.tif`. Med 0.12.1 blir soldiagrammet av med horisont; det
  räcker.
  Samma sak kan fälla `lasHojder` (själva utsnittet) vid kusten eller
  riksgränsen; den är inte ändrad, eftersom ett nätverksfel där inte ska
  tolkas som hav.
- **Solbladet**: `Platsanalysblad.solsida` ritar ram och ritningshuvud med
  `sida()` och sedan `Sol.soldiagramPdf` med `ruta = { x, y, k }` (A4-diagrammet
  skalat till k ≈ 1,10 mellan rubriken och ritningshuvudet). Skuggstudien fick
  samma ram i 0.12.2.
- **Leveransen**: `<namn>_platsanalys.pdf` i roten. Inga `_skuggor_*.dxf`,
  `_lutning_*.dxf` eller `_skyfall_*.dxf`; funktionerna finns kvar i modulerna.
- **`Geodata.hamta`**: ett XML-fel med status 200 ger *svarade med ett fel i
  stället för data: <ExceptionText>* och prövas inte via `geodata.php` (det
  hjälper inte). Varningarna 17 november (Skyddad natur med `<Exception`,
  Strandskydd och Vägar 502) kom från tjänsterna själva: Strandskydd och
  Vägar frågar Overpass direkt, och Naturvårdsverket svarade med ett
  XML-fel. (0.13.4: XML-felet berodde på appens fråga, inte på tjänsten, se
  överst.) `geodata.php` på VPS:en är ändå inte kontrollerad härifrån
  (testmiljön når inte servern).

## 0.12.0

- **Lagren som bild och PDF**: `Platsanalys.bildRutnat(r, s, maxPx)` (x0/y1 =
  mitten av övre vänstra pixeln, som världsfilen), `lutningBild(lt, r, 0,25)`
  (alla fyra klasser, vit bakgrund) och `skyfallBild(sk, r, 0,25)`. `lagerBild`
  i Skapa-flödet skriver `.jpg`, `_sweref.jgw` och `_lokal.jgw`. PDF:erna görs
  före platsanalysbladet (då finns hus och gränser) med `Utskrift.plan`, A3
  eller A1 om skalan blir grövre än 1:2 000. `lager.lutning = { konturer }`
  ritar vektorytor (klass 0 som grund under utsnittet); den gamla rasterformen
  `{ url, … }` finns kvar för kartutskriften. Skyfallet klipps mot utsnittet.
- **Samlad DXF**: `Dxf.sammanfoga(texter)` läser R12-filerna (både `Dxf.skriv`
  och `Terrang.dxf`), tar varje lager en gång (färgen från första filen) och
  alla objekt, och den sammanlagda utbredningen. Alla `…/_lokal.dxf` resp.
  `_sweref.dxf` i undermapparna, om de är minst två. Kontrollerat med ezdxf
  (0 fel). Kurvorna gör filen stor (cirka 1 MB för testtomten).
- **Vägar**: lagren `VAG_YTA_BIL_BERAKNAD`/`VAG_YTA_GANG_BERAKNAD`. I
  `profil` är medianfönstret `n = round(min(16, 7 · max(1, bredd/6)))` följt av
  `glid` (medel ±n/2). Ytorna på kartan är streckade och har ett verktygstips
  (de är nu `interactive`).
- **Utsnittet**: `ramGrepp` (osynlig polygon, bredd 16, Leaflet-canvas) →
  `startaRamDrag`/`ramFlytt`/`ramSlut` med musen (`mousedown` på lagret,
  `mousemove` på kartan, `mouseup` på dokumentet). Pekskärm är inte provad:
  canvas-lagret får kanske inte `mousedown` från ett finger. Punkt och radie:
  `satPunktlage`, `kvadratKring(x, y)` (mitten avrundas till 10 m),
  `state.mitt` följer med när ramen dras och nollställs av handtagen, ny
  ritning och koordinatfälten.
- **Lasso**: `vy3d.tradPaSkarm()` (klientkoordinater mitt i kronan för träd
  som syns och inte är dolda) och `markeraTrad([...])`. SVG över `#vy3d-yta`
  som släpper pekaren när slingan är ritad. `#vy3d-lassopanel`, Esc stänger.
- **Namnet**: höjdkurvor.se är ersatt överallt utom i CHANGELOG.md, som är
  orörd (historik). PDF:ernas ordbild är bara `Höjdkurvor`.
- **Flytten**: se `docs/FLYTT.md`. cad-apa har `HOJDKURVOR_ORIGINS` och
  `HOJDKURVOR_URL` i `src/ui/app/site.ts`; de måste ändras i cad-apa-sessionen.

## Vägar (0.11.0, `js/vagar.js`)

- `hamta` ger `linjer` (klippta mot utsnittet) och `alla` (15 m utanför, för
  ytorna). Varje linje har `lager`, `slag` (`bil`/`gang`, ur `KLASSER`), `typ`
  och taggarna `bredd` (width), `korfalt` (lanes), `enkelriktad`, `ytskikt`,
  `service`.
- `schablon(l)`: width → lanes × 3,25 + 0,5 → `SCHABLON[typ]` (enkelriktade
  60 %, driveway/parking_aisle 3 m).
- `matLinje`: stationer var 2 m (`stationer`, normal ur grannarna), färgen
  mitt på vägen (±0,3 × schablonen, inte grönt) som median i ett fönster ±3
  stationer, och bara om den är grå/gråbrun (största minus minsta kanal ≤ 70).
  Ut åt båda håll i steg om ¾ pixel tills två–tre pixlar i rad inte liknar
  (rgb-avstånd ≥ 42 eller grönt), högst 0,9 × schablonen + 1,5 m.
- `profil`: under 35 % stationer med båda kanterna → schablonen. Annars
  rullande median (±7) av bredd och sidförskjutning, bredden inom
  0,6–1,6 × schablonen (+1 m), förskjutningen högst 1,5 m eller en fjärdedel av
  bredden. OSM:s width går före bilden; gångvägar mäts aldrig.
- `ytor`: ett avståndsfält per slag (värde = halva bredden − avståndet till
  segmentet, max över segmenten, kanten −1 så att ringarna sluts mot
  utsnittet), `Terrang.kurvorForNiva` på nivå 0, `forenkla` 8 cm, `polygoner`
  (hål = inne i ett udda antal ringar). Rutan 0,2 m, grövre så att det blir
  högst 3 miljoner rutor.
- `app.js`: `val.vagytor` (underval, förvalt). Ortofotot läses före vägarna
  (`ortofotoPixlar`: getImageData ur `senaste.ortofoto.canvas`). Filerna
  `vagar/<namn>_vagar_*.dxf` och `_gangvagar_*.dxf` (bara om det finns sådana
  vägar). Kartan: `visaVagar` (lagren `vagar` och `gangvagar`), utskriften:
  `vagarTillUtskrift` (bara synliga lager), 3D: `vagar3d` (mittlinjer +
  ytornas kanter, draperade) och lagret `gangvagar` i vyn.
- Testdata: `make_orto.py` målar Bygatan (7,5 m, 1 m norr om OSM-linjen) och
  Skolvägen (5 m) grå. Gränssnittstestet: 2 vägar mätta, 2 schablon.
- **Inte provat på riktiga ortofoton.** Träd över vägen, skuggor, parkeringar
  och vägmarkeringar är de troliga felkällorna. Om det blir för brusigt:
  höj tröskeln för andel träffar eller fönstret i den rullande medianen.

## Enskilda träd och hus (0.11.0, `js/objektval.js`)

- localStorage `terrang-tradval` = `{ "x,y" (dm): { dolt, hojd, krona, art } }`,
  `terrang-husval` = `{ objektidentitet: { dolt } }`. `tillampaTrad` känner
  igen ett träd på exakt nyckel eller närmast inom 0,6 m (topparna ligger
  minst 1,5 m isär); `medDolda` ger alla med `dolt: true` (för 3D-vyn, så att
  index stämmer med `senaste.tradAlla`). Ändrade träd är kopior med `andrat`
  och `ra` (laserns höjd och krona). `Trad3D.art/typ` respekterar `t.art`
  (`gran`, `tall`, `lov`, `bjork`).
- Skapa: `senaste.tradAlla` (efter `tradVidByggnader`) och `senaste.trad`
  (med valen), `senaste.byggnaderAlla` och `senaste.byggnader` (utan dolda),
  `senaste.byggnaderDolda`. `skarBort` sätter dsm = dtm inom dolda kronor och
  fotavtryck (+0,5 m) innan skuggorna och volymerna.
- 3D-vyn: träden väljs med en lodrät cylinder per träd (`traffTrad`, 0,45 ×
  kronan), närmast av träd och hus vinner (`valjObjekt`). `bytTrad(i, t)`,
  `markeraTrad(i)` (gula ringar), `doljHus(id, dolt)` (objekten tas ur
  lagret), `lyssnaTrad`, testkrok `klickaTrad(i)`. Trädens InstancedMesh skapas
  nu i `placeraTrad` och växer vid behov (`tradMeshFor`), så att en ändrad art
  får plats.
- `app.js`: panelen `#vy3d-trad`, `#hus-dolj` i takpanelen, `#vy3d-dolda`
  (Visa dolda (n)). `objektAndrat` uppdaterar `state.senaste` och kartan
  direkt; när vyn stängs ber statusraden om Skapa igen. Testkrok
  `TERRANG_TEST.senaste()`.

## Till cad-apa (0.11.0)

- `ortofotoTillCadApa` skickar `senaste.ortofoto` som det är (full upplösning).
- `Utbyte.platspaket` lägger `art`, `modell`, `vrid` (grader moturs), `ljus` och
  `andrat` på varje träd och `tradmodeller` (`Utbyte.tradmodeller`: x öst, y
  norr, z upp, Float32 base64, cirka 330 kB för alla sju) när `Trad3D` finns.
  `trad3d.js` laddas därför i `index.html`. `vagar[].slag` och `vagytor`.
  Beskrivet i `docs/UTBYTE-CAD-APA.md`.
- **cad-apa läser inte de nya fälten än** (träden ritas som förut;
  trädmodeller står i cad-apas plan för 0.12.1). Ändra inget i cad-apa
  härifrån; nämn det för ägaren så att cad-apa-sessionen kan ta det.

## Modellera i 3D-vyn (0.10.0)

Beslutat 29 oktober (ägaren valde Claudes förslag): primitiver med exakta
mått, modelleras i 3D-vyn med en ortografisk toppvy, bara på dator. Analyserna
får volymerna som förut: fotavtryck + golv + takfot + takform.

- **`js/volym3d.js` (`Volym3D`)**, ren geometri, testad i `test/volym3d.test.js`.
  `v.primitiv = { typ: 'block'|'cylinder'|'prisma'|'polygon', x, y, vrid (grader
  moturs från öster), b, d | diam | pts, nock0, lankar, golvAuto, pa }`.
  `uppdatera(v)` räknar fotavtrycket (cylinder 32 hörn) och nockriktningen
  (prisma: = vrid, nocken längs bredden). `franVolym(v)` gör en polygon av en
  volym från cad-apa/DXF (golvAuto om golvet ligger på marken). `plan(v)` ger
  takfallen som plan med samma höjder som `Platsanalys.takhojd` (lägsta
  planet), `takytor(v)` exakta takfall och gavlar för konvexa fotavtryck
  (annars ritar vyn taket i rutnätet som förut). `snapp(fot, mal, tol)`: yta mot
  yta med hörnen i linje, sedan hörn mot hörn, sist hörn mot kant; `mal.prio`
  (volymer 0, hus 1, gränser 2). `kontakter` (sida mot sida, ovanpå, in i
  varandra) ger punkterna för kedjorna. `komponent`/`vaxlaLank`: grupper är
  sammanhängande länkar. `underlag`: volymen vars fotavtryck har mitten under.
  `synligaKanter` + `skarningar`: konturerna som union – varje kant delas i
  bitar om 0,5 m, och 16 provpunkter runt biten avgör om den ligger inuti, på
  en plan yta (8 av 16 inne) eller är en verklig kant; skärningslinjer där
  väggar korsar varandra och där tak/golv möter en vägg läggs till.
- **`js/vy3d.js`**: skissen ritas om med `ritaSkiss()` (väggar, sockel ner till
  lägsta marken, tak; konturerna som union utom medan man drar). Modelleringen
  ligger i blocket *Modellera* före `storleksandring`: pekarkrokar
  (`skissNed/Flytt/Upp/Klick`) körs före snurra/flytta. Flytta = dra i ett
  vågrätt plan på greppunktens höjd, hela gruppen följer, snäpp med tio pixlar
  i meter (Alt stänger av), golvet följer underlaget (`golvFor`, `foljUnderlag`,
  `ovanpa` hindrar att två volymer står på varandra). Kedjor och vridhandtaget
  är HTML-knappar i `.vy3d-overlagg` som projiceras i `uppdateraOverlagg`
  (anropas från `placera`). Historik: JSON av hela listan, högst 80 steg.
  Toppvy: `orto` (OrthographicCamera, upp = −z), `aktivKam()` används överallt
  där kameran behövs. API: `modellera`, `toppvy`, `nyVolym(mall, punkt?)`,
  `vald(id)`, `andraVald`, `taBortVald`, `kopieraVald`, `avstand(m)`, `angra`,
  `gorOm`, `avbryt(urModell)`, `lyssnaSkiss`, testkrokar `dra`, `vrida`,
  `lanka`, `kedjor`, `skarmpunkt`, `tittaPa`.
- **`app.js`**: panelen `#vy3d-modell` (Ny volym, Ångra, Gör om, fält för den
  valda), `skissFran3d` skriver tillbaka till `state.volymer` och
  `state.senaste.volymer`, sparar och ritar listan under 04 Skiss. När vyn
  stängs med en ändrad skiss: statusraden ber om Skapa igen (zip och PDF har
  den gamla skissen tills dess). Esc: avbryter placering, tar bort valet, går
  ur modelleringen, och först sedan stänger vyn.
- Kvar till **0.10.x**: bortskärning (urtag, kräver CSG och att analyserna
  får formen) och egna takfotslinjer. Takkonturer där två lutande tak möter
  varandra (vinkelrännor) ritas inte; tak mot vägg och vägg mot vägg gör det.

## Egen takform (0.10.0)

`Byggnad.takmodell(b, eget)`: `eget = { form: 'sadeltak'|'valmat'|'pulpettak'|'platt',
lutning, tvars, vand, nock }`. Det som inte anges passas till laserdatan. `tvars`
byter rektangelns axlar. Med egen vinkel tas nocken ur 90:e percentilen av
cellerna närmast nocken (en passning med fel vinkel drar annars nocken), och
takfoten får gå ner till 1 m över marken. Pulpettak: d = B ± v, D = 2B, ett
enda takfall. Inbuktade hus får den valda formen över rektangeln, ritad i
rutnätet. I 3D-vyn: klick på ett hus utanför modelleringen → `lyssnaHus` →
panelen `#vy3d-tak`; `bytTak(id, t)` byter taket och slår på Takformer. Valen
sparas i localStorage `terrang-takval` med objektidentiteten som nyckel.

## Träd (0.10.0)

Stiliserad low-poly: `Trad3D.typ(t)` väljer variant ur läget (gran, gran2,
tall, tall2, lov, lov2, bjork; ungefär var tredje lövträd björk), `modell(typ,
niva)`; de enkla är per art. En InstancedMesh per typ (detaljerade) och per art
(enkla). Högst 4 000 detaljerade på datorn, 600 inom 250 m på mobilen.
Realistiska träd (lövkort) är borttagna, och med dem LOV-varianterna av
materialen i *Bild för AI*. Ytor: 200–700 per detaljerat träd.

## Takformer i 0.9.2

`Byggnad.takmodell(b)` förbehandlar laserdatan som i 0.9.1 (egna punkter,
median mot skorstenar, riktningsfilter) men använder den bara för att passa en
form. Konvexa hus (yta / höljets yta ≥ 0,85): minsta omskrivna rektangeln kring
höljet (`rektangel`), lokala axlar u (lång) och v. Sadeltak: d = B − |v|;
valmat: d = min(B − |v|, L − |u|); höjd = takfot + tan(vinkel) · d. För varje
form och vinkel 5–60° är nocken medianen av hz + tan · (D − d), felet medel av de
85 % minsta avvikelserna. Sadeltak får 5 cm försprång, platt väljs om det är
högst 1 dm sämre eller vinkeln < 10°. Under 8 celler: sadeltak 35°. Takfot =
nock − tan · B, minst mark + 2 (annars flackare, under 5° platt). Takfallen
klipps ur höljet med halvplan (`klipp`), gavlar och kanter blir lodräta remsor
från takfoten. Inbuktade hus: bara valmat (d = avstånd till fotavtryckets
kanter) eller platt, valmat ritas i ett rutnät på 0,5 m; platt får ingen egen yta.
Ger `{ form, lutning, takfot, nock, pos, index }`. Inte provat på riktig
laserdata; vinkelhus med sadeltak i båda flyglarna blir valmade.

## 3D-vyn i 0.9.1

- **Färger**: `konturfarg(hex)` (konturerna och fotavtrycken utan höjd) och
  `gransfarg(hex)` (fastighetsgränserna); localStorage `terrang-3d-konturfarg`
  och `terrang-3d-gransfarg`.
- **Takformer**: `Byggnad.hojder` sparar `b.tak` (inte uppräkningsbar, följer
  inte med i JSON) med ytmodellen (`z`) och cellens egna laserpunkter (`punkt`,
  ur `y.ra`) i en ruta runt huset. `Byggnad.takmodell(b)` ger `{ takfot, nock,
  pos, index }` i zonen: tomma celler fylls med grannarnas punkter inom
  fotavtrycket (stängningen i `ytmodell` lyfter annars tomma celler nära
  nocken), avvikelser > 1,5 m från medianen 3 × 3 byts (skorstenar),
  riktningsfilter i två varv (fem celler längs den av fyra riktningar som
  varierar minst), takfot = 30:e percentilen av kantcellerna, nock = största
  värdet. Hörn utanför fotavtrycket flyttas till kanten på takfotens höjd.
  `app.js` (`takmodeller3d`) ger dem samma id som `somVolymer`; vyn bygger en
  grupp per hus (väggar till takfoten + tak med `takMat`, flatShading) och
  `takformer(på)` byter mot lådan. localStorage `terrang-3d-takformer`. Provat på
  testhusets sadeltak (nock 9,85 av 10 m) och ett syntetiskt valmat tak; inte
  på riktig laserdata. Finns inte efter att ett projekt öppnats utan laserdata.
- **Ögonhöjd**: `requestPointerLock` togs bort. Pekarlåset hanteras fortfarande
  om det ändå släpps, men vyn ber inte om det.
- **Realistiska träd** med lövkort fanns i 0.9.1–0.9.2, borttagna i 0.10.0.
- Testkrok: `TERRANG_TEST.byggnader` (husen med `tak`) bredvid `vy3d`.

## 3D-vyn i 0.9.0

Svaren som styrde (29 oktober): reglage för tid och datum, snabbval och
uppspelning; terrängen, husen och träden kastar skugga (trädskuggor kan stängas
av); en färg för alla befintliga hus och en egen för skissen; svarta konturer.

- **Skuggor**: `vy3d.skuggor(på)` och `vy3d.soltid(ms)`. Solen ur
  `Sol.solensLage(ms, lat, lon)`, azimuten minus meridiankonvergensen
  (`utsnittsMitt().konvergens`, som i `Analys.skuggor`). En DirectionalLight
  med ortografisk skuggkamera över utsnittet ± 0,75 × storleken, skuggkarta
  4096 (2048 på mobilen), PCF-mjuk. `shadowMap.autoUpdate = false`: skuggorna
  räknas om (`skuggaOm`) när solen, lagren, överdriften eller träden ändras.
  Terrängen och skissen är DoubleSide med `shadowSide = FrontSide`. Under
  horisonten: inget solljus. Datum, tid och uppspelning sköts i `app.js`
  (`soltid3d`, `uppdateraSol3d`, *Spela dagen* = upp till ned på 20 s).
  Riktningarna kontrollerade: lunch i mars ger skuggor mot norr, kväll i juni
  mot öster.
- **Konturer**: `EdgesGeometry` (20°, taken 30°) som barn till varje hus och
  skissvolym, av från början, valet i localStorage `terrang-3d-konturer`.
- **Färger**: `byggnadsfarg(hex)` och `skissfarg(hex)`; skissen har nu ett
  material för väggar och tak. localStorage `terrang-3d-husfarg` och
  `terrang-3d-skissfarg` (förval `#b9b3aa` och temats `annot`).
- **Träd** (`js/trad3d.js`): `Trad3D.art(t)` gissar gran (höjd/krona ≥ 2,4),
  tall (≥ 12 m och ≥ 1,6) eller löv; `modell(art, nivå)` ger trianglar 1 × 1 m
  med en normal per yta och färg per hörn; `variation(t)` vrider och ljusar efter
  läget. En `InstancedMesh` per art och nivå; `placeraTrad` delar upp efter
  avståndet till kameran (detaljerade: högst 6 000 närmast på datorn, 600 inom
  250 m på mobilen) och körs igen när kameran flyttat sig en bit.
  localStorage `terrang-3d-trad`.
- **Ögonhöjd**: `vy3d.ogonhojd()` växlar `lage` mellan `oversikt`, `valj` och
  `ogon`. Klick på marken (`traffMark`: går längs strålen i rutnätet och
  halverar), kameran 1,6 m över `markScen`, fov 60. Gå 4 m/s, springa 14 m/s,
  inom utsnittet. Pekarlås vid klick; när låset släpps (Esc) går den tillbaka.
  Spaken (`.vy3d-spak`) visas på pekskärmar. Esc i `app.js` går tillbaka i
  stället för att stänga när `lage() !== 'oversikt'`. Ingen krock med husen.
- **Bilder** (`vy3d.bilder({ skala, ai })`, `js/bild3d.js`): egen
  `WebGLRenderTarget` (MSAA 4, sRGB), `readRenderTargetPixels`, vänds och blir
  PNG. För AI: lera (alla ytor `leraMat`, linjerna dolda, vit bakgrund), djup och
  normaler med ShaderMaterial som `overrideMaterial` (utan MSAA, himlen
  genomskinlig), djupet kodat i 24 bitar. `Bild3D.djupbild` skalar 1/avstånd
  mellan 1:a och 99:e percentilen; `Bild3D.kanter` sätter linje vid djuphopp
  > 4 % och vikning > 35°. Zip:en byggs i `app.js` med en `_las_mig.txt`.
  Inte provat i Visoid.
- **Mobilen**: knappen *Val* (bara under 700 px) fäller ut lager, färger,
  bilder och knapparna i solraden; datum och tid syns ändå när skuggorna är på.
- Testas i `test/vy3d.test.js` och i 3D-delen av `ui_test.py`. Swiftshader i
  testmiljön ger låg bildfrekvens, så gånghastigheten i testet blir lägre än
  på riktigt (dt tak 0,25 s).

## IFC (`js/ifc.js`)

- En IfcBuildingElementProxy per byggnad med höjd, direkt i IfcSite (ingen
  IfcBuilding). IfcExtrudedAreaSolid från markhöjden (`b.mark − dz`) med
  djupet `b.hojd`; gårdar blir IfcArbitraryProfileDefWithVoids. Yttre ring
  moturs, hål medurs. Ett gemensamt grått IfcSurfaceStyle.
- Egenskaper i `Hojdkurvor_Byggnad`: objektidentitet, typ, ändamål, husnummer,
  namn, huvudbyggnad, markhöjd (RH 2000), höjd, tak, källa.
- GlobalId räknas ur `projektId` + lokal/sweref + objektidentitet (cyrb128),
  så att en ny export ger samma id. IfcSite.RefElevation = Z0 i den lokala filen.
- Ingen IfcMapConversion än; den lokala filen följer `Terrang.tillLokal` som
  DXF-filerna. Hus utan höjd hoppas över (räknas i info-filen).
- Kontrollerat med IfcOpenShell 0.8 (`validate` med EXPRESS-regler: 0 fel,
  geometrin skapas). Inte provat i Archicad.

## 3D-vyn, grunden (0.7.0–0.8.1)

`Vy3D.visa` får kurvor, fastighetsgränsernas linjer, vägarnas linjer och
fotavtryck för byggnader utan höjd. Linjerna draperas på marken med bilinjär
höjd ur rutnätet (punkter minst var 0,5 m). `vy3d.lager()` och
`vy3d.visaLager(namn, på)` styr lagren; knapparna byggs i `ritaLager3d` i
`app.js` och dolda lager sparas i sessionStorage (`terrang-3d-dolda`).
Sedan 0.8.0: `panorera(dx, dy)` flyttar målpunkten längs marken (högerdra,
mittenknapp, skift/ctrl-dra, två fingrar), hålls inom utsnittet ± en bredd och
följer markhöjden; dubbelklick och `aterstall()` går tillbaka. `kurvfarg(hex)`
byter kurvfärg; valet sparas i localStorage (`terrang-3d-kurvfarg`), förval svart.

## Koordinatdialogen

`Terrang.tolkaZon(x, y, hittaKommun)` prövar utsnittets mitt i alla 13
system. Ett system "passar" om punkten hamnar i en kommun som normalt använder
det (`data/kommuner.json`). Alla lokala zoner har samma falska östvärde, så
fel zon flyttar platsen 0,75–1,5 grader i öst–väst, och det händer att den då
hamnar i en annan kommun som också passar (Vimmerbys koordinater i 15 00
passar t.ex. en kommun längre västerut). Dialogen väljer i första hand den
kommun som redan är vald, sedan den zon som redan är vald, och säger alltid
vilka andra system som passar. Text med EPSG eller SWEREF-namn går före.

## Ortofoto (`js/ortofoto.js`)

- Söker i `/stac-bild/v1/search?bbox=…` (alla år, sidvis), väljer färgbilder
  (`rgbi`, `rgb`) i EPSG:3006, grupperade per flygår, typ och upplösning:
  helt täckande först, sedan senaste året, sedan finast upplösning. `cir`,
  `pan` och EPSG:3021 väljs aldrig.
- Upplösning: källans (0,16 m) om bilden ryms inom 16 Mpx och 8192 px per sida
  (iPhones canvasgräns), annars 0,25 / 0,5 / 1 m …
- Läser bara utsnittet ur COG:en med Range, från den grövsta översiktsnivån som
  är minst lika fin som målet, och ritar om bilinjärt till zonen (exakt
  omvandling var 32:a pixel, linjärt längs raderna). (0, 0, 0) är tomt.
  YCbCr-JPEG läses med `readRGB`. 16 Mpx tar cirka 1,3 s i Node.
- Zip: `ortofoto/…_ortofoto.jpg` med `_lokal.jgw` och `_sweref.jgw` (byt namn
  på en, som för höjd över mark). Kartan: eget pane (z-index 350) under de
  andra lagren, nedskalad till högst 2048 px. Utskriften: inom utsnittet, under
  marktäcket (som då blir halvgenomskinligt). 3D: textur, knappen Ortofoto slår
  av och på.
- **Okontrollerat mot riktiga filer**: att dl1 svarar på Range med CORS för
  `/bild/` (laserdatan på samma server fungerar), vilken komprimering och vilka
  översiktsnivåer Lantmäteriets COG:er har, och att band 1–3 är R, G, B (enligt
  produktbeskrivningen för RGBI). Felmeddelandena säger vad som stoppade.
- Testdata: `test/data/make_orto.py` (COG:er med kontrollinjer var tionde
  meter), `/stac-bild/` i testservern, `test/ortofoto.test.js`.

## Nästa session

0.17.12 är på `main` med läget utan konto stängt och NVDB av. Före öppnandet (se *Publik visning (0.17.10)* och `docs/PU-KONTROLL.md`):

1. **Ägaren på servern:** `pu-drift uppdatera` med det nya skriptet (spärrlistan, och gränsen `pulaser`; utan den hinner laserdatan inte fram),
   och kontrollera att systemkontot har Laserdata Nedladdning, skog, och Marktäcke Nedladdning, vektor. Grenen `pu-proxy` i apps
   är inte sammanslagen.
2. **Ägarens prov** med provnyckeln på hojdkurvor.se: JW–KB i `docs/SYNPUNKTER.md`.
3. **Texterna**: ägaren läser och beslutar intresseavvägningen och registerförteckningen (`texter-oppnandet.md`), och svarar på
   frågorna överst där (Fastmail, One.coms loggar).
4. **NVDB**: ägaren lägger nyckeln i `nvdb-config.php` på One.com-servern (README, *Vägar ur NVDB*). Titta på ett riktigt svar, rätta
   `js/nvdb.js` vid behov, låt ägaren jämföra de fyra platserna (KJ, KK) och sätt sedan `nvdbPa: true`. Uppdatera då texterna på Om-sidan
   (källor) och i `instruktioner.html`. Före marknadsföringen och före vägbyggaren.
5. Öppna (`pu-drift oppna`, `puOppen: true`) först efter JV.

Kvar från flytten (se `docs/FLYTT.md`): ta bort FTP-hemligheterna och `stang-webbhotellet.yml` när avstängningen är
gjord. (`url` i `apps/hojdkurvor/app.json` i agrellarkitektur/apps är klar: <https://hojdkurvor.se/>.)

Versionsplanen (24 november, ändrad av ägaren 1 december; omgivningen är en del av Skissa i 3D, beslut 24
november). Besluten 1 december står under *Besked 1 december 2026* i `docs/SYNPUNKTER.md`:

| Version | Innehåll |
|---|---|
| 0.15.0 | Sol på fasaderna (byggd 22 november; testas som CG–CK) |
| 0.15.x | Rättelser efter ägarens test av 0.14.x och 0.15.0 |
| 0.16.0 | Situationsplanen: yttre skal, annotering, ritningshuvud, teckenförklaring, PDF och DXF (byggd 22 november; testas som CÖ–DC) |
| 0.16.1 | Svar på testet 23 november (byggd 23 november; testas som DD–DQ) |
| 0.16.2 | BS, utsnittets format på mobilen (byggd 25 november; testas som DT) |
| 0.16.3 | Rättelser efter granskningen av 0.16.2 (byggd 26 november) |
| 0.16.4 | Rättelser efter ägarens test av 0.16.1 (DD–DJ), 0.16.2 (DT) och 0.14.4 (BÄ, BÖ, CA, CB) (byggd 27 november; testas som EE–EN) |
| 0.16.5 | Inkorgen DU, DV, DW, DX och datamodellen för 0.17.0 under ytan (byggd 28 november; testas som EO–ER) |
| 0.16.6 | Svar på de äldre testpunkterna (BG, BN–BR, BT–BV, AÄ): planvyns verktyg, smartmenyn, låsen, strandskyddet (byggd 28 november; testas som ES–EÅ) |
| 0.16.7 | Rättelser efter ägarens test av 0.16.6, CG, Öppna PDF, skyddad natur, entrépilen och DR (byggd 30 november; testas som EÄ–FF) |
| 0.16.8 | Rättelser efter ägarens test av 0.16.7, Avbryt, varaktigt hämtminne, sol på fasaderna med träd, flera entréer (byggd 30 november; testas som FG–FP) |
| 0.17.0 | Skissa i 3D med användarskapad omgivning etapp 1 (CL–CV), formpaletten med ikoner, och rättelser efter testet av 0.16.8 (byggd 30 november; testas som FT–GA) |
| 0.17.1 | Rättelser efter testet av 0.17.0 (byggd 30 november; testas som GB–GL) |
| 0.17.2 | Rättelser efter testet av 0.17.1 (byggd 1 december; testas som GM–GR) |
| 0.17.3 | Träd och sektioner i exporterna (DZ, EA, ED steg 1, EC) och soldiagram på höjd (DY) (byggd 1 december; testas som GU–GZ) |
| 0.17.4 | Rättelser efter ägarens test av 0.17.2–0.17.3 (byggd 1 december; testas som GÅ–HE) |
| 0.17.5 | Resten av Skissa i 3D, första delen: smartmenyn och palett gemensamma i 2D och 3D (HF, HG), mur, polygon, skiva, pelare, Vrid i tre klick, hus utan laserhöjd, texten om enkelheten (byggd 1 december; testas som HH–HN) |
| 0.17.5.1 | Resten av Skissa i 3D och svaren på testet av 0.17.5: punkterna att fästa mot, konturen, Vrid mot linje, pelarraden, sluten mur, spikfiltret, vinklarna, gården i skalet, gavelspetsarna, snäpp mot laserdatan (byggd 2 december; testas som HR–HÄ) |
| 0.17.6 | Redovisning enligt HMK – Kartografi 2025 (FS), fältet anteckning, ortofoto i platsanalysbladet, IfcMapConversion, och svaren på testet av 0.17.5.1 (byggd 2 december; testas som IC–IN) |
| 0.17.7 | Omgivningen etapp 3, biblioteket (CÅ, CT–CV), och svaren på testet av 0.17.6 (byggd 3 december; testas som IP–IX) |
| 0.17.7.x | Rättelser efter testet av 0.17.7 vid behov |
| 0.17.8 | Platsen för Archicad, steg 1–2 i `plan-archicad-tillagg.md`: paketet och skriptet i `archicad/` (byggd 8 december; testas som IY–JA) |
| 0.17.8.1 | Våningen på Z 0 och marken utan kjol (JB, byggd 8 december) |
| 0.17.9 | Proxybytet som eget skript (JC, byggd 8 december; första körningen godkänd 8 december) |
| 0.17.9.1 | Tydligt besked när kontot saknar behörighet (403 utan CORS-huvuden; byggd 15 december) |
| 0.17.10 | **PU-proxyn**: publik visning av fastighetsgränser, byggnader och ortofoto för besökare utan konto, efter Lantmäteriets beslut LM2026/189237. Proxyn på en egen server hos UpCloud (SE-STO1), läget utan konto, upplysningen och märkningen, kontrollen före publicering (JE–JV) |
| 0.17.10.1 | Vägarna när Overpass svarar med en felsida, fastighetsgränserna i hela utsnittet utan konto (byggd 23 december; testas som JX, KF) |
| 0.17.11 | Situationsplanen som en del av underlaget, texterna för öppnandet (byggd 23 december; testas som KG–KI) |
| 0.17.12 | Vägarna ur NVDB med OSM som komplement (av tills ägaren har jämfört) och spärrlistan i PU-proxyn (byggd 31 december; testas som KJ–KM) |
| 0.18.0 | Skalet och flik 01–03 (`plan-0.18.0.md`): arbetsgången (CD, CC, BK; Skapa delas i Hämta underlag och Skapa analys), ikonbaserat gränssnitt (BL) och omtaget av gränssnittet (HÖ, IA, IB). Mockupen godkänns först |
| 0.18.1 | Alternativen och Testa skissen (`plan-0.18.0.md`): alternativ med namn, analyserna per alternativ, rapporten och nedladdningarna |
| efter 0.18.1 | Vägbyggaren, steg 1–3 i `plan-vagbyggaren.md` (prototyp 1 finns; ägarens besked 4 december). Rättar också IO |
| 0.19.0 | Bedömning med regelbok för befintliga analyser |
| 0.20.0 | Förslag och sparade vyer (projektfilen etapp 3); förslagen jämförs också på bedömningen; IFC-import som förslag (EB) |
| 0.21.0 | Nya analyser, omgång 1: dagsljus på fasaderna, lutning/tillgänglighet, klimat, utsikt |
| 0.22.0 → | Geologi (etapp 0–4), bilagor (AM, AN, DS) och resten; nya analyser omgång 2 |
| ej bestämd | Omgivningen etapp 4 (CÄ, efter juristgranskning); sol på fasaderna: pagoda, STRÅNG, reflexer, krökta ytor, parametrar per träd, åtgärder (CW–CY, GS, FQ, FR; inte prioriterat) |

1. För in ägarens svar på 0.17.8 (IY–JA) och resten av JC (provet 8 december lyckades, men punkterna är inte besvarade
   en och en, och rapporterna `hojdkurvor_archicad_rapport.txt` och `hojdkurvor_proxies_rapport.txt` är inte
   inklistrade). JD (den vita lådan) behöver en plats att titta på. Rättelserna blir 0.17.9.x. Sedan i Archicad-planen: paletten (`ShowScriptUI`)
   med importen, vad som ska med och proxybytet, lagerkombinationerna, vägarna.
2. För in ägarens svar på 0.17.7 (IP–IV under *Måste testas före nästa version* i `docs/SYNPUNKTER.md`; IW–IX och de
   äldre under *Bra*). Rättelserna blir 0.17.7.x. Fråga om `bibliotek-config.php` ligger på servern och om
   `https://hojdkurvor.se/bibliotek.php` säger `"uppsatt": true`.
3. Nästa steg i planen för 0.18.0 (`plan-0.18.0.md` i claude.ai-projektet): glasmockupen ritas om först och godkänns
   före bygget. Svaret från Lantmäteriet (BÅ, CF) kan ändra biblioteket.
4. Kvar av Skissa i 3D (ägaren avgör): handtagen för nockände, var lutningen börjar och gering, Ersätt som växer ut ur
   ytmodellen.
5. Vägnamnen finns bara på situationsplanen (PDF och DXF), inte i planvyns förhandsvisning.

### Fastighetsnamn ur kartan (AX, byggt i 0.13.1)

Blocket *Fastighetsnamn ur kartan* i `app.js` (efter Punkt och radie).
`fastigheterVid` tar i tur och ordning `state.senaste.fastigheter` (om punkten
ligger i det senaste utsnittet och samma zon), kommunens fil i IndexedDB med
`baraSparad: true` (ingen HEAD-fråga, ingen inloggning; felet har
`inteSparad`) och sist Lantmäteriet med samma storleksfråga som Skapa.
Rutan kring punkten är 4 × 4 m. `Fastighet.vid(f, x, y)` ger ytorna som
innehåller punkten, största först. Status och fel visas i hjälptexten under
fältet (`#projekt-hjalp`). Topografiska webbkartans etiketter är en bild och
går inte att läsa.

## Lantmäteriets leveranser (kontrollerat 23 oktober)

- Ortofoto, byggnader och fastighetsindelning har licensen **CC BY 4.0**,
  avgift 0 kr, särskilda användarvillkor vid beställningen (GDPR,
  fastighetsregisterlagen). Varje användare behöver egen beställning.
- **Byggnader och fastighetsindelning**: en zip med en GeoPackage per kommun,
  `dl1.lantmateriet.se/byggnadsverk/byggnad_knKKKK.zip` och
  `dl1.lantmateriet.se/fastighet/fastighetsindelning_knKKKK.zip`. Byggnadsskiktet
  `byggnad`; 83 % av fotavtrycken inmätta vid takkanten, ingen höjd i datan.
  Fastighetsindelningen (2025) har skikten `registerenhetsomradesyta`,
  `registerenhetsomradesgrans`, `granspunkt`, `traktyta` m.fl., inget textskikt.
- **Ortofoto**: 735 samlingar i `/stac-bild/v1`, en per område och år. Svar för
  Vimmerby i `test/data/stac-bild-sok-vimmerby.json`. Rutor 2,5 × 2,5 km
  (0,16 och 0,25 m) eller 5 × 5 km (0,5 m).
- Riktiga filer för Vimmerby finns inte i repot. Be ägaren om dem om de
  behövs.

## Idéer som inte är beslutade

Beslut 1 december: ortofoto i platsanalysbladet och IfcMapConversion till 0.17.6, höjd för hus utan laserhöjd till
0.17.5 (med Ersätt). Strukna: rätta vägytor för hand, val av flygår för ortofotot.


- Dölja och rätta hus utan laserhöjd (fotavtrycken) och ge dem en höjd.
- Byggnader utan laserdata: höjd saknas (i 3D syns de som fotavtryck, i IFC
  saknas de); schablon per typ vore möjligt men osäkert.
- Byggnader i skuggstudien utan laserdata.

## Kvar sedan tidigare

- **cad-apa läser platspaketet** (`src/core/siteImport.ts`: terräng, träd,
  vägar, stompunkter, byggnader och fastighetsgränser), kontrollerat 27 oktober.
  Ändra inget i cad-apa härifrån. Fälten är beskrivna i `docs/UTBYTE-CAD-APA.md`.
- Platsanalysen: klimat (snölast, vind, växtzon) och buller står som KOMMER.
- Schakt och fyll följer med geologin (beslut 1 december). Strukna samma dag: solkarta, OBJ/GeoTIFF, IFC för
  terrängen och skissen, exempelprojekt.
- Licensvillkoren för Riksantikvarieämbetets och MCF:s data och
  kommungränserna (`data/kommuner.json`) är inte kontrollerade.
- Myndigheternas tjänster i kapitlet Skydd är bara testade mot låtsassvar.
- Flytten till hojdkurvor.danaid.cloud är klar (0.13.1); från 0.14.1 är adressen hojdkurvor.se. Lantmäteriet behöver
  inte godkänna adressen (kontrollerat 17 november). Se `docs/FLYTT.md`.

## Testmiljön

Utan GDAL går testdatan att bygga med en liten ersättare för `osgeo` ovanpå rasterio
(`pip install rasterio`, en mapp `osgeo/` med `gdal.py` och `osr.py` på `PYTHONPATH`, som bara
har det skripten använder: `GetDriverByName('MEM').Create`, `Open`, `Translate` till COG). Så
gjordes 19 november; ersättaren ligger inte i repot. Ett helt varv av `ui_test.py` tar
12–15 minuter med swiftshader. Testservern svarar sedan 0.13.4 som Naturvårdsverkets tjänster
och ger 502 på varannan Overpass-fråga, så två 502 i konsolfelen är väntade.

**apt-get hänger** i testmiljön 1 december (paketförråden nås med vanlig http, som proxyn inte släpper igenom). Då
fungerar `pip` (python3.12: `numpy<2`, `scipy<1.15`, copclib, rasterio, ezdxf, ifcopenshell; python3: pyproj,
playwright, pillow och `python3 -m playwright install chromium` utan `--with-deps`) och GDAL-ersättaren i
`test/gdal_ersattare/`: `PYTHONPATH=test/gdal_ersattare python3.12 test/data/make_dtm.py test/data` och samma för
`make_orto.py` (`make_landskap.py` behöver ingen GDAL). Ta inte med ersättaren på `PYTHONPATH` när riktig GDAL finns.
pdftoppm och pdftotext fanns redan.

GDAL saknas från början. Kör `apt-get update` först, annars hittas inte
paketen: `apt-get install gdal-bin python3-gdal poppler-utils`, och
`python3.12 -m pip install --break-system-packages "numpy<2" "scipy<1.15" copclib`
för `make_dtm.py`, `make_landskap.py`, `make_vektor.py` och `make_orto.py`
(kör `make_dtm.py` först). Testservern och gränssnittstesterna körs med
`python3` (som kan vara en annan version än 3.12):
`python3 -m pip install --break-system-packages pyproj playwright pillow` och
`python3 -m playwright install --with-deps chromium`. Kvarvarande 404 i
gränssnittstestet (`m643_*.tif` för horisonten och `topowebb-3006.gpkg`) är
kända luckor i testdatan. För att kontrollera IFC: `python3.12 -m pip install
--break-system-packages ifcopenshell pytest` och `IFC_UT=mapp node test/ifc.test.js`
(se `test/README.md`).
