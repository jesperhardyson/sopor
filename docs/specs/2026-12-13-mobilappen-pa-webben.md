# Spec: Mobilappen på webben

Status: godkänd 2026-12-13 (designen på tavlan "Mobilappen · skiss" i `docs/design/sopor-design.pen`).

## Bakgrund

Appen Sophämtning finns för iPhone i App Store, och för Android i ett stängt test i Google Play. Google släpper bara ut en ny app för alla när minst 12 testare har varit med i 14 dagar i följd. Webben nämner ingen av apparna, så besökarna hittar inte dit.

## Mål

- Besökare som vill ha en påminnelse i mobilen hittar appen, och Android-användare kan gå med i testet utan att fråga någon.
- Puffen är lågmäld och följer samma stil som korten för Homey och Home Assistant.
- Länkarna ligger på ett ställe (`SITE` i `src/config.ts`), så att testlänken kan bytas mot Google Play-sidan när appen är släppt.

## Inte mål

- Egna popup-rutor eller banderoller som skymmer innehållet.
- En banderoll på Android. Chrome visar bara appar som finns i Google Play för alla, och Sophämtning är i test.
- Länkar som öppnar en viss adress i appen.
- Att mäta hur många som går med i testet.

## Vad som byggs

1. **Startsidan:** avsnittet "Sophämtning i mobilen" (överskrift "APPEN") före Integrationer, med två kort:
   - **iPhone:** knappen "Hämta i App Store".
   - **Android:** märket "Testversion" och knappen "Bli testare", som leder till `/android`.

   På en Android-telefon visas Android-kortet först. Annars visas iPhone-kortet först.
2. **Adressidan:** rutan "Integrationer" heter nu "Påminnelse" och har en klocka som ikon. Överst finns en rad för appen.
   - **Android-telefon:** raden "Appen" med "Testversion" och länken "Bli testare" (`/android`).
   - **iPhone:** raden "Appen" med länken "Hämta" (App Store).
   - **Annars:** två rader, "iPhone" och "Android".
3. **Sidan `/android`:** en sida i samma stil som Om-sidan.
   - Tre steg, med varsin knapp:
     1. Gå med i testgruppen (Google-gruppen).
     2. Bli testare (Google Plays testsida).
     3. Installera appen (Play Butik).
   - Avsnittet "Varför två veckor?".
   - Avsnittet "Hittat något?", med Skriv till oss (`support@hardyson.se`).
   - Sidan läggs i `sitemap.xml`.

4. **Safaris banderoll (Smart App Banner):** `<meta name="apple-itunes-app" content="app-id=6831675033">` i `index.html`. På iPhone och iPad visar Safari en rad överst med Hämta eller Öppna, och den kan stängas. *(Tillagt 2026-12-13 på Jespers fråga.)*

## Länkar

| `SITE` | Adress |
|---|---|
| `appStoreUrl` | `https://apps.apple.com/se/app/id6831675033` |
| `androidGroupUrl` | `https://groups.google.com/g/sophmtning-testare` |
| `androidTestUrl` | `https://play.google.com/apps/testing/se.hardyson.sophamtning` |
| `playStoreUrl` | `https://play.google.com/store/apps/details?id=se.hardyson.sophamtning` |

## Plattform

Plattformen avgörs av webbläsarens User-Agent:
- `android` → Android.
- `iPhone`, `iPad` eller `iPod` → iPhone.
- Annars visas båda.

En iPad som visar datorversionen räknas som dator, och det är godtagbart.
