// Avfall & Återvinning Skaraborg: den publika sökningen på avfallskaraborg.se (Avfallsapp/Nova).
// Söktjänsten ger adresser, och de ger nästa tömning per kärl, utan frekvens. Inga datum räknas
// alltså fram. Källans plant_number krypteras om i varje svar, så adressens text pekar ut den. Allt
// vi inte känner igen blir ett fel i stället för ett tomt svar. Se docs/specs/2026-12-24-skaraborg.md.

import { isValidDate } from '../domain/dates.js'
import type { PickupEvent, Schedule } from '../domain/types.js'
import { edpAddressId, idHash, mergeSeries, queryFromAddressId, type EdpBuilding, type PickupSeries } from './edp.js'
import { mapWasteType } from './fractions-map.js'
import { fetchHtml, fetchJson, readRows, SourceError } from './http.js'

export const SKARABORG_PAGE = 'https://avfallskaraborg.se/sophamtning/se-tomningsdagar-for-sophamtning/'
export const SKARABORG_URL = 'https://gullspang.avfallsapp.se/api/nova/v1/next-pickup'

/** Sidan är stor och hämtas sällan, så den får längre tid än ett vanligt anrop. */
const PAGE_TIMEOUT_MS = 5000
const KEY_CACHE_MS = 6 * 60 * 60 * 1000

export interface SkaraborgAddress {
  building: EdpBuilding
  /** Ett värde per hämtställe på adressen. Gäller bara nu: källan ger nya värden i varje svar. */
  plantNumbers: string[]
}

export interface SkaraborgPickup {
  type: string
  date?: string
}

const SHARED = 'Källan har flera hämtställen på adressen, och tömningen gäller inte alla.'

const unknownFormat = () => new SourceError('gullspang.avfallsapp.se svarade med ett okänt format')
const isText = (v: unknown): v is string => typeof v === 'string'
const collapse = (t: string) => t.trim().replace(/\s+/g, ' ')

let cachedKey: { headers: Record<string, string>; at: number } | undefined

/** För testerna: modulens cache lever annars mellan dem. */
export function clearSkaraborgCache(): void {
  cachedKey = undefined
}

/**
 * Nyckeln som sidans egen sökning skickar, läst ur sidans JavaScript. Den står aldrig i repot:
 * den är källans, och byts den på sidan följer Sopor med.
 */
async function sourceKey(fetchFn?: typeof fetch): Promise<Record<string, string>> {
  if (cachedKey && Date.now() - cachedKey.at < KEY_CACHE_MS) return cachedKey.headers
  const page = await fetchHtml(SKARABORG_PAGE, { fetchFn, timeoutMs: PAGE_TIMEOUT_MS })
  const app = page.match(/["']X-App-Identifier["']\]\s*=\s*["']([^"']+)["']/)?.[1]
  const token = page.match(/\.Authorization\s*=\s*["'](Bearer [^"']+)["']/)?.[1]
  if (!app || !token) throw new SourceError('avfallskaraborg.se svarade med ett okänt format')
  cachedKey = { headers: { 'X-App-Identifier': app, Authorization: token }, at: Date.now() }
  return cachedKey.headers
}

/** Ett anrop med sidans nyckel. Är den utbytt (400 eller 401) läses den om, en gång. */
async function call(path: string, method: string, fetchFn?: typeof fetch, timeoutMs?: number): Promise<unknown> {
  const wasCached = cachedKey !== undefined
  const send = async () => fetchJson<unknown>(`${SKARABORG_URL}${path}`, { method, headers: await sourceKey(fetchFn) }, { fetchFn, timeoutMs })
  try {
    return await send()
  } catch (e) {
    if (!(e instanceof SourceError && /svarade 40[01]$/.test(e.message))) throw e
    clearSkaraborgCache()
    if (!wasCached) throw e
    return await send()
  }
}

/** Orten och allt efter första numret ger inga träffar: "Storgatan 14A" heter "Storgatan 14 A" hos källan. */
const searchable = (q: string) => collapse(q.split(',')[0].replace(/(\d+).*$/, '$1'))

function toAddress(row: unknown): { building: EdpBuilding; plantNumber: string } | null {
  const { address, zip_city: city, plant_number: plantNumber } = (row ?? {}) as Record<string, unknown>
  if (!isText(address) || !address.trim() || !isText(plantNumber) || !plantNumber) return null
  const raw = collapse(address)
  const locality = isText(city) ? collapse(city) : ''
  const building = { raw, street: raw.replace(/\s*,\s*/g, ', '), locality, buildingId: idHash(`${raw}|${locality}`.toLowerCase()) }
  return { building, plantNumber }
}

/** Adresserna som börjar med texten. Flera hämtställen med samma gata och ort blir en adress. */
export async function skaraborgSearch(q: string, fetchFn?: typeof fetch, timeoutMs = 3000): Promise<SkaraborgAddress[]> {
  const query = searchable(q)
  if (!query) return []
  const res = await call(`/search?${new URLSearchParams({ address: query })}`, 'GET', fetchFn, timeoutMs)
  // Träffarna är grupperade per ort, men utan träffar är svaret en tom lista.
  if (typeof res !== 'object' || res === null) throw unknownFormat()
  const groups = Object.values(res)
  if (!groups.every(Array.isArray)) throw unknownFormat()
  const byId = new Map<string, SkaraborgAddress>()
  for (const { building, plantNumber } of readRows(groups.flat(), toAddress, unknownFormat)) {
    const id = edpAddressId(building)
    const known = byId.get(id)
    if (known) known.plantNumbers.push(plantNumber)
    else byId.set(id, { building, plantNumbers: [plantNumber] })
  }
  return [...byId.values()]
}

/**
 * Adressen för ett adress-id. Id:t tappar skiljetecken ("S:t Eriksgatan"), så utan träff provas
 * kolonet och sedan bara bokstäverna i början.
 */
export async function skaraborgFind(id: string, fetchFn?: typeof fetch, timeoutMs = 5000): Promise<SkaraborgAddress | null> {
  const parsed = queryFromAddressId(id)
  if (!parsed) return null
  const street = parsed.query.replace(/^(st|sta) /, (_, s: string) => `s:${s.slice(1)} `)
  for (const q of new Set([parsed.query, street, street.match(/^[\p{L}:]+/u)?.[0] ?? ''].map(searchable))) {
    const found = (await skaraborgSearch(q, fetchFn, timeoutMs)).find((a) => edpAddressId(a.building) === id)
    if (found) return found
  }
  return null
}

async function pickupsFor(plantNumber: string, fetchFn?: typeof fetch, timeoutMs?: number): Promise<SkaraborgPickup[]> {
  const res = (await call(`/address?${new URLSearchParams({ plant_id: plantNumber })}`, 'POST', fetchFn, timeoutMs)) as { bins?: unknown } | null
  if (!Array.isArray(res?.bins)) throw unknownFormat()
  return (res.bins as Record<string, unknown>[]).map((bin) => {
    const date = bin?.pickup_date
    if (!isText(bin?.type) || !bin.type.trim() || !(date == null || date === '' || (isText(date) && isValidDate(date)))) throw unknownFormat()
    return { type: bin.type.trim(), ...(date ? { date: date as string } : {}) }
  })
}

/** Nästa tömning per kärl, en lista per hämtställe. Svarar inte alla är det ett fel, inte ett halvt schema. */
export function skaraborgPickups(address: SkaraborgAddress, fetchFn?: typeof fetch, timeoutMs = 5000): Promise<SkaraborgPickup[][]> {
  return Promise.all(address.plantNumbers.map((p) => pickupsFor(p, fetchFn, timeoutMs)))
}

const toSeries = (pickups: SkaraborgPickup[], today: string) =>
  pickups.flatMap((p): PickupSeries[] => {
    const mapped = mapWasteType(p.type)
    return mapped && p.date && p.date >= today ? [{ mapped, pickups: [{ date: p.date, estimated: false }] }] : []
  })

const contents = (e?: PickupEvent) => e && JSON.stringify([[...e.fractions].sort(), e.labels])

/**
 * Datumen från i dag, en händelse per dag. Bara källans egna datum. Hämtställena på en adress går
 * inte att skilja åt, så alla tömningar visas, med en varning på dem som inte är lika för alla.
 */
export function skaraborgSchedule(places: SkaraborgPickup[][], today: string): Schedule {
  const each = places.map((p) => mergeSeries(toSeries(p, today)))
  const events = mergeSeries(places.flatMap((p) => toSeries(p, today))).map((event) => {
    const same = each.every((own) => contents(own.find((e) => e.date === event.date)) === contents(event))
    return same ? event : { ...event, warning: SHARED }
  })
  return { bins: [], events, updatedAt: today }
}
