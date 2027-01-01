// Logiken bakom Vercel-funktionerna i api/. Hålls fri från Vercel-specifika typer så att den kan
// testas direkt och köras av Vites dev-server.

import { buildIcs, buildNoticeIcs } from '../domain/ics.js'
import { DEFAULT_REMINDER, reminderFromLink } from '../domain/reminders.js'
import { todayInStockholm } from '../domain/dates.js'
import { normalize } from '../domain/search.js'
import type { Address } from '../domain/types.js'
import { matchesPlace } from '../data/street-index.js'
import { areaNoticeText, hasCalendarFile, isLive, kommunForLocality, SOURCES, type LiveSource, type Source } from '../sources/index.js'
import { edpAddressId, edpSearch, type EdpBuilding } from './edp.js'
import { svoaAddressId, svoaSearch } from './svoa.js'
import { vasydSearch } from './vasyd.js'
import { nsrDetails, nsrSearch } from './nsr.js'
import { appbolagetDetails, appbolagetSearch } from './appbolaget.js'
import { SRV_CUSTOMER_TIMEOUT_MS, srvDetails, srvSearch } from './srv.js'
import { roslagsvattenDetails, roslagsvattenSearch } from './roslagsvatten.js'
import { uddevallaDetails, uddevallaSearch } from './uddevalla.js'
import { skaraborgSearch } from './skaraborg.js'
import { hedemoraSearch } from './hedemora.js'
import { borlangeSearch } from './borlange.js'
import { msvaSearch } from './msva.js'
import { VOM_MAX_HITS, vomSearch } from './vom.js'
import { telgeSearch } from './telge.js'
import { plannerSearch } from './fetchplanner.js'
import { vakinSearch } from './vakin.js'
import { lookupAddress } from './lookup.js'

export interface HandlerOptions {
  fetchFn?: typeof fetch
  sources?: Source[]
  timeoutMs?: number
  now?: Date
  /** Ort → kommun per källa (från gatuindexet) */
  places?: Record<string, Record<string, string>>
  /** Så länge sökningen i API:t väntar på källor som frågan inte pekar ut */
  searchDeadlineMs?: number
}

export const CACHE_SEARCH = 'public, s-maxage=86400, stale-while-revalidate=604800'
const CACHE_SCHEDULE = 'public, s-maxage=21600, stale-while-revalidate=86400'
export const CACHE_PARTIAL = 'public, s-maxage=60'

const json = (body: unknown, status = 200, cache = 'no-store') =>
  Response.json(body, { status, headers: { 'Cache-Control': cache } })

export function liveSources(ids: string[], sources: Source[]): LiveSource[] {
  return ids.map((id) => sources.find((s) => s.id === id)).filter((s): s is LiveSource => !!s && isLive(s))
}

/** EDP svarar med högst så här många adresser per sökning. */
export const EDP_LIMIT = 10

/**
 * Källan söker på gatan. Är svaret avkortat kan rätt ort saknas, så då frågas den också med
 * "gata, ort", som den matchar på början av adressen.
 */
async function edpSearchPlace(baseUrl: string, street: string, place: string, opts: HandlerOptions): Promise<EdpBuilding[]> {
  const found = await edpSearch(baseUrl, street, opts.fetchFn, opts.timeoutMs ?? 3000)
  if (!place || found.length < EDP_LIMIT) return found
  const more = await edpSearch(baseUrl, `${street}, ${place}`, opts.fetchFn, opts.timeoutMs ?? 3000)
  return [...found, ...more.filter((b) => !found.some((f) => f.buildingId === b.buildingId))]
}

/** En live-källas adresser för gatan, filtrerade på orten om den finns (sajtens sökning och API v1). */
export async function searchLiveSource(source: LiveSource, street: string, place: string, opts: HandlerOptions): Promise<Address[]> {
  if (source.config.system === 'svoa') {
    const kommun = source.kommuner[0].name
    return (await svoaSearch(street, opts.fetchFn, opts.timeoutMs ?? 3000))
      .map((a): Address => ({ id: svoaAddressId(a), street: a.street, locality: a.locality, sourceId: source.id, kommun }))
      .filter((a) => matchesPlace(a, place))
  }
  if (source.config.system === 'nsr' || source.config.system === 'srv' || source.config.system === 'appbolaget' || source.config.system === 'uddevalla' || source.config.system === 'skaraborg' || source.config.system === 'hedemora' || source.config.system === 'roslagsvatten' || source.config.system === 'borlange' || source.config.system === 'msva' || source.config.system === 'telge' || source.config.system === 'vakin' || source.config.system === 'fetchplanner' || source.config.system === 'vom') {
    // NSR, SRV, Appbolaget, Uddevalla, Skaraborg, Hedemora, Roslagsvatten, Borlänge, MSVA, Telge, Vakin, FetchPlanner (Miva, FEV) och VoM hittar inget med orten i sökningen, så den filtreras fram här.
    const [streetOnly, typedPlace = ''] = street.split(',').map((p) => p.trim())
    const timeoutMs = opts.timeoutMs ?? 3000
    const inPlace = (b: EdpBuilding) => matchesPlace(toAddress(source, b, opts.places), place || typedPlace)
    if (source.config.system === 'nsr') {
      return nsrDetails(await nsrSearch(streetOnly, opts.fetchFn, timeoutMs))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'appbolaget') {
      return appbolagetDetails(await appbolagetSearch(source.config.unit, streetOnly, opts.fetchFn, timeoutMs))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'borlange') {
      return withDetails(await borlangeSearch(streetOnly, opts.fetchFn, timeoutMs))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'msva') {
      return withDetails((await msvaSearch(streetOnly, opts.fetchFn, timeoutMs)).map((f) => f.building))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'vakin') {
      return withDetails((await vakinSearch(streetOnly, opts.fetchFn, timeoutMs)).map((a) => a.building))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'fetchplanner') {
      return withDetails((await plannerSearch(source.config, streetOnly, opts.fetchFn, timeoutMs)).map((a) => a.building))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'vom') {
      return (await vomSearch(source.config.resource, streetOnly, opts.fetchFn, opts.timeoutMs ?? 5000))
        .filter((a) => inPlace(a.building))
        .slice(0, VOM_MAX_HITS)
        .map((a) => toAddress(source, a.building, opts.places))
    }
    if (source.config.system === 'telge') {
      return withDetails(await telgeSearch(streetOnly, opts.fetchFn, opts.timeoutMs))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'hedemora') {
      return withDetails(await hedemoraSearch(streetOnly, opts.fetchFn, timeoutMs))
        .filter(([b]) => inPlace(b))
        .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'skaraborg') {
      return (await skaraborgSearch(streetOnly, opts.fetchFn, timeoutMs))
        .filter((a) => inPlace(a.building))
        .map((a) => toAddress(source, a.building, opts.places))
    }
    if (source.config.system === 'uddevalla') {
      // Särskiljaren kräver kärlen, så orten filtreras först.
      const found = (await uddevallaSearch(streetOnly, opts.fetchFn, timeoutMs)).filter((a) => inPlace(a.building))
      return (await uddevallaDetails(found, todayInStockholm(opts.now), opts.fetchFn, opts.timeoutMs ?? 5000)).map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    if (source.config.system === 'roslagsvatten') {
      // Särskiljaren kräver kärlen, så orten filtreras först.
      const { municipality } = source.config
      const found = (await roslagsvattenSearch(municipality, streetOnly, opts.fetchFn, timeoutMs)).filter((a) => inPlace(a.building))
      return (await roslagsvattenDetails(municipality, found, todayInStockholm(opts.now), opts.fetchFn, opts.timeoutMs ?? 5000)).map(([b, detail]) => toAddress(source, b, opts.places, detail))
    }
    // SRV:s särskiljare kräver kärlen, så orten filtreras först.
    const found = (await srvSearch(streetOnly, opts.fetchFn, timeoutMs)).filter((a) => inPlace(a.building))
    return (await srvDetails(found, todayInStockholm(opts.now), opts.fetchFn, opts.timeoutMs ?? SRV_CUSTOMER_TIMEOUT_MS)).map(([b, detail]) => toAddress(source, b, opts.places, detail))
  }
  const buildings =
    source.config.system === 'vasyd'
      ? await vasydSearch(street, opts.fetchFn, opts.timeoutMs ?? 3000)
      : await edpSearchPlace(source.config.baseUrl, street, place, opts)
  return withDetails(buildings)
    .map(([b, detail]) => toAddress(source, b, opts.places, detail))
    .filter((a) => matchesPlace(a, place))
}

export function toAddress(source: Source, b: EdpBuilding, places: HandlerOptions['places'], detail?: string): Address {
  return {
    id: edpAddressId(b),
    street: b.street,
    locality: b.locality,
    sourceId: source.id,
    kommun: kommunForLocality(source, b.locality, places?.[source.id]),
    ...(detail && { detail }),
  }
}

/** Flera byggnader med samma gata och ort (flerbostadshus) får byggnads-id:t som särskiljare. */
export function withDetails(buildings: EdpBuilding[]): [EdpBuilding, string | undefined][] {
  const key = (b: EdpBuilding) => `${b.street}|${b.locality}`
  const count = new Map<string, number>()
  for (const b of buildings) count.set(key(b), (count.get(key(b)) ?? 0) + 1)
  return buildings.map((b) => [b, count.get(key(b))! > 1 ? `Byggnad ${b.buildingId}` : undefined])
}

/** Ingen adress är så här lång. Längre frågor skulle bara ge nya cachenycklar och fler anrop mot källorna. */
const MAX_QUERY_LENGTH = 100

/** Felet i sökfrågan, eller null om den duger. */
export function queryError(q: string): string | null {
  if (normalize(q).length < 3) return 'Minst tre tecken'
  if (q.length > MAX_QUERY_LENGTH) return `Högst ${MAX_QUERY_LENGTH} tecken`
  return null
}

/** Webben frågar en källa i taget. Taket skyddar källorna mot ett anrop som räknar upp alla. */
const MAX_SEARCH_SOURCES = 10

/** GET /api/sok?q=storgatan 1&sources=uppsala,vafab */
export async function handleSearch(url: URL, opts: HandlerOptions = {}): Promise<Response> {
  const q = url.searchParams.get('q') ?? ''
  const error = queryError(q)
  if (error) return json({ error }, 400)
  const ids = [...new Set((url.searchParams.get('sources') ?? '').split(','))]
  const sources = liveSources(ids, opts.sources ?? SOURCES).slice(0, MAX_SEARCH_SOURCES)

  const results = await Promise.allSettled(sources.map((s) => searchLiveSource(s, q, '', opts)))
  const failed = sources.filter((_, i) => results[i].status === 'rejected').map((s) => s.id)
  const addresses = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  // Svarade ingen källa cachas inget, så att sökrutans nya försök når källan och inte ett sparat fel.
  const cache = failed.length === 0 ? CACHE_SEARCH : failed.length < sources.length ? CACHE_PARTIAL : 'no-store'
  return json({ addresses, failed }, 200, cache)
}

/**
 * Söksträngar att pröva i tur och ordning: exakt adress med ort, gata med nummer och bara
 * gatunamnet. Bredare sökningar klarar att källan stavat om orten eller formatet.
 */
export function searchCandidates(query: string): string[] {
  const street = query.split(',')[0].trim()
  const streetName = street.replace(/\s*\d.*$/, '').trim()
  return [...new Set([query, street, streetName])].filter((q) => normalize(q).length >= 3)
}

/**
 * Adress-id innehåller aldrig '%'. Finns en procentkod kvar efter URLSearchParams har en rewrite
 * kodat id:t en gång till, så det avkodas en gång till. En trasig kod lämnas orörd (ger 404).
 */
function decodeId(value: string): string {
  if (!/%[0-9A-Fa-f]{2}/.test(value)) return value
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Inget riktigt id är i närheten av så här långt. */
const MAX_ID_LENGTH = 256

/**
 * Id:t från anropet, avkodat. null för ett tomt eller orimligt långt id, eller ett med kontrolltecken:
 * id:t skrivs in i kalenderfilen, och en radbrytning där skulle lägga till egna rader.
 */
export function readId(value: string): string | null {
  const id = decodeId(value)
  return id && id.length <= MAX_ID_LENGTH && !/\p{Cc}/u.test(id) ? id : null
}

const lookup = (url: URL, opts: HandlerOptions, id: string) =>
  lookupAddress((opts.sources ?? SOURCES).find((s) => s.id === url.searchParams.get('source')), id, url.origin, opts)

/** GET /api/schema?source=uppsala&id=storgatan-2_uppsala-4004688 */
export async function handleSchedule(url: URL, opts: HandlerOptions = {}): Promise<Response> {
  const id = readId(url.searchParams.get('id') ?? '')
  if (!id) return json({ error: 'Adressen finns inte hos källan' }, 404, CACHE_PARTIAL)
  const r = await lookup(url, opts, id)
  if (r.status === 404) return json({ error: 'Adressen finns inte hos källan' }, 404, CACHE_PARTIAL)
  if (r.status === 502) return json({ error: 'Källan svarar inte just nu' }, 502)
  return json({ address: r.address, schedule: r.schedule }, 200, CACHE_SCHEDULE)
}

/** GET /api/ics?source=uppsala&file=storgatan-2_uppsala-4004688.ics&reminder=morgon (via rewrite från /ics/…) */
export async function handleIcs(url: URL, opts: HandlerOptions = {}): Promise<Response> {
  const param = url.searchParams.get('reminder')
  const reminder = param === null ? DEFAULT_REMINDER : reminderFromLink(param)
  if (!reminder) return new Response('Hittades inte', { status: 404, headers: { 'Cache-Control': CACHE_PARTIAL } })
  const id = readId((url.searchParams.get('file') ?? '').replace(/\.ics$/, ''))
  if (!id) return new Response('Hittades inte', { status: 404, headers: { 'Cache-Control': CACHE_PARTIAL } })
  const r = await lookup(url, opts, id)
  // Källan nere, eller ett tomt schema från en live-källa (se hasCalendarFile):
  // svara med fel så att kalenderappen behåller det den har i stället för att tömmas.
  const live = (opts.sources ?? SOURCES).find((s) => s.id === url.searchParams.get('source'))
  if (r.status === 502 || (r.status === 200 && live && !hasCalendarFile(live, r.schedule.events.length))) {
    return new Response('Källan svarar inte just nu', { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
  if (r.status === 404) {
    const known = (opts.sources ?? SOURCES).some((s) => s.id === url.searchParams.get('source'))
    if (!known) return new Response('Hittades inte', { status: 404, headers: { 'Cache-Control': CACHE_PARTIAL } })
    return new Response(buildNoticeIcs({ addressId: id, today: todayInStockholm(opts.now) }), {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600' },
    })
  }
  const content = buildIcs({ address: r.address, kommunName: r.address.kommun, schedule: r.schedule, notice: areaNoticeText(live), messages: live?.messages, reminder })
  return new Response(content, {
    headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': CACHE_SCHEDULE },
  })
}

