# Säkerhet

Hittar du en säkerhetsbrist i Sopor, rapportera den privat via
[GitHubs privata sårbarhetsrapportering](https://github.com/jesperhardyson/sopor/security/advisories/new)
eller till support@hardyson.se. Skapa inte ett publikt issue.

## Vad som körs

- **Webben och API:t** i det här repot körs hos Vercel. Serverfunktionerna (`api/`) är en proxy och cache mot kommunernas och avfallsbolagens publika tjänster. De har ingen databas och inga konton och sparar inga personuppgifter. Vercels loggar, som kan innehålla det någon sökte på, sparas i en timme.
- **Hushållen** i appen använder en egen server hos Cloudflare, som inte finns i det här repot. Innehållet krypteras på telefonen, så servern kan inte läsa det. Se [integritetspolicyn](https://sopor.hardyson.se/integritet).
- **Integrationerna** för Homey och Home Assistant pratar bara med det publika API:t.

Brister i alla tre delarna tas emot på samma sätt.
