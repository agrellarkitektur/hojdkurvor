# Ändringar

Versionsnumret står i `js/version.js` och visas i felrapporten och i
platsanalysbladet. En kortare version av listan finns under Ändringar på `om.html`.

## 0.17.12 – 2026-12-31

Vägar ur NVDB är byggt men inte påslaget, och PU-proxyn har fått en spärrlista för enskilda fastigheter.

- **Vägar ur NVDB** (`nvdb.php`, `js/nvdb.js`; av tills `nvdbPa` är satt i `config.js`, `?nvdb=prov` slår på det i en webbläsare).
  Linjerna, gatunamnen, vägslaget och vägbredden ur Trafikverkets öppna API. En OSM-väg som följer en väg av samma slag i NVDB
  tas bort, och resten (stigar, uppfarter) ansluts till NVDB:s linjer. Bredden tas ur NVDB, sedan ur ortofotot, sedan
  schablonen. Svarar bara en av källorna används den, med en varning; på OpenStreetMap väntar appen då högst 20 s.
- **Källan till vägarna** står rätt på utskrifter, situationsplanen, i info-filen, projektets underlag och utbytet med cad-apa.
- **Spärrlistan** (`pu/sparrlista.js`): efter en invändning går det att ta bort en fastighet ur läget utan konto. Ytan,
  beteckningen, husen på den och ortofotot över den tas bort på servern; gränslinjerna är kvar, eftersom de också är
  grannarnas. Märkningen i filerna och före nedladdningen säger då att uppgifter saknas. Går listan inte att läsa stängs de
  tre produkterna. Sköts med `pu-drift sparra`, `slapp` och `sparrlista`.
- **Om-sidan** säger vad en godtagen invändning innebär (visas när läget utan konto öppnas).

## 0.17.11 – 2026-12-23

Situationsplanen är tillbaka som en del av underlaget, och texterna inför öppnandet av läget utan konto är på plats.

- **Situationsplanen** (`visaSituationsplan: true`) har inget eget flöde längre. I Rita i plan finns måtten till tomtgräns,
  färdigt golv, entréerna, ledarna och koordinatlistan som vanliga verktyg och val. Finns det en byggnad i skissen gör
  steget `skapaSitplan` planen tillsammans med de andra filerna: PDF i skala, och DXF i både lokala koordinater och
  SWEREF, i mappen `situationsplan/`. Knapparna PDF och DXF i Rita i plan är borta. DXF:en fanns förut bara i zonens
  koordinater. Planen kopieras inte in i den samlade DXF:en, som redan har gränserna och husen.
- **04 Skiss** har gruppen *Situationsplan*: om planen ska med, format, skala, ritningshuvudets fält och *Öppna PDF*. Att
  ändra dem tömmer inte det som redan är skapat. Ryms en byggnad inte på det valda formatet kommer en varning.
- **Om-sidan** har avsnitten *Villkor för kartdata* och *Personuppgifter*, länkade från sidfoten och panelen. Det som gäller
  läget utan konto visas först när det öppnas (`data-pu`).
- **Läget utan konto** (fortfarande stängt): när det öppnas säger 01 Plats att inget konto behövs, inloggningen fälls ihop
  som ett tillval, och instruktionerna börjar med det. Text som kräver ett konto göms (`data-utan-pu`).

## 0.17.10.1 – 2026-12-23

- **Vägarna från OpenStreetMap** gav *Unexpected token '<' … is not valid JSON* när en Overpass-server svarade 200 med en
  felsida i XML. En sådan sida räknas nu som ett tillfälligt fel: nytt försök, sedan reservservern. Samma sak för svar där
  `remark` säger att frågan avbröts (förut blev det tyst inga vägar). `Vagar.hamta` frågar reservservern redan när
  huvudservern inte har svarat på 12 s, som `Geodata.overpass`, som fått samma rättelse för felsidor (vatten, strandskydd).
- **Reservservern** heter nu `overpass.private.coffee`, det nya namnet på `overpass.kumi.systems`.
- **Läget utan konto** (fortfarande stängt): fastighetsgränserna gäller hela utsnittet, högst 4 km², efter Lantmäteriets
  beslut LM2026/195389 den 23 december. Förut den valda fastigheten med 100 m runt om. Märkningen säger nu *för det egna
  ritarbetet* för alla tre produkterna. På servern ändras det med `pu-drift buffert 0`.

## 0.17.10 – 2026-12-22

Läget utan eget konto hos Lantmäteriet (PU-proxyn) är byggt men inte öppet, situationsplanen är dold tills vidare, och
Ersätt ger en form som får delas i biblioteket.

- **Situationsplanen är dold** (`visaSituationsplan: false` i `config.js`, ägarens besked 22 december). Rita i plan används
  för att modellera byggnader till analyserna. Borta ur gränssnittet: måtten till tomtgräns, verktygen Entré, Ledare och
  Fastighet, tecknen för huvud- och komplementbyggnad, hörnkoordinaterna och koordinatlistan, koordinatkryssen, ramen,
  ritningshuvudet, PDF och DXF, och i 3D-vyn avståndet till fastighetsgränsen efter ett snäpp. Yttermåtten och måtten
  mellan byggnader är kvar. Koden finns kvar och prövas av testerna (`TERRANG_SITUATIONSPLAN`), och entréer, ledare och
  mått som finns i ett projekt ligger kvar i det.
- **Läget utan konto** (`js/pu.js`, `pu/`): fastighetsgränser (den valda fastigheten med 100 m runt om), byggnadernas
  fotavtryck, ortofoto, höjddata, laserdata och marktäcke genom Höjdkurvors egen server hos UpCloud i Stockholm, efter
  Lantmäteriets beslut LM2026/189237. Upplysningen visas före nedladdningen och står i varje fil. **Stängt**
  (`puOppen: false`) tills kontrollen i `docs/PU-KONTROLL.md` är klar och ägaren har testat; det går att prova med
  provnyckeln. Avsnitten om läget på instruktions- och Om-sidan syns bara när läget är öppet i webbläsaren.
- **Ersätt efter ögonmått** (`Kropp.ogonmatt`): sidor och läge i halva meter, vinkeln i hela grader, räta hörn. Aldrig det
  riktiga fotavtrycket.
- **Hus i vinkel (L) blir två block** (`Kropp.vinkelDelar`): huvuddelen går hela sin längd och den andra in till dess nock, var
  och en med sitt tak ur laserdatan. De sitter ihop och visas som en byggnad, ett yttre skal, när ingen av dem är vald.
- **Vinkelrännan** ritas där två lutande tak möts (`Volym3D.skarningar`), i 3D-vyn och på sol på fasaderna.
- **Omgivningen fäster bara mot andra kroppar**, inte mot Lantmäteriets hus och fastighetsgränser, i båda vyerna och för
  Flytta, Rotera och Vrid mot linje. Dela stoppar kroppar med Lantmäteriets hörn, också fastighetsgränsernas.
- **Skriv ut i skala**: källraden kommer med i sin helhet. Förut kapades den efter sju rader.
- **Listan över fastigheterna** i utsnittet är borta ur info-filen, och **stompunkterna** är borta (Lantmäteriet slutar med dem
  som gratisprodukt). Bibliotekets kontrollsumma av husens fotavtryck är borta.
- Prov: nya `test/dold_situationsplan_test.py`, `test/ersatt_01710_test.py`, `test/pu_test.py` (märkningen läses i alla filer,
  också i Skriv ut i skala och 3D-bilderna), `test/pu.test.js` och `pu/test/pu.test.js`.

## 0.17.9.1 – 2026-12-15

Rättelse efter en användares felrapport: ett eget konto hos Lantmäteriet utan behörigheter gav *Kunde inte nå
Lantmäteriets server. Kontrollera nätverket*, fast webbläsarens konsol visade 403.

- **Orsaken**: Lantmäteriet svarar 403 (kontot saknar behörighet till produkten) utan CORS-huvuden, så webbläsaren
  ser ett nätverksfel och inte svaret. 401 (fel användarnamn eller lösenord) har huvudena och visades redan rätt.
- **Nekad eller nätverket**: när en hämtning från Lantmäteriet inte går att göra alls frågar appen servern en gång
  till i läget `no-cors` (`Terrang.serverSvarar`, sparat per server i 30 s). Svarar servern är det ett nekande och
  meddelandet säger vilken produkt som ska beställas för kontot; annars är det nätverket som förut. Gäller
  höjddatan, laserdatan, ortofotot, stompunkterna, Lantmäteriets karta, byggnaderna, fastighetsindelningen och
  marktäcket (`Terrang.felVidHamtning`).
- **Skilda meddelanden för höjddatan**: fel inloggning (401) ger *Kontrollera användarnamn och lösenord*; saknad
  behörighet (403 eller ett dolt 403) ger *Kontot saknar troligen behörighet … Markhöjdmodell Nedladdning* med en
  hänvisning till instruktionerna.
- **Resten levereras**: nekar Lantmäteriet en produkt i ett steg som inte avbryter (byggnader, fastigheter, ortofoto,
  stompunkter …) blir det en varning, och resten av underlaget blir klart. Förut stoppade ett nekande hela körningen.
  Höjddatan stoppar fortfarande, eftersom inget annat går att göra utan den.
- Prov: nya `test/behorighet.test.js` och `test/behorighet_test.py` (403 utan CORS-huvuden för höjddatan och för
  byggnader och fastigheter, och nätverket nere).

## 0.17.9 – 2026-12-08

Proxybytet för Archicad (steg 3 i `plan-archicad-tillagg.md`, först som eget skript; paletten kommer sedan).
Ägaren bad om det samma dag.

- **Nytt skript `archicad/Hojdkurvor_byt_till_proxies.py`**: läser de enkla träden (`HK Trad` på *HK Träd*, med
  sort och höjd ur GDL-parametrarna) och proxyerna på *HK Proxies* (en per biblioteksdel, med höjden i 3D och
  Enscapes `enscapeAssetId`), och visar en ruta (tkinter) med en rad per proxy och en kolumn per trädsort. Varje
  träd får en proxy på *HK Träd proxy*, på trädets läge och våning, skalad så att höjden i 3D blir trädets (A, B och
  höjd med samma faktor, sätt 1 i steg 0), slumpvis vriden. Flera proxies per sort fördelas slumpvis med trädets läge
  som frö, så samma träd får samma proxy och vridning efter en ny inläsning. Sorter utan vald proxy står kvar som
  enkla träd. Kopplingen sparas i projektdata (`hojdkurvor/proxykoppling`) och är förvald nästa gång; sorter som inte
  finns i platsen behåller sitt val.
- En ny körning tar bort skriptets egna proxies (Höjdkurvor-id `proxy:…`) och lägger nya; egna objekt på *HK Träd
  proxy* står kvar. Inläsningen av platsen rör fortfarande inte *HK Proxies* och *HK Träd proxy*.
- `LAS_MIG.txt`, `archicad/README.md` och instruktionerna beskriver bytet. Prov: nya `test/archicad_proxy_test.py`
  mot låtsas-Archicad; `GetGDLParametersOfElements` och `GetProjectData` tillagda i schemautdraget.

## 0.17.8.1 – 2026-12-08

Rättelse efter ägarens första prov av skriptet för Archicad (JB).

- **Allt läggs på våningen på Z 0.** Skriptet räknade höjderna från våning 0. Låg den inte på Z 0 (i provet på 4 m)
  hamnade marken och husen fel mot varandra, eftersom Tapir tar meshens nivå relativt våningen men träden och
  plattorna i projektets höjder. Nu blir våningen på Z 0 hemvåning för alla element (också linjerna och texterna, som
  annars hamnade på den aktiva våningen). Saknas en sådan våning skapas *Nollplan* under den lägsta (Tapirs
  `InsertStory`), så att ingen annan våning flyttas; skriptet kontrollerar efteråt att den ligger på 0 och att de andra
  ligger kvar. Ligger Z 0 mellan två våningar läser skriptet inte in något och ber om en våning på 0, eftersom Archicad
  annars flyttar upp våningarna ovanför.
- **Marken utan kjol under Z 0**: meshens referensplan ligger på hemvåningen (0) och kjolen är 0, så att kroppen slutar
  på Z 0. Går marken under Z 0 (en egen nollpunkt med Z) läggs referensplanet under den lägsta punkten, och rapporten
  säger det. Tar Archicad inte en kjol på 0 provas 1 cm.
- Rapporten skrivs också när inläsningen stoppas. Prov: `archicad_test.py` med ägarens våningar (ingen på Z 0, våning 0
  på 4 m), med en befintlig våning på Z 0 och med Z 0 mellan två våningar; `InsertStory` tillagd i schemautdraget.

## 0.17.8 – 2026-12-08

Platsen för Archicad: steg 1 och 2 i planen för Archicad-tillägget (`plan-archicad-tillagg.md` i claude.ai-projektet),
efter ägarens prov av Tapir-anropen i Archicad 29.1 (steg 0) och beskeden 8 december: Python och Tapir, samma repo och
licens, enkla träd först och proxybytet i efterhand, platsen direkt i projektfilen, och kartans nord i Archicad.

**Paketet i Höjdkurvor**

- **Platsen för Archicad** under 02 Underlag, Terräng (förvald med ritprogrammet Archicad): mappen `archicad/` i
  zip-filen med `plats.json`, `ortofoto_lokal.jpg` och `LAS_MIG.txt`. Antalet punkter i marken väljs (10 000, 40 000,
  80 000 eller 150 000; förval 40 000 efter provet i Archicad).
- **Marken som TIN** (`terrangTin`): markmodellen förenklad till högst så många punkter, 5 cm från rutnätet på tomten
  (fastigheten som heter som projektet, annars den som utsnittets mitt ligger på, plus 10 m) och 25 cm utanför. Ryms den
  inte höjs felgränserna, och varningen säger hur mycket.
- **Ortofotot i Archicads axlar**: omritat med vridningen inbakad, med nedre vänstra hörnet i projektets origo, eftersom
  Archicads textur börjar där (steg 0).
- **Vattenytor** (`vatten`) ur OpenStreetMap och marktäcket, klippta mot utsnittet, med öarna och nivån ur markmodellen.
  Strandskyddets vatten används när Skydd är valt, annars hämtas vattnet för utsnittet. **Strandlinjen** (`strandlinje`)
  följer med från strandskyddet.
- **Byggnaderna som ytor** (`byggnadsmodeller`): husen med taken ur laserdatan och skissens kroppar, med trianglarna i
  samma plan hopslagna till ytor så att Archicad inte ritar triangelkanterna.
- **Talen till Archicad** (`archicad`): survey point i projektets origo (E, N, Z0), EPSG, georefereringens x-axel,
  nord = kartans nord (rutnätsnord, ägarens besked), sann nord för jämförelse, utsnittets mitt och UTC+1 utan sommartid.
- `js/archicad.js` (nytt): ramen, talen, ortofotots avbildning, TIN:en (högerställda trianglar som delas där felet är
  för stort), vattenytorna, ytorna och paketet. `Platsanalys.fyllKlipptVatten` exporteras.

**Skriptet i `archicad/`**

- `archicad/Hojdkurvor_las_in_platsen.py` (nytt): körs med Tapir (2.2.0 provat i steg 0) i Archicad 29 och 30. Väljer
  `plats.json` eller zip-filen, ställer in survey point, georeferering, nord och platsen för solen, och bygger marken
  (mesh med ortofotot som yta), höjdkurvorna i plan, byggnaderna och skissen (morfer), husen utan höjd (fotavtryck),
  fastighetsgränserna (osäkra på eget lager), gränspunkterna och beteckningarna, de enkla träden (`HK Trad` med färg
  på stam och krona), vattnet (plattor på nivån + 2 cm), strandlinjen, stompunkterna och licenstexten, på lager som
  börjar med HK. Alla element får ett Höjdkurvor-id; en ny inläsning byter ut dem, det som saknar id står kvar.
  `HK Proxies` (dolt) och `HK Träd proxy` rörs inte. Rapporten sparas bredvid `plats.json`.
- `archicad/README.md`: installation (Tapir, Script Manager, GitHub-repot med mappen `archicad`) och lagren.
- `archicad/` följer inte med till servern eller i releasens zip (`publicera-vps.yml`, `release.yml`,
  `releaser-i-efterhand.yml`).

**Prov**

- `test/archicad.test.js` (nytt): ramen med och utan vridning, nord, ortofotots avbildning, TIN:en (tak, tomten,
  hörnen), vattenytorna (öar, dubbletter ur marktäcket, klippt strand, stor sjö), ytorna och paketet.
- `test/archicad_test.py` (nytt): skriptet mot ett låtsas-Archicad, två gånger, med varje anrop prövat mot Tapir
  2.2.0:s schema (`test/data/tapir-2.2.0-schema.json`, utdrag, MIT).
- **Inte provat**: skriptet i en riktig Archicad, ett riktigt ortofoto i biblioteket (tiden), meshens höjder (skriptet
  kontrollerar dem och skapar om meshen om referensplanet tolkas annorlunda), morfernas ytor och vattenplattorna.

## 0.17.7 – 2026-12-03

Biblioteket med användarskapade omgivningsbyggnader (CÅ, CT–CV; etapp 3 av den användarskapade omgivningen) och svaren
på ägarens test av 0.17.6 (IH godkänd; IC, ID, IE, IF, IG, II och fem övriga synpunkter). Ägaren bad om att köra 0.17.7
och publicera, och att anta att svaret från Lantmäteriet (BÅ, CF) blir positivt eller att det går att anpassa.

**Biblioteket (CÅ, CT–CV)**

- **Omgivning** under Befintliga byggnader i 02 Underlag: *Standardhus (laserdata)* eller *Användarskapade där de finns*.
  Valet sparas i projektet (`inmatning.omgivning`). Standardhusen är förval.
- **Per hus i 3D-vyn**: hus som har modeller i biblioteket har en liten lapp (◆). Klicka på huset: raden *Modell* har
  *Standard (laserdata)* och bibliotekets modeller (namn, bidragsgivare, datum). Valet för huset går före projektets,
  och en egen ritad kropp för huset går före *Användarskapade där de finns*.
- **Den valda modellen** läggs in i skissen som omgivning (befintligt, räknas inte i BYA) med en kopia av geometrin, så
  att projektet öppnas likadant även om modellen ändras. Analyserna (skugga, sol på fasaderna, horisont, skyfall) och
  filerna (DXF, IFC, mesh) följer valet, eftersom kropparna ersätter husen som andra kroppar. En kropp ur biblioteket
  visar varifrån den kommer, *Uppdatera till nya versionen* när det finns en nyare och *Standardhus i stället*.
- **Matchningen** (beslut 27 november): biblioteket sparar inget ur Lantmäteriets byggnadsskikt. Modellen har en
  kontrollsumma (SHA-256) av fotavtrycket på huset den ersätter; stämmer den ersätts huset. Annars ersätts de hus som
  täcker minst halva modellen och vars halva yta ligger under den (flera hus under en modell går). Utan träff visas
  modellen ändå och markeras för översyn.
- **Dela med andra i Höjdkurvor** på en omgivningskropp: namn, ditt namn (frivilligt) och bibliotekets nyckel. Bara den
  som har nyckeln kan lägga in modeller i den här versionen (ägaren lägger in de första landmärkena); öppet inskick med
  villkor är etapp 4 (CÄ). En byggnad ur biblioteket läggs in som en ny version av samma modell. Polygoner som tagit
  över Lantmäteriets fotavtryck rakt av kan inte delas.
- **Källraden** i upplysningen på situationsplanen, Skriv ut i skala och platsanalysbladet, och i info-filen:
  *Omgivning ur Höjdkurvors bibliotek, CC BY 4.0: modellnamn (bidragsgivare)*.
- **`bibliotek.php`** (nytt): läser modellerna i en ruta (`?bbox=`), en modell med versioner (`?id=`) och tar emot nya
  modeller och statusändringar med nyckeln. SQLite när PHP har pdo_sqlite, annars en JSON-fil med lås.
  Inställningarna i `bibliotek-config.php` på servern (nyckel och en skrivbar mapp utanför appen); utan den svarar
  läsningen med en tom lista och appen använder standardhusen. `bibliotek` i `config.js`.
- `js/bibliotek.js` (nytt): kontrollsumman, överlappet, matchningen och kropparna till och från biblioteket.

**Skissa i 3D och Rita i plan**

- **Kopiera härifrån fäster i planvyn (IC)**: mot hörn och mittpunkter också på originalet, som står kvar. Flytta
  härifrån fäster också mot kroppens ursprungliga läge.
- **Shift i orange (IC)**: den låsta riktningen ritas som en orange axel, i båda vyerna, också när man drar i planvyn.
- **Pelarraden (ID)**: när man drar en kropp eller en pelarrad i planvyn syns det ursprungliga läget streckat, och man
  fäster mot dess hörn, mittpunkter och pelarnas kontrollpunkter.
- **Muren (IE)**: ett dubbelklick (ett klick till på den senaste punkten) avslutar muren öppen där, i båda vyerna. Inga
  triangelkanter i konturen på ovansidan. Ny överkant *Rak per sträcka*: vågrät på varje sträcka, höjden över den
  högsta marken längs sträckan.
- **Vrid mot linje i 3D-vyn (IF)**: träffar fastighetsgränser, Lantmäteriets hus (också väggen, inte bara kanten vid
  marken) och andra kroppar, också när linjen går utanför bilden. Ett klick på ett hus eller marken tar närmaste vägg
  eller gräns inom 2–3 m.
- **Sockeln**: fältet *Sockel, m* för block, cylinder och polygon. Tomt = ner till marken under hela kroppen (som
  förut); ett värde, till exempel 0,5, ger en sockel så långt under FG, så att man kan kraga ut och ställa pelare under.
- **Bjälklagskontur vid FG**: en tunn linje runt kroppen vid golvet, som våningslinjerna.
- **Smartmenyn går att flytta**: dra i rubriken om den hamnar i vägen, i båda vyerna.

**Ritningarna**

- **Slipsen (situationsplanen)**: en spalt till höger hela vägen från ramens överkant till underkant, med norrpil och
  skalstock överst, upplysningen och licenstexterna (förut nere till vänster på kartan), koordinatlistan,
  teckenförklaringen och ritningshuvudet. Kartan till vänster blir mer kvadratisk och centreras i sin del, och inget i
  ramen döljer längre planen.
- **Höjdkurvornas siffror (II)**: står på linjen med foten mot den, på den högre sidan, i stället för att bryta den.
  Situationsplanen har en siffra ungefär var 60:e mm längs kurvan, minst en per kurva.
- **Ingen vit ruta bakom texter (II)**: vägnamn och texter över bakgrundskartan eller ortofotot får en tunn vit kontur
  runt tecknen i stället, på situationsplanen och i Skriv ut i skala.
- **Sol på fasaderna (IG)**: gränsen mellan synligt och skymt söks upp längs varje kontur, i stället för att en hel bit
  om 0,25 m föll bort; inga små luckor där en kant går in bakom en annan kropp.

**Övrigt**

- IO i inkorgen: redigerbart lager för vägarna (rätta OpenStreetMaps vägar efter ortofoto och tomtgränser), en egen
  utredning med mockup.

## 0.17.6 – 2026-12-02

Redovisning enligt Lantmäteriets HMK – Kartografi 2025 (FS) och svaren på ägarens test av 0.17.5.1 (HV godkänd; HR, HS,
HT, HU, HW, HX och åtta övriga synpunkter). Ägaren bad om att köra 0.17.6 med rättelserna och publicera.

**Skissa i 3D och Rita i plan**

- **Flytta och kopiera (HR)**: *Kopiera härifrån* bredvid *Flytta härifrån* i smartmenyn för ett hörn, i båda vyerna.
  Skriv en längd och Enter medan du flyttar: kroppen flyttas så långt mot punkten du siktar på (till exempel 1 m mot en
  mittpunkt). Shift låser riktningen där pekaren är, också när du drar en kropp i planvyn. Det ursprungliga läget
  ritas streckat med taket, och punkterna att fästa mot följer kroppen när vyn flyttas.
- **Pelaren (HS)**: en ruta runt pelaren med nio kontrollpunkter, hörnen, sidornas mitt (på omkretsen för en rund
  pelare) och mitten. Ett klick på en punkt ger *Flytta härifrån* och *Kopiera härifrån* från den. Andra kroppar fäster
  mot rutan och mitten, inte mot de många punkterna på en rund pelares omkrets. Ett klick på pelarens kant ger pelarens
  meny, inte sidans (ingen entré eller yttermått).
- **Muren (HT)**: *Öppna muren här* öppnar en sluten mur på sträckan du klickade på. *Ny punkt här* lägger en punkt mitt
  på sträckan och *Båge* gör sträckan till en cirkelbåge med en radie att skriva in (*Åt andra hållet*, *Rak
  sträcka*). Ett klick på en ände ger *Fortsätt rita muren*. Muren har ingen entré, inga numrerade hörn och inga
  triangelkanter på ovan- och undersidan i 3D-vyn. Smartmenyn i planvyn har en egen del för muren.
- **Den valda kroppens kontur (HT, HU)**: de synliga linjerna fulla och de dolda uttonade.
- **Vrid mot linje i 3D-vyn (HU)**: fungerar också när man klickar på en yta i stället för att pricka kanten, och säger
  till när klicket inte träffar någon linje.
- **Nocken i 3D-vyn**: *Vrid nocken 90°* och *Vänd pulpettaket* i smartmenyn för kroppen, samma i planvyn.
- **Ersätt i planvyn (HX)**: samma förenklade kropp som Ersätt i 3D-vyn (block med taket ur laserdatan när huset
  nästan fyller sin omskrivna rektangel, block med gård, annars en polygon). Menyn har *Ersätt i omgivningen* och
  *Ersätt som befintlig i projektet* i stället för *Ersätt* och *Ta in som befintlig*.
- **Ortho** är av som förval i Rita i plan. När det slås på väljer man linjen som det ska följa (F8 slår av och på).
- **Listan över kropparna** är hopfälld bakom en listikon, i planvyn och under 04, och pelarna står som en rad per
  pelargrupp.
- **Dubbelklick** i 3D-vyn återställer inte längre vyn (*Återställ vy* gör det).
- Vinkeln visas inte i en punkt där muren fortsätter rakt.

**Redovisning enligt HMK – Kartografi 2025 (FS)**, på situationsplanen, Skriv ut i skala och platsanalysens kartor:

- Höjdkurvorna i HMK:s brunt (170, 90, 0), 0,18 mm och 0,35 mm var femte meter; siffrorna (190, 110, 35) med
  överdelen mot högre höjd.
- Måttlinjer 0,18 mm och fastighetsgräns 0,25 mm. Lantmäteriets byggnader med grå kontur (takkant).
- Strandskyddet med gränsen 0,5 mm ljusblå och ytan inom 100 m ljus, strandlinjen 0,25 mm och sjöarna ljusblå. Som val
  i svartvitt (grå streckade linjer).
- Vägytor täckande grå med svarta kanter 0,18 mm; gång- och cykelbanor ljusare.
- Inga genomskinliga ytor som förval; genomskinligt som förut är ett val (*Genomskinliga ytor*).
- Träden i HMK-grönt 0,18 mm; färgen går att ändra under Träd.
- Teckenförklaringen har koordinatkrysset, strandlinjen, gång- och cykelbanor och *Befintlig byggnad, takkant
  (Lantmäteriet)*.
- Kartdeklaration i upplysningen: laserdatans skanningsdatum, fastighetsindelningens datum, att gränserna i
  registerkartan kan avvika flera meter, att Lantmäteriets byggnader är inmätta vid takkanten, och *Redovisning i
  huvudsak enligt HMK – Kartografi 2025*.
- Valen står under den nya gruppen REDOVISNING under 02 Underlag (`js/hmk.js`, sparas i `terrang-hmk`).
- **Vägnamnen** står längs vägarna på situationsplanen (PDF och lagret `SITPLAN_VAGNAMN` i DXF:en).

**Små tillägg**

- Fältet *Anteckning* under *Projekt eller fastighet*: sparas i projektet men står inte på ritningarna.
- Ortofotot ligger under platsanalysbladets kartor när det är hämtat.
- IFC-filerna har `IfcMapConversion` och `IfcProjectedCRS` (EPSG-koden, RH 2000): också den lokala filen bär sin
  placering i SWEREF 99 med nollpunkten, Z0 och vridningen.
- *Projekt eller fastighet* har inget exempel (*Staren 2*) i fältet längre, inte heller på Beställ-sidan.
- Sol på fasaderna (HW): kanter i inre hörn prövas också en bit närmare betraktaren, så att korta streck i konturerna
  inte faller bort.

## 0.17.5.1 – 2026-12-02

Det som inte hanns med i 0.17.5 av Skissa i 3D, och svaren på ägarens test av 0.17.5 samma natt (HP och HQ godkända;
HH, HI, HJ, HK, HL och HO och fem övriga synpunkter). Ägaren bad om att köra det som 0.17.5.1 och publicera.

- **Punkterna att fästa mot (HH, HK)**: medan man flyttar, vrider, ritar eller mäter i 3D-vyn syns punkterna på
  kroppen under pekaren: hörnen (fyrkanter), mitten av sidorna och kroppens mitt (ringar). Den som fäster är ifylld.
  Det ursprungliga läget för det som flyttas eller vrids syns streckat, och dess hörn, mittpunkter och sidor går att
  fästa mot (*Flytta härifrån*, att dra en kropp, *Vrid* och *Mät*).
- **Kontur genom allt (HK)**: den valda kroppen och dess grupp har en blå kontur som syns genom marken och andra kroppar.
- **Vrid mot linje i 3D-vyn (HK)**: A, eller *Vrid mot linje* i smartmenyn för kroppen och för en pil: klicka en sida på
  kroppen och sedan en sida på en annan kropp, ett hus eller en fastighetsgräns. Kroppen vrids kring mitten.
- **Pelaren (HI)**: rund eller rektangulär (*Form* i panelen och smartmenyn), med måtten i panelen och mitten som
  fästpunkt (ett grepp i mitten i stället för hörnen och pilarna). Ingen text, FG, area, tak eller mått till tomtgräns i
  planvyn och på situationsplanen, där den är fylld (lagret `SITPLAN_PELARE`, *Pelare* i teckenförklaringen). Panelen i
  Rita i plan har en egen del för pelaren, med mittens koordinater.
- **Pelarraden (HI)**: kolumner, rader och c/c i panelen och smartmenyn. Varje pelare är en egen kropp med fältet `rad`,
  länkade så att raden flyttas och vrids tillsammans. *Dölj pelaren* tar bort en pelare ur raden utan att raden går
  sönder; de dolda syns streckade när en pelare i raden är vald, och ett klick visar en igen (*Visa alla* alla). *Ta
  bort* tar bort hela raden. Måtten, formen och höjden gäller hela raden.
- **Sluten mur (HJ)**: klicka på startpunkten medan muren ritas (3D-vyn och planvyn), dra en ände till den andra, eller
  *Slut muren* i smartmenyn (*Öppna muren* tar tillbaka ändarna). Muren går runt utan ändar och är en ring med hål.
- **Murar har ingen text eller några mått** på situationsplanen och i planvyn: en sluten mur fick hela den inneslutna
  arean som text.
- **För höga hus och träd (HL)**: enstaka höga punkter i laserdatan (fåglar, brus) tas bort ur ytmodellen innan husens
  höjd och träden räknas (`Analys.spikar`): en cell mer än 4 m och 60 % över den näst högsta grannen får grannens höjd.
  Ett litet hus fick annars spikens höjd. Inte återskapat på riktig data.
- **Sol på fasaderna (HO)**: konturerna ritas efter ytorna, och varje bit om 0,25 m prövas med en stråle mot
  betraktaren mot kropparna; förut kunde en stor yta bakom täcka en del av en kant. Fasadernas nummer ritas sist, på en
  synlig punkt längs fasaden, och ligger inte längre bakom linjer och färger.
- **Vinklarna i hörnen**: polygon, skiva, mur och sneda former har vinkeln utskriven i varje hörn, med en båge i
  planvyn, när de är valda.
- **Innergården**: gården är ett hål i situationsplanens skal och planvyn och räknas inte i BYA. Texten står i en länga
  och huvudbyggnadens kryss går inte över gården. *Ersätt* och
  *Befintlig* gör ett hus med en rektangulär gård till ett block med gård (`Kropp.gardForm`; husdjupet är medlet av
  längorna). Gavelspetsarna i gårdens hörn: två trianglar per hörn i 3D-vyn växlar om längan går igenom.
- **Snäpp mot laserdatan (L)**: vägghöjden och takhöjden fäster mot takets nivåer och topp i laserdatan inom kroppen, och
  sidornas pilar mot takets kant. L slår av och på. Gäller efter Skapa med laserdata (ytmodellen följer med till 3D-vyn).
- **Planvyn och de nya kropparna**: punkterna i mur, skiva och polygon är handtag i planvyn; ett block med gård eller
  ändar ändras som en rektangel med hörnen.
- Projektfilen: fälten `rad` (pelarraden) och `primitiv.sluten` (muren) läses och kontrolleras; formatet är detsamma.

## 0.17.5 – 2026-12-01

Resten av Skissa i 3D, första delen: samma palett och smartmeny i 2D och 3D (HF, HG), mur, polygon, skiva och pelare,
Vrid i tre klick och hus utan laserhöjd. Ägaren 1 december: funktionerna och utseendet ska vara gemensamma i 2D och 3D.
Dessutom svaren på ägarens test av 0.17.4 samma dag (GÅ, GÖ, HA och HB godkända; GÄ och tre övriga synpunkter).

- **Sol på fasaderna (GÄ)**: bitar av linjen där kropparna möts som skyms av en kropp ritas inte längre (en stråle mot
  betraktaren från varje bit på 0,25 m). Förut syntes en bit strax bakom den högre kroppens hörn.
- **Terrängen som IFC**: markmodellen som en triangelyta (`IfcGeographicElement`, TERRAIN) i `topo/` (lokal och
  SWEREF), och i den samlade IFC:n i roten. Stora utsnitt glesas ut till högst 150 000 punkter.
- **Ersatta hus i byggnadernas IFC**: kroppar som ersätter Lantmäteriets hus ligger i `byggnader/*_byggnader_*.ifc`
  med kroppens form, inte i skissens IFC.
- **Mappen `terrang` i zip-filen heter `topo`.**

- **Smartmenyn i 3D-vyn (HF)**: ett klick utan att dra på ett hörn, en pil eller en kropp ger samma meny som i Rita i
  plan (`js/smartmeny.js`, gemensam). Hörnet: *Flytta* med `@dx;dy`, `längd<vinkel` eller `E;N` dit hörnet ska,
  *Vrid* i grader kring hörnet, *Flytta härifrån* (kroppen följer pekaren tills du klickar målet; hörnen fäster) och
  *Vrid kring hörnet*. Pilen: måttet och *Vrid, sidan som referens*. Kroppen: flytta och vrid kring mitten, *Vrid*,
  *Kopiera*, *Spegla*, *Lås form*, *Lås placering* och *Ta bort*.
- **Samma palett i planvyn (HG)**: Rita i plan har paletten *Ny kropp* med samma basformer och ikoner som 3D-vyn
  (`js/palett.js`). Cylinder, N-hörn, sfär och pelare placeras med ett klick eller `E;N`; diametern och höjden står i
  smartmenyn. Block och polygon är Rektangel och Polygon som förut.
- **Mur, polygon och skiva**: ritas med punkter i både 3D-vyn och planvyn. Punkterna fäster mot hörn, parallellt och
  vinkelrätt mot andra kanter (inom 1,7°) och i steg om 45° (Shift 15°, Alt fritt); en inskriven längd och Enter sätter
  nästa punkt i pekarens riktning. Enter eller dubbelklick avslutar, Esc tar bort senaste punkten. Muren följer marken
  och har tjocklek och överkant (följer marken eller rak) i panelen. Punkterna i mur, skiva och polygon är handtag i
  3D-vyn.
- **Pelare**: en egen objektstyp i paletten, en cylinder med 0,3 m diameter och 3 m höjd (`slag: 'pelare'`).
- **Inga byggnader**: mur, skiva och pelare räknas inte i BYA (också situationsplanens), får inga fasader och slås inte
  ihop med byggnaderna till ett skal (`Kropp.ejByggnad`).
- **Vrid i tre klick**: verktyget *Vrid* (R) i 3D-vyn: vridpunkt, referens och mål, som Rotera i planvyn. 45° i taget,
  Shift 15°, Alt fritt, eller en inskriven vinkel och Enter.
- **Hus utan laserhöjd**: fotavtrycken på marken går att klicka på i 3D-vyn, och *Ersätt* ger en kropp med 3 m
  vägghöjd och platt tak att ändra för hand. Takvalen döljs för sådana hus.
- **Text**: Skissa och instruktionerna säger att skissandet medvetet hålls enkelt: byggnadernas utsida, med få former;
  mer detaljerade modeller ritas i ett CAD-program och läses in som IFC senare.
- Kvar till en senare version: snäpp mot laserdatan, gavelspetsarna per hörn på innergården, handtagen för nockände,
  halvvalm och gering, gården i situationsplanens skal, och att ändra de nya kropparna med hörnen i planvyn.

## 0.17.4 – 2026-12-01

Rättelser efter ägarens test av 0.17.2 och 0.17.3 samma dag (GM, GP, GQ och GU godkända; GN, GO, GV, GW, GX och sex
övriga synpunkter).

- **Träden som IFC (GV)**: varje träd har 3D-vyns detaljerade modell (gran, tall, lövträd, björk, i rätt höjd och
  kronbredd och vriden som i 3D-vyn) i stället för en enkel stam och krona, som trianglar i tre delar (stam, björkstam
  och krona) med var sin färg. Utan modellerna (`modeller: false`) blir det den enkla formen som förut.
- **Träden i sektionernas DXF (GW)**: ett block per form (`TRAD_VY_LOV`, `TRAD_VY_TALL`, `TRAD_VY_GRAN`, 1 × 1 m med
  stammens fot i origo) insatt i stammen vid marken och skalat efter kronan och höjden, med höjd, krona och avstånd
  bakom snittet som attribut, så att de kan bytas mot egna symboler. Delarna som syns (utan det som skyms) ligger på
  lagret `SEKTION_TRAD_SYNLIGT`, som är avslaget.
- **Soldiagrammet (GX)**: underrubriken har punkten som decimalgrader med punkt (`56.701556, 16.003611`), som går att
  klistra in i en kartsökning, och plushöjden med höjden över mark. Punkten är den valda horisontpunkten om den finns.
- **Konturerna i sol på fasaderna (GN)**: takets bortre kanter och andra kanter mot luften ritas lika kraftigt som de
  främre (bitarna intill täckte förut halva strecket), och linjerna där två kroppar möts (en lägre kropps tak mot den
  högres vägg, väggar som korsar varandra) ritas. Kanter mitt på en yta där två kroppar möts plant ritas inte.
- **Ersatta hus i analyserna (GO)**: kroppar med status befintlig och omgivningen (Ersätt) ritas som befintliga hus
  på platsanalysens kartor, i Skriv ut i skala och i skuggstudien, inte som röda skissade volymer. Skissade kroppar i
  samma byggnad ritas som ett skal utan linjer där de möts (`Kropp.kartytor`).
- **Två mått till tomtgräns från samma hörn**: smartmenyn i planvyn har *Mått till en annan tomtgräns härifrån* när
  hörnet redan har ett mått. Det nya går vinkelrätt till närmaste gräns åt ett annat håll (mer än 30° från det första)
  och kan dras till en annan gräns som de andra.
- **Kroppar och träd utanför utsnittet**: skissade kroppar som ligger helt utanför utsnittet (mer än 10 m) och egna
  träd utanför det kommer inte med i analyserna och filerna, med en varning. De finns kvar i projektet. Zooma allt i
  ritprogrammet visar då projektet.
- **Skissen som IFC**: `skiss/*_volymer_lokal.ifc` och `_sweref.ifc` med ett objekt per kropp och samma form som i
  3D-vyn, status, golv och höjd i egenskaperna `Hojdkurvor_Skiss`. **Samlad IFC** i roten (`*_samlad_lokal.ifc`,
  `_samlad_sweref.ifc`) med befintliga byggnader, skissen och träden i en fil, när minst två av delarna finns.
- **Träden är ungefärliga**: situationsplanen, sektionerna och Skriv ut i skala säger att träden ur laserdatan är
  högst ungefärliga och att fel förekommer.

## 0.17.3 – 2026-12-01

Träd och sektioner i exporterna och soldiagram på höjd (DZ, EA, ED steg 1, EC och DY ur inkorgen 29 november).

- **Trädsymbolen (DZ)**: välj under Träd om träden ska ritas efter art (lövträd och barrträd), som lövträd, som
  barrträd eller som ring. Symbolen gäller i DXF-filerna, utskriften i skala, situationsplanen och sektionerna. Arten
  väljs per träd i planvyn eller 3D-vyn, annars gissas den ur formen som i 3D-vyn (`js/tradsymbol.js`).
- **Träden som block i DXF (EA)**: ett block per symbol (`TRAD_LOV`, `TRAD_BARR`, `TRAD_RING`, radien 1) insatt i
  stammen på marken och skalat efter kronan, med attributen HOJD, KRONA, ART, TOPP och MARK. Blocken kan bytas mot
  egna. Situationsplanens DXF har samma block. `Dxf.skriv` skriver block och insättningar, och den samlade DXF:en
  tar med blocken.
- **Träden som IFC (ED steg 1)**: `trad/*_trad_lokal.ifc` och `_sweref.ifc` med ett IfcGeographicElement per träd,
  stam och krona, ursprunget i stammen vid marken och art, höjd och krona i egenskaperna `Hojdkurvor_Trad`, för
  Revit och Archicad. CSV:n har fått kolumnen `art`. Att byta mot Enscape-proxies automatiskt (steg 2) är inte gjort.
- **Sektionerna (EC)**: ritar husen, skissen och träden i snittet och bakom det, ut till ett siktdjup (förvalt
  30 m). Det som skärs fylls, det bakom ritas som synliga kanter (skymt av hus, skiss och terräng närmare snittet),
  och terrängen bakom syns där den reser sig över marken i snittet. Husen har taket ur laserdatan. Siktdjupet är en
  streckad linje på kartan med ett handtag att dra i, och står i sektionslistan; det sparas i projektet och
  projektlänken. Nya DXF-lager och en PDF med en sektion per A3-blad (`js/sektionsvy.js`, `js/sektionsblad.js`).
- **Soldiagram på höjd (DY)**: *Fler höjder* under Horisont ger ett soldiagram till per höjd i mappen soldiagram,
  med horisonten räknad från den höjden, till exempel en takterrass. Höjd över mark, eller plushöjd med + först.
  Platsanalysen visar bara den första höjden.

## 0.17.2 – 2026-12-01

Rättelser efter ägarens test av 0.17.1 natten till 1 december (GB och GH godkända; GC–GG och fyra övriga synpunkter).

- **Sfärens kontur i 3D (GC)**: sfären, runda cylindrar, valv, koner och kupoler har konturen mot luften, inte bara
  mot marken. Silhuetten räknas om när kameran flyttar sig (`Kroppgeo.silhuett`).
- **Sol på fasaderna (GD)**: väggen ovanför en lägre kropp som sitter an mot den föll bort på bladet (hela
  triangeln prövades mot den andra kroppen vid sin mitt); nu prövas varje bit, och bitarna vid kroppen delas finare.
  Djupet på bladet räknas längs blicken, och konturerna ritas som egna streck så att de inte blir streckade.
- **Sidorna i sol på fasaderna**: sida 1 har översikterna utan träd överst och med träd och omgivning under, och en
  ruta med slutsatser (mest och minst sol, högsta samtidiga topp, vad som skuggar mest och söderfasader i skugga)
  och vad som ingår. Fasadkorten börjar på sida 2, 24 per sida.
- **Omgivningen i sol på fasaderna**: utan träd skuggar byggnaderna, terrängen och de befintliga husen ur
  laserdatan. Övrig växtlighet i ytmodellen (buskar och träd som inte är egna träd i listan) skuggade förut också
  utan träd; nu räknas den inte alls, och träden bara som kronor i *med träd*.
- **Ersatta hus i planvyn (GE)**: en kropp i omgivningen (Ersätt) ritas som de befintliga husen, utan skraffering,
  texter, mått eller hörnnummer, och slås inte ihop med en byggnad i projektet som den rör vid.
- **Runda byggnader (GF)**: en sfär eller rund cylinder har bara mitten i koordinatlistan och hörnkoordinaterna,
  inga hörngrepp i planvyn, och två mått till tomtgräns från mitten, vinkelrätt mot de två närmaste gränserna i olika
  riktningar.
- **Golvnivåerna (GG)**: *Hel vid gränsen mot den andra golvnivån* i planvyns panel väljer vilken kropp som ritas
  hel; gränsen följer dess kant inne i den andra (`nivaHel` i projektet).
- **Texten på en sammansatt byggnad**: står mitt i hela byggnaden, längs dess längsta sida (vågrätt när sidorna är
  lika långa). När en av kropparna är markerad står samma text kvar och går att dra; kropparnas egna texter visas
  inte längre ovanpå den.
- **3D-vyn** öppnades med Skissas blå ram kvar när den stängts i Skissa.

## 0.17.1 – 2026-11-30

Rättelser efter ägarens test av 0.17.0 samma dag (FT–FÖ; FV godkänd) och ägarens övriga synpunkter.

- **Handtagen i 3D (FT)**: handtagen och ikonerna låg en bild efter kameran och darrade när vyn rörde sig; nu
  projiceras de med kamerans aktuella läge. Push-pull-handtagen är pilar mitt på ytan de drar i, vridna efter
  riktningen, och en sida som vetter bort från kameran har inget handtag. Nya grepp i hörnen flyttar kroppen, och
  hörnet fäster mot andra hörn (Alt utan).
- **Konturerna i 3D (FU)**: konturerna räknas ur kroppens mesh (`Kroppgeo.kanter`): alla veck, också graterna på
  ett flackt valmat tak. Krökta ytor (sfär, rund cylinder, valv, kon, kupol) får inga konturer på fasetterna. Ytorna
  skjuts lite bakåt i djupet, så att konturerna blir lika tjocka framför och bakom.
- **Sol på fasaderna (FW, FX, FY, FZ)**: byggnaderna på bladet ritas ur samma mesh som 3D-vyn, så att valm,
  brutet tak, pyramid, valv, sfär och innergård syns som de är, utan renderingsfel. Krökta ytor har bara
  silhuetten som kontur. Gavlarna på de nya taken och gårdens fasader räknas; fasaderna mot gården är egna kort
  (*mot gården*). Kroppar i omgivningen (Ersätt) är inga byggnader på bladet utan ritas som omgivning. Träden är
  3D-vyns detaljerade modeller i sin höjd och kronbredd, uttonade när de står framför en byggnad.
- **Sfären blev en cylinder** när analyserna uppdaterades (`Volym3D.franVolym` gjorde om den till en polygon).
- **3D-vyn kunde inte öppnas** efter att den stängts i Skissa (*Cannot set properties of null*).
- **Staplade kroppar** föll ner till marken när de låstes ihop med kroppen under.
- **Våningarna** syns som tunna linjer runt fasaderna i 3D-vyn.
- **Skärmtak** som tillval på block och cylinder i 3D: taket på stolpar, utan väggar (samma som *Redovisas i plan:
  Skärmtak*).
- **Taken i planvyn och 3D-vyn är desamma**: Platt, Pulpet, Sadel, Valm, Brutet, Pyramid, Valv, Kon och Kupol med
  samma ikoner. Valm på ett block är sadeltak med båda ändarna som takfall. Verktygen i Rita i plan har ikoner.
- **Måtten**: meter med två decimaler och plushöjder med tre, också när de är jämna. En rund byggnad måttsätts med
  radien (dra för att vrida måttet, klicka för att ändra radien) och ett mått till tomtgränsen. Olika golvnivåer i
  samma byggnad får en streckad gräns i planvyn, på situationsplanen och i DXF:en (lagret `SITPLAN_NIVAGRANS`).
- **Koordinatkryssen (FÖ)**: kryss och värden som skulle krocka med värdena längs den andra kanten tas bort, med
  strecken. Strecken vid ramen går under hela koordinattexten.
- **Entréns smartmeny (FÄ)**: fältet heter *Avstånd, mm* och bryts inte.
- **cad-apa** står inte längre i hjälptexten vid Importera fil.

## 0.17.0 – 2026-11-30

Skissa i 3D (etapp 1 av den användarskapade omgivningen, CL–CV) och rättelser efter ägarens test av 0.16.8 samma
dag (FG–FL; FG, FK och FL godkända).

- **Visa och Skissa**: 3D-vyn har två lägen. I Visa går inget att ändra. I Skissa har vyn en blå ram och ett svagt
  blått rutnät draperat på marken, vänster musknapp redigerar bara (välja, flytta, handtagen) och högerknappen gör
  ingenting. Mitthjulet panorerar och Shift + mitthjulet snurrar, i båda lägena; Shift läses vid varje rörelse.
- **Formpaletten med ikoner**: Block, Cylinder, N-hörn och Sfär placeras med ett klick. Taken Platt, Pulpet, Sadel,
  Brutet, Pyramid, Valv, Kon och Kupol, de som går för den valda kroppen. Lutningen och takhöjden står i panelen med
  två decimaler, och lutningen sätts exakt. Dagens block, cylinder och prisma skrivs om i den nya modellen när de
  får ett nytt tak eller dras i ett handtag (`Volym3D.tillNyStil`), med samma fotavtryck och tak.
- **Handtagen**: push-pull på sidorna (motsatta sidan står still), vägghöjden och takhöjden, med måttet bredvid
  medan man drar. De fäster mot andra kroppars hörn och höjder, annars mot hela decimeter; Alt utan snäpp. Klicka
  på ett handtag och skriv ett mått och Enter. Bara handtagen går att dra, inte ytorna.
- **Ändarna och gården**: varje ände på ett block med takfall är gavel, valm eller egen lutning, med halvvalm
  (*Börjar vid*) och gering. Innergård med ett husdjup på block och cylinder. Brutet tak med nedre lutning och
  bredd.
- **Verktygen**: Stapla, Kopia (Ctrl+D), Spegla (ändarna och gårdens hörn byter sida), Förena (J), Lås, Mät (M),
  Ta bort, Ångra och Gör om, och Ctrl+C, Ctrl+X och Ctrl+V.
- **Ersätt (CM)**: klicka på ett befintligt hus och välj Ersätt. En kropp med husets form, höjd och tak ur
  laserdatan läggs på platsen som omgivning och huset döljs. Ett nästan rektangulärt hus blir ett block, andra ett
  fritt fotavtryck. Också i planvyns smartmeny.
- **Roll (CS)**: projektet eller omgivningen. Omgivningen ritas i husens färg, räknas i skuggorna, horisonten och
  sol på fasaderna men har inga fasader, mått eller BYA, och ritas som ett befintligt hus på situationsplanen.
  *Dela med andra i Höjdkurvor* finns men är avstängd.
- **BYA och BTA**: under panelen, för byggnaderna i projektet. BTA räknas våning för våning som unionen av
  kropparna med minst så många våningar; våningarna är satta eller uppskattade ur vägghöjden (3 m per våning).
- **Analyserna** läser kroppar med brutet tak, valv, pyramid, kon, kupol, sfär och gård ur meshen
  (`Platsanalys.takhojd`), och innergården är inget hinder i skuggorna och sol på fasaderna. Mur, polygon med höjd
  över mark och sfär har inga fasader i sol på fasaderna (`Kropp.harFasader`).
- **3D-vyn från planvyn (ägarens synpunkt)**: Stäng och Esc går tillbaka till Rita i plan, inte till panelen.
- **Pulpettak (ägarens synpunkt)**: *Högsidan här* i smartmenyn när man klickar på en sida i planvyn.
- **Entréerna (FH)**: en ny entré får samma form som den förra (den senast ändrade pilen). Namnet på en entré mot
  nordväst, norr eller nordost vänds, så att det alltid går att läsa.
- **Koordinatkryssen (FI)**: värdena står vid strecken längs ramen som på en nybyggnadskarta, nordvärdet vågrätt
  ovanför strecket och östvärdet lodrätt till höger om det, läst uppifrån och ned. Också krysset uppe till vänster
  har värden (de flyttas förbi varandra). Kryss och streck närmare ramen än 4 mm ritas inte.
- **Sol på fasaderna (FJ)**: PDF:en öppnas direkt under 03 Analys (också soldiagrammet och skuggstudien). Nyckelplanen
  skriver byggnadernas namn. Taken delas i bitar på högst 1,5 m och ritas med konturer (nock, takfot, gavel och
  grat), så att ordningen mot väggarna intill blir rätt, och punkterna sticker inte längre upp över gaveln. En ny
  sida visar byggnaderna med träden och de befintliga husen inom 25 m genomskinliga, med fasaderna i summans färg
  med träden. Tabellen *Per kropp och väderstreck* och förklaringen ryms inom marginalen, och tabellen har en
  kolumn *Med träd*.

## 0.16.8 – 2026-11-30

Rättelser efter ägarens test av 0.16.7 samma dag (EÄ, FA, FB, FE, FF; EÖ godkänd) och ägarens övriga synpunkter.

- **Strandskyddet och de andra tjänsterna (EÄ)**: svaren från OpenStreetMap (vägar, vatten, skyddad natur) och
  myndigheternas karttjänster (skydd, lämningar, översvämning) sparas i webbläsaren i 30 dagar (IndexedDB,
  `hojdkurvor-hamtat`). Samma utsnitt behöver inte vänta på dem igen, inte heller efter omladdning, och en
  tjänst som för stunden är nere gör inget så länge svaret finns sparat. Vattenfrågan är mycket tyngre än
  vägfrågan (en stor sjö som Vättern är en relation med hundratals vägar som Overpass måste sätta ihop), och
  det är den som faller när Overpass är hårt belastad.
- **Uppdatera**: knappen säger *Uppdatera* också efter omladdning när utsnittet är detsamma som det sparade
  resultatet, med en rad om vad som finns sparat. Den räknas om när resultatet läses in.
- **Avbryt**: under Skapa finns *Avbryt*. Hämtningarna stoppas direkt och körningen före nästa steg; hann
  terrängen inte bli klar läses det förra underlaget in igen.
- **Träden (FA)**: arten går att välja i planvyns smartmeny. Egna träd heter *Eget träd* i 3D-vyn och står
  inte längre som *ur laserdatan*. Ett träd ur laserdatan som är flyttat minns var det stod, och *Ur laserdatan*
  (i 3D-vyn och i planvyns smartmeny) tar bort det egna trädet och visar originalet igen med läge, form och
  art som i laserdatan.
- **Sol på fasaderna i platsanalysen (FB)**: båda 3D-vyerna, från sydväst och nordost. Taken är mörkare mot
  bakgrunden. Väggarna ritas i lodräta remsor, så att en lång vägg inte längre läggs ovanpå en lägre kropp
  framför den, och en vägg som helt ligger an mot en högre kropp och takytor som vetter bort ritas inte (det
  såg ut som att tillbyggnaden skar in i huvudbyggnadens tak).
- **Sol på fasaderna med och utan träd**: siffrorna, färgerna och diagrammen är nu utan träd, och *Med träd*
  är summan när träden (ur laserdatan och de egna) står där de står i 3D-vyn och planvyn. Träden är kronor
  (ellipsoider) med trädets kronbredd från en andel av höjden upp till toppen, och släpper igenom en del av
  solen: rakt genom mitten 20 % för lövträd med löv och 60 % utan (november–april), björk 30 och 70 %, gran
  10 %, tall 25 %; genom kanten mer. Antagandena står på bladen och i info-filen. Platsanalysens tabell har
  kolumnen *Med träd*, varje fasadkort en rad och CSV:n kolumnen `summa_med_trad_kWh_m2`.
- **Entréerna (FE)**: en byggnad kan ha flera entréer (*Entré* (E) lägger till en för varje klick, *Ny entré
  här* i smartmenyn). Namnet står parallellt med fasaden med toppen åt samma håll som pilens spets, alltså mot
  fasaden. Varje pil kan få egen längd, bredd och avstånd från fasaden (mm på papperet) i smartmenyn;
  *Standardform* tar tillbaka 3,9 × 3,6 mm, 0,6 mm från fasaden. Projekt med en entré läses som förut.
- **Koordinatkryssen (FF)**: överst på ritningen, inte längre under skyddad natur, byggnader och vägar. Strecken
  längs ramen är svarta (den vita konturen runt värdet gjorde alla utom det första vita) och värdena har ingen
  vit kontur. 50 m mellan kryssen som standard, eget avstånd under Visa i planvyn.
- **Ingen vit kontur runt texterna** på situationsplanen, i planvyn och i Skriv ut i skala. Höjdkurvornas
  värden, som ligger på linjen, och texter över en bakgrundskarta eller ett ortofoto i Skriv ut i skala får en
  vit ruta bakom hela texten i stället.
- **Fasadernas nummer i 3D-vyn** är lika stora som 1,6 m i modellen, så att de inte växer över byggnaderna när
  man zoomar ut.
- **En dockad tillbyggnad följer med** när byggnaden den ligger an mot flyttas eller vrids (dras, Flytta,
  Rotera, Vrid). Flyttas tillbyggnaden står huset kvar. Låsta tillbyggnader följer inte med.
- **cad-apa**: hänvisningarna till cad-apa är borttagna ur texterna under Skapa-knappen, hjälptexterna och 3D-vyns
  knappar, eftersom knapparna till cad-apa är dolda.

## 0.16.7 – 2026-11-30

Rättelser efter ägarens test av 0.16.6 (ES, EX, EY, EZ godkända med önskemål; ET–EW, EO, EG, DB, CÖ godkända),
CG och ägarens övriga synpunkter samma dag, och DR ur inkorgen. Inkorgen 29 november är sorterad efter version.

- **Strandskyddet (ES)**: utan Marktäcke kunde 100- och 300-metersgränserna hamna ute i Vättern. Bitarna av en
  stor sjö fogades bara åt ena hållet, så en bit som slutade där en annan började blev en egen strand, och
  ändarna förlängdes rakt ut genom sjön. Nu fogas de åt båda hållen. Markmodellen avgör vilken sida av en
  klippt strand som är vatten när den säger något tydligt (en sjö är plan), så att utsnittets mitt får ligga
  i sjön. En mittlinje för en å i OpenStreetMap (`waterway=river`) räknas inte när ån också har strandlinjer.
- **Sol på fasaderna i platsanalysen (CG)**: ett eget blad med 3D från sydväst, nyckelplanen och en tabell
  med summa, samtidig topp och skugga per fasad, och en rad i sammanställningen. Väggar som är inbyggda nere
  vid golvet (mot en annan kropp) får ingen färg i nyckelplanen och inget nummer där; väggen ovanför en lägre
  kropp räknas fortfarande, eftersom den får sol. CSV:n har en kolumn med den synliga längden.
- **Öppna PDF**: efter Skapa finns *Öppna PDF* under 03 Analys vid platsanalysen, lutningen, skyfallet,
  soldiagrammet, skuggstudien och sol på fasaderna. PDF:en öppnas i en ny flik direkt ur resultatet, också
  efter omladdning när zip-filen är sparad i webbläsaren.
- **Skyddad natur**: gränsen slutas inte längre längs utsnittets kant (50 m utanför) utan slutar rakt där
  området är klippt, på kartan, i planvyn, på situationsplanen och i platsanalysen. Ytan har en svag fyllning.
  DXF:en har bara gränslinjerna.
- **Måtten (EX, EY)**: hela måttlinjen går att ta tag i och dra, inte bara siffran, och den hoppar inte när
  man tar tag. Ett mått snäpper mot andra mått med samma riktning, så att de kan läggas i samma liv som en
  måttkedja.
- **Träden i planvyn (EZ)**: dra ett träd till ett nytt läge med Välj. Ett träd ur laserdatan döljs där det
  stod och blir ett eget träd med samma höjd och krona. Egna träd syntes inte i 3D-vyn eftersom de saknade
  markhöjd, och fick ingen höjd i `trad/`-filerna efter Skapa; nu tas den ur markmodellen. Träd som läggs
  till eller flyttas i planvyn syns i 3D-vyn, också när laserdatan inte gav några träd.
- **Entrépilen**: markera pilen och dra den längs fasaden (den snäpper till mitten och till hela decimetrar),
  med tillfälliga mått till fasadens ändar medan den är markerad. Entrén kan få ett namn (Huvudentré,
  Varumottag …) i smartmenyn eller panelen; namnet står vid pilen i planvyn, på PDF:en och i DXF:en.
  *Entré här* på en sida flyttar en befintlig entré och behåller namnet.
- **Koordinatkryss (DR)**: situationsplanen har kryss med jämna intervall (minst 40 mm isär) med värdena längs
  ramen, och i DXF:en på lagret `SITPLAN_KOORDINATKRYSS`; går att stänga av under Visa. Zip-filen har
  `koordinater/…_koordinatkryss_lokal.dxf` och `_sweref.dxf` med kryss över utsnittet och öst- och nordvärdet
  vid varje kryss.

## 0.16.6 – 2026-11-28

Svar på de äldre testpunkterna (BG, BN–BR, BT–BV, AÄ). BT och BU godkända; BR, BV, AÄ och CK strukna tills
vidare. Dessutom ägarens beslut samma natt om norrpilen och namnet på Om-sidan.

- **Strandskyddet (BG)**: strandlinjen som avstånden räknas från visas nu tillsammans med 100- och
  300-metersgränserna, på kartan (med källan i infon), i planvyn och på situationsplanen. Gränserna kunde
  fortfarande hamna ute i en sjö när två vatten i OpenStreetMap möts (en vik eller en å som är ritad för sig):
  då gick det inte att avgöra vilken sida som är vatten, och båda räknades som land. Nu avgörs det för ett
  vatten i taget, och öar i en sjö är land. Går det ändå inte står det en varning.
- **Väntan på OpenStreetMap (BG)**: reservservern frågas när huvudservern inte har svarat på 12 s, och det
  första svaret gäller. Förut frågades den först efter tre försök med 40 s tidsgräns, så strandskyddet kunde
  ta över en minut.
- **Flytta och Rotera (BN)** i Rita i plan: Flytta (M) med baspunkt och målpunkt som snäpper, så att ett hörn
  kan flyttas exakt till en annan punkt; avstånd, @dx;dy eller E;N går att skriva. Rotera (O) med
  rotationspunkt, referenslinje och mållinje (eller punkter, eller en skriven vinkel).
- **Smartmenyn (BN)**: ett klick på ett hörn, en sida, en byggnad, ett träd, ett hus eller en gräns ger en meny
  bredvid klicket med det som går att göra där: Flytta härifrån, Rotera kring hörnet, Mått till tomtgräns
  härifrån, Yttermått på sidan, Entré här, Kopiera, låsen, Dölj huset, trädets höjd och krona …
- **Lås form och Lås placering (BN)**: med låst form flyttar ett hörn hela byggnaden med samma storlek; med låst
  placering går byggnaden inte att flytta, vrida, ändra eller ta bort (inte heller flytta eller vrida i
  3D-vyn). Låsen sparas i projektet (`lastForm`, `last`).
- **Texterna (BN, BQ)**: en byggnads text går att dra, inne i byggnaden eller utanför, där den får en ledare in
  till mitten. Ledaren kan pekas om. Texter utanför byggnaden håller sig borta från måtten.
- **Egna mått (BN, BO)**: mått till tomtgräns från valda hörn och yttermått på valda sidor, utöver de
  automatiska.
- **Måtten i rader (BQ)**: yttermått och mått mellan byggnader på samma sida samlas på en rad utanför
  byggnaden, och det som spänner över dem (husets hela längd) på raden utanför.
- **Hörnens nummer (BQ)** går att dra dit de inte är i vägen; långt från hörnet får de en tunn linje dit.
- **Träd och hus i planvyn (BP, CE)**: ändra trädens höjd och krona, dölj träd och hus, och Se dolda visar dem
  utgråade så att de kan visas igen.
- **cad-apa (BV, AÄ)**: knapparna som skickar platsen till cad-apa är dolda tills cad-apa är i beta
  (`visaCadApa` i `config.js`). En skiss sparad från cad-apa går fortfarande att importera.
- **Norrpilen** på situationsplanen visar sann nord, vriden med meridiankonvergensen i planens mitt, i PDF:en,
  DXF:en (lagret `SITPLAN_NORRPIL`) och planvyn.
- **Om-sidan**: Agrell Arkitektur står som den som driver Höjdkurvor, utan ägarens namn.
- **Testpunkterna** i `docs/SYNPUNKTER.md` är uppdelade i *Måste testas före nästa version* och *Bra att
  testa vid tillfälle*.

## 0.16.5 – 2026-11-28

Punkter ur inkorgen som inte rör testet av 0.16.4 (DU, DV, DW, DX), och den nya kroppen för Skissa i 3D
under ytan (etapp 2 och 3 i granskningens etappordning för 0.17.0).

- **Strandskyddet inne i sjön (DX)**: en stor sjö kommer från OpenStreetMap som strandbitar klippta mot
  rutan, utan själva ytan, så 100- och 300-metersgränserna ritades på båda sidor om stranden, också ute i
  sjön. Nu förlängs bitarna ut över rutnätets kant, ytorna mellan dem räknas omväxlande som land och
  vatten med utsnittets mitt som land, och vattnet får avståndet noll (`fyllKlipptVatten` i
  `platsanalys.js`). Går det inte ihop räknas stranden som en linje som förut. En klippt bit av en sjö som
  är en enda väg räknas nu också som strand (`yta`).
- **Vägarna hängde sig (DU)**: frågan till Overpass om vägarna hade ingen tidsgräns och kunde vänta hur
  länge som helst. Nu 40 s per server, och sedan reservservern; svarar ingen blir det en varning och resten
  av underlaget blir klart.
- **Klockan under Skapa (DU)**: under mätaren tickar tiden och steget som pågår. Tar ett steg mer än 15 s
  står det vilket steg som väntar och hur länge.
- **Kopiera status och logg (DW)**: efter Skapa kopierar en länk status, sammanfattning, en logg över
  stegen med tider och fel i sidan som text att klistra in vid felsökning. Inloggningen följer inte med.
- **Uppdatera (DV)**: andra gången för samma utsnitt säger knappen *Uppdatera underlag* (eller *Uppdatera
  underlag och platsanalys*), med en rad om att det som redan är hämtat används igen.
- **Kropparna för Skissa i 3D** (inget syns i appen än): `js/kroppgeo.js` har geometrin ur prototypen
  utan three.js: block, cylinder och N-hörn, yta, mur och sfär; platt, pulpet, sadel, brutet, pyramid,
  valv, kon och kupol; ändar med valm, halvvalm, egen lutning och gering; innergård. Den ger fotavtrycket
  med hål och en sluten mesh. `Volym3D` skriver dagens fält ur parametrarna och räknar det som inte går
  att säga med dem ur meshen. Fälten står i `docs/PROJEKTFIL.md`.
- **Projektfilen** är version 2, så att 0.16.4 och äldre säger att en fil är nyare i stället för att
  platta till nya kroppar. Kroppens parametrar kontrolleras när filen läses (tal är tal, kända val).
- **Tillbaka från cad-apa**: en kropp som inte är ändrad i cad-apa behåller sina parametrar; förut blev
  en cylinder en polygon med 32 hörn efter en tur dit och tillbaka.

## 0.16.4 – 2026-11-27

Rättelser efter ägarens test av 0.16.1 (DD–DQ), 0.16.2 (DT) och de öppna punkterna från 0.14.4 (BÄ, BÖ,
CA, CB). DD och CA godkända.

- **Situationsplanen som DXF (DF)**: filen blev 0 kB när höjdkurvorna var ikryssade. Utbredningen räknades
  med `Math.min(...punkter)`, som sprängde stacken med hundratusentals kurvpunkter efter att spardialogen
  redan skapat filen. Nu räknas den med en slinga, och DXF:en byggs före spardialogen.
- **Ritningens ram (DF)**: ramen går att flytta i planvyn genom att dra i kanten; läget sparas i projektet
  (`projekt.ramCentrum`). Det som ritningshuvudet, teckenförklaringen, koordinatlistan och upplysningen
  täcker visas grått i ramen (`Situationsplan.rutor`).
- **Nya byggnader skrafferas** som tillbyggnader (DF); teckenförklaringen har en rad för båda.
- **Måtten (DG, DH)**: vinkelrätsymbol där ett mått möter tomtgränsen. Ett gränsmått kan dras till en
  annan gräns (sparas som `mot` på måttet). En befintlig byggnad får bara yttermått på sidan där en
  tillbyggnad sitter, utanför tillbyggnaden, och inga mått till tomtgräns. En tillbyggnad dockar mot en
  befintlig fasad när den flyttas nära en eller får status Tillbyggnad (`Kropp.dockning`).
- **Markeringen i plan (DG)**: polygoner får kryss, nock eller diagonal i den omskrivna rektangeln, klippta
  mot fotavtrycket. Byggnader som rivs får ett stort kryss, 45° mot norr oavsett hur de är vridna.
- **Texterna (DI)**: namnet i fetstil, FG och arean (nytt) mindre. Får texterna inte plats i byggnaden står
  de utanför med en ledare in till fotavtrycket. Planvyn ritar texter och mått i ritningens storlek
  (modellens mått), så att de ser ut som på PDF:en. Vridna texter i PDF:erna hamnade bredvid sin punkt
  (jsPDF vrider inte förskjutningen för justeringen); nu räknas punkten fram själv, så måtten ligger tätt
  intill sina linjer.
- **Koordinatlistan (DJ)** grupperad per byggnad med en beskrivning (*Ny huvudbyggnad*, *Tillbyggnad
  huvudbyggnad*, *Befintlig komplementbyggnad* …), också befintliga byggnader.
- **Mobilen (DT)**: huvudmenyn är en hamburgare uppe till höger. Formatväljaren är ihopfälld och visar
  valt format. Ett låst format behåller sina proportioner när ett hörn dras, och ett hörn släpps när två
  fingrar nyper för att zooma. Kartans läge sparas, så att man kommer tillbaka dit efter en omladdning.
  Från hela verktyget kommer man tillbaka till mobilvyn med en knapp på kartan och i menyn.
- **Skydd (DE)**: skyddade områden klipps till utsnittet med 50 m marginal; ett stort område (Natura 2000 i
  Vättern) gjorde kartan och planvyn sega.
- **Info när man håller över kartan (BÖ)**: höjdkurvorna och laserpunkterna ritas på egna canvas, och låg en
  av dem överst tog den musen från skydden, byggnaderna och de andra lagren. De ligger nu i ett eget lager
  som inte tar musen, och höjdpunkterna ritas med kartans vanliga canvas. Infon säger om ett skyddat område
  kommer från Naturvårdsverket eller OpenStreetMap och var strandskyddets vatten kommer ifrån.
- **Se dolda (CB)**, förut Visa dolda: de dolda träden och husen visas utgråade i 3D-vyn och går att välja
  ett och ett, eller med lassot, och visa igen.
- **Skriv ut i skala (BÄ)**: utskriftsytan kan flyttas inom utsnittet genom att dra i den streckade ramen.
  Koordinatsiffrorna står längs linjerna och centrerade på dem, linjerna är markerade med streck längs
  ramen, och kryssen är svarta och tydligare.

## 0.16.3 – 2026-11-26

Rättelser efter granskningen av 0.16.2 (26 november, `granskning-0.16.2.md` i claude.ai-projektet).
Ingen ny funktion utom byggnadsarean.

- **Sol på fasaderna (B3)**: horisonten framför fasaden var spegelvänd, så det som stod till vänster
  om en fasad skuggade den när solen stod till höger. Gällde alla resultat med skuggande grannar eller
  omgivning sedan 0.15.0; fristående hus utan omgivning påverkades inte. Tangenten i
  `Fasadsol.horisonter` har bytt tecken. *Skugga, byggnader* blev också fel när ett skärmtak låg före
  kroppen i listan (B4).
- **Projektfiler (A1–A4)**: `Projekt.las` gör golv, takfot, taklutning och nockriktning till tal, namn
  till text och takformen till en av de fyra kända, så att en projektfil från någon annan inte kan föra
  in HTML i volymlistan. Ett öppnande som avbryts går tillbaka till projektet som var öppet. En trasig
  projektlänk stoppar inte starten. Utsnitt i fil och länk får vara högst 4 km² och 10 km långa (ägarens
  beslut). Inloggningsformuläret har ingen `onsubmit` i sidan, inför en Content-Security-Policy.
- **Under Skapa (C1, C2, C3, C8)**: panelen är `inert` och ramen går inte att dra medan underlaget
  skapas, så att knappen inte låses upp och stegen inte läser ändrade val. Ett fel i ett steg utom
  terrängen, laserdatan och visningen blir en varning. Det sparade resultatet tas bort först när
  terrängen är klar; går Skapa fel före det läses det förra underlaget in igen.
- **Planvyn och 3D-vyn (D6, C7, C16, C17)**: sidan bakom en öppen vy är `inert`. Vyerna stängs när en
  skiss kommer från cad-apa eller ett annat projekt öppnas, så att deras kopia inte skriver över den
  nya. Visa i 3D öppnar en vy i taget, och vyn släpper grafikminnet när den stängs.
- **Ritningen (B1, B2, P6)**: ett mått till tomtgräns slutar på gränsen också när gränsen har en
  brytpunkt. En kropp försvinner inte ur skalet och BYA när en fog slutar några millimeter från ett
  hörn. Ett hus med innergård blir ingen kropp (gården fylldes). Ett hörn eller en sida som skulle få
  fotavtrycket att korsa sig självt ändrar ingenting.
- **Byggnadsarean** på situationsplanen och i planvyn räknar Lantmäteriets hus på fastigheten som
  befintliga (ägarens beslut), med gårdarna avdragna (`Kropp.byaMedHus`). Ett hus som en ny kropp är
  ritad över räknas inte. Fastigheten är den som huvudbyggnaden står på, annars den med beteckningen i
  ritningshuvudet.
- **Exporten (B5, B6)**: `byggnader.csv` vrider de lokala koordinaterna som de andra filerna.
  Strandskyddets linjer ritas inte kring en strand som är klippt mot rutan, och en sjös vägar fogas till
  ringar.
- **Övrigt**: ett typsnitt som inte gick att hämta sparas inte (C9), filfältet under 04 Skiss står inte i
  tabbordningen (D9), ett projekt som tas bort i en flik sparas inte tillbaka från en annan (A6).
- **Texter**: Om-sidans *Dina uppgifter* (D1), databasversionen i `docs/PROJEKTFIL.md` (D2) och
  Skapa-stegen i `docs/OVERLAMNING.md` (D3).

## 0.16.2 – 2026-11-25

- **Utsnittets format på mobilen (BS)**: under ramen väljs förhållandet mellan sidorna (1:1, 3:2, 2:3,
  2:1) eller *Fritt*. Hörnen går att dra i (lika mycket åt båda håll, så att mitten står still), vilket
  gör formatet fritt. Ramen står mitt mellan sökrutan och bladet, och valet sparas i webbläsaren
  (`terrang-mobil-format`). Testpunkt DT i `docs/SYNPUNKTER.md`.
- **Skissa i 3D**: prototyp 7 ligger i `docs/prototyper/skissa-i-3d.html`, och planen för 0.17.0
  med datamodell, algoritmer och synpunkterna på prototyperna i `docs/SKISSA-I-3D.md`. Inkorgen är
  sorterad efter versionsplanen 24 november.

## 0.16.1 – 2026-11-23

Ägarens test 23 november av situationsplanen (0.16.0), sol på fasaderna (0.15.0) och strandskyddet
(BG). Testpunkter DD–DQ i `docs/SYNPUNKTER.md`.

- **Strandskyddet (BG)**: OpenStreetMap svarade 502 efter tre försök. Vattnet hämtas nu med
  geometrin klippt mot rutan (`out geom(ruta)`), så att stora sjöar inte ger ett enormt svar, och
  `Geodata.overpass` frågar reservservern `overpass.kumi.systems` när huvudservern fortfarande
  svarar 429/502/503/504 eller inte svarar. Klippta linjer kommer med `null` för noderna utanför
  och delas där (`Geodata.osmDelar`); bara hela ringar räknas som slutna. Vägarna (`Vagar.hamta`)
  och skyddad natur ur OSM använder samma reserv.
- **Planvyn: underlaget** (`opt.underlag`): ortofoto, höjdkurvor, träd, vägar och skydd
  (strandskydd, skyddad natur, lämningar) ritas en gång i ett eget lager i zonens koordinater med
  en transform, under ritningen. Valen under *Visa* sparas i webbläsaren (`terrang-planvy-visa`).
  Det som är ikryssat (utom ortofotot) följer med på situationsplanen.
- **Fastighetsgränserna ovanpå** byggnaderna, i planvyn, PDF:en och DXF:en.
- **Mått av och på**: knappen *Mått* (och kryssrutan) döljer alla mått, också på ritningen.
- **Text på skraffering**: en bakgrund bakom texterna i planvyn, och i ritningen klipps
  skrafferingen, krysset och nocken runt texterna (`Situationsplan.utanforRutor`).
- **Koordinatlista**: numrerade hörn (nya byggnader först, varje ring medurs från nordväst,
  `Situationsplan.numreradeHorn`) med listan i panelen, på PDF:en ovanför teckenförklaringen och i
  DXF:en till höger om planen (`SITPLAN_KOORDINATLISTA`).
- **Redovisning i plan** (`slag` på kroppen: `huvud`, `komplement`, `skarmtak`; `huvudbyggnad`
  följer med för äldre filer och cad-apa): kryss, nocklinje mellan gavlarnas mitt eller en
  diagonal, med indrag från hörnen (`Kropp.planmarke`). Skärmtak ritas i 3D som ett tak på
  stolpar och har inga fasader i sol på fasaderna.
- **Nya verktyg i planvyn**: *Vrid mot* (A) vrider en byggnad så att en sida blir parallell med en
  annan linje; *Ledare* (T) med fritext, som går att flytta och ändra och sparas i projektet
  (`inmatning.ledare` i SWEREF 99 TM); *Träd* (G) lägger till egna träd (`ny` i trädvalen,
  `Objektval.nyttTrad`), döljer och visar; *Fastighet* (F) hämtar beteckningen till
  ritningshuvudet ur kartan.
- **Situationsplanen** har fått lager för höjdkurvor med siffror, träd, vägar, skydd och ledare,
  i PDF:en (under byggnaderna) och DXF:en (`SITPLAN_HOJDKURVA`, `SITPLAN_TRAD`, `SITPLAN_VAG`,
  `SITPLAN_STRANDSKYDD`, `SITPLAN_SKYDDAD_NATUR`, `SITPLAN_LAMNING`, `SITPLAN_LEDARE`,
  `SITPLAN_KOMPLEMENT`, `SITPLAN_SKARMTAK`), och teckenförklaringen i två spalter när den blir lång.
- **Takanslutning** (`takutdrag` = [bak, fram] i meter på kroppen): taket och väggarna under det
  dras ut längs nocken i 3D (`Volym3D.utdragen`), inte i plan. *Anslut taket* räknar hur långt
  gaveln behöver gå in i kroppen bredvid (`Kropp.anslutTak`). Analyserna räknar med de utdragna
  kropparna (`Kropp.for3d`).
- **Sol på fasaderna, översikten** (`js/fasadsolblad.js`): en första sida med byggnaderna i
  parallellprojektion från sydväst och nordost, fasaderna färgade efter summan punkt för punkt,
  en nyckelplan och ett kort per fasad (summa, lokal och samtidig topp, skuggning, timme × dag och
  värsta dygnet). Fasaderna (kropp och väderstreck) är numrerade, och numren står på staplarna, i
  tabellen och i diagrammen, och i 3D-vyn när fasaderna är färgade.

## 0.16.0 – 2026-11-22

Situationsplanen, etapp 3 i `plan-skiss-situationsplan.md` (claude.ai-projektet), och ägarens
synpunkt på den förra planen: byggnader som sattes ihop av två kroppar i vinkel visade båda
kropparna, med överlappet synligt.

- **Yttre skal**: kroppar med samma status som går in i varandra eller ligger an redovisas som en
  byggnad, med unionen av fotavtrycken som kontur (`Kropp.union`, `Kropp.skal`), i planvyn, på
  kartan, i PDF:en och i DXF:en. Först när en av kropparna markeras i planvyn ritas de var för
  sig (halvgenomskinligt, de andra streckade), så att de går att ändra. Kroppar med olika status
  (en tillbyggnad mot det befintliga huset) hålls isär, så att fogen syns. En innergård blir ett
  hål.
- **Måtten på skalet** (`js/situationsplan.js`, `Situationsplan.matt`): mått till tomtgräns och
  yttermått räknas på byggnadens yttre kontur, inte på varje kropp; mått mellan byggnader som
  ligger an som förut. Ett gränsmått flyttar hela byggnaden. Ett yttermått som hör till en kropps
  sida ändrar den kroppen; en sida som skapas av två kroppar ber om att byggnaden markeras.
- **Annotering**: klicka på ett mått för att ändra det eller **dölja** det (*Dölj*); *Visa dolda
  mått* tar tillbaka dem. **Dra** ett yttermått eller ett mått mellan byggnader för att flytta
  måttlinjen. Det sparas på kroppen i fältet `matt` (se `docs/PROJEKTFIL.md`), också i projektet.
- **BYA** räknar överlapp en gång: arean av unionen; det tillkommande är det som läggs till utöver
  det befintliga.
- **Situationsplanen som PDF** (vektor, A3 eller A4, liggande eller stående, 1:400 eller 1:500)
  under *Situationsplan* i planvyns panel: fastighetsgränser och Lantmäteriets hus, byggnaderna
  efter status (ny fylld, tillbyggnad skrafferad, befintlig tunn, rivs streckad), kryss för
  huvudbyggnad, entrépil, namn och FG, mått, valfria hörnkoordinater, norrpil, skalstock,
  teckenförklaring (bara det som finns på planen), upplysningstext om gränserna och källan, och
  ritningshuvud med fastighet, kommun, åtgärd, skala, datum, ritad av, ritningsnummer,
  koordinatsystem och BYA. PDF:en öppnas i en ny flik som de andra.
- **Situationsplanen som DXF** i arbetszonen, ett lager per innehåll (`SITPLAN_NY`,
  `SITPLAN_TILLBYGGNAD`, `SITPLAN_SKRAFFERING`, `SITPLAN_BEFINTLIG`, `SITPLAN_RIVS`,
  `SITPLAN_FASTIGHETSGRANS`, `SITPLAN_BYGGNAD_LM`, `SITPLAN_MATT`, `SITPLAN_MATTEXT`,
  `SITPLAN_TEXT`, `SITPLAN_HUVUDBYGGNAD`, `SITPLAN_ENTRE`, `SITPLAN_KOORDINATER`,
  `SITPLAN_FASTIGHETSBETECKNING`), med texthöjder efter skalan. `Dxf.skriv` har fått vinkel och
  centrerade texter.
- **Ritningens ram** i planvyn visar vad som kommer med på papperet; den slås på när formatet eller
  skalan ändras. Formatet och skalan sparas i webbläsaren.
- **Projektuppgifterna** till ritningshuvudet (fastighet, åtgärd, ritad av, ritningsnummer) fylls i
  under *Situationsplan* och sparas i projektet (`projekt.fastighet`, `uppdrag`, nya `ritadAv`
  och `ritningsnummer`). Fastigheten föreslås ur fältet *Projekt eller fastighet*.
- Skilda golv i samma byggnad: FG skrivs per kropp, i den del som inte täcks av de andra.
- Nya tester: `test/situationsplan.test.js`, `test/situationsplan_test.py`; union, skal och BYA i
  `test/kropp.test.js`.

## 0.15.0 – 2026-11-22

Sol på fasaderna, efter planen i `overlamning-solanalys.md` (claude.ai-projektet), på
byggnadskropparna från 0.14.0 i stället för skissvolymerna.

- **Sol på fasaderna** under 03 Analys (kapitlet SOL, *Anpassa sol*): instrålningen mot
  fasaderna på alla byggnader under 04 Skiss utom de som rivs, timme för timme med klar
  himmel. Period 21 mars–21 september (förval), april eller september; tid kl. 8–17
  (förval) eller hela dygnet. Valen sparas i projektet (`val.analys.fasadsolPeriod`,
  `fasadsolTid`).
- **Beräkningen** (`js/fasadsol.js`, ren och testad i Node): fasadpunkter i ett rutnät på
  cirka 1 m, gavlarna upp till taket; punkter under marken eller inne i en annan byggnad
  räknas inte. Horisonten framför varje punkt i tre steg: den egna byggnaden, alla
  byggnader och omgivningen (terräng, hus och träd ur laserdatan inom 150 m, terrängen
  inom 5 km bortom det). Klar himmel efter ESRA (Linkes grumlighetsfaktor 3), diffus
  strålning efter Hay–Davies med den del av himlen fasaden ser, reflex från marken med
  albedo 0,2.
- **Resultat**: summa (kWh/m²), lokal topp (högsta timmedel i en punkt, för rummen) och
  samtidig topp (högsta areaviktade timmedel för fasaden, för kylningen), per fasad och
  per byggnad och väderstreck, och hur mycket mindre direkt sol de andra byggnaderna och
  omgivningen ger. `fasadsol/…_sol_pa_fasader.pdf` (A3: staplar och tabell, timme × dag,
  värsta dygnet) och `fasadsol/…_fasader.csv` i zip-filen, ett avsnitt i info-filen.
- **3D-vyn**: *Sol på fasader* färgar fasaderna efter summa eller timtopp, med skala
  (0–900 W/m², 0–700 kWh/m² för hela säsongen och mer om värdena är högre). Skissen blir
  grå så länge, och färgerna försvinner när skissen ändras.
- **Platsen till cad-apa** har fältet `fasadsol`: topparna och summan per fasad och den
  fjärran horisonten (`docs/UTBYTE-CAD-APA.md`). cad-apa läser det inte än.
- Kontroll mot underlaget från Hudiksvall: ett block på 60 × 20 × 22 m ger samtidiga
  toppar på 816 (öster), 850 (söder) och 780 (väster) W/m², mot 806, 831 och 850 i
  underlaget (`test/fasadsol.test.js`).
- `Analys.horisont` har fått `minAvst`. Nya testkrokar `TERRANG_TEST.satVolymHojd`,
  `platspaket` och `byggProjekt`; nytt gränssnittstest `test/fasadsol_test.py`.

## 0.14.4 – 2026-11-21

Rättelser och förbättringar efter ägarens test 20 november (AÄ–BM i
`docs/SYNPUNKTER.md`).

- **Skyddad natur** (BB): svarar inte Naturvårdsverket hämtas naturreservat,
  nationalparker och andra skyddade områden ur OpenStreetMap i stället
  (`Geodata.skyddadNaturOsm`). Varningen säger det, och områdena är märkta
  *(OpenStreetMap)* på kartan, i info-filen och på platsanalysbladet.
  Vattenskyddsområden och liknande räknas inte. Felet säger om frågan gick via
  servern (`geodata.php`), och servern presenterar sig som en webbläsare mot
  myndigheterna.
- **Terrängsektioner utan kryssruta**: ritade sektioner kommer alltid med, och
  utan sektioner skapas allt annat. Kryssrutan och beskedet *Rita minst en
  sektionslinje* är borta.
- **Trädvalet i 3D-vyn**: lassots slinga släcks när musknappen släpps. De
  markerade träden får en ring vid marken i stället för en cylinder. Shift-klick
  på ett träd lägger till det i urvalet, och på ett markerat träd tar bort det.
  Shift med lassot lägger till det inringade.
- **Skriv ut i skala** (BE): en streckad ram på kartan visar vad som får plats
  på pappret; kartan utanför tonas ned. PDF:en öppnas i en ny flik med knappen
  *Spara PDF*. Stoppar webbläsaren fliken sparas filen som förut.
- `docs/UTBYTE-CAD-APA.md` listar analyserna och vad skissen från cad-apa
  behöver för det som är planerat (AÄ).

## 0.14.3 – 2026-11-20

Rättelser och förbättringar efter ägarens test av de äldre punkterna (AJ–AÅ i
`docs/SYNPUNKTER.md`).

- **Lås området** (AY) under 01 Plats: ramen går inte att dra, handtagen och
  krysset försvinner och Rita, hörnen och koordinatsystemet är avstängda tills
  man låser upp. Låset sparas i projektet (`plats.last`).
- **Underlaget hämtas inte igen** (AY) för samma område: det som hämtats under
  Skapa sparas i minnet (`js/hamtminne.js`, högst 900 MB, bara i fliken) och
  används vid nästa Skapa. Knappen säger *Skapa … igen* och under 04 Skiss
  *Uppdatera analyserna*; sammanfattningen säger hur mycket som fanns. Byts
  området töms minnet. Uppdelningen av Skapa i Hämta och Skapa analys är inte
  gjord.
- **Dra i ramen** fungerar efter flera Skapa (AT). Laserpunkterna och
  höjdpunkterna fick en ny canvas vid varje Skapa, som lade sig över ramens
  grepp. Nu återanvänds de, och ramen ligger i en egen ruta över resultaten.
- **Lassot** i 3D-vyn släcks när vyn rörs (AU); träden förblir markerade.
- **Vägytorna** (AJ, AV): vägarna delas i sträckor mellan korsningarna och
  varje sträcka får en bredd (medianen av mätningen i ortofotot, avrundad till
  0,5 m). Sträckor under 30 m får bredden från resten av gatan. Hörnen i
  korsningarna rundas med 6 m radie (gångvägar 1 m), bara nära korsningarna.
  Ytorna är blå (gångvägar gröna) på kartan i stället för grå.
- **Bilderna** (AR, AW): världsfilen med bildens namn (`_ortofoto.jgw`) är i
  SWEREF och läses av sig själv; `_lokal.jgw` finns kvar, `_sweref.jgw` är
  borttagen. Nytt: `SA_ANVANDER_DU_BILDERNA.txt` i roten (världsfiler steg för
  steg, insättningspunkt och skala för AutoCAD och Archicad) och
  `ortofoto/ORTOFOTO_SOM_TEXTUR.txt` (ortofotot som textur på terrängen i
  Archicad, med utsnittets mått).
- Projektbyte under Skapa säger till på statusraden också (AZ).

## 0.14.2 – 2026-11-20

Nytt Swish-kort i Stöd utvecklingen. Inget nytt i kartan.

- **Swish-kortet** (`bilder/swish-kort.png`, tidigare `swish-qr.png`) är bytt mot ägarens nya kort från
  Swish: QR-koden, numret 123-718 06 15, höjdkurvor.se och Swish-loggan. Koden
  och länken på bilden har meddelandet *Stort tack för att du stöttar
  Höjdkurvor.se! <3*. Kortet har egen vit ruta runt koden och visas utan extra
  bakgrund, 150 px brett (120 px på smal skärm).
- **Mottagaren är Agrell Arkitektur AB**, det namn Swish visar när man signerar.
- cad-apa godtar nu https://hojdkurvor.se (`HOJDKURVOR_ORIGINS`), så Rita i
  cad-apa fungerar från den nya adressen. Projektlänkar till
  hojdkurvor.danaid.cloud fungerar så länge Caddy omdirigerar den adressen.

## 0.14.1 – 2026-11-20

Ny adress och loggan. Inget nytt i kartan.

- **Ny adress: <https://hojdkurvor.se/>.** höjdkurvor.se, www-adresserna och den
  tidigare adressen hojdkurvor.danaid.cloud leder dit (Caddy i
  agrellarkitektur/apps). Appen ligger kvar på samma server. Länkar som appen
  skapar (projektlänken, länken med inloggning, länken till datorn) får den nya
  adressen av sig själva. Det som är sparat i webbläsaren på den tidigare
  adressen följer inte med; spara projektet som projektfil och öppna den på den
  nya.
- **Loggan skriver höjdkurvor.se** igen, med punkten i accentfärgen, i
  menyraden på alla fyra sidor och i PDF:erna (ritningen, skuggstudien och
  platsanalysbladet; `Utskrift.ordbild`). Appen heter fortfarande Höjdkurvor i
  löpande text.
- Publiceringen kontrollerar filerna mot den nya adressen (`SIDA` i
  `publicera-vps.yml`), och releasen länkar dit. README, `CLAUDE.md`,
  `docs/FLYTT.md` och `docs/UTBYTE-CAD-APA.md` har den nya adressen.
- **Kvar i cad-apa**: ursprunget `https://hojdkurvor.se` i `HOJDKURVOR_ORIGINS`
  och adressen i `HOJDKURVOR_URL`. Tills det är gjort tar cad-apa inte emot
  platsen från den nya adressen.

## 0.14.0 – 2026-11-19

Byggnadskroppar och planvyn, etapp 1–2 i planen för skiss och situationsplan.

- **Rita i plan** under 04 Skiss: tomten uppifrån med fastighetsgränserna och de
  befintliga husen. Rektangel med klick eller mått (`12,6x9`), polygon med klick
  eller inmatningsraden (`6`, `6<90`, `@3;4`, `E;N`), ritriktning efter en gräns,
  fasad eller ett hus, snäpp mot hörn, mittpunkter och linjer (också vinkelrätt),
  Ortho, flytta med ett hörn som fäster, dra i hörnen, vrida, kopiera, ångra och
  gör om. Hörnlistan visar och tar emot koordinater och sidlängder.
- **Byggnadskroppen**: varje byggnad i skissen har status (ny, tillbyggnad,
  befintlig, rivs), kan vara huvudbyggnad (kryss i plan), färdigt golv (FG) i
  RH 2000, takfot, tak med lutning och nockens riktning, och en entrépil.
  Samma byggnader går att ändra i 3D-vyn, och *Plan* i 3D-vyn byter tillbaka.
  Taksprång ritas inte i plan, som på en situationsplan.
- **Befintligt hus från Lantmäteriet** med ett klick. Höjd och golv är skattade.
  Huset ersätts av byggnaden i 3D-vyn, skuggorna och filerna.
- **Mått**: tre mått vinkelrätt mot två tomtgränser (två från långsidan, ett
  från kortsidan, två till samma hörn), yttermått på en lång och en kort sida,
  och mått mellan en tillbyggnad och huset den sitter mot. Klicka på ett mått
  och skriv ett nytt för att flytta byggnaden eller ändra sidan. *FG lika bef*
  när en tillbyggnad har samma golv som det befintliga. BYA per byggnad och
  totalt.
- Byggnader med status *Rivs* räknas inte i skuggor, horisont och skyfall och
  visas inte i 3D-vyn. Kartan visar status med linjetjocklek och streckning.

## 0.13.6 – 2026-11-19

- **Underlaget finns kvar när du byter sida.** Efter *Skapa* sparas resultatet
  och zip-filens innehåll i webbläsaren, för projektet. Går du till
  Instruktioner, Om eller Beställ och tillbaka, eller laddar om sidan, läses det
  in igen: lagren på kartan, sammanfattningen, 3D-vyn, utskriften och *Ladda
  ner*. Statusraden säger när underlaget skapades, och sammanfattningen säger
  om det är sparat. Det senaste resultatet sparas för de tre senaste
  projekten, högst cirka 600 MB; blir zip-filen för stor sparas resultatet utan
  den. Ändrar du något som gör underlaget inaktuellt (området, nollpunkten,
  sektionerna, skissen, skuggtiderna …) tas det sparade bort. Under *Sparat i
  webbläsaren* står hur stort det är, och *Ta bort* på projektet tar bort
  det också.
- **Stöd utvecklingen** har Swish: QR-koden (med Swish-loggan) och numret
  123-718 06 15. På mobilen öppnar ett tryck på koden Swish. Rubrikerna
  Privatpersoner och Företag står ovanför texten, så att rutan blir bredare
  och lägre, och kontaktadressen står en gång, längst ner. Den långa
  e-postadressen går inte längre utanför rutan.

## 0.13.5 – 2026-11-19

Synpunkter från egen användning 19 november.

- **Strandskyddet efter reglerna från 1 juli 2025**: insjöar under 1 ha,
  bäckar (räknas som högst 2 m breda) och anlagt vatten räknas inte. Ligger
  ett sådant vatten närmare än det som har strandskydd nämns det i texten.
  Linjerna 100 m (heldragen) och 300 m (streckad) från vattnet visas som
  lagret *Strandskydd (indikation)* på kartan och följer med som DXF i
  mappen `strandskydd/` (lagren `STRANDSKYDD_100`, `STRANDSKYDD_300` och
  `STRANDSKYDD_VATTEN`, också i den samlade DXF:en).
- **Strandskyddet med marktäckets vatten**: är Marktäcke ikryssat läses
  sjöar, hav och vattendragsytor ur Lantmäteriets marktäcke 300 m runt
  utsnittet. Svarar inte OpenStreetMap räcker det, men då saknas bäckar och
  namn. Vatten i grannkommunen kommer bara med från OpenStreetMap.
- **Strandskydd: kunde inte hämtas (signal is aborted without reason)**:
  appen avbröt själv frågan till OpenStreetMap efter 25 sekunder, och ett
  sådant avbrott gav inga nya försök. Nu får OpenStreetMap 40 sekunder, ett
  avbrott försöks igen som ett 502, och felet säger *svarade inte inom 40 s*.
  Frågan går medan resten av underlaget skapas.
- **Zip-filen packas när du laddar ner**, inte i varje Skapa. Skapa blir
  klar fortare, och den packade filen sparas tills du skapar igen.
- **STÖD i menyraden** på alla sidor öppnar avsnittet Stöd utvecklingen i en
  ruta. Texten finns på ett ställe (`js/stod.js`) och visas också på Om-sidan.

## 0.13.4 – 2026-11-19

Rättelser efter testet av 0.13.3 (BD, BE och BF i `docs/SYNPUNKTER.md`).

- **Skyddad natur kom aldrig med**: frågan till Naturvårdsverket stämde inte
  med tjänsten. Den vill ha `outputFormat=GEOJSON` (appen bad om
  `application/json` och fick ett XML-fel, *svarade med ett fel i stället för
  data*) och utsnittets ruta med nordvärdet först; med östvärdet först är
  svaret tomt utan fel. Natura 2000-områdenas namn, kod och direktiv läses ur
  tjänstens egna fält (`OMRADESNAMN`, `OMRADESKOD`, `OMRADESTYP`). Ett skydd
  vars beslut inte gäller än får det utskrivet, till exempel *Naturreservat
  (överklagat)*. Svarar bara den ena av de två tjänsterna står det i
  varningen, och platsanalysen säger då inte *inget skyddat område*.
  Felmeddelandet från en tjänst skrivs ut också när det står i CDATA.
- **Nya försök när en tjänst är överbelastad**: svarar Naturvårdsverket,
  Riksantikvarieämbetet, MCF eller OpenStreetMap (strandskyddets vatten och
  vägarna) 429, 502, 503 eller 504 försöker appen två gånger till, efter 2
  och 5 sekunder. Går det ändå inte säger varningen hur många försök som
  gjordes.
- **Ett nytt projektnamn kastar inte underlaget**: förut nollställdes kartans
  lager, 3D-vyn och zip-filen så fort namnet ändrades, också av *Hämta från
  kartan*, så att underlaget måste skapas igen. Nu ligger allt kvar.
  Utskrifterna och platsen till cad-apa får det nya namnet direkt; zip-filen
  och filerna i den har det gamla tills du väljer Skapa igen, och det står
  under fältet.
- **Hus och träd försvann i större utsnitt**: laserdatan lästes in i sin
  helhet, med ett tak på 6 miljoner punkter. Över taket (ofta redan vid
  1–2 km sida) föll all laserdata bort, och med den träden, husens höjder,
  höjd över mark och skuggorna från dem. Nu läses punkterna ruta för ruta och
  räknas direkt in i ytmodellen, trädsökningen, horisonten och sektionerna
  utan att sparas (`Laser.lasRutvis`, `Analys.ytsamlare`), så antalet har
  inget tak och minnet följer ytan. Trädsökningen skiljer träd från tak med
  träffar per halv meter i stället för med varje punkt; resultatet på
  testlandskapet är oförändrat. Bara punktmolnsfilerna (LAS, XYZ) behöver
  punkterna själva: över 6 miljoner punkter i utsnittet skapas de inte, med
  en varning, men allt annat räknas. Info-filen säger hur många punkter som
  lästes ur varje laserruta. Gränsen på 6 km² för analysområdet är kvar.
- Godkänt vid testet 19 november: synpunktsformuläret efter de nya spärrarna
  (BA) och låset under Skapa (BC).

## 0.13.3 – 2026-11-19

Rättelser efter granskningen av 0.13.2. Ett säkerhetsfel är rättat: har du
sparat inloggningen till Lantmäteriet i webbläsaren och öppnat en projektlänk
eller projektfil från någon du inte litar på, byt lösenordet.

- **Skript ur en projektlänk eller projektfil**: sektionens namn skrevs som
  HTML i kartans tips, så att en preparerad länk eller fil kunde köra skript
  på sidan och läsa en sparad inloggning. Namnet skrivs nu som text. Samma
  sak för namn ur stompunkter, marktäcke, skyddad natur och listan över
  sparade filer.
- **Projektlänkar**: sektionerna ritas direkt, inte först efter omladdning.
  En länk med text i stället för tal i utsnittet eller horisontpunkten
  avvisas i stället för att ge sidfel.
- **Träd som visades igen kunde förbli dolda** efter att ett projekt öppnats
  i en annan zon än SWEREF 99 TM: trädvalen fick tvillingar en decimeter
  bredvid. De slås nu ihop (`Projekt.slaIhopTradval`).
- **Trasiga projektfiler** stoppar inte appen. Fält av fel sort ersätts med
  standardvärden, och volymer utan fotavtryck och sektioner utan punkter tas
  bort.
- **Inget projektbyte medan underlaget skapas**: Nytt projekt, Öppna
  projektfil, Senaste projekt och Importera skiss är låsta tills Skapa är
  klar. En projektfil som släpps på kartan eller en skiss från cad-apa under
  tiden tas inte emot, med ett besked. Förut kunde källorna och husen hamna
  i fel projekt.
- **Synpunktsformuläret** (`synpunkter.php`): högst 30 synpunkter i timmen
  från alla tillsammans (utöver fem per avsändare), och formuläret tas bara
  emot som JSON från appens egna sidor.
- **`geodata.php`** följer bara omdirigeringar till https på en av
  vitlistans servrar, högst två gånger. `geodata.php` och `stac.php` låter
  webbläsaren spara bara lyckade svar, så att ett tillfälligt fel hos en
  myndighet inte ligger kvar i en timme.
- 3D-vyn lämnar inte kvar en lyssnare varje gång den stängs.
- **Stöd utvecklingen**: en platshållare för Swish-QR:n på Om-sidan.
  Copyrightraden i alla källfiler är `Agrell Arkitektur AB`.
- Arbetsflödena `publicera-vps.yml` och `stang-webbhotellet.yml` har bara de
  rättigheter de behöver.
- Nytt test `test/sol.test.js` (solens läge mot NREL:s SPA, svensk tid,
  skuggans längd). `projekt.test.js` prövar trasiga filer och trädvalen,
  `projekt_test.py` låset under Skapa.

## 0.13.2 – 2026-11-19

Ny licens: **AGPL-3.0 eller senare gäller från och med den här versionen.**
Versionerna till och med 0.13.1 är GPL-3.0 eller senare och förblir det.
Beslutet och genomförandet står i `docs/LICENS.md` (samma beslut som i
cad-apa 0.12.5.4).

- **Licensen**: `LICENSE` är den officiella AGPL-3.0-texten från gnu.org. Den
  gamla GPL-texten ligger i `LICENSES/GPL-3.0.txt`. Alla egna källfiler har
  licenshuvudet `SPDX-License-Identifier: AGPL-3.0-or-later` och en
  copyrightrad för Agrell Arkitektur. Licensavsnitt i README med kommersiell
  licens, namnen Höjdkurvor och höjdkurvor.se och bidrag.
- **Länken till källkoden** (AGPL §13): *Källkoden* i panelens fot på kartan,
  i sidfoten på de andra sidorna och på Om-sidan. Publiceringen och releasen
  skriver in commiten i `js/kalla.js`, så att länken går till koden för just
  den version som körs.
- **Stöd utvecklingen** på Om-sidan: frivilligt bidrag för privatpersoner
  (Swish är på väg, till dess kontakt), supporteravtal mot faktura och
  kommersiella licenser för företag. Inga funktioner läggs bakom betalning.
- **THIRD-PARTY.md** (förut `THIRD_PARTY.md`) är genomgången: alla bibliotek
  och typsnitt har licenser som går ihop med AGPL. Lantmäteriets och de andra
  källornas data är inte kod och har egna villkor.
- **Bidrag**: `CONTRIBUTING.md` och `CLA.md`, som i cad-apa.
- Nytt test `test/kalla.test.js`: länkarna, Om-sidan, licensen och
  licenshuvudet i alla egna filer.

## 0.13.1 – 2026-11-19

Flytten är klar, och fastighetsnamnet kan hämtas ur kartan (AX).

- **cad-apa på nya adressen**: `cadApaUrl` i `config.js` (och reservvärdet i
  `js/app.js`) är `https://cad-apa.danaid.cloud/`. *Rita i cad-apa* och
  skissen tillbaka fungerar mellan hojdkurvor.danaid.cloud och
  cad-apa.danaid.cloud. Länkar till appen på Om-sidan och i instruktionerna.
- **Den gamla adressen stängs av**: FTP-publiceringen (`publicera.yml` och
  `.github/scripts/kontrollera-webbplatsen.sh`) är borttagen. Det nya
  arbetsflödet `stang-webbhotellet.yml` (körs för hand) tar bort appen från
  agrellarkitektur.se/terrang/, utan omdirigering.
- **Taggar och releaser av sig själv**: `release.yml` skapar tagg och release
  med zip-filen och versionens avsnitt ur CHANGELOG.md när en push till `main`
  ändrar `js/version.js`.
- **Hämta från kartan** (AX) vid *Projekt eller fastighet* i 01 Plats: nästa
  klick på kartan fyller i fastighetsbeteckningen under punkten. Källa i tur och
  ordning: det senast skapade underlaget, kommunens fastighetsindelning i
  webbläsaren (utan att fråga Lantmäteriet) och sist Lantmäteriet, vilket kräver
  inloggning och beställd Fastighetsindelning. `Fastighet.vid`,
  `Kommunfil.hamtaKommun({ baraSparad })`.
- Dokumentationen (README, CLAUDE.md, `docs/UTBYTE-CAD-APA.md`,
  `docs/FLYTT.md`) har de nya adresserna. Synpunkterna går med e-post från
  VPS:en; README beskrev fortfarande webbhotellet.

## 0.13.0 – 2026-11-18

Projektfilen, etapp 1 och 2 i planen (`plan-projektfil.md` i claude.ai-projektet),
och test av 0.8.0–0.10.1. Formatet beskrivs i `docs/PROJEKTFIL.md`.

- **Projekt i webbläsaren** (`js/projekt.js`, blocket *Projektet* i `app.js`):
  utsnittet, valen, skissens volymer, sektionerna, horisontens punkt, Punkt och
  radie och rättelserna av tak, träd och hus sparas en halv sekund efter varje
  ändring i IndexedDB (databasen `terrangunderlag`, version 2, objektlagringen
  `projekt`). Volymer, sektioner, horisontens punkt och projekt-id låg förut i
  sessionStorage och försvann när fliken stängdes. Efter omladdning öppnas samma
  projekt igen.
- **Senaste projekt och Nytt projekt** under Projekt i steg 01, med en liten bild
  av utsnittet och volymerna. Under Sparat i webbläsaren (02) listas projekten med
  storlek och kan tas bort ett och ett.
- **Projektfilen** `<namn>.hojdkurvor`: en zip med `projekt.json` och
  `bilagor/`. *Spara projektfil* och *Öppna projektfil* i steg 01, eller dra
  filen till kartan. En prick på knappen när något är ändrat sedan filen sparades.
  Projektfilen ligger också i nedladdningszippens rot. Är filen och webbläsaren
  oense om samma projekt får man välja filens version, webbläsarens eller att
  öppna filen som kopia. En fil från en nyare version ger ett tydligt besked.
  Okända fält bevaras när filen sparas igen.
- **Koordinaterna**: geometrin i projektet är i SWEREF 99 TM, utsnittet och
  nollpunkten i arbetszonen. Volymerna räknas om med primitivens mitt, vridning
  och nockriktning (`Projekt.flyttaVolym`). Förut följde bara fotavtrycket med
  när zonen byttes, så att en volym som modellerats i 3D hamnade fel när
  fotavtrycket räknades om ur primitiven.
- **Inmatning utanför utsnittet** flaggas: *1 volym och 1 sektion ligger utanför
  utsnittet. De finns kvar i projektet.*
- **Flera flikar**: ändras samma projekt i en annan flik visar fliken *Läs in
  igen* och sparar inget förrän man har valt (`BroadcastChannel`).
- **Flytt från 0.12**: det som låg i sessionStorage, och första gången det
  senaste utsnittet, blir ett projekt.
- **cad-apa**: `projekt.id` i platspaketet är projektets id. En skiss med ett
  annat projekt-id öppnar det projektet eller ett nytt med samma id.
- **Skissen i DXF:en som volymer (AG)**: `skiss/_volymer_*.dxf` har nu väggar och
  tak som 3DFACE på lagret `SKISS_VOLYM` (takfall och gavlar ur
  `Volym3D.takytor`, platta tak trianglade), utöver fotavtryck och takfot som
  polylinjer. `Dxf.skriv` har fått `typ: 'yta'`. Volymer utan golvnivå (`null`
  efter att ha sparats) fick förut golvet 0 i analyserna; nu står de på marken.
  `volym3d.js` laddas med sidan.
- **Test 0.8.0–0.10.1**: skuggor, konturer, färger, ögonhöjd och bilder (AD),
  träd, rättade tak och modelleringen (AG) och ortofotot i cad-apa (AI) godkända.
  3D-vyn på telefon (AA, AE, AH) är inte längre aktuell: mobilen har bara det
  enklare flödet (markera, skicka till datorn, beställ).
- **Tester**: `test/projekt.test.js` (format, migrering, okända fält, spara →
  öppna → spara, omräkningarna, zip) och `test/projekt_test.py` (hela flödet i
  webbläsaren). `ui_test.py` kontrollerar projektfilen i zip:en och volymerna i
  skissens DXF.

## 0.12.2 – 2026-11-17

Synpunkter 17 november: skuggstudien i platsanalysen.

- **Skuggstudien på ett A3-blad med ram**: i platsanalysen ritas skuggstudien
  på ett blad med samma ram och ritningshuvud som de andra
  (`Platsanalysblad.skuggsida`). `Utskrift.skuggblad` har fått
  `opt.ruta = { x, y, w, h }`, som ritar rutnätet i en ruta på den sida som
  redan är öppen, utan egen rubrik och ordbild. Den fristående
  `skuggor/_skuggstudie.pdf` är som förut.
- **Husens fotavtryck i skuggrutorna**: `opt.byggnader` (svart linje) och
  `opt.volymer` (skissade volymer, orange linje) ritas ovanpå skuggorna, i
  båda PDF:erna. Bara konturen, så att skugga på taken fortfarande syns. Varje
  ruta klipps nu mot utsnittet. Noten förklarar linjerna.
- **Dokumentationen**: `docs/SYNPUNKTER.md` har löpnummer (AA, AB …) och är
  grupperad efter version; synpunkterna skickas nu med e-post från VPS:en
  (`docs/FLYTT.md` steg 5).

## 0.12.1 – 2026-11-17

Inkorgen 17 november: felet med soldiagrammet och horisonten, och tre ändringar
i leveransen.

- **Soldiagram med horisont**: `T.lasHojderGrov` läser Markhöjdmodellen 5 km
  runt platsen, också rutor som utsnittet inte rör. En ruta som inte gick att
  läsa fällde hela soldiagrammet med *Kunde inte nå Lantmäteriets server*. Nu
  hoppas varje sådan ruta över (NaN, id i `fel` resp. `saknas`), och bara om
  ingen ruta går att läsa kastas felet. Rutorna som saknas står i varningen,
  info-filen och noten på soldiagrammet. Misslyckas horisonten ändå skapas
  soldiagrammet utan horisont, med en varning. Trolig orsak: en ruta som inte
  finns svarar 404 utan CORS-huvuden, och webbläsaren ser då ett nätverksfel
  (ett prov utan inloggning gav 401 *med* CORS-huvuden, så det
  oinloggade svaret är det inte). Testservern svarar nu så för saknade
  `.tif`, och `test/horisont.test.js` prövar läsningen.
- **Platsanalysen i roten**: `<namn>_platsanalys.pdf` ligger i zip:ens rot
  bredvid info-filen och den samlade DXF:en.
- **Soldiagrammet på ett A3-blad**: i platsanalysen ritas soldiagrammet på ett
  blad med samma ram och ritningshuvud som de andra (`Platsanalysblad.solsida`).
  `Sol.soldiagramPdf` har fått `opt.ruta = { x, y, k }` som placerar och skalar
  A4-diagrammet på en befintlig sida. Filerna i `soldiagram/` är oförändrade.
- **Ingen DXF för skuggor, lutning och skyfall**: de förvirrade när de
  öppnades. Skuggstudien är PDF, lutning och skyfall PDF och JPEG med
  världsfil. De ingår därför inte heller i den samlade DXF:en. Funktionerna
  (`Analys.dxfSkuggor`, `Platsanalys.dxfLutning`, `dxfSkyfall`) finns kvar.
- **Karttjänster som svarar med fel**: en WFS/WMS som svarar 200 med ett
  XML-fel (ServiceException) ger nu *svarade med ett fel i stället för data*
  i stället för ett JSON-fel.
- **Synpunkter på hojdkurvor.danaid.cloud**: hur e-posten sätts upp (msmtp via
  Loopias SMTP) står i `docs/FLYTT.md`, steg 5.

## 0.12.0 – 2026-11-15

Synpunkter från 1, 13 och 15 november, och förberedelser för flytten
till apps.danaid.cloud. Appen heter nu bara Höjdkurvor.

- **Lutning och skyfall som egna filer**: förutom DXF får båda lagren en JPEG
  med världsfiler (`_lutning.jpg`, `_skyfall.jpg` med `_lokal.jgw` och
  `_sweref.jgw`, som ortofotot) och en PDF i vektor (`_lutning.pdf`,
  `_skyfall.pdf`) i mappen `platsanalys`. Bilderna har 0,25 m per pixel och
  vit bakgrund (högst 8 192 px per sida). PDF:en är en A3 (A1 om skalan annars
  blir grövre än 1:2 000) i största standardskala som får plats, med
  befintliga hus och fastighetsgränser för orientering. Lutningen ritas som
  ytor per klass (`Utskrift.plan` med `lager.lutning.konturer`), också klassen
  flackare än 1:50. Skyfallets flödesvägar klipps nu mot utsnittet i
  utskriften. `Platsanalys.lutningBild`, `skyfallBild`, `bildRutnat`.
- **Samlad DXF**: `<namn>_samlad_lokal.dxf` och `_samlad_sweref.dxf` i zip:ens
  rot, bredvid info-filen, med alla DXF-underlag och deras lager kopierade in i
  en fil (`Dxf.sammanfoga`, `test/dxf.test.js`). Ortofotot och bilderna ingår
  inte; de läggs in med sina världsfiler. Inlänkade referenser (xref) och
  bilder i DXF:en kräver DXF 2000 och är inte gjorda.
- **Vägytorna är beräknade**: lagren heter `VAG_YTA_BIL_BERAKNAD` och
  `VAG_YTA_GANG_BERAKNAD`, ytorna är streckade på kartan och har en
  verktygstips, och teckenförklaringen säger *beräknad ur ortofoto*. Bredden
  och sidförskjutningen jämnas ut mer: medianfönstret växer med vägens bredd
  (±7 stationer upp till ±16 för breda vägar) och följs av ett glidande
  medelvärde, så att trappstegen försvinner.
- **Punkt och radie**: i steg 01 Plats ger *Punkt och radie* och ett klick på
  kartan en kvadrat med punkten i mitten och sidan två gånger radien (förval
  50 m, kanterna på jämna 10 m). Byts radien ritas kvadraten om kring samma
  punkt.
- **Flytta området genom att dra i ramen**: en osynlig bred linje längs ramen
  (`ramGrepp`) går att gripa; området flyttas i steg om 10 m och storleken
  står kvar.
- **Lasso i 3D-vyn**: knappen *Lasso* ringar in flera träd, som markeras, och
  *Dölj n träd* döljer dem på en gång (samma val som *Dölj trädet*).
  `vy3d.tradPaSkarm()`, `vy3d.markeraTrad([…])`.
- **Namnet**: appen heter Höjdkurvor överallt (sidorna, PDF:erna, IFC, info-
  filen, platspaketets `kalla`, synpunkterna). Domänen höjdkurvor.se används
  inte. Release-zippen har mappen `hojdkurvor`.
- **Flytten förberedd**: `docs/FLYTT.md` beskriver vad som krävs för
  `https://apps.danaid.cloud/hojdkurvor/` (Lantmäteriets godkännande för CORS,
  cad-apas ursprung, `cadApaUrl`, PHP och e-post, publiceringens secrets och
  `SIDA_URL`, omdirigering av gamla länkar). Appen publiceras fortfarande till
  agrellarkitektur.se/terrang/.

## 0.11.0 – 2026-10-30

Synpunkter från 30 oktober: vägar och gångvägar var för sig, ett
utkast till vägytorna, dölja och rätta enskilda träd och hus, och mer till
cad-apa.

- **Bilvägar och gångvägar var för sig**: vägarna från OpenStreetMap delas i
  bilvägar (huvudvägar, lokalgator, övriga) och gång- och cykelvägar (`slag`
  `bil`/`gang`). De hamnar i varsin DXF (`_vagar_…` och `_gangvagar_…`), i
  varsitt lager på kartan, i utskriften (egen teckenförklaring) och i 3D-vyn,
  och varje väg i platspaketet har `slag`. Trottoarer och övergångsställen
  (`sidewalk`, `crossing`) räknas som gångvägar.
- **Utkast till vägytor** (underval till Vägar, förvalt): vägytorna som slutna
  polylinjer (lagren `VAG_YTA_BIL` och `VAG_YTA_GANG`), ihopslagna i
  korsningarna och med hål i rondeller. Bredden tas ur OSM:s `width`, annars ur
  `lanes` (3,25 m per körfält), annars en schablon per vägtyp. Med Ortofoto
  ikryssat mäts bilvägarna i bilden, utan AI: var 2:a meter går appen ut från
  mittlinjen åt båda håll så länge färgen liknar vägbanans (en grå eller
  gråbrun färg tagen mitt på vägen, lokalt längs vägen), bredden och
  sidförskjutningen jämnas med en rullande median och hålls inom 0,6–1,6
  gånger schablonen; mindre än 35 % träffar ger schablonen. Ytorna slås ihop i
  ett rutnät (ett avståndsfält, 0,2 m rutor eller grövre vid stora utsnitt) och
  ritas med höjdkurvornas marching squares. Info-filen säger hur många vägar som
  fick bredden på vilket sätt. Ytorna följer med på kartan, i utskriften, i
  3D-vyn och till cad-apa (`vagytor`). `js/vagar.js`, `test/vagar.test.js`.
- **Dölja och rätta träd och hus**: klicka på ett träd i 3D-vyn för att välja
  art (gran, tall, lövträd, björk), höjd och kronbredd, eller dölja det. Takpanelen
  har *Dölj huset*. *Visa dolda (n)* visar dem igen. Valen sparas i webbläsaren
  (`terrang-tradval`, `terrang-husval`); träd känns igen på läget (inom 0,6 m),
  hus på objektidentiteten. Kartan och platsen till cad-apa följer med direkt;
  filerna, skuggstudien och info-filen när man skapar igen. Dolda träd och hus
  skärs bort ur ytmodellen innan skuggorna räknas. `js/objektval.js`,
  `test/objektval.test.js`.
- **Ortofotot till cad-apa i full upplösning**: samma bild som i zip-filen
  (högst 8 192 pixlar per sida), inte längre nedskalad till 4 096.
- **Träden till cad-apa med modellerna**: varje träd har `art`, `modell`
  (variant), `vrid` och `ljus`, och paketet har `tradmodeller` med de
  detaljerade low-poly-modellerna som används (1 m höga, trianglar och färg per
  hörn, cirka 50 kB per modell), så att cad-apa kan rita samma träd som 3D-vyn.
  Ändrade träd har `andrat: true`. `js/trad3d.js` laddas nu med sidan.
- Testdata: låtsasortofotot har två grå vägbanor längs testserverns OSM-vägar.

## 0.10.1 – 2026-10-30

Ortofotot följer med till cad-apa.

- **Ortofotot i platspaketet**: när Ortofoto är ikryssat skickas bilden med
  till cad-apa (fältet `ortofoto`: `bild` som data-URL, `x0`/`y1` mitten av
  övre vänstra pixeln, `s`, `W`, `H`, `ar`), också i platsfilen. cad-apa
  (från 0.10.31) lägger det på marken i 3D. Bilden skalas ned till högst
  4 096 pixlar på längsta sidan, som cad-apa gör med egna ortofoton; zip-filen
  har full upplösning. Licensraden nämner ortofotot. Appen säger till om
  ortofotot inte kom med. Tidigare fick det läggas in för hand ur zip-filen.

## 0.10.0 – 2026-10-29

Volymer i 3D-vyn, egen takform på befintliga hus och nya träd.

- **Modellera**: knappen *Modellera* i 3D-vyn (bara på dator) ritar volymer på
  platsen. *Ny volym* skapar ett rätblock (B × D × H), en cylinder (Ø × H)
  eller ett prisma med sadel-, pulpet- eller valmat tak (nocken längs bredden),
  med mått i meter, och den placeras med ett klick. En volym väljs med ett
  klick och flyttas genom att dra; handtaget ⟳ vrider den (skift: steg om 15°).
  Måtten, höjden, taket, vridningen och golvet ändras i panelen. Volymer
  snäpper yta mot yta (hörnen i linje när de är nära), hörn mot hörn och hörn
  mot kant, mot andra volymer, befintliga hus och fastighetsgränser; Alt stänger
  av snäppet. Efter ett snäpp mot en yta kan avståndet skrivas in. En volym vars
  mitt står på en annan får golvet på den undres takfot, annars marken mitt
  under (kan ändras till ett eget golv). Där två volymer möts visas en kedja:
  ett klick sätter ihop dem så att de flyttas och vrids tillsammans, ett klick
  till löser upp. Volymer som går in i varandra visas som en: konturerna inuti
  och mitt på plana ytor tas bort och linjerna där de möts läggs till
  (analyserna räknade redan överlapp som en union). Ångra och Gör om (Ctrl+Z,
  Ctrl+Y), Kopiera och Ta bort (Delete). Volymer från cad-apa och DXF kan också
  flyttas och vridas. Skissen går tillbaka till steg 04 och följer med nästa
  gång man väljer Skapa; när 3D-vyn stängs påminner appen om det. Ny modul
  `js/volym3d.js` (`Volym3D`): primitiver, exakta takytor (samma höjder som
  `Platsanalys.takhojd`), snäpp, kontakter, länkar och konturerna. Volymerna
  får fältet `primitiv`; fotavtryck, golv, takfot och takform är som förut, så
  analyserna, DXF och cad-apa läser dem som vanligt.
- **Toppvy**: ortografisk vy rakt uppifrån med norr uppåt, för att lägga ut
  volymerna exakt. Dra flyttar, scrolla zoomar.
- **Egen takform**: klicka på ett befintligt hus i 3D-vyn för att rätta ett
  feltolkat tak: takform (sadeltak, valmat, pulpettak, platt), lutning, nock
  längs eller tvärs huset, pulpettakets höga sida och nockhöjd. Det som lämnas
  tomt tas ur laserdatan. Valet sparas per hus i webbläsaren
  (`terrang-takval`, nyckel objektidentiteten). `Byggnad.takmodell(b, eget)`.
- **Träd**: de detaljerade träden är ritade om i stiliserad low-poly: lätt
  böjda stammar som smalnar av, kronor av många facetterade klumpar i dämpade
  gröna toner och sju varianter (två granar, två tallar, två lövträd och björk)
  som väljs ur trädets läge. De realistiska träden med lövkort är borttagna;
  ett sparat val Realistiska blir Detaljerade.
- **Rättelse**: 3D-vyns bild följer nu ytans storlek också när raderna med
  knappar bryts om (canvasen kunde bli högre än ytan, så att klick och bilder
  hamnade fel).
- **Rättelse**: tyngdpunkt och yta räknas relativt första hörnet
  (`Platsanalys.tyngdpunkt`, `Platsanalys.area`, `Byggnad.tyngdpunkt`). Med
  zonens stora koordinater blev tyngdpunkten för små fotavtryck fel på upp till
  flera meter, vilket bland annat påverkade golvet för en DXF-volym utan
  golvnivå och var texterna hamnade.

## 0.9.2 – 2026-10-29

- **Takformer förenklade**: taken följde laserpunkterna och blev bulliga. Nu får
  varje hus en enkel form, sadeltak (nocken längs husets långa axel), valmat
  eller platt tak, lagd över den minsta rektangeln kring huset. Formen,
  takvinkeln (5–60°) och nockhöjden passas till laserdatan; sadeltak går före
  valm och platt före lutande när skillnaden är liten. Med för lite laserdata
  blir det sadeltak i 35°. Takfoten följer av nocken, vinkeln och bredden (minst
  2 m över marken). Gavlarna är lodräta. Vinkelhus och andra inbuktade hus får
  valmat tak som följer fotavtrycket. `Byggnad.takmodell` ger nu också `form` och
  `lutning`.

## 0.9.1 – 2026-10-29

Rättelser och tillägg efter det första provet av 3D-vyn.

- **Konturfärg och Gränsfärg**: färgväljare för husens konturer (och
  fotavtrycken för hus utan höjd) och för fastighetsgränserna, som Kurvfärg.
  Valen sparas i webbläsaren (`terrang-3d-konturfarg`, `terrang-3d-gransfarg`).
- **Takformer**: valfri högre detaljnivå för befintliga hus. Väggarna går till
  takfoten och taket byggs ur ytmodellen inom fotavtrycket, så att sadeltak,
  valm och flera huskroppar syns ungefärligt. `Byggnad.hojder` sparar takets
  höjder per hus (inte uppräkningsbart, följer inte med i platspaketet) och
  `Byggnad.takmodell` gör taket: helst cellens egna laserpunkter, avvikande
  värden byts mot grannarnas median (skorstenar) och ytan jämnas ut längs den
  riktning där den varierar minst, så att nock och takfot står kvar. Taket
  skuggas per yta. Bara i 3D-vyn; DXF, IFC och analyserna är som förut.
- **Ögonhöjd**: ett klick låser inte längre musen. Pekaren syns hela tiden och
  man tittar runt genom att dra. Esc eller *Tillbaka* går upp igen som förut.
- **Realistiska träd**: valet *Träd* har nu Enkla, Detaljerade och
  Realistiska. De realistiska har stam och grenar som geometri och lövverk av
  små kort med en genomskinlig bild av blad eller barr (ritas i webbläsaren, ingen
  bildfil), så att man ser igenom kronan och skuggan blir prickig. Kronan
  ljussätts som en helhet. Högst 3 000 närmast kameran på datorn, 400 inom 200 m
  på mobilen, enkla längre bort. Lermodellen och djupkartan i *Bild för AI* tar
  med hålen i lövverket.

## 0.9.0 – 2026-10-29

3D-vyn som studieverktyg.

- **Skuggor**: knappen *Skuggor* tänder solen efter datum och tid, med reglage,
  snabbval för vårdagjämning, midsommar och vintersolstånd och *Spela dagen*
  (från soluppgång till solnedgång på 20 sekunder). Solens läge räknas med
  `Sol.solensLage` som soldiagrammet och skuggstudien, och azimuten vrids med
  meridiankonvergensen som i `Analys.skuggor`. Terrängen, byggnaderna, skissen
  och träden kastar skugga; *Trädskuggor* stänger av trädens om det blir tungt.
  Skuggkartan räknas bara om när solen, lagren eller träden ändras.
- **Konturer**: svarta kanter på befintliga byggnader och skissen.
- **Färger**: *Husfärg* för alla befintliga byggnader och *Skissfärg* för
  skissens volymer (väggar och tak). Valen sparas i webbläsaren.
- **Träd**: gran, tall och lövträd i stället för klot och cylinder, skalade
  efter laserns höjd och kronbredd och lite vridna och olika ljusa. Arten
  gissas ur formen (höjd mot kronbredd). *Detaljerade träd* visar mer
  detaljerade modeller närmast kameran (högst 6 000 på datorn, 600 inom 250 m på
  mobilen) och enkla längre bort. Low-poly är förval. Ny `js/trad3d.js`.
- **Ögonhöjd**: klicka på marken och stå där 1,6 m över marken. På datorn går
  man med W A S D eller pilarna (skift springer), drar eller klickar för att
  titta med musen (pekarlås). På mobilen går man med en spak och drar för att
  titta. Esc eller *Tillbaka* går upp igen, utan att stänga vyn.
- **Spara bild**: PNG i 2, 3 eller 4 gånger skärmens storlek, utan knappar.
  **Bild för AI**: en zip med samma vy som färgbild, vit lermodell, kantlinjer
  och djupkarta (nära ljust), för till exempel Visoid. Bilderna ritas i en egen
  buffert, högst 8 192 px per sida och 40 Mpx (16 Mpx på mobilen). Ny
  `js/bild3d.js`.
- På smala skärmar ligger valen i 3D-vyn bakom knappen *Val*; datum och tid
  syns när skuggorna är på.
- Nytt test `test/vy3d.test.js`; `ui_test.py` provar alla de nya funktionerna.

## 0.8.2 – 2026-10-27

- Publiceringen: `actions/checkout@v7`, `actions/setup-node@v7`,
  `actions/upload-artifact@v7` och `SamKirkland/FTP-Deploy-Action@v4.4.0`, som
  alla körs med Node 24. GitHub varnade för att Node 20 tas bort.
- Kontrollen av PHP-filerna installerar PHP om det saknas, inför att
  `ubuntu-latest` blir Ubuntu 26.
- Inga ändringar i appen utöver versionsnumret.

## 0.8.1 – 2026-10-27

- Rättelse: 0.8.0 kom inte upp helt på webbhotellet. `index.html` och
  `version.js` var nya, men `app.js` och `vy3d.js` var kvar från 0.7.0, så IFC,
  panorering och *Kurvfärg* saknades. Uppladdningen gör nu om allt en gång
  (ny lista `.ftp-deploy-sync-state-2.json`), och efter varje uppladdning
  hämtar `publicera.yml` alla filer från webbplatsen och jämför dem med repot.
  Filer som saknas eller är gamla laddas upp igen, och körningen misslyckas om
  de ändå inte stämmer (`.github/scripts/kontrollera-webbplatsen.sh`).
- Skript och stilmallar laddas med `?v=<version>`, även de som laddas senare
  (`vy3d.js`, jsPDF m.fl.), så att webbläsaren hämtar nya filer vid en ny
  version. `node test/version.test.js --skriv` skriver in versionen; testet
  stoppar publiceringen om något inte stämmer.
- Ny `.htaccess`: sidor, skript och stilmallar skickas med
  `Cache-Control: no-cache` och som UTF-8.
- Varning överst på sidan, med knappen *Ladda om*, när `app.js` eller
  `vy3d.js` inte har samma version som `version.js`.
- 3D-vyn: knappen *Flytta* gör vanlig dragning (ett finger eller vänster
  musknapp) till flyttning. Högerdra och skift-dra gör det motsatta.
- Statusraden säger till när ingen IFC-fil skapades, och varför.

## 0.8.0 – 2026-10-27

- Befintliga byggnader som 3D-modell i IFC (IFC4): `byggnader/…_byggnader_lokal.ifc`
  och `…_byggnader_sweref.ifc`. Varje byggnad med höjd ur laserdatan blir en
  volym från markhöjden till takhöjden, med platt tak och gårdar som hål, som
  ett eget objekt (IfcBuildingElementProxy) i IfcSite. Husnummer, ändamål,
  objekttyp, markhöjd och höjd står i egenskaperna `Hojdkurvor_Byggnad`. Den
  lokala filen har samma nollpunkt, vridning och Z0 som de lokala DXF-filerna.
  Samma hus får samma GlobalId vid en ny export. Ny modul `js/ifc.js`, test
  `test/ifc.test.js` (kontrollerad med IfcOpenShell utan valideringsfel).
- 3D-vyn: högerdra, skift-dra eller dra med två fingrar för att flytta vyn,
  inte bara snurra runt mitten. Dubbelklick eller *Återställ vy* går tillbaka
  till början. Man kan också zooma närmare än förut.
- 3D-vyn: höjdkurvorna är svarta, och färgen kan väljas med *Kurvfärg*. Valet
  sparas i webbläsaren.
- Träd vars topp ligger på ett byggnadsfotavtryck eller högst 1 m utanför tas
  bort, eftersom det oftast är takkanten som laserdatan har tagit för ett träd.
  Gäller när befintliga byggnader är ikryssade. Antalet står i info-filen.
  `Byggnad.tradVidByggnader`.
- När platsen skickas till cad-apa utan fastighetsgränser eller byggnader säger
  statusraden att de inte kom med och att de behöver kryssas i.

## 0.7.0 – 2026-10-26

- BETA-rutan i menyraden är en knapp, *Beta 0.7.0 – Skicka synpunkter*, på
  alla sidor. Den öppnar ett formulär som skickar synpunkten med e-post via
  `synpunkter.php`, anonymt om man inte fyller i sin adress. Samma upplägg som
  i cad-apa: mottagaren står i `feedback-config.php` på servern (samma fil som
  cad-apa använder), kuvertavsändaren sätts till avsändaradressen så att
  vidarebefordran till Gmail inte stoppas av SPF/DMARC, och skydd mot spam med
  dolt fält, tidsspärr och högst fem i timmen. Går skriptet inte att nå öppnas
  ett mejl i stället. *Skicka synpunkter* finns också bredvid *Rapportera ett fel*.
- *Klistra in koordinater* öppnar en dialog: klistra in hörnen, välj kommun och
  koordinatsystem. Dialogen föreslår det system där området hamnar i en kommun
  som normalt använder det, säger vilken kommun det blir i det valda systemet
  och om koordinaterna passar fler system. Även inklistring direkt i
  hörnfälten går via dialogen.
- 3D-vyn visar också höjdkurvor, fastighetsgränser och vägar (draperade på
  marken) och byggnader utan laserhöjd som fotavtryck. Varje lager har en
  knapp; valen gäller så länge fliken är öppen.
- Fastighetsgränserna följer med i platspaketet till cad-apa (nytt fält
  `fastigheter`: gränser, gränspunkter och fastighetsområden, version 1 gäller
  fortfarande), se `docs/UTBYTE-CAD-APA.md`.
- Rättat: höjdkurvornas höjd kom med som `null` i platspaketet till cad-apa
  sedan 0.5.0 (kurvorna har höjden i `h`, paketet läste `z`).
- Länk till cad-apa på Om-sidan. Systerprojekten cad-apa och Sisyfos som
  referens i `CLAUDE.md`.
- Nya enhetstest: `test/koordinater.test.js` och `test/utbyte.test.js`.

## 0.6.0 – 2026-10-23

- Ortofoto ur Ortofoto Nedladdning: färgbild över utsnittet från den senaste
  flygningen, som JPEG med världsfiler (lokal och SWEREF). Bara utsnittet läses
  ur Lantmäteriets molnoptimerade GeoTIFF-filer, från lämplig översiktsnivå, och
  bilden ritas om till vald SWEREF 99-zon. Källans upplösning (0,16 m) för
  utsnitt upp till cirka 16 Mpx, annars 0,25, 0,5 m och så vidare. Syns på
  kartan (under de andra lagren), i utskriften i skala inom utsnittet och som
  textur på terrängen i 3D-vyn, med en knapp för att slå av och på det.
- Befintliga byggnader ur Byggnad Nedladdning, vektor: fotavtryck med typ,
  ändamål och husnummer som DXF (ett lager per typ) och CSV, med höjd över mark
  ur laserdatan. Byggnaderna syns på kartan, i utskriften i skala, i
  platsanalysbladets kartor och i 3D-vyn, räknas som hinder i skyfallet och
  följer med i platspaketet till cad-apa (nytt fält `byggnader`).
- Fastighetsgränser ur Fastighetsindelning Nedladdning, vektor: gränser,
  gränspunkter och beteckningar som DXF, med osäkra gränser på eget lager.
  Syns på kartan, i utskriften och i platsanalysbladet, som också listar vilka
  fastigheter utsnittet berör. Tydlig text om att gränserna inte är rättsligt
  bindande.
- Latitud och longitud i decimalgrader för utsnittets mitt i panelen (med
  kopieringsknapp) och i info-filen, för att ange platsen i Archicad och Revit.
- Förhandsvisa i 3D är en riktig knapp. Bara knappen för nästa steg är fylld;
  Ladda ner och Fortsätt rita i cad-apa är lika höga.
- Marktäcke, byggnader och fastighetsindelning hämtas på samma sätt
  (`js/kommunfil.js`) och sparas i webbläsaren per kommun och produkt.
- Appen publiceras på webbhotellet med FTP vid varje push till `main`.

## 0.5.0 – 2026-10-18

Första versionen i det publika repot. Versionerna numreras från och med nu 0.x
så länge tjänsten är i beta (0.5.0 hette en kort stund 5.0, och 4.x heter nu 0.4.x).
Sista siffran höjs för rättelser, den mittersta för nya funktioner.

- Panelen i fyra steg: 01 Plats, 02 Underlag, 03 Analys och 04 Skiss, med
  sammanfattning av valen nederst. Ritprogrammet (Archicad, Revit, AutoCAD,
  annat) ställer in formaten.
- Platsanalysblad: ett A3-häfte i PDF med sammanställning, soldiagram,
  skuggstudie, terräng och vatten, skydd och risker samt källor. Kapitlen väljs
  var för sig. Klimat och buller är markerade KOMMER.
- Lutning i fyra klasser (1:50, 1:20, 1:12) som kartlager, PDF och DXF.
- Skyfall: lågpunkter med yta, djup och volym, och flödesvägar, som kartlager,
  PDF och DXF.
- Skydd och risker: lämningar (Riksantikvarieämbetet), skyddad natur
  (Naturvårdsverket), översvämningskarteringar (MCF) och avstånd till vatten som
  indikation på strandskydd. Reservväg via `geodata.php`.
- Höjdpunkter med höjdtext i rutnät 5, 10 eller 20 m (DXF).
- Skiss: volymer med golv, takfot och takform (platt, pulpet, sadel, valm) från
  cad-apa eller DXF. Räknas med i skuggstudien, horisonten och skyfallet.
- Utbyte med cad-apa: Fortsätt rita i cad-apa och ta emot skissen tillbaka
  (`docs/UTBYTE-CAD-APA.md`), samt platsfil som reserv.
- 3D-förhandsvisning av terräng, träd och volymer (three.js).
- Projektlänk med område och val, utan inloggning.
- Mobilflöde: markera med ram, skicka länken till datorn, kopiera eller beställ.
- Felrapport som förifyllt mejl med version, webbläsare och senaste fel.
- Skuggstudien fungerar utan laserdata (bara terrängen och skissen skuggar).
- Källkoden publicerad under GPL-3.0 eller senare.

## 0.4.2

- Temamenyn fungerar på iPhone (Safari och Chrome).

## 0.4.1

- Temameny i menyraden: Blueprint, Ljust och Mörkt.
- Bladet Beställ, med kopiera och klistra in av områdets hörn.
- Ritningshuvud och klickbar kontakt på informationssidorna.

## 0.4.0

- Analyser ur Laserdata skog: träd, höjd över mark, skuggstudie, terrängsektioner
  och horisont i soldiagrammet.
- Utskrift i skala A4–A1 med Lantmäteriets Topografiska webbkarta.
- Marktäcke, stompunkter och vägar från OpenStreetMap.
