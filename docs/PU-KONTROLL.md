# Kontrollen JV: kraven JE–JU mot koden (0.17.10)

Underlag för kontrollen punkt för punkt före publik visning (JV under *0.17.10* i `docs/SYNPUNKTER.md`).
Lantmäteriets beslut LM2026/189237 (21 december 2026), LM2026/195389 (23 december, fastighetsgränser i hela utsnittet) och de stämplade blanketterna gäller om något här
skiljer sig. Radnumren gäller 0.17.10 den 22 december 2026 och flyttar sig när koden ändras; sök
då på texten i kolumnen *Var*.

**Status:** *finns* = byggt och prövat i ett test; *delvis* = byggt men med en kvarvarande del eller en
begränsning som står i kolumnen; *saknas* = inte byggt.

## Två spärrar innan något visas

| Spärr | Var | Status |
|---|---|---|
| Proxyn är stängd: utan `PU_OPPEN=1` svarar den bara med provnyckeln (huvudet `X-PU-Prov`) | `pu/sparrar.js:39` (`huvuden`), `pu/installningar.js:32`; öppnas med `pu-drift oppna` | finns (`pu/test/pu.test.js`, *stängd*) |
| Appen använder läget utan konto bara med `puOppen: true` i `config.js` eller provnyckeln i webbläsaren (`?puprov=…`) | `js/pu.js` (`aktiv`), `config.js:45` | finns (`test/pu.test.js`, `test/pu_test.py` *utan provnyckel*) |

## Gemensamt

| Krav | Var | Status |
|---|---|---|
| **JE** Hämtning på begäran, ingen förhämtning | `pu/cache.js:112` (`kommunfil`): en kommunfil hämtas först när en förfrågan behöver den; inget schemalagt hämtar | finns (`pu.test.js`: inget hämtat förrän första förfrågan; en hämtning, sedan cachen) |
| **JF** Lagring och behandling bara hos UpCloud | Proxyn bara på `pu.hojdkurvor.se` (`.github/workflows/publicera-pu.yml`); `pu/` undantagen i `publicera-vps.yml`, `release.yml`, `releaser-i-efterhand.yml`; webbläsaren frågar proxyn direkt (`js/pu.js`); kontrollsumman ur biblioteket borta och gamla rensade (`bibliotek.php:86`, `js/bibliotek.js:75`) | delvis: One.com:s säkerhetskopior av biblioteket (30 dagar, `/var/backups/apps`) kan ha kvar gamla kontrollsummor till och med 30 dagar efter publiceringen |
| **JG** Gallring efter 30 dagar, av ett jobb, som går att visa | `pu/cache.js:172` (`gallra`), `:178` (30 dagar efter hämtningen), `:197` (taket 12 GB); `pu/gallra.js`; timern `hojdkurvor-pu-gallring` (03.30, `drift/pu/pu-drift.sh` i apps); resultatet i `/status`, `_gallring.json`, `_gallring.log` | finns (`pu.test.js`: 31 dagar raderas, taket, loggen, status) |
| **JH** Spärrar på servern: per IP och tid, Origin, skript; inloggningen lämnar aldrig servern | `pu/sparrar.js:39` (Origin, User-Agent, Sec-Fetch), `:56` (per minut, per dygn, yta per dygn), `:69` (höjddata och laserdata), `:78` (nya kommunfiler per dygn); nginx `limit_req` (`pu-drift.sh`); systemkontot bara i `/etc/hojdkurvor-pu/hemligt.env`, används i `pu/cache.js` och `pu/server.js:75` (`oppenRuta`); skickas bara till dl1.lantmateriet.se (`pu/server.js:147`) | finns (`pu.test.js`: fel ursprung, curl, python, headless, adressfältet, 429 per minut och yta, nya kommuner; loggen utan konto, koordinater och IP) |
| **JI** Märkning i varje fil med PU-data | Texten: `js/pu.js:185` (`markning`). Info-filen överst: `js/app.js:3261`. DXF (fastigheter, byggnader, sektioner, situationsplan, samlad): lagret KALLA, `js/dxf.js:52`. IFC (byggnader, samlad): projektets beskrivning, `js/ifc.js:145`. Ortofoto-JPG: kommentar i filen och `LAS_MIG_ortofoto.txt`, `js/app.js:2906`; Archicad-paketets JPG, `plats.json` (raden licens, på lagret HK Info) och `LAS_MIG.txt`. PDF: platsanalysbladet `js/app.js:3200`, utskrift i skala `:3876`, situationsplanen (upplysningarna; `skapaSitplan`), skuggstudien, sol på fasaderna, sektionerna, lutning och skyfall (`husMarkning`, `:2471`). 3D-bilderna (PNG): text i filen, `js/app.js:6548`, och i textfilen till *Bild för AI* | finns (`test/pu_test.py` skapar allt utan konto och läser märkningen i varje fil i zip-filen, situationsplanen, *Skriv ut i skala* och 3D-bilderna) |
| **JJ** Samma upplysning före nedladdningen | Raden ovanför *Ladda ner*: `js/app.js:3273` (`visaPuUpplysning`), `index.html` (`#pu-upplysning`); 3D-bilderna: frågan före sparandet | finns (`pu_test.py`, också frågan före 3D-bilderna; skärmbilderna `pu-resultat-*.png`) |
| **JK** Ingen samkörning, ingen sökning på person, inga ägaruppgifter | Proxyn har bara adresserna i `pu/server.js` (överst); inga register; bara fälten i `pu/urval.js` (`FAST_FALT`, `GRANS_FALT`) läses | finns (genomläsning; `pu.test.js` kontrollerar att inga andra fält finns i svaren) |
| **JL** Biblioteket: inga Lantmäteriet-data utöver (tidigare) kontrollsumman; ritat efter ögonmått, utan snäpp mot Lantmäteriets geometri | Kontrollsumman borta (ägarens besked 1): `js/bibliotek.js:75`, `bibliotek.php:86`. *Ersätt* ger alltid en ren form i halva meter och hela grader, aldrig fotavtrycket (besked 12): `js/kropp.js:435` (`ogonmatt`), `js/app.js:5529` (`kroppAvHus`). Kroppar med rollen Omgivning fäster bara mot andra kroppar, inte mot husen och fastighetsgränserna, och riktas inte mot dem (besked 13): `js/planvy.js:265`, `:642`, `js/vy3d.js:1032`. Dela stoppar kroppar med minst två av Lantmäteriets hörn, husens eller gränsernas: `js/kropp.js:574` (`foljerHus`), `js/app.js:5827` | finns (`kropp.test.js`, `test/ersatt_01710_test.py`) |

## Fastighetsindelning

| Krav | Var | Status |
|---|---|---|
| **JM** Hela utsnittet, högst 4 km² (LM2026/195389, 23 december; förut vald fastighet + 100 m) | `pu/urval.js` (`utsnitt`: ytan; `fastighetUrval`, `omrade`: klippt mot utsnittet); inställningen `PU_FASTIGHET_BUFFERT` (`pu/installningar.js`, standard 0; `pu-drift buffert`), över 0 ger den valda fastigheten med bufferten runt om | finns (`pu.test.js`: hela utsnittet, 413 över 4 km², och bufferten 100). `pu-drift buffert 0` är kört på servern (ägaren, 23 december) |
| **JN** Alla attribut bort utom beteckningen, på servern | `pu/urval.js:217` (ytor: beteckning, etikett ur beteckningen, kommun), `:226` (gränser: typ och lägesosäkerhet, ägarens besked 21 december), `:230` (punkter: bara läget) | finns (`pu.test.js`: nycklarna och förbjudna ord) |
| **JO** Inga sammanställningar | Proxyn skickar ingen lista; listan över fastigheter är borta ur info-filen i alla lägen (`js/app.js`, `skapaFastigheter`) | finns (`pu.test.js`, `pu_test.py`) |
| **JP** Spridning bara i karta, 3D, DXF, PDF | Proxyn svarar bara Höjdkurvor (JH); appen gör inga andra filer av gränserna utan konto | delvis: proxyns svar är JSON till appen; Origin och User-Agent går att förfalska, så spärren mot andra program är gränserna per IP |

## Byggnad

| Krav | Var | Status |
|---|---|---|
| **JQ** Bara fotavtrycket; objektidentiteten används inte | `pu/urval.js:239`, `:244` (bara `fotavtryck` och `hal`; objekttypen tas också bort, ägarens besked 21 december); husens nyckel räknas ur geometrin i webbläsaren (`js/pu.js:131`, `g:x:y`); ingen CSV utan konto (`js/app.js:2139`) | finns (`pu.test.js`, `pu_test.py`) |
| **JR** Högst 4 km² per hämtning, på servern | `pu/urval.js:49`, `:59` (ytan räknas i SWEREF 99 TM) | finns (`pu.test.js`: 413 över 4 km², också i lokal zon) |
| **JS** Spridning bara i karta, 3D, DXF, terrängmodell | Som JP; IFC räknas som modell (ägarens besked 3). Sedan laserdatan kommer genom proxyn får husen höjd också utan konto, så byggnadernas IFC skapas | delvis: som JP |

## Ortofoto

| Krav | Var | Status |
|---|---|---|
| **JT** Högst 4 km² per hämtning, på servern | `pu/urval.js:59`; bilden byggs på servern över utsnittet (`pu/server.js`, `/v1/ortofoto`) | finns (`pu.test.js`) |
| **JU** Spridning bara i karta, 3D, DXF, terrängmodell med ortofoto som textur | JPG med världsfil och textfil (ägarens besked 3) | delvis: som JP |

## Öppna data genom proxyn (inte PU)

- **Markhöjdmodell** och **Laserdata skog** läses utan konto med Range genom `/v1/hojd/<ruta>.tif` och
  `/v1/laser/<sökväg>.copc.laz` (ägarens besked 8 och 11), med egna gränser per IP (`pu/sparrar.js:69`, nginx `puhojd`
  och `pulaser`), utan cache. Bara rutornas adresser under `/hojd/data/` går igenom, högst 32 MB per förfrågan.
- **Marktäcke**: `/v1/marktacke` klipper ut utsnittet på servern (`pu/urval.js:251`), högst 4 km². Kommunfilen cachas
  och gallras som de andra (JG).
- Loggen skriver `/v1/hojd/` och `/v1/laser/` utan rutans namn, eftersom namnen är koordinater.

## Syftet

**Löst i 0.17.11 (23 december):** måttsättningen mot tomtgräns och situationsplanen är tillbaka i appen, så alla delar av det
angivna syftet finns. Resonemanget nedan är historik.

Ansökan för Fastighetsindelning (LM2026/156925, återgiven i beslutet) anger syftet: *besökaren ska kunna placera en
skissad byggnad i förhållande till tomtgränsen, måttsätta avståndet till gränsen och ta fram en situationsplan för bygglov i
de fall då nybyggnadskarta inte krävs*. Sedan 0.17.10 är måttsättningen och situationsplanen dolda (`visaSituationsplan`,
besked 15). Kvar av det angivna syftet är att placera byggnaden mot gränsen, och att gränserna följer med i ritunderlaget.

**Ägaren tar ställning före öppnandet** (`puOppen: true`), till exempel genom att fråga Lantmäteriet om ändamålet täcker visningen
utan de två funktionerna, eller genom att visa dem igen. För Byggnad och Ortofoto väger frågan lättare: de anger *en
situationsplan och platsanalyser (sol, skugga, skyfall)*, att orientera sig och att placera en byggnad mot befintliga hus, och
allt utom situationsplanen finns. Den som använder ett eget konto berörs inte.

**Tillägg 23 december:** kompletteringen LM2026/195389 är beviljad med skälet att situationsplanen och placeringen av en
byggnad kräver grannfastigheternas gränser, *och att skyfalls- och skuggstudier ofta sträcker sig över flera fastigheter*.
Analyserna är alltså nämnda, men ändamålet (2 § 4 FRL) är oförändrat. Ägaren tar fortfarande ställning.

## Kvar före ägarens prov

1. **Syftet** för fastighetsgränserna: löst i 0.17.11 (se ovan).
2. Texterna: integritetstexten och villkoren finns på Om-sidan (0.17.11). Intresseavvägning, registerförteckning och rutiner är
   skrivna i `texter-oppnandet.md` i claude.ai-projektet; ägaren läser, rättar och beslutar.
3. nginx på servern: ny version av `pu-drift` (gränsen `pulaser`) och `pu-drift uppdatera`.
4. Att systemkontot har Laserdata Nedladdning, skog, och Marktäcke Nedladdning, vektor. Saknas de svarar proxyn att
   Lantmäteriet nekade systemkontot, och resten av underlaget blir klart.
5. Ägarens prov med provnyckeln, och prov på massnedladdning och för stora utsnitt mot den riktiga servern.
6. **Invändningar (art. 21 GDPR):** byggt i 0.17.12. Spärrlistan ligger bara på servern (`/etc/hojdkurvor-pu/sparrlista.txt`,
   `pu/sparrlista.js`) och sköts med `pu-drift sparra`, `slapp` och `sparrlista`. Borta ur svaren: ytan, beteckningen och träffen
   vid punkten (`fastighetUrval`, `fastighetVid`), hus som till minst hälften ligger på fastigheten (`paSparrad`) och
   fastigheten i ortofotot (`maskera`), alla i `pu/urval.js`. Kvar: gränslinjerna och gränspunkterna (ägarens besked 31 december)
   och öppna data. Servern avgör kommunen själv ur `data/kommuner.json`. Prövat i `pu/test/pu.test.js` och `test/pu_test.py`.
   **Ägaren:** lägg in den nya `pu-drift` på servern och prova med en fastighet innan läget öppnas.
