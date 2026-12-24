# Spec: Skaraborg (Avfall & Återvinning Skaraborg)

Status: byggd, 2026-12-24. En användare i Skövde efterfrågade kommunen per mejl.

## Bakgrund

Kommunalförbundet Avfall & Återvinning Skaraborg (A&ÅS) hämtar i Essunga, Falköping, Grästorp, Gullspång, Götene, Hjo, Karlsborg, Mariestad, Skara, Skövde, Tibro, Töreboda och Vara. Sidan [Se tömningsdagar för sophämtning](https://avfallskaraborg.se/sophamtning/se-tomningsdagar-for-sophamtning/) har en öppen adressökning utan inloggning, byggd på Avfallsapp/Nova.

Avfallsapp hoppades över i beslut 5 i `docs/plans/2026-11-03-fler-kommuner.md`, eftersom sökningen krävde en låtsad mobil enhet. Det behövs inte här: sidan skickar ett fast app-id och en fast token, och ingen adress kopplas till någon enhet.

Kontrollerat 2026-12-24, med Sopors User-Agent och sidans två huvuden:

```
GET  https://gullspang.avfallsapp.se/api/nova/v1/next-pickup/search?address=Storgatan 14
→ {"Falköping":[{"address":"Storgatan 14","zip_city":"Falköping","plant_number":"<krypterat>","type":"Sophämtning","addressType":"next-pickup"}, …], "Grästorp":[…]}

POST …/next-pickup/address?plant_id=<krypterat>
→ {"address":"Storgatan 14","city":"Falköping","plant_id":"…","bins":[{"type":"Brännbart","pickup_date":"2026-12-30","formatted":"30 december"}, …]}
```

- **Utan token** svarar tjänsten 401 (eller 500 utan `Accept: application/json`), utan app-id 400.
- **`plant_number` är nytt i varje svar**, också för samma adress. Det går inte att använda i ett id.
- **Bara nästa tömning per kärl**, utan frekvens. Av 273 kärl på 122 adresser i 40 orter hade inget ett passerat datum. Senaste datumet låg knappt sex veckor fram.
- **Sökningen** matchar på början av adressen, oavsett versaler. Orten, dubbla mellanslag och "14A" (källan skriver "14 A") ger inga träffar. Utan träffar är svaret `[]`, inte `{}`.
- **Cirka en halv procent av adresserna har flera hämtställen** (75 av 13 461), högst tre. En del har olika dagar, och inget stabilt skiljer dem åt.
- **Avfallstyper:** Brännbart, Matavfall, Matavfall/Restavfall, Plast, Kartong, Plast/Kartong, Metall, Färgat glas, Ofärgat glas och Returpapper.

## Beslut

- **Undantag från regel 4** (Jesper, 2026-12-24). Regeln utesluter apptoken. Den här token hör till den öppna webbsökningen, som alla besökare använder utan inloggning. **Vill A&ÅS inte att Sopor använder tjänsten tas källan bort.** Andra kunder hos Avfallsapp omfattas inte.
- **Token står aldrig i repot.** Den läses ur sidan, sparas i minnet i sex timmar och läses om en gång om tjänsten svarar 400 eller 401.
- **Källan:** `skaraborg`, med källtypen `{ system: 'skaraborg' }`. Id:t får aldrig ändras.
- **Adress-id:** `storgatan-14_falköping-gcr181`, som EDP med en hash av gatan och orten. Formatet får aldrig ändras (regel 3), och ett test låser det. Rättar källan en stavning ändras id:t, och då ger uppslaget 502, inte 404.
- **Flera hämtställen på samma adress blir en adress med allas tömningar.** Tömningar som inte är lika för alla får en varning. Alternativet, ett val per hämtställe, skulle kunna byta plats mellan två anrop och ge fel dag i en prenumeration.
- **Uppslaget** söker på gatan i id:t. Id:t tappar skiljetecken, så utan träff provas "S:t" och sedan bara bokstäverna i början.
- **Bara källans egna datum.** Kalendern har alltså nästa tömning per kärl och uppdateras när källan gör det, som för Uddevalla.
- **Postorter** som finns i flera av kommunerna i OpenStreetMap, eller saknas där, pekas ut i registret.

## Ta bort källan

Ta bort raden i `src/sources/index.ts`, `src/server/skaraborg.ts` med test, grenarna i `handlers.ts` och `lookup.ts`, kontrollen i `scripts/` och de 13 kommunernas filer i `data/osm/`.
Skriv in kommunerna i tabellen i `docs/kommuner/hitta-kommunens-data.md`.

## Bevakningen

`checkSkaraborgSource` i `scripts/source-checks.ts`, med samma lägen som de andra. Ändras sidan så att nyckeln inte går att läsa blir läget `nytt-format`.
