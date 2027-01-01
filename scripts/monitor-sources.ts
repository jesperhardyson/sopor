// Bevakning av källorna: kontrollerar varje källa på sajten och gör problem till GitHub-ärenden.
// Körs varje måndag av .github/workflows/sources.yml, eller för hand: `npm run monitor:sources`.
// Se docs/specs/2026-11-02-bevakning-av-kallor.md.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { todayInStockholm } from '../src/domain/dates.js'
import { queryFromAddressId } from '../src/server/edp.js'
import { SOURCES, type Source } from '../src/sources/index.js'
import { readYears } from './build-data.js'
import { checkAppbolagetSource, checkBorlangeSource, checkEdpSource, checkMsvaSource, checkNsrSource, checkRoslagsvattenSource, checkTelgeSource, checkVakinSource, checkFetchPlannerSource, checkVomSource, checkSrvSource, checkUddevallaSource, checkSkaraborgSource, checkHedemoraSource, checkSvoaSource, checkVasydSource, checkStaticSource, checkViaSite, unreachableFromHere, type SourceResult } from './source-checks.js'
import { applyIssues, ensureLabels, listOpenIssues, planIssues } from './source-issues.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * En känd adress per live-källa, som söks och vars schema hämtas. Välj en vanlig adress ur
 * `npm run check:source` när en källa läggs till (ett test kräver att alla har en).
 */
export const PROBES: Record<string, string> = {
  uppsala: 'Storgatan 2, Uppsala',
  orebro: 'Storgatan 3, Örebro',
  vafab: 'Skolgatan 8, Västerås',
  june: 'Storgatan 1, Habo',
  boras: 'Storgatan 1, Dalsjöfors',
  lund: 'Kyrkogatan 2, S SANDBY',
  nacka: 'Järnvägsgatan 7, Nacka',
  gotland: 'Storgatan 1, Hemse',
  skelleftea: 'Storgatan, Byske',
  ssam: 'Storgatan, Ryssby',
  'kretslopp-sydost': 'Storgatan, Vetlanda',
  varberg: 'Storgatan 3, TRÄSLÖVSLÄGE',
  falkenberg: 'Storgatan 1, FALKENBERG',
  partille: 'Kyrkogatan 1, Jonsered',
  kungalv: 'Kyrkogatan 1, MARSTRAND',
  boden: 'Drottninggatan 1, Boden',
  danderyd: 'Skolvägen 1, Enebyberg',
  lycksele: 'SKOGSV 6',
  kiruna: 'Kyrkogatan 1, Vittangi',
  lidkoping: 'STORGATAN 2',
  orust: 'SKOLVÄGEN 1, HENÅN',
  ljungby: 'Storgatan 1, Ryssby',
  mark: 'Kyrkogatan 2, KINNA',
  'herrljunga-vargarda': 'Storgatan 5, Herrljunga',
  ale: 'Björkvägen 1, Bohus',
  stenungsund: 'Stationsvägen 1, Stora Höga',
  lidingo: 'STOCKHOLMSVÄGEN 101',
  varmdo: 'SKOLVÄGEN 11, STAVSNÄS',
  stockholm: 'Hjortronvägen 3, Bromma, 168 59',
  vasyd: 'Limhamnsvägen 50, Malmö',
  // NSR: ett adress-id, så att bevakningen märker om NSR byter id (docs/specs/2026-11-03-nsr.md).
  nsr: 'rosenvägen-3_helsingborg-71d627516ce56271010a40fdb5d01eed',
  // SRV: Huddinge kommunhus, med kommunen som kund (docs/specs/2026-11-03-srv.md).
  srv: 'kommunalvägen-28_huddinge-iokpga',
  // Appbolaget: adress-id med adressens uuid (docs/specs/2026-11-03-appbolaget.md). Hovrätten i Kristianstad och Storgatan 1 i Vinslöv.
  kristianstad: 'västra-storgatan-1_kristianstad-1ec2efb9115c4c52927474398e9f427f',
  hassleholm: 'storgatan-1_vinslöv-4fcea8031a2649a1b66fb41a631ed823',
  uddevalla: 'kungsgatan-10_uddevalla-ebui9d',
  // Hedemora: Hedemora Energis eget kontor, som adress-id (docs/specs/2026-12-31-hedemora.md).
  hedemora: 'ivarshyttevägen-2_hedemora-1653604',
  // Skaraborg: adressen där källan har sitt kontor i Skövde, som adress-id (docs/specs/2026-12-24-skaraborg.md).
  skaraborg: 'rådmansgatan-26_skövde-ckfqsd',
  // Borlänge Energi: adress-id i centrum (docs/specs/2026-11-04-borlange.md). Sitevision-id:n i adressen kan ändras, och då larmar sökningen.
  borlange: 'stationsgatan-1-4635956',
  // MSVA har bara småhus och Telge saknar id: adress-id (docs/specs/2026-11-06-sundsvall-sodertalje.md).
  msva: 'västra-radiogatan-18_sundsvall-85461',
  telge: 'bergsgatan-22_södertälje-4xhjqo',
  // Vakin: Berghemsskolan i Umeå, som adress-id (docs/specs/2026-11-06-umea-vakin.md). Sitevision-id:n i adressen kan ändras, och då larmar sökningen.
  vakin: 'berghemsskolan_umeå-90339',
  // Miva: en villa på Nygatan i Örnsköldsvik, som adress-id (docs/specs/2026-11-16-ornskoldsvik-miva.md). Ändrar Miva appen saknas tillståndet i sidan.
  miva: 'nygatan-2_örnsköldsvik-qrzjva',
  // FEV: en villa på Ekvägen i Falun, som adress-id (docs/specs/2026-11-17-falun-fev.md).
  fev: 'ekvägen-1_falun-1dm1h0o',
  // VoM: villor i centralorterna, som adress-id (docs/specs/2026-11-17-vom-harjedalen-berg-bracke.md).
  'vom-harjedalen': 'algatan-1_sveg-cqmo05',
  'vom-berg': 'svenstagatan-1_svenstavik-gj7tof',
  'vom-bracke': 'bangatan-2_bräcke-1ipek8u',
  // Roslagsvatten: kommunernas egna hus, som adress-id (docs/specs/2026-11-04-roslagsvatten.md).
  osteraker: 'hackstavägen-22_åkersberga-1bqsdr9',
  ekero: 'tappströmsvägen-2_ekerö-ouhkuq',
  vaxholm: 'eriksövägen-27_vaxholm-1wkxke4',
}

/** Väntan före varje ny omgång för källor som inte svarade: 5, 15 och 30 minuter. */
const RETRY_DELAYS_MS = [5, 15, 30].map((min) => min * 60 * 1000)

const readValidToFromData = (sourceId: string) =>
  readYears(path.join(root, 'data', sourceId)).map((y) => y.schedules.validTo)

async function checkOne(
  source: Source,
  today: string,
  probes: Record<string, string>,
  fetchFn: typeof fetch,
  readValidTo: (id: string) => string[],
): Promise<SourceResult> {
  if (source.config.system === 'static') return checkStaticSource(source, readValidTo(source.id), today)
  const checks = { svoa: checkSvoaSource, vasyd: checkVasydSource, nsr: checkNsrSource, srv: checkSrvSource, appbolaget: checkAppbolagetSource, uddevalla: checkUddevallaSource, skaraborg: checkSkaraborgSource, hedemora: checkHedemoraSource, borlange: checkBorlangeSource, roslagsvatten: checkRoslagsvattenSource, msva: checkMsvaSource, telge: checkTelgeSource, vakin: checkVakinSource, fetchplanner: checkFetchPlannerSource, vom: checkVomSource, edp: checkEdpSource }
  const check = checks[source.config.system]
  const direct = await check(source, probes[source.id], today, fetchFn)
  if (!unreachableFromHere(direct)) return direct
  // Fungerar källan från sajten är det bara GitHub som stängs ute, och det är inget att larma om.
  // NSR:s, SRV:s, Appbolagets, Uddevallas, Skaraborgs, Hedemoras, Borlänges, Roslagsvattens, MSVA:s, Telges, Vakins, FetchPlanner-källornas och VoM:s kontrolladresser är adress-id; sajten söker på gatan och orten i dem.
  const siteProbe = ['nsr', 'srv', 'appbolaget', 'uddevalla', 'skaraborg', 'hedemora', 'borlange', 'roslagsvatten', 'msva', 'telge', 'vakin', 'fetchplanner', 'vom'].includes(source.config.system) ? (queryFromAddressId(probes[source.id])?.query ?? probes[source.id]) : probes[source.id]
  const site = await checkViaSite(source, siteProbe, today, fetchFn)
  if (site.state === 'fungerar') return { ...direct, ...site, error: direct.error }
  return { ...direct, error: `${direct.error}. Via sajten: ${site.error ?? site.state}` }
}

/**
 * Kontrollerar källorna en i taget, så att ingen värd får flera anrop samtidigt. En källa som inte
 * nås härifrån kontrolleras också via sajten. Källor som inte svarade prövas igen i flera omgångar
 * med allt längre väntan, så att ett tillfälligt avbrott inte blir ett ärende.
 */
export async function runChecks(
  sources: Source[],
  today: string,
  {
    fetchFn = fetch,
    retryDelaysMs = RETRY_DELAYS_MS,
    readValidTo = readValidToFromData,
    probes = PROBES,
  }: { fetchFn?: typeof fetch; retryDelaysMs?: number[]; readValidTo?: (sourceId: string) => string[]; probes?: Record<string, string> } = {},
): Promise<SourceResult[]> {
  const results: SourceResult[] = []
  for (const source of sources) results.push(await checkOne(source, today, probes, fetchFn, readValidTo))

  for (const delay of retryDelaysMs) {
    const retry = results.flatMap((r, i) => (r.state === 'svarar-inte' ? [i] : []))
    if (retry.length === 0) break
    await new Promise((resolve) => setTimeout(resolve, delay))
    for (const i of retry) results[i] = await checkOne(sources[i], today, probes, fetchFn, readValidTo)
  }
  // Källor med samma namn (Dala Vatten och Avfall, en per kommun) får kommunen efter namnet i ärendena.
  const shared = (name: string) => sources.filter((s) => s.name === name).length > 1
  return results.map((r, i) => (shared(r.name) ? { ...r, name: `${r.name} (${sources[i].kommuner.map((k) => k.name).join(', ')})` } : r))
}

/** En Markdown-tabell för jobbets logg och sammanfattning. */
export function formatTable(results: SourceResult[]): string {
  const cell = (text = '') => text.replace(/\|/g, '\\|')
  return [
    '| Källa | Läge | Fel | Okända avfallstyper |',
    '|---|---|---|---|',
    ...results.map((r) => `| ${cell(r.name)} | ${r.state}${r.via ? ` via ${r.via}` : ''} | ${cell(r.error)} | ${cell(r.unknownWasteTypes?.join(', '))} |`),
  ].join('\n')
}

async function main() {
  const retry = process.env.RETRY
  const results = await runChecks(SOURCES, todayInStockholm(), retry ? { retryDelaysMs: RETRY_DELAYS_MS.map(() => Number(retry)) } : {})
  const table = formatTable(results)
  console.log(table)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Bevakning av källorna\n\n${table}\n`)

  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo } = process.env
  if (!token || !repo) {
    // Lokalt: visa vad som skulle hända, utan att röra GitHub.
    const actions = planIssues(results, [], todayInStockholm())
    for (const a of actions) console.log(a.type === 'open' ? `Skulle öppna: ${a.title}` : `Skulle ${a.type}: #${a.number}`)
    return
  }
  const gh = { repo, token }
  await ensureLabels(gh)
  const actions = planIssues(results, await listOpenIssues(gh), todayInStockholm())
  await applyIssues(gh, actions)
  console.log(`Ärenden: ${actions.length} åtgärder`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`monitor-sources: ${error.message}`)
    process.exit(1)
  })
}
