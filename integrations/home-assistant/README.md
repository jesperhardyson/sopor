# Sophämtning för Home Assistant

Anpassad integration (custom component) som visar sophämtningen för en adress: sensorer, en kalender och en händelse när schemat ändras. Specen finns i `docs/specs/2026-11-01-sopor-home-assistant.md`.

Integrationen ligger i `custom_components/sopor/` i repots rot, eftersom HACS bara läser den platsen. Tester, verktyg och den här filen ligger i `integrations/home-assistant/`. Den använder bara det publika API:t (`https://sopor.hardyson.se/api/v1`) och importerar ingenting från repots `src/`.

## Installation via HACS

Har du HACS installerat räcker det att trycka här, så öppnas HACS i din egen Home Assistant med Sophämtning ifyllt:

[![Öppna i HACS i din Home Assistant](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=jesperhardyson&repository=sopor-home-assistant&category=integration)

Eller för hand:

1. Sök upp *Sophämtning* i HACS, ladda ner den och starta om Home Assistant.
2. Gå till *Inställningar → Enheter och tjänster → Lägg till integration*, välj *Sophämtning* och sök upp adressen.
   - Skriv gata och husnummer, gärna med ort efter ett komma, till exempel `Storgatan 2, Uppsala`.
   - Är det många träffar får du först välja ort, sedan adress.
   - I Avesta och Säter väljer du område. Skriv orten efter gatan, så får du välja bland kommunens områden om adressen inte finns. Länken i steget visar vilka platser som ingår i områdena.

HACS läser versionen från senaste GitHub-releasen i `jesperhardyson/sopor-home-assistant`, en spegling av integrationen som uppdateras vid varje release.

## Entiteter

En enhet per adress, med adressen som namn.

| Entitet | Typ | Visar |
|---|---|---|
| En per avfallstyp | sensor (datum) | Nästa hämtning av typen, eller okänt när inget väntar. Attribut: `beraknat` (datumet är inte bekräftat) och `avvikelse` (källans förklaring, `null` när det inte finns någon avvikelse) |
| Nästa hämtning | sensor | Till exempel "Plast & metall – om 4 dagar". Attributet `meddelanden` listar källans meddelanden som gäller i dag, var och ett med `id` (ändras aldrig), `rubrik`, `text`, `lank` (`null` när källan inte har någon sida om saken) och `till` (sista dagen). Tom lista när inget gäller |
| Dagar kvar | sensor (dagar) | Dagar till nästa hämtning av någon typ |
| Hämtas i dag | binär sensor | På om något hämtas i dag. Attributet `avfallstyper` listar typerna med komma emellan, och är en tom sträng när inget hämtas |
| Hämtas i morgon | binär sensor | Som ovan, för i morgon |
| Hämtschema | kalender | En heldagshändelse per hämtningsdag, med typernas namn som titel |
| Schemat ändrades | händelse | Typen `andrat`, med `avfallstyp`, `text`, `tidigare`, `nytt` och `orsak` |

- Datumsensorerna följer vad adressen har. Tillkommer eller försvinner en avfallstyp hos källan läggs sensorn till eller tas bort.
- En avfallstyps sensor får sitt namn när den skapas. Byter källan namn på typen senare behåller sensorn det gamla namnet, tills du byter namn på den själv eller tar bort och lägger till integrationen igen.
- "I dag" räknas alltid i `Europe/Stockholm`, oavsett Home Assistants tidszon. Texter som integrationen räknar fram följer Home Assistants språk: svenska om det är `sv`, annars engelska. Avfallstypernas namn är alltid svenska.

## Meddelanden från källan

Ibland har källan ett tillfälligt besked, till exempel att hämtrutterna läggs om och att schemat kan bli fel. Medan det gäller:

- står det i attributet `meddelanden` på sensorn *Nästa hämtning*,
- och visas som ett ärende under *Inställningar → Reparationer*, med källans text och länk. Ett ärende per meddelande, även om du har flera adresser hos samma källa.

Väljer du *Ignorera* på ärendet kommer samma meddelande inte tillbaka. Ärendet försvinner av sig självt efter sista dagen, och när du tar bort den sista adressen hos källan.

### När ditt område läggs ner

I kommuner där du väljer område kan ett område läggas ner, delas eller slås ihop med ett annat. Då får du ärendet *Området läggs ner* under Reparationer. Välj *Åtgärda* och sedan vilket av de nya områdena du hör till. Integrationen byter till det nya området och behåller dina dolda avfallstyper. Integrationen väljer aldrig åt dig, eftersom Sopor inte vet var du bor. Har du lagt till det gamla området i en kalender behöver du byta där också.

Vill du ha en notis kan du trigga på attributet. Exemplet skickar bara meddelanden vars `id` inte fanns i förra tillståndet, och inget alls direkt efter en omstart:

```yaml
automation:
  - alias: "Meddelande från Sophämtning"
    triggers:
      - trigger: state
        entity_id: sensor.storgatan_2_uppsala_nasta_hamtning
        attribute: meddelanden
    conditions:
      - "{{ trigger.from_state is not none and trigger.to_state is not none }}"
    variables:
      tidigare: "{{ trigger.from_state.attributes.get('meddelanden', []) | map(attribute='id') | list }}"
      nya: "{{ trigger.to_state.attributes.get('meddelanden', []) | rejectattr('id', 'in', tidigare) | list }}"
    actions:
      - repeat:
          for_each: "{{ nya }}"
          sequence:
            - action: notify.notify
              data:
                title: "{{ repeat.item.rubrik }}"
                message: "{{ repeat.item.text }}"
```

Byt `entity_id` mot sensorns id hos dig. På engelska heter den till exempel `sensor.storgatan_2_uppsala_next_collection`.

## Dölja avfallstyper och byta adress

- **Dölja avfallstyper:** öppna integrationen och välj *Konfigurera*. Avmarkera de typer du inte vill se. En dold typ försvinner ur alla sensorer, kalendern och händelsen. Typer som tillkommer hos källan syns utan att du gör något.
- **Byta adress:** välj *Konfigurera om* på posten och sök upp den nya adressen. Entiteternas id och dina automationer behålls.

## Automation: kvällen innan kl. 18

Hämtschemat är en kalender med heldagshändelser, så Home Assistants kalendertrigger fungerar. En heldagshändelse börjar kl. 00.00, och förskjutningen `-6:00:00` ger alltså kvällen innan kl. 18.

```yaml
automation:
  - alias: "Sophämtning i morgon"
    triggers:
      - trigger: calendar
        event: start
        entity_id: calendar.storgatan_2_uppsala_hamtschema
        offset: "-6:00:00"
    actions:
      - action: notify.notify
        data:
          title: "Sophämtning i morgon"
          message: "{{ trigger.calendar_event.summary }}"
```

Byt `entity_id` mot kalenderns id hos dig och `notify.notify` mot din egen notistjänst. Kalenderns id följer språket Home Assistant hade när adressen lades till: på engelska blir det till exempel `calendar.storgatan_2_uppsala_collection_schedule`. Titeln på händelsen är avfallstypernas namn, till exempel "Plast & metall".

## Fel

- **Källan svarar inte** (nätfel, timeout eller 502): integrationen försöker igen vid nästa uppdatering, och entiteterna visar senaste data. Svaret sparas, så värdena finns även efter en omstart utan nät.
- **Inget sparat svar och källan svarar inte:** posten sätts inte upp (`ConfigEntryNotReady`), och Home Assistant försöker igen automatiskt tills källan svarar.
- **Adressen finns inte längre hos källan (404):** ett reparationsärende ber dig välja *Konfigurera om* och byta adress. Senaste data visas tills dess.
- **Fel vid sökningen** visas i formuläret, och ingen adress läggs till.

Data hämtas var sjätte timme. Texterna, de binära sensorerna och "dagar kvar" räknas om var 15:e minut utan att API:t anropas.

## Utveckling

Kräver [uv](https://docs.astral.sh/uv/) och Python 3.14.

```bash
cd integrations/home-assistant
uv sync
uv run pytest                                                   # tester
uv run ruff check ../../custom_components tests                 # lint
uv run ruff format --check ../../custom_components tests        # format
uv run scripts/smoke.py                                         # rökprov mot produktions-API:t
```

Fixturerna är riktiga API-svar. Rökprovet kräver nät och körs varje natt i CI (`home-assistant.yml`, jobbet `smoke`).

## Släppa en version

```bash
cd integrations/home-assistant
uv run scripts/release.py 0.1.0
git push && git push origin ha-v0.1.0
```

1. `release.py` kräver ett rent arbetsträd och en högre version (manifestet börjar på `0.0.0`). Det sätter `version` i `custom_components/sopor/manifest.json`, committar och taggar `ha-v<version>`.
2. **Taggen** startar `home-assistant-release.yml`, som kontrollerar att taggen stämmer med manifestet, kör testerna och skapar **GitHub-releasen**. Den är det HACS läser. Homey-appens releaser i samma repo är förhandsversioner, som HACS hoppar över.
