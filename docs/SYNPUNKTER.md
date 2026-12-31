# Synpunkter

Synpunkter från egen användning, och det som ska testas. Varje punkt har ett
löpnummer (AA, AB … AÖ, BA, BB …) som följer med när den flyttas, så att den
går att hänvisa till. Nya punkter får nästa lediga nummer och läggs i
**Inkorgen** precis som de lämnas. När nästa version planeras sorteras de till
den version där de ska byggas. En punkt som är klar stryks och nämns i
CHANGELOG.md; numret används inte igen.

Senast använda nummer: **KM**.

## Inkorg

Sorterad 29 november 2026 (BÅ, CF, DR–DS, DY–ED): se *Lämpligt att ta i respektive version* under *Önskemål*.
Sedan dess:

- **JD** (provet 8 december, iakttagelse i chatten) En smal, hög vit låda vid en väg i Archicad, och en liknande uppe
  till vänster i bilden. Troligen små hus (förråd, transformatorstationer) som fått höjden av ett träd eller en stolpe
  intill: laserdatan tar den högsta punkten inom fotavtrycket. *Behöver fastighetsbeteckningen eller en skärmbild från
  planvyn för att se om det går att filtrera bort.*

## Måste testas före nästa version

Det som kan ge fel underlag eller filer, och det som nästa version bygger vidare på. Det mesta annat är
bekvämlighet och kan vänta tills tjänsten har använts mer; det står under *Bra att testa vid tillfälle*. En punkt
kan flyttas mellan rubrikerna när det visar sig att den behövs (eller inte).

### 0.17.12

KJ och KK kräver API-nyckeln på One.com-servern (*Vägar ur NVDB* i `README.md`). KL och KM kräver den nya `pu-drift` på UpCloud-servern.

- **KJ** Öppna <https://hojdkurvor.se/?nvdb=prov> och skapa vägar och ortofoto för Eken 9 i Vimmerby, en tät stadskärna, ett
  villaområde och en plats på landet. Ligger linjerna rätt mot ortofotot, är bredderna rimliga, och är något dubbelt eller borta?
- **KK** Jämför samma platser efter `?nvdb=bort`. Är NVDB bättre? Då sätts `nvdbPa: true`.
- **KL** `pu-drift sparra <kommunkod> "<beteckning>"` för en fastighet du känner till, och Skapa utan konto med provnyckeln.
  Är beteckningen, husen och ortofotot borta, och står det i upplysningen före nedladdningen? Sedan `pu-drift slapp`.
- **KM** Läs stycket om invändningar under *Dina rättigheter* på Om-sidan (med provnyckeln).

### 0.17.11

- **KG** Rita en byggnad i Rita i plan, lägg en entré, skriv färdigt golv och ändra ett mått till tomtgräns. Stäng och välj
  *Uppdatera*. Ligger situationsplanen i zip-filen, och stämmer den med det du ritade? Känns det som en del av flödet?
- **KH** Situationsplanens DXF med `_lokal` i Archicad: hamnar den rätt mot de andra lokala filerna, också med vridning?
- **KI** Läs *Villkor för kartdata* och *Personuppgifter* på Om-sidan i webbläsaren med provnyckeln.

### 0.17.10

På <https://hojdkurvor.se/>. JW–JZ gäller läget utan konto och kräver provnyckeln (`?puprov=…`) och att `pu-drift uppdatera` är
körd på servern; logga ut från Lantmäteriet i steg 01 (töm fälten) först.

- **JW** Skapa utan konto för en plats du känner till, med fastighetsgränser, byggnader, ortofoto, laserdata och marktäcke. Kommer
  allt med, och hur lång tid tar det för ett litet och ett stort utsnitt?
- **JX** Efter `pu-drift buffert 0` på servern (LM2026/195389): syns gränserna och beteckningarna i hela utsnittet, och säger
  märkningen *för det egna ritarbetet*?
- **KF** Vägarna (0.17.10.1): kommer de med, och blir felet begripligt när OpenStreetMap är överbelastat?
- **JY** Läs upplysningen ovanför *Ladda ner* och öppna några filer (DXF, IFC, PDF, en 3D-bild). Står märkningen där?
- **JZ** Rita ett utsnitt över 4 km² och hämta många gånger i rad. Stoppas det, med ett begripligt meddelande?
- **KA** Rita i plan utan situationsplanen: saknar du något av det som är dolt när du modellerar en byggnad för analyserna? Finns
  det något kvar som borde bort?
- **KB** Ersätt ett hus i vinkel (L), i 3D-vyn och i planvyn. Blir taken rimliga, och ser det ut som en byggnad när ingen del är
  vald?

### 0.17.8

Platsen för Archicad, steg 1 och 2 i `plan-archicad-tillagg.md` (byggd 8 december). Skriptet är provat mot ett
låtsas-Archicad med Tapir 2.2.0:s schema, inte i en riktig Archicad. Kör det i ett tomt testprojekt först: det ändrar
platsinställningarna. Rapporten hamnar bredvid `plats.json` (`hojdkurvor_archicad_rapport.txt`); klistra in den i
chatten.

*Provet 8 december (0.17.9, lyckat):* platsen kom in med ortofoto, hus och Enscape-träd på marken, och ortofotot
stämde mot husen och vägarna (bild i chatten). Punkterna nedan är inte besvarade en och en, och rapportfilerna är inte
inklistrade.

- **IY** Installationen: lägg till repot i Tapirs Script Manager (*Add scripts > A GitHub repository*,
  `agrellarkitektur/hojdkurvor`, mappen `archicad`) och *Reload scripts*. Syns *Hojdkurvor_las_in_platsen* i listan, och
  öppnas fönstret för att välja fil när du kör det?
- **IZ** Marken: en riktig plats med ortofoto (gärna en vriden, *Egen vinkel*). Ligger ortofotot rätt mot husen och
  vägarna, utan att vara spegelvänt eller förskjutet? Står marken på rätt höjd (survey point-höjden i RH 2000), och
  säger rapporten att höjderna i 3D stämmer (*Höjderna i 3D*)? Hur lång tid tog ortofotot in i biblioteket?
- **IÅ** Byggnaderna: får husen taken ur laserdatan, utan triangelkanter på väggar och takfall, och står de på marken?
  Blir morferna solider (inte öppna ytor)?
- **IÄ** Gränser, träd och vatten: ligger gränserna, beteckningarna och träden på rätt ställe, har träden grön krona och
  brun stam, och ligger vattenytorna strax över vattnet i meshen (en plats med sjö och Skydd ikryssat)?
- **IÖ** Placeringen: Survey point och Geo-location i Archicad (E, N, höjd, EPSG, nord = kartans nord) och solen i
  Platsinställningarna. Stämmer koordinaterna för ett hushörn mot info-filen eller kartan?
- **JA** Kör skriptet en gång till med samma (eller en ny) `plats.json`, efter att ha ritat en egen linje på ett HK-lager.
  Byts elementen ut utan dubbletter, och står din linje kvar?

### 0.17.7

Biblioteket (CÅ, CT–CV) och svaren på testet av 0.17.6 (byggd 3 december). IC–IG och II är byggda om och testas som
IQ–IV; IH godkänd och struken; IJ står under *Bra* (ägaren: vi antar att det fungerar så länge). WebKit och en riktig
mus med mitthjulet saknas i testmiljön.

- **IP** Biblioteket: lägg först `bibliotek-config.php` på servern (se *Biblioteket på servern* i
  `docs/OVERLAMNING.md`) och öppna <https://hojdkurvor.se/bibliotek.php>: står det `"uppsatt": true`? Ersätt ett
  landmärke i 3D-vyn, rätta det, *Dela med andra i Höjdkurvor* med nyckeln. Gör sedan ett utsnitt i ett annat projekt
  (gärna i en annan zon): har huset en lapp (◆) i 3D-vyn, finns modellen under *Modell* när du klickar på huset, och
  ersätter den huset i 3D, sol på fasaderna och filerna? Prova *Användarskapade där de finns* under Befintliga
  byggnader. Står källraden på situationsplanen?
- **IQ** Kopiera härifrån i Rita i plan (efter IC): fäster kopian mot hörn och mittpunkter, också på originalet? Håll
  Shift medan du flyttar eller drar: blir den låsta riktningen en orange axel, i båda vyerna?
- **IR** Pelarraden i Rita i plan (efter ID): dra raden. Syns det ursprungliga läget streckat, och fäster du mot dess
  pelare? *Flytta härifrån* från en pelares punkt: fäster du mot de andra pelarnas punkter i det ursprungliga läget?
- **IS** Muren (efter IE), i båda vyerna: dubbelklicka på sista punkten medan du ritar. Slutar muren öppen där? Är
  trianglarna borta ur den valda murens kontur? Prova Överkant *Rak per sträcka*.
- **IT** Vrid mot linje i 3D-vyn (efter IF): A, klicka en sida på kroppen och sedan en tomtgräns, en vägg på ett
  befintligt hus och en annan skissad byggnad. Blir sidan parallell med varje?
- **IU** Sol på fasaderna (efter IG): samma scen som i HO och IG. Är de små strecken i konturerna med nu?
- **IV** Situationsplanen (efter II och övriga synpunkter): ligger upplysningen och licenstexterna i slipsen, som går
  hela vägen upp? Står höjdkurvornas siffror på linjen och oftare? Är den vita rutan bakom vägnamnen borta, och syns
  de ändå över vägytorna? Samma i Skriv ut i skala med bakgrundskarta.

## Bra att testa vid tillfälle

Bekvämlighet, utseende, mobilen och sådant som inte ger fel underlag. Grupperat efter den version där
testbehovet uppstod.

### 0.17.10

- **KC** Omgivningen fäster bara mot andra kroppar. Går det att lägga ett ersatt hus rätt för hand?
- **KD** Öppna ett äldre projekt med entréer eller ledare. Öppnas det som vanligt, utan att de syns?
- **KE** Instruktionerna om Rita i plan och Skissa i 3D efter omskrivningen: stämmer de med det du ser?

### 0.17.9

- **JC** Proxybytet, det som inte provades 8 december (första körningen gick bra: Enscape-träden stod på marken med
  rimliga höjder). Kör skriptet igen: samma träd, inga dubbletter? Läs in platsen igen och kör bytet: följer
  proxyerna med? Klistra in `hojdkurvor_proxies_rapport.txt` (i Dokument).

### 0.17.7

- **IW** Sockeln: skriv 0,5 i *Sockel, m* för ett block i lutande terräng. Slutar sockeln 0,5 m under FG, och syns
  bjälklagslinjen vid FG? Töm fältet: går sockeln ner till marken igen?
- **IX** Smartmenyn: dra i rubriken (⠿). Flyttar den sig, i båda vyerna?

### 0.17.6

- **IJ** IFC (IfcMapConversion): läs in byggnadernas eller skissens lokala IFC i Archicad och Revit. Hamnar den rätt mot
  SWEREF 99 (Archicad: Survey Point, Revit: Shared Coordinates)? *Ägaren 3 december: inte testat, vi antar att det
  fungerar så länge.*
- **IK** Ortho i Rita i plan: av från början; slå på och klicka en fasad eller gräns. Följer ritandet den linjen?
- **IL** Listan över kropparna: hopfälld bakom listikonen i planvyn och under 04, med pelarna som en pelargrupp.
- **IM** Nocken i 3D-vyn: *Vrid nocken 90°* och *Vänd pulpettaket* i smartmenyn för ett block med sadel- eller
  pulpettak. Samma i planvyn.
- **IN** Dubbelklick i 3D-vyn återställer inte vyn. Fältet *Anteckning* sparas i projektet. Ortofotot ligger under
  platsanalysbladets kartor när det är hämtat.

### 0.17.5.1

- **HY** Punkterna i mur, skiva och polygon i Rita i plan: dra en punkt. Följer kroppen med, också i 3D-vyn?
- **HZ** Vinklarna: välj en polygon eller en mur med sneda hörn, i planvyn och i 3D-vyn. Står vinkeln i varje hörn,
  och är den lätt att läsa?
- **HÅ** Gavelspetsarna: ett block med innergård och sadeltak har två trianglar i varje hörn. Klicka på dem: går längan
  igenom med en gavelspets, och blir det korsade tak med båda?
- **HÄ** Laserdatan som snäppkälla: ersätt ett hus och dra i vägghöjden och en sida. Fäster de mot takets höjder och
  kant i laserdatan? L slår av och på.

### 0.17.5

- **HM** Pelaren: räknas den inte i BYA, och står den kvar som egen kropp under ett skärmtak (inte ihopslagen med
  taket på situationsplanen)? Den är fylld på situationsplanen sedan 0.17.5.1.
- **HN** Texten om att skissandet hålls enkelt (panelen i Skissa och instruktionerna): är den rätt formulerad?

### 0.17.4

- **HC** Sektionens DXF (efter GW): är träden block (`TRAD_VY_LOV`, `TRAD_VY_TALL`, `TRAD_VY_GRAN`) som går att byta
  mot egna? Slå på lagret `SEKTION_TRAD_SYNLIGT` och av `SEKTION_TRAD`: får du träden utan det som skyms?
- **HD** Soldiagrammet (efter GX): klistra in koordinaterna under rubriken i Google Maps. Hamnar du rätt, och står
  plushöjden och höjden över mark där du letar?
- **HE** Två mått från samma hörn (övrigt 4): välj ett hörn som redan har ett mått till gräns och *Mått till en annan
  tomtgräns härifrån*. Går det nya till en annan gräns, och följer det med i PDF:en och DXF:en? Står det på
  ritningarna att träden är ungefärliga?

### 0.17.3

- **GY** Siktdjupet på kartan och i listan under Sektioner: är rutan lätt att ta tag i och den streckade linjen
  begriplig? Får listan plats (siktdjup, Vänd, Ta bort) i alla tre teman?
- **GZ** Trädsymbolen i utskriften i skala och på situationsplanen: syns lövträd och barrträd tydligt, och stämmer
  teckenförklaringen?

### 0.17.2

- **GR** Skissa, stäng 3D-vyn och öppna den igen. Öppnas den i Visa utan den blå ramen?

### 0.17.1

- **GI** Taken i Rita i plan: markera en byggnad. Finns samma tak med samma ikoner som i 3D-vyn, och fungerar Valm, Brutet och Valv? Har verktygen ikoner?
- **GJ** Lås ihop två staplade kroppar med kedjan i 3D. Står den övre kvar på taket?
- **GK** Våningarna och skärmtaket: sätt 3 våningar på ett block. Syns linjerna runt fasaderna? Kryssa i *Skärmtak*: blir det ett tak på stolpar?
- **GL** Stäng 3D-vyn i Skissa och öppna den igen. Öppnas den utan fel? Står *Från fasad* (nu *Avstånd, mm*) på en rad i entréns smartmeny, och står cad-apa inte längre under Importera fil?

### 0.17.0

- **FÅ** Verktygen i Skissa: Stapla, Kopia (Ctrl+D), Spegla, Förena (J), Lås, Mät (M) och Ctrl+C, Ctrl+X och Ctrl+V. Gör de det du väntar dig? Är ikonerna begripliga?
- **GA** 3D-vyn från planvyn: öppna 3D med knappen i Rita i plan och stäng den. Kommer du tillbaka till planen? Klicka på en sida på ett hus med pulpettak och välj *Högsidan här*.

### 0.16.8

- **FM** Avbryt: välj Skapa och sedan Avbryt medan det hämtas. Stannar körningen inom några sekunder, och finns det förra underlaget kvar?
- **FN** Uppdatera: ladda om sidan utan att ändra utsnittet. Säger knappen Uppdatera, med raden om vad som finns sparat?
- **FO** Texterna utan vit kontur: är något svårläst på situationsplanen, i planvyn eller i Skriv ut i skala? Höjdkurvornas siffror och texter över en bakgrundskarta har en vit ruta i stället.
- **FP** Fasadernas nummer i 3D-vyn: zooma ut och in. Är numren lagom stora mot byggnaderna?

### 0.16.7

- **FC** Öppna PDF: efter Skapa med platsanalysbladet, gå till 03 Analys. Finns *Öppna PDF* vid platsanalysen, lutningen, skyfallet, soldiagrammet, skuggstudien och sol på fasaderna (det som är skapat)? Öppnas PDF:en i en ny flik med *Spara PDF*? Ladda om sidan: fungerar knapparna fortfarande? Prova på iPhone.
- **FD** Skyddad natur: gör en platsanalys med Skydd där ett skyddat område går ut ur utsnittet. Slutar den streckade gränsen rakt, utan linjer runt utsnittet, på kartan, i planvyn, på situationsplanen och i platsanalysen? Syns den svaga fyllningen, och stör den inget annat?

### 0.16.6

- **EÅ** cad-apa (efter BV och AÄ): finns det några knappar kvar som skickar dig till cad-apa (*Rita i cad-apa*, *Fortsätt rita i cad-apa*, *Spara platsfil för cad-apa*)? De ska vara dolda tills cad-apa är i beta. En skiss sparad från cad-apa går fortfarande att importera.

### 0.16.5

- **EP** Uppdatera (efter DV): skapa ett underlag och välj sedan samma knapp igen utan att ändra området. Säger den *Uppdatera underlag*, med raden om att det går fortare under, och är det tydligt nog?
- **EQ** Kopiera status och logg (efter DW): välj länken under statusraden efter Skapa och klistra in här i chatten. Får du med status, sammanfattning och loggen med tider, och inget lösenord?

### 0.16.4

Svar på testet 27 november (DD–DJ, DT, BÄ, BÖ, CA, CB). Synpunkterna står ordagrant under *Inarbetat ur inkorgen*.

- **EE** Mobilen (efter DT): på iPhone, öppna menyn med hamburgaren uppe till höger och stäng den. Är formatväljaren ihopfälld, och visar knappen valt format? Välj 3:2 och dra i ett hörn: blir ramen större och mindre men behåller 3:2? Nyp för att zooma med ett finger nära ett hörn: står formatet kvar? Ladda om utan att markera: kommer kartan tillbaka dit du var? Välj *Hela verktyget*: finns *Mobilvyn* på kartan och i menyn, och tar den dig tillbaka?
- **EF** Skydd vid en stor sjö (efter DE): gör en platsanalys med Skydd vid Vättern. Går det fortare nu när de skyddade områdena klipps till utsnittet (50 m utanför), och syns det i infon att området är klippt?
- **EH** Måtten och tecknen (efter DG): syns vinkelrätsymbolen där gränsmåtten möter gränsen? Dra ett gränsmått till en annan gräns: följer måttet med, och ligger det kvar efter omladdning? Rita en polygon och välj huvudbyggnad, komplementbyggnad och skärmtak: får den sitt tecken? Sätt en vriden byggnad till Rivs: är krysset 45° mot norr?
- **EI** Befintlig och tillbyggnad (efter DH): ta in ett befintligt hus och rita en tillbyggnad strax bredvid det, vriden lite. Dockar den mot fasaden när du släpper den, eller när du sätter status Tillbyggnad? Har det befintliga huset bara yttermåttet på sidan mot tillbyggnaden, och inga gränsmått?
- **EJ** Texterna (efter DI): ligger måtten tätt intill sina linjer på PDF:en? Har texterna i planvyn samma storlek mot byggnaderna som på PDF:en när du zoomar? Rita en liten tillbyggnad: står texten utanför med en ledare? Är *BYGGNAD 1* i fetstil och FG och arean mindre?
- **EK** Koordinatlistan (efter DJ): är den grupperad per byggnad med *Ny huvudbyggnad*, *Tillbyggnad huvudbyggnad*, *Befintlig huvudbyggnad* osv., i panelen, på PDF:en och i DXF:en? Blir beskrivningen rätt för en tillbyggnad till en komplementbyggnad?
- **EL** Se dolda i 3D-vyn (efter CB): dölj några träd och ett hus, välj *Se dolda*. Syns de utgråade? Klicka på ett dolt träd och ett dolt hus och välj *Visa*. Ringa in flera dolda med lassot och välj *Visa dolda*. Stängs *Se dolda* av när inget dolt är kvar?
- **EM** Info när du håller över kartan (efter BÖ): använd kartan länge med Höjdkurvor, Laserpunkter och Skydd. Kommer infon fortfarande upp över skydd, strandskydd och byggnader? Står det i infon om ett skyddat område kommer från Naturvårdsverket eller OpenStreetMap, och var strandskyddets vatten kommer ifrån?
- **EN** Skriv ut i skala (efter BÄ): dra i den streckade ramen. Flyttas utskriftsytan inom utsnittet, och kommer det med på PDF:en (också Lantmäteriets karta)? Står koordinatsiffrorna längs linjerna och centrerade på dem, med streck längs ramen, och är kryssen svarta och tydliga?

### 0.16.0

- **DC** Situationsplanen som DXF i Archicad (eller AutoCAD): hamnar den rätt i arbetszonen, och är lagren och texthöjderna användbara?

### 0.15.0

- **CH** Kontroll mot Hudiksvall: rita ungefär de två kontorsblocken från underlaget på rätt plats, med omgivningen, och skapa med 21/3–21/9 och kl. 8–17. Hamnar det stora blockets samtidiga toppar nära underlagets 806 (öster), 831 (söder) och 850 (väster) W/m²? Summorna blir högre än i underlaget, eftersom himlen är klar varje dag. Stämmer skuggningen mellan blocken ungefär (det mindre blockets södersida)?

Klart vid testet 2 december av 0.17.5 (strukna, se CHANGELOG.md under 0.17.5.1): HP och HQ godkända. HH, HI, HJ, HK,
HL och HO ledde till ändringar (HR–HX), och ägarens övriga synpunkter till HR, HZ och önskemålen HÖ, IA och IB.

Strukna 1 december 2026 som inaktuella (ägarens beslut): DK–DQ (0.16.1), DA (0.16.0), CI–CJ (0.15.0) och BW–BZ
(0.14.3). Funktionerna har ändrats sedan dess och prövas i de senare testpunkterna. Frågorna i DQ (jämförelse mellan
förslag, timtoppen i 3D) och BZ (dela Skapa) står under *Önskemål*.

Klart vid testet 1 december av 0.17.1 (strukna, se CHANGELOG.md under 0.17.2): GB och GH godkända. GC, GD, GE, GF och
GG ledde till ändringar (GM–GR). Sfären i sol på fasaderna blev ett önskemål (GS). GT avgjord samma natt: buskar och annan växtlighet som inte är träd i listan behöver inte räknas i sol på fasaderna (som 0.17.2 gör).

Klart vid testet 30 november av 0.17.0 (strukna, se CHANGELOG.md under 0.17.1): FV godkänd. FT, FU, FW, FX, FY, FZ, FÄ
och FÖ ledde till ändringar (GB–GH), och ägarens övriga synpunkter till GF, GG och GI–GL. FÅ och GA står kvar under
*Bra att testa*.

Klart vid testet 30 november av 0.16.8 (strukna, se CHANGELOG.md under 0.17.0): FG, FK och FL godkända. FH, FI och FJ
ledde till ändringar (FÄ, FÖ, FZ). Ägarens två övriga synpunkter (3D-vyn från planvyn, pulpettakets högsida) är byggda (GA).
Skissa i 3D (CL–CV, utom det som står under *0.17.x* i Önskemål) testas som FT–FY och FÅ.

Klart vid testet 30 november av 0.16.7 (strukna, se CHANGELOG.md under 0.16.8): EÖ godkänd. EÄ, FA, FB, FE och FF
ledde till ändringar (FG–FL).

Klart vid testet 30 november (strukna, se CHANGELOG.md under 0.16.7): ET, EU, EV, EW, EO, EG, DB och CÖ godkända.
ES, EX, EY och EZ ledde till ändringar (EÄ, EÖ, FA); CG till sammanfattningen i platsanalysen och de inbyggda
väggarna (FB). DR ur inkorgen är byggd (FF).

Klart vid testet 28 november (strukna, se CHANGELOG.md under 0.16.6): BT (nya adressen) och BU (loggan)
godkända. BR struken tills vidare (ägaren återkommer med önskemål). BV, AÄ och CK strukna tills cad-apa är i
beta; knapparna till cad-apa är dolda så länge. BG ledde till ändringar (ES, som ersätter ER). BN, BO, BP och
BQ godkända med nya önskemål, byggda och testas som ET–EZ; CE (markera och dölja träd och hus i planvyn) är
gjord med EZ.

Klart vid testet 27 november (strukna, se CHANGELOG.md under 0.16.4): DD (strandskydd ur OpenStreetMap) och
CA (terrängsektioner utan kryssruta) godkända. DT, DE–DJ, BÄ, BÖ och CB ledde till ändringar, testas som EE–EN.

Klart vid testet 20 november, andra omgången (strukna, se CHANGELOG.md under 0.14.4): AÖ, BD, BF,
BH (på datorn; mobilen behöver bara det enkla flödet), BI, BJ och BM godkända. BE godkänd, med
önskemål om förhandsvy och PDF i ny flik (gjort, testas som BÄ). BB: skyddad natur svarade fortfarande
503, testas som BÖ. BJ:s fråga om att behålla underlaget när utsnittet ändras ligger i inkorgen (CC).

Klart vid testet 20 november (strukna, se CHANGELOG.md under 0.14.3): AK, AL, AS, AZ och AÅ
godkända. AJ, AR, AT, AU, AV, AW och AY ledde till ändringar, testas som BW–BZ. AZ: projektfilen
lästes inte när ett nytt utsnitt höll på att skapas; det går inte under Skapa, och beskedet syns
nu också på statusraden.

Klart vid testet 19 november (strukna, se CHANGELOG.md under 0.13.4): BA (synpunktsformuläret
efter de nya spärrarna) och BC (låset under Skapa) godkända.

Klart vid testet 18 november (strukna, se CHANGELOG.md under 0.13.0): AD, AG (utom
DXF:en, se AÅ) och AI godkända. AA, AE och AH är inte längre aktuella: på telefon finns
bara det enklare flödet (markera, skicka till datorn, beställ), inte 3D-vyn.

## Inarbetat ur inkorgen

### 23 december 2026 → 0.17.11

- Situationsplanen tillbaka, men som en delmängd av hela leveransen: när man justerar vägar och ritar volymer ska man också
  kunna måttsätta mot gräns, ange färdigt golv och placera entréer. Inget separat flöde. Ersätter besked 15 (22 december, dold).
  *Byggt, testas som KG och KH. Att justera vägar hör till vägbyggaren, som inte är byggd; måtten och planen är förberedda för den.*
- Hela texter för öppnandet. *Om-sidan och appen i 0.17.11; resten i `texter-oppnandet.md` i claude.ai-projektet.*
- Utred stabilare vägkällor. *Klart: Trafikverkets NVDB genom deras öppna API, se `utredning-vagkallor.md` i claude.ai-projektet.*

### 23 december 2026 → 0.17.10.1 (ägarens första prov av läget utan konto)

- **JW** delvis: 170 × 150 m i Vimmerby gick på 52 s, med höjddata, laserdata, byggnader, gränser, marktäcke och ortofoto
  genom proxyn (11 s) och vägarna 41 s. Systemkontot har alltså Laserdata skog och Marktäcke. Ett stort utsnitt är inte provat.
- Vägarna gav *Unexpected token '<'* (en felsida i XML från Overpass). Rättat, testas som KF.
- Kompletteringen beviljad (LM2026/195389): gränserna i hela utsnittet, testas som JX.

Det som lämnades i inkorgen och byggdes direkt, så som det lämnades. Testas under *Att testa*.

### 21 december 2026 → 0.17.10 (Lantmäteriets beslut LM2026/189237)

Lantmäteriet beviljade publik visning av Fastighetsindelning, Byggnad och Ortofoto med UpCloud i Stockholm som
lagring. Kraven ur de beviljade blanketterna står som JE–JV under *0.17.10* nedan. CF är besvarad och struken. BÅ
står kvar under *Avvaktar* med en ny not.

### 8 december 2026: ägarens prov av 0.17.8.1 och 0.17.9

Ordagrant: *FYI, great success, se bifogat. Var dock tvungen att ta bort githubmappen och lägga till den igen för att
den skulle hämta in det nya skriptet också (refresh funkade inte ensamt) men det hade kanske löst sig med en omstart
annars också.*

- **JB** godkänd och struken: marken, husen och träden stod rätt mot varandra på våningen på Z 0.
- **JC** delvis: första körningen gick bra. Resten står under *Bra att testa*.
- *Reload scripts* hämtade inte det nya skriptet: står nu under *Installera* i `archicad/README.md`.
- Den vita lådan vid vägen blev JD i inkorgen.

### 3 december 2026 → 0.17.7 (testet av 0.17.6)

IH godkänd och struken; IJ inte testad (flyttad till *Bra*). Ägaren bad om att köra 0.17.7 (biblioteket) med
rättelserna och publicera: *Jag har inte fått svar än men vi antar att vi antingen får ett positivt besked eller att vi
kan tweaka det tillräckligt för att inte anses använda Lantmäteriets datamängder.*

- **IC** i 2D snäpper man inte mot hörn eller mittpunkter vid "kopiera härifrån". I 3d funkar det bra, övriga punkter
  ok. Om man har låst "förflyttningsaxel" med shift borde den axeln byta färg, typ orange eller nått. *Fäster mot
  originalet, orange axel i båda vyerna (IQ).*
- **ID** Om man drar-flyttar pelarraden så syns ingen "befintlig/preview i streckat vart man flyttar" utan då bara
  flyttar man de svarta pelarna. Klickar man "flytta härifrån" på en punkt så kan man inte snappa på nån av de andra
  pelarnas punkter. *Det ursprungliga läget streckat och att fästa mot (IR).*
- **IE** dubbelklick när man ritar mur ska avsluta den öppen i den kontrollpunkten. Murarna har fortfarande trianglar i
  överkant (se bifogat). Välj alternativ att ha rak överkant på muren per segment (+höjd). *Dubbelklick, inga veck i
  konturen, Rak per sträcka (IS).*
- **IF** Själva verktyget genererar ett hårkors för att man ska trycka på en linje men man får ingen träff oavsett om man
  försöker trycka mot en tomtgräns, en befintlig genererad byggnad eller en annan skapad byggnad. Bör funka mot samma
  saker som i Rita i plan. *Husen vid takfoten, linjer utanför bilden och närmaste vägg eller gräns vid ett klick på
  huset eller marken (IT).*
- **IG** Fortfarande små små streck som saknas, se bifogat *(IU: gränsen mellan synligt och skymt söks upp).*
- **IH** ok *Struken.*
- **II** Ska höjdsiffrorna verkligen bryta linjen? De brukar ligga över linjen tror jag så att man inte får en trasig
  linje, se bifogat. De står också på ganska få ställen, typ bara ett ställe per höjdkurva så man måste leta länge efter
  dem. Hade inte skadat med siffror på fler ställen i sitplanen. *På linjen och var 60:e mm (IV).*
- **IJ** Orkar jag inte testa nu, vi får anta att det fungerar så länge.
- Flytta "licenstexter" osv från sitplanens nedre vänstra hörn till att vara en del av slipsen på högersidan. Slipsen
  kan täcka hela vägen upp till ritningsramen så att man får ett mer kvadratiskt utsnitt från kartan på vänstersidan.
  *(IV)*
- Lägg till bjälklagskontur vid FG-nivå. Gör "sockelhöjd" till en valbar parameter, nu verkar den bli en tolkning av
  vad som krävs för att den ska landa på marken kring hela byggnaden. Ibland vill man kanske kunna sätta 0,5 meter
  manuellt så att man kan kraga ut och sätta ett par pelare under. *(IW)*
- Det här med vit bakgrund bakom texter i sitplan/skriv ut till skala ser inte klokt ut när det ligger nått färgat
  bakom. Byt tillbaka till outline istället eller enligt HMK. *Tunn vit kontur runt tecknen (IV).*
- Open streetmaps vägar lämnar ju en hel del att önska. Undrar om vi kunde lägga in en funktion för att skapa ett
  edit-lager av vägarna så att man kan justera dem så att de ligger mer rätt efter ortofoto och tomtgränser. Men det
  kräver nog en egen separat utredning med mockup. *Önskemål IO.*
- Möjligt att dra och flytta kontextmeny/smartmeny (som vi kallar det i cad-apa) om den råkar hamna i vägen för det man
  arbetar med. *(IX)*

### 2 december 2026 → 0.17.6 (testet av 0.17.5.1)

HV godkänd och struken. Ägaren bad om att köra 0.17.6 (HMK) tillsammans med rättelserna och publicera.

- **HR** Generellt bra men vore bra om den streckade outlinen fick med takform osv också. Om man flyttar vyn så hänger
  punkterna med vyn istället för volymen. Lägg även till "kopiera härifrån" utöver flytta. Sen vill man kunna flytta
  numeriskt om man har börjat flytta mot en mittpunkt exempelvis men bara vill flytta 1 meter. Man ska kunna låsa
  flyttningsriktning med shift. Lägg till motsvarande funktionalitet (med mittpunkter, flytta längs med shift låst axel,
  kopiera härifrån osv) i 2D. *Så, i båda vyerna (IC).*
- **HS** Klickar man på den runda pelarens kant så tror den att man vill klicka på en kontrollpunkt (varje pelare har ju
  ett 30-tal) och den vill flytta från den. Klickar man inne i ytan vill den flytta från centerpunkten. De runda
  pelarna ska ha en fyrkantig kontrollpunktbox runt respektive pelare där mittpunkterna då ligger på cirkelns omkrets
  medan hörnen är utanför. "Flytta härifrån" ska utgå från den fyrkantiga pelarens hörn eller den runda pelarens
  kontroll man klickade på eller från den runda pelarens mitt. Man ska kunna snappa till andra pelares
  kontrollpunktbox och centerpunkter. Klickar man på en fyrkantig pelares sida dyker vanliga blocks kontextmeny upp
  (med förslag om entrépil etc), se bifogat. *Rutan med nio punkter, pelarens egen meny (ID).*
- **HT** Öppna/slut muren bör kanske utgå från den linje man klickar på istället för att utgå från hörnen (verkar inte
  heller spela nån roll vilken punkt man klickar på, den öppnar alltid på samma ställe ändå). Man kan ange en entré för
  muren och det behövs inte. Kontextmenyerna behöver bli lite mer kontextuella generellt. Klickar man i en ändpunkt på
  muren ska man kunna välja att fortsätta rita muren och inte bara sluta den. Markerar man muren ser man triangelytor
  på topp och botten av muren, de behöver inte synas. Dolda linjer kan också redovisas lite uttonade jämfört med
  synliga linjer. Se bifogat. *Öppna muren här, Fortsätt rita muren, ingen entré, inga trianglar, dolda linjer
  uttonade (IE, IF).*
- **HU** Vrid mot linje verkar inte funka alls i 3D men i 2D. Dolda linjer bör redovisas svagare än synliga vid
  markering enl HT. *Ett klick på en yta räcker, och ett besked när klicket missar (IF). Felet är inte återskapat:
  provet med A och kanterna i toppvyn fungerar.*
- **HV** ok nu *Struken.*
- **HW** i stort sett ok nu men saknas fortfarande pyttesmå linjer i konturerna *(IG).*
- **HX** Stör mig att "Ersätt" i 2D skapar en volym med exakt lantmäteriets konturer medan i 3D förenklingar/renare
  geometrier. Finns även "Ta in som befintlig" som gör i stort samma sak. Jag tänker att även 2D-läget ska skapa
  förenklade volymer. Annars ok *Samma kropp som i 3D; menyn har Ersätt i omgivningen och Ersätt som befintlig i
  projektet (IH).*

Övrigt:

- Ta bort "Staren 2" från "Projekt eller fastighet"-rutan. *Borta, också på Beställ-sidan.*
- Kunna ändra nockens riktning även i 3D (som sagt förut, det ska så långt det går vara samma funktionalitet i 2D- och
  3D-skiss). *Vrid nocken 90° och Vänd pulpettaket i båda vyerna (IM).*
- Det är lite oklart vad Orto-läget låser mot. Kan det vara av som standard och när man klickar på orto får man välja
  en linje som ortoläget ska förhålla sig till? *Så (IK).*
- Listan över byggnadskroppar blir lätt väldigt lång med pelarna. Pelare kan grupperas under "pelargrupp". Att se en
  lista över alla byggnadskroppar är kanske "extrainformation" som kan tas fram med en listikon eller liknande. *Så
  (IL).*
- Möjlighet att lägga till kontrollpunkter mitt på en mur och göra om ett segment till ett med radie. *Ny punkt här och
  Båge (IE).*
- En mur ger både en inner- och ytterhörnsiffra som hamnar i princip ovanpå varandra. Se bifogat. Behöver nog inte
  redovisa hörn alls för murar. *Murar har inga numrerade hörn.*
- Dubbelklickar man i 3D-fönstret så nollställs vyn, det ska inte hända. *Så (IN).*
- Kan man få vägnamnen på situationsplanen? *Ja, längs vägarna (II).*

### 2 december 2026 → 0.17.5.1 (testet av 0.17.5)

HP och HQ godkända och strukna. Ägaren bad om att köra det som inte hanns med i 0.17.5 som 0.17.5.1.

- **HH** Flytta och vrid behöver kunna snappa till hörn- och mittpunkter osv på egen och annans volym. Ofta brukar det
  befintliga läget fortfarande synas i program när man flyttar saker, så kan man snappa på olika punkter på det
  befintliga läget. *Hörn, mitten av sidorna och kroppens mitt på alla kroppar, och det ursprungliga läget streckat med
  sina punkter, vid Flytta härifrån, dra, Vrid och Mät (HR).*
- **HI** Pelare är för lik cylinder i funktion/inställningar. Den ska kunna vara rund och rektangulär. Man ska ställa in
  måtten i inställningspanelen och den ska ha centrum som ankarpunkt. En pelare behöver inte ha littera med "Byggnad
  X", FG eller kvm och ingen takform och inga mått till tomtgränser. Man ska kunna skapa en array med pelare genom att
  ange antal rader och kolumner och avstånd mellan dem. Man ska kunna visa/dölja enskilda pelare utan att ta sönder
  arrayn. *Så, med pelarraden i panelen och smartmenyn (HS).*
- **HJ** ok. Borde finnas alternativ att sluta murens form antingen genom menyval, genom att dra ändpunkterna mot
  varandra eller att klicka på startpunkten i slutet när man ritar muren i 2d eller 3d. *Alla tre (HT).*
- **HK** Ok, men lite svårt att se snappunkter osv. Markerade volymer bör få konturer i kontrastfärg (blå?) som syns
  genom mark, andra byggnader osv. Saknar vrid mot linje i 3D. *Blå kontur genom allt, punkterna att fästa mot (HR) och
  Vrid mot linje (A) i 3D-vyn (HU).*
- **HL** Har inte lyckats hitta någon sådan. De skevheter som syns ibland är att vissa hus och träd blir alldeles för
  höga (4-5 gånger typ) men inte att det finns ett fotavtryck men *(meningen slutar där)*. *Enstaka höga punkter i
  laserdatan tas bort ur ytmodellen (HV). Orsaken är inte återskapad med riktig data: troligast en fågel eller brus
  över ett litet hus, vars höjd blev spikens.*
- **HO** Fortfarande lite skevt men på ett annat sätt. Nu saknas det ett litet streck och siffran lägger sig delvis
  bakom linjer/färgmarkering, se bifogat. *Konturerna ritas efter ytorna och prövas bit för bit mot kropparna; numren
  ritas sist, på en synlig punkt (HW).*
- **HP** ok *Struken.*
- **HQ** ok *Struken.*

Övrigt:

- UIt är för spretigt i 2D/3D och visa/skiss. Det känns också som att 3D får en lite för nedtonad roll när den kallas
  för "förhandsvisning" och är halv osynlig nere på varje flik. Funderar på om vi ska göra de olika visningslägena till
  ett "piller"/toggle nere i mitten av vyn. Att man växlar mellan två jämbördiga 2D och 3D lägen respektive aktiverar
  eller avaktiverar skissläget för dem. Då räcker det med att skissläget är en på/av-knapp med typ en pennsymbol.
  *Önskemål HÖ.*
- Paneler ska ligga på samma ställe i båda vyerna. Nu ligger exempelvis ny kropp/inställningar i högerkolumn i 2D och
  som en fristående ruta nere till vänster i 3D. Jag tycker att varianten i 3D känns lite bättre. *Önskemål IA.*
- Vi har tidigare skapat en artefakt med ett liquid glass-tema. Jag börjar känna att det är dags att damma av det och ta
  ett fullständigt omtag om UIt. Då blir det två tema. "Glas" respektive "Ritning" och då i ljust och mörkt läge (som
  kan följa användarens system. *Önskemål IB.*
- För oregelbundna former behöver vi ha en vinkelvisare i hörnen. *Vinkeln i varje hörn på polygon, skiva, mur och
  sneda former i planvyn och 3D-vyn (HZ).*
- Man borde se vilka punkter man kan snappa mot för en volym när man är inne i ett verktyg. *Så (HR).*

### 1 december 2026 → 0.17.5 (testet av 0.17.4)

GÅ, GÖ, HA och HB godkända och strukna. Svaren kom efter att 0.17.5 hade börjat byggas och är inarbetade i den.

- GÄ: Fortfarande ett liiiiitet streck kvar som borde vara dolt. Se bifogat. I stort sett ok! *Bitar av linjen där
  kropparna möts som skyms av en kropp ritas inte (0.17.5). Testas som HO.*
- byt namn på mappen terrang i zipfilen till topo *Gjort (0.17.5).*
- Byggnader som är "ersatta befintliga" borde inte ligga med i skiss-ifc:n utan byggnader-ifc:n. *Gjort (0.17.5), HQ.*
- Kan man få topografin som ifc också? *Ja: `topo/*_terrang_*.ifc` och i den samlade IFC:n (0.17.5), HP.*

### 1 december 2026 → 0.17.4 (testet av 0.17.2 och 0.17.3)

- **GU** ok *Struken (DZ och EA klara).*
- **GV** Träden som ifc verkar hamna rätt i archicad. Går det att få samma modeller som de detaljerade 3D-modellerna i Höjdkurvor? De som är med i ifc:n nu är väl enkla. Träden importeras med diverse IFC-egenskaper och med enkel beskrivning i element ID, se bifogat. Hur jag ska få in Enscapeträd med CSV-filen vet jag inte. Tror kanske att det som står på den här tråden är det närmsta man kommer men då vill jag hellre ha ett eget Höjdkurvor-plugin som fixar allt åt en. Ber en separat session planera en sån plugin. https://community.graphisoft.com/t5/Archicad-Python-API/Objects-to-position-according-to-coordinate-list/td-p/669846 *3D-vyns modeller i IFC:n (GÅ). ED steg 2 blir ett eget Höjdkurvor-tillägg till Archicad, som planeras i en annan session.*
- **GW** Träden vore bra få som block så att de går att byta ut mot egna trädsymboler. *Blocken i sektionernas DXF (HC).*
- **GX** ok, det tog dock rätt lång tid att hitta höjden över mark i informationen. Man kanske kan skriva ut +höjden bredvid koordinaten i underrubriken. Koordinaterna går inte att klistra in i google maps rakt av, kan du byta til ett format som funkar? Har bifogat en bild på de former som google ger. *Decimalgrader med punkt och plushöjden i underrubriken (HD).*
- **GM** ok *Struken.*
- **GN** Nu ser det mycket bättre ut. Min enda kommentar är tt jag skille vilja att de svarta konturerna ritas även på bortsidan av volymerna och i skärningspunkterna mellan volymerna (blå markering i bifogad bild) *Bortre kanter lika kraftiga och linjerna där kropparna möts (GÄ).*
- **GO** I analyserna visas ersatta hus (med befintlig status) fortsatt som röda skissade volymer. Se bifogat. Tänker även på den gröna markerade konturen inom volymen. Om volymerna är olika höga så ska den högre volymen vara den som syns (som om det vore från luften), eller ingen kontur inom sammansatta volymer alls. *Befintliga som hus, skissen som ett skal utan inre linjer (GÖ).*
- **GP** ok *Struken.*
- **GQ** ok *Struken.*

Övrigt:

- behöver kunna flytta numeriskt även i 3D. Förslagsvis med en sån smartpalett som dyker upp när man klickar på ett hörn eller sida eller liknande som i 2D. Generellt ska funktionalitet och utseende vara gemensamt i 2D och 3D. *Till 0.17.5 (HF under 0.17.5).*
- Går inte skissa sfärer/cylindrar i 2D-planen. Att rita volymer/inställningar bör se se ut som panelen i 3D-fönstret med samma verktyg etc. *Till 0.17.5 (HG), ihop med planvyn för de nya kropparna.*
- Förtydliga på ritning att träden från laserdata är högst indikativa och att fel förekommer. *Situationsplanen, sektionerna och Skriv ut i skala (HE).*
- Man vill kunna göra två mått till olika tomtgränser från ett hörn. Se grön måttsättning i bifogad bild. Nu är "mått till tomtgräns" utgråat från det hörnet eftersom det redan finns en. *Mått till en annan tomtgräns härifrån (HE).*
- Det låg kvar lite träd och annat från gamla skisser i dxf:en så zoom extent zoomade inte in på vårt projekt utan så att båda rymdes i bilden. Kanske går att göra nån rimlighetsbedömning att den inte exporterar enstaka objekt som ligger utanför snittet osv? *Kroppar helt utanför utsnittet (mer än 10 m) och egna träd utanför det kommer inte med, med en varning (HB).*
- skissade byggnader finns i separat skissmapp som dxf men skissade volymer verkar helt saknas i IFC. Vore det kanske bäst att ha alla i samma fil ändå? *Skissen som IFC i skiss/ och en samlad IFC i roten med husen, skissen och träden (HA).*

### 1 december 2026 → 0.17.2 (testet av 0.17.1)

- **GB** ok *Struken.*
- **GC** generellt ok. Men sfär har inga konturer mot luften bara marken, se bifogat *Silhuetten räknas efter kamerans läge (GM).*
- **GD** Se bifogat. Fortfarande renderingsfel på sammanbyggda volymer. Taken är dock ok nu. Räknas varje facett som en egen fasad så att analysen hänger sig och därför redovisas inte sfärer i fasadsol? Har ringat in några fasader som vetter mot söder. Förstår inte varför inte alla är illoranga som nr 19 om det inte är för träden som syns i den andra bilden? Men jämför man diagrammen så ser träden ut att ha minimal påverkan. I de första översikterna borde inte träd räknas med alls? Döljer jag träden 3D-vyn och gör om analyserna får jag snarlika resultat för sidan utan träd så det kanske är nått annat som gör att de fasaderna blir mindre solutsatta ändå. *Den grå kilen: väggens triangel prövades mot den lägre kroppen vid sin mitt och föll bort helt; nu per bit. Sfären räknas inte för att metoden bara gäller lodräta väggar, inte för att den hänger sig (GS). Utan träd skuggade ändå växtligheten i laserdatan som inte är egna träd i listan; nu bara terrängen och husen, och slutsatserna på sida 1 säger vad som skuggar mest (GN).*
- **GE** Ersatt byggnad saknas helt i fasadsolanalyserna vilket är bra. Jag tycker också att ersatta byggnader ska redovisas som befintliga byggnader och inte som skissad volym (den röda outlinen) i planvyer. *Så (GO).*
- **GF** Ok, en cylinder ska dock redovisas utan hörnpunkter (som för sfären). Kanske ska måttsätta avståndet från mitten till två tomtgränser för radiella objekt? *Så (GP).*
- **GG** Vore bra om man kunde välja vilken av volymerna som blir hel och vilken som blir "reducerad" om man inte kan rita linjen själv. Litteran blir tokig för den med "volym 2"-rubriken (se bifogat) *Hel vid gränsen i panelen; texten efter hela byggnaden (GQ).*
- **GH** ok *Struken.*

Övrigt:

- Två länkade volymer får ett gemensamt littera som är omöjligt att flytta på och som ofta hamnar med fel vridning som det är. Försöker man markera det dyker de två delvolymernas litteran upp och även om man drar dem båda utanför volymerna så står det gemensamma kvar inne i med fel vridning, se två bifogade *Den gemensamma texten står kvar och går att dra (GQ).*
- En sfär redovisas nu med radie men även med 64 hörnpunkter. Ta bort hörnpunkter för sfär/cirklar/cylinder. *Så (GP).*
- Nu grupperas informationen i fasadsolanalysen lite konstigt om det är fler än 16 fasader. Då blir det först översiktssida med de 16 första fasaderna, sedan en översikt med träd på sida två och sen kommer resterande fasaderna på sida 3. Man kanske ska lägga trädöversikterna på första sidan under de vanliga översikterna och sen köra alla fasader på sida 2(+3 om de är många). Alternativt att man hittar nått annat diagram som förklarar analysen på ett bra sätt eller slutsatser eller liknande som man kan lägga istället för fasad-korten på första sidan. *Båda: trädöversikterna och slutsatserna på sida 1, korten från sida 2 (GN).*
- Öppnar man 3D-vyn igen efter att ha skissat så öppnas den i visningsvyn (vilket är ok) men den har fortfarande den blå ramen runt rutan (inte rutnätet dock) *Rättat (GR).*

### 30 november 2026 → 0.17.1 (testet av 0.17.0)

- **FT** Själva kontrollpunkterna i 3D är väldigt jittery. Se bifogat filmklipp. Försök få det att kännas lite mer stabilt. Kontrollpunkter i hörnen, pushpull-ytorna kan kanske se ut som pilar och de ska vara precis på mitten av ytan och inte sväva i intet osv. *Handtagen låg en bild efter kameran (matrisen uppdaterades först när scenen ritades). Pilar mitt på ytorna, bara på sidor mot kameran, och grepp i hörnen (GB).*
- **FU** Lägg till konturer på valmade tak osv. Det blir också olika tjocka linjer beroende på om de är på baksidan av en volym eller framsidan. Det ser lite ofärdigt ut. Se bifogad bild. *Konturerna ur meshen, och ytorna bakåt i djupet (GC).*
- **FV** ok *Struken.*
- **FW** Gårdar syns inte alls i sol på fasad. Takformer ritas inte ut. Sfär blir cylinderformad. Vi behöver inte redovisa varje yta med konturer för en krökt yta utan bara de yttre konturerna (mellan kropp och luft). Se bifogat *Bladet ritas ur meshen; gårdens fasader räknas (GD).*
- **FX** De ersatta volymerna kommer med i sol på fasaderna-studien även om de är satta som omgivning och inte skuggar/påverkar nybyggnaderna. De borde inte synas här. Se bifogat *Bara som omgivning (GE).*
- **FY** Det är bara pulpet och platt tak som kommer med i analyserna. Valmat, brutet och alla nya tak försvinner från sol på fasaden-analysen. Om man har en sfär och uppdaterar analysen så omvandlas den till en cylinder även i 3D. *Bladet ritade bara de tak som går att säga med de gamla fälten; nu meshen. Sfären gjordes om till en polygon av `Volym3D.franVolym` (GD).*
- **FZ** Fortfarande lite renderingsfel. Se bifogat. Träden finns med men är alldeles för enkelt redovisade. Kan man få respektive träds detaljerade modell och i rätt storlek men uttonat om de ligger framför byggnaden? *Så (GD).*
- **FÄ** ok. Det enda är att Från fasad, mm inte ryms i rutan och ger en radbrytning, se bifogat *Avstånd, mm, utan radbrytning (GL).*
- **FÖ** Var lite mer sträng med vilka mått som tas bort när de ligger för nära ramen. Det blir lite krock som det är nu. Ta då även bort tillhörande koordinatstreck från ramen. Förläng strecken så att de går under hela koordinattexten. Se bifogat *Så (GH).*
- Klickar man låsa volymer till varandra i 3D som är staplade på varandra så hoppar den övre volymen ner till fg-nivå på den markbaserade *Kroppen under räknades inte som underlag när de satt ihop (GJ).*
- Polygon saknas under kropp. Vi pratade om att det skulle vara samma som skärmtak men det blir kanske olyckligt. Man kanske ska ha skärmtak som ett alternativ när man ritat sin kropp. Så tar den bort väggarna och har kvar takformen. Pelare bör kanske vara en egen objektstyp tillsammans med mur eftersom de har en annan logik. *Skärmtak som tillval (GK). Polygonen, muren och pelaren står kvar under 0.17.x.*
- Rita ut markeringar för hur många våningsplan en volym har. *Linjer i 3D (GK).*
- Cirkulära byggnader måttsätts som polygoner. Även om de faktiskt är polygoner bör de måttsättas med radie, se bifogat. *Så (GF).*
- cad-apa står kvar vid importera skiss, se bifogat *Borta (GL).*
- Bifogat felmeddelande dyker upp om man försöker öppna 3D-vyn efter att ha stängt den med skissläget igång. Växlar man över till visa-läget, stänger och öppnar igen så kommer 3D-vyn igång. *Rättat (GL).*
- Rita i plan har inte alls lika många takformer som rita i 3D. De bör vara varandras speglingar. Rita i 3D har en massa fina symboler för de olika verktygen, det vore fint att ha i 2D-läget också. *Samma tak och ikoner, och valm i båda (GI).*
- Mått ska ha samma antal decimaler även om de är jämna. Meter med två decimaler för yttermått och meter med tre decimaler för plushöjder tror jag är standard (se bifogat). Om en byggnad/volym har olika fg-nivåer ska man kunna rita gränsen mellan de två (se bifogat) *Så; gränsen ritas av sig själv där kropparna möts (GF, GG).*

### 30 november 2026 → 0.17.0 (testet av 0.16.8)

- **FG** verkar ok *Struken.*
- **FH** verkar ok. Om man har ändrat format på en entrépil ska nästa entré man klickar ut ha samma format som den förra. Text på nordväst, norr- och nordostentréer ska vändas så att den alltid är läsbar. *Så (FÄ). Det avgör också frågan om upp och ned-text i FS.*
- **FI** ok, enda är att koordinatkrysset högst upp till vänster inte har koordinattext. Kan vi lägga texten bredvid/ovanför respektive koordinatstreck typ som i skärmklippet från NBK från nacka kommun. Men inte i rött och samma storlek som i vår. Vänd E-koordinattexten 180 grader så att den börjar uppe på ritningen. Man kanske kan dölja kryssen/strecken som är för nära ritningsramen så att man slipper text som överlappar kryssen och kryss som går ihop med strecken? *Så (FÖ): 4 mm från ramen.*
- **FJ** Ha solanalysen (fasader) som pdf som man kan öppna direkt från analysfliken. Skriv vilken byggnad som är vilken "Byggnad 1" osv i nyckelplanen. Det blir fortfarande ett renderingsfel i lversikten. Kan se antydan till det väen i den andra vyn. Se bifogat. Lägg till konturer på volymerna. Tabellen med Per kropp och väderstreck och Så läses bladet på sida två flyter ut i marginalen. Se bifogat. Man kanske kan få det här med träden redovisade lite mer separat med egna översiktsvyer där man också ser träd och annan omgivning (fast transparent) som ingått/påverkat analysen? *Allt (FZ). Taken ritas i bitar på högst 1,5 m med konturer; en del av det som såg ut som fel var takfall som vetter bort men syns snett uppifrån, och de syns tydligare med konturerna.*
- **FK**, **FL** ok. *Strukna.*
- Stänger man 3D-vyn efter att ha varit i skissa i plan så kommer man inte tillbaka till ritläget igen *Stäng och Esc går tillbaka till Rita i plan (GA).*
- Man kanske kan få välja vilken sida som är hög osv för ett pulpettak genom att klicka på den? *Högsidan här i smartmenyn (GA). I Skissa i 3D vrids kroppen i stället.*

### 30 november 2026 → 0.16.8 (testet av 0.16.7)

- **EÄ** ok första gången. Andra gången lyckades den dock inte hämta strandskydd alls (inte ens med reserv). Hur kommer det sig att den tjänsten är så instabil? Vägar osv kommer ju med och det är ju också OSM. Se bifogat. Tredje gången jag testade så funkade det igen. *Vattenfrågan är mycket tyngre än vägfrågan (en stor sjö som Vättern är en relation med hundratals vägar), och det är den som faller när Overpass är hårt belastad. Svaren från OpenStreetMap och myndigheternas tjänster sparas nu i webbläsaren i 30 dagar, så samma utsnitt behöver inte fråga igen (FG).*
- **EÖ** ok. *Struken.*
- **FA** Kunna välja art på trädet även i plan. i 3D-vyn står även egenskapade träd som "ur laserdatan" i egenskapspanelen. Kunna återställa träd till laserdatans version (placering, form, art) *Arten i planvyns smartmeny, Eget träd i 3D-vyn, och Ur laserdatan tar tillbaka ett flyttat träd (FK).*
- **FB** I den sammanfattade platsanalysen vore det bra att se båda volymbilderna (från sydväst/nordost). Annars ser det rätt ok ut förutom att kontrasten mellan bakgrunden och takytorna är alldeles för låg. Det blev också nån slags grafikbugg i "från sydväst"-bilden så att det ser ut som att tillbyggnaden skär in i taket på huvudbyggnaden, se bifogat. *Båda vyerna, mörkare tak, väggarna i remsor och inbyggda väggar och bortvända takytor ritas inte (FJ).*
- **FE** ok! Men bör vara möjligt att lägga till flera entreer. Namnet bör stå med samma vridning som pilen, parallellt med fasaden (så att toppen på pilen och toppen på texten har samma riktning). Vore bra om man kunde ändra form (höjd/bredd) och avstånd från fasad för respektive entrépil. *Flera entréer, namnet längs fasaden och längd, bredd och avstånd per pil (FH).*
- **FF** Koordinatkryssen döljs av "skyddad natur"-lagret och hamnar bakom både byggnader och vägar. De ska ligga överst på ritningen. Alla strecken längs ritningsramen utom 1 blev vita (se bifogat). Ta bort vit outline från koordinattexten. 20 meter är för tätt. Ha 50 meter som standard men med möjlighet att välja eget avstånd. *Överst, svarta streck, ingen kontur, 50 m eller eget avstånd (FI).*
- vore bra om det gick att avbryta en skapa underlag och platsanalys *Avbryt under Skapa (FM).*
- står kvar en referens till cad-apa under skapa-knappen när man ändrat i underlaget, se bifogat *Borttagen, också ur hjälptexterna.*
- Nu när jag skapade underlag/analyser igen (från analysfliken) med egna byggnader (en uppdatering egentligen) så fick jag vänta i 1,5 minut på strandskdydet. Strandskydd, vägar etc förändras ju inte om man inte flyttar utsnittet. Funktionen i alla flikar bör vara sådan att den bara uppdaterar om man inte har justerat utsnittet, inte bara på skiss-fliken. Fast nu tredje gången står det "uppdatera" på alla flikar och det gick mycket snabbare. Hade dock inte ändrat utsnitt eller liknande andra gången så det borde också varit "uppdatera" och inte skapa. *Hämtminnet fanns bara i fliken; efter en omladdning sa knappen Skapa och allt hämtades igen. Nu säger knappen Uppdatera när utsnittet är detsamma som det sparade resultatet, och vägar, vatten och skydd ligger sparade i webbläsaren (FG, FN).*
- I 3D-fönstret blir siffrorna som markerar fasaderna för sol på fasad jättestora när man zoomar ut. Det vore kanske bättre om storleken på dem skalade med zoomen så att de har konstant storlek jämfört med geometrin. Se bifogat *1,6 m i modellen (FP).*
- Jag planterade fyra bra skuggande träd framför söderfasaden men det gör ingen skillnad i fasadsolanalysen. Vore bra om det på något sätt gick att tillgodoräkna sig sådana smarta åtgärder i analysen. Kanske en version utan träd/vegetation/solskydd etc och en med sådana åtgärder. Det måste vara tydligt vilka antaganden som görs avseende exempelvis hur stor kronan är och på vilken höjd den sitter och hur tät den är. Det bör vara parametrar som man kan ställa in per träd så småningom. *Utan och med träd, med antagandena utskrivna (FJ). Parametrar per träd och solskydd: FQ och FR.*
- En dockad tillbyggnad bör följa med om man flyttar byggnaden den är dockad mot *(FL)*
- Generellt gillar jag inte den vita outlinen runt texten. Testa att ta bort den. Om det är nån text som har _grava_ kontrastproblem är det bättre att ha en vit ruta bakom hela texten istället. *Borttagen; vit ruta för höjdkurvornas siffror och texter över bakgrundskarta (FO). Kartan i appen har kvar sin kontur, eftersom den ligger över kartbilder.*
- Jag har laddat upp HMK - Kartografi 2025, en handbok från lantmäteriet om hur kartor ska se ut, till projektets kontext. Kolla gärna igenom den och ge förslag på om det är nått i vår redovisning som bör ändras för att stämma bättre med deras standard. *Förslag i `forslag-hmk-kartografi.md` i claude.ai-projektet (FS).*

### 30 november 2026 → 0.16.7 (testet av 0.16.6)

- **ES** Om man har marktäcke urkryssat så visar den strandskydd ute i vättern. Har man det ikryssat så får man bara på land. Man får både OSM och marktäckets strandlinje (det är nog ok). I mitten av ån så går det ytterligare en strandlinje-linje från OSM med ån:s namn (se bifogat) *Bitarna av en stor sjö fogas åt båda hållen (en bit som slutade där en annan började blev en egen strand, och ändarna förlängdes ut genom sjön); markmodellen avgör vilken sida som är vatten när den säger något tydligt (en sjö är plan), så att utsnittets mitt får ligga i sjön; en mittlinje (`waterway=river`) i en å med strandlinjer räknas inte. Testas som EÄ.*
- **ET**, **EU**, **EV**, **EW** ok. *Strukna.*
- **EX** Vore bra att kunna ta tag i en måttsättning och ändra avståndet från fasaden på den. *Hela måttlinjen går att dra, inte bara siffran (EÖ).*
- **EY** Nej, fortsatt på egna rader nära byggnaden. Men det gör inget om man kan flytta måttsättningen enligt EX, då kan man placera dem hur man vill (bra om man kan snappa måttsättningarna mot varandra så att man kan bygga en måttkedja med samma liv. *Ett mått som dras snäpper mot andra mått med samma riktning (EÖ).*
- **EZ** Vore bra att kunna flytta träd i "rita i plan". Träd ritade i plan syns inte i 3D-fönster. *Träden går att dra med Välj. Egna träd saknade markhöjd och ritades därför inte i 3D-vyn (och fick ingen höjd i filerna efter Skapa); nu tas den ur markmodellen (FA).*
- **EO**, **EG**, **DB**, **CÖ** ok. *Strukna.*
- **CG** Sol på fasader saknas i den sammanfattade platsanalysen. Vore fint med en liten sammanfattad fasadsolanalys på ett blad i den. Säkerställ att inbyggda väggar inte räknas med i "sol på fasaderna" och att dessa väggar inte får en färg i plan så att man fattar att de inte är med (se bifogat) *Ett blad i platsanalysen med 3D, nyckelplan och tabell. Punkter inne i en annan kropp räknades redan inte; i nyckelplanen får väggen bakom en annan kropp (nere vid golvet) nu ingen färg. Väggen ovanför en lägre kropp räknas, eftersom den får sol (FB).*
- Vore bra om den samlade platsanalysen kunde öppnas direkt från websidan istället för att behöva laddas ner i zipfilen, även de olika delarna. Man skulle kunna ha en knapp Öppna PDF eller liknande bredvid respektive innehåll på 03 Analys-fliken när man väl skapat sina analyser. *Öppna PDF under 03 Analys (FC).*
- Blir lite fult när skyddad natur-linjerna sluts till hela polygoner utanför utsnittet. Vore bättre att linjerna skars av rakt som för strandskyddet. Se bifogat. Man kanske kan lägga en transparent fill för skyddad natur istället som komplement till de streckade linjerna som blir kvar. *Gränsen slutar rakt där området är klippt, med en svag fyllning (FD).*
- vore bra om man kunde markera en entrépil och flytta den inom fasaden istället för att plutta ut en ny ersättning. Flytta gärna med tillfälliga måttsättningar till fasadens ändar som syns medan entrépilen är markerad. Man ska kunna skriva entréns namn så syns det i plan "Huvudentré", "Varumottag" eller liknande. *Pilen går att dra längs fasaden med tillfälliga mått, och entrén kan få ett namn (FE).*

### 28 november 2026 → 0.16.6 (svar på de äldre testpunkterna)

- **BG** Med marktäcke urkryssat fick man vänta på strandskyddet i 70 sekunder eller något för en sjö. Men nu står det att strandskyddet kommer från OpenStreetMap i kartan. Strandskydd syns fortfarande inne i en sjö. Vore bra om man såg OSMs strandlinje också tillsammans med strandskyddet. *Strandlinjen som avstånden räknas från visas på kartan, i planvyn och på situationsplanen. Varje vatten färgas för sig, så att två vatten som möts (en vik, en å) inte längre gör att vattnet räknas som land; öar i en sjö är land. Reservservern för OpenStreetMap frågas efter 12 s i stället för efter tre försök med 40 s tidsgräns. Testas som ES.*
- **BN** ok! Lägg till flytta-verktyg så att man kan klicka på en hörnpunkt (exempelvis) och flytta den punkten till en annan punkt. Lägg till rotera-verktyg där man också kan välja rotationspunkt, referenslinje och mållinje. Man ska kunna dra i texter inne/utanför byggnader och själv välja placering på dem med automatisk ledare. Man ska kunna välja vart ledaren pekar på om man inte vill att det är i mitten. Man ska kunna välja vilka hörn som en byggnad måttsäts till fastighetsgränd från (nu kan man bara dölja). Enkelklick på en punkt eller linje kan ta upp en smartpalett som i cad-apa (kolla gärna deras repo https://github.com/agrellarkitektur/cad-apa) med kontextbaserade verktyg (just flytta/rotera/måttsätt till fastighetsgräns osv). Man ska kunna låsa både form och placering på en byggnad, vid låst form så blir standardbeteendet att man flyttar den med samma storlek om man drar i en hörnpunkt. Med låst placering så går den inte ens flytta. *Flytta (M) och Rotera (O), smartmenyn vid ett klick, texter och ledare att dra, Mått till tomtgräns härifrån, Lås form och Lås placering. Testas som ET, EU, EV, EW och EX.*
- **BO** Ok! Men som BN, man måste kunna välja mer individuellt när det automatiska inte blir helt perfekt. *Egna gränsmått från valda hörn och egna yttermått på valda sidor, ur smartmenyn (EX).*
- **BP** Man ska markera träd och byggnader i "rita i plan" och ändra dem på samma sätt som i 3D-fönstret (dölja, ändra form/storlek, ersätta när den funktionen finns med sen). Det ska vara en 2D-representation av skissläget i 3D som vi har utrett separat med samma funktioner. *Träd (höjd, krona, dölj) och hus (dölj, ta in som befintlig) i smartmenyn, och Se dolda. Ersätt kommer med 0.17.0 (EZ).*
- **BQ** Se bifogad bild. Det funkar bra men mått sättningarna krockar rätt mycket. Man kan egentligen samla alla på en rad utanför byggnaden så blir det mer plats på ritningen vid byggnaden. Som du ser vill man kunna flytta "littera"-texter fritt om de råkar hamna i vägen. *Måtten på samma sida samlas i en kedja utanför byggnaden, och det som spänner över dem på raden utanför; texter utanför byggnaden håller sig borta från måtten; hörnens nummer går att dra (EY).*
- **BR** Återkommer med önskemål vid behov, stryk punkten så länge. *Struken.*
- **BT**, **BU** Ok. *Strukna.*
- **BV**, **AÄ** Stryk de här punkterna så länge så tar vi integration mot cad-apa när cad-apa är lite mer moget. Vi kan ta bort "fortsätt rita i cad-apa"-knappen ur gränssnittet så länge så att vi inte skickar folk vidare till en tjänst som inte ens är i beta. *Strukna, och CK med dem. Alla knappar som skickar till cad-apa är dolda (`visaCadApa` i `config.js`); importen av en sparad skiss finns kvar (EÅ).*
- Dela upp testsynpunkterna i två kategorier under varsin huvudrubrik: det som måste testas inför nästa version och det som är bra att testa vid tillfälle. Många av felen är quality of life och kan vänta. *Gjort: Måste testas före nästa version och Bra att testa vid tillfälle.*

### 28 november 2026 → 0.16.5 (inkorgen, utan att röra testet av 0.16.4)

- **DX** Strandskydd (till BG): nu får jag strandskydd även med marktäcke urkryssat, men det dyker upp på båda sidor om strandlinjen, även inne i sjön. Det blir olyckligt. *En stor sjö kommer från OpenStreetMap som strandbitar utan ytan, så avståndet räknades åt båda hållen. Nu räknas sidan med utsnittet som land, och vattnet får avståndet noll (ER).*
- **DU** Statusen under *Skapa*: en klocka som tickar eller liknande, så man ser att något händer. Väntar den på ett underlag för länge (till exempel OSM-vägarna, som hängde sig nyss) går den vidare och gör klart resten, och man kan försöka skapa det saknade igen. *Vägarnas fråga till Overpass hade ingen tidsgräns och kunde hänga hur länge som helst; nu 40 s per server, sedan reservservern, och därefter en varning medan resten blir klart. Under mätaren tickar en klocka med steget som pågår och hur länge det har väntat. Det saknade skapas med Uppdatera, utan att det andra hämtas igen (EO).*
- **DV** Knappen för att uppdatera: förtydliga att man bara uppdaterar befintligt utsnitt när man klickar igen. Tooltipen säger att redan hämtat underlag inte hämtas om, men andra gången går det mycket fortare, och det syns inte i knappen. *Knappen säger Uppdatera underlag andra gången för samma utsnitt, med en rad under om att det som redan är hämtat används igen (EP).*
- **DW** Kopiera sammanfattning och logg som text: en knapp som kopierar statusen och loggen, så att man kan klistra in den här som felsökning. *Kopiera status och logg under statusraden efter Skapa: status, sammanfattning, steg med tider och fel i sidan, utan inloggningen (EQ).*

### 27 november 2026 → 0.16.4 (testet av 0.16.1, 0.16.2 och de öppna punkterna från 0.14.4)

- **DT** ok! Formatet är kvar vid omladdning men inte platsen, man skickas ut till hela sverigekartan. Det kanske är som det ska. Gränssnittet i mobilen är dock väl trångt. Vi behöver fälla ihop huvudmenyn till en hamburgare uppe till höger. Man borde kunna minimera "formatväljaren". De valda formaten bör vara låsta om man inte väljer fritt så att man inte råkar ändra det vid zoomning. Trycker man hela kartan så försvinner hela vänsterpanelen och man kan inte komma tillbaka till den mobilanpassade panelen i början. *Hamburgare, ihopfälld formatväljare, låst format när hörnet dras och vid nypning, kartans läge sparat, knappen Mobilvyn på kartan och i menyn (EE).*
- **DD** ok. *Struken.*
- **DE** Funkar ok utom att skydd begränsas inte till utsnittet så vid vättern hämtade det ett jättestort område och då blev det segt. Hade den klippts efter utsnittet hade det nog varit ok. *Skyddade områden klipps till utsnittet med 50 m marginal (EF). Naturvårdsverkets tjänst lämnar ändå hela geometrin, så själva hämtningen blir inte mindre.*
- **DF** Ok, förutom att DXF exporteras som en fil med 0 kB filstorlek och så står det "invalid or incomplete DXF input -- drawing discarded" i autocad. Det vore också bra om man kunde flytta ritningsramen (eller vyn egentligen) i skissläget, inte alltid man vill göra en situationsplan av det som ligger i mitten av utsnittet. Visa även vad som döljs av namnrutan på ritningen i förhandsvisningen av ritningsramen. Även nya byggnader (inte bara tillbyggnader) ska vara skrafferade. *DXF:en rättad (stacken sprängdes av höjdkurvorna), ramen flyttbar och det som täcks visas grått, nya byggnader skrafferade (EG).*
- **DG** ok! Visa även vinkelrättsymboler där måtten ansluter till tomtgränser. Se bifogat. Man ska kunna dra i en måttsättning för att byta mot vilken tomtgräns den ansluter. Polygonformade byggnader får inget kryss/snedstreck eller liknande beroende på byggnadstyp. "Rivs"-byggnader ska få ett stort kryss över sig som är "linjerat mot norr" dvs, påverkas inte av själva byggnadens vridning. *Gjort så (EH).*
- **DH** En befintlig byggnad ska inte ha mått till tomtgräns eller yttermått (om det inte är på den sidan som en tillbyggnad ska byggas). En tillbyggnad ska "docka" mot en befintlig byggnads fasad. *Gjort så (EI).*
- **DI** Måtten hamnar lite väl långt från sina linjer i PDF:en. (Se bifogad jämförelse) Texterna inom byggnaden ser inte heller lika bra ut i pdf som på skiss-planen, de har liksom en annan storlek och radavstånd. Det är nog bättre om texter i skissplanen visas med "model units" så som de kommer plottas och inte lika stora oavsett zoomnivå. Som du ser försvinner också texten från en liten tillbyggnad. Då borde texten placeras utanför byggnaden med ett streck in mot mot fotavtrycket. Det är "Byggnad X" som borde vara i fetstil och FG samt area (ska läggas till i avtrycket) som ska visas med smalare/mindre text. *Vridna texter i PDF:en placeras nu rätt, planvyn ritar i ritningens storlek, texter utanför med ledare, namnet fett och FG och area mindre (EJ).*
- **DJ** Ser hyfsat ok ut. Kanske gruppera dem efter byggnad med beskrivning "Befintlig huvudbyggnad", "Tillbyggnad huvudbyggnad", "Ny komplementbyggnad" osv? *Gjort så, med befintliga byggnader i listan (EK).*
- **CB** "Visa dolda" kanska ska heta "se dolda" och så visas dolda träd och byggnader men utgråade och så får m an markera dem igen och välja "visa" för markeringen så att man inte unhidear allt med en knapp. *Gjort så (EL).*
- **CA** ok. *Struken.*
- **BÖ** förut kunde jag hålla över ett objekt för att få info om den "strandskydd, 100 meter, indikativ" osv. Men nu när jag använt fönstret rätt mycket så kommer det inte upp längre. F5 hjälper inte heller. Starta om fönstret hjälpte. Det står inget om OSM i skyddsmarkeringarna, bara "natura 2000" osv. *Trolig orsak: kurvornas och laserpunkternas canvas låg överst och tog musen. De ligger nu i ett lager som inte tar musen. Källan står i infon (EM). Inte återskapat i testmiljön.*
- **BÄ** ok! Men man bör kunna flytta utskriftsytan inom ens utsnitt. Vrid koordinatsifforna i pdf:en, centrera dem längs linjerna, markera linjerna med små streck längs ramen och gör kryssen lite tydligare (svart) *Gjort så (EN).*

### 25 november 2026 → 0.16.2

- **BS** Mobilen: välj utsnittets format (förhållandet mellan sidorna) själv, inte bara storleken; nu är proportionerna fasta. Mobilen behöver bara det grundläggande: markera ett område och skicka det till datorn eller beställa underlaget. Annat mobilstöd behöver vi inte lägga tid på. *Formatväljaren under ramen (1:1, 3:2, 2:3, 2:1, Fritt) och hörn att dra i (DT).*

### 24–25 november 2026 → 0.17.0 (prototypen Skissa i 3D)

Synpunkterna på prototyp 1–6 och besluten står i `docs/SKISSA-I-3D.md`, med prototypen i
`docs/prototyper/skissa-i-3d.html`. De byggs i 0.17.0 och testas då.

### 23 november 2026 → 0.16.1 (testet av situationsplanen och sol på fasaderna)

Situationsplanen:

- Rotera redan ritad byggnad med befintligt streck som referenslinje. *Verktyget Vrid mot (DL).*
- Kunna inaktivera måttsättningar. *Knappen Mått (DH).*
- Tillbyggnadsskrafferingen gör att det inte går att läsa texten ovanpå den. *Bakgrund bakom texten, skrafferingen klipps runt den (DI).*
- Möjlighet att flytta ut koordinater till en koordinatlista istället med nummer vid respektive hushörn. *DJ.*
- När man ritar vill man se samma vy som utanför ritläget med ortofoto, höjdkurvor, fastighetsgränser etc. *DE.*
- På den färdiga ritningen vill man se höjdkurvor, träd (möjlighet att dölja och lägga till enskilda – gäller även 3D), vägar, skydd (man ska kunna ställa in vad som ska synas). *DF och DN.*
- En byggnad ska inte skymma fastighetsgränser. *DG.*
- Man ska kunna lägga till ledare med fritext. *DM.*
- Huvudbyggnadkrysset ska inte gå hela vägen ut till hörnen utan ha ett visst indrag. Komplementbyggnader kan ha ett rakt streck i mitten mellan gavelspetsarna (som en nock) men med ett visst indrag. Ny byggvolym: skärmtak som redovisas med ett diagonalt streck (med indrag). *DK.*
- Klicka i kartan för att hämta fastighetsnummer. *Verktyget Fastighet i planvyn (DO); i 01 Plats finns Hämta från kartan sedan 0.13.1.*
- Man ska kunna rita takanslutningar (bild 23 november) utan att byggnaderna överlappar varandra. Förslagsvis att man först ritar avtrycket på mark (det som är utanför huset) men att man sen kan dra ut själva gavelspetsarna på en volym utan att det syns i plan. *Takanslutning med Anslut taket (DP).*

Sol på fasaderna:

- Försök göra att det ser lite mer "smart" ut med numrerade fasader, en 3D-översikt av byggnaden med projicerade diagram på etc. Bara tabeller och diagram ser lite tråkigt ut. Försök göra det mer visuellt och integrerat och fylligt. *Översiktssida och numrerade fasader (DQ).*

### 22 november 2026 → 0.16.0 (situationsplanen)

- En kommentar på den förra situationsplanen: satte man ihop två volymer i vinkel eller liknande för att skapa en sammansatt volym syntes de två volymerna överlappa varandra. Volymerna ska redovisas som en automatisk union, ett yttre skal. Först när man markerar dem ska det synas att man kan modifiera volymerna var för sig. *Byggt så: kroppar med samma status som går in i varandra eller ligger an är en byggnad i planvyn, på kartan, i PDF:en och DXF:en, med måtten runt skalet och BYA för unionen; den markerade byggnaden visar sina kroppar. 3D-vyn ritade redan konturerna som en union (0.10.0). Testas som CÖ–DA.*

### 22 november 2026 → 0.15.0 (planen i `overlamning-solanalys.md`)

- Sol på fasaderna på byggnadskropparna: klar himmel, fasadpunkter på cirka 1 m, skuggning från de andra kropparna, terräng, hus och träd, fjärran horisont. Period 21 mars–21 september (förval), april eller september; kontorstid kl. 8–17 (förval) eller hela dygnet. 3D-vyn färgad efter summa eller timtopp, PDF-blad med staplar, timme × dag, värsta dygnet och skuggningens uppdelning, lokal och samtidig topp hållna isär, topparna i platsen till cad-apa. *Byggt så; testas som CG–CK. Pagoda, STRÅNG och reflexer väntar (CW–CY).*

### 21 november 2026 → 0.14.4 (övriga synpunkter vid testet 20 november, utan nummer)

- Kravet *Rita minst en sektionslinje på kartan eller bocka ur Terrängsektioner* är jobbigt. Har man ritat en sektion exporteras den, annars inte, men allt annat exporteras. *Kryssrutan är borta.*
- Lassots streckade slinga ska slockna när musknappen släpps och växla till att visa de markerade träden. Markerade träd som en cirkel i marknivå, inte en cylinder (man tror lätt att det är för många träd). Shift-klick lägger till träd, och på ett markerat träd tar bort det. *Gjort så.*
- BE: *Skriv ut i skala* ska visa en förhandsvy av utsnittet om inte hela får plats i ritningsramen, och PDF:en ska öppnas i ett nytt fönster i stället för att måste laddas ner. *Ram på kartan och PDF i ny flik.*

### 20 november 2026 → 0.14.3 (svar på de äldre testpunkterna)

- **AJ/AV** Vägarnas mitt ligger rätt men bredden är vild. Jämn bredd mellan korsningar, raka vägar och mjuka radier; ortofotot som stöd för radierna i korsningarna. Låg kontrast mot ortofotot på kartan. Lagernamnen är bra. *En bredd per sträcka, korta sträckor som resten av gatan, 6 m radie i korsningarna (schablon, inte mätt i ortofotot), blå ytor.*
- **AR/AW** Hur används en jgw? Guide i roten. Ortofotot som textur på topon i Archicad: nytt material, ortofoto-jpg som textur, storlek som utsnittet, översida på meshen. Behövs alla jgw:er? *Två guider i zip:en, `_sweref.jgw` borttagen (den med bildens namn är SWEREF).*
- **AT** Dra i ramen slutade fungera efter några utsnitt i samma fönster. *Rättat.*
- **AU** Lassoytan stannar kvar och följer med när vyn flyttas. *Släcks när vyn rörs.*
- **AY** Lås markeringen och hämta inte om samma data; flerstegsraket med flikarna och en *Uppdatera analyser*-knapp. *Lås och hämtminne gjort; knappen byter text efter flik. Flikarna har inte fått egna knappar för Hämta och Skapa analys.*

### 19 november 2026 → 0.13.6

- **BJ** Platsdatan försvinner när man går till Instruktioner, Om eller Beställ och tillbaka; man måste skapa om. Den ska inte kännas ömtålig. *Resultatet och zip-filen sparas i webbläsaren efter Skapa och läses in när projektet öppnas igen.*
- **BM** Stöd-rutan: den långa e-postadressen går utanför rutan, och adressen står två gånger. Gemensamma kontaktuppgifter efter innehållet, Privatpersoner och Företag som rubriker ovanför text och bild (mer bredd, mindre luft). Swish-numret finns nu: QR-koden utan ramen, kvadratisk i rutan, med Swish-loggan i färg i mitten. *Gjort så. På mobilen är koden också en länk som öppnar Swish.*

### 19 november 2026 → 0.13.4

- **BD** Skyddad natur "svarade med ett fel i stället för data" (också 17 november) och Strandskydd 502. Stämmer frågan till Naturvårdsverket fortfarande? Strandskydd: försök igen vid 502. *Frågan stämde inte: tjänsten vill ha `outputFormat=GEOJSON` och rutan med nordvärdet först. Rättat, och nya försök vid 429, 502, 503 och 504.*
- **BE** Hämta från kartan kräver nytt Skapa för ett redan skapat underlag. Onödigt. *Det var namnbytet som kastade underlaget. Nu ligger det kvar.*
- **BF** Vid utsnitt på 1–2 km sida försvinner ibland hus och träd. Misstanke: taket på 6 miljoner laserpunkter. Läs och räkna ruta för ruta. *Misstanken stämmer med koden: över taket föll all laserdata bort. Laserdatan räknas nu in del för del, utan tak.*

## Önskemål

Grupperat efter den version där de är planerade.

### Besked 1 december 2026 (versionsplanen och frågorna utan test)

Ägaren svarade på ett frågebatteri 1 december. Besluten är inarbetade under respektive version nedan.

- Testa ikapp före nästa bygge; de gamla testpunkterna från 0.14.3–0.16.1 stryks utom CH och DC.
- Resten av Skissa i 3D blir **0.17.5**. Ordningen: mur och polygon, Vrid i tre klick, snäpp mot laserdatan, planvyn för
  de nya kropparna. Pelare/stolpe blir en egen objektstyp ihop med muren.
- HMK-förslagen (FS) blir en egen liten version, **0.17.6**, efter 0.17.5.
- Biblioteket för omgivningen (CÅ) kommer före 0.18.0, som **0.17.7**, men beror på svaret från Lantmäteriet (BÅ, CF).
- Sol på fasaderna, det som återstår (CW–CY, FQ, FR, GS): inte prioriterat, väntar.
- 0.18.0: Skapa delas linjärt i *Hämta underlag* (02) och *Skapa analys* (03), som CD beskriver; det är pedagogiskt.
- Nej till att föreslå fastigheten automatiskt när fältet är tomt (tillägget till AX): hellre tomt.
- *anteckning* får ett fält i panelen men visas inte i ritningshuvudet (0.17.6).
- Användarskapade modeller anges i utskrifter med en källrad: modellnamn, bidragsgivare och licens (med CÅ).
- DQ (vad som saknas på fasadsolbladet): inget besked. Jämförelse mellan förslag hör till 0.20.0; timtoppen i 3D väntar.
- Strukna: egna takfotslinjer (AB) och urtag (AF), eftersom skissandet i Höjdkurvor medvetet hålls enkelt; den som
  behöver mer detaljerade modeller importerar IFC (EB) eller ritar i cad-apa. Det ska stå i appen (0.17.5). Också
  strukna: OBJ/glTF (AC), rätta vägytor för hand, val av flygår för ortofotot, och de avvaktade solkarta, OBJ/GeoTIFF,
  IFC för terrängen och skissen (båda byggda ändå: skissen i 0.17.4, terrängen i 0.17.5 på ägarens fråga) och
  exempelprojekt. Schakt och fyll följer med geologin.
- Behålls utan version: AQ (xref). Avvaktar: AP (Lantmäteriet), ED steg 2 (ägarens test av GV).
- *21 december:* Lantmäteriets beslut om publik visning blev en egen version, **0.17.10** (PU-proxyn), före 0.18.0.
- Ja: ortofoto i platsanalysbladets kartor och IfcMapConversion i IFC-filerna (båda i 0.17.6), höjd för hus utan
  laserhöjd med Ersätt (0.17.5).

### Lämpligt att ta i respektive version (inkorgen 29 november 2026)

Förslag, ägaren kan flytta punkterna. Punkterna står med full text under sin version nedan.

| Version | Punkter | Varför där |
|---|---|---|
| 0.16.7 | DR | Litet. Kryssen finns redan i *Skriv ut i skala* och kan återanvändas; situationsplanen testas ändå nu. |
| 0.17.1 (ny, liten) | DZ, EA, ED steg 1, EC, DY | Träd och sektioner i exporterna, och soldiagram på höjd. Efter 0.17.0, så att sektionen ritar kropparna med den nya datamodellen (tak, gavlar) och träden har sina ändringar från planvyn och 3D. En takterrass är en skissad kropp. |
| 0.20.0 | EB | En inläst IFC-modell blir naturligt ett förslag att jämföra med de andra. Kräver ett IFC-bibliotek (web-ifc). |
| 0.22.0 → | DS | Samma inpassning som AM (bilagor, etapp 4): PDF:en har skala men måste passas in med punkter. |
| Inte bestämd | ED steg 2 | Automatiskt byte mot Enscape-proxies kräver ett skript eller insticksprogram per program. |
| Avvaktar | BÅ | Svar från Lantmäteriet (frågorna skickade 27 november). CF besvarad av beslutet 21 december (0.17.10). |

### 0.16.7 – rättelser efter testet av 0.16.6

Byggd 30 november: DR testas som FF.

### 0.17.3 – träd och sektioner i exporterna, soldiagram på höjd (före 1 december: 0.17.2, före 30 november: 0.17.1)

Byggd 1 december: DZ, EA, ED steg 1, EC och DY testades som GU–GZ. GU godkänd 1 december (DZ och EA klara); GV, GW
och GX ledde till ändringar i 0.17.4. ED steg 2 står kvar under *Version inte bestämd*.

- **DZ** Byta ut träd från ringar till andra symboler i exporterna direkt i Höjdkurvor-appen.
- **EA** Exportera träd som block i DXF i stället för cirklar, så att man kan byta ut dem mot egna block.
  *Ett block per trädsymbol med insättningspunkt i stammen, skalat efter kronan, och höjd och krona som
  attribut. Görs ihop med DZ.*
- **ED** Möjlighet att importera träd i Revit och ArchiCAD. Dels som plansymboler (cirkel eller trädsymbol som i DXF-symbolen), men också som 3D-objekt där varje objekt har en ankarpunkt i centrum vid mark och möjlighet att automatiskt byta ut 3D-objekten mot Enscape-proxies (eller andra proxies). Behövs importplugin för respektive program då? *Bedömning: inget insticksprogram för steg 1. Plansymbolerna kommer med EA (DXF-block går in i båda programmen). 3D: en IFC med ett objekt per träd, med ursprunget i stammen vid mark och höjd och krona som egenskaper, går att läsa in i både Revit och Archicad (IFC-exporten finns redan, `ifc.js`), och en CSV med punkterna följer med. Steg 2, att byta ut objekten mot Enscape-proxies automatiskt, kräver något i respektive program: ett Dynamo-skript i Revit som placerar en vald familj på punkterna i CSV:n, och i Archicad ett skript eller ett manuellt byte (Sök och välj, sedan favorit). Steg 2 är inte bestämt.*
- **EC** Uppdatera sektionsfunktionen så att den faktiskt ritar ut byggnader och träd i och framför snittet. Möjlighet att välja sektionens siktdjup grafiskt i planen? *I dag ritar sektionerna bara terrängen. Siktdjupet som en streckad linje parallellt med snittet i planvyn, att dra i.*
- **DY** Fler soldiagram för andra plushöjder än marknivå, så att man kan se hur det blir på en takterrass till exempel. Då kan man lägga till flera extra rader som skapar fler soldiagram i mappen, men bara marknivå syns i platsanalysen. *Horisonten räknas om från varje höjd ur ytmodellen och kropparna.*

### 0.17.5 – resten av Skissa i 3D (före 1 december: 0.17.x)

Byggt i 0.17.0 (testas som FT–FY och FÅ): Visa och Skissa, styrningen, paletten med basformer och tak, handtagen med
inskrivet mått, ändarna, gården, Stapla, Kopia, Spegla, Förena, Lås, Mät, urklipp, Ersätt, roll, BYA och BTA,
analyserna ur meshen. Kvar, i förslagens ordning:

- Mur (polylinje, toppen efter marken eller rak) och polygon med tjocklek och höjd över mark att rita i 3D, med parallellt och vinkelrätt snäpp. Geometrin finns i `js/kroppgeo.js`. Skärmtak är ett tillval på kroppen (byggt i 0.17.1). Pelare/stolpe blir en egen objektstyp ihop med muren (beslut 1 december).
- Vrid i tre klick (punkt, referens, mål; 45°-steg, Shift 15°). Vridhandtaget finns.
- Snäpp mot laserdatan (L) och Ersätt som startar ur ytmodellen och känner igen innergård (CM, CQ). Ersätt utgår i dag från fotavtrycket och takmodellen.
- Gavelspetsarna per hörn på innergården (trianglar i vyn) och nockände, var lutningen börjar och gering som handtag.
- Gården i situationsplanens skal (fasaderna räknas sedan 0.17.1).
- Planvyn och situationsplanen lär sig de nya kropparna (etapp 7): i dag går de inte att ändra i planen, och muren ritas som ett tunt fotavtryck.
- Hus utan laserhöjd (bara fotavtryck) får en höjd genom Ersätt: kroppen startar med en schablonhöjd som ändras för hand
  (beslut 1 december).
- En kort text i Skissa (och i instruktionerna) om att skissandet i Höjdkurvor medvetet hålls enkelt: byggnadernas
  utsida, få former. Mer detaljerade modeller importeras som IFC (EB, 0.20.0) eller ritas i cad-apa. Ersätter AB och AF.
- CT–CV: valet per projekt och per byggnad mellan standardhus och användarskapade, när biblioteket finns (0.17.7).

Byggt i 0.17.5 (testas som HH–HN): HF, HG, mur, polygon och skiva att rita i 3D och plan, pelare/stolpe som egen
objektstyp, Vrid i tre klick, höjd för hus utan laserhöjd med Ersätt och texten om att skissandet hålls enkelt.

Byggt i 0.17.5.1 (testas som HR–HÄ): snäpp mot laserdatan (takets höjder och kant för handtagen, L), Ersätt som känner
igen en rektangulär innergård, gavelspetsarna i gårdens hörn, gården i situationsplanens skal och i BYA, punkterna i
mur, skiva och polygon som handtag i planvyn, block med gård som rektangel i planvyn, fylld pelare. Kvar: handtagen för
nockände, var lutningen börjar och gering (de står i panelen under *Ändarna*), Ersätt som växer ut ur ytmodellen i
stället för att utgå från fotavtrycket, och CT–CV (med biblioteket).

- **HF** (testet 1 december) Flytta numeriskt också i 3D, med samma smartmeny som i planvyn när man klickar på ett hörn
  eller en sida. Generellt ska funktionerna och utseendet vara gemensamma i 2D och 3D.
- **HG** (testet 1 december) Sfärer och cylindrar går inte att skissa i planvyn. Att rita kroppar och deras
  inställningar i planvyn ska se ut som paletten i 3D-vyn, med samma verktyg. Hör ihop med planvyn för de nya
  kropparna.

### 0.17.6 – redovisning enligt HMK – Kartografi 2025 (FS) och små tillägg

Byggd i 0.17.6 (testas som II och IJ). **FS** stryks när punkterna nedan är byggda och testade. Beslut 1 december ur `forslag-hmk-kartografi.md` i claude.ai-projektet. Gäller situationsplanen, Skriv ut i skala,
platsanalysens kartor och DXF:erna, inte kartan i appen om inget annat står.

- Höjdkurvornas siffror med överdelen mot högre höjd (uppförslutet), i stället för att alltid gå att läsa.
- Linjebredder: höjdkurvor 0,18 mm och 0,35 mm för var femte meter, måttlinjer 0,18 mm, fastighetsgräns 0,25 mm (i dag
  0,35 mm).
- Kartdeklaration i upplysningen: laserdatans år, fastighetsindelningens datum och en rad om att gränserna i
  registerkartan kan avvika flera meter och att Lantmäteriets fotavtryck oftast är inmätta vid takkanten. Hänvisa till
  HMK – Kartografi 2025 (ägaren 1 december), till exempel *Redovisning i huvudsak enligt HMK – Kartografi 2025*.
- Strandskydd och vatten i HMK:s färger (linjen 0,5 mm i 165, 235, 255, ytan 228, 245, 255; strandlinjen 0,25 mm i 0,
  180, 255). Ägaren: svartvitt kanske som ett val.
- Transparens som ett val: täckande ljusa färger som HMK, eller genomskinligt som i dag, på platsanalysbladet och i
  Skriv ut i skala.
- Vägar på ritningarna: vägbana grå (200, 200, 200), gång- och cykelbana (225, 225, 225), kanterna svarta 0,18 mm.
  Kartan i appen behåller sina färger.
- Träd i HMK-grönt (55, 170, 0) 0,18 mm som förval, med möjlighet att ändra trädfärgen för hand.
- Teckenförklaringen: koordinatkrysset, strandlinjen och *Befintlig byggnad, takkant (Lantmäteriet)*.
- Fältet *anteckning* i projektpanelen (sparas i projektet, visas inte i ritningshuvudet).
- Ortofoto i platsanalysbladets kartor.
- IfcMapConversion i IFC-filerna, så att den lokala filen bär sin placering i SWEREF 99 och RH 2000.

### 0.17.7 – användarskapad omgivning, etapp 3: biblioteket (CÅ)

Byggd 3 december (testas som IP). Ägaren 3 december: vi antar att svaret från Lantmäteriet (BÅ, CF) blir positivt,
eller att det går att anpassa så att det inte räknas som att använda deras datamängder. CÅ och CT–CV stryks när IP är
testad. Inskicket är bara öppet med bibliotekets nyckel; öppet inskick med villkor är etapp 4 (CÄ).

### 0.17.0 – Skissa i 3D, med användarskapad omgivning etapp 1 (`docs/SKISSA-I-3D.md`)

Byggd 30 november; se *0.17.x* ovan för det som återstår.

Versionsplanen 24 november: omgivningen är en del av skissverktyget i 3D-fönstret (beslut 24
november), med formpaletten med ikoner från början, och CE. Hela planen, datamodellen och
algoritmerna står i `docs/SKISSA-I-3D.md`.

- Ersätt ett hus också i planvyn (BP, 28 november): samma verktyg som i 3D-vyn. Markera och dölja träd och hus i planvyn (CE) kom i 0.16.6.

Från utredningen 22 november 2026. Det viktigaste är att det känns intuitivt och inte omständligt att
modellera omgivningen och egna byggnader; det väger tyngre än funktionsbredd. Ingen server krävs i den
här etappen. Lantmäteriets fotavtryck används inte för att modellera omgivningen (beslut 22 november):
de syns bara som tonad referens, utan snäpp eller mätning, och kan döljas.

- **CL** Prototypa interaktionen först (som planvyns artifact) och testa på Stadshuset och ett vanligt flerbostadshus innan datamodellen låses.
- **CM** *Ersätt* på ett hus: klicka på huset, välj *Ersätt*. En enkel kropp läggs på platsen med höjden ur laserdatan, och huset tonas ned som referens. Målet: ett hus på någon minut, utan manual.
- **CN** Dra direkt i 3D: handtag för höjd, sidor och hörn, med måttet synligt medan man drar. Siffror kan skrivas in (samma inmatningsrad som i planvyn) men behövs inte.
- **CO** Stapla genom att klicka på en yta: ny kropp på ovansidan av en annan (torn, indragna våningar).
- **CP** Få, tydliga former i en palett med bilder i stället för en lång lista med parametrar.
- **CQ** Snäpp mot egna kroppar, ortogonalt och mot laserdatans ytmodell (takkanter och höjder), inte mot Lantmäteriets fotavtryck. Prova om ytmodellens kanter är för brusiga.
- **CR** Ångra och gör om överallt, kopiera och spegla (flyglar, tvillinghus). Samma verktyg för omgivningen och för egna byggnader.
- **CS** Markeringen `omgivning: true` på kroppen: räknas i analyserna och visas i 3D, men måttsätts inte, räknas inte i BYA och ritas i situationsplanen som befintligt hus (tunn linje).
- **CT** Val per projekt (*Omgivning: Standard / Användarskapade där de finns*) och per byggnad (*Standard (laserdata)*, bibliotekets modeller, *Egen ritad*); valet för byggnaden överstyr projektets. Diskret markering i 3D av hus som har alternativ.
- **CU** Valet sparas i projektfilen (`omgivning: { lage, val }`) med en kopia av den valda modellens geometri, så att projektet öppnas likadant även om modellen ändras; *Ny version finns* när det finns en nyare.
- **CV** Analyserna (skugga, sol på fasader, horisont, skyfall) och exporterna (DXF, mesh, skissfilen till cad-apa) följer valet.

Öppna frågor ur utredningen: standardhusen eller användarskapade som förval i nya projekt (förslag:
standardhusen), hur användarskapade modeller anges i utskrifter (förslag: en källrad med modellnamn,
bidragsgivare och licens).

### 0.17.10 – PU-proxyn: publik visning av fastighetsgränser, byggnader och ortofoto

Lantmäteriet beviljade 21 december (beslut **LM2026/189237**, fattat av Suzana Velevska Skarin, föredragande för
Fastighetsindelning Marie Eriksson) att Höjdkurvor visar Fastighetsindelning (ändamål 2 § 4 FRL), Byggnad och Ortofoto
(art. 6.1 f GDPR) för besökare utan eget konto, med organisationens systemkonto och UpCloud Oy i Stockholm (SE-STO1)
som lagring. Det som beviljades är **blanketterna som de skickades in**: allt i dem är åtaganden. Lantmäteriet kan
göra stickprov och återkalla beslutet. Beslutet och de stämplade blanketterna finns som PDF i claude.ai-projektet och
gäller om något här skiljer sig; planen är `plan-publik-visning.md` där.

**Regler tills listan är klar:**

- Inget PU-data (fastighetsgränser, byggnader, ortofoto) visas för besökare utan konto förrän alla punkter nedan är
  byggda, kontrollerade mot koden (fil och rad) och ägaren har testat.
- Inget PU-data får passera eller lagras på servern hos One.com (apps.danaid.cloud), inte heller i loggar eller
  säkerhetskopior. Bara PU-proxyn ligger hos UpCloud; resten av appen ligger kvar.
- Systemkontots lösenord och nycklar skrivs aldrig i något repo. De läggs som hemligheter på servern.
- Dagens väg med besökarens eget konto (webbläsaren hämtar direkt från dl1.lantmateriet.se) finns kvar oförändrad.
- Fastighetsgränser i hela utsnittet, högst 4 km² per hämtning (JM, beslut LM2026/195389, 23 december).
  Före beslutet gällde den valda fastigheten med 100 m runt om.

**Gemensamt för alla tre:**

- **JE** Hämtning på begäran: systemkontot hämtar först när en besökare begär ett utsnitt. Ingen förhämtning av
  områden.
- **JF** Lagring och behandling bara hos UpCloud i Stockholm. Inget PU-data hos One.com, inte i loggar eller
  säkerhetskopior.
- **JG** Gallring: cachen raderas automatiskt efter 30 dagar, av ett jobb på servern, och det ska gå att visa att det
  körs (logg eller status).
- **JH** Spärrar mot massnedladdning och automatiserad hämtning, på servern: gräns per IP och tidsenhet,
  Origin-kontroll och avvisning av uppenbara skript. Systemkontots inloggning lämnar aldrig servern (token till
  webbläsaren avfärdades 5 december).
- **JI** Märkning i varje fil med PU-data (DXF, PDF, terrängmodell, kartbilder i zip): produktnamn, © Lantmäteriet,
  att datat är bearbetat, CC BY 4.0, och att uppgifterna bara får användas för det egna ritarbetet (Fastighetsindelning:
  *för ritarbetet för den aktuella fastigheten*).
- **JJ** Samma upplysning visas för besökaren innan nedladdningen, inte bara i filen.
- **JK** Ingen samkörning med person-, kund- eller medlemsregister, ingen sökning på person, och inga uppgifter om
  ägare, inskrivningar eller taxering hämtas.
- **JL** Biblioteket sparar inga data från Lantmäteriet utöver en icke återskapbar kontrollsumma av fotavtrycket.
  Volymer ritas efter ögonmått, utan snäpp eller mätning mot Lantmäteriets geometri (står i Byggnad och Ortofoto, och
  stämmer med beslutet 22 november). Kontrollera att inget snäpp mot fotavtryck eller fastighetsgränser är aktivt när
  man ritar omgivning för biblioteket. *Obs: kontrollsumman sparas i dag i `bibliotek.php` hos One.com (K2 i
  granskningen 10 december); se JF.*

**Fastighetsindelning (2 § 4 FRL):**

- **JM** Urvalet är utsnittet som besökaren väljer, högst 4 km² per hämtning och kontrollerat på servern (LM2026/195389;
  ersätter den valda fastigheten med 100 m runt om). Märkningen: bara för det egna ritarbetet.
- **JN** Alla attribut tas bort utom fastighetsbeteckningen, på servern och innan något skickas till webbläsaren.
- **JO** Inga sammanställningar över flera fastigheter eller ägare.
- **JP** Spridning bara i kartan, 3D-vyn och nedladdade ritunderlag (DXF, situationsplan som PDF). Ingen annan
  utlämning, till exempel inget öppet API och ingen GeoJSON-export.

**Byggnad (art. 6.1 f GDPR):**

- **JQ** Bara fotavtryckets geometri. Ändamål, husnummer, adress och objektidentitet tas bort på servern. Kontrollera
  att ingenting (biblioteket, valen per hus i projektet) använder objektidentiteten.
- **JR** Högst 4 km² per hämtning, kontrollerat på servern.
- **JS** Spridning bara i kartan, 3D-vyn, DXF och terrängmodell.

**Ortofoto (art. 6.1 f GDPR):**

- **JT** Högst 4 km² per hämtning, kontrollerat på servern.
- **JU** Spridning bara i kartan, 3D-vyn, DXF och terrängmodell med ortofoto som textur.

**Före publicering:**

- **JV** Kontroll punkt för punkt: JE–JU mot koden (fil och rad), sedan ägarens prov med en besökare utan konto, och
  prov på massnedladdning och för stora utsnitt så att de verkligen stoppas. Först därefter visas PU-data utan konto.

**Ägarens del (inte kod):** beställa VPS:en hos UpCloud i SE-STO1 (minsta planen räcker för proxyn); godkänna DPA:n
och gärna begära UpClouds separata DPA, och spara den med beslutet och UpClouds svar 16 december; kontrollera att
systemkontot har behörighet till de tre produkterna och vilka tjänster (STAC eller nedladdning) som ska användas;
intresseavvägning (art. 6.1 f) för Byggnad och Ortofoto, registerförteckning (art. 30) för alla tre och en
integritetstext på hojdkurvor.se (Claude kan skriva dem); meddela Lantmäteriet innan uppgifter lagras hos en ny
leverantör om den byts.

**Öppna frågor:**

1. Fastighet + 100 m eller hela utsnittet (högst 4 km²) för fastighetsgränserna? Blanketten som beviljades säger
   fastighet + 100 m. Ägaren skickar 21 december en kompletteringsansökan (bara fältet Spridning/bearbetning) om hela
   utsnittet. Till dess gäller JM: besökaren utan konto måste välja en fastighet för att se gränser, och kartan visar
   gränser bara inom fastigheten + 100 m. **Besvarad 23 december:** beviljat (LM2026/195389), hela utsnittet gäller.
2. Flera fastigheter i samma projekt (t.ex. grannfastigheter vid en fastighetsreglering)? Blanketten säger *den valda
   fastigheten*, så nej tills vidare. **Inte längre aktuell** efter LM2026/195389.

**Ägarens besked 21 december (avstämning före bygget):**

1. **Kontrollsumman tas bort ur biblioteket** (K2 i granskningen 10 december), om matchningen på överlapp blir lika
   bra (`Bibliotek.matcha`). Rensa `hashar` ur modellerna i databasen. Då sparas inget ur Byggnad hos One.com.
2. **Snäpp och Ersätt är avstängda när man ritar för biblioteket**, men på för det man bara ritar i sitt eget projekt
   (JL).
3. **Syftet styr, inte varje filformat.** De beviljade ändamålen rymmer den användning appen har, med de begränsningar
   som står i JE–JV. PDF är okej (går inte att mäta exakt i). IFC räknas som modell, likvärdig med en 3D-DXF.
   Ortofotot följer med som bild (JPG med världsfil), också i Archicad-paketet; att drapera den över en modell kan
   användaren göra själv. Byggnadernas CSV följer inte med i läget utan konto (den är en lista med attributen, som
   ändå tas bort). Fastighet + 100 m (JM) och inga sammanställningar (JO, listan över fastigheter i info-filen) gäller
   oförändrat, eftersom de står uttryckligen i blanketten. *Tillägg samma dag:* listan över fastigheterna i utsnittet
   (med yta) tas bort ur info-filen i **alla** lägen, också med eget konto; den behövs inte. Fastighet + 100 m byggs
   som en inställning på servern, så att den kan slås av direkt om Lantmäteriet beviljar kompletteringen om hela
   utsnittet.
4. **Proxyns kod i det här repot** (`pu/`, Node, återanvänder `kommunfil.js`, `fastighet.js`, `byggnad.js` och
   `ortofoto.js`), serverns uppsättning och drift i agrellarkitektur/apps.
5. **Kommunfilerna cachas på UpCloud.** De kommer från Lantmäteriets nedladdningstjänst (dl1.lantmateriet.se, en zip
   per kommun och produkt, bakom inloggning) och är just PU-produkterna, så de får inte ligga hos One.com och kan inte
   hämtas av besökaren utan konto. Filen hämtas igen om Lantmäteriet har ändrat den och raderas 30 dagar efter
   hämtningen (JG). Ortofotot cachas inte; det läses med Range vid varje anrop. Cachen får ett tak (förslag 12 GB på
   en server med 20 GB disk); når den taket raderas de filer som användes längst tillbaka först. Bara den uppackade
   GeoPackagen sparas, inte zip-filen.
6. **Adressen blir `pu.hojdkurvor.se`.**
7. **På sikt tas den egna inloggningen mot Lantmäteriet bort**, så att allt fungerar fullt ut utan konto via
   proxyn. Ett eget Geotorget-konto skulle då bara behövas för att länka in särskilda betaldatamängder för
   proffsanvändare. Det byggs inte nu (ägaren har inga sådana att utveckla mot). Bygg proxyläget så att det kan bli
   det enda läget.

**Byggs i tre delar:** proxyn på UpCloud-servern (serversidan i agrellarkitektur/apps, klienten här), läget utan konto
i gränssnittet med upplysningen och märkningen, och kontrollen JV. Texterna (intresseavvägning, registerförteckning,
integritetstext) skrivs parallellt.

**Ägarens besked 21 december (under bygget):**

8. **Höjddata via proxyn.** Skapa kräver höjddata, så utan konto läses Markhöjdmodell (öppna data) genom proxyn
   (`/v1/hojd/`, Range, inget sparas). Laserdata, stompunkter och marktäcke kräver fortfarande eget konto.
9. **Byggnadernas objekttyp tas också bort** (bara fotavtrycket, som blanketten säger).
10. **Gränstyp och lägesosäkerhet behålls** för fastighetsgränserna: *vilken gränstyp det är och om den är osäker
    eller inte ingår nog i begreppet att vi redovisar gränser.* Mätmetoden och gränspunkternas attribut följer inte med.
11. **Allt som går ska finnas utan inloggning** (21 december, efter bygget): laserdata och marktäcke ska också gå
    genom proxyn (öppna data). Stompunkter avvecklas, eftersom Lantmäteriet slutar med dem som gratisprodukt nästa år.

**Ägarens besked 22 december (besked 2, JL):**

12. **Ersätt använder aldrig det riktiga fotavtrycket.** Den ger en ren geometri (rektangel med räta hörn och så vidare)
    efter ögonmått mot fotavtrycket, som användaren sedan kan ändra och skicka till biblioteket. Linjera och snäpp mot
    fastighetsgränser får finnas kvar också för biblioteket: ser man byggnaden för sig går det inte att räkna ut var
    gränsen ligger. *Byggt 22 december:* sidor och läge i halva meter, vinkeln i hela grader, i alla lägen och för båda
    valen i planvyn (*i omgivningen* och *som befintlig i projektet*); omgivningen fäster inte mot Lantmäteriets hus men mot
    gränserna. *Att bekräfta:* blanketterna säger *utan snäpp eller mätning mot Lantmäteriets geometri*, utan undantag
    för gränserna.

**Ägarens besked 22 december (förmiddag):**

13. **Omgivningen snäpper inte mot fastighetsgränserna** (ersätter den delen av punkt 12). Den som vill rita mot dem laddar ner
    filerna. Uppstår behovet får det ändras då. *Byggt 22 december.*
14. **L-hus blir två former** som överlappar varandra och ser ut som en byggnad (ett yttre skal) när ingen av dem är markerad.
    *Byggt 22 december.*
15. **Situationsplanen döljs** tills vidare: måtten till tomtgräns och utskriften. Fokus är underlaget av det befintliga, det
    gemensamma biblioteket med förbättrade befintliga byggnader, och att modellera nya byggnader till analyserna.
    Marknadsföringen ska rikta sig till arkitekter när den öppna tjänsten är stabil. Koden ligger kvar. *Byggt 22
    december.* **Att ta ställning till före öppnandet:** ansökan för Fastighetsindelning anger som syfte att besökaren ska
    placera en byggnad mot tomtgränsen, *måttsätta avståndet till gränsen och ta fram en situationsplan*. Se
    `docs/PU-KONTROLL.md`, *Syftet*.

**Läget 22 december:** laserdata och marktäcke går genom proxyn, stompunkterna är borta (besked 11), och besked 2 är
byggt enligt punkt 12–14. Märkningen (JI) läses i ett test i alla filer. Kvar: se `docs/PU-KONTROLL.md`.

**Läget 21 december (grenen `v0.17.10`):** proxyn (`pu/`) och läget utan konto (`js/pu.js`) är byggda och prövade,
servern har sin uppsättning i agrellarkitektur/apps (`drift/pu/`). Kraven mot koden, fil och rad, står i
`docs/PU-KONTROLL.md`. Kvar före ägarens prov: besked 2 (snäpp och Ersätt för biblioteket), PDF:erna och
3D-bilderna lästa i läget utan konto, och installationen på servern. Besked 1 (kontrollsumman bort) är byggt:
matchningen på överlapp ger samma träff i `bibliotek_0177_test.py`.

### 0.18.0 – arbetsgången och ikoner

Förslag 2 december: ägarens tankar om ett omtag av gränssnittet (HÖ, IA, IB) hör ihop med ikonerna (BL) och den nya
arbetsgången, och tas helst i samma version, eftersom alla ändrar panelerna och knapparna. Ägaren avgör.

- **HÖ** (testet 2 december) Visningslägena som ett piller/en växel nere i mitten av vyn: två jämbördiga lägen, 2D och
  3D, och skissläget som en på/av-knapp (pennsymbol) för båda. 3D ska inte heta *förhandsvisning* eller ligga halvt
  undanskymd på varje flik.
- **IA** (testet 2 december) Panelerna på samma ställe i båda vyerna. I dag ligger Ny kropp och inställningarna i en
  högerspalt i 2D och som en fristående ruta nere till vänster i 3D; varianten i 3D är bättre.
- **IB** (testet 2 december) Ett fullständigt omtag av gränssnittet med två teman, *Glas* (artefakten med liquid
  glass-tema som gjordes tidigare) och *Ritning*, båda i ljust och mörkt läge som kan följa systemet. Ersätter dagens
  tre teman (Blueprint, Ljust, Mörkt).

- **CD** Mer linjär arbetsgång med flikarna. 01 Plats: bara låsa platsen, inget Skapa där. 02 Underlag: välj underlag; skapar man bara underlaget får man höjdkurvorna och terrängsektionerna. 03 Analys: fyll i analyserna, de skapas, och först då kommer en samlad zip med allt. 04 Skiss: skissa vidare där, eller ta det till cad-apa. *Hänger ihop med AY och BZ (Lås området och hämtminnet finns; Skapa är fortfarande en knapp för allt).* Ägaren 1 december:
  en linjär uppdelning är pedagogisk, så Skapa delas i *Hämta underlag* och *Skapa analys*.
- **CC** (efter BJ) När utsnittet ändras försvinner underlaget. Förväntat, men kan det lösas på annat sätt? Det som redan är skapat fortsätter att synas, och *Skapa igen* fyller i tomrummen (skapar underlag för hela platsen igen). *Hämtminnet (0.14.3) töms i dag när området byts; det skulle behöva behålla rutorna som fortfarande täcker platsen.*
- **BK** Räkna om skissen utan att hämta allt igen: skuggor, sol, volymer och platsanalysbladet med data som redan är hämtad. *Före eller efter 0.14.0. 0.14.3: med hämtminnet hämtas inget igen för samma område (AY); själva beräkningarna görs fortfarande om.*
- **BL** Stöd-knappen blir ett hjärta när gränssnittet går över till ikoner.

### 0.19.0 och senare (versionsplanen 24 november)

- 0.19.0: bedömning med en regelbok för befintliga analyser (nivå, kort bedömning, åtgärder och
  källa per utfall; märks *indikation*). En AI-sammanfattning kan läggas ovanpå senare.
- 0.20.0: förslag och sparade vyer (projektfilen, etapp 3), med jämförelse också på bedömningen och på sol på
  fasaderna (ur DQ).
  - **EB** Importera volymmodeller i IFC i skissläget, för att kunna anpassa analyserna efter redan
    befintliga modeller. *Som ett eget förslag eller som omgivning; volymerna läses som slutna kroppar för
    analyserna. Kräver ett IFC-bibliotek (web-ifc, MPL-2.0) och ett prov med filer från Archicad och Revit.*
- 0.21.0: nya analyser, första omgången: dagsljus på fasaderna, lutning och tillgänglighet, klimat
  (snölast, referensvind, växtzon), utsikt.
- 0.22.0 →: geologi (etapp 0–4), bilagor (AM, AN) och resten; nya analyser omgång två (vind på
  platsen, översvämning och havsnivå m.m.). Datakällorna är inte kontrollerade.

### Sol på fasaderna, senare

Det som väntar enligt `overlamning-solanalys.md`. Inte prioriterat (ägaren 1 december).

- Timtoppen i 3D-vyn (ur DQ, 0.16.1). Inget besked.
- **CW** Utkragning per våning (pagoda): enkel version i Höjdkurvor, detaljerad i cad-apa. Ska planeras mer först.
- **CX** SMHI STRÅNG (timvärden för global, direkt och diffus strålning, 2,5 km rutnät) för summorna i kWh med verkligt väder. CORS och format är inte kontrollerade.
- **CY** Reflexer mellan byggnaderna (i dag bara reflex från marken).
- **GS** Sol på krökta och lutande ytor: sfären, kupolen och valvet (1 december, ur GD). I dag räknas bara lodräta
  väggar; sfären skuggar men har inga fasader. Kräver punkter med lutande normal, himlens andel och reflexen efter
  lutningen och den egna kroppens skugga ur meshen. *Ägaren 1 december: vore fint att ha. Ingen version än.*

### Projektfilen, etapp 3–6 (`plan-projektfil.md` i claude.ai-projektet)

Etapp 1 och 2 (webbläsarlagring och projektfil) kom i 0.13.0, se `docs/PROJEKTFIL.md`.
AO (punkt och radie sparas i projektet) är klar och struken. Kvar, i planens ordning:

1. **Förslag och sparade vyer** (etapp 3): volymerna i Basfall, Förslag A, B …, ett aktivt
   i taget; analyserna räknas för det aktiva. 3D-kamera, soltid och lager under ett namn.
   Samma förslags-id som i cad-apa. Helst före eller med solanalysen (0.14.0), som jämför
   basfall mot pagoda.
2. **Bilagor** (etapp 4): AM nedan, och anteckningar från platsbesök med foton (GPS).
3. **Egna punkter** (etapp 5): berg- och jorddjupspunkter enligt geologiplanen, i
   `inmatning.punkter`.
4. **Senare** (etapp 6): jämförelse när underlaget skapas igen (*1 ny byggnad sedan förra
   gången*), underlag i filen för visning utan nät (AP, villkoren först), inmätta punkter
   från nybyggnadskarta. Projektuppgifter (fastighet, uppdragsnummer, anteckning) finns i
   formatet men har inga fält i panelen än; de ska till utskriftens rubrikfält och
   platsanalysbladet.

- **AM** Möjlighet att lägga in eget bildunderlag som överlagring. Hör till projektfilens etapp 4 (bilagor): bilden i `bilagor/`, inpassad med två eller tre passpunkter.
- **DS** Baskarteutdrag: många kommuner erbjuder gratis baskarteutdrag som PDF. Det vore fint om man kunde ladda upp en sådan PDF i sitt projekt, klicka i hur till exempel en kantstenslinje, ett staket eller en stödmur ser ut (tjocklek och färg), och få det som ett DXF-lager med rätt skala och placering. *Bygger på AM (inpassningen). Om PDF:en har vektorer kan linjerna med vald tjocklek och färg plockas ut direkt (pdf.js); en skannad PDF ger bara en bild att rita efter (AN).*

### Version inte bestämd

- **IO** (3 december) Redigerbart lager för vägarna: OpenStreetMaps vägar ligger ofta fel. Skapa en egen kopia av
  vägarna i projektet och justera linjerna och bredderna efter ortofotot och tomtgränserna, så att vägytorna,
  vägnamnen och situationsplanen stämmer. *Kräver en egen utredning med mockup (ägaren). Hänger ihop med de beräknade
  vägytorna (0.12.0, 0.14.3) och den strukna punkten att rätta vägytor för hand (1 december).*
- **FQ** Sol på fasaderna: parametrar per träd (kronans underkant, form och täthet) i 3D-vyn och planvyn, i stället för antagandena per art (ägarens önskan 30 november, *så småningom*).
- **FR** Sol på fasaderna: solskydd och andra åtgärder (markiser, utkragningar, skärmtak framför fönster) i versionen med åtgärder, som träden i 0.16.8. Hänger ihop med pagodan (CW).
- **ED steg 2** (ägaren 1 december: hellre ett eget Höjdkurvor-tillägg till Archicad som fixar allt, planeras i en annan session) Byta trädobjekten mot Enscape-proxies (eller andra) automatiskt: ett Dynamo-skript i Revit som placerar en vald familj på punkterna i `_trad.csv`, och i Archicad ett skript eller Sök och välj. Steg 1 (IFC och CSV med art) är byggt i 0.17.3.

- **CZ** (det mesta kom med Skissa i 3D i 0.17.0; kontrollera torn) Användarskapad omgivning, etapp 2: fler byggformer (staplade kroppar, cylinder och månghörningar, kupol och klot, kon, pyramid och torn). Ska finnas innan biblioteket öppnas.
- **CÅ** (0.17.7) Användarskapad omgivning, etapp 3: biblioteket går att läsa (litet API på VPS:en, SQLite), ägaren lägger in de första landmärkena och valet i appen visar biblioteksmodeller. *Matchningen (beslut 27 november):* biblioteket sparar inget ur Lantmäteriets Byggnad, inte heller objektidentiteten. Modellen får en kontrollsumma av fotavtrycket på huset som pekades ut med *Ersätt* (hörnen i SWEREF 99 TM, avrundade, i fast ordning). Stämmer summan ersätts huset; annars matchning på överlapp (minst halva modellens och halva husets fotavtryck, flera hus under en modell går), och utan träff visas modellen ändå och markeras för översyn. Se `utredning-anvandarskapad-omgivning.md` i claude.ai-projektet.
- **CÄ** Användarskapad omgivning, etapp 4: öppet inskick utan konto (formulär, villkor under CC BY 4.0 med upplåtelse till Agrell Arkitektur AB, hantera-länk, rapportering och granskningsvy). Först efter juristgranskning av villkoren.

- **AN** Generera skissvolymer efter eget inskannat underlag. Bygger på överlagringen (AM): rita fotavtryck ovanpå bilden (halvautomatiskt, med snäpp mot linjer i bilden) snarare än att tolka planen helt automatiskt.
- **AP** (avvaktar Lantmäteriet, som BÅ) En html-fil i nedladdningsmappen som visar allt underlag som på webben, 2D och 3D, utan att kunna ändra utsnittet. Läser projektfilens `projekt.json` och filerna i zip:en. Kräver att visaren fungerar från en lokal fil (`file://`), där webbläsaren stoppar `fetch` – underlaget måste därför bäddas in eller läsas med en filväljare. Villkoren för Lantmäteriets data i en fil som sprids ska kontrolleras först.
- **AQ** Samlings-DXF med *inlänkade* filer (xref) och ortofotot som bild: 0.12.0 gör en samlad DXF med allt kopierat in. Länkar och bilder kräver DXF 2000 (handtag, OBJECTS, IMAGEDEF) och måste provas i Archicad först.

### Avvaktar

- **BÅ** Skicka med datan: kan zip-filen och projektfilen räcka för att någon annan ska kunna öppna platsen och snurra i 3D, utan egen inloggning hos Lantmäteriet? *Bedömning: går, eftersom Lantmäteriets öppna data får spridas med källangivelse (CC BY 4.0). Det sparade resultatet (0.13.6) är redan det som behövs; det skulle läggas i projektfilen som bilaga (etapp 4) eller läsas ur zip-filen. Hänger ihop med AP. Inte gjort.* *21 december: beslutet LM2026/189237 gäller visning och nedladdning för besökarens eget ritarbete (JE–JV), inte att filerna lämnas vidare till andra. För Markhöjdmodellen och de andra öppna datamängderna går det redan; för fastighetsgränser, byggnader och ortofoto behövs ett nytt besked från Lantmäteriet. Prövas efter 0.17.10.*

- **CK** (0.15.0) Platsen till cad-apa har fältet `fasadsol`; prova att *Rita i cad-apa* fungerar som förut. Avvaktar tills cad-apa är i beta och knapparna visas igen (28 november).
