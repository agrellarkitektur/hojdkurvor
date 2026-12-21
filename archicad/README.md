# Höjdkurvor för Archicad

Skriptet `Hojdkurvor_las_in_platsen.py` bygger platsen från Höjdkurvor i Archicad: marken som mesh
med ortofotot som yta, befintliga byggnader (med taken ur laserdatan), skissade kroppar,
fastighetsgränser med beteckningar och gränspunkter, träd, vatten och strandlinje, höjdkurvor och
stompunkter. Det ställer också in survey point, georeferering, nord och platsen för solen.

Skriptet körs med [Tapir](https://github.com/ENZYME-APD/tapir-archicad-automation) i Archicad 29 och
30 på Windows. Det använder bara Pythons standardbibliotek; Tapir kör det med uv, som hämtar Python
själv. Licens: AGPL-3.0-or-later, som resten av Höjdkurvor.

## Installera (en gång)

1. Installera Tapir med Tapir Installer.
2. I Archicad: *Tapir Palette* i Tapir-menyn. Öppna Script Manager, *Add scripts... > A GitHub
   repository...*: ägaren `agrellarkitektur`, repot `hojdkurvor`, mappen (`relativeLoc`) `archicad`.
3. *Reload scripts...*. Skriptet heter *Hojdkurvor_las_in_platsen (agrellarkitektur/hojdkurvor)* i
   listan.

När ett nytt skript har kommit till i repot (som *Hojdkurvor_byt_till_proxies* i 0.17.9) räckte inte
*Reload scripts...* vid provet 8 december: Tapir hämtade bara de skript det redan kände till. Ta då bort
repot i Script Manager och lägg till det igen (troligen räcker också att starta om Archicad).

## Läsa in en plats

1. I Höjdkurvor: kryssa i *Platsen för Archicad* under 02 Underlag, Terräng (och gärna Ortofoto,
   Byggnader, Fastighetsgränser och Träd), och skapa underlaget.
2. Packa upp zip-filen. Mappen `archicad/` har `plats.json`, `ortofoto_lokal.jpg` och `LAS_MIG.txt`.
3. Öppna helst ett nytt projekt. Kör skriptet och välj `plats.json` (eller zip-filen).
4. Rapporten visas i Tapirs rapportfönster och sparas som `hojdkurvor_archicad_rapport.txt` bredvid
   `plats.json`.

Kör skriptet igen med en ny plats: elementen med ett Höjdkurvor-id (`hojdkurvor.id`) på HK-lagren
byts ut, det som saknar id (ritat för hand) står kvar. Lagren `HK Proxies` och `HK Träd proxy` rörs
inte; de är till proxybytet (nedan).

## Byta träden mot proxies

Skriptet `Hojdkurvor_byt_till_proxies.py` byter de enkla träden mot proxies, till exempel Enscape-träd.

1. Visa lagret *HK Proxies* och lägg ett exemplar av varje proxy du vill använda där (från Enscapes
   Asset Library eller vilket objekt som helst). Dölj lagret igen.
2. Kör *Hojdkurvor_byt_till_proxies*. Rutan har en rad per proxy och en kolumn per trädsort (gran, tall,
   lövträd, björk). Kryssa i vilka proxies varje sort ska få; flera per sort fördelas slumpvis.
3. Proxyerna läggs på *HK Träd proxy*, på samma ställe och våning som de enkla träden, slumpvis vridna och
   skalade så att höjden i 3D blir trädets höjd. De enkla träden ligger kvar på *HK Träd*: dölj det lagret
   när du renderar.

Kör skriptet igen efter en ny inläsning eller för att ändra valet: proxyerna från förra gången (med ett
Höjdkurvor-id som börjar med `proxy:`) byts ut, egna objekt på *HK Träd proxy* står kvar. Valet sparas i
projektet (`hojdkurvor/proxykoppling`) och är förvalt nästa gång. Samma träd får samma proxy och vridning
varje gång, eftersom valet utgår från trädets läge. Rapporten sparas som `hojdkurvor_proxies_rapport.txt` i
Dokument.

## Lagren

| Lager | Innehåll |
|---|---|
| HK Mark | marken som mesh med ortofotot som yta |
| HK Höjdkurvor | kurvorna i plan och höjdtexter på hela meter |
| HK Byggnader | befintliga hus och omgivningen som morfer |
| HK Byggnader fotavtryck | hus utan höjd i laserdatan |
| HK Skiss | skissade kroppar som morfer |
| HK Fastighetsgränser, HK Fastighetsgränser osäkra | gränserna (osäkra: över 1 m) och gränspunkterna |
| HK Fastighetsbeteckningar | beteckningarna |
| HK Träd | enkla träd (`HK Trad`, gran, tall, lövträd, björk) med höjd och krona |
| HK Vatten, HK Strandlinje | vattenytorna på vattennivån + 2 cm och strandlinjen |
| HK Stompunkter | stompunkterna med namn och höjd |
| HK Info | källor och licenser |
| HK Proxies (dolt) | proxyerna att välja bland i proxybytet, ett exemplar av varje |
| HK Träd proxy | proxyerna som proxybytet lägger ut |

## Placeringen

- Projektets origo är utsnittets nedre vänstra hörn i de lokala axlarna (nollpunkt och vridning som
  DXF-filerna med `_lokal`). Utan vridning och med standardnollpunkten är koordinaterna desamma som i
  de lokala DXF-filerna. Höjden 0 är nollpunktens höjd (Z0 i RH 2000).
- **Hemvåningen** är våningen på Z 0. Finns ingen skapar skriptet *Nollplan* under den lägsta våningen,
  så att ingen annan våning flyttas. Ligger Z 0 mellan två våningar läser skriptet inte in något: lägg
  in en våning på 0 i Våningsinställningar och kör igen.
- Marken (meshen) har referensplanet på Z 0 och ingen kjol, så att kroppen slutar på Z 0. Går marken
  under Z 0 ligger referensplanet under den lägsta punkten.
- Survey point ligger i projektets origo med koordinaterna i SWEREF 99-zonen och höjden i RH 2000.
- Nord i Archicad är kartans nord (rutnätsnord). Archicad räknar survey point-koordinaterna med
  projektets nord, och med rutnätsnord blir de exakta (provat i Archicad 29.1). Solen hamnar då
  meridiankonvergensen fel, mindre än en grad i Sverige, några minuter i en solstudie.
- Platsen för solen: utsnittets mitt, UTC+1 utan sommartid.

Formatet är beskrivet i `docs/UTBYTE-CAD-APA.md` (*Platsen för Archicad*) och räknas i
`js/archicad.js`. Planen är `plan-archicad-tillagg.md` i claude.ai-projektet.

## Prov

`test/archicad_test.py` kör skriptet mot ett låtsas-Archicad och prövar varje anrop mot Tapir 2.2.0:s
schema. Första provet i Archicad 29 gav rättelsen i 0.17.8.1 (våningen på Z 0).
`test/archicad_proxy_test.py` gör samma sak med proxybytet (0.17.9).
