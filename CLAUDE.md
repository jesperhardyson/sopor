@AGENTS.md

## Claude-specifikt

- Läs designen (`docs/design/sopor-design.pen`) via Pencil MCP-verktygen (`get_app_state`, `execute` med `Get`/`GetVariables`), aldrig med Read eller Grep.
- Använd Context7 för biblioteksdokumentation (Vite, Tailwind v4, shadcn/ui, react-router, Vitest) i stället för att gå på minnet.
- Vercel: använd Vercel MCP eller `vercel` CLI. Sajten och preview-adresserna är publika (Vercel Authentication avstängd). Ändra inte skyddet utan att användaren ber om det.
- Avesta har områdesval (`selection: 'area'`). Schemat täcker bara det som PDF:en anger, så nästa års schema läggs in för hand enligt `docs/kommuner/lagga-till-kommun.md`. Schemat för 2027 är inlagt (gäller till 2028-01-13). Avesta har meddelandet `nya-trakter-2027` om den nya traktindelningen, som går ut 2027-03-31.
- Säter har också områdesval. Schemat täcker till och med vecka 12 2027 (2027-03-28), så fortsättningen läggs in för hand när kommunen har publicerat den (se `docs/specs/2026-11-04-sater-omradesval.md`).
- Gagnef, Leksand, Rättvik och Vansbro (Dala Vatten och Avfall, `dvaa-*`) har områdesval. Källan publicerar ett år i taget. Nästa års schema läggs in för hand, och källans datum kontrolleras mot `src/data/dvaa.test.ts` (se `docs/specs/2026-11-17-dala-vatten-och-avfall.md`).
