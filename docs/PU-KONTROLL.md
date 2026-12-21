# Kontrollen JV: kraven JE–JU mot koden (0.17.10)

Underlag för kontrollen punkt för punkt före publik visning (JV under *0.17.10* i `docs/SYNPUNKTER.md`).
Lantmäteriets beslut LM2026/189237 (21 december 2026) och de stämplade blanketterna gäller om något här
skiljer sig. Radnumren gäller grenen `v0.17.10` den 21 december 2026 och flyttar sig när koden ändras; sök
då på texten i kolumnen *Var*.

**Status:** *finns* = byggt och prövat i ett test; *delvis* = byggt men med en kvarvarande del eller en
begränsning som står i kolumnen; *saknas* = inte byggt.

## Två spärrar innan något visas

| Spärr | Var | Status |
|---|---|---|
| Proxyn är stängd: utan `PU_OPPEN=1` svarar den bara med provnyckeln (huvudet `X-PU-Prov`) | `pu/sparrar.js:40` (`huvuden`), `pu/installningar.js:32`; öppnas med `pu-drift oppna` | finns (`pu/test/pu.test.js`, *stängd*) |
| Appen använder läget utan konto bara med `puOppen: true` i `config.js` eller provnyckeln i webbläsaren (`?puprov=…`) | `js/pu.js` (`aktiv`), `config.js:38` | finns (`test/pu.test.js`, `test/pu_test.py` *utan provnyckel*) |

## Gemensamt

| Krav | Var | Status |
|---|---|---|
| **JE** Hämtning på begäran, ingen förhämtning | `pu/cache.js:110` (`kommunfil`): en kommunfil hämtas först när en förfrågan behöver den; inget schemalagt hämtar | finns (`pu.test.js`: inget hämtat förrän första förfrågan; en hämtning, sedan cachen) |
| **JF** Lagring och behandling bara hos UpCloud | Proxyn bara på `pu.hojdkurvor.se` (`.github/workflows/publicera-pu.yml`); `pu/` undantagen i `publicera-vps.yml`, `release.yml`, `releaser-i-efterhand.yml`; webbläsaren frågar proxyn direkt (`js/pu.js`); kontrollsumman ur biblioteket borta och gamla rensade (`bibliotek.php:84`, `js/bibliotek.js:75`) | delvis: One.com:s säkerhetskopior av biblioteket (30 dagar, `/var/backups/apps`) kan ha kvar gamla kontrollsummor till och med 30 dagar efter publiceringen |
| **JG** Gallring efter 30 dagar, av ett jobb, som går att visa | `pu/cache.js:170` (`gallra`), `:176` (30 dagar efter hämtningen), `:195` (taket 12 GB); `pu/gallra.js`; timern `hojdkurvor-pu-gallring` (03.30, `drift/pu/pu-drift.sh` i apps); resultatet i `/status`, `_gallring.json`, `_gallring.log` | finns (`pu.test.js`: 31 dagar raderas, taket, loggen, status) |
| **JH** Spärrar på servern: per IP och tid, Origin, skript; inloggningen lämnar aldrig servern | `pu/sparrar.js:40` (Origin, User-Agent, Sec-Fetch), `:57` (per minut, per dygn, yta per dygn), `:69` (höjddata), `:77` (nya kommunfiler per dygn); nginx `limit_req` (`pu-drift.sh`); systemkontot bara i `/etc/hojdkurvor-pu/hemligt.env`, används i `pu/cache.js` och `pu/server.js:78`; skickas bara till dl1.lantmateriet.se (`pu/server.js:133`) | finns (`pu.test.js`: fel ursprung, curl, python, headless, adressfältet, 429 per minut och yta, nya kommuner; loggen utan konto, koordinater och IP) |
| **JI** Märkning i varje fil med PU-data | Texten: `js/pu.js:173` (`markning`). Info-filen överst: `js/app.js:3300`. DXF (fastigheter, byggnader, samlad DXF): lagret KALLA, `js/dxf.js:51`. Ortofoto-JPG: kommentar i filen och `LAS_MIG_ortofoto.txt`, `js/app.js:2921`; Archicad-paketets JPG och `LAS_MIG.txt`. PDF: platsanalysbladet `js/app.js:3237`, utskrift i skala `:3913`, situationsplanen `:4309`, lutning/skyfall och sektionerna (källraden). 3D-bilderna (PNG): text i filen, `js/app.js:6530` | delvis: prövat för info-filen, DXF och JPG (`test/pu_test.py`); PDF:erna och 3D-bilderna är inte renderade och lästa i ett test |
| **JJ** Samma upplysning före nedladdningen | Raden ovanför *Ladda ner*: `js/app.js:3310` (`visaPuUpplysning`), `index.html` (`#pu-upplysning`); 3D-bilderna: frågan före sparandet | finns (`pu_test.py`, skärmbilderna `pu-resultat-*.png`) |
| **JK** Ingen samkörning, ingen sökning på person, inga ägaruppgifter | Proxyn har bara de fem adresserna i `pu/server.js` (överst); inga register; bara fälten i `pu/urval.js` (`FAST_FALT`, `GRANS_FALT`) läses | finns (genomläsning; `pu.test.js` kontrollerar att inga andra fält finns i svaren) |
| **JL** Biblioteket: inga Lantmäteriet-data utöver (tidigare) kontrollsumman; inget snäpp eller Ersätt när man ritar för biblioteket | Kontrollsumman borta (ägarens besked 1): `js/bibliotek.js:75`, `bibliotek.php:84`; delningen stoppar kroppar med Lantmäteriets hörn (sedan 0.17.7) | delvis: **snäpp och Ersätt är inte avstängda för biblioteket än (besked 2)** |

## Fastighetsindelning

| Krav | Var | Status |
|---|---|---|
| **JM** Vald fastighet + 100 m | `pu/urval.js:195` (`fastighetUrval`), `:101` (`omrade`: bufferten med runda hörn, snittad med utsnittet); inställningen `PU_FASTIGHET_BUFFERT` (`pu/installningar.js:49`, `pu-drift buffert`); punkten ur *Hämta från kartan* sparas i projektet (`js/app.js:877`, `plats.fastighetspunkt`), annars utsnittets mitt | finns (`pu.test.js`: allt inom 100,01 m, också i en lokal zon; bufferten 0 ger hela utsnittet) |
| **JN** Alla attribut bort utom beteckningen, på servern | `pu/urval.js:215` (ytor: beteckning, etikett ur beteckningen, kommun), `:224` (gränser: typ och lägesosäkerhet, ägarens besked 21 december), `:228` (punkter: bara läget) | finns (`pu.test.js`: nycklarna och förbjudna ord) |
| **JO** Inga sammanställningar | Proxyn skickar ingen lista; listan över fastigheter är borta ur info-filen i alla lägen (`js/app.js:2698`) | finns (`pu.test.js`, `pu_test.py`) |
| **JP** Spridning bara i karta, 3D, DXF, PDF | Proxyn svarar bara Höjdkurvor (JH); appen gör inga andra filer av gränserna utan konto | delvis: proxyns svar är JSON till appen; Origin och User-Agent går att förfalska, så spärren mot andra program är gränserna per IP |

## Byggnad

| Krav | Var | Status |
|---|---|---|
| **JQ** Bara fotavtrycket; objektidentiteten används inte | `pu/urval.js:237`, `:242` (bara `fotavtryck` och `hal`; objekttypen tas också bort, ägarens besked 21 december); husens nyckel räknas ur geometrin i webbläsaren (`js/pu.js:119`, `g:x:y`); ingen CSV utan konto (`js/app.js:2155`) | finns (`pu.test.js`, `pu_test.py`) |
| **JR** Högst 4 km² per hämtning, på servern | `pu/urval.js:47`, `:57` (ytan räknas i SWEREF 99 TM) | finns (`pu.test.js`: 413 över 4 km², också i lokal zon) |
| **JS** Spridning bara i karta, 3D, DXF, terrängmodell | Som JP; IFC för byggnader kräver höjd ur laserdatan och blir inte av utan konto | delvis: som JP |

## Ortofoto

| Krav | Var | Status |
|---|---|---|
| **JT** Högst 4 km² per hämtning, på servern | `pu/urval.js:57`; bilden byggs på servern över utsnittet (`pu/server.js`, `/v1/ortofoto`) | finns (`pu.test.js`) |
| **JU** Spridning bara i karta, 3D, DXF, terrängmodell med ortofoto som textur | JPG med världsfil och textfil (ägarens besked 3) | delvis: som JP |

## Höjddata (inte PU, men genom proxyn)

Markhöjdmodell är öppna data. Utan konto läses rutorna med Range genom `/v1/hojd/<ruta>.tif` (ägarens besked
21 december), med egna gränser (`pu/sparrar.js:69`, nginx `puhojd`), utan cache.

## Kvar före ägarens prov

1. **JL, besked 2:** snäpp mot fotavtryck och gränser och *Ersätt* avstängda när man ritar för biblioteket.
2. **JI:** rendera PDF:erna (platsanalysbladet, situationsplanen, lutning, sektionerna) och 3D-bilderna i
   läget utan konto och läs märkningen.
3. Proxyn på servern: `pu-drift installera`, `pu-drift hemligheter`, publicera, `pu-drift status`.
4. Ägarens prov med provnyckeln, och prov på massnedladdning och för stora utsnitt mot den riktiga servern.
