# Spec: Gagnef, Leksand, Rättvik och Vansbro (Dala Vatten och Avfall)

Status: byggd, 2026-11-17. Gagnef och Vansbro syns i besöksstatistiken för kommunsidorna. Leksand och Rättvik följer med, eftersom samma bolag publicerar dem på samma sida.

## Bakgrund

Dala Vatten och Avfall (DVAA) sköter sophämtningen i Gagnef, Leksand, Rättvik och Vansbro. Sidan [Sophämtningsschema](https://www.dalavattenavfall.se/avfall-och-atervinning/sophamtningsschema.html) har en tabell per kommun för helårskunder med egna kärl. Kontrollerat 2026-11-17:

- **En rad per trakt:** nummer, veckodag, jämn eller udda vecka, byar och gator, och fyra kolumner med datum för 2026: matavfall (var 14:e dag), restavfall, plastförpackningar och pappersförpackningar (var 6:e vecka, förskjutna två veckor från varandra). Gagnef och Leksand har 10 trakter, Rättvik 8 och Vansbro 7.
- **Hämtning också på helgdagar:** tabellerna har tömningar på juldagen och nyårsdagen.
- **Ingen koppling adress → trakt** är publik. Den finns bara i appen Mitt DVA och på Mina sidor.
- **Fritidshus** (maj–september) finns inte i tabellerna, bara i appen.
- **Bara 2026 var publicerat då.** Schemat för 2027 finns sedan december 2026, se nedan.
- Domänen `dalavattenochavfall.se` är en parkerad sida. Rätt adress är `dalavattenavfall.se`.

## Beslut

- **Statiska källor med områdesval**, som Säter: `dvaa-gagnef`, `dvaa-leksand`, `dvaa-rattvik` och `dvaa-vansbro`, en per kommun, med `selection: 'area'`. Id:na får aldrig ändras.
- **Områdenas id** följer dag och vecka (`jamn-tisdag`, `udda-fredag`), som i Säter, inte traktens nummer. Dag och vecka är unika i varje kommun. Numret står i `label` ("Område 1") och i `searchTerms` ("trakt 1").
- **Platserna** räknas upp som källan gör det. Gator (slutar på -vägen, -väg eller -gatan) läggs i `streets`. Utskrivna förkortningar: "Vansbro C" blir "Vansbro centrum", "RV 70" blir "riksväg 70", och "Norr och Söder | Bergsäng" blir "Norr och Söder Bergsäng". "Hedslund/Nyheden" blir två platser.
- **Delade namn:** är en plats i ett område slutet på en plats i ett annat ("Tjärna" och "Nedre Tjärna", "Heden" och "Övre Heden"), får det andra området det korta namnet i `searchTerms`. Annars döljer den exakta träffen det. Gäller Heden och Tällberg i Leksand, Boda i Rättvik och Tjärna i Gagnef.
- **Datumen** skrivs in som källan anger dem, utan framräkning. Ett datum i januari efter ett senare datum hör till nästa år ("1 januari" sist i listan är 2027-01-01).
- **Källans skrivfel rättas,** när datumet strider mot både traktens veckodag och fraktionens steg, och rätt datum är entydigt:

| Kommun | Trakt | Fraktion | Källan | Rättat |
|---|---|---|---|---|
| Gagnef | 8 (fredag) | Restavfall | 10 mars (tisdag) | 10 april |
| Gagnef | 8 (fredag) | Plast | 1 december (tisdag) | 1 januari 2027 |
| Gagnef | 10 (torsdag) | Matavfall | 28 januari, före 22 januari | 8 januari |
| Leksand | 7 (tisdag) | Restavfall | 24 december, mellan 13 januari och 7 april | 24 februari |
| Leksand | 8 (onsdag) | Restavfall | 6 april (måndag) | 6 maj |
| Vansbro | 2 (tisdag) | Papper | 7 februari (lördag) | 17 februari |

  Testerna kontrollerar veckodag och steg för alla trakter, så ett nytt skrivfel i nästa års schema syns. Bara rättningen för Gagnef trakt 8 (plast) ligger i framtiden.
- **Källornas text:** `areaNotice` säger att besökaren väljer trakten själv och att schemat inte gäller fritidshus. `emptyScheduleNote` säger att nästa års schema inte är publicerat än och hänvisar till appen.

## Schemat för 2027

Inlagt 2026-12-31. Källan har nu en sida per kommun (`…/sophamtningsschema/sophamtningsschema-<kommun>-2027.html`), uppdaterade 2026-12-16 och 2026-12-21.

- **Områdena är oförändrade:** samma trakter, nummer och orter, jämförda namn för namn med källan.
- **Jämn och udda vecka byter plats,** eftersom 2026 har 53 veckor. Hämtningen är fortfarande var 14:e dag. Id:na är låsta, så `jamn-tisdag` har udda vecka 2027. Bara texten i `day` och schemats namn ändras.
- **Glas är nytt:** var 12:e vecka, vardagen efter att plasten har tömts. Ofärgat glas läggs i det tömda kärlet för plast och färgat i kärlet för matavfall. Datumen är desamma för båda, så de blir en hämtning med fraktionen `glas`. Schemats `note` förklarar det.
- **Delade datum:** dagen då ett område har glas har ofta ett annat område sin vanliga tömning. Bygget tillåter det bara för hämtningar med enbart glas. Arket Hitta område väljer inget område en sådan dag, och API:t ger alla (`docs/specs/2026-11-06-omrade-via-tomning.md`).
- **1 januari 2027** ligger kvar i 2026 års filer, så 2027 börjar 4 januari.
- **Fel hos källan:**

| Kommun | Trakt | Källan | I Sopor |
|---|---|---|---|
| Leksand | 1 | Papper slutar 25 oktober | 6 december tillagt, enda tömningen av matavfall utan en andra fraktion och rätt enligt steget |
| Leksand | 3 | Plast slutar 27 oktober | 8 december tillagt, av samma skäl |
| Gagnef | 2 | Rubriken säger jämna veckor | Udda, som datumen |
| Leksand | 10 | Rubriken säger udda veckor | Jämn, som datumen |

- **Osäkert:** i Gagnef trakt 2, Rättvik trakt 3 och Vansbro trakt 2 börjar glaset i mars eller april, fast steget också ger en hämtning 6 eller 7 januari. Det kan vara avsiktligt, så Sopor följer källan.

## Ett kommunnamn betyder kommunen

Leksand har en by som heter Stockholm. Sökningen "Stallgatan 5, Stockholm" visade därför Leksands områdesval. `namesSource` följer nu samma regel som `sourcesAtPlace`: är platsen ett kommunnamn gäller bara källor i den kommunen. Det rättar också "Leksand", som tidigare inte kändes igen som Leksands kommun (genitiv-s). Sajtens sökning och API v1 (`/omraden?plats=`) använder regeln.

## Test

- `src/data/dvaa.test.ts`: alla fyra kommunernas filer, veckodag och steg per fraktion, områdenas id och rättningarna.
- `namesSource` i `src/data/street-index.test.ts`, och testet "ger ingen rad för områdesval när platsen är en annan" i `src/providers/area-search.test.ts` med Sveriges orter.
