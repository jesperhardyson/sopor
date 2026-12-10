# Spec: Ändrade områden

Status: godkänd 2026-12-10.

## Bakgrund

Källor med områdesval (Avesta, Säter och Dala Vatten och Avfall) låter besökaren välja sitt område själv. Valet hänger kvar på många ställen: en kalenderprenumeration på `/ics/<källa>/<område-id>.ics`, ett sparat område i webbläsaren, en enhet i Home Assistant eller Homey och ett hushåll i appen Sophämtning. Område-id får aldrig ändras eller återanvändas (regel 3 i `AGENTS.md`).

Källan kan ändra områdena. `docs/kommuner/lagga-till-kommun.md` säger att ett område som delas eller slås ihop ska få ett nytt id, och att det gamla id:t ska visa ett meddelande om att välja område igen. Det meddelandet är inte byggt.

I december 2026 ritade Avesta Vatten om trakterna för 2027 (#180). Numren och veckodagarna är kvar, men nästan alla byter mellan jämn och udda vecka, och orter har flyttats mellan trakterna. Jularbo, Kaplansgården och Mästerbo går till exempel från trakt 8 till trakt 3, och Baggbo och Djäknehyttan går från trakt 1 till trakt 8. Id:na behölls, och källmeddelandet `nya-trakter-2027` ber alla i Avesta att kontrollera sitt område. Det som saknas är att den som har flyttats rullar vidare på fel datum, och att inget pekar ut just deras område. Avesta skriver att trakterna kan ändras även under året.

## Mål

- Den som har valt ett område som ändras får veta det där schemat visas: på webben, i kalendern, i API:t, i Home Assistant, i Homey och i Sophämtning för iOS och Android.
- Bara de som berörs knuffas. Ett meddelande om en ändring hamnar bara på de områden som ändras.
- Ändringen märks innan den börjar gälla, så att man hinner välja om.
- Två fall hanteras:
  - **(a) Ett område läggs ner, delas eller slås ihop.** Det gamla id:t får efterföljare med nya id. Användaren ska **bekräfta** ett nytt område.
  - **(b) Orter flyttas mellan områden men id:t behålls**, som i Avesta 2027. Det räcker med en **ruta** per område som säger vilka orter som har flyttat in och ut.
- Rutinen i checklistan blir att fylla i vad källan ändrade. Bygget gör resten och fångar misstagen.

## Inte mål

- Att räkna ut någons område. Sopor vet inte var någon bor, och en ort som flyttar delar id med resten av området.
- Att flytta någons prenumeration automatiskt. Kalenderlänken pekar på id:t, och vi kan varken ändra den eller se vem som har den.
- Ändringar som bara gäller hämtdatum. De kommer redan med det nya årets `schedules.json`.
- Nya komponenter som kräver ändrad design. Designen kan inte ändras just nu (Pencil gratisversion), så webben återanvänder `SourceMessages`, områdesraderna från `AreaPage` och flödet för Byt område.

## Får inte hända

- Ett nedlagt id ger 404. Då ger integrationerna upp (Home Assistant skapar `address_gone`) och kalendrar töms. Det gamla id:t svarar alltid 200.
- Någon får datum för en efterföljare som kanske inte är deras. Efter bytesdagen har det gamla id:t inga hämtningar alls.
- Befintliga klienter går sönder, eller ett befintligt fält byter betydelse (Stabilitet i v1 i `docs/api.md`).
- Appen tjatar. Högst en notis per ändring och område, och ingen notis till den vars område inte ändras.
- Ett nedlagt id försvinner när nästa år läggs in.

## Tillvägagångssätt

Övervägda:

- **1. Ändringarna som data i en fil per källa, för alla år (valt).** `data/<källa>/omradesandringar.json` listar varje omläggning. Bygget gör om den till meddelanden per område, efterföljare, slutdatum och en kalenderhändelse, och kontrollerar att allt hänger ihop. Filen ligger utanför årsmapparna, så nedlagda id lever vidare när ett nytt år läggs in. Nackdelen är en ny filtyp och att texterna genereras och blir likadana för alla källor.
- **2. Handskrivna meddelanden per område.** `SourceMessage` får `areas: string[]` och skrivs för hand, och nedlagda områden får `replacedBy` i `omraden.json`. Det är mindre att bygga nu, men varje års `omraden.json` skulle behöva bära de nedlagda områdena för alltid, och inget fångar en flyttad ort som saknar meddelande.

Jesper valde 1. För fall (a) valde han bekräftelse och för fall (b) en ruta. Det gamla id:ts schema slutar vid bytet, och kalendern får händelsen "Välj område igen" på bytesdagen.

## Ändringsfilen

`data/<källa>/omradesandringar.json`, valfri. Formatet blir `AreaChangesFile` i `src/data/static-format.ts`.

```json
{
  "changes": [
    {
      "id": "2027",
      "date": "2027-01-01",
      "publishedOn": "2026-12-09",
      "moved": [
        { "place": "Jularbo", "from": "trakt-8", "to": "trakt-3" },
        { "place": "Baggbo", "from": "trakt-1", "to": "trakt-8" }
      ],
      "retired": []
    }
  ]
}
```

Ett exempel på fall (a), där område 4 delas i två nya:

```json
{
  "id": "2028-delning",
  "date": "2028-01-01",
  "publishedOn": "2027-12-01",
  "moved": [],
  "retired": [{ "id": "trakt-4", "replacedBy": ["trakt-4-norr", "trakt-4-soder"] }]
}
```

- `id` är ändringens id, gemener, siffror och bindestreck, unikt inom källan och **återanvänds aldrig**. Det ingår i meddelandenas id.
- `date` är dagen då ändringen börjar gälla, oftast det nya schemats `validFrom`.
- `publishedOn` är dagen då meddelandet börjar visas. Den sätts till dagen då ändringen läggs in, så att man hinner välja om.
- `moved` är orter som flyttar. `place` skrivs som källan skriver den, och tydliggörs vid behov ("Stora Dicka norr om Dickasjön"). `from` och `to` är område-id. Listan skrivs för hand från källans schema och räknas **inte** fram ur `places`. Källan byter stavning och delar orter, så en jämförelse av listorna ger mest brus (Avesta 2027: "Askön" blev "Askö" och "Stora Dicka" delades i tre).
- `retired` är områden som läggs ner. `replacedBy` är efterföljarnas id, ett eller flera.

Byggskriptet stoppar om:

- `from`, `to` eller ett id i `replacedBy` inte finns som område i något år, eller om `to` inte finns i det år som `date` hör till.
- Ett nedlagt id finns i ett års `omraden.json` vars schema börjar på eller efter `date`, eller har hämtningar från och med `date`.
- Ett id läggs ner två gånger, eller ändringens `id` förekommer två gånger.
- `publishedOn` ligger efter `date`.

## Vad bygget gör av filen

### Fall (b): ruta per område

För varje ändring och varje område som orter flyttar till eller från skapas ett meddelande av samma typ som källans `messages` (`SourceMessage`), men det gäller bara det området:

- `id`: `omrade-<ändringens id>-<område-id>`, till exempel `omrade-2027-trakt-8`. Det krockar inte med källans egna meddelanden, eftersom de testas mot prefixet `omrade-`.
- `title`: "Orter har flyttat till eller från området" (högst 60 tecken).
- `text`: "Från 1 januari 2027 hör Jularbo, Kaplansgården och Mästerbo till område 3. Baggbo och Djäknehyttan har flyttat hit från område 1. Bor du på någon av orterna, välj område igen." Delarna med flyttat ut och flyttat in tas bara med när de finns. Grannområdet skrivs med sitt `label` från det nya året, eller med sitt namn när `label` saknas. Över 400 tecken kortas listorna med "med flera", och texten hänvisar då till områdessidan.
- `url`: ingen. Webben och apparna länkar till områdessidan på egen hand.
- `validFrom`: `publishedOn`. `validTo`: `date` + 90 dagar, inom 183-dagarsregeln. *Claudes förslag.*

### Fall (a): nedlagt område

För varje nedlagt område:

- **Meddelande** `omrade-<ändringens id>-<område-id>` med titeln "Välj nytt område" och texten "Från 1 januari 2028 delas område 4 i område 4 norr och område 4 söder. Välj ditt nya område." Texten är densamma före och efter `date`, så att inget behöver byggas om på bytesdagen. Det gäller från `publishedOn` till `date` + 365 dagar (`validTo` är ett obligatoriskt datum i v1, och ett påhittat slutdatum som `9999-12-31` skulle synas i Home Assistant). Efter det driver `area.replacedBy` valet i de nya apparna, och en äldre app har ändå inga hämtningar att visa. 183-dagarsregeln gäller bara källans handskrivna meddelanden. *Claudes förslag.*
- **Schemat slutar** dagen före `date`. Inga hämtningar läggs in från och med `date`, och `schedule.until` blir dagen före `date` med `reason` "Området är nedlagt. Välj ett nytt område."
- **Kalendern** får en heldagshändelse på `date`: SUMMARY "Sopor: välj område igen", och i DESCRIPTION meddelandets text och länken till det gamla id:ts sida på sajten. UID följer formatet `<område-id>-<datum>@sopor.hardyson.se`. Det kan inte krocka, eftersom det inte finns några hämtningar på `date`.
- Området tas bort från listan på områdessidan och från sökningen från och med `date`. Före `date` finns det kvar, märkt med meddelandet.
- **Efterföljare med bara en föregångare ärver dess hämtningar före `date`.** När ett område delas har alla i efterföljarna hört till det gamla området, så den som byter i förväg tappar inga hämtningar fram till bytet. En efterföljare med flera föregångare (sammanslagning) ärver ingenting, eftersom vi inte vet vilken av dem hushållet kommer från. Den börjar på `date`, och webben och apparna säger det vid valet: "Det nya området har hämtningar från 1 januari 2028. Byt på eller efter den dagen, eller behåll kalendern för det gamla området till dess." *Claudes förslag.*

### Allt som beror på datum räknas när svaret skapas

Sajten byggs bara vid deploy, och ingen schemalagd ombyggnad finns. Därför bär byggd data datumen (`publishedOn`, `date`, `retiredOn`, `replacedBy`), och "i dag" i `Europe/Stockholm` avgör när svaret skapas eller sidan visas: vilka meddelanden som gäller, om `replacedBy` syns och om området listas. Det som byggs in i kalenderfilen beror bara på tömningens datum och bytesdagen, aldrig på dagens datum, precis som för källans meddelanden i dag. Nedlagda områden ligger alltså kvar i `AreasIndexFile` och `addresses.json` för alltid, med sina datum. *Claudes förslag.*

Meddelandena läggs i kalenderfilens tömningar inom sin period, som källans meddelanden gör i dag (`src/domain/ics.ts`).

**Tillägg 2026-12-10:** I fall (b) räcker inte texten i tömningarnas beskrivning, eftersom nästan ingen läser den. Den första tömningen från `date` i varje område med flyttade orter får därför tillägget " – kontrollera ditt område" i rubriken och i påminnelsen. Påminnelsen är det som syns som notis i telefonen. Det blir ingen egen händelse, eftersom en händelse samma dag som en tömning skulle få samma UID (`<område-id>-<datum>`).

## API v1

Alla ändringar lägger till. Inget befintligt fält byter form eller betydelse.

- `GET /api/v1/adress/{källa}/{id}`: `messages` får också områdets genererade meddelanden som gäller i dag, sorterade som i dag. **Det gör att alla befintliga klienter visar och notifierar om ändringen utan ny version.**
- `area` får två fält, båda `null` när området inte läggs ner:
  - `retiredOn`: `date` för det nedlagda området.
  - `replacedBy`: lista med efterföljarna, var och en `{ "id", "name", "label", "day", "url" }`. `url` är efterföljarens `/api/v1/adress`-adress, samma form som i `/sok`. `day` och `label` tas från det år efterföljaren börjar gälla.
  - Fälten sätts från `publishedOn`, så att apparna kan erbjuda valet innan bytet.
- `GET /api/v1/omraden`: `area` får samma två fält. Nedlagda områden kommer inte med från och med `date`.
- `GET /api/v1/kallor` och `/sok` ändras inte. Ett områdes meddelanden hör till området, inte till källan.
- `openapi.json`, `docs/api.md` och kontraktstestet uppdateras. Kontraktstestet täcker ett vanligt område, ett område med en flytt och ett nedlagt område före och efter `date`.

`docs/api.md` får ett avsnitt "När ett område ändras": visa `messages` som i dag. Är `area.replacedBy` inte `null`, erbjud ett val bland efterföljarna och byt den sparade adressen till den valda efterföljarens `url`. Det gamla id:t svarar 200 för alltid, men har inga hämtningar efter `retiredOn`.

## Webben

- **Resultatsidan** (`ResultPage`): områdets meddelanden visas i `SourceMessages` tillsammans med källans. För ett nedlagt område visas efterföljarna under meddelandet som områdesrader, i samma stil som på `AreaPage`. Valet går genom det befintliga flödet Byt område: `replaceSaved` och `moveChoices` och påminnelsen "Har du lagt till det gamla området i din kalender? Ta bort det och lägg till det nya."
- **Sparade områden** (`SavedList`): ett sparat område som läggs ner märks med texten "Välj nytt område", och raden leder till resultatsidan. Det kräver att adressindexet vet vilka områden som läggs ner. Bygget lägger då till det i områdets post i `addresses.json`.
- **Områdessidan** (`AreaPage`): ett område med en ändring på gång visar en rad om det under hämtdagen ("Orter har flyttat in eller ut från 1 januari", eller "Läggs ner 1 januari, se område 4 norr och område 4 söder"). Från och med `date` visas inga nedlagda områden.
- **Sparade gatuval** (`AreaChoice`): ett val som pekar på ett nedlagt område tas inte bort. Raden i sökningen visar "Ditt val · Området läggs ner" och leder till resultatsidan.
- Bekräftelsen på webben är själva bytet: när den sparade adressen pekar på efterföljaren finns inget kvar att visa. Inget nytt sparas.

## Home Assistant

Version 0.5.0 (`integrations/home-assistant/scripts/release.py`).

- Fall (b) fungerar redan i 0.4.0: områdets meddelanden kommer i `messages` och blir ärenden under Reparationer (`_sync_message_issues`).
- Fall (a): när `area.replacedBy` inte är `null` skapas ett ärende som går att åtgärda (`is_fixable=True`, `area_retired_<entry_id>`). Reparationsflödet visar efterföljarna som val, med namn, områdesnummer och hämtdag. Valet skriver den nya `url` och titeln till config entry och laddar om den. Ärendet försvinner när adressen inte längre har `replacedBy`.
- Ärendet för meddelandet om nedläggningen och ärendet för valet beskriver samma sak. Ärendet för meddelandet visas inte när ärendet för valet finns, så användaren ser ett ärende och inte två.
- `reconfigure` finns redan och fungerar som reserv.

## Homey

Nästa minor-version (1.5.0) via `npm run release`. Den byggs på `main` och skickas till granskning först när 1.4.1, som ligger som utkast, har avgjorts. Fall (b) fungerar redan i 1.4.1.

- Fall (b) fungerar redan: `messages` blir enhetsvarning och flow-kort.
- Fall (a): när `area.replacedBy` inte är `null` sätts varningen "Området läggs ner, välj nytt område under Reparera". Drivrutinen får `onRepair` med en lista över efterföljarna. Valet uppdaterar enhetens sparade `url` och namn och hämtar schemat på nytt.
- Om Homey inte stöder en egen lista i reparationen, gör byggaren om parningens listvy för det.

## Sophämtning (iOS och Android)

Byggs i repot `jesperhardyson/Sophamtning`, mot `main`. Den här specen beskriver kontraktet, och den delen av planen genomförs i det repot.

- **Notisen kräver ingen ny version.** Båda apparna skickar en lokal notis i bakgrunden när `/adress` har ett meddelande-id de inte har sett (`noteSourceMessages`, en gång per källa och id, när reglaget "Meddelanden från källan" är på). Områdesmeddelandena finns bara i `/adress` för de områden som berörs, så bara de hushåll som har en ändring på gång får notisen, och den kommer vid `publishedOn`, före bytet. Den som har två sparade områden som båda berörs får två notiser, en per område.
- Kortet för meddelandet visas också utan ny version.
- Fall (a) kräver en ny version: när `area.replacedBy` inte är `null` får kortet en knapp, "Välj nytt område", som visar efterföljarna. Områdesmeddelandets id är unikt per område, så kortet hör till de sparade adresser vars `/adress`-svar hade meddelandet. Byggaren i Sophamtning-repot bestämmer exakt hur. Planen här har bara en överlämning med kontraktet och vad som ska vara uppfyllt. Arbetet planeras i det repot. Valet ersätter adressens `url` i hushållet och behåller namnet användaren har gett den. Kortet går inte att stänga förrän användaren har valt.
- Avkodningen ger `replacedBy` och `retiredOn` värdet `null` när de saknas, så att appen fungerar mot ett äldre API.

## Ordning och samordning

1. **API och data** först: ändringsfilen, bygget, API-fälten och kalendern, i en PR utan Avestas data.
2. **Avestas ändringsfil** i en egen PR direkt efter. Claude tar fram listan över flyttade orter ur Avestas PDF för 2027 (källan står i `data/avesta/2027/schedules.json`), och Jesper granskar den. `publishedOn` blir dagen den slås ihop. Bytet sker 2027-01-01, så steg 1 och 2 är brådskande. Fall (b) når då alla klienter direkt.
3. **Webben**: resultatsidan, sparade områden och områdessidan.
4. **Home Assistant 0.5.0**, **Homey 1.5.0** och **Sophämtning**. De är oberoende av varandra och kan göras parallellt. Inget av dem behövs för att fall (b) ska fungera.
5. Ingen källa får lägga ner ett område (fall a) förrän steg 1 och 3 är ute. Apparna klarar det utan sina nya versioner: de visar meddelandet och får sedan inga fler hämtningar, men erbjuder inget val.

## Avesta 2027

- `data/avesta/omradesandringar.json` med ändringen `2027`, `date` `2027-01-01` och de orter som verkligen har flyttat. Listan tas fram för hand ur PDF:en för 2027 och granskas av Jesper innan den läggs in. Ett namn som bara har bytt stavning är ingen flytt.
- Listan tas fram av Claude och granskas av Jesper i en egen PR (se Ordning och samordning).
- `nya-trakter-2027` ligger kvar oförändrat. Det gäller alla i Avesta, eftersom nästan alla byter mellan jämn och udda vecka. De nya meddelandena gäller bara de områden som har orter som flyttat.
- Inget område läggs ner.

## Rutin i checklistan

`docs/kommuner/lagga-till-kommun.md` uppdateras:

- Punkten om delade och sammanslagna områden ("Meddelandet är inte byggt än") ersätts med: lägg till området under `retired` i `data/<källa>/omradesandringar.json` med efterföljarna, och låt det gamla id:t vara kvar i tidigare års `omraden.json`.
- Punkten om flyttade orter i Uppdatera årets schema ersätts med: skriv in varje ort som flyttar under `moved`, för hand ur källans schema. Lägg bara ett meddelande i `messages` om det gäller hela källan.
- En ändring mitt i året: ett nytt år läggs inte in. Lägg ändringen i filen och det nya schemat i årsmappen enligt hur källan publicerar det. Byggaren bestämmer hur en ändring mitt i året ska ligga i årsmapparna (se Kvar till byggaren).
- Formatet beskrivs under Dataformatet.

## Kvar till byggaren

- Exakta ordval i de genererade texterna, inom reglerna ovan.
- Hur bygget lägger in nedläggningen i `addresses.json` och `AreasIndexFile`.
- Hur en ändring mitt i året ska ligga i årsmapparna, om det inte går att lägga den som ett nytt `schedules.json` med `validFrom`.
- Vyn för reparationen i Homey.
