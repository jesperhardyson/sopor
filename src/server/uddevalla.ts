// Uddevalla Energi: den publika sökningen på uddevallaenergi.se. Söktjänsten ger adresser med
// postnummer, och adressen ger de två närmaste tömningarna per kärl, utan frekvens. Inga datum räknas
// alltså fram. Adresserna blir EdpBuilding med postnumret som byggnads-id. Allt vi inte känner igen
// blir ett fel i stället för ett tomt svar. Se docs/specs/2026-11-04-uddevalla.md.

import { isValidDate } from '../domain/dates.js'
import type { Schedule } from '../domain/types.js'
import { edpAddressId, mergeSeries, queryFromAddressId, titleCase, type EdpBuilding, type PickupSeries } from './edp.js'
import { mapWasteType } from './fractions-map.js'
import { fetchJson, SourceError } from './http.js'

export const UDDEVALLA_URL = 'https://sign.uddevallaenergi.se/sophamtning'

export interface UddevallaAddress {
  building: EdpBuilding
  /** Källans egna texter, som tömningarna hämtas med. */
  source: { adress: string; postort: string; postnr: string }
}

export interface UddevallaPickup {
  type: string
  date: string
  /** Källans text när den bara anger vecka: "vecka 10". Datumet är då inte en riktig hämtdag. */
  week?: string
}

const unknownFormat = () => new SourceError('sign.uddevallaenergi.se svarade med ett okänt format')

const isText = (v: unknown): v is string => typeof v === 'string'

const streetOf = (q: string) => q.split(',')[0].trim().replace(/\s+/g, ' ')

function toAddress(item: Record<string, unknown>): UddevallaAddress {
  const { adress, postort, postnr } = item ?? {}
  if (!isText(adress) || !adress.trim() || !isText(postort) || !isText(postnr) || !/^\d{5}$/.test(postnr)) throw unknownFormat()
  return {
    building: { raw: adress, street: titleCase(adress.trim().replace(/\s+/g, ' ')), locality: titleCase(postort.trim()), buildingId: postnr },
    source: { adress, postort, postnr },
  }
}

async function request(adress: string, fetchFn?: typeof fetch, timeoutMs = 3000): Promise<UddevallaAddress[]> {
  const res = await fetchJson<unknown>(`${UDDEVALLA_URL}/adress.php?${new URLSearchParams({ adress })}`, {}, { fetchFn, timeoutMs })
  if (!Array.isArray(res)) throw unknownFormat()
  return (res as Record<string, unknown>[]).map(toAddress)
}

/** Orten ger inga träffar, och "1A" hittar inte "1 A", så allt efter första numret tas bort. */
export const uddevallaSearch = (q: string, fetchFn?: typeof fetch, timeoutMs = 3000) => request(streetOf(q).replace(/(\d+).*$/, '$1'), fetchFn, timeoutMs)

/**
 * Adressen för ett adress-id. Källan ger högst 50 träffar i slumpad ordning, så hela gatuadressen
 * skickas. Id:n från före 2027 slutar på en hash av ett värde som källan inte längre lämnar ut. De
 * används med id:t oförändrat när det bara finns en träff på adressen.
 */
export async function uddevallaFind(id: string, fetchFn?: typeof fetch, timeoutMs = 5000): Promise<UddevallaAddress | null> {
  const parsed = queryFromAddressId(id)
  if (!parsed) return null
  const here = (await request(streetOf(parsed.query), fetchFn, timeoutMs)).filter((a) => edpAddressId({ ...a.building, buildingId: parsed.buildingId }) === id)
  const found = here.find((a) => a.building.buildingId === parsed.buildingId) ?? (here.length === 1 ? here[0] : undefined)
  return found ? { ...found, building: { ...found.building, buildingId: parsed.buildingId } } : null
}

/** De närmaste tömningarna per kärl. En adress utan tömningar ger en tom lista i stället för ett objekt. */
export async function uddevallaPickups({ source }: UddevallaAddress, fetchFn?: typeof fetch, timeoutMs = 5000): Promise<UddevallaPickup[]> {
  const params = new URLSearchParams({ adress: source.adress, stad: source.postort, postnummer: source.postnr })
  const res = await fetchJson<unknown>(`${UDDEVALLA_URL}/bfus.php?${params}`, {}, { fetchFn, timeoutMs })
  if (Array.isArray(res) && res.length === 0) return []
  if (!res || typeof res !== 'object' || Array.isArray(res)) throw unknownFormat()
  return Object.entries(res).flatMap(([type, dates]) => {
    if (!type.trim() || !Array.isArray(dates)) throw unknownFormat()
    return (dates as Record<string, unknown>[]).map((d) => {
      const { date, label } = d ?? {}
      if (!isText(date) || !isValidDate(date) || !(label == null || isText(label))) throw unknownFormat()
      return { type: type.trim(), date, ...(label && label !== date && { week: label }) }
    })
  })
}

/** "370 l kärl 1" → "kärl 1": volymen säger inget om vad kärlet innehåller. */
const withoutVolume = (type: string) => type.replace(/^\d+(?:[.,]\d+)?\s*(?:l|m3)\s+/i, '')

/** Villornas "kärl 1" och "kärl 2" är fyrfackskärl. Okända kärl behåller hela texten, med volymen. */
export function uddevallaWasteType(type: string): PickupSeries['mapped'] | null {
  const text = withoutVolume(type)
  const mapped = mapWasteType(text, '', /^kärl \d+$/i.test(text) ? 'fyrfack' : '')
  return mapped?.label && !mapped.label.startsWith('Fyrfackskärl') ? { ...mapped, label: type } : mapped
}

/** Datumen från i dag, en händelse per dag. Bara källans egna datum, och ett som bara gäller veckan får en varning. */
export function uddevallaSchedule(pickups: UddevallaPickup[], today: string): Schedule {
  const series = pickups.flatMap((p): PickupSeries[] => {
    const mapped = uddevallaWasteType(p.type)
    if (!mapped || p.date < today) return []
    return [{ mapped, pickups: [{ date: p.date, estimated: !!p.week, ...(p.week && { warning: `Uddevalla Energi anger bara ${p.week}, inte dagen.` }) }] }]
  })
  return { bins: [], events: mergeSeries(series), updatedAt: today }
}
