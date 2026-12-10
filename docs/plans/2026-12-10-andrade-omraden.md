# Ändrade områden – implementationsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Mål:** När en källa ändrar sina områden får de som har valt ett berört område veta det, och väljer nytt område när deras område läggs ner. Det gäller på webben, i kalendern, i API v1, i Home Assistant, i Homey och i Sophämtning.

**Arkitektur:** En handskriven fil per källa, `data/<källa>/omradesandringar.json`, listar omläggningarna. Byggskriptet gör om den till meddelanden per område, uppgifter om nedläggning, klippta scheman och en kalenderhändelse, och lägger allt i `public/data/<källa>/omraden.json` och `addresses.json`. Allt som beror på dagens datum räknas när ett svar skapas eller en sida visas, aldrig när sajten byggs. API:t lägger bara till fält.

**Teknik:** TypeScript, Vitest och Testing Library, Vercel Functions, React, OpenAPI 3.1 (kontraktstest), Python/pytest (Home Assistant), Homey SDK v3.

**Spec:** `docs/specs/2026-12-09-andrade-omraden.md`

## Globala krav

- Område-id och ICS-UID (`<område-id>-<datum>@sopor.hardyson.se`) ändras aldrig. Ett nedlagt id svarar alltid 200, aldrig 404.
- API v1: fält läggs bara till. `messages`, `area` och `schedule` behåller form och betydelse.
- Genererade meddelanden har id `omrade-<ändringens id>-<område-id>` och samma form som `SourceMessage`. Källans handskrivna meddelanden får inte börja på `omrade-`.
- Fall (b): `validFrom` = `publishedOn`, `validTo` = `date` + 90 dagar. Fall (a): `validFrom` = `publishedOn`, `validTo` = `date` + 365 dagar.
- `title` högst 60 tecken, `text` högst 400 tecken, vanlig text.
- "I dag" är `todayInStockholm(now)`. Datumaritmetik görs bara med `src/domain/dates.ts`.
- Kalenderfilen beror bara på tömningens datum och bytesdagen, aldrig på dagens datum.
- Arkitekturregel 1: UI:t vet inte vad en trakt är. Regel 8: integrationerna läser bara API v1.
- Ingen ny design. Webben återanvänder `SourceMessages`, områdesraderna från `AreaPage` och flödet för Byt område.
- Svenska i UI, kommentarer och commit-meddelanden. Kör `npm run lint && npm test && npm run build` före varje commit i webbrepot.

## Ordning och PR:er

| PR | Uppgifter | Titel |
|---|---|---|
| 1 | 1–5 | `feat: Ändrade områden i data, API och kalender` |
| 2 | 6 | `fix: Avestas flyttade orter 2027` |
| 3 | 7–9 | `feat: Ändrade områden på webben` |
| 4 | 10–11 | `feat: Home Assistant väljer nytt område när området läggs ner` (release 0.5.0) |
| 5 | 12 | `feat: Homey väljer nytt område när området läggs ner` (släpps när 1.4.1 är avgjord) |
| – | 13 | Issue i `jesperhardyson/Sophamtning` |

PR 1 och 2 är brådskande: Avestas byte sker 2027-01-01. PR 4, 5 och uppgift 13 är oberoende av varandra och av PR 3.

## Granskningsfokus

1. **Lång text.** Ett område där många orter flyttar in och ut ger mer än 400 tecken. Texten ska kortas med "med flera" och hänvisa till områdessidan, inte krascha bygget. Testas i uppgift 2.
2. **Grannområde utan `label`** (som i Säter). Texten ska använda områdets namn, inte "undefined" eller ett påhittat nummer. Testas i uppgift 2.
3. **Nedlagt id efter bytesdagen.** `/adress`, `/ics` och webbsidan svarar som vanligt, med kalenderhändelsen och inga hämtningar från `date`. Inget 404 och ingen tom sida. Testas i uppgift 3, 5 och 8.
4. **Efterföljaren finns redan sparad.** I Home Assistant finns redan en post för efterföljaren, eller så har webben den redan sparad. Valet ska avbrytas med en tydlig text, eller slå ihop raderna, och aldrig ge två likadana poster. Testas i uppgift 8 och 11.
5. **Ändring mitt i året.** `date` är inte samma som ett schemas `validFrom`. Det nedlagda områdets schema ska klippas just vid `date`, och efterföljarens arv sluta där. Testas i uppgift 3.

---

## PR 1: Data, API och kalender

### Uppgift 1: Ändringsfilen läses och valideras

**Filer:**
- Skapa: `src/data/area-changes.ts`
- Test: `src/data/area-changes.test.ts`

**Gränssnitt:**
- Producerar:
  ```ts
  export interface AreaMove { place: string; from: string; to: string }
  export interface AreaRetirement { id: string; replacedBy: string[] }
  export interface AreaChange { id: string; date: string; publishedOn: string; moved: AreaMove[]; retired: AreaRetirement[] }
  export interface AreaChangesFile { changes: AreaChange[] }
  export function parseAreaChangesFile(json: unknown, file: string): AreaChangesFile
  ```
  Kastar `DataError` (från `static-format.ts`) med filnamnet först i texten, som `parseAreasFile`.

- [ ] **Steg 1: Skriv de fallerande testerna** i `area-changes.test.ts`:
  - `godtar spec-exemplet`: Avesta-exemplet ur specen ger samma objekt tillbaka.
  - `kastar när id inte matchar ^[a-z0-9-]+$`: `id: "2027 A"` ger ett fel som innehåller `"id"`.
  - `kastar när publishedOn ligger efter date`: `date: "2027-01-01"`, `publishedOn: "2027-01-02"` ger ett fel som innehåller `publishedOn`.
  - `kastar vid ogiltigt datum`: `date: "2027-02-30"`.
  - `kastar vid dubblett av ändringens id`.
  - `kastar när samma område läggs ner två gånger` i två olika ändringar.
  - `kastar när replacedBy är tom` eller när ett id står i sin egen `replacedBy`.
  - `kastar när moved har from === to`.
  - `kastar när ett nedlagt område också står i moved` i samma ändring.
- [ ] **Steg 2:** `npx vitest run src/data/area-changes.test.ts` → FAIL (modulen saknas).
- [ ] **Steg 3:** Implementera `parseAreaChangesFile` med `isValidDate` från `src/domain/dates.ts`.
- [ ] **Steg 4:** Samma kommando → PASS.
- [ ] **Steg 5:** Commit `feat: Ändringsfil för områden`.

### Uppgift 2: Texterna för ändrade områden

**Filer:**
- Skapa: `src/domain/area-changes.ts` (ren logik, körs både i bygget och i webbläsaren)
- Test: `src/domain/area-changes.test.ts`

**Gränssnitt:**
- Konsumerar: `AreaChange` (uppgift 1, bara typen), `SourceMessage` från `src/domain/messages.ts`, `formatFull` ("1 januari 2027") och `addDays` från `src/domain/dates.ts`.
- Producerar:
  ```ts
  /** Namnet på ett område i en text: label ("område 3") eller namnet. */
  export type AreaName = (id: string) => string
  export function movedMessage(change: AreaChange, areaId: string, nameOf: AreaName): SourceMessage | null
  export function retiredMessage(change: AreaChange, retirement: AreaRetirement, nameOf: AreaName): SourceMessage
  ```

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - `movedMessage` för `trakt-8` i Avesta-exemplet (Jularbo 8→3, Baggbo 1→8), med `nameOf` som ger "område 3", "område 1" och "område 8":
    ```ts
    expect(m).toEqual({
      id: 'omrade-2027-trakt-8',
      title: 'Orter har flyttat till eller från området',
      text: 'Från 1 januari 2027 hör Jularbo till område 3. Baggbo har flyttat hit från område 1. Bor du på någon av orterna, välj område igen.',
      validFrom: '2026-12-09',
      validTo: '2027-04-01',
    })
    ```
    Inget `url`-fält.
  - Flera orter till samma område slås ihop: "Jularbo, Kaplansgården och Mästerbo till område 3".
  - Ett område utan flyttar ger `null`.
  - **Granskningsfokus 1:** 40 flyttade orter ger `text.length <= 400`, texten slutar med "Se alla områden på områdessidan." och listorna slutar med "med flera".
  - **Granskningsfokus 2:** `nameOf` utan `label` ger områdets namn i texten.
  - `retiredMessage` för exemplet i fall (a): titel `Välj nytt område`, texten "Från 1 januari 2028 delas område 4 i område 4 norr och område 4 söder. Välj ditt nya område.", `validTo` `2029-01-01`. Med en efterföljare blir texten "… ersätts område 4 av område 9. Välj område igen."
  - Alla titlar är högst 60 tecken.
- [ ] **Steg 2:** `npx vitest run src/domain/area-changes.test.ts` → FAIL.
- [ ] **Steg 3:** Implementera. "Hör till" och "har flyttat hit" grupperas på grannområde, i den ordning orterna står i filen. Datum + 90 och + 365 dagar räknas med `addDays`.
- [ ] **Steg 4:** → PASS.
- [ ] **Steg 5:** Commit `feat: Texter för ändrade områden`.

### Uppgift 3: Bygget läser ändringsfilen

**Filer:**
- Ändra: `src/domain/types.ts` (`Area`), `src/data/static-format.ts` (`AddressIndexFile`, `buildMunicipality`), `scripts/build-data.ts` (`readYears` och anropet av `buildMunicipality`), `docs/kommuner/lagga-till-kommun.md`
- Test: `src/data/static-format.test.ts`

**Gränssnitt:**
- Konsumerar: uppgift 1 och 2.
- Producerar:
  ```ts
  // src/domain/types.ts
  export interface AreaRetired { publishedOn: string; on: string; replacedBy: string[] }
  export interface Area { /* … befintliga fält … */ messages?: SourceMessage[]; retired?: AreaRetired }
  // AddressIndexFile: områdesposten får retiredOn
  area?: { detail: string; searchTerms: string[]; retiredOn?: string }
  // buildMunicipality(years, source, changes?: AreaChangesFile)
  ```
  `readYears` ändras inte. `build-data.ts` läser `data/<källa>/omradesandringar.json` när filen finns och skickar den som tredje argument.

- [ ] **Steg 1: Skriv de fallerande testerna** i `static-format.test.ts`, med två små år i testet (2027: `a`, `b`. 2028: `a1`, `a2`, `b`):
  - `lägger områdets meddelanden på Area`: en flytt b→a ger `areas.find(a).messages[0].id === 'omrade-x-a'` och samma för `b`.
  - `nedlagt område får retired och klippt schema`: `retired: [{ id: 'a', replacedBy: ['a1', 'a2'] }]`, `date` `2028-01-01` → `area.retired` är `{ publishedOn, on: '2028-01-01', replacedBy: ['a1','a2'] }`, och områdets sammanslagna schema har inga händelser från `2028-01-01` och `validTo` `2027-12-31`.
  - **Granskningsfokus 5:** med `date` `2027-07-01` (mitt i året) slutar schemat 2027-06-30.
  - `efterföljare med en föregångare ärver tidigare hämtningar`: `a1` får `a`:s händelser före `date` och sina egna därefter.
  - `efterföljare med två föregångare ärver ingenting`: `a` och `b` slås ihop till `c` → `c` har inga händelser före `date`.
  - `kalenderfilen för ett nedlagt område`: ICS för `a` innehåller `UID:a-2028-01-01@sopor.hardyson.se`, `SUMMARY:Sopor: välj område igen` och ingen tömning från `2028-01-01`. Ändringen behöver uppgift 4. Skriv testet här och låt det gå igenom i uppgift 4.
  - `adressindexet märker nedlagda områden`: posten för `a` har `retiredOn: '2028-01-01'`.
  - Felen ur specen kastar `DataError`: `from`/`to`/`replacedBy` som inte finns i något år, `to` som inte finns i det år `date` hör till, ett nedlagt id med hämtningar från och med `date` i ett senare års `omraden.json`.
  - `utan ändringsfil är resultatet oförändrat` (jämför med ett anrop utan tredje argument).
- [ ] **Steg 2:** `npx vitest run src/data/static-format.test.ts` → de nya testerna FAIL.
- [ ] **Steg 3:** Implementera i `buildMunicipality`:
  - Etiketten i texterna: `nameOf(id)` tar `label` (med gemen början, "område 3") eller `name` från det senaste året som har området.
  - Ett klippt schema blir en egen `ScheduleFile` med id `<ref>-till-<date>`, `validTo` = dagen före `date` och bara tidigare händelser. Det nedlagda områdets `refs` pekar på de klippta filerna.
  - Arvet: en efterföljare med exakt en föregångare får föregångarens klippta refs före sina egna. `mergeParts` sköter resten.
- [ ] **Steg 4:** → PASS (utom ICS-testet, som väntar på uppgift 4).
- [ ] **Steg 5:** Uppdatera `docs/kommuner/lagga-till-kommun.md`:
  - Nytt avsnitt `### data/<id>/omradesandringar.json` under Dataformatet, med spec-exemplet och reglerna.
  - Byt ut punkten "Delas eller slås ett område ihop…" och punkten om flyttade orter under Uppdatera årets schema mot rutinen i specen (avsnittet "Rutin i checklistan").
  - Lägg till under Meddelanden från källan: "Börja aldrig ett meddelandes id med `omrade-`. Det är reserverat för genererade meddelanden."
- [ ] **Steg 6:** Lägg till ett test i `src/sources/sources.test.ts` att inget `messages[].id` börjar på `omrade-`.
- [ ] **Steg 7:** Commit `feat: Bygget gör om ändrade områden till meddelanden och scheman`.

### Uppgift 4: Kalenderhändelsen "välj område igen"

**Filer:**
- Ändra: `src/domain/ics.ts` (`buildIcs`), `src/data/static-format.ts` (anropet)
- Test: `src/domain/ics.test.ts`

**Gränssnitt:**
- Producerar: `buildIcs(input)` får `chooseAgain?: { date: string; text: string; url: string }`. `buildMunicipality` skickar `{ date: retired.on, text: retiredMessage.text, url: 'https://sopor.hardyson.se/<källa>/<id>' }` och lägger områdets `messages` efter källans i `messages`.

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - Med `chooseAgain` finns en VEVENT med `UID:<id>-<date>@sopor.hardyson.se`, `DTSTART;VALUE=DATE:<date>`, `SUMMARY:Sopor: välj område igen`, en `DESCRIPTION` med texten och url:en, och `TRANSP:TRANSPARENT`. Inget `VALARM`, även när en påminnelse är vald.
  - Utan `chooseAgain` är utdata byte för byte som i dag (befintliga snapshot-tester).
- [ ] **Steg 2:** `npx vitest run src/domain/ics.test.ts src/data/static-format.test.ts` → FAIL.
- [ ] **Steg 3:** Implementera, i samma stil som `buildNoticeIcs`.
- [ ] **Steg 4:** → PASS, inklusive ICS-testet från uppgift 3.
- [ ] **Steg 5:** Commit `feat: Kalendern ber om nytt område när området läggs ner`.

### Uppgift 5: API v1

**Filer:**
- Ändra: `src/server/v1.ts` (`v1Area`, adressvaret, `/omraden`, `searchStatic`), `public/api/v1/openapi.json`, `docs/api.md`
- Test: `src/server/v1.test.ts`, `src/server/openapi.test.ts`

**Gränssnitt:**
- Konsumerar: `Area.messages` och `Area.retired` (uppgift 3). `areaDetails` hämtar redan områdesindexet.
- Producerar, i varje `area`-objekt (`/adress` och `/omraden`):
  ```json
  "retiredOn": "2028-01-01",
  "replacedBy": [{ "id": "a1", "name": "…", "label": "Område 4 norr", "day": "…", "url": "https://sopor.hardyson.se/api/v1/adress/avesta/a1" }]
  ```
  Båda är `null` för ett område utan nedläggning, och före `retired.publishedOn`. `day`, `label` och `name` tas från efterföljarens `Area` i indexet.

- [ ] **Steg 1: Skriv de fallerande testerna** i `v1.test.ts`, med ett testindex som har ett vanligt område, ett med en flytt och ett nedlagt:
  - `/adress` för området med en flytt: `messages` har källans meddelanden och områdets, sorterade med `validFrom` och sedan `id`. Före `publishedOn` finns inte områdets.
  - `/adress` för det nedlagda före `date`: `area.retiredOn` och `area.replacedBy` är satta, och hämtningarna före `date` finns.
  - **Granskningsfokus 3:** `/adress` för det nedlagda efter `date`: status 200, `events` är `[]`, `schedule.until` är dagen före `date` och `schedule.reason` är "Området är nedlagt. Välj ett nytt område."
  - `/omraden` efter `date` listar inte det nedlagda området, men före `date` gör den det.
  - `/sok?kalla=avesta` hittar inte det nedlagda området efter `date` (`searchStatic` filtrerar på `retiredOn`).
  - Ett vanligt område har `retiredOn: null` och `replacedBy: null`.
- [ ] **Steg 2:** `npx vitest run src/server/v1.test.ts` → FAIL.
- [ ] **Steg 3:** Implementera. `v1Area` får `today` och indexet som argument.
- [ ] **Steg 4:** Uppdatera `openapi.json` (båda fälten `nullable`, med `replacedBy`-objektets schema) och kontraktstestets exempel: ett vanligt område, en flytt, ett nedlagt före och efter `date`. Kör `npx vitest run src/server/openapi.test.ts` → PASS.
- [ ] **Steg 5:** `docs/api.md`: lägg till `area.retiredOn` och `area.replacedBy` i fältreferensen, och ett avsnitt "När ett område ändras" efter Meddelanden från källan, med texten ur specens API-avsnitt.
- [ ] **Steg 6:** `npm run lint && npm test && npm run build` → grönt.
- [ ] **Steg 7:** Commit `feat: API v1 berättar när ett område läggs ner`. Öppna PR 1.

## PR 2: Avestas flyttade orter

### Uppgift 6: `data/avesta/omradesandringar.json`

**Filer:**
- Skapa: `data/avesta/omradesandringar.json`
- Test: `src/data/areas-data.test.ts`

- [ ] **Steg 1:** Ta fram listan över orter som har flyttat mellan trakterna, ur Avestas PDF för 2026 och 2027 (källorna står i `data/avesta/2026/schedules.json` och `data/avesta/2027/schedules.json`). Ett namn som bara har bytt stavning (Askön → Askö) räknas inte som en flytt. En ort som delas skrivs med delen som flyttar ("Stora Dicka norr om Dickasjön"). Jämför med `places` i båda årens `omraden.json`.
- [ ] **Steg 2:** Lägg upp listan som en tabell (ort, från, till) i PR-beskrivningen och be Jesper granska den. Vänta på hans svar.
- [ ] **Steg 3:** Skriv filen med `id` `2027`, `date` `2027-01-01`, `publishedOn` = dagen PR:en slås ihop och `retired: []`.
- [ ] **Steg 4: Skriv testet** i `areas-data.test.ts`: `/adress`-motsvarigheten för `trakt-8` har ett meddelande vars text innehåller "Jularbo" och "område 3", och `trakt-3` har ett som innehåller "område 8".
- [ ] **Steg 5:** `npm run lint && npm test && npm run build` → grönt. Öppna `dist/ics/avesta/trakt-8.ics` och kontrollera att januaritömningarna har texten.
- [ ] **Steg 6:** Commit `fix: Avestas flyttade orter 2027` och öppna PR 2.

## PR 3: Webben

### Uppgift 7: Områdessidan och sökningen

**Filer:**
- Ändra: `src/providers/static.ts`, `src/ui/pages/AreaPage.tsx`
- Test: `src/ui/pages/AreaPage.test.tsx`, `src/providers/static.test.ts`

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - Providerns `searchAddresses` och `listAreas` tar inte med ett område med `retiredOn <= today`.
  - `AreaPage` visar raden "Orter har flyttat in eller ut från 1 januari" under hämtdagen för ett område med ett aktivt områdesmeddelande av flyttyp (id börjar på `omrade-` och området saknar `retired`), och "Läggs ner 1 januari, se område 4 norr och område 4 söder" för ett område med `retired` före `on`.
  - Efter `on` finns det nedlagda området inte i listan.
- [ ] **Steg 2:** `npx vitest run src/ui/pages/AreaPage.test.tsx` → FAIL.
- [ ] **Steg 3:** Implementera, i samma textstil som hämtdagen.
- [ ] **Steg 4:** → PASS.
- [ ] **Steg 5:** Commit `feat: Områdessidan visar ändrade områden`.

### Uppgift 8: Resultatsidan för ett ändrat område

**Filer:**
- Ändra: `src/ui/pages/ResultPage.tsx`, `src/ui/result/AreaInfo.tsx` om efterföljarna passar bäst där
- Test: `src/ui/pages/ResultPage.test.tsx`

**Gränssnitt:**
- Konsumerar: `Area.messages`, `Area.retired`, `replaceSaved` och `moveChoices` i `src/lib/storage.ts`, och flödet Byt område som det ser ut i dag (påminnelsen om kalendern efter bytet).

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - Områdets aktiva meddelanden visas i `SourceMessages` efter källans, på båda ställena där `SourceMessages` används i `ResultPage`.
  - För ett område med `retired` (före och efter `on`) visas efterföljarna som områdesrader under meddelandet. Ett klick på en rad, när området är sparat, anropar `replaceSaved` och `moveChoices`, navigerar till efterföljaren och visar "Har du lagt till det gamla området i din kalender? Ta bort det och lägg till det nya."
  - En efterföljare med flera föregångare visar "Det nya området har hämtningar från 1 januari 2028. Byt på eller efter den dagen, eller behåll kalendern för det gamla området till dess." före `on`.
  - **Granskningsfokus 3:** efter `on` visar sidan meddelandet och efterföljarna i stället för rutan om att schemat har tagit slut, och ingen felsida.
  - **Granskningsfokus 4:** när efterföljaren redan är sparad tar bytet bort det gamla området och behåller efterföljarens rad, så att listan inte får två likadana.
  - Sidan fungerar när `localStorage` kastar.
- [ ] **Steg 2:** `npx vitest run src/ui/pages/ResultPage.test.tsx` → FAIL.
- [ ] **Steg 3:** Implementera.
- [ ] **Steg 4:** → PASS.
- [ ] **Steg 5:** Commit `feat: Resultatsidan ber om nytt område när området läggs ner`.

### Uppgift 9: Sparade områden och gatuval

**Filer:**
- Ändra: `src/ui/saved/SavedList.tsx`, `src/ui/search/AddressSearch.tsx` (raden "Ditt val")
- Test: `src/ui/saved/SavedList.test.tsx`, `src/ui/search/AddressSearch.test.tsx`

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - Ett sparat område med `retiredOn` i adressindexet visar texten "Välj nytt område" och länkar till områdets resultatsida. Det gäller från `publishedOn`, som webben läser från `omraden.json`.
  - Raden "Ditt val" för ett `AreaChoice` vars område har `retired` visar "Ditt val · Området läggs ner" och länkar till resultatsidan.
- [ ] **Steg 2:** → FAIL.
- [ ] **Steg 3:** Implementera via providern (`listAreas`). Ingen ny nyckel i `localStorage`.
- [ ] **Steg 4:** → PASS. Kör `npm run lint && npm test && npm run build`.
- [ ] **Steg 5:** Commit `feat: Sparade områden märks när området läggs ner`. Öppna PR 3, och kontrollera ett nedlagt testområde på Vercels gren-URL.

## PR 4: Home Assistant 0.5.0

### Uppgift 10: Typer och logik

**Filer:**
- Ändra: `custom_components/sopor/api.py` (`Area` får `retiredOn: str | None`, `replacedBy: list[Successor] | None` som `NotRequired`), `custom_components/sopor/logic.py`
- Test: `integrations/home-assistant/tests/test_logic_schedule.py`, `tests/test_api.py`

**Gränssnitt:**
- Producerar: `def successors(schedule: Schedule) -> list[Successor]` (tom lista när fältet saknas eller är `null`) och `Successor = TypedDict(id, name, label, day, url)`.

- [ ] **Steg 1: Skriv de fallerande testerna:** ett svar utan `area`, med `area` utan de nya fälten, med `replacedBy: null` och med två efterföljare. Avkodningen av ett äldre svar ändras inte.
- [ ] **Steg 2:** `cd integrations/home-assistant && uv run pytest tests/test_logic_schedule.py tests/test_api.py` → FAIL.
- [ ] **Steg 3:** Implementera.
- [ ] **Steg 4:** → PASS.
- [ ] **Steg 5:** Commit `feat: Home Assistant läser efterföljare till nedlagda områden`.

### Uppgift 11: Ärende och reparationsflöde

**Filer:**
- Skapa: `custom_components/sopor/repairs.py`
- Ändra: `custom_components/sopor/coordinator.py`, `custom_components/sopor/translations/sv.json` och `en.json` (`issues.area_retired`, med `fix_flow`)
- Test: skapa `integrations/home-assistant/tests/test_repairs.py`, ändra `tests/test_messages.py`

**Gränssnitt:**
- Konsumerar: `successors` (uppgift 10), `ENTRY_KEYS` och `_hit_value` i `config_flow.py` för den nya postens data och `unique_id`.
- Producerar: ärende-id `area_retired_<entry_id>`, `is_fixable=True`, `severity=WARNING`, `translation_key="area_retired"`, `data={"entry_id": …}`. `async_create_fix_flow(hass, issue_id, data)` i `repairs.py` returnerar ett `RepairsFlow` med ett steg `init`, som har en `SelectSelector` med efterföljarna ("Område 4 norr – Måndag, jämn vecka").

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - Koordinatorn skapar ärendet när `successors` inte är tom och tar bort det när listan är tom.
  - När ärendet `area_retired` finns skapas inget ärende för det nedlagda områdets meddelande (`omrade-…`), men källans andra meddelanden visas som vanligt.
  - Flödet: valet skriver efterföljarens `url`, `id` och titel till config entry, sätter `unique_id` och laddar om posten. Ärendet försvinner.
  - **Granskningsfokus 4:** finns redan en post med efterföljarens `unique_id` avbryts flödet med `already_configured`, och ärendet ligger kvar.
  - `test_translations.py` går igenom för de nya nycklarna.
- [ ] **Steg 2:** `uv run pytest tests/test_repairs.py tests/test_messages.py tests/test_translations.py` → FAIL.
- [ ] **Steg 3:** Implementera.
- [ ] **Steg 4:** `uv run pytest && uv run ruff check ../../custom_components tests && uv run ruff format --check ../../custom_components tests` → grönt.
- [ ] **Steg 5:** Commit `feat: Home Assistant väljer nytt område när området läggs ner`. Öppna PR 4. När den är ihopslagen: `uv run scripts/release.py 0.5.0`.

## PR 5: Homey

### Uppgift 12: Varning och Reparera

**Filer:**
- Ändra: `integrations/homey/lib/api.mts` (typerna), `integrations/homey/lib/messages.mts`, `integrations/homey/drivers/adress/device.mts`, `integrations/homey/drivers/adress/driver.mts`, `driver.compose.json` (`repair`-vyer), `locales/sv.json` och `en.json`
- Skapa: `integrations/homey/drivers/adress/repair/omrade.html`
- Test: `integrations/homey/lib/messages.test.mts`, och `integrations/homey/lib/repair.test.mts` för logiken bakom `onRepair` (lägg den i `lib/repair.mts`, så att den går att testa utan Homey)

**Gränssnitt:**
- Producerar: `successors(schedule: SoporSchedule): Successor[]` i `lib/messages.mts`. Varningstexten för ett nedlagt område ersätter varningen för områdets eget `omrade-`-meddelande.

- [ ] **Steg 1: Skriv de fallerande testerna:**
  - `successors` för svar med och utan fälten.
  - `warningText` ger "Området läggs ner. Välj nytt område under Reparera." när det finns efterföljare, följt av källans andra meddelanden.
  - `onRepair`: handlern `successors` returnerar efterföljarna, och `choose(id)` sparar efterföljarens `url` i enhetens store, byter namn om enheten har kvar standardnamnet och hämtar schemat på nytt.
- [ ] **Steg 2:** `cd integrations/homey && npm test` → FAIL.
- [ ] **Steg 3:** Implementera. Läs Homeys dokumentation om `onRepair` via Context7 först.
- [ ] **Steg 4:** `npm test && npm run typecheck && npm run validate` → grönt.
- [ ] **Steg 5:** Commit `feat: Homey väljer nytt område när området läggs ner` och öppna PR 5. Kör `npm run release` först när Jesper säger att 1.4.1 är avgjord.

## Sophämtning

### Uppgift 13: Överlämning till appen

Inget att bygga här. När PR 1 är ute:

- [ ] **Steg 1:** Skriv ett issue till `jesperhardyson/Sophamtning`: "Välj nytt område när området läggs ner". Ta med kontraktet (`area.retiredOn`, `area.replacedBy` med `id`, `name`, `label`, `day` och `url`), att områdesmeddelandena (`omrade-…`) redan ger kort och notis utan ändring, och kraven ur specens avsnitt om Sophämtning: knappen "Välj nytt område" på kortet, valet ersätter adressens `url` och behåller namnet, kortet kan inte stängas förrän användaren har valt, och de nya fälten avkodas som `null` när de saknas.
- [ ] **Steg 2:** Visa texten för Jesper och skapa issuet först när han säger ja.
