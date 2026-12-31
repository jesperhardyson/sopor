// Hedemora Energi: "När kommer sopbilen?" på hedemoraenergi.se, ett öppet JSON-API i WordPress.
// Kalendern ger riktiga datum ett år framåt, så inget räknas fram. Raderna innehåller också
// beställarens namn och telefon, så bara fraktion, datum och jobbtyp läses. Allt vi inte känner
// igen blir ett fel i stället för ett tomt svar. Se docs/specs/2026-12-31-hedemora.md.

import { addDays, isValidDate } from '../domain/dates.js'
import type { Schedule } from '../domain/types.js'
import { edpAddressId, mergeSeries, queryFromAddressId, titleCase, type EdpBuilding, type PickupSeries } from './edp.js'
import { mapWasteType } from './fractions-map.js'
import { fetchJson, readRows, SourceError } from './http.js'

export const HEDEMORA_URL = 'https://www.hedemoraenergi.se/wp-json/internal/v1/fetchplanner'

/** Källan svarar med högst så här många adresser. */
const LIMIT = 10
const DAYS_AHEAD = 365

export interface HedemoraPickup {
  type: string
  date: string
}

const unknownFormat = () => new SourceError('www.hedemoraenergi.se svarade med ett okänt format')
const isText = (v: unknown): v is string => typeof v === 'string'
const collapse = (t: string) => t.trim().replace(/\s+/g, ' ')

/** "STORGATAN 3A" → "Storgatan 3A". titleCase gör annars bokstaven efter numret till gemen. */
const streetName = (raw: string) => titleCase(collapse(raw).replace(/\s*,\s*/g, ', ')).replace(/\d:?\p{L}{1,2}(?!\p{L})/gu, (m) => m.toUpperCase())

function toBuilding(row: unknown): EdpBuilding | null {
  const { id, address, city } = (row ?? {}) as Record<string, unknown>
  if (!isText(id) || !/^\w+$/.test(id) || !isText(address) || !address.trim()) return null
  // Källan skriver orten både "DALA-HUSBY" och "DALA_HUSBY".
  const locality = isText(city) ? titleCase(collapse(city).replace(/_/g, '-')) : ''
  return { raw: address, street: streetName(address), locality, buildingId: id }
}

async function search(address: string, fetchFn?: typeof fetch, timeoutMs?: number): Promise<EdpBuilding[]> {
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address }) }
  const res = await fetchJson<{ success?: unknown; results?: unknown } | null>(`${HEDEMORA_URL}/search`, init, { fetchFn, timeoutMs })
  if (res?.success !== true || !Array.isArray(res.results)) throw unknownFormat()
  return readRows(res.results, toBuilding, unknownFormat)
}

/**
 * Källan matchar var som helst i adressen och skiljer på "3A" och "3 A", så allt efter första
 * numret tas bort, liksom orten. Är svaret fullt kan rätt adress saknas, och då frågas den också
 * med hela texten.
 */
export async function hedemoraSearch(q: string, fetchFn?: typeof fetch, timeoutMs = 3000): Promise<EdpBuilding[]> {
  const full = collapse(q.split(',')[0])
  const short = full.replace(/(\d+).*$/, '$1')
  if (!short) return []
  const found = await search(short, fetchFn, timeoutMs)
  if (found.length < LIMIT || short === full) return found
  const more = await search(full, fetchFn, timeoutMs)
  return [...found, ...more.filter((b) => !found.some((f) => f.buildingId === b.buildingId))]
}

/**
 * Adressen för ett adress-id, och id:t att fråga kalendern med. Har källan bytt id men adressen
 * bara har en träff används den, med adress-id:t oförändrat. Id:t saknar tecken som "/", så ger
 * gatan inget provas första ordet. Kalendern svarar tomt för ett okänt id, så den frågas aldrig
 * utan att adressen har hittats här.
 */
export async function hedemoraFind(id: string, fetchFn?: typeof fetch, timeoutMs = 5000): Promise<{ building: EdpBuilding; pickupId: string } | null> {
  const parsed = queryFromAddressId(id)
  if (!parsed) return null
  const { query, buildingId } = parsed
  for (const q of new Set([query, query.match(/^\p{L}+/u)?.[0] ?? ''])) {
    const hits = await hedemoraSearch(q, fetchFn, timeoutMs)
    const same = hits.filter((b) => edpAddressId({ ...b, buildingId }) === id)
    const found = same.find((b) => b.buildingId === buildingId) ?? (same.length === 1 ? same[0] : undefined)
    if (found) return { building: { ...found, buildingId }, pickupId: found.buildingId }
  }
  return null
}

/** Tömningarna ett år framåt. Andra jobb, som byte av kärl, är inga tömningar. */
export async function hedemoraPickups(pickupId: string, today: string, fetchFn?: typeof fetch, timeoutMs = 5000): Promise<HedemoraPickup[]> {
  const params = new URLSearchParams({ pickup_id: pickupId, start_date: today, end_date: addDays(today, DAYS_AHEAD) })
  const res = await fetchJson<{ success?: unknown; data?: unknown } | null>(`${HEDEMORA_URL}/calendar?${params}`, {}, { fetchFn, timeoutMs })
  if (res?.success !== true || !Array.isArray(res.data)) throw unknownFormat()
  return (res.data as Record<string, unknown>[]).flatMap((job) => {
    const { ContentType: type, ExecutionDate: date, JobTemplate: template, IsActive: active } = job ?? {}
    if (!isText(type) || !type.trim() || !isText(date) || !isValidDate(date) || !isText(template)) throw unknownFormat()
    return active !== false && /^tömning/i.test(template.trim()) ? [{ type: type.trim(), date }] : []
  })
}

export function hedemoraSchedule(pickups: HedemoraPickup[], today: string): Schedule {
  const series = pickups.flatMap((p): PickupSeries[] => {
    const mapped = mapWasteType(p.type)
    return mapped && p.date >= today ? [{ mapped, pickups: [{ date: p.date, estimated: false }] }] : []
  })
  return { bins: [], events: mergeSeries(series), updatedAt: today }
}
