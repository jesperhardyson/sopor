# Spec: Återvinningscentraler och deras öppettider

Status: utkast, 2026-12-13.

## Bakgrund

Grovavfall, el-avfall, farligt avfall och annat som inte får plats i kärlen lämnas på en återvinningscentral (ÅVC). Den som använder Sopor eller appen Sophämtning frågar sig därför ofta var närmaste ÅVC ligger och när den har öppet. I dag får man leta upp det själv hos kommunen.

Det finns inget samlat register. En undersökning av OpenStreetMap 2026-12-13 gav följande:

- 850 objekt taggade `amenity=recycling` + `recycling_type=centre` i Sverige. Landet har ungefär 580 ÅVC, så en del är återvinningsstationer (ÅVS) med fel tagg. Bara 212 har ett namn med "återvinningscentral" eller "ÅVC".
- 171 har `opening_hours`, och bara 14 har ett datum för när tiderna senast kontrollerades. Avvikande tider (jul, sommar) saknas nästan helt.
- Avestas ÅVC (Gruvgärdets återvinningscentral) finns med plats och operatör, men utan öppettider.

Avfall Sveriges data och sopor.nu gäller återvinningsstationer, inte ÅVC.

Slutsatsen är att *var* en ÅVC ligger kan hämtas från OSM, men *när* den har öppet måste komma från kommunens eller avfallsbolagets egen sida. Det fungerar som för hämtschemat: en källa i taget.

## Mål

- API:t ger kommunens ÅVC med namn, adress, plats och länk till öppettiderna, och öppettiderna när de är kända.
- Öppettider som visas är alltid tagna från kommunens eller bolagets egen sida och har ett datum för när de kontrollerades. Tider som är okända visas aldrig som stängt.
- Webben, appen Sophämtning (iOS och Android) och integrationerna använder samma svar. Ingen klient tolkar regler för helgdagar själv.

## Utanför

- Återvinningsstationer (ÅVS) och förpackningsinsamling.
- Vad som tas emot på en ÅVC (sorteringsguide), avgifter och regler för kort eller registreringsnummer. Länken till kommunens sida räcker.
- Avstånd och "närmaste ÅVC". Sopor har inga koordinater för adresserna och ska inte fråga efter användarens position. Listan sorteras på namn.
- Påminnelser och kalenderhändelser för ÅVC.
- Öppettider från OSM. De visas inte, eftersom de oftast saknar datum för kontrollen och undantag (se Öppna frågor).

## Datamodellen

En ÅVC hör till en kommun, inte till en källa för hämtschemat. I Avesta är det samma bolag, men i en del kommuner driver någon annan ÅVC än den som hämtar soporna, och kommuner utan källa för hämtschema kan ändå ha ÅVC i registret.

Datan ligger i repot, en fil per kommun: `data/avc/<kommunkod>.json`.

```ts
type RecyclingCentre = {
  id: string // stabilt, unikt inom kommunen, till exempel 'gruvgardet'. Får aldrig ändras.
  name: string // 'Gruvgärdets återvinningscentral'
  operator: string // 'Avesta Vatten och Avfall'
  address: { street: string; postalCode: string | null; locality: string }
  location: { lat: number; lon: number }
  osm: string | null // 'node/123' eller 'way/456', när platsen kommer från OSM
  hoursUrl: string // kommunens eller bolagets sida med öppettiderna. Alltid satt.
  hours: CentreHours | null // null när tiderna inte är inlagda än
}

type CentreHours = {
  checked: { url: string; date: string } // sidan tiderna kommer från och när de kontrollerades
  periods: Array<{
    validFrom: string // 'YYYY-MM-DD', inklusive
    validTo: string | null // inklusive, null = tills vidare
    week: Partial<Record<'mo' | 'tu' | 'we' | 'th' | 'fr' | 'sa' | 'su', Array<[string, string]>>> // [['07:00', '19:00']]. Veckodag som saknas = stängt.
    label: string | null // 'Sommartider'
  }>
  exceptions: Array<{
    date: string
    open: Array<[string, string]> // [] = stängt
    reason: string // 'Julafton'
  }>
}
```

- Perioderna överlappar inte. Ett datum utan period har okända tider.
- `hoursUrl` och `checked.url` ligger på kommunens eller bolagets egen webbplats, som `contact` i `src/sources/index.ts`.
- Tiderna är i `Europe/Stockholm`, på formen `HH:MM`. `24:00` är tillåtet som slut.

### Helgdagar

Det är vid helgdagar som tiderna oftast är fel, och kommunerna gör olika. För varje allmän helgdag och helgdagsafton (`src/domain/holidays.ts`) gäller:

- Har datumet ett undantag används det.
- Annars är tiderna för dagen **okända**, även om veckoschemat säger öppet.

Den som lägger in en kommun lägger alltså in kommunens besked för helgdagarna som undantag. Saknas beskedet säger API:t "okänt" och hänvisar till `hoursUrl`, i stället för att gissa.

### Hur datan kommer in

1. **Plats från OSM.** Skriptet `npm run avc:osm -- <kommunkod>` hämtar ÅVC i kommunen från Overpass och skriver ett förslag till `data/avc/<kommunkod>.json`, med `hours: null`. Förslaget granskas för hand: objekt som är en ÅVS tas bort, och namn, adress och `hoursUrl` rättas. Skriptet körs för hand, aldrig i bygget.
2. **Tiderna för hand**, från `hoursUrl`, med `checked`. Det fungerar som Avestas och Säters scheman, och stegen läggs till i `docs/kommuner/lagga-till-kommun.md`.
3. **Senare: adaptrar.** När ett bolag har tiderna i ett format som går att läsa (JSON, en tabell som ändras sällan), kan en adapter i `src/sources/` hämta dem på samma sätt som live-källorna för scheman, med cache. Det är inte med i första versionen.

Bara kommuner som har granskats får en fil. En kommun utan fil räknas som "inte undersökt", inte som "har ingen ÅVC".

## API:t

### `GET /api/v1/atervinningscentraler?kommun=<kod>`

`kommun` är kommunkoden, fyra siffror. Kommunens namn tas också emot, med eller utan "kommun", som `plats` i `/omraden`.

```json
{
  "apiVersion": "1",
  "today": "2026-12-13",
  "kommun": { "code": "2084", "name": "Avesta kommun" },
  "covered": true,
  "centres": [
    {
      "id": "gruvgardet",
      "name": "Gruvgärdets återvinningscentral",
      "operator": "Avesta Vatten och Avfall",
      "address": { "street": "Lastgatan 6", "postalCode": "775 54", "locality": "Krylbo" },
      "location": { "lat": 60.1181, "lon": 16.2085 },
      "hoursUrl": "https://www.avestavatten.se/…",
      "hours": {
        "checkedAt": "2026-12-13",
        "checkedUrl": "https://www.avestavatten.se/…",
        "days": [
          { "date": "2026-12-13", "status": "closed", "open": [], "reason": null },
          { "date": "2026-12-14", "status": "open", "open": [{ "from": "07:00", "to": "19:00" }], "reason": null },
          { "date": "2026-12-24", "status": "closed", "open": [], "reason": "Julafton" },
          { "date": "2026-12-26", "status": "unknown", "open": [], "reason": "Annandag jul" }
        ]
      }
    }
  ],
  "attribution": "Platser från OpenStreetMap (ODbL). Öppettider från kommunernas och bolagens webbplatser."
}
```

Tiderna i exemplet är påhittade. De riktiga läggs in från avestavatten.se.

- `days` har en post per dag från `today` och 13 dagar fram, alltid 14 poster.
- `status` är `open`, `closed` eller `unknown`. `open` har minst ett intervall, och de andra har `[]`. `reason` är undantagets text, helgdagens namn när tiderna är okända på grund av en helgdag, och annars `null`.
- `hours` är `null` när tiderna inte är inlagda. Då visar klienten bara länken `hoursUrl`.
- `covered` är `false` när kommunen inte är undersökt än. Då är `centres` tom. Klienten skriver "Sopor har inte uppgifter om återvinningscentraler i Avesta kommun än", aldrig att kommunen saknar ÅVC.
- Svaret har inget "öppet nu". Med cache till midnatt skulle det bli fel under dagen. Klienten räknar fram det ur `days` och klockan i `Europe/Stockholm`.
- `location` finns för knappen Vägbeskrivning i kartappen.
- Okänd kommun ger `404 not_found`, och en ogiltig `kommun` ger `400 bad_request`.
- Cachas som `/kallor`: högst sex timmar och aldrig förbi midnatt svensk tid.

### `/adress`

`links` får fältet `recyclingCentres`: URL:en till `/atervinningscentraler` för adressens kommun. Den är `null` för en adress vars kommun inte är känd. `address` får `kommunCode` med kommunkoden, så att klienten inte behöver slå upp namnet. Båda fälten är nya, så befintliga klienter påverkas inte.

En klient som vill visa kortet hämtar alltså adressen som vanligt och sedan `links.recyclingCentres`, högst en gång i timmen.

### Stabilitet

- Följer reglerna för v1: fält läggs bara till och fält utan värde är `null`.
- `id` för en ÅVC återanvänds aldrig. En ÅVC som stänger för gott tas bort ur listan.
- `status` är en öppen mängd. Klienten visar ett okänt värde som `unknown`.

OpenAPI-beskrivningen och `docs/api.md` uppdateras, med ett avsnitt om hur klienten visar `unknown` och `covered: false`.

## Webben

Designen i `docs/design/sopor-design.pen` ritas först, innan något byggs.

- **Kommunsidan** (`/kommuner/<slug>`) får avsnittet **Återvinningscentraler**: en rad per ÅVC med namn, adress, dagens status och en tabell för veckan, länken **Öppettider hos Avesta Vatten och Avfall** och raden **Kontrollerat 13 december 2026**.
- **Adressens resultatsida** får ett kort ovanför "Schemat kommer från": ÅVC i kommunen med dagens status ("Öppet i dag 07–19", "Stängt i dag · öppnar mån 07:00", "Okänt i dag (Annandag jul) – se kommunens sida") och en länk till kommunsidans avsnitt.
- Fler än två ÅVC: de två första visas, och resten finns bakom **Visa alla**.

## Apparna

Appen Sophämtning får en egen spec i sitt repo. Kortet i adressvyn har samma innehåll som webbens kort, med knapparna **Vägbeskrivning** (kartappen, från `location`) och **Öppettider** (`hoursUrl` i appens webbvy).

## Ordning

1. API:t och datamodellen, med Avesta som första kommun: plats från OSM och tider för hand från avestavatten.se, med helgdagarna under december och januari som undantag.
2. Webbens kommunsida och resultatsida, efter designen.
3. Fler kommuner, först de som har en källa för hämtschemat. Tabellen i `docs/kommuner/hitta-kommunens-data.md` får en kolumn för ÅVC.
4. Apparna.
5. Adaptrar för bolag vars tider går att läsa automatiskt.

## Tester

- Domänen (`src/domain/avc.ts`, ren TypeScript): dagarna räknas rätt från perioder och undantag. En helgdag utan undantag blir `unknown` även när veckoschemat säger öppet. Ett datum utan period blir `unknown`. En period med `validTo` slutar inklusive. Sommartid och vintertid påverkar inte (tiderna är lokala klockslag).
- Datafilerna valideras: kommunkod som finns, unika `id`, `https`, `hoursUrl` och `checked.url` på samma webbplats, tider på formen `HH:MM` med start före slut, perioder som inte överlappar, datum som `YYYY-MM-DD`.
- Endpointen: en kommun med tider, en med `hours: null`, en som inte är undersökt (`covered: false`), en okänd kod (404) och en ogiltig (400). Kontraktstestet mot OpenAPI täcker svaret.
- `/adress` har `links.recyclingCentres` och `address.kommunCode`.

## Öppna frågor

- **OSM-tider:** ska de 171 tiderna i OSM visas som en reserv, med texten "enligt OpenStreetMap"? Förslaget är nej: de har oftast ingen kontroll och inga undantag, och en tid som är fel är värre än ingen tid.
- **Avfall Sverige:** fråga om de har ett register över ÅVC som inte är publicerat, innan fler kommuner läggs in för hand.
- **Tiderna tillbaka till OSM:** tider vi kontrollerat kan bidras till OSM med `check_date`. Det görs i så fall för hand och är inte en del av bygget.
- **Gamla tider:** hur gamla får `checked.date` vara innan `npm run check:source` varnar? Förslaget är sex månader.
