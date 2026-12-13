# Plan: Mobilappen på webben

**Spec:** `docs/specs/2026-12-13-mobilappen-pa-webben.md`

**Regler:** UI-text på svenska, tokens i stället för hex, `npm run lint && npm test && npm run build` före varje commit. Testerna skrivs först.

## Steg 1: Länkar och plattform

- Lägg till `appStoreUrl`, `androidGroupUrl`, `androidTestUrl` och `playStoreUrl` i `SITE`.
- Lägg till `mobilePlatform(userAgent?): 'ios' | 'android' | null` i `src/lib/platform.ts`, och flytta `isAndroid` dit från `calendar-links.ts`.
- Test: `src/lib/platform.test.ts`, med Android, iPhone, iPad, Mac och Windows.

## Steg 2: Startsidan

- Exportera `IntegrationCard` och typen `Integration` från `IntegrationCards.tsx`.
- Skapa `src/ui/start/AppsSection.tsx`, med propen `userAgent`. Den läggs i `StartPage` före `IntegrationsSection`.
- Test: korten iPhone och Android och deras länkar (`/android`), och ordningen på en Android-telefon.

## Steg 3: Adressidan

- I `SmartHomeBox` blir rubriken "Påminnelse" med en klocka, och raden för appen läggs överst. Rutan får propen `userAgent`.
- Test: raderna för iPhone, Android och dator.

## Steg 4: Sidan `/android`

- Skapa `src/ui/pages/AndroidPage.tsx` med routen `android`, och lägg `/android` i `sitemapXml`.
- Test: stegen och deras länkar, rubriken, e-postlänken och sitemap.

## Steg 5: Prova och PR

- Kör `npm run dev` och se på startsidan, en adressida och `/android` i mobil- och datorbredd.
- Gör en PR med titeln `feat: Puff för mobilappen och sidan för Android-testare`.
