# Spec: Områdesval i Säter

Status: utkast, 2026-11-04. Bygger på områdesvalet i `docs/specs/2026-11-04-avesta-omradesval.md`. Sökregler, skärmar, id-regler och API är desamma, så här står bara det som skiljer.

## Bakgrund

Säters kommun ansvarar för sophämtningen och Borlänge Energi utför den. Kommunens sida [Hämtningsdagar hushållsavfall](https://sater.se/bygga-bo-miljo/avfall-och-atervinning/hamtningsdagar-sophamtning/) listar områden per veckodag och jämn eller ojämn vecka, och ett veckoschema för fraktionerna. Kopplingen från adress till område finns bara på Mina sidor, som kräver BankID och därför inte används. Borlänge Energis söktjänst har inte Säters adresser, och OpenStreetMap har inga gränser för områdena.

## Mål

- En Säterbo hittar sin hämtdag utan konto och kan lägga den i kalendern.
- Det går att söka på ort, som "Bispberg" eller "Innerstaden", och på de gator kommunen nämner.
- En ort som finns i flera områden visar alla, så att ingen ser bara ett av dem.
- Säter visas från 2026-11-04 (beslut samma dag), före schemat för tiden efter vecka 53.

## Skillnader mot Avesta

| Fråga | Avesta | Säter |
|---|---|---|
| Källa | PDF med datum per trakt | Webbsida med listor och ett veckoschema |
| Områden | Tio trakter | Tio kombinationer av veckodag och vecka, utan namn hos kommunen |
| `id` | `trakt-7` | `ojamn-mandag` |
| `name` | Från PDF:en | De två första namnen i kommunens lista utan förbehåll, plus "m.fl." |
| `day` | "Tisdag, jämn vecka" | "Måndag, ojämn vecka", skrivet på samma sätt |
| `label` | "Trakt 7" | Ingen. Säter har inga nummer, och vi hittar inte på några. `label` är därför valfri, och utan den visas inget märke. |

## Data

- `data/sater/2026/schedules.json` har vecka 45–53, alltså 2026-11-02 till 2027-01-03, som kommunen har publicerat dem. Tidigare datum läggs inte in, och datum efter vecka 53 räknas inte fram.
- Ojämn vecka har hämtning vecka 53 och skulle få nästa vecka 1. Vad som gäller där är okänt, och efter 2027-01-03 visar sidan `emptyScheduleNote` tills fortsättningen är inlagd.
- `note` säger att schemat gäller villa och fritidshus, att kärlen ställs ut senast 05.00 och att hämtning sker även på helgdagar om man inte får besked om något annat.

### Vecka 1–12 2027 (tillagt 2026-12-31)

- `data/sater/2027/` har 2027-01-04 till 2027-03-28, som kommunen publicerade dem 2026-12-18. Datum efter vecka 12 räknas inte fram.
- **Veckorna byter plats.** 2026 har 53 veckor, så områdena med ojämn vecka får jämn vecka 2027, och tvärtom. Hämtningarna fortsätter var 14:e dag över årsskiftet.
- **Id:na är oförändrade**, eftersom områdena är desamma: `ojamn-mandag` har alltså jämn vecka 2027. Id:t syns bara i adressen. `day` visar det som gäller.
- Kommunens lista med namn är oförändrad sedan 2026-11-02 (kontrollerad namn för namn).

## Sökning

`places` visas på sidan och är också sökord. Därför gäller:

- **Namn med förbehåll söks också utan det.** "Forsbo" är en hel term i ett område och "Forsbo – del av" i ett annat. Exakta träffar utesluter andra områden, så utan åtgärd skulle "Forsbo" dölja det andra området och ge fel hämtdag. Områdena med förbehåll har därför namnet som sökord (`searchTerms`). Det gäller Arkhyttan, Forsbo, Hysta, Landa och Lövåsen (Silvbergs-Lövåsen).
- **Undantag får inte bli sökord.** "Åsen (förutom Falkgränd och Dahlanders väg)" skulle göra Falkgränd sökbar till just det område den inte ingår i. Platsen är därför "Åsen", och undantaget står i `otherDays`.
- **Inkluderade gator är sökord.** "Mora by (inklusive Postvägen)" står kvar, och Postvägen ligger också i `streets`, så att "Postvägen 5" fungerar.
- **Småord går inte att söka på.** Listan i `src/domain/search.ts` utökas med "del", "av", "om" och "by", eftersom de finns i Säters namn.

## Generella ändringar

- **Kommunens namn i löpande text:** `kommun.replace(/ kommun$/, '')` ger "Välj område i Säters". Namn som slutar på s behåller nu hela namnet ("Säters kommun", "Borås kommun"), och övriga kortas som förut ("Avesta").
- **Rubriken i AreaInfo:** "Vissa gator i tätorten har en annan hämtdag" gäller bara Avesta. Den blir "Vissa gator har en annan hämtdag". Ändringen avviker från designen och behöver godkännas.

## Utanför

- Att räkna ut område från adress, koordinater eller kartor. Mätt 2026-11-04 med områdenas punkter i OpenStreetMap har 31 % av adresserna ett område med annat schema högst 500 meter längre bort än det närmaste. Facit finns bara bakom BankID, så felen går inte att mäta.
- Flerbostadshus och ministationer, som listan inte gäller.

## Tester

`scripts/sater-data.test.ts` kontrollerar datan mot kommunens veckotabell och antalet namn per område, och kör sökreglerna ovan mot det byggda indexet.

## Lansering

1. Säter visas på sajten sedan 2026-11-04, före schemat efter vecka 53.
2. Be kommunen om schemat efter vecka 53, och om vad som gäller vecka 1 och vad sommarhämtningen innebär för schemat.
3. Lägg in fortsättningen och kontrollera att områdena är oförändrade.
4. Utöka hjälptexten i Homey och Home Assistant, som bara nämner Avesta, med respektive releaseskript.
