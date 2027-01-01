# Lägga till en kommun

Checklistan för att få in en ny kommun i Sopor. Att leta upp kommunens data, och att begära ut det som saknas, beskrivs mer utförligt i [guiden om att hitta kommunens data](hitta-kommunens-data.md).

Sopor använder bara **publika källor**. Tjänster som kräver inloggning, som Mina sidor, BankID eller kundportaler, får aldrig användas.

## Vilken väg?

```
Har kommunen en EDP-söktjänst med data?          npm run check:source -- <värd> "Storgatan 1"
├─ Ja ─────────────────────────────────────────► A. EDP: en rad i registret
└─ Nej
   Har kommunen en annan publik söktjänst per adress (utan inloggning)?
   ├─ Ja ──────────────────────────────────────► D. Ny källtyp (som Stockholm)
   └─ Nej
   Finns schemat publikt per område (trakt, tur, veckodag)?
   ├─ Nej ─────────────────────────────────────► Öppna ett ärende om ny kommun och berätta vad du hittat
   └─ Ja
      Finns kopplingen adress → område publikt?
      ├─ Ja ───────────────────────────────────► B. Statisk data
      └─ Nej ──────────────────────────────────► C. Begär ut kopplingen, sedan B
```

Svarar EDP-tjänsten men utan adresser för flera gator är den tom. Då gäller grenen *Nej*. Det är så i Avesta.

## A. EDP med data

EDP Future har en publik modul, SimpleWastePickup, som Sopor frågar direkt per adress. Ingen datafil behövs.

- [ ] Kör `npm run check:source -- <värd> "<en gata i kommunen>"`. Ange `--ort <Ort>` om sökvägen kan innehålla ortnamnet (`/Uppsala/FutureWeb`, `/FutureWebVarberg`), eller hela adressen om den har ett eget namn (`https://services.vafabmiljo.se/FutureWebVKFHus`). Skriptet skriver ut den baseUrl som fungerar.
- [ ] Titta på fraktionerna i utskriften. Blir en vanlig fraktion "okänd" (och därmed `karl`), lägg till ett mönster i `src/server/fractions-map.ts`, med ett test i `fractions-map.test.ts`. Delade kärl ("Papper/Plast") mappas del för del, och kärl som ska visas med källans egen text utan att vara en fraktion (trädgårdsavfall, batterier) läggs i `KNOWN_BINS`. Välj en kontrolladress som är en bostad, inte en återvinningsstation.
- [ ] Lägg till källan i `ALL_SOURCES` i `src/sources/index.ts`:
  - `id`: kort, gemener, bindestreck (`kretslopp-sydost`). Den används i URL:er och kalenderprenumerationer och får **aldrig** ändras.
  - `name` och `url`: bolaget eller kommunen som sköter hämtningen.
  - `kommuner`: alla kommuner källan täcker, med SCB:s fyrsiffriga kommunkod och namnet ("Varbergs kommun").
  - `grannkommuner`: bara om söktjänsten också har en del adresser i andra kommuner (se Kretslopp Sydost).
  - `config: { system: 'edp', baseUrl: '…' }` från skriptet.
- [ ] Lägg till en kontrolladress för källan i `PROBES` i `scripts/monitor-sources.ts`: en vanlig adress ur skriptets utskrift, med ett riktigt schema. Bevakningen av källorna söker på den varje vecka, och ett test fallerar om den saknas.
- [ ] Kör `npm run build:streets` och checka in de nya filerna i `data/osm/`. Utan dem hittar sökningen inte källan förrän man skrivit ett husnummer, och testet i `scripts/build-street-index.test.ts` fallerar.
- [ ] Kör `npm run lint && npm test && npm run build`, och sök på några adresser i `npm run dev`.
- [ ] Stod kommunen i [tabellen](hitta-kommunens-data.md#vad-vi-vet-om-kommunerna-hittills) i guiden, ta bort raden. Live-kommunerna visas på [Om-sidan](https://sopor.hardyson.se/om).

EDP ger nästa tömning och en frekvens. Sopor räknar fram kommande datum och märker dem *beräknat*: jämna och udda veckor i 12 månader, men tömningar utan paritet bara till årets slut (se [specen om vecka 53](../specs/2026-11-03-vecka-53.md)). Ger en ny kommun en frekvenstext som `edpRule` i `src/server/edp.ts` inte läser rätt, visas bara källans datum. Datum som infaller på röda dagar får en varning.

## B. Statisk data

Schemat och kopplingen adress → område läggs in som filer i repot. Formatet beskrivs [längre ner](#dataformatet).

- [ ] Lägg till källan i `ALL_SOURCES` i `src/sources/index.ts` som ovan, men med `config: { system: 'static' }`.
- [ ] Skapa `data/<id>/<år>/schedules.json` och `data/<id>/<år>/addresses.csv`. Skriv in flyttade tömningar vid helgdagar som de står i kommunens schema.
- [ ] Finns ingen koppling adress → område, och är begäran inte besvarad, kan källan i stället välja område (se [Områdesval](#områdesval-utan-adresser)). Då skapas `omraden.json` i stället för `addresses.csv`.
- [ ] Kör `npm run build:streets` och checka in de nya filerna i `data/osm/`.
- [ ] Kör `npm run lint && npm test && npm run build`. Build-skriptet stoppar vid okända fraktioner, ogiltiga datum, dubbletter av id och adresser som pekar på ett schema som saknas.
- [ ] Prova några adresser i `npm run dev`.
- [ ] Ta bort kommunens rad ur tabellen i guiden, som för A.

Varje år behöver schemat förnyas, se [Uppdatera årets schema](#uppdatera-årets-schema).

## C. Begär ut kopplingen

Listan över vilka adresser som hör till vilket område är oftast en allmän handling. Skicka en begäran till kommunens eller avfallsbolagets registrator, med exempeltexten i [guiden](hitta-kommunens-data.md#steg-4-begär-kopplingen-från-kommunen). Matcha aldrig adresser mot områden på egen hand utifrån ortnamn eller kartor. En gissning som blir fel får folk att missa sin tömning.

Skriv in kommunen i tabellen i guiden med läget "Begärd som allmän handling", så att ingen annan gör samma sak. När tabellen har kommit fortsätter du med B.

## D. Ny källtyp

Stockholm Vatten och Avfall (`src/server/svoa.ts`, spec `docs/specs/2026-11-02-stockholm.md`) och VA Syd (`src/server/vasyd.ts`, spec `docs/specs/2026-11-03-malmo-vasyd.md`) är mönstret för en källa med en egen söktjänst. Liknar svaren EDP:s (byggnad med id, nästa tömning), som VA Syd:s, kan klienten ge `EdpBuilding` och återanvända `edpAddressId`, `withDetails` och ortindexet.

NSR (`src/server/nsr.ts`, spec `docs/specs/2026-11-03-nsr.md`) är exemplet på en källa med en ICS-fil per adress: riktiga datum för hela året, inga beräknade. Kontrollera att källans id är unikt. NSR:s är det inte, så där pekar gata, ort och id ut adressen tillsammans.

SRV återvinning (`src/server/srv.ts`, spec `docs/specs/2026-11-03-srv.md`) är exemplet på en källa vars sökning bara ger ett svar. Förslagen (`getSuggestions`) ger listan, och kundnumret slår upp schemat. Skriver källan postorten, och postorten saknas bland OpenStreetMaps orter eller finns i flera av källans kommuner, lägg den i källans `postorter` (ort → kommunkod).

Appbolaget (`src/server/appbolaget.ts`, spec `docs/specs/2026-11-03-appbolaget.md`) är en plattform med flera kunder, som EDP. En ny kund blir en rad i registret med `{ system: 'appbolaget', unit: '<uuid>' }`. Kundens `Unit` står på kundens egen sajt: sök efter `appbolaget` eller `Unit:` i sajtens JavaScript, eller efter `unit=` i en länk till en PDF med tömningsschemat.

Uddevalla Energi (`src/server/uddevalla.ts`, spec `docs/specs/2026-11-04-uddevalla.md`) är exemplet på en källa som bara har nästa tömning, utan frekvens. Kontrollera i ett stickprov att datumen verkligen ligger framåt. Rambo har samma tjänst men togs inte med, eftersom många datum redan hade passerat.

Avfall & Återvinning Skaraborg (`src/server/skaraborg.ts`, spec `docs/specs/2026-12-24-skaraborg.md`) är exemplet på en källa vars id är nytt i varje svar, och där flera hämtställen på en adress slås ihop. Den använder en token ur källans egen sida, vilket är ett enskilt undantag från regeln om apptoken och inget mönster för nya källor.

Roslagsvatten (`src/server/roslagsvatten.ts`, spec `docs/specs/2026-11-04-roslagsvatten.md`) är exemplet på en källa vars svar är HTML i JSON, med kommunen i varje anrop och därför en källa per kommun. Frekvenstexten går genom `edpRule`, men bara för kärl som har ett datum hos källan. Kontrollera vad ett tomt datum betyder: på Ekerö är det fyrfackskärl som inte har börjat tömmas.

Borlänge Energi (`src/server/borlange.ts`, spec `docs/specs/2026-11-04-borlange.md`) är exemplet på en källa vars datum saknar årtal, och vars schema kräver adresstexten exakt. Årtalet går att läsa ut ur veckodagen, eftersom samma dag aldrig har samma veckodag tre år i rad. Kontrollera vad fel text ger: här blir det en tom lista, inte ett fel, så texten måste komma oförändrad från sökningen.

MSVA (`src/server/msva.ts`, spec `docs/specs/2026-11-06-sundsvall-sodertalje.md`) är exemplet på en källa utan id, där postnummer och husnummer pekar ut adressen. Då spelar det ingen roll att id:t tappar skiljetecken i gatunamnet. Kontrollera vilka fastigheter källan har: här är det bara småhus.

Telge (`src/server/telge.ts`, samma spec) är exemplet på en källa där skiljetecken ger 500 eller 404, så sökningen tvättar texten. Kontrollera också att källan verkligen täcker kommunerna den verkar täcka: Telge har inga adresser i Nykvarn, och det syns först när man provar kommunens egna gator.

Vakin (`src/server/vakin.ts`, spec `docs/specs/2026-11-06-umea-vakin.md`) är exemplet på en källa med flera kommuner där OpenStreetMap har samma ort i flera av dem. Peka ut sådana orter i `postorter`. Appen `se.soleil.garbageTruckFetcher` finns i flera versioner, så jämför anropen med Borlänge och Vakin innan en ny kund läggs till.

Hedemora Energi (`src/server/hedemora.ts`, spec `docs/specs/2026-12-31-hedemora.md`) är exemplet på en källa vars svar innehåller personuppgifter, så bara de fält som behövs läses. Kontrollera också vad ett okänt id ger: här blir det ett tomt schema, inte ett fel, så adressen måste hittas i sökningen först.

- [ ] En klient i `src/server/<system>.ts` med sökning, schema och adress-id, testad mot sparade svar i `src/server/__fixtures__/`. Okänd form på svaret kastar `SourceError`, aldrig en tom lista.
- [ ] En ny variant i `SourceConfig` och en gren i `searchLiveSource` (`src/server/handlers.ts`) och `lookupAddress` (`src/server/lookup.ts`). Ett id som inte längre ger träff ska ge 502, inte 404, så att kalenderprenumerationer inte töms.
- [ ] En kontroll i bevakningen (`scripts/source-checks.ts`) och en kontrolladress i `PROBES`.
- [ ] `npm run build:streets` för källans kommuner.
- [ ] Berätta för källan att Sopor använder deras publika tjänst, med en kontaktadress (för Stockholm: ett mejl till SVOA:s kundtjänst, som förvaltaren skickar).

## Dataformatet

Gäller bara statiska källor (B). Källor med områdesval har `omraden.json` i stället för `addresses.csv`.

### `data/<id>/<år>/schedules.json`

```json
{
  "year": 2026,
  "source": "Avesta Vatten och Avfall, hämtschema 2026",
  "validFrom": "2026-01-01",
  "validTo": "2027-01-10",
  "updatedAt": "2026-10-29",
  "note": "Påminnelse: ställ ut kärlen senast 06.00 på tömningsdagen.",
  "schedules": {
    "onsdag-jamn": {
      "name": "Område 4 – onsdag, varannan vecka",
      "bins": [{ "fraction": "rest", "sizeLiters": 190, "frequencyText": "Var 6:e vecka · onsdagar" }],
      "events": [
        { "date": "2026-11-11", "fractions": ["rest", "mat"] },
        { "date": "2027-01-07", "fractions": ["papper", "mat"],
          "deviation": { "originalDate": "2027-01-06", "reason": "trettondedag jul" } }
      ]
    }
  }
}
```

- `fractions` får vara `rest`, `mat`, `papper`, `plast`, `glas`, `metall`, `tidningar` eller `karl` (kärl med flera fraktioner, som fyrfack). Listan finns i `src/domain/fractions.ts`.
- `bins` är valfritt och visas inte på sajten, eftersom vi inte vet vilket abonnemang varje hushåll har.
- Avvikelser, till exempel vid helgdagar, skrivs in som de står i kommunens schema. Sopor räknar inte ut helgdagar själv.
- `validFrom` och `validTo` anger vilka datum filen gäller. Ett schema kan gå över årsskiftet.

### `data/<id>/<år>/addresses.csv`

```csv
# Rader som börjar med # är kommentarer
id,street,locality,schedule
krylbo-storgatan-12b,Storgatan 12 B,Krylbo,onsdag-jamn
```

- `id` är adressens stabila id, `<ort>-<gata>-<nummer><bokstav>` utan å, ä och ö. Det används i URL:en och i kalenderprenumerationen. **Ett id får aldrig ändras eller återanvändas**, inte heller om stavningen av gatan rättas.
- `schedule` pekar på en nyckel i samma års `schedules.json`.

### `data/<id>/<år>/omraden.json`

För källor med `selection: 'area'` i `src/sources/index.ts`. Filen ersätter `addresses.csv`: besökaren väljer område i stället för adress. Formatet är `AreasFile` i `src/data/static-format.ts`.

```json
{
  "explanation": "Avesta Vatten publicerar sophämtningen per område, men inte vilka adresser som hör till vilket område.",
  "help": "Osäker? Fråga Avesta Vatten på 0226-64 55 00.",
  "areas": [
    {
      "id": "trakt-7",
      "name": "Exempelby, Exempelgatan m.fl.",
      "day": "Tisdag, jämn vecka",
      "label": "Område 7",
      "schedule": "trakt-7",
      "places": ["Exempelby", "Exempelsjön"],
      "streets": ["Exempelgatan"],
      "searchTerms": ["område 7", "trakt 7"],
      "otherDays": []
    }
  ]
}
```

- `explanation` visas överst på sidan där man väljer område, och `help` under områdena. Båda är obligatoriska.
- `id` är områdets stabila id och används i URL:en (`/avesta/trakt-7`). `omraden` är reserverat, och ett id får inte förekomma två gånger.
- `name` är det som visas i listan, `day` är tömningsdag och vecka, och `label` är områdets nummer eller namn ("Område 7"). `label` är valfri, och utan den visas inget märke. Skriv alltid "Område" i `label`, eftersom webben och API:t kallar det område, även när källan säger något annat ("Trakt", "Tur"). Lägg källans eget ord i `searchTerms` ("trakt 7"), så att den som söker på det hittar området. Ett test vakar över ordet i `label`.
- `schedule` pekar på en nyckel i samma års `schedules.json`.
- `places` (orter och byar) och `streets` (gator) räknas upp som källan gör det. Skriv ut förkortningar. En stavning som skiljer sig från OpenStreetMap behåller källans stavning tills den är bekräftad.
- `searchTerms` är extra söktermer som inte syns, och `otherDays` är andra dagar som området hämtas på. Båda är listor och får vara tomma.
- Varje område blir en rad i sökindexet. Adresser finns inte, och ingen gissar vilken adress som hör till vilket område.

### `data/<id>/omradesandringar.json`

Valfri, för källor med område. Filen listar källans omläggningar av områdena för alla år och ligger därför utanför årsmapparna. Formatet är `AreaChangesFile` i `src/data/area-changes.ts`, och spec är `docs/specs/2026-12-09-andrade-omraden.md`.

```json
{
  "changes": [
    {
      "id": "2027",
      "date": "2027-01-01",
      "publishedOn": "2026-12-09",
      "moved": [{ "place": "Jularbo", "from": "trakt-8", "to": "trakt-3" }],
      "retired": [{ "id": "trakt-4", "replacedBy": ["trakt-4-norr", "trakt-4-soder"] }]
    }
  ]
}
```

- `id` är ändringens id, gemener, siffror och bindestreck. Det är unikt inom källan och **återanvänds aldrig**, eftersom det ingår i meddelandenas id (`omrade-<ändringens id>-<område-id>`).
- `date` är dagen ändringen börjar gälla. `publishedOn` är dagen besökarna börjar se den, normalt dagen ändringen läggs in.
- `moved` är orter som flyttar mellan två områden som båda finns kvar. `place` skrivs som källan skriver den.
- `retired` är områden som läggs ner, med efterföljarna i `replacedBy`. En efterföljare med bara en föregångare ärver dess hämtningar före `date`.
- Bygget stoppar om ett område saknas, om `to` eller en efterföljare saknas i det år `date` hör till, eller om ett nedlagt område finns kvar ett senare år.

## Områdesval utan adresser

För en kommun där schemat är publikt per område men kopplingen adress → område saknas, och inte väntas komma. Besökaren väljer område i en lista, med hjälp av ort- och gatulistorna.

- [ ] Sätt `selection: 'area'` på källan i `src/sources/index.ts`, med `config: { system: 'static' }`.
- [ ] Skriv `areaNotice`: vad vi inte vet, eftersom besökaren väljer området själv. Texten visas i kalenderarket, står i kalenderfilen och skickas i API:t, och ett test kräver den.
- [ ] Skapa `omraden.json` och `schedules.json` enligt [dataformatet](#dataformatet).
- [ ] Finns samma namn i flera områden, lägg namnet utan förbehåll i `searchTerms` på varje område, så att "Forsbo" också visar "Forsbo – del av". Exakta träffar döljer annars de andra. Lägg undantag i `otherDays`, inte i `places`, eftersom `places` är sökord.
- [ ] Har källan inga nummer på områdena, utelämna `label` (som i Säter). Hitta inte på nummer.
- [ ] Områdets id följer området, inte numret. Byter källan numrering behåller området sitt id och får ett nytt `label`.
- [ ] **Delas eller slås ett område ihop ska det nya området få ett nytt id.** Lägg det gamla området under `retired` i [ändringsfilen](#dataidomradesandringarjson) med efterföljarna i `replacedBy`, och låt det ligga kvar i tidigare års `omraden.json`. Ett id får aldrig tas bort eller återanvändas för något annat, eftersom kalenderprenumerationer hänger på det. Bygget klipper det gamla områdets schema dagen före bytet, lägger en händelse "Sopor: välj område igen" i kalendern och ber webben och apparna om ett nytt val.

## Uppdatera årets schema

Gäller statiska källor. EDP-källorna hämtas live och behöver inget.

- [ ] Skapa `data/<id>/<nytt år>/` med `schedules.json` och `addresses.csv`, eller `omraden.json` för källor med område.
- [ ] Sätt `validFrom` till det datum då det nya schemat börjar gälla. Från det datumet ersätter den nya filen den gamla, även för adresser som byter trakt.
- [ ] Behåll samma adress-id och område-id som förra året. Nya adresser får nya id.
- [ ] För källor med område: kontrollera att områdenas innehåll, veckodagar och nummer är oförändrade innan datumen läggs in. Följer ett område inte med ska det få ett nytt id enligt [reglerna för områdesval](#områdesval-utan-adresser).
- [ ] Flyttar källan orter mellan områdena men behåller områdenas nummer och veckodagar, får områdena behålla sina id. Skriv in varje ort som flyttar under `moved` i [ändringsfilen](#dataidomradesandringarjson), för hand ur källans schema. Jämför inte bara `places` mellan åren, eftersom källan byter stavning och delar orter. Bygget lägger ett meddelande på varje berört område, och apparna skickar en notis bara till dem som har det området. Lägg bara ett meddelande i källans `messages` när det gäller hela källan (Avesta 2027, `nya-trakter-2027`).
- [ ] Ändrar källan områdena mitt i året läggs inget nytt år in. Lägg ändringen i ändringsfilen med `date` = dagen den gäller, och lägg de nya områdena i årets `omraden.json` och `schedules.json` med hämtningar från `date`. Bygget klipper det nedlagda områdets schema vid `date`.
- [ ] Låt förra årets mapp ligga kvar, eftersom kalendrar visar historiken.
- [ ] Gå igenom källans `messages`. Ta bort ett meddelande som det nya schemat gör inaktuellt, till exempel "Hämtrutterna läggs om", eller sätt dess `validTo` till dagen före det nya schemats `validFrom`.
- [ ] Kör `npm run lint && npm test && npm run build` och kontrollera några adresser i `npm run dev`.

Prenumererade kalendrar hämtar den nya filen själva.

## Meddelanden från källan

När källan meddelar något som gör schemat osäkert en tid, till exempel att hämtrutterna läggs om, läggs ett meddelande i källans `messages` i `src/sources/index.ts`. Det visas på sajten, står i API:t (`messages`) och i kalenderfilens tömningar inom perioden. Spec: `docs/specs/2026-11-17-kallmeddelanden.md`.

- `id` är gemener, siffror och bindestreck, till exempel `nya-rutter-2026`. Det är unikt inom källan och **återanvänds aldrig**, eftersom appar minns vilka id:n de redan har visat. Börja aldrig ett id med `omrade-`, som är reserverat för meddelandena som bygget gör av ändringsfilen.
- `validFrom` och `validTo` är första och sista dagen, båda inklusive. Perioden får vara högst 183 dagar. Behövs mer, förläng med ett nytt `validTo`. Ta bort meddelandet när det inte längre behövs, eller låt det gå ut.
- `title` högst 60 tecken och `text` högst 400 tecken, vanlig text utan HTML eller Markdown. Skriv med egna ord, inte som citat ur ett mejl.
- `url` är valfri och ska ligga på källans egen webbplats.

`npm test` kontrollerar reglerna.

## Kommunsidan

En ny kommun i `src/sources/index.ts` får sin sida på `/kommuner/<slug>` automatiskt, med källan och sökfältet. Du behöver inte göra något. Slugen ändras aldrig: byter en kommun namn läggs den gamla slugen som undantag i `src/data/kommun-pages.ts`, och `src/data/kommun-slugs.json` vakar över det.

## Pull request

Öppna en pull request och fyll i mallen, med länk till kommunens publika källa. GitHub Actions kör samma kontroller, och stoppar ändringar som tar bort eller byter namn på ett befintligt adress-id.
